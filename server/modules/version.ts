import type { Module } from '../core/app.js';
import { APP_NAME, APP_VERSION, sourceHref, warRoomHref } from '../version.js';
import { getBranding } from './agency.js';

/**
 * GET /api/version – public: product name and version (package.json), plus the demo-mode details the
 * login page and the banner need. Monitoring and the setup docs use it to check a deploy.
 */
export const versionModule: Module = {
  name: 'version',
  register(app) {
    app.router.get('/api/version', 'public', () => ({
      name: getBranding(app).name || APP_NAME, // the agency's name, never the upstream product's, in front of clients
      source: sourceHref(),
      version: APP_VERSION,
      node: process.versions.node,
      demo: app.services.demo?.info?.() ?? null,
      cloud: app.services.cloud?.info?.() ?? null,
      setup_required: !app.db.get('SELECT id FROM users LIMIT 1'),
    }));
    // Admin only: the War Room address is internal, so public pages and client logins never see it.
    app.router.get('/api/war-room', 'admin', () => ({ url: warRoomHref() }));
  },
};
