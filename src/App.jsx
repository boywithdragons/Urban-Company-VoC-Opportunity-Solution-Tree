import React, { useEffect, useMemo, useState } from 'react';
import { Database, GitBranch, RefreshCw, Sheet, Workflow, ExternalLink } from 'lucide-react';
import snapshot from './data/ost_snapshot.json';
import { computeOpportunityMatrix, daysFromPreset, formatDateTime } from './lib/ost';
import FilterBar from './components/FilterBar';
import OpportunityMatrix from './components/OpportunityMatrix';
import OpportunityCardMobile from './components/OpportunityCardMobile';
import EvidenceDrawer from './components/EvidenceDrawer';
import PipelineTriggerModal from './components/PipelineTriggerModal';
import ArchitectureOverview from './components/ArchitectureOverview';

const DEFAULT_FILTERS = {
  preset: '30d',
  customValue: 30,
  customUnit: 'days',
  metric: 'All',
  channel: 'All',
  confidence: 'All',
  search: ''
};

export default function App() {
  const [filters, setFilters] = useState(DEFAULT_FILTERS);
  const [selected, setSelected] = useState(null);
  const [showPipeline, setShowPipeline] = useState(false);
  const [showArch, setShowArch] = useState(true);
  const [data, setData] = useState(snapshot);
  const [dataError, setDataError] = useState(null);

  // support ?data= url for hosted JSON
  useEffect(() => {
    const url = new URL(window.location.href);
    const dataUrl = url.searchParams.get('data');
    if (dataUrl) {
      fetch(dataUrl)
        .then(r => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); })
        .then(d => { setData(d); setDataError(null); })
        .catch((e) => setDataError(`Could not load data URL: ${e.message}. Showing bundled snapshot.`));
    }
  }, []);

  const lookbackDays = useMemo(() => {
    if (filters.preset === 'custom') {
      const n = Math.max(1, Number(filters.customValue || 1));
      return filters.customUnit === 'weeks' ? n * 7 : n;
    }
    return daysFromPreset(filters.preset);
  }, [filters]);

  const refDate = data.meta?.generated_at || '2026-04-10T00:00:00Z';
  const matrix = useMemo(() => computeOpportunityMatrix(data.raw_voc || [], data.ai_signals || [], lookbackDays, refDate), [data, lookbackDays, refDate]);

  const filtered = useMemo(() => {
    return matrix.filter((o) => {
      if (filters.metric !== 'All' && o.target_business_metric !== filters.metric) return false;
      if (filters.channel !== 'All' && !o.channels_present.includes(filters.channel)) return false;
      if (filters.confidence !== 'All' && o.confidence_level !== filters.confidence) return false;
      if (filters.search) {
        const q = filters.search.toLowerCase();
        const hay = [o.opportunity_title, o.recurring_problem_summary, o.blocked_jtbd, o.target_business_metric, ...(o.sample_quotes||[]).map(qt=>qt.quote)].join(' ').toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [matrix, filters]);

  const kpis = useMemo(() => {
    const signalCount = filtered.reduce((s,o)=>s+o.mention_volume,0);
    const top = filtered[0];
    const multi = filtered.filter(o=>o.channel_count>=2).length;
    return {
      opportunities: filtered.length,
      signals: signalCount,
      multiChannel: multi,
      topPriority: top ? top.priority_rank_score : 0
    };
  }, [filtered]);

  const sheetUrl = import.meta.env.VITE_GOOGLE_SHEET_URL || 'https://docs.google.com/spreadsheets/d/YOUR_SHEET_ID/edit';

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="border-b border-slate-200 bg-white/90 backdrop-blur sticky top-0 z-30">
        <div className="max-w-[1480px] mx-auto px-4 sm:px-6 py-4 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-start gap-3">
            <div className="h-10 w-10 rounded-xl bg-slate-900 text-white flex items-center justify-center shrink-0">
              <GitBranch size={20} />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="text-lg sm:text-xl font-bold tracking-tight text-slate-900">Urban Company â€” VoC Opportunity Solution Tree</h1>
                <span className="inline-flex items-center rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 px-2.5 py-0.5 text-[11px] font-semibold">Live demo</span>
              </div>
              <p className="text-sm text-slate-500 mt-0.5">Continuous discovery engine: multi-channel feedback â†’ AI opportunity extraction â†’ ranked product bets.</p>
            </div>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <button onClick={() => setShowArch(v=>!v)} className="inline-flex items-center gap-2 px-3 py-2 rounded-lg border border-slate-200 bg-white text-sm font-medium text-slate-700 hover:bg-slate-50">
              <Workflow size={16} /> {showArch ? 'Hide' : 'Show'} how it works
            </button>
            <button onClick={() => setShowPipeline(true)} className="inline-flex items-center gap-2 px-3 py-2 rounded-lg bg-slate-900 text-white text-sm font-medium hover:bg-slate-800">
              <RefreshCw size={16} /> Run pipeline
            </button>
            <a href={sheetUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 px-3 py-2 rounded-lg border border-slate-200 bg-white text-sm font-medium text-slate-700 hover:bg-slate-50">
              <Sheet size={16} /> Google Sheet <ExternalLink size={14} className="text-slate-400" />
            </a>
          </div>
        </div>
      </header>

      <main className="max-w-[1480px] mx-auto px-4 sm:px-6 py-5 space-y-5">
        {dataError && <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">{dataError}</div>}
        {showArch && <ArchitectureOverview onOpenPipeline={() => setShowPipeline(true)} />}

        {/* KPI strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <Kpi label="Opportunities (window)" value={kpis.opportunities} note={`from ${kpis.signals} signals`} />
          <Kpi label="Signals in window" value={kpis.signals} note="AI-extracted VoC signals" />
          <Kpi label="Multi-channel validated" value={kpis.multiChannel} note="2+ source channels" accent="text-emerald-700" />
          <Kpi label="Top priority score" value={kpis.topPriority || 'â€”'} note={filtered[0]?.opportunity_title?.slice(0,42) || 'No items in window'} accent="text-violet-700" />
        </div>

        <FilterBar filters={filters} setFilters={setFilters} lookbackDays={lookbackDays} total={matrix.length} shown={filtered.length} onOpenPipeline={() => setShowPipeline(true)} />

        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Ranked Opportunity Matrix</h2>
            <p className="text-sm text-slate-500">Scored by weighted evidence, severity, channel breadth, and confidence. Click a row/card for evidence.</p>
          </div>
          <div className="text-xs text-slate-500 flex items-center gap-2">
            <Database size={14} />
            Snapshot: {formatDateTime(data.meta?.generated_at)} Â· Window: {data.meta?.lookback_window_days}d
          </div>
        </div>

        {/* Desktop table */}
        <div className="hidden md:block">
          <OpportunityMatrix rows={filtered} onSelect={setSelected} />
        </div>

        {/* Mobile cards */}
        <div className="md:hidden space-y-3">
          {filtered.length === 0 && <EmptyState />}
          {filtered.map((o) => (
            <OpportunityCardMobile key={o.opp_id} opp={o} onSelect={setSelected} />
          ))}
        </div>

        <footer className="pt-4 pb-8 text-xs text-slate-400 flex flex-col sm:flex-row gap-2 sm:items-center sm:justify-between">
          <p>VoC OST Engine Â· Urban Company demo Â· Data is synthetic but realistic for portfolio demonstration.</p>
          <p>Formula: Priority = (Weighted Evidence Ã— 0.35) + (Avg Severity Ã— 20 Ã— 0.30) + (Channel Breadth Ã— 0.20) + (Confidence Ã— 0.15)</p>
        </footer>
      </main>

      {selected && <EvidenceDrawer opp={selected} onClose={() => setSelected(null)} />}
      {showPipeline && <PipelineTriggerModal lookbackDays={lookbackDays} filters={filters} onClose={() => setShowPipeline(false)} />}
    </div>
  );
}

function Kpi({ label, value, note, accent = 'text-slate-900' }) {
  return (
    <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-card min-w-0">
      <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">{label}</p>
      <p className={`mt-1 text-2xl font-bold ${accent}`}>{value}</p>
      <p className="mt-1 text-xs text-slate-500 truncate" title={note}>{note}</p>
    </div>
  );
}

function EmptyState() {
  return (
    <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-slate-500">
      <p className="font-medium text-slate-700">No opportunities in this window</p>
      <p className="text-sm mt-1">Widen the lookback window or clear filters.</p>
    </div>
  );
}

