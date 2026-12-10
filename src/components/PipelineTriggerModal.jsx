import React, { useMemo, useState } from 'react';
import { X, Copy, Check, Terminal, Webhook } from 'lucide-react';

export default function PipelineTriggerModal({ lookbackDays, filters, onClose }) {
  const [engine, setEngine] = useState('n8n');
  const [copied, setCopied] = useState('');

  const lookbackValue = filters.preset === 'custom' ? Math.max(1, Number(filters.customValue || 1)) : (filters.preset === '8w' ? 8 : (lookbackDays === 'all' ? 60 : lookbackDays));
  const lookbackUnit = filters.preset === 'custom' ? filters.customUnit : (filters.preset === '8w' ? 'weeks' : 'days');
  const sources = ['reddit','youtube','appstore','internal_docs'];

  const n8nWebhook = import.meta.env.VITE_N8N_WEBHOOK_URL || 'https://YOUR_N8N_HOST/webhook/voc-ost-ingest';
  const n8nPayload = useMemo(() => ({
    lookback_value: lookbackValue,
    lookback_unit: lookbackUnit,
    sources,
    target_product: 'Urban Company',
    config: {
      google_sheet_id: 'YOUR_GOOGLE_SHEET_ID',
      sheet_tabs: { raw: 'raw_voc', signals: 'ai_signals', matrix: 'opportunity_matrix' },
      target_metrics: ['Activation','Onboarding Churn','Repeat Booking','Cancellation Rate']
    }
  }), [lookbackValue, lookbackUnit]);

  const n8nCurl = `curl -X POST "${n8nWebhook}" \\
  -H "Content-Type: application/json" \\
  -d '${JSON.stringify(n8nPayload)}'`;

  const apifyPayload = useMemo(() => ({
    lookbackDays: lookbackUnit === 'weeks' ? lookbackValue * 7 : lookbackValue,
    lookbackUnit,
    lookbackValue,
    sources,
    product: 'Urban Company',
    googleSheetId: 'YOUR_GOOGLE_SHEET_ID',
    googleServiceAccountFile: './secrets/service-account.json',
    geminiApiKey: 'YOUR_GEMINI_API_KEY',
    maxItemsPerSource: 50,
    reddit: { subreddits: ['india','bangalore','mumbai','delhi','pune','hyderabad'], queries: ['Urban Company', 'UrbanClap'] },
    youtube: { queries: ['Urban Company review', 'Urban Company app experience India'], maxCommentsPerVideo: 50 },
    appstore: { googlePlayAppId: 'com.urbanclap.urbanclap', appleAppId: '1032480595', country: 'in' }
  }), [lookbackValue, lookbackUnit]);

  const apifyCmd = `# 1) Run scraper+enricher locally (Apify engine)
node apify/scrape_and_enrich.mjs --config apify/input.example.json

# 2) Or trigger Apify Actor/Task via API
curl -X POST "https://api.apify.com/v2/actor-tasks/YOUR_TASK_ID/runs?token=YOUR_APIFY_TOKEN" \\
  -H "Content-Type: application/json" \\
  -d '${JSON.stringify(apifyPayload)}'`;

  const activeText = engine === 'n8n' ? n8nCurl : apifyCmd;
  const activeJson = engine === 'n8n' ? n8nPayload : apifyPayload;

  const copy = async (text, key) => {
    try { await navigator.clipboard.writeText(text); setCopied(key); setTimeout(()=>setCopied(''), 1400); } catch { /* noop */ }
  };

  return (
    <div className="fixed inset-0 z-50">
      <div className="absolute inset-0 bg-slate-900/40" onClick={onClose} />
      <div className="absolute inset-x-0 bottom-0 md:inset-0 md:m-auto md:max-w-4xl md:h-[min(88vh,860px)] bg-white border border-slate-200 shadow-2xl rounded-t-2xl md:rounded-2xl flex flex-col overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-start justify-between gap-4">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wide text-violet-700">Pipeline config / trigger</p>
            <h3 className="mt-1 text-lg font-bold text-slate-900">Run fresh ingestion for this time window</h3>
            <p className="text-sm text-slate-500 mt-1">Select an engine and copy the exact payload. The pipeline filters records to the selected lookback window before AI extraction and Sheets upsert.</p>
          </div>
          <button onClick={onClose} className="p-2 rounded-lg hover:bg-slate-100 text-slate-500"><X size={18} /></button>
        </div>

        <div className="p-5 overflow-y-auto space-y-4">
          <div className="flex flex-col sm:flex-row gap-3 sm:items-center sm:justify-between">
            <div className="inline-flex rounded-lg border border-slate-200 p-1 bg-slate-50 w-fit">
              <button onClick={()=>setEngine('n8n')} className={`px-3 py-2 rounded-md text-sm font-medium inline-flex items-center gap-2 ${engine==='n8n'?'bg-white shadow-sm text-slate-900':'text-slate-500'}`}><Webhook size={16}/> n8n Webhook</button>
              <button onClick={()=>setEngine('apify')} className={`px-3 py-2 rounded-md text-sm font-medium inline-flex items-center gap-2 ${engine==='apify'?'bg-white shadow-sm text-slate-900':'text-slate-500'}`}><Terminal size={16}/> Apify Run</button>
            </div>
            <div className="text-sm text-slate-600">
              Window: <span className="font-semibold text-slate-900">{lookbackUnit === 'weeks' ? `${lookbackValue} week(s)` : `${lookbackValue} day(s)`}</span>
              <span className="text-slate-400"> · </span>
              <span className="text-slate-500">({lookbackUnit === 'weeks' ? lookbackValue*7 : lookbackValue} days)</span>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <Info label="Engine" value={engine === 'n8n' ? 'n8n workflow (importable JSON)' : 'Apify + Node.js runner'} />
            <Info label="Lookback filter" value={`${lookbackValue} ${lookbackUnit} (cutoff computed at run time)`} />
            <Info label="Destination" value="Google Sheets: raw_voc / ai_signals / opportunity_matrix" />
          </div>

          <div className="border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-3">
              <div>
                <p className="text-sm font-semibold text-slate-800">{engine === 'n8n' ? 'cURL (POST to n8n webhook)' : 'Command / API trigger (Apify engine)'}</p>
                <p className="text-xs text-slate-500">{engine === 'n8n' ? 'Uses webhook body {lookback_value, lookback_unit, sources}.' : 'Runs local enricher or triggers Apify task with the same lookback window.'}</p>
              </div>
              <button onClick={() => copy(activeText, 'cmd')} className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-medium hover:bg-slate-50">
                {copied==='cmd' ? <Check size={14} className="text-emerald-600"/> : <Copy size={14}/>} {copied==='cmd' ? 'Copied' : 'Copy'}
              </button>
            </div>
            <pre className="p-4 text-xs text-slate-100 bg-slate-950 overflow-x-auto leading-relaxed"><code>{activeText}</code></pre>
          </div>

          <div className="border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-3">
              <div>
                <p className="text-sm font-semibold text-slate-800">JSON payload (exact)</p>
                <p className="text-xs text-slate-500">Use this as n8n webhook body / Apify task input / local config.</p>
              </div>
              <button onClick={() => copy(JSON.stringify(activeJson, null, 2), 'json')} className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-medium hover:bg-slate-50">
                {copied==='json' ? <Check size={14} className="text-emerald-600"/> : <Copy size={14}/>} {copied==='json' ? 'Copied' : 'Copy'}
              </button>
            </div>
            <pre className="p-4 text-xs text-slate-700 bg-slate-50 overflow-x-auto leading-relaxed max-h-72"><code>{JSON.stringify(activeJson, null, 2)}</code></pre>
          </div>

          <div className="text-xs text-slate-500 bg-amber-50 border border-amber-200 rounded-lg p-3">
            <span className="font-semibold text-amber-800">Note:</span> This hosted demo reads a static snapshot (`public/data/ost_snapshot.json`). Running the payload refreshes the Google Sheet / snapshot via your configured n8n or Apify engine; redeploy (or run the sync workflow) to publish updated data to GitHub Pages.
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
