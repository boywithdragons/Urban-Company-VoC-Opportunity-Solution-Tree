import React from 'react';
import { CHANNELS, CHANNEL_DOT, JOURNEY_STAGES } from '../lib/ost';

export default function ChannelJourneyHeatmap({ rows }) {
  const max = Math.max(1, ...rows.flatMap(r => CHANNELS.map(c => Number(r[c] || 0))));
  const cell = (v) => {
    if (!v) return 'bg-slate-50 text-slate-300';
    const ratio = v / max;
    if (ratio > 0.66) return 'bg-slate-900 text-white';
    if (ratio > 0.33) return 'bg-slate-500 text-white';
    return 'bg-slate-200 text-slate-800';
  };

  return (
    <div className="bg-white border border-slate-200 rounded-xl shadow-card p-4">
      <div className="mb-3">
        <h3 className="text-sm font-semibold text-slate-900">Channel x Journey Stage Breakdown</h3>
        <p className="text-xs text-slate-500 mt-1">Where VoC signals are coming from across the customer journey (counts within selected lookback window).</p>
      </div>
      <div className="overflow-x-auto">
        <table className="min-w-full text-sm">
          <thead>
            <tr className="text-left text-[11px] uppercase tracking-wide text-slate-500">
              <th className="py-2 pr-3">Journey stage</th>
              {CHANNELS.map(c => (
                <th key={c} className="py-2 px-2 text-center">
                  <span className="inline-flex items-center gap-1.5"><span className="w-2 h-2 rounded-full" style={{ background: CHANNEL_DOT[c] || '#64748b' }} />{c}</span>
                </th>
              ))}
              <th className="py-2 px-2 text-center">Total</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rows.map((r) => {
              const total = CHANNELS.reduce((s,c)=>s + Number(r[c]||0), 0);
              return (
                <tr key={r.stage}>
                  <td className="py-2 pr-3 font-medium text-slate-700">{r.stage}</td>
                  {CHANNELS.map(c => {
                    const v = Number(r[c] || 0);
                    return <td key={c} className="py-2 px-2 text-center"><span className={`inline-flex min-w-9 justify-center px-2 py-1 rounded-md text-xs font-semibold ${cell(v)}`}>{v}</span></td>;
                  })}
                  <td className="py-2 px-2 text-center font-semibold text-slate-800">{total}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="text-[11px] text-slate-500 mt-3">Tip: use this with the priority matrix to see whether an issue is a discovery/onboarding problem or a fulfillment/post-service problem.</p>
    </div>
  );
}
