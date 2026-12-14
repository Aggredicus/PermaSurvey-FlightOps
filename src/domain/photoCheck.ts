import { gps } from 'exifr';
import type { Plan } from './rehearsal';
import type { XY } from './survey';

export async function inspectPhotos(files: File[], progress: (n: number) => void, signal: AbortSignal) {
  if (files.length > 5000) throw new Error('Select up to 5,000 JPEGs at a time.');
  const locations: XY[] = [];
  for (const [i, file] of files.entries()) {
    if (signal.aborted) throw new Error('Check canceled.');
    try {
      if (!/\.jpe?g$/i.test(file.name)) throw new Error();
      // Bound memory even for full-resolution JPEGs. EXIF is normally in the first APP1 segment.
      const data = await file.slice(0, 512 * 1024).arrayBuffer();
      const { longitude, latitude } = await gps(data);
      if (
        Number.isFinite(longitude) &&
        Number.isFinite(latitude) &&
        Math.abs(longitude) <= 180 &&
        Math.abs(latitude) <= 90
      )
        locations.push([longitude, latitude]);
    } catch {
      /* Missing/stripped metadata is counted in the UI. */
    }
    if (i % 10 === 0) progress(i + 1);
  }
  if (!locations.length)
    throw new Error('No readable JPEG GPS tags. Choose original photos with location metadata.');
  return locations;
}

// Bucket locations in local 5 m cells. Only the 3×3 neighborhood can contain a match.
export function localCoverage(p: Plan, locations: XY[]) {
  const buckets = new Map<string, XY[]>();
  const cell = (v: number) => Math.floor(v / 5);
  for (const loc of locations) {
    const pt = p.projection.local(loc),
      key = cell(pt[0]) + ',' + cell(pt[1]);
    if (!buckets.has(key)) buckets.set(key, []);
    buckets.get(key)!.push(pt);
  }
  function covered([x, y]: XY) {
    for (let i = cell(x) - 1; i <= cell(x) + 1; i++)
      for (let j = cell(y) - 1; j <= cell(y) + 1; j++)
        if (buckets.get(i + ',' + j)?.some(([u, v]) => (x - u) ** 2 + (y - v) ** 2 <= 25)) return true;
    return false;
  }
  return {
    gaps: p.strips.flatMap((s) => s.points.filter((pt) => !covered(pt))),
    imageCount: locations.length,
  };
}
