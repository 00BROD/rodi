import type { App, Module } from '../core/app.js';
import { HttpError, bad, notFound } from '../core/http.js';
import { id, now } from '../core/util.js';
import { CHIEF, CLAIMS, FINAL, VAL, parseClaims, parseScripts } from '../services/ad-line.js';

/**
 * Ad line, slice 1 (docs/RODI-AD-LINE.md): the owner files a brief, two agents (Chief writes, Val attacks) take turns on
 * it, the last turn yields up to 6 spoken scripts, a claim check flags phrases the brief does not back, the owner
 * approves one script. Every model call goes through `aiRun` (per-location on/off, monthly budget, usage log).
 * One turn per tick, so a restart resumes where the room stopped.
 */
export const ROOMS_PER_DAY = 5;
const MAX_TRIES = 3;
const BRIEF_MAX = 4000;

interface Room {
  id: string;
  location_id: string;
  brief: string;
  rounds: number;
  status: 'pending' | 'running' | 'awaiting' | 'approved' | 'failed';
  error: string | null;
  presenter: string;
  scripts_json: string;
  claims_json: string | null;
  approved_script: string | null;
  tries: number;
  created_by: string | null;
  created_at: string;
  finished_at: string | null;
}
interface Turn {
  n: number;
  agent: 'chief' | 'val';
  text: string;
  created_at: string;
}

const view = (r: Room) => ({
  id: r.id,
  brief: r.brief,
  rounds: r.rounds,
  status: r.status,
  error: r.error,
  presenter: r.presenter,
  scripts: JSON.parse(r.scripts_json || '[]') as string[],
  // null = the check failed or has not run; [] = nothing flagged
  claims: r.claims_json === null ? null : (JSON.parse(r.claims_json) as string[]),
  approved_script: r.approved_script,
  created_at: r.created_at,
  finished_at: r.finished_at,
});

/** Who speaks at turn n: Chief and Val alternate for `rounds` rounds, then Chief gives the final shape. */
export const speaker = (n: number, rounds: number) => (n === rounds * 2 ? 'final' : n % 2 === 0 ? 'chief' : 'val');

export const adLineModule: Module = {
  name: 'ad-line',
  migrations: [
    [
      '001-rooms',
      `CREATE TABLE ad_rooms (
        id TEXT PRIMARY KEY, location_id TEXT NOT NULL, brief TEXT NOT NULL, rounds INTEGER NOT NULL DEFAULT 2,
        status TEXT NOT NULL DEFAULT 'pending', error TEXT, presenter TEXT NOT NULL DEFAULT '',
        scripts_json TEXT NOT NULL DEFAULT '[]', claims_json TEXT, approved_script TEXT, tries INTEGER NOT NULL DEFAULT 0,
        created_by TEXT, created_at TEXT NOT NULL, finished_at TEXT
      );
      CREATE INDEX ad_rooms_location ON ad_rooms(location_id, created_at);
      CREATE INDEX ad_rooms_open ON ad_rooms(status) WHERE status IN ('pending', 'running');
      CREATE TABLE ad_turns (
        id TEXT PRIMARY KEY, room_id TEXT NOT NULL REFERENCES ad_rooms(id) ON DELETE CASCADE, n INTEGER NOT NULL,
        agent TEXT NOT NULL, text TEXT NOT NULL, created_at TEXT NOT NULL, UNIQUE (room_id, n)
      );`,
    ],
  ],
  register(app) {
    const { db, router } = app;
    const room = (loc: string, rid: string) => {
      const r = db.get<Room>('SELECT * FROM ad_rooms WHERE id = ? AND location_id = ?', rid, loc);
      if (!r) throw notFound();
      return r;
    };
    const turnsOf = (rid: string) => db.all<Turn>('SELECT n, agent, text, created_at FROM ad_turns WHERE room_id = ? ORDER BY n', rid);

    router.post('/api/ad-line/rooms', 'location', (ctx) => {
      const brief = String(ctx.body?.brief ?? '').trim();
      if (brief.length < 10) throw bad('Write a brief: what the ad is for, the service, the city, any real offer.');
      if (brief.length > BRIEF_MAX) throw bad(`The brief is too long (${BRIEF_MAX} characters at most).`);
      const rounds = Number(ctx.body?.rounds ?? 2);
      if (![1, 2, 3].includes(rounds)) throw bad('Rounds must be 1, 2 or 3.');
      const since = new Date(Date.now() - 86_400_000).toISOString();
      const made = db.get<{ n: number }>('SELECT COUNT(*) AS n FROM ad_rooms WHERE location_id = ? AND created_at > ?', ctx.locationId, since)!.n;
      if (made >= ROOMS_PER_DAY) throw new HttpError(429, `${ROOMS_PER_DAY} ad rooms a day per account. Try again tomorrow.`);
      const r = { id: id(), location_id: ctx.locationId, brief, rounds, status: 'pending', created_by: ctx.user?.id ?? null, created_at: now() };
      db.insert('ad_rooms', r);
      return view(room(ctx.locationId, r.id));
    });

    router.get('/api/ad-line/rooms', 'location', (ctx) => ({
      rooms: db.all<Room>('SELECT * FROM ad_rooms WHERE location_id = ? ORDER BY created_at DESC LIMIT 20', ctx.locationId).map(view),
    }));

    router.get('/api/ad-line/rooms/:id', 'location', (ctx) => {
      const r = room(ctx.locationId, ctx.params.id);
      return { ...view(r), turns: turnsOf(r.id) };
    });

    /** Records the owner's OK on one script (edited or as written). Renders nothing yet (slice 2). */
    router.post('/api/ad-line/rooms/:id/approve', 'location', (ctx) => {
      const r = room(ctx.locationId, ctx.params.id);
      if (r.status !== 'awaiting') throw new HttpError(409, r.status === 'approved' ? 'Already approved.' : 'This room has no scripts to approve yet.');
      const scripts: string[] = JSON.parse(r.scripts_json);
      const i = Number(ctx.body?.script_index);
      if (!Number.isInteger(i) || !scripts[i]) throw bad('Pick one of the scripts.');
      const text = String(ctx.body?.script ?? scripts[i]).trim();
      if (text.length < 10 || text.length > 1200) throw bad('The script must be 10 to 1200 characters.');
      const done = db.run(`UPDATE ad_rooms SET status = 'approved', approved_script = ? WHERE id = ? AND status = 'awaiting'`, text, r.id);
      if (!done.changes) throw new HttpError(409, 'Already approved.');
      return view(room(ctx.locationId, r.id));
    });

    app.onTick(() => runNextTurn(app));
  },
};

