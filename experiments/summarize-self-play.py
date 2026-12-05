"""Summarize nexus-only fitness and separately measured spell and quest behavior."""
import argparse
from collections import Counter, defaultdict
import json
from pathlib import Path
from statistics import median


def summarize(path):
    phases = defaultdict(list)
    loadouts = None
    promotions = 0
    for line in path.read_text().splitlines():
        row = json.loads(line)
        if row["phase"] == "checkpoint":
            promotions += row["promoted"]
        elif row["phase"] == "loadouts":
            loadouts = row
        elif row["phase"] in {"training", "evaluation"}:
            phases[row.get("variant", row["phase"])].append(row)

    summaries = {}
    for label, rows in phases.items():
        results = Counter()
        quests = defaultdict(list)
        spells = Counter()
        winning_loadouts = Counter()
        for row in rows:
            for key, side in (("home", "blue"), ("away", "red")):
                match = row[key]
                outcome = "draw" if match["winner"] is None else "win" if match["winner"] == side else "loss"
                results[outcome] += 1
                for player in match["players"]:
                    if not player["id"].startswith(side + "-"):
                        continue
                    role = player["id"].split("-", 1)[1]
                    if player.get("quest", {}).get("completedAt") is not None:
                        quests[role].append(player["quest"]["completedAt"])
                    if outcome == "win":
                        winning_loadouts[(role, "+".join(sorted(player["spells"])))] += 1
                for record, count in match["casts"].items():
                    if record.startswith(side + "-"):
                        spells[record.split(":")[1]] += count
        summaries[label] = {
            **{key: results[key] for key in ("win", "loss", "draw")},
            "questCompletions": {role: {"count": len(ticks), "medianTick": median(ticks)}
                                 for role, ticks in sorted(quests.items())},
            "spellCasts": dict(spells),
            "winningLoadouts": [
                {"role": role, "spells": combo, "wins": wins}
                for (role, combo), wins in winning_loadouts.most_common(8)
            ],
        }
    return {"promotions": promotions, "loadouts": loadouts, "results": summaries}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("file", type=Path)
    print(json.dumps(summarize(parser.parse_args().file), indent=2))
