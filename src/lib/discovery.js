// Phase 3/4 client-side contract helpers. Values are deliberately nullable: no
// customer, financial, or experiment measurement is inferred from VoC evidence.
export const DISCOVERY_SCHEMA_VERSION = '2.0.0';

export const EXPERIMENT_TRANSITIONS = {
  Draft: ['Awaiting review', 'Cancelled', 'Archived'],
  'Awaiting review': ['Approved', 'Draft', 'Cancelled'],
  Approved: ['Scheduled', 'Cancelled', 'Archived'],
  Scheduled: ['Running', 'Paused', 'Cancelled'],
  Running: ['Paused', 'Completed', 'Cancelled', 'Inconclusive'],
  Paused: ['Running', 'Cancelled', 'Archived'],
  Completed: ['Archived'], Cancelled: ['Archived'], Inconclusive: ['Draft', 'Archived'], Archived: []
};

export const PRIORITY_FRAMEWORKS = ['Evidence-weighted', 'RICE', 'ICE', 'Value vs Effort', 'Weighted strategic', 'Cost of Delay', 'Confidence-adjusted impact'];

export function stableId(prefix, text) {
  let h = 2166136261;
  for (const c of String(text || '')) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return `${prefix}-${(h >>> 0).toString(36).toUpperCase()}`;
}

export function migrateSnapshot(snapshot) {
  const base = snapshot || {};
  const opportunities = (base.opportunities || base.opportunity_matrix || []).map((o) => ({
    ...o, opportunity_id: o.opportunity_id || o.opp_id || stableId('OPP', o.recurring_problem_summary || o.opportunity_title),
    parent_opportunity_id: o.parent_opportunity_id || null,
    opportunity_status: o.opportunity_status || 'Detected', validation_status: o.validation_status || 'Evidence gathering'
  }));
  return {
    ...base,
    meta: { ...(base.meta || {}), schema_version: base.meta?.schema_version || DISCOVERY_SCHEMA_VERSION },
    outcomes: base.outcomes || [], metrics: base.metrics || [], opportunities,
    evidence_mapping: base.evidence_mapping || [], solutions: base.solutions || [], assumptions: base.assumptions || [],
    experiments: base.experiments || [], experiment_results: base.experiment_results || [], product_decisions: base.product_decisions || [],
    continuous_learning: base.continuous_learning || [], discovery_audit_log: base.discovery_audit_log || []
  };
}

export function validateExperimentTransition(experiment, nextStatus, hasResult = false) {
  const current = experiment?.experiment_status || 'Draft';
  if (!(EXPERIMENT_TRANSITIONS[current] || []).includes(nextStatus)) return `Cannot transition from ${current} to ${nextStatus}.`;
  if (nextStatus === 'Running' && (!experiment.approval_status || experiment.approval_status !== 'Approved' || !experiment.actual_start_date)) return 'Running requires approval and an actual start date.';
  if (nextStatus === 'Completed' && !hasResult && !experiment.results_unavailable_reason) return 'Completed requires a result or documented reason results are unavailable.';
  return null;
}

export function assumptionPriority({ assumption_criticality, uncertainty_score, evidence_strength }) {
  const criticality = Number(assumption_criticality || 0), uncertainty = Number(uncertainty_score || 0), evidence = Number(evidence_strength || 0);
  if (![criticality, uncertainty, evidence].every(Number.isFinite)) return null;
  return Math.round(((criticality * uncertainty * (6 - Math.min(5, evidence))) / 25) * 100) / 100;
}

export function calculateImpact(input) {
  const n = (key) => input[key] === '' || input[key] == null ? null : Number(input[key]);
  const bookingVolume = n('bookingVolume'), improvement = n('metricImprovement'), adoption = n('adoptionRate');
  const revenuePerBooking = n('revenuePerBooking'), margin = n('contributionMargin'), implementation = n('implementationCost'), ongoing = n('ongoingCost'), horizon = n('timeHorizon');
  if ([bookingVolume, improvement, adoption].some(v => !Number.isFinite(v))) return { calculable: false, reason: 'Booking volume, adoption rate, and absolute metric improvement are required.' };
  const incrementalBookings = bookingVolume * adoption * improvement;
  const revenue = Number.isFinite(revenuePerBooking) ? incrementalBookings * revenuePerBooking : null;
  const contribution = Number.isFinite(revenue) && Number.isFinite(margin) ? revenue * margin : null;
  const investment = [implementation, ongoing].every(Number.isFinite) ? implementation + ongoing : null;
  const netBenefit = Number.isFinite(contribution) && Number.isFinite(investment) ? contribution - investment : null;
  return { calculable: true, incrementalBookings, revenue, contribution, investment, netBenefit,
    roi: Number.isFinite(netBenefit) && investment > 0 ? (netBenefit / investment) * 100 : null,
    paybackPeriods: Number.isFinite(contribution) && Number.isFinite(investment) && contribution > 0 && Number.isFinite(horizon) && horizon > 0 ? investment / (contribution / horizon) : null,
    label: 'Hypothetical scenario — not observed Urban Company performance' };
}

export function confidenceReasons(opportunity) {
  return [
    `${opportunity.mention_volume || opportunity.signal_count || 0} linked signals`,
    `${opportunity.channel_count || opportunity.source_channel_count || 0} independent source channels`,
    'Heuristic evidence confidence; not a calibrated probability.'
  ];
}
