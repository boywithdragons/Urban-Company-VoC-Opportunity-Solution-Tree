# Revised Information Architecture

## Primary navigation (workspace views)

1. **Opportunity Tree** (default landing)
   - Purpose: decide what customer problem to prioritize and what to test next.
   - Structure: `Outcome -> Opportunity -> Solution -> Experiment`.
   - Primary interactions: filter/sort, expand/collapse, select node, inspect evidence.

2. **Ranked Matrix**
   - Purpose: analytical comparison of opportunities using the same filters.
   - Shows: rank, opportunity, metric, evidence volume, unique evidence, avg severity, channels, confidence, score, latest evidence.

3. **Evidence Explorer**
   - Purpose: inspect raw customer evidence behind the currently filtered opportunities.
   - Shows: date, source, linked opportunity, category/stage, severity, quote, source link.

4. **Pipeline Configuration**
   - Purpose: generate/copy ingestion configs for existing n8n/Apify workflows.
   - Explicitly separated from discovery; no execution claim.

5. **System Architecture**
   - Purpose: technical reference for data flow and contracts.
   - Moved out of primary discovery workflow.

## Page layout (Opportunity Tree)

- **Header:** product name, purpose, snapshot refresh, sheet link.
- **Status strip:** data source/provenance, snapshot timestamp, lookback window, record counts, freshness note.
- **KPI strip:** opportunities in view, evidence signals, multi-channel opportunities, top priority score.
- **Filter/control bar:** search, metric, channel, confidence, category, stage, lookback, sort, reset, match count.
- **Main content:** tree (left/primary) + persistent details inspector (right on desktop).
- **Mobile:** same tree; details open in accessible drawer with close/back action.

## Node model

| Node | Primary question | Key metadata |
|---|---|---|
| Outcome | What business outcome are we improving? | Metric name, baseline/target/period if available, counts |
| Opportunity | What customer problem blocks the outcome? | Priority rank, score, confidence, evidence volume, unique evidence, channels, severity, latest evidence |
| Solution | What could we build/change? | Status, description, assumptions, expected impact (if provided) |
| Experiment | How will we validate it? | Hypothesis, success metric/criteria, guardrails, status, result, decision |

## State rules

- Selection and expansion are independent.
- Filters do not clear selection unless the selected node no longer exists.
- Ancestor outcome nodes remain visible when descendants match filters.
- Refresh keeps previous valid snapshot if new load fails.
- URL hash preserves view and selected node (`#view=tree&node=...`).
