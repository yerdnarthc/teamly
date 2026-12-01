from __future__ import annotations

import sys
import tempfile
import unittest
from pathlib import Path

SCRIPTS_DIR = Path(__file__).resolve().parent
REPO_ROOT = SCRIPTS_DIR.parent.parent
if str(SCRIPTS_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPTS_DIR))

import pr_gate  # noqa: E402


def _make_body(
    *,
    summary: str = "Updated `<AuthField />` with `Promise<T>` handling.\n\n```markdown\n## Fake Heading\n```",
    evidence: str = "- **Before:** failing check\n- **After:** all unit tests pass",
    doc_sync: str = "### Updated Docs\n\n- `AGENTS.md` — documented new workflow rule.",
    merge_danger: str = "**Door:** two-way\n\n**Blast Radius:** workflow",
) -> str:
    return (
        f"## Summary\n\n{summary}\n\n"
        f"## Evidence\n\n{evidence}\n\n"
        f"## Doc Sync\n\n{doc_sync}\n\n"
        f"## Merge Danger\n\n{merge_danger}\n"
    )


class PrGateValidationTests(unittest.TestCase):
    def setUp(self) -> None:
        self._tmp = tempfile.TemporaryDirectory()
        self.root = Path(self._tmp.name)
        (self.root / "AGENTS.md").write_text("# Agents\n", encoding="utf-8")
        (self.root / "docs" / "agents").mkdir(parents=True)
        (self.root / "docs" / "agents" / "pr-workflow.md").write_text(
            "# PR Workflow\n", encoding="utf-8"
        )

    def tearDown(self) -> None:
        self._tmp.cleanup()

    def test_valid_updated_docs_and_jsx_in_summary(self) -> None:
        body = _make_body()
        errors = pr_gate.validate_pr(body, {"AGENTS.md"}, self.root)
        self.assertEqual(errors, [])

    def test_valid_no_doc_updates_with_needs_human_decision(self) -> None:
        doc_sync = (
            "No doc updates required: adds unit test coverage for an existing endpoint only.\n\n"
            "### Needs Human Decision\n\n"
            "- `GLOSSARY.md` — consider defining a new product term if exposed in UI."
        )
        body = _make_body(doc_sync=doc_sync)
        errors = pr_gate.validate_pr(body, {"teamly/apps/assignments/test_api.py"}, self.root)
        self.assertEqual(errors, [])

    def test_missing_required_heading_fails(self) -> None:
        body = (
            "## Summary\n\nFix bug\n\n"
            "## Evidence\n\nTests pass\n\n"
            "## Merge Danger\n\n**Door:** two-way\n\n**Blast Radius:** backend\n"
        )
        errors = pr_gate.validate_pr(body, set(), self.root)
        self.assertTrue(any('Missing required section: "## Doc Sync"' in e for e in errors))

    def test_duplicate_doc_sync_heading_fails(self) -> None:
        body = _make_body() + "\n## Doc Sync\n\nNo doc updates required: duplicate section test.\n"
        errors = pr_gate.validate_pr(body, {"AGENTS.md"}, self.root)
        self.assertTrue(any('Duplicate required section: "## Doc Sync"' in e for e in errors))

    def test_unedited_pull_request_template_fails(self) -> None:
        template = (REPO_ROOT / ".github" / "pull_request_template.md").read_text(
            encoding="utf-8"
        )
        errors = pr_gate.validate_pr(template, set(), REPO_ROOT)
        self.assertTrue(any('Section "## Summary" must not be empty.' in e for e in errors))
        self.assertTrue(any('Section "## Evidence" must not be empty.' in e for e in errors))
        self.assertTrue(any('Section "## Doc Sync" must not be empty.' in e for e in errors))
        self.assertTrue(any('"**Door:**' in e for e in errors))
        self.assertTrue(any('"**Blast Radius:**' in e for e in errors))

    def test_hallucinated_doc_path_not_in_diff_fails(self) -> None:
        body = _make_body()
        errors = pr_gate.validate_pr(body, {"teamly/apps/sync/services.py"}, self.root)
        self.assertTrue(any("AGENTS.md" in e and "not in the PR diff" in e for e in errors))

    def test_nonexistent_ghost_path_fails(self) -> None:
        body = _make_body(
            doc_sync="### Updated Docs\n\n- `docs/ghost.md` — nonexistent file."
        )
        errors = pr_gate.validate_pr(body, {"docs/ghost.md"}, self.root)
        self.assertTrue(any("docs/ghost.md" in e and "does not exist" in e for e in errors))

    def test_leading_slash_or_dot_slash_path_rejected(self) -> None:
        body = _make_body(
            doc_sync=(
                "### Updated Docs\n\n"
                "- `./AGENTS.md` — relative dot prefix.\n"
                "- `/AGENTS.md` — leading slash."
            )
        )
        errors = pr_gate.validate_pr(body, {"AGENTS.md"}, self.root)
        self.assertEqual(len(errors), 2)
        self.assertTrue(all("repo-relative path" in e for e in errors))

    def test_symbol_backticks_in_bullet_reason_not_misparsed(self) -> None:
        body = _make_body(
            doc_sync=(
                "### Updated Docs\n\n"
                "- `AGENTS.md` — documents `build_cache_config` and `TESTING` guard."
            )
        )
        errors = pr_gate.validate_pr(body, {"AGENTS.md"}, self.root)
        self.assertEqual(errors, [])

    def test_blank_short_or_trivial_no_doc_updates_fails(self) -> None:
        for reason in ("", "tiny fix", "small change", "docs unchanged."):
            with self.subTest(reason=reason):
                body = _make_body(doc_sync=f"No doc updates required: {reason}")
                errors = pr_gate.validate_pr(body, set(), self.root)
                self.assertTrue(
                    any("concrete justification" in e for e in errors),
                    f"Expected justification error for {reason!r}, got {errors}",
                )

    def test_contradictory_updated_docs_and_no_doc_updates_fails(self) -> None:
        doc_sync = (
            "### Updated Docs\n\n"
            "- `AGENTS.md` — updated rule.\n\n"
            "No doc updates required: contradicts updated docs list."
        )
        body = _make_body(doc_sync=doc_sync)
        errors = pr_gate.validate_pr(body, {"AGENTS.md"}, self.root)
        self.assertTrue(any("cannot contain both" in e for e in errors))

    def test_invalid_or_missing_merge_danger_fields_fail(self) -> None:
        bad_door = _make_body(merge_danger="**Door:** maybe\n\n**Blast Radius:** api")
        errors = pr_gate.validate_pr(bad_door, {"AGENTS.md"}, self.root)
        self.assertTrue(any('Invalid "**Door:**"' in e for e in errors))

        missing_blast = _make_body(merge_danger="**Door:** one-way\n\n**Blast Radius:** ")
        errors = pr_gate.validate_pr(missing_blast, {"AGENTS.md"}, self.root)
        self.assertTrue(any('non-empty "**Blast Radius:**"' in e for e in errors))

    def test_backslash_root_and_traversal_paths_rejected(self) -> None:
        body = _make_body(
            doc_sync=(
                "### Updated Docs\n\n"
                "- `\\etc\\passwd` — backslash root escape.\n"
                "- `..\\outside.md` — backslash traversal."
            )
        )
        errors = pr_gate.validate_pr(body, {"etc/passwd", "../outside.md"}, self.root)
        self.assertEqual(len(errors), 2)
        self.assertTrue(all("repo-relative path" in e for e in errors))

    def test_inline_triple_backticks_and_nested_fences_do_not_hide_headings(self) -> None:
        summary = (
            "```code``` inline token at start of line.\n\n"
            "````markdown\n"
            "```python\n"
            "## Fake Heading\n"
            "```\n"
            "````"
        )
        body = _make_body(summary=summary)
        errors = pr_gate.validate_pr(body, {"AGENTS.md"}, self.root)
        self.assertEqual(errors, [])

    def test_hyphenated_or_slashed_door_values_rejected_and_colon_outside_bold_passes(
        self,
    ) -> None:
        for bad in ("one-way-or-two-way", "two-way/one-way"):
            with self.subTest(bad=bad):
                body = _make_body(merge_danger=f"**Door:** {bad}\n\n**Blast Radius:** ci")
                errors = pr_gate.validate_pr(body, {"AGENTS.md"}, self.root)
                self.assertTrue(any('Invalid "**Door:**"' in e for e in errors))

        body = _make_body(merge_danger="**Door**: two-way\n\n**Blast Radius**: none")
        errors = pr_gate.validate_pr(body, {"AGENTS.md"}, self.root)
        self.assertEqual(errors, [])


if __name__ == "__main__":
    unittest.main()
