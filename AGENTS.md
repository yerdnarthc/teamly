# AGENTS.md — Teamly

## Stack & Layout

- `teamly/` — Nested Django + DRF + SimpleJWT backend (Supabase Postgres via `DATABASE_URL` in `teamly/.env`, SQLite fallback at `teamly/db.sqlite3`). Always `cd teamly` before `python manage.py`.
- `teamly-mobile/` — Expo React Native app (Expo Router in `app/`, shared modules in `src/` via `@/*`, NativeWind v4, TanStack Query, Zustand, FlashList).
- `docs/` — Product context, tech stack, ADRs, and agent workflow guides.

## Commands

Backend (PowerShell from repo root):

```powershell
.\.venv\Scripts\Activate.ps1
cd teamly
python manage.py check
python manage.py migrate
python manage.py runserver 0.0.0.0:8000
celery -A teamly worker --pool=solo -l info   # separate terminal on Windows when CELERY_BROKER_URL is set
python manage.py test
```

Mobile (from `teamly-mobile/`):

```powershell
npx expo start
npm run lint
npm run typecheck
npm test
npx expo-doctor
```

No backend lint/typecheck configured yet; mobile E2E lives in `teamly-mobile/.maestro/`.

## Core Invariants

- Put domain/business logic in Django service and queryset modules (`teamly/apps/*`) shared by `/api/v1/` DRF endpoints and SSR views; keep views and serializers thin.
- Preserve the **External Source Data** (Microsoft Teams Graph) vs **Teamly-Managed Data** (status, priority, subtasks, notes, reminders, AI breakdowns) boundary: sync never overwrites student fields; local edits never mutate Teams source fields.
- AI features stay assistive only with an explicit disclaimer (never submit/grade in Teams or replace professor instructions).

## Documentation Precedence & Drift Hygiene

- **Authority order:** live code and tests > canonical docs (`AGENTS.md`, `teamly-mobile/AGENTS.md`, `GLOSSARY.md`, `DESIGN.md`, `PRODUCT.md`, `docs/TECH_STACK.md`, `docs/adr/`, `docs/agents/`) > stack rules (`.agents/rules/*`).
- When behavior changes, update every affected rule/doc in the same PR.
- If a rule or doc contradicts live code or tests, repair the doc on sight rather than coding around it.
- Do not create shadow agent memory caches (e.g., `.serena/memories/`); Serena runs in `no-memories` mode and these committed docs are the only source of truth.

## Pull Requests & Remote Writes

- Never push a branch or open, edit, ready, or merge a pull request unless the maintainer explicitly asks in the current session. Local commits and checks are fine; remote writes are human-authorized.
- Pre-PR doc audit, the 4-tier doc ownership matrix, the `## Doc Sync` contract, and the `but push` + `gh pr create --draft --base <base>` convention → `docs/agents/pr-workflow.md` (skills: `doc-sync`, human-invoked `open-pr`). `code-review` stays read-only and `GLOSSARY.md` stays untouched.
- `.github/workflows/pr-gate.yml` (`.github/scripts/pr_gate.py`, tested via `python -m unittest discover -s .github/scripts -p "test_*.py"`) enforces the PR template and `## Doc Sync` contract in CI on PRs to `main` and `develop`.

## Pointers

- Mobile app commands & layout → `teamly-mobile/AGENTS.md` (stack rules auto-load via `.agents/rules/expo-mobile.md`).
- Django/DRF backend rules & gotchas → `.agents/rules/django-backend.md` (auto-loads on `teamly/` files).
- Product scope & roadmap → `docs/PROJECT_CONTEXT.md` (trust over assumptions).
- Authoritative tech stack & ADR → `docs/TECH_STACK.md`, `docs/adr/0008-standardize-production-tech-stack.md`.
- Visual design tokens & product rules → `DESIGN.md` (Soft Minimalist; `docs/DESIGN.md` redirects here), `PRODUCT.md`.
- Domain glossary & ADRs → `GLOSSARY.md`, `docs/adr/`, `docs/agents/domain.md`.
- GitHub issues & triage (`yerdnarthc/teamly`) → `docs/agents/issue-tracker.md`, `docs/agents/triage-labels.md`.
