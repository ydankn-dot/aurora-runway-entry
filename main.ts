// Aurora Runway hand-in program (Node 22, standard library only).
//
// The game itself is the static site under game/ — index.html plus its ES
// modules, no library, no network request, playable offline in desktop
// Chrome. This program copies game/ and screenshots/ from beside itself to
// /output and writes /output/dossier.json with the vendored make.fun
// library, exactly the bytes the gate rebuilds and compares.
//
// Locally:  node serve.ts            (play at http://localhost:8080)
//           mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError, type DossierCaps } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// The scorer's caps: game/ at most 993 entries and 48 MiB, index.html at
// most 1 MiB, 3-4 screenshots of at most 256 KiB, dossier text 160 KiB.
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

mkdirSync(out, { recursive: true });
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
if (existsSync(join(here, 'screenshots'))) {
  cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });
}

try {
  const dossier = buildDossier(out, caps);
  writeFileSync(join(out, 'dossier.json'), dossier);
  console.log(`Aurora Runway: game/, screenshots/ and dossier.json (${dossier.length} bytes) written to ${out}`);
} catch (err) {
  if (err instanceof DossierError) {
    console.error(`Aurora Runway: dossier refused: ${err.message}`);
    process.exitCode = 1;
  } else {
    throw err;
  }
}
