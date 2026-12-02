# ADR-0012: Dual-Mode Microsoft Teams Assignment Ingestion (Institutional Graph Sync + Student Direct Android Notification Capture)

Status: Accepted

## Context

Microsoft Graph Education APIs (`GET /v1.0/education/me/classes`, `GET /v1.0/education/classes/{id}/assignments/delta`, `GET /v1.0/education/classes/{id}/assignments/{id}/resources`) enforce three enterprise constraints verified against Microsoft Graph `v1.0` and Microsoft Entra ID documentation:

1. **Education SKU Requirement**: Only verified **Microsoft 365 / Office 365 Education (A1, A3, A5)** work/school tenants expose Education Class teams and `/education/*` endpoints. Personal Microsoft accounts and commercial SKUs (such as Microsoft 365 Business Standard) are unsupported.
2. **Work/School Authority & Verified Delegated Scopes**: Authorization must target `https://login.microsoftonline.com/organizations/oauth2/v2.0` (or a configured tenant ID) using least-privilege delegated scopes `openid`, `offline_access`, `User.Read`, `EduRoster.ReadBasic`, and `EduAssignments.ReadBasic` (without grades). Tenant identity (`tid`) is read from the OIDC `id_token`, not `GET /v1.0/me`.
3. **Mandatory Tenant Admin Consent (Empirically Verified)**: Both `EduRoster.ReadBasic` and `EduAssignments.ReadBasic` require Microsoft Entra ID **Admin Consent** (tenant-wide or pilot-scoped via Enterprise Application user assignment). Individual university students cannot self-approve these scopes without campus IT/MIS action:
   - Verified empirically by signing into Microsoft Graph Explorer with a `cit.edu` student account and receiving `Need admin approval` for `EduRoster.ReadBasic` and `EduAssignments.ReadBasic`.
   - Verified empirically against Microsoft Graph Explorer's public `Tenant: Sample` mode: `GET /v1.0/education/me/classes` returns `403 AccessDenied` (`Required scp claim values are not provided.`) and `GET /v1.0/education/me/assignments` fails with `UnknownError`, because the public sample tenant is a commercial demo tenant rather than an Education SKU tenant.

Meanwhile, `teamly-mobile` already targets **Android** with **`expo-dev-client` + EAS Continuous Native Generation (CNG)** (`ADR-0010`), and Android provides an official, user-consented OS API (`android.service.notification.NotificationListenerService`) capable of reading incoming notifications from the official Microsoft Teams Android app (`com.microsoft.teams`).

## Decision

Adopt a **Dual-Mode Ingestion Architecture** where both ingestion sources converge on the single deep `apps.sync` ingestion seam (`ADR-0005`) while preserving the **External Source Data vs. Teamly-Managed Data** boundary:

1. **Institutional Mode — Official Microsoft Graph Education Sync (Primary / Authoritative)**:
   - Unifies live Microsoft Graph sync and offline simulation behind a single 3-method **Education Graph Source** seam (`list_enrolled_classes`, `fetch_class_assignments_delta`, `fetch_assignment_resources`) inside `apps.sync`.
   - Live adapter (`MicrosoftGraphClient`): OAuth2 Authorization Code + PKCE (public-client mobile redirect URIs via `expo-auth-session` / `expo-web-browser` without `client_secret`, or optional confidential web redirect), Fernet-encrypted token storage (`ENCRYPTION_SECRET_KEY`), paginated class-to-**Subject** sync, per-**Subject** Graph assignment delta cursors (`TextField` for full `@odata.deltaLink`), `DeadlineHistory` tracking (`source="GRAPH"`), read-only Teams **Attachment** ingestion (`added_by=TEAMS`), and Celery Beat periodic sync.
   - Offline simulator adapter (`OfflineGraphSandboxClient`, gated behind explicit `TEAMS_DEMO_FALLBACK=True`): backed by per-user `GraphSandboxState` (`anchor_at`, monotonic `revision` encoded into `@odata.deltaLink`, and structured JSON mutation state) serving an authentic Microsoft Graph `v1.0` university baseline catalog (4 enrolled **Subjects** under an active **Academic Term**, 7 diverse **Assignments**, and polymorphic `educationAssignmentResource` attachments) with strict idempotency between mutations.
