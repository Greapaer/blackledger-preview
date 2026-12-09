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

test('Dragon Mage standalone game is embedded in the Black Ledger slot screen', () => {
  const html = read('index.html');
  const start = html.indexOf('id="screen-dragonwild"');
  const end = html.indexOf('id="screen-profile"');
  assert.ok(start >= 0 && end > start, 'The slot route should remain in index.html');
  const slot = html.slice(start, end);
  assert.match(slot, /class="[^"]*dm-home-overlay/, 'The floating main-menu button remains visible over the full-screen slot');
  assert.doesNotMatch(slot, /dm-shell-bar|dm-host-balance|profile-btn/, 'The separate site header and duplicate profile controls are removed');
  assert.match(slot, /id="dm-game-frame"/, 'The standalone Dragon Mage game must be embedded');
  assert.ok(slot.includes('data-src="games/dragon-mage.html?v=2"'), 'The iframe should lazy-load the uploaded game');

  const game = read('games/dragon-mage.html');
  assert.match(game, /title>Dragon Mage/);
  assert.match(game, /hostRC\.getBalance\(\)/, 'Dragon Mage should use the shared Black Ledger wallet');
  assert.match(game, /rc:balance/, 'External wallet updates should sync into the slot');
  assert.match(game, /function winScreen/, 'The source win presentation should be preserved');
  assert.match(game, /FREE SPINS/, 'The bonus mode should be preserved');

  const app = read('js/app.js');
  assert.ok(app.includes("dragonwild: 'js/games/dragonmage-embed.js'"));
  assert.ok(app.includes("GAME_JS[key] + '?v=28'"));
  assert.ok(html.includes('js/app.js?v=28'));
  const embed = read('js/games/dragonmage-embed.js');
  assert.match(embed, /dragon-mage:stop-auto/);
});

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

 
test('Dragon Mage embed keeps a menu escape route and the original win screen', () => {
  const html = read('index.html');
  const start = html.indexOf('id="screen-dragonwild"');
  const end = html.indexOf('id="screen-profile"');
  const slot = html.slice(start, end);
  assert.match(slot, /class="[^"]*dm-home-overlay/, 'A main-menu control must remain available as a floating overlay');
  assert.match(slot, /id="dm-game-frame"/, 'Dragon Mage must render in the slot route');
  const source = read('games/dragon-mage.html');
  assert.match(source, /function winScreen/, 'The original Dragon Mage win screen must remain intact');
  assert.match(source, /TOTAL WIN/, 'The original total-win presentation must remain intact');

  const css = read('css/dragonwild.css');
  assert.match(css, /\.dw-side-rail,[\s\S]*display:none!important/, 'The redundant 50-lines and bonus sidebars should be hidden');
  assert.match(css, /\.dw-control-total,[\s\S]*display:none!important/, 'The per-line bet label should not occupy the controls');
  assert.match(css, /@keyframes dw-win-card-enter/, 'The win card should animate into view');
  assert.match(css, /@keyframes dw-win-number-pulse/, 'The win amount should have a dedicated animation');

  const game = read('games/dragon-mage.html');
  assert.doesNotMatch(game, /upd\(\);sfx\.spin\(\);/, 'Starting a spin should be silent');
  assert.match(game, /sfx\.stop\(\)/, 'Reels should trigger stop sounds');
  assert.match(game, /sfx\.fanfare\(\)/, 'Big wins should play the win fanfare');
  const sfx = read('js/sfx.js');
  ['slotSpin','slotReelStop','slotWin','slotBigWin','slotJackpot','slotBonus'].forEach((name) => {
    assert.match(sfx, new RegExp(name + ': function'), 'Expected synthesized effect ' + name);
  });
});

test('Dragon Mage spin button is silent and Max Bet selects the top stake', () => {
  const game = read('games/dragon-mage.html');
  assert.doesNotMatch(game, /upd\(\);sfx\.spin\(\);/, 'The spin action must not trigger the spin-start sound');
  assert.match(game, /const setMaxBet=\(\)=>\{if\(busy\)return;bet=BETS\[BETS\.length-1\]/, 'Max Bet must select the highest configured stake');
  assert.ok(game.includes("$('#max').onclick=setMaxBet"), 'The Max Bet button must be wired to its handler');
  const index = read('index.html');
  assert.ok(index.includes('data-src="games/dragon-mage.html?v=2"'), 'The iframe cache should refresh after changing the game');
});
test('Dragon Mage route fills the viewport and keeps the menu button floating in the top-left', () => {
  const html = read('index.html');
  assert.ok(html.includes('css/dragonwild-cinematic.css?v=6'), 'The full-screen slot styles should bypass browser cache');
  const css = read('css/dragonwild-cinematic.css');
  assert.ok(css.includes('#screen-dragonwild.dm-iframe-screen'));
  assert.ok(css.includes('#screen-dragonwild.dm-iframe-screen[hidden]') && css.includes('display: none !important;'), 'Hidden route must never cover the other games');
  assert.ok(css.includes('position: fixed !important;') && css.includes('height: 100dvh !important;'));
  assert.ok(css.includes('.dm-game-frame') && css.includes('width: 100vw;') && css.includes('height: 100dvh;'));
  assert.ok(css.includes('.dm-home-overlay') && css.includes('top: max(14px') && css.includes('left: max(14px'));
});
