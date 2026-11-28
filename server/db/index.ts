import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import type pg from 'pg';
import {
  createPostgresPool,
  DatabaseConfigError,
  getDatabaseUrl,
  getSupabaseConfigStatus,
  isProductionDeployment,
  isRailwayRuntime,
  isRenderRuntime,
  isValidPostgresUrl,
  isVercelRuntime,
  sanitizeDatabaseErrorMessage,
  toPostgresPlaceholders,
} from '../config/database.ts';

export {
  DatabaseConfigError,
  getDatabaseUrl,
  getSupabaseConfigStatus,
  isProductionDeployment,
  isRailwayRuntime,
  isRenderRuntime,
  isVercelRuntime,
};

export interface QueryExecutor {
  queryOne<T = Record<string, unknown>>(sql: string, ...params: unknown[]): Promise<T | undefined>;
  queryAll<T = Record<string, unknown>>(sql: string, ...params: unknown[]): Promise<T[]>;
  execute(sql: string, ...params: unknown[]): Promise<{ changes: number }>;
}

let pgPool: pg.Pool | null = null;
let pgSchemaPromise: Promise<void> | null = null;
let sqliteInstance: DatabaseSync | null = null;
let warnedEphemeral = false;

function isInsideTmpDir(resolvedPath: string): boolean {
  const tmpRoot = path.resolve(os.tmpdir());
  return resolvedPath === tmpRoot || resolvedPath.startsWith(tmpRoot + path.sep);
}

export function validateDatabaseConfiguration(): void {
  const dbUrl = getDatabaseUrl();
  if (dbUrl) {
    if (!isValidPostgresUrl(dbUrl)) {
      throw new DatabaseConfigError(
        'Invalid DATABASE_URL. Expected a valid Supabase PostgreSQL URL (postgresql://...).'
      );
    }
    return;
  }

  const allowEphemeral = process.env.BUDDY_ALLOW_EPHEMERAL_DB === 'true';
  if (allowEphemeral) {
    return;
  }

  const rawCustom = process.env.BUDDY_DB_PATH?.trim();
  const railwayVolumeMount = process.env.RAILWAY_VOLUME_MOUNT_PATH?.trim();

  if (isRenderRuntime()) {
    throw new DatabaseConfigError(
      'Supabase PostgreSQL DATABASE_URL is required on Render. Render uses an ephemeral filesystem; set DATABASE_URL to your Supabase PostgreSQL connection string in Render Environment Variables.'
    );
  }

  if (isVercelRuntime()) {
    const resolved = rawCustom && rawCustom !== ':memory:' ? path.resolve(rawCustom) : null;
    if (!resolved || isInsideTmpDir(resolved)) {
      throw new DatabaseConfigError(
        'Persistent database configuration required: set DATABASE_URL to your Supabase PostgreSQL connection string so user accounts and login sessions persist across serverless invocations.'
      );
    }
  }

  if (isRailwayRuntime()) {
    if ((!rawCustom && !railwayVolumeMount) || rawCustom === ':memory:') {
      throw new DatabaseConfigError(
        'Persistent database configuration required: configure Supabase DATABASE_URL (recommended) or attach a persistent volume with BUDDY_DB_PATH=/data/buddy-elder.db.'
      );
    }
    return;
  }

  if (isProductionDeployment() && (!rawCustom || rawCustom === ':memory:')) {
    throw new DatabaseConfigError(
      'Persistent Supabase PostgreSQL DATABASE_URL is required in production. Set DATABASE_URL in your server environment variables.'
    );
  }
}

export function getDbPath(): string {
  const dbUrl = getDatabaseUrl();
  if (dbUrl) {
    return 'supabase-postgres';
  }
  validateDatabaseConfiguration();
  const rawCustom = process.env.BUDDY_DB_PATH?.trim();
  if (rawCustom) {
    return rawCustom === ':memory:' ? rawCustom : path.resolve(rawCustom);
  }
  const railwayVolumeMount = process.env.RAILWAY_VOLUME_MOUNT_PATH?.trim();
  if (isRailwayRuntime() && railwayVolumeMount) {
    return path.resolve(railwayVolumeMount, 'buddy-elder.db');
  }
  if (isVercelRuntime()) {
    return path.join(os.tmpdir(), 'buddy-elder.db');
  }
  return path.resolve(process.cwd(), 'data', 'buddy-elder.db');
}

