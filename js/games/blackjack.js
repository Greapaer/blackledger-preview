(function () {
var ROOT = document.getElementById('screen-blackjack');

// ==================== CONSTANTS ====================
const SUITS = ['♠','♥','♦','♣'];
const RANKS = ['A','2','3','4','5','6','7','8','9','10','J','Q','K'];
const RED_SUITS = new Set(['♥','♦']);
const BAL_KEY = 'casinoBalance';
const STATS_KEY = 'bj_stats_v2';
const TX_KEY = 'bjTxHistory';
const MAX_PLANNED_HANDS = 3; // initial hand-count selector
const MAX_SPLITS_PER_GROUP = 4; // up to four split actions across each originally selected hand
const MAX_HANDS = MAX_PLANNED_HANDS * (MAX_SPLITS_PER_GROUP + 1); // safety cap: 15 live hands

// ==================== STATE ====================
let balance = RC.getBalance();
window.addEventListener('rc:balance', function (e) {
  balance = e.detail;
  try { updateUI(); } catch (err) {}
});
let gameSpeed = 'fast';
let gameInProgress = false;
let handActionBusy = false;
let deck = [];

// Game state
let dealerHand = [];
let playerHands = [];
let currentHandIndex = 0;
let lastBet = 0;
let lastUltimateBet = 0;
let roundBet = 0;
let roundUltimateBet = 0; // per original hand, not per round
let roundHandCount = 0;
let isSplit = false;
let isAceSplit = false;
let plannedHands = 1;        // 1..3 hands chosen before the deal
let roundOpened = false;     // cards are already visible
let originalPreSplitCards = []; // cards before split for Ultimate Bonus evaluation
let splitCounts = Object.create(null);
let roundClearTimer = null;

let stats = loadStats();
let txHistory = (() => { try { return JSON.parse(localStorage.getItem(TX_KEY) || '[]'); } catch(e) { return []; } })();

// ==================== HELPERS ====================
function cardVal(rank) {
  if (rank === 'A') return 11;
  if (['10','J','Q','K'].includes(rank)) return 10;
  return parseInt(rank);
}

function handTotal(cards) {
  let total = 0, aces = 0;
  for (const c of cards) {
    total += cardVal(c.rank);
    if (c.rank === 'A') aces++;
  }
  while (total > 21 && aces > 0) { total -= 10; aces--; }
  return total;
}

// A dealer natural is exactly two cards totalling 21. With an Ace showing,
// the hole card is checked before the player acts; any ten-value card ends
// the round immediately.
function dealerHasNatural(cards) {
  return Array.isArray(cards) && cards.length === 2 && handTotal(cards) === 21;
}

const NUM_DECKS = 6; // 6-deck shoe like in real casinos

function newDeck() {
  const d = [];
  for (let n = 0; n < NUM_DECKS; n++)
    for (const s of SUITS) for (const r of RANKS) d.push({ rank: r, suit: s });
  // Fisher-Yates shuffle
  for (let i = d.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [d[i], d[j]] = [d[j], d[i]];
  }
  return d;
}

function drawCard() {
  // Reshuffle when 25% of shoe remains (standard casino cut card rule)
  if (!deck.length) deck = newDeck();   // safety net only; normal reshuffle happens between rounds
  return deck.pop();
}

function isRed(suit) { return RED_SUITS.has(suit); }
function fmtMoney(n) { return window.RC_FMT(n); }
function sfx(n) { try { if (window.RCSfx) RCSfx.play(n); } catch (e) {} }
function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }
function t(ms) { return gameSpeed === 'slow' ? ms * 4 : ms; }

// ==================== SPEED ====================
function setSpeed(s) {
  gameSpeed = s;
  document.getElementById('bj-speed-slow').classList.toggle('active', s === 'slow');
  document.getElementById('bj-speed-fast').classList.toggle('active', s === 'fast');
}

// ==================== BALANCE MODAL ====================
function openBalanceModal() { renderBalanceModal(); document.getElementById('bj-balanceModalOverlay').classList.add('open'); }
function closeBalanceModal() { document.getElementById('bj-balanceModalOverlay').classList.remove('open'); }
function closeBalanceModalOnBg(e) { if (e.target === document.getElementById('bj-balanceModalOverlay')) closeBalanceModal(); }

function renderBalanceModal() {
  document.getElementById('bj-bmAmount').innerHTML = fmtMoney(balance);
  const list = document.getElementById('bj-bmTxList');
  if (!txHistory.length) { list.innerHTML = '<div class="bm-empty">Нет операций</div>'; return; }
  list.innerHTML = '';
  txHistory.forEach(tx => {
    const row = document.createElement('div');
    row.className = 'tx-row';
    const credit = tx.amount > 0;
    const d = new Date(tx.ts);
    const timeStr = d.toLocaleDateString(window.RC_LOCALE(), {day:'2-digit',month:'2-digit'}) + ' ' +
                    d.toLocaleTimeString(window.RC_LOCALE(), {hour:'2-digit',minute:'2-digit'});
    row.innerHTML = `<div><div class="tx-info-desc">${tx.desc}</div><div class="tx-info-time">${timeStr}</div></div>
      <div class="tx-amount ${credit ? 'credit' : 'debit'}">${credit ? '+' : ''}${fmtMoney(tx.amount)}</div>`;
    list.appendChild(row);
  });
}


function recordTx(desc, amount){ RC.markDirty();
  txHistory.unshift({ desc, amount, ts: Date.now() });
  if (txHistory.length > 150) txHistory = txHistory.slice(0, 150);
  RCWallet.rawSet(TX_KEY, JSON.stringify(txHistory));
}

function saveBalance() { RC.setBalance(balance); }

// ==================== BONUS MODAL ====================
function openBonusModal() { document.getElementById('bj-bonusModalOverlay').classList.add('open'); }
function closeBonusModal() { document.getElementById('bj-bonusModalOverlay').classList.remove('open'); }
function closeBonusModalOnBg(e) { if (e.target === document.getElementById('bj-bonusModalOverlay')) closeBonusModal(); }

// ==================== TABS ====================
function showTab(name, btn) {
  ROOT.querySelectorAll('.section').forEach(s => s.classList.remove('active'));
  ROOT.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
  document.getElementById('bj-tab-' + name).classList.add('active');
  if (btn) btn.classList.add('active');
  if (name === 'stats') renderStats();
}

// ==================== BET HELPERS & HAND COUNT ====================
function setQuickBet(val) { document.getElementById('bj-betInput').value = val; }

function setBetMax() {
  const ubet = Math.max(0, parseInt(document.getElementById('bj-ultimateInput').value) || 0);
  const hands = Math.max(1, plannedHands);
  // Main bet and Ultimate are charged separately for every original hand.
  document.getElementById('bj-betInput').value = Math.max(0, Math.floor(balance / hands - ubet));
}

function updateHandControls() {
  const count = document.getElementById('bj-hand-count');
  if (count) count.textContent = String(gameInProgress ? playerHands.length : plannedHands);
  const show = !gameInProgress;
  ['bj-hand-add-right'].forEach(function (id) {
    const btn = document.getElementById(id);
    if (!btn) return;
    btn.hidden = !show;
    const full = gameInProgress || plannedHands >= MAX_PLANNED_HANDS;
    btn.disabled = !show || full;
    btn.classList.toggle('is-disabled', !show || full);
    const stage = btn.closest('.hand-stage');
    if (stage) stage.classList.toggle('is-playing', gameInProgress);
  });
  const screen = document.getElementById('screen-blackjack');
  if (screen) {
    const wasLive = screen.classList.contains('bj-live');
    screen.classList.toggle('bj-live', gameInProgress);
    if (!wasLive && gameInProgress) {
      const liveToast = document.getElementById('bj-toast');
      if (liveToast) liveToast.classList.remove('show');
      if (window.matchMedia('(max-width: 760px)').matches) window.scrollTo(0, 0);
    }
  }
  const clearBtn = document.getElementById('bj-clear-table-btn');
  if (clearBtn) {
    clearBtn.disabled = gameInProgress;
    clearBtn.classList.toggle('is-disabled', gameInProgress);
  }
  renderHandActionControls();
}

function clearFinishedRound(resetPlan) {
  if (gameInProgress) return;
  if (resetPlan) plannedHands = 1;
  dealerHand = [];
  playerHands = [];
  currentHandIndex = 0;
  isSplit = plannedHands > 1;
  isAceSplit = false;
  roundBet = 0;
  roundUltimateBet = 0;
  roundHandCount = 0;
  roundOpened = false;
  originalPreSplitCards = [];
  splitCounts = Object.create(null);
  const dc = document.getElementById('bj-dealer-cards');
  const ds = document.getElementById('bj-dealer-score');
  if (dc) dc.innerHTML = '';
  if (ds) ds.textContent = '';
  renderIdleHands();
  setResult('');
  setActions('<button class="btn-primary" id="bj-deal-btn" onclick="RCG[\'blackjack\'].startGame()">Раздать карты</button>');
  syncPending();
  updateUI();
}

function flushRoundClearTimer() {
  if (!roundClearTimer) return;
  clearTimeout(roundClearTimer);
  roundClearTimer = null;
  if (!gameInProgress) clearFinishedRound(false);
}

function clearTable() {
  if (gameInProgress) return;
  if (roundClearTimer) { clearTimeout(roundClearTimer); roundClearTimer = null; }
  clearFinishedRound(false);
}

function addHand() {
  if (gameInProgress) return;
  flushRoundClearTimer();
  if (plannedHands >= MAX_PLANNED_HANDS) { showToast('До начала игры можно выбрать максимум ' + MAX_PLANNED_HANDS + ' руки'); return; }
  plannedHands += 1;
  renderIdleHands();
  sfx('chip');
  showToast('Добавлена одна рука');
}

function resetHands() {
  if (gameInProgress) return;
  flushRoundClearTimer();
  if (plannedHands === 1) return;
  plannedHands = 1;
  renderIdleHands();
}

function removeHand(index) {
  if (gameInProgress) return;
  flushRoundClearTimer();
  if (plannedHands <= 1 || index < 0 || index >= plannedHands) return;
  plannedHands = Math.max(1, plannedHands - 1);
  renderIdleHands();
  sfx('chip');
}

// Idle board: shows exactly as many empty hand slots as the player selected.
function renderIdleHands() {
  isSplit = plannedHands > 1;
  currentHandIndex = 0;
  playerHands = [];
  for (let i = 0; i < plannedHands; i++) {
    playerHands.push({ cards: [], bet: 0, doubled: false, done: false, natural: false, splitGroupId: i, splitDepth: 0 });
  }
  const container = document.getElementById('bj-player-hands-container');
  if (!container) return;
  container.dataset.hands = String(plannedHands);
  if (isSplit) {
    rebuildSplitUI();
  } else {
    container.innerHTML = '<div class="cards-row bj-idle-single" id="bj-player-cards"><span class="bj-ghost-card" aria-hidden="true">♠</span><span class="bj-ghost-card" aria-hidden="true">♦</span></div><div class="score-display" id="bj-player-score"></div>';
  }
  updateHandControls();
}


// ==================== CARD RENDERING ====================
function makeCardEl(card, faceDown = false) {
  const dur = gameSpeed === 'slow' ? '0.72s' : '0.48s';
  const div = document.createElement('div');
  div.className = 'playing-card bj-playing-card';
  div.style.setProperty('--deal-duration', dur);
  if (faceDown) div.classList.add('is-face-down');
  const colorClass = isRed(card.suit) ? 'card-red' : 'card-black';
  const face = '<div class="card-corner-top ' + colorClass + '">' + card.rank + '<br>' + card.suit + '</div>' +
    '<div class="card-suit-center ' + colorClass + '">' + card.suit + '</div>' +
    '<div class="card-corner-bottom ' + colorClass + '">' + card.rank + '<br>' + card.suit + '</div>';
  div.innerHTML = '<div class="bj-card-inner">' +
    '<div class="bj-card-face bj-card-front">' + face + '</div>' +
    '<div class="bj-card-face bj-card-back"><span class="bj-card-back-mark">✦</span></div>' +
    '</div>';
  return div;
}

function cardFlipIsEnabled() {
  try {
    return !window.RC_CARDFLIP || typeof window.RC_CARDFLIP.isOn !== 'function' || !!window.RC_CARDFLIP.isOn();
  } catch (e) { return true; }
}

async function renderCardAnimated(card, container, hidden = false, delay = 0) {
  if (delay) await sleep(delay);
  if (!container) return null;
  sfx('card');
  // Cards arrive with their back visible, then turn over in place.
  // The dealer's hole card remains face-down until the reveal phase.
  const flipOnDeal = !hidden && cardFlipIsEnabled();
  const el = makeCardEl(card, hidden || flipOnDeal);
  el.classList.add('bj-deal-fly');
  container.appendChild(el);
  let resolveFlip;
  el._bjFlipPromise = new Promise(resolve => { resolveFlip = resolve; });
  const duration = gameSpeed === 'slow' ? 720 : 480;
  setTimeout(function () {
    if (!el.isConnected) { resolveFlip(); return; }
    el.classList.remove('bj-deal-fly');
    el.classList.add('bj-dealt');
    el.style.animation = 'none';
    el.style.transform = 'none';
    if (flipOnDeal) {
      sfx('flip');
      flipCardToFace(el).then(resolveFlip, resolveFlip);
    } else { resolveFlip(); }
  }, duration + 40);
  return el;
}

function waitForCardFlip(cardEl) {
  return cardEl && cardEl._bjFlipPromise ? cardEl._bjFlipPromise : Promise.resolve();
}

async function waitForPlayerCardFlips(container) {
  if (!container) return;
  const cards = Array.from(container.querySelectorAll('.bj-playing-card'));
  await Promise.all(cards.map(waitForCardFlip));
}

function flipCardToFace(cardEl) {
  return new Promise(resolve => {
    if (!cardEl || !cardEl.classList.contains('is-face-down')) { resolve(); return; }
    const inner = cardEl.querySelector('.bj-card-inner');
    if (!inner) { cardEl.classList.remove('is-face-down'); resolve(); return; }
    let settled = false;
    function finish() {
      if (settled) return;
      settled = true;
      inner.removeEventListener('transitionend', onEnd);
      cardEl.classList.remove('is-flipping');
      resolve();
    }
    function onEnd(event) {
      if (event.target === inner && event.propertyName === 'transform') finish();
    }
    cardEl.classList.add('is-flipping');
    inner.addEventListener('transitionend', onEnd);
    void inner.offsetWidth;
    cardEl.classList.remove('is-face-down');
    setTimeout(finish, 780);
  });
}

async function revealHiddenCard(container, card) {
  const hiddenEl = container && container.querySelector('.playing-card.is-face-down');
  if (!hiddenEl) return;
  sfx('flip');
  await flipCardToFace(hiddenEl);
}
// ==================== UI UPDATE ====================
function updateUI() {
  document.getElementById('bj-balance-display').innerHTML = fmtMoney(balance);
  document.getElementById('bj-topbar-balance').innerHTML = fmtMoney(balance);
  document.getElementById('bj-deck-indicator').textContent = `Карты в колоде: ${deck.length}`;
  saveBalance();
}

function setResult(html) { document.getElementById('bj-result-msg').innerHTML = html; }
function setActions(html) { document.getElementById('bj-action-row').innerHTML = html; }

// ==================== SPLIT UI ====================

// Rebuild the split hands container for N hands, re-render already-held cards without animation
function rebuildSplitUI() {
  const container = document.getElementById('bj-player-hands-container');
  container.dataset.hands = String(playerHands.length);
  container.dataset.idle = gameInProgress ? '0' : '1';
  let html = '<div class="split-container">';
  for (let i = 0; i < playerHands.length; i++) {
    const active = gameInProgress && i === currentHandIndex;
    const done = playerHands[i].done;
    const betLabel = playerHands[i].bet > 0 ? fmtMoney(playerHands[i].bet) : '—';
    html += `
      <div class="split-hand${active ? ' active-hand' : ''}${done ? ' done-hand' : ''}" id="bj-split-hand-${i}">
        ${!gameInProgress ? `<button type="button" class="split-hand-remove" aria-label="Убрать руку ${i + 1}" title="Убрать руку" onclick="RCG['blackjack'].removeHand(${i})">×</button>` : ''}
        <div class="split-hand-label">Рука ${i + 1}</div>
        <div class="split-hand-bet" id="bj-hand-bet-${i}">${betLabel}</div>
        <div class="cards-row" id="bj-hand-cards-${i}">${!gameInProgress ? '<span class="bj-ghost-card" aria-hidden="true">♠</span><span class="bj-ghost-card" aria-hidden="true">♦</span>' : ''}</div>
        <div class="score-display" id="bj-hand-score-${i}"></div>
        <div class="bj-hand-actions" id="bj-hand-actions-${i}" aria-label="Действия руки ${i + 1}"></div>
        <div id="bj-hand-result-${i}" class="split-hand-result"></div>
      </div>`;
  }
  html += '</div>';
  container.innerHTML = html;

  // Re-render existing cards without deal animation
  for (let i = 0; i < playerHands.length; i++) {
    const cardRow = document.getElementById('bj-hand-cards-' + i);
    playerHands[i].cards.forEach(card => {
      const el = makeCardEl(card, false);
      el.style.animation = 'none'; // no animation for pre-existing cards
      cardRow.appendChild(el);
    });
  }
  updateSplitScores();
  updateHandControls();
}

function markSplitHandDone(idx, msg) {
  const el = document.getElementById('bj-hand-result-' + idx);
  if (el) el.textContent = msg;
  const hand = document.getElementById('bj-split-hand-' + idx);
  if (hand) { hand.classList.remove('active-hand'); hand.classList.add('done-hand'); }
}

function updateSplitScores() {
  if (isSplit) {
    for (let i = 0; i < playerHands.length; i++) {
      const total = handTotal(playerHands[i].cards);
      const el = document.getElementById('bj-hand-score-' + i);
      if (el) {
        el.textContent = playerHands[i].cards.length ? total : '';
        el.className = 'score-display' + (total > 21 ? ' bust' : total === 21 ? ' blackjack-score' : '');
      }
    }
  } else {
    const total = handTotal(playerHands[0].cards);
    const el = document.getElementById('bj-player-score');
    if (el) {
      el.textContent = total;
      el.className = 'score-display' + (total > 21 ? ' bust' : total === 21 ? ' blackjack-score' : '');
    }
  }
}

// ==================== GAME LOGIC ====================
function handCardsContainer(i) {
  return isSplit
    ? document.getElementById('bj-hand-cards-' + i)
    : document.getElementById('bj-player-cards');
}

async function startGame() { if (!RC.inPlay()) { return; }
  const bet = Math.max(0, parseInt(document.getElementById('bj-betInput').value) || 0);
  const ubet = Math.max(0, parseInt(document.getElementById('bj-ultimateInput').value) || 0);
  const handCount = Math.max(1, Math.min(MAX_PLANNED_HANDS, plannedHands));

  if (bet < 10) { showToast('Минимальная ставка: ' + (window.RC_FMT ? window.RC_FMT(10) : '10' + (window.RC_CUR || ''))); return; }
  // Ultimate Bonus is a separate stake on every selected hand.
  if (bet * handCount + ubet * handCount > balance) { showToast('Недостаточно средств'); return; }
  if (gameInProgress) return;
  if (roundClearTimer) { clearTimeout(roundClearTimer); roundClearTimer = null; }

  if (deck.length < NUM_DECKS * 52 * 0.25) {
    deck = newDeck();
    showToast(`Колода перемешана (${NUM_DECKS} колоды)`);
    sfx('shuffle');
  }

  gameInProgress = true;
  isSplit = handCount > 1;
  isAceSplit = false;
  originalPreSplitCards = [];
  roundBet = bet * handCount;
  roundUltimateBet = ubet;
  roundHandCount = handCount;
  roundOpened = false;
  balance -= roundBet + roundUltimateBet * handCount;
  updateUI();
  sfx('chip');

  if (ubet > 0) recordTx('Блэкджек — Ultimate Bonus ставка' + (handCount > 1 ? ' (' + handCount + ' руки)' : ''), -ubet * handCount);
  recordTx('Блэкджек — ставка' + (handCount > 1 ? ' (' + handCount + ' руки)' : ''), -roundBet);

  // Reset board
  dealerHand = [];
  playerHands = [];
  splitCounts = Object.create(null);
  for (let i = 0; i < handCount; i++) {
    splitCounts[i] = 0;
    playerHands.push({ cards: [], bet, doubled: false, done: false, natural: false, splitGroupId: i, splitDepth: 0 });
  }
  currentHandIndex = 0;
  syncPending();
  updateHandControls();

  document.getElementById('bj-dealer-cards').innerHTML = '';
  document.getElementById('bj-dealer-score').textContent = '';

  const playerContainer = document.getElementById('bj-player-hands-container');
  playerContainer.dataset.hands = String(handCount);
  if (isSplit) {
    rebuildSplitUI();
  } else {
    playerContainer.innerHTML = '<div class="cards-row" id="bj-player-cards"></div><div class="score-display" id="bj-player-score"></div><div class="bj-hand-actions" id="bj-single-hand-actions" aria-label="Действия руки 1"></div>';
  }

  setResult('<span class="result-text">Раздача...</span>');
  setActions('');

  const dCards = document.getElementById('bj-dealer-cards');

  roundOpened = true; syncPending();   // from the first card on, a reload no longer refunds

  // One card to every hand (round-robin style, so all hands grow together)
  for (let i = 0; i < handCount; i++) {
    const c = drawCard(); playerHands[i].cards.push(c);
    await renderCardAnimated(c, handCardsContainer(i));
    await sleep(t(160));
  }

  // Dealer up card
  const upCard = drawCard(); dealerHand.push(upCard);
  await renderCardAnimated(upCard, dCards);
  await sleep(t(180));

  // Second card to every hand
  for (let i = 0; i < handCount; i++) {
    const c = drawCard(); playerHands[i].cards.push(c);
    await renderCardAnimated(c, handCardsContainer(i));
    await sleep(t(160));
  }

  // Dealer hole card
  const hiddenCard = drawCard(); dealerHand.push(hiddenCard);
  await renderCardAnimated(hiddenCard, dCards, true);
  await sleep(t(280));
  await waitForPlayerCardFlips(playerContainer);

  updateSplitScores();
  // Every original hand has its own Ultimate Bonus. Store the original two
  // cards before any split changes the hand, and never count split children twice.
  for (let i = 0; i < playerHands.length; i++) {
    playerHands[i].ultimateCards = [...playerHands[i].cards];
  }
  if (playerHands[0]) originalPreSplitCards = [...playerHands[0].cards];

  if (isSplit) {
    for (let i = 0; i < handCount; i++) {
      const h = playerHands[i];
      if (handTotal(h.cards) === 21) {
        h.natural = true;
        h.done = true;
        markSplitHandDone(i, 'Blackjack!');
      }
    }
  }

  // Dealer peeks for a natural blackjack before the player acts. If the up
  // card is an Ace (or a ten) and the hole card completes 21, the round is
  // over immediately; a player natural can only push.
  const dealerNatural = dealerHasNatural(dealerHand);
  if (dealerNatural) {
    showToast('У дилера блэкджек');
    await revealDealer(dCards);
    if (isSplit) await finishSplitGame();
    else await finishGame();
    return;
  }

  if (isSplit) {
    await beginSplitPlay();
    return;
  }

  const pTotal = handTotal(playerHands[0].cards);
  if (pTotal === 21) {
    await revealDealer(dCards);
    await dealerPlay(dCards);
    await finishGame();
    return;
  }

  showPlayerActions();
}

// Start playing the first hand that is still open (after a multi-hand deal).
async function beginSplitPlay() {
  let idx = -1;
  for (let i = 0; i < playerHands.length; i++) {
    if (!playerHands[i].done) { idx = i; break; }
  }
  if (idx === -1) { await finishSplitGame(); return; }

  currentHandIndex = idx;
  playerHands.forEach(function (h, i) {
    const el = document.getElementById('bj-split-hand-' + i);
    if (!el) return;
    el.classList.toggle('active-hand', i === currentHandIndex && !h.done);
    el.classList.toggle('done-hand', h.done);
  });
  updateSplitScores();

  const total = handTotal(playerHands[idx].cards);
  if (total > 21) {
    playerHands[idx].done = true;
    markSplitHandDone(idx, 'Перебор');
    await advanceSplitHand();
    return;
  }
  if (total === 21) {
    playerHands[idx].done = true;
    markSplitHandDone(idx, '21');
    await advanceSplitHand();
    return;
  }

  setResult(`<span class="result-text" style="color:var(--text-2);font-size:.9rem;">Играет Рука ${idx + 1}</span>`);
  showPlayerActions();
}


function updateScores(dealerRevealed) {
  updateSplitScores();
  if (dealerRevealed) {
    const dTotal = handTotal(dealerHand);
    const dScoreEl = document.getElementById('bj-dealer-score');
    if (dScoreEl) {
      dScoreEl.textContent = dTotal;
      dScoreEl.className = 'score-display' + (dTotal > 21 ? ' bust' : '');
    }
  } else {
    const dScoreEl = document.getElementById('bj-dealer-score');
    if (dScoreEl && dealerHand[0]) {
      dScoreEl.textContent = cardVal(dealerHand[0].rank);
      dScoreEl.className = 'score-display';
    }
  }
}

// Split is available for any eligible active hand, including multi-hand rounds.
function canSplit() {
  if (playerHands.length >= MAX_HANDS) return false;
  const h = playerHands[currentHandIndex];
  if (!h || h.done || h.aceSplit) return false;
  const groupId = Number.isInteger(h.splitGroupId) ? h.splitGroupId : currentHandIndex;
  if ((splitCounts[groupId] || 0) >= MAX_SPLITS_PER_GROUP) return false;
  return h.cards.length === 2 &&
    cardVal(h.cards[0].rank) === cardVal(h.cards[1].rank) &&
    balance >= h.bet;
}

function canDouble() {
  const h = playerHands[currentHandIndex];
  // After a split, hand starts with 1 card — doubling should still be available
  const maxCards = isSplit ? 2 : 2;
  return !h.doubled && h.cards.length <= maxCards && balance >= h.bet;
}

function handActionIcon(action) {
  if (action === 'hit') return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v16M4 12h16"/></svg>';
  if (action === 'stand') return '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="5" width="14" height="14" rx="2"/></svg>';
  if (action === 'double') return '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="7" y="7" width="10" height="10" rx="1.5"/><path d="M4 15V5.5A1.5 1.5 0 0 1 5.5 4H15"/></svg>';
  return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 5l14 14M5 19L19 5"/></svg>';
}

function renderHandActionControls() {
  const row = document.getElementById('bj-action-row');
  if (!row || !gameInProgress || !playerHands.length) return;
  const index = currentHandIndex;
  const hand = playerHands[index];
  if (!hand) return;
  const active = !hand.done && !handActionBusy;
  const canStand = active && hand.cards.length >= 2;
  const canHit = active;
  const canDoubleNow = active && canDouble();
  const canSplitNow = active && canSplit();
  const button = function (action, label, enabled, className) {
    return '<button type="button" class="' + className + ' bj-action bj-action-' + action + '"' +
      (enabled ? '' : ' disabled') +
      ' aria-label="' + label + '" title="' + label + '"' +
      ' onclick="RCG[\'blackjack\'].actOnHand(' + index + ',\'' + action + '\')">' +
      handActionIcon(action) + '<span>' + label + '</span></button>';
  };
  row.innerHTML =
    button('stand', 'Стоп', canStand, 'btn-secondary btn-stand') +
    button('hit', 'Взять', canHit, 'btn-primary btn-hit') +
    button('double', 'Удвоить', canDoubleNow, 'btn-double') +
    button('split', 'Сплит', canSplitNow, 'btn-split');
  row.dataset.activeHand = String(index);
}

async function actOnHand(index, action) {
  if (!RC.inPlay() || !gameInProgress || handActionBusy) return false;
  if (index !== currentHandIndex) return false;
  const hand = playerHands[index];
  if (!hand || hand.done) return false;
  if (action === 'stand' && hand.cards.length < 2) return false;
  if (action === 'double' && !canDouble()) return false;
  if (action === 'split' && !canSplit()) return false;
  if (['stand', 'hit', 'double', 'split'].indexOf(action) === -1) return false;

  handActionBusy = true;
  renderHandActionControls();
  try {
    if (action === 'stand') await stand();
    else if (action === 'hit') await hit();
    else if (action === 'double') await doubleDown();
    else await doSplit();
    return true;
  } finally {
    handActionBusy = false;
    renderHandActionControls();
  }
}

function showPlayerActions() {
  renderHandActionControls();
  setResult('');
}

async function hit() { if (!RC.inPlay()) { return; }
  if (!gameInProgress) return;
  setActions('');   // block double-clicks while the card is being dealt
  const hand = playerHands[currentHandIndex];
  const card = drawCard();
  hand.cards.push(card);
  updateUI();

  const container = isSplit
    ? document.getElementById('bj-hand-cards-' + currentHandIndex)
    : document.getElementById('bj-player-cards');

  const dealtCard = await renderCardAnimated(card, container);
  await waitForCardFlip(dealtCard);
  await sleep(t(150));

  const total = handTotal(hand.cards);
  updateSplitScores();

  if (total >= 21) {
    if (total > 21) sfx('bust');
    if (total > 21 && isSplit) markSplitHandDone(currentHandIndex, 'Перебор');
    if (total > 21 && !isSplit) setResult('<span class="result-text result-loss">Перебор!</span>');
    setActions('');
    hand.done = true;
    await advanceHand();
  } else {
    showPlayerActions();
  }
}

async function stand() { if (!RC.inPlay()) { return; }
  if (!gameInProgress) return;
  const activeHand = playerHands[currentHandIndex];
  if (!activeHand || activeHand.cards.length < 2) return;
  activeHand.done = true;
  setActions('');
  await advanceHand();
}

async function doubleDown() { if (!RC.inPlay()) { return; }
  if (!gameInProgress) return;
  const hand = playerHands[currentHandIndex];
  if (balance < hand.bet) { showToast('Недостаточно средств для удвоения'); return; }
  balance -= hand.bet;
  recordTx('Блэкджек — удвоение', -hand.bet);   // the extra stake belongs in the history too
  sfx('double');
  hand.bet *= 2;
  hand.doubled = true;
  syncPending();
  setActions('');
  updateUI();

  if (isSplit) {
    const betEl = document.getElementById('bj-hand-bet-' + currentHandIndex);
    if (betEl) betEl.innerHTML = fmtMoney(hand.bet);
  }

  const card = drawCard();
  hand.cards.push(card);

  const container = isSplit
    ? document.getElementById('bj-hand-cards-' + currentHandIndex)
    : document.getElementById('bj-player-cards');

  const dealtCard = await renderCardAnimated(card, container);
  await waitForCardFlip(dealtCard);
  await sleep(t(200));
  updateSplitScores();

  const total = handTotal(hand.cards);
  if (total > 21 && !isSplit) {
    setResult('<span class="result-text result-loss">Перебор!</span>');
  }

  // Doubling draws exactly one card and always ends this hand's turn.
  hand.done = true;
  if (isSplit) {
    const label = total > 21 ? 'Перебор' : (total === 21 ? '21' : 'Удвоено');
    markSplitHandDone(currentHandIndex, label);
  }
  await advanceHand();
  return;
}

// ==================== SPLIT ====================
async function doSplit() { if (!RC.inPlay()) { return; }
  if (!gameInProgress || !canSplit()) return;
  setActions('');

  const hand = playerHands[currentHandIndex];
  const splitCard = hand.cards[1];
  const splitAces = hand.cards[0].rank === 'A';
  const splitGroupId = Number.isInteger(hand.splitGroupId) ? hand.splitGroupId : currentHandIndex;
  const groupSplitCount = splitCounts[splitGroupId] || 0;
  if (groupSplitCount >= MAX_SPLITS_PER_GROUP) {
    showToast('Для этой исходной руки использованы все 4 сплита');
    showPlayerActions();
    return;
  }

  // Split children inherit no separate Ultimate Bonus; only original hands pay.
  isSplit = true;
  splitCounts[splitGroupId] = groupSplitCount + 1;
  hand.splitGroupId = splitGroupId;
  hand.splitDepth = (hand.splitDepth || 0) + 1;
  hand.aceSplit = splitAces;

  // A split creates exactly one additional main-hand wager. The round's
  // Ultimate Bonus was already deducted once in startGame() and is not touched.
  balance -= hand.bet;
  sfx('split');
  recordTx('Блэкджек — сплит доп. ставка', -hand.bet);
  stats.splits = (stats.splits || 0) + 1;
  updateUI();

  hand.cards = [hand.cards[0]];
  const newHand = { cards: [splitCard], bet: hand.bet, doubled: false, done: false, natural: false, aceSplit: splitAces, splitGroupId: splitGroupId, splitDepth: hand.splitDepth };
  playerHands.splice(currentHandIndex + 1, 0, newHand);
  syncPending();
  rebuildSplitUI();
  // Both split hands receive their replacement card automatically before the player's turn.
  updateSplitScores();
  updateUI();

  if (splitAces) {
    // Split aces are a special case: one mandatory card is dealt to each
    // ace, after which the player may still take/continue the hand unless it
    // completes to 21 (or the hand is otherwise finished).
    const aceCardA = drawCard();
    const aceCardB = drawCard();
    hand.cards.push(aceCardA);
    newHand.cards.push(aceCardB);
    const aceElA = await renderCardAnimated(aceCardA, document.getElementById('bj-hand-cards-' + currentHandIndex));
    const aceElB = await renderCardAnimated(aceCardB, document.getElementById('bj-hand-cards-' + (currentHandIndex + 1)), false, t(120));
    await Promise.all([waitForCardFlip(aceElA), waitForCardFlip(aceElB)]);
    updateSplitScores();

    const splitAceTotal = handTotal(hand.cards);
    if (splitAceTotal > 21) {
      hand.done = true;
      markSplitHandDone(currentHandIndex, 'Перебор');
      await advanceSplitHand();
      return;
    }
    if (splitAceTotal === 21) {
      hand.done = true;
      markSplitHandDone(currentHandIndex, '21');
      await advanceSplitHand();
      return;
    }

    setResult('');
    showPlayerActions();
    return;
  }

  // Standard split: deal one replacement card to each new hand automatically.
  const firstReplacement = drawCard();
  const secondReplacement = drawCard();
  hand.cards.push(firstReplacement);
  newHand.cards.push(secondReplacement);
  const firstEl = await renderCardAnimated(firstReplacement, document.getElementById('bj-hand-cards-' + currentHandIndex));
  await waitForCardFlip(firstEl);
  const secondEl = await renderCardAnimated(secondReplacement, document.getElementById('bj-hand-cards-' + (currentHandIndex + 1)), false, t(120));
  await waitForCardFlip(secondEl);
  updateSplitScores();

  const total = handTotal(hand.cards);
  if (total >= 21) {
    hand.done = true;
    markSplitHandDone(currentHandIndex, total > 21 ? 'Перебор' : '21');
    await advanceSplitHand();
    return;
  }
  setResult('');
  showPlayerActions();
}

// Advance to next open split hand strictly in table order; completed hands cannot be revisited.
async function advanceSplitHand() {
  const curEl = document.getElementById('bj-split-hand-' + currentHandIndex);
  if (curEl) { curEl.classList.remove('active-hand'); curEl.classList.add('done-hand'); }

  let next = -1;
  for (let i = currentHandIndex + 1; i < playerHands.length; i++) {
    if (!playerHands[i].done) { next = i; break; }
  }

  if (next === -1) {
    await finishSplitGame();
    return;
  }

  currentHandIndex = next;
  const nextEl = document.getElementById('bj-split-hand-' + currentHandIndex);
  if (nextEl) { nextEl.classList.remove('done-hand'); nextEl.classList.add('active-hand'); }

  const hand = playerHands[currentHandIndex];
  updateSplitScores();

  const total = handTotal(hand.cards);
  if (total > 21) {
    markSplitHandDone(currentHandIndex, 'Перебор');
    hand.done = true;
    await advanceSplitHand();
    return;
  }
  if (total === 21) {
    markSplitHandDone(currentHandIndex, '21');
    hand.done = true;
    await advanceSplitHand();
    return;
  }

  setResult(`<span class="result-text" style="color:var(--text-2);font-size:0.9rem;">Играет Рука ${currentHandIndex + 1}</span>`);
  showPlayerActions();
}

// Central advanceHand — routes to split or single
async function advanceHand() {
  if (isSplit) {
    await advanceSplitHand();
  } else {
    const dContainer = document.getElementById('bj-dealer-cards');
    const playerBusted = handTotal(playerHands[0].cards) > 21;
    await revealDealer(dContainer);
    if (!playerBusted) await dealerPlay(dContainer);
    await finishGame();
  }
}

async function finishSplitGame() {
  const dContainer = document.getElementById('bj-dealer-cards');
  await revealDealer(dContainer);
  const allBusted = playerHands.every(h => handTotal(h.cards) > 21);
  if (!allBusted) await dealerPlay(dContainer);

  const dTotal = handTotal(dealerHand);
  const dBust = dTotal > 21;
  const dealerBJ = dealerHand.length === 2 && dTotal === 21;   // beats any 21 made after a split
  let totalPnl = 0, wins = 0, losses = 0, pushes = 0;

  for (let i = 0; i < playerHands.length; i++) {
    const h = playerHands[i];
    const pTotal = handTotal(h.cards);
    const pBust = pTotal > 21;
    const pNatural = !!h.natural && h.cards.length === 2 && pTotal === 21;
    let pnl = 0, label = '';

    if (pBust) {
      label = 'Перебор'; pnl = -h.bet; losses++;
    } else if (pNatural && dealerBJ) {
      balance += h.bet;
      recordTx(`Блэкджек — рука ${i+1} ничья (блэкджек дилера)`, h.bet);
      pnl = 0; label = 'Ничья'; pushes++;
    } else if (pNatural) {
      const win = Math.floor(h.bet * 1.5);
      balance += h.bet + win;
      recordTx(`Блэкджек — рука ${i+1} blackjack`, h.bet + win);
      pnl = win; label = 'Blackjack!'; wins++;
    } else if (dBust || pTotal > dTotal) {
      const win = h.bet;
      balance += h.bet + win;
      recordTx(`Блэкджек — рука ${i+1} победа`, h.bet + win);
      pnl = win; label = 'Победа!'; wins++;
    } else if (pTotal === dTotal && !dealerBJ) {
      balance += h.bet;
      recordTx(`Блэкджек — рука ${i+1} ничья`, h.bet);
      pnl = 0; label = 'Ничья'; pushes++;
    } else {
      pnl = -h.bet; label = 'Проигрыш'; losses++;
    }
    totalPnl += pnl;
    markSplitHandDone(i, label);
  }

  updateUI();
  updateScores(true);

  // Ultimate Bonus is evaluated once per original hand, before any split.
  // Split children share that original hand's side bet and never add another stake.
  if (roundUltimateBet > 0) {
    const seenGroups = new Set();
    let ultimatePayout = 0;
    playerHands.forEach(function (h) {
      const cards = Array.isArray(h.ultimateCards) ? h.ultimateCards : null;
      if (!cards || cards.length < 2) return;
      const groupId = Number.isInteger(h.splitGroupId) ? h.splitGroupId : 0;
      if (seenGroups.has(groupId)) return;
      seenGroups.add(groupId);
      const payout = calcUltimateBonus(cards, dealerHand, roundUltimateBet);
      totalPnl -= roundUltimateBet;
      if (payout > 0) {
        balance += payout;
        totalPnl += payout;
        ultimatePayout += payout;
        recordTx('Блэкджек — Ultimate Bonus выплата', payout);
      }
    });
    if (ultimatePayout > 0) {
      showToast(`♦ Ultimate Bonus: +${fmtMoney(ultimatePayout - roundUltimateBet * seenGroups.size)}`);
      updateUI();
    }
  }

  const pnlStr = totalPnl >= 0 ? `+${fmtMoney(totalPnl)}` : fmtMoney(totalPnl);
  const cls = totalPnl > 0 ? 'result-win' : totalPnl < 0 ? 'result-loss' : 'result-push';
  sfx(totalPnl > 0 ? 'win' : totalPnl < 0 ? 'lose' : 'push');
  setResult(`<div><div class="result-text ${cls}">Раунд завершён</div><div style="font-size:0.95rem;margin-top:4px;color:${totalPnl>=0?'var(--green-win)':'var(--red)'}">${pnlStr}</div></div>`);
  if (totalPnl !== 0 && window.RCShowResult) window.RCShowResult('BLACKJACK', totalPnl, `${wins} побед · ${losses} проигрышей · ${pushes} ничьих`, totalPnl > 0 ? 'win' : 'loss');

  recordGame({ type: 'split', wins, losses, pushes, pnl: totalPnl });
  endRound();
}

async function revealDealer(dContainer) {
  await revealHiddenCard(dContainer, dealerHand[1]);
  await sleep(t(200));
  updateScores(true);
}

async function dealerPlay(dContainer) {
  while (handTotal(dealerHand) < 17) {
    // Deal the next card only after the previous face is visible and its
    // total has been painted on the table.
    await sleep(t(400));
    const card = drawCard();
    dealerHand.push(card);
    const dealtCard = await renderCardAnimated(card, dContainer);
    await waitForCardFlip(dealtCard);
    updateScores(true);
    await sleep(t(420));
  }
}

async function finishGame() {
  const pTotal = handTotal(playerHands[0].cards);
  const dTotal = handTotal(dealerHand);
  const bet = playerHands[0].bet;
  const ubet = roundUltimateBet;
  const pBust = pTotal > 21;
  const dBust = dTotal > 21;
  const isBlackjack = playerHands[0].cards.length === 2 && pTotal === 21;

  const dealerBJ = dealerHand.length === 2 && dTotal === 21;
  if (dealerBJ && !isBlackjack) showToast('У дилера блэкджек');
  let pnl = 0, resultLabel = '', resultCls = '';

  if (pBust) {
    resultLabel = 'Перебор!'; resultCls = 'result-loss'; pnl = -bet;
  } else if (dBust || pTotal > dTotal || (isBlackjack && !dealerBJ && pTotal === dTotal)) {
    const winMult = isBlackjack ? 1.5 : 1;
    const win = Math.floor(bet * winMult);
    balance += bet + win;
    recordTx('Блэкджек — ' + (isBlackjack ? 'BLACKJACK!' : 'победа'), bet + win);
    pnl = win;
    resultLabel = isBlackjack ? 'Blackjack! 3:2' : 'Победа!';
    resultCls = 'result-win';
  } else if (pTotal === dTotal && !(dealerBJ && !isBlackjack)) {
    balance += bet;
    recordTx('Блэкджек — ничья', bet);
    pnl = 0; resultLabel = 'Ничья — возврат'; resultCls = 'result-push';
  } else {
    pnl = -bet; resultLabel = 'Проигрыш'; resultCls = 'result-loss';
  }

  let bonusPnl = 0;
  if (ubet > 0) {
    const originalCards = Array.isArray(playerHands[0].ultimateCards) ? playerHands[0].ultimateCards : playerHands[0].cards;
    bonusPnl = calcUltimateBonus(originalCards, dealerHand, ubet);
    if (bonusPnl > 0) {
      balance += bonusPnl;
      recordTx('Блэкджек — Ultimate Bonus выплата', bonusPnl);
    }
  }

  const totalPnl = pnl + (ubet > 0 ? bonusPnl - ubet : 0);   // lost side bet counts too
  updateUI();

  const pnlStr = totalPnl >= 0 ? `+${fmtMoney(totalPnl)}` : fmtMoney(totalPnl);
  const bonusLine = bonusPnl > 0 ? `<div style="font-size:0.8rem;color:var(--gold);margin-top:5px;">♦ Ultimate: +${fmtMoney(bonusPnl - ubet)}</div>` : '';
  setResult(`<div><div class="result-text ${resultCls}">${resultLabel}</div><div style="font-size:0.95rem;margin-top:4px;color:${totalPnl>=0?'var(--green-win)':'var(--red)'}">${pnlStr}</div>${bonusLine}</div>`);
  if (totalPnl !== 0 && window.RCShowResult) window.RCShowResult('BLACKJACK', totalPnl, resultLabel, totalPnl > 0 ? 'win' : 'loss');

  const outcome = pnl < 0 ? 'loss' : (pnl === 0 ? 'push' : (isBlackjack ? 'blackjack' : 'win'));
  if (outcome === 'blackjack') sfx('blackjack');
  else if (outcome === 'win') sfx('win');
  else if (outcome === 'push') sfx('push');
  else if (pBust) sfx('bust');
  else sfx('lose');
  recordGame({ type: 'single', outcome, bet, pnl: totalPnl });
  endRound();
}

function syncPending() {
  var amt = 0;
  if (gameInProgress) {
    playerHands.forEach(function (h) { amt += h.bet; });
    amt += roundUltimateBet * (roundHandCount || (roundUltimateBet > 0 ? 1 : 0));
  }
  RCWallet.setPending('blackjack', amt, roundOpened, balance);
}

function endRound() {
  lastBet = roundBet;
  lastUltimateBet = roundUltimateBet;
  gameInProgress = false;
  syncPending();
  updateHandControls();
  setActions(`<button class="btn-primary" onclick="RCG['blackjack'].startGame()">Играть снова</button>`);
  // No automatic clearing: the table stays until the player uses the broom.
  if (roundClearTimer) { clearTimeout(roundClearTimer); roundClearTimer = null; }
}

// ==================== ULTIMATE BONUS ====================
function calcUltimateBonus(playerCards, dealerCards, ubet) {
  const kspades = playerCards.filter(c => c.rank === 'K' && c.suit === '♠');
  if (kspades.length >= 2) {
    const dTotal = handTotal(dealerCards);
    if (dealerCards.length === 2 && dTotal === 21) return ubet * 1000;
    return ubet * 100;
  }
  const pd7 = playerCards.filter(c => c.rank === '7' && c.suit === '♦');
  const dd7 = dealerCards.filter(c => c.rank === '7' && c.suit === '♦');
  if (pd7.length >= 2 && dd7.length >= 1) return ubet * 1000;
  const sevens = playerCards.filter(c => c.rank === '7');
  if (sevens.length >= 3) {
    const ss = new Set(sevens.map(c => c.suit));
    if (ss.has('♠') && ss.has('♣') && ss.has('♦')) return ubet * 50;
  }
  const kings = playerCards.filter(c => c.rank === 'K');
  if (kings.length >= 2 && new Set(kings.map(c => c.suit)).size === 1) return ubet * 30;
  for (const r of ['Q', 'J']) {
    const cs = playerCards.filter(c => c.rank === r);
    if (cs.length >= 2 && new Set(cs.map(c => c.suit)).size === 1) return ubet * 25;
  }
  return 0;
}

// ==================== STATS ====================
function loadStats() {
  try {
    const raw = localStorage.getItem(STATS_KEY);
    if (raw) return JSON.parse(raw);
  } catch(e) {}
  return { games: 0, wins: 0, losses: 0, pushes: 0, blackjacks: 0, splits: 0, pnl: 0, totalWon: 0, totalLost: 0, rounds: [] };
}

function saveStats() { RC.markDirty(); RCWallet.rawSet(STATS_KEY, JSON.stringify(stats)); }

function recordGame(info) {
  stats.games++;
  stats.pnl += info.pnl;
  if (!stats.totalWon) stats.totalWon = 0;
  if (!stats.totalLost) stats.totalLost = 0;
  if (info.pnl > 0) stats.totalWon += info.pnl;
  if (info.pnl < 0) stats.totalLost += Math.abs(info.pnl);
  let outcome = '';
  if (info.type === 'single') {
    outcome = info.outcome;
    if (outcome === 'win' || outcome === 'blackjack') stats.wins++;
    else if (outcome === 'loss') stats.losses++;
    else stats.pushes++;
    if (outcome === 'blackjack') stats.blackjacks++;
  } else {
    stats.wins += info.wins;
    stats.losses += info.losses;
    stats.pushes += info.pushes;
    outcome = 'split';
  }

  const pillMap = { win:'pill-win', loss:'pill-loss', push:'pill-push', blackjack:'pill-bj', split:'pill-push' };
  const labelMap = { win:'Победа', loss:'Проигрыш', push:'Ничья', blackjack:'Blackjack', split:'Сплит' };

  stats.rounds.unshift({
    n: stats.games, bet: info.bet || roundBet, outcome, pnl: info.pnl,
    pill: pillMap[outcome] || 'pill-push',
    label: labelMap[outcome] || outcome,
    dealer: handTotal(dealerHand),
    player: isSplit ? '—' : handTotal(playerHands[0]?.cards || []),
  });
  if (stats.rounds.length > 100) stats.rounds = stats.rounds.slice(0, 100);
  saveStats();
}

function renderStats() {
  document.getElementById('bj-s-games').textContent = stats.games;
  document.getElementById('bj-s-wins').textContent = stats.wins;
  document.getElementById('bj-s-losses').textContent = stats.losses;
  document.getElementById('bj-s-pushes').textContent = stats.pushes;
  document.getElementById('bj-s-blackjacks').textContent = stats.blackjacks;
  document.getElementById('bj-s-splits').textContent = stats.splits || 0;

  const pnlEl = document.getElementById('bj-s-pnl');
  pnlEl.innerHTML = (stats.pnl >= 0 ? '+' : '') + fmtMoney(stats.pnl);
  pnlEl.style.color = stats.pnl >= 0 ? 'var(--green-win)' : 'var(--red)';

  const total = stats.wins + stats.losses + stats.pushes;
  document.getElementById('bj-s-winrate').textContent = total > 0 ? Math.round(stats.wins / total * 100) + '%' : '0%';

  const wonEl = document.getElementById('bj-s-totalwon');
  wonEl.innerHTML = fmtMoney(stats.totalWon || 0);
  const lostEl = document.getElementById('bj-s-totallost');
  lostEl.innerHTML = fmtMoney(stats.totalLost || 0);

  const wPct = total > 0 ? Math.round(stats.wins / total * 100) : 0;
  const lPct = total > 0 ? Math.round(stats.losses / total * 100) : 0;
  const pPct = total > 0 ? Math.round(stats.pushes / total * 100) : 0;

  document.getElementById('bj-bar-wins').style.width = wPct + '%';
  document.getElementById('bj-bar-losses').style.width = lPct + '%';
  document.getElementById('bj-bar-push').style.width = pPct + '%';
  document.getElementById('bj-pct-wins').textContent = `Победы ${wPct}%`;
  document.getElementById('bj-pct-losses').textContent = `Поражения ${lPct}%`;
  document.getElementById('bj-pct-pushes').textContent = `Ничьи ${pPct}%`;

  const empty = document.getElementById('bj-empty-history');
  const wrap = document.getElementById('bj-history-table-wrap');
  const tbody = document.getElementById('bj-history-body');
  if (!stats.rounds.length) { empty.style.display='block'; wrap.style.display='none'; return; }
  empty.style.display='none'; wrap.style.display='block';
  tbody.innerHTML = '';
  stats.rounds.forEach(r => {
    const pnlStr = (r.pnl >= 0 ? '+' : '') + fmtMoney(r.pnl);
    const pnlColor = r.pnl > 0 ? 'var(--green-win)' : r.pnl < 0 ? 'var(--red)' : 'var(--gold)';
    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td style="opacity:0.5">#${r.n}</td>
      <td>${fmtMoney(r.bet)}</td>
      <td><span class="pill ${r.pill}">${r.label}</span></td>
      <td style="color:${pnlColor}">${pnlStr}</td>
      <td style="font-family:'Fraunces',serif;color:var(--text)">${r.player} — ${r.dealer}</td>
    `;
    tbody.appendChild(tr);
  });
}

function resetStats(){ RC.markDirty();
  RC.confirmBox('Сбросить всю статистику?').then(function(ok){ if(!ok) return;
  stats = { games:0, wins:0, losses:0, pushes:0, blackjacks:0, splits:0, pnl:0, rounds:[] };
  saveStats(); renderStats();
  showToast('Статистика сброшена');
});
}

// ==================== TOAST ====================
function showToast(msg) {
  const el = document.getElementById('bj-toast');
  el.innerHTML = msg;
  el.classList.add('show');
  setTimeout(() => el.classList.remove('show'), 2500);
}

// ==================== AUDIO ENGINE ====================
let audioCtx = null;
let musicGain = null;
let musicNodes = [];
let musicLoopTimer = null;
let sfxEnabled = false;
let musicEnabled = false;

async function getAudioCtx() {
  if (!audioCtx) {
    audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  }
  if (audioCtx.state === 'suspended') {
    await audioCtx.resume();
  }
  return audioCtx;
}

// ── CARD SOUND (embedded MP3) ──
// Decoded once and cached for instant low-latency playback on every deal
let _cardSoundBuf = null;
let _cardSoundLoading = false;

const CARD_SOUND_B64 = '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';

async function _loadCardSound() {
  if (_cardSoundBuf) return _cardSoundBuf;
  if (_cardSoundLoading) return null;
  _cardSoundLoading = true;
  try {
    const ctx = await getAudioCtx();
    // Convert base64 → ArrayBuffer
    const bin = atob(CARD_SOUND_B64);
    const arr = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
    _cardSoundBuf = await ctx.decodeAudioData(arr.buffer);
  } catch(e) { console.warn('Card sound load error:', e); }
  _cardSoundLoading = false;
  return _cardSoundBuf;
}

// Pre-load on first user interaction so first card is instant
document.addEventListener('click', () => _loadCardSound(), { once: true });

function playCardSound() {
  return;   // sound removed
  if (!sfxEnabled) return;
  getAudioCtx().then(async ctx => {
    try {
      const buf = await _loadCardSound();
      if (!buf) return;
      const src = ctx.createBufferSource();
      src.buffer = buf;
      // Pitch randomisation ±5% so repeated deals sound natural
      src.playbackRate.value = 0.92 + Math.random() * 0.16;
      const gain = ctx.createGain();
      gain.gain.value = 0.72;
      src.connect(gain);
      gain.connect(ctx.destination);
      src.start(ctx.currentTime);
    } catch(e) {}
  }).catch(() => {});
}

function playChipSound() {
  return;   // sound removed
  if (!sfxEnabled) return;
  getAudioCtx().then(ctx => {
    try {
      const t0 = ctx.currentTime;
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(1200, t0);
      osc.frequency.exponentialRampToValueAtTime(600, t0 + 0.06);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.12, t0);
      gain.gain.exponentialRampToValueAtTime(0.001, t0 + 0.08);
      osc.connect(gain); gain.connect(ctx.destination);
      osc.start(t0); osc.stop(t0 + 0.09);
    } catch(e) {}
  }).catch(() => {});
}

function playWinSound() {
  return;   // sound removed
  if (!sfxEnabled) return;
  getAudioCtx().then(ctx => {
    try {
      const notes = [523, 659, 784, 1047];
      notes.forEach((freq, i) => {
        const t0 = ctx.currentTime + i * 0.1;
        const osc = ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.value = freq;
        const gain = ctx.createGain();
        gain.gain.setValueAtTime(0.12, t0);
        gain.gain.exponentialRampToValueAtTime(0.001, t0 + 0.25);
        osc.connect(gain); gain.connect(ctx.destination);
        osc.start(t0); osc.stop(t0 + 0.26);
      });
    } catch(e) {}
  }).catch(() => {});
}

// ── BACKGROUND MUSIC (embedded MP3, loops via HTMLAudioElement) ──
let _musicAudio = null;

async function startMusic() {
  if (!musicEnabled) return;
  stopMusic();
  try {
    if (!_musicAudio) {
      // Build blob URL once so we don't re-parse 3MB every toggle
      _musicAudio = new Audio('audio/bj-music.mp3');
      _musicAudio.loop   = true;
      _musicAudio.volume = 0.28;
    }
    await _musicAudio.play();
  } catch(e) { console.warn('Music error:', e); }
}

function stopMusic() {
  if (musicLoopTimer) { clearTimeout(musicLoopTimer); musicLoopTimer = null; }
  musicNodes.forEach(n => { try { n.stop(); } catch(e) {} });
  musicNodes = [];
  if (musicGain) { try { musicGain.disconnect(); } catch(e) {} musicGain = null; }
  if (_musicAudio) {
    _musicAudio.pause();
    _musicAudio.currentTime = 0;
  }
}

function toggleSfx() {
  sfxEnabled = !sfxEnabled;
  RC.paintAudioBtn(document.getElementById('bj-sfx-btn'), sfxEnabled, 'sfx');
  if (sfxEnabled) playChipSound();
}

function toggleMusic() {
  musicEnabled = !musicEnabled;
  RC.paintAudioBtn(document.getElementById('bj-music-btn'), musicEnabled, 'music');
  if (musicEnabled) startMusic();
  else stopMusic();
}

// ==================== INIT ====================
deck = newDeck();
updateUI();
renderIdleHands();

window.addEventListener('rc:reset', function(){ stats = loadStats(); txHistory = []; });
window.RCG = window.RCG || {};
window.RCG['blackjack'] = { cardVal, handTotal, newDeck, drawCard, isRed, fmtMoney, sleep, t, setSpeed, openBalanceModal, closeBalanceModal, closeBalanceModalOnBg, renderBalanceModal, recordTx, saveBalance, openBonusModal, closeBonusModal, closeBonusModalOnBg, showTab, setQuickBet, setBetMax, addHand, removeHand, resetHands, renderIdleHands, updateHandControls, clearTable, handCardsContainer, makeCardEl, renderCardAnimated, revealHiddenCard, updateUI, setResult, setActions, rebuildSplitUI, markSplitHandDone, updateSplitScores, startGame, beginSplitPlay, updateScores, canSplit, canDouble, showPlayerActions, actOnHand, renderHandActionControls, hit, stand, doubleDown, doSplit, advanceSplitHand, advanceHand, finishSplitGame, revealDealer, dealerPlay, finishGame, endRound, calcUltimateBonus, loadStats, saveStats, recordGame, resetStats, showToast, getAudioCtx, _loadCardSound, playCardSound, playChipSound, playWinSound, startMusic, stopMusic, toggleSfx, toggleMusic };
window.RCG['blackjack'].__bal = function () { return balance; };
window.RCG['blackjack'].__bal_set = function (v) { balance = v; };
window.RCG['blackjack'].destroy = function () {
  try { if (typeof stopMusic === 'function') stopMusic(); } catch (e) {}
  try { if (musicEnabled) { musicEnabled = false; RC.paintAudioBtn(document.getElementById('bj-music-btn'), false, 'music'); } } catch (e) {}
  if (roundClearTimer) { clearTimeout(roundClearTimer); roundClearTimer = null; }
  // An unfinished round remains recoverable; a completed one never leaks old cards.
  if (!gameInProgress && (dealerHand.length || playerHands.some(h => h.cards.length))) clearFinishedRound(true);
};
})();
