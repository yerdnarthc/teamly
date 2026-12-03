---
name: Teamly — Soft Minimalist
description: Flat, borderless, rounded academic command center aligned with the Teamly logo and wordmark.
colors:
  primary: "#2563eb"
  primary-bright: "#3b82f6"
  primary-tint: "#eff6ff"
  canvas-light: "#f1f5f9"
  surface-light: "#ffffff"
  surface-subtle-light: "#f8fafc"
  surface-muted-light: "#e2e8f0"
  canvas-dark: "#090d16"
  surface-dark: "#0f172a"
  surface-elevated-dark: "#1e293b"
  ink-light: "#090d16"
  ink-dark: "#f8fafc"
  muted-light: "#64748b"
  muted-dark: "#94a3b8"
  success: "#16a34a"
  success-tint-light: "#ecfdf5"
  success-tint-dark: "#052e16"
  warning: "#d97706"
  danger: "#e11d48"
  danger-tint-light: "#fff1f2"
  danger-tint-dark: "#4c0519"
typography:
  display:
    fontFamily: "Roboto, system-ui, -apple-system, sans-serif"
    fontSize: "30px"
    fontWeight: 700
    lineHeight: 1.15
    letterSpacing: "-0.02em"
  headline:
    fontFamily: "Roboto, system-ui, -apple-system, sans-serif"
    fontSize: "26px"
    fontWeight: 700
    lineHeight: 1.2
    letterSpacing: "-0.01em"
  title:
    fontFamily: "Roboto, system-ui, -apple-system, sans-serif"
    fontSize: "16px"
    fontWeight: 700
    lineHeight: 1.35
  body:
    fontFamily: "Roboto, system-ui, -apple-system, sans-serif"
    fontSize: "14px"
    fontWeight: 400
    lineHeight: 1.5
  label:
    fontFamily: "Roboto, system-ui, -apple-system, sans-serif"
    fontSize: "11px"
    fontWeight: 700
    lineHeight: 1.2
    letterSpacing: "0.08em"
  mono:
    fontFamily: "monospace"
    fontSize: "12px"
    fontWeight: 500
    lineHeight: 1.3
rounded:
  sm: "8px"
  md: "12px"
  lg: "16px"
  full: "9999px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "16px"
  lg: "24px"
  xl: "32px"
components:
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.surface-light}"
    rounded: "{rounded.md}"
    padding: "16px 24px"
    height: "48px"
  button-secondary:
    backgroundColor: "{colors.surface-muted-light}"
    textColor: "{colors.ink-light}"
    rounded: "{rounded.md}"
    padding: "14px 20px"
    height: "48px"
  card:
    backgroundColor: "{colors.surface-light}"
    textColor: "{colors.ink-light}"
    rounded: "{rounded.lg}"
    padding: "16px"
  input:
    backgroundColor: "{colors.surface-subtle-light}"
    textColor: "{colors.ink-light}"
    rounded: "{rounded.md}"
    padding: "12px 16px"
    height: "48px"
  chip:
    backgroundColor: "{colors.surface-subtle-light}"
    textColor: "{colors.ink-light}"
    rounded: "{rounded.sm}"
    padding: "6px 12px"
  chip-active:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.surface-light}"
    rounded: "{rounded.sm}"
    padding: "6px 12px"
---

# Design System: Teamly — Soft Minimalist