export function getDatabaseStatus(): {
  engine: 'postgres' | 'sqlite';
  durable: boolean;
  mode:
    | 'supabase_postgres'
    | 'memory'
    | 'custom_path'
    | 'local_disk'
    | 'vercel_tmp_ephemeral'
    | 'misconfigured';
  warning: string | null;
} {
  try {
    validateDatabaseConfiguration();
  } catch (err) {
    return {
      engine: isRenderRuntime() || isProductionDeployment() ? 'postgres' : 'sqlite',
      durable: false,
      mode: 'misconfigured',
      warning: err instanceof Error ? err.message : 'Persistent database configuration is missing.',
    };
  }

  if (getDatabaseUrl()) {
    return {
      engine: 'postgres',
      durable: true,
      mode: 'supabase_postgres',
      warning: null,
    };
  }

  const rawCustom = process.env.BUDDY_DB_PATH?.trim();
  const railwayVolumeMount = process.env.RAILWAY_VOLUME_MOUNT_PATH?.trim();
  if (rawCustom === ':memory:') {
    return {
      engine: 'sqlite',
      durable: false,
      mode: 'memory',
      warning: 'In-memory SQLite database is active; data clears when the process exits.',
    };
  }
  if (rawCustom || (isRailwayRuntime() && railwayVolumeMount)) {
    return { engine: 'sqlite', durable: true, mode: 'custom_path', warning: null };
  }
  if (isVercelRuntime()) {
    return {
      engine: 'sqlite',
      durable: false,
      mode: 'vercel_tmp_ephemeral',
      warning:
        'Running SQLite in ephemeral /tmp storage because BUDDY_ALLOW_EPHEMERAL_DB=true is set. Configure Supabase DATABASE_URL for persistent storage.',
    };
  }
  return {
    engine: 'sqlite',
    durable: true,
    mode: 'local_disk',
    warning: null,
  };
}

function getMigrationSqlPath(): string {
  const dir = path.dirname(fileURLToPath(import.meta.url));
  const candidates = [
    path.resolve(dir, 'migrations', '001_initial_schema.sql'),
    path.resolve(process.cwd(), 'server', 'db', 'migrations', '001_initial_schema.sql'),
    path.resolve(dir, '..', 'server', 'db', 'migrations', '001_initial_schema.sql'),
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }
  return candidates[0];
}

function getPgPool(): pg.Pool {
  const dbUrl = getDatabaseUrl();
  if (!dbUrl) {
    throw new DatabaseConfigError('DATABASE_URL is not configured.');
  }
  if (!pgPool) {
    pgPool = createPostgresPool(dbUrl);
    pgPool.on('error', (err) => {
      console.error('[Buddy PostgreSQL Pool Error]', sanitizeDatabaseErrorMessage(err));
    });
  }
  return pgPool;
}

async function ensurePostgresSchema(): Promise<void> {
  if (!pgSchemaPromise) {
    pgSchemaPromise = (async () => {
      const pool = getPgPool();
      const check = await pool.query<{ tbl: string | null }>(
        `SELECT to_regclass('public.users') AS tbl`
      );
      if (check.rows[0]?.tbl) {
        return;
      }
      const sqlFile = getMigrationSqlPath();
      if (!fs.existsSync(sqlFile)) {
        throw new Error(`Missing PostgreSQL migration file: ${sqlFile}`);
      }
      const migrationSql = fs.readFileSync(sqlFile, 'utf8');
      await pool.query(migrationSql);
      console.info('[Buddy PostgreSQL] Applied initial migration 001_initial_schema.sql.');
    })().catch((err) => {
      pgSchemaPromise = null;
      throw err;
    });
  }
  return pgSchemaPromise;
}

