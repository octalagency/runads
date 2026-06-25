import pg from 'pg';
import dotenv from 'dotenv';
dotenv.config();

const { Pool } = pg;

export const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.NODE_ENV === 'production' ? { rejectUnauthorized: false } : false,
});

export async function initDB() {
  const client = await pool.connect();
  try {
    await client.query(`
      CREATE TABLE IF NOT EXISTS users (
        id SERIAL PRIMARY KEY,
        name VARCHAR(255) NOT NULL,
        email VARCHAR(255) UNIQUE NOT NULL,
        password VARCHAR(255) NOT NULL,
        phone VARCHAR(20),
        business_name VARCHAR(255),
        plan VARCHAR(20) DEFAULT 'trial',
        plan_expires_at TIMESTAMP,
        campaigns_used INTEGER DEFAULT 0,
        campaigns_limit INTEGER DEFAULT 3,
        fb_access_token TEXT,
        fb_user_id VARCHAR(100),
        fb_page_id VARCHAR(100),
        fb_ad_account_id VARCHAR(100),
        is_active BOOLEAN DEFAULT true,
        is_banned BOOLEAN DEFAULT false,
        is_admin BOOLEAN DEFAULT false,
        created_at TIMESTAMP DEFAULT NOW(),
        updated_at TIMESTAMP DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS campaigns (
        id SERIAL PRIMARY KEY,
        user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
        name VARCHAR(255) NOT NULL,
        product_url TEXT,
        objective VARCHAR(50) DEFAULT 'OUTCOME_SALES',
        daily_budget_bdt INTEGER DEFAULT 500,
        fb_campaign_id VARCHAR(100),
        fb_adset_id VARCHAR(100),
        fb_ad_id VARCHAR(100),
        fb_creative_id VARCHAR(100),
        status VARCHAR(20) DEFAULT 'draft',
        ai_headline TEXT,
        ai_body TEXT,
        ai_targeting JSONB,
        ad_image_url TEXT,
        reach INTEGER DEFAULT 0,
        clicks INTEGER DEFAULT 0,
        spend_bdt NUMERIC(10,2) DEFAULT 0,
        ctr NUMERIC(5,2) DEFAULT 0,
        created_at TIMESTAMP DEFAULT NOW(),
        updated_at TIMESTAMP DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS subscriptions (
        id SERIAL PRIMARY KEY,
        user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
        plan VARCHAR(20) NOT NULL,
        amount_bdt INTEGER NOT NULL,
        payment_method VARCHAR(50),
        payment_ref VARCHAR(255),
        status VARCHAR(20) DEFAULT 'pending',
        starts_at TIMESTAMP,
        expires_at TIMESTAMP,
        created_at TIMESTAMP DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS support_tickets (
        id SERIAL PRIMARY KEY,
        user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
        subject VARCHAR(255) NOT NULL,
        message TEXT NOT NULL,
        status VARCHAR(20) DEFAULT 'open',
        priority VARCHAR(20) DEFAULT 'medium',
        admin_reply TEXT,
        created_at TIMESTAMP DEFAULT NOW(),
        updated_at TIMESTAMP DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS admin_logs (
        id SERIAL PRIMARY KEY,
        admin_id INTEGER REFERENCES users(id),
        action VARCHAR(255) NOT NULL,
        details JSONB,
        ip VARCHAR(50),
        created_at TIMESTAMP DEFAULT NOW()
      );

      -- Default super admin
      INSERT INTO users (name, email, password, is_admin, plan, campaigns_limit)
      VALUES ('Super Admin', 'admin@runads.live',
        '$2a$10$92IXUNpkjO0rOQ5byMi.Ye4oKoEa3Ro9llC/.og/at2.uheWG/igi',
        true, 'agency', 999999)
      ON CONFLICT (email) DO NOTHING;
    `);
    console.log('✅ Database initialized');
  } finally {
    client.release();
  }
}

export default pool;
