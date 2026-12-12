import React, { useEffect, useMemo, useState } from 'react';
import { Database, GitBranch, RefreshCw, Sheet, Workflow, ExternalLink, Link2, Play, BarChart3, GitMerge, Table2 } from 'lucide-react';
import snapshot from './data/ost_snapshot.json';
import { computeOpportunityMatrix, daysFromPreset, formatDateTime, buildChannelJourneyBreakdown, buildCategoryBreakdown } from './lib/ost';
import FilterBar from './components/FilterBar';
import OpportunityMatrix from './components/OpportunityMatrix';
import OpportunityCardMobile from './components/OpportunityCardMobile';
import EvidenceDrawer from './components/EvidenceDrawer';
import PipelineTriggerModal from './components/PipelineTriggerModal';
import ArchitectureOverview from './components/ArchitectureOverview';
import PriorityBubbleChart from './components/PriorityBubbleChart';
import ChannelJourneyHeatmap from './components/ChannelJourneyHeatmap';
import OSTTree from './components/OSTTree';
import DiscoveryTree from './components/DiscoveryTree';
import ImpactScenario from './components/ImpactScenario';

const DEFAULT_FILTERS = {
  preset: '1y',
  customValue: 365,
  customUnit: 'days',
  metric: 'All',
  channel: 'All',
  confidence: 'All',
  search: ''
};

const REPO_OWNER = (import.meta.env.VITE_GITHUB_OWNER || 'boywithdragons').trim();
const REPO_NAME = (import.meta.env.VITE_GITHUB_REPO || 'Urban-Company-VoC-Opportunity-Solution-Tree').trim();
const WORKFLOW_FILE = (import.meta.env.VITE_GITHUB_WORKFLOW || 'sync-data.yml').trim();

function normalizeChannel(v) {
  const s = String(v || '').trim().toLowerCase();
  if (!s) return 'Internal Docs';
  if (s === 'reddit') return 'Reddit';
  if (s === 'youtube') return 'YouTube';
  if (s === 'app store' || s === 'appstore' || s === 'apple app store' || s === 'apple' || s === 'itunes' || s === 'ios') return 'App Store';
  if (s === 'google play' || s === 'googleplay' || s === 'play store' || s === 'playstore') return 'Google Play';
  if (s === 'internal docs' || s === 'internal' || s === 'internal_docs' || s === 'company_doc') return 'Internal Docs';
  return v;
}

