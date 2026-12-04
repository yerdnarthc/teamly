<a id="readme-top"></a>

<div align="center">

[![Contributors][contributors-shield]][contributors-url]
[![Forks][forks-shield]][forks-url]
[![Stargazers][stars-shield]][stars-url]
[![Issues][issues-shield]][issues-url]
[![Pull Requests][prs-shield]][prs-url]

</div>

<br />
<div align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/teamly-horizontal-light.svg" />
    <source media="(prefers-color-scheme: light)" srcset="teamly-mobile/assets/brand/teamly-horizontal-color.svg" />
    <img width="320" src="docs/assets/teamly-horizontal-light.svg" alt="Teamly logo" />
  </picture>

  <h3 align="center">Teamly — Your Timely Academic Assignment Assistant</h3>

  <p align="center">
    Centralize coursework from Microsoft Teams Education and manual entries into one student-controlled Android workspace—with assistive Gemini AI summaries, adoptable study subtasks, and timely deadline reminders.
    <br />
    <a href="docs/PROJECT_CONTEXT.md"><strong>Explore the docs »</strong></a>
    <br />
    <br />
    <a href="https://github.com/yerdnarthc/teamly/issues/new?template=bug_report.md">Report Bug</a>
    &middot;
    <a href="https://github.com/yerdnarthc/teamly/issues/new?template=feature_request.md">Request Feature</a>
  </p>
</div>

<details>
  <summary>Table of Contents</summary>
  <ol>
    <li>
      <a href="#about-the-project">About The Project</a>
      <ul>
        <li><a href="#built-with">Built With</a></li>
      </ul>
    </li>
    <li>
      <a href="#getting-started">Getting Started</a>
      <ul>
        <li><a href="#prerequisites">Prerequisites</a></li>
        <li><a href="#installing">Installing</a></li>
        <li><a href="#environment-variables">Environment Variables</a></li>
      </ul>
    </li>
    <li><a href="#running-the-tests">Running the Tests</a></li>
    <li><a href="#usage--api-surfaces">Usage &amp; API Surfaces</a></li>
    <li><a href="#architecture--repository-layout">Architecture &amp; Repository Layout</a></li>
    <li><a href="#deployment">Deployment</a></li>
    <li><a href="#documentation">Documentation</a></li>
  </ol>
</details>

## About The Project

University and college students often track assignments across multiple Microsoft Teams classes while managing personal tasks separately. Lengthy professor prompts bury key requirements, and manually copying tasks into a personal tracker breaks whenever instructions or due dates change.

Teamly unifies Teams-synced coursework and manual assignments in a single **Soft Minimalist** Android app backed by a Django REST API. It strictly separates immutable **External Source Data** (title, instructions, due date, attachments from Microsoft Teams) from **Teamly-Managed Data** (status, priority, subtasks, personal notes, reminders, and AI breakdowns)—so background syncs never overwrite student progress, and AI stays strictly assistive with an explicit disclaimer.

### Built With

* [![Django][Django-shield]][Django-url]
* [![DRF][DRF-shield]][DRF-url]
* [![Celery][Celery-shield]][Celery-url]
* [![Redis][Redis-shield]][Redis-url]
* [![PostgreSQL][Postgres-shield]][Postgres-url]
* [![Expo][Expo-shield]][Expo-url]
* [![React Native][ReactNative-shield]][ReactNative-url]
* [![TypeScript][TypeScript-shield]][TypeScript-url]
* [![Tailwind CSS][Tailwind-shield]][Tailwind-url]
* [![Google Gemini][Gemini-shield]][Gemini-url]

<p align="right">(<a href="#readme-top">back to top</a>)</p>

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

### Environment Variables

All configuration templates live in `.env.example` files (never commit `.env`):

- **`teamly/.env.example`**:
  - `DATABASE_URL` — Supabase Session Pooler PostgreSQL connection string (`postgresql://...`; omit for local SQLite fallback at `teamly/db.sqlite3`).
  - `RESEND_API_KEY` & `DEFAULT_FROM_EMAIL` — Resend transactional email delivery for 3-step OTP Account Recovery (falls back to console email backend when unset).
  - `CELERY_BROKER_URL` — Redis / Upstash TLS URL for background sync, AI extraction, and push reminders (falls back to eager in-process execution when unset).
