import { useState } from 'react';
import { checks, directions, emptyReview, recordDecision, reviewIssues } from '../domain/pilotReview';
import type { Observation, PilotReview } from '../domain/pilotReview';
import type { SurveyDraft } from '../domain/survey';

type Decision = ReturnType<typeof recordDecision>;
export function PilotReviewPanel({
  draft,
  onSave,
}: {
  draft: SurveyDraft;
  onSave: (decision: Decision) => void;
}) {
  const [review, setReview] = useState<PilotReview>(emptyReview);
  const [record, setRecord] = useState<Decision | null>(null);
  const issues = reviewIssues(draft, review);
  function update(patch: Partial<PilotReview>) {
    setReview({ ...review, ...patch });
    setRecord(null);
  }
  function decide(value: Decision['decision']) {
    const next = recordDecision(draft, review, value);
    setRecord(next);
    onSave(next);
  }
  return (
    <details className="pilot">
      <summary>
        02 / Pilot review ·{' '}
        {record?.decision === 'approved' ? 'Plan reviewed' : record ? 'On hold' : 'Awaiting decision'}
      </summary>
      <p>
        Review the launch area from the ground first. DJI Fly handles Auto Takeoff, landing and Return to Home
        (RTH) separately. This page cannot check aircraft status or send commands.
      </p>
      <div className="review-layout">
        <div>
          <h3>Ground and return checks</h3>
          <label>
            DJI Fly RTH height above launch (m)
            <input
              type="number"
              min={0}
              step="any"
              value={review.rth ?? ''}
              placeholder="Read from DJI Fly"
              onChange={(e) => update({ rth: e.target.value === '' ? null : e.target.valueAsNumber })}
            />
          </label>
          <p>
            RTH can stay at a higher current altitude. Within 20 m of home, the Mini 3 may hover instead of
            returning. Verify the entire path and landing area.
          </p>
          {(Object.keys(checks) as (keyof typeof checks)[]).map((k) => (
            <label className="review-check" key={k}>
              <input
                type="checkbox"
                checked={review.confirmations[k] ?? false}
                onChange={(e) =>
                  update({ confirmations: { ...review.confirmations, [k]: e.target.checked } })
                }
              />
              {checks[k]}
            </label>
          ))}
        </div>
        <div>
          <h3>360° visual review · {directions.filter((k) => review.sectors[k] === 'reviewed').length}/8</h3>
          <p>
            Log your observations in each direction. A forward camera sweep can miss wires, obscured branches
            and obstacles beyond nearby terrain. Keep the aircraft in sight. Do not climb to an unverified
            height to check it.
          </p>
          <div className="sectors">
            {directions.map((k) => (
              <label key={k}>
                {k}
                <select
                  aria-label={`Horizon ${k}`}
                  value={review.sectors[k] ?? 'unseen'}
                  onChange={(e) =>
                    update({ sectors: { ...review.sectors, [k]: e.target.value as Observation } })
                  }
                >
                  <option value="unseen">Unchecked</option>
                  <option value="reviewed">Reviewed</option>
                  <option value="uncertain">Uncertain</option>
                  <option value="hazard">Hazard</option>
                </select>
              </label>
            ))}
          </div>
          <label>
            Pilot name or initials
            <input value={review.pilot} maxLength={80} onChange={(e) => update({ pilot: e.target.value })} />
          </label>
          <label>
            Observations and concerns
            <textarea
              value={review.notes}
              maxLength={2000}
              onChange={(e) => update({ notes: e.target.value })}
            />
          </label>
        </div>
      </div>
      <p>
        Plan changes and reloads reset this review. Reassess if conditions change. Decisions download a
        snapshot including the pilot entry. No flight authorization is issued.
      </p>
      {issues.length > 0 && (
        <ul className="warning-box">
          {issues.map((msg) => (
            <li key={msg}>{msg}</li>
          ))}
        </ul>
      )}
      <div className="button-row">
        <button className="secondary-button" onClick={() => decide('hold')}>
          Hold &amp; export
        </button>
        <button className="primary-button" disabled={issues.length > 0} onClick={() => decide('approved')}>
          Approve plan &amp; export
        </button>
        <button
          className="secondary-button"
          onClick={() => {
            setReview(emptyReview);
            setRecord(null);
          }}
        >
          Reset review
        </button>
      </div>
      {record && (
        <p role="status">
          {record.decision === 'approved' ? 'Capture plan reviewed' : 'Survey on hold'} ·{' '}
          {new Date(record.recordedAt).toLocaleString()} · No commands sent.
        </p>
      )}
    </details>
  );
}
