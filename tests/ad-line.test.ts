import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { startTestApp } from './helpers.js';
import { retry } from '../server/services/anthropic.js';
import { ROOMS_PER_DAY, runNextTurn, speaker } from '../server/modules/ad-line.js';
import { parseClaims, parseScripts } from '../server/services/ad-line.js';

/** A fake Claude API: records each request's system prompt, answers with `respond`. */
const calls: { system: string; user: string }[] = [];
let respond: (system: string) => string = () => 'ok';
let status = 200;
const fake = (async (_url: string, init: any = {}) => {
  const body = init.body ? JSON.parse(init.body) : {};
  const system = (body.system ?? []).map((b: any) => b.text).join('\n');
  const user = body.messages?.[0]?.content ?? '';
  calls.push({ system, user: typeof user === 'string' ? user : JSON.stringify(user) });
  const text = respond(system);
  return new Response(
    JSON.stringify(
      status === 200
        ? {
            id: 'm',
            type: 'message',
            role: 'assistant',
            model: 'claude-sonnet-5-5',
            content: [{ type: 'text', text }],
            stop_reason: 'end_turn',
            usage: { input_tokens: 500, output_tokens: 300 },
          }
        : { type: 'error', error: { type: 'overloaded_error', message: 'busy' } },
    ),
    { status, headers: { 'content-type': 'application/json' } },
  );
}) as unknown as typeof fetch;

const FINAL_TEXT = `FINAL PLAN
Drivers in Hayward whose brakes squeal.
PRESENTER: friendly man in his 40s at the front counter
SCRIPT 1: Squeaky brakes don't fix themselves. We check them same day in Hayward, call us.
SCRIPT 2: Brakes grinding on the way to work? Stop by our Hayward shop and we will take a look.
SCRIPT 3: "Too short"`;

const answer = (system: string) =>
  system.includes('You check ad scripts')
    ? 'same day\n- we will take a look\nfixes it for $99'
    : system.includes('This is the last turn')
      ? FINAL_TEXT
      : system.includes('You are Val')
        ? 'Cut the claim.'
        : 'Plan v1.';

let t: Awaited<ReturnType<typeof startTestApp>>;
const KEY = 'sk-ant-api03-testkey-abcdefghijklmnopqrstuvwxyz0123';
const runAll = async (max = 20) => {
  for (let i = 0; i < max; i++) await runNextTurn(t.app);
};

beforeAll(async () => {
  retry.ms = 1;
  t = await startTestApp();
  t.app.services.aiFetch = fake;
  await t.setup();
  expect((await t.api.put('/api/ai/settings', { api_key: KEY, enabled: true })).status).toBe(200);
});
afterAll(async () => t.close());
beforeEach(() => {
  calls.length = 0;
  respond = answer;
  status = 200;
  t.app.db.run('DELETE FROM ad_rooms');
});

describe('ad line parsers (services/ad-line.ts)', () => {
  it('reads PRESENTER and SCRIPT lines, drops too-short ones, caps at 6', () => {
    const p = parseScripts(FINAL_TEXT);
    expect(p.presenter).toBe('friendly man in his 40s at the front counter');
    expect(p.scripts).toHaveLength(2);
    expect(parseScripts(Array.from({ length: 9 }, (_, i) => `SCRIPT ${i + 1}: line number ${i + 1} long enough`).join('\n')).scripts).toHaveLength(6);
    expect(parseScripts('no shape here').scripts).toEqual([]);
  });
  it('keeps only claims quoted word for word from a script', () => {
    expect(parseClaims('same day\n- We will take a look\nfixes it for $99\nNONE', ['We check them same day.', 'we will take a look'])).toEqual([
      'same day',
      'We will take a look',
    ]);
    expect(parseClaims('NONE', ['x'])).toEqual([]);
  });
  it('turn order: Chief and Val alternate, Chief closes', () => {
    expect([0, 1, 2, 3, 4].map((n) => speaker(n, 2))).toEqual(['chief', 'val', 'chief', 'val', 'final']);
  });
});

