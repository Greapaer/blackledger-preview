import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
const newline = String.fromCharCode(10);
const sources = [
  'css/crazytime-refinement.css',
  'css/type-refresh.css',
  'css/crazytime-v4.css',
  'css/crazytime-showfloor.css',
  'css/crazytime-mobile-stability.css',
  'css/crazytime-clean-controls.css',
  'css/all-games-polish.css',
  'css/site-final.css',
  'css/design-system.css',
  'css/fix-pack.css',
  'css/visual-audit.css',
  'css/blackjack-visual-fix.css',
  'css/ux-final-pass.css',
  'css/interaction-fixes.css',
  'css/mobile-overhaul.css',
  'css/requested-ui-fix.css',
  'css/poker-fixes.css',
  'css/ui-refresh.css',
  'css/phone-polish-repair.css',
  'css/bj-vp-crazytime-redesign.css'
];
const outputPath = resolve(root, 'css/overrides-bundle.css');

const pieces = await Promise.all(sources.map(async (relativePath) => {
  const content = await readFile(resolve(root, relativePath), 'utf8');
  return '/* ===== Bundled source: ' + relativePath + ' ===== */' + newline + content.trimEnd();
}));
const expected = pieces.join(newline + newline) + newline;

if (process.argv.includes('--check')) {
  const current = await readFile(outputPath, 'utf8');
  if (current !== expected) {
    console.error('CSS override bundle is stale. Run: node scripts/build-overrides-bundle.mjs');
    process.exitCode = 1;
  } else {
    console.log('CSS override bundle is up to date (' + sources.length + ' source files).');
  }
} else {
  await writeFile(outputPath, expected);
  console.log('Wrote css/overrides-bundle.css from ' + sources.length + ' source files.');
}
