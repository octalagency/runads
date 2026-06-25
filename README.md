# RunAds — AI-Powered Facebook Ads Platform
**runads.live** | Made in Bangladesh 🇧🇩

## Stack
- **Backend:** Node.js + Express + PostgreSQL
- **Frontend:** Vanilla HTML/CSS/JS
- **AI:** Claude (targeting) + DALL-E 3 (images)
- **Server:** DigitalOcean Singapore + Nginx + PM2 + SSL

## Structure
```
runads/
├── backend/
│   ├── lib/db.js              # PostgreSQL connection + schema
│   ├── middleware/auth.js     # JWT auth + admin check
│   ├── routes/
│   │   ├── auth.js            # Register, Login, Profile
│   │   ├── campaigns.js       # Campaign CRUD
│   │   └── admin.js           # Full admin management
│   ├── server.js              # Main entry
│   └── package.json
├── frontend/
│   ├── index.html             # Landing page
│   ├── login.html             # Customer login/register
│   ├── admin-login.html       # Admin login
│   ├── dashboard.html         # Customer dashboard
│   └── admin.html             # Admin panel
└── ecosystem.config.cjs       # PM2 config
```

## API Endpoints

### Auth
- `POST /api/auth/register` — নতুন account
- `POST /api/auth/login` — Login
- `GET /api/auth/me` — Current user
- `PUT /api/auth/profile` — Update profile
- `PUT /api/auth/password` — Change password

### Campaigns
- `GET /api/campaigns` — List campaigns
- `POST /api/campaigns` — Create campaign
- `GET /api/campaigns/:id` — Get campaign
- `PATCH /api/campaigns/:id/status` — Update status
- `DELETE /api/campaigns/:id` — Delete
- `GET /api/campaigns/stats/overview` — Stats

### Admin (admin token required)
- `GET /api/admin/stats` — Dashboard stats
- `GET /api/admin/users` — Users list
- `PUT /api/admin/users/:id` — Update user
- `POST /api/admin/users` — Create user
- `GET /api/admin/campaigns` — All campaigns
- `GET /api/admin/revenue` — Revenue data
- `GET /api/admin/tickets` — Support tickets
- `GET /api/admin/logs` — System logs

## Default Admin
- Email: `admin@runads.live`
- Password: `password`
- **⚠️ Change immediately after first login!**

## Pricing
| Plan | Price | Campaigns |
|------|-------|-----------|
| Trial | Free | 3 (7 days) |
| Basic | ৳499/মাস | 5 |
| Pro | ৳1,499/মাস | 20 |
| Agency | ৳3,999/মাস | Unlimited |
