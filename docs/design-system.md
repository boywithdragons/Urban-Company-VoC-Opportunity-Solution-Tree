# Visual Design System

## Design direction
Restrained enterprise analytics / decision-support UI. Neutral surfaces, clear hierarchy, semantic color, minimal decoration.

## Color tokens

| Token | Value | Use |
|---|---|---:|
| Canvas | `#F8FAFC` | App background |
| Surface | `#FFFFFF` | Cards/panels |
| Surface alt | `#F1F5F9` | Subtle headers/blocks |
| Primary text | `#0F172A` | Main text |
| Secondary text | `#475569` | Supporting text |
| Border | `#CBD5E1` | Dividers/controls |
| Primary action | `#1D4ED8` | Actions/links/selected emphasis |
| Outcome | `#334155` | Outcome node tag |
| Opportunity | `#1D4ED8` | Opportunity node tag |
| Solution | `#0F766E` | Solution node tag |
| Experiment | `#6D28D9` | Experiment node tag |
| Danger | `#B91C1C` | Errors |
| Warning | `#B45309` | Caution notices |
| Success | `#166534` | Positive status |

## Typography
- Font: Inter, with system sans fallback.
- Page title: 28px / 700
- Section heading: 20px / 600
- Node title: 16px / 600
- Body: 14px / 400-500
- Metadata: 12px / 500-600
- Labels: 12px uppercase/semibold where appropriate

## Spacing
Scale: 4 / 8 / 12 / 16 / 24 / 32 / 48 px.

## Components
- **Buttons:** 40px min height, 8px radius, visible focus ring, primary/secondary/quiet variants.
- **Inputs/selects:** 40px min height, 1px border, clear labels, full-width in filters.
- **Cards/panels:** white surface, 1px border, 10px radius, subtle shadow.
- **Pills/badges:** used only for meaningful metadata (confidence, source type, counts).
- **Tree rows:** full-width button rows, left selection bar, chevron affordance, type label, metadata.
- **Inspector:** persistent right panel desktop; modal drawer mobile.

## Accessibility/interaction states
- Visible `:focus-visible` outline (`#0F172A`, 2px).
- Hover: light slate background.
- Selected: blue-tinted background + left border.
- Expanded: chevron rotates.
- Disabled: reduced opacity + not-allowed cursor.
- No color-only meaning: labels/text accompany confidence/status.

## Motion
- Minimal transitions (chevron rotation).
- Respects `prefers-reduced-motion: reduce`.
