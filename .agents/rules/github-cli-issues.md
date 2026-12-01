---
trigger: model_decision
description: Guidance for creating or updating GitHub issues in yerdnarthc/teamly using the authenticated gh CLI instead of failing GitHub MCP write forms.
---

# GitHub Issue Creation & Updates

- Use the authenticated `gh` CLI (`gh issue create`, `gh issue edit`, `gh issue comment`, `gh issue close`) for all GitHub issue write operations in `yerdnarthc/teamly`.
- Do not use GitHub MCP `issue_write` — its interactive external form fails to render in Antigravity (`Error while running MCP tool`). Read-only GitHub MCP tools (`issue_read`, `list_issues`, `list_pull_requests`, `pull_request_read`) remain safe to use alongside `gh`.
- On Windows PowerShell, pass multi-line Markdown bodies via `--body-file <path>` (written to a scratch file, never inside the repo working tree) so quoting and newlines stay intact.
- Verify target repo is `yerdnarthc/teamly` (`gh repo view --json nameWithOwner --jq .nameWithOwner`) before the first `gh issue create` of a session, and follow `docs/agents/issue-tracker.md` and `docs/agents/triage-labels.md` for labels and issue conventions.
