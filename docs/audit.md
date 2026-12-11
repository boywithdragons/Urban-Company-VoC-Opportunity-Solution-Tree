# UI/UX & Technical Audit ? Urban Company VoC Opportunity Solution Tree

**Audit date:** 2026-04-11  
**Auditor:** Product design / front-end / accessibility review (codebase + live endpoint check)  
**Scope:** Live app, full frontend source, data/schema, pipelines, deployment

## Baseline (before changes)

### Live application check
- URL checked: `https://boywithdragons.github.io/Urban-Company-VoC-Opportunity-Solution-Tree/`
- Web fetch result returned only: `# Urban Company VoC Opportunity Solution Tree` / `Loading dashboard?` (no rendered dashboard content captured). This indicates the deployed page may be failing to mount or is serving an app shell without visible content to non-JS fetchers; it warrants a browser console/network verification during deploy.
- Local codebase also contains a Vite bootstrap guard in `index.html` that shows a deployment-misconfiguration message when `window.__VOC_OST_MOUNTED__` is not set within 3s.

### Repository / architecture inspected
- `src/App.jsx`, `src/lib/ost.js`, all components in `src/components/`, `src/main.jsx`, `src/index.css`
- `public/data/ost_snapshot.json`, `src/data/ost_snapshot.json` (identical, 25 raw records / 25 signals)
- `sheets/SETUP_AND_SCHEMA.md`, `sheets/apps_script_sync.gs`
- `n8n/voc_ost_pipeline.json`, `apify/scrape_and_enrich.mjs`, `apify/input.example.json`
- `.github/workflows/deploy.yml`, `.github/workflows/sync-data.yml`
- `index.html`, `index.dev.html`, `vite.config.js`, `package.json`, `README.md`

### Baseline functionality (preserved)
- Snapshot-driven dashboard with KPI strip.
- Lookback presets (7d/14d/30d/8w/all) + custom days/weeks.
- Filters: metric, channel, confidence, search.
- Ranked opportunity matrix (desktop table) + mobile cards.
- Evidence drawer with quotes, JTBD, hypothesis, estimated lift, source links.
- Pipeline trigger modal with n8n/Apify payload generation and copy.
- Architecture overview ("How this works").
- `?data=` URL parameter support.
- Google Sheet link (env/default placeholder).
- Deterministic scoring formula and hypothesis rules.
- GitHub Pages deployment workflow.

## Prioritized issue register

