import { expect, it } from 'vitest';
import { example, planSurvey, surveyPacket } from './survey';
import {
  initial,
  advance,
  faults,
  moment,
  timeline,
  restoreSurvey,
  readObservations,
  observedPosition,
  readReport,
} from './rehearsal';

const d = { ...example, surveyId: 'test' };
const p = planSurvey(d),
  packet = surveyPacket(d, 'p', 's');
const frames = timeline(p, d);

it('visits every modeled target once with deterministic timing and no invented transitions', () => {
  expect(frames.filter((f) => f.capture).map((f) => f.capture)).toEqual(
    packet.strips.flatMap((s) => s.captures.map((c) => c.id)),
  );
  const end = frames[frames.length - 1];
  expect(moment(frames, end.at)).toMatchObject({ count: p.shots, height: 0, stage: 'Complete' });
  expect(moment(frames, d.height / 2 + 12)).toMatchObject({ heading: 180, stage: 'Horizon' });
  for (const f of frames.filter((f) => f.stage === 'Reposition'))
    expect(moment(frames, f.at + 1).xy).toBeUndefined();
  expect(frames.every((f, i) => i === 0 || f.at > frames[i - 1].at)).toBe(true);
});
it('pauses and completes only when running', () => {
  const playing = advance(initial, 'play', 10);
  const paused = advance(playing, 'pause', 10);
  expect(advance(paused, 20, 10)).toEqual(paused);
  expect(advance(playing, 20, 10)).toEqual({ seconds: 10, status: 'complete' });
});
it.each(faults)('latches %s until explicit reset', (fault) => {
  const stopped = advance(advance(initial, 'play', 10), fault, 10);
  expect(stopped).toMatchObject({ status: 'stopped', reason: fault });
  expect(advance(stopped, 'play', 10)).toEqual(stopped);
  expect(advance(stopped, 1, 10)).toEqual(stopped);
  expect(advance(stopped, 'reset', 10)).toEqual(initial);
});
it('restores geometry, dropping earlier decisions and detecting changed targets', () => {
  expect(restoreSurvey(JSON.stringify({ ...packet, pilotReview: { decision: 'approved' } }))).toEqual(d);
  const bad = structuredClone(packet);
  bad.strips[0].captures[0].lonLat[0] += 0.01;
  expect(() => restoreSurvey(JSON.stringify(bad))).toThrow();
  expect(() => restoreSurvey(JSON.stringify({ ...packet, executable: true }))).toThrow();
});
const sample = {
  t: 2000,
  utcMs: 1800000000000,
  linked: true,
  generation: 1,
  values: { lon: example.boundary.coordinates[0][0][0], lat: example.boundary.coordinates[0][0][1] },
  ageMs: { lon: 0, lat: 0 },
};
const log = {
  schema: 'permasurvey.observations/1',
  surveyId: 'test',
  executable: false,
  source: 'dji-bench',
  samples: [sample],
};
it('keeps logs tied to a survey and rejects duplicate times, missing ages or mixed sources', () => {
  expect(readObservations(JSON.stringify(log), 'test')).toEqual([sample]);
  expect(() => readObservations(JSON.stringify(log), 'other')).toThrow();
  for (const obj of [
    { source: 'simulation' },
    { samples: [sample, sample] },
    { samples: [{ ...sample, ageMs: {} }] },
    { samples: [{ ...sample, linked: false }] },
  ])
    expect(() => readObservations(JSON.stringify({ ...log, ...obj }), 'test')).toThrow();
});
it('does not plot stale or lost observations', () => {
  expect(observedPosition(sample, p)).toEqual([0, 0]);
  expect(observedPosition({ ...sample, ageMs: { lon: 3001, lat: 0 } }, p)).toBeUndefined();
  expect(observedPosition({ ...sample, linked: false }, p)).toBeUndefined();
});
it('rejects mismatched coverage reports and highlights gaps over 5 m', () => {
  const targets = packet.strips.flatMap((s) =>
    s.captures.map((c) => ({ ...c, pitch: s.pitch, distanceM: 5 })),
  );
  targets[1].distanceM = 6;
  const body = { schema: 'permasurvey.coverage/1', surveyId: d.surveyId, imageCount: 20, targets };
  expect(readReport(JSON.stringify(body), d).gaps).toEqual([p.strips[0].points[1]]);
  expect(() => readReport(JSON.stringify(body), { ...d, bearing: 71 })).toThrow();
});

import { localCoverage } from './photoCheck';
it('counts nearby photo coordinates and does not fill missing targets', () => {
  const pt = p.strips[0].points[0];
  const nearby = p.projection.gps([pt[0] + 4.9, pt[1]]);
  expect(localCoverage(p, [nearby]).gaps).not.toContain(pt);
  expect(localCoverage(p, [p.projection.gps([pt[0] + 5.1, pt[1]])]).gaps).toContain(pt);
  expect(localCoverage(p, []).gaps.length).toBe(p.shots);
});
