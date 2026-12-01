from __future__ import annotations

import os
import re
import subprocess
import sys
from pathlib import Path

REQUIRED_SECTIONS = ("Summary", "Evidence", "Doc Sync", "Merge Danger")
TRIVIAL_NO_DOC_REASONS = {
    "small change",
    "docs unchanged",
    "no changes",
    "none",
    "n/a",
}
PLACEHOLDER_BLAST_RADII = {"tbd", "todo", "n/a", "none"}

FENCE_RE = re.compile(r"^\s*(`{3,}|~{3,})")
H2_RE = re.compile(r"^##\s+(.+?)\s*$")
H3_RE = re.compile(r"^###\s+(.+?)\s*$")
HTML_COMMENT_RE = re.compile(r"<!--.*?-->", re.DOTALL)
DOOR_RE = re.compile(r"^\s*(?:\*\*)?Door:(?:\*\*)?\s*(.*)$", re.IGNORECASE)
BLAST_RADIUS_RE = re.compile(
    r"^\s*(?:\*\*)?Blast Radius:(?:\*\*)?\s*(.*)$", re.IGNORECASE
)
NO_DOC_RE = re.compile(
    r"^\s*(?:[-*]\s+)?(?:\*\*)?No doc updates required:(?:\*\*)?\s*(.*)$",
    re.IGNORECASE,
)
BULLET_RE = re.compile(r"^\s*[-*]\s+(.+)$")
LEADING_BACKTICK_RE = re.compile(r"^`([^`\r\n]+)`")
WINDOWS_DRIVE_RE = re.compile(r"^[A-Za-z]:")


def _update_fence_state(
    line: str, active_fence: tuple[str, int] | None
) -> tuple[str, int] | None:
    match = FENCE_RE.match(line)
    if not match:
        return active_fence
    marker = match.group(1)
    char, length = marker[0], len(marker)
    if active_fence is None:
        return (char, length)
    if active_fence[0] == char and length >= active_fence[1]:
        return None
    return active_fence


def strip_html_comments_outside_fences(text: str) -> str:
    """Strip HTML comments (including multi-line) while preserving fenced code blocks."""
    segments: list[tuple[bool, list[str]]] = []
    active_fence: tuple[str, int] | None = None

    for line in text.splitlines(keepends=True):
        in_code = active_fence is not None
        next_fence = _update_fence_state(line, active_fence)
        is_code_line = in_code or (next_fence is not None)
        if not segments or segments[-1][0] != is_code_line:
            segments.append((is_code_line, [line]))
        else:
            segments[-1][1].append(line)
        active_fence = next_fence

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
    active_fence: tuple[str, int] | None = None

    for line in clean_text.splitlines():
        in_code = active_fence is not None
        next_fence = _update_fence_state(line, active_fence)
        if not in_code and next_fence is None:
            match = H2_RE.match(line)
            if match:
                heading = match.group(1).strip()
                if heading in sections:
                    duplicates.append(heading)
                else:
                    sections[heading] = []
                current_heading = heading
                active_fence = next_fence
                continue
        if current_heading is not None:
            sections[current_heading].append(line)
        active_fence = next_fence

    return ({k: "\n".join(v).strip() for k, v in sections.items()}, duplicates)


def validate_merge_danger(section_body: str) -> list[str]:
    errors: list[str] = []
    door_value: str | None = None
    blast_value: str | None = None
    active_fence: tuple[str, int] | None = None

    for line in section_body.splitlines():
        in_code = active_fence is not None
        next_fence = _update_fence_state(line, active_fence)
        if not in_code and next_fence is None:
            door_match = DOOR_RE.match(line)
            if door_match and door_value is None:
                door_value = door_match.group(1).strip()
            blast_match = BLAST_RADIUS_RE.match(line)
            if blast_match and blast_value is None:
                blast_value = blast_match.group(1).strip()
        active_fence = next_fence

    if not door_value:
        errors.append('Section "## Merge Danger" must specify "**Door:** one-way" or "**Door:** two-way".')
    elif not re.match(r"^(one-way|two-way)\b", door_value, re.IGNORECASE):
        errors.append(
            f'Invalid "**Door:**" value "{door_value}" in "## Merge Danger"; expected "one-way" or "two-way".'
        )

    if not blast_value:
        errors.append('Section "## Merge Danger" must specify a non-empty "**Blast Radius:**".')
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
    if (
        raw_path.startswith(("/", "./", ".\\"))
        or WINDOWS_DRIVE_RE.match(raw_path)
        or ".." in Path(raw_path).parts
    ):
        errors.append(
            f'Invalid path "`{raw_path}`" under "### Updated Docs": must be a repo-relative path without leading "/", "./", or "..".'
        )
        return errors

    normalized = raw_path.replace("\\", "/")
    if not (repo_root / normalized).exists():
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
    active_fence: tuple[str, int] | None = None

    for line in section_body.splitlines():
        in_code = active_fence is not None
        next_fence = _update_fence_state(line, active_fence)
        if in_code or next_fence is not None:
            active_fence = next_fence
            continue
        active_fence = next_fence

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
        errors.append(
            '"### Updated Docs" must list at least one updated doc path.'
        )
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
        ["git", "diff", "--name-only", f"{base_sha}...{head_sha}"],
        cwd=repo_root,
        capture_output=True,
        text=True,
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
        print("PR Gate error: BASE_SHA and HEAD_SHA environment variables are required.", file=sys.stderr)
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
