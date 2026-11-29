# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added
- Add user-selectable sorting in API and mobile filter modal
- Add AI assistance disclaimers and deadline hint extraction
- Add client-side coalescing railguards, fix reminder duplicates, and add Maestro E2E suite
- Add Reminders & Notification Delivery Log API and mobile screen
- Add Sync Diagnostic & Event Stream API endpoint and mobile screen
- Add awaited cache refresh, pinned toast banner, and card highlight feedback in AI Assistant
- Add keyword search and filter bottom sheet for mobile feed
- Add Student Registration screen with JWT auto-login and validation
- Add Profile and NotificationPreference endpoints under /api/v1/
- Add upcoming deadlines filter and metrics endpoint to AssignmentViewSet
- Add Sync from Teams action with live SyncReport banner and /api/v1/sync/teams/ endpoint
- Add essential agent skills to project codebase
- Add application ERD

### Changed
- Streamline AGENTS.md, add stack rules, and configure Serena/RTK
- Configure EAS variants, CI/CD workflows, ESLint, Jest, and ADR-0010
- Adopt Soft Minimalist design, brand logos, and auth UX fixes
- Align auth slice to Swiss Timetable
- Initialize Impeccable PRODUCT.md and Swiss Timetable DESIGN.md
- Merge pull request #10 from yerdnarthc/develop
- Align GLOSSARY.md terms and apply Sharp Geometry to mobile
- Configure workspace typescript.tsdk for teamly-mobile
- Adopt FlashList, react-hook-form + zod, and shared labels
- Switch issue tracker to GitHub and sync agent skills
- Extract domain services from DRF views and deduplicate helpers
- Implement AI Assistant Workspace API and mobile AI Study tab
- Implement Academic Subjects & Terms screen with enriched term and workload counts
- Replace raw due date inputs with native Date & Time picker UI
- Implement assignment edit & delete lifecycle with priority alias support
- Merge pull request #2 from yerdnarthc/develop
- Track ui-ux-pro-max skill and update skills-lock.json
- Expand Profile screen with Academic Profile editing, Notification Preferences, and Teams status
- Implement upcoming deadlines screen with chronological grouping and workload metrics
- Implement 3-way Theme Mode (System, Light, Dark) with NativeWind colorScheme and backend sync
- Implement manual assignment creation screen with subject picker and FAB
- Implement Phase 2.3 mobile screens (Tabs, FlashList feed, and AI subtask adoption detail)
- Scaffold React Native Expo mobile app with Expo Router, NativeWind v4, and Axios JWT client
- Implement core assignments REST endpoints and AI subtask adoption under /api/v1/assignments/ using TDD
- Establish DRF and SimpleJWT authentication endpoints under /api/v1/auth/ using TDD
- Standardize production tech stack specification and ADR-0008
- Establish AI analysis pipeline and subtask adoption seam using TDD
- Consolidate user settings into accounts module with 3-way theme mode using TDD
- Encapsulate external assignment ingestion in sync module using TDD
- Implement SQL joins and subqueries showcase with Supabase integration
- Unify notification preferences and reminder scheduling in notifications module using TDD
- Consolidate user identity and auth slices into accounts module using TDD
- Encapsulate workload metrics in AssignmentQuerySet using TDD
- Seed demo checklist subtasks, notes, and attachments
- Relocate student workspace models (Subtask, PersonalNote, Attachment) to assignments module
- Implement assignment management slice and dashboard workload metrics
- Merge pull request #1 from yerdnarthc/feat/erd-models
- Map Physical ERD P1-P4 to Django models with vertical slices
- Restructure to vertical slicing with profile, settings, Supabase-ready DB
- Initial commit: Teamly Django auth foundation

### Fixed
- Roll back useThemeStore on non-abort API errors
- Protect TEAMS external source fields from overwrite
- Resolve reminder sync, ordering, auth state, and detail UI gaps
- Relocate AI Assistant duration badge to dedicated row and truncate course pills
- Define full brand 50-950 scale and unify dark mode selected & accent styles
- Restore react-native-worklets and peer deps pruned by legacy-peer-deps
- Resolve logout navigation redirect to login with query cache wipe and route protection
- Eliminate white screen flash during dark mode transitions and tab navigation
- Harmonize dark mode header and tab bar navigation styling
- Resolve deadline badge overflow by relocating it to dedicated card metadata row
- Patch react-native-css-interop stringify to permanently prevent LinkingContext crash
- Eliminate CssInterop printUpgradeWarning stringify crash by swapping Pressable and stripping active: pseudo-classes
- Resolve react-native-css-interop stringify recursion in theme selector
- Resolve safe area insets, bottom tab bar height, and screen edge padding
- Pin react-native-reanimated to SDK 58 compatible version and verify bundler
- Install react-native-svg for Lucide icons and configure ALLOWED_HOSTS
- Fix psycopg and bumped Django

### Removed
- Remove dynamic shadow utility to prevent CssInterop remount warning


<!-- generated by git-cliff -->
