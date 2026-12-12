# SubDub — Subscription Tracker Backend API

[![Live API](https://img.shields.io/badge/Live%20API-Render-46E3B7?style=for-the-badge&logo=render&logoColor=white)](https://subscription-tracker-backend-xdi8.onrender.com)
[![Node.js](https://img.shields.io/badge/Node.js-ESM-339933?style=for-the-badge&logo=nodedotjs&logoColor=white)](https://nodejs.org/)
[![Express.js](https://img.shields.io/badge/Express-4.x-000000?style=for-the-badge&logo=express&logoColor=white)](https://expressjs.com/)
[![MongoDB](https://img.shields.io/badge/MongoDB-Mongoose-47A248?style=for-the-badge&logo=mongodb&logoColor=white)](https://www.mongodb.com/)
[![Upstash Workflow](https://img.shields.io/badge/Upstash-Workflow%20%26%20QStash-00E9A3?style=for-the-badge&logo=upstash&logoColor=black)](https://upstash.com/)
[![Arcjet](https://img.shields.io/badge/Arcjet-WAF%20%26%20Rate%20Limit-6C47FF?style=for-the-badge)](https://arcjet.com/)
[![Nodemailer](https://img.shields.io/badge/Nodemailer-Email%20Alerts-0F9D58?style=for-the-badge&logo=gmail&logoColor=white)](https://nodemailer.com/)

A production-ready RESTful backend API for tracking recurring subscriptions, monitoring upcoming renewals, and automatically sending scheduled email reminders **7, 5, 2, and 1 days** before each renewal date.

**Live Deployment:** [https://subscription-tracker-backend-xdi8.onrender.com](https://subscription-tracker-backend-xdi8.onrender.com)  
**Interactive API Docs (Swagger UI):** [https://subscription-tracker-backend-xdi8.onrender.com/api-docs](https://subscription-tracker-backend-xdi8.onrender.com/api-docs)

---

## Key Features

- **Authentication & Token Revocation:** Sign-up, sign-in, and sign-out with `bcryptjs` password hashing and JWTs backed by a server-side `tokenVersion` (sign-out and password updates immediately invalidate older tokens).
- **Role-Based Access Control (RBAC):** User and Admin roles (`user`, `admin`), ownership checks on subscriptions and user accounts, and transactional cascade deletion of users and their subscriptions.
- **Subscription Lifecycle Management:** Full CRUD, pagination, calendar-accurate `renewalDate` calculation (`dayjs`), renewal cycle rollover (`PUT /renew`), cancellation (`409` guard if already cancelled), 7-day upcoming renewals filter, and automatic expiry detection.
- **Interactive OpenAPI Documentation:** Built-in OpenAPI 3.0 spec (`/api-docs.json`) and Swagger UI (`/api-docs`) for testing endpoints directly in the browser.
- **Durable Renewal Reminder Workflows:** Powered by `@upstash/workflow` and QStash. Workflows deterministically sleep until `7`, `5`, `2`, and `1` days prior to renewal, re-verify the subscription's live status and `renewalDate` in MongoDB before sending, and deliver responsive HTML reminder emails via Nodemailer.
- **Automated Test Suite & Security Hardening:** Node.js `node:test` suite covering models, auth/RBAC, error handling, email escaping, and docs routes, paired with Arcjet Shield/rate limiting, QStash signature verification, and configurable `CORS_ORIGIN`.

---

## System Architecture

```mermaid
flowchart LR
    Client["Client / Frontend / cURL"] -->|HTTPS + Bearer JWT| API["Express API (Render)"]
    API --> Arcjet["Arcjet Middleware (Shield + Rate Limit)"]
    Arcjet --> Auth["JWT & RBAC Middleware"]
    Auth --> Controllers["Controllers & Validation"]
    Controllers --> DB[("MongoDB Atlas")]
    Controllers -->|"Trigger Workflow"| QStash["Upstash QStash"]
    QStash -->|"Signed Webhook + Sleep/Replay"| Workflow["/api/v1/workflows/subscription/reminder"]
    Workflow -->|"Re-verify State"| DB
    Workflow -->|"HTML Reminder Email"| SMTP["Nodemailer (Gmail SMTP)"]
```

### Reminder Workflow Sequence

```mermaid
sequenceDiagram
    autonumber
    participant User as Client
    participant API as Express API
    participant DB as MongoDB Atlas
    participant QStash as Upstash Workflow
    participant Mail as Nodemailer

    User->>API: POST /api/v1/subscriptions
    API->>DB: Save subscription (auto-compute renewalDate)
    API->>QStash: Trigger reminder workflow
    API-->>User: 201 Created

    loop For 7, 5, 2, 1 days before renewalDate
        QStash->>API: POST /api/v1/workflows/subscription/reminder
        API->>QStash: sleepUntil(reminderDate)
        QStash-->>API: Wakeup callback on reminderDate
        API->>DB: Re-fetch subscription (check active & renewalDate)
        alt Still active & date unchanged
            API->>Mail: Send HTML reminder email
        else Cancelled, deleted, or rescheduled
            API-->>QStash: Skip stale reminder
        end
    end
```

---

## Tech Stack

| Layer | Technology |
| --- | --- |
| **Runtime & Framework** | Node.js (ES Modules), Express 4 |
| **Database & ODM** | MongoDB Atlas, Mongoose 9 |
| **Authentication & Security** | `jsonwebtoken`, `bcryptjs`, `@arcjet/node` (Shield, Rate Limiting) |
| **Background Workflows** | `@upstash/workflow`, Upstash QStash |
| **Email Delivery** | `nodemailer`, `dayjs` |
| **Linting & Dev** | ESLint, Nodemon, `dotenv` |

---

## API Reference

**Base URL:** `https://subscription-tracker-backend-xdi8.onrender.com/api/v1`

### Health Check & Documentation

| Method | Endpoint | Auth | Description |
| --- | --- | --- | --- |
| `GET` | `/` | Public | Returns API welcome message |
| `GET` | `/api-docs` | Public | Interactive Swagger UI API Explorer |
| `GET` | `/api-docs.json` | Public | OpenAPI 3.0.3 JSON specification |

### Auth (`/api/v1/auth`)

| Method | Endpoint | Auth | Description |
| --- | --- | --- | --- |
| `POST` | `/api/v1/auth/sign-up` | Public | Register a user and return JWT + user |
| `POST` | `/api/v1/auth/sign-in` | Public | Authenticate user and return JWT + user |
| `POST` | `/api/v1/auth/sign-out` | Bearer JWT | Increment `tokenVersion` to revoke active tokens |

### Users (`/api/v1/users`)

| Method | Endpoint | Auth | Description |
| --- | --- | --- | --- |
| `POST` | `/api/v1/users` | Public | Alias for user sign-up |
| `GET` | `/api/v1/users/me` | Bearer JWT | Get current authenticated user |
| `GET` | `/api/v1/users` | Admin JWT | List all users (paginated `?page=1&limit=50`) |
| `GET` | `/api/v1/users/:id` | Self or Admin | Get user profile by ID |
| `PUT` | `/api/v1/users/:id` | Self or Admin | Update `name`, `email`, or `password` |
| `DELETE` | `/api/v1/users/:id` | Self or Admin | Delete user and all their subscriptions |

### Subscriptions (`/api/v1/subscriptions`)

| Method | Endpoint | Auth | Description |
| --- | --- | --- | --- |
| `GET` | `/api/v1/subscriptions` | Bearer JWT | List current user's subscriptions (paginated) |
| `GET` | `/api/v1/subscriptions/upcoming-renewals` | Bearer JWT | Active subscriptions renewing within 7 days |
| `GET` | `/api/v1/subscriptions/user/:id` | Self or Admin | List subscriptions for a specific user |
| `GET` | `/api/v1/subscriptions/:id` | Owner JWT | Get a single subscription by ID |
| `POST` | `/api/v1/subscriptions` | Bearer JWT | Create subscription & schedule reminders |
| `PUT` | `/api/v1/subscriptions/:id` | Owner JWT | Update subscription (reschedules on date change) |
| `PUT` | `/api/v1/subscriptions/:id/cancel` | Owner JWT | Cancel an active/expired subscription |
| `PUT` | `/api/v1/subscriptions/:id/renew` | Owner JWT | Roll over to next billing cycle & schedule reminders |
| `DELETE` | `/api/v1/subscriptions/:id` | Owner JWT | Permanently delete a subscription |

### Workflows (`/api/v1/workflows`)

| Method | Endpoint | Auth | Description |
| --- | --- | --- | --- |
| `POST` | `/api/v1/workflows/subscription/reminder` | QStash Signature | Upstash Workflow durable reminder executor |

---

## Quick Example Requests

### 1. Sign Up

```bash
curl -X POST https://subscription-tracker-backend-xdi8.onrender.com/api/v1/auth/sign-up \
  -H "Content-Type: application/json" \
  -d '{
    "name": "Alex Rivera",
    "email": "alex@example.com",
    "password": "password123"
  }'
```

### 2. Create a Subscription

```bash
curl -X POST https://subscription-tracker-backend-xdi8.onrender.com/api/v1/subscriptions \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer <YOUR_JWT_TOKEN>" \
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

> **Supported Enums:**
> - `currency`: `USD`, `EUR`, `GBP` (default `USD`)
> - `frequency`: `daily`, `weekly`, `monthly`, `yearly`
> - `category`: `sports`, `news`, `entertainment`, `lifestyle`, `technology`, `finance`, `politics`, `others`
> - `paymentsMethod`: `CreditCard`, `PayPal`, `Stripe`, `Others`

---

## Project Structure

```text
Subscription-Backed/
├── app.js                         # Express entry point, CORS, middleware & server bootstrap
├── config/                        # Env loader, Arcjet, Nodemailer & Upstash client config
├── controllers/                   # Auth, User, Subscription & Upstash Workflow handlers
├── database/                      # Cached MongoDB connection helper
├── middlewares/                   # JWT auth, Admin RBAC, Arcjet & error middleware
├── models/                        # Mongoose User & Subscription schemas
├── routes/                        # Express v1 API route definitions
├── tests/                         # Automated node:test unit & route test suite
├── utils/                         # OpenAPI spec, HTML email template & reminder sender
└── .env.example                   # Environment variable template
```

---

## Local Development Setup

1. **Clone & install dependencies:**
   ```bash
   git clone https://github.com/Nischay-K/Subscription-tracker-backend.git
   cd Subscription-tracker-backend
   npm install
   ```

2. **Create `.env.development.local`** from [`.env.example`](.env.example) and fill in your credentials (`DB_URI`, `JWT_SECRET`, `ARCJET_KEY`, `EMAIL_USER`, `EMAIL_PASSWORD`, and QStash keys).

3. **Run Upstash QStash local dev server** (for testing workflows locally):
   ```bash
   npx @upstash/qstash-cli dev
   ```

4. **Start the API server:**
   ```bash
   npm run dev
   ```

5. **Run linter and tests:**
   ```bash
   npm run lint
   npm test
   ```

---

## Environment Variables

| Variable | Description |
| --- | --- |
| `PORT` | Server port (defaults to `5500`) |
| `NODE_ENV` | `development` or `production` |
| `SERVER_URL` | Public base URL used for QStash callbacks (no trailing slash) |
| `CORS_ORIGIN` | Optional comma-separated allowed frontend origins (or `*`) |
| `DB_URI` | MongoDB Atlas connection URI |
| `MONGODB_DNS_SERVERS` | Optional custom DNS servers (e.g. `1.1.1.1`) |
| `JWT_SECRET` | Secret key for signing JWTs |
| `JWT_EXPIRES_IN` | Token lifetime (e.g. `1d`) |
| `ARCJET_KEY` | Arcjet site key |
| `ARCJET_ENV` | `development` or `production` |
| `QSTASH_URL` | Upstash QStash endpoint URL |
| `QSTASH_TOKEN` | Upstash QStash read/write token |
| `QSTASH_CURRENT_SIGNING_KEY` | QStash webhook current signing key |
| `QSTASH_NEXT_SIGNING_KEY` | QStash webhook next signing key |
| `EMAIL_USER` | Gmail sender address |
| `EMAIL_PASSWORD` | Google App Password |
