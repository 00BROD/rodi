import { afterEach, describe, expect, it } from 'vitest';
import { sourceLinkModule } from '../server/modules/source-link.js';
import { sourceHref } from '../server/version.js';

const REPO = 'https://github.com/example/app';

describe('AGPL source offer', () => {
  it('links the repository at the running commit, https only', () => {
    expect(sourceHref({ SOURCE_URL: `${REPO}/`, GIT_COMMIT: 'abc1234' })).toBe(`${REPO}/tree/abc1234`);
    expect(sourceHref({ SOURCE_URL: REPO })).toBe(REPO);
    expect(sourceHref({ SOURCE_URL: REPO, GIT_COMMIT: 'not-a-sha' })).toBe(REPO);
    expect(sourceHref({})).toBeNull();
    expect(sourceHref({ SOURCE_URL: 'http://plain.example' })).toBeNull();
    expect(sourceHref({ SOURCE_URL: 'https://x.example/"><script>' })).toBeNull();
  });

  const saved = process.env.SOURCE_URL;
  afterEach(() => {
    if (saved === undefined) delete process.env.SOURCE_URL;
    else process.env.SOURCE_URL = saved;
  });

  const run = (body: string) => {
    const app: any = { services: {} };
    sourceLinkModule.register!(app);
    const r: any = { body, headers: {}, status: 200 };
    for (const fn of app.services.htmlTransforms ?? []) fn({}, r);
    return String(r.body);
  };

  it('puts a Source link before </body> on every public page', () => {
    process.env.SOURCE_URL = REPO;
    expect(run('<html><body><h1>Form</h1></body></html>')).toMatch(/<h1>Form<\/h1><p class="agpl-source"[^>]*><a href="https:\/\/github\.com\/example\/app"[^>]*>Source<\/a><\/p><\/body>/);
    expect(run('<p>no body tag</p>')).toContain('>Source</a>');
  });

  it('adds nothing when SOURCE_URL is unset', () => {
    delete process.env.SOURCE_URL;
    expect(run('<body>x</body>')).toBe('<body>x</body>');
  });
});
