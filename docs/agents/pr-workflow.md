# PR Workflow & Doc-Sync Contract

Canonical contract for every branch that becomes a pull request in `yerdnarthc/teamly`. Skills read this file; do not fork these rules elsewhere.

Related: `docs/agents/issue-tracker.md` (GitHub issues), `docs/agents/domain.md` (glossary/ADRs), `.agents/skills/pr/SKILL.md` (PR body), `.agents/skills/doc-sync/SKILL.md` (cold-diff auditor), `.agents/skills/open-pr/SKILL.md` (human-invoked Draft PR orchestrator), `.github/pull_request_template.md` (PR template), `.github/workflows/pr-gate.yml` (CI PR gate), `.github/scripts/pr_gate.py` (stdlib PR validator).

## Human-only PR authority

The maintainer owns every remote write and every PR state change. An agent must not push a branch, or open, edit, ready, or merge a PR, unless the maintainer explicitly commands it in the current session.

- Allowed without asking: local branches, local commits, local checks, `git diff` / `git log` inspection.
- Requires an explicit instruction: `but push`, `gh pr create`, PR body edits, `gh pr ready`, `gh pr merge`, closing a PR.
- `open-pr` is user-invoked (`disable-model-invocation: true`) and never self-triggers. It always opens a **Draft** PR. Only the maintainer marks it Ready for Review or merges it.
- An agent workflow never runs `gh pr ready` or `gh pr merge`.

## Base branch and push convention

| Head branch                      | Base                                                       |
| -------------------------------- | ---------------------------------------------------------- |
| `develop` (release)              | `main`                                                     |
| any other feature/fix/docs branch | `develop`                                                  |
| explicit override                | what the maintainer names, unless `head == base` or head is `main` |

- Push with `but push <branch>` (pushes that branch and its ancestors).
- Open with `gh pr create --draft --base <base> --head <branch> --title "<title>" --body-file <scratch-file>`.
- **Do not use `but pr new` for feature PRs.** `refs/heads/gitbutler/target` currently points at `main`'s commit, so `but pr new` would target `main` instead of `develop`. Passing `--base` to `gh pr create` states the base explicitly.
- Write the PR body to an out-of-repo scratch file (for example `$env:TEMP/teamly-pr-<branch-slug>.md` on Windows or `/tmp/teamly-pr-<branch-slug>.md` on POSIX, where `<branch-slug>` replaces `/` with `-`). A body file inside the repo would be captured by the next `but commit`.
- **Windows PowerShell 5.1 UTF-8 BOM trap:** Never write the scratch file with `Set-Content -Encoding UTF8` or `Out-File -Encoding utf8` — PowerShell 5.1 prepends a UTF-8 BOM (`\ufeff`), turning line 1 into `\ufeff## Summary` and failing `pr_gate.py` (`Missing required section: "## Summary"`). Write UTF-8 **without BOM** using your file-write tool or `[System.IO.File]::WriteAllText($path, $body, [System.Text.UTF8Encoding]::new($false))`.
- Refuse to open a PR when `head == base`, when head is `main`, or when the branch has no commits ahead of base.

## Documentation ownership matrix

Four tiers decide what an agent may rewrite while syncing docs.

| Tier | Name                         | Files                                                                                                                       | Agent behavior                                                                                                                       |
| ---- | ---------------------------- | --------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| 1    | Auto-edit                    | `AGENTS.md`, `teamly-mobile/AGENTS.md`, `.agents/rules/*`; factual command/setup/implemented-capability statements in `README.md`, `PRODUCT.md`, `docs/TECH_STACK.md` | Edit only what the branch proves. Every changed statement traces to a live symbol, setting, route, migration, command, or test.      |
| 2    | Human-owned domain & design  | `GLOSSARY.md`, `DESIGN.md`                                                                                                   | Flag only under `### Needs Human Decision`, with concrete suggested text. Never edit.                                                 |
| 3    | Human-owned scope & decisions | `docs/PROJECT_CONTEXT.md`, `docs/adr/*`                                                                                      | Flag only. A scope change or a new/revised ADR is a human decision. Never edit.                                                      |
| 4    | Generated history            | `CHANGELOG.md` (owned by `git-cliff` / `cliff.toml`)                                                                         | Flag only. Never hand-edit.                                                                                                          |

