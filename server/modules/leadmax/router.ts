import { Router } from 'express';
import { z } from 'zod';

export function createLeadMaxRouter(db: any): Router {
  const router = Router();

  // Get Brand Profile for current location/sub-account
  router.get('/brand-profile', async (req, res) => {
    try {
      const subAccountId = req.query.sub_account_id || 'default';
      const row = db.prepare('SELECT * FROM leadmaxxing_brand_profiles WHERE sub_account_id = ?').get(subAccountId);
      res.json({ ok: true, profile: row || null });
    } catch (err: any) {
      res.status(500).json({ ok: false, error: err.message });
    }
  });

  // Save / Upsert Brand Profile
  router.post('/brand-profile', async (req, res) => {
    try {
      const { sub_account_id = 'default', business_name, service_category, offer, target_customer, call_to_action } = req.body;
      if (!business_name || !service_category) {
        return res.status(400).json({ ok: false, error: 'business_name and service_category are required.' });
      }
      
      // Ensure table exists
      db.exec(`
        CREATE TABLE IF NOT EXISTS leadmaxxing_brand_profiles (
          id TEXT PRIMARY KEY,
          sub_account_id TEXT NOT NULL,
          business_name TEXT NOT NULL,
          service_category TEXT NOT NULL,
          offer TEXT,
          target_customer TEXT,
          call_to_action TEXT,
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        );
      `);

      const id = 'bp_' + Math.random().toString(36).substring(2, 10);
      db.prepare(`
        INSERT INTO leadmaxxing_brand_profiles (id, sub_account_id, business_name, service_category, offer, target_customer, call_to_action)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `).run(id, sub_account_id, business_name, service_category, offer || '', target_customer || '', call_to_action || '');

      res.json({ ok: true, id });
    } catch (err: any) {
      res.status(500).json({ ok: false, error: err.message });
    }
  });

  return router;
}
