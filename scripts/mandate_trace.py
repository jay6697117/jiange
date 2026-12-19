"""Independent replay of slot debounce, cadence and legacy draws from action triples."""


def check_actions(row):
    trace = row["trace"]
    if not isinstance(trace, list) or len(trace) != 3 * row["plays"] or any(type(n) is not int for n in trace):
        raise ValueError("invalid action trace")
    next_step = [0, 0, 0]
    hand = [0, 1, 2]
    previous = 0
    bolts = set()
    for step, card, slot in zip(trace[::3], trace[1::3], trace[2::3]):
        if step % 18 or not previous <= step <= row["clock"] or slot not in range(3) or card not in range(5):
            raise ValueError(f"invalid decision at step {step}")
        # The product accepts a second command in the same slot after 500 ms at 1x.
        if step < next_step[slot]:
            raise ValueError(f"slot {slot} replayed at {step} before {next_step[slot]}")
        previous = step
        next_step[slot] = step + 30
        if row["mode"] != "thunder":
            if card != hand[slot]:
                raise ValueError(f"legacy hand mismatch at {step}")
            hand[slot] = next(n for n in range(5) if n not in hand)
        if card == 4:
            bolts.add(step)
    for cast in row["casts"]:
        if "interrupted" in cast and cast["interrupted"] not in bolts:
            raise ValueError(f"no thunder command for cast {cast['id']}")
