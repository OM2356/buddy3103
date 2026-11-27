# Buddy Elder AI — Production Deployment & Operations Guide

## 1. Architecture Overview

- **Frontend (Vercel)**: React 19 + Vite SPA (`dist/`), configured via `VITE_API_BASE_URL` pointing to the public Railway backend origin.
- **Backend (Railway)**: Express + Node.js (`server.ts` -> `server/app.ts`) with SQLite (`node:sqlite`, WAL mode) persisted on a Railway Volume mounted at `/data`.
- **Background Reminder Scheduler**: In-process 30-second scheduler (`server/reminders.ts`) inside the Railway backend reads due scheduled reminders from SQLite, prevents duplicate delivery with atomic `BEGIN IMMEDIATE` transactions and `last_sent_at` guards, and schedules next `daily`/`weekly` occurrences in the user's configured IANA timezone.

---

## 2. Required Railway Backend Configuration

1. **Attach Persistent Volume (Mandatory)**:
   - Service -> Volumes -> Add Volume
   - Mount Path: `/data`
2. **Environment Variables**:
   - `NODE_ENV=production`
   - `PORT` — injected automatically by Railway (`server.ts` binds `0.0.0.0:${PORT || 3000}`)
   - `BUDDY_DB_PATH=/data/buddy-elder.db`
   - `APP_URL=https://buddy-ai-agent-3103.vercel.app`
   - `ALLOWED_ORIGINS=https://buddy-ai-agent-3103.vercel.app,https://buddy-ai-agent-3103-jvj5.vercel.app,https://buddy-ai-agent-3103-*.vercel.app`
   - `JWT_SECRET=<strong-random-64-char-hex-secret>`
   - `GEMINI_API_KEY=<real-google-gemini-api-key>`
   - `ADMIN_PASSCODE=<strong-admin-passcode>`
   - Optional: `GEMINI_MODEL=gemini-3.1-flash-lite`, `GEMINI_FALLBACK_MODEL=gemini-2.5-flash`
3. **Health Checks**:
   - `GET /api/health` — Returns full safe diagnostics (server status, DB connection & durability, AI configuration status, messaging config status, runtime environment, version) and returns `503` if DB is misconfigured/unhealthy.
   - `GET /api/health/live` — Liveness probe (`200 OK`).
   - `GET /api/health/ready` — Readiness probe (`200 OK` when DB is writable, `503` otherwise).

---

## 3. Required Vercel Frontend Configuration

1. **Environment Variables (Production & Preview)**:
   - `VITE_API_BASE_URL=https://buddyaiagent3103-production.up.railway.app`
2. **Build-Time Validation**:
   - `vite.config.ts` (`validateBuildApiBaseUrl`) runs automatically during `vite build`:
     - Strips trailing `/` and `/api`.
     - Rejects malformed URLs, `.railway.internal` private hostnames, `localhost`/`127.0.0.1` in production builds, and non-HTTPS URLs in production builds.

---

## 4. SQLite Backup & Recovery Procedure

SQLite runs in `WAL` mode (`buddy-elder.db`, `buddy-elder.db-wal`, `buddy-elder.db-shm`). Never copy the database file mid-write with plain `cp` without checkpointing or using SQLite's online backup API.

### Creating a Safe Backup (Railway SSH / Volume Shell)

```bash
# 1. Flush WAL pages and verify integrity
sqlite3 /data/buddy-elder.db "PRAGMA wal_checkpoint(TRUNCATE);"
sqlite3 /data/buddy-elder.db "PRAGMA integrity_check;"

# 2. Create a consistent hot snapshot
mkdir -p /data/backups
sqlite3 /data/buddy-elder.db ".backup '/data/backups/buddy-elder-$(date -u +%Y%m%dT%H%M%SZ).db'"

# 3. Verify the backup snapshot
sqlite3 /data/backups/buddy-elder-*.db "PRAGMA integrity_check;"
```

### Restoring from Backup

```bash
# 1. Stop writes or scale down the backend service briefly, then remove stale WAL/SHM files
rm -f /data/buddy-elder.db-wal /data/buddy-elder.db-shm

# 2. Restore verified backup file
cp /data/backups/buddy-elder-<TIMESTAMP>.db /data/buddy-elder.db

# 3. Verify integrity before starting the server
sqlite3 /data/buddy-elder.db "PRAGMA integrity_check;"
```
