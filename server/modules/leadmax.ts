import type { Module } from '../core/app.js';
import { bad, type Ctx } from '../core/http.js';
import { id, now } from '../core/util.js';

/**
 * LeadMaxxing Ad Studio module for HyperLevel.
 * Integrates Brand Profiles and Ad Video Intake directly into HyperLevel.
 */
export const leadMaxModule: Module = {
  name: 'leadmax',
  migrations: [
    [
      '001-leadmax-init',
      `
      CREATE TABLE IF NOT EXISTS leadmaxxing_brand_profiles (
        id TEXT PRIMARY KEY,
        location_id TEXT NOT NULL,
        business_name TEXT NOT NULL,
        service_category TEXT NOT NULL,
        offer TEXT,
        target_customer TEXT,
        call_to_action TEXT,
        created_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS leadmaxxing_projects (
        id TEXT PRIMARY KEY,
        location_id TEXT NOT NULL,
        brand_profile_id TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'interviewing',
        created_at TEXT NOT NULL
      );
      `
    ]
  ],
  routes: {
    'GET /api/leadmax/brand-profile': async (ctx: Ctx) => {
      const loc = ctx.location;
      const row = ctx.app.db.prepare('SELECT * FROM leadmaxxing_brand_profiles WHERE location_id = ?').get(loc);
      return { ok: true, profile: row || null };
    },
    'POST /api/leadmax/brand-profile': async (ctx: Ctx) => {
      const loc = ctx.location;
      const body = ctx.body as any;
      if (!body || !body.business_name || !body.service_category) {
        throw bad('Business name and service category are required.');
      }
      const existing = ctx.app.db.prepare('SELECT id FROM leadmaxxing_brand_profiles WHERE location_id = ?').get(loc);
      const profileId = existing ? (existing as any).id : id('bp');
      const timestamp = now();

      if (existing) {
        ctx.app.db.prepare(`
          UPDATE leadmaxxing_brand_profiles
          SET business_name = ?, service_category = ?, offer = ?, target_customer = ?, call_to_action = ?
          WHERE location_id = ?
        `).run(body.business_name, body.service_category, body.offer || '', body.target_customer || '', body.call_to_action || '', loc);
      } else {
        ctx.app.db.prepare(`
          INSERT INTO leadmaxxing_brand_profiles (id, location_id, business_name, service_category, offer, target_customer, call_to_action, created_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        `).run(profileId, loc, body.business_name, body.service_category, body.offer || '', body.target_customer || '', body.call_to_action || '', timestamp);
      }

      return { ok: true, id: profileId };
    }
  }
};
