import { distance, parseBoundary, planSurvey, surveyPacket } from './survey';
import type { SurveyDraft, XY } from './survey';

export type Plan = ReturnType<typeof planSurvey>;
export type Stage =
  'Takeoff' | 'Horizon' | 'Reposition' | 'Nadir' | 'Angled' | 'Return' | 'Landing' | 'Complete';
export type Moment = {
  at: number;
  stage: Stage;
  xy?: XY;
  heading: number;
  height: number;
  strip?: number;
  capture?: string;
  count: number;
};
export const faults = [
  'Pilot override',
  'Lost link',
  'Stale telemetry',
  'Navigation lost',
  'Low battery',
  'Camera failure',
] as const;
type Fault = (typeof faults)[number];
export type Run = {
  seconds: number;
  status: 'ready' | 'running' | 'paused' | 'stopped' | 'complete';
  reason?: Fault;
};
export const initial: Run = { seconds: 0, status: 'ready' };
export type Event = 'play' | 'pause' | 'reset' | Fault | number;
export function advance(run: Run, event: Event, duration: number): Run {
  if (event === 'reset') return initial;
  if (run.status === 'stopped' || run.status === 'complete') return run;
  if (typeof event === 'number') {
    if (run.status !== 'running' || !Number.isFinite(event) || event <= 0) return run;
    const seconds = Math.min(duration, run.seconds + event);
    return { seconds, status: seconds === duration ? 'complete' : 'running' };
  }
  if (event === 'play') return { ...run, status: 'running' };
  if (event === 'pause') return run.status === 'running' ? { ...run, status: 'paused' } : run;
  return { ...run, status: 'stopped', reason: event };
}

// Timing model only. A gap has no position, so no out-of-bounds connection is ever interpolated.
export function timeline(p: Plan, d: SurveyDraft) {
  const frames: Moment[] = [];
  let at = 0,
    count = 0;
  function add(stage: Stage, height: number, heading: number, extra: Partial<Moment> = {}) {
    frames.push({ stage, height, heading, count, at, ...extra });
  }
  add('Takeoff', 0, 0);
  at += d.height / 2;
  for (let i = 0; i <= 8; i++) {
    add('Horizon', d.height, i * 45);
    at += i < 8 ? 3 : 1;
  }
  p.strips.forEach((s, i) => {
    add('Reposition', d.height, s.heading);
    at += 5;
    s.points.forEach((xy, j) => {
      if (j) at += distance(s.points[j - 1], xy) / d.speed;
      count++;
      add(s.pass === 'map' ? 'Nadir' : 'Angled', d.height, s.heading, {
        xy,
        strip: i,
        capture: `${i + 1}-${j + 1}`,
      });
    });
    at += 1;
  });
  add('Return', d.height, 0);
  at += 10;
  add('Landing', d.height, 0);
  at += d.height / 1.5;
  add('Complete', 0, 0);
  return frames;
}
export function moment(frames: Moment[], time: number): Moment {
  let left = 0,
    right = frames.length;
  while (left + 1 < right) {
    const mid = Math.floor((left + right) / 2);
    if (frames[mid].at <= time) left = mid;
    else right = mid;
  }
  const a = frames[left],
    b = frames[right];
  if (!b) return a;
  const f = Math.max(0, (time - a.at) / (b.at - a.at));
  const mix = (x: number, y: number) => x + (y - x) * f;
  const xy: XY | undefined =
    a.xy && b.xy && a.strip === b.strip ? [mix(a.xy[0], b.xy[0]), mix(a.xy[1], b.xy[1])] : a.xy;
  return {
    ...a,
    xy,
    height: mix(a.height, b.height),
    heading: a.stage === 'Horizon' && b.stage === 'Horizon' ? mix(a.heading, b.heading) : a.heading,
  };
}

