"""Finite numeric inputs only, single-output histogram gradient boosting."""

from math import exp


def predict(model, features):
    result = model["base"]
    for tree in model["trees"]:
        node = tree[0]
        while node[0] != -1:
            column, split, left, right = node
            node = tree[left if features[column] <= split else right]
        result += node[1]
    return result


def estimate(data, models):
    def number(key, low, high):
        value = data.get(key)
        if type(value) is not int or not low <= value <= high:
            raise ValueError(f"Use a whole number between {low} and {high} for {key}.")
        return value

    innings = number("innings", 1, 2)
    runs = number("runs", 0, 500)
    wickets = number("wickets", 0, 9)
    played = 6 * number("over", 0, 19)
    if "ball" in data:
        played += number("ball", 0, 5)
    left = 120 - played
    target = number("first_innings_total", 0, 500) + 1 if innings == 2 else 0
    if target and runs >= target:
        raise ValueError("The chase is already complete.")
    needed = target - runs
    pace = runs / max(1, played)
    features = [
        innings,
        runs,
        wickets,
        left,
        target,
        needed,
        pace,
        needed / left,
        runs - played * 1.6 + played * 0.32 - wickets * 6,
    ]
    score = runs + max(0, predict(models["score"], features))
    probability = 1 / (1 + exp(-predict(models["win"], features)))
    return dict(
        model=models["version"],
        projected=round(score),
        expected_total=score,
        win_probability=probability,
        balls_left=left,
        needed=needed if target else None,
        remaining=round(score) - runs,
        pace=round(pace * 6, 2) if played else None,
        run_rate=round(pace * 120) if played else None,
    )