describe('ad line rooms (modules/ad-line.ts)', () => {
  it('runs a room one turn per tick into scripts and a claim check, then takes one approval', async () => {
    const r = (await t.api.post('/api/ad-line/rooms', { brief: 'Brake jobs for drivers in Hayward. No prices.', rounds: 1 })).data;
    expect(r).toMatchObject({ status: 'pending', scripts: [] });
    await runNextTurn(t.app);
    expect((await t.api.get(`/api/ad-line/rooms/${r.id}`)).data).toMatchObject({ status: 'running', turns: [{ n: 0, agent: 'chief', text: 'Plan v1.' }] });
    await runAll();
    const done = (await t.api.get(`/api/ad-line/rooms/${r.id}`)).data;
    expect(done.status).toBe('awaiting');
    expect(done.turns.map((x: any) => x.agent)).toEqual(['chief', 'val', 'chief']);
    expect(done.scripts).toHaveLength(2);
    expect(done.claims).toEqual(['same day', 'we will take a look']); // "$99" is not in any script: dropped
    expect(calls).toHaveLength(4); // 3 turns + 1 claim check, nothing after
    expect(calls[1].user).toContain('[Chief]\nPlan v1.');
    for (const c of calls) expect(c.user).toContain('<brief>\nBrake jobs for drivers in Hayward. No prices.\n</brief>');
    expect(calls[0].system).toContain('never "I"');

    expect((await t.api.post(`/api/ad-line/rooms/${r.id}/approve`, { script_index: 5 })).status).toBe(400);
    const ok = await t.api.post(`/api/ad-line/rooms/${r.id}/approve`, { script_index: 1, script: 'Brakes grinding? Stop by our Hayward shop.' });
    expect(ok.data).toMatchObject({ status: 'approved', approved_script: 'Brakes grinding? Stop by our Hayward shop.' });
    expect((await t.api.post(`/api/ad-line/rooms/${r.id}/approve`, { script_index: 0 })).status).toBe(409);
  });

  it('a failed claim check never blocks: the room opens with claims = null', async () => {
    respond = (s) => (s.includes('You check ad scripts') ? ((status = 500), '') : answer(s));
    const r = (await t.api.post('/api/ad-line/rooms', { brief: 'Brake jobs for drivers in Hayward.', rounds: 1 })).data;
    await runAll();
    expect((await t.api.get(`/api/ad-line/rooms/${r.id}`)).data).toMatchObject({ status: 'awaiting', claims: null });
  });

  it('a last turn without SCRIPT lines fails the room with a reason', async () => {
    respond = (s) => (s.includes('This is the last turn') ? 'Here you go, no shape.' : answer(s));
    const r = (await t.api.post('/api/ad-line/rooms', { brief: 'Brake jobs for drivers in Hayward.', rounds: 1 })).data;
    await runAll();
    expect((await t.api.get(`/api/ad-line/rooms/${r.id}`)).data).toMatchObject({ status: 'failed', error: expect.stringContaining('no SCRIPT') });
  });

  it('AI switched off fails the room at once (no retry loop)', async () => {
    await t.api.put('/api/ai/settings', { enabled: false });
    const r = (await t.api.post('/api/ad-line/rooms', { brief: 'Brake jobs for drivers in Hayward.', rounds: 1 })).data;
    await runAll(3);
    expect((await t.api.get(`/api/ad-line/rooms/${r.id}`)).data).toMatchObject({ status: 'failed', error: expect.stringContaining('Settings → AI assistant') });
    expect(calls).toHaveLength(0);
    await t.api.put('/api/ai/settings', { enabled: true });
  });

  it('checks the brief server side and caps rooms per day', async () => {
    expect((await t.api.post('/api/ad-line/rooms', { brief: 'short' })).status).toBe(400);
    expect((await t.api.post('/api/ad-line/rooms', { brief: 'x'.repeat(4001) })).status).toBe(400);
    expect((await t.api.post('/api/ad-line/rooms', { brief: 'Brake jobs in Hayward.', rounds: 9 })).status).toBe(400);
    for (let i = 0; i < ROOMS_PER_DAY; i++) expect((await t.api.post('/api/ad-line/rooms', { brief: `Brake jobs in Hayward ${i}.` })).status).toBe(200);
    expect((await t.api.post('/api/ad-line/rooms', { brief: 'One more brake brief.' })).status).toBe(429);
  });

  it("another account's room is a 404", async () => {
    const other = t.app.db.get<{ id: string }>('SELECT id FROM locations WHERE id <> ? LIMIT 1', t.api.location);
    const rid = 'foreign-room';
    t.app.db.insert('ad_rooms', {
      id: rid,
      location_id: other?.id ?? 'elsewhere',
      brief: 'Not yours at all.',
      rounds: 1,
      status: 'awaiting',
      created_at: new Date().toISOString(),
    });
    expect((await t.api.get(`/api/ad-line/rooms/${rid}`)).status).toBe(404);
    expect((await t.api.post(`/api/ad-line/rooms/${rid}/approve`, { script_index: 0 })).status).toBe(404);
    expect((await t.api.get('/api/ad-line/rooms')).data.rooms.find((x: any) => x.id === rid)).toBeUndefined();
  });
});