| Priority | Severity | Area | Affected file(s) | Issue | User impact | Fix implemented | Acceptance criteria |
|---|---|---|---|---|---|---|---|
| P0 | High | Information architecture | `src/App.jsx`, `src/components/ArchitectureOverview.jsx` | Architecture/how-it-works dominates primary workflow; no explicit Opportunity Tree view; no dedicated Pipeline/Architecture views. | PMs must parse system internals before assessing opportunities; discovery workflow is unclear. | Replaced with workspace views: Opportunity Tree (default), Ranked Matrix, Evidence Explorer, Pipeline Configuration, System Architecture. | Default landing view is Opportunity Tree; architecture is available but not inline in primary flow. |
| P0 | High | Data model / identity | `src/lib/ost.js` | Opportunity IDs were rank-dependent (`OPP-001` reassigned after sort), making identity unstable across recalculations/filters. | Links, discussions, and tracking break when ranking changes. | Stable deterministic IDs (`opp-<slug>-<hash>`) based on canonical problem; rank shown separately as view metadata. | Same opportunity keeps same ID across lookback/sort changes; rank updates independently. |
| P0 | High | Scoring correctness | `src/lib/ost.js` | Zero-channel case would return breadth bonus 60 (fall-through); invalid/future timestamps not excluded; missing numeric values coerced silently. | Scores can be misleading; future-dated records can leak into windows; missing data can look like real zero. | Added numeric validation, invalid-date exclusion, future-date exclusion (relative to snapshot ref), 0-channel bonus = 0, missing severity shown as N/A. | Records with invalid/future dates excluded from window; 0-channel -> 0 bonus; missing severity renders "N/A" not "0". |
| P0 | High | Data trust / labeling | `src/App.jsx`, `src/components/PipelineTriggerModal.jsx`, `src/components/EvidenceDrawer.jsx` | "Live demo"/pipeline language implied execution/real-time state; estimated metric lift presented as impact without "unvalidated estimate" framing. | Stakeholders may mistake estimates/config copy for measured outcomes or executed pipelines. | Added explicit provenance labels (bundled/local/external snapshot), "heuristic estimate, not measured" labels, pipeline "not executed" status. | UI never claims pipeline executed; estimates labeled as heuristic/unvalidated. |
| P1 | High | Usability / tree model | `src/components/OpportunityMatrix.jsx`, `src/App.jsx` | No Outcome?Opportunity?Solution?Experiment hierarchy; no expand/collapse tree; no persistent inspector; row click only opened drawer. | Users cannot reason in discovery-tree structure; context is lost on close. | Implemented hierarchical tree with outcome grouping, expandable nodes, persistent desktop inspector, mobile details drawer. | Tree shows O?Opp?Sol?Exp; selection persists; inspector updates on selection. |
| P1 | High | Content truncation | `src/lib/ost.js` | `toTitle()` truncated opportunity titles to 72 chars. | Meaningful customer problems become ambiguous. | Preserved full `opportunity_title` (canonical problem). | Long titles render fully (wrapped) in tree/matrix/details. |
| P1 | Medium | Filter/state behavior | `src/App.jsx`, `src/components/FilterBar.jsx` | No sort control; no category/stage filters; no reset; no match count by total; filter semantics not explained; selection reset risk. | Hard to explore evidence; users lose context. | Added sort (priority/evidence/severity/recency), category/stage filters, reset, match counts, preserved selection/expansion where possible. | Filters update view without clearing selected node unnecessarily; reset restores defaults. |
| P1 | Medium | Accessibility | All components | No skip link; no tree ARIA pattern; icon-only/visual controls lacked complete semantics; drawer not fully managed; focus/keyboard support incomplete. | Keyboard/screen-reader users cannot operate tree reliably. | Added skip link, semantic landmarks, labels, focus-visible styles, tree roles + roving tabindex + arrow/home/end/enter/space handling, dialog semantics for mobile details. | Keyboard can navigate tree and tabs; focus visible; controls have names. |
| P1 | Medium | Responsiveness | `src/components/*` | Desktop table hidden on mobile replaced by separate card model; layout not designed as shared responsive hierarchy. | Mobile users get a different, less capable mental model. | Single responsive hierarchy with stacked nodes/cards and mobile details drawer; no horizontal page overflow patterns. | Works at 320?1920 widths; touch targets >= 44px for primary controls. |
| P1 | Medium | Pipeline safety/clarity | `src/components/PipelineTriggerModal.jsx` | Modal implied "Run pipeline"; copy gave commands with placeholder secrets; no field validation; no clear "not executed" state. | Risk of secret misuse and false execution confidence. | Dedicated Pipeline view with validation, explicit "not executed" status, no secret collection, command/config copy only. | Invalid config blocked; no execution claim; no secrets stored. |
| P2 | Medium | Evidence transparency | `src/components/EvidenceDrawer.jsx`, `src/lib/ost.js` | No unique evidence count; no confidence methodology; no score breakdown; no category/stage display; quotes only showed extracted quote. | PM cannot judge confidence or inspect evidence quality. | Inspector shows score components, confidence rule, unique evidence count, categories/stages, full feedback text, source/date/link. | Evidence panel exposes methodology and raw context. |
| P2 | Medium | Deployment/build fragility | `index.html`, `deploy.yml` | Required Vite build for a primarily static dashboard; source-serving confusion risk; bootstrap failure message indicates past deploy issues. | Site can break on Pages config/build mismatches. | Added standalone no-build `index.html` (embedded CSS/JS) and static deploy workflow; preserved original as `index.react.html`. | GitHub Pages can serve static `index.html` + `public/data` without npm build. |
| P2 | Low | Encoding/text artifacts | `src/App.jsx`, `src/lib/ost.js`, data strings | Mojibake/garbled characters visible in source (encoding artifacts). | Unprofessional UI copy; confusing symbols. | Rebuilt static UI with clean UTF-8 text; preserved source data as-is except safe rendering. | UI renders readable labels and punctuation. |
| P2 | Low | Styling | `src/index.css`, components | Generic Tailwind utility look, inconsistent visual hierarchy for enterprise decision support. | Feels like demo dashboard, not decision workspace. | Applied restrained enterprise design system (specified palette/type/spacing). | Consistent surfaces, typography, spacing, and semantic color use. |

## Issues intentionally not changed
- Did not delete React source files (`src/*`) to preserve feature parity reference.
- Did not modify n8n/Apify/Sheets scripts except documentation references; no credentials added.
- Did not normalize/cap existing priority score formula.
- Did not fabricate solutions/experiments/outcome baselines in snapshot data.

## Evidence from code inspection
- Rank-based IDs: `src/lib/ost.js` assigned `OPP-${idx+1}` after sort.
- Title truncation: `toTitle()` sliced to 72 chars.
- Breadth bonus: `channelCount === 1 ? 10 : channelCount === 2 ? 30 : channelCount === 3 ? 45 : 60` (0-channel fell through to 60).
- Date handling: no invalid-date guard and no future-date exclusion.
- Pipeline modal: "Run fresh ingestion..." copy and no real execution state.
