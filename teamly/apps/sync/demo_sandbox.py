import datetime
import urllib.parse
from copy import deepcopy
from typing import Any

from django.utils import timezone

from .models import GraphSandboxState

_SANDBOX_CLASSES: tuple[dict[str, str], ...] = (
    {
        "id": "edu-class-cs301",
        "displayName": "CS 301 - Data Structures",
        "classCode": "CS 301",
        "externalId": "CS301-2026-A",
    },
    {
        "id": "edu-class-it312",
        "displayName": "IT 312 - Software Engineering",
        "classCode": "IT 312",
        "externalId": "IT312-2026-A",
    },
    {
        "id": "edu-class-math204",
        "displayName": "MATH 204 - Discrete Mathematics",
        "classCode": "MATH 204",
        "externalId": "MATH204-2026-A",
    },
    {
        "id": "edu-class-eng201",
        "displayName": "ENG 201 - Technical Writing",
        "classCode": "ENG 201",
        "externalId": "ENG201-2026-A",
    },
)

_BASELINE_ASSIGNMENTS: tuple[dict[str, Any], ...] = (
    {
        "id": "edu-asg-cs301-avl",
        "class_id": "edu-class-cs301",
        "displayName": "Lab 3: Balanced AVL Tree Implementation",
        "instructions": {
            "contentType": "html",
            "content": (
                "<p>Implement self-balancing AVL tree insertion and deletion in Python "
                "with O(log n) height invariants and unit tests.</p>"
            ),
        },
        "due_offset_hours": 36,
        "max_points": 100,
        "webUrl": "https://teams.microsoft.com/l/entity/edu-class-cs301/edu-asg-cs301-avl",
        "resources": [
            {
                "@odata.type": "#microsoft.graph.educationAssignmentResource",
                "id": "res-cs301-avl-spec",
                "resource": {
                    "@odata.type": "#microsoft.graph.educationFileResource",
                    "displayName": "AVL_Tree_Lab_Spec.pdf",
                    "fileUrl": "https://university.sharepoint.com/sites/cs301/AVL_Tree_Lab_Spec.pdf",
                },
            },
            {
                "@odata.type": "#microsoft.graph.educationAssignmentResource",
                "id": "res-cs301-avl-rubric",
                "resource": {
                    "@odata.type": "#microsoft.graph.educationFileResource",
                    "displayName": "AVL_Grading_Rubric.pdf",
                    "fileUrl": "https://university.sharepoint.com/sites/cs301/AVL_Grading_Rubric.pdf",
                },
            },
        ],
    },
    {
        "id": "edu-asg-cs301-reading",
        "class_id": "edu-class-cs301",
        "displayName": "Reading Check: Graph Traversal & Shortest Paths",
        "instructions": {
            "contentType": "text",
            "content": "Review CLRS Chapters 22 and 24 before Friday's recitation quiz.",
        },
        "due_offset_hours": 72,
        "max_points": 25,
        "webUrl": "https://teams.microsoft.com/l/entity/edu-class-cs301/edu-asg-cs301-reading",
        "resources": [
            {
                "@odata.type": "#microsoft.graph.educationAssignmentResource",
                "id": "res-cs301-reading-link",
                "resource": {
                    "@odata.type": "#microsoft.graph.educationLinkResource",
                    "displayName": "Visualgo Graph Traversal Interactive Guide",
                    "link": "https://visualgo.net/en/dfsbfs",
                },
            },
        ],
    },
    {
        "id": "edu-asg-it312-srs",
        "class_id": "edu-class-it312",
        "displayName": "Milestone 2: Software Requirements Specification",
        "instructions": {
            "contentType": "html",
            "content": (
                "<p>Submit your team's IEEE 830 SRS document covering functional "
                "requirements, non-functional constraints, and sequence diagrams.</p>"
            ),
        },
        "due_offset_hours": 108,
        "max_points": 150,
        "webUrl": "https://teams.microsoft.com/l/entity/edu-class-it312/edu-asg-it312-srs",
        "resources": [
            {
                "@odata.type": "#microsoft.graph.educationAssignmentResource",
                "id": "res-it312-srs-template",
                "resource": {
                    "@odata.type": "#microsoft.graph.educationWordResource",
                    "displayName": "IEEE_830_SRS_Template.docx",
                    "fileUrl": "https://university.sharepoint.com/sites/it312/IEEE_830_SRS_Template.docx",
                },
            },
            {
                "@odata.type": "#microsoft.graph.educationAssignmentResource",
                "id": "res-it312-srs-rubric",
                "resource": {
                    "@odata.type": "#microsoft.graph.educationFileResource",
                    "displayName": "Milestone_2_Evaluation_Rubric.pdf",
                    "fileUrl": "https://university.sharepoint.com/sites/it312/Milestone_2_Evaluation_Rubric.pdf",
                },
            },
        ],
    },
    {
        "id": "edu-asg-it312-sprint-retro",
        "class_id": "edu-class-it312",
        "displayName": "Group Milestone: Sprint 1 Architecture Walkthrough",
        "instructions": {
            "contentType": "text",
            "content": "Prepare a 10-minute walkthrough of your domain model and API contracts.",
        },
        "due_offset_hours": 168,
        "max_points": 50,
        "webUrl": "https://teams.microsoft.com/l/entity/edu-class-it312/edu-asg-it312-sprint-retro",
        "resources": [
            {
                "@odata.type": "#microsoft.graph.educationAssignmentResource",
                "id": "res-it312-retro-link",
                "resource": {
                    "@odata.type": "#microsoft.graph.educationLinkResource",
                    "displayName": "Architecture Decision Record Guide",
                    "link": "https://adr.github.io/",
                },
            },
        ],
    },
    {
        "id": "edu-asg-math204-pset3",
        "class_id": "edu-class-math204",
        "displayName": "Problem Set 3: Induction & Recurrence Relations",
        "instructions": {
            "contentType": "html",
            "content": (
                "<p>Solve problems 1 through 8 showing full base-case and inductive-step "
                "proofs. Upload a single PDF scan.</p>"
            ),
        },
        "due_offset_hours": 60,
        "max_points": 80,
        "webUrl": "https://teams.microsoft.com/l/entity/edu-class-math204/edu-asg-math204-pset3",
        "resources": [
            {
                "@odata.type": "#microsoft.graph.educationAssignmentResource",
                "id": "res-math204-pset3-spec",
                "resource": {
                    "@odata.type": "#microsoft.graph.educationFileResource",
                    "displayName": "Problem_Set_3_Questions.pdf",
                    "fileUrl": "https://university.sharepoint.com/sites/math204/Problem_Set_3_Questions.pdf",
                },
            },
        ],
    },
    {
        "id": "edu-asg-math204-unscheduled",
        "class_id": "edu-class-math204",
        "displayName": "Optional Practice: Combinatorics & Pigeonhole Principle",
        "instructions": {
            "contentType": "text",
            "content": "Ungraded practice exercises for midterm preparation. No fixed deadline.",
        },
        "due_offset_hours": None,
        "max_points": 0,
        "webUrl": "https://teams.microsoft.com/l/entity/edu-class-math204/edu-asg-math204-unscheduled",
        "resources": [],
    },
    {
        "id": "edu-asg-eng201-whitepaper",
        "class_id": "edu-class-eng201",
        "displayName": "Technical Essay: API Documentation Critique",
        "instructions": {
            "contentType": "html",
            "content": (
                "<p>Write a 1,200-word critique comparing two public REST API developer "
                "portals on clarity, examples, and error-handling guidance.</p>"
            ),
        },
        "due_offset_hours": 144,
        "max_points": 100,
        "webUrl": "https://teams.microsoft.com/l/entity/edu-class-eng201/edu-asg-eng201-whitepaper",
        "resources": [
            {
                "@odata.type": "#microsoft.graph.educationAssignmentResource",
                "id": "res-eng201-template",
                "resource": {
                    "@odata.type": "#microsoft.graph.educationWordResource",
                    "displayName": "Technical_Critique_Template.docx",
                    "fileUrl": "https://university.sharepoint.com/sites/eng201/Technical_Critique_Template.docx",
                },
            },
        ],
    },
)

