// Twin Tides entry point.
//
// The grader runs `node main.ts` from the repository root and expects the
// finished entry in /output (MAKEFUN_OUTPUT_DIR stands in for /output when
// running outside the grader): the game under game/, the screenshots under
// screenshots/, and a dossier.json describing both. This file does that
// copying itself and asks the vendored library for the dossier bytes, so
// what lands in /output is exactly what the scorer recomputes.

import {
  chmodSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { buildDossier } from "./vendor/makefun-game.ts";

const repoRoot = dirname(fileURLToPath(import.meta.url));
const outputDir = resolve(process.env.MAKEFUN_OUTPUT_DIR ?? "/output");

// The caps this bounty grades under, named once so the dossier request and
// the sanity checks below cannot drift apart.
const CAPS = {
  text_max_bytes: 160 * 1024,
  screenshots: { max: 4, max_bytes: 256 * 1024 },
  game_max_files: 993,
  game_max_bytes: 48 * 1024 * 1024,
};

function fail(message: string): never {
  console.error(`twin-tides: ${message}`);
  process.exit(1);
}

// Walk a directory tree and return every regular file below it, as paths
// relative to the tree root, sorted so the copy order is deterministic.
function listFiles(root: string): string[] {
  const found: string[] = [];
  const walk = (dir: string): void => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(full);
      } else if (entry.isFile()) {
        found.push(relative(root, full));
      }
    }
  };
  walk(root);
  return found.sort();
}

// Copy one repository subtree (game/ or screenshots/) into the output,
// recreating subdirectories as needed. Returns how many files moved.
function copyTree(name: string): number {
  const source = join(repoRoot, name);
  if (!existsSync(source) || !statSync(source).isDirectory()) {
    fail(`missing ${name}/ directory next to main.ts`);
  }
  const files = listFiles(source);
  if (files.length === 0) {
    fail(`${name}/ is empty, nothing to hand in`);
  }
  for (const rel of files) {
    const target = join(outputDir, name, rel);
    mkdirSync(dirname(target), { recursive: true });
    copyFileSync(join(source, rel), target);
    // The repository may be read-only, and a copy keeps that mode; make
    // every handed-in file readable by whoever grades it.
    chmodSync(target, 0o644);
  }
  return files.length;
}

function main(): void {
  // Start from a clean output so a stale file from an earlier run can
  // never sneak into the dossier. The output directory itself may be a
  // mount point we cannot remove, so clear only what is inside it.
  mkdirSync(outputDir, { recursive: true });
  for (const entry of readdirSync(outputDir)) {
    rmSync(join(outputDir, entry), { recursive: true, force: true });
  }

  const gameFiles = copyTree("game");
  const shotFiles = copyTree("screenshots");

  if (gameFiles > CAPS.game_max_files) {
    fail(`game/ holds ${gameFiles} files, over the ${CAPS.game_max_files} cap`);
  }
  if (shotFiles > CAPS.screenshots.max) {
    fail(`screenshots/ holds ${shotFiles} images, over the ${CAPS.screenshots.max} cap`);
  }
  for (const rel of listFiles(join(outputDir, "screenshots"))) {
    const bytes = statSync(join(outputDir, "screenshots", rel)).size;
    if (bytes > CAPS.screenshots.max_bytes) {
      fail(`screenshots/${rel} is ${bytes} bytes, over the per-image cap`);
    }
  }

  // The dossier is computed from the output tree itself, after copying,
  // which is the same tree the scorer will read back.
  const dossier = buildDossier(outputDir, CAPS);
  writeFileSync(join(outputDir, "dossier.json"), dossier);

  const where = outputDir.split(sep).join("/");
  console.log(
    `twin-tides: handed in ${gameFiles} game file(s) and ${shotFiles} ` +
      `screenshot(s); dossier.json written under ${where}`,
  );
}

main();
