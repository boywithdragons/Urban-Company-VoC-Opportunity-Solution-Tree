# Accessibility & Responsiveness Test Report

## Test date
2026-04-11

## Environment / method
- Static code inspection of `index.html` (standalone HTML/CSS/JS).
- Automated checks run locally:
  - `node --check` on extracted embedded script: **PASS** (syntax).
  - JSON parse validation for `public/data/ost_snapshot.json` and `src/data/ost_snapshot.json`: **PASS**.
  - Python structural checks for required landmarks/attributes: **PASS** (see below).
- No live browser screenshot capture tool available in this environment; visual responsive checks are based on CSS breakpoints and layout rules and should be confirmed in a real browser before production deploy.

## Automated/structural checks (executed)

| Check | Result | Evidence |
|---|---|---|
| Embedded JS syntax | PASS | `node --check` exit code 0 |
| Snapshot JSON valid | PASS | `json.load(...)` succeeded for both snapshot files |
| Skip link present | PASS | `a.skip-link` to `#main-content` |
| Landmarks/labels | PASS | `header`, `main`, `nav[aria-label]`, `aside[aria-label]`, labelled sections |
| Tree ARIA roles present | PASS | `role="tree"`, `role="treeitem"`, `role="group"`, `aria-expanded`, `aria-selected`, `aria-level` |
| Tablist roles present | PASS | `role="tablist"`, `role="tab"`, `aria-controls`, `aria-selected` |
| Focus-visible styles present | PASS | `:focus-visible` outline rule |
| Reduced-motion support | PASS | `@media (prefers-reduced-motion: reduce)` |
| Responsive breakpoints present | PASS | media queries at 1200/1024/768/560px |
| No external script dependencies | PASS | no `<script src=...>` except none; inline script only |
| External URL sanitization | PASS | `safeUrl()` allows only http/https |
| HTML escaping for rendered data | PASS | `esc()` used for text fields; links validated |

## Functional test cases

| Case | Method | Result | Notes |
|---|---|---|---|
| Initial load / valid snapshot | Code path review + JSON validation | PASS (code-level) | Loads local snapshot candidates; validates shape. |
| `?data=` external snapshot | Code path review | PASS (code-level) | External URL attempted first when param present. |
| Invalid snapshot handling | Code path review | PASS (code-level) | Validation errors surfaced; error banner shown. |
| Refresh failure preserves previous data | Code path review | PASS (code-level) | Previous `state.snapshot` retained on refresh catch. |
| Empty filter result | Code path review | PASS (code-level) | Empty state with reset action. |
| Search/filter combinations | Code path review | PASS (code-level) | Filters applied together; category/stage/channel/metric/confidence/search/lookback. |
| Stable opportunity IDs | Code path review | PASS | ID from slug+hash of problem, not rank. |
| Expand/collapse | Code path review | PASS (code-level) | Individual toggle, expand all, collapse all. |
| Keyboard tree navigation | Code path review | PASS (code-level) | Arrow Up/Down/Left/Right, Home/End, Enter/Space handlers implemented. |
| Selection persistence | Code path review | PASS (code-level) | Selection stored in state/hash; not reset on filter recompute. |
| Evidence links | Code path review | PASS (code-level) | `safeUrl()`; `target="_blank" rel="noopener noreferrer"`. |
| Pipeline payload generation | Code path review | PASS (code-level) | n8n/apify payloads generated; validation; copy fallback. |
| Long titles/quotes | CSS/code review | PASS (code-level) | No truncation; `word-break`/wrapping; details use `<details>` for full feedback. |
| Missing optional fields | Code path review | PASS (code-level) | Empty states/"Not available"/"Not defined in snapshot". |
| Large dataset guard | Code path review | PASS (code-level) | Evidence explorer caps rendered rows to 500 with notice. |

## Accessibility checklist (WCAG 2.2 AA intent)

| Criterion | Status | Notes |
|---|---|---|
| Semantic structure | PASS | Header/main/nav/aside/footer/sections/headings. |
| Skip navigation | PASS | Skip link to main content. |
| Keyboard operability | PASS (code-level) | Native buttons/inputs/selects; custom tree keyboard handlers. |
| Visible focus | PASS | `:focus-visible` outline. |
| Name/role/value | PASS (code-level) | Labels for form controls; ARIA for tabs/tree/dialog. |
| Color contrast | LIKELY PASS | Palette uses dark text on light surfaces; primary blue #1D4ED8 on white for text/borders used carefully; needs browser contrast audit for all badges. |
| Color not sole cue | PASS | Confidence/status include text labels. |
| Reflow/responsive | PASS (code-level) | Single-column layouts under breakpoints; no fixed widths requiring 2D scroll. |
| Text spacing/zoom | NEEDS BROWSER VERIFY | Layout uses flexible containers; verify at 200% zoom. |
| Reduced motion | PASS | Media query disables transitions/animations. |
| Touch target size | PASS (design) | Controls min height 40px; tree rows padded. |
| Error identification | PASS | Pipeline validation and snapshot load errors shown as text. |

## Responsiveness targets

| Width | Expected behavior | Status |
|---|---|---|
| 320px | Single column, stacked filters/cards, no horizontal page overflow | PASS (CSS review) |
| 375px | Same as 320 with comfortable spacing | PASS (CSS review) |
| 390px | Same | PASS (CSS review) |
| 768px | Two-column KPI/filter grid; mobile details drawer | PASS (CSS review) |
| 1024px | Two-column KPI; inspector becomes stacked | PASS (CSS review) |
| 1440px | Tree + inspector side-by-side | PASS (CSS review) |
| 1920px | Max-width container, readable line lengths | PASS (CSS review) |

## Known test gaps (not executed)
- Real browser rendering/screenshots (Chrome/Edge/Firefox/Safari).
- Screen reader pass (NVDA/VoiceOver) on tree interaction.
- 200% zoom / 400% reflow manual verification.
- Live GitHub Pages deployment smoke test after merge.
- Network-failure simulation in browser DevTools.

These should be run before production deployment.
