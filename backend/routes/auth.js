import express from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import pool from '../lib/db.js';
import { authMiddleware } from '../middleware/auth.js';

const router = express.Router();

// ── REGISTER ─────────────────────────────────────────────────────────────
router.post('/register', async (req, res) => {
  const { name, email, password, phone, business_name } = req.body;

  if (!name || !email || !password)
    return res.status(400).json({ error: 'Name, email ও password দিন' });

  if (password.length < 6)
    return res.status(400).json({ error: 'Password কমপক্ষে ৬ অক্ষর হতে হবে' });

  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (!emailRegex.test(email))
    return res.status(400).json({ error: 'Valid email দিন' });

  try {
    const exists = await pool.query('SELECT id FROM users WHERE email = $1', [email]);
    if (exists.rows.length > 0)
      return res.status(400).json({ error: 'এই email দিয়ে আগেই account আছে' });

    const hashed = await bcrypt.hash(password, 10);

    // Trial: 7 days, 3 campaigns
    const trialExpires = new Date();
    trialExpires.setDate(trialExpires.getDate() + 7);

    const result = await pool.query(
      `INSERT INTO users (name, email, password, phone, business_name, plan, plan_expires_at, campaigns_limit)
       VALUES ($1, $2, $3, $4, $5, 'trial', $6, 3) RETURNING id, name, email, plan, campaigns_limit, created_at`,
      [name, email, hashed, phone || null, business_name || null, trialExpires]
    );

    const user = result.rows[0];
    const token = jwt.sign(
      { id: user.id, email: user.email, name: user.name, plan: user.plan },
      process.env.JWT_SECRET,
      { expiresIn: '30d' }
    );

    res.status(201).json({
      success: true,
      message: 'Registration সফল! ৭ দিন ফ্রি trial শুরু হয়েছে।',
      token,
      user: { id: user.id, name: user.name, email: user.email, plan: user.plan, campaigns_limit: user.campaigns_limit }
    });
  } catch (err) {
    console.error('Register error:', err);
    res.status(500).json({ error: 'Server error, আবার চেষ্টা করুন' });
  }
});

// ── LOGIN ─────────────────────────────────────────────────────────────────
router.post('/login', async (req, res) => {
  const { email, password } = req.body;
  if (!email || !password)
    return res.status(400).json({ error: 'Email ও password দিন' });

  try {
    const result = await pool.query(
      'SELECT * FROM users WHERE email = $1',
      [email]
    );

    if (result.rows.length === 0)
      return res.status(401).json({ error: 'Email বা password ভুল' });

    const user = result.rows[0];

    if (user.is_banned)
      return res.status(403).json({ error: 'এই account ban করা হয়েছে' });

    const valid = await bcrypt.compare(password, user.password);
    if (!valid)
      return res.status(401).json({ error: 'Email বা password ভুল' });

    const token = jwt.sign(
      { id: user.id, email: user.email, name: user.name, plan: user.plan, is_admin: user.is_admin },
      process.env.JWT_SECRET,
      { expiresIn: '30d' }
    );

    res.json({
      success: true,
      token,
      user: {
        id: user.id, name: user.name, email: user.email,
        plan: user.plan, is_admin: user.is_admin,
        campaigns_used: user.campaigns_used,
        campaigns_limit: user.campaigns_limit,
        fb_connected: !!user.fb_access_token,
      }
    });
  } catch (err) {
    console.error('Login error:', err);
    res.status(500).json({ error: 'Server error' });
  }
});

// ── GET ME ────────────────────────────────────────────────────────────────
router.get('/me', authMiddleware, async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT id, name, email, phone, business_name, plan, plan_expires_at,
              campaigns_used, campaigns_limit, is_admin, fb_user_id,
              fb_ad_account_id, fb_page_id, created_at
       FROM users WHERE id = $1`,
      [req.user.id]
    );
    if (!result.rows[0]) return res.status(404).json({ error: 'User not found' });
    res.json({ success: true, user: result.rows[0] });
  } catch (err) {
    res.status(500).json({ error: 'Server error' });
  }
});

// ── UPDATE PROFILE ────────────────────────────────────────────────────────
router.put('/profile', authMiddleware, async (req, res) => {
  const { name, phone, business_name } = req.body;
  try {
    await pool.query(
      'UPDATE users SET name=$1, phone=$2, business_name=$3, updated_at=NOW() WHERE id=$4',
      [name, phone, business_name, req.user.id]
    );
    res.json({ success: true, message: 'Profile update হয়েছে' });
  } catch (err) {
    res.status(500).json({ error: 'Server error' });
  }
});

// ── CHANGE PASSWORD ───────────────────────────────────────────────────────
router.put('/password', authMiddleware, async (req, res) => {
  const { current_password, new_password } = req.body;
  if (!current_password || !new_password)
    return res.status(400).json({ error: 'সব field পূরণ করুন' });
  if (new_password.length < 6)
    return res.status(400).json({ error: 'নতুন password কমপক্ষে ৬ অক্ষর' });

  try {
    const result = await pool.query('SELECT password FROM users WHERE id = $1', [req.user.id]);
    const valid = await bcrypt.compare(current_password, result.rows[0].password);
    if (!valid) return res.status(400).json({ error: 'বর্তমান password ভুল' });

    const hashed = await bcrypt.hash(new_password, 10);
    await pool.query('UPDATE users SET password=$1, updated_at=NOW() WHERE id=$2', [hashed, req.user.id]);
    res.json({ success: true, message: 'Password পরিবর্তন হয়েছে' });
  } catch (err) {
    res.status(500).json({ error: 'Server error' });
  }
});

export default router;
