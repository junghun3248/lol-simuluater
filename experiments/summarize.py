"""Summarize side-swapped tournament JSONL without external dependencies."""
import argparse
from collections import Counter, defaultdict
import json
from pathlib import Path
from statistics import median


def summarize(path):
    groups = defaultdict(list)
    with path.open(encoding="utf-8") as source:
        for line in source:
            match = json.loads(line)
            pair = tuple(sorted((match["blue"], match["red"])))
            groups[match["maxTicks"], pair].append(match)

    print(f"\n## {path.name}\n")
    print("| 틱 상한 | 정책 A | 정책 B | 시드 | A승 | B승 | 무승부 | A 승점률 | 중앙 종료 틱 | A/B 오브젝트 |")
    print("|---:|---|---|---:|---:|---:|---:|---:|---:|---:|")
    for (cap, (a, b)), matches in sorted(groups.items()):
        orientations = Counter((match["seed"], match["blue"]) for match in matches)
        seeds = {match["seed"] for match in matches}
        if any(orientations[seed, policy] != 1 for seed in seeds for policy in (a, b)):
            raise ValueError(f"Incomplete or repeated side swap in {path}: {cap}, {a}, {b}")
        outcomes = Counter(match.get(match["winner"]) for match in matches)
        objectives = Counter(match.get(match["objectiveWinner"]) for match in matches)
        score = (outcomes[a] + outcomes[None] / 2) / len(matches)
        print(f"| {cap} | {a} | {b} | {len(seeds)} | {outcomes[a]} | {outcomes[b]} | "
              f"{outcomes[None]} | {score:.1%} | {median(m['ticks'] for m in matches):g} | "
              f"{objectives[a]}/{objectives[b]} |")

    all_matches = [match for matches in groups.values() for match in matches]
    side_wins = Counter(match["winner"] for match in all_matches)
    print(f"\n전체 {len(all_matches)}경기 · 블루 {side_wins['blue']}승 · "
          f"레드 {side_wins['red']}승 · 무승부 {side_wins[None]}경기")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("files", nargs="+", type=Path)
    for file in parser.parse_args().files:
        summarize(file)
