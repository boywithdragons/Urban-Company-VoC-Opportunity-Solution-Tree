# VoC OST Engine (Urban Company) - Apify-Only Continuous Discovery Platform

A production-ready **Voice-of-Customer (VoC) Opportunity Solution Tree engine** for a consumer services marketplace (modeled on Urban Company).

This refactor uses **Apify as the sole ingestion engine**. It fetches multi-channel public feedback, enforces a **lookback time window** (`days`/`weeks`), extracts structured opportunities with an LLM (not generic sentiment), upserts into a **3-tab Google Sheets** data layer, exports a snapshot, and publishes an interactive **React/Vite dashboard** on **GitHub Pages**.

## What is included
- **Apify-only ingestion runner:** `apify/scrape_and_enrich.mjs` (Reddit, YouTube, App Store, Google Play, Internal Docs)
- **Scheduled + manual runs:** `.github/workflows/sync-data.yml` (`cron` + `workflow_dispatch` with `lookback_days`, `sources`, `target_product`)
- **3-tab Google Sheets schema:** `raw_voc`, `ai_signals`, `opportunity_matrix` (upserted on every run)
- **Deterministic scoring:** Weighted Evidence + Severity + Channel Breadth + Confidence
- **Interactive dashboard:** 2x2 priority bubble matrix, ranked table, OST tree, channel/journey breakdown, evidence drawer, live sheet/snapshot refresh, GitHub run trigger/status
- **GitHub Pages-ready:** Vite `base: './'` + Actions deploy workflow

---

## Repository file tree (key files)
```text
voc-ost-engine/
  .github/workflows/
    deploy.yml                     # GitHub Pages build/deploy
    sync-data.yml                  # Apify scheduled + manual workflow_dispatch sync
  apify/
    input.example.json             # Apify actor IDs + lookback + source config
    scrape_and_enrich.mjs          # Apify ingestion + LLM extraction + Sheets upsert + snapshot export
  public/
    data/ost_snapshot.json         # Synced/exported snapshot (also bundled in src/data)
  sheets/
    SETUP_AND_SCHEMA.md            # 3-tab headers, scoring, setup
    apps_script_sync.gs            # Apps Script helper (headers, scoring, webhook)
  src/
    components/
      ArchitectureOverview.jsx
      ChannelJourneyHeatmap.jsx
      EvidenceDrawer.jsx
      FilterBar.jsx
      OpportunityCardMobile.jsx
      OpportunityMatrix.jsx
      OSTTree.jsx
      PipelineTriggerModal.jsx     # Browser-triggered GitHub Actions workflow_dispatch + status
      PriorityBubbleChart.jsx      # 2x2 bubble priority matrix
    data/ost_snapshot.json         # Bundled demo snapshot
    lib/ost.js                     # Scoring/aggregation/lookback/breakdown logic
    App.jsx
    index.css
    main.jsx
  .env.example
  index.html
  package.json
  vite.config.js
  README.md
```

---

## 1) Run locally (web app)
```bash
cd voc-ost-engine
npm install
npm run dev
```
The app loads the bundled snapshot and supports:
- dynamic lookback filters (7d/14d/30d/8w/custom/all)
- live refresh from `public/data/ost_snapshot.json`
- live connect to a public Google Sheet (gviz read, no API key)
- browser-triggered GitHub Actions run (requires PAT with `workflow` scope; stored in browser localStorage only)

### Build
```bash
npm run build
npm run preview
```

---

## 2) Google Sheets data layer (3 tabs)
Create a Google Sheet (suggested name: `UC_VoC_OST_Master`) with these exact tabs/headers.

### Tab 1: `raw_voc`
`voc_id | source_channel | source_url | author_hash | published_at | ingested_at | raw_text | service_category | journey_stage`

### Tab 2: `ai_signals`
`signal_id | voc_id | recurring_problem | blocked_jtbd | severity_score | channel_weight | evidence_weight | target_metric | extracted_quote | processed_at`

