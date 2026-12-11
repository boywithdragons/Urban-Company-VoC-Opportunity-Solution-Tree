import React, { useMemo, useState } from 'react';
import { ChevronDown, ChevronRight, Target, AlertTriangle, User, FlaskConical, Quote } from 'lucide-react';
import { METRIC_DOT } from '../lib/ost';

export default function OSTTree({ rows, onSelectOpportunity }) {
  const [openMetrics, setOpenMetrics] = useState({});
  const [openOpps, setOpenOpps] = useState({});

  const grouped = useMemo(() => {
    const m = new Map();
    for (const o of rows) {
      const metric = o.target_business_metric || 'Activation';
      if (!m.has(metric)) m.set(metric, []);
      m.get(metric).push(o);
    }
    return [...m.entries()].sort((a,b)=>b[1].length-a[1].length);
  }, [rows]);

  const toggleMetric = (k) => setOpenMetrics(s => ({ ...s, [k]: !s[k] }));
  const toggleOpp = (k) => setOpenOpps(s => ({ ...s, [k]: !s[k] }));

  return (
    <div className="bg-white border border-slate-200 rounded-xl shadow-card p-4">
      <div className="mb-3">
        <h3 className="text-sm font-semibold text-slate-900">Opportunity Solution Tree (OST) Hierarchy</h3>
        <p className="text-xs text-slate-500 mt-1">Outcome (Metric) → Opportunity (Recurring Problem) → Blocked JTBD → Testable Hypothesis & Evidence quotes.</p>
      </div>
      {grouped.length === 0 ? (
        <div className="py-10 text-center text-sm text-slate-500 border border-dashed border-slate-200 rounded-lg">No opportunities in the selected window.</div>
      ) : (
        <div className="space-y-3">
          {grouped.map(([metric, opps]) => {
            const isOpen = openMetrics[metric] ?? true;
            const color = METRIC_DOT[metric] || '#64748b';
            return (
              <div key={metric} className="border border-slate-200 rounded-lg overflow-hidden">
                <button onClick={() => toggleMetric(metric)} className="w-full flex items-center justify-between gap-3 px-3 py-3 bg-slate-50 hover:bg-slate-100 text-left">
                  <div className="flex items-center gap-2 min-w-0">
                    {isOpen ? <ChevronDown size={16} className="text-slate-500" /> : <ChevronRight size={16} className="text-slate-500" />}
                    <span className="w-2.5 h-2.5 rounded-full" style={{ background: color }} />
                    <Target size={15} className="text-slate-600" />
                    <span className="font-semibold text-slate-900 text-sm">Outcome: {metric}</span>
                    <span className="text-xs text-slate-500">({opps.length} opportunit{opps.length===1?'y':'ies'})</span>
                  </div>
                  <span className="text-xs text-slate-500">Top score: {Math.max(...opps.map(o=>o.priority_rank_score||0))}</span>
                </button>
                {isOpen && (
                  <div className="p-3 space-y-2">
                    {opps.map((o) => {
                      const open = openOpps[o.opp_id] ?? false;
                      return (
                        <div key={o.opp_id} className="border border-slate-200 rounded-lg">
                          <button onClick={() => toggleOpp(o.opp_id)} className="w-full px-3 py-2.5 flex items-start gap-2 text-left hover:bg-slate-50">
                            {open ? <ChevronDown size={15} className="mt-0.5 text-slate-400" /> : <ChevronRight size={15} className="mt-0.5 text-slate-400" />}
                            <AlertTriangle size={15} className="mt-0.5 text-amber-500 shrink-0" />
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="text-sm font-medium text-slate-900">{o.recurring_problem_summary}</span>
                                <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-600">Score {o.priority_rank_score}</span>
                                <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-600">{o.confidence_level} confidence</span>
                              </div>
                              <p className="text-xs text-slate-500 mt-0.5 line-clamp-1">{o.blocked_jtbd}</p>
                            </div>
                          </button>
                          {open && (
                            <div className="px-4 pb-3 pl-10 space-y-3">
                              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                                <div className="bg-slate-50 border border-slate-200 rounded-lg p-3">
                                  <div className="flex items-center gap-2 text-xs font-semibold text-slate-700 mb-1"><User size={13} /> Blocked JTBD</div>
                                  <p className="text-sm text-slate-700">{o.blocked_jtbd}</p>
                                </div>
                                <div className="bg-emerald-50/50 border border-emerald-200 rounded-lg p-3">
                                  <div className="flex items-center gap-2 text-xs font-semibold text-emerald-800 mb-1"><FlaskConical size={13} /> Testable hypothesis</div>
                                  <p className="text-sm text-slate-700">{o.testable_hypothesis}</p>
                                  <p className="text-xs text-emerald-700 mt-2 font-medium">{o.estimated_metric_lift}</p>
                                </div>
                              </div>
                              <div>
                                <div className="flex items-center gap-2 text-xs font-semibold text-slate-700 mb-2"><Quote size={13} /> Evidence quotes</div>
                                <div className="space-y-2">
                                  {(o.sample_quotes || []).map((q, idx) => (
                                    <div key={idx} className="text-sm text-slate-700 border-l-2 border-slate-300 pl-3">
                                      <p>“{q.quote}”</p>
                                      <p className="text-[11px] text-slate-500 mt-0.5">{q.source}{q.date ? ` · ${new Date(q.date).toLocaleDateString('en-IN')}` : ''}</p>
                                    </div>
                                  ))}
                                </div>
                              </div>
                              <button onClick={() => onSelectOpportunity(o)} className="text-xs font-medium text-slate-900 underline underline-offset-2">Open full evidence drawer</button>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
