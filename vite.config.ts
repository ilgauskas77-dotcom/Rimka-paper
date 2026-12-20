import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';
import {VitePWA} from 'vite-plugin-pwa';

function computeSourceHash(rootDir: string): string {
  const hash = crypto.createHash('sha256');
  const walk = (dir: string) => {
    const entries = fs
      .readdirSync(dir, {withFileTypes: true})
      .sort((a, b) => a.name.localeCompare(b.name));
    for (const entry of entries) {
      const full = path.join(dir, entry.name);
      const rel = path.relative(rootDir, full).replace(/\\/g, '/');
      if (
        rel === 'src/version.ts' ||
        rel.startsWith('public/downloads/') ||
        rel === 'public/version.json'
      ) {
        continue;
      }
      if (entry.isDirectory()) {
        walk(full);
      } else if (entry.isFile()) {
        hash.update(rel);
        hash.update('\0');
        hash.update(fs.readFileSync(full));
      }
    }
  };
  for (const target of ['src', 'public', 'index.html', 'functions', 'cloudflare']) {
    const fullTarget = path.join(rootDir, target);
    if (!fs.existsSync(fullTarget)) continue;
    const stat = fs.statSync(fullTarget);
    if (stat.isDirectory()) {
      walk(fullTarget);
    } else if (stat.isFile()) {
      hash.update(target);
      hash.update('\0');
      hash.update(fs.readFileSync(fullTarget));
    }
  }
  return hash.digest('hex').slice(0, 16);
}

function bumpMinorVersion(ver: string): string {
  const match = ver.trim().match(/^(\d+)\.(\d+)/);
  if (!match) return '1.1';
  return `${Number(match[1])}.${Number(match[2]) + 1}`;
}

function syncAppVersion(rootDir: string): string {
  const versionTsPath = path.join(rootDir, 'src', 'version.ts');
  const publicVersionPath = path.join(rootDir, 'public', 'version.json');
  let currentVersion = '1.0';
  let prevHash = '';
  let builtAt = '';

  if (fs.existsSync(versionTsPath)) {
    const content = fs.readFileSync(versionTsPath, 'utf8');
    const vMatch = content.match(/APP_VERSION\s*=\s*['"]([^'"]+)['"]/);
    const hMatch = content.match(/APP_SOURCE_HASH\s*=\s*['"]([^'"]*)['"]/);
    const bMatch = content.match(/APP_BUILT_AT\s*=\s*['"]([^'"]*)['"]/);
    if (vMatch) currentVersion = vMatch[1];
    if (hMatch) prevHash = hMatch[1];
    if (bMatch) builtAt = bMatch[1];
  }

  const nextHash = computeSourceHash(rootDir);
  let nextVersion = currentVersion;

  if (nextHash !== prevHash) {
    nextVersion = bumpMinorVersion(currentVersion);
    builtAt = new Date().toISOString();
    const tsOut = `export const APP_VERSION = '${nextVersion}';\nexport const APP_SOURCE_HASH = '${nextHash}';\nexport const APP_BUILT_AT = '${builtAt}';\n`;
    fs.writeFileSync(versionTsPath, tsOut, 'utf8');
  } else if (!builtAt) {
    builtAt = new Date().toISOString();
  }

  fs.mkdirSync(path.dirname(publicVersionPath), {recursive: true});
  const jsonPayload = {
    app: 'RS Timesheet Paper',
    version: nextVersion,
    builtAt,
  };
  const nextJson = JSON.stringify(jsonPayload, null, 2) + '\n';
  const existingJson = fs.existsSync(publicVersionPath)
    ? fs.readFileSync(publicVersionPath, 'utf8')
    : '';
  if (existingJson !== nextJson) {
    fs.writeFileSync(publicVersionPath, nextJson, 'utf8');
  }

  return nextVersion;
}

function readPublicVersionPayload(rootDir: string, fallbackVersion: string): string {
  const publicVersionPath = path.join(rootDir, 'public', 'version.json');
  if (fs.existsSync(publicVersionPath)) {
    return fs.readFileSync(publicVersionPath, 'utf8');
  }
  return (
    JSON.stringify(
      {
        app: 'RS Timesheet Paper',
        version: fallbackVersion,
        builtAt: new Date().toISOString(),
      },
      null,
      2
    ) + '\n'
  );
}

