import argparse
from collections import Counter, defaultdict
import json
import math
from pathlib import Path
from statistics import median
import sys

from mandate_trace import check_actions


SEEDS = set(range(101, 131))
ROUTES = ("hold", "push")
TOWERS = {"tower_gate_l", "tower_gate_r", "tower_inner_l", "tower_inner_r"}
ECONOMY = ("oxGold", "repairs", "restores", "heals")


def require_span(rows, group, failures):
    missing, extra = SEEDS - rows.keys(), rows.keys() - SEEDS
    if missing or extra:
        failures.append({"check": "seed_coverage", "group": group, "missing": sorted(missing), "extra": sorted(extra)})


def won(row):
    return row["outcome"] == "victory" and not row["timeout"]


def distribution(values):
    ordered = sorted(values)
    return {
        "total": sum(ordered),
        "median": median(ordered) if ordered else None,
        "p90": ordered[math.ceil(len(ordered) * .9) - 1] if ordered else None,
    }


def tower_totals(rows, tower_id=None):
    keys = ("events", "down")
    return {
        key: distribution([sum(tower[key] for tower in row["towers"] if tower_id in (None, tower["id"])) for row in rows])
        for key in keys
    }


def timeout_details(row):
    previous_waves = [end for end in row["waveEnds"] if end is not None]
    return {
        **{key: row[key] for key in ("seed", "wave", "clock", "elapsed")},
        "input_seconds_into_wave": (row["clock"] - (previous_waves[-1] if previous_waves else 0)) / 60,
    }


def summarize(rows):
    ordered = [row for _, row in sorted(rows.items())]
    interrupted = [cast for row in ordered for cast in row["casts"] if "interrupted" in cast]
    cast_count = sum(len(row["casts"]) for row in ordered)
    return {
        "cases": len(ordered),
        "wins": sum(map(won, ordered)),
        "defeats": sum(row["outcome"] == "defeat" and not row["timeout"] for row in ordered),
        "timeouts": [timeout_details(row) for row in ordered if row["timeout"]],
        "elapsed": distribution([row["elapsed"] for row in ordered]),
        "input_seconds": distribution([row["clock"] / 60 for row in ordered]),
        "win_elapsed": distribution([row["elapsed"] for row in ordered if won(row)]),
        "deaths": distribution([row["deaths"] for row in ordered]),
        "death_seeds": [row["seed"] for row in ordered if row["deaths"] > 0],
        "waiting": distribution([row["waiting"] for row in ordered]),
        "towers": tower_totals(ordered),
        "by_tower": {tower_id: tower_totals(ordered, tower_id) for tower_id in sorted(TOWERS)},
        "economy": {key: distribution([row[key] for row in ordered]) for key in ECONOMY},
        "casts": {
            "total": cast_count,
            "eligible": sum("eligible" in cast for row in ordered for cast in row["casts"]),
            "first_checkpoint_interrupts": sum(cast.get("eligible") == cast["interrupted"] for cast in interrupted),
            "interrupts": len(interrupted),
            "interrupt_rate": len(interrupted) / cast_count if cast_count else None,
            "surviving_interrupts": sum(cast.get("killed") is False for cast in interrupted),
            "lethal_interrupts": sum(cast.get("killed") is True for cast in interrupted),
            "surviving_interrupt_seeds": [
                row["seed"] for row in ordered if any("interrupted" in cast and cast.get("killed") is False for cast in row["casts"])
            ],
            "zero_cast_seeds": [row["seed"] for row in ordered if not row["casts"]],
            "zero_opportunity_seeds": [row["seed"] for row in ordered if not any("eligible" in cast for cast in row["casts"])],
        },
        "runs": [{
            "seed": row["seed"], "outcome": row["outcome"], "elapsed": row["elapsed"], "clock": row["clock"],
            "timeout": row["timeout"], "deaths": row["deaths"], "waiting": row["waiting"], "towers": row["towers"],
            **{key: row[key] for key in ECONOMY},
            "surviving_interrupts": [cast for cast in row["casts"] if "interrupted" in cast and cast.get("killed") is False],
            "lethal_interrupts": [cast for cast in row["casts"] if "interrupted" in cast and cast.get("killed") is True],
        } for row in ordered],
    }


def audit_casts(row, group, failures):
    casts = row["casts"]
    if len({cast["id"] for cast in casts}) != len(casts):
        failures.append({"check": "duplicate_cast_id", "group": group, "seed": row["seed"]})
    actions = Counter(cast.get("actionId") for cast in casts if "interrupted" in cast and cast.get("actionId") is not None)
    duplicate = sorted(action for action, count in actions.items() if count > 1)
    if duplicate:
        failures.append({"check": "duplicate_command", "group": group, "seed": row["seed"], "action_ids": duplicate})
    invalid = defaultdict(list)
    for cast in casts:
        if cast.get('blockedSteps'):
            invalid['slot_contended_at_first_opportunity'].append(cast['id'])
        eligible, stopped = cast.get("eligible"), cast.get("interrupted")
        if eligible is None and stopped is None:
            continue
        if group[-1] != "thunder":
            invalid["unexpected_interrupt_or_opportunity"].append(cast["id"])
        if (eligible is None or eligible != stopped or eligible % 18 or
                not cast["start"] < eligible <= row["clock"]):
            invalid["missed_first_checkpoint"].append(cast["id"])
        if type(cast.get("actionId")) is not int or cast.get("canceled") is not True:
            invalid["missing_command_or_cancel_evidence"].append(cast["id"])
        if type(cast.get("killed")) is not bool:
            invalid["missing_kill_classification"].append(cast["id"])
    for check, cast_ids in invalid.items():
        failures.append({"check": check, "group": group, "seed": row["seed"], "cast_ids": cast_ids})


