# Teamly — Your Timely Academic Assignment Assistant

Teamly is an academic assignment management platform that centralizes coursework from Microsoft Teams Education and manual entries into a single student-controlled workspace, with AI-assisted instruction summaries, adoptable study subtasks, and customizable deadline reminders.

## Architecture (Coexisting Hybrid)

- **Mobile Client (`teamly-mobile/`)**: Expo React Native Android app built with Expo Router, TypeScript, NativeWind v4, TanStack Query, Zustand, and FlashList, authenticating via SimpleJWT (`expo-secure-store`).
- **Backend API & SSR Showcase (`teamly/`)**: Django 6 + Django REST Framework serving versioned REST endpoints under `/api/v1/` alongside coexisting Django template views (`/home/`, `/assignments/`, `/accounts/`, `/admin/`) over shared domain services (`teamly/apps/*`).
- **Async Workers & Email**: Celery + Redis (`CELERY_BROKER_URL`, eager in-process fallback locally/CI) and `django-anymail[resend]` (`RESEND_API_KEY`, console email fallback locally/CI).
- **Database**: Supabase PostgreSQL via `DATABASE_URL` in `teamly/.env`, with local SQLite fallback (`teamly/db.sqlite3`).

## Repository Layout

```text
teamly/                   # Repo root
  teamly/                 # Django + DRF backend (run manage.py from here)
    apps/                 # Vertical domain slices (accounts, academic, assignments, ai_assistant, notifications, profile, sync)
    teamly/               # settings.py, urls.py, celery.py, wsgi.py
    templates/            # Shared base.html + SSR feature templates
    static/               # Feature-scoped static assets
    .env.example          # Backend env template (copy to teamly/.env)
    Procfile              # PaaS release, web (gunicorn), worker, and beat processes
    Dockerfile            # Production container image for Gunicorn web runtime
  teamly-mobile/          # Expo React Native client
    app/                  # Expo Router screens and layouts
    src/                  # Components, constants, hooks, schemas, services, stores (@/*)
    __tests__/            # Jest + RNTL test suites
    .maestro/             # Maestro Android E2E flows
    .env.example          # Mobile env template (copy to teamly-mobile/.env)
  docs/                   # PROJECT_CONTEXT.md, TECH_STACK.md, adr/, agents/, diagrams/
  DESIGN.md               # Authoritative Soft Minimalist visual design tokens & rules
  PRODUCT.md              # Product positioning, capabilities, and constraints
  GLOSSARY.md             # Canonical domain vocabulary
  CHANGELOG.md            # Generated release changelog (cliff.toml)
```

## Setup & Run

### Backend (`teamly/`)

Prerequisites: Python 3.13+, root `.venv/`.

```powershell
.\.venv\Scripts\Activate.ps1
cd teamly
pip install -r requirements.txt
Copy-Item .env.example .env   # Configure DATABASE_URL, RESEND_API_KEY, CELERY_BROKER_URL (optional for local dev)
python manage.py check
python manage.py check --deploy   # With DEBUG=False, SECRET_KEY, and ALLOWED_HOSTS set
python manage.py migrate
python manage.py runserver 0.0.0.0:8000
```

Optional separate terminal on Windows when `CELERY_BROKER_URL` is configured:

```powershell
.\.venv\Scripts\Activate.ps1
cd teamly
celery -A teamly worker --pool=solo -l info
```

Run backend tests (from `teamly/`, defaults to fast local SQLite even when `DATABASE_URL` is set; set `TEST_USE_POSTGRES=1` to run against PostgreSQL):

```powershell
python manage.py test
```

### Mobile (`teamly-mobile/`)

Prerequisites: Node.js 22+, Android emulator or dev client.

```powershell
cd teamly-mobile
npm install
Copy-Item .env.example .env   # Set EXPO_PUBLIC_API_URL (default: http://10.0.2.2:8000/api/v1)
npx expo start --dev-client
```

Run mobile quality checks & tests (from `teamly-mobile/`):

```powershell
npm run lint -- --max-warnings=0
npm run typecheck
npm test
npx expo-doctor
```

## Environment & Supabase Setup

All backend and mobile configuration templates live in `.env.example` files (never commit `.env`):

- **`teamly/.env.example`**:
  - `DATABASE_URL`: Supabase Session Pooler PostgreSQL connection string (`postgresql://...`; omit for local SQLite fallback).
  - `RESEND_API_KEY` & `DEFAULT_FROM_EMAIL`: Resend transactional email delivery for Account Recovery OTPs (falls back to console backend when unset).
  - `CELERY_BROKER_URL`: Redis / Upstash TLS URL for background task execution (falls back to eager in-process execution when unset).
- **`teamly-mobile/.env.example`**:
  - `EXPO_PUBLIC_API_URL`: Django `/api/v1` base URL (`http://10.0.2.2:8000/api/v1` for Android emulator, LAN IP for physical devices).

After setting `DATABASE_URL` in `teamly/.env`, run `python manage.py check` and `python manage.py migrate` from `teamly/` to provision tables in Supabase PostgreSQL.

## API & Web Surfaces

- **REST API (`/api/v1/`)**:
  - `/api/v1/health/` — Unauthenticated readiness probe verifying database and Redis broker connectivity (`200` / `503`).
  - `/api/v1/auth/` — SimpleJWT token obtain/refresh/blacklist, registration, account preferences (`ThemeMode`), and 3-step OTP **Account Recovery**.
  - `/api/v1/profile/` — Student academic profile and connected Microsoft account status.
  - `/api/v1/assignments/` — Assignment CRUD, filtering/sorting, workload metrics, subtask CRUD & reordering, personal notes, and AI subtask adoption.
  - `/api/v1/academic/` — Enrolled **Subjects** and **Academic Terms**.
  - `/api/v1/assistant/` — AI study workspace, analysis triggers, and feedback ratings.
  - `/api/v1/sync/` — Microsoft Teams synchronization trigger and sync diagnostics/event stream.
  - `/api/v1/notifications/` — **Notification Preferences**, scheduled **Deadline Reminders**, delivery logs, and Expo push device token registration (`/api/v1/notifications/devices/`).
- **SSR Web Views**: `/home/`, `/assignments/`, `/academic/`, `/assistant/`, `/sync/`, `/notifications/`, `/profile/`, `/accounts/`, `/login/`, `/register/`, `/settings/`, and `/admin/`.

## Design & Documentation Pointers

- **Design System**: [DESIGN.md](DESIGN.md) (Teamly — Soft Minimalist; `docs/DESIGN.md` redirects here)
- **Product Rules**: [PRODUCT.md](PRODUCT.md) & [docs/PROJECT_CONTEXT.md](docs/PROJECT_CONTEXT.md)
- **Tech Stack & ADRs**: [docs/TECH_STACK.md](docs/TECH_STACK.md) & `docs/adr/`
- **Domain Glossary**: [GLOSSARY.md](GLOSSARY.md)
- **Agent Conventions**: [AGENTS.md](AGENTS.md) & [teamly-mobile/AGENTS.md](teamly-mobile/AGENTS.md)