### Tab 3: `opportunity_matrix`
`opp_id | opportunity_title | recurring_problem_summary | blocked_jtbd | channels_present | channel_count | weighted_evidence_score | avg_severity | target_business_metric | estimated_metric_lift | testable_hypothesis | confidence_level | priority_rank_score | latest_evidence_date | sample_quotes_json`

Details: `sheets/SETUP_AND_SCHEMA.md`.

---

## 3) LLM extraction prompt & structured schema (canonical)
The pipeline maps raw comments into OST nodes (no generic sentiment). Use this schema with OpenAI Structured Outputs or Gemini responseSchema.

**JSON Schema:**
```json
{
  "type": "object",
  "properties": {
    "is_relevant": { "type": "boolean" },
    "recurring_problem": { "type": "string" },
    "blocked_jtbd": { "type": "string" },
    "severity_score": { "type": "integer", "minimum": 1, "maximum": 5 },
    "target_metric": { "type": "string", "enum": ["Activation", "Onboarding Churn", "Repeat Booking", "Cancellation Rate"] },
    "extracted_quote": { "type": "string" },
    "service_category": { "type": "string", "enum": ["Salon", "Cleaning", "Appliance Repair", "Plumbing", "Painting"] },
    "journey_stage": { "type": "string", "enum": ["Discovery", "Booking", "Onboarding", "Fulfillment", "Post-Service"] }
  },
  "required": ["is_relevant","recurring_problem","blocked_jtbd","severity_score","target_metric","extracted_quote","service_category","journey_stage"],
  "additionalProperties": false
}
```

---

## 4) Deterministic ranking formula
`Priority Score = (Weighted Evidence * 0.35) + (Avg Severity * 20 * 0.30) + (Channel Breadth Bonus * 0.20) + (Confidence Multiplier * 0.15)`

- **Channel Breadth Bonus:** 1 ch = 10, 2 = 30, 3 = 45, 4 = 60
- **Confidence Multiplier:** High = 100, Medium = 65, Low = 35
- **Confidence rule:** High if signals >= 4 and channels >= 3; Medium if signals >= 2 and channels >= 2; else Low
- **Evidence weight per signal:** `severity_score * channel_weight` (Reddit 1.0, YouTube 1.1, App Store 1.2, Google Play 1.2, Internal Docs 1.3)

The web app recomputes scores live from `ai_signals` + `raw_voc` for the selected lookback window.

---

## 5) Apify ingestion (sole engine)

### Required secrets / config (GitHub Actions or local env)
**Required for live Apify ingestion**
- `APIFY_TOKEN` (secret)
- `VITE_APIFY_TOKEN` or local browser use is **not recommended** for public sites; prefer GitHub Actions secrets
- `APIFY_ACTOR_REDDIT` (var/secret)
- `APIFY_ACTOR_YOUTUBE` (var/secret)
- `APIFY_ACTOR_APPSTORE` (var/secret)
- `APIFY_ACTOR_GOOGLEPLAY` (var/secret)

**Required for LLM extraction (choose one)**
- `OPENAI_API_KEY` + `OPENAI_MODEL` (default `gpt-4.1-mini`), OR
- `GEMINI_API_KEY` + `GEMINI_MODEL` (and set `LLM_PROVIDER=gemini`)

**Required for Google Sheets upsert (runner)**
- `GOOGLE_SHEET_ID` (secret/var)
- `GOOGLE_SERVICE_ACCOUNT_JSON` (secret; full JSON content) or local `GOOGLE_SERVICE_ACCOUNT_FILE`

**Required for frontend live sheet read (public mode)**
- `VITE_GOOGLE_SHEET_ID` or `VITE_GOOGLE_SHEET_URL` (or connect in UI)
- Sheet must be shared as **Anyone with the link can view** for gviz read

**GitHub Actions / browser trigger**
- Repo Actions enabled
- Workflow file: `.github/workflows/sync-data.yml`
- For browser "Run Live Report": GitHub PAT with `workflow` scope (entered in UI, stored only in browser localStorage). Safer option: run from GitHub Actions UI.