/**
 * Local SQLite fallback for offline development and automated test suites when DATABASE_URL is unset.
 */
export function getDb(): DatabaseSync {
  if (getDatabaseUrl()) {
    throw new Error(
      'Direct synchronous SQLite getDb() cannot be called when Supabase DATABASE_URL is configured. Use async queryOne/queryAll/execute helpers.'
    );
  }
  if (sqliteInstance) {
    return sqliteInstance;
  }

  const dbPath = getDbPath();
  const status = getDatabaseStatus();
  if (!status.durable && !warnedEphemeral && status.warning) {
    warnedEphemeral = true;
    console.warn(`[Buddy Elder AI DB] ${status.warning}`);
  }

  try {
    if (dbPath !== ':memory:') {
      const dir = path.dirname(dbPath);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
    }

    const db = new DatabaseSync(dbPath);
    db.exec('PRAGMA foreign_keys = ON;');
    db.exec('PRAGMA busy_timeout = 5000;');
    if (dbPath !== ':memory:') {
      db.exec('PRAGMA journal_mode = WAL;');
      db.exec('PRAGMA synchronous = NORMAL;');
    }
    runSqliteMigrations(db);
    sqliteInstance = db;
    return db;
  } catch (err) {
    if (err instanceof DatabaseConfigError) {
      throw err;
    }
    const msg = err instanceof Error ? err.message : String(err);
    throw new Error(
      `Failed to initialize SQLite database at "${dbPath}". Check BUDDY_DB_PATH or configure Supabase DATABASE_URL. (${msg})`
    );
  }
}

export async function ensureSchemaReady(): Promise<void> {
  validateDatabaseConfiguration();
  if (getDatabaseUrl()) {
    await ensurePostgresSchema();
    return;
  }
  getDb();
}

export async function queryOne<T = Record<string, unknown>>(
  sql: string,
  ...params: unknown[]
): Promise<T | undefined> {
  validateDatabaseConfiguration();
  if (getDatabaseUrl()) {
    await ensurePostgresSchema();
    const res = await getPgPool().query(toPostgresPlaceholders(sql), params);
    return res.rows[0] as T | undefined;
  }
  return getDb().prepare(sql).get(...(params as never[])) as T | undefined;
}

export async function queryAll<T = Record<string, unknown>>(
  sql: string,
  ...params: unknown[]
): Promise<T[]> {
  validateDatabaseConfiguration();
  if (getDatabaseUrl()) {
    await ensurePostgresSchema();
    const res = await getPgPool().query(toPostgresPlaceholders(sql), params);
    return res.rows as T[];
  }
  return getDb().prepare(sql).all(...(params as never[])) as unknown as T[];
}

export async function execute(sql: string, ...params: unknown[]): Promise<{ changes: number }> {
  validateDatabaseConfiguration();
  if (getDatabaseUrl()) {
    await ensurePostgresSchema();
    const res = await getPgPool().query(toPostgresPlaceholders(sql), params);
    return { changes: Number(res.rowCount ?? 0) };
  }
  const res = getDb().prepare(sql).run(...(params as never[]));
  return { changes: Number(res.changes ?? 0) };
}

