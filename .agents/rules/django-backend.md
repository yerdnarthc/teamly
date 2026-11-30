---
trigger: glob
globs: "**/teamly/**/*.py, **/teamly/**/*.html"
---

# Django Backend Rules

- **Architecture & Vertical Slicing:** Coexisting Hybrid Model — domain apps (`apps.accounts`, `apps.academic`, `apps.assignments`, `apps.ai_assistant`, `apps.sync`, `apps.notifications`) plus SSR slices (`apps.login`, `apps.register`, `apps.home`, `apps.profile`, `apps.user_settings`). Wire URLconfs in `teamly/teamly/urls.py` (`urls.py` for SSR, `urls_api.py` for `/api/v1/`); keep view routing out of project `urls.py`.
- **Service Layer & Data Boundary:** Keep business logic in domain service/queryset modules, out of DRF serializers and views. Sync never overwrites student-owned **Teamly-Managed Data**, and local edits never mutate **External Source Data** (Microsoft Teams Graph fields).
- **Templates & Static Assets:** `TEMPLATES DIRS=[BASE_DIR/'templates']` — HTML lives project-level at `teamly/templates/<feature>/` (shared layout: `teamly/templates/base.html`) and static assets at `teamly/static/{css,js,images}/<feature>/`.
- **Async & Heavy Operations:** Design Microsoft Graph sync and Gemini LLM summarization for Celery + Redis async workers per `docs/TECH_STACK.md`.
- **Settings & Dev Gotchas:** `teamly/.env` `DATABASE_URL` selects Supabase Postgres at runtime (else falls back to `teamly/db.sqlite3`), while `manage.py test` defaults to fast local SQLite unless `TEST_USE_POSTGRES=1` is set; `EMAIL_BACKEND` stays console in dev unless `RESEND_API_KEY` is set; `SECRET_KEY`, `DEBUG` (defaults to `False`), and `ALLOWED_HOSTS` are env-driven (set `DEBUG=True` or `SECRET_KEY` in `teamly/.env` locally); `CACHES` uses Redis when `CELERY_BROKER_URL` is set.
- **Skills & Verification:** Use installed `django-expert` and `django-patterns` skills; run `cd teamly && python manage.py check` and `python manage.py test`.
