import './server/env.ts';
import {
  getGeminiKeyInfo,
  isJwtSecretConfiguredInEnv,
  validateGeminiStartupConfig,
  validateStartupEnvironment,
} from './server/env.ts';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { warmUpGeminiModelDiscovery } from './server/ai.ts';
import { createApp } from './server/app.ts';
import { closeDb, ensureSchemaReady, getDatabaseStatus, getDbPath } from './server/db/index.ts';
import { startReminderScheduler } from './server/reminders.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function startServer() {
  const startupEnv = validateStartupEnvironment();
  for (const warnMsg of startupEnv.warnings) {
    console.warn(`[Buddy Env Validation] ${warnMsg}`);
  }
  for (const errMsg of startupEnv.errors) {
    console.error(`[Buddy Env Validation] ERROR: ${errMsg}`);
  }

  let schemaInitialized = false;
  try {
    await ensureSchemaReady();
    schemaInitialized = true;
  } catch (err) {
    console.error('[Buddy Elder AI Startup DB Warning]', {
      message: err instanceof Error ? err.message : String(err),
    });
  }

  const app = createApp();
  const PORT = Number(process.env.PORT) || 3000;
  const isProd = process.env.NODE_ENV === 'production';

  const apiFallback404: express.RequestHandler = (_req, res) => {
    res.status(404).json({
      success: false,
      code: 'NOT_FOUND',
      error: 'API endpoint not found.',
    });
  };

  if (!isProd) {
    app.use('/api', apiFallback404);
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use('/api', apiFallback404);
    app.use(express.static(distDir));
    app.get('*', (req, res) => {
      if (req.path === '/api' || req.path.startsWith('/api/')) {
        res.status(404).json({
          success: false,
          code: 'NOT_FOUND',
          error: 'API endpoint not found.',
        });
        return;
      }
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found. Run npm run build first.');
      }
    });
  }

  let stopReminderScheduler: (() => void) | null = null;

  const httpServer = app.listen(PORT, '0.0.0.0', () => {
    const dbMeta = app.locals.buddyMeta as
      | { dbMode?: string; dbEngine?: string; dbReady?: boolean; aiConfigured?: boolean; messagingConfigured?: boolean }
      | undefined;
    const dbStatus = getDatabaseStatus();
    let resolvedDbPath = 'unconfigured';
    try {
      resolvedDbPath = getDbPath();
    } catch (err) {
      console.error(
        '[Buddy Elder AI Startup DB Config Error]',
        err instanceof Error ? err.message : String(err)
      );
    }
    console.log(
      `Buddy Elder AI server running on http://0.0.0.0:${PORT} (${isProd ? 'production' : 'development'})`,
      {
        ...(dbMeta ?? {}),
        dbEngine: dbStatus.engine,
        dbDurable: dbStatus.durable,
        dbReady: schemaInitialized || Boolean(dbMeta?.dbReady),
        dbTarget: resolvedDbPath,
        aiKeySource: getGeminiKeyInfo().source,
        appUrlConfigured: Boolean(process.env.APP_URL),
        allowedOriginsConfigured: Boolean(process.env.ALLOWED_ORIGINS),
      }
    );
    const keyInfo = getGeminiKeyInfo();
    const aiStartup = validateGeminiStartupConfig();
    const jwtSecretConfigured = isJwtSecretConfiguredInEnv();
    console.log('AI Provider: Gemini');
    console.log(`AI Configuration: ${keyInfo.configured ? `Configured (${keyInfo.varName})` : 'NOT CONFIGURED'}`);
    if (!aiStartup.configured || !aiStartup.valid) {
      console.warn(`[Buddy AI Startup Validation] ${aiStartup.message}`);
    } else {
      console.log(`[Buddy AI Startup Validation] ${aiStartup.message}`);
    }
    if (jwtSecretConfigured) {
      console.log('[Buddy Auth Startup] Persistent JWT signing secret loaded from environment (HS256).');
    } else if (isProd && process.env.BUDDY_ALLOW_EPHEMERAL_JWT !== 'true') {
      console.error(
        '[Buddy Auth Startup] ERROR: Persistent JWT_SECRET environment variable is missing or shorter than 16 chars in production! ' +
          'Authentication endpoints will return 503 JWT_SECRET_MISSING until JWT_SECRET (>= 16 chars) is set in Render/host environment variables.'
      );
    } else {
      console.log('[Buddy Auth Startup] JWT signing using per-process ephemeral secret (development mode).');
    }
    if (schemaInitialized || dbMeta?.dbReady) {
      stopReminderScheduler = startReminderScheduler(30_000);
      console.log(
        `[Buddy Reminder Scheduler] Persistent ${dbStatus.engine === 'postgres' ? 'PostgreSQL' : 'SQLite'} reminder scheduler started (30s interval).`
      );
    } else {
      console.warn('[Buddy Reminder Scheduler] Deferred until database configuration is ready.');
    }
    if (aiStartup.configured && aiStartup.valid) {
      void warmUpGeminiModelDiscovery().then((models) => {
        if (models.length > 0) {
          console.log(`[Buddy AI Startup Discovery] Verified ${models.length} chat model(s); top: ${models.slice(0, 4).join(', ')}`);
        }
      });
    }
  });

  let shuttingDown = false;
  const shutdown = (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    stopReminderScheduler?.();
    console.log(`[Buddy Elder AI] Received ${signal}. Closing server and draining database connections...`);
    const forceTimer = setTimeout(() => {
      void closeDb().finally(() => process.exit(1));
    }, 5000);
    forceTimer.unref();

    httpServer.close(() => {
      clearTimeout(forceTimer);
      void closeDb().finally(() => process.exit(0));
    });
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));

  httpServer.on('error', (err: NodeJS.ErrnoException) => {
    if (err.code === 'EADDRINUSE') {
      console.error(`Port ${PORT} is already in use. Stop the conflicting process or set PORT to another free port.`);
    } else if (err.code === 'EACCES') {
      console.error(`Permission denied binding to port ${PORT}. Try PORT=3000 or check OS firewall permissions.`);
    } else {
      console.error('Buddy Elder AI server error:', err.message);
    }
    void closeDb().finally(() => process.exit(1));
  });
}

export { createApp };

const isVercel = process.env.VERCEL === '1' || process.env.VERCEL === 'true' || Boolean(process.env.VERCEL_ENV);

if (!isVercel) {
  startServer().catch((err) => {
    console.error('Failed to start server:', err instanceof Error ? err.message : err);
    void closeDb().finally(() => process.exit(1));
  });
}
