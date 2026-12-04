import datetime
import html
import random
import re
import urllib.parse
from copy import deepcopy
from typing import Any

from django.conf import settings
from django.urls import reverse
from django.utils import timezone

from .models import GraphSandboxState

SANDBOX_ACTIONS: tuple[str, ...] = (
    "drop_assignment",
    "shift_deadline",
    "update_instructions",
    "upgrade_notification",
    "reset",
)


class SandboxMutationError(Exception):
    """Raised when a requested sandbox professor mutation cannot be applied."""

    def __init__(self, code: str, message: str):
        super().__init__(message)
        self.code = code
        self.message = message

_SANDBOX_CLASSES: tuple[dict[str, str], ...] = (
    {
        "id": "edu-class-cs301",
        "displayName": "CS 301 - Data Structures",
        "classCode": "CS 301",
        "externalId": "CS301-2026-A",
        "color": "#2563EB",
    },
    {
        "id": "edu-class-it312",
        "displayName": "IT 312 - Software Engineering",
        "classCode": "IT 312",
        "externalId": "IT312-2026-A",
        "color": "#16A34A",
    },
    {
        "id": "edu-class-math204",
        "displayName": "MATH 204 - Discrete Mathematics",
        "classCode": "MATH 204",
        "externalId": "MATH204-2026-A",
        "color": "#D97706",
    },
    {
        "id": "edu-class-eng201",
        "displayName": "ENG 201 - Technical Writing",
        "classCode": "ENG 201",
        "externalId": "ENG201-2026-A",
        "color": "#7C3AED",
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

_DROP_POOL_ASSIGNMENTS: tuple[dict[str, Any], ...] = (
    {
        "id": "edu-asg-cs301-dijkstra",
        "class_id": "edu-class-cs301",
        "displayName": "Lab 5: Dijkstra Shortest Path Router",
        "instructions": {
            "contentType": "html",
            "content": "<p>Implement Dijkstra's algorithm with a binary min-heap and benchmark sparse graphs.</p>",
        },
        "due_offset_hours": 120,
        "max_points": 100,
        "webUrl": "https://teams.microsoft.com/l/entity/edu-class-cs301/edu-asg-cs301-dijkstra",
        "resources": [
            {
                "@odata.type": "#microsoft.graph.educationAssignmentResource",
                "id": "res-cs301-dijkstra-spec",
                "resource": {
                    "@odata.type": "#microsoft.graph.educationFileResource",
                    "displayName": "Lab_5_Dijkstra_Spec.pdf",
                    "fileUrl": "https://university.sharepoint.com/sites/cs301/Lab_5_Dijkstra_Spec.pdf",
                },
            },
        ],
    },
    {
        "id": "edu-asg-cs301-hashing",
        "class_id": "edu-class-cs301",
        "displayName": "Lab 6: Open Addressing Hash Table",
        "instructions": {
            "contentType": "text",
            "content": "Compare linear probing vs. Robin Hood hashing across load factors 0.5 to 0.9.",
        },
        "due_offset_hours": 156,
        "max_points": 100,
        "webUrl": "https://teams.microsoft.com/l/entity/edu-class-cs301/edu-asg-cs301-hashing",
        "resources": [
            {
                "@odata.type": "#microsoft.graph.educationAssignmentResource",
                "id": "res-cs301-hashing-rubric",
                "resource": {
                    "@odata.type": "#microsoft.graph.educationFileResource",
                    "displayName": "Lab_6_Hash_Table_Rubric.pdf",
                    "fileUrl": "https://university.sharepoint.com/sites/cs301/Lab_6_Hash_Table_Rubric.pdf",
                },
            },
        ],
    },
    {
        "id": "edu-asg-cs301-midterm-prep",
        "class_id": "edu-class-cs301",
        "displayName": "Quiz 2: Amortized Analysis & Heaps",
        "instructions": {
            "contentType": "text",
            "content": "Timed 30-minute online quiz covering potential method and heapify bounds.",
        },
        "due_offset_hours": 84,
        "max_points": 40,
        "webUrl": "https://teams.microsoft.com/l/entity/edu-class-cs301/edu-asg-cs301-midterm-prep",
        "resources": [],
    },
    {
        "id": "edu-asg-it312-api-contract",
        "class_id": "edu-class-it312",
        "displayName": "Lab 2: OpenAPI 3.1 Contract & Mock Server",
        "instructions": {
            "contentType": "html",
            "content": "<p>Author an OpenAPI 3.1 schema for your capstone service and validate sample payloads.</p>",
        },
        "due_offset_hours": 96,
        "max_points": 80,
        "webUrl": "https://teams.microsoft.com/l/entity/edu-class-it312/edu-asg-it312-api-contract",
        "resources": [
            {
                "@odata.type": "#microsoft.graph.educationAssignmentResource",
                "id": "res-it312-openapi-link",
                "resource": {
                    "@odata.type": "#microsoft.graph.educationLinkResource",
                    "displayName": "OpenAPI 3.1 Specification Reference",
                    "link": "https://spec.openapis.org/oas/v3.1.0",
                },
            },
        ],
    },
    {
        "id": "edu-asg-it312-ci-pipeline",
        "class_id": "edu-class-it312",
        "displayName": "Milestone 3: Automated CI & Test Gate",
        "instructions": {
            "contentType": "html",
            "content": "<p>Configure GitHub Actions to run linting, typechecking, and unit tests on every PR.</p>",
        },
        "due_offset_hours": 192,
        "max_points": 120,
        "webUrl": "https://teams.microsoft.com/l/entity/edu-class-it312/edu-asg-it312-ci-pipeline",
        "resources": [
            {
                "@odata.type": "#microsoft.graph.educationAssignmentResource",
                "id": "res-it312-ci-rubric",
                "resource": {
                    "@odata.type": "#microsoft.graph.educationFileResource",
                    "displayName": "CI_Pipeline_Rubric.pdf",
                    "fileUrl": "https://university.sharepoint.com/sites/it312/CI_Pipeline_Rubric.pdf",
                },
            },
        ],
    },
    {
        "id": "edu-asg-it312-usability",
        "class_id": "edu-class-it312",
        "displayName": "Peer Review: Heuristic Usability Evaluation",
        "instructions": {
            "contentType": "text",
            "content": "Evaluate two peer prototypes against Nielsen's 10 usability heuristics.",
        },
        "due_offset_hours": 132,
        "max_points": 50,
        "webUrl": "https://teams.microsoft.com/l/entity/edu-class-it312/edu-asg-it312-usability",
        "resources": [
            {
                "@odata.type": "#microsoft.graph.educationAssignmentResource",
                "id": "res-it312-usability-template",
                "resource": {
                    "@odata.type": "#microsoft.graph.educationWordResource",
                    "displayName": "Usability_Evaluation_Template.docx",
                    "fileUrl": "https://university.sharepoint.com/sites/it312/Usability_Evaluation_Template.docx",
                },
            },
        ],
    },
    {
        "id": "edu-asg-math204-pset4",
        "class_id": "edu-class-math204",
        "displayName": "Problem Set 4: Modular Arithmetic & RSA",
        "instructions": {
            "contentType": "html",
            "content": "<p>Complete modular inverse derivations and verify RSA key generation by hand.</p>",
        },
        "due_offset_hours": 108,
        "max_points": 90,
        "webUrl": "https://teams.microsoft.com/l/entity/edu-class-math204/edu-asg-math204-pset4",
        "resources": [
            {
                "@odata.type": "#microsoft.graph.educationAssignmentResource",
                "id": "res-math204-pset4-spec",
                "resource": {
                    "@odata.type": "#microsoft.graph.educationFileResource",
                    "displayName": "Problem_Set_4_Spec.pdf",
                    "fileUrl": "https://university.sharepoint.com/sites/math204/Problem_Set_4_Spec.pdf",
                },
            },
        ],
    },
    {
        "id": "edu-asg-math204-graph-proofs",
        "class_id": "edu-class-math204",
        "displayName": "Problem Set 5: Planar Graphs & Euler's Formula",
        "instructions": {
            "contentType": "text",
            "content": "Prove K5 and K3,3 non-planarity and solve chromatic polynomial exercises 1-5.",
        },
        "due_offset_hours": 180,
        "max_points": 80,
        "webUrl": "https://teams.microsoft.com/l/entity/edu-class-math204/edu-asg-math204-graph-proofs",
        "resources": [],
    },
    {
        "id": "edu-asg-math204-logic-check",
        "class_id": "edu-class-math204",
        "displayName": "Reading Check: Predicate Logic Quantifiers",
        "instructions": {
            "contentType": "text",
            "content": "Complete the 10-question quantifier negation warm-up before lecture.",
        },
        "due_offset_hours": 48,
        "max_points": 20,
        "webUrl": "https://teams.microsoft.com/l/entity/edu-class-math204/edu-asg-math204-logic-check",
        "resources": [],
    },
    {
        "id": "edu-asg-eng201-proposal",
        "class_id": "edu-class-eng201",
        "displayName": "Capstone Proposal: Executive Summary Draft",
        "instructions": {
            "contentType": "html",
            "content": "<p>Draft a one-page executive summary targeting non-technical stakeholders.</p>",
        },
        "due_offset_hours": 96,
        "max_points": 75,
        "webUrl": "https://teams.microsoft.com/l/entity/edu-class-eng201/edu-asg-eng201-proposal",
        "resources": [
            {
                "@odata.type": "#microsoft.graph.educationAssignmentResource",
                "id": "res-eng201-proposal-template",
                "resource": {
                    "@odata.type": "#microsoft.graph.educationWordResource",
                    "displayName": "Executive_Summary_Template.docx",
                    "fileUrl": "https://university.sharepoint.com/sites/eng201/Executive_Summary_Template.docx",
                },
            },
        ],
    },
    {
        "id": "edu-asg-eng201-runbook",
        "class_id": "edu-class-eng201",
        "displayName": "Technical Lab: Incident Response Runbook",
        "instructions": {
            "contentType": "text",
            "content": "Write a concise, actionable runbook for triaging a database connection-pool outage.",
        },
        "due_offset_hours": 168,
        "max_points": 100,
        "webUrl": "https://teams.microsoft.com/l/entity/edu-class-eng201/edu-asg-eng201-runbook",
        "resources": [
            {
                "@odata.type": "#microsoft.graph.educationAssignmentResource",
                "id": "res-eng201-runbook-rubric",
                "resource": {
                    "@odata.type": "#microsoft.graph.educationFileResource",
                    "displayName": "Runbook_Grading_Rubric.pdf",
                    "fileUrl": "https://university.sharepoint.com/sites/eng201/Runbook_Grading_Rubric.pdf",
                },
            },
        ],
    },
    {
        "id": "edu-asg-eng201-style-audit",
        "class_id": "edu-class-eng201",
        "displayName": "Editing Workshop: Active Voice & Plain Language",
        "instructions": {
            "contentType": "text",
            "content": "Revise the provided 400-word legacy manual excerpt for clarity and conciseness.",
        },
        "due_offset_hours": 72,
        "max_points": 40,
        "webUrl": "https://teams.microsoft.com/l/entity/edu-class-eng201/edu-asg-eng201-style-audit",
        "resources": [],
    },
)

_NOTIFICATION_UPGRADE_ASSIGNMENT: dict[str, Any] = {
    "id": "edu-asg-cs301-lab4-binary-trees",
    "class_id": "edu-class-cs301",
    "displayName": "Lab 4: Binary Trees",
    "instructions": {
        "contentType": "html",
        "content": (
            "<p>Implement binary tree traversals (preorder, inorder, postorder, level-order) "
            "and lowest common ancestor queries with full edge-case coverage.</p>"
        ),
    },
    "due_offset_hours": 96,
    "max_points": 100,
    "webUrl": "https://teams.microsoft.com/l/entity/edu-class-cs301/edu-asg-cs301-lab4-binary-trees",
    "resources": [
        {
            "@odata.type": "#microsoft.graph.educationAssignmentResource",
            "id": "res-cs301-lab4-spec",
            "resource": {
                "@odata.type": "#microsoft.graph.educationFileResource",
                "displayName": "Lab_4_Binary_Trees_Spec.pdf",
                "fileUrl": "https://university.sharepoint.com/sites/cs301/Lab_4_Binary_Trees_Spec.pdf",
            },
        },
        {
            "@odata.type": "#microsoft.graph.educationAssignmentResource",
            "id": "res-cs301-lab4-rubric",
            "resource": {
                "@odata.type": "#microsoft.graph.educationFileResource",
                "displayName": "Lab_4_Binary_Trees_Rubric.pdf",
                "fileUrl": "https://university.sharepoint.com/sites/cs301/Lab_4_Binary_Trees_Rubric.pdf",
            },
        },
    ],
}

_DROP_POOL_BY_ID: dict[str, dict[str, Any]] = {
    item["id"]: item for item in _DROP_POOL_ASSIGNMENTS
}
_ALL_CATALOG_BY_ID: dict[str, dict[str, Any]] = {
    **_BASELINE_BY_ID,
    **_DROP_POOL_BY_ID,
    _NOTIFICATION_UPGRADE_ASSIGNMENT["id"]: _NOTIFICATION_UPGRADE_ASSIGNMENT,
}

_DEADLINE_SHIFT_DELTAS: tuple[int, ...] = (-24, -12, 24, 48, 72)

_INSTRUCTION_ADDONS: tuple[tuple[str, dict[str, Any]], ...] = (
    (
        "Clarification: Include complexity analysis and edge-case test results in your submission.",
        {
            "@odata.type": "#microsoft.graph.educationAssignmentResource",
            "resource": {
                "@odata.type": "#microsoft.graph.educationFileResource",
                "displayName": "Updated_Grading_Rubric.pdf",
                "fileUrl": "https://university.sharepoint.com/sites/shared/Updated_Grading_Rubric_{slug}.pdf",
            },
        },
    ),
    (
        "Update: Added reference checklist and formatting guidelines from today's lecture.",
        {
            "@odata.type": "#microsoft.graph.educationAssignmentResource",
            "resource": {
                "@odata.type": "#microsoft.graph.educationFileResource",
                "displayName": "Submission_Checklist_Spec.pdf",
                "fileUrl": "https://university.sharepoint.com/sites/shared/Submission_Checklist_{slug}.pdf",
            },
        },
    ),
    (
        "Note: Office-hours FAQ link attached below for common setup questions.",
        {
            "@odata.type": "#microsoft.graph.educationAssignmentResource",
            "resource": {
                "@odata.type": "#microsoft.graph.educationLinkResource",
                "displayName": "Course FAQ & Worked Examples",
                "link": "https://university.sharepoint.com/sites/shared/faq/{slug}",
            },
        },
    ),
)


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

    def __init__(
        self,
        user,
        *,
        now: datetime.datetime | None = None,
        demo_base_url: str | None = None,
    ):
        self.user = user
        self._now = now or timezone.now()
        self._demo_base_url = demo_base_url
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
            "displayName": f"1st Sem AY {year}-{year + 1}",
            "startDate": f"{year}-08-15",
            "endDate": f"{year}-12-18",
        }
        return [
            {
                "id": cls["id"],
                "displayName": cls["displayName"],
                "classCode": cls["classCode"],
                "externalId": cls["externalId"],
                "color": cls["color"],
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
        extra_notes = (state.get("instruction_revisions") or {}).get(asg_id)
        if isinstance(extra_notes, str) and extra_notes:
            extra_notes = [extra_notes]
        if isinstance(extra_notes, list):
            for note in extra_notes:
                if not note:
                    continue
                if instructions.get("contentType") == "html":
                    instructions["content"] = f"{instructions['content']}<p>{note}</p>"
                else:
                    instructions["content"] = f"{instructions['content']}\n\n{note}"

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

    def _active_specs_for_class(
        self, class_id: str, state: dict[str, Any]
    ) -> list[dict[str, Any]]:
        return [
            spec
            for spec in _active_assignments_from_state(state)
            if spec["class_id"] == class_id
        ]

    def fetch_class_assignments_delta(
        self, class_id: str, delta_link: str = ""
    ) -> tuple[list[dict[str, Any]], str]:
        sandbox = self._get_state()
        state = sandbox.state or {}
        assignments = [
            self._build_assignment_payload(spec, sandbox)
            for spec in self._active_specs_for_class(class_id, state)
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
        spec = _ALL_CATALOG_BY_ID.get(assignment_id)
        resources: list[dict[str, Any]] = []
        if spec is not None and spec["class_id"] == class_id:
            resources.extend(deepcopy(spec.get("resources") or []))

        added = ((sandbox.state or {}).get("added_resources") or {}).get(
            assignment_id, []
        )
        if isinstance(added, list):
            resources.extend(deepcopy(added))

        for item in resources:
            res_id = item.get("id")
            if isinstance(res_id, str) and resolve_demo_resource(res_id) is not None:
                res_inner = item.get("resource")
                if isinstance(res_inner, dict):
                    url = build_demo_resource_url(res_id, base_url=self._demo_base_url)
                    if "fileUrl" in res_inner:
                        res_inner["fileUrl"] = url
                    if "link" in res_inner:
                        res_inner["link"] = url
        return resources


def _normalized_state(raw_state: Any) -> dict[str, Any]:
    base = default_sandbox_state()
    if isinstance(raw_state, dict):
        for key in base:
            if key in raw_state and raw_state[key] is not None:
                base[key] = deepcopy(raw_state[key])
    return base


def _active_assignments_from_state(state: dict[str, Any]) -> list[dict[str, Any]]:
    active = list(_BASELINE_ASSIGNMENTS)
    for asg_id in state.get("dropped_assignment_ids") or []:
        spec = _DROP_POOL_BY_ID.get(asg_id)
        if spec is not None:
            active.append(spec)
    if state.get("notification_upgrade_enabled"):
        active.append(_NOTIFICATION_UPGRADE_ASSIGNMENT)
    return active


def get_sandbox_status_for_user(
    user, *, now: datetime.datetime | None = None
) -> dict[str, Any]:
    sandbox = get_or_create_sandbox_state(user, now=now)
    state = _normalized_state(sandbox.state)
    dropped_ids = state["dropped_assignment_ids"]
    active = _active_assignments_from_state(state)
    return {
        "enabled": bool(getattr(settings, "TEAMS_DEMO_FALLBACK", False)),
        "revision": sandbox.revision,
        "anchor_at": sandbox.anchor_at.isoformat(),
        "class_count": len(_SANDBOX_CLASSES),
        "baseline_assignment_count": len(_BASELINE_ASSIGNMENTS),
        "active_assignment_count": len(active),
        "dropped_count": len(dropped_ids),
        "remaining_pool_count": max(0, len(_DROP_POOL_ASSIGNMENTS) - len(dropped_ids)),
        "shifted_deadline_count": len(state["deadline_shift_hours"]),
        "updated_instructions_count": len(state["instruction_revisions"]),
        "notification_upgrade_enabled": bool(state["notification_upgrade_enabled"]),
        "last_action": state["last_action"],
    }


def mutate_sandbox_for_user(
    user,
    *,
    action: str,
    seed: int | None = None,
    now: datetime.datetime | None = None,
) -> dict[str, Any]:
    if action not in SANDBOX_ACTIONS:
        raise SandboxMutationError(
            "invalid_action",
            f"Unsupported sandbox action '{action}'.",
        )

    current_now = now or timezone.now()
    sandbox = get_or_create_sandbox_state(user, now=current_now)
    state = _normalized_state(sandbox.state)
    rng = random.Random(seed) if seed is not None else random.Random()

    target_id: str | None = None
    target_title: str | None = None
    summary = ""

    if action == "drop_assignment":
        already_dropped = set(state["dropped_assignment_ids"])
        remaining = [
            spec for spec in _DROP_POOL_ASSIGNMENTS if spec["id"] not in already_dropped
        ]
        if not remaining:
            raise SandboxMutationError(
                "pool_exhausted",
                "All curated pool assignments have already been dropped. Reset the sandbox to start over.",
            )
        chosen = rng.choice(remaining)
        state["dropped_assignment_ids"].append(chosen["id"])
        target_id = chosen["id"]
        target_title = chosen["displayName"]
        summary = f"Dropped new assignment '{target_title}'."

    elif action == "shift_deadline":
        candidates = [
            spec
            for spec in _active_assignments_from_state(state)
            if spec.get("due_offset_hours") is not None
        ]
        chosen = rng.choice(candidates)
        delta_hours = rng.choice(_DEADLINE_SHIFT_DELTAS)
        target_id = chosen["id"]
        target_title = chosen["displayName"]
        prev_shift = int(state["deadline_shift_hours"].get(target_id, 0))
        state["deadline_shift_hours"][target_id] = prev_shift + delta_hours
        direction = f"+{delta_hours}h" if delta_hours > 0 else f"{delta_hours}h"
        summary = f"Shifted deadline for '{target_title}' by {direction}."

    elif action == "update_instructions":
        candidates = _active_assignments_from_state(state)
        chosen = rng.choice(candidates)
        note, resource_template = rng.choice(_INSTRUCTION_ADDONS)
        target_id = chosen["id"]
        target_title = chosen["displayName"]

        revisions = state["instruction_revisions"].get(target_id)
        if not isinstance(revisions, list):
            revisions = [revisions] if revisions else []
        revisions.append(f"[Rev {sandbox.revision + 1}] {note}")
        state["instruction_revisions"][target_id] = revisions

        slug = f"{target_id}-r{sandbox.revision + 1}"
        new_res = deepcopy(resource_template)
        res_inner = new_res["resource"]
        addon_key = _addon_key_for_resource(res_inner)
        new_res["id"] = f"res-addon-{addon_key}-{slug}"
        if "fileUrl" in res_inner:
            res_inner["fileUrl"] = build_demo_resource_url(new_res["id"])
        if "link" in res_inner:
            res_inner["link"] = build_demo_resource_url(new_res["id"])

        added = state["added_resources"].get(target_id)
        if not isinstance(added, list):
            added = []
        added.append(new_res)
        state["added_resources"][target_id] = added
        summary = (
            f"Updated instructions and attached '{res_inner['displayName']}' "
            f"for '{target_title}'."
        )

    elif action == "upgrade_notification":
        state["notification_upgrade_enabled"] = True
        target_id = _NOTIFICATION_UPGRADE_ASSIGNMENT["id"]
        target_title = _NOTIFICATION_UPGRADE_ASSIGNMENT["displayName"]
        summary = (
            "Enabled authoritative Graph fixture for 'CS 301 - Data Structures' / "
            f"'{target_title}'."
        )

    elif action == "reset":
        state = default_sandbox_state()
        summary = "Reset offline Graph sandbox to baseline state."

    sandbox.revision += 1
    state["last_action"] = {
        "action": action,
        "summary": summary,
        "target_assignment_id": target_id,
        "target_title": target_title,
        "revision": sandbox.revision,
        "at": current_now.isoformat(),
    }
    sandbox.state = state
    sandbox.save(update_fields=["revision", "state", "updated_at"])

    return {
        "action": action,
        "summary": summary,
        "sandbox": get_sandbox_status_for_user(user, now=current_now),
    }


_ADDON_KEY_TEMPLATES: dict[str, tuple[str, str]] = {
    "rubric": (
        "Updated_Grading_Rubric.pdf",
        "Clarification: Include complexity analysis and edge-case test results in your submission.",
    ),
    "checklist": (
        "Submission_Checklist_Spec.pdf",
        "Update: Added reference checklist and formatting guidelines from today's lecture.",
    ),
    "faq": (
        "Course FAQ & Worked Examples",
        "Note: Office-hours FAQ link attached below for common setup questions.",
    ),
}
_ADDON_SLUG_RE = re.compile(
    r"^res-addon-(?:(?P<key>rubric|checklist|faq)-)?(?P<target_id>.+)-r(?P<rev>\d+)$"
)
_CLASS_BY_ID: dict[str, dict[str, Any]] = {
    cls["id"]: cls for cls in _SANDBOX_CLASSES
}


def _addon_key_for_resource(res_inner: dict[str, Any]) -> str:
    name = (res_inner.get("displayName") or "").lower()
    if "rubric" in name:
        return "rubric"
    if "checklist" in name:
        return "checklist"
    return "faq"


def _strip_html(raw: str) -> str:
    return re.sub(r"<[^>]+>", " ", raw).strip()


def _build_static_demo_resources() -> dict[str, dict[str, str]]:
    catalog: dict[str, dict[str, str]] = {}
    for spec in (
        *_BASELINE_ASSIGNMENTS,
        *_DROP_POOL_ASSIGNMENTS,
        _NOTIFICATION_UPGRADE_ASSIGNMENT,
    ):
        cls = _CLASS_BY_ID.get(spec["class_id"], {})
        raw_instr = (spec.get("instructions") or {}).get("content") or ""
        instr_preview = " ".join(_strip_html(raw_instr).split())
        for res in spec.get("resources") or []:
            res_id = res.get("id")
            res_inner = res.get("resource") or {}
            if not res_id:
                continue
            catalog[res_id] = {
                "slug": res_id,
                "title": res_inner.get("displayName") or res_id,
                "assignment_title": spec["displayName"],
                "course_name": cls.get("displayName") or spec["class_id"],
                "summary": instr_preview,
                "odata_type": res_inner.get("@odata.type") or "",
            }
    return catalog


_STATIC_DEMO_RESOURCES = _build_static_demo_resources()


def resolve_demo_resource(slug: str) -> dict[str, str] | None:
    """
    Resolve an allowlisted sandbox resource slug to preview metadata.
    Returns None for unknown slugs without touching the filesystem.
    """
    if slug in _STATIC_DEMO_RESOURCES:
        return _STATIC_DEMO_RESOURCES[slug]

    match = _ADDON_SLUG_RE.match(slug)
    if not match:
        return None
    target_id = match.group("target_id")
    spec = _ALL_CATALOG_BY_ID.get(target_id)
    if spec is None:
        return None

    addon_key = match.group("key") or "rubric"
    title, note = _ADDON_KEY_TEMPLATES[addon_key]
    cls = _CLASS_BY_ID.get(spec["class_id"], {})
    return {
        "slug": slug,
        "title": title,
        "assignment_title": spec["displayName"],
        "course_name": cls.get("displayName") or spec["class_id"],
        "summary": f"[Rev {match.group('rev')}] {note}",
        "odata_type": "#microsoft.graph.educationAssignmentResource",
    }


def build_demo_resource_url(slug: str, *, base_url: str | None = None) -> str:
    """Build a reachable URL for a sandbox demo resource."""
    path = reverse("api_v1_sync:sync-demo-resource", kwargs={"slug": slug})
    if base_url:
        return f"{base_url.rstrip('/')}{path}"
    return f"http://localhost:8000{path}"


def render_demo_resource_html(resource: dict[str, str]) -> str:
    """Render a lightweight, mobile-friendly HTML preview for a sandbox resource."""
    title = html.escape(resource["title"])
    assignment_title = html.escape(resource["assignment_title"])
    course_name = html.escape(resource["course_name"])
    summary = html.escape(resource["summary"] or "Read-only Microsoft Teams assignment resource.")
    slug = html.escape(resource["slug"])
    return (
        "<!DOCTYPE html><html lang=\"en\"><head>"
        "<meta charset=\"utf-8\">"
        "<meta name=\"viewport\" content=\"width=device-width, initial-scale=1\">"
        f"<title>{title}</title>"
        "<style>"
        "body{font-family:system-ui,-apple-system,sans-serif;margin:0;padding:20px;"
        "background:#f8fafc;color:#0f172a;line-height:1.5}"
        "@media(prefers-color-scheme:dark){body{background:#090d16;color:#f8fafc}"
        ".card{background:#0f172a!important;border-color:#1e293b!important}"
        ".muted{color:#94a3b8!important}}"
        ".card{max-width:640px;margin:0 auto;background:#fff;border:1px solid #e2e8f0;"
        "border-radius:16px;padding:20px}"
        ".badge{display:inline-block;font-size:12px;font-weight:600;padding:4px 10px;"
        "border-radius:999px;background:#dbeafe;color:#1d4ed8;margin-bottom:12px}"
        ".muted{color:#475569;font-size:14px}"
        "h1{font-size:20px;margin:0 0 8px}h2{font-size:15px;margin:16px 0 6px}"
        "</style></head><body><div class=\"card\">"
        "<span class=\"badge\">Teams Sandbox Resource</span>"
        f"<h1>{title}</h1>"
        f"<p class=\"muted\">{course_name} / {assignment_title}</p>"
        "<h2>Overview</h2>"
        f"<p>{summary}</p>"
        f"<p class=\"muted\">Resource ID: <code>{slug}</code></p>"
        "</div></body></html>"
    )
