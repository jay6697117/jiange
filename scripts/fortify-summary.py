import argparse
from collections import defaultdict
import json
import math
from pathlib import Path
from statistics import median
import sys

from mandate_trace import check_actions


HEROES = ("guanping", "zhaotong", "fazheng", "zhaoyun", "jiangwei")
DIFFICULTIES = ("hell", "standard", "casual")
ROUTES = ("hold", "push")
SEEDS = set(range(101, 131))


def won(row):
    return row["outcome"] == "victory" and not row["timeout"]


def times(rows):
    values = sorted(row["elapsed"] for row in rows)
    return {"median": median(values), "p90": values[math.ceil(len(values) * .9) - 1]} if values else None


def summarize(rows):
    results = [row for _, row in sorted(rows.items())]
    victories = [row for row in results if won(row)]
    timeouts = []
    for row in results:
        if row["timeout"]:
            previous_waves = [end for end in row["waveEnds"] if end is not None]
            timeouts.append({
                **{key: row[key] for key in ("seed", "clock", "elapsed", "wave")},
                "input_seconds_into_wave": (row["clock"] - (previous_waves[-1] if previous_waves else 0)) / 60,
            })
    return {
        "runs": len(results), "wins": len(victories),
        "defeats": sum(row["outcome"] == "defeat" and not row["timeout"] for row in results),
        "timeouts": timeouts,
        "elapsed": times(results), "win_elapsed": times(victories),
        "max_fortify": max((row["fort"] for row in results), default=None),
        "above_level_three": [row["seed"] for row in results if row["fort"] > 3],
    }


def load_rows(paths, expected, failures):
    rows = defaultdict(dict)
    needed = {"heroId", "difficulty", "route", "scope", "seed", "fort", "outcome", "timeout",
              "clock", "elapsed", "wave", "waveEnds", "mode", "maxFort"}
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
                group = tuple(row[key] for key in ("heroId", "difficulty", "route", "scope"))
                if group not in expected or row["mode"] != "default" or row["maxFort"] is not None or row.get("botCount") is not None:
                    raise ValueError(f"unexpected fortify comparison arm {group}")
                for key in ("seed", "fort", "wave", "clock"):
                    if type(row[key]) is not int or row[key] < 0:
                        raise ValueError(f"invalid integer {key}")
                if type(row["elapsed"]) not in (int, float) or not math.isfinite(row["elapsed"]) or row["elapsed"] < 0:
                    raise ValueError("invalid elapsed time")
                if type(row["timeout"]) is not bool or row["outcome"] not in ("victory", "defeat", "playing"):
                    raise ValueError("invalid timeout/outcome")
                if not isinstance(row["waveEnds"], list) or any(
                    end is not None and (type(end) is not int or end < 0) for end in row["waveEnds"]
                ):
                    raise ValueError("invalid waveEnds array")
                check_actions(row)
                if (row["outcome"] == "playing") != row["timeout"]:
                    raise ValueError("unfinished run must be flagged as timeout")
                if group[-1] == "all" and row["fort"] > 3:
                    failures.append({"check": "universal_cap_not_enforced", "group": group, "seed": row["seed"], "fort": row["fort"]})
                if row["seed"] in rows[group]:
                    failures.append({"check": "duplicate_run", **source, "group": group, "seed": row["seed"]})
                    continue
                rows[group][row["seed"]] = row
            except (ValueError, KeyError, TypeError) as error:
                failures.append({"check": "invalid_row", **source, "error": str(error)})
    return rows


def main():
    parser = argparse.ArgumentParser(description="Check the phase-three fortify scope comparison.")
    parser.add_argument("paths", nargs="+")
    args = parser.parse_args()
    expected = [
        (hero, difficulty, route, scope)
        for hero in HEROES
        for difficulty in DIFFICULTIES
        for route in ROUTES
        for scope in (("none", "all") if difficulty == "hell" else ("jiangwei",))
    ]
    failures = []
    rows = load_rows(args.paths, set(expected), failures)
    cohorts = {}
    for group in expected:
        arm = rows[group]
        missing, extra = SEEDS - arm.keys(), arm.keys() - SEEDS
        if missing or extra:
            failures.append({"check": "seed_coverage", "group": group, "missing": sorted(missing), "extra": sorted(extra)})
        cohorts[group] = summarize(arm)

    rollback = []
    universal = []
    release = []
    for hero in HEROES:
        for route in ROUTES:
            uncapped = rows[hero, "hell", route, "none"]
            capped = rows[hero, "hell", route, "all"]
            seeds = sorted(uncapped.keys() & capped.keys() & SEEDS)
            before = summarize({seed: uncapped[seed] for seed in seeds})
            after = summarize({seed: capped[seed] for seed in seeds})
            loss = before["wins"] - after["wins"]
            entry = {
                "hero": hero, "route": route, "paired": len(seeds),
                "uncapped": before, "universal_cap": after, "net_wins_lost": loss,
                "lost_win_seeds": [seed for seed in seeds if won(uncapped[seed]) and not won(capped[seed])],
                "gained_win_seeds": [seed for seed in seeds if not won(uncapped[seed]) and won(capped[seed])],
            }
            if hero != "jiangwei" and len(seeds) == len(SEEDS):
                if before["wins"] == 0:
                    rollback.append({"hero": hero, "route": route, "condition": "zero_baseline_wins"})
                if loss > 3:
                    rollback.append({"hero": hero, "route": route, "condition": "more_than_three_fewer_wins", "wins_lost": loss})
            universal.append(entry)
        for difficulty in DIFFICULTIES:
            for route in ROUTES:
                # fortifyLimit maps the release arm onto one of the two hell rules.
                source = (("all" if hero == "jiangwei" else "none") if difficulty == "hell" else "jiangwei")
                release.append({
                    "hero": hero, "difficulty": difficulty, "route": route, "equivalent_input_scope": source,
                    "scope_directly_sampled": difficulty != "hell",
                    **cohorts[hero, difficulty, route, source],
                })

    print(json.dumps({
        "pass": not failures,
        "p90_method": "nearest_rank",
        "universal_cap": {
            "decision": "incomplete" if failures else ("rollback" if rollback else "eligible"),
            "rollback_conditions": rollback,
            "hell_pairs": universal,
        },
        "release_jiangwei_only": release,
        "cohorts": [{"group": list(group), **stats} for group, stats in cohorts.items()],
        "failures": failures,
    }, ensure_ascii=False, indent=2, allow_nan=False))
    return int(bool(failures))


if __name__ == "__main__":
    sys.exit(main())
