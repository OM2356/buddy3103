import pg from 'pg';

const { Pool, types } = pg;

// Parse BIGINT / COUNT(*) (OID 20) as JS numbers and TIMESTAMPTZ (OID 1184) as ISO-8601 strings
types.setTypeParser(20, (val: string) => Number(val));
types.setTypeParser(1184, (val: string) => new Date(val).toISOString());

export class DatabaseConfigError extends Error {
  code = 'DATABASE_NOT_PERSISTENT';
  statusCode = 503;

  constructor(message: string) {
    super(message);
    this.name = 'DatabaseConfigError';
  }
}

export function isVercelRuntime(): boolean {
  return (
    process.env.VERCEL === '1' ||
    process.env.VERCEL === 'true' ||
    Boolean(process.env.VERCEL_ENV) ||
    Boolean(process.env.NOW_REGION)
  );
}

export function isRenderRuntime(): boolean {
  return Boolean(
    process.env.RENDER === 'true' ||
      process.env.RENDER_SERVICE_ID ||
      process.env.RENDER_EXTERNAL_URL ||
      process.env.RENDER_INSTANCE_ID
  );
}

export function isRailwayRuntime(): boolean {
  return Boolean(
    process.env.RAILWAY_ENVIRONMENT ||
      process.env.RAILWAY_PROJECT_ID ||
      process.env.RAILWAY_SERVICE_ID ||
      process.env.RAILWAY_VOLUME_MOUNT_PATH ||
      process.env.RAILWAY_PUBLIC_DOMAIN
  );
}

export function isProductionDeployment(): boolean {
  return (
    process.env.NODE_ENV === 'production' ||
    isVercelRuntime() ||
    isRenderRuntime() ||
    isRailwayRuntime()
  );
}

export function isPlaceholderDatabaseUrl(raw: string | undefined): boolean {
  if (!raw) return true;
  const trimmed = raw.trim();
  if (!trimmed) return true;
  return (
    trimmed.includes('[PROJECT-REF]') ||
    trimmed.includes('[YOUR-DATABASE-PASSWORD]') ||
    trimmed.includes('[YOUR-PASSWORD]') ||
    trimmed.includes('[REGION]') ||
    trimmed === 'MY_DATABASE_URL'
  );
}

export function getDatabaseUrl(): string | null {
  const raw = process.env.DATABASE_URL?.trim();
  if (!raw || isPlaceholderDatabaseUrl(raw)) {
    return null;
  }
  return raw;
}

export function isValidPostgresUrl(urlStr: string): boolean {
  try {
    const parsed = new URL(urlStr);
    return (
      (parsed.protocol === 'postgres:' || parsed.protocol === 'postgresql:') &&
      Boolean(parsed.hostname)
    );
  } catch {
    return false;
  }
}

export function getSupabaseConfigStatus(): {
  databaseUrlConfigured: boolean;
  supabaseUrlConfigured: boolean;
  anonKeyConfigured: boolean;
  serviceRoleKeyConfigured: boolean;
} {
  const dbUrl = getDatabaseUrl();
  const supaUrl = process.env.SUPABASE_URL?.trim();
  const anonKey = process.env.SUPABASE_ANON_KEY?.trim();
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  return {
    databaseUrlConfigured: Boolean(dbUrl && isValidPostgresUrl(dbUrl)),
    supabaseUrlConfigured: Boolean(supaUrl && !supaUrl.includes('your-project-ref')),
    anonKeyConfigured: Boolean(anonKey && !anonKey.includes('your-supabase-anon-key')),
    serviceRoleKeyConfigured: Boolean(
      serviceRoleKey && !serviceRoleKey.includes('your-supabase-service-role-key')
    ),
  };
}

function shouldUseSsl(connectionString: string): boolean | { rejectUnauthorized: boolean } {
  const sslMode = process.env.PGSSLMODE?.trim().toLowerCase();
  if (sslMode === 'disable') return false;
  if (process.env.DATABASE_SSL === 'false') return false;
  try {
    const parsed = new URL(connectionString);
    const host = parsed.hostname.toLowerCase();
    if (host === 'localhost' || host === '127.0.0.1' || host === '::1') {
      return sslMode === 'require' ? { rejectUnauthorized: false } : false;
    }
    if (parsed.searchParams.get('sslmode') === 'disable') {
      return false;
    }
  } catch {
    // default to SSL on remote URLs
  }
  return { rejectUnauthorized: false };
}

/**
 * Converts `?` positional placeholders (outside single-quoted SQL literals)
 * into PostgreSQL `$1, $2, ...` parameters.
 */
export function toPostgresPlaceholders(sql: string): string {
  let index = 0;
  let out = '';
  let inSingleQuote = false;
  for (let i = 0; i < sql.length; i++) {
    const ch = sql[i];
    if (ch === "'") {
      out += ch;
      if (inSingleQuote && sql[i + 1] === "'") {
        out += "'";
        i += 1;
      } else {
        inSingleQuote = !inSingleQuote;
      }
      continue;
    }
    if (!inSingleQuote && ch === '?') {
      index += 1;
      out += `$${index}`;
      continue;
    }
    out += ch;
  }
  return out;
}

export function createPostgresPool(connectionString: string): pg.Pool {
  if (!isValidPostgresUrl(connectionString)) {
    throw new DatabaseConfigError(
      'Invalid DATABASE_URL format. Expected a Supabase PostgreSQL connection string starting with postgresql:// or postgres://.'
    );
  }
  return new Pool({
    connectionString,
    max: Number(process.env.PG_POOL_MAX) || 10,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 10_000,
    ssl: shouldUseSsl(connectionString),
  });
}

export function sanitizeDatabaseErrorMessage(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err);
  // Strip any accidental connection string credentials from error text
  return raw.replace(/postgres(?:ql)?:\/\/[^\s@]+@/gi, 'postgresql://***@');
}
