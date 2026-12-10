/**
 * Rodi sales demo: one FICTIONAL US auto shop with 30 days of Meta and Google ad results, leads and won jobs, so the Ads
 * screens can be shown to a prospect without a real ad account. Nothing is sent and no ad platform is called: the ad
 * accounts are written disconnected, so the sync never runs.
 *
 *   node --no-warnings --import tsx scripts/rodi-demo-seed.ts --data-dir ~/hyperlevel-demo [--password <pw>]
 *
 * Refuses a folder that already holds users. Phones use the reserved 555-01xx range, e-mails example.com.
 */
import { randomBytes } from 'node:crypto';
import { resolve } from 'node:path';
import { createApp } from '../server/core/app.js';
import { loadConfig } from '../server/config.js';
import { MODULES } from '../server/modules/index.js';
import { createLocation } from '../server/modules/core.js';
import { hashPassword, id, now } from '../server/core/util.js';
import { installOutboundGuard } from '../server/services/outbound-guard.js';

const args = process.argv.slice(2);
const value = (name: string) => (args.includes(`--${name}`) ? args[args.indexOf(`--${name}`) + 1] : undefined);
const dataDir = value('data-dir');
if (!dataDir) throw new Error('--data-dir is required (never the live data folder)');

const config = { ...loadConfig({ ...process.env, PGHL_DEMO_MODE: '0', PGHL_DATA_DIR: resolve(dataDir) }), tickMs: 0, demoMode: false };
const instance = createApp(config, MODULES);
const { db } = instance.app;
if (db.get('SELECT id FROM users LIMIT 1')) {
  console.error(`${config.dataDir} already has users. Use an empty folder.`);
  await instance.close();
  process.exit(1);
}
installOutboundGuard();

// Deterministic, so every reseed tells the same story.
let s = 20261210;
const rand = () => ((s = (s * 1103515245 + 12345) >>> 0) / 4294967296);
const pick = <T>(l: readonly T[]) => l[Math.floor(rand() * l.length)];
const daysAgo = (d: number, h = 12) => {
  const t = new Date(Date.now() - d * 864e5);
  t.setHours(h, Math.floor(rand() * 60), 0, 0);
  return t.toISOString();
};

const email = 'demo@example.com';
const password = value('password') || randomBytes(6).toString('base64url');
const uid = id();
db.insert('users', { id: uid, email, name: 'Demo Admin', password_hash: hashPassword(password), role: 'admin', locations: [], created_at: now() });
// Already set up: no first-run "What do you do?" popup over the demo.
db.insert('user_prefs', { user_id: uid, data: { asked: true, goal_asked: true }, updated_at: now() });

const loc = createLocation(db, 'Example Auto Repair', 'America/Los_Angeles', {
  email: 'service@example.com',
  phone: '+15105550100',
  address: '100 Example Ave, Fremont, CA 94538',
  settings: { email: { provider: 'log' }, sms: { provider: 'log' }, currency: 'USD' },
});
const L = loc.id;
const stages = ['New lead', 'Called back', 'Booked', 'Quoted', 'Won'].map((name) => ({ id: id(8), name }));
const pipeline = db.get<{ id: string }>('SELECT id FROM pipelines WHERE location_id = ?', L)!;
db.run('UPDATE pipelines SET name = ?, stages = ? WHERE id = ?', 'Repair jobs', JSON.stringify(stages), pipeline.id);

// campaign name = utm_campaign, so the report joins spend to CRM leads; per day: spend $, ctr, cpc $, platform leads/day.
const CAMPAIGNS = [
  { platform: 'meta', source: 'facebook', medium: 'paid_social', id: '120210000000001', name: 'Brake check special', spend: 22, cpc: 1.4, leadRate: 0.12, job: [180, 620] },
  { platform: 'meta', source: 'facebook', medium: 'paid_social', id: '120210000000002', name: 'Check engine light lead form', spend: 15, cpc: 1.1, leadRate: 0.09, job: [120, 900] },
  { platform: 'google', source: 'google', medium: 'cpc', id: '21000000001', name: 'Auto repair near me', spend: 30, cpc: 4.2, leadRate: 0.16, job: [150, 1400] },
] as const;

