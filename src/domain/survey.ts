// Local tangent approximation for small sites. All GeoJSON coordinates are [longitude, latitude].
export type XY = [number, number];
export type Boundary = { type: 'Polygon'; coordinates: XY[][] };
export type SurveyDraft = {
  boundary: Boundary;
  source: string;
  surveyId?: string;
  height: number;
  rise: number;
  drop: number;
  obstacle: number | null;
  margin: number;
  ceiling: number | null;
  front: number;
  side: number;
  speed: number;
  bearing: number;
  cross: boolean;
};
export const example: SurveyDraft = {
  source: 'Illustration',
  height: 45,
  rise: 0,
  drop: 0,
  obstacle: null,
  margin: 15,
  ceiling: null,
  front: 80,
  side: 75,
  speed: 4,
  bearing: 90,
  cross: true,
  boundary: {
    type: 'Polygon',
    coordinates: [
      [
        [-85.675, 42.96],
        [-85.6746, 42.96135],
        [-85.67255, 42.96155],
        [-85.67205, 42.9609],
        [-85.67255, 42.9602],
        [-85.67325, 42.9602],
        [-85.6734, 42.95975],
        [-85.675, 42.96],
      ],
    ],
  },
};
const rad = Math.PI / 180;
const error = (message: string): never => {
  throw new Error(message);
};
const finite = (v: unknown, min: number, max: number) =>
  typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max;
