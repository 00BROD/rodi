import type { App, Module } from '../core/app.js';
import { HttpError, bad, notFound } from '../core/http.js';
import { now } from '../core/util.js';

/**
 * One tracking number per ad campaign (docs/RODI-AD-NUMBERS.md): the number's labels name the campaign, so every call on it
 * is stamped with the campaign (telephony-dni.ts), and the campaign shows its calls since the link. A released number rests
 * 30 days before it can serve another campaign, so late callers from the old ad are not credited to the new one.
 * Never buys a number.
 */
const REST_MS = 30 * 86_400_000;

interface NumberRow {
  id: string;
  number: string;
  label: string;
  ad_campaign_id: string | null;
  linked_at: string | null;
  rest_until: string | null;
}

/** Unlinks numbers whose campaign no longer exists (a deleted draft); they start their rest now. */
function releaseOrphans(app: App, locationId: string) {
  const t = now();
  app.db.run(
    `UPDATE phone_numbers SET ad_campaign_id = NULL, rest_until = ?, updated_at = ?
     WHERE location_id = ? AND ad_campaign_id IS NOT NULL AND ad_campaign_id NOT IN (SELECT id FROM ads_campaigns WHERE location_id = ?)`,
    new Date(Date.now() + REST_MS).toISOString(),
    t,
    locationId,
    locationId,
  );
}

export const adNumbersModule: Module = {
  name: 'ad-numbers',
  migrations: [
    [
      '001-link',
      `ALTER TABLE phone_numbers ADD COLUMN ad_campaign_id TEXT;
       ALTER TABLE phone_numbers ADD COLUMN linked_at TEXT;
       ALTER TABLE phone_numbers ADD COLUMN rest_until TEXT;
       CREATE UNIQUE INDEX phone_numbers_ad_campaign ON phone_numbers(ad_campaign_id) WHERE ad_campaign_id IS NOT NULL;`,
    ],
  ],
  register(app) {
    const { db, router } = app;
    const campaign = (loc: string, id: string) => {
      const c = db.get<{ id: string; name: string; platform: string }>('SELECT id, name, platform FROM ads_campaigns WHERE id = ? AND location_id = ?', id, loc);
      if (!c) throw notFound();
      return c;
    };
    const free = (loc: string) =>
      db.all<NumberRow>(
        `SELECT id, number, label, ad_campaign_id, linked_at, rest_until FROM phone_numbers
         WHERE location_id = ? AND kind = 'tracking' AND status = 'active' AND pool_id IS NULL AND ad_campaign_id IS NULL
           AND (rest_until IS NULL OR rest_until <= ?) ORDER BY number`,
        loc,
        new Date().toISOString(),
      );

    /** Every campaign's number and its calls since the link (all, missed, captured jobs with vehicle and problem). */
    router.get('/api/ads/campaign-numbers', 'location', (ctx) => {
      releaseOrphans(app, ctx.locationId);
      const linked = db.all<NumberRow & { calls: number; missed: number; captured: number }>(
        `SELECT n.id, n.number, n.label, n.ad_campaign_id, n.linked_at, n.rest_until,
                COUNT(c.id) AS calls,
                COALESCE(SUM(c.answered = 0 OR c.reason = 'ai'), 0) AS missed,
                COALESCE(SUM(s.vehicle <> '' AND s.problem <> '' AND s.contact_id IS NOT NULL), 0) AS captured
         FROM phone_numbers n
         LEFT JOIN calls c ON c.tracking_number_id = n.id AND c.direction = 'in' AND c.started_at >= n.linked_at
         LEFT JOIN voice_ai_sessions s ON s.call_id = c.id
         WHERE n.location_id = ? AND n.ad_campaign_id IS NOT NULL
         GROUP BY n.id`,
        ctx.locationId,
      );
      return { campaigns: linked, free: free(ctx.locationId).map(({ id, number, label }) => ({ id, number, label })) };
    });

    /** Links a number: the one given, or the first free tracking number. Labels it with the campaign. */
    router.put('/api/ads/campaigns/:id/number', 'location', (ctx) => {
      const c = campaign(ctx.locationId, ctx.params.id);
      releaseOrphans(app, ctx.locationId);
      if (db.get('SELECT 1 FROM phone_numbers WHERE ad_campaign_id = ?', c.id)) throw new HttpError(409, 'This campaign already has a number. Unlink it first.');
      const pool = free(ctx.locationId);
      const wanted = ctx.body?.number_id ? String(ctx.body.number_id) : '';
      const n = wanted ? pool.find((x) => x.id === wanted) : pool[0];
      if (!n) {
        if (wanted) throw bad('That number is not a free tracking number (in use, resting after another campaign, or not a tracking number).');
        throw new HttpError(409, 'No free tracking number. Buy one under Calls → Numbers (you confirm the monthly charge there).');
      }
      const t = now();
      db.run(
        `UPDATE phone_numbers SET ad_campaign_id = ?, linked_at = ?, rest_until = NULL, source = ?, medium = 'paid', campaign = ?, updated_at = ? WHERE id = ?`,
        c.id,
        t,
        c.platform,
        c.name.slice(0, 200),
        t,
        n.id,
      );
      return { id: n.id, number: n.number, linked_at: t };
    });

    /** Unlinks: the number keeps the campaign's labels during its 30-day rest, so late callers still count for the old ad. */
    router.delete('/api/ads/campaigns/:id/number', 'location', (ctx) => {
      const c = campaign(ctx.locationId, ctx.params.id);
      const rest = new Date(Date.now() + REST_MS).toISOString();
      const r = db.run('UPDATE phone_numbers SET ad_campaign_id = NULL, rest_until = ?, updated_at = ? WHERE ad_campaign_id = ? AND location_id = ?', rest, now(), c.id, ctx.locationId);
      if (!r.changes) throw notFound();
      return { ok: true, rest_until: rest };
    });
  },
};
