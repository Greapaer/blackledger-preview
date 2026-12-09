(function () {
  'use strict';

  var ROOT = document.getElementById('screen-dragonwild');
  if (!ROOT) return;

  var BET_KEY = 'dragonWildBet';
  var STATS_KEY = 'dragonwildStats';
  var TX_KEY = 'dragonwildTxHistory';
  var SESSION_KEY = 'dragonWildSession';
  var BASE_BET = 5000;
  var RTP_ESTIMATE = 93.0;
  var busy = false;
  var turbo = false;
  var autoActive = false;
  var autoRemaining = 0;
  var autoTimer = 0;
  var spinTimers = [];
  var currentGrid = null;
  var lastWins = [];
  var lastMessage = 'Удачи! Все 50 линий активны';
  var balance = RC.getBalance();
  var lineAnimationFrame = 0;
  var queuedBonus = null;
  var winAutoTimer = 0;
  var winParticleFrame = 0;
  var winCounterFrame = 0;
  var betSteps = [500, 1000, 2500, 5000, 10000, 25000, 50000, 100000];

  var bet = readNumber(BET_KEY, BASE_BET);
  var stats = readJSON(STATS_KEY, emptyStats());
  var session = readJSON(SESSION_KEY, {});
  var freeSpins = Math.max(0, Number(session.freeSpins) || 0);
  var freeBet = Math.max(50, Number(session.freeBet) || bet);
  var freeWilds = Math.max(1, Number(session.freeWilds) || 1);

  // Reel weights are integer permille (sum = 1000) and are identical on each reel.
  // Combined with the unchanged reference paytable, 50 lines and bonus rounds,
  // Monte Carlo estimate: approximately 93.0% over a large sample.
  var SYMBOLS = [
    { id: 'elf', name: 'Эльфийка', sprite: 0, weight: 33, tier: 'premium', pays: { 3: 2000, 4: 10000, 5: 20000 } },
    { id: 'warrior', name: 'Воин', sprite: 1, weight: 33, tier: 'premium', pays: { 3: 3000, 4: 15000, 5: 30000 } },
    { id: 'sorceress', name: 'Чародейка', sprite: 2, weight: 33, tier: 'premium', pays: { 3: 4000, 4: 20000, 5: 40000 } },
    { id: 'reaper', name: 'Жнец', sprite: 3, weight: 33, tier: 'premium', pays: { 3: 5000, 4: 25000, 5: 50000 } },
    { id: 'mage', name: 'Маг', sprite: 4, weight: 33, tier: 'premium', pays: { 3: 6000, 4: 30000, 5: 60000 } },
    { id: 'dragon', name: 'Dragon Wild', sprite: 5, weight: 20, tier: 'wild', pays: { 3: 10000, 4: 100000, 5: 200000 } },
    { id: 'potion', name: 'Зелье', sprite: 6, weight: 157, tier: 'regular', pays: { 3: 1200, 4: 4000, 5: 8000 } },
    { id: 'sword', name: 'Мечи', sprite: 7, weight: 157, tier: 'regular', pays: { 3: 1400, 4: 5000, 5: 10000 } },
    { id: 'book', name: 'Книга', sprite: 8, weight: 157, tier: 'regular', pays: { 3: 1600, 4: 6000, 5: 12000 } },
    { id: 'crystal', name: 'Кристалл', sprite: 9, weight: 157, tier: 'regular', pays: { 3: 1800, 4: 7000, 5: 14000 } },
    { id: 'flower', name: 'Лотос', sprite: 10, weight: 157, tier: 'regular', pays: { 3: 2000, 4: 8000, 5: 16000 } },
    { id: 'scatter', name: 'Free Spins', sprite: 11, weight: 30, tier: 'scatter', pays: null }
  ];
  var SYMBOL_BY_ID = {};
  var SYMBOLS_TOTAL = SYMBOLS.reduce(function (sum, s) { return sum + s.weight; }, 0);
  SYMBOLS.forEach(function (s) { SYMBOL_BY_ID[s.id] = s; });

  // 25 distinct paths are evaluated from both edges, producing 50 lines.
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
    try { var value = localStorage.getItem(key); return value ? JSON.parse(value) : fallback; }
    catch (e) { return fallback; }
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
    var roll = randomInt(SYMBOLS_TOTAL);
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
        column.push({ symbol: pickSymbol(), jackpot: randomInt(10000) < 25 });
      }
      grid.push(column);
    }

    // The bonus adds the guaranteed number of Wilds on top of natural Wilds.
    if (isFree) {
      var placed = 0;
      var attempts = 0;
      while (placed < freeWilds && attempts < 120) {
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
    SYMBOLS.forEach(function (target) {
      if (!target.pays) return;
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
      var amount = Math.round(target.pays[count] * betAmount / BASE_BET);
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
    return { wins: wins, total: wins.reduce(function (sum, win) { return sum + win.amount; }, 0) };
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
  function winningCellSet(wins) {
    var set = {};
    (wins || []).forEach(function (win) {
      win.cells.forEach(function (key) { set[key] = true; });
    });
    return set;
  }
  function symbolPosition(symbol) {
    var x = (symbol.sprite % 4) / 3 * 100;
    var y = Math.floor(symbol.sprite / 4) / 2 * 100;
    return x + '% ' + y + '%';
  }
  function createSymbolCell(cellData, reel, row, winning, dim, isFiller) {
    var symbol = cellData.symbol;
    var cell = document.createElement('div');
    cell.className = 'dw-symbol-cell dw-symbol-' + symbol.id;
    if (symbol.tier === 'premium') cell.classList.add('dw-symbol-premium');
    if (symbol.id === 'dragon') cell.classList.add('is-wild');
    if (symbol.id === 'scatter') cell.classList.add('is-scatter');
    if (cellData.jackpot) cell.classList.add('has-jackpot-frame');
    if (winning) cell.classList.add('is-winning');
    else if (dim) cell.classList.add('is-dimmed');
    if (!isFiller) {
      cell.setAttribute('data-reel', String(reel));
      cell.setAttribute('data-row', String(row));
    }
    var art = document.createElement('div');
    art.className = 'dw-symbol-image';
    art.style.backgroundPosition = symbolPosition(symbol);
    cell.appendChild(art);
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
    return cell;
  }
  function renderGrid(grid, wins, spinning) {
    var host = $('dw-reels');
    if (!host) return;
    host.innerHTML = '';
    var winning = winningCellSet(wins || []);
    var dim = !!(wins && wins.length);
    for (var reel = 0; reel < 5; reel++) {
      var column = document.createElement('div');
      column.className = 'dw-reel-column' + (spinning ? ' is-spinning' : '');
      column.setAttribute('data-reel', String(reel));
      var viewport = document.createElement('div');
      viewport.className = 'dw-reel-viewport';
      var track = document.createElement('div');
      track.className = 'dw-reel-track';
      if (spinning) {
        // Two identical 20-symbol strips form a seamless vertical loop.
        // The final three result cells sit after the two strips.
        var fillers = [];
        for (var filler = 0; filler < 20; filler++) {
          fillers.push({ symbol: pickSymbol(), jackpot: randomInt(10000) < 25 });
        }
        for (var cycle = 0; cycle < 2; cycle++) {
          fillers.forEach(function (data, fillerIndex) {
            track.appendChild(createSymbolCell(data, reel, fillerIndex % 3, false, false, true));
          });
        }
      }
      for (var row = 0; row < 3; row++) {
        var key = reel + '-' + row;
        track.appendChild(createSymbolCell(grid[reel][row], reel, row, !!winning[key], dim && !winning[key], false));
      }
      viewport.appendChild(track);
      column.appendChild(viewport);
      host.appendChild(column);
      if (spinning) {
        var firstCell = track.children[0];
        var trackGap = parseFloat(window.getComputedStyle(track).rowGap || '0') || 0;
        var step = firstCell.getBoundingClientRect().height + trackGap;
        // Two identical 20-symbol strips create a perfectly seamless loop.
        // Spin across one strip, then travel one full extra strip while braking
        // so the precomputed result lands exactly in the visible 3-row window.
        track.style.setProperty('--dw-roll-start', '0px');
        track.style.setProperty('--dw-roll-end', (-20 * step) + 'px');
        track.style.transform = 'translate3d(0,0,0)';
        var reelDuration = (turbo ? 430 : 690) + reel * (turbo ? 18 : 24);
        track.style.animation = 'dw-reel-roll ' + reelDuration + 'ms linear infinite';
      }
    }
    host.classList.toggle('is-spinning', !!spinning);
    host.setAttribute('aria-label', spinning ? 'Барабаны вращаются' : 'Результат на пяти барабанах');
    if (!spinning) drawWinningLines(wins || []);
    else clearWinningLines();
  }
  function stopReel(index) {
    var host = $('dw-reels');
    if (!host || !host.children[index]) return;
    var column = host.children[index];
    var track = column.querySelector('.dw-reel-track');
    if (!track || !track.children.length) return;

    // Freeze the exact animated frame before applying the braking transition.
    var animatedTransform = window.getComputedStyle(track).transform;
    track.style.animation = 'none';
    track.style.transition = 'none';
    track.style.transform = animatedTransform;
    track.getBoundingClientRect();

    var first = track.children[0];
    var gap = parseFloat(window.getComputedStyle(track).rowGap || '0') || 0;
    var step = first.getBoundingClientRect().height + gap;
    var matrix = animatedTransform.match(/^matrix(?:3d)?\((.+)\)$/);
    var values = matrix ? matrix[1].split(',').map(Number) : [];
    var currentY = values.length === 16 ? values[13] : values.length === 6 ? values[5] : 0;
    var distanceCells = Math.abs((-40 * step) - currentY) / Math.max(1, step);
    var rollDuration = (turbo ? 430 : 690) + index * (turbo ? 18 : 24);
    // Brake over approximately the remaining distance at the current reel speed.
    var brakeDuration = Math.max(turbo ? 340 : 500, Math.round(distanceCells * rollDuration / 20));

    // One extra full strip guarantees the result appears in the viewport;
    // duration is calculated from the exact live offset so the reel decelerates
    // naturally instead of snapping or moving at an arbitrary fixed speed.
    track.style.transition = 'transform ' + brakeDuration + 'ms cubic-bezier(.12,.76,.18,1)';
    track.style.transform = 'translate3d(0,' + (-40 * step) + 'px,0)';
    column.classList.remove('is-spinning');
    column.classList.add('is-landing');

    var stillSpinning = false;
    for (var i = 0; i < host.children.length; i++) {
      if (host.children[i].classList.contains('is-spinning')) {
        stillSpinning = true;
        break;
      }
    }
    host.classList.toggle('is-spinning', stillSpinning);

    spinTimers.push(setTimeout(function () {
      column.classList.remove('is-landing');
    }, brakeDuration + 90));
    return brakeDuration;
  }
  function clearWinningLines() {
    if (lineAnimationFrame) cancelAnimationFrame(lineAnimationFrame);
    lineAnimationFrame = 0;
    var canvas = $('dw-line-canvas');
    if (!canvas) return;
    var ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, canvas.width, canvas.height);
  }
  function drawWinningLines(wins) {
    clearWinningLines();
    if (!wins || !wins.length) return;
    var canvas = $('dw-line-canvas');
    var host = $('dw-reels');
    if (!canvas || !host) return;
    var rect = host.getBoundingClientRect();
    var dpr = Math.max(1, window.devicePixelRatio || 1);
    canvas.width = Math.round(rect.width * dpr);
    canvas.height = Math.round(rect.height * dpr);
    canvas.style.width = rect.width + 'px';
    canvas.style.height = rect.height + 'px';
    var ctx = canvas.getContext('2d');
    var phase = 0, ticks = 0;
    function frame() {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.save();
      ctx.scale(dpr, dpr);
      wins.slice(0, 28).forEach(function (win, index) {
        var path = PAYLINES[win.line - 1];
        var points = [];
        var order = win.direction === 'left' ? [0,1,2,3,4] : [4,3,2,1,0];
        order.forEach(function (reel) {
          var row = path[reel];
          var cell = host.querySelector('[data-reel="' + reel + '"][data-row="' + row + '"]');
          if (!cell) return;
          var box = cell.getBoundingClientRect();
          points.push({ x: box.left - rect.left + box.width / 2, y: box.top - rect.top + box.height / 2 });
        });
        if (points.length !== 5) return;
        var hue = (index * 37 + 42) % 360;
        ctx.beginPath();
        ctx.moveTo(points[0].x, points[0].y);
        for (var i = 1; i < points.length; i++) ctx.lineTo(points[i].x, points[i].y);
        ctx.strokeStyle = index < 3 ? 'rgba(255,230,142,.96)' : 'hsla(' + hue + ',100%,67%,.78)';
        ctx.lineWidth = index < 3 ? 3.4 : 2.2;
        ctx.shadowColor = index < 3 ? 'rgba(255,175,46,.95)' : 'hsla(' + hue + ',100%,55%,.8)';
        ctx.shadowBlur = index < 3 ? 13 : 7;
        ctx.setLineDash([9, 7]);
        ctx.lineDashOffset = -phase - index * 3;
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.shadowBlur = 0;
        points.forEach(function (p) {
          ctx.beginPath();
          ctx.arc(p.x, p.y, index < 3 ? 4 : 2.5, 0, Math.PI * 2);
          ctx.fillStyle = '#fff1be';
          ctx.fill();
        });

        // A traveling spark follows the winning path, like the light tracer
        // shown in the reference game, while the dashed line keeps moving.
        var progress = (ticks / 58 + index * 0.17) % 1;
        var segment = progress * (points.length - 1);
        var segmentIndex = Math.min(points.length - 2, Math.floor(segment));
        var segmentMix = segment - segmentIndex;
        var from = points[segmentIndex], to = points[segmentIndex + 1];
        var sparkX = from.x + (to.x - from.x) * segmentMix;
        var sparkY = from.y + (to.y - from.y) * segmentMix;
        ctx.beginPath();
        ctx.arc(sparkX, sparkY, index < 3 ? 5 : 3.5, 0, Math.PI * 2);
        ctx.fillStyle = '#fff8d4';
        ctx.shadowColor = '#ffc24d';
        ctx.shadowBlur = 17;
        ctx.fill();
        ctx.shadowBlur = 0;
      });
      ctx.restore();
      phase += 1.1;
      ticks++;
      if (ticks < 118) lineAnimationFrame = requestAnimationFrame(frame);
      else lineAnimationFrame = 0;
    }
    lineAnimationFrame = requestAnimationFrame(frame);
  }
  function populatePaytable(host) {
    if (!host) return;
    host.innerHTML = '';
    SYMBOLS.filter(function (s) { return !!s.pays; }).forEach(function (symbol) {
      var row = document.createElement('div');
      row.className = 'dw-pay-row';
      var art = document.createElement('div');
      art.className = 'dw-pay-symbol';
      if (symbol.id === 'dragon') art.classList.add('wild');
      art.style.backgroundPosition = symbolPosition(symbol);
      var name = document.createElement('div');
      name.className = 'dw-pay-name';
      name.textContent = symbol.name;
      var values = document.createElement('div');
      values.className = 'dw-pay-values';
      [5,4,3].forEach(function (n) {
        var item = document.createElement('span');
        var small = document.createElement('small');
        var strong = document.createElement('b');
        small.textContent = '×' + n;
        strong.textContent = fmt(symbol.pays[n]);
        item.appendChild(small);
        item.appendChild(strong);
        values.appendChild(item);
      });
      row.appendChild(art);
      row.appendChild(name);
      row.appendChild(values);
      host.appendChild(row);
    });
  }
  function renderPaytable() {
    populatePaytable($('dw-paytable-list'));
    populatePaytable($('dw-paytable-list-full'));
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
  function renderOdds() {
    var host = $('dw-odds');
    if (!host) return;
    host.innerHTML = '';
    SYMBOLS.forEach(function (symbol) {
      var row = document.createElement('div');
      row.className = 'dw-odds-row';
      var label = document.createElement('span');
      label.textContent = symbol.name;
      var chance = document.createElement('b');
      chance.textContent = (symbol.weight / 10).toFixed(1) + '%';
      row.appendChild(label);
      row.appendChild(chance);
      host.appendChild(row);
    });
  }
  function renderHistory() {
    var rows = (stats.rounds || []).slice(0, 8);
    ['dw-history', 'dw-history-full'].forEach(function (id) {
      var host = $(id);
      if (!host) return;
      host.innerHTML = '';
      if (!rows.length) {
        var empty = document.createElement('div');
        empty.className = 'dw-empty-history';
        empty.textContent = 'История пока пуста. Сделайте первый спин!';
        host.appendChild(empty);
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
        if (r.payout) payout.className = 'positive';
        row.appendChild(title);
        row.appendChild(stake);
        row.appendChild(payout);
        host.appendChild(row);
      });
    });
  }
  function setText(id, value) {
    var el = $(id);
    if (el) el.textContent = String(value);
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
  function updateUI() {
    balance = RC.getBalance();
    setText('dw-balance-top', fmt(balance));
    setText('dw-balance', fmt(balance));
    setText('dw-bet-value', fmt(bet));
    setText('dw-line-bet', fmt((freeSpins > 0 ? freeBet : bet) / 50));
    setText('dw-free-mini-count', freeSpins > 0 ? freeSpins + ' SPINS' : '3+');
    var banner = $('dw-free-banner');
    if (banner) {
      banner.hidden = freeSpins <= 0;
      if (freeSpins > 0) {
        setText('dw-free-count', freeSpins);
        setText('dw-free-wilds', freeWilds);
      }
    }
    var spin = $('dw-spin');
    if (spin) {
      spin.disabled = busy || (freeSpins <= 0 && balance < bet);
      spin.classList.toggle('is-busy', busy);
      spin.innerHTML = busy ? '<span class="dw-spin-ring"></span><span class="dw-spin-arrow">↻</span><b>SPINNING</b>' :
        freeSpins > 0 ? '<span class="dw-spin-ring"></span><span class="dw-spin-arrow">↻</span><b>FREE SPIN</b>' :
        '<span class="dw-spin-ring"></span><span class="dw-spin-arrow">↻</span><b>SPIN</b>';
    }
    document.querySelectorAll('#screen-dragonwild .dw-bet-preset').forEach(function (button) {
      button.classList.toggle('active', Number(button.getAttribute('data-bet')) === bet);
      button.disabled = busy || freeSpins > 0;
    });
    document.querySelectorAll('#screen-dragonwild .dw-step-btn').forEach(function (button) {
      button.disabled = busy || freeSpins > 0;
    });
    var auto = $('dw-auto');
    if (auto) {
      auto.classList.toggle('active', autoActive);
      auto.textContent = autoActive ? 'STOP ' + autoRemaining : 'AUTO';
      auto.disabled = busy && !autoActive;
    }
    var turboBtn = $('dw-turbo');
    if (turboBtn) turboBtn.classList.toggle('active', turbo);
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
  function adjustBet(direction) {
    var index = betSteps.indexOf(bet);
    if (index < 0) {
      index = 0;
      for (var i = 0; i < betSteps.length; i++) if (betSteps[i] <= bet) index = i;
    }
    setBet(betSteps[Math.max(0, Math.min(betSteps.length - 1, index + direction))]);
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
    stats.rounds.unshift({ stake: stake, payout: payout, free: !!free, lines: winCount, ts: Date.now() });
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
  function setResult(message, win) {
    var el = $('dw-result');
    if (!el) return;
    el.innerHTML = '<span class="dw-result-flare">✦</span><span></span><span class="dw-result-flare">✦</span>';
    el.children[1].textContent = message;
    el.classList.toggle('is-win', !!win);
  }
  function showBonus(bonus) {
    queuedBonus = null;
    setText('dw-bonus-spins', bonus.spins);
    var overlay = $('dw-bonus-overlay');
    if (overlay) overlay.hidden = false;
    if (window.RCSfx) RCSfx.play('slotBonus');
  }
  function closeBonus() {
    var overlay = $('dw-bonus-overlay');
    if (overlay) overlay.hidden = true;
    if (freeSpins > 0) scheduleNextSpin(true);
  }
  function stopWinAnimation() {
    if (winAutoTimer) clearTimeout(winAutoTimer);
    winAutoTimer = 0;
    if (winParticleFrame) cancelAnimationFrame(winParticleFrame);
    if (winCounterFrame) cancelAnimationFrame(winCounterFrame);
    winParticleFrame = 0;
    winCounterFrame = 0;
    var canvas = $('dw-win-particles');
    if (canvas) {
      var context = canvas.getContext('2d');
      if (context) context.clearRect(0, 0, canvas.width, canvas.height);
    }
  }
  function animateWinCounter(amount) {
    var target = $('dw-big-win-amount');
    if (!target) return;
    var started = performance.now();
    var duration = 1050;
    function tick(now) {
      var progress = Math.min(1, (now - started) / duration);
      var eased = 1 - Math.pow(1 - progress, 3);
      target.textContent = fmt(Math.round(amount * eased));
      if (progress < 1) winCounterFrame = requestAnimationFrame(tick);
      else winCounterFrame = 0;
    }
    winCounterFrame = requestAnimationFrame(tick);
  }
  function launchWinParticles() {
    var canvas = $('dw-win-particles');
    var overlay = $('dw-big-win');
    if (!canvas || !overlay) return;
    var reduced = false;
    try { reduced = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches); } catch (e) {}
    if (reduced) return;
    var context = canvas.getContext('2d');
    if (!context) return;
    var width = Math.max(1, window.innerWidth || ROOT.clientWidth || 1);
    var height = Math.max(1, window.innerHeight || ROOT.clientHeight || 1);
    var dpr = Math.min(2, Math.max(1, window.devicePixelRatio || 1));
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    canvas.style.width = width + 'px';
    canvas.style.height = height + 'px';
    context.setTransform(dpr, 0, 0, dpr, 0, 0);
    var particles = [];
    var colors = ['#fff6d0', '#ffd46d', '#ffb343', '#ff7d32', '#fff0a7'];
    var bursts = [
      { x: width * 0.5, y: height * 0.49 },
      { x: width * 0.22, y: height * 0.58 },
      { x: width * 0.78, y: height * 0.58 }
    ];
    bursts.forEach(function (origin, burstIndex) {
      for (var i = 0; i < 48; i++) {
        var angle = Math.random() * Math.PI * 2;
        var speed = 1.6 + Math.random() * (burstIndex === 0 ? 7.5 : 5.5);
        particles.push({
          x: origin.x, y: origin.y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed - (1.2 + Math.random() * 1.4),
          gravity: 0.045 + Math.random() * 0.055,
          size: 1.5 + Math.random() * 4.5,
          rotation: Math.random() * Math.PI,
          spin: (Math.random() - 0.5) * 0.18,
          life: 1500 + Math.random() * 1450,
          color: colors[Math.floor(Math.random() * colors.length)],
          coin: Math.random() < 0.26
        });
      }
    });
    for (var coin = 0; coin < 34; coin++) {
      particles.push({
        x: Math.random() * width, y: -Math.random() * height * 0.55,
        vx: (Math.random() - 0.5) * 1.4, vy: 1.7 + Math.random() * 3.5,
        gravity: 0.012, size: 3 + Math.random() * 4,
        rotation: Math.random() * Math.PI, spin: (Math.random() - 0.5) * 0.13,
        life: 2600, color: colors[Math.floor(Math.random() * colors.length)], coin: true
      });
    }
    var started = performance.now();
    function frame(now) {
      if (overlay.hidden) {
        context.clearRect(0, 0, width, height);
        winParticleFrame = 0;
        return;
      }
      var elapsed = now - started;
      context.clearRect(0, 0, width, height);
      particles.forEach(function (particle) {
        var fade = Math.max(0, 1 - elapsed / particle.life);
        if (fade <= 0) return;
        particle.x += particle.vx;
        particle.y += particle.vy;
        particle.vy += particle.gravity;
        particle.rotation += particle.spin;
        context.save();
        context.globalAlpha = fade;
        context.translate(particle.x, particle.y);
        context.rotate(particle.rotation);
        context.fillStyle = particle.color;
        context.shadowColor = particle.color;
        context.shadowBlur = particle.coin ? 11 : 7;
        if (particle.coin) {
          context.scale(1, 0.72);
          context.beginPath();
          context.arc(0, 0, particle.size, 0, Math.PI * 2);
          context.fill();
          context.strokeStyle = 'rgba(255,255,225,.8)';
          context.lineWidth = 1;
          context.stroke();
        } else {
          context.fillRect(-particle.size / 2, -particle.size * 1.6, particle.size, particle.size * 3.2);
        }
        context.restore();
      });
      if (elapsed < 3000) winParticleFrame = requestAnimationFrame(frame);
      else {
        context.clearRect(0, 0, width, height);
        winParticleFrame = 0;
      }
    }
    winParticleFrame = requestAnimationFrame(frame);
  }
  function showBigWin(amount, label, autoClose) {
    var overlay = $('dw-big-win');
    if (!overlay) return;
    stopWinAnimation();
    var title = label || 'BIG WIN';
    setText('dw-big-win-amount', '0');
    setText('dw-big-win-label', title);
    overlay.classList.remove('is-showing', 'is-mega-win', 'is-super-win');
    overlay.classList.toggle('is-mega-win', /MEGA|JACKPOT/.test(title));
    overlay.classList.toggle('is-super-win', /SUPER|BIG/.test(title));
    overlay.setAttribute('aria-label', title + ' +' + fmt(amount));
    overlay.hidden = false;
    void overlay.offsetWidth;
    overlay.classList.add('is-showing');
    animateWinCounter(amount);
    launchWinParticles();
    if (window.RCSfx) {
      var effect = /MEGA|JACKPOT/.test(title) ? 'slotJackpot' :
        /SUPER|BIG/.test(title) ? 'slotBigWin' : 'slotWin';
      RCSfx.play(effect);
    }
    if (autoClose) winAutoTimer = setTimeout(closeBigWin, 2700);
  }
  function closeBigWin() {
    stopWinAnimation();
    var overlay = $('dw-big-win');
    if (overlay) {
      overlay.classList.remove('is-showing', 'is-mega-win', 'is-super-win');
      overlay.hidden = true;
    }
    if (queuedBonus) {
      var bonus = queuedBonus;
      queuedBonus = null;
      showBonus(bonus);
    } else scheduleNextSpin(false);
  }
  function settle(grid, spinBet, isFree) {
    var evaluated = evaluateGrid(grid, spinBet);
    var wins = evaluated.wins;
    var total = evaluated.total;
    var frames = frameCount(grid);
    var jackpot = jackpotFor(frames, spinBet);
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

    renderGrid(grid, wins, false);
    lastWins = wins;
    var summary = [];
    if (wins.length) summary.push(wins.length + ' выигрышных линий');
    if (jackpot) summary.push(jackpot.name + ' +' + fmt(jackpot.amount));
    if (bonusAward) summary.push('FREE SPINS ×' + bonusAward.spins);
    if (total > 0) {
      lastMessage = 'ВЫИГРЫШ +' + fmt(total) + (summary.length ? ' · ' + summary.join(' · ') : '');
    } else {
      lastMessage = isFree ? 'Бесплатное вращение завершено.' : 'Без выигрыша в этот раз — можно попробовать ещё.';
    }
    setResult(lastMessage, total > 0 || !!bonusAward);
    setText('dw-win-total', fmt(total));
    setText('dw-win-total-dock', fmt(total));
    setText('dw-win-status', jackpot ? jackpot.name : wins.length ? wins.length + ' WINNING LINES' : 'GOOD LUCK!');
    setText('dw-win-lines', wins.length ? wins.map(function (w) {
      return (w.direction === 'left' ? 'L' : 'R') + w.line + ' · ' + w.symbol.name + ' ×' + w.count + ' · ' + fmt(w.amount);
    }).join('   /   ') : 'Нет выигрышных линий');
    if (total > 0) RC.setBalance(RC.getBalance() + total);
    if (!isFree && window.RCWallet && RCWallet.setPending) RCWallet.setPending('dragonwild', 0, false);
    addHistory(isFree ? 0 : spinBet, total, isFree, wins.length);
    updateUI();

    if (total > 0) {
      if (bonusAward) queuedBonus = bonusAward;
      var winLabel = jackpot ? jackpot.name :
        total >= spinBet * 100 ? 'MEGA WIN' :
        total >= spinBet * 25 ? 'SUPER WIN' :
        total >= spinBet * 10 ? 'BIG WIN' :
        total >= spinBet * 4 ? 'NICE WIN' : 'WIN';
      var holdWinMoment = !!jackpot || total >= spinBet * 10;
      showBigWin(total, winLabel, !holdWinMoment);
    } else if (bonusAward) {
      showBonus(bonusAward);
    }
    if (total > 0 && window.RC && RC.toast) RC.toast('Dragon Wild: выигрыш +' + fmt(total));
    if (total <= 0 && !bonusAward) scheduleNextSpin(isFree);
  }
  function scheduleNextSpin(wasBonus) {
    if (autoTimer) clearTimeout(autoTimer);
    var continueBonus = freeSpins > 0;
    var continueAuto = autoActive && autoRemaining > 0;
    if (!continueBonus && !continueAuto) {
      if (autoActive && autoRemaining <= 0) autoActive = false;
      updateUI();
      return;
    }
    autoTimer = setTimeout(function () {
      autoTimer = 0;
      if (!busy && (freeSpins > 0 || (autoActive && autoRemaining > 0))) spin();
    }, turbo ? 260 : 820);
  }
  function spin() {
    if (busy) return;
    var isFree = freeSpins > 0;
    var spinBet = isFree ? freeBet : bet;
    var before = RC.getBalance();
    if (!isFree && before < spinBet) {
      if (autoActive) { autoActive = false; autoRemaining = 0; updateUI(); }
      if (RC.toast) RC.toast('Недостаточно игровых кредитов для спина');
      return;
    }
    if (!isFree) {
      RC.setBalance(before - spinBet);
      if (window.RCWallet && RCWallet.setPending) RCWallet.setPending('dragonwild', spinBet, true, before - spinBet);
      if (autoActive) autoRemaining = Math.max(0, autoRemaining - 1);
    } else {
      freeSpins = Math.max(0, freeSpins - 1);
      saveSession();
    }
    busy = true;
    updateUI();
    var machine = ROOT.querySelector('.dw-machine-rim');
    if (machine) machine.classList.add('is-running');
    if (window.RCSfx) RCSfx.play('slotSpin');
    var grid = makeGrid(isFree);
    currentGrid = grid;
    setResult(isFree ? 'DRAGON FREE SPIN…' : 'БАРАБАНЫ ВРАЩАЮТСЯ…', false);
    renderGrid(grid, [], true);

    spinTimers.forEach(function (timer) { clearTimeout(timer); });
    spinTimers = [];
    var startDelay = turbo ? 320 : 820;
    var reelStep = turbo ? 112 : 178;
    for (var reel = 0; reel < 5; reel++) {
      (function (index) {
        spinTimers.push(setTimeout(function () {
          var finalBrake = stopReel(index);
          if (window.RCSfx) RCSfx.play('slotReelStop');
          if (index === 4) {
            spinTimers.push(setTimeout(function () {
              busy = false;
              if (machine) machine.classList.remove('is-running');
              settle(grid, spinBet, isFree);
            }, finalBrake + 140));
          }
        }, startDelay + index * reelStep));
      })(reel);
    }
  }
  function toggleAuto() {
    if (busy && !autoActive) return;
    if (autoActive) {
      autoActive = false;
      autoRemaining = 0;
      if (autoTimer) clearTimeout(autoTimer);
      autoTimer = 0;
      updateUI();
      return;
    }
    autoActive = true;
    autoRemaining = 10;
    updateUI();
    if (!busy) spin();
  }
  function toggleTurbo() {
    turbo = !turbo;
    updateUI();
  }
  function maxBet() {
    var available = Math.min(100000, Math.floor(RC.getBalance() / 50) * 50);
    if (available >= 50) setBet(available);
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
    autoActive = false;
    autoRemaining = 0;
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
    adjustBet: adjustBet,
    showTab: showTab,
    toggleAuto: toggleAuto,
    toggleTurbo: toggleTurbo,
    maxBet: maxBet,
    closeBonus: closeBonus,
    closeBigWin: closeBigWin,
    resetStats: resetStats,
    updateUI: updateUI,
    destroy: function () { autoActive = false; autoRemaining = 0; if (autoTimer) clearTimeout(autoTimer); },
    getState: function () { return { bet: bet, freeSpins: freeSpins, stats: stats, rtp: RTP_ESTIMATE }; }
  };
})();