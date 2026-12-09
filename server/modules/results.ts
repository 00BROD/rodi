import type { LocationRow, Module } from '../core/app.js';
import { visibleLocations } from '../core/permissions.js';
import { bad, notFound } from '../core/http.js';
import { sealSettings } from '../core/secrets.js';
import { contactScopeClause, resolve } from '../services/record-access.js';
import { computeResults, lastWeek, mondaySummary, type CallRow, type Outreach, type ResultsSettings } from '../services/results.js';

const DAY = 86_400_000;

/**
 * Results: the guarantee view (docs/RODI-RESULTS.md). The owner reads it (area "results"); the terms (target, go-live date,
 * average ticket) are set by the agency only, so the number the shop is promised cannot be changed from the shop's login.
 */
export const resultsModule: Module = {
  name: 'results',
  register(app) {
    const { db, router } = app;

    /** Inbound calls and the shop's outreach since `since`, limited to what `scope` may see. */
    const load = (locId: string, since: number, scope?: { sql: string; params: unknown[] }) => {
      const at = new Date(since).toISOString();
      const rows = db.all<CallRow>(
        `SELECT c.id, c.from_number, c.status, c.answered, c.started_at, s.id AS session_id, s.contact_id,
                k.first_name, k.last_name, k.phone, s.vehicle, s.problem
         FROM calls c
         LEFT JOIN voice_ai_sessions s ON s.call_id = c.id
         LEFT JOIN contacts k ON k.id = s.contact_id
         WHERE c.location_id = ? AND c.direction = 'in' AND c.started_at >= ?${scope ? ` AND ${scope.sql}` : ''}`,
        locId,
        at,
        ...((scope?.params ?? []) as any[]),
      );
      // Reaching out after a job: any outbound call, or a text a person sent (user_id set; automatic texts never count).
      const outreach = db.all<Outreach>(
        `SELECT contact_id, to_number AS phone, started_at AS at FROM calls WHERE location_id = ? AND direction = 'out' AND started_at >= ?
         UNION ALL
         SELECT contact_id, '' AS phone, created_at AS at FROM messages
         WHERE location_id = ? AND direction = 'out' AND user_id IS NOT NULL AND channel <> 'call' AND created_at >= ?`,
        locId,
        at,
        locId,
        at,
      );
      return { rows, outreach };
    };
    /** The guarantee window's results for one client (and, on request, last week's). */
    const resultsOf = (loc: LocationRow, scope?: { sql: string; params: unknown[] }) => {
      const s: ResultsSettings = loc.settings.results ?? {};
      const now = new Date();
      // ponytail: fetch from the earlier of go-live and 31 days back (+1 day of time-zone slack); compute cuts the exact window.
      const { rows, outreach } = load(loc.id, Math.min(now.getTime() - 31 * DAY, s.go_live ? Date.parse(s.go_live) - DAY : Infinity), scope);
      return {
        s,
        guarantee: computeResults(rows, s, loc.timezone, now, outreach),
        week: () => computeResults(rows, s, loc.timezone, now, outreach, lastWeek(loc.timezone, now)),
      };
    };

    router.get('/api/results', 'location', (ctx) => {
      // A login limited to its own records sees only its own callers (record access, services/record-access.ts).
      return resultsOf(app.location(ctx.locationId)!, contactScopeClause(resolve(app, ctx), 's.contact_id')).guarantee;
    });

    // The agency's board: every client's promise at a glance, the ones at risk first (most jobs still needed per day left).
    // ponytail: two queries per client; fine for tens of clients, cache with db.memo when it reaches hundreds.
    router.get('/api/agency/results', 'admin', (ctx) => {
      const ids = visibleLocations(app, ctx.user, db.all<{ id: string }>('SELECT id FROM locations ORDER BY name')).map((l) => l.id);
      return ids
        .map((id) => {
          const loc = app.location(id)!;
          const { guarantee: r } = resultsOf(loc);
          const behind = r.target !== null && !r.met && r.days_left !== null ? (r.target - r.funnel.captured) / Math.max(1, r.days_left) : -1;
          return {
            id, name: loc.name, target: r.target, go_live: r.go_live, days_left: r.days_left, met: r.met, ...r.funnel,
            overdue: r.jobs.filter((j) => j.callback === 'overdue').length, behind,
          };
        })
        .sort((a, b) => b.behind - a.behind || a.name.localeCompare(b.name));
    });

    router.get('/api/agency/locations/:id/results/summary', 'admin', (ctx) => {
      const loc = app.location(ctx.params.id);
      if (!loc) throw notFound();
      const r = resultsOf(loc);
      return { text: mondaySummary(loc.name, r.week(), r.guarantee, loc.timezone) };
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
