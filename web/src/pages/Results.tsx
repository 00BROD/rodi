import { api, dt, money } from '../api';
import { Empty, PageHead, Spinner, Stat, useLoad } from '../ui';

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
