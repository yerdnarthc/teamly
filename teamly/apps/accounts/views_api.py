from rest_framework import generics, permissions, status
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle, SimpleRateThrottle
from rest_framework.views import APIView
from rest_framework_simplejwt.views import (
    TokenBlacklistView,
    TokenObtainPairView,
    TokenRefreshView,
)

from .models import AccountPreference
from .serializers import (
    AccountPreferenceSerializer,
    PasswordResetConfirmSerializer,
    PasswordResetRequestSerializer,
    PasswordResetVerifySerializer,
    RegisterSerializer,
)
from .services import (
    GENERIC_RESET_REQUEST_DETAIL,
    PASSWORD_RESET_SUCCESS_DETAIL,
    InvalidResetCodeError,
    InvalidResetTokenError,
    WeakResetPasswordError,
    confirm_password_reset,
    request_password_reset,
    verify_password_reset_code,
)


class ApiAccountPreferenceView(generics.RetrieveUpdateAPIView):
    permission_classes = [permissions.IsAuthenticated]
    serializer_class = AccountPreferenceSerializer

    def get_object(self):
        pref, _ = AccountPreference.objects.get_or_create(user=self.request.user)
        return pref


class LoginAccountRateThrottle(SimpleRateThrottle):
    """Per-username login throttle so brute-force attempts lock one account without blocking campus NAT peers."""

    scope = "auth_login_account"

    def get_cache_key(self, request, view):
        username = request.data.get("username", "")
        if not isinstance(username, str):
            return None
        ident = username.strip().lower()
        if not ident:
            return None
        return self.cache_format % {"scope": self.scope, "ident": ident}


class ApiTokenObtainPairView(TokenObtainPairView):
    authentication_classes = []
    throttle_classes = [LoginAccountRateThrottle, ScopedRateThrottle]
    throttle_scope = "auth_login"


class ApiRegisterView(generics.CreateAPIView):
    permission_classes = [permissions.AllowAny]
    authentication_classes = []
    serializer_class = RegisterSerializer
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "auth_register"

    def create(self, request, *args, **kwargs):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user = serializer.save()
        return Response(
            {
                "id": user.id,
                "username": user.username,
                "email": user.email,
                "access": user.access,
                "refresh": user.refresh,
            },
            status=status.HTTP_201_CREATED,
        )


class ApiPasswordResetRequestView(APIView):
    permission_classes = [permissions.AllowAny]
    authentication_classes = []
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "password_reset_request"

    def post(self, request):
        serializer = PasswordResetRequestSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        request_password_reset(serializer.validated_data["identifier"])
        return Response(
            {"detail": GENERIC_RESET_REQUEST_DETAIL},
            status=status.HTTP_200_OK,
        )


class ApiPasswordResetVerifyView(APIView):
    permission_classes = [permissions.AllowAny]
    authentication_classes = []
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "password_reset_verify"

    def post(self, request):
        serializer = PasswordResetVerifySerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        try:
            reset_token = verify_password_reset_code(
                identifier=serializer.validated_data["identifier"],
                code=serializer.validated_data["code"],
            )
        except InvalidResetCodeError as exc:
            return Response(
                {"detail": str(exc)},
                status=status.HTTP_400_BAD_REQUEST,
            )
        return Response(
            {"reset_token": reset_token},
            status=status.HTTP_200_OK,
        )


class ApiPasswordResetConfirmView(APIView):
    permission_classes = [permissions.AllowAny]
    authentication_classes = []
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "password_reset_confirm"

    def post(self, request):
        serializer = PasswordResetConfirmSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        try:
            confirm_password_reset(
                reset_token=serializer.validated_data["reset_token"],
                new_password=serializer.validated_data["new_password"],
            )
        except WeakResetPasswordError as exc:
            return Response(
                {"new_password": exc.messages},
                status=status.HTTP_400_BAD_REQUEST,
            )
        except InvalidResetTokenError as exc:
            return Response(
                {"detail": str(exc)},
                status=status.HTTP_400_BAD_REQUEST,
            )
        return Response(
            {"detail": PASSWORD_RESET_SUCCESS_DETAIL},
            status=status.HTTP_200_OK,
        )
