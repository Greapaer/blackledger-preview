(function () {
  'use strict';

  var ROOT = document.getElementById('screen-dragonwild');
  if (!ROOT) return;

  var BET_KEY = 'dragonWildBet';
  var STATS_KEY = 'dragonwildStats';
  var TX_KEY = 'dragonwildTxHistory';
  var SESSION_KEY = 'dragonWildSession';
  var BASE_BET = 5000;
  var busy = false;
  var spinTimer = null;
  var bet = readNumber(BET_KEY, BASE_BET);
  var stats = readJSON(STATS_KEY, emptyStats());
  var session = readJSON(SESSION_KEY, {});
  var freeSpins = Math.max(0, Number(session.freeSpins) || 0);
  var freeBet = Math.max(50, Number(session.freeBet) || bet);
  var freeWilds = Math.max(1, Number(session.freeWilds) || 1);
  var lastGrid = null;
  var lastWins = [];
  var lastMessage = 'Удачи! Все 50 линий активны';
  var balance = RC.getBalance();

  var SYMBOLS = [
    { id: 'elf', name: 'Эльфийка', icon: '🧝‍♀️', weight: 3, tier: 'premium', pays: { 3: 2000, 4: 10000, 5: 20000 } },
    { id: 'warrior', name: 'Воин', icon: '🛡️', weight: 3, tier: 'premium', pays: { 3: 3000, 4: 15000, 5: 30000 } },
    { id: 'sorceress', name: 'Чародейка', icon: '🔮', weight: 3, tier: 'premium', pays: { 3: 4000, 4: 20000, 5: 40000 } },
    { id: 'reaper', name: 'Жнец', icon: '💀', weight: 3, tier: 'premium', pays: { 3: 5000, 4: 25000, 5: 50000 } },
    { id: 'mage', name: 'Маг', icon: '🧙', weight: 3, tier: 'premium', pays: { 3: 6000, 4: 30000, 5: 60000 } },
    { id: 'dragon', name: 'Dragon Wild', icon: '🐉', weight: 2, tier: 'wild', pays: { 3: 10000, 4: 100000, 5: 200000 } },
    { id: 'potion', name: 'Зелье', icon: '🧪', weight: 16, tier: 'regular', pays: { 3: 1200, 4: 4000, 5: 8000 } },
    { id: 'sword', name: 'Мечи', icon: '⚔️', weight: 16, tier: 'regular', pays: { 3: 1400, 4: 5000, 5: 10000 } },
    { id: 'book', name: 'Книга', icon: '📖', weight: 16, tier: 'regular', pays: { 3: 1600, 4: 6000, 5: 12000 } },
    { id: 'crystal', name: 'Кристалл', icon: '💎', weight: 16, tier: 'regular', pays: { 3: 1800, 4: 7000, 5: 14000 } },
    { id: 'flower', name: 'Лотос', icon: '🌺', weight: 16, tier: 'regular', pays: { 3: 2000, 4: 8000, 5: 16000 } },
    { id: 'scatter', name: 'Free Spins', icon: '👁️', weight: 3, tier: 'scatter', pays: null }
  ];
  var PAYABLE = SYMBOLS.filter(function (s) { return !!s.pays; });
  var SYMBOL_BY_ID = {};
  SYMBOLS.forEach(function (s) { SYMBOL_BY_ID[s.id] = s; });

  // 25 paths left-to-right; the same paths are evaluated in reverse,
  // giving 25 lines in each direction and 50 active lines in total.
  var PAYLINES = [
    [1,1,1,1,1], [0,0,0,0,0], [2,2,2,2,2],
    [0,1,2,1,0], [2,1,0,1,2], [0,0,1,2,2], [2,2,1,0,0],
    [1,0,0,0,1], [1,2,2,2,1], [0,1,1,1,0], [2,1,1,1,2],
    [1,0,1,2,1], [1,2,1,0,1], [0,1,0,1,0], [2,1,2,1,2],
    [0,2,0,2,0], [2,0,2,0,2], [0,0,2,2,1], [2,2,0,0,1],
    [1,0,2,0,1], [1,2,0,2,1], [0,2,2,2,0], [2,0,0,0,2],
    [0,2,1,2,0], [2,0,1,0,2]
  ];
  var JACKPOTS = [
    { min: 3, name: 'MINOR', amount: 82000 },
    { min: 4, name: 'MAJOR', amount: 819997 },
    { min: 5, name: 'MEGA JACKPOT', amount: 8199962 }
  ];

  function $(id) { return document.getElementById(id); }
  function readJSON(key, fallback) {
    try {
      var value = localStorage.getItem(key);
      return value ? JSON.parse(value) : fallback;
    } catch (e) { return fallback; }
  }
  function readNumber(key, fallback) {
    var value = Number(localStorage.getItem(key));
    return isFinite(value) && value > 0 ? value : fallback;
  }
  function fmt(value) { return RC_NUM(value); }
  function emptyStats() {
    return { games: 0, wins: 0, losses: 0, totalWon: 0, totalLost: 0, pnl: 0, maxWin: 0, rounds: [] };
  }
  function saveStats() {
    try { localStorage.setItem(STATS_KEY, JSON.stringify(stats)); } catch (e) {}
    if (window.RC && RC.markDirty) RC.markDirty();
  }
  function saveSession() {
    try {
      localStorage.setItem(SESSION_KEY, JSON.stringify({
        freeSpins: freeSpins, freeBet: freeBet, freeWilds: freeWilds
      }));
    } catch (e) {}
  }
  function randomInt(max) {
    if (max <= 1) return 0;
    try {
      if (window.crypto && window.crypto.getRandomValues) {
        var pool = new Uint32Array(1);
        var range = 4294967296;
        var limit = Math.floor(range / max) * max;
        do { window.crypto.getRandomValues(pool); } while (pool[0] >= limit);
        return pool[0] % max;
      }
    } catch (e) {}
    return Math.floor(Math.random() * max);
  }
  function pickSymbol() {
    var roll = randomInt(100);
    var total = 0;
    for (var i = 0; i < SYMBOLS.length; i++) {
      total += SYMBOLS[i].weight;
      if (roll < total) return SYMBOLS[i];
    }
    return SYMBOLS[SYMBOLS.length - 1];
  }
  function makeGrid(isFree) {
    var grid = [];
    for (var reel = 0; reel < 5; reel++) {
      var column = [];
      for (var row = 0; row < 3; row++) {
        column.push({
          symbol: pickSymbol(),
          jackpot: randomInt(10000) < 25
        });
      }
      grid.push(column);
    }

    // Bonus spins always contain the number of Dragon Wilds shown in the rules.
    if (isFree) {
      var placed = 0;
      var attempts = 0;
      while (placed < freeWilds && attempts < 80) {
        attempts++;
        var x = randomInt(5), y = randomInt(3);
        if (grid[x][y].symbol.id === 'dragon') continue;
        grid[x][y].symbol = SYMBOL_BY_ID.dragon;
        placed++;
      }
    }
    return grid;
  }
  function evaluateLine(grid, path, direction, lineNumber, betAmount) {
    var order = direction === 'left' ? [0,1,2,3,4] : [4,3,2,1,0];
    var best = null;
    PAYABLE.forEach(function (target) {
      var count = 0;
      var cells = [];
      for (var i = 0; i < 5; i++) {
        var reel = order[i];
        var row = path[reel];
        var actual = grid[reel][row].symbol.id;
        var matches = actual === target.id || (target.id !== 'dragon' && actual === 'dragon');
        if (!matches) break;
        count++;
        cells.push(reel + '-' + row);
      }
      if (count < 3) return;
      var base = target.pays[count];
      if (!base) return;
      var amount = Math.round(base * betAmount / BASE_BET);
      if (!best || amount > best.amount) {
        best = { symbol: target, count: count, amount: amount, cells: cells };
      }
    });
    if (!best) return null;
    best.line = lineNumber;
    best.direction = direction;
    return best;
  }
  function evaluateGrid(grid, betAmount) {
    var wins = [];
    PAYLINES.forEach(function (path, index) {
      var left = evaluateLine(grid, path, 'left', index + 1, betAmount);
      var right = evaluateLine(grid, path, 'right', index + 1, betAmount);
      if (left) wins.push(left);
      if (right) wins.push(right);
    });
    var total = wins.reduce(function (sum, win) { return sum + win.amount; }, 0);
    return { wins: wins, total: total };
  }
  function countSymbol(grid, id) {
    var total = 0;
    grid.forEach(function (column) {
      column.forEach(function (cell) { if (cell.symbol.id === id) total++; });
    });
    return total;
  }
  function frameCount(grid) {
    var total = 0;
    grid.forEach(function (column) {
      column.forEach(function (cell) { if (cell.jackpot) total++; });
    });
    return total;
  }
  function jackpotFor(count, betAmount) {
    if (count < 3) return null;
    var tier = count >= 5 ? JACKPOTS[2] : count === 4 ? JACKPOTS[1] : JACKPOTS[0];
    return { name: tier.name, amount: Math.round(tier.amount * betAmount / BASE_BET), frames: count };
  }
  function keySet(wins) {
    var result = {};
    wins.forEach(function (win) {
      win.cells.forEach(function (key) { result[key] = true; });
    });
    return result;
  }
  function renderGrid(grid, wins, spinning) {
    var host = $('dw-reels');
    if (!host) return;
    host.innerHTML = '';
    var winning = keySet(wins || []);
    for (var reel = 0; reel < 5; reel++) {
      var column = document.createElement('div');
      column.className = 'dw-reel-column';
      for (var row = 0; row < 3; row++) {
        var cellData = grid[reel][row];
        var symbol = cellData.symbol;
        var cell = document.createElement('div');
        cell.className = 'dw-symbol-cell dw-symbol-' + symbol.id;
        if (winning[reel + '-' + row]) cell.classList.add('is-winning');
        if (cellData.jackpot) cell.classList.add('has-jackpot-frame');
        if (symbol.id === 'dragon') cell.classList.add('is-wild');
        if (symbol.tier === 'premium') cell.classList.add('dw-symbol-premium');
        if (symbol.id === 'scatter') cell.classList.add('is-scatter');
        var icon = document.createElement('span');
        icon.className = 'dw-symbol-icon';
        icon.textContent = symbol.icon;
        cell.appendChild(icon);
        var label = document.createElement('span');
        label.className = 'dw-symbol-label';
        label.textContent = symbol.id === 'scatter' ? 'FREE SPINS' : symbol.id === 'dragon' ? 'WILD' : symbol.name;
        cell.appendChild(label);
        if (cellData.jackpot) {
          var frame = document.createElement('span');
          frame.className = 'dw-jackpot-label';
          frame.textContent = 'JACKPOT';
          cell.appendChild(frame);
        }
        column.appendChild(cell);
      }
      host.appendChild(column);
    }
    host.classList.toggle('is-spinning', !!spinning);
    host.setAttribute('aria-label', spinning ? 'Барабаны вращаются' : 'Результат на пяти барабанах');
  }
  function renderPaytable() {
    var host = $('dw-paytable-list');
    if (!host) return;
    host.innerHTML = '';
    SYMBOLS.filter(function (s) { return !!s.pays; }).forEach(function (symbol) {
      var row = document.createElement('div');
      row.className = 'dw-pay-row';
      var icon = document.createElement('div');
      icon.className = 'dw-pay-symbol ' + (symbol.tier === 'wild' ? 'wild' : '');
      icon.textContent = symbol.icon;
      var name = document.createElement('div');
      name.className = 'dw-pay-name';
      name.textContent = symbol.name;
      var values = document.createElement('div');
      values.className = 'dw-pay-values';
      [3,4,5].forEach(function (n) {
        var item = document.createElement('span');
        item.innerHTML = '<small>x' + n + '</small><b>' + fmt(symbol.pays[n]) + '</b>';
        values.appendChild(item);
      });
      row.appendChild(icon);
      row.appendChild(name);
      row.appendChild(values);
      host.appendChild(row);
    });
    var full = $('dw-paytable-list-full');
    if (full) full.innerHTML = host.innerHTML;
  }
  function renderPaylines() {
    var host = $('dw-paylines');
    if (!host) return;
    host.innerHTML = '';
    PAYLINES.forEach(function (path, index) {
      var card = document.createElement('div');
      card.className = 'dw-line-card';
      var number = document.createElement('b');
      number.textContent = String(index + 1);
      card.appendChild(number);
      var preview = document.createElement('div');
      preview.className = 'dw-line-preview';
      for (var reel = 0; reel < 5; reel++) {
        var col = document.createElement('div');
        col.className = 'dw-mini-reel';
        for (var row = 0; row < 3; row++) {
          var dot = document.createElement('i');
          if (path[reel] === row) dot.className = 'on';
          col.appendChild(dot);
        }
        preview.appendChild(col);
      }
      card.appendChild(preview);
      host.appendChild(card);
    });
  }
  function renderHistory() {
    var host = $('dw-history');
    if (!host) return;
    host.innerHTML = '';
    var rows = (stats.rounds || []).slice(0, 8);
    if (!rows.length) {
      var empty = document.createElement('div');
      empty.className = 'dw-empty-history';
      empty.textContent = 'История пока пуста. Сделайте первый спин!';
      host.appendChild(empty);
      var fullEmpty = $('dw-history-full');
      if (fullEmpty) fullEmpty.innerHTML = host.innerHTML;
      return;
    }
    rows.forEach(function (r, index) {
      var row = document.createElement('div');
      row.className = 'dw-history-row';
      var title = document.createElement('span');
      title.textContent = '#' + (stats.games - index) + (r.free ? ' · Free Spin' : ' · Spin');
      var stake = document.createElement('span');
      stake.textContent = r.stake ? '−' + fmt(r.stake) : 'Бонус';
      var payout = document.createElement('b');
      payout.textContent = r.payout ? '+' + fmt(r.payout) : '—';
      payout.className = r.payout ? 'positive' : '';
      row.appendChild(title);
      row.appendChild(stake);
      row.appendChild(payout);
      host.appendChild(row);
    });
    var full = $('dw-history-full');
    if (full) full.innerHTML = host.innerHTML;
  }
  function renderOdds() {
    var host = $('dw-odds');
    if (!host) return;
    host.innerHTML = '';
    SYMBOLS.forEach(function (symbol) {
      var row = document.createElement('div');
      row.className = 'dw-odds-row';
      var label = document.createElement('span');
      label.textContent = symbol.icon + ' ' + symbol.name;
      var chance = document.createElement('b');
      chance.textContent = symbol.weight + '%';
      row.appendChild(label);
      row.appendChild(chance);
      host.appendChild(row);
    });
  }
  function updateStatsUI() {
    var games = Number(stats.games) || 0;
    var wins = Number(stats.wins) || 0;
    var losses = Number(stats.losses) || 0;
    var total = wins + losses;
    setText('dw-stat-spins', games);
    setText('dw-stat-wins', wins);
    setText('dw-stat-losses', losses);
    setText('dw-stat-rate', total ? Math.round(wins * 100 / total) + '%' : '0%');
    setText('dw-stat-won', fmt(stats.totalWon || 0));
    setText('dw-stat-lost', fmt(stats.totalLost || 0));
    setText('dw-stat-net', (stats.pnl > 0 ? '+' : '') + fmt(stats.pnl || 0));
    setText('dw-stat-best', fmt(stats.maxWin || 0));
  }
  function setText(id, value) {
    var el = $(id);
    if (el) el.textContent = String(value);
  }
  function updateUI() {
    balance = RC.getBalance();
    setText('dw-balance', fmt(balance));
    setText('dw-balance-copy', fmt(balance));
    setText('dw-bet-display', fmt(bet));
    setText('dw-line-bet', fmt((freeSpins > 0 ? freeBet : bet) / 50));
    setText('dw-total-bet', fmt(freeSpins > 0 ? freeBet : bet));
    setText('dw-lines-count', '50');
    var input = $('dw-bet-input');
    if (input) input.value = String(bet);
    var freeBanner = $('dw-free-banner');
    if (freeBanner) {
      freeBanner.hidden = freeSpins <= 0;
      if (freeSpins > 0) setText('dw-free-count', freeSpins);
    }
    var spin = $('dw-spin');
    if (spin) {
      spin.disabled = busy || (freeSpins <= 0 && balance < bet);
      spin.textContent = busy ? 'БАРАБАНЫ ВРАЩАЮТСЯ…' : freeSpins > 0 ? '✦ FREE SPIN · ' + freeSpins : '🐉 КРУТИТЬ · ' + fmt(bet);
    }
    document.querySelectorAll('.dw-bet-preset').forEach(function (button) {
      button.classList.toggle('active', Number(button.getAttribute('data-bet')) === bet);
      button.disabled = busy || freeSpins > 0;
    });
    if (input) input.disabled = busy || freeSpins > 0;
    var apply = $('dw-apply-bet');
    if (apply) apply.disabled = busy || freeSpins > 0;
    updateStatsUI();
    renderHistory();
  }
  function setBet(value) {
    if (busy || freeSpins > 0) return;
    var parsed = Math.floor(Number(value) || 0);
    parsed = Math.max(50, Math.min(100000, Math.round(parsed / 50) * 50));
    bet = parsed;
    try { localStorage.setItem(BET_KEY, String(bet)); } catch (e) {}
    updateUI();
  }
  function applyCustomBet() {
    var input = $('dw-bet-input');
    if (!input) return;
    setBet(input.value);
  }
  function showTab(tab, button) {
    ROOT.querySelectorAll('.dw-tab').forEach(function (panel) {
      panel.hidden = panel.id !== 'dw-tab-' + tab;
      panel.classList.toggle('active', !panel.hidden);
    });
    ROOT.querySelectorAll('.dw-tab-btn').forEach(function (item) {
      item.classList.toggle('active', item === button || (!button && item.getAttribute('data-tab') === tab));
    });
    if (tab === 'paytable') renderPaytable();
    if (tab === 'rules') { renderPaylines(); renderOdds(); }
    if (tab === 'stats') { updateStatsUI(); renderHistory(); }
  }
  function addHistory(stake, payout, free, winCount) {
    stats.games = (Number(stats.games) || 0) + 1;
    if (payout > stake) stats.wins = (Number(stats.wins) || 0) + 1;
    else if (stake > 0) stats.losses = (Number(stats.losses) || 0) + 1;
    stats.totalWon = (Number(stats.totalWon) || 0) + payout;
    stats.totalLost = (Number(stats.totalLost) || 0) + stake;
    stats.pnl = (Number(stats.pnl) || 0) + payout - stake;
    stats.maxWin = Math.max(Number(stats.maxWin) || 0, payout);
    if (!Array.isArray(stats.rounds)) stats.rounds = [];
    stats.rounds.unshift({
      stake: stake, payout: payout, free: !!free, lines: winCount, ts: Date.now()
    });
    stats.rounds = stats.rounds.slice(0, 60);
    saveStats();

    var tx = readJSON(TX_KEY, []);
    if (!Array.isArray(tx)) tx = [];
    var ts = Date.now();
    if (stake > 0) tx.unshift({ desc: 'Слот Dragon Wild — ставка', amount: -stake, ts: ts });
    if (payout > 0) tx.unshift({ desc: 'Слот Dragon Wild — выплата', amount: payout, ts: ts });
    try { localStorage.setItem(TX_KEY, JSON.stringify(tx.slice(0, 120))); } catch (e) {}
    if (window.RC && RC.markDirty) RC.markDirty();
  }
  function settle(grid, spinBet, isFree) {
    var evaluated = evaluateGrid(grid, spinBet);
    var wins = evaluated.wins;
    var total = evaluated.total;
    var jackpot = jackpotFor(frameCount(grid), spinBet);
    if (jackpot) total += jackpot.amount;

    var scatters = countSymbol(grid, 'scatter');
    var bonusAward = null;
    if (!isFree && scatters >= 3) {
      var count = scatters >= 5 ? 5 : scatters;
      var spins = count === 3 ? 10 : count === 4 ? 12 : 15;
      var wilds = count === 3 ? 1 : count === 4 ? 2 : 3;
      freeSpins += spins;
      freeBet = spinBet;
      freeWilds = wilds;
      bonusAward = { spins: spins, wilds: wilds };
      saveSession();
    }

    var winningCells = wins;
    renderGrid(grid, winningCells, false);
    lastWins = wins;
    var pieces = [];
    if (wins.length) pieces.push(wins.length + ' выигрышных линий');
    if (jackpot) pieces.push(jackpot.name + ' +' + fmt(jackpot.amount));
    if (bonusAward) pieces.push('FREE SPINS: ' + bonusAward.spins + ' · DRAGON WILDS: ' + bonusAward.wilds);
    if (total > 0) lastMessage = 'ВЫИГРЫШ +' + fmt(total) + (pieces.length ? '  ·  ' + pieces.join('  ·  ') : '');
    else lastMessage = isFree ? 'Бесплатное вращение завершено. Продолжайте бонусный раунд!' : 'В этот раз без выигрыша. Следующий спин может быть удачным!';
    if (bonusAward) lastMessage += ' · Бесплатные вращения уже доступны.';
    setText('dw-result', lastMessage);
    var result = $('dw-result');
    if (result) result.classList.toggle('is-win', total > 0 || !!bonusAward);
    setText('dw-win-lines', wins.length ? wins.map(function (w) {
      return (w.direction === 'left' ? 'L' : 'R') + w.line + ' · ' + w.symbol.name + ' ×' + w.count;
    }).join('   /   ') : 'Нет выигрышных линий');
    if (jackpot) setText('dw-jackpot-result', jackpot.name + ' · +' + fmt(jackpot.amount));
    else setText('dw-jackpot-result', 'Jackpot frames: ' + frameCount(grid));

    if (total > 0) RC.setBalance(RC.getBalance() + total);
    if (!isFree && window.RCWallet && RCWallet.setPending) RCWallet.setPending('dragonwild', 0, false);
    addHistory(isFree ? 0 : spinBet, total, isFree, wins.length);
    updateUI();
    if (total > 0 && window.RC && RC.toast) RC.toast('Dragon Wild: выигрыш +' + fmt(total));
  }
  function spin() {
    if (busy) return;
    var isFree = freeSpins > 0;
    var spinBet = isFree ? freeBet : bet;
    var before = RC.getBalance();
    if (!isFree && before < spinBet) {
      if (RC.toast) RC.toast('Недостаточно игровых кредитов для спина');
      return;
    }
    if (!isFree) {
      RC.setBalance(before - spinBet);
      if (window.RCWallet && RCWallet.setPending) {
        RCWallet.setPending('dragonwild', spinBet, true, before - spinBet);
      }
    } else {
      freeSpins = Math.max(0, freeSpins - 1);
      saveSession();
    }

    busy = true;
    updateUI();
    var machine = ROOT.querySelector('.dw-machine-card');
    if (machine) machine.classList.add('is-running');
    var grid = makeGrid(isFree);
    lastGrid = grid;
    renderGrid(grid, [], true);
    setText('dw-result', isFree ? 'БОНУСНОЕ ВРАЩЕНИЕ…' : 'БАРАБАНЫ ВРАЩАЮТСЯ…');
    setText('dw-jackpot-result', 'Проверяем JACKPOT frames…');

    if (spinTimer) clearTimeout(spinTimer);
    spinTimer = setTimeout(function () {
      spinTimer = null;
      busy = false;
      if (machine) machine.classList.remove('is-running');
      settle(grid, spinBet, isFree);
    }, 1050);
  }
  function resetStats() {
    if (!window.confirm('Сбросить статистику Dragon Wild?')) return;
    stats = emptyStats();
    saveStats();
    updateUI();
  }

  window.addEventListener('rc:balance', function () { updateUI(); });
  window.addEventListener('rc:reset', function () {
    stats = emptyStats();
    freeSpins = 0;
    saveSession();
    saveStats();
    updateUI();
  });

  renderPaytable();
  renderGrid(makeGrid(false), [], false);
  updateUI();
  window.RCG = window.RCG || {};
  window.RCG.dragonwild = {
    spin: spin,
    setBet: setBet,
    applyCustomBet: applyCustomBet,
    showTab: showTab,
    resetStats: resetStats,
    updateUI: updateUI,
    destroy: function () {},
    getState: function () { return { bet: bet, freeSpins: freeSpins, stats: stats }; }
  };
})();