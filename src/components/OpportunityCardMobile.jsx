import React from 'react';
import { ChevronRight, Calendar, Layers } from 'lucide-react';
import { CHANNEL_COLORS, METRIC_COLORS, CONFIDENCE_COLORS, formatDate } from '../lib/ost';

export default function OpportunityCardMobile({ opp, onSelect }) {
  return (
    <button onClick={() => onSelect(opp)} className="w-full text-left bg-white border border-slate-200 rounded-xl p-4 shadow-card active:bg-slate-50">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="inline-flex items-center justify-center h-6 min-w-6 px-1.5 rounded-md bg-slate-900 text-white text-xs font-bold">#{opp.rank}</span>
          <span className={`inline-flex px-2 py-0.5 rounded-full border text-[10px] font-semibold ${METRIC_COLORS[opp.target_business_metric]}`}>{opp.target_business_metric}</span>
          <span className={`inline-flex px-2 py-0.5 rounded-full text-[10px] font-semibold ${CONFIDENCE_COLORS[opp.confidence_level]}`}>{opp.confidence_level}</span>
        </div>
        <ChevronRight size={18} className="text-slate-400 shrink-0 mt-0.5" />
      </div>
      <h3 className="mt-3 font-semibold text-slate-900 leading-snug">{opp.opportunity_title}</h3>
      <p className="mt-1.5 text-xs text-slate-500 line-clamp-2">{opp.blocked_jtbd}</p>
      <div className="mt-3 flex flex-wrap gap-1">
        {(opp.channels_present||[]).map(c => <span key={c} className={`px-1.5 py-0.5 rounded border text-[10px] font-medium ${CHANNEL_COLORS[c]}`}>{c}</span>)}
      </div>
      <div className="mt-4 grid grid-cols-3 gap-2 text-center">
        <div className="rounded-lg bg-slate-50 border border-slate-100 py-2">
          <div className="text-[10px] uppercase tracking-wide text-slate-500 font-semibold">Priority</div>
          <div className="text-sm font-bold text-slate-900">{opp.priority_rank_score.toFixed(1)}</div>
        </div>
        <div className="rounded-lg bg-slate-50 border border-slate-100 py-2">
          <div className="text-[10px] uppercase tracking-wide text-slate-500 font-semibold">Evidence</div>
          <div className="text-sm font-bold text-slate-900">{opp.weighted_evidence_score}</div>
        </div>
        <div className="rounded-lg bg-slate-50 border border-slate-100 py-2">
          <div className="text-[10px] uppercase tracking-wide text-slate-500 font-semibold">Severity</div>
          <div className="text-sm font-bold text-slate-900">{opp.avg_severity.toFixed(1)}/5</div>
        </div>
      </div>
      <div className="mt-3 flex items-center justify-between text-[11px] text-slate-500">
        <span className="inline-flex items-center gap-1"><Layers size={12} /> {opp.mention_volume} signals · {opp.channel_count} channels</span>
        <span className="inline-flex items-center gap-1"><Calendar size={12} /> {formatDate(opp.latest_evidence_date)}</span>
      </div>
    </button>
  );
}
