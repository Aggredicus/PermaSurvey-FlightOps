import { useMemo, useState } from 'react';
import { simulateDisturbance } from '../domain/disturbanceLab';

export function DisturbanceLab() {
  const [severity, setSeverity] = useState(1);
  const [effectiveness, setEffectiveness] = useState(1);
  const { baseline, incremental } = useMemo(() => ({
    baseline: simulateDisturbance('baseline', severity, effectiveness),
    incremental: simulateDisturbance('incremental', severity, effectiveness),
  }), [severity, effectiveness]);
  const span = Math.max(0.4, ...baseline.samples.map(s => Math.abs(s.angle)), ...incremental.samples.map(s => Math.abs(s.angle)));
  const x = (t: number) => 32 + t * 26.5;
  const y = (a: number) => 115 - a / span * 90;
  const trace = (samples: typeof baseline.samples, key: 'angle' | 'reference') =>
    samples.map(s => x(s.time).toFixed(2) + ',' + y(s[key]).toFixed(2)).join(' ');
  const change = (1 - incremental.rms / baseline.rms) * 100;
  return (
    <section className="panel" aria-labelledby="disturbance-title">
      <p className="eyebrow">Offline simulation · not aircraft control</p>
      <h2 id="disturbance-title">Flight disturbance lab</h2>
      <p>Compare baseline feedback and an INDI-inspired acceleration correction. This single-axis normalized model uses synthetic gust pulses, not CFD or DJI flight data.</p>
      <div className="form-grid">
        <label>Disturbance strength: {severity.toFixed(1)}
          <input type="range" min="0" max="2" step="0.1" value={severity} onChange={e => setSeverity(Number(e.target.value))} />
        </label>
        <label>Simulated actuator effectiveness: {Math.round(effectiveness * 100)}%
          <input type="range" min="0.5" max="1.5" step="0.1" value={effectiveness} onChange={e => setEffectiveness(Number(e.target.value))} />
        </label>
      </div>
      <svg viewBox="0 0 580 230" width="100%" role="img" aria-label="Reference, baseline and incremental simulated attitude traces">
        <rect width="580" height="230" rx="12" fill="#142b29" />
        {[25,70,115,160,205].map(v => <line key={v} x1="32" x2="562" y1={v} y2={v} stroke="#526664" strokeWidth="0.5" />)}
        {[0,5,10,15,20].map(t => <g key={t}><line x1={x(t)} x2={x(t)} y1="20" y2="205" stroke="#526664" strokeWidth="0.5"/><text x={x(t)} y="220" fill="#e1efea" fontSize="10" textAnchor="middle">{t}s</text></g>)}
        <polyline points={trace(baseline.samples, 'reference')} fill="none" stroke="#ffffff" strokeDasharray="5 5" strokeWidth="1.5" />
        <polyline points={trace(baseline.samples, 'angle')} fill="none" stroke="#ffbf69" strokeWidth="2" />
        <polyline points={trace(incremental.samples, 'angle')} fill="none" stroke="#80e4ce" strokeWidth="2" />
      </svg>
      <p>Dashed white: reference · Amber: baseline · Teal: incremental</p>
      <div className="metrics-grid">
        <div className="metric-card"><span>{baseline.rms.toFixed(3)}</span><p>Baseline RMS error</p></div>
        <div className="metric-card"><span>{incremental.rms.toFixed(3)}</span><p>Incremental RMS error</p></div>
        <div className="metric-card"><span>{Math.abs(change).toFixed(1)}%</span><p>{change >= 0 ? 'Error reduction' : 'Error increase'}</p></div>
        <div className="metric-card"><span>{(incremental.saturation*100).toFixed(1)}%</span><p>Incremental saturation</p></div>
      </div>
      {change < 0 || incremental.saturation > 0.01 ? <p className="warning-box">This scenario reveals a limitation: tracking degrades or control saturates. Do not infer aircraft safety from this model.</p> : null}
      <div className="button-row"><button className="secondary-button" onClick={() => {setSeverity(1);setEffectiveness(1);}}>Reset simulation</button></div>
    </section>
  );
}
