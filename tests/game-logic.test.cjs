const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { execFileSync } = require('node:child_process');

const ROOT = path.resolve(__dirname, '..');
const read = (relativePath) => fs.readFileSync(path.join(ROOT, relativePath), 'utf8');

function walk(directory) {
  return fs.readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const fullPath = path.join(directory, entry.name);
    return entry.isDirectory() ? walk(fullPath) : [fullPath];
  });
}

/* Extract exact production functions so tests exercise live rules without booting UI. */
function extractFunction(source, functionName) {
  const match = new RegExp('\\b(?:async\\s+)?function\\s+' + functionName + '\\s*\\(').exec(source);
  assert.ok(match, 'Expected function ' + functionName + ' to exist');
  const open = source.indexOf('{', match.index);
  assert.notEqual(open, -1);

  let depth = 0;
  let state = 'code';
  let escaped = false;
  for (let i = open; i < source.length; i++) {
    const ch = source[i];
    const next = source[i + 1];

    if (state === 'line-comment') {
      if (ch === '\n') state = 'code';
      continue;
    }
    if (state === 'block-comment') {
      if (ch === '*' && next === '/') { state = 'code'; i++; }
      continue;
    }
    if (state === 'single' || state === 'double' || state === 'template' || state === 'regex') {
      if (escaped) { escaped = false; continue; }
      if (ch === '\\') { escaped = true; continue; }
      if ((state === 'single' && ch === "'") ||
          (state === 'double' && ch === '"') ||
          (state === 'template' && ch.charCodeAt(0) === 96) ||
          (state === 'regex' && ch === '/')) state = 'code';
      continue;
    }

    if (ch === '/' && next === '/') { state = 'line-comment'; i++; continue; }
    if (ch === '/' && next === '*') { state = 'block-comment'; i++; continue; }
    if (ch === "'") { state = 'single'; continue; }
    if (ch === '"') { state = 'double'; continue; }
    if (ch.charCodeAt(0) === 96) { state = 'template'; continue; }
    // The extracted production functions use regex literals but no division.
    if (ch === '/' && next !== '/' && next !== '*') { state = 'regex'; continue; }

    if (ch === '{') depth++;
    if (ch === '}') {
      depth--;
      if (depth === 0) return source.slice(match.index, i + 1);
    }
  }
  throw new Error('Unclosed function body: ' + functionName);
}

function compileFunctions(source, names, context) {
  const declarations = names.map((name) => extractFunction(source, name)).join('\n\n');
  const exports = names.map((name) => 'this.' + name + ' = ' + name + ';').join('\n');
  vm.runInNewContext(declarations + '\n' + exports, context);
  return context;
}

