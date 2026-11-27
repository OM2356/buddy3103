import crypto from 'node:crypto';
import type { ReminderCategory, ReminderRecurrence } from '../shared/types.ts';
import { getDb } from './db.ts';

export const ALLOWED_REMINDER_CATEGORIES: ReadonlySet<ReminderCategory> = new Set([
  'medication',
  'water',
  'walk',
  'appointment',
  'call_family',
  'checkin',
  'custom',
]);

export const ALLOWED_RECURRENCE_RULES: ReadonlySet<ReminderRecurrence> = new Set([
  'none',
  'daily',
  'weekly',
]);

export function normalizeReminderCategory(raw: unknown): ReminderCategory {
  if (typeof raw === 'string') {
    const clean = raw.trim().toLowerCase() as ReminderCategory;
    if (ALLOWED_REMINDER_CATEGORIES.has(clean)) {
      return clean;
    }
  }
  return 'custom';
}

export function normalizeRecurrenceRule(raw: unknown): ReminderRecurrence | null {
  if (raw === undefined || raw === null || raw === '') return 'none';
  if (typeof raw === 'string') {
    const clean = raw.trim().toLowerCase() as ReminderRecurrence;
    if (ALLOWED_RECURRENCE_RULES.has(clean)) {
      return clean;
    }
  }
  return null;
}

export function isValidTimeZone(tz: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

export function normalizeTimeZone(raw: unknown): string {
  if (typeof raw === 'string') {
    const clean = raw.trim();
    if (clean && clean.length <= 64 && isValidTimeZone(clean)) {
      return clean;
    }
  }
  return 'UTC';
}

function getTimeZoneParts(date: Date, timeZone: string): {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
} {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  });
  const parts = formatter.formatToParts(date);
  const pick = (type: Intl.DateTimeFormatPartTypes): number => {
    const raw = parts.find((p) => p.type === type)?.value ?? '0';
    return Number(raw);
  };
  return {
    year: pick('year'),
    month: pick('month'),
    day: pick('day'),
    hour: pick('hour') === 24 ? 0 : pick('hour'),
    minute: pick('minute'),
    second: pick('second'),
  };
}

function getTimeZoneOffsetMs(utcMs: number, timeZone: string): number {
  const p = getTimeZoneParts(new Date(utcMs), timeZone);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return asUtc - utcMs;
}

/**
 * Advances a scheduled timestamp by 1 day ('daily') or 7 days ('weekly') while
 * preserving the user's local wall-clock hour and minute in their configured timezone.
 */
export function computeNextRecurrenceIso(
  currentIso: string,
  rule: ReminderRecurrence,
  timezone: string
): string | null {
  if (rule !== 'daily' && rule !== 'weekly') return null;
  const parsedMs = Date.parse(currentIso);
  if (!Number.isFinite(parsedMs)) return null;

  const tz = normalizeTimeZone(timezone);
  const deltaDays = rule === 'weekly' ? 7 : 1;
  const local = getTimeZoneParts(new Date(parsedMs), tz);
  const targetWallUtc = Date.UTC(
    local.year,
    local.month - 1,
    local.day + deltaDays,
    local.hour,
    local.minute,
    local.second
  );

  // Two-pass fixed-point conversion handles DST boundary shifts accurately
  let candidateUtc = targetWallUtc - getTimeZoneOffsetMs(targetWallUtc, tz);
  candidateUtc = targetWallUtc - getTimeZoneOffsetMs(candidateUtc, tz);
  return new Date(candidateUtc).toISOString();
}

export function formatReminderTimeInZone(isoString: string, timezone: string): string {
  const ms = Date.parse(isoString);
  if (!Number.isFinite(ms)) return isoString;
  const tz = normalizeTimeZone(timezone);
  try {
    return `${new Intl.DateTimeFormat('en-IN', {
      timeZone: tz,
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(new Date(ms))} (${tz})`;
  } catch {
    return new Date(ms).toISOString();
  }
}

export interface DueReminderRunResult {
  processed: number;
  recurringScheduled: number;
  skippedDuplicates: number;
}

interface DueReminderRow {
  id: string;
  senior_id: string;
  created_by: string;
  category: string;
  title: string;
  message: string;
  scheduled_for: string;
  recurrence_rule: ReminderRecurrence;
  timezone: string;
  voice_enabled: number;
}

/**
 * SQLite-backed persistent due-reminder dispatcher.
 * Safe to invoke periodically and immediately after server restarts without causing duplicate delivery.
 */
