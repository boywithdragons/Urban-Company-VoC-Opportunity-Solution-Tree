import React, { useEffect, useMemo, useState } from 'react';
import { Database, GitBranch, RefreshCw, Sheet, Workflow, ExternalLink, Link2 } from 'lucide-react';
import snapshot from './data/ost_snapshot.json';
import { computeOpportunityMatrix, daysFromPreset, formatDateTime } from './lib/ost';
import FilterBar from './components/FilterBar';
import OpportunityMatrix from './components/OpportunityMatrix';
import OpportunityCardMobile from './components/OpportunityCardMobile';
import EvidenceDrawer from './components/EvidenceDrawer';
import PipelineTriggerModal from './components/PipelineTriggerModal';
import ArchitectureOverview from './components/ArchitectureOverview';
import DiscoveryTree from './components/DiscoveryTree';
import ImpactScenario from './components/ImpactScenario';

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

  const envSheetUrl = (import.meta.env.VITE_GOOGLE_SHEET_URL || '').trim();
  const [sheetUrl, setSheetUrl] = useState(() => envSheetUrl || localStorage.getItem('voc_sheet_url') || '');
  const [sheetIdDraft, setSheetIdDraft] = useState(() => localStorage.getItem('voc_sheet_id') || '');
  const [sheetDraft, setSheetDraft] = useState('');
  const [showSheetPanel, setShowSheetPanel] = useState(false);
  const [loadingSheet, setLoadingSheet] = useState(false);
  const [dataSource, setDataSource] = useState(() => localStorage.getItem('voc_data_source') || 'demo');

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

  // Auto-load from saved Google Sheet (if user previously connected one)
  useEffect(() => {
    const savedId = localStorage.getItem('voc_sheet_id');
    const savedSource = localStorage.getItem('voc_data_source');
    if (savedId && savedSource === 'sheet') {
      // load silently
      (async () => {
        try {
          setLoadingSheet(true);
          const fetchTab = async (name) => {
            const url = `https://docs.google.com/spreadsheets/d/${encodeURIComponent(savedId)}/gviz/tq?tqx=out:json&sheet=${encodeURIComponent(name)}`;
            const res = await fetch(url);
            if (!res.ok) throw new Error(`${name}: HTTP ${res.status}`);
            const text = await res.text();
            const m = text.match(/setResponse\((.*)\);?\s*$/s);
            if (!m) throw new Error('Sheet not publicly readable');
            const json = JSON.parse(m[1]);
            const cols = (json.table.cols || []).map(c => (c.label || c.id || '').toString().trim());
            return (json.table.rows || []).map(r => {
              const obj = {}; (r.c || []).forEach((cell, i) => { const key = cols[i] || `col_${i}`; obj[key] = cell ? (cell.f ?? cell.v ?? '') : ''; }); return obj;
            }).filter(row => Object.values(row).some(v => String(v).trim() !== ''));
          };
          const fetchTabFlexible = async (names) => { let lastErr; for (const n of names) { try { return await fetchTab(n); } catch (e) { lastErr = e; } } throw lastErr; };
          const [rawRows, signalRows] = await Promise.all([fetchTabFlexible(['raw_voc','01_Raw_VoC_Ingestion']), fetchTabFlexible(['ai_signals','02_Enriched_VoC_Signals'])]);
          const normalize = (rows) => rows.map(r => { const out = {}; for (const [k,v] of Object.entries(r)) { const key=String(k||'').trim(); if(!key) continue; out[key]=v; } ['severity_score','channel_weight','evidence_weight','channel_count','weighted_evidence_score','avg_severity','priority_rank_score','mention_volume'].forEach(n=>{ if(out[n]!==undefined && out[n]!=='' && !isNaN(Number(out[n]))) out[n]=Number(out[n]); }); return out; });
          const raw_voc = normalize(rawRows).map((r, idx) => ({ ...r, voc_id: r.voc_id || r.item_id || `row-${idx+1}`, source_channel: r.source_channel || (r.source==='app_store'?'App Store':r.source==='company_doc'?'Internal Docs':r.source==='reddit'?'Reddit':r.source==='youtube'?'YouTube':r.source||'Internal Docs'), published_at: r.published_at || r.collected_at || r.date || '', raw_text: r.raw_text || r.text || '' }));
          const ai_signals = normalize(signalRows).map((r, idx) => {
            const hasDashboardShape = r.recurring_problem && r.blocked_jtbd && r.signal_id;
            if (hasDashboardShape) return r;
            const sev = Number(r.severity_score || 3); const channel = r.source || r.source_channel || 'Internal Docs';
            const channelWeight = channel === 'Reddit' ? 1.0 : channel === 'YouTube' ? 1.1 : (channel === 'App Store' || channel === 'app_store') ? 1.2 : 1.3;
            return { signal_id: r.signal_id || `sig-${r.item_id || idx+1}`, voc_id: r.voc_id || r.item_id || `row-${idx+1}`, recurring_problem: r.recurring_problem || r.opportunity_theme || 'Unlabeled opportunity', blocked_jtbd: r.blocked_jtbd || r.user_job_to_be_done || 'JTBD not provided', severity_score: isNaN(sev)?3:sev, channel_weight: Number(r.channel_weight || channelWeight), evidence_weight: Number(r.evidence_weight || ((isNaN(sev)?3:sev)*channelWeight).toFixed(2)), target_metric: r.target_metric || r.metric_impact_mechanism || 'Activation', extracted_quote: r.extracted_quote || r.evidence_quote || (r.raw_text||'').toString().slice(0,150), processed_at: r.processed_at || r.analyzed_at || r.collected_at || '' };
          });
          if (raw_voc.length && ai_signals.length) {
            setData({ meta: { ...(snapshot.meta||{}), source:'google_sheet', sheet_id:savedId, generated_at:new Date().toISOString(), lookback_window_days:60 }, raw_voc, ai_signals });
            setDataSource('sheet');
          }
        } catch (e) {
          setDataError(`Saved Google Sheet could not be loaded (${e.message}). Showing demo data. Use "Connect Sheet" to reconnect.`);
        } finally {
          setLoadingSheet(false);
        }
      })();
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

  const extractSheetId = (value) => {
    const v = (value || '').trim();
    const m = v.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
    if (m) return m[1];
    if (/^[a-zA-Z0-9-_]{20,}$/.test(v)) return v;
    return '';
  };

  const openSheet = () => {
    const url = sheetUrl.trim();
    if (url && !url.includes('YOUR_SHEET_ID')) {
      window.open(url, '_blank', 'noopener,noreferrer');
    } else {
      setSheetDraft('');
      setShowSheetPanel(true);
    }
  };

  const saveSheetLink = () => {
    const v = sheetDraft.trim();
    if (!v) return;
    const id = extractSheetId(v);
    const url = v.includes('docs.google.com') ? v : (id ? `https://docs.google.com/spreadsheets/d/${id}/edit` : v);
    setSheetUrl(url);
    localStorage.setItem('voc_sheet_url', url);
    if (id) { setSheetIdDraft(id); localStorage.setItem('voc_sheet_id', id); }
    setShowSheetPanel(false);
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  const parseGviz = (text) => {
    const m = text.match(/setResponse\((.*)\);?\s*$/s);
    if (!m) throw new Error('Could not read sheet. Make sure the sheet is shared as "Anyone with the link can view".');
    const json = JSON.parse(m[1]);
    const cols = (json.table.cols || []).map(c => (c.label || c.id || '').toString().trim());
    return (json.table.rows || []).map(r => {
      const obj = {};
      (r.c || []).forEach((cell, i) => {
        const key = cols[i] || `col_${i}`;
        obj[key] = cell ? (cell.f ?? cell.v ?? '') : '';
      });
      return obj;
    }).filter(row => Object.values(row).some(v => String(v).trim() !== ''));
  };

  const loadFromGoogleSheet = async () => {
    const id = extractSheetId(sheetIdDraft) || extractSheetId(sheetUrl);
    if (!id) {
      setDataError('Enter a Google Sheet URL or Sheet ID, then click "Load live data".');
      setShowSheetPanel(true);
      return;
    }
    setLoadingSheet(true);
    setDataError(null);
    try {
      const fetchTab = async (name) => {
        const url = `https://docs.google.com/spreadsheets/d/${encodeURIComponent(id)}/gviz/tq?tqx=out:json&sheet=${encodeURIComponent(name)}`;
        const res = await fetch(url);
        if (!res.ok) throw new Error(`${name}: HTTP ${res.status}`);
        const text = await res.text();
        return parseGviz(text);
      };
      const fetchTabFlexible = async (names) => {
        let lastErr;
        for (const name of names) {
          try { return await fetchTab(name); } catch (e) { lastErr = e; }
        }
        throw lastErr || new Error('Tab not found');
      };
      const [rawRows, signalRows] = await Promise.all([
        fetchTabFlexible(['raw_voc', '01_Raw_VoC_Ingestion']),
        fetchTabFlexible(['ai_signals', '02_Enriched_VoC_Signals'])
      ]);
      const normalize = (rows) => rows.map(r => {
        const out = {};
        for (const [k, v] of Object.entries(r)) {
          const key = String(k || '').trim();
          if (!key) continue;
          out[key] = v;
        }
        ['severity_score','channel_weight','evidence_weight','channel_count','weighted_evidence_score','avg_severity','priority_rank_score','mention_volume'].forEach(n => {
          if (out[n] !== undefined && out[n] !== '' && !isNaN(Number(out[n]))) out[n] = Number(out[n]);
        });
        return out;
      });
      const raw_voc = normalize(rawRows);
      const aiRaw = normalize(signalRows);
      // Map Phase 1/2 sheet columns (01_Raw_VoC_Ingestion / 02_Enriched_VoC_Signals) to the dashboard schema
      const ai_signals = aiRaw.map((r, idx) => {
        const hasDashboardShape = r.recurring_problem && r.blocked_jtbd && r.signal_id;
        if (hasDashboardShape) return r;
        const sev = Number(r.severity_score || 3);
        const channel = r.source || r.source_channel || 'Internal Docs';
        const channelWeight = channel === 'Reddit' ? 1.0 : channel === 'YouTube' ? 1.1 : (channel === 'App Store' || channel === 'app_store') ? 1.2 : 1.3;
        const sourceName = channel === 'app_store' ? 'App Store' : channel === 'company_doc' ? 'Internal Docs' : channel === 'reddit' ? 'Reddit' : channel === 'youtube' ? 'YouTube' : channel;
        return {
          signal_id: r.signal_id || `sig-${r.item_id || idx+1}`,
          voc_id: r.voc_id || r.item_id || `row-${idx+1}`,
          recurring_problem: r.recurring_problem || r.opportunity_theme || 'Unlabeled opportunity',
          blocked_jtbd: r.blocked_jtbd || r.user_job_to_be_done || 'JTBD not provided',
          severity_score: isNaN(sev) ? 3 : sev,
          channel_weight: Number(r.channel_weight || channelWeight),
          evidence_weight: Number(r.evidence_weight || ((isNaN(sev)?3:sev) * channelWeight).toFixed(2)),
          target_metric: r.target_metric || r.metric_impact_mechanism || 'Activation',
          extracted_quote: r.extracted_quote || r.evidence_quote || (r.raw_text || '').toString().slice(0,150),
          processed_at: r.processed_at || r.analyzed_at || r.collected_at || ''
        };
      });
      // Also normalize raw voc IDs/sources for join
      const raw_voc_norm = raw_voc.map((r, idx) => ({
        ...r,
        voc_id: r.voc_id || r.item_id || `row-${idx+1}`,
        source_channel: r.source_channel || (r.source === 'app_store' ? 'App Store' : r.source === 'company_doc' ? 'Internal Docs' : r.source === 'reddit' ? 'Reddit' : r.source === 'youtube' ? 'YouTube' : r.source || 'Internal Docs'),
        published_at: r.published_at || r.collected_at || r.date || '',
        raw_text: r.raw_text || r.text || ''
      }));
      const next = {
        meta: { ...(data.meta || {}), source: 'google_sheet', sheet_id: id, generated_at: new Date().toISOString(), lookback_window_days: 60 },
        raw_voc: raw_voc_norm,
        ai_signals
      };
      if (!next.raw_voc.length || !next.ai_signals.length) {
        throw new Error('Sheet loaded but raw_voc or ai_signals is empty. Check tab names and headers.');
      }
      setData(next);
      setDataSource('sheet');
      localStorage.setItem('voc_sheet_id', id);
      localStorage.setItem('voc_data_source', 'sheet');
      const url = `https://docs.google.com/spreadsheets/d/${id}/edit`;
      setSheetUrl(url);
      localStorage.setItem('voc_sheet_url', url);
      setShowSheetPanel(false);
    } catch (e) {
      setDataError(`Could not load Google Sheet. ${e.message}`);
      setShowSheetPanel(true);
    } finally {
      setLoadingSheet(false);
    }
  };

  const useDemoData = () => {
    setData(snapshot);
    setDataSource('demo');
    localStorage.setItem('voc_data_source', 'demo');
    setDataError(null);
  };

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
                <h1 className="text-lg sm:text-xl font-bold tracking-tight text-slate-900">Urban Company - VoC Opportunity Solution Tree</h1>
                <span className="inline-flex items-center rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 px-2.5 py-0.5 text-[11px] font-semibold">Live demo</span>
                <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold border ${dataSource === 'sheet' ? 'bg-blue-50 text-blue-700 border-blue-200' : 'bg-slate-100 text-slate-600 border-slate-200'}`}>
                  {dataSource === 'sheet' ? 'Source: Google Sheet' : 'Source: Demo snapshot'}
                </span>
              </div>
              <p className="text-sm text-slate-500 mt-0.5">Continuous discovery engine: multi-channel feedback -&gt; AI opportunity extraction -&gt; ranked product bets.</p>
            </div>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <button onClick={() => setShowArch(v=>!v)} className="inline-flex items-center gap-2 px-3 py-2 rounded-lg border border-slate-200 bg-white text-sm font-medium text-slate-700 hover:bg-slate-50">
              <Workflow size={16} /> {showArch ? 'Hide' : 'Show'} how it works
            </button>
            <button onClick={() => setShowPipeline(true)} className="inline-flex items-center gap-2 px-3 py-2 rounded-lg bg-slate-900 text-white text-sm font-medium hover:bg-slate-800">
              <RefreshCw size={16} /> Run pipeline
            </button>
            <button onClick={() => setShowSheetPanel(v=>!v)} className="inline-flex items-center gap-2 px-3 py-2 rounded-lg border border-slate-200 bg-white text-sm font-medium text-slate-700 hover:bg-slate-50">
              <Link2 size={16} /> Connect Sheet
            </button>
            <button onClick={openSheet} className="inline-flex items-center gap-2 px-3 py-2 rounded-lg border border-slate-200 bg-white text-sm font-medium text-slate-700 hover:bg-slate-50">
              <Sheet size={16} /> Google Sheet <ExternalLink size={14} className="text-slate-400" />
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-[1480px] mx-auto px-4 sm:px-6 py-5 space-y-5">
        {dataError && <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">{dataError}</div>}

        {showSheetPanel && (
          <div className="bg-white border border-slate-200 rounded-xl shadow-card p-4 space-y-3">
            <div className="flex items-start justify-between gap-3 flex-wrap">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">Connect Google Sheet (live data)</h2>
                <p className="text-xs text-slate-500 mt-1">Paste your Google Sheet URL or ID. The sheet must be shared as <span className="font-medium">Anyone with the link can view</span> and contain tabs named <code className="bg-slate-100 px-1 rounded">raw_voc</code> and <code className="bg-slate-100 px-1 rounded">ai_signals</code> (headers in row 1).</p>
              </div>
              <div className="flex items-center gap-2">
                <button onClick={useDemoData} className="px-3 py-2 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50">Use demo data</button>
              </div>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-[1fr_auto_auto] gap-2">
              <input value={sheetIdDraft} onChange={e=>setSheetIdDraft(e.target.value)} placeholder="https://docs.google.com/spreadsheets/d/<SHEET_ID>/edit  or  SHEET_ID"
                className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm" />
              <button onClick={loadFromGoogleSheet} disabled={loadingSheet} className="px-4 py-2 rounded-lg bg-slate-900 text-white text-sm font-medium hover:bg-slate-800 disabled:opacity-60">
                {loadingSheet ? 'Loading...' : 'Load live data'}
              </button>
              <button onClick={saveSheetLink} className="px-4 py-2 rounded-lg border border-slate-200 text-sm font-medium text-slate-700 hover:bg-slate-50">Save &amp; open sheet</button>
            </div>
            <p className="text-[11px] text-slate-500">No API key needed for read-only view. For private sheets, use the n8n/Apify pipeline to sync into this app&apos;s snapshot. I can also wire a Google API key/service account flow if you provide it.</p>
          </div>
        )}

        {showArch && <ArchitectureOverview onOpenPipeline={() => setShowPipeline(true)} />}

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <Kpi label="Opportunities (window)" value={kpis.opportunities} note={`from ${kpis.signals} signals`} />
          <Kpi label="Signals in window" value={kpis.signals} note="AI-extracted VoC signals" />
          <Kpi label="Multi-channel validated" value={kpis.multiChannel} note="2+ source channels" accent="text-emerald-700" />
          <Kpi label="Top priority score" value={kpis.topPriority || '—'} note={filtered[0]?.opportunity_title?.slice(0,42) || 'No items in window'} accent="text-violet-700" />
        </div>

        <FilterBar filters={filters} setFilters={setFilters} lookbackDays={lookbackDays} total={matrix.length} shown={filtered.length} onOpenPipeline={() => setShowPipeline(true)} />

        <DiscoveryTree snapshot={data} matrix={filtered} />

        <ImpactScenario />

        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Ranked Opportunity Matrix</h2>
            <p className="text-sm text-slate-500">Scored by weighted evidence, severity, channel breadth, and confidence. Click a row/card for evidence.</p>
          </div>
          <div className="text-xs text-slate-500 flex items-center gap-2">
            <Database size={14} />
            Snapshot: {formatDateTime(data.meta?.generated_at)} | Window: {data.meta?.lookback_window_days || 60}d | Source: {dataSource === 'sheet' ? 'Google Sheet' : 'Demo'}
          </div>
        </div>

        <div className="hidden md:block">
          <OpportunityMatrix rows={filtered} onSelect={setSelected} />
        </div>

        <div className="md:hidden space-y-3">
          {filtered.length === 0 && <EmptyState />}
          {filtered.map((o) => (
            <OpportunityCardMobile key={o.opp_id} opp={o} onSelect={setSelected} />
          ))}
        </div>

        <footer className="pt-4 pb-8 text-xs text-slate-400 flex flex-col sm:flex-row gap-2 sm:items-center sm:justify-between">
          <p>VoC OST Engine - Urban Company demo - Data is synthetic but realistic for portfolio demonstration.</p>
          <p>Formula: Priority = (Weighted Evidence x 0.35) + (Avg Severity x 20 x 0.30) + (Channel Breadth x 0.20) + (Confidence x 0.15)</p>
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
