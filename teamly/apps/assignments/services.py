from django.db import transaction
from django.db.models import Max

from .models import Subtask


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
