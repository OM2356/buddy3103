import { Router } from 'express';
import { getAiStatus } from '../ai.ts';
import { hasAdminConfigured } from '../auth.ts';
import { getSupabaseConfigStatus } from '../config/database.ts';
import { checkDatabaseHealth } from '../db/index.ts';
import { getAdminPasscode, getJwtSecretStatus } from '../env.ts';
import { asyncHandler } from '../middleware/errorHandler.ts';

export interface HealthMessagingStatus {
  configured: boolean;
  number: string | null;
  error: string | null;
}

export function createHealthRouter(options: {
  appVersion: string;
  getMessagingStatus: () => Promise<HealthMessagingStatus>;
}): Router {
  const router = Router();
  const { appVersion, getMessagingStatus } = options;

  async function buildDiagnosticsSnapshot() {
    const [dbHealth, messaging] = await Promise.all([checkDatabaseHealth(), getMessagingStatus()]);
    const authStatus = getJwtSecretStatus();
    const supabaseStatus = getSupabaseConfigStatus();

    let adminSetup = {
      hasEnvPasscode: Boolean(getAdminPasscode()),
      hasClaimedPasscode: false,
      hasAdminUser: false,
    };
    if (dbHealth.ok) {
      try {
        adminSetup = await hasAdminConfigured();
      } catch {
        // Keep safe default fallback
      }
    }

    return { dbHealth, authStatus, messaging, adminSetup, supabaseStatus };
  }

  // Render root health check endpoint (GET /health)
  router.get(
    '/health',
    asyncHandler(async (_req, res) => {
      const dbHealth = await checkDatabaseHealth();
      const authStatus = getJwtSecretStatus();
      const healthy = dbHealth.ok && authStatus.configured;

      if (!dbHealth.ok) {
        res.status(503).json({
          status: 'error',
          database: 'disconnected',
          engine: dbHealth.engine,
          environment: process.env.NODE_ENV || 'development',
          timestamp: new Date().toISOString(),
          message: dbHealth.warning || 'Database connection failed.',
        });
        return;
      }

      if (!authStatus.configured) {
        res.status(503).json({
          status: 'degraded',
          database: 'connected',
          engine: dbHealth.engine,
          environment: process.env.NODE_ENV || 'development',
          timestamp: new Date().toISOString(),
          message: authStatus.error || 'Authentication configuration incomplete.',
        });
        return;
      }

      res.status(200).json({
        status: healthy ? 'ok' : 'error',
        database: 'connected',
        engine: dbHealth.engine,
        environment: process.env.NODE_ENV || 'development',
        timestamp: new Date().toISOString(),
      });
    })
  );

  // Liveness check (HTTP server accepting traffic)
  router.get('/api/health/live', (_req, res) => {
    res.status(200).json({
      ok: true,
      status: 'live',
      version: appVersion,
      environment: process.env.NODE_ENV || 'development',
      uptimeSeconds: Math.floor(process.uptime()),
      timestamp: new Date().toISOString(),
    });
  });

  // Readiness check (verifies DB connectivity & durability + JWT secret readiness)
  router.get(
    '/api/health/ready',
    asyncHandler(async (_req, res) => {
      const { dbHealth, authStatus } = await buildDiagnosticsSnapshot();
      const ready = dbHealth.ok && authStatus.configured;
      res.status(ready ? 200 : 503).json({
        ok: ready,
        status: ready ? 'ready' : 'not_ready',
        version: appVersion,
        environment: process.env.NODE_ENV || 'development',
        timestamp: new Date().toISOString(),
        database: {
          engine: dbHealth.engine,
          durable: dbHealth.durable,
          mode: dbHealth.mode,
          warning: dbHealth.warning,
          ok: dbHealth.ok,
        },
        auth: authStatus,
      });
    })
  );

  // Detailed Health & Integration Status (never exposes secrets)
  router.get(
    '/api/health',
    asyncHandler(async (_req, res) => {
      const { dbHealth, authStatus, messaging, adminSetup, supabaseStatus } =
        await buildDiagnosticsSnapshot();
      const healthy = dbHealth.ok && authStatus.configured;

      res.status(healthy ? 200 : 503).json({
        ok: healthy,
        status: healthy ? 'ok' : 'degraded',
        version: appVersion,
        environment: process.env.NODE_ENV || 'development',
        timestamp: new Date().toISOString(),
        uptimeSeconds: Math.floor(process.uptime()),
        nodeVersion: process.version,
        ai: getAiStatus(),
        auth: authStatus,
        messaging: {
          configured: messaging.configured,
          number: messaging.number,
          error: messaging.error,
        },
        database: {
          engine: dbHealth.engine,
          durable: dbHealth.durable,
          mode: dbHealth.mode,
          warning: dbHealth.warning,
          ok: dbHealth.ok,
        },
        supabase: supabaseStatus,
        adminSetup,
      });
    })
  );

  return router;
}
