# Product

<!-- impeccable:product-schema 1 -->

## Platform

android

## Users

University and college students using Microsoft Teams for Education across multiple subjects/classes, managing both Teams-synced coursework and manual assignments on Android (`teamly-mobile`).

## Product Purpose

Centralize academic assignments from Microsoft Teams Education and manual entries into one student-controlled workspace, with AI-assisted instruction summaries, requirement/deadline extraction, and adoptable study subtasks so students stay on top of deadlines without manually copying tasks across classes.

## Positioning

Teamly separates immutable **External Source Data** (Microsoft Teams assignment title, instructions, due date, and attachments) from **Teamly-Managed Data** (student status, priority, subtasks, personal notes, reminders, and AI breakdowns), ensuring future Teams syncs never overwrite student progress while keeping AI strictly assistive rather than replacing professor instructions or Teams submissions.

## Operating Context

- **Mobile client**: `teamly-mobile/` (Expo React Native + NativeWind v4 + TanStack Query + Zustand + FlashList) targeting Android, backed by the Django + DRF API (`teamly/apps/`).
- **Auth & onboarding**: Mobile Welcome/Sign In, Create Account, and 3-step OTP **Account Recovery** screens in `teamly-mobile/` backed by JWT authentication (`/api/v1/auth/`).
- **Domain vocabulary**: Uses `GLOSSARY.md` terms (`Assignment`, `Subject`, `Academic Term`, `External Source Data`, `Teamly-Managed Data`, `Subtask`, `Personal Note`, `Workload Metrics`, `Connected Microsoft Account`, `Notification Preference`).

## Capabilities and Constraints

- **Confirmed capabilities**: User registration/login/profile/preferences; Microsoft Teams Education sync via Graph API; manual assignment CRUD; student-owned status/priority/subtasks; AI assignment summarization, deadline hints, and adoptable subtask suggestions with an explicit AI disclaimer; notification queue and delivery history.
- **Constraints**:
  - Never overwrite student-managed fields on Teams sync, and never mutate external Teams fields from local edits.
  - Never submit, grade, or delete assignments in Microsoft Teams directly, and never generate final student submissions via AI.
  - AI features are assistive only and must display an explicit disclaimer that they do not replace official professor instructions.
  - Soft Minimalist design system per `DESIGN.md` (rounded corners: `12px` controls, `16px` cards, `8px` chips; flat borderless tonal surfaces; zero drop shadows; `48dp` minimum touch targets; first-class Light and Dark themes).

## Brand Commitments

- **Name**: Teamly ("Your Timely Academic Assignment Assistant").
- **Visual authority**: `DESIGN.md` — Soft Minimalist (Rounded, flat, borderless, minimal, human).

## Evidence on Hand

- Product specification & roadmap: `docs/PROJECT_CONTEXT.md`
- Domain glossary: `GLOSSARY.md`
- Design direction: `DESIGN.md` (`docs/DESIGN.md` redirects here)
- No live testimonials, customer benchmarks, or external marketing assets exist; do not fabricate any.

## Product Principles

1. **Preserve student agency**: Student-owned status, priority, subtasks, and notes are never overwritten by external syncs or AI.
2. **Assist, never replace**: AI summaries and subtask suggestions clarify professor instructions with explicit disclaimers; Teams remains the authoritative source and submission target.
3. **One calm command center**: Unify Teams-synced and manual assignments with clear filtering, sorting, and deadline visibility rather than noisy, gamified clutter.
4. **Honest boundaries**: Clearly distinguish synced read-only fields from editable student fields in every screen.
