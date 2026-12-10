import React from 'react';
import { X, ExternalLink, Quote, Target, FlaskConical, Link2 } from 'lucide-react';
import { CHANNEL_COLORS, METRIC_COLORS, CONFIDENCE_COLORS, formatDate } from '../lib/ost';

export default function EvidenceDrawer({ opp, onClose }) {
  if (!opp) return null;
  return (
    <div className="fixed inset-0 z-50">
      <div className="absolute inset-0 bg-slate-900/40" onClick={onClose} />
      <div className="absolute inset-x-0 bottom-0 md:inset-y-0 md:left-auto md:right-0 md:w-[720px] bg-white border-t md:border-t-0 md:border-l border-slate-200 shadow-2xl flex flex-col max-h-[92vh] md:max-h-none rounded-t-2xl md:rounded-none">
        <div className="px-5 py-4 border-b border-slate-200 flex items-start justify-between gap-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-xs font-bold text-slate-500">#{opp.rank} {opp.opp_id}</span>
              <span className={`inline-flex px-2 py-0.5 rounded-full border text-[10px] font-semibold ${METRIC_COLORS[opp.target_business_metric]}`}>{opp.target_business_metric}</span>
              <span className={`inline-flex px-2 py-0.5 rounded-full text-[10px] font-semibold ${CONFIDENCE_COLORS[opp.confidence_level]}`}>{opp.confidence_level} confidence</span>
            </div>
            <h3 className="mt-2 text-lg font-bold text-slate-900 leading-snug">{opp.opportunity_title}</h3>
            <p className="mt-1 text-sm text-slate-600">{opp.recurring_problem_summary}</p>
          </div>
          <button onClick={onClose} className="p-2 rounded-lg hover:bg-slate-100 text-slate-500 shrink-0" aria-label="Close"><X size={18} /></button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <Stat label="Priority score" value={opp.priority_rank_score.toFixed(1)} />
            <Stat label="Weighted evidence" value={opp.weighted_evidence_score} />
            <Stat label="Avg severity" value={`${opp.avg_severity.toFixed(2)} / 5`} />
            <Stat label="Signals / channels" value={`${opp.mention_volume} / ${opp.channel_count}`} />
          </div>

          <section className="bg-slate-50 border border-slate-200 rounded-xl p-4">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-800"><Target size={16} /> Blocked Job-To-Be-Done</div>
            <p className="mt-2 text-sm text-slate-700 leading-relaxed">{opp.blocked_jtbd}</p>
          </section>

          <section className="bg-white border border-slate-200 rounded-xl p-4">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-800"><FlaskConical size={16} /> Testable hypothesis & expected lift</div>
            <p className="mt-2 text-sm text-slate-700 leading-relaxed">{opp.testable_hypothesis}</p>
            <div className="mt-3 inline-flex items-center rounded-lg bg-emerald-50 border border-emerald-200 px-3 py-2 text-sm text-emerald-800 font-medium">
              {opp.estimated_metric_lift}
            </div>
          </section>

          <section>
            <div className="flex items-center justify-between gap-2 mb-3">
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-800"><Quote size={16} /> Underlying customer evidence</div>
              <div className="flex flex-wrap gap-1">
                {(opp.channels_present||[]).map(c => <span key={c} className={`px-1.5 py-0.5 rounded border text-[10px] font-medium ${CHANNEL_COLORS[c]}`}>{c}</span>)}
              </div>
            </div>
            <div className="space-y-3">
              {opp.evidence_items.map((e) => (
                <div key={e.signal_id} className="border border-slate-200 rounded-xl p-4 bg-white">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className={`px-1.5 py-0.5 rounded border text-[10px] font-medium ${CHANNEL_COLORS[e.raw?.source_channel] || 'bg-slate-100'}`}>{e.raw?.source_channel || 'Source'}</span>
                      <span className="text-[11px] text-slate-500">{formatDate(e.raw?.published_at)}</span>
                      <span className="text-[11px] text-slate-500">Severity {e.severity_score}/5</span>
                      <span className="text-[11px] text-slate-500">Weight {e.evidence_weight}</span>
                    </div>
                    {e.raw?.source_url && (
                      <a href={e.raw.source_url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-[11px] text-slate-500 hover:text-slate-800 shrink-0">
                        Source <ExternalLink size={12} />
                      </a>
                    )}
                  </div>
                  <p className="mt-2 text-sm text-slate-800 font-medium">“{e.extracted_quote}”</p>
                  <p className="mt-2 text-sm text-slate-600 leading-relaxed">{e.raw?.raw_text}</p>
                  <div className="mt-3 text-[11px] text-slate-500 flex flex-wrap gap-x-3 gap-y-1">
                    <span>Service: {e.raw?.service_category}</span>
                    <span>Journey: {e.raw?.journey_stage}</span>
                    <span>Signal: {e.signal_id}</span>
                  </div>
                </div>
              ))}
            </div>
          </section>

          <section className="border border-slate-200 rounded-xl p-4 bg-slate-50">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-800"><Link2 size={16} /> Cross-channel breakdown</div>
            <div className="mt-3 flex flex-wrap gap-2">
              {(opp.channels_present||[]).map(c => {
                const count = opp.evidence_items.filter(e => e.raw?.source_channel === c).length;
                return (
                  <div key={c} className={`px-3 py-2 rounded-lg border text-sm ${CHANNEL_COLORS[c]}`}>
                    <span className="font-semibold">{c}</span>
                    <span className="ml-2 text-xs opacity-80">{count} signal{count!==1?'s':''}</span>
                  </div>
                );
              })}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}

function Stat({ label, value }) {
  return (
    <div className="bg-slate-50 border border-slate-200 rounded-lg p-3">
      <div className="text-[10px] uppercase tracking-wide font-semibold text-slate-500">{label}</div>
      <div className="mt-1 text-lg font-bold text-slate-900">{value}</div>
    </div>
  );
}
