---
name: open-pr
description: "Run pre-PR checks, review, and doc-sync, then push and open a Draft PR on explicit maintainer request."
disable-model-invocation: true
---

# Open PR

Human-invoked only. Never start this skill on your own, and never push a branch, or create, edit, ready, or merge a PR, without the maintainer's explicit instruction in the current session. Read `docs/agents/pr-workflow.md` first; it is the contract.

## 1. Resolve the branch and base

- Head: the branch the maintainer names, otherwise `git rev-parse --abbrev-ref HEAD`.
- Base:
  - head is `develop` → `main`
  - any other branch → `develop`
  - an explicit override wins, but refuse `head == base`, refuse head `main`, and refuse a branch with no commits ahead of base (`git log <base>..<head> --oneline`).
- If the branch or base is ambiguous, stop and ask. Do not guess.

## 2. Run touched-stack checks

Use `git diff --name-only <base>...<head>` to decide what to run. Skip stacks with no touched files and say which were skipped.

- **Backend (`teamly/`):** from `teamly/`, run `python manage.py check` and `python manage.py test` (uses fast local SQLite by default).
- **Mobile (`teamly-mobile/`):** from `teamly-mobile/`, run `npm run lint`, `npm run typecheck`, and `npm test`.
- **PR gate (`.github/scripts/`):** when `.github/scripts/` exists and has touched files, run `python -m unittest discover -s .github/scripts -p "test_*.py"`.
- **Docs-only diff:** no stack checks; note that the change is docs-only.

A non-zero exit or a failing test is a hard failure: stop, report the command and its output, and do not push.

## 3. Read-only review and doc sync

- Run the `code-review` skill against `<base>` (three-dot diff). It stays read-only: it must not edit files.
- Run the `doc-sync` skill with the same base. It may edit Tier 1/factual docs only.
- Abort on hard `Standards` or `Spec` violations. Judgement-call smells and `### Needs Human Decision` flags do not block.

## 4. Commit verified doc fixes

If `doc-sync` edited docs:

1. `but diff` for the touched paths or IDs.
2. `but commit -b <head> -m "docs: sync <area> for <branch>" <paths-or-ids>`.

Commit only the doc paths `doc-sync` touched; leave unrelated uncommitted work alone. If no docs changed, skip this step.

## 5. Compose the PR body

Use the `pr` skill template: `## Summary` (with an optional `Closes #<n>` line), `## Evidence`, `## Doc Sync`, `## Merge Danger`. Paste the exact `## Doc Sync` block `doc-sync` returned, including any `### Needs Human Decision` bullets.

Write the body outside the repo, using a slug where `/` becomes `-`:

- Windows: `$env:TEMP/teamly-pr-<branch-slug>.md` — **must be UTF-8 without BOM** (never use PowerShell 5.1 `Set-Content -Encoding UTF8` / `Out-File -Encoding utf8`, which prepend `\ufeff` and break `## Summary` in `pr_gate.py`; use your file-write tool or `[System.IO.File]::WriteAllText($path, $body, [System.Text.UTF8Encoding]::new($false))`).
- POSIX: `/tmp/teamly-pr-<branch-slug>.md`

Never write the body inside the repo: the next `but commit` would capture it.

## 6. Push and open the Draft PR

1. Confirm target repo is `yerdnarthc/teamly` (`gh repo view --json nameWithOwner --jq .nameWithOwner`).
2. `but push <head>`
3. `gh pr create --draft --base <base> --head <head> --title "<title>" --body-file <scratch-file>`

Do not use `but pr new`: `refs/heads/gitbutler/target` currently points at `main`'s commit, so it would target the wrong base for feature PRs.

Do not run `gh pr ready` or `gh pr merge`. Report the PR URL, the base, the checks that ran, and any `### Needs Human Decision` flags, then stop.

## Failure handling

- Check, test, or review failure → stop before push; report the failing command and output.
- Push failure → report the error; do not retry with raw `git push`.
- PR creation failure → keep the branch pushed and the scratch body, report the `gh` error, and stop. Do not fall back to `but pr new`.
