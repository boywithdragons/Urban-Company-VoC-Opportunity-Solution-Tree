import React from 'react';

const METRIC_COLORS = {
  Activation: '#3b82f6',
  'Onboarding Churn': '#f43f5e',
  'Repeat Booking': '#10b981',
  'Cancellation Rate': '#f59e0b'
};

function clamp(n, a, b) { return Math.max(a, Math.min(b, n)); }

export default function PriorityBubbleChart({ rows, onSelect }) {
  // X-axis = Weighted Evidence / Channel Breadth (evidence density across channels)
  // Y-axis = Avg Severity (1-5)
  const xVal = (r) => Number(r.weighted_evidence_score || 0) / Math.max(1, Number(r.channel_count || 1));
  const maxX = Math.max(2, ...rows.map((r) => xVal(r))) * 1.2;
  const maxScore = Math.max(1, ...rows.map((r) => Number(r.priority_rank_score || 0)));

  const width = 920;
  const height = 420;
  const pad = { l: 58, r: 24, t: 20, b: 48 };
  const iw = width - pad.l - pad.r;
  const ih = height - pad.t - pad.b;

  const sx = (x) => pad.l + (clamp(x, 0, maxX) / maxX) * iw;
  const sy = (y) => pad.t + ih - ((clamp(y, 1, 5) - 1) / 4) * ih;
  const sr = (score) => 8 + (clamp(score, 0, maxScore) / maxScore) * 22;

  const midX = maxX / 2;
  const midY = 3;

  const quadrants = [
    { x: pad.l, y: pad.t, w: sx(midX) - pad.l, h: sy(midY) - pad.t, label: 'Monitor (high severity, low breadth)', color: '#fff7ed' },
    { x: sx(midX), y: pad.t, w: pad.l + iw - sx(midX), h: sy(midY) - pad.t, label: 'Act now (high severity, high breadth)', color: '#fef2f2' },
    { x: pad.l, y: sy(midY), w: sx(midX) - pad.l, h: pad.t + ih - sy(midY), label: 'Low priority', color: '#f8fafc' },
    { x: sx(midX), y: sy(midY), w: pad.l + iw - sx(midX), h: pad.t + ih - sy(midY), label: 'Validate (lower severity, high breadth)', color: '#eff6ff' }
  ];

  return (
    <div className="bg-white border border-slate-200 rounded-xl shadow-card p-4">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between mb-3">
        <div>
          <h3 className="text-sm font-semibold text-slate-900">2x2 Opportunity Priority Matrix</h3>
          <p className="text-xs text-slate-500 mt-1">X = Weighted Evidence / Channel Breadth (density). Y = Avg Severity. Bubble = Priority Rank Score. Color = Target Metric. Click a bubble for evidence.</p>
        </div>
        <div className="flex flex-wrap gap-2 text-[11px]">
          {Object.entries(METRIC_COLORS).map(([k, v]) => (
            <span key={k} className="inline-flex items-center gap-1.5 px-2 py-1 rounded-full bg-slate-50 border border-slate-200 text-slate-600">
              <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: v }} />{k}
            </span>
          ))}
        </div>
      </div>
      <div className="overflow-x-auto">
        <svg viewBox={`0 0 ${width} ${height}`} className="w-full min-w-[720px] h-auto">
          {quadrants.map((q, i) => (
            <g key={i}>
              <rect x={q.x} y={q.y} width={q.w} height={q.h} fill={q.color} stroke="#e2e8f0" />
              <text x={q.x + 8} y={q.y + 16} fontSize="10" fill="#64748b">{q.label}</text>
            </g>
          ))}
          {/* axes */}
          <line x1={pad.l} y1={pad.t + ih} x2={pad.l + iw} y2={pad.t + ih} stroke="#94a3b8" />
          <line x1={pad.l} y1={pad.t} x2={pad.l} y2={pad.t + ih} stroke="#94a3b8" />
          {/* y ticks */}
          {[1,2,3,4,5].map((v) => (
            <g key={v}>
              <line x1={pad.l - 4} y1={sy(v)} x2={pad.l + iw} y2={sy(v)} stroke="#e2e8f0" strokeDasharray="4 4" />
              <text x={pad.l - 10} y={sy(v) + 4} textAnchor="end" fontSize="10" fill="#64748b">{v}</text>
            </g>
          ))}
          {/* x ticks */}
          {[0,0.25,0.5,0.75,1].map((p) => {
            const v = maxX * p;
            return (
              <g key={p}>
                <line x1={sx(v)} y1={pad.t} x2={sx(v)} y2={pad.t + ih + 4} stroke="#e2e8f0" strokeDasharray="4 4" />
                <text x={sx(v)} y={pad.t + ih + 18} textAnchor="middle" fontSize="10" fill="#64748b">{v.toFixed(1)}</text>
              </g>
            );
          })}
          <text x={pad.l + iw / 2} y={height - 6} textAnchor="middle" fontSize="11" fill="#475569" fontWeight="600">Weighted Evidence / Channel Breadth</text>
          <text transform={`translate(14 ${pad.t + ih / 2}) rotate(-90)`} textAnchor="middle" fontSize="11" fill="#475569" fontWeight="600">Avg Severity (1-5)</text>

          {rows.map((r) => {
            const x = sx(xVal(r));
            const y = sy(Number(r.avg_severity || 1));
            const radius = sr(Number(r.priority_rank_score || 0));
            const color = METRIC_COLORS[r.target_business_metric] || '#64748b';
            return (
              <g key={r.opp_id} onClick={() => onSelect?.(r)} style={{ cursor: 'pointer' }}>
                <circle cx={x} cy={y} r={radius} fill={color} fillOpacity="0.22" stroke={color} strokeWidth="2" />
                <circle cx={x} cy={y} r={3} fill={color} />
                <text x={x} y={y - radius - 5} textAnchor="middle" fontSize="9" fill="#334155">{r.opp_id}</text>
                <title>{`${r.opp_id}: ${r.opportunity_title}\nPriority: ${Number(r.priority_rank_score || 0).toFixed(1)}\nSeverity: ${Number(r.avg_severity || 0).toFixed(2)}\nEvidence/Breadth: ${xVal(r).toFixed(2)}\nChannels: ${r.channels_present?.join(', ')}`}</title>
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
}
