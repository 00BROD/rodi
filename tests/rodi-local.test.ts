import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startTestApp } from './helpers.js';
import { getBranding } from '../server/modules/agency.js';
import { pickLocale } from '../server/modules/language.js';

// Isolated temporary database. Never reads/writes ~/hyperlevel-data.
describe('Rodi defaults preserve client control', () => {
  let t: Awaited<ReturnType<typeof startTestApp>>;
  beforeAll(async () => { t = await startTestApp(); await t.setup(); });
  afterAll(async () => { await t?.close(); });

  it('defaults unsupported language headers to English but respects German', async () => {
    expect(pickLocale(undefined)).toBe('en');
    expect(pickLocale('fr,es;q=0.9')).toBe('en');
    expect(pickLocale('de-DE,en;q=0.8')).toBe('de');
    expect(pickLocale('en-US,de;q=0.8')).toBe('en');
    expect((await t.api.get('/api/language')).data.lang).toBe('en');
    await t.api.put('/api/me/language', { lang: 'de' });
    expect((await t.api.get('/api/me')).data.user.lang).toBe('de');
  });

  it('uses Rodi for upstream defaults without replacing custom branding', () => {
    expect(getBranding(t.app).name).toBe('Rodi');
    for (const name of ['HyperLevel', 'GoHigh', 'Client-owned brand']) {
      t.app.db.run('INSERT INTO agency_settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', 'branding', JSON.stringify({ name }));
      expect(getBranding(t.app).name).toBe(name === 'Client-owned brand' ? name : 'Rodi');
    }
  });
});

// Opt-in REAL inference; unavailable Ollama is an error, not a mocked success.
// RODI_OLLAMA_LIVE=1 npx vitest run tests/rodi-local.test.ts --maxWorkers=1
const live = process.env.RODI_OLLAMA_LIVE === '1';
describe.skipIf(!live)('Rodi real Ollama provider integration', () => {
  let t: Awaited<ReturnType<typeof startTestApp>>;
  const model = 'rodi-local:latest';
  beforeAll(async () => { t = await startTestApp(); await t.setup(); }, 60_000);
  afterAll(async () => { await t?.close(); });

  it('registers a local text-only provider and verifies the actual model list', async () => {
    const payload = { provider: 'ollama', scope: 'agency', label: 'Rodi Local', base_url: 'http://127.0.0.1:11434/v1', auth_style: 'none', capabilities: ['text'], models: { text: model }, enabled: true, options: { allow_private: true, price_in: 0, price_out: 0 } };
    const created = await t.api.post('/api/ai-connections', payload);
    expect(created.status, JSON.stringify(created.data)).toBe(200);
    const id = created.data.id;
    const checked = await t.api.post('/api/ai-connections/test', { id, deep: true });
    expect(checked.status, JSON.stringify(checked.data)).toBe(200);
    expect(checked.data.ok).toBe(true);
    expect(checked.data.model_found).toBe(true);
    // A functioning connection is not evidence the model reliably uses tools.
    console.info('REAL_OLLAMA_CHECK', JSON.stringify({ model, model_found: checked.data.model_found, tools: checked.data.tools, ms: checked.data.ms }));
    const route = await t.api.put('/api/ai-connections/routing', { scope: 'agency', usage: 'summary', connection_id: id, model, fallbacks: [] });
    expect(route.status, JSON.stringify(route.data)).toBe(200);
    const readback = (await t.api.get('/api/ai-connections')).data;
    expect(readback.routing.effective.summary).toMatchObject({ connection_id: id, model });
    expect(t.app.services.aiConnections.resolve(t.api.location, 'summary').baseUrl).toBe(payload.base_url);
  }, 180_000);
});
