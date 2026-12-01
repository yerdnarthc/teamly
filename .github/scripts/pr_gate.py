from __future__ import annotations

import os
import re
import subprocess
import sys
from collections.abc import Iterator
from pathlib import Path, PurePosixPath

REQUIRED_SECTIONS = ("Summary", "Evidence", "Doc Sync", "Merge Danger")
TRIVIAL_NO_DOC_REASONS = {
    "small change",
    "docs unchanged",
    "no changes",
    "none",
    "n/a",
}
PLACEHOLDER_BLAST_RADII = {"tbd", "todo"}

OPEN_BACKTICK_FENCE_RE = re.compile(r"^\s*(`{3,})[^`]*$")
OPEN_TILDE_FENCE_RE = re.compile(r"^\s*(~{3,}).*$")
H2_RE = re.compile(r"^##\s+(.+?)\s*$")
H3_RE = re.compile(r"^###\s+(.+?)\s*$")
HTML_COMMENT_RE = re.compile(r"<!--.*?-->", re.DOTALL)
DOOR_RE = re.compile(r"^\s*(?:\*\*)?Door(?:\*\*)?:(?:\*\*)?\s*(.*)$", re.IGNORECASE)
DOOR_VALUE_RE = re.compile(r"^(one-way|two-way)(?:\s|$|[.,;:(—])", re.IGNORECASE)
BLAST_RADIUS_RE = re.compile(
    r"^\s*(?:\*\*)?Blast Radius(?:\*\*)?:(?:\*\*)?\s*(.*)$", re.IGNORECASE
)
NO_DOC_RE = re.compile(
    r"^\s*(?:[-*]\s+)?(?:\*\*)?No doc updates required(?:\*\*)?:(?:\*\*)?\s*(.*)$",
    re.IGNORECASE,
)
BULLET_RE = re.compile(r"^\s*[-*]\s+(.+)$")
LEADING_BACKTICK_RE = re.compile(r"^`([^`\r\n]+)`")
WINDOWS_DRIVE_RE = re.compile(r"^[A-Za-z]:")


def _iter_lines_with_code_state(
    text: str, *, keepends: bool = False
) -> Iterator[tuple[str, bool]]:
    """Yield (line, is_code_line) following CommonMark §4.5 fenced code rules."""
    active_fence: tuple[str, int] | None = None

    for line in text.splitlines(keepends=keepends):
        raw = line.rstrip("\r\n")
        if active_fence is None:
            match = OPEN_BACKTICK_FENCE_RE.match(raw) or OPEN_TILDE_FENCE_RE.match(raw)
            if match:
                marker = match.group(1)
                active_fence = (marker[0], len(marker))
                yield (line, True)
                continue
            yield (line, False)
        else:
            char, length = active_fence
            if re.match(rf"^\s*{re.escape(char)}{{{length},}}\s*$", raw):
                active_fence = None
            yield (line, True)


def strip_html_comments_outside_fences(text: str) -> str:
    """Strip HTML comments (including multi-line) while preserving fenced code blocks."""
    segments: list[tuple[bool, list[str]]] = []

    for line, is_code in _iter_lines_with_code_state(text, keepends=True):
        if not segments or segments[-1][0] != is_code:
            segments.append((is_code, [line]))
        else:
            segments[-1][1].append(line)

    out: list[str] = []
    for is_code, lines in segments:
        chunk = "".join(lines)
        out.append(chunk if is_code else HTML_COMMENT_RE.sub("", chunk))
    return "".join(out)


def parse_h2_sections(clean_text: str) -> tuple[dict[str, str], list[str]]:
    """Parse level-2 markdown headings outside fenced code blocks."""
    sections: dict[str, list[str]] = {}
    duplicates: list[str] = []
    current_heading: str | None = None

    for line, is_code in _iter_lines_with_code_state(clean_text):
        if not is_code:
            match = H2_RE.match(line)
            if match:
                heading = match.group(1).strip()
                if heading in sections:
                    duplicates.append(heading)
                else:
                    sections[heading] = []
                current_heading = heading
                continue
        if current_heading is not None:
            sections[current_heading].append(line)

    return ({k: "\n".join(v).strip() for k, v in sections.items()}, duplicates)


def validate_merge_danger(section_body: str) -> list[str]:
    errors: list[str] = []
    door_value: str | None = None
    blast_value: str | None = None

    for line, is_code in _iter_lines_with_code_state(section_body):
        if is_code:
            continue
        door_match = DOOR_RE.match(line)
        if door_match and door_value is None:
            door_value = door_match.group(1).strip()
        blast_match = BLAST_RADIUS_RE.match(line)
        if blast_match and blast_value is None:
            blast_value = blast_match.group(1).strip()

    if not door_value:
        errors.append(
            'Section "## Merge Danger" must specify "**Door:** one-way" or "**Door:** two-way".'
        )
    elif not DOOR_VALUE_RE.match(door_value):
        errors.append(
            f'Invalid "**Door:**" value "{door_value}" in "## Merge Danger"; expected "one-way" or "two-way".'
        )

    if not blast_value:
        errors.append(
            'Section "## Merge Danger" must specify a non-empty "**Blast Radius:**".'
        )
    else:
        cleaned_blast = blast_value.strip().rstrip(".!").lower()
        if (
            len(re.sub(r"\s+", "", blast_value)) < 2
            or cleaned_blast in PLACEHOLDER_BLAST_RADII
        ):
            errors.append(
                f'Invalid "**Blast Radius:**" value "{blast_value}" in "## Merge Danger".'
            )

    return errors


