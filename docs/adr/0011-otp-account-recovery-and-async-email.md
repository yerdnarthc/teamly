# ADR-0011: OTP-Based Account Recovery, Async Email Delivery, and Post-Reset Session Revocation

Status: Accepted

## Context

`teamly-mobile` ships three Android release variants (`teamly-dev`, `teamly-preview`, `teamly`) without a production web domain or verified Android App Links (`assetlinks.json`), while the Django Sign In screen previously displayed a placeholder notice pointing to a non-existent web portal reset flow. Meanwhile, `teamly` had no transactional email SDK or Celery bootstrap configured, and Django's default `auth_user.email` field permitted duplicate or blank emails.

## Decision

1. **6-Digit Email OTP Over Deep-Link Magic URLs**: Implement **Account Recovery** via a 3-step API contract (`request` -> `verify` -> `confirm`) backed by a 6-digit numeric code entered inside the mobile app. Verifying the OTP mints a short-lived (10-minute), single-use opaque `reset_token` so students get immediate code feedback before entering a new password and password-validation errors never consume OTP retry attempts.
2. **DB-Backed Hashed `PasswordResetChallenge`**: Persist challenges in `apps.accounts` (`password_reset_challenge`) rather than Django cache/Redis so multi-worker deployments, SQLite local dev, and Supabase PostgreSQL share identical atomic locking semantics. Store both the 6-digit code and the `reset_token` exclusively as keyed/salted HMAC-SHA256 hashes (10-minute TTL, max 5 wrong attempts with atomic lockout, single-use, automatic invalidation of prior active challenges on reissue, 60-second per-user resend cooldown, DRF `ScopedRateThrottle` per IP plus per-user hourly cap).
3. **Email-or-Username Lookup with Anti-Enumeration & Registration Email Uniqueness**: Accept either email (`@` -> case-insensitive email match) or username (`username__iexact`) during recovery and include the student's username in the reset email. Enforce required, lowercase-normalized, case-insensitive unique email on API registration going forward. Always return HTTP `200` with a generic confirmation on reset requests; silently skip sending and log a server warning if a legacy duplicate email, blank email, or inactive user matches.
4. **Async Email via `django-anymail[resend]` + Celery with Eager Dev/CI Fallback**: Bootstrap Celery (`teamly/teamly/celery.py`) with `celery[redis]` and integrate `django-anymail[resend]`, dispatching reset emails inside `transaction.on_commit(...)` with automatic retries and exponential backoff. Automatically fall back to `django.core.mail.backends.console.EmailBackend` when `RESEND_API_KEY` is unset and `CELERY_TASK_ALWAYS_EAGER = True` when `CELERY_BROKER_URL` is unset so Windows dev machines and GitHub Actions CI run without a live Redis or Resend account.
5. **Post-Reset JWT Session Revocation & Mobile Return-to-Sign-In**: Upon successful password confirmation (validated against Django's full `AUTH_PASSWORD_VALIDATORS`), blacklist all outstanding SimpleJWT refresh tokens for that user (`OutstandingToken` -> `BlacklistedToken`) and return the mobile student to Sign In with a confirmation banner instead of auto-signing in.
6. **Multi-Screen Mobile Flow with In-Memory State**: Implement the mobile UX as three dedicated Expo Router screens under a nested `forgot-password` stack with a top step indicator and 6-cell monospace OTP input, passing `identifier` and `resetToken` through an in-memory Zustand store (never persisted and never placed in URL query parameters).

## Considered Options

- **Signed Deep-Link / Magic Link**: Rejected because it breaks when emails are read on a laptop/webmail and requires verified HTTPS App Links across three app variants.
- **Cache-Only OTP Storage**: Rejected because local dev/CI uses `LocMemCache` and atomic attempt locking across workers requires shared persistence.
- **2-Step API (OTP + New Password Combined)**: Rejected because weak-password validation errors either complicate retry UX or risk burning OTP attempts.
- **Direct SMTP Without Async Queue**: Rejected in favor of `django-anymail[resend]` + Celery to align with `ADR-0008` async infrastructure and provider portability.

## Consequences

- `teamly/requirements.txt` adds `celery[redis]` and `django-anymail[resend]`; production deployments need `RESEND_API_KEY`, `DEFAULT_FROM_EMAIL`, and `CELERY_BROKER_URL` alongside a running Celery worker.
- Existing legacy accounts with duplicate or blank emails cannot self-recover via the ambiguous identifier until cleaned up, by design to prevent resetting the wrong account or leaking account existence.
- Django SSR web password reset templates remain out of scope for now and can later wire directly into the shared `apps.accounts` recovery service.
