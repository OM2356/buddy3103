# Buddy Elder AI — Supabase Database Migrations

## Running Migrations in Supabase

### Option A: Supabase Dashboard SQL Editor (Recommended for Beginners)
1. Open your Supabase project dashboard and click **SQL Editor** in the left sidebar.
2. Click **New query**.
3. Open `001_initial_schema.sql` from this folder, copy the entire file, and paste it into the SQL Editor.
4. Click **Run** (or press `Ctrl+Enter` / `Cmd+Enter`).
5. Confirm that all 20 tables appear under **Table Editor** (`users`, `sessions`, `user_settings`, `conversations`, `messages`, `check_ins`, `caregiver_links`, `reminders`, `alerts`, `notifications`, etc.).

### Option B: Automatic Startup Check + CLI (`psql`)
When the backend starts with `DATABASE_URL` configured, `ensureSchemaReady()` checks if the `users` table exists and automatically applies `001_initial_schema.sql` if the database is brand new. You can also run it manually:

```bash
psql "$DATABASE_URL" -f server/db/migrations/001_initial_schema.sql
```

## Migrating Existing Data from SQLite
If you previously ran Buddy Elder AI with SQLite (`data/buddy-elder.db` or `/data/buddy-elder.db`), run the idempotent migration script to copy all existing users, profiles, conversations, chat history, reminders, caregiver links, and settings into Supabase PostgreSQL without deleting your SQLite file:

```bash
DATABASE_URL="postgresql://..." npm run db:migrate:sqlite-to-pg -- --sqlite ./data/buddy-elder.db
```

## Row Level Security (RLS) Policies
- Every table has `ENABLE ROW LEVEL SECURITY` turned on.
- Direct browser access via Supabase's `anon` and `authenticated` PostgREST roles is denied (`REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon, authenticated`).
- All database reads and writes flow through the Node.js + Express backend (`DATABASE_URL`), which enforces JWT/cookie session verification, role-based access (`senior`, `caregiver`, `admin`), ownership checks, and senior-controlled caregiver permissions.