export default function App() {
  const [filters, setFilters] = useState(DEFAULT_FILTERS);
  const [selected, setSelected] = useState(null);
  const [showPipeline, setShowPipeline] = useState(false);
  const [showArch, setShowArch] = useState(true);
  const [data, setData] = useState(snapshot);
  const [dataError, setDataError] = useState(null);
  const [activeView, setActiveView] = useState('matrix'); // matrix | tree | breakdown

  const envSheetUrl = (import.meta.env.VITE_GOOGLE_SHEET_URL || '').trim();
  const envSheetId = (import.meta.env.VITE_GOOGLE_SHEET_ID || '').trim();
  const [sheetUrl, setSheetUrl] = useState(() => envSheetUrl || localStorage.getItem('voc_sheet_url') || '');
  const [sheetIdDraft, setSheetIdDraft] = useState(() => localStorage.getItem('voc_sheet_id') || envSheetId);
  const [sheetDraft, setSheetDraft] = useState('');
  const [showSheetPanel, setShowSheetPanel] = useState(false);
  const [loadingSheet, setLoadingSheet] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [dataSource, setDataSource] = useState(() => {
    const saved = localStorage.getItem('voc_data_source');
    return saved === 'snapshot' || saved === 'snapshot_url' ? saved : 'demo';
  });
  const [lastSync, setLastSync] = useState(() => localStorage.getItem('voc_last_sync') || '');
  const [runStatus, setRunStatus] = useState(null);
  const [sheetStatus, setSheetStatus] = useState(null);
  const [sourceStatus, setSourceStatus] = useState(null);

  useEffect(() => {
    fetch(`./source_status.json?ts=${Date.now()}`, { cache: 'no-store' })
      .then((response) => response.ok ? response.json() : null)
      .then((status) => { if (status) setSourceStatus(status); })
      .catch(() => {});
    fetch(`./sheet_status.json?ts=${Date.now()}`, { cache: 'no-store' })
      .then((response) => response.ok ? response.json() : null)
      .then((status) => { if (status) setSheetStatus(status); })
      .catch(() => {});
  }, []);

  // support ?data= url for hosted JSON
  useEffect(() => {
    const url = new URL(window.location.href);
    const dataUrl = url.searchParams.get('data');
    if (dataUrl) {
      fetch(dataUrl)
        .then(r => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); })
        .then(d => { setData(d); setDataError(null); setDataSource('snapshot_url'); })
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
        const hay = [o.opportunity_title, o.recurring_problem_summary, o.blocked_jtbd, o.target_business_metric, ...(o.sample_quotes || []).map(qt => qt.quote)].join(' ').toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [matrix, filters]);

  const kpis = useMemo(() => {
    const signalCount = filtered.reduce((s, o) => s + o.mention_volume, 0);
    const top = filtered[0];
    const multi = filtered.filter(o => o.channel_count >= 2).length;
    return { opportunities: filtered.length, signals: signalCount, multiChannel: multi, topPriority: top ? top.priority_rank_score : 0 };
  }, [filtered]);

  const journeyRows = useMemo(() => buildChannelJourneyBreakdown(data.raw_voc || [], data.ai_signals || [], lookbackDays, refDate), [data, lookbackDays, refDate]);
  const categoryRows = useMemo(() => buildCategoryBreakdown(data.raw_voc || [], data.ai_signals || [], lookbackDays, refDate), [data, lookbackDays, refDate]);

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

  const loadFromGoogleSheet = async ({ silent = false, sheetId = '' } = {}) => {
    const id = extractSheetId(sheetId) || extractSheetId(sheetIdDraft) || extractSheetId(sheetUrl);
    if (!id) {
      setDataError('Enter a Google Sheet URL or Sheet ID, then click "Load live data".');
      setShowSheetPanel(true);
      return;
    }
    setLoadingSheet(true);
    if (!silent) setDataError(null);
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
        for (const name of names) { try { return await fetchTab(name); } catch (e) { lastErr = e; } }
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
        ['severity_score', 'channel_weight', 'evidence_weight', 'channel_count', 'weighted_evidence_score', 'avg_severity', 'priority_rank_score', 'mention_volume'].forEach(n => {
          if (out[n] !== undefined && out[n] !== '' && !isNaN(Number(out[n]))) out[n] = Number(out[n]);
        });
        return out;
      });
      const raw_voc = normalize(rawRows).map((r, idx) => ({
        ...r,
        voc_id: r.voc_id || r.item_id || `row-${idx + 1}`,
        source_channel: normalizeChannel(r.source_channel || r.source),
        published_at: r.published_at || r.collected_at || r.date || '',
        raw_text: r.raw_text || r.text || '',
        service_category: r.service_category || '',
        journey_stage: r.journey_stage || ''
      }));
      const ai_signals = normalize(signalRows).map((r, idx) => {
        const hasDashboardShape = r.recurring_problem && r.blocked_jtbd && r.signal_id;
        if (hasDashboardShape) return { ...r, voc_id: r.voc_id || r.item_id };
        const sev = Number(r.severity_score || 3);
        const channel = normalizeChannel(r.source || r.source_channel || 'Internal Docs');
        const channelWeight = channel === 'Reddit' ? 1.0 : channel === 'YouTube' ? 1.1 : (channel === 'App Store' || channel === 'Google Play') ? 1.2 : 1.3;
        return {
          signal_id: r.signal_id || `sig-${r.item_id || idx + 1}`,
          voc_id: r.voc_id || r.item_id || `row-${idx + 1}`,
          recurring_problem: r.recurring_problem || r.opportunity_theme || 'Unlabeled opportunity',
          blocked_jtbd: r.blocked_jtbd || r.user_job_to_be_done || 'JTBD not provided',
          severity_score: isNaN(sev) ? 3 : sev,
          channel_weight: Number(r.channel_weight || channelWeight),
          evidence_weight: Number(r.evidence_weight || ((isNaN(sev) ? 3 : sev) * channelWeight).toFixed(2)),
          target_metric: r.target_metric || r.metric_impact_mechanism || 'Activation',
          extracted_quote: r.extracted_quote || r.evidence_quote || (r.raw_text || '').toString().slice(0, 150),
          processed_at: r.processed_at || r.analyzed_at || r.collected_at || ''
        };
      });
      const next = {
        meta: { ...(data.meta || {}), source: 'google_sheet', sheet_id: id, generated_at: new Date().toISOString(), lookback_window_days: 60 },
        raw_voc,
        ai_signals
      };
      if (!next.raw_voc.length || !next.ai_signals.length) {
        throw new Error('Sheet loaded but raw_voc or ai_signals is empty. Check tab names and headers.');
      }
      setData(next);
      setDataSource('sheet');
      localStorage.setItem('voc_sheet_id', id);
      localStorage.setItem('voc_data_source', 'sheet');
      const ts = new Date().toISOString();
      setLastSync(ts);
      localStorage.setItem('voc_last_sync', ts);
      const url = `https://docs.google.com/spreadsheets/d/${id}/edit`;
      setSheetUrl(url);
      localStorage.setItem('voc_sheet_url', url);
      setShowSheetPanel(false);
      setDataError(null);
    } catch (e) {
      setDataError(`Could not load Google Sheet. ${e.message}`);
      if (!silent) setShowSheetPanel(true);
    } finally {
      setLoadingSheet(false);
    }
  };

  // Auto-load from saved Google Sheet (if user previously connected one)
  useEffect(() => {
    const savedId = localStorage.getItem('voc_sheet_id');
    const configuredId = envSheetId || extractSheetId(envSheetUrl);
    const autoId = configuredId || '';
    if (autoId && !new URL(window.location.href).searchParams.get('data')) {
      if (configuredId) setSheetIdDraft(configuredId);
      loadFromGoogleSheet({ silent: true, sheetId: autoId });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const refreshSnapshot = async () => {
    setRefreshing(true);
    setDataError(null);
    // If sheet is connected, prefer sheet; else try public snapshot JSON (cache-busted)
    const savedId = localStorage.getItem('voc_sheet_id');
    if (dataSource === 'sheet' && savedId && envSheetId) {
      await loadFromGoogleSheet({ silent: false });
      setRefreshing(false);
      return;
    }
    try {
      const res = await fetch(`./data/ost_snapshot.json?ts=${Date.now()}`, { cache: 'no-store' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const d = await res.json();
      setData(d);
      setDataSource('snapshot');
      const ts = new Date().toISOString();
      setLastSync(ts);
      localStorage.setItem('voc_last_sync', ts);
    } catch (e) {
      // fall back to bundled
      setData(snapshot);
      setDataSource('demo');
      setDataError(`Could not refresh remote snapshot (${e.message}). Showing the bundled snapshot.`);
    } finally {
      setRefreshing(false);
    }
  };

  const checkLatestRun = async () => {
    try {
      setRunStatus({ state: 'loading', message: 'Checking latest GitHub Actions run...' });
      const res = await fetch(`https://api.github.com/repos/${REPO_OWNER}/${REPO_NAME}/actions/workflows/${encodeURIComponent(WORKFLOW_FILE)}/runs?per_page=1`, {
        headers: { 'Accept': 'application/vnd.github+json' }
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      const run = data.workflow_runs?.[0];
      if (!run) { setRunStatus({ state: 'idle', message: 'No workflow runs found yet.' }); return; }
      setRunStatus({
        state: run.conclusion === 'success' ? 'ok' : (run.conclusion ? 'error' : 'running'),
        message: `${run.display_title || 'Sync run'}: ${run.status}${run.conclusion ? ` / ${run.conclusion}` : ''}`,
        url: run.html_url,
        updatedAt: run.updated_at
      });
    } catch (e) {
      setRunStatus({ state: 'error', message: `Could not check run status (${e.message}). You can open Actions directly.` });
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
                <span className="inline-flex items-center rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 px-2.5 py-0.5 text-[11px] font-semibold">Apify + Sheets + GitHub Actions</span>
                <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold border ${dataSource === 'sheet' ? 'bg-blue-50 text-blue-700 border-blue-200' : 'bg-slate-100 text-slate-600 border-slate-200'}`}>
                  {dataSource === 'sheet' ? 'Source: Google Sheet (live)' : dataSource === 'snapshot_url' ? 'Source: Snapshot URL' : dataSource === 'snapshot' ? 'Source: Snapshot JSON' : 'Source: Bundled snapshot'}
                </span>
              </div>
              <p className="text-sm text-slate-500 mt-0.5">Continuous discovery engine: multi-channel VoC -&gt; Apify ingestion -&gt; LLM OST extraction -&gt; Google Sheets -&gt; ranked decisions.</p>
            </div>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <button onClick={() => setShowArch(v => !v)} className="inline-flex items-center gap-2 px-3 py-2 rounded-lg border border-slate-200 bg-white text-sm font-medium text-slate-700 hover:bg-slate-50">
              <Workflow size={16} /> {showArch ? 'Hide' : 'Show'} how it works
            </button>
            <button onClick={() => setShowPipeline(true)} className="inline-flex items-center gap-2 px-3 py-2 rounded-lg bg-slate-900 text-white text-sm font-medium hover:bg-slate-800">
              <Play size={16} /> Run Live Report
            </button>
            <button onClick={() => setShowSheetPanel(v => !v)} className="inline-flex items-center gap-2 px-3 py-2 rounded-lg border border-slate-200 bg-white text-sm font-medium text-slate-700 hover:bg-slate-50">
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
                <p className="text-xs text-slate-500 mt-1">Paste your Google Sheet URL or ID. The sheet must be shared as <span className="font-medium">Anyone with the link can view</span> and contain tabs <code className="bg-slate-100 px-1 rounded">raw_voc</code> and <code className="bg-slate-100 px-1 rounded">ai_signals</code> (or Phase 1/2 names).</p>
              </div>
              <div className="flex items-center gap-2">
                <button onClick={useDemoData} className="px-3 py-2 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50">Use demo data</button>
              </div>
            </div>
            {sheetStatus && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 animate-fade-in">
                {['raw_voc','ai_signals','opportunity_matrix'].map((tab) => {
                  const result = sheetStatus.tabs?.[tab];
                  const loaded = result?.loaded;
                  return (
                    <div key={tab} className={`rounded-lg border px-3 py-2 text-xs ${loaded ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : 'border-amber-200 bg-amber-50 text-amber-800'}`}>
                      <div className="font-semibold">{tab}</div>
                      <div className="mt-1">{loaded ? `Loaded · ${result.rows} rows` : sheetStatus.error || result?.message || 'Not loaded yet'}</div>
                    </div>
                  );
                })}
              </div>
            )}
            <div className="grid grid-cols-1 md:grid-cols-[1fr_auto_auto] gap-2">
              <input value={sheetIdDraft} onChange={e => setSheetIdDraft(e.target.value)} placeholder="https://docs.google.com/spreadsheets/d/<SHEET_ID>/edit  or  SHEET_ID"
                className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm" />
              <button onClick={() => loadFromGoogleSheet()} disabled={loadingSheet} className="px-4 py-2 rounded-lg bg-slate-900 text-white text-sm font-medium hover:bg-slate-800 disabled:opacity-70 press-feedback">
                {loadingSheet ? <span className="inline-flex items-center gap-2"><RefreshCw size={15} className="animate-spin-soft" /> Loading sheet...</span> : 'Load live data'}
              </button>
              <button onClick={saveSheetLink} className="px-4 py-2 rounded-lg border border-slate-200 text-sm font-medium text-slate-700 hover:bg-slate-50">Save &amp; open sheet</button>
            </div>
            <p className="text-[11px] text-slate-500">No API key needed for read-only view. For private sheets, use the Apify + GitHub Actions sync to write the snapshot. Browser tokens are not required for public-sheet reads.</p>
          </div>
        )}

        {showArch && <ArchitectureOverview onOpenPipeline={() => setShowPipeline(true)} />}

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <Kpi label="Opportunities (window)" value={kpis.opportunities} note={`from ${kpis.signals} signals`} />
          <Kpi label="Signals in window" value={kpis.signals} note="AI-extracted VoC signals" />
          <Kpi label="Multi-channel validated" value={kpis.multiChannel} note="2+ source channels" accent="text-emerald-700" />
          <Kpi label="Top priority score" value={kpis.topPriority || '—'} note={filtered[0]?.opportunity_title?.slice(0, 42) || 'No items in window'} accent="text-violet-700" />
        </div>

        <FilterBar filters={filters} setFilters={setFilters} lookbackDays={lookbackDays} total={matrix.length} shown={filtered.length} onOpenPipeline={() => setShowPipeline(true)} />

        <div className="bg-white border border-slate-200 rounded-xl shadow-card p-4 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">Live pipeline & spreadsheet inspector</h2>
            <p className="text-xs text-slate-500 mt-1">Apify-only pipeline. Snapshot/Sheet updates after GitHub Actions run completes.</p>
            <div className="mt-2 text-xs text-slate-600 flex flex-wrap gap-x-4 gap-y-1">
              <span>Last sync: <span className="font-medium text-slate-800">{formatDateTime(lastSync || data.meta?.generated_at)}</span></span>
              <span>Data source: <span className="font-medium text-slate-800">{dataSource}</span></span>
              <span>Lookback: <span className="font-medium text-slate-800">{lookbackDays === 'all' ? 'All' : `${lookbackDays} days`}</span></span>
            </div>
            {sourceStatus?.sources && (
              <div className="mt-3 grid grid-cols-2 sm:grid-cols-4 gap-2 animate-fade-in">
                {Object.entries(sourceStatus.sources).map(([source, result]) => (
                  <div key={source} className={`rounded-lg border px-2.5 py-2 text-xs ${result.rows > 0 ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : 'border-amber-200 bg-amber-50 text-amber-800'}`}>
                    <div className="font-semibold">{source}</div>
                    <div className="mt-0.5">{result.rows} records / {sourceStatus.lookbackDays || 365} days</div>
                  </div>
                ))}
              </div>
            )}
            {runStatus && (
              <div className={`mt-2 text-xs rounded-lg px-3 py-2 border ${runStatus.state === 'ok' ? 'bg-emerald-50 border-emerald-200 text-emerald-800' : runStatus.state === 'running' || runStatus.state === 'loading' ? 'bg-amber-50 border-amber-200 text-amber-800' : runStatus.state === 'error' ? 'bg-rose-50 border-rose-200 text-rose-700' : 'bg-slate-50 border-slate-200 text-slate-700'}`}>
                {runStatus.message} {runStatus.url && <a className="underline ml-1" href={runStatus.url} target="_blank" rel="noreferrer">Open run</a>}
              </div>
            )}
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <button onClick={refreshSnapshot} disabled={refreshing} className="inline-flex items-center gap-2 px-3 py-2 rounded-lg border border-slate-200 bg-white text-sm font-medium hover:bg-slate-50 disabled:opacity-70 press-feedback"><RefreshCw size={15} className={refreshing ? 'animate-spin-soft' : ''} /> {refreshing ? 'Refreshing...' : 'Refresh data'}</button>
            <button onClick={checkLatestRun} className="inline-flex items-center gap-2 px-3 py-2 rounded-lg border border-slate-200 bg-white text-sm font-medium hover:bg-slate-50"><Play size={15} /> Check run status</button>
            <a href={`https://github.com/${REPO_OWNER}/${REPO_NAME}/actions/workflows/${WORKFLOW_FILE}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 px-3 py-2 rounded-lg border border-slate-200 bg-white text-sm font-medium hover:bg-slate-50">Actions <ExternalLink size={14} /></a>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button onClick={() => setActiveView('matrix')} className={`inline-flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-medium border ${activeView === 'matrix' ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-700 border-slate-200'}`}><Table2 size={15} /> Priority Matrix</button>
          <button onClick={() => setActiveView('tree')} className={`inline-flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-medium border ${activeView === 'tree' ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-700 border-slate-200'}`}><GitMerge size={15} /> OST Tree</button>
          <button onClick={() => setActiveView('breakdown')} className={`inline-flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-medium border ${activeView === 'breakdown' ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-700 border-slate-200'}`}><BarChart3 size={15} /> Channel & Journey</button>
        </div>

        {activeView === 'matrix' && (
          <div className="animate-fade-in">
          <div className="space-y-5">
            <PriorityBubbleChart rows={filtered} onSelect={setSelected} />
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <div>
                <h2 className="text-base font-semibold text-slate-900">Ranked Opportunity Matrix</h2>
                <p className="text-sm text-slate-500">Scored by weighted evidence, severity, channel breadth, and confidence. Click a row/card for evidence.</p>
              </div>
              <div className="text-xs text-slate-500 flex items-center gap-2"><Database size={14} />Snapshot: {formatDateTime(data.meta?.generated_at)} | Window: {data.meta?.lookback_window_days || 60}d | Source: {dataSource}</div>
            </div>
            <div className="hidden md:block"><OpportunityMatrix rows={filtered} onSelect={setSelected} /></div>
            <div className="md:hidden space-y-3">
              {filtered.length === 0 && <EmptyState />}
              {filtered.map((o) => (<OpportunityCardMobile key={o.opp_id} opp={o} onSelect={setSelected} />))}
            </div>
          </div>
          </div>
        )}

        {activeView === 'tree' && <div className="animate-fade-in"><OSTTree rows={filtered} onSelectOpportunity={setSelected} /></div>}

        {activeView === 'breakdown' && (
          <div className="animate-fade-in">
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
            <ChannelJourneyHeatmap rows={journeyRows} />
            <div className="bg-white border border-slate-200 rounded-xl shadow-card p-4">
              <div className="mb-3">
                <h3 className="text-sm font-semibold text-slate-900">Service Category Breakdown</h3>
                <p className="text-xs text-slate-500 mt-1">Signal count and average severity by service category (selected lookback window).</p>
              </div>
              <div className="space-y-3">
                {categoryRows.map(r => {
                  const max = Math.max(1, ...categoryRows.map(x => x.count));
                  const pct = (r.count / max) * 100;
                  return (
                    <div key={r.category}>
                      <div className="flex items-center justify-between text-sm mb-1">
                        <span className="font-medium text-slate-700">{r.category}</span>
                        <span className="text-slate-500">{r.count} signals · avg sev {r.avgSeverity || 0}</span>
                      </div>
                      <div className="h-2.5 bg-slate-100 rounded-full overflow-hidden">
                        <div className="h-full bg-slate-800 rounded-full" style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
          </div>
        )}

        <DiscoveryTree snapshot={data} matrix={filtered} />
        <ImpactScenario />

        <footer className="pt-4 pb-8 text-xs text-slate-400 flex flex-col sm:flex-row gap-2 sm:items-center sm:justify-between">
          <p>VoC OST Engine - Urban Company demo - Apify + Google Sheets + GitHub Actions + React/Vite.</p>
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
