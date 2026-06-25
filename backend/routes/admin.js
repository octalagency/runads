import express from 'express';
import bcrypt from 'bcryptjs';
import pool from '../lib/db.js';
import { adminMiddleware } from '../middleware/auth.js';

const router = express.Router();
router.use(adminMiddleware);

// ── DASHBOARD STATS ───────────────────────────────────────────────────────
router.get('/stats', async (req, res) => {
  try {
    const [users, campaigns, revenue, active] = await Promise.all([
      pool.query('SELECT COUNT(*) FROM users WHERE is_admin = false'),
      pool.query('SELECT COUNT(*) FROM campaigns'),
      pool.query(`SELECT COALESCE(SUM(amount_bdt),0) as total, 
                  COUNT(*) FILTER (WHERE status='completed') as paid_count
                  FROM subscriptions WHERE EXTRACT(MONTH FROM created_at) = EXTRACT(MONTH FROM NOW())`),
      pool.query(`SELECT COUNT(*) FROM campaigns WHERE status='active'`),
    ]);

    const planBreakdown = await pool.query(
      `SELECT plan, COUNT(*) as count FROM users WHERE is_admin=false GROUP BY plan`
    );

    const recentActivity = await pool.query(
      `SELECT u.name, u.email, u.plan, u.created_at, 'registration' as type
       FROM users u WHERE is_admin=false ORDER BY created_at DESC LIMIT 5`
    );

    // Monthly revenue last 7 days
    const dailyRevenue = await pool.query(
      `SELECT DATE(created_at) as date, COALESCE(SUM(amount_bdt),0) as amount
       FROM subscriptions WHERE created_at >= NOW() - INTERVAL '7 days' AND status='completed'
       GROUP BY DATE(created_at) ORDER BY date`
    );

    res.json({
      success: true,
      stats: {
        total_users: parseInt(users.rows[0].count),
        total_campaigns: parseInt(campaigns.rows[0].count),
        monthly_revenue: parseInt(revenue.rows[0].total),
        paid_subscriptions: parseInt(revenue.rows[0].paid_count),
        active_campaigns: parseInt(active.rows[0].count),
        plan_breakdown: planBreakdown.rows,
        recent_activity: recentActivity.rows,
        daily_revenue: dailyRevenue.rows,
      }
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Server error' });
  }
});

// ── USERS LIST ────────────────────────────────────────────────────────────
router.get('/users', async (req, res) => {
  const { page = 1, limit = 20, search = '', plan = '', status = '' } = req.query;
  const offset = (page - 1) * limit;

  try {
    let where = 'WHERE is_admin = false';
    const params = [];
    let pCount = 1;

    if (search) {
      where += ` AND (name ILIKE $${pCount} OR email ILIKE $${pCount})`;
      params.push(`%${search}%`); pCount++;
    }
    if (plan) { where += ` AND plan = $${pCount}`; params.push(plan); pCount++; }
    if (status === 'banned') { where += ' AND is_banned = true'; }
    else if (status === 'active') { where += ' AND is_banned = false AND is_active = true'; }

    const [users, total] = await Promise.all([
      pool.query(
        `SELECT id, name, email, phone, business_name, plan, plan_expires_at,
                campaigns_used, campaigns_limit, is_active, is_banned,
                fb_ad_account_id, created_at
         FROM users ${where} ORDER BY created_at DESC LIMIT $${pCount} OFFSET $${pCount+1}`,
        [...params, limit, offset]
      ),
      pool.query(`SELECT COUNT(*) FROM users ${where}`, params),
    ]);

    res.json({
      success: true,
      users: users.rows,
      total: parseInt(total.rows[0].count),
      page: parseInt(page),
      pages: Math.ceil(total.rows[0].count / limit),
    });
  } catch (err) {
    res.status(500).json({ error: 'Server error' });
  }
});

// ── USER DETAIL ───────────────────────────────────────────────────────────
router.get('/users/:id', async (req, res) => {
  try {
    const user = await pool.query(
      `SELECT u.*, 
        (SELECT COUNT(*) FROM campaigns WHERE user_id=u.id) as total_campaigns,
        (SELECT COALESCE(SUM(amount_bdt),0) FROM subscriptions WHERE user_id=u.id AND status='completed') as total_paid
       FROM users u WHERE u.id=$1`,
      [req.params.id]
    );
    if (!user.rows[0]) return res.status(404).json({ error: 'User not found' });

    const campaigns = await pool.query(
      'SELECT * FROM campaigns WHERE user_id=$1 ORDER BY created_at DESC LIMIT 10',
      [req.params.id]
    );

    res.json({ success: true, user: user.rows[0], campaigns: campaigns.rows });
  } catch (err) {
    res.status(500).json({ error: 'Server error' });
  }
});

// ── UPDATE USER ───────────────────────────────────────────────────────────
router.put('/users/:id', async (req, res) => {
  const { plan, campaigns_limit, is_banned, is_active, plan_expires_at } = req.body;
  try {
    await pool.query(
      `UPDATE users SET plan=$1, campaigns_limit=$2, is_banned=$3, is_active=$4,
       plan_expires_at=$5, updated_at=NOW() WHERE id=$6`,
      [plan, campaigns_limit, is_banned, is_active, plan_expires_at, req.params.id]
    );

    await pool.query(
      'INSERT INTO admin_logs (admin_id, action, details) VALUES ($1, $2, $3)',
      [req.user.id, 'UPDATE_USER', { user_id: req.params.id, changes: req.body }]
    );

    res.json({ success: true, message: 'User update হয়েছে' });
  } catch (err) {
    res.status(500).json({ error: 'Server error' });
  }
});

// ── CREATE USER (admin) ───────────────────────────────────────────────────
router.post('/users', async (req, res) => {
  const { name, email, password, plan, campaigns_limit } = req.body;
  try {
    const hashed = await bcrypt.hash(password || 'RunAds2026!', 10);
    const expires = new Date();
    expires.setMonth(expires.getMonth() + 1);

    const result = await pool.query(
      `INSERT INTO users (name, email, password, plan, campaigns_limit, plan_expires_at)
       VALUES ($1,$2,$3,$4,$5,$6) RETURNING id, name, email, plan`,
      [name, email, hashed, plan || 'basic', campaigns_limit || 5, expires]
    );
    res.status(201).json({ success: true, user: result.rows[0] });
  } catch (err) {
    if (err.code === '23505') return res.status(400).json({ error: 'Email already exists' });
    res.status(500).json({ error: 'Server error' });
  }
});

// ── CAMPAIGNS LIST ────────────────────────────────────────────────────────
router.get('/campaigns', async (req, res) => {
  const { page = 1, limit = 20, status = '', user_id = '' } = req.query;
  const offset = (page - 1) * limit;

  try {
    let where = 'WHERE 1=1';
    const params = [];
    let p = 1;

    if (status) { where += ` AND c.status=$${p}`; params.push(status); p++; }
    if (user_id) { where += ` AND c.user_id=$${p}`; params.push(user_id); p++; }

    const campaigns = await pool.query(
      `SELECT c.*, u.name as user_name, u.email as user_email
       FROM campaigns c LEFT JOIN users u ON c.user_id=u.id
       ${where} ORDER BY c.created_at DESC LIMIT $${p} OFFSET $${p+1}`,
      [...params, limit, offset]
    );

    const total = await pool.query(
      `SELECT COUNT(*) FROM campaigns c ${where}`, params
    );

    res.json({
      success: true,
      campaigns: campaigns.rows,
      total: parseInt(total.rows[0].count),
    });
  } catch (err) {
    res.status(500).json({ error: 'Server error' });
  }
});

// ── REVENUE / SUBSCRIPTIONS ───────────────────────────────────────────────
router.get('/revenue', async (req, res) => {
  try {
    const [monthly, byMethod, byPlan, recent] = await Promise.all([
      pool.query(`SELECT COALESCE(SUM(amount_bdt),0) as total FROM subscriptions 
                  WHERE status='completed' AND EXTRACT(MONTH FROM created_at)=EXTRACT(MONTH FROM NOW())`),
      pool.query(`SELECT payment_method, COALESCE(SUM(amount_bdt),0) as total, COUNT(*) as count
                  FROM subscriptions WHERE status='completed' GROUP BY payment_method`),
      pool.query(`SELECT plan, COALESCE(SUM(amount_bdt),0) as total, COUNT(*) as count
                  FROM subscriptions WHERE status='completed' GROUP BY plan`),
      pool.query(`SELECT s.*, u.name as user_name, u.email as user_email
                  FROM subscriptions s LEFT JOIN users u ON s.user_id=u.id
                  ORDER BY s.created_at DESC LIMIT 20`),
    ]);

    res.json({
      success: true,
      monthly_revenue: parseInt(monthly.rows[0].total),
      by_method: byMethod.rows,
      by_plan: byPlan.rows,
      recent: recent.rows,
    });
  } catch (err) {
    res.status(500).json({ error: 'Server error' });
  }
});

// ── SUPPORT TICKETS ───────────────────────────────────────────────────────
router.get('/tickets', async (req, res) => {
  try {
    const tickets = await pool.query(
      `SELECT t.*, u.name as user_name, u.email as user_email
       FROM support_tickets t LEFT JOIN users u ON t.user_id=u.id
       ORDER BY CASE WHEN t.status='open' THEN 0 ELSE 1 END, t.created_at DESC`
    );
    res.json({ success: true, tickets: tickets.rows });
  } catch (err) {
    res.status(500).json({ error: 'Server error' });
  }
});

router.put('/tickets/:id', async (req, res) => {
  const { status, admin_reply } = req.body;
  try {
    await pool.query(
      'UPDATE support_tickets SET status=$1, admin_reply=$2, updated_at=NOW() WHERE id=$3',
      [status, admin_reply, req.params.id]
    );
    res.json({ success: true, message: 'Ticket updated' });
  } catch (err) {
    res.status(500).json({ error: 'Server error' });
  }
});

// ── SYSTEM SETTINGS ───────────────────────────────────────────────────────
router.get('/settings', async (req, res) => {
  res.json({
    success: true,
    settings: {
      basic_price: parseInt(process.env.BASIC_PRICE || 499),
      pro_price: parseInt(process.env.PRO_PRICE || 1499),
      agency_price: parseInt(process.env.AGENCY_PRICE || 3999),
      basic_campaigns: parseInt(process.env.BASIC_CAMPAIGNS || 5),
      pro_campaigns: parseInt(process.env.PRO_CAMPAIGNS || 20),
      trial_days: parseInt(process.env.TRIAL_DAYS || 7),
      trial_campaigns: parseInt(process.env.TRIAL_CAMPAIGNS || 3),
    }
  });
});

// ── LOGS ─────────────────────────────────────────────────────────────────
router.get('/logs', async (req, res) => {
  try {
    const logs = await pool.query(
      `SELECT l.*, u.name as admin_name FROM admin_logs l
       LEFT JOIN users u ON l.admin_id=u.id ORDER BY l.created_at DESC LIMIT 100`
    );
    res.json({ success: true, logs: logs.rows });
  } catch (err) {
    res.status(500).json({ error: 'Server error' });
  }
});

export default router;
