import express from 'express';
import pool from '../lib/db.js';
import { authMiddleware } from '../middleware/auth.js';

const router = express.Router();
router.use(authMiddleware);

// ── LIST USER CAMPAIGNS ───────────────────────────────────────────────────
router.get('/', async (req, res) => {
  try {
    const campaigns = await pool.query(
      'SELECT * FROM campaigns WHERE user_id=$1 ORDER BY created_at DESC',
      [req.user.id]
    );
    res.json({ success: true, campaigns: campaigns.rows });
  } catch (err) {
    res.status(500).json({ error: 'Server error' });
  }
});

// ── CREATE CAMPAIGN ───────────────────────────────────────────────────────
router.post('/', async (req, res) => {
  const { product_url, objective, daily_budget_bdt, name } = req.body;

  if (!product_url) return res.status(400).json({ error: 'Product URL দিন' });

  try {
    // Check campaign limit
    const user = await pool.query(
      'SELECT campaigns_used, campaigns_limit, plan, plan_expires_at FROM users WHERE id=$1',
      [req.user.id]
    );
    const u = user.rows[0];

    if (u.campaigns_used >= u.campaigns_limit) {
      return res.status(403).json({
        error: `Campaign limit শেষ (${u.campaigns_used}/${u.campaigns_limit})। Plan upgrade করুন।`,
        upgrade_required: true
      });
    }

    // Check plan expiry
    if (u.plan_expires_at && new Date(u.plan_expires_at) < new Date()) {
      return res.status(403).json({
        error: 'আপনার plan expire হয়েছে। Renew করুন।',
        expired: true
      });
    }

    const result = await pool.query(
      `INSERT INTO campaigns (user_id, name, product_url, objective, daily_budget_bdt, status)
       VALUES ($1, $2, $3, $4, $5, 'draft') RETURNING *`,
      [req.user.id, name || `Campaign ${Date.now()}`, product_url, objective || 'OUTCOME_SALES', daily_budget_bdt || 500]
    );

    res.status(201).json({ success: true, campaign: result.rows[0] });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Server error' });
  }
});

// ── GET SINGLE CAMPAIGN ───────────────────────────────────────────────────
router.get('/:id', async (req, res) => {
  try {
    const result = await pool.query(
      'SELECT * FROM campaigns WHERE id=$1 AND user_id=$2',
      [req.params.id, req.user.id]
    );
    if (!result.rows[0]) return res.status(404).json({ error: 'Campaign not found' });
    res.json({ success: true, campaign: result.rows[0] });
  } catch (err) {
    res.status(500).json({ error: 'Server error' });
  }
});

// ── UPDATE CAMPAIGN STATUS ────────────────────────────────────────────────
router.patch('/:id/status', async (req, res) => {
  const { status } = req.body;
  const validStatuses = ['active', 'paused', 'draft'];
  if (!validStatuses.includes(status))
    return res.status(400).json({ error: 'Invalid status' });

  try {
    await pool.query(
      'UPDATE campaigns SET status=$1, updated_at=NOW() WHERE id=$2 AND user_id=$3',
      [status, req.params.id, req.user.id]
    );
    res.json({ success: true, message: `Campaign ${status} করা হয়েছে` });
  } catch (err) {
    res.status(500).json({ error: 'Server error' });
  }
});

// ── DELETE CAMPAIGN ───────────────────────────────────────────────────────
router.delete('/:id', async (req, res) => {
  try {
    await pool.query(
      'DELETE FROM campaigns WHERE id=$1 AND user_id=$2',
      [req.params.id, req.user.id]
    );
    res.json({ success: true, message: 'Campaign delete হয়েছে' });
  } catch (err) {
    res.status(500).json({ error: 'Server error' });
  }
});

// ── STATS ─────────────────────────────────────────────────────────────────
router.get('/stats/overview', async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT 
        COUNT(*) as total,
        COUNT(*) FILTER (WHERE status='active') as active,
        COUNT(*) FILTER (WHERE status='paused') as paused,
        COALESCE(SUM(reach),0) as total_reach,
        COALESCE(SUM(clicks),0) as total_clicks,
        COALESCE(SUM(spend_bdt),0) as total_spend,
        CASE WHEN SUM(reach)>0 THEN ROUND(SUM(clicks)::numeric/SUM(reach)*100,2) ELSE 0 END as avg_ctr
       FROM campaigns WHERE user_id=$1`,
      [req.user.id]
    );

    const user = await pool.query(
      'SELECT campaigns_used, campaigns_limit, plan FROM users WHERE id=$1',
      [req.user.id]
    );

    res.json({
      success: true,
      stats: result.rows[0],
      usage: user.rows[0]
    });
  } catch (err) {
    res.status(500).json({ error: 'Server error' });
  }
});

export default router;
