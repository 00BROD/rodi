import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { idleDeals, runDealIdle } from '../server/modules/deal-idle.js';
import { newApp, type T } from './wfx-helpers.js';

/** Rodi: "Deal idle" workflow trigger (docs/RODI-DEAL-IDLE.md). */
describe('deal idle trigger', () => {
  let t: T;
  let pipe: any;
  const DAY = 864e5;
  const NOW = new Date('2026-12-20T12:00:00Z');
  const ago = (days: number) => new Date(NOW.getTime() - days * DAY).toISOString();
  const runs = (wfId: string) => t.app.db.all<any>('SELECT contact_id FROM workflow_runs WHERE workflow_id = ?', wfId).map((r) => r.contact_id);
  const deal = async (email: string, touchedDaysAgo: number, stage?: string) => {
    const o = (await t.api.post('/api/opportunities', { pipeline_id: pipe.id, contact: { email, first_name: 'Shop' }, name: email, value: 749 })).data;
    if (stage) t.app.db.run('UPDATE opportunities SET stage_id = ? WHERE id = ?', stage, o.id);
    t.app.db.run('UPDATE opportunities SET updated_at = ?, stage_changed_at = ? WHERE id = ?', ago(touchedDaysAgo), ago(touchedDaysAgo), o.id);
    return o;
  };
  const flow = async (config: Record<string, unknown>) => {
    const wf = (
      await t.api.post('/api/workflows', {
        name: `Idle ${Math.random()}`,
        trigger: { type: 'opportunity.idle', config },
        steps: [{ type: 'set_variable', rows: [{ name: 'x', value: '1' }] }],
      })
    ).data;
    expect((await t.api.patch(`/api/workflows/${wf.id}`, { status: 'active' })).status).toBe(200);
    return wf;
  };
  const pause = (wf: any) => t.app.db.run(`UPDATE workflows SET status = 'paused' WHERE id = ?`, wf.id);

  beforeAll(async () => {
    t = await newApp();
    pipe = (await t.api.post('/api/pipelines', { name: 'Sales', stages: ['Owner reached', 'Audit booked', 'Lost'] })).data;
  });
  afterAll(() => t?.close?.());

  it('a deal untouched N days fires once', async () => {
    const o = await deal('quiet@shop.example', 8);
    const wf = await flow({ days: 7 });
    expect(await runDealIdle(t.app, NOW)).toBe(1);
    expect(await runDealIdle(t.app, new Date(NOW.getTime() + 3600_000))).toBe(0);
    expect(runs(wf.id)).toEqual([o.contact_id]);
    pause(wf);
  });

  it('a touched deal does not fire', async () => {
    await deal('busy@shop.example', 2);
    const wf = await flow({ days: 7 });
    t.app.db.run(`UPDATE opportunities SET status = 'won' WHERE name = 'quiet@shop.example'`);
    expect(await runDealIdle(t.app, NOW)).toBe(0);
    expect(runs(wf.id)).toEqual([]);
    expect(idleDeals(t.app.db, t.app.db.get<any>('SELECT location_id FROM workflows WHERE id = ?', wf.id).location_id, { days: 7 }, NOW)).toEqual([]);
    t.app.db.run(`UPDATE opportunities SET status = 'won' WHERE name = 'busy@shop.example'`);
    pause(wf);
  });

  it('touch then idle again fires again', async () => {
    const o = await deal('again@shop.example', 10);
    const wf = await flow({ days: 7 });
    expect(await runDealIdle(t.app, NOW)).toBe(1);
    // an edit now starts a new stretch: quiet 2 days is not enough, 8 days is
    t.app.db.run('UPDATE opportunities SET updated_at = ? WHERE id = ?', NOW.toISOString(), o.id);
    expect(await runDealIdle(t.app, new Date(NOW.getTime() + 2 * DAY))).toBe(0);
    expect(await runDealIdle(t.app, new Date(NOW.getTime() + 8 * DAY))).toBe(1);
    expect(runs(wf.id)).toEqual([o.contact_id, o.contact_id]);
    t.app.db.run(`UPDATE opportunities SET status = 'won' WHERE id = ?`, o.id);
    pause(wf);
  });

  it('only the chosen pipeline/stage fires', async () => {
    const [owner, booked] = pipe.stages.map((s: any) => s.id);
    const a = await deal('owner@shop.example', 9, owner);
    await deal('booked@shop.example', 9, booked);
    const wf = await flow({ days: 7, pipeline_id: pipe.id, stage_id: owner });
    expect(await runDealIdle(t.app, NOW)).toBe(1);
    expect(runs(wf.id)).toEqual([a.contact_id]);
  });
});