export async function withTransaction<T>(fn: (tx: QueryExecutor) => Promise<T>): Promise<T> {
  validateDatabaseConfiguration();
  if (getDatabaseUrl()) {
    await ensurePostgresSchema();
    const client = await getPgPool().connect();
    try {
      await client.query('BEGIN');
      const tx: QueryExecutor = {
        async queryOne<R = Record<string, unknown>>(sql: string, ...params: unknown[]) {
          const res = await client.query(toPostgresPlaceholders(sql), params);
          return res.rows[0] as R | undefined;
        },
        async queryAll<R = Record<string, unknown>>(sql: string, ...params: unknown[]) {
          const res = await client.query(toPostgresPlaceholders(sql), params);
          return res.rows as R[];
        },
        async execute(sql: string, ...params: unknown[]) {
          const res = await client.query(toPostgresPlaceholders(sql), params);
          return { changes: Number(res.rowCount ?? 0) };
        },
      };
      const result = await fn(tx);
      await client.query('COMMIT');
      return result;
    } catch (err) {
      try {
        await client.query('ROLLBACK');
      } catch {
        // ignore rollback failure on closed connection
      }
      throw err;
    } finally {
      client.release();
    }
  }

  const db = getDb();
  db.exec('BEGIN IMMEDIATE;');
  try {
    const tx: QueryExecutor = {
      async queryOne<R = Record<string, unknown>>(sql: string, ...params: unknown[]) {
        return db.prepare(sql).get(...(params as never[])) as R | undefined;
      },
      async queryAll<R = Record<string, unknown>>(sql: string, ...params: unknown[]) {
        return db.prepare(sql).all(...(params as never[])) as unknown as R[];
      },
      async execute(sql: string, ...params: unknown[]) {
        const res = db.prepare(sql).run(...(params as never[]));
        return { changes: Number(res.changes ?? 0) };
      },
    };
    const result = await fn(tx);
    db.exec('COMMIT;');
    return result;
  } catch (err) {
    try {
      db.exec('ROLLBACK;');
    } catch {
      // ignore rollback failure
    }
    throw err;
  }
}

export async function checkDatabaseHealth(): Promise<{
  ok: boolean;
  engine: 'postgres' | 'sqlite';
  durable: boolean;
  mode: string;
  warning: string | null;
}> {
  const status = getDatabaseStatus();
  if (status.mode === 'misconfigured') {
    return { ok: false, ...status };
  }

  try {
    if (status.engine === 'postgres') {
      const pool = getPgPool();
      const row = await pool.query<{ ok: number }>('SELECT 1 AS ok');
      const ok = row.rows[0]?.ok === 1;
      if (ok) {
        await ensurePostgresSchema();
      }
      return { ok, ...status };
    }

    const row = getDb().prepare('SELECT 1 AS ok').get() as { ok?: number } | undefined;
    return { ok: row?.ok === 1, ...status };
  } catch (err) {
    return {
      ok: false,
      engine: status.engine,
      durable: status.durable,
      mode: status.mode,
      warning: sanitizeDatabaseErrorMessage(err),
    };
  }
}

export async function closeDb(): Promise<void> {
  if (pgPool) {
    const pool = pgPool;
    pgPool = null;
    pgSchemaPromise = null;
    try {
      await pool.end();
    } catch {
      // ignore pool close errors during shutdown
    }
  }

  if (sqliteInstance) {
    try {
      sqliteInstance.exec('PRAGMA wal_checkpoint(TRUNCATE);');
    } catch {
      // ignore checkpoint errors
    }
    try {
      sqliteInstance.close();
    } finally {
      sqliteInstance = null;
    }
  }
}

export function resetDbForTests(): void {
  if (sqliteInstance) {
    try {
      sqliteInstance.exec('PRAGMA wal_checkpoint(TRUNCATE);');
    } catch {
      // ignore
    }
    try {
      sqliteInstance.close();
    } finally {
      sqliteInstance = null;
    }
  }
  if (pgPool) {
    void pgPool.end().catch(() => {});
    pgPool = null;
    pgSchemaPromise = null;
  }
  warnedEphemeral = false;
}