<!-- impeccable:design-map -->
Name: Teamly — Soft Minimalist
Colors: primary: primary #2563eb; neutral: surface-light #ffffff
Fonts: Roboto (display, headline, title, body, label); monospace (mono)
Spacing: xs 4px, sm 8px, md 16px, lg 24px, xl 32px
Radius: sm 8px, md 12px, lg 16px, full 9999px
North Star: "Soft Minimalist"
Rules:
- The 10% Cobalt Rule. Electric Cobalt is reserved for primary actions, active selections, and focus states—never use it as a decorative card fill.
- The No-Border Rule. Buttons, cards, inputs, and list items carry zero borders at rest.
- The First-Class Dark Rule. Every Light surface and semantic tint has an explicit Dark counterpart; never ship an unstyled invert.
- The Metadata Mono Rule. Quantitative and temporal tokens (dates, durations, 2/5 subtask counts, run IDs) use `monospace` so columns align visually.
- The Flat-By-Default Rule. Cards, buttons, inputs, and bars sit completely flat with no ambient drop shadows.
Don't:
- Don't add `1px` borders to buttons, cards, or resting inputs.
- Don't add drop shadows (`shadow-sm` / `shadow-md`) to cards or buttons.
- Don't use sharp `0px` corners on primary UI controls.
- Don't use Electric Cobalt as a full-screen or full-card decorative background.
- Don't use `"•"`, `"·"`, `"—"`, or `"→"` in mobile UI copy, metadata badges, or AI-generated text; separate metadata with distinct badges or plain punctuation (`,`, `:`, `-`, parentheses).
Do:
- Do use rounded corners (`12px` on buttons/inputs, `16px` on cards, `8px` on chips/icon tiles).
- Do separate surfaces using tonal stepping and whitespace without borders or drop shadows.
- Do enforce `48×48 dp` minimum touch targets with at least `8 dp` spacing between interactive controls.
- Do use the official Teamly SVG/PNG brand assets with Light/Dark ink parity.
- Do render semantic status, priority, subject, and metadata badges using flat `SemanticBadge` indicators (neutral `bg-slate-100 dark:bg-slate-800` `6px` surface or borderless `inline` dot + label) rather than saturated pill fills or borders.
Full: .impeccable/design-full.md (read a section when you need its detail)

## Education Workspace Patterns

Adopted from mobile education & study workspace references in `Danil0v3s/ui-catalogue` (credit: **Brilliant**, **Uxcel**, **Mimo**, **Karthik B** — _Minimalist Mobile Task Checklist and Tab Bar_, and **Endless** — _AI School Copilot Chatbot Mobile App_), adapted to Soft Minimalist rules:

- **Hero Study Summary Card**: Consolidates subject pill, priority/status chips, assignment title, `font-mono` deadline chip (with semantic danger tint when overdue), external Teams link, and live **Study Progress** meter (`completed/total` + `AnimatedProgressBar`) into one `16px`-radius tonal surface.
- **Segmented Workspace Tabs**: Uses `AnimatedSegmentedControl` (`Checklist` / `Brief` / `AI Tutor`) paired with `AnimatedContentFade` so students focus on one active study context without endless vertical scrolling.
- **Calm Checklist Rows with Expandable Action Tray**: Keeps each subtask row focused on its toggle + title, revealing `48×48dp` reorder/edit/delete controls (`8dp` gap) on demand via a single `MoreHorizontal` trigger.
- **Assistive AI Tutor Card**: Presents structured summary, date hints, one-click subtask adoption, and the mandatory non-authoritative AI disclaimer.

## Motion & Animation System

- **Tokens** (`teamly-mobile/src/constants/motion.ts`):
  - Curves: `EASE_OUT` (`cubic-bezier(0.23, 1, 0.32, 1)`) for entrances/progress and `EASE_IN_OUT` (`cubic-bezier(0.77, 0, 0.175, 1)`) for tab indicator slides.
  - Presets: `TIMING_PRESS` (`120ms`), `TIMING_MICRO` (`180ms`), `TIMING_PROGRESS` (`260ms`), `TIMING_STEP` (`280ms`), `SPRING_CHECK` (`240ms`, `dampingRatio: 0.62`), and `SPRING_ACTIVE_CELL` (`220ms`, `dampingRatio: 0.9`).
- **Primitives** (`teamly-mobile/src/components/MotionPrimitives.tsx` & `PressableScale.tsx`):
  - `PressableScale` (`0.97` scale on press), `AnimatedSegmentedControl`, `AnimatedContentFade`, `AnimatedProgressBar`, `AnimatedCheckBounce`, `AnimatedStatusBanner`, `AnimatedSkeletonBlock`, `PressableRow`, and `SpinningIcon`.
- **Frame-0 Optimism & Tactile Pairing**: Checklist mutations update TanStack Query cache on frame 0 with `LayoutAnimation.Presets.easeInEaseOut` and `expo-haptics` (`impactAsync(Light)` on subtask completion, `selectionAsync()` on uncheck/add/reorder/delete).
- **Accessibility**: Every Reanimated timing/spring preset sets `reduceMotion: ReduceMotion.System`, and `LayoutAnimation` / spring bounces are skipped when `useReducedMotion()` is true.
