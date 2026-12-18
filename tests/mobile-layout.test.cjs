const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');

test('all mobile table games use the available viewport height', () => {
  const css = read('css/game-layout-ux.css');
  const games = ['blackjack', 'poker', 'roulette', 'baccarat', 'videopoker'];
  const gameTabs = ['bj', 'pk', 'rl', 'bk', 'vp'];

  for (let i = 0; i < games.length; i++) {
    assert.ok(css.includes(`#screen-${games[i]}`), `Missing mobile layout rules for ${games[i]}`);
    assert.ok(css.includes(`#screen-${games[i]} > #${gameTabs[i]}-tab-game.active`),
      `Missing flexible game surface for ${games[i]}`);
  }

  assert.ok(css.includes('position: fixed !important'), 'Each mobile game screen should be anchored to the viewport');
  assert.ok(css.includes('height: 100dvh !important'), 'The screen should occupy the dynamic viewport height');
  assert.match(css, /aspect-ratio:\\s*\\.70\\s*!important/, 'Cards must retain a natural card aspect ratio');
  assert.match(css, /flex:\\s*0 0 clamp\\(/, 'Card dimensions should be bounded by responsive width, not stretched with the table');

  assert.ok(css.includes('#screen-poker #pk-tab-game .game-col > .felt-table'));
  assert.ok(css.includes('#screen-blackjack #bj-tab-game .felt-table'));
  assert.ok(css.includes('#screen-baccarat #bk-tab-game .felt-table'));
  assert.ok(css.includes('#screen-videopoker #vp-tab-game .felt-table.vp-table'));
  assert.ok(css.includes('#screen-roulette #rl-tab-game .casino-table-wrap'));
});

test('mobile layout stylesheet is cache-busted after deployment updates', () => {
  const html = read('index.html');
  const script = read('js/game-layout-ux.js');
  assert.ok(html.includes('js/game-layout-ux.js?v=3'));
  assert.ok(script.includes('css/game-layout-ux.css?v=3'));
});
