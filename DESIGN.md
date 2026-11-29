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

## Overview

**Creative North Star: "Soft Minimalist"**

Teamly is a calm, flat, borderless academic command center shaped to match the curved geometry of the official Teamly logo and wordmark. Every screen separates immutable Microsoft Teams assignment data from student-owned progress using clean tonal surface stepping and generous spacing rather than visible outlines or drop shadows.

The visual language is **Rounded. Flat. Minimal. Human.** Surfaces sit completely flat without shadows or resting borders, rounded corners (`12px` on controls, `16px` on cards) echo the curved `T` mark, and a single Electric Cobalt accent highlights primary actions.

**Key Characteristics:**
- Consistent rounded geometry (`12px` for buttons and inputs, `16px` for cards, `8px` for compact chips and icon tiles).
- Flat, borderless surfaces separated purely through tonal stepping and whitespace.
- High-contrast `Roboto` hierarchy paired with `monospace` metadata for due dates, counts, and status codes.
- First-class Light and Dark themes following the device system setting.

## Colors

High-contrast ink on calm tonal paper in Light mode and deep slate obsidian in Dark mode, with Electric Cobalt reserved for primary actions and active states.

### Primary
- **Electric Cobalt** (`colors.primary`): Primary CTAs, active tabs, and focused input states.
- **Signal Cobalt** (`colors.primary-bright`): Dark-mode links, active focus rings, and icon accents.
- **Cobalt Wash** (`colors.primary-tint`): Subtle banner and active-filter chip background in Light mode.

### Neutral
- **Canvas Light / Dark** (`colors.canvas-light`, `colors.canvas-dark`): Screen background behind elevated tonal cards.
- **Surface Light / Dark** (`colors.surface-light`, `colors.surface-dark`): Primary screen and card surfaces.
- **Input Surface Light / Elevated Dark** (`colors.surface-subtle-light`, `colors.surface-elevated-dark`): Recessed inputs, secondary containers, and icon tiles.
- **Muted Fill Light** (`colors.surface-muted-light`): Borderless secondary button fill in Light mode.
- **Ink Light / Dark** (`colors.ink-light`, `colors.ink-dark`): Primary headings, assignment titles, and active body copy.
- **Muted Slate Light / Dark** (`colors.muted-light`, `colors.muted-dark`): Section labels, secondary descriptions, timestamps, and placeholders.

### Semantic
- **Completed Emerald** (`colors.success`, `colors.success-tint-light`, `colors.success-tint-dark`): Completed status and positive session/sync confirmations.
- **Due Warning Amber** (`colors.warning`): Approaching deadlines and partial sync states.
- **Urgent Crimson** (`colors.danger`, `colors.danger-tint-light`, `colors.danger-tint-dark`): Overdue states, sync errors, validation banners, and destructive actions.

### Named Rules
**The 10% Cobalt Rule.** Electric Cobalt is reserved for primary actions, active selections, and focus states—never use it as a decorative card fill.

**The No-Border Rule.** Buttons, cards, inputs, and list items carry zero borders at rest. Convey boundaries through tonal contrast and spacing; reserve a subtle ring only for keyboard/input focus or validation error feedback.

**The First-Class Dark Rule.** Every Light surface and semantic tint has an explicit Dark counterpart; never ship an unstyled invert.

## Typography

**Display Font:** Roboto (system sans-serif)
**Body Font:** Roboto (system sans-serif)
**Label/Mono Font:** monospace

**Character:** Clean, geometric sans-serif headings paired with uppercase tracked section labels and tabular monospace metadata so students can scan deadlines and counts effortlessly.

### Hierarchy
- **Display** (700, `30px`, `1.15` line-height, `-0.02em` tracking): Welcome and primary onboarding headlines.
- **Headline** (700, `26px`, `1.2` line-height, `-0.01em` tracking): Screen titles (Sign In, Create Account, Assignment Detail).
- **Title** (700, `16px`, `1.35` line-height): Card titles, assignment names, and modal headers.
- **Body** (400, `14px`, `1.5` line-height): Instructions, AI summaries, helper copy, and form inputs (`16px` inside editable text inputs).
- **Label** (700, `11px`, `1.2` line-height, `0.08em` tracking, uppercase): Section headers, metric captions, and field labels.
- **Mono** (500, `12px`, `1.3` line-height): Due dates, countdowns, subtask ratios (`2/5`), and sync run IDs.

