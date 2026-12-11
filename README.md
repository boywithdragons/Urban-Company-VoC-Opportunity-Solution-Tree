# VoC OST Engine (Urban Company) — Continuous Discovery & Opportunity Solution Tree

A production-ready, portfolio-grade **Voice-of-Customer (VoC) Opportunity Solution Tree engine** for a consumer services marketplace (modeled on Urban Company).

It collects multi-channel feedback, enforces a **lookback time window** (`days` or `weeks`), extracts structured opportunities with an LLM (not generic sentiment), stores data in a **3-tab Google Sheets** data layer, and publishes a **mobile-first React dashboard** on **GitHub Pages**.

## What you get
- **Dual ingestion engines (user-selectable):** n8n workflow JSON + Apify/Node runner
- **3-tab Google Sheets schema:** `raw_voc`, `ai_signals`, `opportunity_matrix`
- **Deterministic scoring:** Weighted Evidence + Severity + Channel Breadth + Confidence
- **Interactive web showcase:** time-window filter, engine selector/payload generator, evidence drawer, mobile cards
- **GitHub Pages-ready:** Vite `base: './'` + deploy workflow

## Phase 3/4 extension

The dashboard now preserves stable opportunity identifiers across re-ranking and includes a responsive, keyboard-operable Discovery Lifecycle view: Outcome → Opportunity → Solution → Experiment, with contextual assumption/result/decision support when those records exist. It never fabricates child records; absent backend data is shown as an explicit actionable empty state.

The Sheets helper now provisions normalized discovery tabs for outcomes, metrics, opportunities, evidence mappings, solutions, assumptions, experiments, results, decisions, continuous learning, and append-only audit events. See [the Phase 3/4 contract](sheets/PHASE_3_4_SCHEMA.md) for relationship, lifecycle, scoring, confidence, and impact governance.

The new Impact Scenario model accepts only user-supplied inputs and labels all output as hypothetical. Missing inputs return “Not calculable”; the app does not substitute synthetic financial or performance data.

---

## Repository file tree
```text
voc-ost-engine/
  .github/workflows/
    deploy.yml                     # GitHub Pages build/deploy
    sync-data.yml                  # Optional scheduled snapshot refresh
  apify/
    input.example.json             # Apify/runner input (lookback + sources)
    scrape_and_enrich.mjs          # Standalone Node runner (Apify + LLM + Sheets)
  n8n/
    voc_ost_pipeline.json          # Importable n8n workflow (webhook + cutoff + LLM + Sheets)
  public/
    data/ost_snapshot.json         # Rich demo dataset (works out of the box)
  sheets/
    SETUP_AND_SCHEMA.md            # 3-tab headers, formulas, setup, prompt/schema
    apps_script_sync.gs            # Apps Script helper (headers, scoring, webhook)
  src/
    components/
      ArchitectureOverview.jsx
      EvidenceDrawer.jsx
      FilterBar.jsx
      OpportunityCardMobile.jsx
      OpportunityMatrix.jsx
      PipelineTriggerModal.jsx
    data/ost_snapshot.json         # Bundled snapshot for the app
    lib/ost.js                     # Scoring/aggregation + lookback logic
    App.jsx
    index.css
    main.jsx
  .env.example
  index.html
  package.json
  postcss.config.js
  tailwind.config.js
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
Open the local URL shown by Vite. The app loads the bundled snapshot (`src/data/ost_snapshot.json`) and works immediately.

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

Full details, formulas, and Apps Script: `sheets/SETUP_AND_SCHEMA.md`.

---

## 3) LLM extraction prompt & structured schema (canonical)
The pipeline maps raw comments into OST nodes (no generic sentiment). Use this schema with OpenAI Structured Outputs or Gemini responseSchema.

**System prompt (summary):** Product Discovery Analyst for Urban Company; extract canonical `recurring_problem`, `blocked_jtbd` ("When I..., I want..., so I can..."), `severity_score` 1-5, `target_metric`, `extracted_quote` (<=150 chars, verbatim), category/stage; mark irrelevant items.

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
$$\text{Priority Score} = (\text{Weighted Evidence} \times 0.35) + (\text{Avg Severity} \times 20 \times 0.30) + (\text{Channel Breadth Bonus} \times 0.20) + (\text{Confidence Multiplier} \times 0.15)$$

- **Channel Breadth Bonus:** 1 ch = 10, 2 = 30, 3 = 45, 4 = 60
- **Confidence Multiplier:** High = 100, Medium = 65, Low = 35
- **Confidence rule:** High if signals >= 4 and channels >= 3; Medium if signals >= 2 and channels >= 2; else Low
- **Evidence weight per signal:** `severity_score * channel_weight` (Reddit 1.0, YouTube 1.1, App Store 1.2, Internal Docs 1.3)

The web app recomputes scores live from `ai_signals` + `raw_voc` for the selected lookback window.

---

## 5) Ingestion Engine Option A — n8n (importable)
File: `n8n/voc_ost_pipeline.json`

**How it works:** Webhook receives `{ "lookback_value": 2, "lookback_unit": "weeks", "sources": [...] }` -> computes cutoff -> fetches public sources (Reddit RSS + App Store RSS JSON) -> filters by `published_at >= cutoff` -> dedupes -> upserts `raw_voc` to Google Sheets -> calls LLM (structured JSON) -> upserts `ai_signals`.

**Setup:**
1. Import `n8n/voc_ost_pipeline.json` into n8n.
2. Set credentials:
   - `Google Sheets OAuth2 - UC Discovery` (Google Sheets nodes)
   - `OpenAI API - UC Discovery` (LLM HTTP node) — or swap to Gemini node.
3. Set `google_sheet_id` in the Config node (or pass in webhook body).
4. Activate workflow and POST to the webhook URL.

**Example trigger (also generated in the app's “Pipeline Config” modal):**
```bash
curl -X POST "https://YOUR_N8N_HOST/webhook/voc-ost-ingest" \
  -H "Content-Type: application/json" \
  -d '{"lookback_value":2,"lookback_unit":"weeks","sources":["reddit","youtube","appstore","internal_docs"],"target_product":"Urban Company"}'