test('all local HTML stylesheets and scripts exist; IDs are unique', () => {
  const html = read('index.html');
  const styleRefs = [...html.matchAll(/<link[^>]+href=["']([^"']+\.css(?:\?[^"']*)?)["'][^>]*>/gi)].map((m) => m[1]);
  const scriptRefs = [...html.matchAll(/<script[^>]+src=["']([^"']+\.js(?:\?[^"']*)?)["'][^>]*>/gi)].map((m) => m[1]);

  for (const reference of [...styleRefs, ...scriptRefs]) {
    if (/^(https?:)?\/\//i.test(reference)) continue;
    const localPath = reference.replace(/[?#].*$/, '').replace(/^\/+/, '');
    assert.ok(fs.existsSync(path.join(ROOT, localPath)), 'Missing local asset: ' + reference);
  }

  const ids = [...html.matchAll(/\bid=["']([^"']+)["']/g)].map((m) => m[1]);
  const duplicates = ids.filter((id, index) => ids.indexOf(id) !== index);
  assert.deepEqual([...new Set(duplicates)], [], 'Duplicate HTML IDs found');
});

test('legacy CSS patches are served as one ordered bundle and stay reproducible', () => {
  const html = read('index.html');
  const bundle = read('css/overrides-bundle.css');
  const builder = path.join(ROOT, 'scripts/build-overrides-bundle.mjs');
  const refs = [...html.matchAll(/<link[^>]+href=["']([^"']+\.css(?:\?[^"']*)?)["'][^>]*>/gi)].map((m) => m[1]);

  assert.equal(refs.filter((ref) => ref.includes('overrides-bundle.css')).length, 1);
  assert.equal(refs.length, 15, 'Expected 11 base/theme styles plus the legacy bundle, final polish sheet, Dragon Wild cinematic layer and home redesign');

  const sourceOrder = [
    'crazytime-refinement.css','type-refresh.css','crazytime-v4.css','crazytime-showfloor.css',
    'crazytime-mobile-stability.css','crazytime-clean-controls.css','all-games-polish.css',
    'site-final.css','design-system.css','fix-pack.css','visual-audit.css',
    'blackjack-visual-fix.css','ux-final-pass.css','interaction-fixes.css','mobile-overhaul.css',
    'requested-ui-fix.css','poker-fixes.css','ui-refresh.css','phone-polish-repair.css',
    'bj-vp-crazytime-redesign.css'
  ];
  let previous = -1;
  for (const file of sourceOrder) {
    const position = bundle.indexOf('Bundled source: css/' + file);
    assert.ok(position > previous, 'CSS bundle source order changed at ' + file);
    previous = position;
  }

  execFileSync(process.execPath, [builder, '--check'], { cwd: ROOT, stdio: 'pipe' });
});

test('Yandex SDK uses platform path on Yandex/local hosts and official CDN on GitHub Pages', () => {
  const html = read('index.html');
  const app = read('js/app.js');
  const urlFunction = extractFunction(app, 'sdkUrlForHost');
  const context = {};
  vm.runInNewContext(urlFunction + '\nthis.sdkUrlForHost = sdkUrlForHost;', context);

  assert.equal(context.sdkUrlForHost('greapaer.github.io'), 'https://sdk.games.s3.yandex.net/sdk.js');
  assert.equal(context.sdkUrlForHost('preview.example.com'), 'https://sdk.games.s3.yandex.net/sdk.js');
  assert.equal(context.sdkUrlForHost('localhost'), '/sdk.js');
  assert.equal(context.sdkUrlForHost('games.s3.yandex.net'), '/sdk.js');
  assert.equal(context.sdkUrlForHost('yandex.ru'), '/sdk.js');
  assert.doesNotMatch(html, /<script[^>]+src=["']\/sdk\.js["']/i);
  assert.match(app, /function loadYandexSdk\(\)/);
  assert.match(app, /8000/);
});

test('every JavaScript source file parses with the current Node runtime', () => {
  const files = walk(path.join(ROOT, 'js')).filter((file) => file.endsWith('.js'));
  assert.ok(files.length >= 15);
  for (const file of files) {
    execFileSync(process.execPath, ['--check', file], { cwd: ROOT, stdio: 'pipe' });
  }
});

test('Blackjack totals correctly handle face cards, soft aces and busts', () => {
  const source = read('js/games/blackjack.js');
  const context = compileFunctions(source, ['cardVal','handTotal','dealerHasNatural'], {});
  assert.equal(context.cardVal('K'), 10);
  assert.equal(context.cardVal('10'), 10);
  assert.equal(context.handTotal([{rank:'10'},{rank:'9'}]), 19);
  assert.equal(context.handTotal([{rank:'A'},{rank:'6'}]), 17);
  assert.equal(context.handTotal([{rank:'A'},{rank:'A'},{rank:'9'}]), 21);
  assert.equal(context.handTotal([{rank:'A'},{rank:'K'},{rank:'9'}]), 20);
  assert.equal(context.handTotal([{rank:'K'},{rank:'9'},{rank:'5'}]), 24);
});

test('Blackjack dealer natural ends the round immediately on an Ace plus ten', () => {
  const source = read('js/games/blackjack.js');
  const context = compileFunctions(source, ['cardVal','handTotal','dealerHasNatural'], {});
  assert.equal(context.dealerHasNatural([{rank:'A'},{rank:'10'}]), true);
  assert.equal(context.dealerHasNatural([{rank:'A'},{rank:'K'}]), true);
  assert.equal(context.dealerHasNatural([{rank:'A'},{rank:'Q'}]), true);
  assert.equal(context.dealerHasNatural([{rank:'10'},{rank:'A'}]), true);
  assert.equal(context.dealerHasNatural([{rank:'A'},{rank:'9'}]), false);
  assert.equal(context.dealerHasNatural([{rank:'A'},{rank:'A'}]), false);
  assert.equal(context.dealerHasNatural([{rank:'K'},{rank:'9'}]), false);
  assert.equal(context.dealerHasNatural([{rank:'A'},{rank:'10'},{rank:'5'}]), false);
});

test('Blackjack split aces stay playable below 21 and stop at 21', async () => {
  const source = read('js/games/blackjack.js');

  function harness(cards) {
    let showActions = 0;
    let advances = 0;
    const hand = { cards: [{rank:'A',suit:'♠'},{rank:'A',suit:'♦'}], bet: 100, doubled: false, done: false, natural: false, splitGroupId: 0, splitDepth: 0 };
    const context = {
      RC: { inPlay: () => true },
      gameInProgress: true,
      currentHandIndex: 0,
      balance: 1000,
      playerHands: [hand],
      isSplit: false,
      splitCounts: {},
      stats: {},
      MAX_SPLITS_PER_GROUP: 4,
      canSplit: () => true,
      document: { getElementById: () => ({}) },
      drawCard: () => cards.shift(),
      renderCardAnimated: async () => ({}),
      waitForCardFlip: async () => {},
      t: (ms) => ms,
      setActions() {},
      setResult() {},
      sfx() {},
      recordTx() {},
      updateUI() {},
      syncPending() {},
      rebuildSplitUI() {},
      updateSplitScores() {},
      markSplitHandDone() {},
      advanceSplitHand() { advances++; },
      showPlayerActions() { showActions++; },
      showToast() {}
    };
    compileFunctions(source, ['cardVal', 'handTotal', 'doSplit'], context);
    return { context, hand, counters: () => ({ showActions, advances }) };
  }

  const playable = harness([{rank:'5',suit:'♠'},{rank:'6',suit:'♥'}]);
  await playable.context.doSplit();
  assert.equal(playable.counters().showActions, 1);
  assert.equal(playable.counters().advances, 0);
  assert.equal(playable.hand.done, false);
  assert.equal(playable.hand.cards.length, 2);
  assert.equal(playable.context.playerHands[1].cards.length, 2);
  assert.equal(playable.context.playerHands[1].done, false);

  const stops = harness([{rank:'10',suit:'♠'},{rank:'6',suit:'♥'}]);
  await stops.context.doSplit();
  assert.equal(stops.counters().showActions, 0);
  assert.equal(stops.counters().advances, 1);
  assert.equal(stops.hand.done, true);
  assert.equal(stops.hand.cards.length, 2);
});

test('Video Poker recognizes all core Jacks-or-Better hand classes', () => {
  const source = read('js/games/videopoker.js');
  const context = { RANKS: ['2','3','4','5','6','7','8','9','10','J','Q','K','A'], pay: (key) => ({key}) };
  const evaluateHand = compileFunctions(source, ['evaluateHand'], context).evaluateHand;
  const cases = [
    [['10♠','J♠','Q♠','K♠','A♠'], 'royal'],
    [['5♠','6♠','7♠','8♠','9♠'], 'sf'],
    [['9♠','9♥','9♦','9♣','2♠'], 'four'],
    [['Q♠','Q♥','Q♦','2♣','2♠'], 'full'],
    [['2♠','5♠','8♠','J♠','K♠'], 'flush'],
    [['4♠','5♥','6♦','7♣','8♠'], 'straight'],
    [['7♠','7♥','7♦','2♣','K♠'], 'three'],
    [['J♠','J♥','4♦','4♣','K♠'], 'twopair'],
    [['J♠','J♥','4♦','8♣','K♠'], 'jacks'],
    [['3♠','3♥','4♦','8♣','K♠'], 'lowpair'],
    [['2♠','5♥','7♦','9♣','K♠'], 'none']
  ];
  for (const [cards, expected] of cases) {
    assert.equal(evaluateHand(cards).key, expected, 'Unexpected result for ' + cards.join(' '));
  }
  assert.equal(evaluateHand(['A♠','2♠','3♠','4♠','5♠']).key, 'sf');
});

function makeCrazyTimeHarness(overrides) {
  const messages = [];
  const selectedLabel = { textContent: '' };
  const classCalls = [];
  const zoneElement = { classList: {
    remove: (name) => classCalls.push(['remove', name]),
    add: (name) => classCalls.push(['add', name])
  }};
  const context = Object.assign({
    ZONES: [{id:'1'},{id:'2'},{id:'Crazy Time'}],
    CHIP_VALUES: [10,50,100,500,1000,5000],
    MIN_BET: 10,
    MAX_BET: 50000,
    spinning: false,
    inBonus: false,
    selectedChip: 50,
    selectedZone: null,
    lastWin: 0,
    bets: {},
    betStacks: {},
    walletBalance: 1000,
    RCWallet: { getBalance() { return context.walletBalance; } },
    ROOT: { querySelector() { return zoneElement; } },
    $() { return selectedLabel; },
    fmtText: String,
    renderBets() {},
    renderChipTray() {},
    refreshBetCard() {},
    findZoneCard() { return null; },
    updateUI() {},
    showToast(message) { messages.push(message); },
    playChip() {},
    syncControls() {}
  }, overrides || {});
  context.messages = messages;
  context.selectedLabel = selectedLabel;
  context.classCalls = classCalls;
  compileFunctions(read('js/games/crazytime.js'), ['totalBet','placeBet'], context);
  return context;
}

test('Crazy Time accepts valid chip bets and tracks their stacks and total', () => {
  const game = makeCrazyTimeHarness();
  game.placeBet('1');
  game.placeBet('1', 100);
  game.placeBet('2', 50);

  assert.equal(game.bets['1'], 150);
  assert.equal(game.bets['2'], 50);
  assert.equal(game.totalBet(), 200);
  assert.equal(game.betStacks['1']['50'], 1);
  assert.equal(game.betStacks['1']['100'], 1);
  assert.equal(game.selectedZone, '2');
  assert.equal(game.messages.length, 0);
});

test('Crazy Time rejects unknown zones, invalid chips and overspending', () => {
  const unknown = makeCrazyTimeHarness();
  unknown.placeBet('not-a-zone');
  assert.equal(unknown.totalBet(), 0);

  const invalidChip = makeCrazyTimeHarness({ selectedChip: 25 });
  invalidChip.placeBet('1');
  assert.equal(invalidChip.totalBet(), 0);
  assert.match(invalidChip.messages[0], /Выберите фишку/);

  const insufficient = makeCrazyTimeHarness({ walletBalance: 20, selectedChip: 50 });
  insufficient.placeBet('1');
  assert.equal(insufficient.totalBet(), 0);
  assert.match(insufficient.messages[0], /Недостаточно средств/);
});

test('Crazy Time enforces per-zone max and blocks betting during a spin or bonus', () => {
  const capped = makeCrazyTimeHarness({ MAX_BET: 60, selectedChip: 50 });
  capped.placeBet('1');
  capped.placeBet('1');
  assert.equal(capped.bets['1'], 50);
  assert.match(capped.messages[0], /Максимальная ставка/);

  const spinning = makeCrazyTimeHarness({ spinning: true });
  spinning.placeBet('1');
  assert.equal(spinning.totalBet(), 0);

  const bonus = makeCrazyTimeHarness({ inBonus: true });
  bonus.placeBet('1');
  assert.equal(bonus.totalBet(), 0);
});


test('Blackjack action buttons cannot operate on a hand out of sequence', async () => {
  const calls = [];
  const context = {
    RC: { inPlay: () => true },
    gameInProgress: true,
    handActionBusy: false,
    currentHandIndex: 0,
    playerHands: [
      { cards: [{rank:'9'},{rank:'7'}], done: false },
      { cards: [{rank:'K'},{rank:'4'}], done: false }
    ],
    canSplit: () => true,
    renderHandActionControls() {},
    hit: async () => { calls.push('hit'); },
    stand: async () => { calls.push('stand'); },
    doSplit: async () => { calls.push('split'); }
  };
  compileFunctions(read('js/games/blackjack.js'), ['actOnHand'], context);

  assert.equal(await context.actOnHand(1, 'hit'), false, 'A future hand cannot be played early');
  assert.deepEqual(calls, []);
  assert.equal(await context.actOnHand(0, 'hit'), true);
  assert.deepEqual(calls, ['hit']);
  assert.equal(context.handActionBusy, false, 'Action lock must always be released');
  context.currentHandIndex = 1;
  assert.equal(await context.actOnHand(1, 'stand'), true);
  assert.deepEqual(calls, ['hit','stand']);
});

test('Crazy Time reveals Top Slot fully before starting the main wheel', () => {
  const source = read('js/games/crazytime.js');
  const topSlot = source.indexOf('var topSlot = await spinTopSlotWheel();');
  const mainWheel = source.indexOf('await spinWheelTo(segment);', topSlot);
  const pause = source.indexOf('await sleep(2400);', topSlot);
  assert.ok(topSlot >= 0);
  assert.ok(pause > topSlot && pause < mainWheel, 'Top Slot result must stay visible before main spin');
  const tickerStart = source.indexOf('function spinTopSlotWheel');
  const tickerEnd = source.indexOf('function setMultiplier', tickerStart);
  const ticker = source.slice(tickerStart, tickerEnd);
  assert.doesNotMatch(ticker, /await sleep\(110\)/, 'Rapidly flickering text updates must stay removed');
  assert.match(ticker, /await sleep\(TOP_SLOT_SPIN_MS\)/);
});

test('Poker action transitions lock buttons without clearing their container', () => {
  const source = read('js/games/poker.js');
  const playerMoveStart = source.indexOf('function playerMove');
  const foldStart = source.indexOf('async function foldGame');
  const actionFlow = source.slice(playerMoveStart, foldStart);
  assert.match(actionFlow, /lockActions\(\);/);
  assert.doesNotMatch(actionFlow, /clearActions\(\);/);
  assert.match(source.slice(foldStart, foldStart + 180), /lockActions\(\);/);
});

