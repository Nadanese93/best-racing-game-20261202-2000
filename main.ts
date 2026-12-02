// Meridian GP — hand-in program (Node 22, standard library only).
//
// Copies game/ and screenshots/ from beside this file into the output
// directory and writes /output/dossier.json with the vendored make.fun
// library, exactly as the grader re-derives it. Outside the grader,
// MAKEFUN_OUTPUT_DIR stands in for /output:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
//
// Safety rules this program follows:
// - Paths are built from this file's own location (fileURLToPath), never
//   from process.cwd(): the grader runs it from another directory.
// - It never removes the output directory itself, only its contents.
// - It never chmods the output directory itself: that directory belongs to
//   the harness, and chmodding it fails as an unprivileged user (proven by
//   a run as nobody: EPERM on the harness-owned folder). It chmods only
//   the directories and files it creates inside it, so the grader can read
//   them as any user (folders 0755, files 0644).

import { chmodSync, cpSync, existsSync, lstatSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError, type DossierCaps } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// The scorer's own caps for this bounty: text 160 KiB, at most 4 screenshots
// of 256 KiB, game/ at most 993 entries / 48 MiB / 1000-byte paths.
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

function makeDir(path: string): void {
  mkdirSync(path, { recursive: true });
  chmodSync(path, 0o755);
}

function clearContents(dir: string): void {
  // Only the contents: the directory itself belongs to the harness.
  for (const entry of readdirSync(dir)) {
    rmSync(join(dir, entry), { recursive: true, force: true });
  }
}

function chmodTree(root: string): void {
  // Every entry under root, root itself included: callers only ever pass a
  // directory this program created (game/, screenshots/), never the output
  // root, which belongs to the harness.
  chmodSync(root, 0o755);
  for (const entry of readdirSync(root, { withFileTypes: true })) {
    const path = join(root, entry.name);
    if (entry.isDirectory()) {
      chmodTree(path);
    } else if (entry.isFile()) {
      chmodSync(path, 0o644);
    }
  }
}

// The output directory itself: create it if missing, never chmod it.
mkdirSync(out, { recursive: true });
clearContents(out);

const gameSrc = join(here, 'game');
const shotsSrc = join(here, 'screenshots');
if (!existsSync(gameSrc) || !lstatSync(gameSrc).isDirectory()) {
  console.error('main.ts: game/ is missing beside main.ts');
  process.exitCode = 1;
} else {
  cpSync(gameSrc, join(out, 'game'), { recursive: true });
  makeDir(join(out, 'screenshots'));
  if (existsSync(shotsSrc)) cpSync(shotsSrc, join(out, 'screenshots'), { recursive: true });
  chmodTree(join(out, 'game'));
  chmodTree(join(out, 'screenshots'));
  try {
    writeFileSync(join(out, 'dossier.json'), buildDossier(out, caps));
    chmodSync(join(out, 'dossier.json'), 0o644);
  } catch (err) {
    if (err instanceof DossierError) {
      console.error(`main.ts: no dossier.json written: ${err.message}`);
      process.exitCode = 1;
    } else {
      throw err;
    }
  }
}
