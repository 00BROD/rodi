import { describe, expect, it } from 'vitest';
import { DEFAULT_DIALER, applyDisposition, withDialerDefaults, type Disposition } from '../server/services/dialer.js';

/** Rodi sales outcomes (docs/RODI-SALES.md): English defaults in call order; saved lists win. */
const byKey = (k: string) => DEFAULT_DIALER.dispositions.find((d) => d.key === k)!;

describe('Rodi sales outcomes', () => {
  it('default outcomes are the English sales set', () => {
    expect(DEFAULT_DIALER.dispositions.map((d) => [d.key, d.label])).toEqual([
      ['no_answer', 'No answer'],
      ['busy', 'Busy'],
      ['voicemail', 'Voicemail, no message'],
      ['voicemail_drop', 'Left voicemail'],
      ['gatekeeper', 'Not the owner'],
      ['callback', 'Call back'],
      ['booked', 'Audit booked'],
      ['not_interested', 'Not interested'],
      ['wrong_number', 'Bad number'],
      ['do_not_call', 'Do not call'],
    ]);
    expect(DEFAULT_DIALER.dispositions.filter((d) => d.positive).map((d) => d.key)).toEqual(['booked']);
    expect(DEFAULT_DIALER.dispositions.filter((d) => d.dnd).map((d) => d.key)).toEqual(['do_not_call']);
  });

  it('a saved outcome list is kept', () => {
    const own: Disposition[] = [{ key: 'won', label: 'Won', kind: 'final', positive: true, dnd: false, tag: '' }];
    expect(withDialerDefaults({ dispositions: own }).dispositions).toEqual(own);
  });

  it('Not the owner retries, Audit booked closes', () => {
    const o = { attempts: 0, maxAttempts: 5, retryMinutes: 120, at: new Date('2026-12-10T17:00:00Z') };
    expect(applyDisposition(byKey('gatekeeper'), o)).toMatchObject({ status: 'pending', attempts: 1, exhausted: false });
    expect(applyDisposition(byKey('gatekeeper'), { ...o, attempts: 4 })).toMatchObject({ status: 'done', exhausted: true });
    expect(applyDisposition(byKey('booked'), o)).toMatchObject({ status: 'done' });
  });
});

/** The docs/RODI-SALES.md recipe, end to end: an outcome in the dialer moves the deal and books the Results call. No code, one workflow. */
describe('Rodi sales recipe: dialer outcome -> workflow', () => {
  it('Audit booked moves the deal to Sales / Audit booked and creates the Results call task', async () => {
    const { newApp } = await import('./wfx-helpers.js');
    const t = await newApp();
    const pipe = (await t.api.post('/api/pipelines', { name: 'Sales', stages: ['Owner reached', 'Audit booked', 'Lost'] })).data;
    const [reached, booked] = pipe.stages.map((s: any) => s.id);
    const deal = (await t.api.post('/api/opportunities', { pipeline_id: pipe.id, contact: { email: 'owner@shop.example', first_name: 'Ray', phone: '+15105550123' }, name: 'Ray Auto' })).data;
    t.app.db.run('UPDATE opportunities SET stage_id = ? WHERE id = ?', reached, deal.id);
    const wf = (
      await t.api.post('/api/workflows', {
        name: 'Dialer: Audit booked',
        trigger: { type: 'dialer.disposition', config: { disposition: 'booked' } },
        steps: [
          { type: 'move_opportunity', pipeline_id: pipe.id, stage_id: booked, create_if_missing: true },
          { type: 'create_task', title: 'Results call: {{contact.first_name}}', description: 'Booked from the dialer', due_in_days: 1 },
        ],
      })
    ).data;
    expect((await t.api.patch(`/api/workflows/${wf.id}`, { status: 'active' })).status).toBe(200);
    const list = (await t.api.post('/api/dialer/lists', { name: 'Hayward', source: 'manual', contact_ids: [deal.contact_id] })).data;
    const item = t.app.db.get<any>('SELECT id FROM dialer_items WHERE list_id = ?', list.id);
    // A miss first: the workflow must not move anything.
    expect((await t.api.post(`/api/dialer/items/${item.id}/disposition`, { code: 'gatekeeper' })).status).toBe(200);
    await new Promise((r) => setTimeout(r, 300));
    expect(t.app.db.get<any>('SELECT stage_id FROM opportunities WHERE id = ?', deal.id).stage_id).toBe(reached);
    expect((await t.api.post(`/api/dialer/items/${item.id}/disposition`, { code: 'booked', note: 'Thursday 10am' })).status).toBe(200);
    for (let i = 0; i < 20 && t.app.db.get<any>('SELECT stage_id FROM opportunities WHERE id = ?', deal.id).stage_id !== booked; i++) await new Promise((r) => setTimeout(r, 100));
    expect(t.app.db.get<any>('SELECT stage_id FROM opportunities WHERE id = ?', deal.id).stage_id).toBe(booked);
    expect(t.app.db.all<any>('SELECT title FROM tasks WHERE contact_id = ?', deal.contact_id).map((x) => x.title)).toContain('Results call: Ray');
    await t.close?.();
  }, 90_000);
});
