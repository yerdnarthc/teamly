# Teamly Production Tech Stack Specification

This document provides the authoritative blueprint for Teamly's production architecture, covering the frontend mobile client, backend REST services, external integration pipelines, data persistence, and cloud infrastructure.

All engineers and AI agents must adhere strictly to these technologies, design patterns, and constraints.

---

## 1. Architectural Overview & System Topology

Teamly operates as a **Coexisting Hybrid Architecture**:
- **Mobile Client**: Production student interface built with React Native and Expo.
- **Backend API**: Headless REST services under `/api/v1/` built with Django REST Framework (DRF).
- **Web Portal / Showcase**: Existing Django template views (`/home/`, `/assignments/`, `/accounts/settings/`, `/admin/`) serving as a desktop/showcase interface sharing the exact same backend service modules.
- **Asynchronous Workers**: Distributed Celery workers with a Redis broker handling Microsoft Graph delta sync, periodic background checks, deadline reminders, and Gemini AI extraction.

```text
┌────────────────────────────────────────────────────────────────────────┐
│                        STUDENT CLIENT SURFACES                         │
│                                                                        │
│   ┌─────────────────────────────────┐   ┌──────────────────────────┐   │
│   │   React Native Expo Mobile App  │   │  Django SSR Web (Hybrid) │   │
│   │   (Expo Router, NativeWind v4,  │   │  (Templates, Base Layout,│   │
│   │   TanStack Query, Zustand)      │   │  Admin, SQL Showcase)    │   │
│   └────────────────┬────────────────┘   └────────────┬─────────────┘   │
└────────────────────┼─────────────────────────────────┼─────────────────┘
                     │ HTTPS / REST                    │ Internal
                     │ (SimpleJWT Bearer)              │ Session Auth
                     ▼                                 ▼
┌────────────────────────────────────────────────────────────────────────┐
│                        DJANGO CORE BACKEND                             │
│                                                                        │
│   ┌─────────────────────────────────┐   ┌──────────────────────────┐   │
│   │     DRF ViewSets & APIViews     │   │    Django Web Views      │   │
│   │       (/api/v1/ endpoints)      │   │  (/assignments/, /home/) │   │
│   └────────────────┬────────────────┘   └────────────┬─────────────┘   │
│                    │                                 │                 │
│                    └────────────────┬────────────────┘                 │
│                                     ▼                                  │
│                     ┌───────────────────────────────┐                  │
│                     │   DEEP DOMAIN SERVICE LAYER   │                  │
│                     │  (apps.assignments, sync,    │                  │
│                     │   accounts, ai_assistant,     │                  │
│                     │   notifications)              │                  │
│                     └───────┬──────────────┬────────┘                  │
└─────────────────────────────┼──────────────┼───────────────────────────┘
                              │              │ Celery Task Dispatch
                              ▼              ▼
┌────────────────────────────────┐  ┌────────────────────────────────────┐
│      PERSISTENT STORAGE        │  │       ASYNC WORKER CLUSTER         │
│                                │  │                                    │
│   Supabase PostgreSQL          │  │   Redis Broker & Result Backend    │
│   (Session / Transaction Pool) │  │                 │                  │
│   - Application Tables         │  │                 ▼                  │
│   - Encrypted OAuth Tokens     │  │   Celery Workers & Celery Beat     │
│   - JWT Token Blacklist        │  │   - Microsoft Graph Sync Worker    │
│                                │  │   - Gemini AI Extraction Pipeline  │
│                                │  │   - Scheduled Deadline Reminders   │
└────────────────────────────────┘  └─────────────────┬──────────────────┘
                                                      │
                                                      ▼
                                    ┌────────────────────────────────────┐
                                    │       EXTERNAL CLOUD SERVICES      │
                                    │                                    │
                                    │   - Microsoft Graph API (OAuth2)   │
                                    │   - Google Gemini API (GenAI SDK)  │
                                    │   - Expo Push Notification Service │
                                    └────────────────────────────────────┘
```

---

## 2. Frontend: React Native & Expo Mobile Client