const fail = (app: App, rid: string, error: string): void =>
  void app.db.run(`UPDATE ad_rooms SET status = 'failed', error = ?, finished_at = ? WHERE id = ?`, error.slice(0, 300), now(), rid);

/** Runs ONE model call for the oldest open room: the next turn, or the claim check once the scripts exist. */
export async function runNextTurn(app: App): Promise<void> {
  const { db } = app;
  const r = db.get<Room>(`SELECT * FROM ad_rooms WHERE status IN ('pending', 'running') ORDER BY created_at LIMIT 1`);
  if (!r) return;
  if (!app.services.aiRun) return fail(app, r.id, 'The AI assistant module is not installed.');
  db.run(`UPDATE ad_rooms SET status = 'running' WHERE id = ? AND status = 'pending'`, r.id);
  const turns = db.all<Turn>('SELECT n, agent, text, created_at FROM ad_turns WHERE room_id = ? ORDER BY n', r.id);
  const n = turns.length;
  const room = turns.map((t) => `[${t.agent === 'chief' ? 'Chief' : 'Val'}]\n${t.text}`).join('\n\n');
  const brief = `<brief>\n${r.brief}\n</brief>`;
  try {
    if (n <= r.rounds * 2) {
      const who = speaker(n, r.rounds);
      const out = await app.services.aiRun({
        locationId: r.location_id,
        purpose: 'ad_room',
        userId: r.created_by,
        system: [{ text: who === 'val' ? VAL : who === 'final' ? `${CHIEF}\n\n${FINAL}` : CHIEF }],
        user: `${brief}\n\n${room ? `The room so far:\n\n${room}\n\n` : ''}Your turn.`,
        maxTokens: 2500,
        timeoutMs: 180_000,
      });
      const text = String(out?.text ?? '').trim();
      if (!text) throw new Error('empty answer');
      db.insert('ad_turns', { id: id(), room_id: r.id, n, agent: who === 'val' ? 'val' : 'chief', text: text.slice(0, 20_000), created_at: now() });
      if (who !== 'final') return void db.run('UPDATE ad_rooms SET tries = 0 WHERE id = ?', r.id);
      const { presenter, scripts } = parseScripts(text);
      if (!scripts.length) return fail(app, r.id, 'The last turn had no SCRIPT lines. File the brief again.');
      db.run('UPDATE ad_rooms SET presenter = ?, scripts_json = ?, tries = 0 WHERE id = ?', presenter, JSON.stringify(scripts), r.id);
      return;
    }
    // Claim check: never blocks; a failed check is recorded as null ("not checked") and the room still opens.
    const scripts: string[] = JSON.parse(r.scripts_json);
    let claims: string[] | null = null;
    try {
      const out = await app.services.aiRun({
        locationId: r.location_id,
        purpose: 'ad_claims',
        userId: r.created_by,
        system: [{ text: CLAIMS }],
        user: `${brief}\n\n<scripts>\n${scripts.map((s, i) => `SCRIPT ${i + 1}: ${s}`).join('\n')}\n</scripts>`,
        maxTokens: 800,
      });
      claims = parseClaims(String(out?.text ?? ''), scripts);
    } catch {
      claims = null;
    }
    db.run(
      `UPDATE ad_rooms SET status = 'awaiting', claims_json = ?, finished_at = ? WHERE id = ?`,
      claims === null ? null : JSON.stringify(claims),
      now(),
      r.id,
    );
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    // AI switched off or over budget: retrying cannot help.
    if (e instanceof HttpError && e.status === 409)
      return fail(app, r.id, `The AI assistant is off, not set up or over its monthly budget (Settings → AI assistant). ${msg}`);
    const tries = r.tries + 1;
    if (tries >= MAX_TRIES) return fail(app, r.id, `The AI did not answer (${msg}).`);
    db.run('UPDATE ad_rooms SET tries = ? WHERE id = ?', tries, r.id);
  }
}
