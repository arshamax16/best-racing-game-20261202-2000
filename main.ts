// main.ts — hands the Duskline Ridge GP entry in.
// Copies game/ and screenshots/ into the output directory and writes
// /output/dossier.json with buildDossier from vendor/makefun-game.ts.
// Node 22 stdlib only. Runs twice, writes the same bytes both times.

import { cpSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

const repoRoot = dirname(fileURLToPath(import.meta.url));
const outputDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// The scorer's caps for this bounty (RULES.txt): the dossier text is capped
// at 160 KiB, at most 4 screenshots of 256 KiB each, game/ at most 993
// entries and 48 MiB, every path at most 1000 bytes.
const CAPS = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 48 * 1024 * 1024,
  game_path_max_bytes: 1000,
};

function sweepContents(dir: string): void {
  // Sweep the directory's CONTENTS only — never remove the directory itself.
  for (const entry of readdirSync(dir)) {
    rmSync(join(dir, entry), { recursive: true, force: true });
  }
}

mkdirSync(outputDir, { recursive: true });
sweepContents(outputDir);
cpSync(join(repoRoot, 'game'), join(outputDir, 'game'), { recursive: true });
cpSync(join(repoRoot, 'screenshots'), join(outputDir, 'screenshots'), { recursive: true });
const dossier = buildDossier(outputDir, CAPS);
writeFileSync(join(outputDir, 'dossier.json'), dossier);
// Operator feedback only: nothing here changes the bytes in /output.
const gameEntries = readdirSync(join(outputDir, 'game'), { recursive: true }).length;
const shotEntries = readdirSync(join(outputDir, 'screenshots')).length;
console.error(`duskline-ridge-gp: dossier ${dossier.length} bytes, game entries ${gameEntries}, screenshots ${shotEntries}`);
