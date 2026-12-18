const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');

test('all mobile table games use the available viewport height', () => {
  const css = read('css/game-layout-ux.css');
  const games = ['blackjack', 'poker', 'roulette', 'baccarat', 'videopoker'];

  for (const game of games) {
    assert.ok(css.includes(`#screen-${game}`), `Missing mobile layout rules for ${game}`);
    assert.ok(css.includes(`#screen-${game} > #${game === 'blackjack' ? 'bj' : game === 'poker' ? 'pk' : game === 'roulette' ? 'rl' : game === 'baccarat' ? 'bk' : 'vp'}-tab-game.active`),
      `Missing flexible game surface for ${game}`);
  }

  assert.match(css, /position:\s*fixed\s*!important[\\s\\S]*?height:\s*100dvh\s*!important/, 'Each mobile game screen should be anchored to the viewport');
  assert.match(css, /aspect-ratio:\s*\.70\s*!important/, 'Cards must retain a natural card aspect ratio');
  assert.match(css, /flex:\s*0 0 clamp\(/, 'Card dimensions should be bounded by responsive width, not stretched with the table');
  assert.match(css, /#screen-poker #pk-tab-game \.game-col > \.felt-table[\s\S]*?flex:\s*1 1 0\s*!important/,
    'Texas Hold’em felt must expand into the available vertical space');
  assert.match(css, /#screen-blackjack #bj-tab-game \.felt-table[\s\S]*?flex:\s*1 1 0\s*!important/,
    'Blackjack felt must expand into the available vertical space');
  assert.match(css, /#screen-baccarat #bk-tab-game \.felt-table[\s\S]*?flex:\s*1 1 0\s*!important/,
    'Baccarat felt must expand into the available vertical space');
  assert.match(css, /#screen-videopoker #vp-tab-game \.felt-table\.vp-table[\s\S]*?flex:\s*1 1 0\s*!important/,
    'Video Poker felt must expand into the available vertical space');
  assert.match(css, /#screen-roulette #rl-tab-game \.casino-table-wrap[\s\S]*?flex:\s*1 1 0\s*!important/,
    'Roulette betting grid must use the available vertical space');
});

test('mobile layout stylesheet is cache-busted after deployment updates', () => {
  const html = read('index.html');
  const script = read('js/game-layout-ux.js');
  assert.ok(html.includes('js/game-layout-ux.js?v=3'));
  assert.ok(script.includes('css/game-layout-ux.css?v=3'));
});
