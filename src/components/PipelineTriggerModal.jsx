import React, { useMemo, useState } from 'react';
import { X, Copy, Check, Play, ExternalLink, GitBranch, KeyRound, RefreshCw } from 'lucide-react';

const WORKFLOW_FILE = (import.meta.env.VITE_GITHUB_WORKFLOW || 'sync-data.yml').trim();
const REPO_OWNER = (import.meta.env.VITE_GITHUB_OWNER || 'boywithdragons').trim();
const REPO_NAME = (import.meta.env.VITE_GITHUB_REPO || 'Urban-Company-VoC-Opportunity-Solution-Tree').trim();

export default function PipelineTriggerModal({ lookbackDays, filters, onClose }) {
  const [copied, setCopied] = useState('');
  const [token, setToken] = useState('');
  const [status, setStatus] = useState(null);
  const [runUrl, setRunUrl] = useState('');

  const lookbackValue = filters.preset === 'custom' ? Math.max(1, Number(filters.customValue || 1)) : (filters.preset === '8w' ? 8 : (filters.preset === '1y' ? 365 : (lookbackDays === 'all' ? 365 : lookbackDays)));
  const lookbackUnit = filters.preset === 'custom' ? filters.customUnit : (filters.preset === '8w' ? 'weeks' : (filters.preset === '1y' ? 'days' : 'days'));
  const days = lookbackUnit === 'weeks' ? lookbackValue * 7 : lookbackValue;
  const sources = ['youtube', 'appstore', 'googleplay', 'internal_docs'];

  const payload = useMemo(() => ({
    ref: 'main',
    inputs: {
      lookback_days: String(days),
      sources: sources.join(','),
      target_product: 'Urban Company'
    }
  }), [days]);

  const curl = `curl -X POST \\
  -H "Accept: application/vnd.github+json" \\
  -H "Authorization: Bearer YOUR_GITHUB_PAT" \\
  -H "X-GitHub-Api-Version: 2022-11-28" \\
  https://api.github.com/repos/${REPO_OWNER}/${REPO_NAME}/actions/workflows/${WORKFLOW_FILE}/dispatches \\
  -d '${JSON.stringify(payload)}'`;

  const copy = async (text, key) => {
    try { await navigator.clipboard.writeText(text); setCopied(key); setTimeout(() => setCopied(''), 1400); } catch { /* noop */ }
  };

  const pollLatestRun = async (pat, dispatchStartedAt) => {
    const deadline = Date.now() + 10 * 60 * 1000;
    while (Date.now() < deadline) {
      const res = await fetch(`https://api.github.com/repos/${REPO_OWNER}/${REPO_NAME}/actions/workflows/${encodeURIComponent(WORKFLOW_FILE)}/runs?per_page=5`, {
        headers: { 'Accept': 'application/vnd.github+json', 'Authorization': `Bearer ${pat}`, 'X-GitHub-Api-Version': '2022-11-28' }
      });
      if (!res.ok) throw new Error(`Could not read run status (HTTP ${res.status})`);
      const data = await res.json();
      const run = (data.workflow_runs || []).find((item) => !dispatchStartedAt || new Date(item.created_at).getTime() >= dispatchStartedAt);
      if (run) {
        setRunUrl(run.html_url);
        if (run.status === 'completed') {
          if (run.conclusion === 'success') {
            setStatus({ type: 'ok', msg: 'Run completed successfully. Snapshot and Sheet updates should now be available.' });
          } else {
            setStatus({ type: 'error', msg: `Run failed: ${run.conclusion || 'unknown failure'}. Open the run for job and secret errors.` });
          }
          return;
        }
        setStatus({ type: 'loading', msg: `Run is ${run.status === 'in_progress' ? 'running' : 'queued'} — waiting for GitHub Actions to finish...` });
      }
      await new Promise((resolve) => setTimeout(resolve, 5000));
    }
    setStatus({ type: 'error', msg: 'Timed out waiting for the workflow. Open Actions to check the latest run.' });
  };

  const trigger = async () => {
    const pat = token.trim();
    if (!pat) { setStatus({ type: 'error', msg: 'Enter a GitHub PAT (workflow scope) to trigger the Actions workflow from the browser. The token is used only for this session.' }); return; }
    setStatus({ type: 'loading', msg: 'Triggering GitHub Actions workflow...' });
    setRunUrl('');
    try {
      const res = await fetch(`https://api.github.com/repos/${REPO_OWNER}/${REPO_NAME}/actions/workflows/${encodeURIComponent(WORKFLOW_FILE)}/dispatches`, {
        method: 'POST',
        headers: {
          'Accept': 'application/vnd.github+json',
          'Authorization': `Bearer ${pat}`,
          'X-GitHub-Api-Version': '2022-11-28',
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(payload)
      });
      if (!res.ok) {
        const txt = await res.text();
        throw new Error(`HTTP ${res.status}: ${txt.slice(0, 200)}`);
      }
      setStatus({ type: 'loading', msg: 'Workflow dispatch accepted. Waiting for GitHub Actions to queue the run...' });
      await pollLatestRun(pat, Date.now() - 1000);
    } catch (e) {
      setStatus({ type: 'error', msg: `Trigger failed: ${e.message}. Check PAT scope (workflow), repo owner/name, and workflow file name.` });
    }
  };

  return (
    <div className="fixed inset-x-0 bottom-0 z-50 px-0 sm:px-4 pb-0 sm:pb-4 animate-slide-up" role="region" aria-label="Live pipeline runner">
      <div className="mx-auto max-w-[1480px] max-h-[78vh] bg-white border border-slate-200 shadow-[0_-12px_40px_rgba(15,23,42,0.16)] rounded-t-2xl sm:rounded-2xl flex flex-col overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-start justify-between gap-4">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wide text-violet-700">Apify live run (GitHub Actions)</p>
            <h3 className="mt-1 text-lg font-bold text-slate-900">Run fresh VoC ingestion for this time window</h3>
            <p className="text-sm text-slate-500 mt-1">Triggers the Apify-powered GitHub Actions workflow. It scrapes sources, extracts OST signals with LLM, upserts Google Sheets, and commits a fresh snapshot.</p>
          </div>
          <button onClick={onClose} className="p-2 rounded-lg hover:bg-slate-100 text-slate-500 press-feedback" aria-label="Collapse live pipeline panel"><X size={18} /></button>
        </div>

        <div className="p-5 overflow-y-auto space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <Info label="Engine" value="Apify Actors + Node enricher (sole engine)" />
            <Info label="Lookback filter" value={`${lookbackValue} ${lookbackUnit} (${days} days)`} />
            <Info label="Target" value={`${REPO_OWNER}/${REPO_NAME} / ${WORKFLOW_FILE}`} />
          </div>

          <div className="border border-slate-200 rounded-xl p-4 space-y-3 bg-slate-50/50">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900"><KeyRound size={16} /> Trigger from browser (optional)</div>
            <p className="text-xs text-slate-500">Enter a GitHub Personal Access Token with <code className="bg-slate-100 px-1 rounded">workflow</code> scope. The token is used only for this session and is not stored or committed. For safety, prefer triggering from GitHub Actions UI.</p>
            <div className="flex flex-col sm:flex-row gap-2">
              <input type="password" value={token} onChange={e => setToken(e.target.value)} placeholder="github_pat_... (workflow scope)"
                className="flex-1 px-3 py-2 rounded-lg border border-slate-200 text-sm" />
              <button onClick={trigger} disabled={status?.type === 'loading'} className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-slate-900 text-white text-sm font-medium hover:bg-slate-800 disabled:opacity-70 press-feedback">
                {status?.type === 'loading' ? <RefreshCw size={15} className="animate-spin-soft" /> : <Play size={15} />}
                {status?.type === 'loading' ? 'Run in progress' : 'Run Live Report'}
              </button>
            </div>
            {status && (
              <div className={`text-sm rounded-lg px-3 py-2 border ${status.type === 'error' ? 'bg-rose-50 border-rose-200 text-rose-700' : status.type === 'loading' ? 'bg-amber-50 border-amber-200 text-amber-800' : 'bg-emerald-50 border-emerald-200 text-emerald-800'}`}>
                {status.msg}
                {runUrl && <a href={runUrl} target="_blank" rel="noreferrer" className="ml-2 underline inline-flex items-center gap-1">Open run <ExternalLink size={13} /></a>}
              </div>
            )}
            <div className="flex flex-wrap gap-2 text-xs">
              <a href={`https://github.com/${REPO_OWNER}/${REPO_NAME}/actions/workflows/${WORKFLOW_FILE}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50">Open Actions workflow <ExternalLink size={12} /></a>
              <a href={`https://github.com/${REPO_OWNER}/${REPO_NAME}/actions`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50">All runs <ExternalLink size={12} /></a>
            </div>
          </div>

          <div className="border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-3">
              <div>
                <p className="text-sm font-semibold text-slate-800">workflow_dispatch payload (exact)</p>
                <p className="text-xs text-slate-500">Used by GitHub Actions. Filters to the selected lookback window before extraction.</p>
              </div>
              <button onClick={() => copy(JSON.stringify(payload, null, 2), 'json')} className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-medium hover:bg-slate-50">
                {copied === 'json' ? <Check size={14} className="text-emerald-600" /> : <Copy size={14} />} {copied === 'json' ? 'Copied' : 'Copy'}
              </button>
            </div>
            <pre className="p-4 text-xs text-slate-700 bg-slate-50 overflow-x-auto leading-relaxed"><code>{JSON.stringify(payload, null, 2)}</code></pre>
          </div>

          <div className="border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-3">
              <div>
                <p className="text-sm font-semibold text-slate-800">cURL (manual trigger)</p>
                <p className="text-xs text-slate-500">Run from terminal/CI with a PAT that has workflow scope.</p>
              </div>
              <button onClick={() => copy(curl, 'curl')} className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-medium hover:bg-slate-50">
                {copied === 'curl' ? <Check size={14} className="text-emerald-600" /> : <Copy size={14} />} {copied === 'curl' ? 'Copied' : 'Copy'}
              </button>
            </div>
            <pre className="p-4 text-xs text-slate-100 bg-slate-950 overflow-x-auto leading-relaxed"><code>{curl}</code></pre>
          </div>

          <div className="text-xs text-slate-500 bg-amber-50 border border-amber-200 rounded-lg p-3">
            <span className="font-semibold text-amber-800">After run completes:</span> the workflow commits <code className="bg-amber-100 px-1 rounded">public/data/ost_snapshot.json</code> and updates Google Sheets. Refresh this page (or use “Sync from Sheet”) to see the latest data.
          </div>
        </div>
      </div>
    </div>
  );
}

function Info({ label, value }) {
  return (
    <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
      <div className="text-[10px] uppercase tracking-wide font-semibold text-slate-500">{label}</div>
      <div className="mt-1 text-sm text-slate-800">{value}</div>
    </div>
  );
}
