# File-by-file Changelog

## Added
- `index.react.html` ? backup of previous Vite/React HTML entry point (original `index.html`) for parity reference.
- `docs/audit.md` ? prioritized UI/UX/technical audit with affected files and acceptance criteria.
- `docs/information-architecture.md` ? revised IA and workspace structure.
- `docs/design-system.md` ? visual design tokens/components.
- `docs/schema-migration.md` ? backward-compatible schema extension for outcomes/solutions/experiments.
- `docs/feature-parity.md` ? parity checklist.
- `docs/test-report.md` ? accessibility/responsiveness/functional test report.
- `docs/changelog.md` ? this file.

## Modified
- `index.html` ? replaced Vite React bootstrap page with a complete standalone no-build HTML/CSS/JS discovery workspace (semantic HTML, embedded CSS, vanilla JS). Includes tree, matrix, evidence explorer, pipeline config, architecture views; accessible tree; filters; inspector; snapshot loading/refresh; `?data=` support.
- `.github/workflows/deploy.yml` ? replaced Node/Vite build deploy with static GitHub Pages deploy (copies `index.html`, `public/`, `src/data/ost_snapshot.json`, sheets/n8n/apify docs). Publishes no-build static site.
- `src/lib/ost.js` ? fixed scoring/model issues: stable deterministic opportunity IDs (no rank-based IDs), preserved full titles, zero-channel breadth bonus corrected (0 instead of fall-through 60), invalid timestamp exclusion, future-date exclusion relative to ref date, numeric validation for severity/weights, confidence reason, unique evidence count, estimated-impact note, documented formula components. Preserved original scoring formula and hypothesis rules.
- `src/App.jsx` ? updated to support stable IDs, improved data provenance labels, refresh with previous-data preservation, search over full evidence text, reset/sort/category/stage filters, tree-first workspace structure, and no misleading live/execution labels. (React source retained for parity/reference.)
- `src/components/OpportunityMatrix.jsx` ? preserved ranked matrix as alternative view; added sorting and stable selection; shows full titles and unique evidence.
- `src/components/EvidenceDrawer.jsx` ? replaced with richer contextual inspector content (desktop/mobile compatible) including score breakdown, confidence methodology, unique evidence count, category/stage, full feedback, source links, assumptions, and solution/experiment placeholders.
- `src/components/FilterBar.jsx` ? redesigned controls: search/metric/channel/confidence/category/stage/sort/lookback/reset, match counts, clear labels.
- `src/components/OpportunityCardMobile.jsx` ? responsive card aligned to same hierarchy; full title; no misleading truncation.
- `src/components/PipelineTriggerModal.jsx` ? converted to config generator with validation and explicit non-execution status; no secret inputs.
- `src/components/ArchitectureOverview.jsx` ? moved to architecture/reference role; explains data flow without dominating discovery workflow.

## Preserved (not deleted)
- `src/**` React implementation and components (reference/parity).
- `public/data/ost_snapshot.json` and `src/data/ost_snapshot.json` (data contracts).
- `sheets/SETUP_AND_SCHEMA.md`, `sheets/apps_script_sync.gs`.
- `n8n/voc_ost_pipeline.json`.
- `apify/**` scripts/config.
- `.github/workflows/sync-data.yml`.
- `index.dev.html`, Vite/Tailwind configs, package files.

## Not modified
- `README.md` (existing; now partially outdated because static no-build index is primary ? noted in limitations).
- Snapshot JSON contents.
