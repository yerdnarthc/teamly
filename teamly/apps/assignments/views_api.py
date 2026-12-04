from django.db.models import Prefetch
from rest_framework import permissions, status, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import ValidationError
from rest_framework.generics import get_object_or_404
from rest_framework.pagination import PageNumberPagination
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.ai_assistant.advisor import adopt_suggested_subtask
from apps.ai_assistant.models import DeadlineHistory
from apps.notifications.services import schedule_deadline_reminder
from .models import Assignment, PersonalNote, Subtask
from .serializers import (
    AssignmentCreateUpdateSerializer,
    AssignmentDetailSerializer,
    AssignmentListSerializer,
    PersonalNoteSerializer,
    SubtaskSerializer,
)
from .services import create_subtask, reorder_assignment_subtasks


class AssignmentPagination(PageNumberPagination):
    page_size = 25
    page_size_query_param = "page_size"
    max_page_size = 100


class AssignmentViewSet(viewsets.ModelViewSet):
    permission_classes = [permissions.IsAuthenticated]
    pagination_class = AssignmentPagination

    def _detail_queryset(self):
        return (
            Assignment.objects.for_user(self.request.user)
            .select_related("status", "priority", "subject", "ai_summary")
            .prefetch_related(
                "subtasks",
                Prefetch(
                    "notes",
                    queryset=PersonalNote.objects.order_by("-created_at", "-id"),
                ),
                "attachments",
                Prefetch(
                    "deadline_history",
                    queryset=DeadlineHistory.objects.order_by("detected_at", "id"),
                ),
            )
        )

    def get_queryset(self):
        if self.action == "list":
            params = self.request.query_params
            raw_subject = params.get("subject")
            subject_id = None
            if raw_subject not in (None, ""):
                try:
                    subject_id = int(raw_subject)
                except (TypeError, ValueError):
                    raise ValidationError({"subject": ["Must be a valid integer."]})

            return (
                Assignment.objects.for_user(self.request.user)
                .select_related("status", "priority", "subject")
                .with_subtask_counts()
                .filter_by_params(
                    upcoming=params.get("upcoming") == "true",
                    search_query=params.get("q") or params.get("search") or "",
                    status_code=params.get("status"),
                    subject_id=subject_id,
                    priority_code=params.get("priority"),
                    sort_by=params.get("sort"),
                )
            )
        if self.action == "retrieve":
            return self._detail_queryset()
        return Assignment.objects.for_user(self.request.user).select_related(
            "status", "priority", "subject"
        )

    def get_serializer_class(self):
        if self.action == "list":
            return AssignmentListSerializer
        elif self.action == "retrieve":
            return AssignmentDetailSerializer
        return AssignmentCreateUpdateSerializer

    def create(self, request, *args, **kwargs):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        self.perform_create(serializer)
        detail_instance = self._detail_queryset().get(pk=serializer.instance.pk)
        detail_data = AssignmentDetailSerializer(
            detail_instance, context=self.get_serializer_context()
        ).data
        headers = self.get_success_headers(detail_data)
        return Response(detail_data, status=status.HTTP_201_CREATED, headers=headers)

    def update(self, request, *args, **kwargs):
        partial = kwargs.pop("partial", False)
        instance = self.get_object()
        serializer = self.get_serializer(instance, data=request.data, partial=partial)
        serializer.is_valid(raise_exception=True)
        self.perform_update(serializer)
        detail_instance = self._detail_queryset().get(pk=instance.pk)
        detail_data = AssignmentDetailSerializer(
            detail_instance, context=self.get_serializer_context()
        ).data
        return Response(detail_data, status=status.HTTP_200_OK)

    def perform_create(self, serializer):
        assignment = serializer.save()
        schedule_deadline_reminder(assignment)

    def perform_update(self, serializer):
        prev_due_at = serializer.instance.due_at
        prev_status_id = serializer.instance.status_id
        assignment = serializer.save()
        if assignment.due_at != prev_due_at or assignment.status_id != prev_status_id:
            schedule_deadline_reminder(assignment)

    @action(detail=False, methods=["get"], url_path="metrics")
    def metrics(self, request):
        """
        Consolidated workload metrics for student mobile dashboard:
        total, active, completed, and overdue counts.
        """
        metrics = Assignment.objects.for_user(request.user).workload_metrics()
        return Response(
            {
                "total_count": metrics["total_count"],
                "completed_count": metrics["completed_count"],
                "active_count": metrics["active_count"],
                "overdue_count": metrics["overdue_count"],
            },
            status=status.HTTP_200_OK,
        )

    @action(detail=True, methods=["post"], url_path="adopt-subtask")
    def adopt_subtask(self, request, pk=None):
        """
        Deep Seam: Adopts an individual AI-generated suggested subtask
        and converts it into an authoritative student Subtask checklist record.
        """
        assignment = self.get_object()
        title = request.data.get("title", "").strip()
        if not title:
            return Response(
                {"error": "Title is required to adopt a subtask."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        subtask = adopt_suggested_subtask(assignment=assignment, suggestion_title=title)
        return Response(SubtaskSerializer(subtask).data, status=status.HTTP_201_CREATED)

    @action(detail=True, methods=["post"], url_path="subtasks")
    def subtasks(self, request, pk=None):
        """Creates a manual student-owned subtask on this assignment."""
        assignment = self.get_object()
        serializer = SubtaskSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        subtask = create_subtask(assignment=assignment, **serializer.validated_data)
        return Response(SubtaskSerializer(subtask).data, status=status.HTTP_201_CREATED)

    @action(detail=True, methods=["post"], url_path="subtasks/reorder")
    def reorder_subtasks(self, request, pk=None):
        """Atomically updates subtask sort_order for an owned assignment."""
        assignment = self.get_object()
        try:
            ordered_subtasks = reorder_assignment_subtasks(
                assignment=assignment,
                subtask_ids=request.data.get("subtask_ids"),
            )
        except ValueError as exc:
            return Response(
                {"subtask_ids": [str(exc)]},
                status=status.HTTP_400_BAD_REQUEST,
            )

        return Response(
            SubtaskSerializer(ordered_subtasks, many=True).data,
            status=status.HTTP_200_OK,
        )

    @action(detail=True, methods=["post"], url_path="notes")
    def notes(self, request, pk=None):
        """Creates a student-owned personal note on this assignment."""
        assignment = self.get_object()
        serializer = PersonalNoteSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        note = PersonalNote.objects.create(
            assignment=assignment,
            body=serializer.validated_data["body"],
        )
        return Response(PersonalNoteSerializer(note).data, status=status.HTTP_201_CREATED)


class SubtaskDetailApiView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def _get_owned_subtask(self, user, pk):
        return get_object_or_404(
            Subtask,
            id=pk,
            assignment__user=user,
        )

    def patch(self, request, pk):
        """Updates title, completion state, or sort order for an owned subtask."""
        subtask = self._get_owned_subtask(request.user, pk)
        serializer = SubtaskSerializer(subtask, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response(serializer.data, status=status.HTTP_200_OK)

    def delete(self, request, pk):
        """Deletes an owned subtask."""
        subtask = self._get_owned_subtask(request.user, pk)
        subtask.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


class PersonalNoteDetailApiView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def _get_owned_note(self, user, pk):
        return get_object_or_404(
            PersonalNote,
            id=pk,
            assignment__user=user,
        )

    def patch(self, request, pk):
        """Updates the body of an owned personal note."""
        note = self._get_owned_note(request.user, pk)
        serializer = PersonalNoteSerializer(note, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response(serializer.data, status=status.HTTP_200_OK)

    def delete(self, request, pk):
        """Deletes an owned personal note."""
        note = self._get_owned_note(request.user, pk)
        note.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


class SubtaskToggleApiView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def post(self, request, pk):
        """
        Toggles the completion status of a subtask.
        Ensures user can only toggle subtasks belonging to their own assignments.
        """
        subtask = get_object_or_404(
            Subtask,
            id=pk,
            assignment__user=request.user,
        )
        subtask.is_done = not subtask.is_done
        subtask.save(update_fields=["is_done"])
        return Response(SubtaskSerializer(subtask).data, status=status.HTTP_200_OK)
