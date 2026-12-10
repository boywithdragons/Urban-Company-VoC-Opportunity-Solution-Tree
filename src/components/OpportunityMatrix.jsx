import React, { useMemo, useState } from 'react';
import { ArrowUpDown, ChevronRight } from 'lucide-react';
import { CHANNEL_COLORS, METRIC_COLORS, CONFIDENCE_COLORS, formatDate } from '../lib/ost';

export default function OpportunityMatrix({ rows, onSelect }) {
  const [sortKey, setSortKey] = useState('priority_rank_score');
  const [dir, setDir] = useState('desc');

  const sorted = useMemo(() => {
    const copy = [...rows];
    copy.sort((a,b) => {
      const av = a[sortKey], bv = b[sortKey];
      const n = (typeof av === 'number' ? av : String(av||'').localeCompare(String(bv||'')));
      if (typeof av === 'number') return dir === 'asc' ? av-bv : bv-av;
      return dir === 'asc' ? String(av||'').localeCompare(String(bv||'')) : String(bv||'').localeCompare(String(av||''));
    });
    return copy;
  }, [rows, sortKey, dir]);

  const toggle = (k) => {
    if (sortKey === k) setDir(d => d === 'asc' ? 'desc' : 'asc');
    else { setSortKey(k); setDir('desc'); }
  };

  const Th = ({ k, children, className='' }) => (
    <th className={`px-3 py-3 text-left text-[11px] font-semibold uppercase tracking-wide text-slate-500 ${className}`}>
      <button onClick={() => toggle(k)} className="inline-flex items-center gap-1 hover:text-slate-800">
        {children} <ArrowUpDown size={12} className={sortKey===k ? 'text-slate-800' : 'text-slate-300'} />
      </button>
    </th>
  );

  return (
    <div className="bg-white border border-slate-200 rounded-xl shadow-card overflow-hidden">
      <div className="overflow-x-auto">
        <table className="min-w-full text-sm">
          <thead className="bg-slate-50 border-b border-slate-200">
            <tr>
              <Th k="rank">#</Th>
              <Th k="opportunity_title" className="min-w-[260px]">Opportunity / problem</Th>
              <Th k="target_business_metric">Metric</Th>
              <Th k="weighted_evidence_score">Weighted evidence</Th>
              <Th k="avg_severity">Avg severity</Th>
              <Th k="channel_count">Channels</Th>
              <Th k="confidence_level">Confidence</Th>
              <Th k="priority_rank_score">Priority</Th>
              <Th k="latest_evidence_date">Latest</Th>
              <th className="px-3 py-3"></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {sorted.length === 0 && (
              <tr><td colSpan={10} className="px-6 py-12 text-center text-slate-500">No opportunities match the current filters.</td></tr>
            )}
            {sorted.map((o) => (
              <tr key={o.opp_id} onClick={() => onSelect(o)} className="hover:bg-slate-50/80 cursor-pointer align-top">
                <td className="px-3 py-3 font-semibold text-slate-500">{o.rank}</td>
                <td className="px-3 py-3">
                  <div className="font-medium text-slate-900">{o.opportunity_title}</div>
                  <div className="text-xs text-slate-500 mt-1 line-clamp-2">{o.blocked_jtbd}</div>
                  <div className="mt-2 flex flex-wrap gap-1">
                    {(o.channels_present || []).map(c => <span key={c} className={`px-1.5 py-0.5 rounded border text-[10px] font-medium ${CHANNEL_COLORS[c] || 'bg-slate-100'}`}>{c}</span>)}
                  </div>
                </td>
                <td className="px-3 py-3">
                  <span className={`inline-flex px-2 py-1 rounded-full border text-[11px] font-semibold ${METRIC_COLORS[o.target_business_metric] || 'bg-slate-100'}`}>{o.target_business_metric}</span>
                </td>
                <td className="px-3 py-3 font-semibold text-slate-800">{o.weighted_evidence_score}</td>
                <td className="px-3 py-3">
                  <div className="flex items-center gap-2">
                    <span className="font-medium text-slate-800">{o.avg_severity.toFixed(2)}</span>
                    <SeverityDots value={o.avg_severity} />
                  </div>
                </td>
                <td className="px-3 py-3 text-slate-700">{o.channel_count} <span className="text-slate-400 text-xs">({o.mention_volume} signals)</span></td>
                <td className="px-3 py-3">
                  <span className={`inline-flex px-2 py-1 rounded-full text-[11px] font-semibold ${CONFIDENCE_COLORS[o.confidence_level]}`}>{o.confidence_level}</span>
                </td>
                <td className="px-3 py-3">
                  <div className="font-bold text-slate-900">{o.priority_rank_score.toFixed(1)}</div>
                  <div className="mt-1 h-1.5 w-20 bg-slate-100 rounded-full overflow-hidden">
                    <div className="h-full bg-slate-900 rounded-full" style={{width: `${Math.min(100, o.priority_rank_score)}%`}} />
                  </div>
                </td>
                <td className="px-3 py-3 text-xs text-slate-500 whitespace-nowrap">{formatDate(o.latest_evidence_date)}</td>
                <td className="px-3 py-3 text-slate-400"><ChevronRight size={16} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function SeverityDots({ value }) {
  const n = Math.round(value);
  return (
    <div className="flex gap-0.5" title={`Severity ${value.toFixed(2)}/5`}>
      {[1,2,3,4,5].map(i => <span key={i} className={`h-1.5 w-1.5 rounded-full ${i <= n ? 'bg-rose-400' : 'bg-slate-200'}`} />)}
    </div>
  );
}
