# LoL Strategy Lab

Goal: discover macro strategies through local 5v5 self-play under current League of Legends rules, not superhuman mechanical inputs. Preserve TOP/JGL/MID/ADC/SUP assignments and implement patch-specific role quests. Do not hard-code human macro strategies or use human replay training initially.

Build a deterministic headless simulator with seeded RNG, fog of war, movement, minion waves, gold/XP, combat, items, towers, objectives, recall and nexus victory. Verify patch rules against official Riot sources; version rules and document approximations. Never connect bots to live Riot servers. Use original placeholder assets.

Use Python/PyTorch for local training on i5-12400F / RTX 3060 Ti; benchmark CPU throughput and GPU memory before selecting parallelism. Start with fixed champion pool and simple legal actions, then expand. Use self-play with archived opponents, held-out seeds, side swaps, checkpoint/resume, and measurable evaluation. Restrict observation to legal information and equalize action cadence. Distinguish scripted baseline, simulated demo and learned policy. Do not fabricate training metrics.

Build a Korean-language local web dashboard with live match map, replay timeline, role quest progress, economy, objective events, checkpoint comparisons and start/pause/resume controls. Prefer a lightweight local API and React UI. Keep training independent of rendering. Add unit tests for rules and reproducibility; document setup and limitations. No paid APIs required. Keep credentials out of Git. Work incrementally and run tests before reporting completion.
