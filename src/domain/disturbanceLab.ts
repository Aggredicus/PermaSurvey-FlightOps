/** Offline, dimensionless single-axis teaching model. Not an aircraft controller. */
export type DisturbanceMode = 'baseline' | 'incremental';
export function simulateDisturbance(mode: DisturbanceMode, severity: number, mismatch: number) {
  if (!["baseline", "incremental"].includes(mode) || !Number.isFinite(severity) || severity < 0 || severity > 2 || !Number.isFinite(mismatch) || mismatch < 0.5 || mismatch > 1.5) throw new RangeError("Invalid simulation settings");
  const dt = 0.02, steps = 1000;
  const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
  let angle = 0, rate = 0, effort = 0, measured = 0, sum = 0, peak = 0, saturated = 0;
  const samples = [];
  for (let i = 0; i < steps; i++) {
    const t = i * dt;
    const reference = 0.25 * Math.sin(0.65 * t);
    const refRate = 0.25 * 0.65 * Math.cos(0.65 * t);
    const refAccel = -0.25 * 0.65 ** 2 * Math.sin(0.65 * t);
    const disturbance = severity * (0.45 * Math.sin(2.2*t) + 0.18 * Math.sin(8.1*t) + 0.85 * Math.exp(-((t-6)**2)/0.35) - 0.7 * Math.exp(-((t-13)**2)/0.6));
    const desired = refAccel + 5 * (reference-angle) + 3 * (refRate-rate);
    const request = mode === "baseline" ? desired : effort + 0.35 * (desired-measured);
    const command = clamp(request, -3, 3);
    if (command !== request) saturated++;
    effort += 0.25 * (command-effort);
    const accel = mismatch * effort - 0.12 * rate + disturbance;
    rate += dt * accel;
    angle += dt * rate;
    measured += 0.4 * (accel + 0.015*Math.sin(17*t) - measured);
    const error = angle - 0.25*Math.sin(0.65*(t+dt));
    sum += error*error;
    peak = Math.max(peak, Math.abs(error));
    if (i % 5 === 0 || i === steps-1) samples.push({time:t+dt, reference:0.25*Math.sin(0.65*(t+dt)), angle, disturbance, error});
  }
  return {samples, rms:Math.sqrt(sum/steps), peak, saturation:saturated/steps};
}