const FIRST = ['Maria', 'James', 'Luis', 'Ashley', 'David', 'Priya', 'Kevin', 'Sofia', 'Tom', 'Grace', 'Carlos', 'Nina', 'Ryan', 'Jasmine', 'Omar'];
const LAST = ['Lopez', 'Nguyen', 'Smith', 'Patel', 'Garcia', 'Kim', 'Brown', 'Chen', 'Reyes', 'Johnson'];
const WORK = ['Brake pads and rotors', 'Check engine light diagnosis', 'AC recharge', 'Timing belt', 'Alternator', 'Suspension noise', 'Oil leak'];
let phone = 0;
let invoiceNo = 0;

for (const c of CAMPAIGNS) {
  db.insert('ads_remote', { location_id: L, platform: c.platform, campaign_id: c.id, name: c.name, status: 'active', raw_status: 'ACTIVE', objective: c.platform === 'meta' ? 'OUTCOME_LEADS' : 'SEARCH', budget_cents: c.spend * 100, budget_type: 'daily', updated_at: now() });
  for (let d = 29; d >= 0; d--) {
    const spend = c.spend * (0.8 + rand() * 0.4);
    const clicks = Math.round(spend / c.cpc);
    const leads = Math.round(clicks * c.leadRate * (0.6 + rand() * 0.8));
    const date = daysAgo(d).slice(0, 10);
    db.run(
      `INSERT INTO ads_daily (location_id, platform, campaign_id, campaign_name, date, spend_cents, impressions, clicks, leads, currency, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'USD', ?)`,
      L, c.platform, c.id, c.name, date, Math.round(spend * 100), Math.round(clicks / (0.012 + rand() * 0.01)), clicks, leads, now(),
    );
    // CRM leads: most platform leads become contacts; about one in four turns into a paid job.
    for (let i = 0; i < leads; i++) {
      if (rand() < 0.2) continue;
      const at = daysAgo(d, 8 + Math.floor(rand() * 10));
      const first = pick(FIRST);
      const last = pick(LAST);
      const cid = id();
      db.insert('contacts', { id: cid, location_id: L, first_name: first, last_name: last, email: `${first}.${last}.${phone}@example.com`.toLowerCase(), phone: `+1510555${String(100 + (phone++ % 100)).padStart(4, '0')}`, source: c.platform === 'meta' ? 'Facebook ad' : 'Google ad', created_at: at, updated_at: at, last_activity_at: at });
      db.insert('attribution_contacts', { contact_id: cid, location_id: L, first_source: c.source, first_medium: c.medium, first_campaign: c.name, first_at: at, last_source: c.source, last_medium: c.medium, last_campaign: c.name, last_at: at, touches: 1, updated_at: at });
      const won = rand() < 0.25;
      const stage = won ? stages[4] : pick(stages.slice(0, 4));
      const value = Math.round(c.job[0] + rand() * (c.job[1] - c.job[0])); // whole dollars (opportunities.value is not cents)
      const closed = won ? new Date(Math.min(Date.now(), new Date(at).getTime() + (1 + rand() * 4) * 864e5)).toISOString() : null;
      const work = pick(WORK);
      db.insert('opportunities', { id: id(), location_id: L, pipeline_id: pipeline.id, stage_id: stage.id, contact_id: cid, name: `${first} ${last}: ${work}`, value, currency: 'USD', status: won ? 'won' : 'open', source: c.name, created_at: at, updated_at: closed ?? at, stage_changed_at: closed ?? at, closed_at: closed });
      // Attribution revenue and Ads ROAS count paid invoices only, so every won job is invoiced and paid on close.
      if (closed) {
        const cents = value * 100;
        const items = [{ name: work, qty: 1, price_cents: cents, tax_rate: 0 }];
        db.insert('invoices', { id: id(), location_id: L, kind: 'invoice', number: `INV-${1001 + invoiceNo++}`, contact_id: cid, title: work, items, currency: 'USD', subtotal_cents: cents, total_cents: cents, paid_cents: cents, status: 'paid', public_token: randomBytes(12).toString('base64url'), issued_at: closed, due_at: closed, sent_at: closed, paid_at: closed, finalised_at: closed, created_at: closed, updated_at: closed });
      }
    }
  }
}

const count = (t: string) => Number(db.get(`SELECT COUNT(*) n FROM ${t} WHERE location_id = ?`, L)?.n ?? 0);
console.log(`Rodi demo in ${config.dataDir}`);
console.log(`  Login: ${email} / ${password}`);
console.log(`  ${loc.name}: ${count('contacts')} leads, ${count('opportunities')} deals, ${count('invoices')} paid invoices, ${CAMPAIGNS.length} campaigns x 30 days`);
await instance.close();
process.exit(0);
