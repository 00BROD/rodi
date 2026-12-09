import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { callbackDue, computeResults, lastWeek, mondaySummary, type CallRow } from '../server/services/results.js';
import { ymdInTz } from '../server/core/time.js';
import { startTestApp } from './helpers.js';

const TZ = 'America/Los_Angeles';
let n = 0;
const call = (at: string, o: Partial<CallRow> = {}): CallRow => ({
  id: `c${++n}`,
  from_number: '+15105550100',
  status: 'completed',
  answered: 1,
  started_at: at,
  session_id: `s${n}`,
  contact_id: `k${n}`,
  first_name: 'Ana',
  last_name: 'Ruiz',
  phone: '+15105550100',
  vehicle: '2014 Honda Civic',
  problem: 'Brakes grinding',
  ...o,
});

describe('results: counting rules (services/results.ts)', () => {
  const now = new Date('2026-12-20T20:00:00Z');
  const terms = { target: 10, go_live: '2026-12-10' };

  it('counts only calls on or after go-live: trial-week calls never count', () => {
    const r = computeResults([call('2026-12-09T20:00:00Z', { from_number: '+1', phone: '+1' }), call('2026-12-11T20:00:00Z')], terms, TZ, now);
    expect(r.funnel.captured).toBe(1);
    // go-live is midnight in the shop's own time zone, not UTC
    expect(r.window.from).toBe('2026-12-10T08:00:00.000Z');
  });

  it('the same caller twice in 24h is one job; a day later it is a second', () => {
    const r = computeResults([call('2026-12-11T20:00:00Z'), call('2026-12-12T08:00:00Z'), call('2026-12-12T21:00:00Z')], terms, TZ, now);
    expect(r.funnel).toMatchObject({ missed: 3, caught: 3, captured: 2 });
  });

  it('a call without name, phone, vehicle or problem is caught but not captured', () => {
    const r = computeResults(
      [
        call('2026-12-11T20:00:00Z', { first_name: '', last_name: '' }),
        call('2026-12-12T20:00:00Z', { phone: '', from_number: '+2' }),
        call('2026-12-13T20:00:00Z', { vehicle: ' ', from_number: '+3', phone: '+3' }),
        call('2026-12-14T20:00:00Z', { problem: '', from_number: '+4', phone: '+4' }),
      ],
      terms,
      TZ,
      now,
    );
    expect(r.funnel).toMatchObject({ missed: 4, caught: 4, captured: 0 });
  });

  it('missed calls the receptionist did not take count as missed, answered calls not at all', () => {
    const none = { session_id: null, contact_id: null };
    const r = computeResults(
      [
        call('2026-12-11T20:00:00Z', {
          ...none,
          status: 'missed',
          answered: 0,
        }),
        call('2026-12-11T21:00:00Z', {
          ...none,
          status: 'completed',
          answered: 1,
        }),
      ],
      terms,
      TZ,
      now,
    );
    expect(r.funnel).toMatchObject({ missed: 1, caught: 0, captured: 0 });
  });

  it('ring math: days left, met, dollars only with a ticket', () => {
    const rows = Array.from({ length: 10 }, (_, i) =>
      call(`2026-12-${11 + i}T18:00:00Z`, {
        from_number: `+${i}`,
        phone: `+${i}`,
      }),
    );
    const r = computeResults(rows.slice(0, 7), terms, TZ, now);
    expect([r.funnel.captured, r.target, r.days_left, r.met, r.dollars_cents]).toEqual([7, 10, 20, false, null]);
    const done = computeResults(rows, { ...terms, avg_ticket_cents: 45000 }, TZ, now);
    expect([done.met, done.dollars_cents]).toEqual([true, 450000]);
    expect(done.jobs[0].at > done.jobs[9].at).toBe(true); // newest first
  });

  it('without a go-live date: last 30 days, no ring', () => {
    const r = computeResults([call('2026-12-19T20:00:00Z'), call('2026-11-01T20:00:00Z', { from_number: '+9', phone: '+9' })], {}, TZ, now);
    expect([r.funnel.captured, r.target, r.days_left, r.met]).toEqual([1, null, null, false]);
  });
});