export default defineConfig(({command}) => {
  const bootedVersion = syncAppVersion(import.meta.dirname);
  const devVersionJson =
    command === 'serve' ? readPublicVersionPayload(import.meta.dirname, bootedVersion) : '';

  return {
    plugins: [
      {
        name: 'dev-version-consistency',
        apply: 'serve',
        configureServer(server) {
          server.middlewares.use((req, res, next) => {
            const reqPath = req.url?.split('?')[0];
            if (reqPath === '/version.json') {
              res.statusCode = 200;
              res.setHeader('Content-Type', 'application/json; charset=utf-8');
              res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
              res.end(devVersionJson);
              return;
            }
            next();
          });
        },
      },
      react(),
      tailwindcss(),
      VitePWA({
        registerType: 'prompt',
        injectRegister: null,
        includeAssets: [
          'favicon.ico',
          'favicon-16x16.png',
          'favicon-32x32.png',
          'favicon-48x48.png',
          'icon.svg',
          'apple-touch-icon.png',
          'apple-touch-icon-152x152.png',
          'apple-touch-icon-167x167.png',
          'pwa-192x192.png',
          'pwa-512x512.png',
          'pwa-maskable-512x512.png',
          'og-image.jpg',
          'whatsapp-icon.jpg',
        ],
        manifest: {
          id: '/',
          name: 'RS Timesheet Paper',
          short_name: 'RS Paper',
          description:
            'Standalone handwritten-style fillable Ace Recruitment weekly timesheet & David Baarda daily vehicle log with instant A4 PDF export.',
          theme_color: '#0e192b',
          background_color: '#0e192b',
          display: 'standalone',
          orientation: 'any',
          start_url: '/',
          scope: '/',
          categories: ['business', 'productivity', 'utilities'],
          icons: [
            {
              src: '/pwa-192x192.png',
              sizes: '192x192',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/pwa-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/pwa-maskable-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
          shortcuts: [
            {
              name: 'Clock In Now',
              short_name: 'Clock In',
              description: 'Stamp your start time for today',
              url: '/?action=clockin',
              icons: [{src: '/pwa-192x192.png', sizes: '192x192'}],
            },
            {
              name: 'Open Day Card',
              short_name: 'Day Card',
              description: 'Edit today in mobile Day Card mode',
              url: '/?view=card',
              icons: [{src: '/pwa-192x192.png', sizes: '192x192'}],
            },
            {
              name: 'Export PDF',
              short_name: 'PDF',
              description: 'Open PDF export & share options',
              url: '/?action=pdf',
              icons: [{src: '/pwa-192x192.png', sizes: '192x192'}],
            },
          ],
        },
        workbox: {
          maximumFileSizeToCacheInBytes: 6 * 1024 * 1024,
          cleanupOutdatedCaches: true,
          skipWaiting: true,
          clientsClaim: true,
          globPatterns: ['**/*.{js,css,ico,png,svg,woff,woff2}'],
          globIgnores: ['**/downloads/**', '**/version.json', '**/index.html'],
          navigateFallback: null,
          runtimeCaching: [
            {
              urlPattern: ({request}) => request.mode === 'navigate',
              handler: 'NetworkFirst',
              options: {
                cacheName: 'html-shell-cache',
                networkTimeoutSeconds: 2,
                expiration: {
                  maxEntries: 5,
                  maxAgeSeconds: 60 * 60 * 24,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            {
              urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'google-fonts-cache',
                expiration: {
                  maxEntries: 10,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            {
              urlPattern: /^https:\/\/fonts\.gstatic\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'gstatic-fonts-cache',
                expiration: {
                  maxEntries: 10,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
          ],
        },
        devOptions: {
          enabled: false,
        },
      }),
    ],
    resolve: {
      alias: {
        '@': path.resolve(import.meta.dirname, '.'),
      },
    },
    server: {
      host: '0.0.0.0',
      port: 3000,
      allowedHosts: true as const,
      hmr: process.env.DISABLE_HMR !== 'true',
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
