---
name: Teamly — The Swiss Timetable
description: Sharp, utilitarian academic command center built for rapid scanning between classes.
colors:
  primary: "#2563eb"
  primary-bright: "#3b82f6"
  primary-tint: "#eff6ff"
  canvas-light: "#f1f5f9"
  surface-light: "#ffffff"
  surface-subtle-light: "#f8fafc"
  canvas-dark: "#090d16"
  surface-dark: "#0f172a"
  surface-elevated-dark: "#1e293b"
  ink-light: "#0f172a"
  ink-dark: "#f8fafc"
  muted-light: "#64748b"
  muted-dark: "#94a3b8"
  border-light: "#cbd5e1"
  border-dark: "#334155"
  success: "#16a34a"
  warning: "#d97706"
  danger: "#e11d48"
typography:
  display:
    fontFamily: "Roboto, system-ui, -apple-system, sans-serif"
    fontSize: "30px"
    fontWeight: 700
    lineHeight: 1.15
    letterSpacing: "-0.02em"
  headline:
    fontFamily: "Roboto, system-ui, -apple-system, sans-serif"
    fontSize: "24px"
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
  none: "0px"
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
    rounded: "{rounded.none}"
    padding: "16px 24px"
  button-secondary:
    backgroundColor: "{colors.surface-light}"
    textColor: "{colors.ink-light}"
    rounded: "{rounded.none}"
    padding: "14px 20px"
  card:
    backgroundColor: "{colors.surface-light}"
    textColor: "{colors.ink-light}"
    rounded: "{rounded.none}"
    padding: "16px"
  input:
    backgroundColor: "{colors.surface-subtle-light}"
    textColor: "{colors.ink-light}"
    rounded: "{rounded.none}"
    padding: "12px 16px"
  chip:
    backgroundColor: "{colors.surface-light}"
    textColor: "{colors.ink-light}"
    rounded: "{rounded.none}"
    padding: "6px 12px"
  chip-active:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.surface-light}"
    rounded: "{rounded.none}"
    padding: "6px 12px"
---

# Design System: Teamly — The Swiss Timetable

## Overview

**Creative North Star: "The Swiss Timetable"**

Teamly is a precision academic command center designed like a modern university transit board: crisp structural grids, zero ornamental rounding, and instant scanability between classes. Every screen separates immutable Microsoft Teams assignment data from student-owned progress through clear geometric boundaries and disciplined typography.

The visual language is **Sharp. Minimal. Editorial. Technical. Human.** Tonal surface stepping replaces drop shadows, `1px` borders define every container and input, and `3px` left-edge subject bars anchor coursework to its class without cluttering the feed.

**Key Characteristics:**
- Sharp Geometry (`0px` corner radius) across cards, buttons, inputs, chips, and containers.
- Tonal surface stepping paired with `1px` structural borders instead of ambient shadows.
- High-contrast `Roboto` hierarchy combined with `monospace` metadata for due dates, subtask counts, and status codes.
- Equal first-class Light and Dark themes following the device system setting.

## Colors

High-contrast ink on calm tonal paper in Light mode and deep slate obsidian in Dark mode, with a single Electric Cobalt accent reserved for primary actions and active states.

### Primary
- **Electric Cobalt** (`colors.primary`): Primary CTAs, active segmented tabs, selected filter/priority chips, and focused interactive states.
- **Signal Cobalt** (`colors.primary-bright`): Dark-mode interactive links, active tab indicators, and subject fallback color.
- **Cobalt Wash** (`colors.primary-tint`): Subtle banner and active-filter chip background in Light mode.

### Neutral
- **Timetable Canvas Light / Dark** (`colors.canvas-light`, `colors.canvas-dark`): Screen background behind cards and structural blocks.
- **Paper Surface / Deep Slate** (`colors.surface-light`, `colors.surface-dark`): Primary card, header, and modal surfaces.
- **Input Field Light / Elevated Slate** (`colors.surface-subtle-light`, `colors.surface-elevated-dark`): Recessed input fields and secondary containers.
- **Ink Light / Dark** (`colors.ink-light`, `colors.ink-dark`): Primary headings, assignment titles, and active body copy.
- **Muted Slate Light / Dark** (`colors.muted-light`, `colors.muted-dark`): Section overlines, secondary descriptions, timestamps, and placeholders.
- **Hairline Border Light / Dark** (`colors.border-light`, `colors.border-dark`): `1px` structural borders on cards, inputs, and dividers.

### Semantic
- **Completed Emerald** (`colors.success`): Completed assignment status, positive sync confirmations, and adopted AI subtasks.
- **Due Warning Amber** (`colors.warning`): Approaching deadlines, partial sync states, and date-hint badges.
- **Urgent Crimson** (`colors.danger`): Overdue/urgent states, sync errors, validation banners, and destructive delete actions.

### Named Rules
**The 10% Cobalt Rule.** Electric Cobalt is reserved for primary actions, active selections, and focus borders—never use it as a decorative card fill.

**The First-Class Dark Rule.** Every Light surface, border, and semantic badge has an explicit Dark counterpart; never ship an unstyled invert.

## Typography

**Display Font:** Roboto (system sans-serif)
**Body Font:** Roboto (system sans-serif)
**Label/Mono Font:** monospace

