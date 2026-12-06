(function () {
  'use strict';

  var ROOT = document.getElementById('screen-videopoker');
  if (!ROOT) return;

  // ==================== CONSTANTS ====================
  var SUITS = ['♠', '♥', '♦', '♣'];
  var RANKS = ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'];
  var RED = new Set(['♥', '♦']);
  var TX_KEY = 'vpTxHistory';
  var STATS_KEY = 'vpStats';
  var PENDING_KEY = 'rcPending';
  var HAND_COUNTS = [1, 3, 5, 10, 19, 21];
  var MAX_BET = 1000;

  // 9/6 Jacks or Better at the maximum 5-credit bet.
  // The per-hand stake is the total 5-credit wager, so these multipliers
  // are already the standard max-bet pay table.
  var PAYTABLE = [
    { key: 'royal',    name: 'Роял-флеш',     mult: 800, score: 9 },
    { key: 'sf',       name: 'Стрит-флеш',    mult: 50,  score: 8 },
    { key: 'four',     name: 'Каре',          mult: 25,  score: 7 },
    { key: 'full',     name: 'Фулл-хаус',     mult: 9,   score: 6 },
    { key: 'flush',    name: 'Флеш',          mult: 6,   score: 5 },
    { key: 'straight', name: 'Стрит',         mult: 4,   score: 4 },
    { key: 'three',    name: 'Сет',           mult: 3,   score: 3 },
    { key: 'twopair',  name: 'Две пары',      mult: 2,   score: 2 },
    { key: 'jacks',    name: 'Пара J+',       mult: 1,   score: 1 },
    { key: 'none',     name: 'Старшая карта', mult: 0,   score: 0 }
  ];

  var COMBO_RANK = {};
  PAYTABLE.forEach(function (p) { COMBO_RANK[p.name] = p.score; });

  function pay(key) {
    for (var i = 0; i < PAYTABLE.length; i++) {
      if (PAYTABLE[i].key === key) return PAYTABLE[i];
    }
    return PAYTABLE[PAYTABLE.length - 1];
  }

  // ==================== STATE ====================
  var casinoBalance = RC.getBalance();
  window.addEventListener('rc:balance', function (e) {
    casinoBalance = e.detail;
    try { updateUI(); } catch (err) {}
  });

  var txHistory = (function () {
    try { return JSON.parse(localStorage.getItem(TX_KEY) || '[]'); } catch (e) { return []; }
  })();
  var stats = (function () {
    try { return JSON.parse(localStorage.getItem(STATS_KEY) || '{}'); } catch (e) { return {}; }
  })();

  var handsCount = 1;
  var betPerHand = 100;
  var phase = 'idle';              // idle | deal | result
  var baseHand = [];               // shared starting five, kept for deck exclusion
  var handsState = [];
  var heldMask = [false, false, false, false, false];   // shared holds, main hand only
  var autoMask = [false, false, false, false, false];             // [{ cards[5], held[5], holdAuto[5], eval, payout }, ...]
  var totalBet = 0;
  var lastWin = 0;
  var isDrawing = false;
  var timers = [];
  var finalResultTimer = null;
  var cardEls = [];                // [hand][card] DOM references

  // ==================== HELPERS ====================
  function $(id) { return document.getElementById(id); }
  function fmt(n) { return window.RC_FMT(n); }

  function later(fn, ms) {
    var t = setTimeout(fn, ms);
    timers.push(t);
    return t;
  }
  function clearTimers() {
    for (var i = 0; i < timers.length; i++) clearTimeout(timers[i]);
    timers = [];
  }
  function reducedMotion() {
    try { return window.matchMedia('(prefers-reduced-motion: reduce)').matches; }
    catch (e) { return false; }
  }
  function isPhoneLayout() {
    try { return window.matchMedia('(max-width: 760px)').matches; }
    catch (e) { return false; }
  }
  function flipDelay(h, i) { return Math.min(600, h * 25 + i * 70); }

  function showToast(msg) {
    var t = $('vp-toast');
    if (!t) return;
    t.innerHTML = msg;
    t.classList.add('show');
    setTimeout(function () { t.classList.remove('show'); }, 2500);
  }

  // ==================== BALANCE ====================
  function openBalanceModal() {
    renderBalanceModal();
    $('vp-balanceModalOverlay').classList.add('open');
  }
  function closeBalanceModal() {
    $('vp-balanceModalOverlay').classList.remove('open');
  }
  function closeBMOnBg(e) {
    if (e.target === $('vp-balanceModalOverlay')) closeBalanceModal();
  }

  function renderBalanceModal() {
    $('vp-bmAmount').innerHTML = fmt(casinoBalance);
    var list = $('vp-bmTxList');
    if (!txHistory.length) {
      list.innerHTML = '<div class="bm-empty">Нет операций</div>';
      return;
    }
    list.innerHTML = '';
    txHistory.forEach(function (tx) {
      var row = document.createElement('div');
      row.className = 'tx-row';
      var credit = tx.amount > 0;
      var d = new Date(tx.ts);
      var time = d.toLocaleDateString(window.RC_LOCALE(), { day: '2-digit', month: '2-digit' }) + ' ' +
        d.toLocaleTimeString(window.RC_LOCALE(), { hour: '2-digit', minute: '2-digit' });
      row.innerHTML = '<div><div class="tx-info-desc">' + tx.desc + '</div>' +
        '<div class="tx-info-time">' + time + '</div></div>' +
        '<div class="tx-amount ' + (credit ? 'credit' : 'debit') + '">' +
        (credit ? '+' : '') + fmt(tx.amount) + '</div>';
      list.appendChild(row);
    });
  }

  function recordTx(desc, amount) {
    RC.markDirty();
    txHistory.unshift({ desc: desc, amount: amount, ts: Date.now() });
    if (txHistory.length > 150) txHistory = txHistory.slice(0, 150);
    RCWallet.rawSet(TX_KEY, JSON.stringify(txHistory));
  }

  function saveBalance() { RC.setBalance(casinoBalance); }

  function updateUI() {
    var top = $('vp-topBalanceDisplay');
    var inGame = $('vp-balanceInGame');
    if (top) top.innerHTML = fmt(casinoBalance);
    if (inGame) inGame.innerHTML = fmt(casinoBalance);
    saveBalance();
  }

  // ==================== DECK / EVALUATION ====================
  function createDeck(exclude) {
    var d = [];
    for (var s = 0; s < SUITS.length; s++) {
      for (var r = 0; r < RANKS.length; r++) {
        var card = RANKS[r] + SUITS[s];
        if (exclude && exclude.indexOf(card) !== -1) continue;
        d.push(card);
      }
    }
    for (var i = d.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = d[i]; d[i] = d[j]; d[j] = t;
    }
    return d;
  }

  function evaluateHand(cards) {
    var values = cards.map(function (c) { return RANKS.indexOf(c.slice(0, -1)); })
      .sort(function (a, b) { return b - a; });
    var suits = cards.map(function (c) { return c.slice(-1); });
    var counts = {};
    values.forEach(function (v) { counts[v] = (counts[v] || 0) + 1; });

    var groups = Object.keys(counts).map(Number).sort(function (a, b) {
      return counts[b] - counts[a] || b - a;
    });

    var isFlush = suits.every(function (s) { return s === suits[0]; });
    var unique = [];
    values.forEach(function (v) { if (unique.indexOf(v) === -1) unique.push(v); });
    unique.sort(function (a, b) { return b - a; });

    var straightHigh = null;
    if (unique.length === 5) {
      if (unique[0] - unique[4] === 4) straightHigh = unique[0];
      else if (unique[0] === 12 && unique[1] === 3 && unique[2] === 2 && unique[3] === 1 && unique[4] === 0) {
        straightHigh = 3; // A-2-3-4-5
      }
    }
    var isStraight = straightHigh !== null;

    if (isFlush && isStraight) return straightHigh === 12 ? pay('royal') : pay('sf');
    if (counts[groups[0]] === 4) return pay('four');
    if (counts[groups[0]] === 3 && counts[groups[1]] === 2) return pay('full');
    if (isFlush) return pay('flush');
    if (isStraight) return pay('straight');
    if (counts[groups[0]] === 3) return pay('three');
    if (groups.length === 3 && counts[groups[0]] === 2 && counts[groups[1]] === 2) return pay('twopair');
    if (counts[groups[0]] === 2) return groups[0] >= 9 ? pay('jacks') : { key: 'lowpair', name: 'Пара', mult: 0, score: 0 };
    return pay('none');
  }

  // Best made combination: mark its card indices for automatic hold.
  function autoHold(cards) {
    var marks = [false, false, false, false, false];
    var ev = evaluateHand(cards);
    if (ev.mult === 0 && ev.key !== 'lowpair') return marks;
    if (ev.key === 'royal' || ev.key === 'sf' || ev.key === 'flush' ||
        ev.key === 'straight' || ev.key === 'full') {
      return [true, true, true, true, true];
    }
    var values = cards.map(function (c) { return RANKS.indexOf(c.slice(0, -1)); });
    var counts = {};
    values.forEach(function (v) { counts[v] = (counts[v] || 0) + 1; });
    if (ev.key === 'twopair') {
      var pairs = Object.keys(counts).filter(function (k) { return counts[k] >= 2; }).map(Number);
      values.forEach(function (v, i) { if (pairs.indexOf(v) !== -1) marks[i] = true; });
      return marks;
    }
    var need = ev.key === 'four' ? 4 : ev.key === 'three' ? 3 : 2;
    var target = null;
    Object.keys(counts).forEach(function (k) {
      if (counts[k] >= need && (target === null || Number(k) > target)) target = Number(k);
    });
    if (target !== null) values.forEach(function (v, i) { if (v === target) marks[i] = true; });
    return marks;
  }

  // ==================== CARD RENDERING (3D FLIP) ====================
  function faceHTML(card) {
    if (!card) return '';
    var rank = card.slice(0, -1);
    var suit = card.slice(-1);
    var color = RED.has(suit) ? 'card-red' : 'card-black';
    return '<div class="card-corner-top ' + color + '"><span class="rank">' + rank + '</span><span class="suit">' + suit + '</span></div>' +
      '<div class="card-suit-center ' + color + '">' + suit + '</div>' +
      '<div class="card-corner-bottom ' + color + '"><span class="rank">' + rank + '</span><span class="suit">' + suit + '</span></div>';
  }

  function makeCard(card, handIdx, cardIdx, interactive) {
    var div = document.createElement('div');
    div.className = 'playing-card vp-flip' + (card ? '' : ' vp-slot');
    div.setAttribute('data-hand', String(handIdx));
    div.setAttribute('data-card', String(cardIdx));

    var inner = document.createElement('div');
    inner.className = 'vp-flip-inner';
    var front = document.createElement('div');
    front.className = 'card-face card-front';
    front.innerHTML = faceHTML(card);
    var back = document.createElement('div');
    back.className = 'card-face card-back';
    back.innerHTML = '<span>✦</span>';
    inner.appendChild(front);
    inner.appendChild(back);
    div.appendChild(inner);

    if (!card) div.classList.add('is-back'); // empty slot stays face-down

    if (interactive) {
      div.setAttribute('role', 'button');
      div.setAttribute('tabindex', '0');
      div.setAttribute('aria-pressed', 'false');
      div.addEventListener('click', function () { toggleHold(cardIdx); });
      div.addEventListener('keydown', function (e) {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          toggleHold(cardIdx);
        }
      });
    }
    return div;
  }

  // Replace the front face in place — the DOM node (and its held state) survives.
  function setCard(el, card) {
    var front = el && el.querySelector('.card-front');
    if (front) front.innerHTML = faceHTML(card);
    if (el) el.classList.toggle('vp-slot', !card);
  }

  function syncCardHold(el, held, auto) {
    if (!el) return;
    el.classList.toggle('vp-held', !!held);
    el.setAttribute('aria-pressed', held ? 'true' : 'false');
    var badge = el.querySelector('.vp-hold-badge');
    if (held && !badge) {
      badge = document.createElement('span');
      badge.className = 'vp-hold-badge';
      el.appendChild(badge);
    }
    if (badge) {
      if (held) {
        badge.className = 'vp-hold-badge' + (auto ? ' vp-auto' : '');
        badge.textContent = auto ? 'AUTO' : 'HOLD';
      } else {
        badge.parentNode.removeChild(badge);
      }
    }
  }

  function renderHands(animate) {
    var grid = $('vp-handsGrid');
    if (!grid) return;
    grid.innerHTML = '';
    grid.setAttribute('data-count', String(handsCount));
    cardEls = [];
    var reduce = reducedMotion();
    var phone = isPhoneLayout();
    var boxes = [];

    handsState.forEach(function (hand, h) {
      var box = document.createElement('div');
      box.className = 'vp-hand ' + (h === 0 ? 'main-hand' : 'attached-hand') + (phase === 'idle' ? ' is-idle' : '');
      box.setAttribute('data-hand', String(h));

      var head = document.createElement('div');
      head.className = 'vp-hand-head';
      head.innerHTML = '<span>Рука ' + (h + 1) + '</span>';

      var row = document.createElement('div');
      row.className = 'vp-hand-cards';
      cardEls[h] = [];
      for (var i = 0; i < 5; i++) {
        var el = makeCard(hand.cards[i], h, i, h === 0 && phase === 'deal');
        if (phase !== 'idle' && hand.held[i]) syncCardHold(el, true, hand.holdAuto[i]);
        if (phase === 'result' && hand.winCards && hand.winCards[i]) el.classList.add('vp-win-card');
        row.appendChild(el);
        cardEls[h][i] = el;
        // Attached mini-hands appear instantly on phones: 20 hands × 5 cards
        // of staggered flips was the main source of touch lag.
        if (animate && hand.cards[i] && !reduce && (!phone || h === 0)) {
          el.classList.add('is-back');
          later(function (node) { return function () { node.classList.remove('is-back'); }; }(el), 540 + flipDelay(h, i));
        }
      }

      var foot = document.createElement('div');
      foot.className = 'vp-hand-foot';
      foot.innerHTML = phase === 'result' && hand.payout > 0
        ? '<span class="vp-hand-pay">+' + fmt(hand.payout) + '</span>'
        : '<span class="vp-hand-pay vp-zero">—</span>';

      box.appendChild(head);
      box.appendChild(row);
      box.appendChild(foot);
      if (phase === 'result' && hand.payout > 0) box.classList.add('vp-win');
      boxes[h] = box;
    });

    // small attached hands above, the big main hand below
    if (handsCount > 1) {
      var host = document.createElement('div');
      host.className = 'vp-attached';
      for (var a = 1; a < handsCount; a++) host.appendChild(boxes[a]);
      grid.appendChild(host);
    }
    grid.appendChild(boxes[0]);

    if (animate && !reduce) later(playChipSound, 60);
  }

  // Update existing result boxes in place instead of rebuilding the grid.
  function updateResultMeta(totalWin, wins) {
    var boxes = $('vp-handsGrid') ? $('vp-handsGrid').querySelectorAll('.vp-hand') : [];
    for (var domIndex = 0; domIndex < boxes.length; domIndex++) {
      var box = boxes[domIndex];
      // Attached hands are rendered before hand 0 in the DOM. Use data-hand for
      // both state and cardEls; do not use the DOM index. This keeps
      // vp-win-card on the actual winning cards in the correct hand.
      var h = parseInt(box.getAttribute('data-hand'), 10);
      var st = handsState[h];
      if (!st) continue;
      box.classList.toggle('vp-win', st.payout > 0);
      box.classList.toggle('vp-lose', st.payout <= 0);
      var foot = box.querySelector('.vp-hand-foot');
      if (foot) foot.innerHTML = st.payout > 0
        ? '<span class="vp-hand-pay">+' + fmt(st.payout) + '</span>'
        : '<span class="vp-hand-pay vp-zero">—</span>';
      for (var i = 0; i < 5; i++) {
        var el = cardEls[h] && cardEls[h][i];
        if (el) el.classList.toggle('vp-win-card', !!(st.winCards && st.winCards[i]));
      }
    }
    var summary = $('vp-handsSummary');
    if (summary) summary.innerHTML = 'Побед: ' + wins + ' из ' + handsCount + ' · ' + fmt(totalWin);
  }

  function toggleHold(i) {
    if (phase !== 'deal' || isDrawing) return;
    if (i < 0 || i > 4) return;
    heldMask[i] = !heldMask[i];
    autoMask[i] = false;
    for (var h = 0; h < handsState.length; h++) {
      handsState[h].held[i] = heldMask[i];
      handsState[h].holdAuto[i] = autoMask[i];
      syncCardHold(cardEls[h] && cardEls[h][i], heldMask[i], autoMask[i]);
    }
    playCardSound();
  }

  // ==================== BET / STATE UI ====================
  function currentBet() {
    var input = $('vp-betInput');
    var v = parseInt(input.value, 10);
    if (!isFinite(v) || v < 1) v = 1;
    if (v > MAX_BET) {
      v = MAX_BET;
      input.value = MAX_BET;
      showToast('Максимальная ставка: ' + fmt(MAX_BET));
    }
    return v;
  }

  function updateStakeBar() {
    $('vp-disp-hands').textContent = handsCount;
    $('vp-disp-bet').innerHTML = fmt(betPerHand);
    $('vp-disp-total').innerHTML = fmt(betPerHand * handsCount);
    $('vp-disp-win').innerHTML = lastWin > 0 ? fmt(lastWin) : '—';
  }

  function syncControls() {
    var dealing = phase === 'deal' && !isDrawing;
    var result = phase === 'result' && !isDrawing;
    var idle = phase === 'idle' && !isDrawing;
    var canDeal = idle || result;

    // Keep the two game actions in a permanent, aligned row. "Раздать"
    // starts a fresh hand after a result; a separate "Новая раздача" button
    // is not needed.
    $('vp-dealBtn').hidden = false;
    $('vp-dealBtn').disabled = !canDeal;
    $('vp-betInput').disabled = dealing || isDrawing;
    $('vp-drawBtn').hidden = false;
    $('vp-drawBtn').disabled = !dealing || isDrawing;

    var btns = $('vp-handBtns').querySelectorAll('button');
    for (var i = 0; i < btns.length; i++) btns[i].disabled = dealing || isDrawing;
  }

  function resetToSlots() {
    clearTimers();
    isDrawing = false;
    phase = 'idle';
    totalBet = 0;
    lastWin = 0;
    if (finalResultTimer) { clearTimeout(finalResultTimer); finalResultTimer = null; }
    var resultBox = $('vp-resultBox');
    if (resultBox) resultBox.classList.remove('vp-final-payout');
    baseHand = [];
    handsState = [];
    heldMask = [false, false, false, false, false];
    autoMask = [false, false, false, false, false];
    for (var h = 0; h < handsCount; h++) {
      handsState.push({
        cards: [null, null, null, null, null],
        held: [false, false, false, false, false],
        holdAuto: [false, false, false, false, false],
        eval: null,
        payout: 0
      });
    }
    var summary = $('vp-handsSummary');
    if (summary) summary.textContent = '';
    renderHands(false);
    setResult('Сделайте ставку и нажмите «Раздать»', '');
    updateStakeBar();
    syncControls();
  }

  function selectHands(n) {
    if (phase === 'deal' || isDrawing) return;
    if (HAND_COUNTS.indexOf(n) === -1) return;
    handsCount = n;
    var btns = $('vp-handBtns').querySelectorAll('button');
    for (var i = 0; i < btns.length; i++) {
      btns[i].classList.toggle('active', parseInt(btns[i].getAttribute('data-hands'), 10) === n);
    }
    // Show every chosen hand immediately as face-down slots.
    resetToSlots();
  }

  function setBet(v) {
    if (phase === 'deal' || isDrawing) return;
    v = parseInt(v, 10);
    if (!isFinite(v) || v < 1) v = 1;
    if (v > MAX_BET) v = MAX_BET;
    $('vp-betInput').value = v;
    betPerHand = v;
    updateStakeBar();
  }

  function maxBet() {
    if (phase === 'deal' || isDrawing) return;
    var max = Math.floor(casinoBalance / handsCount);
    if (max < 1) {
      showToast('Недостаточно средств');
      return;
    }
    if (max > MAX_BET) max = MAX_BET;
    setBet(max);
  }

  // ==================== GAME FLOW ====================
  function deal() {
    if (!RC.inPlay() || phase === 'deal' || isDrawing) return;
    var bet = currentBet();
    betPerHand = bet;
    var total = betPerHand * handsCount;

    if (total > casinoBalance) {
      showToast('Недостаточно средств');
      return;
    }

    clearTimers();
    baseHand = createDeck().slice(0, 5);
    var auto = autoHold(baseHand);
    heldMask = auto.slice();
    autoMask = auto.slice();
    handsState = [];
    for (var h = 0; h < handsCount; h++) {
      handsState.push({
        cards: baseHand.slice(),
        held: auto.slice(),
        holdAuto: auto.slice(),
        eval: null,
        payout: 0
      });
    }
    totalBet = total;
    lastWin = 0;
    phase = 'deal';

    casinoBalance -= total;
    var snapshot = {
      hands: handsState.map(function (s) { return { c: s.cards, h: s.held, a: s.holdAuto }; }),
      b: betPerHand,
      n: handsCount
    };
    RCWallet.setPending('videopoker', total, true, casinoBalance, snapshot);
    recordTx('Видеопокер — ставка', -total);
    updateUI();

    var summary = $('vp-handsSummary');
    if (summary) summary.textContent = '';
    renderHands(true);
    updateStakeBar();
    syncControls();
    setResult(auto.some(Boolean)
      ? 'Комбинация удержана автоматически'
      : 'Нажмите на карты, чтобы удержать', '');
  }

  function draw() {
    if (phase !== 'deal' || !RC.inPlay() || isDrawing) return;
    isDrawing = true;
    syncControls();

    var totalWin = 0;
    var wins = 0;
    var maxHandPayout = 0;
    var best = null;
    var bestScore = -1;

    handsState.forEach(function (st) {
      var deck = createDeck(baseHand);
      var cards = [];
      for (var i = 0; i < 5; i++) cards.push(st.held[i] ? st.cards[i] : deck.pop());
      st.cards = cards;
      st.eval = evaluateHand(cards);
      st.winCards = st.eval.mult > 0 ? autoHold(cards) : [false, false, false, false, false];
      st.payout = st.eval.mult > 0 ? betPerHand * st.eval.mult : 0;
      totalWin += st.payout;
      if (st.payout > 0) wins++;
      if (st.payout > maxHandPayout) maxHandPayout = st.payout;
      if (st.eval.score > bestScore) { bestScore = st.eval.score; best = st.eval; }
    });

    var reduce = reducedMotion();
    var phone = isPhoneLayout();
    handsState.forEach(function (st, h) {
      // On phones only the main hand flips; attached hands are painted in one
      // pass, which keeps large 19/21-hand games responsive to touch.
      var animatedHand = !reduce && (!phone || h === 0);
      for (var i = 0; i < 5; i++) {
        var el = cardEls[h] && cardEls[h][i];
        if (!el) continue;
        if (st.held[i]) {
          if (animatedHand) {
            el.classList.add('is-drawing');
            later(function (node) {
              return function () { node.classList.remove('is-drawing'); };
            }(el), 900);
          }
          continue;
        }
        var d = flipDelay(h, i);
        if (!animatedHand) {
          setCard(el, st.cards[i]);
          continue;
        }
        // Flip to the back, swap the face while hidden, flip back to the new card.
        later(function (node) { return function () { node.classList.add('is-back'); }; }(el), d);
        later(function (node, card) { return function () { setCard(node, card); }; }(el, st.cards[i]), d + 260);
        later(function (node, sound) {
          return function () {
            node.classList.remove('is-back');
            if (sound) playCardSound();
          };
        }(el, (h * 5 + i) % 3 === 0), d + 540);
      }
    });

    var lastAnimatedHand = phone ? 0 : handsCount - 1;
    var lastDelay = reduce ? 0 : flipDelay(lastAnimatedHand, 4);
    var totalMs = lastDelay + 620;
    later(function () {
      isDrawing = false;
      phase = 'result';

      if (totalWin > 0) {
        casinoBalance += totalWin;
        recordTx('Видеопокер — выплата', totalWin);
        playWinSound();
      } else {
        playLoseSound();
      }

      RCWallet.setPending('videopoker', 0);
      updateUI();
      lastWin = totalWin;
      updateResultMeta(totalWin, wins);
      updateStakeBar();
      recordStats(totalWin, wins, best, maxHandPayout);

      showFinalPayout(totalWin, wins);
      syncControls();
    }, totalMs);
  }

  function setResult(html, cls) {
    var box = $('vp-resultBox');
    if (!box) return;
    box.innerHTML = html ? '<span class="result-text ' + (cls || '') + '">' + html + '</span>' : '';
  }

  function showFinalPayout(totalWin, wins) {
    var box = $('vp-resultBox');
    if (!box) return;
    if (finalResultTimer) clearTimeout(finalResultTimer);
    box.classList.add('vp-final-payout');
    var amount = totalWin > 0 ? '+' + fmt(totalWin) : fmt(0);
    var caption = totalWin > 0 ? 'Выигрыш' : 'Выплата';
    box.innerHTML = '<div class="vp-payout-card ' + (totalWin > 0 ? 'is-win' : 'is-empty') + '">' +
      '<span class="vp-payout-caption">' + caption + '</span>' +
      '<strong class="vp-payout-amount">' + amount + '</strong>' +
      '<span class="vp-payout-meta">Побед: ' + wins + ' из ' + handsCount + '</span></div>';
    var netPnl=totalWin-totalBet;
    if(netPnl!==0 && window.RCShowResult) window.RCShowResult('VIDEO POKER',netPnl,'Побед: '+wins+' из '+handsCount,netPnl>0?'win':'loss');
    finalResultTimer = setTimeout(function () {
      box.classList.remove('vp-final-payout');
      if (phase === 'result') box.innerHTML = '';
      finalResultTimer = null;
    }, 2000);
  }

  // ==================== STATISTICS ====================
  function saveStats() {
    RC.markDirty();
    RCWallet.rawSet(STATS_KEY, JSON.stringify(stats));
  }

  function recordStats(totalWin, wins, best, maxHandPayout) {
    var totalHands = handsCount;
    stats.games = (stats.games || 0) + totalHands;
    stats.wins = (stats.wins || 0) + wins;
    stats.losses = (stats.losses || 0) + (totalHands - wins);
    stats.totalWon = (stats.totalWon || 0) + totalWin;
    stats.totalLost = (stats.totalLost || 0) + totalBet;
    stats.pnl = (stats.pnl || 0) + (totalWin - totalBet);
    if (maxHandPayout > (stats.maxWin || 0)) stats.maxWin = maxHandPayout;
    if (best && best.mult > 0 && (COMBO_RANK[best.name] || 0) > (COMBO_RANK[stats.bestCombo] || 0)) {
      stats.bestCombo = best.name;
    }
    if (!Array.isArray(stats.rounds)) stats.rounds = [];
    var outcome = totalWin > totalBet ? 'win' : totalWin === totalBet ? 'push' : 'loss';
    var n = stats.rounds.length ? (stats.rounds[0].n || stats.rounds.length) + 1 : 1;
    stats.rounds.unshift({
      n: n,
      hands: totalHands,
      bet: betPerHand,
      stake: totalBet,
      best: best ? best.name : '—',
      outcome: outcome,
      payout: totalWin,
      pnl: totalWin - totalBet
    });
    if (stats.rounds.length > 80) stats.rounds = stats.rounds.slice(0, 80);
    saveStats();
  }

  function renderStats() {
    $('vp-s-games').textContent = stats.games || 0;
    $('vp-s-wins').textContent = stats.wins || 0;
    $('vp-s-losses').textContent = stats.losses || 0;
    $('vp-s-maxwin').innerHTML = fmt(stats.maxWin || 0);
    $('vp-s-best').textContent = stats.bestCombo || '—';

    var won = stats.totalWon || 0;
    var lost = stats.totalLost || 0;
    var pnl = stats.pnl || 0;
    $('vp-s-totalwon').innerHTML = fmt(won);
    $('vp-s-totallost').innerHTML = fmt(lost);

    var pnlEl = $('vp-s-pnl');
    pnlEl.innerHTML = (pnl >= 0 ? '+' : '') + fmt(pnl);
    pnlEl.style.color = pnl > 0 ? '#2ecc71' : pnl < 0 ? '#e74c3c' : 'var(--gold)';

    var total = stats.games || 0;
    var wins = stats.wins || 0;
    var losses = stats.losses || 0;
    var wPct = total > 0 ? Math.round(wins / total * 100) : 0;
    var lPct = total > 0 ? Math.round(losses / total * 100) : 0;

    $('vp-bar-win').style.width = wPct + '%';
    $('vp-bar-loss').style.width = lPct + '%';
    $('vp-pct-win').textContent = 'Победы ' + wPct + '%';
    $('vp-pct-loss').textContent = 'Поражения ' + lPct + '%';

    var rounds = stats.rounds || [];
    var empty = $('vp-empty-history');
    var wrap = $('vp-history-table-wrap');
    if (!rounds.length) {
      empty.style.display = 'block';
      wrap.style.display = 'none';
      return;
    }
    empty.style.display = 'none';
    wrap.style.display = 'block';

    var tbody = $('vp-history-body');
    tbody.innerHTML = '';
    rounds.forEach(function (r) {
      var pillMap = { win: 'pill-win', push: 'pill-push', loss: 'pill-loss' };
      var labelMap = { win: 'Победа', push: 'Ничья', loss: 'Проигрыш' };
      var color = r.payout > 0 ? '#2ecc71' : '#e74c3c';
      var tr = document.createElement('tr');
      tr.innerHTML = '<td style="opacity:0.5">#' + r.n + '</td>' +
        '<td>' + r.hands + '</td>' +
        '<td>' + fmt(r.stake) + '</td>' +
        '<td>' + r.best + '</td>' +
        '<td><span class="pill ' + (pillMap[r.outcome] || '') + '">' +
        (labelMap[r.outcome] || r.outcome) + '</span></td>' +
        '<td style="color:' + color + '">' + (r.payout > 0 ? '+' : '') + fmt(r.payout) + '</td>';
      tbody.appendChild(tr);
    });
  }

  function resetStats() {
    RC.confirmBox('Сбросить всю статистику видеопокера?').then(function (ok) {
      if (!ok) return;
      stats = {};
      saveStats();
      renderStats();
      showToast('Статистика сброшена');
    });
  }

  // ==================== TABS ====================
  function showTab(name, btn) {
    ROOT.querySelectorAll('.section').forEach(function (s) { s.classList.remove('active'); });
    ROOT.querySelectorAll('.tab-btn').forEach(function (b) { b.classList.remove('active'); });
    var tab = $('vp-tab-' + name);
    if (tab) tab.classList.add('active');
    if (btn) btn.classList.add('active');
    if (name === 'stats') renderStats();
  }

  // ==================== AUDIO ====================
  function playCardSound() {
    try { if (window.RCSfx) RCSfx.play('card'); } catch (e) {}
  }
  function playChipSound() {
    try { if (window.RCSfx) RCSfx.play('chip'); } catch (e) {}
  }
  function playWinSound() {
    try { if (window.RCSfx) RCSfx.play('win'); } catch (e) {}
  }
  function playLoseSound() {
    try { if (window.RCSfx) RCSfx.play('lose'); } catch (e) {}
  }

  // ==================== PENDING RESTORE ====================
  function restorePending() {
    try {
      var p = JSON.parse(localStorage.getItem(PENDING_KEY) || '{}').videopoker;
      if (!p || !p.o || !p.r || !Array.isArray(p.r.hands) || !p.r.hands.length) return false;
      var r = p.r;
      if (HAND_COUNTS.indexOf(r.n) === -1) return false;
      handsCount = r.n;
      betPerHand = Math.max(1, Math.min(MAX_BET, r.b || 1));
      $('vp-betInput').value = betPerHand;
      handsState = r.hands.slice(0, handsCount).map(function (s) {
        return {
          cards: s.c,
          held: s.h,
          holdAuto: s.a || s.h,
          eval: null,
          payout: 0
        };
      });
      baseHand = handsState[0] ? handsState[0].cards.slice() : [];
      heldMask = handsState[0] ? handsState[0].held.slice() : heldMask;
      autoMask = handsState[0] ? handsState[0].holdAuto.slice() : autoMask;
      totalBet = p.a || 0;
      lastWin = 0;
      phase = 'deal';
      return true;
    } catch (e) {
      return false;
    }
  }

  // ==================== INIT ====================
  function bind() {
    $('vp-dealBtn').addEventListener('click', deal);
    $('vp-drawBtn').addEventListener('click', draw);

    $('vp-betInput').addEventListener('input', function () {
      if (phase === 'deal' || isDrawing) return;
      betPerHand = currentBet();
      updateStakeBar();
    });
    $('vp-betInput').addEventListener('blur', function () {
      if (phase === 'deal' || isDrawing) return;
      var v = currentBet();
      $('vp-betInput').value = v;
      betPerHand = v;
      updateStakeBar();
    });

    $('vp-handBtns').querySelectorAll('button').forEach(function (b) {
      b.addEventListener('click', function () {
        selectHands(parseInt(b.getAttribute('data-hands'), 10));
      });
    });


  }

  function init() {
    betPerHand = currentBet();
    isDrawing = false;
    timers = [];
    if (!restorePending()) {
      handsCount = 1;
      resetToSlots();
    } else {
      renderHands(false);
      setResult('Комбинация удержана автоматически', '');
      updateStakeBar();
      syncControls();
    }
    renderStats();
    bind();
    updateUI();
  }

  window.addEventListener('focus', function () {
    var s = RC.getBalance();
    if (s !== casinoBalance) {
      casinoBalance = s;
      updateUI();
    }
  });

  window.addEventListener('rc:reset', function () {
    stats = {};
    txHistory = [];
    renderStats();
  });

  init();

  window.RCG = window.RCG || {};
  window.RCG['videopoker'] = {
    openBalanceModal: openBalanceModal,
    closeBalanceModal: closeBalanceModal,
    closeBMOnBg: closeBMOnBg,
    renderBalanceModal: renderBalanceModal,
    recordTx: recordTx,
    updateUI: updateUI,
    showTab: showTab,
    selectHands: selectHands,
    setBet: setBet,
    maxBet: maxBet,
    deal: deal,
    draw: draw,
    toggleHold: toggleHold,
    autoHold: autoHold,
    renderHands: renderHands,
    setCard: setCard,
    getState: function () {
      return { phase: phase, isDrawing: isDrawing, handsCount: handsCount, hands: handsState };
    },
    renderStats: renderStats,
    resetStats: resetStats,
    evaluateHand: evaluateHand,
    createDeck: createDeck,
    showToast: showToast,
    destroy: function () { if (phase === 'result' && !isDrawing) resetToSlots(); }
  };
})();
