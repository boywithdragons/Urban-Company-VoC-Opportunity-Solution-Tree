#!/usr/bin/env node
/**
 * VoC OST Engine - Apify ingestion + LLM enrichment + Google Sheets upsert
 *
 * Usage:
 *   node apify/scrape_and_enrich.mjs --config apify/input.example.json
 *   node apify/scrape_and_enrich.mjs --lookbackDays 14 --sources appstore,googleplay,youtube,internal_docs
 *
 * Env (or .env):
 *   APIFY_TOKEN=...
 *   APIFY_ACTOR_YOUTUBE=streamers/youtube-comments-scraper
 *   APIFY_ACTOR_GOOGLE_PLAY=compass/google-play-reviews-scraper
 *   APIFY_ACTOR_APP_STORE=apify/app-store-reviews-scraper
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
import gplay from 'google-play-scraper';

const args = parseArgs(process.argv.slice(2));
const configPath = args.config || 'apify/input.example.json';
const fileCfg = fs.existsSync(configPath) ? JSON.parse(fs.readFileSync(configPath, 'utf8')) : {};
const cfg = {
  lookbackDays: num(args.lookbackDays ?? fileCfg.lookbackDays ?? (fileCfg.lookback_unit === 'weeks' ? (fileCfg.lookback_value || 2) * 7 : (fileCfg.lookback_value || 14)), 14),
  sources: (args.sources ? String(args.sources).split(',') : (fileCfg.sources || ['youtube', 'appstore', 'googleplay', 'internal_docs'])).map(s => s.toLowerCase().trim()),
  product: args.target_product || fileCfg.product || 'Urban Company',
  googleSheetId: args.googleSheetId || process.env.GOOGLE_SHEET_ID || (fileCfg.googleSheetId !== 'YOUR_GOOGLE_SHEET_ID' ? fileCfg.googleSheetId : undefined),
  googleServiceAccountFile: process.env.GOOGLE_SERVICE_ACCOUNT_FILE || fileCfg.googleServiceAccountFile || './secrets/service-account.json',
  maxItemsPerSource: num(fileCfg.maxItemsPerSource || 500, 500),
  youtube: fileCfg.youtube || { queries: ['Urban Company review India', 'Urban Company app booking problem'], maxCommentsPerVideo: 50 },
  appstore: fileCfg.appstore || { googlePlayAppId: 'com.urbanclap.urbanclap', appleAppId: '1032480595', country: 'in' },
  llmProvider: (process.env.LLM_PROVIDER || fileCfg.llmProvider || 'openai').toLowerCase(),
  actorIds: {
      youtube: process.env.APIFY_ACTOR_YOUTUBE || process.env.APIFY_ACTOR_YT || fileCfg.actorIds?.youtube || 'streamers/youtube-comments-scraper',
    googlePlay: process.env.APIFY_ACTOR_GOOGLEPLAY || process.env.APIFY_ACTOR_GOOGLE_PLAY || fileCfg.actorIds?.googlePlay || fileCfg.actorIds?.googleplay || 'compass/google-play-reviews-scraper',
    appStore: process.env.APIFY_ACTOR_APP_STORE || fileCfg.actorIds?.appStore || 'apify/app-store-reviews-scraper',
  }
};
const lookbackLimit = new Date();
const cutoff = new Date(lookbackLimit.getTime() - cfg.lookbackDays * 24 * 60 * 60 * 1000);
console.log(`[voc-ost] product=${cfg.product} lookbackDays=${cfg.lookbackDays} cutoff=${cutoff.toISOString()} sources=${cfg.sources.join(',')}`);

const apify = process.env.APIFY_TOKEN ? new ApifyClient({ token: process.env.APIFY_TOKEN }) : null;

function parseArgs(argv) { const o = {}; for (let i = 0; i < argv.length; i++) { const a = argv[i]; if (a.startsWith('--')) { const k = a.slice(2); const v = argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[++i] : true; o[k] = v; } } return o; }
function num(v, fallback) { const n = Number(v); return Number.isFinite(n) && n > 0 ? n : fallback; }
function sha(s) { return crypto.createHash('sha1').update(String(s)).digest('hex').slice(0, 12); }
function iso(d) { const dt = new Date(d); return isNaN(dt) ? null : dt.toISOString(); }
function withinLookback(d) { const dt = new Date(d); return !isNaN(dt.getTime()) && dt >= cutoff && dt <= lookbackLimit; }
function normChannel(v) { const s = String(v || '').trim().toLowerCase(); if (s.includes('google') && s.includes('play')) return 'Google Play'; if (s.includes('app store') || s === 'appstore' || s === 'apple' || s === 'itunes' || s === 'ios') return 'App Store'; if (s.includes('youtube')) return 'YouTube'; if (s.includes('internal')) return 'Internal Docs'; return v || 'Internal Docs'; }
function guessCategory(t) { t = (t || '').toLowerCase(); if (/salon|hair|facial|wax|beaut|makeup/.test(t)) return 'Salon'; if (/clean|sofa|bathroom|kitchen|pest/.test(t)) return 'Cleaning'; if (/ac|appliance|electric|fan|geyser|repair|fridge|washing|microwave|ro\b/.test(t)) return 'Appliance Repair'; if (/plumb|leak|tap|pipe/.test(t)) return 'Plumbing'; if (/paint/.test(t)) return 'Painting'; return 'Cleaning'; }
function guessStage(t) { t = (t || '').toLowerCase(); if (/book|slot|checkout|payment|price|charge|cart/.test(t)) return 'Booking'; if (/onboard|login|otp|coupon|first time|signup/.test(t)) return 'Onboarding'; if (/late|no show|professional came|during|delay|tracking|arrive|reschedul/.test(t)) return 'Fulfillment'; if (/refund|warranty|again|repeat|support after|invoice|complain/.test(t)) return 'Post-Service'; return 'Discovery'; }
function cleanText(v) { return String(v || '').replace(/\s+/g, ' ').trim(); }

async function runActorAndGetItems(actorId, input) {
  if (!apify) throw new Error('APIFY_TOKEN missing');
  const run = await apify.actor(actorId).call(input);
  const dsId = run.defaultDatasetId || run.data?.defaultDatasetId;
  if (!dsId) return [];
  const { items } = await apify.dataset(dsId).listItems({ limit: 1000 });
  return items || [];
}


async function fetchYouTube() {
  const out = [];
  if (!apify) { console.warn('[youtube] APIFY_TOKEN missing; skipping YouTube actor.'); return out; }
  for (const q of (cfg.youtube.queries || [cfg.product])) {
    try {
      const items = await runActorAndGetItems(cfg.actorIds.youtube, {
        searchKeywords: q,
        maxComments: cfg.youtube.maxCommentsPerVideo || 30,
        maxVideos: 3,
        commentsSortBy: '1'
      });
      for (const it of items) {
        const published = iso(it.publishedAt || it.date || it.commentPublishedAt || it.updatedAt);
        if (!published || !withinLookback(published)) continue;
        const text = cleanText(it.comment || it.text || it.content || '');
        if (text.length < 20) continue;
        out.push({
          voc_id: `yt-${it.cid || it.id || sha((it.videoId || '') + text)}`,
          source_channel: 'YouTube',
          source_url: it.videoUrl || it.url || (it.videoId ? `https://www.youtube.com/watch?v=${it.videoId}` : ''),
          author_hash: `yt_${sha(it.author || it.authorChannelId || 'anon')}`,
          published_at: published,
          ingested_at: new Date().toISOString(),
          raw_text: text.slice(0, 2000),
          service_category: guessCategory(text),
          journey_stage: guessStage(text)
        });
      }
    } catch (e) { console.warn('youtube/apify failed', q, e.message); }
  }
  return dedupe(out).slice(0, cfg.maxItemsPerSource);
}

async function fetchAppStoreApple() {
  const out = [];
  const appId = cfg.appstore.appleAppId || '1032480595';
  // Try Apify actor first for consistency, then Apple RSS fallback.
  if (apify) {
    try {
      const items = await runActorAndGetItems(cfg.actorIds.appStore, {
        appIds: [String(appId)],
        country: (cfg.appstore.country || 'in'),
        maxItems: cfg.maxItemsPerSource,
        sort: 'recent'
      });
      for (const e of items) {
        const published = iso(e.updatedAt || e.date || e.reviewDate || e.updated);
        if (!published || !withinLookback(published)) continue;
        const text = cleanText(`${e.title || ''}. ${e.text || e.content || e.review || ''}`);
        if (text.length < 15) continue;
        out.push({
          voc_id: `as-${String(e.id || e.reviewId || sha(text + published)).replace(/[^a-zA-Z0-9]/g, '').slice(-20)}`,
          source_channel: 'App Store',
          source_url: e.url || e.reviewUrl || `https://apps.apple.com/in/app/id${appId}`,
          author_hash: `as_${sha(e.userName || e.author || 'anon')}`,
          published_at: published,
          ingested_at: new Date().toISOString(),
          raw_text: text.slice(0, 2000),
          service_category: guessCategory(text),
          journey_stage: guessStage(text)
        });
      }
      if (out.length) return dedupe(out).slice(0, cfg.maxItemsPerSource);
    } catch (e) { console.warn('[appstore] Apify actor failed, falling back to Apple RSS:', e.message); }
  }

  for (let page = 1; page <= 20; page++) {
    const url = `https://itunes.apple.com/in/rss/customerreviews/page=${page}/id=${appId}/sortby=mostrecent/json`;
    try {
      const res = await fetch(url); if (!res.ok) continue;
      const data = await res.json();
      let entries = data?.feed?.entry || []; if (!Array.isArray(entries)) entries = [entries];
      for (const e of entries) {
        if (!e['im:rating']?.label) continue;
        const published = iso(e.updated?.label); if (!published || !withinLookback(published)) continue;
        const text = cleanText(`${e.title?.label || ''}. ${e.content?.label || ''}`);
        if (text.length < 15) continue;
        out.push({
          voc_id: `as-${String(e.id?.label || sha(text + published)).replace(/[^a-zA-Z0-9]/g, '').slice(-20)}`,
          source_channel: 'App Store',
          source_url: e.author?.uri?.label || `https://apps.apple.com/in/app/id${appId}`,
          author_hash: `as_${sha(e.author?.name?.label || 'anon')}`,
          published_at: published,
          ingested_at: new Date().toISOString(),
          raw_text: text.slice(0, 2000),
          service_category: guessCategory(text),
          journey_stage: guessStage(text)
        });
      }
    } catch (e) { console.warn('appstore fetch failed', e.message); }
  }
  return dedupe(out).slice(0, cfg.maxItemsPerSource);
}

async function fetchGooglePlay() {
  const out = [];
  if (!cfg.appstore.googlePlayAppId) {
    console.warn('[googleplay] APIFY_TOKEN or googlePlayAppId missing; skipping.');
    return out;
  }
  if (!apify) {
    try {
      const result = await gplay.reviews({ appId: cfg.appstore.googlePlayAppId, lang: 'en', country: cfg.appstore.country || 'in', sort: gplay.sort.NEWEST, num: cfg.maxItemsPerSource });
      for (const it of result.data || []) {
        const published = iso(it.at || it.date || it.updatedAt);
        if (!published || !withinLookback(published)) continue;
        const text = cleanText(`${it.title || ''}. ${it.text || it.content || ''}`);
        if (text.length < 15) continue;
        out.push({
          voc_id: `gp-${it.id || sha(text + published)}`,
          source_channel: 'Google Play',
          source_url: it.url || `https://play.google.com/store/apps/details?id=${cfg.appstore.googlePlayAppId}`,
          author_hash: `gp_${sha(it.userName || it.userId || 'anon')}`,
          published_at: published,
          ingested_at: new Date().toISOString(),
          raw_text: text.slice(0, 2000),
          service_category: guessCategory(text),
          journey_stage: guessStage(text)
        });
      }
      return dedupe(out).slice(0, cfg.maxItemsPerSource);
    } catch (e) { console.warn('google play direct scrape failed', e.message); return out; }
  }

  try {
    const items = await runActorAndGetItems(cfg.actorIds.googlePlay, {
      appIds: [cfg.appstore.googlePlayAppId],
      country: cfg.appstore.country || 'in',
      sort: 'newest',
      maxItems: cfg.maxItemsPerSource
    });
    for (const it of items) {
      const published = iso(it.date || it.at || it.submittedAt || it.replyDate);
      if (!published || !withinLookback(published)) continue;
      const text = cleanText(`${it.title || ''}. ${it.text || it.content || it.reviewText || ''}`);
      if (text.length < 15) continue;
      out.push({
        voc_id: `gp-${it.reviewId || sha(text + published)}`,
        source_channel: 'Google Play',
        source_url: it.url || it.reviewUrl || `https://play.google.com/store/apps/details?id=${cfg.appstore.googlePlayAppId}`,
        author_hash: `gp_${sha(it.userName || it.userId || 'anon')}`,
        published_at: published,
        ingested_at: new Date().toISOString(),
        raw_text: text.slice(0, 2000),
        service_category: guessCategory(text),
        journey_stage: guessStage(text)
      });
    }
  } catch (e) { console.warn('google play/apify failed', e.message); }
  return dedupe(out).slice(0, cfg.maxItemsPerSource);
}

async function fetchInternalDocs() {
  const p = path.resolve('data/internal_docs.json');
  if (!fs.existsSync(p)) { console.warn('[internal_docs] no data/internal_docs.json found; skipping.'); return []; }
  const rows = JSON.parse(fs.readFileSync(p, 'utf8'));
  return rows.map((r, idx) => ({
    voc_id: r.voc_id || `int-${idx + 1}-${sha(r.raw_text || idx)}`,
    source_channel: normChannel(r.source_channel || 'Internal Docs'),
    source_url: r.source_url || 'internal://voc-export',
    author_hash: r.author_hash || 'internal',
    published_at: iso(r.published_at) || new Date().toISOString(),
    ingested_at: new Date().toISOString(),
    raw_text: String(r.raw_text || '').slice(0, 2000),
    service_category: r.service_category || guessCategory(r.raw_text),
    journey_stage: r.journey_stage || guessStage(r.raw_text)
  })).filter(r => withinLookback(r.published_at) && r.raw_text.length >= 15).slice(0, cfg.maxItemsPerSource);
}

function dedupe(items) { const seen = new Set(); return items.filter(i => { const k = i.voc_id || i.source_url + i.raw_text; if (seen.has(k)) return false; seen.add(k); return true; }); }
function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }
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
  type: 'object', properties: {
    is_relevant: { type: 'boolean' }, recurring_problem: { type: 'string' }, blocked_jtbd: { type: 'string' },
    severity_score: { type: 'integer', minimum: 1, maximum: 5 },
    target_metric: { type: 'string', enum: ['Activation', 'Onboarding Churn', 'Repeat Booking', 'Cancellation Rate'] },
    extracted_quote: { type: 'string' },
    service_category: { type: 'string', enum: ['Salon', 'Cleaning', 'Appliance Repair', 'Plumbing', 'Painting'] },
    journey_stage: { type: 'string', enum: ['Discovery', 'Booking', 'Onboarding', 'Fulfillment', 'Post-Service'] }
  }, required: ['is_relevant', 'recurring_problem', 'blocked_jtbd', 'severity_score', 'target_metric', 'extracted_quote', 'service_category', 'journey_stage']
};

async function extractSignal(record) {
  const user = `source_channel: ${record.source_channel}\nservice_category: ${record.service_category}\njourney_stage: ${record.journey_stage}\npublished_at: ${record.published_at}\nraw_text: ${record.raw_text}`;
  if (cfg.llmProvider === 'gemini') return extractGemini(user);
  return extractOpenAI(user);
}

async function extractOpenAI(user) {
  const key = process.env.OPENAI_API_KEY; if (!key) throw new Error('OPENAI_API_KEY missing');
  const res = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${key}` },
    body: JSON.stringify({
      model: process.env.OPENAI_MODEL || 'gpt-4o-mini', temperature: 0.1,
      response_format: { type: 'json_schema', json_schema: { name: 'ost_signal', strict: true, schema: SIGNAL_SCHEMA } },
      messages: [{ role: 'system', content: SYSTEM_PROMPT }, { role: 'user', content: user }]
    })
  });
  if (!res.ok) throw new Error(`OpenAI ${res.status}: ${await res.text()}`);
  const data = await res.json();
  return JSON.parse(data.choices[0].message.content);
}

function fallbackSignal(record) {
  const text = String(record.raw_text || '').toLowerCase();
  let recurringProblem = 'General service booking friction';
  let blockedJtbd = 'When I book a service, I want a reliable and transparent experience, so I can complete the job without avoidable friction.';
  let targetMetric = 'Activation';
  let severity = 3;
  if (/price|cost|fee|tax|charge|expensive/.test(text)) {
    recurringProblem = 'Final price is unclear before checkout'; targetMetric = 'Onboarding Churn'; severity = 4;
  } else if (/slot|availability|available|professional|partner|assigned/.test(text)) {
    recurringProblem = 'Service slot or professional availability is unreliable'; targetMetric = 'Activation'; severity = 4;
  } else if (/late|delay|eta|tracking|no show|arriv/.test(text)) {
    recurringProblem = 'Visit timing and arrival updates are unclear'; targetMetric = 'Cancellation Rate'; severity = 4;
  } else if (/cancel|refund|warranty|support|complaint/.test(text)) {
    recurringProblem = 'Post-service resolution and recovery are difficult'; targetMetric = 'Repeat Booking'; severity = 4;
  } else if (/login|otp|signup|onboarding/.test(text)) {
    recurringProblem = 'Account onboarding has avoidable friction'; targetMetric = 'Activation'; severity = 3;
  }
  const quote = String(record.raw_text || '').replace(/\s+/g, ' ').trim().slice(0, 150);
  return {
    is_relevant: true,
    recurring_problem: recurringProblem,
    blocked_jtbd: blockedJtbd,
    severity_score: severity,
    target_metric: targetMetric,
    extracted_quote: quote,
    service_category: record.service_category,
    journey_stage: record.journey_stage
  };
}

async function extractGemini(user) {
  const key = process.env.GEMINI_API_KEY; if (!key) throw new Error('GEMINI_API_KEY missing');
  const model = process.env.GEMINI_MODEL || 'gemini-2.0-flash';
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${key}`;
  const res = await fetch(url, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({
      systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
      contents: [{ role: 'user', parts: [{ text: user }] }],
      generationConfig: { temperature: 0.1, responseMimeType: 'application/json', responseSchema: SIGNAL_SCHEMA }
    })
  });
  if (!res.ok) throw new Error(`Gemini ${res.status}: ${await res.text()}`);
  const data = await res.json();
  const text = data.candidates?.[0]?.content?.parts?.[0]?.text || '{}';
  return JSON.parse(text);
}

async function getSheetsClient() {
  if (!cfg.googleSheetId || cfg.googleSheetId === 'YOUR_GOOGLE_SHEET_ID') throw new Error('GOOGLE_SHEET_ID missing or still set to placeholder');
  if (!fs.existsSync(cfg.googleServiceAccountFile)) throw new Error(`Service account file missing: ${cfg.googleServiceAccountFile}`);
  const auth = new google.auth.GoogleAuth({ keyFile: cfg.googleServiceAccountFile, scopes: ['https://www.googleapis.com/auth/spreadsheets'] });
  return google.sheets({ version: 'v4', auth: await auth.getClient() });
}

async function upsertRows(sheets, tab, keyCol, rows) {
  if (!rows.length) return;
  const headerRes = await sheets.spreadsheets.values.get({ spreadsheetId: cfg.googleSheetId, range: `${tab}!1:1` });
  let headers = headerRes.data.values?.[0];
  if (!headers || headers.length === 0) {
    headers = Object.keys(rows[0]);
    await sheets.spreadsheets.values.update({ spreadsheetId: cfg.googleSheetId, range: `${tab}!A1`, valueInputOption: 'RAW', requestBody: { values: [headers] } });
  }
  const keyIdx = headers.indexOf(keyCol);
  const dataRes = await sheets.spreadsheets.values.get({ spreadsheetId: cfg.googleSheetId, range: `${tab}!A2:ZZ` }).catch(() => ({ data: { values: [] } }));
  const existing = dataRes.data.values || [];
  const rowIndexByKey = new Map();
  existing.forEach((r, i) => { const k = keyIdx >= 0 ? r[keyIdx] : undefined; if (k) rowIndexByKey.set(String(k), i + 2); });

  const appends = [];
  for (const row of rows) {
    const values = headers.map(h => {
      const v = row[h] ?? '';
      return (typeof v === 'object' && v !== null) ? JSON.stringify(v) : v;
    });
    const k = String(row[keyCol] ?? '');
    const existingRowNum = rowIndexByKey.get(k);
    if (existingRowNum && existingRowNum > 0) {
      await sheets.spreadsheets.values.update({ spreadsheetId: cfg.googleSheetId, range: `${tab}!A${existingRowNum}`, valueInputOption: 'RAW', requestBody: { values: [values] } });
    } else if (!rowIndexByKey.has(k)) {
      appends.push(values);
      rowIndexByKey.set(k, -1);
    }
  }
  if (appends.length) {
    await sheets.spreadsheets.values.append({ spreadsheetId: cfg.googleSheetId, range: `${tab}!A1`, valueInputOption: 'RAW', insertDataOption: 'INSERT_ROWS', requestBody: { values: appends } });
  }
  console.log(`[sheets] ${tab}: upserted ${rows.length} rows (${appends.length} appended)`);
}

function mode(arr) { const m = new Map(); for (const v of arr) m.set(v, (m.get(v) || 0) + 1); let b = null, n = -1; for (const [k, v] of m.entries()) if (v > n) { b = k; n = v; } return b || arr[0] || 'Activation'; }
function estimateLift(metric, p) { const dir = metric === 'Cancellation Rate' ? 'Reduce' : 'Improve'; const base = metric === 'Activation' ? 'activation conversion' : metric === 'Onboarding Churn' ? 'onboarding completion' : metric === 'Repeat Booking' ? '30-day repeat booking' : 'same-day cancellation'; const pct = p >= 45 ? '8-15%' : p >= 30 ? '4-8%' : '1-4%'; return `${dir} ${base} by ${pct} (est.)`; }
function hypothesisFor(problem, metric) { return `If we address "${problem}" with a focused product+ops experiment and measure against control, then ${String(metric || '').toLowerCase()} will improve because the blocked JTBD is removed.`; }

function buildMatrix(raw, signals) {
  const rawById = new Map(raw.map(r => [r.voc_id, r]));
  const groups = new Map();
  for (const s of signals) {
    if (!s.is_relevant || s.recurring_problem === 'Not Relevant') continue;
    if (!groups.has(s.recurring_problem)) groups.set(s.recurring_problem, []);
    groups.get(s.recurring_problem).push(s);
  }
  const out = [];
  for (const [problem, items] of groups.entries()) {
    const raws = items.map(s => rawById.get(s.voc_id)).filter(Boolean);
    const channels = [...new Set(raws.map(r => normChannel(r.source_channel)))];
    const weighted = items.reduce((sum, s) => sum + Number(s.evidence_weight || 0), 0);
    const avgSev = items.reduce((sum, s) => sum + Number(s.severity_score || 0), 0) / Math.max(1, items.length);
    const confidence = (items.length >= 4 && channels.length >= 3) ? 'High' : (items.length >= 2 && channels.length >= 2) ? 'Medium' : 'Low';
    const confMult = confidence === 'High' ? 100 : confidence === 'Medium' ? 65 : 35;
    const breadth = channels.length === 0 ? 0 : channels.length === 1 ? 10 : channels.length === 2 ? 30 : channels.length === 3 ? 45 : 60;
    const priority = (weighted * 0.35) + (avgSev * 20 * 0.30) + (breadth * 0.20) + (confMult * 0.15);
    const metric = mode(items.map(s => s.target_metric));
    out.push({
      opp_id: `OPP-${sha(problem).slice(0, 6).toUpperCase()}`,
      opportunity_title: problem,
      recurring_problem_summary: problem,
      blocked_jtbd: mode(items.map(s => s.blocked_jtbd)),
      channels_present: channels.join(', '),
      channel_count: channels.length,
      weighted_evidence_score: +weighted.toFixed(2),
      avg_severity: +avgSev.toFixed(2),
      target_business_metric: metric,
      estimated_metric_lift: estimateLift(metric, priority),
      testable_hypothesis: hypothesisFor(problem, metric),
      confidence_level: confidence,
      priority_rank_score: +priority.toFixed(2),
      latest_evidence_date: raws.map(r => r.published_at).sort().slice(-1)[0] || '',
      sample_quotes_json: JSON.stringify(items.slice(0, 3).map(s => ({ quote: s.extracted_quote, source: normChannel(rawById.get(s.voc_id)?.source_channel), url: rawById.get(s.voc_id)?.source_url })))
    });
  }
  out.sort((a, b) => b.priority_rank_score - a.priority_rank_score);
  out.forEach((o, i) => { o.rank = i + 1; });
  return out;
}

async function main() {
  const collected = [];
  const sourceStatus = {};
  if (cfg.sources.includes('youtube')) {
    const rows = await fetchYouTube(); sourceStatus.YouTube = { requested: true, rows: rows.length }; collected.push(...rows);
  }
  if (cfg.sources.includes('appstore') || cfg.sources.includes('apple')) {
    const rows = await fetchAppStoreApple(); sourceStatus['App Store'] = { requested: true, rows: rows.length }; collected.push(...rows);
  }
  if (cfg.sources.includes('googleplay') || cfg.sources.includes('playstore')) {
    const rows = await fetchGooglePlay(); sourceStatus['Google Play'] = { requested: true, rows: rows.length }; collected.push(...rows);
  }
  if (cfg.sources.includes('internal_docs') || cfg.sources.includes('internal')) {
    const rows = await fetchInternalDocs(); sourceStatus['Internal Docs'] = { requested: true, rows: rows.length }; collected.push(...rows);
  }
  const raw = dedupe(collected);
  console.log(`[collect] ${raw.length} records after dedupe`);

  const signals = [];
  for (const r of raw) {
    try {
      const s = await extractSignal(r);
      const severity = Math.max(1, Math.min(5, Number(s.severity_score || 1)));
      const channel = normChannel(r.source_channel);
      const cw = channel === 'YouTube' ? 1.1 : (channel === 'App Store' || channel === 'Google Play') ? 1.2 : 1.3;
      signals.push({
        signal_id: `sig-${r.voc_id}`,
        voc_id: r.voc_id,
        recurring_problem: s.recurring_problem || 'Not Relevant',
        blocked_jtbd: s.blocked_jtbd || '',
        severity_score: severity,
        channel_weight: cw,
        evidence_weight: +(severity * cw).toFixed(2),
        target_metric: s.target_metric || 'Activation',
        extracted_quote: String(s.extracted_quote || '').slice(0, 150),
        is_relevant: !!s.is_relevant,
        service_category: s.service_category || r.service_category,
        journey_stage: s.journey_stage || r.journey_stage,
        processed_at: new Date().toISOString()
      });
      // enrich raw with LLM-classified category/stage when missing/generic
      r.service_category = s.service_category || r.service_category;
      r.journey_stage = s.journey_stage || r.journey_stage;
      r.source_channel = channel;
    } catch (e) {
      console.warn('LLM extract failed; using deterministic fallback', r.voc_id, e.message);
      const s = fallbackSignal(r);
      const severity = Math.max(1, Math.min(5, Number(s.severity_score || 3)));
      const channel = normChannel(r.source_channel);
      const cw = channel === 'YouTube' ? 1.1 : (channel === 'App Store' || channel === 'Google Play') ? 1.2 : 1.3;
      signals.push({
        signal_id: `sig-${r.voc_id}`,
        voc_id: r.voc_id,
        recurring_problem: s.recurring_problem,
        blocked_jtbd: s.blocked_jtbd,
        severity_score: severity,
        channel_weight: cw,
        evidence_weight: +(severity * cw).toFixed(2),
        target_metric: s.target_metric,
        extracted_quote: s.extracted_quote,
        is_relevant: true,
        service_category: s.service_category || r.service_category,
        journey_stage: s.journey_stage || r.journey_stage,
        processed_at: new Date().toISOString()
      });
      r.service_category = s.service_category || r.service_category;
      r.journey_stage = s.journey_stage || r.journey_stage;
      r.source_channel = channel;
    }
    await sleep(250);
  }
  console.log(`[llm] ${signals.length} signals`);

  const matrix = buildMatrix(raw, signals);
  console.log(`[matrix] ${matrix.length} opportunities`);

  const snapshot = { meta: { product: cfg.product, generated_at: new Date().toISOString(), lookback_window_days: cfg.lookbackDays, sources: cfg.sources, scoring_formula: 'Priority Score = (Weighted Evidence * 0.35) + (Avg Severity * 20 * 0.30) + (Channel Breadth Bonus * 0.20) + (Confidence Multiplier * 0.15)' }, raw_voc: raw, ai_signals: signals, opportunity_matrix: matrix };
  fs.mkdirSync('public/data', { recursive: true });
  fs.mkdirSync('src/data', { recursive: true });
  fs.writeFileSync('public/data/ost_snapshot.json', JSON.stringify(snapshot, null, 2));
  fs.writeFileSync('src/data/ost_snapshot.json', JSON.stringify(snapshot, null, 2));
  fs.writeFileSync('public/source_status.json', JSON.stringify({ generated_at: snapshot.meta.generated_at, lookbackDays: cfg.lookbackDays, sources: sourceStatus }, null, 2));
  console.log('[snapshot] wrote public/data/ost_snapshot.json and src/data/ost_snapshot.json');

  const sheetStatus = { configured: !!cfg.googleSheetId && fs.existsSync(cfg.googleServiceAccountFile), googleSheetId: cfg.googleSheetId ? 'configured' : 'missing', tabs: {} };
  if (!cfg.googleSheetId) {
    sheetStatus.error = 'GOOGLE_SHEET_ID is missing';
    fs.writeFileSync('sheet_status.json', JSON.stringify(sheetStatus, null, 2));
    fs.mkdirSync('public', { recursive: true });
    fs.writeFileSync('public/sheet_status.json', JSON.stringify(sheetStatus, null, 2));
    console.warn('[sheets] skipped: GOOGLE_SHEET_ID is missing');
  } else if (!fs.existsSync(cfg.googleServiceAccountFile)) {
    sheetStatus.error = `service account file missing: ${cfg.googleServiceAccountFile}`;
    fs.writeFileSync('sheet_status.json', JSON.stringify(sheetStatus, null, 2));
    fs.mkdirSync('public', { recursive: true });
    fs.writeFileSync('public/sheet_status.json', JSON.stringify(sheetStatus, null, 2));
    console.warn(`[sheets] skipped: service account file missing: ${cfg.googleServiceAccountFile}`);
  } else {
    try {
      const serviceAccount = JSON.parse(fs.readFileSync(cfg.googleServiceAccountFile, 'utf8'));
      console.log(`[sheets] using service account ${serviceAccount.client_email || 'unknown email'}`);
      const sheets = await getSheetsClient();
      const tabs = [
        ['raw_voc', 'voc_id', raw],
        ['ai_signals', 'signal_id', signals],
        ['opportunity_matrix', 'opp_id', matrix]
      ];
      let failures = 0;
      for (const [tab, keyCol, rows] of tabs) {
        try {
          await upsertRows(sheets, tab, keyCol, rows);
          sheetStatus.tabs[tab] = { loaded: true, rows: rows.length };
        } catch (e) {
          failures += 1;
          sheetStatus.tabs[tab] = { loaded: false, rows: rows.length, status: e.status || e.code || 'unknown', message: e.message || String(e) };
          console.error(`[sheets] FAILED ${tab}: status=${e.status || e.code || 'unknown'} message=${e.message || e}`);
        }
      }
      if (failures) {
        console.error(`[sheets] completed with ${failures}/3 tab failure(s); snapshot remains valid`);
      } else {
        console.log('[sheets] done: 3/3 tabs loaded');
      }
      fs.writeFileSync('sheet_status.json', JSON.stringify(sheetStatus, null, 2));
      fs.writeFileSync('public/sheet_status.json', JSON.stringify(sheetStatus, null, 2));
    } catch (e) {
      sheetStatus.error = `${e.status || e.code || 'unknown'}: ${e.message || e}`;
      fs.writeFileSync('sheet_status.json', JSON.stringify(sheetStatus, null, 2));
      fs.mkdirSync('public', { recursive: true });
      fs.writeFileSync('public/sheet_status.json', JSON.stringify(sheetStatus, null, 2));
      console.error(`[sheets] FAILED setup: status=${e.status || e.code || 'unknown'} message=${e.message || e}`);
    }
  }
}

main().catch(e => { console.error(e); process.exit(1); });
