export const CHANNELS = ['YouTube', 'App Store', 'Google Play', 'Internal Docs'];
export const METRICS = ['Activation', 'Onboarding Churn', 'Repeat Booking', 'Cancellation Rate'];
export const JOURNEY_STAGES = ['Discovery', 'Booking', 'Onboarding', 'Fulfillment', 'Post-Service'];
export const CATEGORIES = ['Salon', 'Cleaning', 'Appliance Repair', 'Plumbing', 'Painting'];

export const CHANNEL_COLORS = {
  YouTube: 'bg-red-50 text-red-700 border-red-200',
  'App Store': 'bg-blue-50 text-blue-700 border-blue-200',
  'Google Play': 'bg-green-50 text-green-700 border-green-200',
  'Internal Docs': 'bg-slate-100 text-slate-700 border-slate-200'
};

export const CHANNEL_DOT = {
  YouTube: '#ef4444',
  'App Store': '#3b82f6',
  'Google Play': '#22c55e',
  'Internal Docs': '#64748b'
};

export const METRIC_COLORS = {
  Activation: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  'Onboarding Churn': 'bg-amber-50 text-amber-700 border-amber-200',
  'Repeat Booking': 'bg-violet-50 text-violet-700 border-violet-200',
  'Cancellation Rate': 'bg-rose-50 text-rose-700 border-rose-200'
};

export const METRIC_DOT = {
  Activation: '#10b981',
  'Onboarding Churn': '#f59e0b',
  'Repeat Booking': '#8b5cf6',
  'Cancellation Rate': '#f43f5e'
};

export const CONFIDENCE_COLORS = {
  High: 'bg-emerald-100 text-emerald-800',
  Medium: 'bg-amber-100 text-amber-800',
  Low: 'bg-slate-100 text-slate-700'
};

export function parseDate(d) { return new Date(d); }

export function inLookback(dateStr, lookbackDays, refDate = '2026-04-10T00:00:00Z') {
  const dt = parseDate(dateStr);
  const now = refDate instanceof Date ? refDate : new Date(refDate); // reference "today" (defaults to demo snapshot date; pass snapshot.meta.generated_at for live data)
  if (isNaN(dt.getTime()) || isNaN(now.getTime())) return false;
  if (dt > now) return false;
  if (lookbackDays === 'all') return true;
  const days = Number(lookbackDays);
  if (!Number.isFinite(days) || days < 0) return false;
  const cutoff = new Date(now.getTime() - days * 24 * 60 * 60 * 1000);
  return dt >= cutoff;
}

export function daysFromPreset(preset) {
  switch (preset) {
    case '7d': return 7;
    case '14d': return 14;
    case '30d': return 30;
    case '8w': return 56;
    case '1y': return 365;
    case 'all': return 'all';
    default: return 30;
  }
}

export function normalizeChannel(ch) {
  const v = String(ch || '').trim();
  if (!v) return 'Internal Docs';
  const low = v.toLowerCase();
  if (low === 'youtube') return 'YouTube';
  if (low === 'app store' || low === 'appstore' || low === 'apple app store' || low === 'apple_app_store' || low === 'apple' || low === 'itunes' || low === 'ios') return 'App Store';
  if (low === 'google play' || low === 'google_play' || low === 'play store' || low === 'playstore') return 'Google Play';
  if (low === 'internal docs' || low === 'internal' || low === 'internal_docs' || low === 'company_doc') return 'Internal Docs';
  return v;
}

export function channelWeight(channel) {
  const c = normalizeChannel(channel);
  if (c === 'YouTube') return 1.1;
  if (c === 'App Store') return 1.2;
  if (c === 'Google Play') return 1.2;
  if (c === 'Internal Docs') return 1.3;
  return 1.0;
}

function stableOpportunityId(text) {
  let hash = 2166136261;
  for (const char of String(text || '')) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619);
  return `OPP-${(hash >>> 0).toString(36).toUpperCase()}`;
}