### 2.1 Core Framework & Tooling
- **Runtime & Tooling**: **Expo** (Managed Workflow with Continuous Native Generation / `expo prebuild`) using **TypeScript** (`strict: true`).
- **Routing & Navigation**: **Expo Router** (File-based routing under `app/` directory).
  - Tabs: `(tabs)/index.tsx` (Assignments), `(tabs)/upcoming.tsx` (Upcoming), `(tabs)/assistant.tsx` (AI Study), `(tabs)/profile.tsx` (Profile).
  - Stacks & Modals: `assignment/[id].tsx`, `assignment/[id]/edit.tsx`, `assignment/new.tsx`, `modal/filter.tsx`, `academic/index.tsx`, `notifications/history.tsx`, `sync/history.tsx`, `developer-tools.tsx`, `login.tsx`, `register.tsx`, `forgot-password/*`.
- **Build & Release**: **Expo Application Services (EAS)**:
  - `EAS Build`: Cloud compilation for Android (`.aab` / `.apk`) and iOS (`.ipa`).
  - `EAS Update`: Live Over-The-Air (OTA) updates for rapid bug fixes without store review.

### 2.2 Styling, Theme & Design Tokens
- **Styling Engine**: **NativeWind v4** (Tailwind CSS for React Native).
- **Design Tokens**: Brand and surface color scales (`brand`, `surface`) configured in `tailwind.config.js` alongside `DESIGN.md` tokens.
- **Theme Synchronization**: Full integration with the user's backend `AccountPreference.theme` (`ThemeMode`: `SYSTEM`, `LIGHT`, `DARK`) via `useThemeStore` and NativeWind color scheme listeners.

### 2.3 State Management & Network Strategy
- **Server State**: **TanStack Query v5 (`@tanstack/react-query`)**:
  - Handles caching, automatic background revalidation, query deduplication, and retry logic.
  - Optimistic mutations for high-frequency actions: toggling subtask completion, updating assignment status, adopting suggested AI subtasks.
- **Client / UI State**: **Zustand**:
  - Lightweight, un-opinionated store for ephemeral UI state (active filter drawer, search queries, offline sync queues).
- **HTTP Client**: Typed Axios instance with request/response interceptors:
  - Automatically attaches `Authorization: Bearer <access_token>` from `expo-secure-store`.
  - Transparently catches `401 Unauthorized`, calls `/api/v1/auth/token/refresh/`, updates the stored token, and retries the original request.

### 2.4 Performance & Mobile UX Libraries
- **Virtualized Lists**: **`@shopify/flash-list`** (Mandatory for assignment lists, activity feeds, and notification logs; strictly avoid standard `FlatList` for feeds).
- **Animation & Sheets**: **`react-native-reanimated`** for motion primitives and transitions, and Expo Router native `formSheet` / `modal` presentations for filter and creation sheets.
- **Form Management**: **`react-hook-form`** with **`zod`** schema validation resolvers.
- **Icons**: **`lucide-react-native`** (consistent icon family matching modern design standards).
- **Device Hardware & System APIs**:
  - `expo-secure-store`: Encrypted keystore/keychain storage for auth tokens.
  - `expo-web-browser` & `expo-auth-session`: Microsoft Entra ID OAuth2 PKCE browser flow using variant custom redirect schemes (`teamly-dev`, `teamly-preview`, `teamly`).
  - `expo-notifications`: Local and remote push notification scheduling.
  - `expo-haptics`: Tactile feedback on milestone completions (e.g., checking off final subtask).
  - Local Expo Android Module (`NotificationListenerService` via Expo Modules API + CNG config plugin — `ADR-0012`): Explicit opt-in Android capture filtered strictly to `com.microsoft.teams` assignment notifications for Student Direct Mode.

---

## 3. Backend: Django 6 REST Services & Core Architecture

### 3.1 Django Core & DRF Configuration
- **Framework**: **Django 6.1+** with Python 3.12+.
- **API Extension**: **Django REST Framework (DRF)**.
- **API Base URL**: All mobile API endpoints are strictly versioned under `/api/v1/`.

### 3.2 Dual Surface (Coexisting Hybrid) Pattern
- **Principle**: Django Views (SSR) and DRF ViewSets are thin presentation adapters over deep domain services.
- **Domain Modules**:
  - `apps.assignments`: Assignment querying, custom QuerySets, lifecycle status transitions, subtask checklists.
  - `apps.sync`: External Teams assignment ingestion (`ingest_subject_assignments`), `SyncReport`, delta reconciliation.
  - `apps.accounts`: Authentication, student profile management, 3-way theme preferences (`AccountPreference`).
  - `apps.ai_assistant`: AI adapter seam (`BaseAiAdapter`, `GeminiAiAdapter`), subtask extraction and adoption.
  - `apps.notifications`: Notification policy rules, schedule reminders (`schedule_deadline_reminder`).