**Optional**
- Apify MCP config (local tooling) - not required for production pipeline
- `APIFY_MAX_ITEMS_PER_SOURCE` (default 50)

### Local run
```bash
cd voc-ost-engine
npm install
export APIFY_TOKEN=...
export OPENAI_API_KEY=...
export GOOGLE_SHEET_ID=...
export GOOGLE_SERVICE_ACCOUNT_FILE=./secrets/service-account.json
export APIFY_ACTOR_REDDIT=...
export APIFY_ACTOR_YOUTUBE=...
export APIFY_ACTOR_APPSTORE=...
export APIFY_ACTOR_GOOGLEPLAY=...
node apify/scrape_and_enrich.mjs --config apify/input.example.json
```

### Lookback override
```bash
node apify/scrape_and_enrich.mjs --lookbackDays 14 --sources reddit,appstore,youtube,googleplay
```

The runner:
1. computes cutoff (`published_at >= cutoff`)
2. fetches records via Apify Actors (and internal docs JSON)
3. dedupes
4. runs structured LLM extraction
5. upserts `raw_voc`, `ai_signals`, `opportunity_matrix` to Google Sheets
6. exports `public/data/ost_snapshot.json` and `src/data/ost_snapshot.json`

---

## 6) GitHub Actions sync (scheduled + manual)

Workflow: `.github/workflows/sync-data.yml`

- **Scheduled:** daily cron
- **Manual:** `workflow_dispatch` inputs
  - `lookback_days` (default `30`)
  - `sources` (default `reddit,youtube,appstore,googleplay,internal_docs`)
  - `target_product` (default `Urban Company`)

The workflow runs the Apify runner and commits updated snapshot files if changed.

---

## 7) Connect frontend to live data
Supported modes:
- **Bundled demo snapshot** (default)
- **Remote snapshot JSON** via `?data=<url>`
- **Google Sheet live read** (public/view link via gviz) using Connect Sheet panel
- **Post-run refresh**: after Actions sync commits snapshot, click "Refresh data" (or reload)

Useful env vars (see `.env.example`):
- `VITE_GOOGLE_SHEET_URL` / `VITE_GOOGLE_SHEET_ID`
- `VITE_GITHUB_OWNER` / `VITE_GITHUB_REPO` / `VITE_GITHUB_WORKFLOW`
- `VITE_APIFY_TOKEN` (optional; avoid on public deployments)

---

## 8) Deploy to GitHub Pages (free)
1. Push repo to GitHub.
2. In GitHub: **Settings -> Pages -> Source = GitHub Actions**.
3. `.github/workflows/deploy.yml` builds and deploys on push to `main`.
4. Vite uses `base: './'` for Pages compatibility.

---

## 9) Verification steps (live)
1. **Configure secrets/vars** in GitHub repo settings (Apify + LLM + Google Sheet + service account JSON).
2. **Run workflow manually** (Actions -> "Sync VoC Data (Apify)" -> Run workflow) with `lookback_days=14`.
3. Confirm workflow log shows: Apify fetch counts, signal count, Sheets upsert counts, snapshot written.
4. **Check Google Sheet** tabs (`raw_voc`, `ai_signals`, `opportunity_matrix`) for new/updated rows.
5. **Check dashboard**: open Pages site, click "Refresh data" and/or "Connect Sheet" -> "Load live data"; confirm last sync/source updates.
6. **Check visuals**: 2x2 bubble matrix renders, OST tree expands, channel/journey chart shows selected window, evidence drawer opens on click.
7. **Browser trigger test** (optional): enter PAT (workflow scope) in "Run Live Report" modal and trigger; confirm run appears in Actions.

---

## Notes & safety
- Public data only. Respect platform terms/robots/rate limits.
- No secrets committed. Use `.env` / GitHub Secrets.
- Browser-side GitHub PAT is stored in localStorage only if you choose to use it; prefer Actions UI for shared demos.
- Snapshot data in this repo is demo data until a live sync runs.
