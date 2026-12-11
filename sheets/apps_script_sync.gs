/**
 * VoC OST Engine - Google Apps Script helper
 * Install: Extensions -> Apps Script in UC_VoC_OST_Master. Paste this file.
 *
 * Functions:
 * - setupHeaders(): creates/repairs the 3 tab headers
 * - recomputeOpportunityMatrix(): recomputes priority_rank_score using the deterministic formula
 * - doPost(e): optional webhook endpoint for n8n (deploy as Web App) to append rows
 *
 * Formula:
 * Priority Score = (Weighted Evidence * 0.35) + (Avg Severity * 20 * 0.30) + (Channel Breadth Bonus * 0.20) + (Confidence Multiplier * 0.15)
 */

const TABS = {
  raw_voc: ['voc_id','source_channel','source_url','author_hash','published_at','ingested_at','raw_text','service_category','journey_stage'],
  ai_signals: ['signal_id','voc_id','recurring_problem','blocked_jtbd','severity_score','channel_weight','evidence_weight','target_metric','extracted_quote','processed_at'],
  opportunity_matrix: ['opp_id','opportunity_title','recurring_problem_summary','blocked_jtbd','channels_present','channel_count','weighted_evidence_score','avg_severity','target_business_metric','estimated_metric_lift','testable_hypothesis','confidence_level','priority_rank_score','latest_evidence_date','sample_quotes_json']
};

// Phase 3/4 normalized entities. JSON fields are serialized as JSON arrays.
const DISCOVERY_TABS = {
  outcomes: ['outcome_id','outcome_name','outcome_description','strategic_objective','north_star_metric_id','business_owner','baseline_value','target_value','metric_unit','measurement_period','improvement_direction','start_date','target_date','current_status','data_classification','created_at','updated_at'],
  metrics: ['metric_id','metric_name','metric_definition','metric_type','calculation_formula','numerator_definition','denominator_definition','metric_unit','measurement_frequency','aggregation_method','data_source','baseline_value','current_value','target_value','sample_size','last_measured_at','data_availability','data_classification','metric_owner'],
  opportunities: ['opportunity_id','parent_opportunity_id','outcome_id','opportunity_title','customer_problem','problem_statement','customer_segment','blocked_jtbd','journey_stage','service_category','geographic_scope','unique_evidence_count','signal_count','source_channel_count','severity_score','frequency_score','recency_score','confidence_score','strategic_alignment_score','estimated_reach','estimated_impact','priority_score','priority_rank','priority_tier','opportunity_status','validation_status','first_detected_at','last_detected_at','created_at','updated_at'],
  evidence_mapping: ['mapping_id','opportunity_id','evidence_id','signal_id','relationship_type','relevance_score','evidence_weight','extraction_confidence','supporting_quote','evidence_direction','contradiction_flag','source_channel','source_url','publication_date','evidence_classification','mapped_at'],
  solutions: ['solution_id','opportunity_id','solution_title','solution_description','solution_type','target_customer_segment','problem_addressed','proposed_mechanism','expected_customer_value','expected_business_value','expected_metric_movement','implementation_effort','technical_feasibility','operational_feasibility','strategic_alignment','implementation_cost_estimate','dependency_list','risk_level','confidence_score','solution_priority_score','solution_status','generation_method','supporting_evidence_ids','human_review_status','created_at','updated_at'],
  assumptions: ['assumption_id','solution_id','assumption_statement','assumption_category','assumption_criticality','evidence_strength','uncertainty_score','risk_score','validation_priority','validation_method','validation_status','supporting_evidence_ids','created_at','updated_at'],
  experiments: ['experiment_id','solution_id','opportunity_id','experiment_title','experiment_type','experiment_hypothesis','null_hypothesis','alternative_hypothesis','target_population','eligibility_criteria','primary_success_metric','secondary_metrics','guardrail_metrics','baseline_value','minimum_detectable_effect','expected_effect_size','significance_level','statistical_power','required_sample_size','allocation_ratio','estimated_duration','experiment_cost','experiment_design','stopping_rules','success_criteria','failure_criteria','experiment_status','approval_status','experiment_owner','planned_start_date','actual_start_date','actual_end_date','created_at','updated_at'],
  experiment_results: ['result_id','experiment_id','control_sample_size','treatment_sample_size','control_metric_value','treatment_metric_value','absolute_change','relative_change','effect_size','confidence_interval_lower','confidence_interval_upper','p_value','statistical_significance','practical_significance','guardrail_status','observed_side_effects','data_quality_status','result_interpretation','experiment_outcome','limitations','result_data_source','data_classification','measured_at'],
  product_decisions: ['decision_id','experiment_id','solution_id','opportunity_id','decision_type','decision_rationale','supporting_evidence_ids','supporting_result_ids','expected_followup','decision_owner','approval_status','decision_date','review_date','created_at'],
  continuous_learning: ['learning_id','opportunity_id','solution_id','experiment_id','learning_type','learning_statement','previous_assumption','updated_understanding','confidence_change','priority_change','supporting_evidence_ids','recommended_next_action','recorded_at'],
  discovery_audit_log: ['event_id','entity_type','entity_id','action_type','previous_value','updated_value','change_reason','actor_type','actor_id','workflow_run_id','model_version','prompt_version','event_timestamp']
};
const ALL_TABS = Object.assign({}, TABS, DISCOVERY_TABS);
const PRIMARY_KEYS = {raw_voc:'voc_id',ai_signals:'signal_id',opportunity_matrix:'opp_id',outcomes:'outcome_id',metrics:'metric_id',opportunities:'opportunity_id',evidence_mapping:'mapping_id',solutions:'solution_id',assumptions:'assumption_id',experiments:'experiment_id',experiment_results:'result_id',product_decisions:'decision_id',continuous_learning:'learning_id',discovery_audit_log:'event_id'};

function setupHeaders() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  Object.entries(ALL_TABS).forEach(([name, headers]) => {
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
    if (!ALL_TABS[tab]) return ContentService.createTextOutput(JSON.stringify({ ok:false, error:'Unknown tab' })).setMimeType(ContentService.MimeType.JSON);
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const sheet = ss.getSheetByName(tab) || ss.insertSheet(tab);
    // ensure headers
    if (sheet.getLastRow() === 0) {
      sheet.getRange(1,1,1,ALL_TABS[tab].length).setValues([ALL_TABS[tab]]).setFontWeight('bold');
    }
    const headers = sheet.getRange(1,1,1,sheet.getLastColumn()).getValues()[0];
    const key = PRIMARY_KEYS[tab];
    const keyIdx = headers.indexOf(key);
    const data = sheet.getDataRange().getValues();
    const existing = new Map();
    for (let i=1;i<data.length;i++) existing.set(String(data[i][keyIdx]), i+1);
    rows.forEach(row => {
      const values = headers.map(h => row[h] !== undefined ? row[h] : '');
      const k = String(row[key] || '');
      if (!k) throw new Error('Missing primary key ' + key + ' for ' + tab);
      if (existing.has(k)) sheet.getRange(existing.get(k), 1, 1, values.length).setValues([values]);
      else sheet.appendRow(values);
    });
    if (tab === 'opportunity_matrix') recomputeOpportunityMatrix();
    return ContentService.createTextOutput(JSON.stringify({ ok:true, tab, count: rows.length })).setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService.createTextOutput(JSON.stringify({ ok:false, error: String(err) })).setMimeType(ContentService.MimeType.JSON);
  }
}
