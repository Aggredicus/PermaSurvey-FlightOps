import { inspectPhotos, localCoverage } from '../domain/photoCheck';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  advance,
  initial,
  faults,
  moment,
  timeline,
  readObservations,
  observedPosition,
  readReport,
} from '../domain/rehearsal';
import type { Plan, Run, Event, Sample } from '../domain/rehearsal';
import type { SurveyDraft, XY } from '../domain/survey';
import { downloadTextFile, makeExportArtifact } from '../export/exportUtils';

export function diagram(points: XY[]) {
  const xs = points.map((p) => p[0]),
    ys = points.map((p) => p[1]);
  const x = Math.min(...xs),
    y = Math.min(...ys);
  const w = Math.max(...xs) - x,
    h = Math.max(...ys) - y,
    scale = Math.min(550 / w, 325 / h);
  return ([u, v]: XY): XY => [320 + (u - x - w / 2) * scale, 200 - (v - y - h / 2) * scale];
}
function clock(seconds: number) {
  return Math.floor(seconds / 60) + ':' + String(Math.floor(seconds % 60)).padStart(2, '0');
}
type Mode = 'Rehearse' | 'Bench log' | 'Photo gaps';
export function FlightDesk({ d, p }: { d: SurveyDraft; p: Plan }) {
  const [mode, setMode] = useState<Mode>('Rehearse');
  const [run, setRun] = useState<Run>(initial);
  const [rate, speed] = useState(10);
  const [fault, choose] = useState<(typeof faults)[number]>(faults[0]);
  const [rows, load] = useState<Sample[]>([]);
  const [index, seek] = useState(0);
  const [report, show] = useState<ReturnType<typeof readReport>>();
  const scan = useRef<AbortController | null>(null);
  const [scanNote, note] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => () => scan.current?.abort(), []);
  async function checkImages(files: File[]) {
    scan.current?.abort();
    const controller = new AbortController();
    scan.current = controller;
    warn('');
    show(undefined);
    setBusy(true);
    note('Reading JPEG locations…');
    try {
      const points = await inspectPhotos(
        files,
        (i) => note(`Checking ${i} / ${files.length}`),
        controller.signal,
      );
      if (controller.signal.aborted) return;
      show(localCoverage(p, points));
      note(
        `${points.length} GPS tags · ${files.length - points.length} unreadable or missing. Files stay on this device.`,
      );
    } catch (err) {
      if (!controller.signal.aborted) {
        warn((err as Error).message);
        note('');
      }
    } finally {
      if (!controller.signal.aborted) setBusy(false);
    }
  }
  function exportGaps() {
    if (!report) return;
    const features = report.gaps.map((pt) => ({
      type: 'Feature',
      properties: { surveyId, reason: 'No GPS within 5 m' },
      geometry: { type: 'Point', coordinates: p.projection.gps(pt) },
    }));
    downloadTextFile(
      makeExportArtifact({
        id: 'gaps',
        label: 'Photo gaps',
        filename: 'gaps.geojson',
        mime_type: 'application/geo+json',
        content: JSON.stringify({ type: 'FeatureCollection', features }),
      }),
    );
  }
  const [error, warn] = useState('');
  const frames = useMemo(() => timeline(p, d), [p, d]);
  const duration = frames[frames.length - 1].at;
  const frame = moment(frames, run.seconds);
  const surveyId = d.surveyId ?? 'example';
  const sim = mode === 'Rehearse',
    bench = mode === 'Bench log';
  const sample = rows[index];
  const apply = (e: Event) => setRun((prev) => advance(prev, e, duration));
  useEffect(() => {
    if (run.status !== 'running') return;
    let last = performance.now();
    const id = window.setInterval(() => {
      const now = performance.now();
      setRun((old) => advance(old, Math.min(0.3, (now - last) / 1000) * rate, duration));
      last = now;
    }, 100);
    function pause() {
      if (document.hidden) setRun((old) => advance(old, 'pause', duration));
    }
    document.addEventListener('visibilitychange', pause);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', pause);
    };
  }, [duration, rate, run.status]);
  const view = useMemo(() => diagram(p.ring), [p]);
  const base = useMemo(
    () => (
      <g>
        <polygon points={p.ring.map(view).join(' ')} fill="#235446" stroke="#addec2" strokeWidth={2} />
        {p.strips.map((s, i) => (
          <polyline
            key={i}
            points={s.points.map(view).join(' ')}
            stroke={s.pass === 'map' ? '#61ebc1' : '#ffbc62'}
            opacity=".55"
            fill="none"
            strokeWidth={1.6}
          />
        ))}
      </g>
    ),
    [p, view],
  );
  const xy = sim ? frame.xy : bench && sample ? observedPosition(sample, p) : undefined;
  const pos = xy ? view(xy) : undefined;
  const inView = pos && pos[0] >= 0 && pos[0] <= 640 && pos[1] >= 0 && pos[1] <= 400;
  const running = run.status === 'running';
  const finished = run.status === 'stopped' || run.status === 'complete';
  function save() {
    const events = frames
      .filter((f) => f.at <= run.seconds)
      .map((f) => ({ seconds: f.at, stage: f.stage, target: f.capture ?? null }));
    downloadTextFile(
      makeExportArtifact({
        id: 'rehearsal',
        filename: 'rehearsal.json',
        mime_type: 'application/json',
        label: 'Rehearsal log',
        content: JSON.stringify(
          {
            schema: 'permasurvey.rehearsal/1',
            surveyId,
            source: 'simulation',
            executable: false,
            run,
            events,
          },
          null,
          2,
        ),
      }),
    );
  }
  return (
    <details
      className="pilot desk"
      onToggle={(e) => {
        if (!e.currentTarget.open) apply('pause');
      }}
    >
      <summary>Mission rehearsal &amp; field data</summary>
      <div className="survey-tabs">
        {(['Rehearse', 'Bench log', 'Photo gaps'] as const).map((m) => (
          <button
            key={m}
            aria-pressed={mode === m}
            onClick={() => {
              apply('pause');
              warn('');
              setMode(m);
            }}
          >
            {m}
          </button>
        ))}
      </div>
      <div className="survey-grid">
        <div className="preview">
          <strong>
            {sim
              ? 'SIMULATION · ' + run.status.toUpperCase()
              : bench
                ? 'IMPORTED OBSERVATIONS'
                : 'PHOTO GPS PROXIMITY'}
          </strong>
          <svg viewBox="0 0 640 400" aria-label="Local survey status" role="img">
            {base}
            {sim && frame.strip !== undefined && (
              <polyline
                points={p.strips[frame.strip].points.map(view).join(' ')}
                fill="none"
                stroke="white"
                strokeWidth={4}
              />
            )}
            {sim && frame.stage === 'Horizon' && (
              <g transform={`translate(320 200) rotate(${frame.heading})`}>
                <circle r="108" fill="#0c2925" stroke="#8ae3c2" strokeWidth="2" />
                <path d="M0 0 L-68 -80 A105 105 0 0 1 68 -80 Z" fill="#88ffcc99" />
                <path d="M0 2V-102" stroke="white" strokeWidth="5" />
              </g>
            )}
            {inView && (
              <g transform={`translate(${pos.join(' ')}) rotate(${sim ? frame.heading : 0})`}>
                <circle r={16} fill="white" stroke="#0f332e" strokeWidth={3} />
                {sim ? <path d="M0 -12L9 10L0 5L-9 10Z" fill="#0f332e" /> : <circle r="7" fill="#13896c" />}
              </g>
            )}
            {!bench &&
              !sim &&
              report?.gaps.map((g, i) => {
                const [x, y] = view(g);
                return <circle key={i} cx={x} cy={y} r={5} stroke="#ffddcd" fill="#ef6442" />;
              })}
            <text x="608" y="32" fill="white">
              N ↑
            </text>
          </svg>
          {sim ? (
            <>
              <progress max={duration} value={run.seconds} />
              <div>
                {clock(run.seconds)} / {clock(duration)} · {frame.count} / {p.shots} modeled targets
              </div>
            </>
          ) : bench ? (
            sample ? (
              <label>
                Sample {index + 1} / {rows.length} · {sample.linked ? 'Link reported' : 'Disconnected'}
                <input
                  type="range"
                  min="0"
                  max={rows.length - 1}
                  value={index}
                  onChange={(e) => seek(+e.target.value)}
                />
              </label>
            ) : (
              'Load observations to replay'
            )
          ) : report ? (
            `${report.gaps.length} targets without nearby GPS · ${report.imageCount} images`
          ) : (
            'Load a coverage report'
          )}
        </div>
        {sim ? (
          <div>
            <h3>
              {run.reason ?? frame.stage} · {frame.height.toFixed(1)} m above launch
            </h3>
            <p>
              {frame.capture ? 'Target ' + frame.capture + ' · ' : ''}
              {Math.round(frame.heading) % 360}° simulated heading
            </p>
            <div className="button-row">
              <button
                className="primary-button"
                disabled={finished}
                onClick={() => apply(running ? 'pause' : 'play')}
              >
                {running ? 'Pause' : run.status === 'paused' ? 'Resume' : 'Start rehearsal'}
              </button>
              <button className="secondary-button" onClick={() => apply('reset')}>
                Reset
              </button>
            </div>
            <label>
              Playback speed
              <select value={rate} onChange={(e) => speed(+e.target.value)}>
                {[1, 5, 10, 30, 60].map((r) => (
                  <option key={r} value={r}>
                    {r}×
                  </option>
                ))}
              </select>
            </label>
            <label>
              Test interruption
              <select value={fault} onChange={(e) => choose(e.target.value as typeof fault)}>
                {faults.map((f) => (
                  <option key={f}>{f}</option>
                ))}
              </select>
            </label>
            <div className="button-row">
              <button className="secondary-button" disabled={!running} onClick={() => apply(fault)}>
                Inject fault
              </button>
              <button className="secondary-button" onClick={save}>
                Save replay log
              </button>
            </div>
            {run.reason && <p role="alert">Stopped. Reset to rehearse again.</p>}
            <small>
              Timing illustration only. The compass shows a hypothetical scan. Turns, return and repositioning
              use placeholders. No route or battery prediction for those phases.
            </small>
          </div>
        ) : (
          <div>
            <h3>{bench ? 'Read-only observations' : 'Review missed targets'}</h3>
            {bench && window.FlightOpsDevice?.hasBench() && (
              <button className="primary-button" onClick={() => window.FlightOpsDevice?.bench(surveyId)}>
                Open DJI bench
              </button>
            )}
            <p>
              {bench
                ? 'Choose observations.json from the DJI bench app. Values show seconds since the last SDK callback.'
                : 'Select original JPEGs or open coverage.json from the desktop processor. Orange dots have no photo within 5 m. Proximity alone cannot confirm usable coverage.'}
            </p>
            {!bench && (
              <>
                <label>
                  Check original JPEGs
                  <input
                    type="file"
                    multiple
                    disabled={busy}
                    accept="image/jpeg,.jpg,.jpeg"
                    onChange={(e) => {
                      const files = Array.from(e.target.files ?? []);
                      e.target.value = '';
                      if (files.length) void checkImages(files);
                    }}
                  />
                </label>
                <small role="status">{scanNote}</small>
                {busy && (
                  <button
                    className="secondary-button"
                    onClick={() => {
                      scan.current?.abort();
                      note('Canceled');
                      setBusy(false);
                    }}
                  >
                    Cancel check
                  </button>
                )}
                {report && (
                  <button className="secondary-button" onClick={exportGaps}>
                    Save gap map
                  </button>
                )}
              </>
            )}
            <label>
              {bench ? 'Load observations' : 'Load coverage'}
              <input
                type="file"
                accept=".json"
                disabled={busy}
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  e.target.value = '';
                  if (!f) return;
                  warn('');
                  if (bench) {
                    load([]);
                    seek(0);
                  } else {
                    show(undefined);
                    note('');
                  }
                  try {
                    if (f.size > 8000000) throw new Error('File exceeds 8 MB.');
                    const raw = await f.text();
                    if (bench) load(readObservations(raw, surveyId));
                    else show(readReport(raw, d));
                  } catch (err) {
                    warn((err as Error).message);
                  }
                }}
              />
            </label>
            {bench && sample && (
              <>
                <p>
                  {new Date(sample.utcMs).toLocaleString()} ·{' '}
                  {pos
                    ? inView
                      ? 'Position plotted'
                      : 'Outside view'
                    : 'Position missing or older than 3 s'}
                </p>
                <dl>
                  {[
                    'model',
                    'controller',
                    'heightM',
                    'batteryPct',
                    'gnss',
                    'rthM',
                    'homeSet',
                    'yawDeg',
                    'pitchDeg',
                    'camera',
                    'shooting',
                  ].map((k) => (
                    <div key={k}>
                      <dt>{k}</dt>
                      <dd>
                        {sample.values[k] === undefined
                          ? 'Unknown'
                          : String(sample.values[k]) + ' · ' + (sample.ageMs[k] / 1000).toFixed(1) + ' s'}
                      </dd>
                    </div>
                  ))}
                </dl>
              </>
            )}
            {error && (
              <p role="alert" className="warning-box">
                {error}
              </p>
            )}
          </div>
        )}
      </div>
    </details>
  );
}
