# ADR-0010: Mobile Release Variants, EAS Workflow Split, and Quality Gates

Status: Accepted

## Context

`teamly-mobile` ran on Expo Go without permanent store identifiers, `eas.json`, OTA update configuration, linting, unit tests, or CI workflows, while `PRODUCT.md` targeted Android and `ADR-0008` committed to Expo Managed CNG with EAS Build and EAS Update.

## Decision

1. **Android-First Distribution with Variant-Aware `app.config.ts`**: Replace static `app.json` with `app.config.ts` driven by `APP_VARIANT` (`development` | `preview` | `production`). Variant metadata is consolidated in a single lookup table evaluated at config resolution time: unset or empty `APP_VARIANT` defaults to `development`, and unrecognized values fail fast with a descriptive runtime error. Android builds ship first while `ios.bundleIdentifier` stays pre-populated for future iOS builds. Each variant uses distinct display names (`Teamly (Dev)`, `Teamly (Preview)`, `Teamly`), package/bundle IDs (`com.yerdnarthc.teamly.dev`, `.preview`, `com.yerdnarthc.teamly`), and deep-link schemes (`teamly-dev`, `teamly-preview`, `teamly`) so variants install side-by-side without link collisions.
2. **Dev Client, OTA Updates, and `eas.json` Profiles**: Adopt `expo-dev-client` and `expo-updates` with `cli.appVersionSource: "remote"` and `appVersion` runtime policy (wired via `eas init` and `eas update:configure`). Profiles define `development` (`developmentClient: true`, internal `.apk`), `preview` (internal `.apk`), and `production` (Play Store `.aab`, `autoIncrement: true`, `submit.production.android.track: "internal"`).
3. **CI/CD Split (GitHub Actions vs. EAS Workflows)**: Run free PR/push quality checks (Django `check`/`test` and Mobile `lint`/`typecheck`/`test`) in `.github/workflows/ci.yml`. Scope `teamly-mobile/.eas/workflows/` so `preview-update.yml` sets `APP_VARIANT: preview` and runs on `workflow_dispatch` only during pre-beta/local-backend development to preserve EAS quota (re-enabling `develop` push triggers with `teamly-mobile/**` filtering once a cloud backend and preview testers are live), and keep Android cloud builds on manual dispatch or `v*` release tags.
4. **Env Hygiene & Deferred Observability**: Commit `teamly-mobile/.env.example`, ignore `.env` directly in `teamly-mobile/.gitignore`, supply `preview`/`production` `EXPO_PUBLIC_API_URL` via EAS Environment Variables, and defer Sentry until pre-beta.

## Consequences

- `.maestro/*.yaml` targets the development build (`com.yerdnarthc.teamly.dev`), so E2E runs require `Teamly (Dev)` installed and connected to Metro rather than Expo Go.
- Changing `com.yerdnarthc.teamly` after Play Store publication requires releasing a new app listing, so the identifier is treated as permanent.