Tier 1 guardrails:

- Never promote planned work from an accepted ADR or an open spec (for example #23, #24) into runtime docs before it is implemented.
- Never churn volatile version tables; point at the manifest or lockfile (`teamly-mobile/package.json`, `teamly/requirements.txt`) instead.
- If a doc statement is already true, leave it alone. Do not rewrite for style.

Repo-local skills under `.agents/skills/` are agent instructions too. When a skill contradicts this contract, the contract wins; update the skill in the same change that owns the behavior. Vendored skills (for example the GitButler `but` skill) are overridden by the matching repo rule instead of being edited.

`GLOSSARY.md` stays strictly Teamly product-domain vocabulary (student/academic concepts). Workflow rules such as this file belong in `docs/agents/`, not in the glossary.

## Cold-Diff Audit (3 rules)

1. **Cold diff first.** Start from `git diff <base>...HEAD` plus a live read of the touched files. Run the audit in a fresh sub-agent when the host supports it; on a single-agent host do a strict cold pass and never rubber-stamp from the implementer's chat memory.
2. **Code-proven claims only.** Every edited or added statement must trace to a live symbol, setting, route, migration, command, or test on the branch. Planned work from ADRs or specs stays out of runtime docs until implemented.
3. **Structured ledger.** Emit exactly one `## Doc Sync` block: `### Updated Docs` bullets that begin with a backticked repo-relative path, or `No doc updates required: <concrete reason tied to the diff>`, plus an optional `### Needs Human Decision`.

## `## Doc Sync` micro-format

The PR body places this section between `## Evidence` and `## Merge Danger`.

When docs changed:

```markdown
## Doc Sync

### Updated Docs

- `AGENTS.md` — added the push/PR guardrail and the workflow pointer.
- `docs/agents/pr-workflow.md` — documented the ownership matrix and PR convention.

### Needs Human Decision

- `GLOSSARY.md` — new term `<term>` may be needed; suggested definition: `<definition>`.
```

When no docs changed:

```markdown
## Doc Sync

No doc updates required: the diff only adds coverage in `teamly/apps/assignments/test_api.py` for an existing endpoint; no documented command, rule, route, or capability changed.
```

Rules:

- Every `### Updated Docs` bullet starts with a backticked repo-relative path (no leading `/`, no `./`).
- The path must exist on the branch and appear in `git diff --name-only <base>...HEAD` once committed before opening the PR.
- `No doc updates required:` needs a concrete reason tied to the diff, not "small change".
- `### Updated Docs` and `No doc updates required:` are mutually exclusive.
- `### Needs Human Decision` may accompany either form and must name the path plus a concrete suggestion.

## Pre-PR gate

`open-pr` runs, in order: base resolution → touched-stack checks → read-only `code-review` → `doc-sync` → commit verified Tier 1 fixes → Draft PR.

- Hard check failures and hard `Standards` / `Spec` violations abort the run.
- Tier 2/3/4 flags do not block; they are carried into `### Needs Human Decision` on the Draft PR.
- `code-review` stays read-only (`Standards` + `Spec`) and must not edit docs. `doc-sync` owns documentation edits.
- `.github/workflows/pr-gate.yml` (`PR Gate`, job `pr-gate`) enforces this contract in CI on `pull_request` (`opened`, `edited`, `reopened`, `synchronize`) targeting `main` and `develop`, separate from `.github/workflows/ci.yml` so PR body edits do not re-run `backend` or `mobile`.
- It runs `python3 -m unittest discover -s .github/scripts -p "test_*.py" -v` and `python3 .github/scripts/pr_gate.py`, validating non-empty, non-duplicate `## Summary`, `## Evidence`, `## Doc Sync`, and `## Merge Danger` (HTML comments stripped outside code fences), `**Door:**` (`one-way`|`two-way`), non-empty `**Blast Radius:**`, and `## Doc Sync` (`### Updated Docs` repo-relative paths verified on disk and in `git diff --name-only <BASE_SHA>...<HEAD_SHA>`, or mutually exclusive `No doc updates required:` >=10 non-whitespace chars).
