import { describe, expect, it } from 'vitest';
import { simulateDisturbance } from './disturbanceLab';

describe('offline disturbance teaching model', () => {
  it('is deterministic and returns finite samples', () => {
    for (const severity of [0, 0.5, 1, 2]) {
      for (const effectiveness of [0.5, 1, 1.5]) {
        for (const mode of ['baseline', 'incremental'] as const) {
          const result = simulateDisturbance(mode, severity, effectiveness);
          expect(result).toEqual(simulateDisturbance(mode, severity, effectiveness));
          expect(result.samples.every(s => Object.values(s).every(Number.isFinite))).toBe(true);
          expect(result.samples[result.samples.length - 1]?.time).toBeCloseTo(20);
          expect(result.saturation).toBeGreaterThanOrEqual(0);
          expect(result.saturation).toBeLessThanOrEqual(1);
        }
      }
    }
  });
  it('reduces nominal disturbed tracking error but exposes weak actuator failure', () => {
    expect(simulateDisturbance('incremental', 1, 1).rms).toBeLessThan(simulateDisturbance('baseline', 1, 1).rms);
    expect(simulateDisturbance('incremental', 1, 0.5).rms).toBeGreaterThan(simulateDisturbance('baseline', 1, 0.5).rms);
    expect(simulateDisturbance('incremental', 1, 0.5).saturation).toBeGreaterThan(0);
  });
  it('rejects invalid inputs', () => {
    expect(() => simulateDisturbance('baseline', NaN, 1)).toThrow(RangeError);
    expect(() => simulateDisturbance('incremental', 1, 0)).toThrow(RangeError);
  });
});