- **Rule**: Never duplicate business logic inside DRF serializers or Django views. Always delegate to the domain service module.

### 3.3 Authentication & Authorization
- **Mobile Auth**: **`djangorestframework-simplejwt`**:
  - `POST /api/v1/auth/token/`: Exchange credentials for access + refresh token.
  - `POST /api/v1/auth/token/refresh/`: Rotate refresh token and issue new access token.
  - `POST /api/v1/auth/token/blacklist/`: Invalidate refresh token upon logout.
- **Token Lifespans**:
  - Access Token: 15–30 minutes (short-lived).
  - Refresh Token: 30 days (with rolling refresh on each use).
- **Web Auth**: Standard secure session cookies with CSRF protection (`django.contrib.auth`).

---

## 4. Asynchronous Processing & Task Queue

### 4.1 Celery & Redis Architecture
- **Task Broker**: **Redis** (Standalone managed instance).
- **Task Worker**: **Celery Worker** running in a dedicated process/dyno.
- **Scheduler**: **Celery Beat** executing recurring background jobs:
  - Periodic assignment synchronization (`apps.sync.tasks.dispatch_periodic_teams_sync`, default `15` minutes via `SYNC_PERIODIC_INTERVAL_MINUTES`).
  - Minute-level deadline reminder dispatch (`apps.notifications.tasks.dispatch_due_notifications`, every `60.0` seconds, dispatching due unsent `Reminder` rows governed by `NotificationPreference.lead_hours` 1–168h via Expo Push Service).

### 4.2 Key Background Tasks
1. `apps.sync.tasks.sync_student_teams_assignments(user_id)`:
   - Fetches new/updated assignments from Microsoft Graph.
   - Executes `ingest_subject_assignments()`.
   - Triggers automated AI extraction for newly detected assignments.
2. `apps.ai_assistant.tasks.generate_assignment_ai_summary(assignment_id)`:
   - Offloads Gemini LLM extraction so user HTTP requests never wait for external AI latency.
3. `apps.notifications.tasks.dispatch_due_notifications()` & `dispatch_new_assignment_push(assignment_id)`:
   - Evaluates due unsent `Reminder` rows (`remind_at <= now`, non-completed assignments, `deadline_enabled=True`) and Graph-synced new assignments, dispatches batched payloads via Expo Push Service (`expo_push.py`) to active `DevicePushToken` records, writes `NotificationLog` rows, and deactivates `DeviceNotRegistered` tokens.

---

## 5. Integrations: Microsoft Graph & Google Gemini

### 5.1 Microsoft Teams Integration (Dual-Mode per `ADR-0012`)

#### Institutional Mode — Microsoft Graph Education API (Primary / Authoritative)
- **Protocol**: OAuth2 Authorization Code Grant with PKCE (public-client mobile custom-scheme redirect without `client_secret` by default; optional `client_secret` only for confidential web redirect deployments).
- **Endpoints**: Microsoft Entra ID work/school authority (`https://login.microsoftonline.com/organizations/oauth2/v2.0` or a configured tenant ID; personal Microsoft accounts and commercial SKUs like Business Standard are unsupported by `/education/*`).
- **Delegated Scopes (Least-Privilege, Read-Only, No Grades)**: `openid`, `offline_access`, `User.Read`, `EduRoster.ReadBasic`, `EduAssignments.ReadBasic`. Both `Edu*` scopes require Entra ID tenant admin consent (full or pilot-scoped). `tenant_id` (`tid`) is read from the OIDC `id_token`.
- **Token Security**:
  - Microsoft OAuth tokens are **encrypted at rest** in PostgreSQL using symmetric cryptography (`cryptography.fernet.Fernet`) with an encryption key loaded from `ENCRYPTION_SECRET_KEY`.
  - Never log or expose raw OAuth tokens in error traces or responses.
- **Offline Fallback**: Explicit `TEAMS_DEMO_FALLBACK=True` opt-in for local development and evaluation without a live Education tenant.