def pair_runs(reference, candidate, context, failures, hold):
    seeds = sorted(reference.keys() & candidate.keys())
    earlier_nonwins = []
    lost = []
    runs = []
    for seed in seeds:
        before, after = reference[seed], candidate[seed]
        if won(before) and not won(after):
            lost.append(seed)
        if (hold and not won(after) and after["elapsed"] < before["elapsed"] and after["waiting"] < before["waiting"]):
            earlier_nonwins.append(seed)
        runs.append({
            "seed": seed, "outcomes": [before["outcome"], after["outcome"]],
            "timeouts": [before["timeout"], after["timeout"]],
            "wooden_ox": {key: {"before": before[key], "after": after[key], "loss": before[key] - after[key]} for key in ECONOMY},
        })
    old_deaths = sum(reference[seed]["deaths"] > 0 for seed in seeds)
    new_deaths = sum(candidate[seed]["deaths"] > 0 for seed in seeds)
    old_wait = sum(reference[seed]["waiting"] for seed in seeds)
    new_wait = sum(candidate[seed]["waiting"] for seed in seeds)
    if lost:
        failures.append({"check": "new_paired_nonwins", "pair": context, "seeds": lost})
    if hold:
        if new_deaths - old_deaths > 3:
            failures.append({"check": "deaths_increased_over_three_runs", "pair": context, "before": old_deaths, "after": new_deaths})
        if exceeds(new_wait, old_wait):
            failures.append({"check": "waiting_increased_over_ten_percent", "pair": context, "before": old_wait, "after": new_wait})
        if earlier_nonwins:
            failures.append({"check": "earlier_nonwins_reduced_waiting", "pair": context, "seeds": earlier_nonwins})
    return {
        "pair": context, "count": len(seeds), "new_nonwin_seeds": lost, "earlier_nonwin_seeds": earlier_nonwins,
        "death_case_counts": [old_deaths, new_deaths], "waiting_totals": [old_wait, new_wait], "runs": runs,
    }


def exceeds(candidate, reference):
    return candidate > (reference * 1.1 + 1e-9 if reference > 0 else 0)


def compare_towers(reference, candidate, route, failures):
    seeds = sorted(reference.keys() & candidate.keys())
    both_win = [seed for seed in seeds if won(reference[seed]) and won(candidate[seed])]
    result = {}
    for cohort, selected in (("all", seeds), ("both_win", both_win)):
        metrics = {}
        if not selected:
            failures.append({"check": "no_paired_tower_evidence", "route": route, "cohort": cohort})
        before = tower_totals([reference[seed] for seed in selected])
        after = tower_totals([candidate[seed] for seed in selected])
        for key in ("events", "down"):
            for metric in ("total", "p90"):
                old, new = before[key][metric], after[key][metric]
                passed = old is not None and new is not None and not exceeds(new, old)
                record = {"before": old, "after": new, "pass": passed}
                metrics[f"{key}_{metric}"] = record
                if not passed:
                    failures.append({"check": "tower_regression", "route": route, "cohort": cohort, "metric": f"{key}_{metric}", **record})
        result[cohort] = {"seeds": selected, "metrics": metrics}
    return result


