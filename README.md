# Resume Rocket Pro

A fuller sellable version of the resume optimizer with:
- email/password auth
- JWT sessions
- free-tier monthly usage limits
- Stripe Checkout upgrade flow
- Stripe Billing Portal support
- OpenAI-powered resume optimization
- SQLite storage for simple local development

## Stack
- Frontend: React + Vite
- Backend: Node.js + Express
- Database: SQLite via better-sqlite3
- Auth: JWT + bcrypt
- Payments: Stripe Checkout + Billing Portal
- AI: OpenAI Responses API

## Quick start

### 1. Backend
```bash
cd backend
npm install
cp .env.example .env
# fill in OPENAI_API_KEY, JWT_SECRET, and optionally Stripe values
npm run dev
```

The backend runs on `http://localhost:3001`.

### 2. Frontend
```bash
cd frontend
npm install
npm run dev
```

The frontend runs on `http://localhost:5173`.

## Default product flow
- Users create an account or sign in.
- Free users get 3 resume optimizations per month.
- When they hit the limit, they can upgrade to Pro.
- Pro checkout uses Stripe-hosted Checkout.
- Existing Pro users can open the Stripe Billing Portal.

## Stripe setup
1. Create a recurring product and price in Stripe.
2. Copy the price ID into `STRIPE_PRICE_ID`.
3. Copy your secret key into `STRIPE_SECRET_KEY`.
4. Run a webhook forwarder during local development, then set `STRIPE_WEBHOOK_SECRET`.
5. Point the webhook to:
   - `POST http://localhost:3001/api/billing/webhook`

### Useful local webhook command
```bash
stripe listen --forward-to localhost:3001/api/billing/webhook
```

## Main API routes
- `POST /api/auth/register`
- `POST /api/auth/login`
- `GET /api/auth/me`
- `POST /api/optimize`
- `POST /api/billing/create-checkout-session`
- `POST /api/billing/create-portal-session`
- `POST /api/billing/webhook`

## Notes
- This app stores user data in `backend/resume-rocket.db`.
- Keep the OpenAI key and Stripe secret key on the server only.
- Free usage resets at the start of each month.
- The webhook upgrades the user to `pro` after checkout succeeds.