#### Student Direct Mode — Android Teams Notification Capture (ADR-0012)
- **Mechanism**: Official Android `NotificationListenerService` exposed via a local Expo Modules API Kotlin module + CNG config plugin (`ADR-0012`), activated only after explicit student Notification Access opt-in in Android Settings.
- **On-Device Privacy Filter**: Strictly allowlists `com.microsoft.teams` assignment notifications; drops all other packages, private chats, and calls on-device before JS or network handoff.
- **Backend Ingestion & Precedence**: Posts normalized previews to `POST /api/v1/sync/notifications/ingest/`, reconciling through `apps.sync` (`ADR-0005`). When both modes are active, Microsoft Graph **External Source Data** is strictly authoritative over notification-captured previews.

#### Shared Data Integrity Rule
- External Microsoft Teams assignments (from either Graph or Notification Capture) update external source fields only and **must never overwrite student-managed state** (subtasks, personal notes, custom priorities, status).

### 5.2 AI Assistant: Google Gemini
- **SDK**: Official **Google GenAI SDK (`google-genai`)**.
- **Model**: **`gemini-3.5-flash-lite`** by default (`GeminiAiAdapter.DEFAULT_MODEL`, configurable via `GEMINI_MODEL`), falling back to `DeterministicAiAdapter` when `GEMINI_API_KEY` / `GOOGLE_API_KEY` is unset or an upstream error occurs.
- **Output Schema**: Enforced JSON Schema (`_GeminiStudyBreakdown`) matching:
  - `summary`: Concise 1–2 sentence assistive study overview (`str`).
  - `requirements`: Up to 5 key deliverable requirements (`list[str]`).
  - `deadlines`: Up to 5 explicit date or deadline hints (`list[str]`).
  - `suggested_subtasks`: Up to 6 concise student checklist steps (`list[str]`, up to 80 chars each).
- **Idempotency & Cost Control**:
  - AI extraction results and lifecycle state (`status`: `QUEUED`, `ANALYZING`, `COMPLETED`, `FAILED`; `error_message`; `content_hash`) are stored in `AiSummary` linked to the assignment.
  - `analyze_assignment` skips upstream AI calls when `content_hash` (SHA-256 of normalized title and cleaned instructions) matches a `COMPLETED` summary unless `force=True`; Teams sync (`ingest_subject_assignments`) queues re-analysis when synced content changes.

---

## 6. Database, Infrastructure & DevOps

### 6.1 Database (PostgreSQL & Supabase)
- **Engine**: **PostgreSQL 15+** hosted on **Supabase**.
- **Connection Configuration**: Configured via `DATABASE_URL` with `dj-database-url` and `psycopg[binary]`.
- **Connection Pooling**: Connected via Supabase Session / Transaction Pooler (Supavisor / PgBouncer) to prevent connection exhaustion from concurrent Celery workers and Gunicorn dynos.
- **Local Dev / Testing**: SQLite at `teamly/db.sqlite3` retained for local offline development. Unit tests use `--keepdb` on Supabase or SQLite.

### 6.2 Database Migration Policy
- **Automated Pre-Deploy Hook**: Migrations must run during the platform's **Release Command / Pre-deploy Hook** (`python manage.py migrate --noinput`).
- **Constraint**: Never run migrations inside the main web server process startup command (`gunicorn`) to avoid concurrency deadlocks across multiple web instances.

### 6.3 Hosting & Production Infrastructure
- **PaaS Platform**: **Railway / Render / Fly.io** with three core components:
  1. **Web Dyno**: Running `gunicorn teamly.wsgi:application --workers 3 --bind 0.0.0.0:$PORT`.
  2. **Worker Dyno**: Running `celery -A teamly worker -l info --concurrency 2`.
  3. **Scheduler Dyno**: Running `celery -A teamly beat -l info`.
  4. **Redis Service**: Managed Redis instance for the Celery message broker and result backend.
- **Environment Management**: Strict separation of configuration via `.env` / platform secrets (e.g., `SECRET_KEY`, `DATABASE_URL`, `REDIS_URL`, `GEMINI_API_KEY`, `MICROSOFT_CLIENT_ID`, `MICROSOFT_CLIENT_SECRET`, `ENCRYPTION_SECRET_KEY`).