describe("results: callbacks (the shop's half of the deal)", () => {
  // 2026-12-11 is a Friday. 10 am Pacific = 18:00Z.
  it('is due by the end of the same business day; after 5 pm or on a weekend, the next business day', () => {
    expect(callbackDue(new Date('2026-12-10T18:00:00Z'), TZ).toISOString()).toBe('2026-12-11T08:00:00.000Z'); // Thu 10 am → end of Thu
    expect(callbackDue(new Date('2026-12-11T02:00:00Z'), TZ).toISOString()).toBe('2026-12-12T08:00:00.000Z'); // Thu 6 pm → end of Fri
    expect(callbackDue(new Date('2026-12-12T02:00:00Z'), TZ).toISOString()).toBe('2026-12-15T08:00:00.000Z'); // Fri 6 pm → end of Mon
    expect(callbackDue(new Date('2026-12-12T20:00:00Z'), TZ).toISOString()).toBe('2026-12-15T08:00:00.000Z'); // Sat noon → end of Mon
  });

  it('on time, late, waiting or overdue; a call to the number or a text to the contact counts, earlier contact does not', () => {
    const terms = { target: 10, go_live: '2026-12-01' };
    const rows = [
      call('2026-12-07T18:00:00Z', { contact_id: 'a', phone: '+15105550001', from_number: '+15105550001' }), // Mon 10 am
      call('2026-12-08T18:00:00Z', { contact_id: 'b', phone: '+15105550002', from_number: '+15105550002' }), // Tue 10 am
      call('2026-12-09T18:00:00Z', { contact_id: 'c', phone: '+15105550003', from_number: '+15105550003' }), // Wed 10 am
      call('2026-12-10T18:00:00Z', { contact_id: 'd', phone: '+15105550004', from_number: '+15105550004' }), // Thu 10 am
    ];
    const outreach = [
      { contact_id: null, phone: '(510) 555-0001', at: '2026-12-07T21:00:00Z' }, // same afternoon, by number
      { contact_id: 'b', phone: '', at: '2026-12-08T10:00:00Z' }, // before the call: does not count
      { contact_id: 'b', phone: '', at: '2026-12-09T17:00:00Z' }, // next day
    ];
    const at = (now: string) => Object.fromEntries(computeResults(rows, terms, TZ, new Date(now), outreach).jobs.map((j) => [j.phone.slice(-1), j.callback]));
    expect(at('2026-12-10T20:00:00Z')).toEqual({ '1': 'on_time', '2': 'late', '3': 'overdue', '4': 'waiting' });
    expect(computeResults(rows, terms, TZ, new Date('2026-12-10T20:00:00Z'), outreach).funnel.called_back).toBe(1);
  });
});

describe('results: Monday summary', () => {
  it('last week in numbers, where the promise stands and who still waits for a call back; no prices, no links', () => {
    const now = new Date('2026-12-14T17:00:00Z'); // Monday 9 am Pacific
    const terms = { target: 10, go_live: '2026-12-01', avg_ticket_cents: 50000 };
    const rows = [
      call('2026-12-05T18:00:00Z', { contact_id: 'old', phone: '+1', from_number: '+1' }), // before last week: ring only
      call('2026-12-08T18:00:00Z', { contact_id: 'a', phone: '+2', from_number: '+2', first_name: 'Ana', last_name: 'Ruiz' }),
      call('2026-12-09T18:00:00Z', { contact_id: 'b', phone: '+3', from_number: '+3', first_name: 'Bo', last_name: 'Lee', vehicle: '2019 Ford F-150' }),
      call('2026-12-10T18:00:00Z', { session_id: null, contact_id: null, status: 'missed', answered: 0, from_number: '+4' }),
    ];
    const outreach = [{ contact_id: 'a', phone: '', at: '2026-12-08T20:00:00Z' }];
    const week = computeResults(rows, terms, TZ, now, outreach, lastWeek(TZ, now));
    const all = computeResults(rows, terms, TZ, now, outreach);
    const text = mondaySummary('Quick Brake', week, all, TZ);
    expect(text).toBe(
      [
        'Quick Brake: your week (Dec 7 to Dec 13)',
        'Missed calls: 3. Answered for you: 2.',
        'Captured jobs: 2. Called back same day: 1 of 2.',
        'Your 30 days: 3 of 10 jobs, 17 days left.',
        'Still waiting for a call back: Bo Lee (2019 Ford F-150), Ana Ruiz (2014 Honda Civic).',
      ].join('\n'),
    );
    expect(text).not.toMatch(/\$|http/);
  });
});