_BASELINE_BY_ID: dict[str, dict[str, Any]] = {
    item["id"]: item for item in _BASELINE_ASSIGNMENTS
}


def default_sandbox_state() -> dict[str, Any]:
    return {
        "dropped_assignment_ids": [],
        "deadline_shift_hours": {},
        "instruction_revisions": {},
        "added_resources": {},
        "notification_upgrade_enabled": False,
        "last_action": None,
    }


def get_or_create_sandbox_state(
    user, *, now: datetime.datetime | None = None
) -> GraphSandboxState:
    existing = GraphSandboxState.objects.filter(user=user).first()
    if existing is not None:
        return existing

    anchor = (now or timezone.now()).replace(microsecond=0)
    return GraphSandboxState.objects.create(
        user=user,
        anchor_at=anchor,
        revision=1,
        state=default_sandbox_state(),
    )


class OfflineGraphSandboxClient:
    """
    Offline Microsoft Graph v1.0 Education simulator adapter backed by per-user
    persistent GraphSandboxState.
    """

    def __init__(self, user, *, now: datetime.datetime | None = None):
        self.user = user
        self._now = now or timezone.now()
        self._sandbox_state: GraphSandboxState | None = None

    def _get_state(self) -> GraphSandboxState:
        if self._sandbox_state is None:
            self._sandbox_state = get_or_create_sandbox_state(
                self.user, now=self._now
            )
        return self._sandbox_state

    def list_enrolled_classes(self) -> list[dict[str, Any]]:
        sandbox = self._get_state()
        year = sandbox.anchor_at.year
        term_payload = {
            "displayName": f"AY {year}-{year + 1} Term 1",
            "startDate": f"{year}-08-15",
            "endDate": f"{year}-12-20",
        }
        return [
            {
                "id": cls["id"],
                "displayName": cls["displayName"],
                "classCode": cls["classCode"],
                "externalId": cls["externalId"],
                "term": dict(term_payload),
            }
            for cls in _SANDBOX_CLASSES
        ]

    def _build_assignment_payload(
        self, spec: dict[str, Any], sandbox: GraphSandboxState
    ) -> dict[str, Any]:
        state = sandbox.state or {}
        asg_id = spec["id"]

        due_offset = spec.get("due_offset_hours")
        if due_offset is None:
            due_dt_iso = None
        else:
            shift_hours = int((state.get("deadline_shift_hours") or {}).get(asg_id, 0))
            due_dt = sandbox.anchor_at + datetime.timedelta(
                hours=int(due_offset) + shift_hours
            )
            due_dt_iso = due_dt.isoformat()

        instructions = deepcopy(spec["instructions"])
        extra_note = (state.get("instruction_revisions") or {}).get(asg_id)
        if extra_note:
            if instructions.get("contentType") == "html":
                instructions["content"] = f"{instructions['content']}<p>{extra_note}</p>"
            else:
                instructions["content"] = f"{instructions['content']}\n\n{extra_note}"

        return {
            "id": asg_id,
            "classId": spec["class_id"],
            "displayName": spec["displayName"],
            "instructions": instructions,
            "dueDateTime": due_dt_iso,
            "assignDateTime": (
                sandbox.anchor_at - datetime.timedelta(days=2)
            ).isoformat(),
            "status": "assigned",
            "allowLateSubmissions": True,
            "grading": {
                "@odata.type": "#microsoft.graph.educationAssignmentPointsGradeType",
                "maxPoints": spec["max_points"],
            },
            "webUrl": spec["webUrl"],
        }

    def fetch_class_assignments_delta(
        self, class_id: str, delta_link: str = ""
    ) -> tuple[list[dict[str, Any]], str]:
        sandbox = self._get_state()
        assignments = [
            self._build_assignment_payload(spec, sandbox)
            for spec in _BASELINE_ASSIGNMENTS
            if spec["class_id"] == class_id
        ]
        encoded_class_id = urllib.parse.quote(class_id, safe="")
        new_delta_link = (
            f"https://graph.microsoft.com/v1.0/education/classes/{encoded_class_id}"
            f"/assignments/delta?$deltatoken=sandbox-r{sandbox.revision}"
        )
        return assignments, new_delta_link

    def fetch_assignment_resources(
        self, class_id: str, assignment_id: str
    ) -> list[dict[str, Any]]:
        sandbox = self._get_state()
        spec = _BASELINE_BY_ID.get(assignment_id)
        resources: list[dict[str, Any]] = []
        if spec is not None and spec["class_id"] == class_id:
            resources.extend(deepcopy(spec.get("resources") or []))

        added = ((sandbox.state or {}).get("added_resources") or {}).get(
            assignment_id, []
        )
        if isinstance(added, list):
            resources.extend(deepcopy(added))
        return resources
