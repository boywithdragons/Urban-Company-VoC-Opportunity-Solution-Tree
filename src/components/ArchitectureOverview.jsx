import React from 'react';
import { ArrowRight, Database, Brain, Sheet, LayoutDashboard, Radio, Clock } from 'lucide-react';

const steps = [
  { icon: Radio, title: 'Multi-channel sources', desc: 'Reddit, YouTube, App Store, Internal Docs (public/support exports)' },
  { icon: Clock, title: 'Time-filtered ingestion', desc: 'n8n or Apify fetches only records inside lookback window (days/weeks)' },
  { icon: Brain, title: 'AI OST extraction', desc: 'LLM maps raw text to problem, JTBD, severity, metric, quote (structured JSON)' },
  { icon: Sheet, title: '3-tab Google Sheets', desc: 'raw_voc → ai_signals → opportunity_matrix (source of truth)' },
  { icon: LayoutDashboard, title: 'Ranked opportunity matrix', desc: 'Interactive web showcase for PMs/stakeholders (GitHub Pages)' }
];

export default function ArchitectureOverview({ onOpenPipeline }) {
  return (
    <div className="bg-white border border-slate-200 rounded-xl shadow-card p-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wide text-violet-700">How this works</p>
          <h2 className="mt-1 text-base font-semibold text-slate-900">Continuous Discovery pipeline (non-technical view)</h2>
          <p className="mt-1 text-sm text-slate-500 max-w-3xl">Collect public/customer feedback, filter by time window, extract structured opportunity signals with AI, store in Google Sheets, and rank opportunities by evidence. Choose n8n or Apify for ingestion.</p>
        </div>
        <button onClick={onOpenPipeline} className="inline-flex items-center gap-2 px-3 py-2 rounded-lg border border-slate-200 text-sm font-medium text-slate-700 hover:bg-slate-50 self-start">
          <Database size={16} /> View trigger payloads
        </button>
      </div>
      <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
        {steps.map((s, idx) => {
          const Icon = s.icon;
          return (
            <div key={s.title} className="relative rounded-xl border border-slate-200 bg-slate-50/60 p-4">
              <div className="flex items-center gap-2">
                <div className="h-8 w-8 rounded-lg bg-white border border-slate-200 flex items-center justify-center text-slate-700">
                  <Icon size={16} />
                </div>
                <span className="text-[10px] font-bold text-slate-400">STEP {idx+1}</span>
              </div>
              <h3 className="mt-3 text-sm font-semibold text-slate-900">{s.title}</h3>
              <p className="mt-1 text-xs text-slate-500 leading-relaxed">{s.desc}</p>
              {idx < steps.length - 1 && <ArrowRight size={16} className="hidden lg:block absolute -right-2 top-1/2 -translate-y-1/2 text-slate-300 z-10" />}
            </div>
          );
        })}
      </div>
    </div>
  );
}
