# SubDub — Subscription Tracker

[![CI](https://github.com/Nischay-K/Subscription-tracker-backend/actions/workflows/ci.yml/badge.svg)](https://github.com/Nischay-K/Subscription-tracker-backend/actions/workflows/ci.yml)
[![Live API](https://img.shields.io/badge/API-Live%20on%20Render-46E3B7?logo=render&logoColor=white)](https://subscription-tracker-backend-xdi8.onrender.com)
[![Swagger Docs](https://img.shields.io/badge/Docs-OpenAPI%203.0-85EA2D?logo=swagger&logoColor=black)](https://subscription-tracker-backend-xdi8.onrender.com/api-docs)

A full-stack subscription tracker I built to keep tabs on recurring charges and get email reminders before a renewal hits.

Most tutorial projects schedule reminders with `setTimeout` or an in-memory cron job, which breaks as soon as the server restarts. Here, renewal reminders run through **Upstash QStash workflows** that sleep externally until 7, 5, 2, and 1 days before the renewal date, wake the API back up, and check MongoDB again before sending the email so cancelled or edited subscriptions don't fire stale alerts.

- **Live API:** [subscription-tracker-backend-xdi8.onrender.com](https://subscription-tracker-backend-xdi8.onrender.com)
- **Interactive Swagger UI:** [subscription-tracker-backend-xdi8.onrender.com/api-docs](https://subscription-tracker-backend-xdi8.onrender.com/api-docs)

---

## Architecture

```mermaid
flowchart LR
    UI["React + Vite Dashboard (/client)"] -->|JSON + Bearer JWT| API["Express API (Render)"]
    API --> Log["Morgan Logger + CORS"]
    Log --> AJ["Arcjet (Shield + Rate Limit)"]
    AJ --> Auth["JWT + tokenVersion Check"]
    Auth --> Ctrl["Controllers & Mongoose Models"]
    Ctrl <-->|"Compound Indexes"| DB[("MongoDB Atlas")]
    Ctrl -->|"Trigger on Create / Renew / Reschedule"| QStash["Upstash QStash"]
    QStash -->|"Signed Webhook Replay"| WF["/api/v1/workflows/subscription/reminder"]
    WF -->|"Verify Active State"| DB
    WF -->|"Primary"| Resend["Resend REST API"]
    WF -->|"Fallback"| Gmail["Nodemailer (Gmail SMTP)"]
```

### How the Reminder Workflow Runs

```mermaid
sequenceDiagram
    participant Client
    participant API as Express API
    participant DB as MongoDB
    participant QStash as Upstash Workflow
    participant Email as Resend / Gmail

    Client->>API: POST /api/v1/subscriptions
    API->>DB: Save subscription + calendar renewalDate
    API->>QStash: Trigger reminder workflow
    API-->>Client: 201 Created

    loop 7, 5, 2, 1 days before renewalDate
        QStash->>API: POST /api/v1/workflows/subscription/reminder
        API->>QStash: sleepUntil(reminderDate)
        QStash-->>API: Wakeup callback
        API->>DB: Re-fetch subscription (check status & date)
        alt Active and renewalDate matches
            API->>Email: Send HTML reminder
        else Cancelled, deleted, or rescheduled
            API-->>QStash: Skip stale reminder
        end
    end
```

---

## What's Implemented

- **Auth & Real Sign-Out:** Passwords hashed with `bcryptjs` (`12` rounds). Each user has a `tokenVersion` field; signing out or changing a password increments it so old JWTs stop working immediately instead of staying valid until expiry.
- **Role-Based Access & Cleanup:** Separate `user` and `admin` permissions. Deleting a user removes both the account and all of their subscriptions (uses a MongoDB transaction on replica sets, with a fallback for standalone local instances).
- **Calendar-Accurate Billing Cycles:** Uses `dayjs` calendar intervals (`day`, `week`, `month`, `year`) instead of fixed `30`/`365`-day math, plus a `PUT /api/v1/subscriptions/:id/renew` endpoint to roll active or expired plans forward.
- **Frontend Dashboard (`client/`):** React + Vite interface with sign-in/sign-up, estimated monthly spend summary, 7-day upcoming renewal alerts, status filters, and create/edit/renew/cancel/delete actions.
- **Email Delivery with Fallback:** Uses the Resend REST API when `RESEND_API_KEY` is present and falls back to Nodemailer (Gmail App Password) otherwise. Escapes user strings before rendering HTML emails.
- **Security, Docs & CI:** Arcjet Shield + token-bucket rate limiting (`5` tokens per `10s`, burst `10`), `morgan` request logging, OpenAPI 3.0 docs at `/api-docs`, `node:test` unit/route tests, and GitHub Actions CI.

---

## Endpoints

Base path: `/api/v1` (or test everything interactively in [Swagger UI](https://subscription-tracker-backend-xdi8.onrender.com/api-docs)).

| Group | Method & Path | Notes |
| --- | --- | --- |
| **Health & Docs** | `GET /` · `GET /api-docs` · `GET /api-docs.json` | Status, Swagger UI, OpenAPI spec |
| **Auth** | `POST /auth/sign-up` · `POST /auth/sign-in` · `POST /auth/sign-out` | Returns JWT; sign-out revokes token |
| **Users** | `GET /users/me` · `GET /users` · `GET/PUT/DELETE /users/:id` | `GET /users` is admin-only |
| **Subscriptions** | `GET/POST /subscriptions` · `GET /subscriptions/upcoming-renewals` | Paginated (`limit <= 100`) |
| **Subscription Actions** | `GET/PUT/DELETE /subscriptions/:id` · `PUT /subscriptions/:id/cancel` · `PUT /subscriptions/:id/renew` | Owner-scoped |
| **Workflows** | `POST /workflows/subscription/reminder` | QStash-signed webhook |

<details>
<summary>Sample cURL calls</summary>

```bash
# Sign up
curl -X POST https://subscription-tracker-backend-xdi8.onrender.com/api/v1/auth/sign-up \
  -H "Content-Type: application/json" \
  -d '{"name":"Alex Rivera","email":"alex@example.com","password":"password123"}'

# Create a subscription (auto-calculates renewalDate from startDate + frequency)
curl -X POST https://subscription-tracker-backend-xdi8.onrender.com/api/v1/subscriptions \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer <YOUR_TOKEN>" \
  -d '{
    "name": "Netflix",
    "price": 15.99,
    "currency": "USD",
    "frequency": "monthly",
    "category": "entertainment",
    "paymentsMethod": "CreditCard",
    "startDate": "2026-12-01T00:00:00.000Z"
  }'
```

</details>

---

## Project Layout

```text
├── app.js                     # Express app, CORS, Swagger routes, server startup
├── config/                    # Env loader, Arcjet, Nodemailer, Upstash client
├── controllers/               # Route handlers & QStash workflow logic
├── database/                  # Cached Mongoose connection helper
├── middlewares/               # JWT auth, admin guard, Arcjet, error handler
├── models/                    # User & Subscription schemas + compound indexes
├── routes/                    # /api/v1 route definitions
├── tests/                     # node:test suite (auth, models, controllers, email, docs)
├── utils/                     # OpenAPI spec, HTML email template, Resend/SMTP sender
├── client/                    # React + Vite frontend dashboard
└── .github/workflows/ci.yml   # Lint, test, and frontend build checks
```

---

## Running Locally

### 1. Backend

```bash
git clone https://github.com/Nischay-K/Subscription-tracker-backend.git
cd Subscription-tracker-backend
npm install
```

Copy [`.env.example`](.env.example) to `.env.development.local` and fill in your MongoDB URI, `JWT_SECRET`, `ARCJET_KEY`, email credentials (`RESEND_API_KEY` or `EMAIL_USER`/`EMAIL_PASSWORD`), and QStash credentials.

To test scheduled reminders locally without exposing `localhost`:
```bash
npx @upstash/qstash-cli dev
```

Start the API and run checks:
```bash
npm run dev      # http://localhost:5500
npm run lint     # ESLint
npm test         # node:test suite
```

### 2. Frontend (`client/`)

```bash
cd client
npm install
npm run dev      # http://localhost:5173 (proxies /api to localhost:5500)
```

For production builds (e.g. deploying `client/` to Vercel or Netlify), set `VITE_API_URL` in `client/.env` (see [`client/.env.example`](client/.env.example)) and add that frontend URL to `CORS_ORIGIN` on the backend.

---

## Future Roadmap

- **Redis-backed `tokenVersion` cache:** Offload the per-request MongoDB lookup in `authorize` to Upstash Redis for lower auth latency under higher traffic.
- **Multi-currency normalization:** Convert `USD`, `EUR`, and `GBP` totals to a user's preferred display currency using cached exchange rates instead of raw numeric sums.
- **Automated renewal rollover option:** Add an `autoRenew` toggle so recurring subscriptions advance automatically via QStash after the final reminder instead of waiting for manual `PUT /renew`.
- **Extra notification channels & exports:** Support Slack/Discord webhook alerts alongside email, plus CSV export for monthly expense tracking.
