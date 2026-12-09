import type { Module } from '../core/app.js';
import type { Ctx, RawResult } from '../core/http.js';
import { sourceHref } from '../version.js';

/**
 * AGPL-3.0 §13: every public page (funnels, forms, booking, portal…) offers the source of the running code. The app shell
 * shows the same link next to its version (web/src/demo.tsx). Registered last, so it sees each page after the other transforms.
 */
export const sourceLinkModule: Module = {
  name: 'source-link',
  register(app) {
    const href = sourceHref();
    if (!href) {
      if (process.env.NODE_ENV === 'production') console.warn('[source-link] SOURCE_URL is not set: pages do not offer their source (AGPL-3.0 §13)');
      return;
    }
    const link = `<p class="agpl-source" style="text-align:center;font:11px system-ui,sans-serif;opacity:.6;margin:16px 0"><a href="${href}" target="_blank" rel="noopener noreferrer">Source</a></p>`;
    app.services.htmlTransforms = [
      ...(app.services.htmlTransforms ?? []),
      (_ctx: Ctx, r: RawResult) => {
        const s = String(r.body);
        const i = s.toLowerCase().lastIndexOf('</body>');
        r.body = i < 0 ? s + link : s.slice(0, i) + link + s.slice(i);
      },
    ];
  },
};
