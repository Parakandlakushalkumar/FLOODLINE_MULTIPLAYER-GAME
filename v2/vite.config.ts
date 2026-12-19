import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';
import fs from 'node:fs';

const RAW_FBX_DIR = path.resolve(__dirname, '../3d-model-character');

/**
 * Dev-only middleware serving the owner's local Mixamo FBX source files from
 * `../3d-model-character/` at `/__local_fbx__/*` so Gate B/C can test the real
 * rigged character immediately while keeping the 112MB source out of git/builds.
 */
function localFbxDevPlugin(): Plugin {
  return {
    name: 'floodline-v2-local-fbx',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const url = (req.url ?? '').split('?')[0] ?? '';
        if (!url.startsWith('/__local_fbx__/')) {
          next();
          return;
        }
        const rel = decodeURIComponent(url.slice('/__local_fbx__/'.length));
        const safeName = path.basename(rel);
        const full = path.join(RAW_FBX_DIR, safeName);
        if (!fs.existsSync(full)) {
          res.statusCode = 404;
          res.end('Not found');
          return;
        }
        res.setHeader('content-type', 'application/octet-stream');
        res.setHeader('cache-control', 'no-cache');
        fs.createReadStream(full).pipe(res);
      });
    },
  };
}

export default defineConfig({
  root: path.resolve(__dirname, 'client'),
  plugins: [react(), localFbxDevPlugin()],
  resolve: {
    alias: {
      '@v2shared': path.resolve(__dirname, 'shared'),
    },
  },
  server: {
    port: 5174,
    strictPort: true,
    proxy: {
      '/ws': {
        target: 'ws://127.0.0.1:4100',
        ws: true,
      },
    },
  },
  build: {
    outDir: path.resolve(__dirname, 'dist'),
    emptyOutDir: true,
  },
});
