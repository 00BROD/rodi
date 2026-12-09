import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startTestApp } from './helpers.js';

let t: Awaited<ReturnType<typeof startTestApp>>;
let loc = '';
const iso = (msFromNow = 0) => new Date(Date.now() + msFromNow).toISOString();
const DAY = 86_400_000;

beforeAll(async () => {
  t = await startTestApp();
  await t.setup();
  loc = t.api.location;
  const db = t.app.db;
  for (const [id, name, platform] of [['camp1', 'Brakes winter', 'meta'], ['camp2', 'Oil change', 'google'], ['camp3', 'Tires', 'meta']])
    db.insert('ads_campaigns', { id, location_id: loc, platform, kind: 'standard', name, goal: 'leads', status: 'draft', created_at: iso(), updated_at: iso() });
  for (const [id, number, kind] of [['n1', '+15105550101', 'tracking'], ['n2', '+15105550102', 'tracking'], ['main', '+15105550100', 'main']])
    db.insert('phone_numbers', { id, location_id: loc, number, kind, created_at: iso(), updated_at: iso() });
});
afterAll(async () => t.close());

const numberOf = (id: string) => t.app.db.get<any>('SELECT * FROM phone_numbers WHERE id = ?', id)!;
const board = async () => (await t.api.get('/api/ads/campaign-numbers')).data;

describe('ad numbers (modules/ad-numbers.ts)', () => {
  it('links the first free tracking number and labels it with the campaign; a busy or main number is refused', async () => {
    const r = await t.api.put('/api/ads/campaigns/camp1/number', {});
    expect(r.data).toMatchObject({ id: 'n1', number: '+15105550101' });
    expect(numberOf('n1')).toMatchObject({ ad_campaign_id: 'camp1', source: 'meta', medium: 'paid', campaign: 'Brakes winter' });
    expect((await t.api.put('/api/ads/campaigns/camp1/number', {})).status).toBe(409); // one number per campaign
    expect((await t.api.put('/api/ads/campaigns/camp2/number', { number_id: 'n1' })).status).toBe(400); // in use
    expect((await t.api.put('/api/ads/campaigns/camp2/number', { number_id: 'main' })).status).toBe(400); // not a tracking number
    expect((await t.api.put('/api/ads/campaigns/camp2/number', { number_id: 'n2' })).data.id).toBe('n2');
  });

  it('never buys: with no free number it says where to buy one', async () => {
    const before = t.app.db.get<{ n: number }>('SELECT COUNT(*) AS n FROM phone_numbers')!.n;
    const r = await t.api.put('/api/ads/campaigns/camp3/number', {});
    expect(r.status).toBe(409);
    expect(r.data.error).toContain('Buy one');
    expect(t.app.db.get<{ n: number }>('SELECT COUNT(*) AS n FROM phone_numbers')!.n).toBe(before);
  });

  it('counts calls only since the link: all, missed, captured jobs', async () => {
    const db = t.app.db;
    const call = (id: string, at: string, o: Record<string, unknown> = {}) =>
      db.insert('calls', { id, location_id: loc, direction: 'in', from_number: '+15105550199', status: 'completed', answered: 1, started_at: at, updated_at: at, tracking_number_id: 'n1', ...o });
    call('before', iso(-DAY)); // before the link: belonged to something else
    call('ok', iso(1000));
    call('missed', iso(2000), { answered: 0, status: 'missed' });
    call('ai', iso(3000), { reason: 'ai' });
    const k = (await t.api.post('/api/contacts', { first_name: 'Ana', phone: '+15105550199' })).data;
    db.insert('voice_ai_sessions', { id: 's1', location_id: loc, call_id: 'ai', call_sid: 'CA1', contact_id: k.id, vehicle: '2014 Honda Civic', problem: 'Brakes', started_at: iso(3000), last_at: iso(3000) });
    const c = (await board()).campaigns.find((x: any) => x.ad_campaign_id === 'camp1');
    expect(c).toMatchObject({ number: '+15105550101', calls: 3, missed: 2, captured: 1 });
  });

  it('unlinking rests the number 30 days with the old labels; then it is free again', async () => {
    const r = await t.api.del('/api/ads/campaigns/camp2/number');
    expect(Date.parse(r.data.rest_until) - Date.now()).toBeGreaterThan(29 * DAY);
    expect(numberOf('n2')).toMatchObject({ ad_campaign_id: null, campaign: 'Oil change' }); // late callers still count for the old ad
    expect((await board()).free).toEqual([]);
    expect((await t.api.put('/api/ads/campaigns/camp3/number', { number_id: 'n2' })).status).toBe(400);
    t.app.db.run('UPDATE phone_numbers SET rest_until = ? WHERE id = ?', iso(-1000), 'n2');
    expect((await board()).free.map((n: any) => n.id)).toEqual(['n2']);
  });

  it('a deleted draft campaign frees its number, which starts its rest', async () => {
    expect((await t.api.del('/api/ads/campaigns/camp1')).status).toBe(200);
    const b = await board();
    expect(b.campaigns.find((x: any) => x.ad_campaign_id === 'camp1')).toBeUndefined();
    expect(Date.parse(numberOf('n1').rest_until)).toBeGreaterThan(Date.now() + 29 * DAY);
  });

  it('needs the campaigns area', async () => {
    await t.api.post('/api/users', { email: 'tech@shop.test', password: 'passwort-2', name: 'Tech', role: 'member', locations: [loc], permissions: ['contacts'] });
    const r = await t.api.raw('/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json', 'x-pghl': '1' }, body: JSON.stringify({ email: 'tech@shop.test', password: 'passwort-2' }) });
    const cookie = r.headers.get('set-cookie')!.split(';')[0];
    const as = (method: string, path: string) => t.api.raw(path, { method, headers: { 'content-type': 'application/json', 'x-pghl': '1', cookie, 'x-location-id': loc }, body: method === 'GET' ? undefined : '{}' });
    expect((await as('GET', '/api/ads/campaign-numbers')).status).toBe(403);
    expect((await as('PUT', '/api/ads/campaigns/camp3/number')).status).toBe(403);
  });
});