// Only recover whitelisted draft fields. A packet can never reinstate another session's decision.
export function restoreSurvey(raw: string): SurveyDraft {
  if (raw.length > 5000000) throw new Error('Packet exceeds 5 MB.');
  const packet = JSON.parse(raw);
  const d = packet?.draft;
  if (
    packet?.schema !== 'permasurvey.capture/1' ||
    packet.executable !== false ||
    packet.crs !== 'OGC:CRS84' ||
    !d ||
    typeof packet.surveyId !== 'string' ||
    !/^[a-zA-Z0-9_-]{1,80}$/.test(packet.surveyId) ||
    packet.surveyId !== (d.surveyId ?? 'example') ||
    typeof d.source !== 'string' ||
    d.source.length > 500
  )
    throw new Error('Expected an unmodified FlightOps survey packet.');
  const {
    height,
    rise,
    drop,
    obstacle,
    ceiling,
    margin,
    side,
    front,
    cross,
    bearing,
    speed,
    source,
    surveyId,
  } = d;
  const draft = {
    height,
    rise,
    drop,
    obstacle,
    ceiling,
    margin,
    side,
    front,
    cross,
    bearing,
    speed,
    source,
    surveyId,
    boundary: parseBoundary(JSON.stringify(d.boundary)),
  };
  const regenerated = surveyPacket(draft, '', '');
  if (
    !Array.isArray(packet.strips) ||
    packet.strips.length !== regenerated.strips.length ||
    regenerated.strips.some((s, i) => {
      const imported = packet.strips[i];
      return (
        !imported ||
        s.pass !== imported.pass ||
        s.pitch !== imported.pitch ||
        s.heading !== imported.heading ||
        s.id !== imported.id ||
        !Array.isArray(imported.captures) ||
        s.captures.length !== imported.captures.length ||
        s.captures.some((c, j) => {
          const other = imported.captures[j];
          return (
            c.id !== other?.id ||
            !Array.isArray(other.lonLat) ||
            other.lonLat.length !== 2 ||
            !other.lonLat.every(Number.isFinite) ||
            distance(other.lonLat, c.lonLat) > 1e-8
          );
        })
      );
    })
  )
    throw new Error('The capture targets do not match the boundary and settings.');
  return draft;
}

type Values = Record<string, number | string | boolean>;
export interface Sample {
  t: number;
  utcMs: number;
  linked: boolean;
  generation: number;
  values: Values;
  ageMs: Record<string, number>;
}
export function readObservations(raw: string, surveyId: string): Sample[] {
  if (raw.length > 8000000) throw new Error('Observation log exceeds 8 MB.');
  const data = JSON.parse(raw);
  if (
    data?.schema !== 'permasurvey.observations/1' ||
    data.source !== 'dji-bench' ||
    data.executable !== false ||
    data.surveyId !== surveyId ||
    !Array.isArray(data.samples) ||
    data.samples.length < 1 ||
    data.samples.length > 3600
  )
    throw new Error('Use an Android observation log from this survey.');
  let last = -1;
  for (const row of data.samples as Sample[]) {
    if (
      !row ||
      !Number.isSafeInteger(row.t) ||
      row.t <= last ||
      !Number.isSafeInteger(row.utcMs) ||
      row.utcMs <= 0 ||
      row.utcMs > 8640000000000000 ||
      typeof row.linked !== 'boolean' ||
      !Number.isSafeInteger(row.generation) ||
      !row.values ||
      typeof row.values !== 'object' ||
      Array.isArray(row.values) ||
      !row.ageMs ||
      typeof row.ageMs !== 'object' ||
      Object.entries(row.values).some(
        ([k, v]) =>
          !['number', 'string', 'boolean'].includes(typeof v) ||
          !Number.isSafeInteger(row.ageMs[k]) ||
          row.ageMs[k] < 0,
      ) ||
      (!row.linked && Object.keys(row.values).length > 0)
    )
      throw new Error('Invalid sample, timestamp or callback age.');
    last = row.t;
  }
  return data.samples;
}
export function observedPosition(row: Sample, plan: Plan) {
  const { lon, lat } = row.values;
  if (
    !row.linked ||
    typeof lon !== 'number' ||
    typeof lat !== 'number' ||
    Math.abs(lat) > 90 ||
    Math.abs(lon) > 180 ||
    row.ageMs.lon > 3000 ||
    row.ageMs.lat > 3000
  )
    return undefined;
  return plan.projection.local([lon, lat]);
}

export function readReport(raw: string, d: SurveyDraft) {
  if (raw.length > 5000000) throw new Error('Report exceeds 5 MB.');
  const data = JSON.parse(raw);
  const plan = planSurvey(d);
  if (
    data?.schema !== 'permasurvey.coverage/1' ||
    data.surveyId !== (d.surveyId ?? 'example') ||
    !Number.isSafeInteger(data.imageCount) ||
    data.imageCount < 3 ||
    !Array.isArray(data.targets) ||
    data.targets.length !== plan.shots
  )
    throw new Error('Use coverage.json from this survey.');
  const gaps: XY[] = [];
  let pos = 0;
  plan.strips.forEach((s, i) =>
    s.points.forEach((pt, j) => {
      const t = data.targets[pos++];
      if (
        !t ||
        t.id !== `${i + 1}-${j + 1}` ||
        t.pitch !== s.pitch ||
        !Number.isFinite(t.distanceM) ||
        t.distanceM < 0 ||
        !Array.isArray(t.lonLat) ||
        t.lonLat.length !== 2 ||
        !t.lonLat.every(Number.isFinite) ||
        distance(t.lonLat, plan.projection.gps(pt)) > 1e-8
      )
        throw new Error('Photo targets changed. Restore the matching survey first.');
      if (t.distanceM > 5) gaps.push(pt);
    }),
  );
  return { gaps, imageCount: data.imageCount as number };
}
