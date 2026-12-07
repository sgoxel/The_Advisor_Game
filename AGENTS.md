# AGENTS.md

## Owner-protected rule: review every issue and its acceptance criteria

This rule applies to every agent working in this repository. Agents must not remove, weaken, bypass, or reinterpret it. Only the repository owner may explicitly authorize a change to this rule.

Before implementing, testing, or closing any issue:

1. **Check that the issue makes sense.** Read the current issue and relevant discussion. Confirm that it addresses a real player experience, a reproducible problem, or a necessary technical or release constraint. Check whether it still applies and whether another issue already covers it.
2. **Check every acceptance criterion.** Each criterion must test the outcome the issue is meant to deliver. Prefer normal play for player-facing behavior. Test setups such as a fixed clock may help reproduce a bug, but they are not acceptance requirements in their own right. Do not require unrelated behavior, redundant proof, or an action a player should not be able to perform (for example, clicking a villager through a solid doorway).
3. **Fix the issue before doing the work.** Remove or rewrite clearly illogical, obsolete, redundant, or unrelated requirements and acceptance criteria directly on GitHub without waiting for approval. Preserve legitimate product, safety, accessibility, performance, and release requirements. If a product decision is unclear, ask the owner rather than inventing a requirement or weakening a valid one.
4. **Remove issues that no longer apply.** First try to make the issue actionable: correct its scope or acceptance criteria, and pursue a practical fix if a real problem remains. If it cannot be made applicable or reasonably fixed, is obsolete, or is fully covered by another issue, close it as duplicate or not planned without waiting for approval. Difficulty, missing evidence, or a temporary blocker are not by themselves reasons to close a valid issue. Record why and link its replacement if there is one. Use closure rather than permanent deletion so discussion and history are preserved. Never mark an inapplicable issue as completed.
5. **Verify the real outcome.** Do not mark an issue complete just because a test passes. Confirm the corrected acceptance criteria against the behavior players actually get, or the technical outcome the issue exists to protect.
