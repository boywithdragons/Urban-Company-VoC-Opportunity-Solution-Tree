# VoC OST Engine — Google Sheets Setup & Schema (3-Tab Data Layer)

This system uses one Google Sheet workbook as the working data layer. The Apify runner (pify/scrape_and_enrich.mjs) and GitHub Actions workflow upsert rows into these tabs on every scheduled/manual run.

**Workbook name (suggested):** `UC_VoC_OST_Master`  
**Tabs:** `raw_voc`, `ai_signals`, `opportunity_matrix`

---

## 1) Create the Google Sheet and tabs
1. Create a new Google Sheet named `UC_VoC_OST_Master`.
2. Create/rename three tabs exactly:
   - `raw_voc`
   - `ai_signals`
   - `opportunity_matrix`
3. Paste the headers below into row 1 of each tab (exact names).

### Tab 1 — `raw_voc` (raw Voice-of-Customer)
| Column | Description |
|---|---|
| voc_id | Unique deterministic ID (e.g., `rd-abc123`, `yt-...`, `as-...`, `int-...`) |
| source_channel | `Reddit` \| `YouTube` \| `App Store` \| `Internal Docs` |
| source_url | Public URL / internal reference |
| author_hash | Pseudonymized author key (no PII) |
| published_at | ISO 8601 timestamp |
| ingested_at | ISO 8601 timestamp |
| raw_text | Raw feedback text (cleaned) |
| service_category | `Salon` \| `Cleaning` \| `Appliance Repair` \| `Plumbing` \| `Painting` |
| journey_stage | `Discovery` \| `Booking` \| `Onboarding` \| `Fulfillment` \| `Post-Service` |

**Header row (paste):**
`voc_id	source_channel	source_url	author_hash	published_at	ingested_at	raw_text	service_category	journey_stage`

### Tab 2 — `ai_signals` (structured OST signals)
| Column | Description |
|---|---|
| signal_id | Unique signal ID (e.g., `sig-<voc_id>`) |
| voc_id | FK to `raw_voc.voc_id` |
| recurring_problem | Canonical problem label |
| blocked_jtbd | JTBD: "When I [situation], I want to [motivation], so I can [outcome]." |
| severity_score | 1-5 (5=blocker/churn) |
| channel_weight | Reddit=1.0, YouTube=1.1, App Store=1.2, Internal Docs=1.3 |
| evidence_weight | `severity_score * channel_weight` |
| target_metric | `Activation` \| `Onboarding Churn` \| `Repeat Booking` \| `Cancellation Rate` |
| extracted_quote | Verbatim quote <= 150 chars |
| processed_at | ISO 8601 timestamp |

**Header row (paste):**
`signal_id	voc_id	recurring_problem	blocked_jtbd	severity_score	channel_weight	evidence_weight	target_metric	extracted_quote	processed_at`

### Tab 3 — `opportunity_matrix` (ranked opportunities)
| Column | Description |
|---|---|
| opp_id | OPP-001 (ranked) |
| opportunity_title | Short title |
| recurring_problem_summary | Canonical problem |
| blocked_jtbd | Representative JTBD |
| channels_present | Comma-separated channels |
| channel_count | Number of unique channels |
| weighted_evidence_score | Sum of evidence_weight |
| avg_severity | Average severity (1-5) |
| target_business_metric | Activation / Onboarding Churn / Repeat Booking / Cancellation Rate |
| estimated_metric_lift | Estimated impact range |
| testable_hypothesis | If we..., then... because... |
| confidence_level | High / Medium / Low |
| priority_rank_score | Deterministic score (see formula) |
| latest_evidence_date | Latest published_at in group |
| sample_quotes_json | JSON array of top quotes with source/url |

**Header row (paste):**
`opp_id	opportunity_title	recurring_problem_summary	blocked_jtbd	channels_present	channel_count	weighted_evidence_score	avg_severity	target_business_metric	estimated_metric_lift	testable_hypothesis	confidence_level	priority_rank_score	latest_evidence_date	sample_quotes_json`

---

## 2) Deterministic scoring formula (used by pipeline + UI)
$$\text{Priority Score} = (\text{Weighted Evidence} \times 0.35) + (\text{Avg Severity} \times 20 \times 0.30) + (\text{Channel Breadth Bonus} \times 0.20) + (\text{Confidence Multiplier} \times 0.15)$$

Where:
- **Channel Breadth Bonus**: 1 channel = 10, 2 = 30, 3 = 45, 4 = 60
- **Confidence Multiplier**: High = 100, Medium = 65, Low = 35
- **Confidence rule** (default): High if signals >= 4 and channels >= 3; Medium if signals >= 2 and channels >= 2; else Low.

### Google Sheets formula (row 2 example in `opportunity_matrix`)
Assuming columns are: `G=weighted_evidence_score`, `H=avg_severity`, `F=channel_count`, `L=confidence_level`:
```
=(G2*0.35) + (H2*20*0.30) + (IFS(F2=1,10,F2=2,30,F2=3,45,F2>=4,60,TRUE,10)*0.20) + (IFS(L2="High",100,L2="Medium",65,TRUE,35)*0.15)
```

---

## 3) LLM extraction prompt & JSON schema (used by pipeline)
**System prompt (canonical):**
> You are a Product Discovery Analyst for Urban Company (consumer services marketplace). Extract a structured Opportunity Solution Tree signal from the VoC record. No sentiment summary. Use canonical problem labels.
> Rules:
> - blocked_jtbd must be: "When I [situation], I want to [motivation], so I can [outcome]."
> - severity_score 1-5 (5=churn/blocker/workaround, 3=notable friction, 1=minor).
> - extracted_quote <= 150 chars, verbatim from raw_text.
> - target_metric one of: Activation, Onboarding Churn, Repeat Booking, Cancellation Rate.
> - service_category one of: Salon, Cleaning, Appliance Repair, Plumbing, Painting.
> - journey_stage one of: Discovery, Booking, Onboarding, Fulfillment, Post-Service.
> - If not a product opportunity, set is_relevant false and recurring_problem "Not Relevant".
> Return ONLY valid JSON matching the schema.

**JSON Schema (structured output):**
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

## 4) Google Service Account setup (for Apify/Apps Script sync)
1. In Google Cloud Console, create/select a project.
2. Enable **Google Sheets API**.
3. Create a **Service Account** and download JSON key.
4. Save key as `secrets/service-account.json` (DO NOT commit).
5. Share the Google Sheet with the service account email as **Editor**.
6. Set env vars:
   - `GOOGLE_SHEET_ID=<spreadsheet id>`
   - `GOOGLE_SERVICE_ACCOUNT_FILE=./secrets/service-account.json`

---

## 5) Apps Script helper (optional)
Use `sheets/apps_script_sync.gs` inside the Sheet (Extensions → Apps Script) to:
- normalize headers
- recompute priority score for `opportunity_matrix`
- expose a simple web app endpoint for external integrations (optional)

---

## 6) Sample rows
A realistic 25-row sample dataset is provided in the web app snapshot: `public/data/ost_snapshot.json` (raw_voc + ai_signals). You can import it into Sheets via CSV/Apps Script or let the pipeline upsert.
