# Data Schema Migration / Extension

## Goal
Extend the snapshot model to support an Opportunity Solution Tree (Outcome ? Opportunity ? Solution ? Experiment) while remaining backward-compatible with existing `raw_voc`, `ai_signals`, and `opportunity_matrix` data.

## Existing contracts (preserved)

### `meta`
Existing fields preserved: `product`, `generated_at`, `lookback_window_days`, `sources`, `scoring_formula`.

Optional additions:
- `google_sheet_url` (string URL) ? used by UI link when present.
- `schema_version` (string, e.g. `2.0`).

### `raw_voc` (preserved)
Required/expected fields:
- `voc_id` (string, unique)
- `source_channel` (Reddit|YouTube|App Store|Internal Docs)
- `source_url` (string URL)
- `author_hash` (string, pseudonymized)
- `published_at` (ISO 8601)
- `ingested_at` (ISO 8601)
- `raw_text` (string)
- `service_category` (string)
- `journey_stage` (string)

### `ai_signals` (preserved)
- `signal_id`, `voc_id`, `recurring_problem`, `blocked_jtbd`, `severity_score` (1-5), `channel_weight`, `evidence_weight`, `target_metric`, `extracted_quote`, `processed_at`
- Optional: `is_relevant` (boolean)

### `opportunity_matrix` (preserved)
Existing fields may continue to be produced by pipelines. The new frontend computes the matrix from `raw_voc + ai_signals` for the selected lookback window and does not require this array.

## New optional entities (backward-compatible)

### `outcomes[]`
```json
{
  "outcome_id": "outcome-activation",
  "metric_name": "Activation",
  "baseline": null,
  "target": null,
  "measurement_period": null
}
```
Notes: if absent, UI derives outcomes from `target_business_metric` values present in computed opportunities (no fabricated baselines/targets).

### `solutions[]`
```json
{
  "solution_id": "sol-checkout-price-lock",
  "opportunity_id": "opp-price-increases-at-checkout-vs-service-page-1a2b3c",
  "title": "Show all-inclusive price before payment",
  "description": "Display taxes, fees, and add-ons before checkout and lock final amount.",
  "assumptions": "Users abandon due to price uncertainty; pricing can be calculated before payment.",
  "status": "proposed"
}
```

### `experiments[]`
```json
{
  "experiment_id": "exp-checkout-price-lock-ab",
  "solution_id": "sol-checkout-price-lock",
  "hypothesis": "If users see locked all-inclusive price before payment, onboarding completion will improve.",
  "success_metric": "Onboarding completion rate",
  "success_criteria": "+5% relative improvement vs control",
  "guardrail_metrics": "Refund rate, support tickets",
  "status": "planned",
  "result": null,
  "decision": null
}
```

## ID strategy
- **Opportunity ID:** deterministic stable ID derived from canonical problem (slug + short hash). Does not change when rank changes.
- **Priority rank:** computed per current filter/window and displayed separately.
- **Signal/evidence IDs:** preserve existing `signal_id` / `voc_id`.
- **Solution/experiment IDs:** stable string IDs supplied by source system.

## Compatibility rules
- Missing `outcomes/solutions/experiments` => UI shows informative empty states.
- Unknown extra fields are ignored.
- Existing snapshots without new fields continue to load.
- UI validates shape minimally and surfaces load errors.

## Recommended Google Sheets additions
Add tabs (or equivalent exports) for:
- `outcomes` (`outcome_id, metric_name, baseline, target, measurement_period`)
- `solutions` (`solution_id, opportunity_id, title, description, assumptions, status`)
- `experiments` (`experiment_id, solution_id, hypothesis, success_metric, success_criteria, guardrail_metrics, status, result, decision`)

Keep existing `raw_voc`, `ai_signals`, `opportunity_matrix` tabs unchanged.
