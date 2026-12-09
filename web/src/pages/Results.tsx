import { api, dt, money } from '../api';
import { Empty, PageHead, Spinner, Stat, toast, toastError, useLoad } from '../ui';

// ponytail: English only (the fork's default language); add a catalog namespace when a German-speaking client needs it.

interface Results {
  target: number | null;
  go_live: string | null;
  days_left: number | null;
  met: boolean;
  funnel: { missed: number; caught: number; captured: number; called_back: number };
  jobs: {
    call_id: string;
    at: string;
    name: string;
    phone: string;
    vehicle: string;
    problem: string;
    callback: 'on_time' | 'late' | 'waiting' | 'overdue';
    called_back_at: string | null;
  }[];
  dollars_cents: number | null;
}

/** Callback state → label and color; red = nobody has called this lead back and the business day is over. */
const CALLBACK = {
  on_time: ['Yes, same day', 'var(--green, #16a34a)'],
  late: ['Yes, late', 'var(--amber, #d97706)'],
  waiting: ['Not yet', 'inherit'],
  overdue: ['Not yet, overdue', 'var(--red, #dc2626)'],
} as const;

/** The guarantee view (docs/RODI-RESULTS.md): how many missed calls became captured jobs, against the promised number. */
export function Results() {
  const data = useLoad(() => api.get('/api/results') as Promise<Results>, []);
  if (!data.data) return <Spinner />;
  const r = data.data;
  const pct = r.target ? Math.min(1, r.funnel.captured / r.target) : 0;
  const color = r.met ? 'var(--green, #16a34a)' : 'var(--accent, #2563eb)';
  return (
    <>
      <PageHead title="Results" sub={r.go_live ? `Your 30 days started ${r.go_live}` : 'Last 30 days'} />
      {r.target !== null && (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 20,
            margin: '8px 0 20px',
          }}
        >
          <div
            role="img"
            aria-label={`${r.funnel.captured} of ${r.target} captured jobs`}
            style={{
              width: 120,
              height: 120,
              borderRadius: '50%',
              background: `conic-gradient(${color} ${pct * 360}deg, var(--line, #e5e7eb) 0)`,
              display: 'grid',
              placeItems: 'center',
            }}
          >
            <div
              style={{
                width: 92,
                height: 92,
                borderRadius: '50%',
                background: 'var(--bg, #fff)',
                display: 'grid',
                placeItems: 'center',
                fontSize: 26,
                fontWeight: 700,
              }}
            >
              {r.funnel.captured}/{r.target}
            </div>
          </div>
          <div>
            <div style={{ fontSize: 20, fontWeight: 600 }}>{r.met ? 'Promise met' : `${r.target - r.funnel.captured} to go`}</div>
            <div className="muted">{r.days_left === 0 ? 'The 30 days are over' : `${r.days_left} ${r.days_left === 1 ? 'day' : 'days'} left`}</div>
          </div>
        </div>
      )}
      <div className="stats">
        <Stat label="Missed calls" value={r.funnel.missed} />
        <Stat label="Answered for you" value={r.funnel.caught} />
        <Stat label="Captured jobs" value={r.funnel.captured} sub="name, phone, vehicle and problem" />
        <Stat label="Called back same day" value={`${r.funnel.called_back} of ${r.funnel.captured}`} sub="a call, or a text from your team" />
        {r.dollars_cents !== null && <Stat label="Estimated value" value={money(r.dollars_cents, 'USD')} sub="captured jobs × your average ticket" />}
      </div>
      <h3>Captured jobs</h3>
      {r.jobs.length ? (
        <div className="table-wrap">
          <table className="t">
            <thead>
              <tr>
                <th>When</th>
                <th>Name</th>
                <th>Phone</th>
                <th>Vehicle</th>
                <th>Problem</th>
                <th>Called back</th>
              </tr>
            </thead>
            <tbody>
              {r.jobs.map((j) => (
                <tr key={j.call_id}>
                  <td>{dt(j.at)}</td>
                  <td>{j.name}</td>
                  <td>
                    <a href={`tel:${j.phone}`}>{j.phone}</a>
                  </td>
                  <td>{j.vehicle}</td>
                  <td>{j.problem}</td>
                  <td style={{ color: CALLBACK[j.callback][1], fontWeight: j.callback === 'overdue' ? 600 : undefined }}>
                    {CALLBACK[j.callback][0]}
                    {j.called_back_at && <div className="muted">{dt(j.called_back_at)}</div>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <Empty>No captured jobs yet. Every missed call the receptionist answers shows up here.</Empty>
      )}
    </>
  );
}

interface BoardRow {
  id: string;
  name: string;
  target: number | null;
  go_live: string | null;
  days_left: number | null;
  met: boolean;
  missed: number;
  captured: number;
  called_back: number;
  overdue: number;
}

/** Agency → Clients: every client's promise, the ones at risk first, and the Monday text to send by hand. */
export function ResultsBoard() {
  const data = useLoad(() => api.get('/api/agency/results') as Promise<BoardRow[]>, []);
  if (!data.data) return <Spinner />;
  const rows = data.data.filter((r) => r.target !== null || r.captured > 0);
  if (!rows.length) return null;
  const copy = async (r: BoardRow) => {
    try {
      const { text } = (await api.get(`/api/agency/locations/${r.id}/results/summary`)) as { text: string };
      await navigator.clipboard.writeText(text);
      toast(`Monday text for ${r.name} copied. Send it in business hours.`);
    } catch (e) {
      toastError(e);
    }
  };
  return (
    <section style={{ marginBottom: 24 }}>
      <h3>Guarantees</h3>
      <div className="table-wrap">
        <table className="t">
          <thead>
            <tr>
              <th>Client</th>
              <th>Captured</th>
              <th>Days left</th>
              <th>Missed</th>
              <th>Called back same day</th>
              <th>Waiting too long</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id}>
                <td>{r.name}</td>
                <td style={{ color: r.met ? 'var(--green, #16a34a)' : undefined, fontWeight: 600 }}>
                  {r.captured}
                  {r.target !== null && ` / ${r.target}`}
                </td>
                <td>{r.met ? 'met' : (r.days_left ?? '–')}</td>
                <td>{r.missed}</td>
                <td>
                  {r.called_back} of {r.captured}
                </td>
                <td style={{ color: r.overdue ? 'var(--red, #dc2626)' : undefined, fontWeight: r.overdue ? 600 : undefined }}>{r.overdue}</td>
                <td>
                  <button type="button" className="btn secondary small" onClick={() => copy(r)}>
                    Copy Monday text
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
