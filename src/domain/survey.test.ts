import { describe, expect, it } from 'vitest';
import { distance, example, frame, parseBoundary, planSurvey, surveyPacket } from './survey';
import type { XY } from './survey';

const origin = frame([-140, 43]);
const u: XY[] = [
  [0, 0],
  [200, 0],
  [200, 200],
  [160, 200],
  [160, 50],
  [40, 50],
  [40, 200],
  [0, 200],
  [0, 0],
];
const raw = JSON.stringify({ type: 'Polygon', coordinates: [u.map(origin.gps)] });
const boundary = parseBoundary(raw);

describe('survey planner', () => {
  it('preserves lon/lat through local coordinates and a FeatureCollection', () => {
    expect(
      parseBoundary(
        JSON.stringify({
          type: 'FeatureCollection',
          features: [{ type: 'Feature', geometry: boundary, properties: {} }],
        }),
      ),
    ).toEqual(boundary);
    expect(distance(origin.local(origin.gps([11, 20])), [11, 20])).toBeLessThan(1e-6);
  });
  it('rejects open, crossed, duplicate, oversized, and out-of-range rings', () => {
    for (const ring of [
      u.slice(1),
      [u[0], u[2], u[1], u[7], u[0]],
      [u[0], ...u],
      [
        [0, 0],
        [8000, 0],
        [0, 20],
        [0, 0],
      ] as XY[],
    ]) {
      expect(() =>
        parseBoundary(JSON.stringify({ type: 'Polygon', coordinates: [ring.map(origin.gps)] })),
      ).toThrow();
    }
    expect(() => parseBoundary(raw.replace('43', '143'))).toThrow();
  });
  it('never discards holes or a CRS override', () => {
    expect(() =>
      parseBoundary(
        JSON.stringify({ ...boundary, coordinates: [...boundary.coordinates, ...boundary.coordinates] }),
      ),
    ).toThrow();
    expect(() => parseBoundary(JSON.stringify({ ...boundary, crs: 'EPSG:3857' }))).toThrow();
  });
  it('splits concave strips and caps front spacing in both directions', () => {
    const p = planSurvey({ ...example, boundary });
    expect(p.area).toBeCloseTo(22000, 2);
    for (const s of p.strips) {
      const a = s.points[0],
        b = s.points[s.points.length - 1];
      if (s.pass === 'map' && a[1] > 50)
        expect(Math.max(a[0], b[0]) <= 40 || Math.min(a[0], b[0]) >= 160).toBe(true);
      expect(distance(a, s.points[1])).toBeLessThanOrEqual(p.step + 1e-6);
    }
  });
  it('only previews geometry and keeps capture IDs unique', () => {
    const packet = surveyPacket(example, 'test', 'site');
    expect(packet.executable).toBe(false);
    const ids = packet.strips.flatMap((s) => s.captures.map((c) => c.id));
    expect(new Set(ids).size).toBe(packet.estimates.shots);
    expect(packet.strips.some((s) => s.pitch === -65)).toBe(true);
    expect(planSurvey({ ...example, cross: false }).shots).toBeLessThan(ids.length);
  });
  it('uses the smallest footprint and flags clearance and ceiling conflicts', () => {
    const p = planSurvey({ ...example, rise: 20, drop: 10, obstacle: 22, ceiling: 50 });
    expect(p.spacing).toBeLessThan(planSurvey(example).spacing);
    expect(p.warnings.join(' ')).toMatch(/clearance.*exceeds/);
    expect(() => planSurvey({ ...example, rise: 45 })).toThrow();
    expect(() => planSurvey({ ...example, side: NaN })).toThrow();
  });
});

import { chooseBearing, heightWindow } from './survey';
it('can reduce the strip count without assuming turn paths', () => {
  const baseline = { ...example, boundary, cross: false, bearing: 90 };
  const bearing = chooseBearing(baseline);
  expect(planSurvey({ ...baseline, bearing }).strips.length).toBeLessThan(planSurvey(baseline).strips.length);
});
it('compares clearance over high ground with the limit over low ground', () => {
  expect(heightWindow(example)).toBeNull();
  expect(heightWindow({ ...example, rise: 10, drop: 8, obstacle: 25, ceiling: 57 })).toEqual({
    lower: 50,
    upper: 49,
    possible: false,
  });
});
