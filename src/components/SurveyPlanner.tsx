import { FlightDesk, diagram } from './FlightDesk';
import { restoreSurvey } from '../domain/rehearsal';
import { PilotReviewPanel } from './PilotReviewPanel';
import { aboveLaunch, type recordDecision } from '../domain/pilotReview';
import { useMemo, useRef, useState } from 'react';
import {
  chooseBearing,
  heightWindow,
  example,
  frame,
  parseBoundary,
  planSurvey,
  surveyPacket,
} from '../domain/survey';
import type { SurveyDraft, XY } from '../domain/survey';
import { downloadTextFile, makeExportArtifact } from '../export/exportUtils';
import type { ExportArtifact, SurveyProject } from '../domain/types';
import './survey.css';

type Plan = ReturnType<typeof planSurvey>;
function Preview({ plan }: { plan: Plan }) {
  const [layer, setLayer] = useState('both');
  const [index, select] = useState(0);
  const view = diagram(plan.ring);
  const strips = plan.strips.filter((s) => layer === 'both' || layer === s.pass);
  const active = strips[Math.min(index, strips.length - 1)] ?? plan.strips[0];
  const first = view(active.points[0]);
  return (
    <div className="preview">
      <div className="survey-tabs">
        {['both', 'map', 'detail'].map((key, i) => (
          <button
            key={key}
            disabled={i === 2 && !plan.strips.some((s) => s.pass === 'detail')}
            aria-pressed={layer === key}
            onClick={() => {
              setLayer(key);
              select(0);
            }}
          >
            {['All passes', 'Nadir', 'Angled'][i]}
          </button>
        ))}
      </div>
      <svg
        role="img"
        aria-label="North-up local survey grid with independent photo strips"
        viewBox="0 0 640 400"
      >
        <polygon points={plan.ring.map(view).join(' ')} stroke="#bbdebe" fill="#7da56f33" strokeWidth="2" />
        {[...strips.filter((s) => s !== active), active].map((s, i) => {
          const pts = s.points.map(view);
          const color = s === active ? 'white' : s.pass === 'map' ? '#61ebc1' : '#ffbc62';
          return (
            <g key={i} stroke={color} fill={color} opacity={s === active ? 1 : 0.74}>
              <polyline points={pts.join(' ')} fill="none" strokeWidth={s === active ? 3 : 1.3} />
              {pts.map(([x, y], j) => (
                <circle key={j} cx={x} cy={y} r={s === active ? 3.5 : 2} />
              ))}
            </g>
          );
        })}
        <g transform={`translate(${first.join(' ')}) rotate(${active.heading})`}>
          <circle r="11" fill="#fff" />
          <path d="M0 -8 L6 6 L0 3 L-6 6Z" fill="#13382f" />
        </g>
        <path d="M606 38 l-7 19 7-4 7 4Z" fill="white" />
        <text x="606" y="31" fill="white" textAnchor="middle">
          N
        </text>
      </svg>
      <label>
        Strip {strips.indexOf(active) + 1} / {strips.length} · {active.points.length} frames ·{' '}
        {active.heading.toFixed(0)}° heading · {active.pitch}° pitch
        <input
          type="range"
          min="0"
          max={strips.length - 1}
          value={Math.max(0, strips.indexOf(active))}
          onChange={(e) => select(+e.target.value)}
        />
      </label>
      <div className="legend">
        <span>● Nadir</span>
        <span>● Angled</span>
        <span>◉ First target</span>
      </div>
    </div>
  );
}
function Draw({ onApply, close }: { onApply: (s: string, source: string) => void; close: () => void }) {
  const [lon, setLon] = useState(''),
    [lat, setLat] = useState(''),
    [width, setWidth] = useState('300');
  const [points, setPoints] = useState<XY[]>([]);
  const [msg, setMsg] = useState('');
  const valid =
    lon.trim() &&
    lat.trim() &&
    Math.abs(+lon) <= 180 &&
    Math.abs(+lat) <= 80 &&
    +width >= 20 &&
    +width <= 5000;
  function locate() {
    if (!navigator.geolocation) return setMsg('No position available. Enter the center manually.');
    setMsg('Locating this device…');
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        setLon(String(coords.longitude));
        setLat(String(coords.latitude));
        setPoints([]);
        setMsg(`Device estimate ±${Math.ceil(coords.accuracy)} m. Verify the center independently.`);
      },
      () => setMsg('Location unavailable. Enter the center manually.'),
      { enableHighAccuracy: true, timeout: 10000 },
    );
  }
  const gps = frame([+lon, +lat]).gps;
  return (
    <div>
      <p>
        Set the grid center, then tap vertices in order. North is up. Each square is {+width / 10} m. Use a
        surveyed GeoJSON file for better precision.
      </p>
      <div className="settings">
        {['Longitude', 'Latitude', 'Width (m)'].map((k, i) => (
          <label key={k}>
            {k}
            <input
              type="number"
              value={[lon, lat, width][i]}
              onChange={(e) => {
                [setLon, setLat, setWidth][i](e.target.value);
                setPoints([]);
              }}
            />
          </label>
        ))}
      </div>
      <button className="secondary-button" onClick={locate}>
        Use device location
      </button>{' '}
      {msg}
      {valid && (
        <svg
          className="draw-grid"
          viewBox="0 0 600 360"
          onClick={(e) => {
            const b = e.currentTarget.getBoundingClientRect();
            setPoints([
              ...points,
              [((e.clientX - b.left) * 600) / b.width, ((e.clientY - b.top) * 360) / b.height],
            ]);
          }}
        >
          <path d="M300 168v24M288 180h24" stroke="white" />
          <polygon points={points.join(' ')} stroke="#beffc9" fill="#86efac44" strokeWidth={2} />
          {points.map(([x, y], i) => (
            <circle key={i} cx={x} cy={y} r={4} fill="white" />
          ))}
        </svg>
      )}
      <div className="button-row">
        <button
          className="primary-button"
          disabled={!valid || points.length < 3}
          onClick={() => {
            const ring = points.map(([x, y]) =>
              gps([((x - 300) * +width) / 600, ((180 - y) * +width) / 600]),
            );
            onApply(
              JSON.stringify({ type: 'Polygon', coordinates: [[...ring, ring[0]]] }),
              'Sketched on grid',
            );
          }}
        >
          Close polygon
        </button>
        <button className="secondary-button" onClick={() => setPoints(points.slice(0, -1))}>
          Undo
        </button>
        <button className="secondary-button" onClick={close}>
          Cancel
        </button>
      </div>
    </div>
  );
}
type Props = {
  project: SurveyProject;
  onChange: (draft: SurveyDraft) => void;
  onExport: (a: ExportArtifact) => void;
};
export function SurveyPlanner({ project, onChange, onExport }: Props) {
  const d = project.survey ?? example;
  const [drawing, setDraw] = useState(false),
    [message, setMessage] = useState('');
  const [revision, resetReview] = useState(0);
  const packetFile = useRef<HTMLInputElement>(null);
  const file = useRef<HTMLInputElement>(null);
  const result = useMemo(() => {
    try {
      return { plan: planSurvey(d) };
    } catch (e) {
      return { error: (e as Error).message };
    }
  }, [d]);
  const p = result.plan;
  const windowM = heightWindow(d);
  function optimize() {
    try {
      const bearing = chooseBearing(d);
      onChange({ ...d, bearing });
      setMessage(
        `Selected ${bearing}° from 36 bearings to reduce the number of strips. Transit and turns are excluded.`,
      );
    } catch (e) {
      setMessage((e as Error).message);
    }
  }
  function apply(raw: string, source: string) {
    try {
      const boundary = parseBoundary(raw);
      onChange({ ...example, boundary, source, surveyId: crypto.randomUUID() });
      setMessage('New boundary loaded. Review the reset height and camera assumptions.');
      setDraw(false);
    } catch (e) {
      setMessage('Boundary unchanged. ' + (e as Error).message);
    }
  }
  function save(packet: boolean, pilotReview?: ReturnType<typeof recordDecision>) {
    const a = makeExportArtifact({
      id: pilotReview ? 'survey-' + pilotReview.decision : packet ? 'survey-packet' : 'survey-area',
      label: pilotReview ? 'Pilot review · ' + pilotReview.decision : packet ? 'Survey packet' : 'Area',
      filename: pilotReview
        ? 'survey-' + pilotReview.decision + '.json'
        : packet
          ? 'survey.json'
          : 'boundary.geojson',
      mime_type: packet ? 'application/json' : 'application/geo+json',
      content: JSON.stringify(
        packet ? { ...surveyPacket(d, project.project_id, project.site.site_id), pilotReview } : d.boundary,
        null,
        2,
      ),
    });
    downloadTextFile(a);
    onExport(a);
  }
  function field(
    key: Exclude<keyof SurveyDraft, 'boundary' | 'source' | 'cross' | 'surveyId'>,
    label: string,
    min: number,
    max: number,
  ) {
    const val = d[key];
    return (
      <label>
        {label}
        <input
          type="number"
          min={min}
          max={max}
          step="any"
          placeholder="Unknown"
          value={val === null || Number.isNaN(val) ? '' : val}
          onChange={(e) =>
            onChange({
              ...d,
              [key]:
                e.target.value === ''
                  ? key === 'obstacle' || key === 'ceiling'
                    ? null
                    : NaN
                  : +e.target.value,
            })
          }
        />
      </label>
    );
  }
  return (
    <section className="panel survey">
      <div className="survey-top">
        <div>
          <p className="eyebrow">01 / Survey planner · Offline</p>
          <h2>{d.cross ? 'Map the site in two passes' : 'Map the site from above'}</h2>
        </div>
        <div className="button-row">
          <input
            hidden
            ref={file}
            type="file"
            accept=".json,.geojson"
            onChange={async (e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (!f) return;
              if (f.size > 500000) return setMessage('Choose a GeoJSON file under 500 KB.');
              try {
                apply(await f.text(), f.name);
              } catch {
                setMessage('File could not be read.');
              }
            }}
          />
          <input
            hidden
            type="file"
            ref={packetFile}
            accept=".json"
            onChange={async (e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (!f) return;
              try {
                if (f.size > 5000000) throw new Error('Choose a packet under 5 MB.');
                const restored = restoreSurvey(await f.text());
                onChange(restored);
                resetReview((v) => v + 1);
                setDraw(false);
                setMessage('Survey restored. Prior pilot decisions do not transfer.');
              } catch (err) {
                setMessage('Current plan unchanged. ' + (err as Error).message);
              }
            }}
          />
          <button className="secondary-button" onClick={() => packetFile.current?.click()}>
            Open survey
          </button>
          <button className="primary-button" onClick={() => file.current?.click()}>
            Import GeoJSON
          </button>
          <button
            className="secondary-button"
            onClick={() => {
              setDraw(!drawing);
              setMessage('');
            }}
          >
            Draw boundary
          </button>
        </div>
      </div>
      {message && <p role="status">{message}</p>}
      {drawing ? (
        <Draw onApply={apply} close={() => setDraw(false)} />
      ) : (
        <>
          <p className="source">
            {!d.surveyId ? 'Example site · Replace before field use' : d.source}
            {p && (
              <>
                {' '}
                · {d.boundary.coordinates[0].length - 1} vertices ·{' '}
                {d.boundary.coordinates[0][0].map((v) => v.toFixed(5)).join(', ')} (lon, lat)
              </>
            )}
          </p>
          <div className="survey-grid">
            <div>
              {p ? (
                <>
                  <Preview key={String(d.cross)} plan={p} />
                  <div className="stats">
                    {[
                      [(p.area / 10000).toFixed(2), 'hectares'],
                      [p.shots, 'targets'],
                      [p.gsd.toFixed(2), 'cm/px¹'],
                      [(p.seconds / 60).toFixed(1), 'min¹'],
                    ].map(([v, k]) => (
                      <div key={k}>
                        <b>{v}</b>
                        {k}
                      </div>
                    ))}
                  </div>
                  <small>
                    ¹ At highest ground. Time covers {Math.round(p.length)} m between targets only. Add turns,
                    transit, takeoff, landing and battery reserve.
                  </small>
                </>
              ) : (
                <p className="warning-box" role="alert">
                  {result.error}
                </p>
              )}
            </div>
            <div>
              <h3>Mini 3 · 12 MP JPEG</h3>
              <div className="height-preview">
                <label>
                  Above highest ground (m)
                  <input
                    type="number"
                    min={5}
                    max={120}
                    step="any"
                    value={
                      Number.isFinite(d.height) && Number.isFinite(d.rise)
                        ? Number((d.height - d.rise).toFixed(6))
                        : ''
                    }
                    onChange={(e) => onChange({ ...d, height: aboveLaunch(e.target.valueAsNumber, d.rise) })}
                  />
                </label>
                <button
                  type="button"
                  className="secondary-button"
                  disabled={!Number.isFinite(d.rise) || d.rise < 0 || d.rise > 87}
                  onClick={() => onChange({ ...d, height: aboveLaunch(33, d.rise) })}
                >
                  Try 33 m
                </button>
                <small>
                  Uses your terrain rise. Changing the rise keeps the launch-relative height fixed. No terrain
                  following.
                </small>
                {p && (
                  <b>
                    Estimated {+p.minAGL.toFixed(2)}–{+p.maxAGL.toFixed(2)} m above ground
                    {d.obstacle !== null && (
                      <> · {+(p.minAGL - d.obstacle).toFixed(2)} m minimum modeled obstacle clearance</>
                    )}
                  </b>
                )}
              </div>
              <div className="settings">
                {field('height', 'Above launch (m)', 5, 120)}
                {field('speed', 'Speed (m/s)', 0.1, 15)}
                {field('front', 'Front overlap (%)', 50, 95)}
                {field('side', 'Side overlap (%)', 50, 95)}
                {field('bearing', 'Bearing (0–180°)', 0, 180)}
                <label>
                  Capture
                  <select
                    value={d.cross ? 'both' : 'map'}
                    onChange={(e) => onChange({ ...d, cross: e.target.value === 'both' })}
                  >
                    <option value="both">Map + 3D</option>
                    <option value="map">Nadir only</option>
                  </select>
                </label>
              </div>
              <button className="secondary-button" onClick={optimize}>
                Find bearing with fewest strips
              </button>
              {p && (
                <p>
                  Map spacing up to <b>{p.spacing.toFixed(1)} m</b> across and <b>{p.step.toFixed(1)} m</b>{' '}
                  along. Angled coverage is approximate.
                </p>
              )}
              <details>
                <summary>Review terrain &amp; height limits</summary>
                <p>
                  Enter maximum rise and drop from launch, obstacle height above ground and your verified
                  ceiling above ground. Model assumes constant launch-relative height.
                </p>
                <div className="settings">
                  {field('rise', 'Rise (m)', 0, 120)}
                  {field('drop', 'Drop (m)', 0, 500)}
                  {field('obstacle', 'Obstacle (m)', 0, 500)}
                  {field('margin', 'Margin (m)', 1, 120)}
                  {field('ceiling', 'Ceiling (m)', 0, 500)}
                </div>
                {p && (
                  <p>
                    Estimated ground clearance {p.minAGL}–{p.maxAGL} m before obstacles.
                  </p>
                )}
                {p && windowM && (
                  <p>
                    {windowM.possible
                      ? `Modeled range above launch is ${windowM.lower.toFixed(1)}–${windowM.upper.toFixed(1)} m. Review uncertainty separately.`
                      : 'No single height fits these limits. Reassess the site.'}
                  </p>
                )}
              </details>
              {p && p.warnings.length > 0 && (
                <div className="warning-box">
                  {p.warnings.map((w) => (
                    <div key={w}>{w}</div>
                  ))}
                </div>
              )}
            </div>
          </div>
          {p && <FlightDesk key={JSON.stringify([d, revision])} d={d} p={p} />}
          <p className="safety-note">
            <b>Preview only · Pilot flies manually.</b> No safe altitude is certified. Verify terrain,
            obstacles, airspace, visual contact and permission independently. Strips omit connecting paths.
            Photos can extend beyond the boundary. Check privacy and coverage gaps.
          </p>
          {p && (
            <PilotReviewPanel
              key={JSON.stringify([d, project.project_id, project.site, revision])}
              draft={d}
              onSave={(decision) => save(true, decision)}
            />
          )}
          <div className="survey-top">
            <div>
              <p className="eyebrow">03 / After capture</p>
              <b>Orthophoto · Surface model · Gaussian scene</b>
            </div>
            <div className="button-row">
              <button className="secondary-button" disabled={!p} onClick={() => save(false)}>
                Boundary
              </button>
              <button className="primary-button" disabled={!p} onClick={() => save(true)}>
                Export survey.json (unreviewed)
              </button>
            </div>
          </div>
          <details>
            <summary>Build the model on your computer</summary>
            <p>
              Copy the original geotagged JPEGs into a clean folder. Use the desktop processor with this
              packet, Docker and an optional local Capture Studio checkout. The browser never uploads your
              photos.
            </p>
            <code>
              python tools/process_survey.py survey.json photos result --studio
              ../Gaussian-Splat-Capture-Studio
            </code>
            <p>
              <a href="https://github.com/Aggredicus/PermaSurvey-FlightOps/blob/feature/polygon-reconstruction/docs/polygon-survey.md">
                Setup and quality checks
              </a>
            </p>
          </details>
        </>
      )}
    </section>
  );
}
