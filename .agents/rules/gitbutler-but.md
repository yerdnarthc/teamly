---
trigger: model_decision
description: Guidance for staging, branching, committing, and managing Git changes in this repo using GitButler (`but` CLI) instead of raw `git add`/`git commit`.
---

# GitButler (`but`) Workflow

- Use `but` CLI (`but status`, `but branch`, `but commit`, `but push`) for staging, branching, and committing changes in this repository instead of raw `git add`, `git commit`, or `git checkout -b`.
- Read the `but` skill (`SKILL.md`) before running non-trivial `but` operations if it is available, or run `but help` / `but <subcommand> --help` to check exact flags.
- Use read-only `git` commands (`git diff`, `git log`, `git grep`, `git check-ignore`) normally for inspection.
