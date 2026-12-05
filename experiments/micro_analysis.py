"""Compare side-matched opening experiments and bootstrap paired seed effects."""
import argparse
from collections import Counter, defaultdict
import json
from pathlib import Path
from random import Random
from statistics import mean, median

POLICIES = ("objective", "route", "dwell")
FIELDS = ("firstTowerTick", "lastTowerTick", "firstNexusDamageTick", "firstDeathTick",
          "deaths", "objectiveAttackOrders", "objectiveTick")


def analyze(directory):
    results = {}
    scores = {}
    for policy in POLICIES:
        source = directory / f"{policy}-group.jsonl"
        rows = [json.loads(line) for line in source.read_text().splitlines()]
        by_seed = defaultdict(dict)
        metrics = defaultdict(list)
        wins = Counter()
        for row in rows:
            side = "blue" if row["blue"] == policy else "red"
            if side in by_seed[row["seed"]]:
                raise ValueError(f"Repeated game for {policy}, seed {row['seed']}, {side}")
            winner = row["winner"]
            wins[side, "draw" if winner is None else "win" if winner == side else "loss"] += 1
            by_seed[row["seed"]][side] = 0.5 if winner is None else float(winner == side)
            for label, team in (("policy", side), ("group", "red" if side == "blue" else "blue")):
                for field in FIELDS:
                    value = row["metrics"][team][field]
                    if value is not None:
                        metrics[label, field].append(value)
        if any(set(sides) != {"blue", "red"} for sides in by_seed.values()):
            raise ValueError(f"Incomplete side swap for {policy}")
        scores[policy] = {seed: mean(sides.values()) for seed, sides in by_seed.items()}
        results[policy] = {
            "games": len(rows), "score": mean(scores[policy].values()),
            "outcomes": {side: {label: wins[side, label] for label in ("win", "loss", "draw")}
                         for side in ("blue", "red")},
            "metrics": {label: {field: {"n": len(values), "median": median(values)}
                        for (owner, field), values in metrics.items() if owner == label}
                        for label in ("policy", "group")},
        }
    contrasts = {}
    rng = Random(1729)
    for a, b in (("objective", "route"), ("dwell", "route"), ("objective", "dwell")):
        if scores[a].keys() != scores[b].keys():
            raise ValueError(f"Unmatched seeds for {a} and {b}")
        paired = [scores[a][seed] - scores[b][seed] for seed in sorted(scores[a])]
        samples = sorted(mean(rng.choices(paired, k=len(paired))) for _ in range(5_000))
        contrasts[f"{a}-{b}"] = {
            "score_delta": mean(paired), "bootstrap_95": [samples[125], samples[4875]],
        }
    return {"policies": results, "paired_contrasts": contrasts}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("directory", type=Path)
    print(json.dumps(analyze(parser.parse_args().directory), indent=2))
