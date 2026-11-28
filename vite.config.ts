import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import type {ServerResponse} from 'http';
import path from 'path';
import {defineConfig, loadEnv, type ProxyOptions} from 'vite';

export function validateBuildApiBaseUrl(
  rawUrl: string | undefined,
  options: {mode: string; isProductionBuild: boolean}
): {normalized: string} {
  const cleaned = typeof rawUrl === 'string' ? rawUrl.trim().replace(/^["']+|["']+$/g, '').trim() : '';
  if (!cleaned) {
    return {normalized: ''};
  }
  if (cleaned === '/' || /^\/api\/?$/i.test(cleaned)) {
    return {normalized: ''};
  }
  const stripped = cleaned.replace(/\/+$/, '').replace(/(?:\/api)+$/i, '');
  let parsed: URL;
  try {
    parsed = new URL(stripped);
  } catch {
    throw new Error(
      `[Buddy Build Validation] Invalid VITE_API_BASE_URL ("${cleaned}"). Expected a full https:// or http:// backend URL.`
    );
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error(
      `[Buddy Build Validation] Invalid VITE_API_BASE_URL protocol ("${parsed.protocol}"). Only https:// or http:// are allowed.`
    );
  }
  const host = parsed.hostname.toLowerCase();
  if (host.endsWith('.railway.internal')) {
    throw new Error(
      `[Buddy Build Validation] VITE_API_BASE_URL cannot use private internal host "${host}". Use your public backend URL (for example your Render Web Service https://...onrender.com URL).`
    );
  }
  if (options.isProductionBuild && (host === 'localhost' || host === '127.0.0.1' || host === '::1')) {
    throw new Error(
      `[Buddy Build Validation] VITE_API_BASE_URL cannot point to ${host} in a production build (${options.mode}).`
    );
  }
  if (options.isProductionBuild && parsed.protocol === 'http:') {
    throw new Error(
      `[Buddy Build Validation] VITE_API_BASE_URL must use https:// in production builds (got "${stripped}").`
    );
  }
  const cleanPath = parsed.pathname.replace(/\/+$/, '').replace(/(?:\/api)+$/i, '');
  return {normalized: `${parsed.origin}${cleanPath}`};
}

export default defineConfig(({command, mode}) => {
  const loadedEnv = loadEnv(mode, process.cwd(), 'VITE_');
  const rawApiBase = process.env.VITE_API_BASE_URL ?? loadedEnv.VITE_API_BASE_URL;
  const isProductionBuild = command === 'build' && mode === 'production';
  const validated = validateBuildApiBaseUrl(rawApiBase, {mode, isProductionBuild});
  if (validated.normalized && process.env.VITE_API_BASE_URL !== validated.normalized) {
    process.env.VITE_API_BASE_URL = validated.normalized;
  }

  const apiProxyConfig: Record<string, string | ProxyOptions> = {
    '/api': {
      target: `http://127.0.0.1:${process.env.PORT || 3000}`,
      changeOrigin: true,
      configure(proxy) {
        proxy.on('error', (_err, _req, res) => {
          const httpRes = res as ServerResponse | undefined;
          if (httpRes && typeof httpRes.writeHead === 'function' && !httpRes.headersSent) {
            httpRes.writeHead(502, { 'Content-Type': 'application/json' });
            httpRes.end(
              JSON.stringify({
                success: false,
                code: 'BACKEND_UNAVAILABLE',
                error: {
                  code: 'BACKEND_UNAVAILABLE',
                  message:
                    'Express backend is not reachable on port 3000. Run "npm run dev" to start the integrated Express + Vite server.',
                },
              })
            );
          }
        });
      },
    },
  };

  return {
    plugins: [
      {
        name: 'validate-vite-api-base-url',
        apply: 'build',
        buildStart() {
          const current = process.env.VITE_API_BASE_URL ?? loadedEnv.VITE_API_BASE_URL;
          validateBuildApiBaseUrl(current, {mode, isProductionBuild});
        },
      },
      react(),
      tailwindcss(),
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(import.meta.dirname, 'dist');
          const srcAssets = path.resolve(import.meta.dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
    ],
    resolve: {
      alias: {
        '@': path.resolve(import.meta.dirname, '.'),
      },
    },
    server: {
      allowedHosts: true as const,
      // Proxy /api to Express on port 3000 when running Vite standalone
      proxy: apiProxyConfig,
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
    preview: {
      proxy: apiProxyConfig,
    },
  };
});
