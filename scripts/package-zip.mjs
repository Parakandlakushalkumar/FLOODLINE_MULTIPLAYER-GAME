import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const OUT_ZIP = path.join(ROOT, 'netlify-ready-game.zip');

const INCLUDE_ITEMS = [
  'netlify.toml',
  'package.json',
  'package-lock.json',
  'tsconfig.json',
  'vite.config.ts',
  'vitest.config.ts',
  'playwright.config.ts',
  'eslint.config.js',
  'index.html',
  'README.md',
  'GAME_RULES.md',
  'DEPLOYMENT_GUIDE.md',
  'TEST_REPORT.md',
  'src',
  'shared',
  'server',
  'netlify',
  'tests',
  'scripts',
];

const present = INCLUDE_ITEMS.filter((item) => fs.existsSync(path.join(ROOT, item)));
if (fs.existsSync(OUT_ZIP)) {
  fs.unlinkSync(OUT_ZIP);
}

const listExpr = present.map((p) => `'${p.replace(/'/g, "''")}'`).join(',');
execFileSync(
  'powershell.exe',
  [
    '-NoProfile',
    '-Command',
    `$ProgressPreference = 'SilentlyContinue'; Compress-Archive -Path ${listExpr} -DestinationPath '${OUT_ZIP.replace(/'/g, "''")}' -CompressionLevel Optimal -Force`,
  ],
  { stdio: 'inherit', cwd: ROOT },
);

const stats = fs.statSync(OUT_ZIP);
console.log(`Created ${OUT_ZIP} (${(stats.size / 1024).toFixed(1)} KB) with ${present.length} root entries.`);
