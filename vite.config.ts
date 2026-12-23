import fs from 'node:fs';
import path from 'node:path';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';

// Dev-only middleware so /api/auth/* works locally against the real Neon Postgres DB in .env.local
function localApiPlugin(): Plugin {
  return {
    name: 'menzil-local-api',
    configureServer(server) {
      // Load .env.local into process.env if present (never overwriting existing env vars)
      const envPath = path.resolve(process.cwd(), '.env.local');
      if (fs.existsSync(envPath)) {
        const lines = fs.readFileSync(envPath, 'utf8').split('\n');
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

      server.middlewares.use(async (req, res, next) => {
        const rawUrl = req.url || '';
        const pathname = rawUrl.split('?')[0];
        if (!pathname.startsWith('/api/auth/')) {
          return next();
        }
        try {
          const routeName = pathname.replace('/api/auth/', '').replace(/[^a-z]/gi, '');
          const modPath = path.resolve(process.cwd(), `api/auth/${routeName}.ts`);
          if (!fs.existsSync(modPath)) {
            res.statusCode = 404;
            res.end(JSON.stringify({ error: 'not_found' }));
            return;
          }
          const mod = await server.ssrLoadModule(modPath);
          await mod.default(req, res);
        } catch (err) {
          console.error('Local API error:', err);
          res.statusCode = 500;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ error: 'server_error' }));
        }
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), localApiPlugin()],
});