**Character:** Tight, utilitarian sans-serif headings paired with uppercase tracked section labels and tabular monospace metadata so students can scan deadlines and counts in milliseconds.

### Hierarchy
- **Display** (700, `30px`, `1.15` line-height, `-0.02em` tracking): Welcome/landing hero statements and primary onboarding titles.
- **Headline** (700, `24px`, `1.2` line-height, `-0.01em` tracking): Screen titles (Sign In, Create Account, Assignment Detail).
- **Title** (700, `16px`, `1.35` line-height): Card titles, assignment names, and modal headers.
- **Body** (400, `14px`, `1.5` line-height): Instructions, AI summaries, helper copy, and form inputs (`16px` inside editable text inputs to prevent zoom/clipping).
- **Label** (700, `11px`, `1.2` line-height, `0.08em` tracking, uppercase): Section headers, metric captions, and field labels.
- **Mono** (500, `12px`, `1.3` line-height): Due dates, countdowns, subtask ratios (`2/5`), sync run IDs, and status codes.

### Named Rules
**The Metadata Mono Rule.** Quantitative and temporal tokens (dates, durations, `2/5` subtask counts, run IDs) use `monospace` so columns align visually.

## Layout

Single-column compact mobile layout (`16px`–`24px` horizontal padding) with `8px` (`sm`), `16px` (`md`), and `24px` (`lg`) vertical rhythm. Auth and onboarding screens use a structured two-zone layout: a left-aligned brand header and capability block at the top, and an anchored full-width action dock at the bottom with safe-area insets respected on all edges.

## Elevation & Depth

Surfaces are flat by default; depth is conveyed through tonal stepping (canvas → surface → elevated surface) and `1px` borders rather than drop shadows.

### Named Rules
**The Flat-By-Default Rule.** Cards, inputs, and bars sit flat with `1px` borders; avoid ambient drop shadows except on the single primary Floating Action Button when floating over scrolling feeds.

## Shapes

Every structural element—cards, buttons, text inputs, chips, badges, banners, and navigation containers—uses **Sharp Geometry (`0px` radius / `rounded-none`)**. Only tiny `8px`–`10px` subject indicator dots may remain circular.

## Components

Utilitarian, high-contrast primitives with minimum `48dp` touch targets and `8dp` spacing between adjacent interactive elements.

### Buttons
- **Shape:** Sharp corners (`0px` radius).
- **Primary:** Electric Cobalt fill (`#2563eb`), white `16px` semibold/bold label, `16px 24px` padding (`min-height: 48px`).
- **Hover / Focus:** Darker cobalt shift or `1px` high-contrast focus outline; disabled state reduces opacity without shifting layout.
- **Secondary / Ghost:** Paper Surface fill (`#ffffff` / `#1e293b`), `1px` border (`#cbd5e1` / `#334155`), Ink text, `14px 20px` padding.

### Chips
- **Style:** Sharp rectangular tag (`0px` radius), `1px` border, `6px 12px` padding, `12px` semibold label.
- **State:** Unselected uses Paper Surface + border; selected uses Electric Cobalt fill with white text.

### Cards / Containers
- **Corner Style:** Sharp corners (`0px` radius).
- **Background:** Paper Surface (`#ffffff`) in Light mode; Deep Slate (`#0f172a`) or Elevated Slate (`#1e293b`) in Dark mode.
- **Shadow Strategy:** None (flat with tonal separation).
- **Border:** `1px solid` hairline border (`#cbd5e1` light / `#334155` dark).
- **Internal Padding:** `16px` (`md`) standard; `20px` for hero/summary blocks.

### Inputs / Fields
- **Style:** Recessed surface (`#f8fafc` light / `#1e293b` dark), `1px solid` border, `0px` radius, `12px 16px` padding (`min-height: 48px`).
- **Focus:** Border shifts to Electric Cobalt (`#2563eb`).
- **Error / Disabled:** Error border shifts to Urgent Crimson (`#e11d48`) with inline `12px` error text below; read-only synced Teams fields use muted surface with a `Synced · Read-only` label.

### Navigation
- **Style:** Material bottom navigation bar (compact width) with sharp active indicators, paired with a top app bar (`48dp` back target + screen title) on detail/sub-screens.

### Subject Accent Strip
- **Signature Component:** A `3px` vertical left-edge color bar on assignment cards and subject rows using the Subject's assigned hex color, paired with a `1px` bordered card frame for instant class scanning.

## Do's and Don'ts

### Do:
- **Do** use Sharp Geometry (`0px` / `rounded-none`) on all cards, buttons, inputs, chips, and banners.
- **Do** separate canvas, card, and input levels with tonal stepping and `1px` borders.
- **Do** enforce `48×48 dp` minimum touch targets with at least `8 dp` spacing between interactive controls.
- **Do** mark synced Microsoft Teams fields clearly as read-only so students know what is authoritative.

### Don't:
- **Don't** use pill buttons, rounded cards (`rounded-xl`/`2xl`/`3xl`), or floating blob containers.
- **Don't** stack multiple drop shadows on cards or use shadows as the primary separator.
- **Don't** use Electric Cobalt as a full-screen or full-card decorative background.
- **Don't** hardcode light-only hex colors that break Dark mode contrast.
