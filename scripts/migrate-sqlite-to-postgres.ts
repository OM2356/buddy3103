import '../server/env.ts';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import {
  createPostgresPool,
  getDatabaseUrl,
  sanitizeDatabaseErrorMessage,
} from '../server/config/database.ts';

export interface TableMigrationSpec {
  table: string;
  columns: string[];
  conflictTarget: string;
}

/**
 * Ordered parent -> child so foreign keys are satisfied on insert.
 */
export const TABLE_MIGRATION_ORDER: TableMigrationSpec[] = [
  {
    table: 'users',
    columns: ['id', 'email', 'name', 'phone', 'role', 'password_hash', 'language', 'is_active', 'created_at', 'updated_at'],
    conflictTarget: '(id)',
  },
  {
    table: 'sessions',
    columns: ['id', 'user_id', 'token_hash', 'expires_at', 'created_at'],
    conflictTarget: '(id)',
  },
  {
    table: 'password_resets',
    columns: ['id', 'user_id', 'code_hash', 'expires_at', 'used_at', 'created_at'],
    conflictTarget: '(id)',
  },
  {
    table: 'system_config',
    columns: ['key', 'value', 'updated_at'],
    conflictTarget: '(key)',
  },
  {
    table: 'user_settings',
    columns: [
      'user_id',
      'text_size',
      'contrast_mode',
      'theme',
      'reduced_motion',
      'voice_enabled',
      'voice_speed',
      'voice_name',
      'notifications_enabled',
      'onboarding_completed',
      'updated_at',
    ],
    conflictTarget: '(user_id)',
  },
  {
    table: 'emergency_contacts',
    columns: ['id', 'senior_id', 'name', 'relationship', 'phone', 'is_primary', 'created_at'],
    conflictTarget: '(id)',
  },
  {
    table: 'caregiver_links',
    columns: [
      'id',
      'senior_id',
      'caregiver_id',
      'invite_code',
      'relationship',
      'sharing_level',
      'permissions_json',
      'status',
      'created_at',
      'updated_at',
    ],
    conflictTarget: '(id)',
  },
  {
    table: 'permission_requests',
    columns: [
      'id',
      'link_id',
      'senior_id',
      'caregiver_id',
      'requested_level',
      'requested_permissions_json',
      'reason',
      'status',
      'reviewed_at',
      'created_at',
    ],
    conflictTarget: '(id)',
  },
  {
    table: 'permission_history',
    columns: ['id', 'senior_id', 'actor_id', 'link_id', 'action', 'details_json', 'created_at'],
    conflictTarget: '(id)',
  },
  {
    table: 'conversations',
    columns: ['id', 'user_id', 'title', 'language', 'last_status', 'last_error_code', 'last_error_message', 'created_at', 'updated_at'],
    conflictTarget: '(id)',
  },
  {
    table: 'messages',
    columns: ['id', 'conversation_id', 'role', 'content', 'language', 'created_at'],
    conflictTarget: '(id)',
  },
  {
    table: 'check_ins',
    columns: [
      'id',
      'senior_id',
      'checkin_date',
      'mood',
      'medication_taken',
      'needs_help',
      'wants_family_call',
      'feels_safe',
      'note',
      'created_at',
      'updated_at',
    ],
    conflictTarget: '(id)',
  },
  {
    table: 'scam_assessments',
    columns: [
      'id',
      'user_id',
      'input_type',
      'content',
      'risk_level',
      'explanation',
      'indicators_json',
      'actions_json',
      'source',
      'created_at',
    ],
    conflictTarget: '(id)',
  },
  {
    table: 'lesson_progress',
    columns: ['id', 'user_id', 'lesson_id', 'completed_steps_json', 'is_completed', 'last_step', 'updated_at'],
    conflictTarget: '(id)',
  },
  {
    table: 'alerts',
    columns: [
      'id',
      'senior_id',
      'type',
      'severity',
      'title',
      'description',
      'explanation',
      'recommended_action',
      'dedupe_key',
      'is_read',
      'status',
      'reviewed_by',
      'created_at',
      'updated_at',
    ],
    conflictTarget: '(id)',
  },
  {
    table: 'reminders',
    columns: [
      'id',
      'senior_id',
      'created_by',
      'category',
      'title',
      'message',
      'scheduled_for',
      'recurrence_rule',
      'timezone',
      'voice_enabled',
      'delivery_status',
      'retry_count',
      'last_error',
      'last_sent_at',
      'completed_at',
      'created_at',
      'updated_at',
    ],
    conflictTarget: '(id)',
  },
  {
    table: 'notifications',
    columns: ['id', 'user_id', 'type', 'title', 'body', 'is_read', 'created_at'],
    conflictTarget: '(id)',
  },
  {
    table: 'messaging_onboarding',
    columns: ['id', 'senior_id', 'setup_mode', 'senior_phone', 'status', 'verified_at', 'updated_at'],
    conflictTarget: '(id)',
  },
  {
    table: 'feedback',
    columns: ['id', 'user_id', 'category', 'rating', 'message', 'created_at'],
    conflictTarget: '(id)',
  },
  {
    table: 'audit_logs',
    columns: ['id', 'user_id', 'action', 'resource', 'details_json', 'created_at'],
    conflictTarget: '(id)',
  },
];

