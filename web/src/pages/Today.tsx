import { api, dt } from '../api';
import { Empty, PageHead, Spinner, navigate, useLoad } from '../ui';
import { todayModel, type Approval, type Guarantee, type Unread } from './today-model';

// ponytail: English only, like Results.tsx. Taps open the section's page, not the single item; deep links when asked.

/** A section the login may not read (403) or that fails loads as null and is left out. */
const maybe = <T,>(p: Promise<T>) => p.catch(() => null);

export function Today() {
  const { data } = useLoad(
    () =>
      Promise.all([
        maybe(api.get<Guarantee>('/api/results')),
        maybe(api.get<Unread[]>('/api/conversations?filter=unread&limit=5')),
        maybe(api.get<Approval[]>('/api/ads/approvals')),
        maybe(api.get<(Approval & { status: string })[]>('/api/social-approvals').then((r) => r.filter((p) => p.status === 'pending'))),
      ]).then(([r, u, a, p]) => todayModel(r, u, a, p)),
    [],
  );
  if (!data) return <Spinner />;
  const { callBack, replies, approvals, soFar, caughtUp } = data;
  return (
    <div style={{ maxWidth: 560 }}>
      <PageHead title="Today" sub={caughtUp ? 'All caught up.' : 'What needs you now, most urgent first.'} />
      {callBack.length > 0 && (
        <section className="card">
          <h2>Call back now ({callBack.length})</h2>
          {callBack.map((j) => (
            <div key={j.call_id} style={{ padding: '10px 0', borderTop: '1px solid var(--line, #e5e7eb)' }}>
              <a href={`tel:${j.phone}`} className="btn" style={j.overdue ? { background: 'var(--red, #dc2626)', borderColor: 'transparent' } : undefined}>
                Call {j.name || j.phone}
              </a>
              <div className="small" style={{ marginTop: 6 }}>
                {[j.vehicle, j.problem].filter(Boolean).join(' · ')}
              </div>
              <div className="muted small" style={j.overdue ? { color: 'var(--red, #dc2626)' } : undefined}>
                {j.overdue ? 'Overdue' : 'Due today'} · called {dt(j.at)}
              </div>
            </div>
          ))}
        </section>
      )}
      {replies.length > 0 && (
        <section className="card">
          <h2>New replies</h2>
          {replies.map((c) => (
            <button
              key={c.id}
              type="button"
              className="btn ghost"
              style={{ display: 'block', width: '100%', textAlign: 'left' }}
              onClick={() => navigate('conversations')}
            >
              <strong>{[c.first_name, c.last_name].filter(Boolean).join(' ') || c.phone}</strong>
              <div className="muted small">{c.last_message.slice(0, 90)}</div>
            </button>
          ))}
        </section>
      )}
      {approvals.length > 0 && (
        <section className="card">
          <h2>Waiting for your OK</h2>
          {approvals.map((a) => (
            <button
              key={a.kind + a.id}
              type="button"
              className="btn ghost"
              style={{ display: 'block', width: '100%', textAlign: 'left' }}
              onClick={() => navigate(a.kind === 'ad' ? 'ads' : 'social')}
            >
              {a.kind === 'ad' ? 'Ad: ' : 'Post: '}
              {a.text}
            </button>
          ))}
        </section>
      )}
      {soFar && (
        <section className="card">
          <h2>So far</h2>
          <p>Captured jobs today: {soFar.today}</p>
          {soFar.target !== null && (
            <>
              <progress max={soFar.target} value={Math.min(soFar.total, soFar.target)} style={{ width: '100%' }} />
              <p className="small">
                {soFar.total} of {soFar.target} jobs{soFar.met ? '. Promise met.' : soFar.days_left !== null ? `, ${soFar.days_left} days left.` : '.'}
              </p>
            </>
          )}
        </section>
      )}
      {caughtUp && !soFar && <Empty>Nothing needs you right now.</Empty>}
    </div>
  );
}
