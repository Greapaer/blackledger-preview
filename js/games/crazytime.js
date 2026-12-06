(function () {
  'use strict';

  var ROOT = document.getElementById('screen-crazytime');
  if (!ROOT) return;

  var TX_KEY = 'crazytimeTxHistory';
  var STATS_KEY = 'crazytimeStats';
  var MIN_BET = 10;
  var MAX_BET = 50000;
  var CHIP_VALUES = [10, 50, 100, 500, 1000, 5000];
  var MAIN_SPIN_MS = 6000;
  var TOP_SLOT_SPIN_MS = 3500;
  var TOP_SLOT_MULTIPLIERS = [1, 2, 3, 4, 5, 7, 10, 15, 20];
  var bonusWheelAngle = 0;

  // 54 positions in the characteristic Crazy Time order.
  var MAIN_WHEEL_ORDER = [
    'Crazy Time','1','2','5','1','2','Pachinko','1','5','1','2','1','Coin Flip','1','2','1','10','2','Cash Hunt',
    '1','2','1','5','1','Coin Flip','1','5','2','10','1','Pachinko','1','2','5','1','2','Coin Flip',
    '1','10','1','5','1','Cash Hunt','1','2','5','1','2','Coin Flip','2','1','10','2','1'
  ];
  var WHEEL_COLORS = {
    '1': '#9dd7e8', '2': '#f5c52f', '5': '#efa0b7', '10': '#b5a0d4',
    'Coin Flip': '#182b86', 'Cash Hunt': '#18753f', 'Pachinko': '#a52e8c', 'Crazy Time': '#c8342d'
  };
  var WHEEL_SEGMENTS = MAIN_WHEEL_ORDER.map(function (id) {
    return { id: id, num: /^\d+$/.test(id) ? Number(id) : null, label: id, color: WHEEL_COLORS[id] };
  });

  var ZONES = [
    { id: '1', label: '1', sub: '1x', color: '#9dd7e8' },
    { id: '2', label: '2', sub: '2x', color: '#f5c52f' },
    { id: '5', label: '5', sub: '5x', color: '#efa0b7' },
    { id: '10', label: '10', sub: '10x', color: '#b5a0d4' },
    { id: 'Coin Flip', label: 'Coin Flip', sub: '2–100x', color: '#3855b8' },
    { id: 'Cash Hunt', label: 'Cash Hunt', sub: '5–500x', color: '#269451' },
    { id: 'Pachinko', label: 'Pachinko', sub: '2–400x', color: '#c34aa9' },
    { id: 'Crazy Time', label: 'Crazy Time', sub: '15–400x', color: '#e4544a' }
  ];

  var PACHINKO_SLOTS = [2, 3, 4, 5, 7, 10, 15, 20, 25, 30, 40, 50, 75, 100, 200, 400];
  var CASH_MULTIPLIERS = [5, 7, 10, 15, 20, 25, 30, 40, 50, 75, 100, 150, 200, 250, 300, 400, 500];
  var COIN_MULTIPLIERS = [2, 3, 5, 7, 10, 15, 20, 25, 50, 75, 100];
  var CRAZY_TIME_MULTIPLIERS = [15, 20, 25, 30, 40, 50, 75, 100, 150, 200, 300, 400];

  var balance = (window.RCWallet ? RCWallet.getBalance() : 0);
  window.addEventListener('rc:balance', function (e) { balance = e.detail; try { updateUI(); } catch (err) {} });

  var bets = {};
  var betStacks = {};
  var selectedZone = null;
  var selectedChip = 100;
  var lastBets = null;
  var lastBetStacks = null;
  var lastWin = 0;
  var spinning = false;
  var inBonus = false;
  var roundCredit = 0;
  var roundRecorded = false;
  var wheelAngle = 0;
  var stats = loadStats();
  var txHistory = (function () { try { return JSON.parse(localStorage.getItem(TX_KEY) || '[]'); } catch (e) { return []; } })();

  var statsDefaults = { games: 0, wins: 0, losses: 0, pushes: 0, pnl: 0, totalWon: 0, totalLost: 0, maxWin: 0, bonusPlays: 0 };
  stats = Object.assign({}, statsDefaults, stats || {});
  // Detailed round history is intentionally disabled in Crazy Time.
  if (Object.prototype.hasOwnProperty.call(stats, 'history')) delete stats.history;

  // Keep the in-memory snapshot in sync with the profile-wide reset.
  window.addEventListener('rc:reset', function () {
    stats = Object.assign({}, statsDefaults);
    txHistory = [];
    try { renderStats(); } catch (e) {}
  });

  function $(id) { return document.getElementById(id); }
  function fmt(n) { return window.RC_FMT(n); }
  function fmtText(n) { return Number(n || 0).toLocaleString('de-DE', { maximumFractionDigits: 0 }); }
  function fmtCT(n) { return window.RC_FMT ? window.RC_FMT(n) : (Number(n || 0).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.') + (window.RC_CUR || '')); }
  function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  function rng(n) { return Math.floor(Math.random() * n); }
  function pick(arr) { return arr[rng(arr.length)]; }
  function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function totalBet() { return Object.keys(bets).reduce(function (a, k) { return a + (bets[k] || 0); }, 0); }
  function copy(obj) { var o = {}; Object.keys(obj).forEach(function (k) { o[k] = obj[k]; }); return o; }
  function copyBetStacks(source) {
    var result = {};
    Object.keys(source || {}).forEach(function (zone) { result[zone] = copy(source[zone] || {}); });
    return result;
  }
  function stackCount(stack) { return Object.keys(stack || {}).reduce(function (sum, key) { return sum + (Number(stack[key]) || 0); }, 0); }

  var CHIP_COLORS = { 10:'#aab8ca', 50:'#da485c', 100:'#328fd0', 500:'#28a36e', 1000:'#8954bf', 5000:'#d6a52e' };
  var ZONE_MARKS = { 'Coin Flip': '◉', 'Cash Hunt': '◎', 'Pachinko': '✺', 'Crazy Time': '★' };

  function zoneCardMarkup(z, amount, stack) {
    var chips = [];
    Object.keys(stack || {}).map(Number).sort(function (a, b) { return a - b; }).forEach(function (value) {
      for (var n = 0; n < (stack[value] || 0); n++) chips.push(value);
    });
    var visibleChips = chips.slice(-3);
    var chipStackHTML = visibleChips.map(function (value) {
      return '<i style="--chip-color:' + (CHIP_COLORS[value] || '#d6a52e') + '" title="Фишка ' + value + '">' + (value >= 1000 ? (value / 1000) + 'k' : value) + '</i>';
    }).join('');
    var hiddenChipCount = Math.max(0, chips.length - visibleChips.length);
    var mark = /^\d+$/.test(z.id) ? '' : '<span class="ct-zone-mark" aria-hidden="true">' + esc(ZONE_MARKS[z.id] || '✦') + '</span>';
    var slug = z.id.replace(/\s+/g, '-').toLowerCase();
    return mark +
      '<span class="ct-zone-label">' + esc(z.label) + '</span>' +
      '<span class="ct-zone-sub">' + esc(z.sub) + '</span>' +
      (amount ? '<span class="ct-zone-amount" id="ct-bet-' + slug + '">' + fmt(amount) + '</span>' : '') +
      (amount ? '<span class="ct-zone-chip-stack" aria-hidden="true">' + chipStackHTML + (hiddenChipCount ? '<b>+' + hiddenChipCount + '</b>' : '') + '</span>' : '') +
      '<span class="ct-zone-sheen" aria-hidden="true"></span>';
  }

  function loadStats() {
    try { return JSON.parse(localStorage.getItem(STATS_KEY) || '{}'); } catch (e) { return {}; }
  }
  function saveStats() {
    try { localStorage.setItem(STATS_KEY, JSON.stringify(stats)); } catch (e) {}
    try { if (window.RCWallet) RCWallet.markDirty(); } catch (e) {}
    try { if (window.RC) RC.markDirty(); } catch (e) {}
  }
  function recordTx(desc, amount) {
    try { if (window.RC) RC.markDirty(); } catch (e) {}
    txHistory.unshift({ desc: desc, amount: amount, ts: Date.now() });
    if (txHistory.length > 150) txHistory = txHistory.slice(0, 150);
    try { localStorage.setItem(TX_KEY, JSON.stringify(txHistory)); } catch (e) {}
    try { if (window.RCWallet) RCWallet.markDirty(); } catch (e) {}
  }

  // ------------------------------------------------------------ balance
  function setBalance(v) {
    balance = Math.max(0, Math.floor(v));
    try { if (window.RCWallet) RCWallet.setBalance(balance); } catch (e) {}
    updateUI();
  }
  function credit(amount, desc) {
    amount = Math.floor(amount || 0);
    if (amount <= 0) return;
    setBalance(RCWallet.getBalance() + amount);
    recordTx(desc || 'Crazy Time — выплата', amount);
    if (spinning) roundCredit += amount;
  }
  function syncPending(amount, opened, baseline, info) {
    try { if (window.RCWallet) RCWallet.setPending('crazytime', amount, opened, baseline, info); } catch (e) {}
  }

  // ------------------------------------------------------------ wheel
  function segmentAngle(i) { return 360 / WHEEL_SEGMENTS.length; }
  function slotCenterDeg(i) { return i * segmentAngle(i) + segmentAngle(i) / 2; }

  function buildWheelSVG() {
    var svg = $('ct-wheelSvg');
    if (!svg) return;
    var total = WHEEL_SEGMENTS.length, cx = 300, cy = 300, r = 274, innerR = 98;
    var slice = 2 * Math.PI / total;
    var paths = '', labels = '', lights = '', pins = '', dividers = '';
    var numberPlateColors = { '1':'#294f5c', '2':'#6b4c16', '5':'#633846', '10':'#50406f' };
    var shortNames = {
      'Coin Flip': 'COIN FLIP',
      'Cash Hunt': 'CASH HUNT',
      'Pachinko': 'PACHINKO',
      'Crazy Time': 'CRAZY TIME'
    };
    function polar(radius, angle) {
      return { x: cx + radius * Math.cos(angle), y: cy + radius * Math.sin(angle) };
    }
    var defs = '<defs>' +
      '<linearGradient id="ctWheelGold" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff5b4"/><stop offset=".18" stop-color="#a56b20"/><stop offset=".38" stop-color="#ffe89a"/><stop offset=".62" stop-color="#81501b"/><stop offset=".82" stop-color="#f9d96d"/><stop offset="1" stop-color="#6c431b"/></linearGradient>' +
      '<linearGradient id="ctWheelSheen" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".25"/><stop offset=".45" stop-color="#fff" stop-opacity=".02"/><stop offset="1" stop-color="#050817" stop-opacity=".2"/></linearGradient>' +
      '<radialGradient id="ctWheelInner"><stop offset="0" stop-color="#26365b"/><stop offset=".68" stop-color="#0c1730"/><stop offset="1" stop-color="#060a18"/></radialGradient>' +
      '<radialGradient id="ctWheelLamp"><stop offset="0" stop-color="#fff8ce"/><stop offset=".35" stop-color="#ffe17b"/><stop offset="1" stop-color="#a35f1e"/></radialGradient>' +
      '<filter id="ctWheelSoftGlow" x="-100%" y="-100%" width="300%" height="300%"><feGaussianBlur stdDeviation="3" result="blur"/><feMerge><feMergeNode in="blur"/><feMergeNode in="SourceGraphic"/></feMerge></filter>' +
      '</defs>';

    for (var i = 0; i < total; i++) {
      var sA = i * slice - Math.PI / 2 - slice / 2, eA = (i + 1) * slice - Math.PI / 2 - slice / 2;
      var p1 = polar(r, sA), p2 = polar(r, eA), q1 = polar(innerR, sA), q2 = polar(innerR, eA);
      var seg = WHEEL_SEGMENTS[i];
      var d = 'M' + q1.x.toFixed(2) + ',' + q1.y.toFixed(2) + ' L' + p1.x.toFixed(2) + ',' + p1.y.toFixed(2) + ' A' + r + ',' + r + ' 0 0,1 ' + p2.x.toFixed(2) + ',' + p2.y.toFixed(2) + ' L' + q2.x.toFixed(2) + ',' + q2.y.toFixed(2) + ' A' + innerR + ',' + innerR + ' 0 0,0 ' + q1.x.toFixed(2) + ',' + q1.y.toFixed(2) + ' Z';
      var fill = WHEEL_COLORS[seg.id] || '#9dd7e8';
      paths += '<path class="ct-wheel-sector" data-index="' + i + '" data-id="' + esc(seg.id) + '" d="' + d + '" fill="' + fill + '" stroke="rgba(255,255,255,.62)" stroke-width="1.25"/>';
      paths += '<path class="ct-wheel-sector-sheen" d="' + d + '" fill="url(#ctWheelSheen)" pointer-events="none"/>';

      var angleDeg = i * 360 / total;
      if (seg.num !== null) {
        var digitSize = seg.id === '10' ? 16 : 20;
        var plateColor = numberPlateColors[seg.id] || '#17233b';
        var plateEdge = WHEEL_COLORS[seg.id] || '#fff0c1';
        labels += '<g transform="rotate(' + angleDeg.toFixed(3) + ',' + cx + ',' + cy + ')">' +
          '<path d="M284 40 L316 40 L316 75 L300 87 L284 75 Z" fill="' + plateColor + '" stroke="' + plateEdge + '" stroke-width="2" filter="url(#ctWheelSoftGlow)"/>' +
          '<path d="M288 44 L312 44 L312 72 L300 80 L288 72 Z" fill="rgba(255,255,255,.08)" stroke="rgba(255,255,255,.22)" stroke-width=".7"/>' +
          '<text x="300" y="67" text-anchor="middle" dominant-baseline="middle" fill="#f7f4e9" font-size="' + digitSize + '" font-weight="800" font-family="Playfair Display,serif" stroke="rgba(0,0,0,.7)" stroke-width="1.25" paint-order="stroke">' + esc(seg.id) + '</text>' +
          '</g>';
      } else {
        var name = shortNames[seg.id] || seg.id.toUpperCase();
        var bonusColor = seg.id === 'Cash Hunt' ? '#fff1aa' : (seg.id === 'Crazy Time' ? '#fff0d4' : '#fff3bd');
        labels += '<g transform="rotate(' + angleDeg.toFixed(3) + ',' + cx + ',' + cy + ')">' +
          '<path d="M289 30 Q300 24 311 30 L311 178 Q300 184 289 178 Z" fill="rgba(8,12,30,.22)" stroke="rgba(255,239,180,.58)" stroke-width="1.2"/>' +
          '<text x="300" y="104" transform="rotate(-90,300,104)" text-anchor="middle" dominant-baseline="middle" fill="' + bonusColor + '" font-size="14" textLength="148" lengthAdjust="spacingAndGlyphs" font-weight="950" letter-spacing=".55" font-family="Inter,Arial,sans-serif" stroke="rgba(0,0,0,.9)" stroke-width="1.1" paint-order="stroke">' + esc(name) + '</text>' +
          '</g>';
      }

      var tick = polar(282, sA);
      dividers += '<line x1="' + q1.x.toFixed(2) + '" y1="' + q1.y.toFixed(2) + '" x2="' + p1.x.toFixed(2) + '" y2="' + p1.y.toFixed(2) + '" stroke="rgba(255,248,218,.75)" stroke-width="1.3"/>';
      pins += '<circle cx="' + tick.x.toFixed(2) + '" cy="' + tick.y.toFixed(2) + '" r="3.15" fill="url(#ctWheelLamp)" stroke="#6e491d" stroke-width="1"/>';
      var lamp = polar(291, i * slice - Math.PI / 2);
      lights += '<circle class="ct-wheel-lamp" style="--lamp-delay:' + ((i % 9) * -0.13).toFixed(2) + 's" cx="' + lamp.x.toFixed(2) + '" cy="' + lamp.y.toFixed(2) + '" r="2.45" fill="#fff0a8" filter="url(#ctWheelSoftGlow)"/>';
    }

    var ornaments = '';
    for (var j = 0; j < 24; j++) {
      var a = j * Math.PI * 2 / 24;
      var p = polar(103, a);
      ornaments += '<circle cx="' + p.x.toFixed(2) + '" cy="' + p.y.toFixed(2) + '" r="1.9" fill="#f8d978" opacity=".8"/>';
    }

    svg.innerHTML = defs +
      '<circle cx="300" cy="300" r="298" fill="#080e1d" stroke="url(#ctWheelGold)" stroke-width="5"/>' +
      '<circle cx="300" cy="300" r="290" fill="none" stroke="#080b16" stroke-width="5"/>' +
      '<circle cx="300" cy="300" r="280" fill="none" stroke="url(#ctWheelGold)" stroke-width="5"/>' +
      paths + dividers + labels +
      '<circle cx="300" cy="300" r="103" fill="url(#ctWheelInner)" stroke="url(#ctWheelGold)" stroke-width="4"/>' +
      '<circle cx="300" cy="300" r="94" fill="none" stroke="rgba(255,238,172,.56)" stroke-width="1.7" stroke-dasharray="3 4"/>' +
      ornaments + pins + lights +
      '<circle cx="300" cy="300" r="86" fill="none" stroke="rgba(255,255,255,.16)" stroke-width="1"/>';
    svg.style.transform = 'rotate(' + wheelAngle + 'deg)';
  }

  async function spinWheelTo(segment) {
    var svg = $('ct-wheelSvg');
    if (!svg) return;
    var total = WHEEL_SEGMENTS.length;
    var idx = WHEEL_SEGMENTS.indexOf(segment);
    if (idx < 0) idx = rng(total);
    var sliceDeg = 360 / total;
    var targetMod = (360 - (idx * sliceDeg) % 360 + 360) % 360;
    var currentMod = ((wheelAngle % 360) + 360) % 360;
    var diff = (targetMod - currentMod + 360) % 360;
    var dur = MAIN_SPIN_MS / 1000;
    var wheelWrap = $('ct-wheelWrap');
    if (wheelWrap) wheelWrap.classList.add('is-spinning');
    wheelAngle += 6 * 360 + diff;
    svg.style.transition = 'transform ' + dur + 's cubic-bezier(.17,.67,.12,.99)';
    svg.style.transform = 'rotate(' + wheelAngle + 'deg)';
    await sleep(MAIN_SPIN_MS);
    if (wheelWrap) wheelWrap.classList.remove('is-spinning');
  }

  async function spinTopSlotWheel() {
    var overlay = $('ct-multiplierWheelOverlay');
    var disc = $('ct-bonusWheelDisc');
    var targetEl = $('ct-bonusWheelTarget');
    var multiplierEl = $('ct-bonusWheelMultiplier');
    var statusEl = $('ct-bonusWheelStatus');
    var legacyTarget = $('ct-topSlotTarget');
    var legacyMultiplier = $('ct-topSlotMultiplier');
    var resultEl = $('ct-topSlotResult');
    var target = pick(ZONES);
    var multiplier = pick(TOP_SLOT_MULTIPLIERS);
    var index = ZONES.indexOf(target);
    if (overlay) { overlay.hidden = false; overlay.classList.remove('is-leaving','is-locked'); void overlay.offsetWidth; overlay.classList.add('is-open'); }
    if (statusEl) statusEl.textContent = 'Дополнительное колесо выбирает бонус…';
    if (resultEl) resultEl.textContent = 'Бонусное колесо вращается вместе с основным';
    if (legacyTarget) legacyTarget.textContent = target.label;
    if (legacyMultiplier) legacyMultiplier.textContent = multiplier + 'x';
    if (targetEl) targetEl.textContent = 'ВЫБИРАЕТСЯ ЦЕЛЬ…';
    if (multiplierEl) multiplierEl.textContent = '—';
    if (disc) {
      var slice = 360 / ZONES.length;
      var targetMod = (360 - (index * slice) + 360) % 360;
      var currentMod = ((bonusWheelAngle % 360) + 360) % 360;
      var diff = (targetMod - currentMod + 360) % 360;
      bonusWheelAngle += 7 * 360 + diff;
      disc.style.transition = 'none';
      disc.style.transform = 'rotate(' + (((bonusWheelAngle - 7 * 360 - diff) % 360 + 360) % 360) + 'deg)';
      void disc.offsetWidth;
      disc.style.transition = 'transform ' + (TOP_SLOT_SPIN_MS / 1000) + 's cubic-bezier(.12,.67,.08,1)';
      disc.style.transform = 'rotate(' + bonusWheelAngle + 'deg)';
    }
    // Keep the selected result stable while the wheel animation completes.
    await sleep(TOP_SLOT_SPIN_MS);
    if (targetEl) targetEl.textContent = 'ЦЕЛЬ: ' + target.label.toUpperCase();
    if (multiplierEl) multiplierEl.textContent = multiplier + '×';
    if (statusEl) statusEl.textContent = 'Цель и множитель зафиксированы';
    if (resultEl) resultEl.textContent = 'TOP SLOT · ' + target.label + ' × ' + multiplier + '×';
    if (overlay) overlay.classList.add('is-locked');
    return { target: target.id, multiplier: multiplier };
  }

  function setMultiplier(val) { var el = $('ct-multiplier'); if (el) el.textContent = val + 'x'; }

  // ------------------------------------------------------------ bets
  function renderBets() {
    var numberGrid = $('ct-numberZones');
    var bonusGrid = $('ct-bonusZones');
    if (!numberGrid || !bonusGrid) return;
    numberGrid.innerHTML = '';
    bonusGrid.innerHTML = '';

    var numberOrder = ['1', '2', '5', '10'];
    var bonusOrder = ['Coin Flip', 'Pachinko', 'Cash Hunt', 'Crazy Time'];

    function addZoneCard(zoneId, target) {
      var z = ZONES.find(function (zone) { return zone.id === zoneId; });
      if (!z) return;
      var amount = bets[z.id] || 0;
      var card = document.createElement('button');
      card.type = 'button';
      card.className = 'ct-zone ct-zone-' + z.id.replace(/\s+/g, '-').toLowerCase() +
        (selectedZone === z.id ? ' selected' : '') + (amount > 0 ? ' has-bet' : '');
      card.dataset.zone = z.id;
      card.setAttribute('aria-pressed', selectedZone === z.id ? 'true' : 'false');
      card.setAttribute('aria-label', z.label + (amount ? ' · ставка ' + fmtText(amount) : ' · поставить фишку ' + selectedChip));
      card.style.setProperty('--zone-color', z.color);
      card.innerHTML = zoneCardMarkup(z, amount, betStacks[z.id] || {});
      card.dataset.action = 'place-chip';
      card.disabled = spinning || inBonus;
      target.appendChild(card);
    }

    numberOrder.forEach(function (id) { addZoneCard(id, numberGrid); });
    bonusOrder.forEach(function (id) { addZoneCard(id, bonusGrid); });
    renderChipTray();
    syncControls();
  }


  function findZoneCard(zone) {
    var cards = ROOT.querySelectorAll('.ct-zone[data-zone]');
    for (var i = 0; i < cards.length; i++) {
      if (cards[i].dataset.zone === zone) return cards[i];
    }
    return null;
  }

  // Update the tapped card in place. Rebuilding the whole grid on every chip
  // removed the element under the finger and made rapid taps feel dead.
  function refreshBetCard(zone) {
    var card = findZoneCard(zone);
    var z = ZONES.find(function (item) { return item.id === zone; });
    if (!card || !z) return;
    var amount = bets[zone] || 0;
    card.classList.toggle('selected', selectedZone === zone);
    card.classList.toggle('has-bet', amount > 0);
    card.setAttribute('aria-pressed', selectedZone === zone ? 'true' : 'false');
    card.setAttribute('aria-label', z.label + (amount ? ' · ставка ' + fmtText(amount) : ' · поставить фишку ' + selectedChip));
    card.innerHTML = zoneCardMarkup(z, amount, betStacks[zone] || {});

    var all = ROOT.querySelectorAll('.ct-zone.selected');
    for (var i = 0; i < all.length; i++) {
      if (all[i] === card) continue;
      all[i].classList.remove('selected');
      all[i].setAttribute('aria-pressed', 'false');
    }
  }

  function handleBetGridClick(event) {
    var card = event.target && event.target.closest ? event.target.closest('button.ct-zone[data-zone]') : null;
    if (!card || !event.currentTarget.contains(card) || card.disabled) return;
    event.preventDefault();
    // Do not debounce real taps: each distinct click/touch is one chip placement.
    var zone = card.dataset.zone;
    // Immediate press feedback before the card values are refreshed.
    card.classList.add('tap-confirm');
    placeBet(zone);
  }

  function bindBetGrid() {
    var grid = $('ct-betGrid');
    if (!grid || grid.dataset.bound === '1') return;
    grid.dataset.bound = '1';
    grid.addEventListener('click', handleBetGridClick, { passive: false });
    grid.addEventListener('pointerdown', function (event) {
      var card = event.target && event.target.closest ? event.target.closest('.ct-zone') : null;
      if (card && !card.disabled) card.classList.add('is-pressed');
    }, { passive: true });
    ['pointerup','pointercancel','pointerleave'].forEach(function (type) {
      grid.addEventListener(type, function (event) {
        var cards = grid.querySelectorAll('.ct-zone.is-pressed');
        cards.forEach(function (card) { card.classList.remove('is-pressed'); });
      }, { passive: true });
    });
  }

  function renderChipTray() {
    var tray = $('ct-chipTray');
    var label = $('ct-selectedChipLabel');
    if (label) label.textContent = fmtText(selectedChip);
    if (tray) {
      var chips = tray.querySelectorAll('.ct-chip');
      chips.forEach(function (chip) {
        var value = Number(chip.dataset.chip);
        var enough = value <= RCWallet.getBalance() - totalBet();
        chip.classList.toggle('selected', value === selectedChip);
        chip.disabled = spinning || inBonus || !enough;
        chip.setAttribute('aria-pressed', value === selectedChip ? 'true' : 'false');
      });
    }
  }

  function selectChip(value) {
    value = Number(value);
    if (CHIP_VALUES.indexOf(value) === -1 || spinning || inBonus) return;
    if (value > RCWallet.getBalance() - totalBet()) { showToast('Недостаточно средств для этой фишки'); return; }
    selectedChip = value;
    renderChipTray();
    syncControls();
    playChip();
  }

  function selectZone(zone) {
    if (spinning || inBonus) return;
    selectedZone = zone;
    placeBet(zone);
  }

  function placeBet(zone, amount) {
    if (spinning || inBonus) return;
    var z = ZONES.find(function (item) { return item.id === zone; });
    if (!z) return;
    var amt = amount == null ? selectedChip : Number(amount);
    if (CHIP_VALUES.indexOf(amt) === -1 || amt < MIN_BET) { showToast('Выберите фишку'); return; }
    if ((bets[zone] || 0) + amt > MAX_BET) { showToast('Максимальная ставка на зону: ' + fmtText(MAX_BET)); return; }
    if (amt > RCWallet.getBalance() - totalBet()) { showToast('Недостаточно средств'); return; }
    bets[zone] = (bets[zone] || 0) + amt;
    betStacks[zone] = betStacks[zone] || {};
    betStacks[zone][amt] = (betStacks[zone][amt] || 0) + 1;
    selectedZone = zone;
    refreshBetCard(zone);
    renderChipTray();
    updateUI();
    var landed = findZoneCard(zone);
    if (landed) { landed.classList.remove('chip-landed'); void landed.offsetWidth; landed.classList.add('chip-landed'); }
    var sel = $('ct-selectedZone');
    if (sel) sel.textContent = 'Ставка на ' + zone + ' · всего ' + fmtText(bets[zone]);
    playChip();
    syncControls();
  }

  function setQuickBet(amt) { selectChip(amt); }
  function setBetMax() {
    var room = RCWallet.getBalance() - totalBet();
    var chosen = CHIP_VALUES.filter(function (value) { return value <= room; }).pop();
    if (chosen) selectChip(chosen); else showToast('Недостаточно средств');
  }
  function clearBet() {
    if (spinning || inBonus) return;
    bets = {}; betStacks = {}; selectedZone = null; lastWin = 0;
    renderBets(); updateUI();
    var sel = $('ct-selectedZone'); if (sel) sel.textContent = 'Выберите фишку, затем нажмите на нужную цифру или бонус.';
    syncControls();
  }

  function rebet() {
    if (spinning || inBonus || !lastBets) return;
    var total = Object.keys(lastBets).reduce(function (a, k) { return a + lastBets[k]; }, 0);
    if (total > RCWallet.getBalance()) { showToast('Недостаточно средств для повтора'); return; }
    bets = copy(lastBets);
    betStacks = copyBetStacks(lastBetStacks || {});
    // Backward compatibility for saved sessions with a bet total but no chip breakdown.
    Object.keys(bets).forEach(function (zone) {
      if (!betStacks[zone] || !stackCount(betStacks[zone])) betStacks[zone] = { [selectedChip]: 1 };
    });
    selectedZone = null; renderBets(); updateUI(); playChip();
  }

  // ------------------------------------------------------------ bonuses
  function showBonus(title, html, multiplier) {
    var ov = $('ct-bonusOverlay');
    var t = $('ct-bonusTitle'); var c = $('ct-bonusContent'); var r = $('ct-bonusResult'); var m = $('ct-bonusMultiplier');
    if (t) t.textContent = title;
    if (m) m.textContent = (multiplier || 1) + 'x';
    if (c) c.innerHTML = html;
    if (r) r.innerHTML = '';
    if (ov) { ov.hidden = false; ov.classList.add('open'); }
    inBonus = true; syncControls();
    window.__ctBonusPromise = new Promise(function (resolve) { window.__ctBonusResolve = resolve; });
  }
  function setBonusResult(html) { var r = $('ct-bonusResult'); if (r) r.innerHTML = html; }
  async function closeBonus() { var ov = $('ct-bonusOverlay'); if (ov) { ov.classList.remove('open'); ov.hidden = true; } inBonus = false; syncControls(); if (window.__ctBonusResolve) { var r = window.__ctBonusResolve; window.__ctBonusResolve = null; r(); } await sleep(120); }

  function renderPachinko(state) {
    var slots = state.values.map(function (value) {
      return '<div class="ct-pac-slot' + (value === 'DOUBLE' ? ' double' : '') + '">' + (value === 'DOUBLE' ? 'DOUBLE' : value + 'x') + '</div>';
    }).join('');
    var pegRows = [];
    for (var row = 0; row < 12; row++) {
      var count = row % 2 ? 15 : 14;
      var pegs = '';
      for (var col = 0; col < count; col++) pegs += '<i></i>';
      pegRows.push('<div class="ct-pac-peg-row">' + pegs + '</div>');
    }
    return '<div class="ct-pachinko">' +
      '<div class="ct-bonus-explain">PACHINKO · Шарик проходит через поле штырьков к одному из 16 слотов. DOUBLE удваивает все числовые значения и запускает новый бросок; цепочка продолжается, пока шарик не попадёт на числовой множитель. Максимум — 10 000x.</div>' +
      '<div class="ct-pac-board" id="ct-pacBoard"><div class="ct-pac-peg-field">' + pegRows.join('') + '</div><div class="ct-pac-slots" id="ct-pacSlots">' + slots + '</div><div class="ct-pac-ball" id="ct-pacBall"></div><div class="ct-pac-drop-light"></div></div>' +
      '<div class="ct-pac-status" id="ct-pacStatus">ШАРИК ГОТОВ К БРОСКУ</div></div>';
  }

  async function runPachinko(stake, topSlotMultiplier) {
    window.__ctPachinkoResult = 0;
    var baseValues = PACHINKO_SLOTS.slice();
    var values = baseValues.map(function (v) { return v * topSlotMultiplier; });
    values[rng(values.length)] = 'DOUBLE';
    var state = {
      stake: stake,
      topSlotMultiplier: topSlotMultiplier,
      baseValues: baseValues,
      values: values,
      doubleCount: 0,
      rescueUsed: false,
      dropping: false,
      finished: false,
      dropCount: 0
    };
    window.__ctPachinko = state;
    showBonus('Pachinko', renderPachinko(state), topSlotMultiplier);
    await sleep(650);
    await dropPachinko();
    return window.__ctBonusPromise;
  }

  function createPachinkoPath(boardWidth, boardHeight) {
    var lane = 4 + rng(10); // Drop zone begins above landing positions 4–13.
    var path = [];
    var rows = 12;
    for (var row = 0; row < rows; row++) {
      path.push({ x: (lane + .5) * boardWidth / 16, y: 18 + row * (boardHeight - 92) / rows });
      var delta = pick([-1, 0, 0, 1]);
      lane = Math.max(0, Math.min(15, lane + delta));
    }
    path.push({ x: (lane + .5) * boardWidth / 16, y: boardHeight - 43 });
    return { path: path, index: lane };
  }

  async function animatePachinkoDrop(board, ball) {
    if (!board || !ball) return rng(16);
    var width = board.clientWidth || 600;
    var height = board.clientHeight || 300;
    var generated = createPachinkoPath(width, height);
    var path = generated.path;
    for (var i = 0; i < path.length; i++) {
      ball.style.left = path[i].x + 'px';
      ball.style.top = path[i].y + 'px';
      ball.classList.add('in-flight');
      await sleep(i === path.length - 1 ? 180 : 82);
    }
    await sleep(120);
    return generated.index;
  }

  async function dropPachinko() {
    var state = window.__ctPachinko;
    if (!state || inBonus === false || state.finished || state.dropping) return;
    state.dropping = true;
    state.dropCount += 1;
    var slotsEl = $('ct-pacSlots'); var ball = $('ct-pacBall'); var board = $('ct-pacBoard');
    var status = $('ct-pacStatus');
    if (status) status.textContent = 'БРОСОК ' + state.dropCount + ' · ШАРИК В ПУТИ';
    var idx = await animatePachinkoDrop(board, ball);
    var slotValue = state.values[idx];
    var cells = slotsEl ? slotsEl.querySelectorAll('.ct-pac-slot') : [];
    for (var i = 0; i < cells.length; i++) cells[i].classList.remove('hit');
    if (cells[idx]) cells[idx].classList.add('hit');

    if (slotValue === 'DOUBLE') {
      state.doubleCount += 1;
      state.values = state.values.map(function (v) {
        return typeof v === 'number' ? Math.min(10000, v * 2) : v;
      });
      var allAtCap = state.values.filter(function (v) { return typeof v === 'number'; }).every(function (v) { return v >= 10000; });
      if (allAtCap) {
        state.values = state.values.map(function (v) { return v === 'DOUBLE' ? 10000 : v; });
      }
      if (slotsEl) slotsEl.innerHTML = state.values.map(function (v, i) {
        var isDouble = v === 'DOUBLE';
        return '<div class="ct-pac-slot' + (i === idx ? ' hit' : '') + (isDouble ? ' double' : '') + '">' + (isDouble ? 'DOUBLE' : v + 'x') + '</div>';
      }).join('');
      if (board) board.classList.add('doubled');
      setBonusResult(allAtCap
        ? '<b>DOUBLE · MAX 10 000x!</b> Все значения достигли лимита, DOUBLE заменён на 10 000x. Последний бросок…'
        : '<b>DOUBLE!</b> Все множители удвоены (' + state.doubleCount + '). Шарик возвращается наверх для следующего броска…');
      if (status) status.textContent = allAtCap ? 'MAX 10 000x · ФИНАЛЬНЫЙ БРОСОК' : 'DOUBLE ' + state.doubleCount + ' · ПОВТОРНЫЙ БРОСОК';
      state.dropping = false;
      await sleep(900);
      await dropPachinko();
      return;
    }

    // Rescue Drop: occasionally activated after landing on 2x, 3x or 4x.
    if (!state.rescueUsed && typeof slotValue === 'number' && slotValue <= 4 && rng(100) < 12) {
      state.rescueUsed = true;
      state.values = state.values.map(function (v) { return typeof v === 'number' && v < slotValue ? slotValue : v; });
      if (slotsEl) slotsEl.innerHTML = state.values.map(function (v, i) {
        var isDouble = v === 'DOUBLE';
        return '<div class="ct-pac-slot' + (i === idx ? ' hit rescue' : '') + (isDouble ? ' double' : '') + '">' + (isDouble ? 'DOUBLE' : v + 'x') + '</div>';
      }).join('');
      if (board) board.classList.add('rescued');
      setBonusResult('<b>RESCUE DROP!</b> Все значения ниже ' + slotValue + 'x повышены до ' + slotValue + 'x. Запускается ещё один бросок…');
      if (status) status.textContent = 'RESCUE DROP · ПОВТОРНЫЙ БРОСОК';
      state.dropping = false;
      await sleep(900);
      await dropPachinko();
      return;
    }

    state.finished = true;
    state.dropping = false;
    var payout = Math.floor(state.stake * (slotValue + 1)); // Odds plus return of the original stake.
    setBonusResult('Pachinko: <b>' + slotValue + 'x</b> · возврат исходной ставки включён · выплата <b>' + fmt(payout) + '</b>');
    if (status) status.textContent = 'РЕЗУЛЬТАТ · ' + slotValue + 'x';
    credit(payout, 'Crazy Time — Pachinko');
    window.__ctPachinkoResult = payout;
    await sleep(1700);
    await closeBonus();
  }

  function renderCashHunt(multipliers, revealed) {
    var symbols = ['✦', '◈', '♜', '✧', '★', '♛', '◉', '✺'];
    var cells = [];
    for (var i = 0; i < 108; i++) cells.push('<button class="ct-cash-cell" type="button" data-i="' + i + '" aria-label="Цель ' + (i + 1) + '">' + (revealed ? multipliers[i] + 'x' : symbols[i % symbols.length]) + '</button>');
    return '<div class="ct-cash-hunt"><div class="ct-bonus-explain">CASH HUNT · Запомните значения на стене, пока они открыты. Затем символы закроют их и перемешаются. Выберите одну цель до окончания таймера.</div><div class="ct-cash-countdown" id="ct-cashCountdown">ЗАПОМИНАЙТЕ МНОЖИТЕЛИ</div><div class="ct-cash-grid" id="ct-cashGrid">' + cells.join('') + '</div><div class="ct-cash-aim" id="ct-cashAim">⌖ ВЫБЕРИТЕ ЦЕЛЬ</div></div>';
  }

  async function runCashHunt(stake, topSlotMultiplier) {
    window.__ctCashResult = 0;
    var multipliers = [];
    for (var i = 0; i < 108; i++) multipliers.push(pick(CASH_MULTIPLIERS) * topSlotMultiplier);
    var state = { stake: stake, topSlotMultiplier: topSlotMultiplier, multipliers: multipliers, finished: false, seconds: 8 };
    window.__ctCash = state;
    showBonus('Cash Hunt', renderCashHunt(multipliers, true), topSlotMultiplier);
    await sleep(1500);
    if (state.finished) return window.__ctBonusPromise;
    for (var s = state.multipliers.length - 1; s > 0; s--) {
      var j = rng(s + 1); var t = state.multipliers[s]; state.multipliers[s] = state.multipliers[j]; state.multipliers[j] = t;
    }
    var grid = $('ct-cashGrid');
    var countdown = $('ct-cashCountdown');
    var aim = $('ct-cashAim');
    if (grid) {
      grid.classList.add('shuffling');
      grid.querySelectorAll('.ct-cash-cell').forEach(function (cell, idx) {
        cell.textContent = ['✦', '◈', '♜', '✧', '★', '♛', '◉', '✺'][idx % 8];
        cell.addEventListener('click', function () { pickCashHunt(parseInt(cell.dataset.i, 10)); }, { once: true });
      });
    }
    if (aim) aim.textContent = '⌖ НАВЕДИТЕ ПРИЦЕЛ И ВЫБЕРИТЕ ЯЧЕЙКУ';
    if (countdown) countdown.textContent = 'ПЕРЕМЕШИВАЕМ МНОЖИТЕЛИ…';
    await sleep(700);
    if (grid) grid.classList.remove('shuffling');
    for (var sec = state.seconds; sec > 0 && !state.finished; sec--) {
      if (countdown) countdown.textContent = 'ВЫБЕРИТЕ ЦЕЛЬ · ' + sec;
      await sleep(1000);
    }
    if (!state.finished) {
      var automatic = rng(108);
      if (countdown) countdown.textContent = 'АВТОМАТИЧЕСКИЙ ВЫБОР';
      await pickCashHunt(automatic, true);
    }
    return window.__ctBonusPromise;
  }

  async function pickCashHunt(index, automatic) {
    var state = window.__ctCash; if (!state || inBonus === false || state.finished) return;
    index = Number(index);
    if (!Number.isInteger(index) || index < 0 || index >= state.multipliers.length) return;
    state.finished = true;
    var grid = $('ct-cashGrid'); var cells = grid ? grid.querySelectorAll('.ct-cash-cell') : [];
    for (var i = 0; i < cells.length; i++) {
      cells[i].disabled = true;
      cells[i].textContent = state.multipliers[i] + 'x';
      cells[i].classList.toggle('hit', i === index);
    }
    var mult = state.multipliers[index];
    var payout = Math.floor(state.stake * (mult + 1));
    var aim = $('ct-cashAim');
    if (aim) aim.textContent = (automatic ? 'АВТОВЫБОР' : 'ВАША ЦЕЛЬ') + ' · ' + (index + 1);
    setBonusResult('Cash Hunt: <b>' + mult + 'x</b> · возврат исходной ставки включён · выплата <b>' + fmt(payout) + '</b>');
    window.__ctCashResult = payout;
    credit(payout, 'Crazy Time — Cash Hunt');
    await sleep(1800);
    await closeBonus();
  }

  function renderCoinFlip(state) {
    return '<div class="ct-bonus-explain">Перед броском монеты на красную и синюю стороны назначаются случайные множители от <b>2x до 100x</b>. Победит сторона, которая окажется сверху. Выбирать цвет не нужно.</div>' +
      '<div class="ct-coin-values"><div class="ct-coin-value red"><span>КРАСНАЯ СТОРОНА</span><b>' + state.multipliers.red + 'x</b></div><div class="ct-coin-value blue"><span>СИНЯЯ СТОРОНА</span><b>' + state.multipliers.blue + 'x</b></div></div>' +
      '<div class="ct-coins single" id="ct-coins"><div class="ct-coin" id="ct-coin">?</div></div>' +
      '<div class="ct-coin-hint" id="ct-coinHint">Монета подбрасывается автоматически…</div>';
  }

  async function runCoinFlip(stake, topSlotMultiplier) {
    window.__ctCoinResult = 0;
    var base = { red: pick(COIN_MULTIPLIERS), blue: pick(COIN_MULTIPLIERS) };
    window.__ctCoin = {
      stake: stake,
      topSlotMultiplier: topSlotMultiplier,
      base: base,
      multipliers: { red: base.red * topSlotMultiplier, blue: base.blue * topSlotMultiplier },
      played: false
    };
    showBonus('Coin Flip', renderCoinFlip(window.__ctCoin), topSlotMultiplier);
    await sleep(850);
    await flipCoin();
    return window.__ctBonusPromise;
  }

  async function flipCoin() {
    var state = window.__ctCoin; if (!state || inBonus === false || state.played) return;
    state.played = true;
    var hint = $('ct-coinHint'); if (hint) hint.textContent = 'МОНЕТА В ПОЛЁТЕ';
    var coin = $('ct-coin'); if (coin) coin.classList.add('flip');
    await sleep(900);
    var side = pick(['red', 'blue']);
    var smallSide = state.base.red <= state.base.blue ? 'red' : 'blue';
    var largeSide = smallSide === 'red' ? 'blue' : 'red';
    if (side === smallSide && state.base[smallSide] <= 3 && state.base[largeSide] > 15 && rng(100) < 15) {
      setBonusResult('RESCUE FLIP! Малый множитель получил шанс на повторный бросок…');
      await sleep(1100);
      if (coin) coin.classList.remove('flip');
      await sleep(60);
      if (coin) coin.classList.add('flip');
      await sleep(900);
      side = pick(['red', 'blue']);
      if (coin) coin.classList.remove('flip');
    } else if (coin) coin.classList.remove('flip');
    var value = state.multipliers[side];
    if (coin) {
      coin.className = 'ct-coin ' + side;
      coin.textContent = value + 'x';
    }
    var payout = Math.floor(state.stake * (value + 1)); // Odds plus returned stake.
    if (hint) hint.textContent = 'РЕЗУЛЬТАТ · ' + (side === 'red' ? 'КРАСНАЯ' : 'СИНЯЯ') + ' СТОРОНА';
    setBonusResult('<strong>' + (side === 'red' ? 'КРАСНАЯ' : 'СИНЯЯ') + ' СТОРОНА</strong> · <b>' + value + '×</b><br><span class="ct-bonus-payout-label">Выплата ' + fmt(payout) + '</span>');
    window.__ctCoinResult = payout;
    if (payout > 0) credit(payout, 'Crazy Time — Coin Flip');
    await sleep(1600);
    await closeBonus();
  }

  function buildWorldWheel(values) {
    var cx = 180, cy = 180, r = 166, innerR = 54, total = values.length;
    var colors = ['#e33d53', '#f4c64d', '#1683d8', '#19a883', '#8e43c6'];
    var out = '';
    for (var i = 0; i < total; i++) {
      var start = i * Math.PI * 2 / total - Math.PI / 2;
      var finish = (i + 1) * Math.PI * 2 / total - Math.PI / 2;
      var x1 = cx + r * Math.cos(start), y1 = cy + r * Math.sin(start);
      var x2 = cx + r * Math.cos(finish), y2 = cy + r * Math.sin(finish);
      var ix1 = cx + innerR * Math.cos(start), iy1 = cy + innerR * Math.sin(start);
      var ix2 = cx + innerR * Math.cos(finish), iy2 = cy + innerR * Math.sin(finish);
      var d = 'M' + ix1 + ',' + iy1 + ' L' + x1 + ',' + y1 + ' A' + r + ',' + r + ' 0 0,1 ' + x2 + ',' + y2 + ' L' + ix2 + ',' + iy2 + ' A' + innerR + ',' + innerR + ' 0 0,0 ' + ix1 + ',' + iy1 + ' Z';
      out += '<path d="' + d + '" fill="' + (values[i] === 'DOUBLE' ? '#fff0a6' : (values[i] === 'TRIPLE' ? '#ff8ee7' : colors[i % colors.length])) + '" stroke="rgba(255,255,255,.55)" stroke-width=".8"/>';
      var a = (i + .5) * Math.PI * 2 / total - Math.PI / 2;
      var tx = cx + 137 * Math.cos(a), ty = cy + 137 * Math.sin(a);
      var sectorLabel = values[i] === 'DOUBLE' ? 'D' : (values[i] === 'TRIPLE' ? 'T' : (values[i] >= 1000 ? (Math.round(values[i] / 100) / 10) + 'k' : String(values[i])));
      out += '<text x="' + tx + '" y="' + ty + '" text-anchor="middle" dominant-baseline="middle" font-size="5.8" font-weight="900" fill="' + (values[i] === 'DOUBLE' ? '#392600' : (values[i] === 'TRIPLE' ? '#38132e' : '#fff')) + '" stroke="rgba(0,0,0,.62)" stroke-width="1.1" paint-order="stroke" transform="rotate(' + ((i + .5) * 360 / total) + ',' + tx + ',' + ty + ')">' + sectorLabel + '</text>';
    }
    return out + '<circle cx="180" cy="180" r="53" fill="#111523" stroke="#e9c35a" stroke-width="3"/>' +
      '<text x="180" y="175" text-anchor="middle" fill="#fbe4a0" font-size="14" font-weight="900">CRAZY</text>' +
      '<text x="180" y="191" text-anchor="middle" fill="#fbe4a0" font-size="10" letter-spacing="2">WORLD</text>';
  }

  function renderCrazyTime(state) {
    var names = ['GREEN', 'BLUE', 'YELLOW'];
    var controls = names.map(function (name, i) {
      return '<button type="button" class="ct-flapper-choice ' + name.toLowerCase() + (state.selectedFlapper === i ? ' selected' : '') + '" data-flapper="' + i + '" onclick="RCG[\'crazytime\'].chooseWorldFlapper(' + i + ')"><span>' + name + '</span><b id="ct-flapper-value-' + i + '">—</b><small>Выбрать флиппер</small></button>';
    }).join('');
    return '<div class="ct-bonus-explain">CRAZY TIME WORLD · Выберите один из трёх флипперов — GREEN, BLUE или YELLOW. Если не выбрать вовремя, флиппер назначится автоматически. DOUBLE удваивает, TRIPLE утраивает все значения и запускает повторное вращение. Спецсекторы заменяются на 20 000x, когда весь круг достигает лимита.</div>' +
      '<div class="ct-world-countdown" id="ct-worldCountdown">ВЫБЕРИТЕ ФЛИППЕР · 8</div>' +
      '<div class="ct-world-stage"><div class="ct-world-wheel-wrap"><div class="ct-world-pointer green"></div><div class="ct-world-pointer blue"></div><div class="ct-world-pointer yellow"></div><svg id="ct-worldWheel" class="ct-world-wheel" viewBox="0 0 360 360" aria-label="Колесо Crazy Time World">' + buildWorldWheel(state.values) + '</svg></div></div>' +
      '<div class="ct-flapper-grid" id="ct-flapperGrid">' + controls + '</div>';

  }

  async function runCrazyTime(stake, topSlotMultiplier) {
    window.__ctCrazyResult = 0;
    var values = [];
    for (var i = 0; i < 64; i++) values.push(pick(CRAZY_TIME_MULTIPLIERS) * topSlotMultiplier);
    var doubleIndex = rng(64);
    values[doubleIndex] = 'DOUBLE';
    var tripleIndex = rng(63);
    if (tripleIndex >= doubleIndex) tripleIndex += 1;
    values[tripleIndex] = 'TRIPLE';
    var state = {
      stake: stake,
      topSlotMultiplier: topSlotMultiplier,
      values: values,
      selectedFlapper: null,
      spun: false
    };
    window.__ctCrazy = state;
    showBonus('Crazy Time', renderCrazyTime(state), topSlotMultiplier);
    await sleep(500);
    for (var sec = 8; sec > 0 && !state.spun; sec--) {
      var cd = $('ct-worldCountdown'); if (cd) cd.textContent = 'ВЫБЕРИТЕ ФЛИППЕР · ' + sec;
      await sleep(1000);
    }
    if (state.selectedFlapper === null) chooseWorldFlapper(rng(3));
    if (!state.spun) await spinCrazyTime();
    return window.__ctBonusPromise;
  }

  function chooseWorldFlapper(index) {
    var state = window.__ctCrazy;
    if (!state || inBonus === false || state.spun) return;
    state.selectedFlapper = Math.max(0, Math.min(2, Number(index) || 0));
    var buttons = document.querySelectorAll('#ct-flapperGrid .ct-flapper-choice');
    for (var i = 0; i < buttons.length; i++) buttons[i].classList.toggle('selected', i === state.selectedFlapper);
    var countdown = $('ct-worldCountdown'); if (countdown) countdown.textContent = 'ВЫБРАН ' + ['GREEN','BLUE','YELLOW'][state.selectedFlapper] + ' · ОЖИДАЙТЕ ВРАЩЕНИЯ';
  }

  async function spinMiniWheel(el, state, targetIndex, pointerAngle) {
    var slice = 360 / 64;
    // buildWorldWheel() starts sector 0 at -90° (12 o'clock), so account for that offset.
    var targetAngle = ((pointerAngle + 90 - (targetIndex + 0.5) * slice) % 360 + 360) % 360;
    var currentAngle = ((state.worldAngle || 0) % 360 + 360) % 360;
    var delta = (targetAngle - currentAngle + 360) % 360;
    state.worldAngle = (state.worldAngle || 0) + 4 * 360 + delta;
    if (el) {
      el.style.transition = 'transform 2.5s cubic-bezier(.12,.72,.08,1)';
      el.style.transform = 'rotate(' + state.worldAngle + 'deg)';
    }
    await sleep(2600);
  }

  function worldSectorAtPointer(pointerAngle, wheelAngle) {
    var slice = 360 / 64;
    var localAngle = ((pointerAngle - wheelAngle + 90) % 360 + 360) % 360;
    return Math.floor(localAngle / slice);
  }

  async function spinCrazyTime() {
    var state = window.__ctCrazy; if (!state || inBonus === false || state.spun || state.selectedFlapper === null) return;
    state.spun = true;
    var choices = document.querySelectorAll('#ct-flapperGrid .ct-flapper-choice');
    for (var c = 0; c < choices.length; c++) choices[c].disabled = true;
    var wheel = $('ct-worldWheel');
    var selectedValue = null;
    // The three physical pointers are separated around the 64-section wheel.
    var pointerAngles = [270, 135, 45];
    var round = 0;
    while (round < 16) {
      round += 1;
      var targetIndex = rng(64);
      await spinMiniWheel(wheel, state, targetIndex, pointerAngles[state.selectedFlapper]);
      var indexes = pointerAngles.map(function (angle) { return worldSectorAtPointer(angle, state.worldAngle); });
      for (var i = 0; i < indexes.length; i++) {
        var cardValue = state.values[indexes[i]];
        var valueEl = $('ct-flapper-value-' + i);
        if (valueEl) valueEl.textContent = cardValue === 'DOUBLE' || cardValue === 'TRIPLE' ? cardValue : cardValue + 'x';
        if (choices[i]) choices[i].classList.toggle('landed', i === state.selectedFlapper);
      }
      selectedValue = state.values[indexes[state.selectedFlapper]];
      if (selectedValue !== 'DOUBLE' && selectedValue !== 'TRIPLE') break;

      var factor = selectedValue === 'TRIPLE' ? 3 : 2;
      state.values = state.values.map(function (v) {
        return typeof v === 'number' ? Math.min(20000, v * factor) : v;
      });
      var allAtCap = state.values.filter(function (v) { return typeof v === 'number'; }).every(function (v) { return v >= 20000; });
      if (allAtCap) {
        state.values = state.values.map(function (v) { return v === 'DOUBLE' || v === 'TRIPLE' ? 20000 : v; });
      }
      var svg = $('ct-worldWheel'); if (svg) svg.innerHTML = buildWorldWheel(state.values);
      setBonusResult(allAtCap
        ? '<b>MAX 20 000x!</b> Все значения достигли лимита. Спецсекторы заменены на 20 000x. Финальный бросок…'
        : '<b>' + selectedValue + '!</b> Все множители ' + (factor === 3 ? 'утроены' : 'удвоены') + '. Колесо вращается снова…');
      var countdown = $('ct-worldCountdown');
      if (countdown) countdown.textContent = allAtCap ? 'ФИНАЛЬНЫЙ БРОСОК · MAX 20 000x' : 'ПОВТОРНЫЙ БРОСОК · ' + (factor === 3 ? 'TRIPLE' : 'DOUBLE');
      await sleep(800);
    }

    // Safety bound is unreachable with the documented multipliers, but avoids a stuck bonus if data is corrupted.
    if (selectedValue === 'DOUBLE' || selectedValue === 'TRIPLE') {
      state.values = state.values.map(function (v) { return typeof v === 'number' ? Math.min(v, 20000) : 20000; });
      selectedValue = 20000;
      var finalWheel = $('ct-worldWheel'); if (finalWheel) finalWheel.innerHTML = buildWorldWheel(state.values);
    }
    var payout = Math.floor(state.stake * (selectedValue + 1));
    setBonusResult('Crazy Time: выбранный флиппер <b>' + ['GREEN','BLUE','YELLOW'][state.selectedFlapper] + '</b> · odds <b>' + selectedValue + 'x</b> + возврат ставки · выплата <b>' + fmt(payout) + '</b>');
    window.__ctCrazyResult = payout;
    credit(payout, 'Crazy Time — Crazy Time');
    await sleep(1800);
    await closeBonus();
  }

  // ------------------------------------------------------------ spin
  function setResult(html, cls) { var el = $('ct-result'); if (el) { el.innerHTML = html; el.className = 'ct-result ' + (cls || ''); } }
  function syncControls() {
    var spin = $('ct-spinBtn'), clear = $('ct-clearBtn'), rebetBtn = $('ct-rebetBtn');
    if (spin) spin.disabled = spinning || inBonus || totalBet() <= 0;
    if (clear) clear.disabled = spinning || inBonus || totalBet() <= 0;
    if (rebetBtn) rebetBtn.disabled = spinning || inBonus || !lastBets;
    renderChipTray();
    var zoneCards = ROOT.querySelectorAll('.ct-zone');
    zoneCards.forEach(function (card) { card.disabled = spinning || inBonus; });
    var selected = $('ct-selectedZone');
    if (selected && !selectedZone && totalBet() === 0) selected.textContent = 'Выберите фишку, затем нажмите на нужную цифру или бонус — фишка добавится на сектор.';
  }

  async function spin() {
    if (!window.RC || !RC.inPlay()) return;
    if (spinning || inBonus) return;
    var stake = totalBet();
    if (stake < MIN_BET) { showToast('Сделайте ставку'); return; }
    if (stake > RCWallet.getBalance()) { showToast('Недостаточно средств'); return; }

    spinning = true; syncControls();
    lastBets = copy(bets);
    lastBetStacks = copyBetStacks(betStacks);
    lastWin = 0;
    roundCredit = 0;
    roundRecorded = false;

    // Deduct total stake.
    setBalance(RCWallet.getBalance() - stake);
    recordTx('Crazy Time — ставка', -stake);
    syncPending(stake, true, RCWallet.getBalance(), { staked: stake });
    setResult('Колесо крутится…', '');
    var topPanel = $('ct-topSlotPanel'); if (topPanel) { topPanel.hidden = true; topPanel.classList.remove('is-entering','is-hiding','rolling'); }
    setMultiplier(1);

    try {
      var segment = pick(WHEEL_SEGMENTS);
      // First reveal the Top Slot result. Keep it on screen briefly so the
      // player can read the bonus, then show the main wheel on its own.
      var topSlot = await spinTopSlotWheel();
      var slotStatus = $('ct-bonusWheelStatus');
      if (slotStatus) slotStatus.textContent = 'Усиление готово · основное колесо запускается…';
      await sleep(2400);

      var finishedBonusOverlay = $('ct-multiplierWheelOverlay');
      if (finishedBonusOverlay) {
        finishedBonusOverlay.classList.remove('is-open','is-locked');
        finishedBonusOverlay.classList.add('is-leaving');
        await sleep(300);
        finishedBonusOverlay.hidden = true;
        finishedBonusOverlay.classList.remove('is-leaving');
      }

      var last = $('ct-lastSegment');
      if (last) last.textContent = 'КОЛЕСО КРУТИТСЯ…';
      await spinWheelTo(segment);
      if (last) last.textContent = segment.label;
      await processResult(segment, stake, topSlot);
    } catch (err) {
      console.error('Crazy Time round failed', err);
      if (!roundRecorded) {
        var refund = Math.max(0, stake - roundCredit);
        if (refund > 0) credit(refund, 'Crazy Time — возврат ставки после ошибки');
        var recoveredPayout = roundCredit;
        lastWin = recoveredPayout;
        recordRound({
          segment: segment ? segment.id : 'Ошибка',
          staked: stake,
          ownStake: 0,
          multiplier: 1,
          win: recoveredPayout,
          pnl: recoveredPayout - stake,
          bonus: false
        });
        roundRecorded = true;
        bets = {};
        betStacks = {};
        selectedZone = null;
        renderBets();
        setResult(
          refund > 0
            ? 'Раунд прерван из-за технической ошибки. Возвращено: <b>+' + fmt(refund) + '</b>'
            : 'Раунд прерван. Ранее зачисленная выплата сохранена.',
          'result-loss'
        );
      } else {
        setResult('Не удалось обновить отображение результата. Выплата уже учтена.', 'result-loss');
      }
      try { await closeBonus(); } catch (closeErr) {}
    } finally {
      var bonusOverlay = $('ct-multiplierWheelOverlay');
      if (bonusOverlay) { bonusOverlay.classList.remove('is-open','is-locked'); bonusOverlay.classList.add('is-leaving'); setTimeout(function(){ bonusOverlay.hidden = true; bonusOverlay.classList.remove('is-leaving'); }, 360); }
      var endedTopPanel = $('ct-topSlotPanel');
      if (endedTopPanel) {
        endedTopPanel.hidden = true;
        endedTopPanel.classList.remove('is-entering', 'is-hiding', 'rolling', 'locked');
      }
      spinning = false;
      syncPending(0, false);
      updateUI(); renderStats(); syncControls();
    }
  }

  async function processResult(segment, stake, topSlot) {
    var id = segment.id;
    var ownStake = bets[id] || 0;
    var payout = 0;
    var topMult = topSlot && topSlot.target === id ? topSlot.multiplier : 1;
    var multiplierApplied = 1;

    var topStatus = $('ct-topSlotResult');
    if (topStatus) {
      topStatus.textContent = topSlot && topSlot.target === id
        ? 'TOP SLOT HIT · ' + id + ' × ' + topMult + '×'
        : 'TOP SLOT · ' + (topSlot ? topSlot.target + ' × ' + topSlot.multiplier + '×' : 'без совпадения');
    }
    setMultiplier(topMult);

    if (['1', '2', '5', '10'].indexOf(id) !== -1) {
      var n = Number(id);
      payout = ownStake * (n * topMult + 1);
      multiplierApplied = n * topMult;
      if (payout > 0) credit(payout, 'Crazy Time — ' + id);
    } else if (ownStake > 0) {
      stats.bonusPlays = (stats.bonusPlays || 0) + 1;
      if (id === 'Coin Flip') {
        await runCoinFlip(ownStake, topMult);
        payout = readBonusPayout('__ctCoinResult', ownStake, topMult);
      } else if (id === 'Cash Hunt') {
        await runCashHunt(ownStake, topMult);
        payout = window.__ctCashResult || 0;
      } else if (id === 'Pachinko') {
        await runPachinko(ownStake, topMult);
        payout = window.__ctPachinkoResult || 0;
      } else if (id === 'Crazy Time') {
        await runCrazyTime(ownStake, topMult);
        payout = window.__ctCrazyResult || 0;
      }
      multiplierApplied = ownStake ? payout / ownStake : 1;
    }

    var won = payout;
    lastWin = won;
    var stakeBeforeClear = stake;
    bets = {};
    betStacks = {};
    selectedZone = null;
    renderBets();
    var pnl = won - stakeBeforeClear;

    recordRound({
      segment: id,
      staked: stakeBeforeClear,
      ownStake: ownStake,
      multiplier: multiplierApplied,
      win: won,
      pnl: pnl,
      bonus: ['Coin Flip', 'Cash Hunt', 'Pachinko', 'Crazy Time'].indexOf(id) !== -1
    });
    roundRecorded = true;
    setResult('');
    updateUI();
    renderStats();
  }

  // Coin Flip stores result in global; helper kept for clarity.
  function readBonusPayout(key, ownStake, bonusMult) { return window[key] || 0; }

  function recordRound(r) {
    stats.games = (stats.games || 0) + 1;
    var pnl = r.pnl || 0;
    if (pnl > 0) stats.wins = (stats.wins || 0) + 1;
    else if (pnl < 0) stats.losses = (stats.losses || 0) + 1;
    else stats.pushes = (stats.pushes || 0) + 1;
    stats.pnl = (stats.pnl || 0) + pnl;
    stats.totalWon = (stats.totalWon || 0) + (r.win || 0);
    stats.totalLost = (stats.totalLost || 0) + (r.staked || 0);
    if ((r.win || 0) > (stats.maxWin || 0)) stats.maxWin = r.win;
    saveStats();
  }

  function renderStats() {
    var grid = $('ct-statsGrid');
    if (grid) {
      var items = [
        ['Игр', stats.games || 0], ['Побед', stats.wins || 0], ['Поражений', stats.losses || 0], ['Ничьих', stats.pushes || 0],
        ['P&L', fmt(stats.pnl || 0)], ['Всего выиграно', fmt(stats.totalWon || 0)], ['Всего поставлено', fmt(stats.totalLost || 0)],
        ['Макс. выигрыш', fmt(stats.maxWin || 0)], ['Бонусов', stats.bonusPlays || 0]
      ];
      grid.innerHTML = items.map(function (it) { return '<div class="stat-card"><span class="stat-value">' + it[1] + '</span><span class="stat-label">' + it[0] + '</span></div>'; }).join('');
    }

  }

  // ------------------------------------------------------------ rules / tabs
  function renderRules() {
    var el = $('ct-rules'); if (!el) return;
    el.innerHTML =
      '<div class="ct-rule-card"><div class="ct-rule-kicker">HOW TO PLAY</div><h3>Как проходит раунд</h3>' +
      '<p>Сделайте ставки на одну или несколько из восьми зон. После закрытия ставок одновременно запускаются большое колесо на <b>54 сектора</b> и два барабана <b>Top Slot</b>. Выигрывает только ставка на выпавшую зону; бонус открывается лишь при наличии ставки на соответствующий бонус.</p>' +
      '<ul><li>Минимальная ставка на зону: <b>' + fmt(MIN_BET) + '</b>.</li><li>Максимальная ставка на одну зону: <b>' + fmt(MAX_BET) + '</b>.</li><li>Общая ставка не может превышать доступный баланс.</li><li>«Повторить» возвращает расклад последних ставок, если хватает средств.</li><li>Ставки блокируются на время вращения и бонусной игры.</li></ul></div>' +

      '<div class="ct-rule-card"><div class="ct-rule-kicker">MAIN WHEEL</div><h3>Секторы и базовые множители</h3>' +
      '<div class="ct-payout-table"><div><b>Сектор</b><b>Количество</b><b>Базовый множитель</b></div>' +
      '<div><span>1</span><span>21</span><strong>1x</strong></div><div><span>2</span><span>13</span><strong>2x</strong></div>' +
      '<div><span>5</span><span>7</span><strong>5x</strong></div><div><span>10</span><span>4</span><strong>10x</strong></div>' +
      '<div><span>Coin Flip</span><span>4</span><strong>2–100x</strong></div><div><span>Cash Hunt</span><span>2</span><strong>5–500x</strong></div>' +
      '<div><span>Pachinko</span><span>2</span><strong>2–400x</strong></div><div><span>Crazy Time</span><span>1</span><strong>15–400x</strong></div></div>' +
      '<p>Всего 54 сектора. Числовые зоны выплачиваются по указанному базовому множителю. Бонусные зоны запускают отдельную мини-игру.</p></div>' +

      '<div class="ct-rule-card"><div class="ct-rule-kicker">TOP SLOT</div><h3>Дополнительное усиление</h3>' +
      '<p>Top Slot вращается <b>в каждом раунде</b> одновременно с большим колесом. Первый барабан выбирает одну из восьми зон, второй — множитель <b>' + TOP_SLOT_MULTIPLIERS.join('x, ') + 'x</b>. Усиление применяется только тогда, когда большое колесо останавливается на выбранной Top Slot зоне.</p>' +
      '<p>Пример: Top Slot показывает <b>5 × 7x</b>, и большое колесо также выпадает на 5. Тогда выплата по ставке на 5 рассчитывается как ставка × 5 × 7. Если колесо выпало на другую зону, Top Slot не влияет на раунд.</p></div>' +

      '<div class="ct-rule-card"><div class="ct-rule-kicker">BONUS GAMES</div><h3>Coin Flip</h3>' +
      '<p>На красную и синюю стороны монеты заранее назначаются случайные множители: <b>' + COIN_MULTIPLIERS.join('x, ') + 'x</b>. Монета подбрасывается автоматически; выплата рассчитывается по стороне, которая остановилась сверху. При сочетании 2x/3x с противоположной стороной выше 15x может сработать дополнительный Rescue Flip. Top Slot, если совпал с Coin Flip, умножает оба значения.</p></div>' +

      '<div class="ct-rule-card"><div class="ct-rule-kicker">BONUS GAMES</div><h3>Cash Hunt</h3>' +
      '<p>На поле расположено <b>108 ячеек</b> с множителями от <b>5x до 500x</b>. Сначала все значения видны, затем закрываются символами и перемешиваются. После этого запускается таймер выбора; если игрок не выбрал цель, ячейка выбирается случайно автоматически. Top Slot, если совпал с Cash Hunt, заранее умножает все 108 значений.</p></div>' +

      '<div class="ct-rule-card"><div class="ct-rule-kicker">BONUS GAMES</div><h3>Pachinko</h3>' +
      '<p>Шарик стартует из случайной точки над слотами <b>4–13</b> и проходит через штырьки к одному из <b>16 слотов</b>. Значения — от <b>2x до 400x</b>; один слот случайно заменён на <b>DOUBLE</b>. При каждом попадании на DOUBLE все числовые значения удваиваются и запускается новый бросок. Цепочка продолжается до числового сектора; максимальное значение — <b>10 000x</b>. В некоторых операторских версиях дополнительно встречается Rescue Drop после 2x, 3x или 4x; в этой симуляции он включён как редкое дополнительное событие. Top Slot заранее применяется ко всем 16 значениям.</p></div>' +

      '<div class="ct-rule-card"><div class="ct-rule-kicker">BONUS GAMES</div><h3>Crazy Time</h3>' +
      '<p>Выберите один из трёх флипперов — <b>GREEN</b>, <b>BLUE</b> или <b>YELLOW</b> — пока идёт таймер. На виртуальном колесе <b>64 сектора</b> со случайными множителями от <b>15x до 400x</b> и специальными секторами усиления. В этой версии симуляции используются <b>DOUBLE</b> и <b>TRIPLE</b>: при попадании выбранного флиппера все числовые значения удваиваются или утраиваются, после чего колесо крутится повторно. Цепочка завершается на числовом секторе; предел — <b>20 000x</b>. Top Slot, если совпал с Crazy Time, применяется ко всем значениям до начала выбора.</p><p class="ct-rules-note">Набор специальных секторов Crazy Time World может отличаться в зависимости от версии и юрисдикции оператора; здесь включён вариант с DOUBLE/TRIPLE.</p></div>' +

      '<div class="ct-rule-card"><div class="ct-rule-kicker">SETTLEMENT</div><h3>Расчёт выплаты</h3>' +
      '<p>В этой версии игры отображаемая выплата — итоговая сумма, зачисляемая на баланс: <b>ставка × (выигрышные odds + 1)</b>. Дополнительная единица — возврат исходной ставки. Итоговые odds включают базовый результат бонуса и совпавший Top Slot. Ставки на остальные зоны сгорают. Чистый результат раунда в статистике: выплата минус все ставки раунда.</p>' +
      '<p class="ct-rules-note">Это локальная игровая симуляция в Black Ledger: результаты генерируются внутри браузера, реальные деньги и ставки не используются. Механики бонусов основаны на публично описанной структуре Crazy Time, но отдельные вероятности и визуальные детали упрощены.</p></div>';
  }

  function showTab(name, btn) {
    ROOT.querySelectorAll('.section').forEach(function (s) { s.classList.remove('active'); });
    ROOT.querySelectorAll('.tab-btn').forEach(function (b) { b.classList.remove('active'); });
    var sec = $('ct-tab-' + name); if (sec) sec.classList.add('active');
    if (btn) btn.classList.add('active');
    if (name === 'stats') renderStats();
    if (name === 'rules') renderRules();
  }

  // ------------------------------------------------------------ ui
  function updateUI() {
    balance = (window.RCWallet ? RCWallet.getBalance() : balance);
    var top = $('ct-topBalanceDisplay'); var bal = $('ct-balance'); var tb = $('ct-totalBet'); var lw = $('ct-lastWin');
    if (top) top.innerHTML = fmtCT(balance);
    if (bal) bal.innerHTML = fmtCT(balance);
    if (tb) tb.innerHTML = fmt(totalBet());
    var walletTotal = $('ct-walletTotalBet'); if (walletTotal) walletTotal.textContent = fmtText(totalBet());
    if (lw) lw.innerHTML = fmt(lastWin);
    syncControls();
  }

  function showToast(msg) { var el = $('ct-toast'); if (!el) return; el.innerHTML = msg; el.classList.add('show'); clearTimeout(showToast.t); showToast.t = setTimeout(function () { el.classList.remove('show'); }, 2200); }
  function playChip() { try { if (window.RCSfx) RCSfx.play('chip'); } catch (e) {} }

  // ------------------------------------------------------------ init
  buildWheelSVG();
  bindBetGrid();
  renderBets();
  renderRules();
  renderStats();
  updateUI();

  window.RCG = window.RCG || {};
  window.RCG['crazytime'] = {
    showTab: showTab,
    updateUI: updateUI,
    spin: spin,
    placeBet: placeBet,
    selectZone: selectZone,
    selectChip: selectChip,
    setQuickBet: setQuickBet,
    setBetMax: setBetMax,
    clearBet: clearBet,
    rebet: rebet,
    // bonus controls
    dropPachinko: dropPachinko,
    pickCashHunt: pickCashHunt,
    flipCoin: flipCoin,
    chooseWorldFlapper: chooseWorldFlapper,
    spinCrazyTime: spinCrazyTime,
    closeBonus: closeBonus,
    // read-only/test helpers (do not alter mechanics)
    getState: function () { return { bets: copy(bets), betStacks: copyBetStacks(betStacks), stake: totalBet(), selectedChip: selectedChip, selectedZone: selectedZone, spinning: spinning, inBonus: inBonus, lastBets: lastBets, lastBetStacks: copyBetStacks(lastBetStacks || {}), lastWin: lastWin, stats: stats, wheel: WHEEL_SEGMENTS, zones: ZONES, topSlotMultipliers: TOP_SLOT_MULTIPLIERS }; },
    getWheel: function () { return WHEEL_SEGMENTS; },
    // A round may be awaiting a bonus choice. Keep its state and promise alive while the user visits another screen.
    destroy: function () {
      // Reset only a settled table. Do not interrupt a spin or an active bonus round.
      if (!spinning && !inBonus) {
        var svg = $('ct-wheelSvg');
        if (svg) { svg.style.transition = 'none'; svg.style.transform = 'rotate(0deg)'; }
        wheelAngle = 0; bonusWheelAngle = 0;
        var bonusDisc = $('ct-bonusWheelDisc');
        if (bonusDisc) { bonusDisc.style.transition = 'none'; bonusDisc.style.transform = 'rotate(0deg)'; }
        var lastSegment = $('ct-lastSegment'); if (lastSegment) lastSegment.textContent = '—';
        setMultiplier(1);
        setResult('Выберите ставку и запустите колесо', '');
        var overlay = $('ct-multiplierWheelOverlay');
        if (overlay) { overlay.hidden = true; overlay.classList.remove('is-open','is-locked','is-leaving'); }
      }
    }
  };

  // Coin Flip stores result for spin(); Pachinko/Cash/Crazy store result globally.
  // Coin Flip `flipCoin` credits itself; spin() reads __ctCoinResult.
})();
