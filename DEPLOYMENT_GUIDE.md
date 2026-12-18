# Deployment Guide — FLOODLINE: DELTA DISPATCH

## Recommended Deployment: Netlify Functions + Netlify Blobs

No manual database setup or API keys are required. The repository includes:

- `netlify.toml` (build command, `dist` publish dir, `netlify/functions` esbuild bundling, SPA fallback rewrite, security headers)
- `netlify/functions/game.ts` (standard v2 function exposed directly at `/.netlify/functions/game` with **no** `config.path` override)
- `server/blobsStore.ts` (`@netlify/blobs` v11 with `consistency: 'strong'` and atomic ETag conditional writes: `onlyIfNew` / `onlyIfMatch`)

### Option A: Deploy via Netlify CLI / Git (Recommended)

1. Push the contents of `floodline-delta-dispatch/` to a GitHub repository connected to Netlify (or use Netlify CLI `netlify deploy --build --prod`).
2. Netlify automatically runs `npm run build`, publishes `dist/`, and bundles `netlify/functions/game.ts` with `@netlify/blobs`.
3. Verify the deployed health check at `https://<your-site>.netlify.app/.netlify/functions/game` (GET returns `{ ok: true, service: "floodline-delta-dispatch", ... }`).
4. Open the public URL on **two separate devices** (e.g., laptop + phone) to verify live cross-device room creation, joining, and a complete 3-round match.

### Important Note About `netlify-ready-game.zip`

Run `npm run package` to generate `netlify-ready-game.zip` containing the root project files (`netlify.toml`, `package.json`, `package-lock.json`, `src/`, `shared/`, `server/`, `netlify/`, `tests/`, docs) without `node_modules` or secrets.
Netlify's static drag-and-drop only serves prebuilt static files and will **not** build/deploy serverless functions from a source ZIP—use Git-based continuous deployment or Netlify CLI so `/.netlify/functions/game` and Blobs are active.

## Request Volume & Free-Tier Considerations

- Adaptive short polling: ~1.6s during active phases, ~3.5s in lobby/finished, ~8s/paused in hidden tabs, exponential backoff + jitter on errors.
- 8 active players during planning generate roughly ~5 requests/second plus occasional draft/ping mutations.
- Rooms expire logically after 6 hours of inactivity (1 hour for empty lobbies), with bounded receipts (160 max) and pings (24 max) per room.
