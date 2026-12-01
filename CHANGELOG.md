# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added
- Add deterministic pr-gate workflow, PR template, and tests by @yerdnarthc
- Address code-review and doc-sync findings for #37 by @yerdnarthc
- Add doc-sync gate and human-only Draft PR workflow by @yerdnarthc
- Address code-review cleanup notes for #32 by @yerdnarthc
- Add per-account login throttle and campus-NAT IP ceilings by @yerdnarthc
- Add logo-only brand loading overlay and direct auth launch by @yerdnarthc
- Add forgot password Maestro & Jest E2E suite and fix UX edge cases by @yerdnarthc
- Add `.planning/` in .gitignore and update CHANGELOG by @yerdnarthc
- Add Reanimated 4 motion system and UI polish to Account Recovery flow by @yerdnarthc
- Add Account Recovery glossary terms and ADR-0011 by @yerdnarthc
- Add GitButler rule and skill by @yerdnarthc
- Add gh CLI issue-write rule and align issue-tracker docs by @yerdnarthc
- Add git-cliff config and generate CHANGELOG.md by @yerdnarthc
- Add user-selectable sorting in API and mobile filter modal by @yerdnarthc
- Add AI assistance disclaimers and deadline hint extraction by @yerdnarthc
- Add client-side coalescing railguards, fix reminder duplicates, and add Maestro E2E suite by @yerdnarthc
- Add Reminders & Notification Delivery Log API and mobile screen by @yerdnarthc
- Add Sync Diagnostic & Event Stream API endpoint and mobile screen by @yerdnarthc
- Add awaited cache refresh, pinned toast banner, and card highlight feedback in AI Assistant by @yerdnarthc
- Add keyword search and filter bottom sheet for mobile feed by @yerdnarthc
- Add Student Registration screen with JWT auto-login and validation by @yerdnarthc
- Add Profile and NotificationPreference endpoints under /api/v1/ by @yerdnarthc
- Add upcoming deadlines filter and metrics endpoint to AssignmentViewSet by @yerdnarthc
- Add Sync from Teams action with live SyncReport banner and /api/v1/sync/teams/ endpoint by @yerdnarthc
- Add essential agent skills to project codebase by @yerdnarthc
- Add application ERD by @yerdnarthc

### Changed
- Merge pull request #42 from yerdnarthc/develop by @yerdnarthc in [#42](https://github.com/yerdnarthc/teamly/pull/42)
- Merge pull request #41 from yerdnarthc/feat/ci-pr-gate by @yerdnarthc in [#41](https://github.com/yerdnarthc/teamly/pull/41)
- Document CI pr-gate enforcement for #38 by @yerdnarthc
- Merge pull request #40 from yerdnarthc/chore/agent-pr-workflow by @yerdnarthc in [#40](https://github.com/yerdnarthc/teamly/pull/40)
- Single-source guidance and disable Serena memories by @yerdnarthc
- Harden auth registration/login and batch JWT revocation by @yerdnarthc
- Load Django security settings from env and use Redis cache by @yerdnarthc
- Default manage.py test to local SQLite with TEST_USE_POSTGRES opt-in by @yerdnarthc
- Align README and PRODUCT.md with Soft Minimalist DESIGN.md and hybrid stack by @yerdnarthc
- Merge pull request #21 from yerdnarthc/ui-ux-polish/auth-slice by @yerdnarthc in [#21](https://github.com/yerdnarthc/teamly/pull/21)
- Update CHANGELOG by @yerdnarthc
- Merge pull request #20 from yerdnarthc/feat/forgot-password-slice by @yerdnarthc in [#20](https://github.com/yerdnarthc/teamly/pull/20)
- Update CHANGELOG by @yerdnarthc
- Harden Celery TLS, Resend delivery logging, and test isolation by @yerdnarthc
- Implement Account Recovery Step 3 password reset and session revocation by @yerdnarthc
- Implement Account Recovery Step 2 verify code and resend flow by @yerdnarthc
- Implement Account Recovery Step 1 request code API and mobile screen by @yerdnarthc
- Enforce unique registration email and bootstrap Celery + Resend by @yerdnarthc
- Switch preview OTA workflow to manual dispatch by @yerdnarthc
- Switch Maestro appId to com.yerdnarthc.teamly.dev and update ADR-0010 by @yerdnarthc
- Merge pull request #13 from yerdnarthc/chore/eas-ci-quality-gates by @yerdnarthc in [#13](https://github.com/yerdnarthc/teamly/pull/13)
- Streamline AGENTS.md, add stack rules, and configure Serena/RTK by @yerdnarthc
- Configure EAS variants, CI/CD workflows, ESLint, Jest, and ADR-0010 by @yerdnarthc
- Merge pull request #12 from yerdnarthc/feat/auth-slice by @yerdnarthc in [#12](https://github.com/yerdnarthc/teamly/pull/12)
- Adopt Soft Minimalist design, brand logos, and auth UX fixes by @yerdnarthc
- Align auth slice to Swiss Timetable by @yerdnarthc
- Initialize Impeccable PRODUCT.md and Swiss Timetable DESIGN.md by @yerdnarthc
- Merge pull request #10 from yerdnarthc/develop by @yerdnarthc in [#10](https://github.com/yerdnarthc/teamly/pull/10)
- Align GLOSSARY.md terms and apply Sharp Geometry to mobile by @yerdnarthc
- Configure workspace typescript.tsdk for teamly-mobile by @yerdnarthc
- Adopt FlashList, react-hook-form + zod, and shared labels by @yerdnarthc
- Switch issue tracker to GitHub and sync agent skills by @yerdnarthc
- Extract domain services from DRF views and deduplicate helpers by @yerdnarthc
- Implement AI Assistant Workspace API and mobile AI Study tab by @yerdnarthc
- Implement Academic Subjects & Terms screen with enriched term and workload counts by @yerdnarthc
- Replace raw due date inputs with native Date & Time picker UI by @yerdnarthc
- Implement assignment edit & delete lifecycle with priority alias support by @yerdnarthc
- Merge pull request #2 from yerdnarthc/develop by @yerdnarthc in [#2](https://github.com/yerdnarthc/teamly/pull/2)
- Track ui-ux-pro-max skill and update skills-lock.json by @yerdnarthc
- Expand Profile screen with Academic Profile editing, Notification Preferences, and Teams status by @yerdnarthc
- Implement upcoming deadlines screen with chronological grouping and workload metrics by @yerdnarthc
- Implement 3-way Theme Mode (System, Light, Dark) with NativeWind colorScheme and backend sync by @yerdnarthc
- Implement manual assignment creation screen with subject picker and FAB by @yerdnarthc
- Implement Phase 2.3 mobile screens (Tabs, FlashList feed, and AI subtask adoption detail) by @yerdnarthc
- Scaffold React Native Expo mobile app with Expo Router, NativeWind v4, and Axios JWT client by @yerdnarthc
- Implement core assignments REST endpoints and AI subtask adoption under /api/v1/assignments/ using TDD by @yerdnarthc
- Establish DRF and SimpleJWT authentication endpoints under /api/v1/auth/ using TDD by @yerdnarthc
- Standardize production tech stack specification and ADR-0008 by @yerdnarthc
- Establish AI analysis pipeline and subtask adoption seam using TDD by @yerdnarthc
- Consolidate user settings into accounts module with 3-way theme mode using TDD by @yerdnarthc
- Encapsulate external assignment ingestion in sync module using TDD by @yerdnarthc
- Implement SQL joins and subqueries showcase with Supabase integration by @yerdnarthc
- Unify notification preferences and reminder scheduling in notifications module using TDD by @yerdnarthc
- Consolidate user identity and auth slices into accounts module using TDD by @yerdnarthc
- Encapsulate workload metrics in AssignmentQuerySet using TDD by @yerdnarthc
- Seed demo checklist subtasks, notes, and attachments by @yerdnarthc
- Relocate student workspace models (Subtask, PersonalNote, Attachment) to assignments module by @yerdnarthc
- Implement assignment management slice and dashboard workload metrics by @yerdnarthc
- Merge pull request #1 from yerdnarthc/feat/erd-models by @yerdnarthc in [#1](https://github.com/yerdnarthc/teamly/pull/1)
- Map Physical ERD P1-P4 to Django models with vertical slices by @yerdnarthc
- Restructure to vertical slicing with profile, settings, Supabase-ready DB by @yerdnarthc
- Initial commit: Teamly Django auth foundation by @yerdnarthc

