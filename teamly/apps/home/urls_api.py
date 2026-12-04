from django.urls import path

from .views_api import ApiHealthView

app_name = "api_v1_health"

urlpatterns = [
    path("", ApiHealthView.as_view(), name="health"),
]
