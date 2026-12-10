import type { Module } from '../core/app.js';
import { parseRows } from '../core/db.js';
import { registerTriggers, type TriggerMeta } from '../services/wfx-kit.js';
import { processRun, startWorkflow } from '../services/workflow-engine.js';

/**
 * Rodi: workflow trigger "Deal idle" (docs/RODI-DEAL-IDLE.md). Starts a workflow for the contact of an open deal that has not been
 * touched for N days, optionally only in one pipeline or stage. A touch is a stage change or any edit of the deal (updated_at).
 * Fires once per idle stretch: the key is the deal plus its last touch, so a touched deal that goes quiet again fires again.
 */

const TYPE = 'opportunity.idle';
const TICK_MS = 60 * 60_000; // ponytail: hourly; idle is measured in days, so up to an hour late is fine.

const TRIGGERS: TriggerMeta[] = [
  {
    type: TYPE,
    label: 'Deal idle',
    category: 'sales',
    summary: 'An open deal has not been touched (stage change or edit) for a number of days.',
    doc: 'Starts once per quiet stretch for the contact of the deal. {{event.opportunity_id}}, {{event.idle_days}}, {{event.stage_id}}, {{event.pipeline_id}}. A touch (stage change or edit) starts a new stretch. Typical: a task to call the owner, or a follow-up text.',
    fields: [
      { key: 'days', label: 'Days without a touch', type: 'number', default: 7 },
      { key: 'pipeline_id', label: 'Pipeline', type: 'pipeline', help: 'Empty = any.' },
      { key: 'stage_id', label: 'Stage', type: 'stage', help: 'Empty = any.' },
    ],
    sample: { opportunity_id: 'o1', idle_days: 7, pipeline_id: 'p1', stage_id: 's2' },
    keywords: 'deal idle stale quiet untouched opportunity follow up pipeline',
  },
];

interface IdleCfg {
  days: number;
  pipeline_id?: string;
  stage_id?: string;
}
export interface IdleDeal {
  id: string;
  contact_id: string;
  pipeline_id: string;
  stage_id: string;
  touched: string;
  idle_days: number;
}

const DAY = 864e5;
const clampDays = (v: unknown) => Math.min(90, Math.max(1, Math.floor(Number(v) || 7)));

/** Mon-Sat, 9:00 to 17:00 in the shop's time zone (Sunday is not a business day). */
export function openHour(at: Date, timeZone: string): boolean {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', { timeZone, weekday: 'short', hour: 'numeric', hourCycle: 'h23' }).formatToParts(at).map((x) => [x.type, x.value]),
  );
  return p.weekday !== 'Sun' && +p.hour >= 9 && +p.hour < 17;
}

/** Last touch of a deal: the later of its stage change and its last edit. */
const TOUCH = `MAX(COALESCE(stage_changed_at, ''), updated_at)`;

/** Open deals of a location untouched for at least cfg.days (1-90) at `now`. */
export function idleDeals(db: Parameters<Module['register']>[0]['db'], locationId: string, cfg: IdleCfg, now: Date): IdleDeal[] {
  const before = new Date(now.getTime() - clampDays(cfg.days) * DAY).toISOString();
  const where = ['location_id = ?', `status = 'open'`, `${TOUCH} <= ?`];
  const args: string[] = [locationId, before];
  if (cfg.pipeline_id) (where.push('pipeline_id = ?'), args.push(cfg.pipeline_id));
  if (cfg.stage_id) (where.push('stage_id = ?'), args.push(cfg.stage_id));
  return db
    .all<Omit<IdleDeal, 'idle_days'>>(
      `SELECT id, contact_id, pipeline_id, stage_id, ${TOUCH} AS touched FROM opportunities WHERE ${where.join(' AND ')}`,
      ...args,
    )
    .map((d) => ({ ...d, idle_days: Math.floor((now.getTime() - Date.parse(d.touched)) / 864e5) }));
}

export async function runDealIdle(app: Parameters<Module['register']>[0], at = new Date()) {
  const flows = parseRows(app.db.all(`SELECT * FROM workflows WHERE status = 'active' AND json_extract(trigger, '$.type') = 'opportunity.idle'`), [
    'steps',
    'trigger',
    'settings',
  ]);
  let started = 0;
  for (const wf of flows) {
    const loc = app.location(wf.location_id);
    // A follow-up may text the shop: nothing starts outside its business hours (Mon-Sat 9-17, shop time). The deal waits for the next open hour.
    if (!loc || !openHour(at, loc.timezone || 'America/Los_Angeles')) continue;
    const cfg = wf.trigger.config ?? {};
    const live = Date.parse(wf.updated_at);
    for (const d of idleDeals(app.db, wf.location_id, cfg, at)) {
      // Backlog guard: a deal already idle before the workflow went live (or was last saved) never fires, so switching the trigger on
      // over an old pipeline does not release a wave of follow-ups. It fires again once it is touched and goes quiet.
      if (Date.parse(d.touched) + clampDays(cfg.days) * DAY < live) continue;
      const fresh = app.db.run(
        'INSERT OR IGNORE INTO deal_idle_fires (workflow_id, opportunity_id, touched, created_at) VALUES (?, ?, ?, ?)',
        wf.id,
        d.id,
        d.touched,
        at.toISOString(),
      ).changes;
      if (!fresh) continue;
      // The same contact can come back for a new quiet stretch (or another deal), so re-entry is always allowed here.
      const rid = startWorkflow(app, { ...wf, settings: { ...wf.settings, allow_reentry: true } }, d.contact_id, {
        opportunity_id: d.id,
        idle_days: d.idle_days,
        pipeline_id: d.pipeline_id,
        stage_id: d.stage_id,
      });
      console.log(JSON.stringify({ at: at.toISOString(), event: 'deal_idle', workflow: wf.id, opportunity: d.id, idle_days: d.idle_days, started: !!rid }));
      if (rid) {
        started++;
        await processRun(app, rid);
      }
    }
  }
  return started;
}

export const dealIdleModule: Module = {
  name: 'deal-idle',
  migrations: [
    [
      '001-init',
      `CREATE TABLE deal_idle_fires (
        workflow_id TEXT NOT NULL REFERENCES workflows(id) ON DELETE CASCADE, opportunity_id TEXT NOT NULL REFERENCES opportunities(id) ON DELETE CASCADE,
        touched TEXT NOT NULL, created_at TEXT NOT NULL, PRIMARY KEY (workflow_id, opportunity_id, touched)
      );`,
    ],
  ],
  register(app) {
    registerTriggers(app, TRIGGERS);
    let last = 0;
    app.onTick(async () => {
      if (Date.now() - last < TICK_MS) return;
      last = Date.now();
      await runDealIdle(app);
    });
  },
};
