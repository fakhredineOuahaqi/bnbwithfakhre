import fs from 'node:fs';
import path from 'node:path';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';

// Dev-only middleware mirroring Vercel routing & rewrites against real Neon Postgres in .env.local
function localApiPlugin(): Plugin {
  return {
    name: 'menzil-local-api',
    configureServer(server) {
      const envPath = path.resolve(process.cwd(), '.env.local');
      if (fs.existsSync(envPath)) {
        const lines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/);
        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed || trimmed.startsWith('#')) continue;
          const eqIdx = trimmed.indexOf('=');
          if (eqIdx === -1) continue;
          const key = trimmed.slice(0, eqIdx).trim();
          let val = trimmed.slice(eqIdx + 1).trim();
          if (
            (val.startsWith('"') && val.endsWith('"')) ||
            (val.startsWith("'") && val.endsWith("'"))
          ) {
            val = val.slice(1, -1);
          }
          if (!(key in process.env)) {
            process.env[key] = val;
          }
        }
      }

      const apiRoot = path.resolve(process.cwd(), 'api');

      server.middlewares.use(async (req, res, next) => {
        const rawUrl = req.url || '';
        const qIdx = rawUrl.indexOf('?');
        const pathname = (qIdx >= 0 ? rawUrl.slice(0, qIdx) : rawUrl).replace(/\/+$/, '');
        const existingQuery = qIdx >= 0 ? rawUrl.slice(qIdx + 1) : '';
        if (!pathname.startsWith('/api/')) {
          return next();
        }
        try {
          let targetPath = pathname;
          if (pathname === '/api/admin/sessions') {
            targetPath = '/api/admin/overview';
            req.url = `/api/admin/overview?resource=sessions${existingQuery ? `&${existingQuery}` : ''}`;
          } else if (pathname === '/api/admin/audit') {
            targetPath = '/api/admin/overview';
            req.url = `/api/admin/overview?resource=audit${existingQuery ? `&${existingQuery}` : ''}`;
          }

          const relative = targetPath.slice('/api/'.length);
          const segments = relative.split('/').filter(Boolean);
          if (
            segments.length === 0 ||
            segments.some((s) => !/^[a-z0-9-]+$/i.test(s) || s.startsWith('_'))
          ) {
            res.statusCode = 404;
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify({ error: 'not_found' }));
            return;
          }

          const candidate = path.resolve(apiRoot, `${segments.join('/')}.ts`);
          if (!candidate.startsWith(apiRoot + path.sep) || !fs.existsSync(candidate)) {
            res.statusCode = 404;
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify({ error: 'not_found' }));
            return;
          }

          const mod = await server.ssrLoadModule(candidate);
          await mod.default(req, res);
        } catch (err) {
          console.error('Local API error:', err);
          if (!res.headersSent) {
            res.statusCode = 500;
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify({ error: 'server_error' }));
          }
        }
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), localApiPlugin()],
});
