# Phase 3/4 discovery data contract

Schema version `2.0.0` extends (and does not replace) `raw_voc`, `ai_signals`, and `opportunity_matrix`. The Apps Script creates the normalized `outcomes`, `metrics`, `opportunities`, `evidence_mapping`, `solutions`, `assumptions`, `experiments`, `experiment_results`, `product_decisions`, `continuous_learning`, and `discovery_audit_log` tabs with the required headers.

## Validation and ownership

- Every primary key is immutable. IDs, rather than ranks or Sheet row positions, form all relationships. Writes are idempotent primary-key upserts.
- Foreign keys must exist before writes: outcome/parent opportunity, evidence/signal, solution, experiment and result links. Nullable links mean genuinely unknown, not an inferred value.
- Store structured lists (`*_ids`, dependencies, secondary and guardrail metrics) as JSON arrays. Timestamps are ISO 8601; numeric score scales are explicitly recorded with their formula/version.
- `evidence_direction`: `Supporting`, `Contradictory`, `Neutral`, or `Inconclusive`. Missing evidence is never negative evidence.
- Discovery owns evidence/opportunities/solutions; Analytics owns metrics/results; Product owns decisions; Finance approves monetary assumptions; Security/Legal review sensitive assumptions.
- Audit rows are append-only and record actor, change reason, workflow/model/prompt version and timestamp.

## Lifecycle and AI safety

Generated solutions default to `Proposed — Awaiting Review`; experiments default to `Draft`. The permitted experiment path is Draft → Awaiting review → Approved → Scheduled → Running → Completed or Inconclusive, with pause/cancel/archive history retained. Running needs approval and a real start date; completion needs a result or documented data absence. Product decisions always require human approval.

AI enrichment links each opportunity to actual evidence/signal IDs, keeps uncertain semantic matches for review, and separates observed feedback from hypothesized business consequences. Solution and experiment generation must be backend-mediated; the static dashboard therefore displays disabled/explicit missing-dependency states rather than pretending it ran an agent.

## Scoring, confidence, and impact

Legacy matrix scoring remains score version `1.0.0`. New frameworks must persist inputs, definitions, weights, source, missing inputs, confidence, timestamp and rank history. Weight totals equal 1.0. RICE requires reach (or explicitly labeled proxy), 0–1 confidence and positive effort; Cost of Delay needs defensible value per time.

Keep problem existence, prevalence, business-metric, solution, and financial-impact confidence separate. Heuristic values must never be labelled calibrated probabilities. Impact records are labelled `Observed`, `Estimated`, or `Hypothetical scenario`; unavailable baselines remain unavailable, never zero. Use a consistent time period/currency and do not double count revenue and savings. Scenario ranges are deterministic sensitivity ranges unless statistically justified distributions are documented.
