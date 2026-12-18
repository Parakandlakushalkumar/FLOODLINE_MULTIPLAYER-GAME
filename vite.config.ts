import { defineConfig, type Plugin, type Connect } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';
import type { IncomingMessage, ServerResponse } from 'node:http';

const GAME_ENDPOINT = '/.netlify/functions/game';

function createGameMiddleware(ssrLoadModule: (id: string) => Promise<Record<string, unknown>>): Connect.NextHandleFunction {
  return async (req: IncomingMessage, res: ServerResponse, next: Connect.NextFunction) => {
    const rawUrl = req.url ?? '/';
    const urlPath = rawUrl.split('?')[0];
    if (urlPath !== GAME_ENDPOINT) {
      next();
      return;
    }

    try {
      const mod = await ssrLoadModule('/server/viteAdapter.ts');
      const handleNodeRequest = mod.handleNodeRequest as (
        nodeReq: IncomingMessage,
        nodeRes: ServerResponse,
      ) => Promise<void>;
      await handleNodeRequest(req, res);
    } catch (err) {
      console.error('[local-game-middleware] Error:', err);
      res.statusCode = 500;
      res.setHeader('content-type', 'application/json; charset=utf-8');
      res.end(JSON.stringify({ ok: false, error: { code: 'INTERNAL_ERROR', message: 'Local game server error.' } }));
    }
  };
}

function localGameApiPlugin(): Plugin {
  return {
    name: 'floodline-local-game-api',
    configureServer(server) {
      server.middlewares.use(createGameMiddleware((id) => server.ssrLoadModule(id)));
    },
    configurePreviewServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const rawUrl = req.url ?? '/';
        const urlPath = rawUrl.split('?')[0];
        if (urlPath !== GAME_ENDPOINT) {
          next();
          return;
        }
        try {
          const mod = await import('./server/viteAdapter.ts');
          await mod.handleNodeRequest(req, res);
        } catch {
          res.statusCode = 500;
          res.setHeader('content-type', 'application/json; charset=utf-8');
          res.end(JSON.stringify({ ok: false, error: { code: 'INTERNAL_ERROR', message: 'Preview game server error.' } }));
        }
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), localGameApiPlugin()],
  resolve: {
    alias: {
      '@shared': path.resolve(__dirname, 'shared'),
      '@server': path.resolve(__dirname, 'server'),
      '@': path.resolve(__dirname, 'src'),
    },
  },
  build: {
    outDir: 'dist',
    sourcemap: false,
    rollupOptions: {
      output: {
        manualChunks: {
          three: ['three', '@react-three/fiber'],
        },
      },
    },
  },
  server: {
    port: 5173,
    strictPort: true,
  },
});