def _validate_updated_doc_path(
    raw_path: str, changed_files: set[str], repo_root: Path
) -> list[str]:
    errors: list[str] = []
    normalized = raw_path.replace("\\", "/")
    if (
        not normalized
        or WINDOWS_DRIVE_RE.match(raw_path)
        or normalized.startswith(("/", "./"))
        or ".." in PurePosixPath(normalized).parts
    ):
        errors.append(
            f'Invalid path "`{raw_path}`" under "### Updated Docs": must be a repo-relative path without leading "/", "./", or "..".'
        )
        return errors

    if not (repo_root / normalized).is_file():
        errors.append(
            f'Updated doc path "`{normalized}`" does not exist in the repository.'
        )
    if normalized not in changed_files:
        errors.append(
            f'Updated doc path "`{normalized}`" is not in the PR diff (`git diff --name-only`).'
        )
    return errors


def validate_doc_sync(
    section_body: str, changed_files: set[str], repo_root: Path
) -> list[str]:
    errors: list[str] = []
    current_sub: str | None = None
    has_updated_heading = False
    updated_bullet_count = 0
    bullet_format_errors = 0
    has_no_doc_line = False

    for line, is_code in _iter_lines_with_code_state(section_body):
        if is_code:
            continue

        h3_match = H3_RE.match(line)
        if h3_match:
            sub_name = h3_match.group(1).strip().lower()
            current_sub = sub_name
            if sub_name == "updated docs":
                has_updated_heading = True
            continue

        if current_sub != "needs human decision":
            no_doc_match = NO_DOC_RE.match(line)
            if no_doc_match:
                has_no_doc_line = True
                reason = no_doc_match.group(1).strip()
                normalized_reason = reason.rstrip(".!").strip().lower()
                if (
                    len(re.sub(r"\s+", "", reason)) < 10
                    or normalized_reason in TRIVIAL_NO_DOC_REASONS
                ):
                    errors.append(
                        '"No doc updates required:" must include a concrete justification (>=10 non-whitespace characters) tied to the diff.'
                    )
                continue

        if current_sub == "updated docs":
            bullet_match = BULLET_RE.match(line)
            if bullet_match:
                content = bullet_match.group(1).strip()
                path_match = LEADING_BACKTICK_RE.match(content)
                if not path_match:
                    bullet_format_errors += 1
                    errors.append(
                        f'Bullet under "### Updated Docs" must start with a backticked repo-relative path: "{content}".'
                    )
                else:
                    updated_bullet_count += 1
                    errors.extend(
                        _validate_updated_doc_path(
                            path_match.group(1).strip(), changed_files, repo_root
                        )
                    )

    if has_updated_heading and has_no_doc_line:
        errors.append(
            '"## Doc Sync" cannot contain both "### Updated Docs" and "No doc updates required:".'
        )
    elif has_updated_heading and updated_bullet_count == 0 and bullet_format_errors == 0:
        errors.append('"### Updated Docs" must list at least one updated doc path.')
    elif not has_updated_heading and not has_no_doc_line:
        errors.append(
            '"## Doc Sync" must include either "### Updated Docs" with backticked paths or "No doc updates required: <reason>".'
        )

    return errors


def validate_pr(body: str, changed_files: set[str], repo_root: Path) -> list[str]:
    clean_text = strip_html_comments_outside_fences(body or "")
    sections, duplicates = parse_h2_sections(clean_text)
    errors: list[str] = []

    for dup in duplicates:
        if dup in REQUIRED_SECTIONS:
            errors.append(f'Duplicate required section: "## {dup}".')

    for heading in REQUIRED_SECTIONS:
        if heading not in sections:
            errors.append(f'Missing required section: "## {heading}".')
        elif not sections[heading].strip():
            errors.append(f'Section "## {heading}" must not be empty.')

    if sections.get("Doc Sync", "").strip():
        errors.extend(validate_doc_sync(sections["Doc Sync"], changed_files, repo_root))

    if sections.get("Merge Danger", "").strip():
        errors.extend(validate_merge_danger(sections["Merge Danger"]))

    return errors


def get_changed_files(base_sha: str, head_sha: str, repo_root: Path) -> set[str]:
    result = subprocess.run(
        ["git", "-c", "core.quotepath=false", "diff", "--name-only", f"{base_sha}...{head_sha}"],
        cwd=repo_root,
        capture_output=True,
        text=True,
        encoding="utf-8",
        check=True,
    )
    return {
        line.strip().replace("\\", "/")
        for line in result.stdout.splitlines()
        if line.strip()
    }


def main() -> int:
    pr_body = os.environ.get("PR_BODY", "")
    base_sha = os.environ.get("BASE_SHA", "").strip()
    head_sha = os.environ.get("HEAD_SHA", "").strip()
    repo_root = Path(os.environ.get("REPO_ROOT", ".")).resolve()

    if not base_sha or not head_sha:
        print(
            "PR Gate error: BASE_SHA and HEAD_SHA environment variables are required.",
            file=sys.stderr,
        )
        return 1

    try:
        changed_files = get_changed_files(base_sha, head_sha, repo_root)
    except subprocess.CalledProcessError as exc:
        print(
            f"PR Gate error: git diff failed ({exc.returncode}): {exc.stderr.strip()}",
            file=sys.stderr,
        )
        return 1

    errors = validate_pr(pr_body, changed_files, repo_root)
    if errors:
        print("PR Gate failed:", file=sys.stderr)
        for err in errors:
            print(f"- {err}", file=sys.stderr)
        return 1

    print("PR Gate passed.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
