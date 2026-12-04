from django.db import transaction
from django.db.models import Max

from .models import Assignment, PersonalNote, Priority, Status, Subtask
from .querysets import expand_priority_codes

_UNSET = object()


def resolve_status(code: str) -> Status:
    """Resolve a status code, auto-provisioning the default NOT_STARTED row if absent."""
    if code == "NOT_STARTED":
        status, _ = Status.objects.get_or_create(
            code="NOT_STARTED", defaults={"label": "Not Started"}
        )
        return status
    try:
        return Status.objects.get(code=code)
    except Status.DoesNotExist as exc:
        raise ValueError(f"Invalid status code: {code}") from exc


def resolve_priority(code: str) -> Priority:
    """Resolve a priority code, auto-provisioning the default MEDIUM row if absent."""
    priority = Priority.objects.filter(code__in=expand_priority_codes(code)).first()
    if priority is None and code in expand_priority_codes("MEDIUM"):
        priority, _ = Priority.objects.get_or_create(
            code="MEDIUM", defaults={"rank": 2}
        )
    if priority is None:
        raise ValueError(f"Invalid priority code: {code}")
    return priority


def create_assignment(
    *,
    user,
    status: Status | None = None,
    priority: Priority | None = None,
    subject=None,
    **fields,
) -> Assignment:
    """Create a student assignment with default status/priority provisioning."""
    resolved_status = status if status is not None else resolve_status("NOT_STARTED")
    resolved_priority = priority if priority is not None else resolve_priority("MEDIUM")
    return Assignment.objects.create(
        user=user,
        status=resolved_status,
        priority=resolved_priority,
        subject=subject,
        **fields,
    )


def update_assignment(
    assignment: Assignment,
    *,
    status=_UNSET,
    priority=_UNSET,
    subject=_UNSET,
    **fields,
) -> Assignment:
    """Update an assignment's fields and save."""
    if status is not _UNSET:
        assignment.status = status
    if priority is not _UNSET:
        assignment.priority = priority
    if subject is not _UNSET:
        assignment.subject = subject
    for attr, val in fields.items():
        setattr(assignment, attr, val)
    assignment.save()
    return assignment


def create_personal_note(*, assignment: Assignment, body: str) -> PersonalNote:
    """Create a student-owned personal note on an assignment."""
    return PersonalNote.objects.create(assignment=assignment, body=body)


def toggle_subtask(subtask: Subtask) -> Subtask:
    """Toggle completion state for a student-owned subtask."""
    subtask.is_done = not subtask.is_done
    subtask.save(update_fields=["is_done"])
    return subtask


def create_subtask(
    *,
    assignment,
    title: str,
    is_done: bool = False,
    sort_order: int | None = None,
) -> Subtask:
    """Create a manual student-owned subtask on an assignment."""
    if sort_order is None:
        max_order = assignment.subtasks.aggregate(max_order=Max("sort_order"))[
            "max_order"
        ]
        sort_order = 0 if max_order is None else max_order + 1
    return Subtask.objects.create(
        assignment=assignment,
        title=title,
        is_done=is_done,
        sort_order=sort_order,
    )


def reorder_assignment_subtasks(*, assignment, subtask_ids) -> list[Subtask]:
    """Validate ownership/uniqueness and atomically update subtask sort_order."""
    if (
        not isinstance(subtask_ids, list)
        or not subtask_ids
        or not all(isinstance(sid, int) and not isinstance(sid, bool) for sid in subtask_ids)
        or len(set(subtask_ids)) != len(subtask_ids)
    ):
        raise ValueError("Provide a non-empty list of unique subtask IDs.")

    subtasks_by_id = {
        st.id: st
        for st in Subtask.objects.filter(assignment=assignment, id__in=subtask_ids)
    }
    if len(subtasks_by_id) != len(subtask_ids):
        raise ValueError("One or more subtasks do not belong to this assignment.")

    ordered_subtasks = []
    for index, sid in enumerate(subtask_ids):
        st = subtasks_by_id[sid]
        st.sort_order = index
        ordered_subtasks.append(st)

    with transaction.atomic():
        Subtask.objects.bulk_update(ordered_subtasks, ["sort_order"])

    return ordered_subtasks
