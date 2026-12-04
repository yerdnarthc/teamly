<p align="center">
  <img width="320" src="teamly-mobile/assets/brand/teamly-horizontal-color.svg" alt="Teamly logo" />
</p>

<h1 align="center">Teamly — Your Timely Academic Assignment Assistant</h1>

<div align="center">

[![GitHub Issues](https://img.shields.io/github/issues/yerdnarthc/teamly.svg)](https://github.com/yerdnarthc/teamly/issues)
[![GitHub Pull Requests](https://img.shields.io/github/issues-pr/yerdnarthc/teamly.svg)](https://github.com/yerdnarthc/teamly/pulls)

</div>

<p align="center">
  Centralize coursework from Microsoft Teams Education and manual entries into one student-controlled Android workspace—with assistive Gemini AI summaries, adoptable study subtasks, and timely deadline reminders.
</p>

---

## Table of Contents

- [About](#about)
- [Getting Started](#getting-started)
- [Running the Tests](#running-the-tests)
- [Usage & API Surfaces](#usage--api-surfaces)
- [Architecture & Repository Layout](#architecture--repository-layout)
- [Deployment](#deployment)
- [Built Using](#built-using)
- [Documentation](#documentation)

## About

University and college students often track assignments across multiple Microsoft Teams classes while managing personal tasks separately. Lengthy professor prompts bury key requirements, and manually copying tasks into a personal tracker breaks whenever instructions or due dates change.

Teamly unifies Teams-synced coursework and manual assignments in a single **Soft Minimalist** Android app backed by a Django REST API. It strictly separates immutable **External Source Data** (title, instructions, due date, attachments from Microsoft Teams) from **Teamly-Managed Data** (status, priority, subtasks, personal notes, reminders, and AI breakdowns)—so background syncs never overwrite student progress, and AI stays strictly assistive with an explicit disclaimer.

## Getting Started

These instructions will get a local copy of Teamly running on your machine for development and testing. See [Deployment](#deployment) for production hosting notes.

### Prerequisites

- **Backend:** Python 3.13+ (with a root `.venv/`)
- **Mobile:** Node.js 22+ and an Android emulator or physical Android device (Expo Dev Client)
- **Optional Cloud Services:** Supabase PostgreSQL (`DATABASE_URL`), Redis (`CELERY_BROKER_URL`), Google Gemini (`GEMINI_API_KEY`), and Resend (`RESEND_API_KEY`). Local development works out of the box with SQLite, eager Celery execution, and console email fallback.

### Installing

#### 1. Backend (`teamly/`)

Create and activate the root Python virtual environment, install dependencies, and start the Django server:

```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
cd teamly
pip install -r requirements.txt
Copy-Item .env.example .env
```

Run system checks, apply database migrations, and start the development server:

```powershell
python manage.py check
python manage.py migrate
python manage.py runserver 0.0.0.0:8000
```

When `CELERY_BROKER_URL` is configured, start a Celery worker in a separate terminal (use `--pool=solo` on Windows):

```powershell
.\.venv\Scripts\Activate.ps1
cd teamly
celery -A teamly worker --pool=solo -l info
```

#### 2. Mobile Client (`teamly-mobile/`)

Install dependencies, configure the API URL, and start Expo:

```powershell
cd teamly-mobile
npm install
Copy-Item .env.example .env
npx expo start --dev-client
```

#### 3. Environment Variables

All configuration templates live in `.env.example` files (never commit `.env`):

- **`teamly/.env.example`**:
  - `DATABASE_URL` — Supabase Session Pooler PostgreSQL connection string (`postgresql://...`; omit for local SQLite fallback at `teamly/db.sqlite3`).
  - `RESEND_API_KEY` & `DEFAULT_FROM_EMAIL` — Resend transactional email delivery for 3-step OTP Account Recovery (falls back to console email backend when unset).
  - `CELERY_BROKER_URL` — Redis / Upstash TLS URL for background sync, AI extraction, and push reminders (falls back to eager in-process execution when unset).
- **`teamly-mobile/.env.example`**:
  - `EXPO_PUBLIC_API_URL` — Django `/api/v1` base URL (defaults to `http://10.0.2.2:8000/api/v1` for the Android emulator; use your machine's LAN IP for physical devices).

After setting `DATABASE_URL` in `teamly/.env`, run `python manage.py check` and `python manage.py migrate` from `teamly/` to provision tables in Supabase PostgreSQL.

## Running the Tests

### Backend Tests

From `teamly/` (defaults to fast local SQLite even when `DATABASE_URL` is set; set `TEST_USE_POSTGRES=1` to test against PostgreSQL):

```powershell
cd teamly
python manage.py check
python manage.py check --deploy   # With DEBUG=False, SECRET_KEY, and ALLOWED_HOSTS set
python manage.py test
```

### Mobile Quality Checks, Unit Tests, and E2E

From `teamly-mobile/`:

```powershell
npm run lint -- --max-warnings=0
npm run typecheck
npm test
npx expo-doctor
```

Android E2E flows live in `teamly-mobile/.maestro/`.

### PR Gate Validator

From the repository root:

```powershell
python -m unittest discover -s .github/scripts -p "test_*.py"
```

## Usage & API Surfaces

Teamly runs as a **Coexisting Hybrid Architecture**: the Expo Android app and Django SSR web showcase share the exact same backend domain services (`teamly/apps/*`).

### REST API (`/api/v1/`)

- `/api/v1/health/` — Unauthenticated readiness probe verifying database and Redis broker connectivity (`200` / `503`).
- `/api/v1/auth/` — SimpleJWT token obtain/refresh/blacklist, registration, account preferences (`ThemeMode`), and 3-step OTP Account Recovery.
- `/api/v1/profile/` — Student academic profile and connected Microsoft account status.
- `/api/v1/assignments/` — Assignment CRUD, filtering/sorting, workload metrics, subtask CRUD & reordering, personal notes, and AI subtask adoption.
- `/api/v1/academic/` — Enrolled **Subjects** and **Academic Terms**.
- `/api/v1/assistant/` — AI study workspace, Gemini analysis triggers, and feedback ratings.
- `/api/v1/sync/` — Microsoft Teams synchronization trigger (Microsoft Graph + Android Notification Capture) and sync diagnostics.
- `/api/v1/notifications/` — Notification preferences, scheduled deadline reminders, delivery logs, and Expo push device token registration (`/api/v1/notifications/devices/`).

### SSR Web Views

`/home/`, `/assignments/`, `/academic/`, `/assistant/`, `/sync/`, `/notifications/`, `/profile/`, `/accounts/`, `/login/`, `/register/`, `/settings/`, and `/admin/`.

## Architecture & Repository Layout

```text
teamly/                   # Repository root
├── teamly/               # Django 6 + DRF backend (always cd here before manage.py)
│   ├── apps/             # Vertical domain slices (accounts, academic, assignments, ai_assistant, notifications, profile, sync)
│   ├── teamly/           # Core settings, URLs, Celery app, and WSGI config
│   ├── templates/        # Shared base.html and SSR feature templates
│   ├── static/           # Feature-scoped CSS and JS assets
│   ├── Procfile          # PaaS release (migrate), web (gunicorn), worker, and beat processes
│   ├── Dockerfile        # Production container image for Gunicorn web runtime
│   └── .env.example      # Backend environment template
├── teamly-mobile/        # Expo React Native Android client
│   ├── app/              # Expo Router file-based screens and layouts
│   ├── src/              # Components, constants, hooks, schemas, services, Zustand stores (@/*)
│   ├── __tests__/        # Jest + React Native Testing Library test suites
│   ├── .maestro/         # Maestro Android E2E test flows
│   └── .env.example      # Mobile environment template
├── docs/                 # Architecture decision records (adr/), guides/, diagrams/, TECH_STACK.md, PROJECT_CONTEXT.md
├── DESIGN.md             # Authoritative Soft Minimalist visual design tokens & rules
├── PRODUCT.md            # Product positioning, capabilities, and constraints
├── GLOSSARY.md           # Canonical domain vocabulary
└── CHANGELOG.md          # Generated release changelog (cliff.toml)
```

## Deployment

- **Backend (Railway / Render / Fly.io):** Uses `teamly/Procfile` with four processes:
  - `release`: `python manage.py migrate --noinput` (always run migrations in the release hook, never inside Gunicorn startup)
  - `web`: `gunicorn teamly.wsgi:application --bind 0.0.0.0:${PORT:-8000}`
  - `worker`: `celery -A teamly worker --loglevel=info`
  - `beat`: `celery -A teamly beat --loglevel=info`
- **Mobile (Expo EAS):** Built and distributed via **EAS Build** (`.aab` / `.apk`) and **EAS Update** (OTA).

## Built Using

- [Django](https://www.djangoproject.com/) & [Django REST Framework](https://www.django-rest-framework.org/) — Backend API & SSR views
- [SimpleJWT](https://django-rest-framework-simplejwt.readthedocs.io/) — Mobile JWT authentication
- [Celery](https://docs.celeryq.dev/) & [Redis](https://redis.io/) — Background sync, AI extraction, and push reminder workers
- [Supabase PostgreSQL](https://supabase.com/) — Production database via Session/Transaction Pooler
- [Expo](https://expo.dev/) & [React Native](https://reactnative.dev/) — Android client (Expo Router, NativeWind v4, TanStack Query, Zustand, FlashList)
- [Microsoft Graph](https://learn.microsoft.com/en-us/graph/) & [Google Gemini](https://ai.google.dev/) — Teams Education sync & assistive study breakdowns

## Documentation

- **Design System:** [DESIGN.md](DESIGN.md) (`docs/DESIGN.md` redirects here)
- **Product Rules & Scope:** [PRODUCT.md](PRODUCT.md) & [docs/PROJECT_CONTEXT.md](docs/PROJECT_CONTEXT.md)
- **Tech Stack & ADRs:** [docs/TECH_STACK.md](docs/TECH_STACK.md) & `docs/adr/`
- **Domain Glossary:** [GLOSSARY.md](GLOSSARY.md)
- **Agent Conventions:** [AGENTS.md](AGENTS.md) & [teamly-mobile/AGENTS.md](teamly-mobile/AGENTS.md)
- **Release History:** [CHANGELOG.md](CHANGELOG.md)