export function processDueReminders(nowDate: Date = new Date()): DueReminderRunResult {
  const db = getDb();
  const nowIso = nowDate.toISOString();

  const dueRows = db
    .prepare(
      `SELECT id, senior_id, created_by, category, title, message, scheduled_for,
              COALESCE(recurrence_rule, 'none') AS recurrence_rule,
              COALESCE(timezone, 'UTC') AS timezone,
              voice_enabled
       FROM reminders
       WHERE delivery_status = 'scheduled'
         AND last_sent_at IS NULL
         AND scheduled_for <= ?
       ORDER BY scheduled_for ASC
       LIMIT 100`
    )
    .all(nowIso) as unknown as DueReminderRow[];

  if (dueRows.length === 0) {
    return { processed: 0, recurringScheduled: 0, skippedDuplicates: 0 };
  }

  let processed = 0;
  let recurringScheduled = 0;
  let skippedDuplicates = 0;

  db.exec('BEGIN IMMEDIATE;');
  try {
    const markSentStmt = db.prepare(
      `UPDATE reminders
       SET delivery_status = 'sent',
           last_sent_at = ?,
           last_error = NULL,
           updated_at = ?
       WHERE id = ?
         AND delivery_status = 'scheduled'
         AND last_sent_at IS NULL`
    );
    const insertNotifStmt = db.prepare(
      `INSERT INTO notifications (id, user_id, type, title, body, is_read, created_at)
       VALUES (?, ?, 'reminder', ?, ?, 0, ?)`
    );
    const findExistingNextStmt = db.prepare(
      `SELECT id FROM reminders
       WHERE senior_id = ? AND title = ? AND scheduled_for = ? AND COALESCE(recurrence_rule, 'none') = ?
       LIMIT 1`
    );
    const insertNextReminderStmt = db.prepare(
      `INSERT INTO reminders (
        id, senior_id, created_by, category, title, message,
        scheduled_for, recurrence_rule, timezone, voice_enabled,
        delivery_status, retry_count, last_error, last_sent_at, completed_at, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'scheduled', 0, NULL, NULL, NULL, ?, ?)`
    );

    for (const row of dueRows) {
      const updateRes = markSentStmt.run(nowIso, nowIso, row.id);
      if (Number(updateRes.changes) === 0) {
        skippedDuplicates += 1;
        continue;
      }

      processed += 1;
      insertNotifStmt.run(
        crypto.randomUUID(),
        row.senior_id,
        `Reminder: ${row.title}`,
        `${row.message}${row.voice_enabled ? ' (Voice ready)' : ''}`,
        nowIso
      );

      if (row.recurrence_rule === 'daily' || row.recurrence_rule === 'weekly') {
        let nextIso = computeNextRecurrenceIso(row.scheduled_for, row.recurrence_rule, row.timezone);
        // If server was offline for multiple periods, advance cleanly to the next occurrence after nowIso
        let safety = 0;
        while (nextIso && nextIso <= nowIso && safety < 366) {
          nextIso = computeNextRecurrenceIso(nextIso, row.recurrence_rule, row.timezone);
          safety += 1;
        }
        if (nextIso) {
          const dup = findExistingNextStmt.get(row.senior_id, row.title, nextIso, row.recurrence_rule) as
            | { id: string }
            | undefined;
          if (!dup) {
            insertNextReminderStmt.run(
              crypto.randomUUID(),
              row.senior_id,
              row.created_by,
              row.category,
              row.title,
              row.message,
              nextIso,
              row.recurrence_rule,
              normalizeTimeZone(row.timezone),
              row.voice_enabled,
              nowIso,
              nowIso
            );
            recurringScheduled += 1;
          }
        }
      }
    }

    db.exec('COMMIT;');
  } catch (err) {
    db.exec('ROLLBACK;');
    throw err;
  }

  return { processed, recurringScheduled, skippedDuplicates };
}

export function startReminderScheduler(intervalMs = 30_000): () => void {
  const runTick = () => {
    try {
      const result = processDueReminders();
      if (result.processed > 0) {
        console.info('[Buddy Reminder Scheduler]', result);
      }
    } catch (err) {
      console.error('[Buddy Reminder Scheduler Error]', err instanceof Error ? err.message : String(err));
    }
  };

  runTick();
  const timer = setInterval(runTick, intervalMs);
  timer.unref();
  return () => clearInterval(timer);
}