### Named Rules
**The Metadata Mono Rule.** Quantitative and temporal tokens (dates, durations, `2/5` subtask counts, run IDs) use `monospace` so columns align visually.

## Layout

Single-column compact mobile layout (`20px`–`24px` horizontal padding) with `8px` (`sm`), `16px` (`md`), and `24px` (`lg`) vertical rhythm. Auth screens use a clean top-aligned flow (header + logo mark, borderless tonal inputs, primary CTA) with an anchored bottom footer/action dock respecting safe-area insets.

## Elevation & Depth

Surfaces are flat by default with zero drop shadows. Depth is conveyed strictly through tonal surface stepping (`canvas` → `surface` → `surface-subtle` / `surface-elevated`) and generous whitespace.

### Named Rules
**The Flat-By-Default Rule.** Cards, buttons, inputs, and bars sit completely flat with no ambient drop shadows.

## Shapes

Every structural element uses smooth rounded corners matching the Teamly logo's curved geometry: `12px` (`rounded-xl`) on buttons, inputs, and status banners; `16px` (`rounded-2xl`) on cards and containers; `8px` (`rounded-lg`) on compact chips and icon tiles; `9999px` (`rounded-full`) on small status dots and pills where appropriate.

## Components

Utilitarian, high-contrast, borderless primitives with minimum `48dp` touch targets and `8dp` spacing between adjacent interactive elements.

### Buttons
- **Shape:** Smooth rounded corners (`12px` radius).
- **Primary:** Electric Cobalt fill (`#2563eb`), white `16px` semibold label, `16px 24px` padding (`min-height: 48px`), no border.
- **Secondary:** Tonal fill (`#e2e8f0` light / `#1e293b` dark), Ink text, `14px 20px` padding (`min-height: 48px`), no border.

### Chips
- **Style:** Rounded tag (`8px` radius), tonal fill, no border, `6px 12px` padding, `12px` semibold label.
- **State:** Unselected uses subtle tonal fill; selected uses Electric Cobalt fill with white text.

### Cards / Containers
- **Corner Style:** Rounded corners (`16px` radius).
- **Background:** Paper Surface (`#ffffff`) in Light mode; Deep Slate (`#0f172a`) or Elevated Slate (`#1e293b`) in Dark mode.
- **Shadow Strategy:** None (flat tonal separation).
- **Border:** None.
- **Internal Padding:** `16px` (`md`) standard; `20px` for hero/summary blocks.

### Inputs / Fields
- **Style:** Borderless recessed tonal surface (`#f8fafc` or `#f1f5f9` light / `#1e293b` dark), `12px` radius, `12px 16px` padding (`min-height: 48px`).
- **Focus:** Subtle `1.5px` Electric Cobalt / Signal Cobalt focus ring (`#2563eb` / `#3b82f6`), or tonal highlight.
- **Error:** Subtle `1.5px` Urgent Crimson ring (`#e11d48`) with inline `12px` error text below.

### Navigation
- **Style:** Flat Material bottom navigation bar (compact width) with rounded active indicators, paired with a borderless top app bar (`48dp` back target).

## Do's and Don'ts

### Do:
- **Do** use rounded corners (`12px` on buttons/inputs, `16px` on cards, `8px` on chips/icon tiles).
- **Do** separate surfaces using tonal stepping and whitespace without borders or drop shadows.
- **Do** enforce `48×48 dp` minimum touch targets with at least `8 dp` spacing between interactive controls.
- **Do** use the official Teamly SVG/PNG brand assets with Light/Dark ink parity.

### Don't:
- **Don't** add `1px` borders to buttons, cards, or resting inputs.
- **Don't** add drop shadows (`shadow-sm` / `shadow-md`) to cards or buttons.
- **Don't** use sharp `0px` corners on primary UI controls.
- **Don't** use Electric Cobalt as a full-screen or full-card decorative background.
