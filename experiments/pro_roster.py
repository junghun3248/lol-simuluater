"""Rank professional champion picks by role in a defined LCK/LPL window."""
import argparse
from collections import Counter, defaultdict
import csv
from hashlib import sha256
import json
from pathlib import Path


ROLES = ("top", "jng", "mid", "bot", "sup")
LEAGUES = ("LCK", "LPL")


def key(name):
    return "".join(character for character in name.casefold() if character.isalnum())


def rank(path, champions, start, end):
    counts = defaultdict(Counter)
    games = {}
    with path.open(encoding="utf-8-sig", newline="") as source:
        for row in csv.DictReader(source):
            date = row["date"][:10]
            if row["league"] not in LEAGUES or not start <= date <= end or not row["patch"]:
                continue
            game = games.setdefault(row["gameid"], {"patch": row["patch"], "picks": {}, "league": row["league"]})
            if row["position"] in ROLES and row["champion"] and row["side"] in {"Blue", "Red"}:
                game["picks"][row["side"], row["position"]] = row["champion"]

    games = {gid: game for gid, game in games.items() if len(game["picks"]) == 10}
    league_counts = Counter(game["league"] for game in games.values())
    if any(not league_counts[league] for league in LEAGUES):
        raise ValueError("Need complete games from both LCK and LPL")
    for game in games.values():
        for (_, role), name in game["picks"].items():
            counts[role][name] += 1

    ids = {key(champion["name"]): champion["id"] for champion in champions.values()}
    ranking = {}
    for role in ROLES:
        ranking[role] = [
            {"name": name, "id": ids[key(name)], "picks": frequency}
            for name, frequency in sorted(counts[role].items(), key=lambda item: (-item[1], item[0]))[:3]
        ]
    return {
        "source": "Oracle’s Elixir", "start": start, "end": end,
        "sourceSha256": sha256(path.read_bytes()).hexdigest(),
        "gamesByLeague": dict(sorted(league_counts.items())),
        "gamesByPatch": dict(sorted(Counter(game["patch"] for game in games.values()).items())),
        "ranking": ranking,
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("csv", type=Path)
    parser.add_argument("champions", type=Path)
    parser.add_argument("start")
    parser.add_argument("end")
    args = parser.parse_args()
    champions = json.loads(args.champions.read_text())["data"]
    print(json.dumps(rank(args.csv, champions, args.start, args.end), ensure_ascii=False, indent=2))
