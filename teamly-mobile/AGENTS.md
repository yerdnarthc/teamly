# AGENTS.md — Teamly Mobile

## Stack & Layout

- Expo React Native (`package.json` is the source of truth for SDK and package versions; `npm` with `package-lock.json`).
- `app/` — Expo Router screens and `_layout.tsx` navigators.
- `src/` — Non-route modules (`components/`, `constants/`, `hooks/`, `schemas/`, `services/`, `stores/`, `types/`), imported via `@/*`.
- `app.config.ts` & `eas.json` — Variant-aware config (`APP_VARIANT=development|preview|production`; unset/empty defaults to `development`, invalid values fail fast) and EAS profiles.
- `.maestro/` — Maestro E2E flows; `.env` sets local `EXPO_PUBLIC_API_URL` (preview/prod set via EAS Env Vars).

## Commands

Run inside `teamly-mobile/`:

```bash
npx expo install <package>   # Always use instead of npm install for SDK-compatible versions
npx expo start --dev-client  # Start Metro dev server for development build
npm run android              # Start Metro dev server (--dev-client --android) for installed dev build
npm run ios                  # Start Metro dev server (--dev-client --ios) for installed dev build
npx expo run:android|ios     # Explicit local native compile (only when native build is requested)
npm run lint                 # ESLint (expo lint) — run before declaring work done
npm run typecheck            # TypeScript (tsc --noEmit) — run before declaring work done
npm test                     # Jest unit/component tests (jest-expo)
npx expo-doctor              # Diagnose dependency and config issues
npx eas-cli@latest <cmd>     # EAS Build, Submit, Update, and Workflows
```

## Docs & MCP First

- Expo ships breaking changes every SDK — read the `expo` major version in `package.json` first.
- Verify APIs via the `expo` MCP server (`search_documentation` / `read_documentation`), `https://docs.expo.dev/llms.txt`, and installed `expo-*` skills (start with `expo-overview`) rather than training memory.

## Pointers

- Mobile stack rules & NativeWind gotchas → `../.agents/rules/expo-mobile.md`.
- Design tokens & product constraints → `../DESIGN.md`, `../PRODUCT.md`.
- Android Notification Capture QA & ADB runbook → `../docs/guides/android-notification-capture-qa.md`.
- Domain vocabulary, stack & monorepo overview → `../GLOSSARY.md`, `../docs/TECH_STACK.md`, `../AGENTS.md`.
