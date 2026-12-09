const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');

test('Dragon Wild uses the reference payout table and the tuned approximately 93.0% model', () => {
  const game = read('js/games/dragonwild.js');
  const weights = [...game.matchAll(/weight:\s*(\d+),\s*tier:/g)].map((m) => Number(m[1]));
  assert.equal(weights.length, 12, 'Expected 12 weighted reel symbols');
  assert.equal(weights.reduce((sum, weight) => sum + weight, 0), 1000, 'Reel weights must sum to 1000 permille');
  assert.equal(weights.filter((weight) => weight === 33).length, 5, 'Five premium symbols should each have 3.3% weight');
  assert.equal(weights.filter((weight) => weight === 157).length, 5, 'Five regular symbols should each have 15.7% weight');
  assert.ok(game.includes("weight: 20, tier: 'wild'"), 'Dragon Wild weight should be 2.0%');
  assert.ok(game.includes("weight: 30, tier: 'scatter'"), 'Scatter weight should be 3.0%');
  assert.match(game, /RTP_ESTIMATE\s*=\s*93\.0/);

  const paylines = game.match(/var PAYLINES = \[([\s\S]*?)\n  \];/);
  assert.ok(paylines, 'Expected production paylines');
  assert.equal([...paylines[1].matchAll(/\[[012],[012],[012],[012],[012]\]/g)].length, 25);
  assert.ok(game.includes("direction === 'left' ? [0,1,2,3,4] : [4,3,2,1,0]"));
  assert.match(game, /randomInt\(10000\) < 25/, 'Jackpot frames should use the configured 0.25% per-cell chance');
});

test('Dragon Wild has raster symbols, reel-stop animation and no inline SVG art', () => {
  const html = read('index.html');
  const start = html.indexOf('id="screen-dragonwild"');
  const end = html.indexOf('id="screen-profile"');
  assert.ok(start >= 0 && end > start, 'Dragon Wild screen should be in index.html');
  const slot = html.slice(start, end);
  assert.doesNotMatch(slot, /<svg\b/i, 'Slot art should use raster assets, not inline SVG images');

  const atlas = path.join(ROOT, 'assets', 'dragonwild-symbols-restored.jpg');
  assert.ok(fs.existsSync(atlas), 'Generated raster symbol atlas must be committed');
  assert.ok(fs.statSync(atlas).size > 10000, 'Raster atlas should contain actual image data');
  const atlasBytes = fs.readFileSync(atlas);
  assert.deepEqual([...atlasBytes.subarray(0, 3)], [0xff, 0xd8, 0xff], 'Symbol atlas must be a valid JPEG');
  assert.deepEqual([...atlasBytes.subarray(-2)], [0xff, 0xd9], 'JPEG must include its end marker');
  const backdrop = path.join(ROOT, 'assets', 'dragonwild-backdrop.webp');
  assert.ok(fs.existsSync(backdrop), 'Generated fantasy scene backdrop must be committed');

  const css = read('css/dragonwild.css');
  assert.match(css, /dragonwild-symbols-restored\.jpg/);
  assert.match(css, /@keyframes dw-reel-roll/);
  assert.match(css, /@keyframes dw-winning-pulse/);

  const app = read('js/app.js');
  assert.match(app, /dragonwild: 'js\/games\/dragonwild\.js'/);
  assert.match(app, /GAME_JS\[key\] \+ '\?v=26'/);
  assert.match(html, /js\/app\.js\?v=26/);
});

// Keep the slot's weighted reel model and raster artwork under regression coverage.


test('Dragon Wild layout keeps the cabinet proportional, full-height and visually lit', () => {
  const css = read('css/dragonwild.css');
  assert.match(css, /height:min\(61vh,650px\)/, 'Cabinet should use responsive viewport height, not squash');
  assert.match(css, /33\.333cqh/, 'Three symbol rows should be sized from the reel viewport');
  assert.match(css, /flex:0 0 calc\(33\.333cqh - 4px\)/, 'Each symbol must fill one third of the active reel viewport');
  assert.match(css, /height:min\(55vh,560px\)/, 'The slot stage must leave room for the visible control dock');
  assert.match(css, /dragonwild-backdrop\.webp/);
  assert.match(css, /brightness\(\.72\)/, 'Non-winning symbols should remain visible while wins are highlighted');
  assert.match(css, /@keyframes dw-cabinet-spin/);
  assert.match(css, /@keyframes dw-spin-orbit/);
  assert.match(css, /@keyframes dw-backdrop-breathe/);
  assert.match(css, /background-size:cover/);
  assert.match(css, /prefers-reduced-motion:reduce/);
});

test('Dragon Wild cabinet keeps reference proportions and uses layered motion', () => {
  const css = read('css/dragonwild.css');
  assert.match(css, /height:min\(61vh,650px\)/);
  assert.match(css, /grid-template-columns:repeat\(5,minmax\(0,1fr\)\)/);
  assert.match(css, /brightness\(\.72\) saturate\(\.84\)/);
  ['dw-backdrop-breathe','dw-cabinet-spin','dw-spin-orbit','dw-symbol-glint','dw-dragon-flare','dw-plaque-glow'].forEach((name) => {
    assert.match(css, new RegExp('@keyframes ' + name));
  });
  assert.match(css, /prefers-reduced-motion:reduce/);
});

test('Dragon Wild reels use a seamless 20-symbol loop and decelerate into results', () => {
  const js = read('js/games/dragonwild.js');
  const css = read('css/dragonwild.css');
  assert.match(js, /--dw-roll-start', '0px'/);
  assert.match(js, /-20 \* step/);
  assert.match(js, /-40 \* step/);
  assert.match(js, /cubic-bezier\(\.12,\.76,\.18,1\)/);
  assert.match(js, /distanceCells \* rollDuration \/ 20/);
  assert.match(js, /finalBrake \+ 140/);
  assert.match(js, /progress = \(ticks \/ 58/);
  assert.match(css, /var\(--dw-roll-start,0px\)/);
  assert.match(css, /@keyframes dw-reel-impact/);
  assert.match(css, /@keyframes dw-reel-speed-lines/);
  assert.match(css, /is-spinning \.dw-reel-column:not\(\.is-spinning\)/);
});