export function computeOpportunityMatrix(rawVoc, signals, lookbackDays, refDate = '2026-04-10T00:00:00Z') {
  const rawById = new Map((rawVoc || []).map(r => [r.voc_id || r.item_id, r]));
  const filtered = (signals || []).filter(s => {
    const raw = rawById.get(s.voc_id);
    const date = raw?.published_at || raw?.collected_at || s.processed_at;
    return inLookback(date, lookbackDays, refDate);
  });

  const groups = new Map();
  for (const s of filtered) {
    const key = s.recurring_problem || 'Unlabeled opportunity';
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(s);
  }

  const out = [];
  for (const [problem, items] of groups.entries()) {
    const rawItems = items.map(s => rawById.get(s.voc_id)).filter(Boolean);
    const channels = [...new Set(rawItems.map(r => normalizeChannel(r.source_channel || r.source)).filter(Boolean))];
    const channelCount = channels.length;
    const validItems = items.filter(s => {
      const severity = Number(s.severity_score);
      return Number.isFinite(severity) && severity >= 1 && severity <= 5;
    });
    const weightedEvidence = items.reduce((sum, s) => {
      const severity = Number(s.severity_score);
      const weight = Number(s.channel_weight);
      if (Number.isFinite(severity) && severity >= 1 && severity <= 5) {
        return sum + (Number.isFinite(s.evidence_weight) ? Number(s.evidence_weight) : severity * (Number.isFinite(weight) ? weight : 1));
      }
      return sum;
    }, 0);
    const avgSeverity = validItems.length
      ? validItems.reduce((sum, s) => sum + Number(s.severity_score), 0) / validItems.length
      : 0;
    // confidence by sample size + cross-source
    const confidence = (items.length >= 4 && channelCount >= 3) ? 'High' : (items.length >= 2 && channelCount >= 2) ? 'Medium' : 'Low';
    const confidenceMultiplier = confidence === 'High' ? 100 : confidence === 'Medium' ? 65 : 35;
    // Channel breadth bonus: 1 channel=10,2=30,3=45,4=60
    const channelBreadthBonus = channelCount === 0 ? 0 : channelCount === 1 ? 10 : channelCount === 2 ? 30 : channelCount === 3 ? 45 : 60;
    const priority = (weightedEvidence * 0.35) + (avgSeverity * 20 * 0.30) + (channelBreadthBonus * 0.20) + (confidenceMultiplier * 0.15);

    const metric = mode(items.map(s => s.target_metric || 'Activation'));
    const quotes = items
      .slice()
      .sort((a,b)=> (Number(b.severity_score||0)*Number(b.channel_weight||1)) - (Number(a.severity_score||0)*Number(a.channel_weight||1)))
      .slice(0,3)
      .map(s => {
        const r = rawById.get(s.voc_id);
        return {
          quote: s.extracted_quote || (r?.raw_text || '').slice(0,150),
          source: normalizeChannel(r?.source_channel || r?.source),
          url: r?.source_url,
          date: r?.published_at || r?.collected_at,
          raw_text: r?.raw_text
        };
      });

    const opportunityId = stableOpportunityId(problem);
    out.push({
      opp_id: opportunityId,
      opportunity_id: opportunityId,
      opportunity_title: toTitle(problem),
      recurring_problem_summary: problem,
      blocked_jtbd: mode(items.map(s => s.blocked_jtbd || 'JTBD not provided')),
      channels_present: channels,
      channel_count: channelCount,
      weighted_evidence_score: round1(weightedEvidence),
      avg_severity: round2(avgSeverity),
      target_business_metric: metric,
      estimated_metric_lift: estimateLift(metric, priority),
      testable_hypothesis: hypothesisFor(problem, metric),
      confidence_level: confidence,
      priority_rank_score: round2(priority),
      latest_evidence_date: latest(rawItems.map(r => r.published_at || r.collected_at)),
      sample_quotes: quotes,
      evidence_items: items.map(s => {
        const r = rawById.get(s.voc_id) || {};
        return {
          ...s,
          raw: {
            ...r,
            source_channel: normalizeChannel(r.source_channel || r.source),
            journey_stage: r.journey_stage || guessStage(r.raw_text),
            service_category: r.service_category || guessCategory(r.raw_text)
          }
        };
      }),
      mention_volume: items.length
    });
  }

  out.sort((a,b)=> b.priority_rank_score - a.priority_rank_score || b.weighted_evidence_score - a.weighted_evidence_score);
  out.forEach((o, idx) => { o.rank = idx + 1; });
  return out;
}

