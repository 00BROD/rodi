import { useEffect, useState } from 'react';
import { api, dt } from '../api';
import { Empty, PageHead, Spinner, toast, toastError, useLoad } from '../ui';

// ponytail: English only (the fork's default language), like Results.tsx. Slice 1 of docs/RODI-AD-LINE.md:
// brief → room → scripts → approve. Rendering the video is slice 2.

interface Room {
  id: string;
  brief: string;
  rounds: number;
  status: 'pending' | 'running' | 'awaiting' | 'approved' | 'failed';
  error: string | null;
  presenter: string;
  scripts: string[];
  claims: string[] | null;
  approved_script: string | null;
  created_at: string;
  turns?: { n: number; agent: 'chief' | 'val'; text: string; created_at: string }[];
}

const LABEL: Record<Room['status'], string> = {
  pending: 'Waiting its turn',
  running: 'Chief and Val are working',
  awaiting: 'Scripts ready: pick one',
  approved: 'Approved',
  failed: 'Failed',
};
const open = (r: Room) => r.status === 'pending' || r.status === 'running';

export function AdLine() {
  const { data, reload } = useLoad(() => api.get<{ rooms: Room[] }>('/api/ad-line/rooms'), []);
  const [brief, setBrief] = useState('');
  const [rounds, setRounds] = useState(2);
  const [busy, setBusy] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const working = !!data?.rooms.some(open);
  // A room advances one turn per server tick: refresh while one is working, stop when none is.
  useEffect(() => {
    if (!working) return;
    const h = setInterval(reload, 8000);
    return () => clearInterval(h);
  }, [working, reload]);
  if (!data) return <Spinner />;

  const file = () => {
    setBusy(true);
    api
      .post<Room>('/api/ad-line/rooms', { brief, rounds })
      .then((r) => (toast('Filed. Chief and Val start shortly.'), setBrief(''), setOpenId(r.id), reload()))
      .catch(toastError)
      .finally(() => setBusy(false));
  };

  return (
    <div style={{ maxWidth: 760 }}>
      <PageHead title="Make an ad" sub="Write what the ad is for. Chief writes the scripts, Val attacks every claim your brief does not back." />
      <section className="card">
        <label className="field">
          <span>Brief</span>
          <textarea
            rows={5}
            maxLength={4000}
            value={brief}
            onChange={(e) => setBrief(e.target.value)}
            placeholder="Brake jobs for drivers in Hayward. Same-day inspection. No prices in the ad. Call to book."
          />
        </label>
        <div className="row" style={{ gap: 12, alignItems: 'center', marginTop: 8 }}>
          <label className="field" style={{ margin: 0 }}>
            <span>Rounds</span>
            <select value={rounds} onChange={(e) => setRounds(Number(e.target.value))}>
              <option value={1}>1 (fast)</option>
              <option value={2}>2</option>
              <option value={3}>3 (most checked)</option>
            </select>
          </label>
          <button type="button" className="btn" disabled={busy || brief.trim().length < 10} onClick={file}>
            Make it
          </button>
        </div>
        <p className="muted small">Only what you write here counts as true. 5 a day per account. Uses this account's AI assistant and its monthly budget.</p>
      </section>

      {!data.rooms.length ? (
        <Empty>No ads yet. Write a brief above.</Empty>
      ) : (
        data.rooms.map((r) => (
          <RoomCard key={r.id} room={r} expanded={openId === r.id} onToggle={() => setOpenId(openId === r.id ? null : r.id)} onChange={reload} />
        ))
      )}
    </div>
  );
}

function RoomCard({ room, expanded, onToggle, onChange }: { room: Room; expanded: boolean; onToggle: () => void; onChange: () => void }) {
  const { data: full, reload } = useLoad(() => (expanded ? api.get<Room>(`/api/ad-line/rooms/${room.id}`) : Promise.resolve(null)), [expanded, room.status]);
  return (
    <section className="card">
      <button type="button" className="btn ghost" style={{ display: 'block', width: '100%', textAlign: 'left' }} onClick={onToggle} aria-expanded={expanded}>
        <strong>{room.brief.slice(0, 90)}</strong>
        <div className="muted small">
          {LABEL[room.status]} · {dt(room.created_at)}
          {room.status === 'awaiting' && room.claims?.length ? ` · ${room.claims.length} claim${room.claims.length === 1 ? '' : 's'} to check` : ''}
        </div>
      </button>
      {expanded && full && <RoomBody room={full} onChange={() => (reload(), onChange())} />}
    </section>
  );
}

function RoomBody({ room, onChange }: { room: Room; onChange: () => void }) {
  const [pick, setPick] = useState(0);
  const [text, setText] = useState(room.scripts[0] ?? '');
  const approve = () =>
    api
      .post(`/api/ad-line/rooms/${room.id}/approve`, { script_index: pick, script: text })
      .then(() => (toast('Approved'), onChange()))
      .catch(toastError);
  return (
    <div style={{ marginTop: 12 }}>
      {room.error && <p style={{ color: 'var(--red, #dc2626)' }}>{room.error}</p>}
      {room.status === 'awaiting' && room.claims === null && <p className="muted small">The claim check did not run. Read every line yourself.</p>}
      {room.claims && room.claims.length > 0 && (
        <div style={{ background: 'rgba(245, 158, 11, 0.12)', border: '1px solid rgba(245, 158, 11, 0.5)', borderRadius: 8, padding: 10, marginBottom: 12 }}>
          <strong>Check these before you approve.</strong> Your brief does not say:
          <ul style={{ margin: '6px 0 0' }}>
            {room.claims.map((c) => (
              <li key={c}>“{c}”</li>
            ))}
          </ul>
        </div>
      )}
      {room.presenter && (
        <p className="small">
          <strong>On camera:</strong> {room.presenter}
        </p>
      )}
      {room.status === 'approved' && (
        <p>
          <strong>Approved script:</strong> {room.approved_script}
          <br />
          <span className="muted small">Turning it into a video comes next (Ad line slice 2).</span>
        </p>
      )}
      {room.status === 'awaiting' && (
        <>
          {room.scripts.map((s, i) => (
            <label key={i} className="row" style={{ gap: 8, alignItems: 'flex-start', margin: '6px 0' }}>
              <input type="radio" name={`pick-${room.id}`} checked={pick === i} onChange={() => (setPick(i), setText(s))} />
              <span>
                <strong>Script {i + 1}.</strong> {s}
              </span>
            </label>
          ))}
          <label className="field">
            <span>Edit before approving (optional)</span>
            <textarea rows={3} maxLength={1200} value={text} onChange={(e) => setText(e.target.value)} />
          </label>
          <button type="button" className="btn" onClick={approve} disabled={text.trim().length < 10}>
            Approve script {pick + 1}
          </button>
        </>
      )}
      {!!room.turns?.length && (
        <details style={{ marginTop: 12 }}>
          <summary>The room ({room.turns.length} turns)</summary>
          {room.turns.map((t) => (
            <div key={t.n} style={{ borderTop: '1px solid var(--line, #e5e7eb)', padding: '8px 0' }}>
              <strong>{t.agent === 'chief' ? 'Chief' : 'Val'}</strong> <span className="muted small">{dt(t.created_at)}</span>
              <div style={{ whiteSpace: 'pre-wrap' }}>{t.text}</div>
            </div>
          ))}
        </details>
      )}
    </div>
  );
}