### Fixed
- Harden pr-gate fence, path, and field validation by @yerdnarthc
- Force-drop Postgres test DB when Supavisor holds idle session by @yerdnarthc
- Isolate expired-token logout, clear cache on forced 401, and fix root lint warnings by @yerdnarthc
- Isolate Teams subject and assignment IDs per student by @yerdnarthc
- Preserve auth 401 errors and map Sign In status messages by @yerdnarthc
- Prevent Step 2 guard from hijacking Step 3 redirect to Sign In by @yerdnarthc
- Harden app variant config, preview OTA trigger, and dev scripts by @yerdnarthc
- Install react-native-worklets directly for expo-doctor by @yerdnarthc
- Import AiFeedback at module level for Python 3.13 compatibility by @yerdnarthc
- Roll back useThemeStore on non-abort API errors by @yerdnarthc
- Protect TEAMS external source fields from overwrite by @yerdnarthc
- Resolve reminder sync, ordering, auth state, and detail UI gaps by @yerdnarthc
- Relocate AI Assistant duration badge to dedicated row and truncate course pills by @yerdnarthc
- Define full brand 50-950 scale and unify dark mode selected & accent styles by @yerdnarthc
- Restore react-native-worklets and peer deps pruned by legacy-peer-deps by @yerdnarthc
- Resolve logout navigation redirect to login with query cache wipe and route protection by @yerdnarthc
- Eliminate white screen flash during dark mode transitions and tab navigation by @yerdnarthc
- Harmonize dark mode header and tab bar navigation styling by @yerdnarthc
- Resolve deadline badge overflow by relocating it to dedicated card metadata row by @yerdnarthc
- Patch react-native-css-interop stringify to permanently prevent LinkingContext crash by @yerdnarthc
- Eliminate CssInterop printUpgradeWarning stringify crash by swapping Pressable and stripping active: pseudo-classes by @yerdnarthc
- Resolve react-native-css-interop stringify recursion in theme selector by @yerdnarthc
- Resolve safe area insets, bottom tab bar height, and screen edge padding by @yerdnarthc
- Pin react-native-reanimated to SDK 58 compatible version and verify bundler by @yerdnarthc
- Install react-native-svg for Lucide icons and configure ALLOWED_HOSTS by @yerdnarthc
- Fix psycopg and bumped Django by @yerdnarthc

### Removed
- Remove dynamic shadow utility to prevent CssInterop remount warning by @yerdnarthc

### New Contributors
* @yerdnarthc made their first contribution in [#42](https://github.com/yerdnarthc/teamly/pull/42)


<!-- generated by git-cliff -->
