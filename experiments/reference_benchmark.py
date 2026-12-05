"""Pool common end-of-match columns without treating reference games as training."""
import argparse
from collections import defaultdict
import csv
import json
from pathlib import Path
from statistics import median


def reference(path):
    with path.open(encoding="utf-8-sig", newline="") as source:
        for row in csv.DictReader(source):
            duration = int(row["fullTimeMS"]) / 1000
            if duration < 900:
                continue
            yield {
                "cohort": "ranked-research-2023", "phase": "reference",
                "patch": None, "duration": duration, "durationUnit": "seconds",
                "winner": "blue" if row["blueWin"] == "True" else "red",
                "teamStats": {side: {
                    "championKills": int(row[f"{side}ChampionKill"]),
                    "towers": int(row[f"{side}TowerKill"]),
                } for side in ("blue", "red")},
            }


def simulation(path):
    with path.open(encoding="utf-8") as source:
        for line in source:
            row = json.loads(line)
            if row["phase"] != "evaluation":
                continue
            for leg in ("home", "away"):
                match = row[leg]
                yield {
                    "cohort": path.stem, "phase": row["variant"],
                    "patch": "26.23", "seed": match["seed"], "leg": leg,
                    "duration": match["ticks"], "durationUnit": "abstract-ticks",
                    "winner": match["winner"], "teamStats": match["teamStats"],
                }


def emit(path, rows):
    cohorts = defaultdict(list)
    with path.open("w", encoding="utf-8") as destination:
        for row in rows:
            cohorts[row["cohort"], row["phase"]].append(row)
            destination.write(json.dumps(row, separators=(",", ":")) + "\n")
    for (cohort, phase), group in sorted(cohorts.items()):
        pooled = [team for row in group for team in row["teamStats"].values()]
        print(json.dumps({
            "cohort": cohort, "phase": phase, "games": len(group),
            "draws": sum(row["winner"] is None for row in group),
            "medianTeamChampionKills": median(team["championKills"] for team in pooled),
            "medianTeamTowers": median(team["towers"] for team in pooled),
            "medianDuration": median(row["duration"] for row in group),
            "durationUnit": group[0]["durationUnit"],
        }))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("reference", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument("simulations", type=Path, nargs="+")
    args = parser.parse_args()
    from itertools import chain
    emit(args.output, chain(reference(args.reference), *(simulation(path) for path in args.simulations)))