def load_rows(paths, failures, bot_count):
    groups = defaultdict(dict)
    needed = {"heroId", "difficulty", "route", "mode", "seed", "outcome", "timeout", "elapsed", "clock",
              "wave", "waveEnds", "casts", "towers", "deaths", "waiting", "trace", "rng", "plays",
              "fort", "maxFort", "delivered", *ECONOMY}
    for path in paths:
        try:
            lines = Path(path).read_text().splitlines()
        except OSError as error:
            failures.append({"check": "file", "path": path, "error": str(error)})
            continue
        for line_number, line in enumerate(lines, 1):
            if not line.strip():
                continue
            source = {"path": path, "line": line_number}
            try:
                row = json.loads(line)
                if not isinstance(row, dict) or (missing := needed - row.keys()):
                    raise ValueError(f"missing fields: {sorted(missing) if isinstance(row, dict) else sorted(needed)}")
                group = tuple(row[key] for key in ("heroId", "difficulty", "route", "mode"))
                if group[:2] != ("guanping", "standard") or group[2] not in ROUTES or group[-1] not in ("default", "thunder", "old"):
                    raise ValueError(f"unexpected route cohort {group}")
                if type(row["seed"]) is not int or type(row["timeout"]) is not bool or row["outcome"] not in ("playing", "defeat", "victory"):
                    raise ValueError("invalid seed, timeout or outcome")
                if row.get("botCount") != bot_count:
                    failures.append({"check": "unexpected_bot_count", "group": group, "seed": row["seed"],
                                     "expected": bot_count, "actual": row.get("botCount")})
                if row["maxFort"] is not None:
                    failures.append({"check": "unexpected_external_fortify_cap", "group": group,
                                     "seed": row["seed"], "maxFort": row["maxFort"]})
                if not isinstance(row["casts"], list) or any(not isinstance(cast, dict) for cast in row["casts"]):
                    raise ValueError("invalid casts array")
                if not isinstance(row["waveEnds"], list) or any(
                    end is not None and (type(end) is not int or end < 0) for end in row["waveEnds"]
                ):
                    raise ValueError("invalid waveEnds array")
                check_actions(row)
                if (row["outcome"] == "playing") != row["timeout"]:
                    raise ValueError("unfinished run must be flagged as timeout")
                if len(row["towers"]) != len(TOWERS) or {tower["id"] for tower in row["towers"]} != TOWERS:
                    raise ValueError("expected all four tower records")
                numbers = [row[key] for key in ("elapsed", "waiting", "deaths", "clock", "wave", *ECONOMY)]
                numbers += [tower[key] for tower in row["towers"] for key in ("events", "down")]
                if any(type(value) not in (int, float) or not math.isfinite(value) or value < 0 for value in numbers):
                    raise ValueError("invalid nonnegative run metrics")
                audit_casts(row, group, failures)
                if row["seed"] in groups[group]:
                    failures.append({"check": "duplicate_run", **source, "group": group, "seed": row["seed"]})
                    continue
                groups[group][row["seed"]] = row
            except (ValueError, KeyError, TypeError) as error:
                failures.append({"check": "invalid_row", **source, "error": str(error)})
    return groups


def main():
    parser = argparse.ArgumentParser(description="Check the phase-three opening route comparison.")
    parser.add_argument("--teams", action="store_true", help="Compare default and thunder without an old-order control.")
    parser.add_argument("--bots", type=int, choices=(1,2,3), default=2, help="Teammate count for --teams.")
    parser.add_argument("paths", nargs="+")
    args = parser.parse_args()
    failures = []
    bot_count = args.bots if args.teams else None
    groups = load_rows(args.paths, failures, bot_count)
    modes = ("default", "thunder") if args.teams else ("default", "thunder", "old")
    rows = {(route, mode): groups["guanping", "standard", route, mode] for route in ROUTES for mode in modes}
    statistics = {route: {mode: summarize(rows[route, mode]) for mode in modes} for route in ROUTES}
    pairs, tower_checks, parity = [], {}, {}
    for (route, mode), cohort in rows.items():
        group = [route, mode]
        require_span(cohort, group, failures)
        result = statistics[route][mode]
        if mode in ("default", "thunder") and result["wins"] < 24:
            failures.append({"check": "wins_below_24", "group": group, "wins": result["wins"]})
        if mode == "thunder":
            casts = result["casts"]
            if len(casts["surviving_interrupt_seeds"]) < 24:
                failures.append({"check": "surviving_interrupt_cases_below_24", "group": group, "count": len(casts["surviving_interrupt_seeds"])})
            if casts["total"] == 0 or casts["interrupts"] * 5 < casts["total"]:
                failures.append({"check": "interrupt_rate_below_20_percent", "group": group, "interrupts": casts["interrupts"], "casts": casts["total"]})
    for mode in ("default", "thunder"):
        hold, push = [statistics[route][mode]["win_elapsed"]["median"] for route in ROUTES]
        if hold is None or push is None or push > hold * .8:
            failures.append({"check": "push_above_80_percent_of_hold", "mode": mode, "hold": hold, "push": push})

    for route in ROUTES:
        default, thunder = rows[route, "default"], rows[route, "thunder"]
        tower_checks[route] = compare_towers(default, thunder, route, failures)
        if args.teams:
            pairs.append(pair_runs(default, thunder, [route, "default", "thunder"], failures, route == "hold"))
            continue
        old = rows[route, "old"]
        parity[route] = {}
        for seed in sorted(default.keys() & old.keys()):
            before, after = old[seed], default[seed]
            differences = sorted(key for key in before.keys() | after.keys() if key != "mode" and
                                 (key not in before or key not in after or before[key] != after[key]))
            parity[route][seed] = differences
            if differences:
                failures.append({"check": "default_differs_from_old", "route": route, "seed": seed, "fields": differences})
        for mode in ("default", "thunder"):
            pairs.append(pair_runs(old, rows[route, mode], [route, "old", mode], failures, route == "hold"))
    print(json.dumps({
        "pass": not failures, "comparison": "teams" if args.teams else "with_old_order", "bot_count": bot_count,
        "p90_method": "nearest_rank", "cohorts": statistics, "default_vs_old": parity,
        "paired_outcomes_and_repairs": pairs, "tower_comparisons": tower_checks, "failures": failures,
    }, ensure_ascii=False, indent=2, allow_nan=False))
    return int(bool(failures))


if __name__ == "__main__":
    sys.exit(main())
