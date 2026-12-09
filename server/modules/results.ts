import type { Module } from '../core/app.js';
import { bad, notFound } from '../core/http.js';
import { sealSettings } from '../core/secrets.js';
import { contactScopeClause, resolve } from '../services/record-access.js';
import { computeResults, type CallRow, type Outreach, type ResultsSettings } from '../services/results.js';

const DAY = 86_400_000;

/**
 * Results: the guarantee view (docs/RODI-RESULTS.md). The owner reads it (area "results"); the terms (target, go-live date,
 * average ticket) are set by the agency only, so the number the shop is promised cannot be changed from the shop's login.
 */
export const resultsModule: Module = {
  name: 'results',
  register(app) {
    const { db, router } = app;

    router.get('/api/results', 'location', (ctx) => {
      const loc = app.location(ctx.locationId)!;
      const s: ResultsSettings = loc.settings.results ?? {};
      // ponytail: fetch from the earlier of go-live and 30 days back (+1 day of time-zone slack); compute cuts the exact window.
      // A login limited to its own records sees only its own callers (record access, services/record-access.ts).
      const scope = contactScopeClause(resolve(app, ctx), 's.contact_id');
      const since = Math.min(Date.now() - 31 * DAY, s.go_live ? Date.parse(s.go_live) - DAY : Infinity);
      const rows = db.all<CallRow>(
        `SELECT c.id, c.from_number, c.status, c.answered, c.started_at, s.id AS session_id, s.contact_id,
                k.first_name, k.last_name, k.phone, s.vehicle, s.problem
         FROM calls c
         LEFT JOIN voice_ai_sessions s ON s.call_id = c.id
         LEFT JOIN contacts k ON k.id = s.contact_id
         WHERE c.location_id = ? AND c.direction = 'in' AND c.started_at >= ?${scope ? ` AND ${scope.sql}` : ''}`,
        ctx.locationId,
        new Date(since).toISOString(),
        ...(scope?.params ?? []),
      );
      // Reaching out after a job: any outbound call, or a text a person sent (user_id set; automatic texts never count).
      const outreach = db.all<Outreach>(
        `SELECT contact_id, to_number AS phone, started_at AS at FROM calls WHERE location_id = ? AND direction = 'out' AND started_at >= ?
         UNION ALL
         SELECT contact_id, '' AS phone, created_at AS at FROM messages
         WHERE location_id = ? AND direction = 'out' AND user_id IS NOT NULL AND channel <> 'call' AND created_at >= ?`,
        ctx.locationId,
        new Date(since).toISOString(),
        ctx.locationId,
        new Date(since).toISOString(),
      );
      return computeResults(rows, s, loc.timezone, new Date(), outreach);
    });

    router.patch('/api/agency/locations/:id/results', 'admin', (ctx) => {
      const loc = app.location(ctx.params.id);
      if (!loc) throw notFound();
      const b = ctx.body ?? {};
      const next: ResultsSettings = { ...(loc.settings.results ?? {}) };
      if (b.target !== undefined) {
        const n = Number(b.target);
        if (b.target !== null && (!Number.isInteger(n) || n < 1 || n > 1000)) throw bad('target: whole number 1 to 1000');
        next.target = b.target === null ? undefined : n;
      }
      if (b.go_live !== undefined) {
        if (b.go_live !== null && !(/^\d{4}-\d{2}-\d{2}$/.test(String(b.go_live)) && !Number.isNaN(Date.parse(String(b.go_live)))))
          throw bad('go_live: YYYY-MM-DD');
        next.go_live = b.go_live === null ? undefined : String(b.go_live);
      }
      if (b.avg_ticket_cents !== undefined) {
        const n = Number(b.avg_ticket_cents);
        if (b.avg_ticket_cents !== null && (!Number.isInteger(n) || n < 0 || n > 10_000_000)) throw bad('avg_ticket_cents: whole cents 0 to 10,000,000');
        next.avg_ticket_cents = b.avg_ticket_cents === null ? undefined : n;
      }
      const settings = { ...loc.settings, results: next };
      db.update('locations', loc.id, {
        settings: sealSettings(app, settings).value,
      });
      return next;
    });
  },
};