export function resolveSqliteSourcePath(argv: string[] = process.argv.slice(2)): string {
  const idx = argv.indexOf('--sqlite');
  const cliPath = idx >= 0 && argv[idx + 1] ? argv[idx + 1].trim() : '';
  const raw = cliPath || process.env.BUDDY_DB_PATH?.trim() || path.resolve(process.cwd(), 'data', 'buddy-elder.db');
  return path.resolve(raw);
}

export function buildUpsertInsertSql(spec: TableMigrationSpec): string {
  const cols = spec.columns.join(', ');
  const placeholders = spec.columns.map((_, i) => `$${i + 1}`).join(', ');
  return `INSERT INTO ${spec.table} (${cols}) VALUES (${placeholders}) ON CONFLICT DO NOTHING`;
}

export async function migrateSqliteToPostgres(options?: {
  sqlitePath?: string;
  databaseUrl?: string;
}): Promise<{ sqlitePath: string; counts: Record<string, { source: number; inserted: number }> }> {
  const sqlitePath = options?.sqlitePath ? path.resolve(options.sqlitePath) : resolveSqliteSourcePath();
  if (!fs.existsSync(sqlitePath)) {
    throw new Error(`SQLite database file not found at "${sqlitePath}". Nothing was modified.`);
  }

  const databaseUrl = options?.databaseUrl?.trim() || getDatabaseUrl();
  if (!databaseUrl) {
    throw new Error('DATABASE_URL environment variable is required to migrate data into Supabase PostgreSQL.');
  }

  const sqlite = new DatabaseSync(sqlitePath, { readOnly: true });
  const pool = createPostgresPool(databaseUrl);
  const counts: Record<string, { source: number; inserted: number }> = {};

  try {
    const dir = path.dirname(fileURLToPath(import.meta.url));
    const schemaPath = path.resolve(dir, '..', 'server', 'db', 'migrations', '001_initial_schema.sql');
    const schemaSql = fs.readFileSync(schemaPath, 'utf8');

    const client = await pool.connect();
    try {
      await client.query(schemaSql);
      await client.query('BEGIN');

      const existingTables = new Set(
        (
          sqlite
            .prepare(`SELECT name FROM sqlite_master WHERE type = 'table'`)
            .all() as Array<{ name: string }>
        ).map((t) => t.name)
      );

      for (const spec of TABLE_MIGRATION_ORDER) {
        if (!existingTables.has(spec.table)) {
          counts[spec.table] = { source: 0, inserted: 0 };
          continue;
        }

        const pragmaCols = new Set(
          (sqlite.prepare(`PRAGMA table_info(${spec.table})`).all() as Array<{ name: string }>).map((c) => c.name)
        );
        const presentCols = spec.columns.filter((c) => pragmaCols.has(c));
        if (presentCols.length === 0) {
          counts[spec.table] = { source: 0, inserted: 0 };
          continue;
        }

        const rows = sqlite.prepare(`SELECT ${presentCols.join(', ')} FROM ${spec.table}`).all() as Array<
          Record<string, unknown>
        >;
        const sql = `INSERT INTO ${spec.table} (${presentCols.join(', ')}) VALUES (${presentCols
          .map((_, i) => `$${i + 1}`)
          .join(', ')}) ON CONFLICT DO NOTHING`;

        let inserted = 0;
        for (const row of rows) {
          const values = presentCols.map((col) => (row[col] === undefined ? null : row[col]));
          const res = await client.query(sql, values);
          inserted += Number(res.rowCount ?? 0);
        }

        counts[spec.table] = { source: rows.length, inserted };
      }

      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw err;
    } finally {
      client.release();
    }

    return { sqlitePath, counts };
  } finally {
    sqlite.close();
    await pool.end();
  }
}

const isEntrypoint = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isEntrypoint) {
  migrateSqliteToPostgres()
    .then(({ sqlitePath, counts }) => {
      console.log(`Migration completed safely from SQLite (${sqlitePath}) to Supabase PostgreSQL.`);
      console.log('Original SQLite file was opened read-only and preserved intact.');
      for (const [table, stats] of Object.entries(counts)) {
        console.log(`  - ${table}: ${stats.inserted}/${stats.source} row(s) inserted`);
      }
    })
    .catch((err) => {
      console.error('Migration failed:', sanitizeDatabaseErrorMessage(err));
      process.exit(1);
    });
}