export function frame([lon, lat]: XY) {
  const c = Math.cos(lat * rad);
  const x = 111412.84 * c - 93.5 * Math.cos(3 * lat * rad);
  const y = 111132.92 - 559.82 * Math.cos(2 * lat * rad);
  return {
    local: ([u, v]: XY): XY => [(u - lon) * x, (v - lat) * y],
    gps: ([u, v]: XY): XY => [lon + u / x, lat + v / y],
  };
}
export const distance = (a: XY, b: XY) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const turn = (a: XY, b: XY, c: XY) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
function intersects(a: XY, b: XY, c: XY, d: XY) {
  if (
    [0, 1].some(
      (k) => Math.max(a[k], b[k]) < Math.min(c[k], d[k]) || Math.max(c[k], d[k]) < Math.min(a[k], b[k]),
    )
  )
    return false;
  return turn(a, b, c) * turn(a, b, d) <= 0 && turn(c, d, a) * turn(c, d, b) <= 0;
}
export function parseBoundary(raw: string): Boundary {
  if (raw.length > 500000) error('Choose a GeoJSON file under 500 KB.');
  let g = JSON.parse(raw);
  if (g?.crs) error('Export plain WGS84 GeoJSON without a CRS override.');
  if (g?.type === 'FeatureCollection' && g.features?.length === 1) g = g.features[0];
  if (g?.crs) error('Remove CRS overrides after converting to WGS84.');
  if (g?.type === 'Feature') g = g.geometry;
  if (g?.type !== 'Polygon' || g.crs || g.coordinates?.length !== 1)
    error('Use one WGS84 Polygon without holes. Exclusions are unsupported. Do not remove them to proceed.');
  const ring: XY[] = g.coordinates[0];
  if (
    !Array.isArray(ring) ||
    ring.length < 4 ||
    ring.length > 501 ||
    ring.some(
      (p) => !Array.isArray(p) || p.length !== 2 || !finite(p[0], -180, 180) || !finite(p[1], -80, 80),
    )
  )
    error('Use 3–500 vertices in [longitude, latitude] order, within ±80° latitude.');
  if (distance(ring[0], ring[ring.length - 1]) !== 0) error('Close the ring by repeating its first point.');
  const points = ring.map(frame(ring[0]).local);
  const n = points.length - 1;
  for (let i = 0; i < n; i++) {
    const a = points[i],
      b = points[i + 1],
      c = points[(i + 2) % n];
    if (
      distance(a, b) < 0.05 ||
      (Math.abs(turn(a, b, c)) < 1e-8 && distance(a, c) < Math.max(distance(a, b), distance(b, c)))
    )
      error('Remove duplicate or backtracking vertices.');
    if (Math.hypot(...a) > 5000) error('Split this site into smaller areas within 5 km of the first vertex.');
    for (let j = i + 2; j < n; j++)
      if (!(i === 0 && j === n - 1) && intersects(a, b, points[j], points[j + 1]))
        error('Boundary edges cross or touch.');
  }
  if (area(points) < 10) error('Choose an area of at least 10 m².');
  return { type: 'Polygon', coordinates: [ring] };
}
function area(points: XY[]) {
  return Math.abs(points.slice(1).reduce((sum, p, i) => sum + turn([0, 0], points[i], p), 0)) / 2;
}
export type Strip = { pass: 'map' | 'detail'; heading: number; pitch: number; points: XY[] };
function sweep(ring: XY[], bearing: number, spacing: number, step: number, detail: boolean) {
  const s = Math.sin(bearing * rad),
    c = Math.cos(bearing * rad);
  const uv = ring.map(([x, y]): XY => [x * s + y * c, x * c - y * s]);
  const xy = (u: number, v: number): XY => [s * u + c * v, c * u - s * v];
  const low = Math.min(...uv.map((p) => p[1])),
    high = Math.max(...uv.map((p) => p[1]));
  const rows = Math.max(1, Math.ceil((high - low) / spacing));
  if (rows > 1000) error('Too many strips. Split the site or review the camera settings.');
  const strips: Strip[] = [];
  let count = 0;
  for (let i = 0; i < rows; i++) {
    const v = low + ((i + 0.5) * (high - low)) / rows;
    const cuts: number[] = [];
    for (let j = 1; j < uv.length; j++) {
      const [a, b] = uv[j - 1],
        [x, y] = uv[j];
      if (b > v !== y > v) cuts.push(a + ((x - a) * (v - b)) / (y - b));
    }
    cuts.sort((a, b) => a - b);
    if (i % 2) cuts.reverse();
    // Each inside interval stands alone. Never connect across a concave notch.
    for (let j = 0; j < cuts.length; j += 2) {
      const start = cuts[j],
        length = cuts[j + 1] - start;
      if (Math.abs(length) < 0.1) continue;
      const shots = Math.max(2, Math.ceil(Math.abs(length) / step));
      count += shots;
      if (count > 5000) error('More than 5,000 photos in a pass. Split this survey.');
      strips.push({
        pass: detail ? 'detail' : 'map',
        pitch: detail ? -65 : -90,
        heading: (bearing + (i % 2 ? 180 : 0)) % 360,
        points: Array.from({ length: shots }, (_, k) => xy(start + (length * (k + 0.5)) / shots, v)),
      });
    }
  }
  if (!strips.length) error('No strips fit. Review the area and bearing.');
  return strips;
}
export function planSurvey(d: SurveyDraft) {
  const polygon = parseBoundary(JSON.stringify(d.boundary));
  const projection = frame(polygon.coordinates[0][0]);
  const ring = polygon.coordinates[0].map(projection.local);
  if (
    !finite(d.height, 5, 120) ||
    !finite(d.rise, 0, 120) ||
    !finite(d.drop, 0, 500) ||
    !finite(d.front, 50, 95) ||
    !finite(d.side, 50, 95) ||
    !finite(d.speed, 0.1, 15) ||
    !finite(d.bearing, 0, 180) ||
    !finite(d.margin, 1, 120) ||
    typeof d.cross !== 'boolean' ||
    (d.ceiling !== null && !finite(d.ceiling, 0, 500)) ||
    (d.obstacle !== null && !finite(d.obstacle, 0, 500))
  )
    error('Check the ranges in the survey settings. All required values must be numbers.');
  const minAGL = d.height - d.rise,
    maxAGL = d.height + d.drop;
  if (minAGL < 5) error('Too little height above high ground for this model.');
  // 82.1° diagonal, 4:3 landscape, approximate 4000 × 3000. Use smallest footprint.
  const diagonal = 2 * minAGL * Math.tan((82.1 * rad) / 2);
  const width = diagonal * 0.8,
    depth = diagonal * 0.6;
  const spacing = width * (1 - d.side / 100),
    step = depth * (1 - d.front / 100);
  const strips = sweep(ring, d.bearing, spacing, step, false);
  if (d.cross) strips.push(...sweep(ring, (d.bearing + 90) % 360, spacing, step, true));
  const warnings: string[] = [];
  if (d.obstacle === null || d.ceiling === null)
    warnings.push('Height review incomplete. Enter the tallest obstacle and local height limit.');
  if (d.obstacle !== null && minAGL - d.obstacle < d.margin)
    warnings.push('Obstacle clearance falls below your margin.');
  if (d.ceiling !== null && maxAGL > d.ceiling) warnings.push('Height over low ground exceeds your limit.');
  const length = strips.reduce((m, l) => m + distance(l.points[0], l.points[l.points.length - 1]), 0);
  const shortest = Math.min(...strips.map((l) => distance(l.points[0], l.points[1])));
  if (shortest / d.speed < 2)
    warnings.push('Some targets require less than 2 s between JPEGs. Reduce speed or capture individually.');
  const shots = strips.reduce((n, l) => n + l.points.length, 0);
  return {
    ring,
    strips,
    projection,
    area: area(ring),
    length,
    seconds: length / d.speed,
    shots,
    width,
    depth,
    spacing,
    step,
    minAGL,
    maxAGL,
    gsd: width / 40,
    warnings,
  };
}
export function surveyPacket(d: SurveyDraft, projectId: string, siteId: string) {
  const p = planSurvey(d);
  return {
    schema: 'permasurvey.capture/1',
    executable: false,
    surveyId: d.surveyId ?? 'example',
    projectId,
    siteId,
    created: new Date().toISOString(),
    crs: 'OGC:CRS84',
    camera: 'DJI Mini 3 • 12 MP landscape JPEG estimate',
    draft: d,
    warnings: p.warnings,
    estimates: { areaM2: p.area, shots: p.shots, nadirGsdCm: p.gsd },
    strips: p.strips.map(({ points, ...strip }, i) => ({
      ...strip,
      id: i + 1,
      captures: points.map((pt, j) => ({ id: `${i + 1}-${j + 1}`, lonLat: p.projection.gps(pt) })),
    })),
  };
}

// Sample undirected bearings at 5° intervals. Rank only achievable preview geometry.
// Fewer independent strips mean fewer changes of line, but do not price transit or turns.
export function chooseBearing(d: SurveyDraft) {
  let best: ReturnType<typeof planSurvey> | undefined;
  let bearing = d.bearing;
  for (let angle = 0; angle < 180; angle += 5) {
    let candidate;
    try {
      candidate = planSurvey({ ...d, bearing: angle });
    } catch {
      continue;
    }
    if (
      !best ||
      candidate.strips.length < best.strips.length ||
      (candidate.strips.length === best.strips.length && candidate.shots < best.shots)
    ) {
      best = candidate;
      bearing = angle;
    }
  }
  if (!best) error('No candidate fits. Review the settings.');
  return bearing;
}

export function heightWindow(d: SurveyDraft) {
  if (d.obstacle === null || d.ceiling === null) return null;
  const lower = Math.max(d.rise + 5, d.rise + d.obstacle + d.margin);
  const upper = Math.min(120, d.ceiling - d.drop);
  return { lower, upper, possible: lower <= upper };
}
