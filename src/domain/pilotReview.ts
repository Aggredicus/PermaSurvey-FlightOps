import { heightWindow, planSurvey } from './survey';
import type { SurveyDraft } from './survey';

export const directions = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'] as const;
export type Observation = 'unseen' | 'reviewed' | 'uncertain' | 'hazard';
export const checks = {
  ground: 'I checked site permissions, airspace, weather, people, battery reserve and visual line of sight.',
  paths: 'I independently checked terrain, trees, wires, turns, ascent and landing areas along all routes.',
  bounds:
    'The terrain extremes, obstacle heights, margin and ceiling cover the survey and return corridors, including uncertainty.',
  home: 'I verified the Home Point, GNSS, link-loss behavior, return setting and alternate landing plan in the field.',
  capture: 'I reviewed coverage, camera timing warnings and transitions between the strips.',
};
export interface PilotReview {
  rth: number | null;
  pilot: string;
  notes: string;
  confirmations: Partial<Record<keyof typeof checks, boolean>>;
  sectors: Partial<Record<(typeof directions)[number], Observation>>;
}
export const emptyReview: PilotReview = { rth: null, pilot: '', notes: '', confirmations: {}, sectors: {} };

// A constant launch-relative height can yield a range of heights above ground.
export function aboveLaunch(highGroundAGL: number, rise: number) {
  return Number.isFinite(rise) && Number.isFinite(highGroundAGL) ? highGroundAGL + rise : NaN;
}
export function reviewIssues(d: SurveyDraft, review: PilotReview): string[] {
  const issues: string[] = [];
  if (!d.surveyId) issues.push('Replace the example with your own boundary.');
  try {
    planSurvey(d);
  } catch {
    return [...issues, 'Correct the survey settings.'];
  }
  const limits = heightWindow(d);
  if (!limits) issues.push('Enter an obstacle height and a local ceiling under terrain review.');
  else if (!limits.possible || d.height < limits.lower || d.height > limits.upper)
    issues.push('Survey height conflicts with the clearance margin or ceiling.');
  if (review.rth === null || !Number.isFinite(review.rth) || review.rth <= 0)
    issues.push('Record the separate return height from DJI Fly.');
  else if (limits && (review.rth < limits.lower || review.rth > limits.upper))
    issues.push('Return height conflicts with the modeled limits.');
  if (!Object.keys(checks).every((key) => review.confirmations[key as keyof typeof checks] === true))
    issues.push('Complete the independent field checks.');
  if (directions.some((k) => review.sectors[k] === 'hazard' || review.sectors[k] === 'uncertain'))
    issues.push('Hold the survey. Resolve the hazard or uncertainty and reassess.');
  else if (!directions.every((k) => review.sectors[k] === 'reviewed'))
    issues.push('Complete all eight observations.');
  if (!review.pilot.trim()) issues.push('Enter the reviewing pilot’s name or initials.');
  return issues;
}
export function recordDecision(d: SurveyDraft, review: PilotReview, decision: 'approved' | 'hold') {
  const issues = reviewIssues(d, review);
  if (decision === 'approved' && issues.length) throw new Error(issues.join(' '));
  return {
    decision,
    recordedAt: new Date().toISOString(),
    review,
    issues,
    scope: 'Human review of capture plan only',
    aircraftAuthority: false,
    aboveLaunchM: d.height,
    estimatedAGLRangeM: [d.height - d.rise, d.height + d.drop],
    estimatedMinimumObstacleClearanceM: d.obstacle === null ? null : d.height - d.rise - d.obstacle,
  };
}
