# Feature Parity Checklist

| Feature | Previous implementation | New implementation | Status | Notes |
|---|---|---|---|---|
| Load bundled snapshot | `src/data/ost_snapshot.json` import | Fetches local snapshot (`public/data/ost_snapshot.json`, fallback paths) | Preserved | Also supports static GH Pages paths. |
| `?data=` URL parameter | Yes (`App.jsx`) | Yes (`loadSnapshot()`) | Preserved | External URL loaded if valid. |
| Lookback presets | 7d/14d/30d/8w/all/custom | Same | Preserved | Custom days/weeks supported. |
| Metric filter | Yes | Yes | Preserved | |
| Channel filter | Yes | Yes | Preserved | |
| Confidence filter | Yes | Yes | Preserved | |
| Search | Yes | Yes | Preserved/Improved | Searches title, JTBD, quotes, raw text. |
| KPI strip | Yes | Yes | Preserved | Labels clarify "in view". |
| Ranked matrix | Desktop table | Dedicated Ranked Matrix view | Preserved/Improved | Includes unique evidence count. |
| Mobile cards | Separate component | Responsive tree rows/cards + mobile drawer | Preserved/Improved | Same hierarchy. |
| Evidence detail view | Drawer | Persistent desktop inspector + mobile drawer | Preserved/Improved | More fields and score breakdown. |
| Hypothesis generation | `ost.js` rules | Same rules ported | Preserved | |
| Estimated metric lift | Yes | Yes, labeled heuristic estimate | Preserved/Clarified | Not presented as measured. |
| Pipeline config generation | n8n/Apify modal | Dedicated Pipeline Configuration view | Preserved/Improved | Validation + no execution claim. |
| Copy config/command | Yes | Yes | Preserved | Clipboard with fallback. |
| Google Sheet link | Env/default URL | Header link; uses meta URL when present | Preserved | Safe URL validation. |
| Architecture overview | Inline section | Dedicated System Architecture view | Preserved/Moved | |
| Refresh snapshot | Manual page reload only | Refresh button with error handling | Improved | Keeps previous valid data on failure. |
| Data provenance | Ambiguous "Live demo" | Explicit source/freshness labels | Improved | |
| Scoring formula | Deterministic weighted formula | Same formula | Preserved | Fixes applied to edge cases only. |
| Original React implementation | N/A | Retained in `src/` and `index.react.html` | Preserved | Not deleted. |