2. **Student Direct Mode — Android `NotificationListenerService` Capture (Zero-IT-Consent Companion)**:
   - Implemented as a local Expo Modules API Kotlin module + CNG config plugin (`withAndroidManifest`, `BIND_NOTIFICATION_LISTENER_SERVICE`, `android:exported="true"`) across `teamly-dev`, `teamly-preview`, and `teamly` Android variants.
   - Activated **only** after explicit student opt-in in Android's system Notification Access settings, accompanied by clear in-app privacy disclosure and OEM battery-optimization guidance.
   - Enforces **strict on-device privacy allowlisting** in Kotlin: only `com.microsoft.teams` notifications matching Teams Assignment patterns are kept; all other apps, private Teams chats, mentions, and calls are discarded immediately on-device before reaching JavaScript, local queue storage, or the network.
   - Submits normalized assignment notification previews through an offline-resilient queue to `POST /api/v1/sync/notifications/ingest/`, which parses class name, assignment title, due-date hints, and update intent, deduplicates idempotently, and reconciles through `apps.sync` (`NOTIFICATION_CAPTURED` events and `DeadlineHistory(source="NOTIF")` on detected due shifts).
3. **Source Precedence & Reconciliation Invariant**:
   - When both modes run for a student, **Microsoft Graph External Source Data is strictly authoritative** over notification-captured previews (`title`, `instructions`, `due_at`, `teams_url`, Teams **Attachments**).
   - Notification Capture never overwrites Graph-verified **External Source Data** and never overwrites **Teamly-Managed Data** (status, priority, **Subtasks**, **Personal Notes**, tags).
   - When Institutional Graph sync runs later, it cleanly reconciles/upgrades matching notification-captured **Assignments** (including `notif:` records residing on a provisional `notif-subj:` **Subject** with a matching class name) in-place onto the authoritative Graph **Subject** with authoritative Graph metadata while preserving all **Teamly-Managed Data**.
   - Notification Capture is **forward-only** (no historical backfill of prior assignments) and carries notification-preview scope only (no full instructions or file attachments; students open Microsoft Teams for authoritative details).

## Considered Options

- **Commercial Microsoft 365 Business Standard 30-day trial as EDU sandbox**: Rejected because Business Standard is a commercial SMB SKU without Teams Class templates, Assignments, or `/education/*` Graph support.
- **Graph `Calendars.Read` user-consent workaround**: Rejected because Microsoft Teams assignments omit calendar entries by default (`addToCalendarAction: "none"`) and many university tenants block all user consent.
- **Scraping Microsoft Teams web/cookies or reusing first-party Microsoft client IDs**: Rejected as a violation of Microsoft ToS, MFA/Conditional Access controls, and Teamly security invariants.
- **Graph-only with no student self-service fallback**: Rejected because students on unapproved university tenants could not experience live automatic capture on Android without waiting on campus IT.

## Consequences

- Students can use live, zero-IT-consent automatic Teams assignment capture immediately on Android (`Student Direct Mode`) while institutions can grant scoped or tenant-wide Entra ID admin consent to unlock authoritative full-fidelity Graph sync (`Institutional Mode`).
- `teamly-mobile` gains a local Kotlin Expo native module requiring `expo-dev-client` / EAS Android builds (already adopted in `ADR-0010`; non-Android platforms and Expo Go degrade cleanly to no-op stubs).
- Public Google Play Store distribution will require a prominent in-app Notification Access disclosure and Play Console policy declaration for `BIND_NOTIFICATION_LISTENER_SERVICE`.
- `docs/TECH_STACK.md`, `docs/PROJECT_CONTEXT.md`, and `GLOSSARY.md` are updated to reflect verified Microsoft Graph scopes/authority and **Notification Capture**.