- **`teamly-mobile/.env.example`**:
  - `EXPO_PUBLIC_API_URL` — Django `/api/v1` base URL (defaults to `http://10.0.2.2:8000/api/v1` for the Android emulator; use your machine's LAN IP for physical devices).

After setting `DATABASE_URL` in `teamly/.env`, run `python manage.py check` and `python manage.py migrate` from `teamly/` to provision tables in Supabase PostgreSQL.

<p align="right">(<a href="#readme-top">back to top</a>)</p>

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

<p align="right">(<a href="#readme-top">back to top</a>)</p>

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

<p align="right">(<a href="#readme-top">back to top</a>)</p>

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
├── docs/                 # Architecture decision records (adr/), guides/, diagrams/, assets/, TECH_STACK.md, PROJECT_CONTEXT.md
├── DESIGN.md             # Authoritative Soft Minimalist visual design tokens & rules
├── PRODUCT.md            # Product positioning, capabilities, and constraints
├── GLOSSARY.md           # Canonical domain vocabulary
└── CHANGELOG.md          # Generated release changelog (cliff.toml)
```

<p align="right">(<a href="#readme-top">back to top</a>)</p>

## Deployment

- **Backend (Railway / Render / Fly.io):** Uses `teamly/Procfile` with four processes:
  - `release`: `python manage.py migrate --noinput` (always run migrations in the release hook, never inside Gunicorn startup)
  - `web`: `gunicorn teamly.wsgi:application --bind 0.0.0.0:${PORT:-8000}`
  - `worker`: `celery -A teamly worker --loglevel=info`
  - `beat`: `celery -A teamly beat --loglevel=info`
- **Mobile (Expo EAS):** Built and distributed via **EAS Build** (`.aab` / `.apk`) and **EAS Update** (OTA).

<p align="right">(<a href="#readme-top">back to top</a>)</p>

## Documentation

- **Design System:** [DESIGN.md](DESIGN.md) (`docs/DESIGN.md` redirects here)
- **Product Rules & Scope:** [PRODUCT.md](PRODUCT.md) & [docs/PROJECT_CONTEXT.md](docs/PROJECT_CONTEXT.md)
- **Tech Stack & ADRs:** [docs/TECH_STACK.md](docs/TECH_STACK.md) & `docs/adr/`
- **Domain Glossary:** [GLOSSARY.md](GLOSSARY.md)
- **Agent Conventions:** [AGENTS.md](AGENTS.md) & [teamly-mobile/AGENTS.md](teamly-mobile/AGENTS.md)
- **Release History:** [CHANGELOG.md](CHANGELOG.md)

<p align="right">(<a href="#readme-top">back to top</a>)</p>

[contributors-shield]: https://img.shields.io/github/contributors/yerdnarthc/teamly.svg?style=for-the-badge
[contributors-url]: https://github.com/yerdnarthc/teamly/graphs/contributors
[forks-shield]: https://img.shields.io/github/forks/yerdnarthc/teamly.svg?style=for-the-badge
[forks-url]: https://github.com/yerdnarthc/teamly/network/members
[stars-shield]: https://img.shields.io/github/stars/yerdnarthc/teamly.svg?style=for-the-badge
[stars-url]: https://github.com/yerdnarthc/teamly/stargazers
[issues-shield]: https://img.shields.io/github/issues/yerdnarthc/teamly.svg?style=for-the-badge
[issues-url]: https://github.com/yerdnarthc/teamly/issues
[prs-shield]: https://img.shields.io/github/issues-pr/yerdnarthc/teamly.svg?style=for-the-badge
[prs-url]: https://github.com/yerdnarthc/teamly/pulls

[Django-shield]: https://img.shields.io/badge/Django-092E20?style=for-the-badge&logo=django&logoColor=white
[Django-url]: https://www.djangoproject.com/
[DRF-shield]: https://img.shields.io/badge/Django_REST-ff1709?style=for-the-badge&logo=django&logoColor=white
[DRF-url]: https://www.django-rest-framework.org/
[Celery-shield]: https://img.shields.io/badge/Celery-37814A?style=for-the-badge&logo=celery&logoColor=white
[Celery-url]: https://docs.celeryq.dev/
[Redis-shield]: https://img.shields.io/badge/Redis-DC382D?style=for-the-badge&logo=redis&logoColor=white
[Redis-url]: https://redis.io/
[Postgres-shield]: https://img.shields.io/badge/Supabase_PostgreSQL-3ECF8E?style=for-the-badge&logo=supabase&logoColor=white
[Postgres-url]: https://supabase.com/
[Expo-shield]: https://img.shields.io/badge/Expo-000020?style=for-the-badge&logo=expo&logoColor=white
[Expo-url]: https://expo.dev/
[ReactNative-shield]: https://img.shields.io/badge/React_Native-20232A?style=for-the-badge&logo=react&logoColor=61DAFB
[ReactNative-url]: https://reactnative.dev/
[TypeScript-shield]: https://img.shields.io/badge/TypeScript-3178C6?style=for-the-badge&logo=typescript&logoColor=white
[TypeScript-url]: https://www.typescriptlang.org/
[Tailwind-shield]: https://img.shields.io/badge/NativeWind_v4-06B6D4?style=for-the-badge&logo=tailwindcss&logoColor=white
[Tailwind-url]: https://www.nativewind.dev/
[Gemini-shield]: https://img.shields.io/badge/Google_Gemini-8E75B2?style=for-the-badge&logo=googlegemini&logoColor=white
[Gemini-url]: https://ai.google.dev/
