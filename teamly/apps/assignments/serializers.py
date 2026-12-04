from rest_framework import serializers

from apps.academic.models import Subject
from apps.ai_assistant.models import AiSummary, DeadlineHistory
from .models import Assignment, Attachment, PersonalNote, Priority, Status, Subtask
from .services import (
    create_assignment,
    resolve_priority,
    resolve_status,
    update_assignment,
)


class StatusSerializer(serializers.ModelSerializer):
    class Meta:
        model = Status
        fields = ("id", "code", "label")


class PrioritySerializer(serializers.ModelSerializer):
    class Meta:
        model = Priority
        fields = ("id", "code", "rank")


class SubjectBriefSerializer(serializers.ModelSerializer):
    class Meta:
        model = Subject
        fields = ("id", "name", "color", "teams_group_id")


class SubtaskSerializer(serializers.ModelSerializer):
    class Meta:
        model = Subtask
        fields = ("id", "title", "is_done", "sort_order")
        read_only_fields = ("id",)

    def validate_title(self, value):
        cleaned = (value or "").strip()
        if not cleaned:
            raise serializers.ValidationError("Subtask title cannot be blank.")
        return cleaned


class AiSummaryBriefSerializer(serializers.ModelSerializer):
    class Meta:
        model = AiSummary
        fields = (
            "summary",
            "requirements",
            "deadlines",
            "suggested_subtasks",
            "model",
            "status",
            "error_message",
            "created_at",
        )


class PersonalNoteSerializer(serializers.ModelSerializer):
    class Meta:
        model = PersonalNote
        fields = ("id", "body", "created_at", "updated_at")
        read_only_fields = ("id", "created_at", "updated_at")

    def validate_body(self, value):
        cleaned = (value or "").strip()
        if not cleaned:
            raise serializers.ValidationError("Note body cannot be blank.")
        return cleaned


class AttachmentSerializer(serializers.ModelSerializer):
    class Meta:
        model = Attachment
        fields = ("id", "label", "url_or_drive_id", "kind", "added_by")
        read_only_fields = fields


class DeadlineHistorySerializer(serializers.ModelSerializer):
    class Meta:
        model = DeadlineHistory
        fields = ("id", "old_due", "new_due", "detected_at", "source")
        read_only_fields = fields


class AssignmentListSerializer(serializers.ModelSerializer):
    status = StatusSerializer(read_only=True)
    priority = PrioritySerializer(read_only=True)
    subject = SubjectBriefSerializer(read_only=True)
    subtask_count = serializers.IntegerField(read_only=True)
    completed_subtask_count = serializers.IntegerField(read_only=True)

    class Meta:
        model = Assignment
        fields = (
            "id",
            "title",
            "due_at",
            "source",
            "status",
            "priority",
            "subject",
            "subtask_count",
            "completed_subtask_count",
            "created_at",
            "updated_at",
        )


class AssignmentDetailSerializer(serializers.ModelSerializer):
    status = StatusSerializer(read_only=True)
    priority = PrioritySerializer(read_only=True)
    subject = SubjectBriefSerializer(read_only=True)
    subtasks = SubtaskSerializer(many=True, read_only=True)
    notes = PersonalNoteSerializer(many=True, read_only=True)
    attachments = AttachmentSerializer(many=True, read_only=True)
    deadline_history = serializers.SerializerMethodField()
    ai_summary = serializers.SerializerMethodField()

    class Meta:
        model = Assignment
        fields = (
            "id",
            "title",
            "instructions",
            "due_at",
            "source",
            "teams_id",
            "teams_url",
            "status",
            "priority",
            "subject",
            "subtasks",
            "notes",
            "attachments",
            "deadline_history",
            "ai_summary",
            "created_at",
            "updated_at",
        )

    def get_deadline_history(self, obj):
        entries = sorted(
            obj.deadline_history.all(),
            key=lambda h: (h.detected_at, h.id),
        )
        return DeadlineHistorySerializer(entries, many=True).data

    def get_ai_summary(self, obj):
        try:
            return AiSummaryBriefSerializer(obj.ai_summary).data
        except Assignment.ai_summary.RelatedObjectDoesNotExist:
            return None


class AssignmentCreateUpdateSerializer(serializers.ModelSerializer):
    EXTERNAL_TEAMS_FIELDS = ("title", "instructions", "due_at")

    subject_id = serializers.IntegerField(required=False, allow_null=True)
    status_code = serializers.CharField(required=False, write_only=True)
    priority_code = serializers.CharField(required=False, write_only=True)

    class Meta:
        model = Assignment
        fields = (
            "id",
            "title",
            "instructions",
            "due_at",
            "subject_id",
            "status_code",
            "priority_code",
        )

    def validate(self, attrs):
        if self.instance is not None and self.instance.source == Assignment.Source.TEAMS:
            errors = {}
            for field in self.EXTERNAL_TEAMS_FIELDS:
                if field in attrs and attrs[field] != getattr(self.instance, field):
                    errors[field] = "External Microsoft Teams fields cannot be modified."
            if errors:
                raise serializers.ValidationError(errors)
        return attrs

    def validate_status_code(self, value):
        try:
            return resolve_status(value)
        except ValueError as exc:
            raise serializers.ValidationError(str(exc)) from exc

    def validate_priority_code(self, value):
        try:
            return resolve_priority(value)
        except ValueError as exc:
            raise serializers.ValidationError(str(exc)) from exc

    def validate_subject_id(self, value):
        if value is None:
            return None
        user = self.context["request"].user
        try:
            return Subject.objects.get(id=value, user=user)
        except Subject.DoesNotExist:
            raise serializers.ValidationError(f"Subject with id {value} not found for current user.")

    def create(self, validated_data):
        return create_assignment(
            user=self.context["request"].user,
            status=validated_data.pop("status_code", None),
            priority=validated_data.pop("priority_code", None),
            subject=validated_data.pop("subject_id", None),
            **validated_data,
        )

    def update(self, instance, validated_data):
        kwargs = {}
        if "status_code" in validated_data:
            kwargs["status"] = validated_data.pop("status_code")
        if "priority_code" in validated_data:
            kwargs["priority"] = validated_data.pop("priority_code")
        if "subject_id" in validated_data:
            kwargs["subject"] = validated_data.pop("subject_id")
        return update_assignment(instance, **kwargs, **validated_data)
