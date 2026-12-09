import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { computeResults, type CallRow } from '../server/services/results.js';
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
  message: '2014 Civic, grinding brakes',
  summary: '',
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
    expect(r.funnel).toEqual({ missed: 3, caught: 3, captured: 2 });
  });

  it('a call without name, phone or what they need is caught but not captured', () => {
    const r = computeResults(
      [
        call('2026-12-11T20:00:00Z', { first_name: '', last_name: '' }),
        call('2026-12-12T20:00:00Z', { phone: '', from_number: '+2' }),
        call('2026-12-13T20:00:00Z', {
          message: '',
          summary: ' ',
          from_number: '+3',
          phone: '+3',
        }),
      ],
      terms,
      TZ,
      now,
    );
    expect(r.funnel).toEqual({ missed: 3, caught: 3, captured: 0 });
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
    expect(r.funnel).toEqual({ missed: 1, caught: 0, captured: 0 });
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

describe('results: API', () => {
  let t: Awaited<ReturnType<typeof startTestApp>>;
  beforeAll(async () => {
    t = await startTestApp();
    await t.setup();
  });
  afterAll(async () => t.close());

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
