/**
 * VoC OST Engine - Google Apps Script helper
 * Install: Extensions -> Apps Script in UC_VoC_OST_Master. Paste this file.
 *
 * Functions:
 * - setupHeaders(): creates/repairs the 3 tab headers
 * - recomputeOpportunityMatrix(): recomputes priority_rank_score using the deterministic formula
 * - doPost(e): optional webhook endpoint for external integrations (deploy as Web App) to append rows
 *
 * Formula:
 * Priority Score = (Weighted Evidence * 0.35) + (Avg Severity * 20 * 0.30) + (Channel Breadth Bonus * 0.20) + (Confidence Multiplier * 0.15)
 */

const TABS = {
  raw_voc: ['voc_id','source_channel','source_url','author_hash','published_at','ingested_at','raw_text','service_category','journey_stage'],
  ai_signals: ['signal_id','voc_id','recurring_problem','blocked_jtbd','severity_score','channel_weight','evidence_weight','target_metric','extracted_quote','processed_at'],
  opportunity_matrix: ['opp_id','opportunity_title','recurring_problem_summary','blocked_jtbd','channels_present','channel_count','weighted_evidence_score','avg_severity','target_business_metric','estimated_metric_lift','testable_hypothesis','confidence_level','priority_rank_score','latest_evidence_date','sample_quotes_json']
};

function setupHeaders() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  Object.entries(TABS).forEach(([name, headers]) => {
    let sheet = ss.getSheetByName(name);
    if (!sheet) sheet = ss.insertSheet(name);
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]).setFontWeight('bold');
    sheet.setFrozenRows(1);
  });
}

function recomputeOpportunityMatrix() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName('opportunity_matrix');
  if (!sheet) throw new Error('opportunity_matrix tab not found');
  const values = sheet.getDataRange().getValues();
  if (values.length < 2) return;
  const headers = values[0];
  const idx = (name) => headers.indexOf(name);
  const iWeighted = idx('weighted_evidence_score');
  const iSev = idx('avg_severity');
  const iChan = idx('channel_count');
  const iConf = idx('confidence_level');
  const iScore = idx('priority_rank_score');
  for (let r = 1; r < values.length; r++) {
    const weighted = Number(values[r][iWeighted] || 0);
    const avgSev = Number(values[r][iSev] || 0);
    const chan = Number(values[r][iChan] || 0);
    const conf = String(values[r][iConf] || 'Low');
    const breadth = chan === 1 ? 10 : chan === 2 ? 30 : chan === 3 ? 45 : 60;
    const confMult = conf === 'High' ? 100 : conf === 'Medium' ? 65 : 35;
    const score = (weighted * 0.35) + (avgSev * 20 * 0.30) + (breadth * 0.20) + (confMult * 0.15);
    sheet.getRange(r + 1, iScore + 1).setValue(Number(score.toFixed(2)));
  }
}

function doPost(e) {
  try {
    const body = JSON.parse(e.postData.contents || '{}');
    const tab = body.tab;
    const rows = body.rows || [];
    if (!TABS[tab]) return ContentService.createTextOutput(JSON.stringify({ ok:false, error:'Unknown tab' })).setMimeType(ContentService.MimeType.JSON);
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const sheet = ss.getSheetByName(tab) || ss.insertSheet(tab);
    // ensure headers
    if (sheet.getLastRow() === 0) {
      sheet.getRange(1,1,1,TABS[tab].length).setValues([TABS[tab]]).setFontWeight('bold');
    }
    const headers = sheet.getRange(1,1,1,sheet.getLastColumn()).getValues()[0];
    const key = tab === 'raw_voc' ? 'voc_id' : tab === 'ai_signals' ? 'signal_id' : 'opp_id';
    const keyIdx = headers.indexOf(key);
    const data = sheet.getDataRange().getValues();
    const existing = new Map();
    for (let i=1;i<data.length;i++) existing.set(String(data[i][keyIdx]), i+1);
    rows.forEach(row => {
      const values = headers.map(h => row[h] !== undefined ? row[h] : '');
      const k = String(row[key] || '');
      if (existing.has(k)) sheet.getRange(existing.get(k), 1, 1, values.length).setValues([values]);
      else sheet.appendRow(values);
    });
    if (tab === 'opportunity_matrix') recomputeOpportunityMatrix();
    return ContentService.createTextOutput(JSON.stringify({ ok:true, tab, count: rows.length })).setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService.createTextOutput(JSON.stringify({ ok:false, error: String(err) })).setMimeType(ContentService.MimeType.JSON);
  }
}