describe('results: API', () => {
  let t: Awaited<ReturnType<typeof startTestApp>>;
  beforeAll(async () => {
    t = await startTestApp();
    await t.setup();
  });
  afterAll(async () => t.close());

  it('a text a person sends counts as a callback; an automatic text never does', async () => {
    const db = t.app.db;
    const loc = t.api.location;
    const tz = t.app.location(loc)!.timezone;
    await t.api.patch(`/api/agency/locations/${loc}/results`, { go_live: ymdInTz(new Date(Date.now() - 2 * 86_400_000), tz), target: 5 });
    const k = (await t.api.post('/api/contacts', { first_name: 'Ana', last_name: 'Ruiz', phone: '+15105550123' })).data;
    const iso = (msAgo: number) => new Date(Date.now() - msAgo).toISOString();
    db.insert('calls', {
      id: 'call1',
      location_id: loc,
      contact_id: k.id,
      direction: 'in',
      from_number: '+15105550123',
      status: 'completed',
      answered: 1,
      started_at: iso(3_600_000),
      updated_at: iso(0),
    });
    db.insert('voice_ai_sessions', {
      id: 'ses1',
      location_id: loc,
      call_id: 'call1',
      call_sid: 'CA1',
      contact_id: k.id,
      vehicle: '2014 Honda Civic',
      problem: 'Brakes grinding',
      started_at: iso(3_600_000),
      last_at: iso(0),
    });
    db.insert('conversations', { id: 'conv1', location_id: loc, contact_id: k.id, last_message_at: iso(0), created_at: iso(0) });
    const text = (id: string, user_id: string | null) =>
      db.insert('messages', {
        id,
        location_id: loc,
        conversation_id: 'conv1',
        contact_id: k.id,
        channel: 'sms',
        direction: 'out',
        body: 'Hi Ana',
        status: 'sent',
        user_id,
        created_at: iso(1_800_000),
      });
    text('auto', null); // e.g. the missed-call text-back
    const job = async () => (await t.api.get('/api/results')).data.jobs.find((j: any) => j.call_id === 'call1');
    expect((await job()).callback).not.toBe('on_time');
    text('human', db.get<{ id: string }>('SELECT id FROM users LIMIT 1')!.id);
    expect(await job()).toMatchObject({ callback: 'on_time', vehicle: '2014 Honda Civic', problem: 'Brakes grinding' });
  });

  it('a login limited to its own records sees only its own callers', async () => {
    const loc = t.api.location;
    await t.api.post('/api/users', { email: 'staff@shop.test', password: 'passwort-3', name: 'Staff', role: 'member', locations: [loc], permissions: ['results'] });
    const r = await t.api.raw('/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json', 'x-pghl': '1' }, body: JSON.stringify({ email: 'staff@shop.test', password: 'passwort-3' }) });
    const cookie = r.headers.get('set-cookie')!.split(';')[0];
    const staff = async () => (await (await t.api.raw('/api/results', { headers: { cookie, 'x-location-id': loc } })).json()).jobs.map((j: any) => j.call_id);
    expect(await staff()).toContain('call1');
    const own = Object.fromEntries(['contacts', 'companies', 'deals', 'tasks', 'conversations'].map((e) => [e, 'own']));
    expect((await t.api.put('/api/sales/access', { enabled: true, unassigned: 'hide', rules: { default: { levels: own } } })).status).toBe(200);
    expect(await staff()).not.toContain('call1');
    expect((await t.api.get('/api/results')).data.jobs.map((j: any) => j.call_id)).toContain('call1'); // the admin still sees everything
    await t.api.put('/api/sales/access', { enabled: false });
  });

  it('the agency sets the terms; the owner reads them but cannot change them', async () => {
    const loc = t.api.location;
    expect((await t.api.patch(`/api/agency/locations/${loc}/results`, { target: 0 })).status).toBe(400);
    expect(
      (
        await t.api.patch(`/api/agency/locations/${loc}/results`, {
          go_live: '12/10/2026',
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await t.api.patch(`/api/agency/locations/${loc}/results`, {
          target: 10,
          go_live: '2026-12-10',
        })
      ).data,
    ).toMatchObject({ target: 10, go_live: '2026-12-10' });
    // the generic settings route drops it, even for an admin
    await t.api.patch('/api/location', {
      settings: { results: { target: 1 } },
    });
    expect((await t.api.get('/api/results')).data.target).toBe(10);

    await t.api.post('/api/users', {
      email: 'owner@shop.test',
      password: 'passwort-1',
      name: 'Owner',
      role: 'member',
      locations: [loc],
      permissions: ['results'],
    });
    await t.api.post('/api/users', {
      email: 'tech@shop.test',
      password: 'passwort-2',
      name: 'Tech',
      role: 'member',
      locations: [loc],
      permissions: ['contacts'],
    });
    const login = async (email: string, password: string) => {
      const r = await t.api.raw('/api/auth/login', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-pghl': '1' },
        body: JSON.stringify({ email, password }),
      });
      const cookie = r.headers.get('set-cookie')!.split(';')[0];
      return (method: string, path: string, body?: unknown) =>
        t.api.raw(path, {
          method,
          headers: {
            'content-type': 'application/json',
            'x-pghl': '1',
            cookie,
            'x-location-id': loc,
          },
          body: body === undefined ? undefined : JSON.stringify(body),
        });
    };
    const owner = await login('owner@shop.test', 'passwort-1');
    expect((await owner('GET', '/api/results')).status).toBe(200);
    // the agency board and the Monday draft are the agency's, not the shop's
    expect((await owner('GET', '/api/agency/results')).status).toBe(403);
    expect((await owner('GET', `/api/agency/locations/${loc}/results/summary`)).status).toBe(403);
    const board = (await t.api.get('/api/agency/results')).data;
    expect(board.find((b: any) => b.id === loc)).toMatchObject({ target: 10, go_live: '2026-12-10' });
    expect((await t.api.get(`/api/agency/locations/${loc}/results/summary`)).data.text).toMatch(/: your week \(/);
    expect(
      (
        await owner('PATCH', `/api/agency/locations/${loc}/results`, {
          target: 1,
        })
      ).status,
    ).toBe(403);
    const tech = await login('tech@shop.test', 'passwort-2');
    expect((await tech('GET', '/api/results')).status).toBe(403);
  });
});
