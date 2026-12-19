"""Pair full campaigns by seed. No filtering by win, party, difficulty or duration."""
import json
import math
import sys
from statistics import median
from mandate_trace import check_actions


def load(filename):
    by_key = {}
    with open(filename) as source:
        for line in source:
            r = json.loads(line)
            key = r["seed"], r["mode"]
            if key in by_key or r["mode"] not in ("default", "thunder"):
                raise ValueError(("Unexpected row", key))
            if (r["heroId"], r["difficulty"], r["route"]) != ("guanping", "standard", "hold"):
                raise ValueError(("Unexpected route", key))
            check_actions(r)
            rows = {w["wave"]: w for w in r["rows"]}
            if (len(rows) != len(r["rows"]) or set(rows).intersection(r["skipped"]) or
                    sorted([*rows, *r["skipped"]]) != list(range(1, r["wave"]+1))):
                raise ValueError(("Unexpected wave gap", key))
            if sum(w["frames"] for w in rows.values()) != r["clock"] + int(r["timeout"]):
                raise ValueError(("Incomplete time series", key))
            if any(w["damage"] < w["peak"] or w["peak"] < 0 or
                   w["damage"] != w["keep"] + w["towers"] + w["shield"] for w in rows.values()):
                raise ValueError(("Unexpected damage", key))
            r["waves"] = rows
            by_key[key] = r
    return by_key


def paired(before, after):
    if before.keys() != after.keys() or not before:
        raise ValueError("Missing pair")
    seeds = sorted({key[0] for key in before})
    if seeds != list(range(seeds[0], seeds[-1]+1)) or len(before) != 2 * len(seeds):
        raise ValueError("Use consecutive pairs for both policies")
    counts = {r.get("botCount", 0) for data in (before, after) for r in data.values()}
    if len(counts) != 1:
        raise ValueError("Party size changed")
    result = {"first": seeds[0], "last": seeds[-1], "bots": counts.pop(), "failures": []}
    errors = result["failures"]
    eligible = {
        (mode, wave): [seed for seed in seeds if wave in before[seed, mode]["waves"]
                       and wave in after[seed, mode]["waves"]]
        for mode in ("default", "thunder") for wave in (7, 8, 16, 17, 18)
    }
    # Complete the original quota without discarding losses in the extra runs.
    last = {key: ids[59] if len(ids) >= 60 else seeds[-1] for key, ids in eligible.items()}
    result["refill_end"] = max(last.values())
    for mode in ("default", "thunder"):
        arms = [[d[seed, mode] for seed in seeds] for d in (before, after)]
        profile = result[mode] = {}
        for key, arm in zip(("baseline", "candidate"), arms):
            profile[key] = {
                "wins": sum(r["outcome"] == "victory" and not r["timeout"] for r in arm),
                "defeats": [r["seed"] for r in arm if r["outcome"] == "defeat"],
                "timeouts": [[r["seed"], r["wave"]] for r in arm
                             if r["outcome"] == "playing" or r["timeout"] or
                             any(w["frames"] >= 14400 for w in r["rows"])],
                "blocked": [[r["seed"], c["wave"], c["id"]] for r in arm
                            for c in r["casts"] if c.get("blockedSteps")],
                "skipped": [[r["seed"], n] for r in arm for n in r["skipped"]],
                "lostByWave": [sum(r["waves"].get(n, {}).get("lost", 0) for r in arm)
                               for n in range(1, 19)],
            }
            if profile[key]["timeouts"]:
                errors.append([mode, key, "timeout"])
            if profile[key]["blocked"]:
                errors.append([mode, key, "interrupted input"])
        if set(profile["candidate"]["defeats"]) - set(profile["baseline"]["defeats"]):
            errors.append([mode, "new defeat"])
        for wave in (7, 8, 16, 17, 18):
            keys = eligible[mode, wave]
            complete = max(end for (strategy, _), end in last.items() if strategy == mode)
            for scope, window in (
                ("first60", keys[:60]),
                ("strategy_refill", [k for k in keys if k <= complete]),
                ("batch_refill", [k for k in keys if k <= result["refill_end"]]),
                ("full", keys),
            ):
                pairs = [(before[k, mode]["waves"][wave], after[k, mode]["waves"][wave]) for k in window]
                target = profile if scope == "full" else profile.setdefault(scope, {})
                target[wave] = measure(pairs, mode, wave, scope, errors)
                target[wave]["last_pair"] = window[-1] if window else None
    return result


def measure(pairs, mode, wave, scope, errors):
    n = len(pairs)
    if n < 60:
        errors.append([mode, wave, scope, "too few pairs"])
    if not n:
        return {}
    peaks = [[p[side]["peak"] for p in pairs] for side in (0, 1)]
    durations = [[p[side]["elapsed"] for p in pairs] for side in (0, 1)]
    med = list(map(median, peaks))
    p90 = [sorted(sample)[math.ceil(n*0.9)-1] for sample in peaks]
    length = list(map(median, durations))
    down = sum(a < b for b, a in zip(*peaks))
    rest = wave in (7, 16)
    checks = {
        "peak": med[1]*100 <= med[0]*(80 if rest else 110),
        "p90": p90[1]*100 <= p90[0]*(100 if rest else 110),
        "frequency": not rest or 3*down >= 2*n,
        "duration": length[1] <= length[0]*1.1+1e-7,
    }
    errors.extend([mode, wave, scope, name] for name, ok in checks.items() if not ok)
    return {"n": n, "down": down, "median": med, "p90": p90,
            "seconds": length, "towers": [sum(p[i]["lost"] for p in pairs) for i in (0, 1)]}


if __name__ == "__main__":
    result = paired(load(sys.argv[1]), load(sys.argv[2]))
    print(json.dumps(result, indent=2))
    sys.exit(bool(result["failures"]))
