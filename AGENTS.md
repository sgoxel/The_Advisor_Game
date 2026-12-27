# AGENTS.md

## Owner-protected rule: review every issue and its acceptance criteria

This rule applies to every agent working in this repository. Agents must not remove, weaken, bypass, or reinterpret it. Only the repository owner may explicitly authorize a change to this rule.

### Required issue format

Each issue must cover one independently verifiable outcome. Split unrelated outcomes into separate issues.

- **Facts:** State what was actually observed, with a build or version, context, and a link to evidence when available. Separate confirmed observations from suspected causes. For planned features, say they are proposals; do not invent a current defect.
- **Requirement:** State exactly what the game or system must do. Define where it applies and what is out of scope. Keep the requirement general when it applies to all players, NPCs, or locations; an example is not a requirement.
- **Test:** Give the starting state, actions to take, and an observable pass and fail condition. Use a check that can be completed in one normal play session when practical. Specify the build, scene, sample count, or threshold only when it affects the outcome. Use a named NPC, fixed time, or coordinates only when needed to reproduce the problem, and label them as test setup.

Record the proposed fix in the issue itself, including what will change and why. Link its pull request for the code; the pull request does not replace the issue's explanation or acceptance criteria.

### Before implementing, testing, or closing any issue

1. **Check that the issue makes sense.** Read the current issue and relevant discussion. Confirm that it addresses a real player experience, a reproducible problem, or a necessary technical or release constraint. Check whether it still applies and whether another issue already covers it.
2. **Check every acceptance criterion.** Each criterion must test the outcome the issue is meant to deliver. Prefer normal play for player-facing behavior. Test setups such as a fixed clock may help reproduce a bug, but they are not acceptance requirements in their own right. Do not require unrelated behavior, redundant proof, or an action a player should not be able to perform (for example, clicking a villager through a solid doorway).
3. **Fix the issue before doing the work.** Remove or rewrite clearly illogical, obsolete, redundant, or unrelated requirements and acceptance criteria directly on GitHub without waiting for approval. Preserve legitimate product, safety, accessibility, performance, and release requirements. If a product decision is unclear, ask the owner rather than inventing a requirement or weakening a valid one.
4. **Remove issues that no longer apply.** First try to make the issue actionable: correct its scope or acceptance criteria, and pursue a practical fix if a real problem remains. If it cannot be made applicable or reasonably fixed, is obsolete, or is fully covered by another issue, close it as duplicate or not planned without waiting for approval. Difficulty, missing evidence, or a temporary blocker are not by themselves reasons to close a valid issue. Record why and link its replacement if there is one. Use closure rather than permanent deletion so discussion and history are preserved. Never mark an inapplicable issue as completed.
5. **Verify the real outcome.** Do not mark an issue complete just because a test passes. Confirm the corrected acceptance criteria against the behavior players actually get, or the technical outcome the issue exists to protect.

### Required definition of done for every issue

Every issue must have a finite scope and an explicit `Done when` checklist in its GitHub body before implementation. Apply this to new issues and clarify it on existing issues before starting or resuming them. Do not use open-ended outcomes such as “add more detail,” “make it better,” or “continue optimizing” as the completion condition.

- List the exact deliverables and exclusions. For art or scenery, name the asset types, quantities, whether each is a mesh or plane, and the relevant geometry/material budgets. Extra variants or adjacent features belong in a separate issue.
- State the smallest reproducible verification that proves the outcome. Specify the applicable reference setup, action, sample size, evidence, measurable threshold when relevant, and what counts as failure. A pass/fail observable condition is sufficient when a number would not clarify the result.
- Specify any release or integration requirement explicitly, including which dependency is needed for this issue and which work is verified separately. Do not leave completion waiting on an unspecified future feature or an open-ended optimization target.
- Close as completed only when all listed checks pass and the evidence is linked from the issue. If publication is in scope, also verify the identified live build. Follow the owner-protected review and closure rules above; do not reduce an agreed quality gate to make an issue appear finished.

## Global, deterministic SEED rules (owner directive, 27 December 2026)

Every production gameplay, generation, eligibility, placement, access, rendering and content rule must be reusable across arbitrary valid SEEDs. Derive rules from semantic type/profile, current canonical native owner/geometry/support, permissions, proximity and resource budgets. A SEED is an input for reproducible variation; named places, exact owners/tiles, coordinates and single-SEED fixtures must not be production feature allowlists. Named fixtures may reproduce and verify behavior only. Preserve legitimate identity, locks, collision, streaming budgets and protected proof gates. Where existing code violates this rule, create or update a finite WP issue, replace the eligibility with a shared native rule, and verify across at least two distinct eligible owners and two actual SEEDs, with deterministic repetition and negative controls. Do not fabricate evidence or replace proven ownership with broad permissive fallbacks. Track existing violations in [WP-S009-004-006](https://github.com/sgoxel/The_Advisor_Game/issues/1393).

## Required WP identifiers and ROADMAP titles

Before opening any new GitHub issue, select a unique WP code in its relevant ROADMAP stage and check both existing issues and the ROADMAP for collisions. The actual GitHub issue title must start with the canonical WP code. Put the identical full title in a linked ROADMAP heading in the matching section. Update the title and linked heading together if the scope is renamed. Do not treat an issue without both entries as properly recorded.