function runSqliteMigrations(db: DatabaseSync): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      phone TEXT,
      role TEXT NOT NULL CHECK (role IN ('senior', 'caregiver', 'admin')),
      password_hash TEXT NOT NULL,
      language TEXT NOT NULL DEFAULT 'en' CHECK (language IN ('en', 'hi', 'mr', 'hinglish')),
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sessions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      token_hash TEXT NOT NULL UNIQUE,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS password_resets (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      code_hash TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      used_at TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS system_config (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS user_settings (
      user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      text_size TEXT NOT NULL DEFAULT 'normal' CHECK (text_size IN ('sm', 'normal', 'lg', 'xl')),
      contrast_mode TEXT NOT NULL DEFAULT 'standard' CHECK (contrast_mode IN ('standard', 'high')),
      theme TEXT NOT NULL DEFAULT 'light' CHECK (theme IN ('light', 'dark')),
      reduced_motion INTEGER NOT NULL DEFAULT 0,
      voice_enabled INTEGER NOT NULL DEFAULT 1,
      voice_speed TEXT NOT NULL DEFAULT 'normal' CHECK (voice_speed IN ('slow', 'normal', 'fast')),
      voice_name TEXT,
      notifications_enabled INTEGER NOT NULL DEFAULT 1,
      onboarding_completed INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS emergency_contacts (
      id TEXT PRIMARY KEY,
      senior_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      relationship TEXT NOT NULL,
      phone TEXT NOT NULL,
      is_primary INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS caregiver_links (
      id TEXT PRIMARY KEY,
      senior_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      caregiver_id TEXT REFERENCES users(id) ON DELETE SET NULL,
      invite_code TEXT NOT NULL UNIQUE,
      relationship TEXT NOT NULL DEFAULT 'Family Member',
      sharing_level TEXT NOT NULL DEFAULT 'balanced' CHECK (sharing_level IN ('minimal', 'balanced', 'full')),
      permissions_json TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'active', 'revoked')),
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS permission_requests (
      id TEXT PRIMARY KEY,
      link_id TEXT NOT NULL REFERENCES caregiver_links(id) ON DELETE CASCADE,
      senior_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      caregiver_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      requested_level TEXT NOT NULL CHECK (requested_level IN ('minimal', 'balanced', 'full')),
      requested_permissions_json TEXT NOT NULL,
      reason TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
      reviewed_at TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS permission_history (
      id TEXT PRIMARY KEY,
      senior_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      actor_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      link_id TEXT,
      action TEXT NOT NULL,
      details_json TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS conversations (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      language TEXT NOT NULL DEFAULT 'en',
      last_status TEXT NOT NULL DEFAULT 'idle' CHECK (last_status IN ('idle', 'pending', 'responded', 'failed')),
      last_error_code TEXT,
      last_error_message TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS messages (
      id TEXT PRIMARY KEY,
      conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
      role TEXT NOT NULL CHECK (role IN ('user', 'assistant')),
      content TEXT NOT NULL,
      language TEXT NOT NULL DEFAULT 'en',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS check_ins (
      id TEXT PRIMARY KEY,
      senior_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      checkin_date TEXT NOT NULL,
      mood TEXT NOT NULL CHECK (mood IN ('good', 'okay', 'not_good')),
      medication_taken TEXT,
      needs_help INTEGER,
      wants_family_call INTEGER,
      feels_safe INTEGER,
      note TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE(senior_id, checkin_date)
    );

    CREATE TABLE IF NOT EXISTS scam_assessments (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      input_type TEXT NOT NULL,
      content TEXT NOT NULL,
      risk_level TEXT NOT NULL CHECK (risk_level IN ('GREEN', 'YELLOW', 'RED')),
      explanation TEXT NOT NULL,
      indicators_json TEXT NOT NULL,
      actions_json TEXT NOT NULL,
      source TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS lesson_progress (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      lesson_id TEXT NOT NULL,
      completed_steps_json TEXT NOT NULL,
      is_completed INTEGER NOT NULL DEFAULT 0,
      last_step INTEGER NOT NULL DEFAULT 1,
      updated_at TEXT NOT NULL,
      UNIQUE(user_id, lesson_id)
    );

    CREATE TABLE IF NOT EXISTS alerts (
      id TEXT PRIMARY KEY,
      senior_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      type TEXT NOT NULL,
      severity TEXT NOT NULL CHECK (severity IN ('critical', 'warning', 'informational')),
      title TEXT NOT NULL,
      description TEXT NOT NULL,
      explanation TEXT NOT NULL,
      recommended_action TEXT NOT NULL,
      dedupe_key TEXT,
      is_read INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'reviewed', 'resolved')),
      reviewed_by TEXT REFERENCES users(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS reminders (
      id TEXT PRIMARY KEY,
      senior_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_by TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      category TEXT NOT NULL,
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      scheduled_for TEXT NOT NULL,
      recurrence_rule TEXT NOT NULL DEFAULT 'none' CHECK (recurrence_rule IN ('none', 'daily', 'weekly')),
      timezone TEXT NOT NULL DEFAULT 'UTC',
      voice_enabled INTEGER NOT NULL DEFAULT 1,
      delivery_status TEXT NOT NULL DEFAULT 'scheduled' CHECK (delivery_status IN ('scheduled', 'sent', 'acknowledged', 'failed')),
      retry_count INTEGER NOT NULL DEFAULT 0,
      last_error TEXT,
      last_sent_at TEXT,
      completed_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      type TEXT NOT NULL,
      title TEXT NOT NULL,
      body TEXT NOT NULL,
      is_read INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS messaging_onboarding (
      id TEXT PRIMARY KEY,
      senior_id TEXT NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
      setup_mode TEXT NOT NULL DEFAULT 'self' CHECK (setup_mode IN ('self', 'caregiver_assisted')),
      senior_phone TEXT,
      status TEXT NOT NULL DEFAULT 'not_started' CHECK (
        status IN ('not_started', 'instructions_viewed', 'ready_to_send', 'user_confirmed', 'backend_verified')
      ),
      verified_at TEXT,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS feedback (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      category TEXT NOT NULL,
      rating INTEGER NOT NULL CHECK (rating >= 1 AND rating <= 5),
      message TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      id TEXT PRIMARY KEY,
      user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
      action TEXT NOT NULL,
      resource TEXT NOT NULL,
      details_json TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_sessions_token ON sessions(token_hash);
    CREATE INDEX IF NOT EXISTS idx_caregiver_links_senior ON caregiver_links(senior_id, status);
    CREATE INDEX IF NOT EXISTS idx_caregiver_links_caregiver ON caregiver_links(caregiver_id, status);
    CREATE INDEX IF NOT EXISTS idx_messages_conv ON messages(conversation_id, created_at);
    CREATE INDEX IF NOT EXISTS idx_checkins_senior_date ON check_ins(senior_id, checkin_date DESC);
    CREATE INDEX IF NOT EXISTS idx_alerts_senior_status ON alerts(senior_id, status, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_alerts_dedupe ON alerts(senior_id, dedupe_key);
    CREATE INDEX IF NOT EXISTS idx_reminders_senior ON reminders(senior_id, scheduled_for);
    CREATE INDEX IF NOT EXISTS idx_reminders_due ON reminders(delivery_status, scheduled_for);
    CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(user_id, is_read, created_at DESC);
  `);

  const convCols = db.prepare(`PRAGMA table_info(conversations)`).all() as Array<{ name: string }>;
  const convColNames = new Set(convCols.map((c) => c.name));
  if (!convColNames.has('last_status')) {
    db.exec(`ALTER TABLE conversations ADD COLUMN last_status TEXT NOT NULL DEFAULT 'idle';`);
  }
  if (!convColNames.has('last_error_code')) {
    db.exec(`ALTER TABLE conversations ADD COLUMN last_error_code TEXT;`);
  }
  if (!convColNames.has('last_error_message')) {
    db.exec(`ALTER TABLE conversations ADD COLUMN last_error_message TEXT;`);
  }

  const reminderCols = db.prepare(`PRAGMA table_info(reminders)`).all() as Array<{ name: string }>;
  const reminderColNames = new Set(reminderCols.map((c) => c.name));
  if (!reminderColNames.has('recurrence_rule')) {
    db.exec(`ALTER TABLE reminders ADD COLUMN recurrence_rule TEXT NOT NULL DEFAULT 'none';`);
  }
  if (!reminderColNames.has('timezone')) {
    db.exec(`ALTER TABLE reminders ADD COLUMN timezone TEXT NOT NULL DEFAULT 'UTC';`);
  }
  if (!reminderColNames.has('last_sent_at')) {
    db.exec(`ALTER TABLE reminders ADD COLUMN last_sent_at TEXT;`);
  }
  if (!reminderColNames.has('completed_at')) {
    db.exec(`ALTER TABLE reminders ADD COLUMN completed_at TEXT;`);
  }
}
