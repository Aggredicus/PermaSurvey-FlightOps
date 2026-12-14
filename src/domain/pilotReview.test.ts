import { describe, it, expect } from 'vitest';
import { example, planSurvey } from './survey';
import { aboveLaunch, checks, directions, emptyReview, recordDecision, reviewIssues } from './pilotReview';
import type { PilotReview } from './pilotReview';

const area = { ...example, surveyId: 'fixture', height: 38, rise: 5, drop: 4, obstacle: 18, ceiling: 60 };
const complete: PilotReview = {
  ...emptyReview,
  rth: 40,
  pilot: 'Test pilot',
  confirmations: Object.fromEntries(Object.keys(checks).map((k) => [k, true])),
  sectors: Object.fromEntries(directions.map((k) => [k, 'reviewed'])),
};

describe('human capture plan review', () => {
  it('translates the 33 m option to a launch-relative height and checks extremes', () => {
    expect(aboveLaunch(33, 5)).toBe(38);
    expect(planSurvey(area)).toMatchObject({ minAGL: 33, maxAGL: 42 });
    expect(reviewIssues(area, complete)).toEqual([]);
    expect(recordDecision(area, complete, 'approved')).toMatchObject({
      aircraftAuthority: false,
      estimatedMinimumObstacleClearanceM: 15,
    });
  });
  it('blocks unknown terrain inputs, sample sites and malformed settings', () => {
    for (const patch of [
      { obstacle: null },
      { ceiling: null },
      { surveyId: undefined },
      { height: NaN },
      { height: 121 },
      { rise: NaN },
      { margin: 0 },
      { drop: 30 },
      { obstacle: 19 },
    ]) {
      expect(() => recordDecision({ ...area, ...patch }, complete, 'approved')).toThrow();
    }
  });
  it('checks return height independently of mapping height', () => {
    for (const rth of [null, NaN, 37, 57])
      expect(reviewIssues(area, { ...complete, rth }).length).toBeGreaterThan(0);
  });
  it('prevents approval on missing checks, hazards or uncertainty, while preserving holds', () => {
    for (const patch of [
      { pilot: ' ' },
      { confirmations: {} },
      { sectors: {} },
      ...(['uncertain', 'hazard', 'unseen'] as const).map((N) => ({ sectors: { ...complete.sectors, N } })),
    ]) {
      const draft = { ...complete, ...patch };
      expect(() => recordDecision(area, draft, 'approved')).toThrow();
      expect(recordDecision(area, draft, 'hold').issues.length).toBeGreaterThan(0);
    }
  });
});