```

> Note: YouTube and internal-docs ingestion can be added as extra branches (same cutoff + schema). The Apify engine includes YouTube/Play Store/Internal Docs paths out of the box.

---

## 6) Ingestion Engine Option B — Apify / Node runner
Files: `apify/scrape_and_enrich.mjs`, `apify/input.example.json`

**How it works:** computes cutoff from `lookbackDays` -> fetches Reddit (public JSON), YouTube comments (Apify actor, optional), App Store + Google Play (Apple RSS + Apify actor optional), Internal Docs (`data/internal_docs.json`) -> filters by cutoff -> LLM structured extraction -> upserts to Google Sheets -> writes `public/data/ost_snapshot.json`.

**Setup:**
```bash
cd voc-ost-engine
npm install apify-client googleapis
export APIFY_TOKEN=...
export OPENAI_API_KEY=...        # or GEMINI_API_KEY + LLM_PROVIDER=gemini
export GOOGLE_SHEET_ID=...
export GOOGLE_SERVICE_ACCOUNT_FILE=./secrets/service-account.json
node apify/scrape_and_enrich.mjs --config apify/input.example.json
```

**Lookback override:**
```bash
node apify/scrape_and_enrich.mjs --lookbackDays 14 --sources reddit,appstore,youtube
```

**Unified env toggle (for your ops/docs):** `INGESTION_ENGINE=n8n | apify` (use in your scheduler/Makefile/CI to pick the engine).

---

## 7) Connect frontend to live data
The demo uses the bundled snapshot. For live data:
- **Option 1 (simple):** rerun the Apify runner to regenerate `public/data/ost_snapshot.json`, commit, redeploy.
- **Option 2:** publish the snapshot JSON (or a Sheets-export JSON) to a URL and open the app with `?data=<url>`.
- **Option 3:** extend `sync-data.yml` with credentials to refresh on schedule.

Set UI links via env (see `.env.example`):
- `VITE_N8N_WEBHOOK_URL`
- `VITE_GOOGLE_SHEET_URL`

---

## 8) Deploy to GitHub Pages (free)
1. Push this repo to GitHub (repo can be named anything, e.g. `voc-ost-engine`).
2. In GitHub: **Settings → Pages → Source = GitHub Actions**.
3. The workflow `.github/workflows/deploy.yml` builds and deploys on push to `main`.
4. Vite is configured with `base: './'`, so assets work at `https://<username>.github.io/<repo>/`.

Optional repo variables (Settings → Secrets and variables → Actions → Variables):
- `VITE_N8N_WEBHOOK_URL`
- `VITE_GOOGLE_SHEET_URL`

---

## 9) Suggested demo flow (for recruiters/PMs)
1. Open the live site.
2. Use **Time Window** presets/custom days-weeks to see scores recalculate.
3. Filter by **Metric / Channel / Confidence**.
4. Click an opportunity to view **evidence quotes, cross-channel breakdown, JTBD, hypothesis**.
5. Open **Run pipeline / Pipeline Config** to see exact n8n vs Apify payloads for the selected window.
6. Open the **Google Sheet** to show the 3-tab data layer.

---

## Notes & safety
- Public data only. Respect platform terms/robots/rate limits.
- No secrets committed. Use `.env` / GitHub Secrets.
- Snapshot data in this repo is synthetic-but-realistic for demo use.
