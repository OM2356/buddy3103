# Buddy Elder AI — Beginner Deployment Guide (Supabase + Render + Vercel)

This guide walks you step by step through deploying **Buddy Elder AI** using:
- **Supabase PostgreSQL** for permanent cloud database storage (users, sessions, check-ins, reminders, conversations, scam assessments, alerts, and audit logs)
- **Render Web Service** for the Node.js + Express backend API (`server.ts`)
- **Vercel** or **Render Static Site** for the React + Vite frontend (`dist/`)

> **Important Security Rule:** Never commit `.env` files or paste secret keys (`DATABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `GEMINI_API_KEY`, `JWT_SECRET`, `ADMIN_PASSCODE`) into frontend `VITE_*` variables or GitHub commits.

---

## Step 1: Create Your Supabase Project

1. Go to [https://supabase.com](https://supabase.com) and sign in.
2. Click **New project**.
3. Choose your organization, give the project a name (for example, `buddy-elder-ai`), and create a strong **Database Password** (save this password safely).
4. Pick a region close to your users (for example, Singapore or Mumbai, matching `render.yaml`).
5. Click **Create new project** and wait ~2 minutes for provisioning to finish.

---

## Step 2: Run the Database Schema Migration in Supabase

1. Open your Supabase project dashboard and click **SQL Editor** in the left sidebar.
2. Click **New query**.
3. Open `server/db/migrations/001_initial_schema.sql` from this repository, copy its entire SQL contents, and paste it into the Supabase SQL Editor.
4. Click **Run** (bottom right).
5. You should see a success message. Go to **Table Editor** in the sidebar and confirm all **20 tables** exist (`users`, `sessions`, `password_resets`, `system_config`, `user_settings`, `emergency_contacts`, `caregiver_links`, `permission_requests`, `permission_history`, `conversations`, `messages`, `check_ins`, `scam_assessments`, `lesson_progress`, `alerts`, `reminders`, `notifications`, `messaging_onboarding`, `feedback`, `audit_logs`), with Row Level Security (RLS) enabled on every table.

---

## Step 3: Get Your Supabase Connection String (`DATABASE_URL`) and API Keys

1. In Supabase, click **Connect** (top bar) or go to **Project Settings → Database**.
2. Choose **Session pooler** or **Transaction pooler** (the IPv4-compatible `*.pooler.supabase.com:6543` URI is recommended so Render connects reliably over IPv4).
3. Copy the PostgreSQL URI and replace `[YOUR-PASSWORD]` with your database password. Example format:
   ```text
   postgresql://postgres.<project-ref>:<your-db-password>@aws-0-<region>.pooler.supabase.com:6543/postgres
   ```
4. Go to **Project Settings → API** and note:
   - `SUPABASE_URL` (Project URL, e.g. `https://<project-ref>.supabase.co`)
   - `SUPABASE_ANON_KEY` (anon public key)
   - `SUPABASE_SERVICE_ROLE_KEY` (service_role secret key — backend only)

---

## Step 4: (Optional) Migrate Existing Local SQLite Data to Supabase

If you already have user accounts, caregiver links, chat history, check-ins, or reminders in an existing SQLite `.db` file:

1. Keep a backup copy of your `.db` file before running anything.
2. Set `DATABASE_URL` in your local shell or `.env` to your Supabase PostgreSQL URI.
3. Run the safe, read-only, idempotent migration script:
   ```bash
   npm run db:migrate:sqlite-to-pg -- --sqlite ./data/buddy-elder.db
   ```
   - The script opens the SQLite file in **read-only mode** (`{ readOnly: true }`), never modifies or deletes your SQLite file, inserts rows in parent-to-child foreign-key order, and uses `ON CONFLICT DO NOTHING` inside a single PostgreSQL transaction so re-running it will not create duplicate rows.

---

## Step 5: Get Your Google Gemini API Key

1. Visit [https://aistudio.google.com/apikey](https://aistudio.google.com/apikey).
2. Create or copy your **Gemini API Key**.
3. Keep it strictly on the backend (`GEMINI_API_KEY`). Never create `VITE_GEMINI_API_KEY`.

---

## Step 6: Push Your Latest Code to GitHub

1. Run `git status` locally to make sure `.env`, `node_modules`, and `*.db` files are not staged.
2. Commit and push your updated repository to GitHub (`main` branch).

---

## Step 7: Deploy the Backend on Render (Web Service)

1. Go to [https://dashboard.render.com](https://dashboard.render.com) and click **New + → Web Service**.
2. Connect your GitHub repository (`Buddy_Ai_Agent_3103`).
3. Configure the service settings (these match `render.yaml` in the repo root):
   - **Name**: `buddy-elder-ai-backend`
   - **Root Directory**: `.` (leave blank or `.`)
   - **Runtime**: `Node`
   - **Build Command**: `npm install && npm run lint`
   - **Start Command**: `npm start`
   - **Health Check Path**: `/health`
   - **Plan**: `Free` (or Starter for always-on without cold starts)

---

## Step 8: Add Backend Environment Variables on Render

In your Render Web Service → **Environment**, add these variables:

| Variable | Value / Example | Notes |
| --- | --- | --- |
| `NODE_ENV` | `production` | Required |
| `DATABASE_URL` | `postgresql://postgres.<ref>:<pass>@aws-0-<region>.pooler.supabase.com:6543/postgres` | Required (Backend only) |
| `SUPABASE_URL` | `https://<project-ref>.supabase.co` | Recommended |
| `SUPABASE_ANON_KEY` | `<your-supabase-anon-key>` | Backend reference |
| `SUPABASE_SERVICE_ROLE_KEY` | `<your-supabase-service-role-key>` | Backend only |
| `GEMINI_API_KEY` | `<your-gemini-api-key>` | Required for Buddy AI & Scam Check |
| `GEMINI_MODEL` | `gemini-4-hydrogen` | Default primary model |
| `GEMINI_FALLBACK_MODEL` | `gemini-3.1-flash-lite` | Automatic fallback model |
| `JWT_SECRET` | `<random-string-32+-chars>` | Required for restart-safe sessions |
| `ADMIN_PASSCODE` | `<strong-admin-passcode>` | Required for Admin Console sign-in |
| `APP_URL` | `https://buddy-ai-agent-3103-jvj5.vercel.app` | Primary frontend URL |
| `ALLOWED_ORIGINS` | `https://buddy-ai-agent-3103-jvj5.vercel.app,https://buddy-ai-agent-3103.vercel.app` | Comma-separated frontend URLs |
| `BUDDY_MESSAGING_NUMBER` | `+14155550100` (optional) | E.164 format if configured |

> Note: Render automatically sets `PORT` (for example `10000`) and `RENDER=true`. `server.ts` automatically binds to `0.0.0.0:${process.env.PORT}`.

Click **Create Web Service** (or **Save Changes**) and wait for the deploy to become **Live**. Copy your Render backend URL, for example:
`https://buddy-elder-ai-backend.onrender.com`

---

## Step 9: Verify Backend Health Before Deploying Frontend

Open these URLs in your browser or run `curl`:

1. `https://your-render-backend.onrender.com/health`
   - Expected HTTP `200` JSON:
     ```json
     { "status": "ok", "database": "connected", "engine": "postgres", "environment": "production", "timestamp": "..." }
     ```
2. `https://your-render-backend.onrender.com/api/health`
   - Expected HTTP `200` JSON showing `database.engine: "postgres"`, `database.durable: true`, `auth.configured: true`, and `ai.configured: true`.

If `/health` returns `503`, check your Render **Logs** tab to see whether `DATABASE_URL` or `JWT_SECRET` needs correction.

---

## Step 10: Deploy Frontend on Vercel

1. Go to [https://vercel.com](https://vercel.com) and open your project (or import the GitHub repo).
2. Set the build settings:
   - **Framework Preset**: `Vite`
   - **Root Directory**: `.`
   - **Build Command**: `npm install && npm run build`
   - **Output Directory**: `dist`
3. Under **Environment Variables**, set:
   - `VITE_API_BASE_URL` = `https://your-render-backend.onrender.com` *(no trailing slash)*
   - Do **NOT** put `DATABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `GEMINI_API_KEY`, or `JWT_SECRET` in Vercel frontend variables.
4. Click **Redeploy** so Vite bakes `VITE_API_BASE_URL` into the built bundle.

---

## Step 11: Alternative Frontend Option — Render Static Site

If you prefer hosting both backend and frontend on Render:

1. In Render, click **New + → Static Site** and select the same GitHub repository.
2. Configure:
   - **Root Directory**: `.`
   - **Build Command**: `npm install && npm run build`
   - **Publish Directory**: `dist`
3. Add **Redirect/Rewrite Rule** so React client routes work on page refresh:
   - Source: `/*` → Destination: `/index.html` → Action: `Rewrite`
4. Add Environment Variable:
   - `VITE_API_BASE_URL` = `https://your-render-backend.onrender.com`
5. Add your Render Static Site URL (e.g. `https://buddy-elder-ai-web.onrender.com`) to `ALLOWED_ORIGINS` and `APP_URL` on the Render backend service.

---

## Step 12: Keep `ALLOWED_ORIGINS` Updated

Every frontend domain that talks to your Render backend must be included in `ALLOWED_ORIGINS` (comma-separated, no trailing slashes), for example:
```text
https://buddy-ai-agent-3103-jvj5.vercel.app,https://buddy-ai-agent-3103.vercel.app,https://buddy-elder-ai-web.onrender.com
```
- The backend rejects overly broad wildcards like `https://*.onrender.com` or `https://*.vercel.app` for security.
- After editing `ALLOWED_ORIGINS` on Render, wait for the quick automatic service restart.

---

## Step 13: Run Your Live End-to-End Test Checklist

1. Open your deployed frontend URL. If the Render free tier was sleeping, wait 15–30 seconds for the friendly *"Waking up Buddy Elder AI server..."* screen to finish (or click **Retry**).
2. Register a new Senior account and sign in.
3. Submit a daily check-in, create a reminder, and send a message to Buddy AI.
4. Refresh the browser (`F5`) — verify you remain signed in and all records are still displayed.
5. In Supabase **Table Editor**, check `users`, `sessions`, `check_ins`, `reminders`, and `messages` to confirm rows were written to PostgreSQL.
6. Sign out and sign back in — verify login works cleanly and protected endpoints return `401` when signed out.

---

## Step 14: Common Troubleshooting Quick Reference

- **CORS error in browser console**: Verify your exact frontend origin (with `https://` and no trailing `/`) is listed in Render `ALLOWED_ORIGINS`.
- **`503` on `/health` (`database: disconnected`)**: Check `DATABASE_URL` in Render uses the Supabase pooler URI, URL-encodes any special characters in the DB password, and includes no placeholder brackets.
- **API calls hitting Vercel HTML instead of Render**: Confirm `VITE_API_BASE_URL` is set to your `https://...onrender.com` URL and redeploy the frontend (Vite reads `VITE_*` at build time).
- **Render slow first response**: Normal on Render's free tier after 15 minutes of inactivity; the UI automatically retries once and shows a Retry button.
