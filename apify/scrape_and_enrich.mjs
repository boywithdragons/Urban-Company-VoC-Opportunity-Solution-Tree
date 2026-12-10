#!/usr/bin/env node
/**
 * VoC OST Engine - Apify ingestion + LLM enrichment + Google Sheets upsert
 *
 * Usage:
 *   node apify/scrape_and_enrich.mjs --config apify/input.example.json
 *   node apify/scrape_and_enrich.mjs --lookbackDays 14 --sources reddit,appstore,youtube
 *
 * Env (or .env):
 *   APIFY_TOKEN=...
 *   GOOGLE_SHEET_ID=...
 *   GOOGLE_SERVICE_ACCOUNT_FILE=./secrets/service-account.json
 *   OPENAI_API_KEY=...   (or GEMINI_API_KEY)
 *   LLM_PROVIDER=openai|gemini
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import process from 'node:process';
import { ApifyClient } from 'apify-client';
import { google } from 'googleapis';

const args = parseArgs(process.argv.slice(2));
const configPath = args.config || 'apify/input.example.json';
const fileCfg = fs.existsSync(configPath) ? JSON.parse(fs.readFileSync(configPath, 'utf8')) : {};
const cfg = {
  lookbackDays: num(args.lookbackDays ?? fileCfg.lookbackDays ?? (fileCfg.lookback_unit === 'weeks' ? (fileCfg.lookback_value||2)*7 : (fileCfg.lookback_value||14))),
  sources: (args.sources ? String(args.sources).split(',') : (fileCfg.sources || ['reddit','youtube','appstore','internal_docs'])).map(s=>s.toLowerCase()),
  product: fileCfg.product || 'Urban Company',
  googleSheetId: args.googleSheetId || fileCfg.googleSheetId || process.env.GOOGLE_SHEET_ID,
  googleServiceAccountFile: fileCfg.googleServiceAccountFile || process.env.GOOGLE_SERVICE_ACCOUNT_FILE || './secrets/service-account.json',
  maxItemsPerSource: num(fileCfg.maxItemsPerSource || 50),
  reddit: fileCfg.reddit || { subreddits:['india','bangalore','mumbai','delhi','pune','hyderabad'], queries:['Urban Company','UrbanClap service'] },
  youtube: fileCfg.youtube || { queries:['Urban Company review India','Urban Company app booking problem'], maxCommentsPerVideo: 50 },
  appstore: fileCfg.appstore || { googlePlayAppId:'com.urbanclap.urbanclap', appleAppId:'1032480595', country:'in' },
  llmProvider: (process.env.LLM_PROVIDER || fileCfg.llmProvider || 'openai').toLowerCase()
};
const cutoff = new Date(Date.now() - cfg.lookbackDays * 24*60*60*1000);
console.log(`[voc-ost] lookbackDays=${cfg.lookbackDays} cutoff=${cutoff.toISOString()} sources=${cfg.sources.join(',')}`);

const apify = process.env.APIFY_TOKEN ? new ApifyClient({ token: process.env.APIFY_TOKEN }) : null;

function parseArgs(argv){ const o={}; for(let i=0;i<argv.length;i++){ const a=argv[i]; if(a.startsWith('--')){ const k=a.slice(2); const v=argv[i+1] && !argv[i+1].startsWith('--') ? argv[++i] : true; o[k]=v; } } return o; }
function num(v){ const n=Number(v); return Number.isFinite(n)?n:undefined; }
function sha(s){ return crypto.createHash('sha1').update(String(s)).digest('hex').slice(0,12); }
function iso(d){ const dt=new Date(d); return isNaN(dt)?null:dt.toISOString(); }
function withinLookback(d){ const dt=new Date(d); return !isNaN(dt) && dt >= cutoff; }
function guessCategory(t){ t=(t||'').toLowerCase(); if(/salon|hair|facial|wax|beaut|makeup/.test(t)) return 'Salon'; if(/clean|sofa|bathroom|kitchen|pest/.test(t)) return 'Cleaning'; if(/ac|appliance|electric|fan|geyser|repair|fridge|washing/.test(t)) return 'Appliance Repair'; if(/plumb|leak|tap|pipe/.test(t)) return 'Plumbing'; if(/paint/.test(t)) return 'Painting'; return 'Cleaning'; }
function guessStage(t){ t=(t||'').toLowerCase(); if(/book|slot|checkout|payment|price|charge|cart/.test(t)) return 'Booking'; if(/onboard|login|otp|coupon|first time|signup/.test(t)) return 'Onboarding'; if(/late|no show|professional came|during|delay|tracking/.test(t)) return 'Fulfillment'; if(/refund|warranty|again|repeat|support after|invoice|complain/.test(t)) return 'Post-Service'; return 'Discovery'; }

async function fetchReddit(){
  const out=[];
  // Public JSON fallback (no Apify token required) - respects lookback
  for (const sub of cfg.reddit.subreddits) {
    for (const q of cfg.reddit.queries) {
      const url = `https://www.reddit.com/r/${encodeURIComponent(sub)}/search.json?q=${encodeURIComponent(q)}&restrict_sr=1&sort=new&t=year&limit=25`;
      try {
        const res = await fetch(url, { headers: { 'User-Agent': 'voc-ost-research-bot/1.0' } });
        if (!res.ok) { console.warn('reddit non-200', res.status, sub, q); continue; }
        const data = await res.json();
        for (const child of (data?.data?.children||[])) {
          const p = child.data || {};
          const published = new Date((p.created_utc||0)*1000).toISOString();
          if (!withinLookback(published)) continue;
          const text = `${p.title||''}. ${ (p.selftext||'').replace(/\s+/g,' ').trim() }`.trim();
          if (text.length < 20) continue;
          out.push({
            voc_id: `rd-${p.id || sha(p.permalink||text)}`,
            source_channel: 'Reddit',
            source_url: p.permalink ? `https://www.reddit.com${p.permalink}` : url,
            author_hash: `rd_${sha(p.author||'anon')}`,
            published_at: published,
            ingested_at: new Date().toISOString(),
            raw_text: text.slice(0,2000),
            service_category: guessCategory(text),
            journey_stage: guessStage(text)
          });
        }
        await sleep(1200); // rate-limit friendly
      } catch (e) { console.warn('reddit fetch failed', sub, q, e.message); }
    }
  }
  return dedupe(out).slice(0, cfg.maxItemsPerSource);
}

async function fetchYouTube(){
  const out=[];
  if (!apify) { console.warn('[youtube] APIFY_TOKEN missing; skipping (configure token to run Apify YouTube scraper).'); return out; }
  // Uses Apify actor: streamers/youtube-comments-scraper (public). Configure as needed.
  for (const q of (cfg.youtube.queries||[])) {
    try {
      const run = await apify.actor('streamers/youtube-comments-scraper').call({
        searchKeywords: q,
        maxComments: cfg.youtube.maxCommentsPerVideo || 50,
        maxVideos: 3,
        commentsSortBy: '1' // top
      });
      const { items } = await apify.dataset(run.defaultDatasetId).listItems();
      for (const it of items) {
        const published = iso(it.publishedAt || it.date || it.commentPublishedAt);
        if (!published || !withinLookback(published)) continue;
        const text = String(it.comment || it.text || '').replace(/\s+/g,' ').trim();
        if (text.length < 20) continue;
        out.push({
          voc_id: `yt-${it.cid || it.id || sha(it.videoId + text)}`,
          source_channel: 'YouTube',
          source_url: it.videoUrl || (it.videoId ? `https://www.youtube.com/watch?v=${it.videoId}` : ''),
          author_hash: `yt_${sha(it.author || it.authorChannelId || 'anon')}`,
          published_at: published,
          ingested_at: new Date().toISOString(),
          raw_text: text.slice(0,2000),
          service_category: guessCategory(text),
          journey_stage: guessStage(text)
        });
      }
    } catch (e) { console.warn('youtube/apify failed', q, e.message); }
  }
  return dedupe(out).slice(0, cfg.maxItemsPerSource);
}

async function fetchAppStore(){
  const out=[];
  // Apple RSS JSON (public, no auth)
  const appId = cfg.appstore.appleAppId || '1032480595';
  for (let page=1; page<=5; page++) {
    const url = `https://itunes.apple.com/in/rss/customerreviews/page=${page}/id=${appId}/sortby=mostrecent/json`;
    try {
      const res = await fetch(url); if (!res.ok) continue;
      const data = await res.json();
      let entries = data?.feed?.entry || []; if (!Array.isArray(entries)) entries = [entries];
      for (const e of entries) {
        if (!e['im:rating']?.label) continue;
        const published = iso(e.updated?.label); if (!published || !withinLookback(published)) continue;
        const text = `${e.title?.label||''}. ${e.content?.label||''}`.trim();
        out.push({
          voc_id: `as-${String(e.id?.label || sha(text+published)).replace(/[^a-zA-Z0-9]/g,'').slice(-16)}`,
          source_channel: 'App Store',
          source_url: e.author?.uri?.label || `https://apps.apple.com/in/app/urban-company/id${appId}`,
          author_hash: `as_${sha(e.author?.name?.label||'anon')}`,
          published_at: published,
          ingested_at: new Date().toISOString(),
          raw_text: text.slice(0,2000),
          service_category: guessCategory(text),
          journey_stage: guessStage(text)
        });
      }
    } catch (e) { console.warn('appstore fetch failed', e.message); }
  }
  // Google Play via Apify if token present (optional)
  if (apify && cfg.appstore.googlePlayAppId) {
    try {
      const run = await apify.actor('compass/google-play-reviews-scraper').call({
        appIds: [cfg.appstore.googlePlayAppId], country: cfg.appstore.country || 'in', sort: 'newest', maxItems: 100
      });
      const { items } = await apify.dataset(run.defaultDatasetId).listItems();
      for (const it of items) {
        const published = iso(it.date || it.at || it.submittedAt); if (!published || !withinLookback(published)) continue;
        const text = `${it.title||''}. ${it.text||it.content||''}`.trim(); if (text.length < 15) continue;
        out.push({
          voc_id: `gp-${it.reviewId || sha(text+published)}`,
          source_channel: 'App Store',
          source_url: it.url || it.reviewUrl || `https://play.google.com/store/apps/details?id=${cfg.appstore.googlePlayAppId}`,
          author_hash: `gp_${sha(it.userName||it.userId||'anon')}`,
          published_at: published, ingested_at: new Date().toISOString(), raw_text: text.slice(0,2000),
          service_category: guessCategory(text), journey_stage: guessStage(text)
        });
      }
    } catch (e) { console.warn('google play/apify failed', e.message); }
  }
  return dedupe(out).slice(0, cfg.maxItemsPerSource);
}

async function fetchInternalDocs(){
  // Placeholder: read local CSV/JSON export dropped into ./data/internal_docs.json
  const p = path.resolve('data/internal_docs.json');
  if (!fs.existsSync(p)) { console.warn('[internal_docs] no data/internal_docs.json found; skipping.'); return []; }
  const rows = JSON.parse(fs.readFileSync(p,'utf8'));
  return rows.map((r,idx)=>({
    voc_id: r.voc_id || `int-${idx+1}-${sha(r.raw_text||idx)}`,
    source_channel: 'Internal Docs',
    source_url: r.source_url || 'internal://voc-export',
    author_hash: r.author_hash || 'internal',
    published_at: iso(r.published_at) || new Date().toISOString(),
    ingested_at: new Date().toISOString(),
    raw_text: String(r.raw_text||'').slice(0,2000),
    service_category: r.service_category || guessCategory(r.raw_text),
    journey_stage: r.journey_stage || guessStage(r.raw_text)
  })).filter(r => withinLookback(r.published_at) && r.raw_text.length >= 15).slice(0, cfg.maxItemsPerSource);
}

function dedupe(items){ const seen=new Set(); return items.filter(i=>{ const k=i.voc_id||i.source_url; if(seen.has(k)) return false; seen.add(k); return true; }); }
function sleep(ms){ return new Promise(r=>setTimeout(r,ms)); }

// -------- LLM extraction --------
const SYSTEM_PROMPT = `You are a Product Discovery Analyst for Urban Company (consumer services marketplace).
Extract a structured Opportunity Solution Tree signal from the VoC record. No sentiment summary. Use canonical problem labels.
Rules:
- blocked_jtbd must be: "When I [situation], I want to [motivation], so I can [outcome]."
- severity_score 1-5 (5=churn/blocker/workaround, 3=notable friction, 1=minor).
- extracted_quote <= 150 chars, verbatim from raw_text.
- target_metric one of: Activation, Onboarding Churn, Repeat Booking, Cancellation Rate.
- service_category one of: Salon, Cleaning, Appliance Repair, Plumbing, Painting.
- journey_stage one of: Discovery, Booking, Onboarding, Fulfillment, Post-Service.
- If not a product opportunity, set is_relevant false and recurring_problem "Not Relevant".
Return ONLY valid JSON matching the schema.`;

const SIGNAL_SCHEMA = {
  type:'object', properties:{
    is_relevant:{type:'boolean'}, recurring_problem:{type:'string'}, blocked_jtbd:{type:'string'},
    severity_score:{type:'integer',minimum:1,maximum:5},
    target_metric:{type:'string',enum:['Activation','Onboarding Churn','Repeat Booking','Cancellation Rate']},
    extracted_quote:{type:'string'},
    service_category:{type:'string',enum:['Salon','Cleaning','Appliance Repair','Plumbing','Painting']},
    journey_stage:{type:'string',enum:['Discovery','Booking','Onboarding','Fulfillment','Post-Service']}
  }, required:['is_relevant','recurring_problem','blocked_jtbd','severity_score','target_metric','extracted_quote','service_category','journey_stage']
};

async function extractSignal(record){
  const user = `source_channel: ${record.source_channel}\nservice_category: ${record.service_category}\njourney_stage: ${record.journey_stage}\npublished_at: ${record.published_at}\nraw_text: ${record.raw_text}`;
  if (cfg.llmProvider === 'gemini') return extractGemini(user);
  return extractOpenAI(user);
}

async function extractOpenAI(user){
  const key = process.env.OPENAI_API_KEY; if(!key) throw new Error('OPENAI_API_KEY missing');
  const res = await fetch('https://api.openai.com/v1/chat/completions', {
    method:'POST', headers:{'Content-Type':'application/json','Authorization':`Bearer ${key}`},
    body: JSON.stringify({ model: process.env.OPENAI_MODEL || 'gpt-4o-mini', temperature:0.1,
      response_format:{ type:'json_schema', json_schema:{ name:'ost_signal', strict:true, schema:SIGNAL_SCHEMA } },
      messages:[{role:'system',content:SYSTEM_PROMPT},{role:'user',content:user}] })
  });
  if(!res.ok) throw new Error(`OpenAI ${res.status}: ${await res.text()}`);
  const data = await res.json();
  return JSON.parse(data.choices[0].message.content);
}

async function extractGemini(user){
  const key = process.env.GEMINI_API_KEY; if(!key) throw new Error('GEMINI_API_KEY missing');
  const model = process.env.GEMINI_MODEL || 'gemini-2.0-flash';
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${key}`;
  const res = await fetch(url, { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({
    systemInstruction:{ parts:[{text:SYSTEM_PROMPT}] },
    contents:[{role:'user',parts:[{text:user}]}],
    generationConfig:{ temperature:0.1, responseMimeType:'application/json', responseSchema: SIGNAL_SCHEMA }
  })});
  if(!res.ok) throw new Error(`Gemini ${res.status}: ${await res.text()}`);
  const data = await res.json();
  const text = data.candidates?.[0]?.content?.parts?.[0]?.text || '{}';
  return JSON.parse(text);
}

// -------- Google Sheets --------
async function getSheetsClient(){
  if(!cfg.googleSheetId) throw new Error('GOOGLE_SHEET_ID missing');
  if(!fs.existsSync(cfg.googleServiceAccountFile)) throw new Error(`Service account file missing: ${cfg.googleServiceAccountFile}`);
  const auth = new google.auth.GoogleAuth({ keyFile: cfg.googleServiceAccountFile, scopes:['https://www.googleapis.com/auth/spreadsheets'] });
  return google.sheets({ version:'v4', auth: await auth.getClient() });
}

async function upsertRows(sheets, tab, keyCol, rows){
  if(!rows.length) return;
  // Read existing
  const headerRes = await sheets.spreadsheets.values.get({ spreadsheetId: cfg.googleSheetId, range: `${tab}!1:1` });
  let headers = headerRes.data.values?.[0];
  if (!headers || headers.length === 0) {
    headers = Object.keys(rows[0]);
    await sheets.spreadsheets.values.update({ spreadsheetId: cfg.googleSheetId, range: `${tab}!A1`, valueInputOption:'RAW', requestBody:{ values:[headers] } });
  }
  const keyIdx = headers.indexOf(keyCol);
  const dataRes = await sheets.spreadsheets.values.get({ spreadsheetId: cfg.googleSheetId, range: `${tab}!A2:ZZ` }).catch(() => ({ data: { values: [] } }));
  const existing = dataRes.data.values || [];
  const rowIndexByKey = new Map();
  existing.forEach((r,i)=>{ const k = keyIdx >= 0 ? r[keyIdx] : undefined; if(k) rowIndexByKey.set(String(k), i+2); }); // 1-based incl header

  const appends = [];
  for (const row of rows) {
    const values = headers.map(h => {
      const v = row[h] ?? '';
      return (typeof v === 'object' && v !== null) ? JSON.stringify(v) : v;
    });
    const k = String(row[keyCol] ?? '');
    const existingRowNum = rowIndexByKey.get(k);
    if (existingRowNum) {
      await sheets.spreadsheets.values.update({ spreadsheetId: cfg.googleSheetId, range: `${tab}!A${existingRowNum}`, valueInputOption:'RAW', requestBody:{ values:[values] } });
    } else {
      appends.push(values);
      rowIndexByKey.set(k, -1); // avoid duplicate appends within same run
    }
  }
  if (appends.length) {
    await sheets.spreadsheets.values.append({ spreadsheetId: cfg.googleSheetId, range: `${tab}!A1`, valueInputOption:'RAW', insertDataOption:'INSERT_ROWS', requestBody:{ values: appends } });
  }
  console.log(`[sheets] ${tab}: upserted ${rows.length} rows (${appends.length} appended)`);
}

// -------- Matrix aggregation --------
function buildMatrix(raw, signals){
  const rawById = new Map(raw.map(r=>[r.voc_id,r]));
  const groups = new Map();
  for (const s of signals) {
    if (!s.is_relevant || s.recurring_problem === 'Not Relevant') continue;
    if (!groups.has(s.recurring_problem)) groups.set(s.recurring_problem, []);
    groups.get(s.recurring_problem).push(s);
  }
  const out=[];
  for (const [problem, items] of groups.entries()) {
    const raws = items.map(s=>rawById.get(s.voc_id)).filter(Boolean);
    const channels = [...new Set(raws.map(r=>r.source_channel))];
    const weighted = items.reduce((sum,s)=>sum + Number(s.evidence_weight||0),0);
    const avgSev = items.reduce((sum,s)=>sum + Number(s.severity_score||0),0)/items.length;
    const confidence = (items.length>=4 && channels.length>=3) ? 'High' : (items.length>=2 && channels.length>=2) ? 'Medium' : 'Low';
    const confMult = confidence==='High'?100:confidence==='Medium'?65:35;
    const breadth = channels.length===1?10:channels.length===2?30:channels.length===3?45:60;
    const priority = (weighted*0.35) + (avgSev*20*0.30) + (breadth*0.20) + (confMult*0.15);
    const metric = mode(items.map(s=>s.target_metric));
    out.push({
      opp_id: `OPP-${sha(problem).slice(0,6).toUpperCase()}`,
      opportunity_title: problem.length>72 ? problem.slice(0,69)+'...' : problem,
      recurring_problem_summary: problem,
      blocked_jtbd: mode(items.map(s=>s.blocked_jtbd)),
      channels_present: channels.join(', '),
      channel_count: channels.length,
      weighted_evidence_score: +weighted.toFixed(2),
      avg_severity: +avgSev.toFixed(2),
      target_business_metric: metric,
      estimated_metric_lift: estimateLift(metric, priority),
      testable_hypothesis: hypothesisFor(problem, metric),
      confidence_level: confidence,
      priority_rank_score: +priority.toFixed(2),
      latest_evidence_date: raws.map(r=>r.published_at).sort().slice(-1)[0] || '',
      sample_quotes_json: JSON.stringify(items.slice(0,3).map(s=>({quote:s.extracted_quote, source: rawById.get(s.voc_id)?.source_channel, url: rawById.get(s.voc_id)?.source_url})))
    });
  }
  out.sort((a,b)=>b.priority_rank_score-a.priority_rank_score);
  out.forEach((o,i)=> o.opp_id = `OPP-${String(i+1).padStart(3,'0')}`);
  return out;
}
function mode(arr){ const m=new Map(); for(const v of arr) m.set(v,(m.get(v)||0)+1); let b=null,n=-1; for(const [k,v] of m.entries()) if(v>n){b=k;n=v;} return b||arr[0]; }
function estimateLift(metric, p){ const dir = metric==='Cancellation Rate'?'Reduce':'Improve'; const base = metric==='Activation'?'activation conversion':metric==='Onboarding Churn'?'onboarding completion':metric==='Repeat Booking'?'30-day repeat booking':'same-day cancellation'; const pct=p>=45?'8-15%':p>=30?'4-8%':'1-4%'; return `${dir} ${base} by ${pct} (est.)`; }
function hypothesisFor(problem, metric){ return `If we address "${problem}" with a focused product+ops experiment and measure against control, then ${metric.toLowerCase()} will improve because the blocked JTBD is removed.`; }

// -------- main --------
async function main(){
  const collected = [];
  if (cfg.sources.includes('reddit')) collected.push(...await fetchReddit());
  if (cfg.sources.includes('youtube')) collected.push(...await fetchYouTube());
  if (cfg.sources.includes('appstore')) collected.push(...await fetchAppStore());
  if (cfg.sources.includes('internal_docs')) collected.push(...await fetchInternalDocs());
  const raw = dedupe(collected);
  console.log(`[collect] ${raw.length} records after dedupe`);

  // LLM extraction (sequential to respect rate limits; batch as needed)
  const signals = [];
  for (const r of raw) {
    try {
      const s = await extractSignal(r);
      const severity = Math.max(1, Math.min(5, Number(s.severity_score||1)));
      const channelWeight = ({'Reddit':1.0,'YouTube':1.1,'App Store':1.2,'Internal Docs':1.3})[r.source_channel] || 1.0;
      signals.push({
        signal_id: `sig-${r.voc_id}`,
        voc_id: r.voc_id,
        recurring_problem: s.recurring_problem || 'Not Relevant',
        blocked_jtbd: s.blocked_jtbd || '',
        severity_score: severity,
        channel_weight: channelWeight,
        evidence_weight: +(severity*channelWeight).toFixed(2),
        target_metric: s.target_metric || 'Activation',
        extracted_quote: String(s.extracted_quote||'').slice(0,150),
        is_relevant: !!s.is_relevant,
        processed_at: new Date().toISOString()
      });
    } catch (e) { console.warn('LLM extract failed', r.voc_id, e.message); }
    await sleep(300);
  }
  console.log(`[llm] ${signals.length} signals`);

  const matrix = buildMatrix(raw, signals);
  console.log(`[matrix] ${matrix.length} opportunities`);

  // Save local snapshot
  const snapshot = { meta:{ product: cfg.product, generated_at: new Date().toISOString(), lookback_window_days: cfg.lookbackDays, sources: cfg.sources, scoring_formula: 'Priority Score = (Weighted Evidence * 0.35) + (Avg Severity * 20 * 0.30) + (Channel Breadth Bonus * 0.20) + (Confidence Multiplier * 0.15)' }, raw_voc: raw, ai_signals: signals, opportunity_matrix: matrix };
  fs.mkdirSync('public/data', { recursive: true });
  fs.writeFileSync('public/data/ost_snapshot.json', JSON.stringify(snapshot, null, 2));
  console.log('[snapshot] wrote public/data/ost_snapshot.json');

  // Sheets upsert
  if (cfg.googleSheetId && fs.existsSync(cfg.googleServiceAccountFile)) {
    const sheets = await getSheetsClient();
    await upsertRows(sheets, 'raw_voc', 'voc_id', raw);
    await upsertRows(sheets, 'ai_signals', 'signal_id', signals);
    // upsert by opportunity_title (stable key) while keeping all matrix columns
    await upsertRows(sheets, 'opportunity_matrix', 'opportunity_title', matrix);
    console.log('[sheets] done');
  } else {
    console.warn('[sheets] skipped (missing GOOGLE_SHEET_ID or service account file)');
  }
}

main().catch(e=>{ console.error(e); process.exit(1); });
