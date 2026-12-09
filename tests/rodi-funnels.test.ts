import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startTestApp } from './helpers.js';
import { RODI_FUNNEL_TEMPLATES } from '../server/services/rodi-funnel-templates.js';
import { cleanFields } from '../server/services/form-fields.js';
import { planSubmission } from '../server/modules/forms.js';
import { renderUsPrivacyDraft } from '../server/services/rodi-privacy.js';

// Synthetic data and a temporary DB only. New templates disable notifications by default.
const contact = { first_name: 'QA', phone: '+15105550100', email: 'qa@example.test', request_consent: 'yes' };
let t: Awaited<ReturnType<typeof startTestApp>>;
let loc = '';
let other = '';
beforeAll(async () => {
  t = await startTestApp(); await t.setup(); loc = t.api.location;
  other = (await t.api.post('/api/locations', { name: 'Other business' })).data.id;
}, 60_000);
afterAll(async () => { await t?.close(); });

describe('Rodi native intake migration', () => {
  it('has exactly three unique English templates, valid forward branching and no marketing permission', () => {
    expect(new Set(RODI_FUNNEL_TEMPLATES.map(x => x.id)).size).toBe(3);
    for (const tpl of RODI_FUNNEL_TEMPLATES) {
      expect(() => cleanFields(tpl.fields, { mode: tpl.mode })).not.toThrow();
      expect(tpl.settings.language).toBe('en');
      expect(tpl.settings.noindex).toBe(true);
      expect(tpl.settings.notify_team).toBe(false);
      expect(tpl.settings.consent.marketing).toBe(false);
      expect(tpl.fields.at(-1)).toMatchObject({ type: 'consent', required: true });
    }
    const tpl = RODI_FUNNEL_TEMPLATES[0];
    const form = { ...tpl, settings: { ...tpl.settings, mode: tpl.mode } };
    const regular = planSubmission(form, { ...contact, service: 'Brakes', timing: 'This week' });
    expect(regular.reached.map(x => x.name)).not.toContain('other_details');
    expect(() => planSubmission(form, { ...contact, service: 'Other', timing: 'This week' })).toThrow();
    const branch = planSubmission(form, { ...contact, service: 'Other', other_details: 'A noise', timing: 'This week' });
    expect(branch.reached.map(x => x.name)).toContain('other_details');
    for (const request_consent of [false, 'false', 0, '0', 'no', {}, ['yes'], null, undefined]) {
      expect(() => planSubmission(form, { ...contact, service: 'Brakes', timing: 'This week', request_consent })).toThrow();
    }
  });

  it('instantiates each in the current tenant, renders English, records request proof but not marketing, and isolates data', async () => {
    const cases = [
      { id: 'rodi-quote-qualifier', fields: { service: 'Other', other_details: 'A noise', timing: 'This week' } },
      { id: 'rodi-express-application', fields: { goal: 'A service quote', timeline: 'This month' } },
      { id: 'rodi-review-callback', fields: { visit_topic: 'A problem I need help with' } },
    ];
    for (const c of cases) {
      t.api.setLocation(loc);
      const made = await t.api.post(`/api/forms/templates/${c.id}/use`, {});
      expect(made.status, JSON.stringify(made.data)).toBe(200);
      const id = made.data.id;
      const form = (await t.api.get(`/api/forms/${id}`)).data;
      expect(form.location_id).toBe(loc);
      const page = await (await t.api.raw(`/f/${id}`)).text();
      expect(page).toContain('<html lang="en">');
      expect(page).toContain('noindex,nofollow');
      expect(page).toContain(`href="/f/${id}/privacy"`);
      expect(page).toContain('>Back</button>');
      expect(page).not.toContain('>Zurück</button>');
      expect(page).not.toContain('>Drücke ');
      const privacy = await t.api.raw(`/f/${id}/privacy`);
      expect(privacy.status).toBe(200);
      expect(await privacy.text()).toContain('Not approved for client launch');
      const bad = await t.api.post(`/api/public/forms/${id}/submit`, { ...contact, ...c.fields, request_consent: false });
      expect(bad.status).toBe(400);
      const submitted = await t.api.post(`/api/public/forms/${id}/submit`, { ...contact, ...c.fields });
      expect(submitted.status, JSON.stringify(submitted.data)).toBe(200);
      const proof = t.app.db.all<any>('SELECT purpose, channel, text_digest FROM consent_events WHERE location_id = ? AND source_id = ?', loc, id);
      expect(proof.length).toBe(2);
      expect(proof.every(x => x.purpose === 'transactional' && !!x.text_digest)).toBe(true);
      expect(proof.map(x => x.channel).sort()).toEqual(['email', 'sms']);
      t.api.setLocation(other);
      expect((await t.api.get(`/api/forms/${id}`)).status).toBe(404);
      expect((await t.api.patch(`/api/forms/${id}`, { name: 'No access' })).status).toBe(404);
      expect((await t.api.get(`/api/forms/${id}/submissions`)).data).toEqual([]);
    }
    t.api.setLocation(loc);
    await t.app.events.flush();
  }, 60_000);

  it('does not leak injected markup through privacy notices or route arbitrary URLs', () => {
    const html = renderUsPrivacyDraft({ business_name: '<script>alert(1)</script>', contact: '<img src=x onerror=alert(2)>' });
    expect(html).not.toContain('<script>');
    expect(html).not.toContain('<img');
    expect(html).toContain('&lt;script&gt;');
    expect(html).toContain('DRAFT');
  });
});