export function buildChannelJourneyBreakdown(rawVoc, signals, lookbackDays, refDate) {
  const matrixSignals = (signals || []).filter(s => {
    const raw = (rawVoc || []).find(r => (r.voc_id || r.item_id) === s.voc_id);
    const date = raw?.published_at || raw?.collected_at || s.processed_at;
    return inLookback(date, lookbackDays, refDate);
  });
  const rawById = new Map((rawVoc || []).map(r => [r.voc_id || r.item_id, r]));
  const rows = JOURNEY_STAGES.map(stage => {
    const base = { stage };
    for (const ch of CHANNELS) base[ch] = 0;
    return base;
  });
  const byStage = new Map(rows.map(r => [r.stage, r]));
  for (const s of matrixSignals) {
    const r = rawById.get(s.voc_id) || {};
    const stage = r.journey_stage || guessStage(r.raw_text);
    const channel = normalizeChannel(r.source_channel || r.source);
    const row = byStage.get(stage) || byStage.get('Discovery');
    if (row[channel] === undefined) row[channel] = 0;
    row[channel] += 1;
  }
  return rows;
}

export function buildCategoryBreakdown(rawVoc, signals, lookbackDays, refDate) {
  const rawById = new Map((rawVoc || []).map(r => [r.voc_id || r.item_id, r]));
  const filtered = (signals || []).filter(s => {
    const raw = rawById.get(s.voc_id);
    const date = raw?.published_at || raw?.collected_at || s.processed_at;
    return inLookback(date, lookbackDays, refDate);
  });
  const map = new Map();
  for (const c of CATEGORIES) map.set(c, { category: c, count: 0, avgSeverity: 0, weighted: 0 });
  for (const s of filtered) {
    const r = rawById.get(s.voc_id) || {};
    const cat = r.service_category || guessCategory(r.raw_text);
    if (!map.has(cat)) map.set(cat, { category: cat, count: 0, avgSeverity: 0, weighted: 0 });
    const row = map.get(cat);
    row.count += 1;
    row.avgSeverity += Number(s.severity_score || 0);
    row.weighted += Number(s.evidence_weight || 0);
  }
  return [...map.values()].map(r => ({ ...r, avgSeverity: r.count ? round2(r.avgSeverity / r.count) : 0, weighted: round1(r.weighted) }));
}

