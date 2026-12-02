/* Bonuses screen: recurring time bonuses, the ad reward and the clicker.
   The timers count only active time in the game (see accumulate()); they keep
   running while the player is inside any game screen. */
(function () {
  'use strict';

    var CLICKER_KEY = 'rcClicker';
  var FLUSH_AT = 1000;             // write the clicker into the history every 1 000 earned
  var CLICK_VALUE = 10;

  var TIMERS = [
    { k: 'b10', id: 'bn-time-10', period: 10 * 60 * 1000, amount: 10000, desc: 'Бонус: каждые 10 минут' },
    { k: 'b30', id: 'bn-time-30', period: 30 * 60 * 1000, amount: 30000, desc: 'Бонус: каждые 30 минут' }
  ];

  function $(id) { return document.getElementById(id); }
  function num(v) { var n = Number(v); return isFinite(n) ? n : 0; }
  function fmt(n) { return window.RC_FMT(n); }

  function readJSON(key, fallback) {
    try {
      var v = localStorage.getItem(key);
      if (v === null || v === undefined) return fallback;
      var o = JSON.parse(v);
      return o && typeof o === 'object' ? o : fallback;
    } catch (e) { return fallback; }
  }
  function writeJSON(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) {}
  }

  // Active-time counters. The bonus is earned only for time actually spent in the
  // game (tab open AND visible). Time while the page is closed, hidden or the
  // device sleeps is never counted, so coming back a day later pays nothing extra.
  var ACTIVE_KEY = 'rcBonusActive';
  var MAX_GAP = 5000;              // a gap longer than this between ticks = not playing
  var lastTick = Date.now();

  function elapsedState() {
    var st = readJSON(ACTIVE_KEY, null) || {};
    TIMERS.forEach(function (t) {
      var v = num(st[t.k]);
      st[t.k] = v >= 0 && v < t.period * 3 ? v : 0;   // >= period is a payout waiting to be granted
    });
    return st;
  }

  function accumulate() {
    var now = Date.now();
    var dt = now - lastTick;
    lastTick = now;
    if (document.hidden || dt <= 0 || dt > MAX_GAP) return false;
    var st = elapsedState();
    TIMERS.forEach(function (t) { st[t.k] += dt; });
    writeJSON(ACTIVE_KEY, st);
    return true;
  }

  function countdown(sec) {
    var m = Math.floor(sec / 60), s = sec % 60;
    return (m < 10 ? '0' : '') + m + ':' + (s < 10 ? '0' : '') + s;
  }

  function paintTimers() {
    var st = elapsedState();
    TIMERS.forEach(function (t) {
      var el = $(t.id);
      if (!el) return;
      var left = Math.ceil((t.period - st[t.k]) / 1000);
      el.textContent = left > 0 ? countdown(left) : '…';
    });
  }

  function grantDue() {
    var st = elapsedState();
    var due = [];
    TIMERS.forEach(function (t) {
      var periods = Math.floor(st[t.k] / t.period);
      if (periods < 1) return;
      st[t.k] -= periods * t.period;
      due.push({ desc: t.desc, sum: periods * t.amount });
    });
    if (!due.length) return;
    // Save first: a crash in the payout must not pay the same period twice.
    writeJSON(ACTIVE_KEY, st);
    due.forEach(function (d) { RC.grantFunds(d.sum, d.desc); });
  }

  function tick() {
    accumulate();
    if (window.RC && typeof RC.grantFunds === 'function') grantDue();
    paintTimers();
  }

  // Returning to the tab must not count the time it was hidden.
  document.addEventListener('visibilitychange', function () { lastTick = Date.now(); });

  // -------------------------------------------------------------- clicker
  function clicker() {
    var s = readJSON(CLICKER_KEY, null) || {};
    return { c: num(s.c), e: num(s.e), p: num(s.p) };
  }

  function pop() {
    var coin = $('bn-coin');
    var wrap = coin && coin.parentNode;
    if (!wrap) return;
    var el = document.createElement('span');
    el.className = 'bn-pop';
    el.textContent = '+' + CLICK_VALUE;
    wrap.appendChild(el);
    setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, 800);
  }

  function click() {
    if (!window.RC || !window.RCWallet) return;
    var s = clicker();
    s.c += 1;
    s.e += CLICK_VALUE;
    s.p += CLICK_VALUE;
    RCWallet.addBalance(CLICK_VALUE);
    RCWallet.addTrust(CLICK_VALUE);
    // The history keeps batches, not every single click.
    if (s.p >= FLUSH_AT) {
      RCWallet.recordTx('Кликер', s.p);
      s.p = 0;
    }
    writeJSON(CLICKER_KEY, s);
    pop();
    render();
  }

  function flushClicks() {
    var s = readJSON(CLICKER_KEY, null);
    if (!s || num(s.p) <= 0 || !window.RCWallet) return;
    RCWallet.recordTx('Кликер', num(s.p));
    s.p = 0;
    writeJSON(CLICKER_KEY, s);
  }

  // ---------------------------------------------------------------- render
  function render() {
    var bal = $('bn-balance');
    if (bal && window.RC) bal.innerHTML = fmt(RC.getBalance());

    paintTimers();

    var s = clicker();
    var c = $('bn-clicks');
    if (c) c.textContent = s.c.toLocaleString(window.RC_LOCALE());
    var e = $('bn-earned');
    if (e) e.innerHTML = fmt(s.e);
  }

  window.addEventListener('rc:balance', function () {
    if (window.RC && RC.current() === 'balance') render();
  });
  window.addEventListener('rc:lang', function () { render(); });
  window.addEventListener('pagehide', flushClicks);
  window.addEventListener('beforeunload', flushClicks);

  setInterval(tick, 1000);

  window.RCG = window.RCG || {};
  window.RCG.bonus = {
    render: render,
    updateUI: render,
    click: click,
    flushClicks: flushClicks
  };
  // app.js resolves the screen module by screen name.
  window.RCG.balance = window.RCG.bonus;
})();
