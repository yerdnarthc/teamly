from django.urls import path
from . import views

app_name = "accounts"

urlpatterns = [
    path("", views.accounts_view, name="accounts"),
    path("settings/", views.settings_view, name="settings"),
    path("login/", views.login_view, name="login"),
    path("logout/", views.logout_view, name="logout"),
    path("register/", views.register_view, name="register"),
]

# Backward-compatible SSR URL patterns (ADR-0006)
login_urlpatterns = [
    path("", views.login_view, name="login"),
    path("logout/", views.logout_view, name="logout"),
]

register_urlpatterns = [
    path("", views.register_view, name="register"),
]

user_settings_urlpatterns = [
    path("", views.settings_view, name="settings"),
]
