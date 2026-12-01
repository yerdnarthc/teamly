from django.urls import path
from rest_framework_simplejwt.views import (
    TokenBlacklistView,
    TokenRefreshView,
)

from .views_api import (
    ApiAccountPreferenceView,
    ApiPasswordResetConfirmView,
    ApiPasswordResetRequestView,
    ApiPasswordResetVerifyView,
    ApiRegisterView,
    ApiTokenObtainPairView,
)

app_name = "api_v1_auth"

urlpatterns = [
    path("token/", ApiTokenObtainPairView.as_view(), name="token_obtain_pair"),
    path("token/refresh/", TokenRefreshView.as_view(), name="token_refresh"),
    path("token/blacklist/", TokenBlacklistView.as_view(), name="token_blacklist"),
    path("register/", ApiRegisterView.as_view(), name="register"),
    path("preferences/", ApiAccountPreferenceView.as_view(), name="preferences"),
    path(
        "password-reset/request/",
        ApiPasswordResetRequestView.as_view(),
        name="password_reset_request",
    ),
    path(
        "password-reset/verify/",
        ApiPasswordResetVerifyView.as_view(),
        name="password_reset_verify",
    ),
    path(
        "password-reset/confirm/",
        ApiPasswordResetConfirmView.as_view(),
        name="password_reset_confirm",
    ),
]