function mode(arr) {
  const m = new Map();
  for (const v of arr) m.set(v, (m.get(v)||0)+1);
  let best = null, n = -1;
  for (const [k,v] of m.entries()) { if (v>n) { best=k; n=v; } }
  return best || 'Activation';
}
function round1(n){ return Math.round(n*10)/10; }
function round2(n){ return Math.round(n*100)/100; }
function latest(dates){ return dates.filter(Boolean).sort().slice(-1)[0] || null; }
function toTitle(problem){
  return String(problem || '').replace(/\.$/, '').trim();
}
export function estimateLift(metric, priority){
  const base = metric === 'Activation' ? 'activation conversion' : metric === 'Onboarding Churn' ? 'onboarding completion' : metric === 'Repeat Booking' ? '30-day repeat booking' : 'same-day cancellation';
  const pct = priority >= 45 ? '8-15%' : priority >= 30 ? '4-8%' : '1-4%';
  const dir = metric === 'Cancellation Rate' ? 'Reduce' : 'Improve';
  return `${dir} ${base} by ${pct} (est.)`;
}
export function hypothesisFor(problem, metric){
  const p = String(problem||'').toLowerCase();
  if (p.includes('price') && p.includes('checkout')) return 'If we show all-inclusive final price (taxes/fees/add-ons) before payment and lock it at checkout, then onboarding completion will improve because users will trust the quoted amount.';
  if (p.includes('slot') || p.includes('no professional')) return 'If we only show slots with confirmed pro capacity and hold assignment at payment, then activation will improve because users will avoid failed first bookings.';
  if (p.includes('eta') || p.includes('delay')) return 'If we provide live ETA, proactive delay alerts, and one-tap reschedule, then same-day cancellations will drop because users regain time certainty.';
  if (p.includes('rebook')) return 'If we add a "Book same professional again" CTA on past orders and favorites, then 30-day repeat booking will increase because users can reuse trusted pros with low effort.';
  if (p.includes('warranty')) return 'If we surface a one-tap "Issue with service / Claim warranty" entry on the order with SLA tracking, then repeat booking will improve because users trust post-service recovery.';
  if (p.includes('inclusions') || p.includes('scope') || p.includes('included')) return 'If we show a clear "What\'s included / not included" checklist and price add-ons inline before booking, then onboarding churn will reduce because expectations match delivery.';
  if (p.includes('onboarding') || p.includes('otp')) return 'If we streamline login (OTP fallback/WhatsApp OTP) and defer non-essential permissions, then activation will improve because new users reach booking with less friction.';
  if (p.includes('cancel')) return 'If we show cancellation/reschedule policy and fees clearly before payment, then cancellation-related distrust and charge disputes will decrease.';
  if (p.includes('upsell')) return 'If we enforce a no-pressure recommendation policy with transparent pricing for add-ons, then repeat booking will improve because users feel safe during service.';
  if (p.includes('invoice') || p.includes('gst')) return 'If we add a visible "Download GST invoice" action on completed orders, then repeat booking/retention for high-intent users will improve by reducing post-service effort.';
  if (p.includes('profile') || p.includes('black box')) return 'If we show assigned-pro profile, rating, and past jobs before confirmation (with change option), then activation will improve because users feel in control.';
  if (p.includes('unprepared') || p.includes('part')) return 'If we add pre-visit issue checklist and parts confirmation with carry/arrive-prepared SLA, then repeat visit cancellations will drop because jobs resolve in one visit.';
  if (p.includes('subscription')) return 'If we show personalized UC Plus break-even savings based on past bookings, then subscription adoption and repeat booking will improve because value is concrete.';
  return `If we address "${problem}" with a targeted UX + ops fix and A/B test against control, then ${String(metric||'activation').toLowerCase()} will improve because the blocked JTBD is removed.`;
}

export function guessCategory(t=''){ t=String(t).toLowerCase(); if(/salon|hair|facial|wax|beaut|makeup/.test(t)) return 'Salon'; if(/clean|sofa|bathroom|kitchen|pest/.test(t)) return 'Cleaning'; if(/ac|appliance|electric|fan|geyser|repair|fridge|washing|microwave|ro/.test(t)) return 'Appliance Repair'; if(/plumb|leak|tap|pipe/.test(t)) return 'Plumbing'; if(/paint/.test(t)) return 'Painting'; return 'Cleaning'; }
export function guessStage(t=''){ t=String(t).toLowerCase(); if(/book|slot|checkout|payment|price|charge|cart/.test(t)) return 'Booking'; if(/onboard|login|otp|coupon|first time|signup/.test(t)) return 'Onboarding'; if(/late|no show|professional came|during|delay|tracking|arrive|reschedul/.test(t)) return 'Fulfillment'; if(/refund|warranty|again|repeat|support after|invoice|complain/.test(t)) return 'Post-Service'; return 'Discovery'; }

export function formatDate(d){
  if (!d) return '-';
  return new Date(d).toLocaleDateString('en-IN', { day:'2-digit', month:'short', year:'numeric' });
}
export function formatDateTime(d){
  if (!d) return '-';
  return new Date(d).toLocaleString('en-IN', { day:'2-digit', month:'short', year:'numeric', hour:'2-digit', minute:'2-digit' });
}
