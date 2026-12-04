from django.urls import path
from .views_api import (
    DemoSandboxMutateApiView,
    DemoSandboxResourceApiView,
    DemoSandboxStatusApiView,
    MicrosoftAuthUrlApiView,
    MicrosoftCallbackApiView,
    MicrosoftDisconnectApiView,
    NotificationIngestApiView,
    SyncHistoryApiView,
    SyncTeamsApiView,
)

app_name = "api_v1_sync"

urlpatterns = [
    path("teams/", SyncTeamsApiView.as_view(), name="sync-teams"),
    path("history/", SyncHistoryApiView.as_view(), name="sync-history"),
    path("demo/status/", DemoSandboxStatusApiView.as_view(), name="sync-demo-status"),
    path("demo/mutate/", DemoSandboxMutateApiView.as_view(), name="sync-demo-mutate"),
    path(
        "demo/resources/<slug:slug>/",
        DemoSandboxResourceApiView.as_view(),
        name="sync-demo-resource",
    ),
    path(
        "notifications/ingest/",
        NotificationIngestApiView.as_view(),
        name="sync-notifications-ingest",
    ),
    path("microsoft/auth-url/", MicrosoftAuthUrlApiView.as_view(), name="microsoft-auth-url"),
    path("microsoft/callback/", MicrosoftCallbackApiView.as_view(), name="microsoft-callback"),
    path("microsoft/disconnect/", MicrosoftDisconnectApiView.as_view(), name="microsoft-disconnect"),
]
