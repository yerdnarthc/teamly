---
trigger: glob
globs: "**/teamly-mobile/**/*.ts, **/teamly-mobile/**/*.tsx, **/teamly-mobile/**/*.js, **/teamly-mobile/app.config.ts, **/teamly-mobile/eas.json, **/teamly-mobile/package.json"
---

# Expo Mobile Rules

- **Docs-First:** Read the `expo` version in `teamly-mobile/package.json` first. Verify Expo/EAS/RN APIs via `expo` MCP (`search_documentation` / `read_documentation`), `https://docs.expo.dev/llms.txt`, and installed `expo-*` skills (start with `expo-overview`).
- **Routing & Module Boundaries:** Expo Router screens live in `teamly-mobile/app/` (`_layout.tsx` defines navigators); keep components, hooks, stores, services, schemas, and constants in `teamly-mobile/src/` imported via `@/*`. Import `Link`, `router`, and `useLocalSearchParams` from `expo-router`.
- **Dependencies & CNG:** Install packages via `npx expo install <package>` (use this instead of `npm install <pkg>`). Configure native settings in `app.config.ts` and config plugins rather than editing generated `ios/` or `android/` folders. Custom native modules require a development build (`npx expo run:android|ios` or `npx eas-cli@latest build --profile development`), not Expo Go.
- **NativeWind v4 & CssInterop Gotchas:** `postinstall` runs `node patch-css-interop.js` to prevent recursive `stringify` crashes on React Navigation context objects — keep it intact. Avoid dynamic shadow utilities and `active:` pseudo-classes on `Pressable` that trigger CssInterop remount/stringify bugs.
- **State, Forms & Lists:** Use TanStack Query for server state (Axios JWT client via `EXPO_PUBLIC_API_URL`), Zustand for client UI/theme state (roll back optimistic updates on non-abort API errors), `react-hook-form` + `zod` for forms, and `@shopify/flash-list` for lists.
- **Design & Verification:** Follow root `DESIGN.md` (Soft Minimalist, Electric Cobalt, first-class Dark Mode) and `GLOSSARY.md`. Run `npm run lint`, `npm run typecheck`, and `npm test` in `teamly-mobile/` before finishing (and `npx expo-doctor` after dependency changes).
