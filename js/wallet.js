(function () {
  'use strict';

  // Gold "M" currency mark (inline SVG referencing the symbol defined in index.html).
  window.RC_CUR = '<span class="rc-cur"><svg viewBox="0 0 24 24"><use href="#rc-cur-m"/></svg></span>';

  // Number / date formatting follows the interface language.
  window.RC_LOCALE = function () {
    try {
      var l = window.RCI18N && RCI18N.get();
      return l === 'en' ? 'en-US' : l === 'tr' ? 'tr-TR' : 'ru-RU';
    } catch (e) { return 'ru-RU'; }
  };
  // Currency amounts are intentionally locale-independent: thousands use a dot
  // (81.400), and the SVG mark always comes before the number.
  window.RC_NUM = function (n) {
    var value = Number(n);
    if (!isFinite(value)) value = 0;
    var sign = value < 0 ? '-' : '';
    var text = String(Math.round(Math.abs(value)));
    text = text.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
    return sign + text;
  };
  window.RC_FMT = function (n) {
    return (window.RC_CUR || '') + ' ' + window.RC_NUM(n);
  };

  var BAL_KEY = 'casinoBalance';
  var EPOCH_KEY = 'rcEpoch';
  var TRUST_KEY = 'rcTrust';
  // Largest plausible gain in one round (top Ultimate / side-bet payouts).
  var MAX_ROUND_GAIN = 20000000;
  var START_BALANCE = 10000;
  var CLOUD_KEY = 'rcSaveV1';
  var TX_KEYS = ['bjTxHistory', 'pokerTxHistory', 'vpTxHistory', 'rouletteTxHistory', 'baccaratTxHistory', 'crazytimeTxHistory', 'dragonwildTxHistory'];
  var STATS_KEYS = ['bj_stats_v2', 'pokerStats', 'vpStats', 'rouletteStats', 'baccarat_stats_v1', 'crazytimeStats', 'dragonwildStats'];

  // Games track their own history arrays; the profile screen merges them into
  // one list and labels each entry by the prefix the game writes into desc.
  var GAMES = [
    { key: 'blackjack', name: 'Blackjack', icon: '🂡', stats: 'bj_stats_v2', tx: 'bjTxHistory', txPrefix: 'Блэкджек' },
    { key: 'poker', name: 'Poker', icon: '🃏', stats: 'pokerStats', tx: 'pokerTxHistory', txPrefix: 'Покер' },
    { key: 'videopoker', name: 'Video Poker', icon: '🂡', stats: 'vpStats', tx: 'vpTxHistory', txPrefix: 'Видеопокер' },
    { key: 'roulette', name: 'Roulette', icon: '🎡', stats: 'rouletteStats', tx: 'rouletteTxHistory', txPrefix: 'Рулетка' },
    { key: 'baccarat', name: 'Baccarat', icon: '🎴', stats: 'baccarat_stats_v1', tx: 'baccaratTxHistory', txPrefix: 'Баккара' },
    { key: 'crazytime', name: 'Crazy Time', icon: '🎡', stats: 'crazytimeStats', tx: 'crazytimeTxHistory', txPrefix: 'Crazy Time' },
    { key: 'dragonwild', name: 'Dragon Wild', icon: '🐉', stats: 'dragonwildStats', tx: 'dragonwildTxHistory', txPrefix: 'Dragon Wild' }
  ];

  var ysdk = null;
  var cloudTimer = 0;
  var readyPromise = null;

  // ---------------------------------------------------------------- storage
  function raw(key) {
    try { return localStorage.getItem(key); } catch (e) { return null; }
  }
  function rawSet(key, value) {
    try { localStorage.setItem(key, value); } catch (e) {}
  }
  function readJSON(key, fallback) {
    var v = raw(key);
    if (v === null || v === undefined) return fallback;
    try { return JSON.parse(v); } catch (e) { return fallback; }
  }
  function writeJSON(key, value) {
    rawSet(key, JSON.stringify(value));
  }
  function num(v) {
    var n = Number(v);
    return isFinite(n) ? n : 0;
  }

  // ------------------------------------------------------------ statistics
  function sumRounds(rounds) {
    var won = 0, lost = 0, best = 0;
    (rounds || []).forEach(function (r) {
      var p = num(r && r.pnl);
      if (p > 0) won += p; else if (p < 0) lost += -p;
      if (p > best) best = p;
    });
    return { won: won, lost: lost, best: best };
  }

  function gameStats(def) {
    var s = readJSON(def.stats, {}) || {};
    var fromRounds = sumRounds(s.rounds);

    var won = s.totalWon !== undefined ? num(s.totalWon) : fromRounds.won;
    var lost = s.totalLost !== undefined ? num(s.totalLost) : fromRounds.lost;
    if (!s.totalWon && !s.totalLost) { won = fromRounds.won; lost = fromRounds.lost; }

    var best = s.maxWin !== undefined ? num(s.maxWin) : fromRounds.best;
    if (!best) best = fromRounds.best;

    var draws = num(s.pushes) + num(s.ties);

    return {
      key: def.key,
      name: def.name,
      icon: def.icon,
      games: num(s.games),
      wins: num(s.wins),
      losses: num(s.losses),
      draws: draws,
      folds: num(s.folds),
      blackjacks: num(s.blackjacks),
      splits: num(s.splits),
      bestCombo: s.bestCombo || '',
      won: won,
      lost: lost,
      pnl: num(s.pnl),
      best: best,
      last: (s.rounds && s.rounds[0]) || null
    };
  }

  function allStats() {
    return GAMES.map(gameStats);
  }

  function totals(list) {
    var t = { games: 0, wins: 0, losses: 0, draws: 0, won: 0, lost: 0, pnl: 0, best: 0 };
    (list || allStats()).forEach(function (g) {
      t.games += g.games;
      t.wins += g.wins;
      t.losses += g.losses;
      t.draws += g.draws;
      t.won += g.won;
      t.lost += g.lost;
      t.pnl += g.pnl;
      if (g.best > t.best) t.best = g.best;
    });
    t.rounds = t.wins + t.losses + t.draws;
    t.winRate = t.rounds > 0 ? Math.round((t.wins / t.rounds) * 100) : 0;
    return t;
  }

  // --------------------------------------------------------------- history
  function mergedHistory(limit) {
    var list = getTxHistory().map(function (t) {
      return {
        desc: t.desc,
        amount: num(t.amount),
        ts: num(t.ts),
        game: null,
        gameName: 'Бонусы'
      };
    });
    TX_KEYS.forEach(function (key) {
      var owner = null;
      for (var i = 0; i < GAMES.length; i++) {
        if (GAMES[i].tx === key) owner = GAMES[i];
      }
      var raw_ = readJSON(key, []);
      if (!Array.isArray(raw_)) return;
      raw_.forEach(function (t) {
        if (!t || typeof t.amount !== 'number') return;
        list.push({
          desc: t.desc,
          amount: t.amount,
          ts: t.ts,
          game: owner ? owner.key : null,
          gameName: owner ? owner.name : 'Прочее'
        });
      });
    });
    list.sort(function (a, b) { return (b.ts || 0) - (a.ts || 0); });
    return limit ? list.slice(0, limit) : list;
  }

  // ------------------------------------------------------------- reset all
  function resetAll() {
    STATS_KEYS.concat(TX_KEYS).concat(['rcTxHistory', 'rcMeta', TRUST_KEY]).forEach(function (k) {
      try { localStorage.removeItem(k); } catch (e) {}
    });
    // A reset starts a new epoch, so an older cloud copy with more rounds
    // cannot bring the erased progress back.
    rawSet(EPOCH_KEY, String(Date.now()));
    markLocalDirty();
    // Games keep stats and history in memory; make them reload, otherwise
    // their next save would bring the erased data back.
    try { window.dispatchEvent(new CustomEvent('rc:reset')); } catch (e) {}
  }

  // ---------------------------------------------------------------- balance
  function getBalance() {
    var v = parseInt(raw(BAL_KEY) || '', 10);
    return isNaN(v) ? START_BALANCE : v;
  }

  function setBalance(v) {
    v = Math.min(1e15, Math.max(0, Math.floor(Number(v) || 0)));   // beyond ~1e15 numbers lose precision
    var changed = v !== getBalance();

    // Games keep a local copy for rendering; telling them about a change keeps
    // that copy from writing a stale value back over the wallet.
    if (changed) {
      rawSet(BAL_KEY, String(v));
      try {
        window.dispatchEvent(new CustomEvent('rc:balance', { detail: v }));
      } catch (e) {}
      scheduleCloud();
    }

    RC.renderBalance();
    RC.checkNoFunds(v);
  }

  function addBalance(delta) {
    setBalance(getBalance() + delta);
  }

  // ------------------------------------------------------- transaction log
  // Game modules log through their own history array; this mirrors the entry
  // into a single shared list used by the top bar / profile screens.
  function recordTx(desc, amount) {
    var list = readJSON('rcTxHistory', []);
    list.unshift({ desc: desc, amount: amount, ts: Date.now() });
    if (list.length > 100) list = list.slice(0, 100);
    rawSet('rcTxHistory', JSON.stringify(list));
    scheduleCloud();
  }

  function getTxHistory() {
    return readJSON('rcTxHistory', []);
  }

  // ------------------------------------------------------- pending rounds
  // Stakes are taken from the wallet when a round starts. The journal keeps the
  // amount that is still "in play"; if the page is closed mid-round the amount
  // is credited back on the next start instead of being lost.
  // Each entry: { a: amount, o: cards already visible, b: wallet balance right
  // after the stake was taken }.
  //  - o: once cards are on the table a reload must not work as "cancel the
  //    deal", so such a round is forfeited instead of refunded.
  //  - b: the refund is paid only while the wallet has not grown past b. If the
  //    payout was already written before the journal was cleared, the balance is
  //    above b and the stake is not credited a second time.
  var PENDING_KEY = 'rcPending';
  var lastForfeited = 0;
  // info (optional): the round's result, so an interrupted round that was already
  // decided (roulette) can still be written to the history and statistics.
  function setPending(game, amount, opened, baseline, info) {
    var p = readJSON(PENDING_KEY, {}) || {};
    amount = Math.floor(num(amount));
    if (amount > 0 || info) {
      p[game] = { a: Math.max(0, amount), o: opened ? 1 : 0, b: (baseline === undefined || baseline === null) ? null : Math.floor(num(baseline)), r: info || null };
    } else delete p[game];
    if (Object.keys(p).length) writeJSON(PENDING_KEY, p);
    else {
      try { localStorage.removeItem(PENDING_KEY); } catch (e) {}
      // The round is over: if it left the wallet empty, offer the bonuses after
      // the result has been on screen for a moment.
      if (getBalance() <= 0) setTimeout(function () { try { RC.checkNoFunds(); } catch (e) {} }, 1400);
    }
  }
  function hasPending() {
    var p = readJSON(PENDING_KEY, {}) || {};
    return Object.keys(p).length > 0;
  }
  // Writes a decided-but-unfinished roulette round into stats and history,
  // unless the game already recorded it (same round id).
  function recordRouletteRound(r, win) {
    var st = readJSON('rouletteStats', {}) || {};
    if (!Array.isArray(st.rounds)) st.rounds = [];
    if (!Array.isArray(st.numHistory)) st.numHistory = [];
    for (var i = 0; i < st.rounds.length; i++) if (st.rounds[i] && st.rounds[i].id === r.id) return;
    var pnl = win - r.staked;
    st.games = num(st.games) + 1;
    if (pnl > 0) st.wins = num(st.wins) + 1;
    else if (pnl < 0) st.losses = num(st.losses) + 1;
    else st.pushes = num(st.pushes) + 1;
    st.pnl = num(st.pnl) + pnl;
    st.totalWon = num(st.totalWon) + win;
    st.totalLost = num(st.totalLost) + r.staked;
    if (win > num(st.maxWin)) st.maxWin = win;
    st.numHistory.push(r.num);
    if (st.numHistory.length > 500) st.numHistory = st.numHistory.slice(-500);
    st.rounds.unshift({ n: st.games, num: r.num, color: r.color, staked: r.staked, betType: r.betType,
      outcome: pnl > 0 ? 'win' : pnl < 0 ? 'loss' : 'push', pnl: pnl, id: r.id });
    if (st.rounds.length > 100) st.rounds = st.rounds.slice(0, 100);
    writeJSON('rouletteStats', st);
    var tx = readJSON('rouletteTxHistory', []);
    if (!Array.isArray(tx)) tx = [];
    var now = Date.now();
    if (win > 0) tx.unshift({ desc: 'Рулетка — выплата (' + r.num + ')', amount: win, ts: now });
    tx.unshift({ desc: 'Рулетка — ставка', amount: -r.staked, ts: now });
    writeJSON('rouletteTxHistory', tx.slice(0, 150));
    markLocalDirty();
  }

  function recoverPending() {
    var p = readJSON(PENDING_KEY, {}) || {};
    var total = 0, lost = 0, infoTotal = 0;
    var bal = getBalance();
    Object.keys(p).forEach(function (k) {
      var e = p[k];
      if (typeof e === 'number') e = { a: e, o: 0, b: null };   // old journal format
      if (!e || typeof e !== 'object') return;
      var amt = Math.floor(num(e.a));
      if (amt <= 0 && !e.r) return;
      if (e.o) { lost += amt; return; }
      if (typeof e.b === 'number' && bal > e.b) return;         // already settled
      total += amt;
      if (e.r && k === 'roulette') { infoTotal += amt; try { recordRouletteRound(e.r, amt); } catch (x) {} }
    });
    lastForfeited = lost;
    // Credit first, clear second: after a crash in between the balance is above
    // the stored baseline, so the next start cannot pay the stake twice.
    if (total > 0) {
      setBalance(bal + total);
      if (total - infoTotal > 0) recordTx('Возврат ставки (прерванный раунд)', total - infoTotal);
      addTrust(total);
    }
    try { localStorage.removeItem(PENDING_KEY); } catch (e) {}
    return total;
  }

  // ------------------------------------------------- leaderboard plausibility
  // The balance lives in localStorage, so a console edit would reach the
  // ranking. A submission is skipped when the balance grew by more than the
  // rounds played since the last accepted value could explain.
  function addTrust(amount) {
    var t = readJSON(TRUST_KEY, null);
    if (t && typeof t.bal === 'number') {
      t.bal += Math.max(0, num(amount));
      writeJSON(TRUST_KEY, t);
    }
  }
  function isPlausible() {
    var bal = getBalance();
    var games = totals().games;
    var t = readJSON(TRUST_KEY, null);
    if (!t || typeof t.bal !== 'number') {
      writeJSON(TRUST_KEY, { bal: bal, games: games });
      return true;
    }
    var allowed = t.bal + Math.max(0, games - num(t.games)) * MAX_ROUND_GAIN;
    if (bal > allowed) return false;
    writeJSON(TRUST_KEY, { bal: bal, games: games });
    return true;
  }

  // ------------------------------------------------------------ cloud save
  // Progress = rounds played. It is compared instead of clock time, so a wrong
  // device clock cannot make an older save win.
  function progressOf(getter) {
    var n = 0;
    STATS_KEYS.forEach(function (k) {
      var v = getter(k);
      if (!v) return;
      try { var st = JSON.parse(v); n += num(st && st.games); } catch (e) {}
    });
    return n;
  }
  function localProgress() { return progressOf(raw); }

  function snapshot() {
    var data = {
      balance: getBalance(),
      tx: getTxHistory().slice(0, 40),
      progress: localProgress(),
      epoch: num(raw(EPOCH_KEY)),
      updated: Date.now()
    };
    STATS_KEYS.concat(TX_KEYS).forEach(function (k) {
      var v = raw(k);
      if (v !== null && v.length < 60000) data[k] = v;
    });
    // Yandex limits player data (~200 KB): drop the bulky history first.
    try {
      if (JSON.stringify(data).length > 180000) TX_KEYS.forEach(function (k) { delete data[k]; });
    } catch (e) {}
    return data;
  }

  function scheduleCloud() {
    if (!ysdk || !ysdk.getPlayer) return;
    if (cloudTimer) clearTimeout(cloudTimer);
    cloudTimer = setTimeout(pushCloud, 1200);
  }

  function pushCloud(immediate) {
    if (!ysdk || !ysdk.getPlayer) return Promise.resolve();
    if (cloudTimer) { clearTimeout(cloudTimer); cloudTimer = 0; }
    var player = RC.player();
    if (!player || !player.setData) return Promise.resolve();
    // The whole snapshot lives under CLOUD_KEY: pullCloud() reads exactly that
    // key, so writing flat top-level keys here would never be found on load.
    var payload = {};
    payload[CLOUD_KEY] = snapshot();
    rawSet('rcMeta', JSON.stringify({ ts: payload[CLOUD_KEY].updated }));
    return player.setData(payload, true).catch(function () {});
  }

  function pullCloud() {
    if (!ysdk || !ysdk.getPlayer) return Promise.resolve();
    return ysdk.getPlayer().then(function (player) {
      RC.setPlayer(player);
      if (!player.getData) return;
      return player.getData([CLOUD_KEY]).then(function (res) {
        var cloud = res && res[CLOUD_KEY];
        if (!cloud || typeof cloud !== 'object') return;
        // Pick the copy with more progress, not the one with the later clock.
        var localTs = readJSON('rcMeta', { ts: 0 }).ts || 0;
        var lEpoch = num(raw(EPOCH_KEY)), cEpoch = num(cloud.epoch);
        var lProg = localProgress();
        var cProg = typeof cloud.progress === 'number'
          ? cloud.progress
          : progressOf(function (k) { return typeof cloud[k] === 'string' ? cloud[k] : null; });
        var useCloud;
        if (cEpoch !== lEpoch) useCloud = cEpoch > lEpoch;          // a reset wins over older data
        else if (cProg !== lProg) useCloud = cProg > lProg;
        else useCloud = num(cloud.updated) > localTs;                // equal progress: clock is the tie-break
        if (!useCloud) {
          if (lProg !== cProg || lEpoch !== cEpoch) scheduleCloud(); // push the better local copy
          return;
        }
        try { localStorage.removeItem(TRUST_KEY); } catch (e) {}
        if (cEpoch) rawSet(EPOCH_KEY, String(cEpoch));

        // A fresh session has no local progress, so the cloud copy wins.
        var cloudBal = parseInt(cloud.balance, 10);
        if (!isNaN(cloudBal) && cloudBal >= 0) {
          rawSet(BAL_KEY, String(cloudBal));
        }
        if (Array.isArray(cloud.tx)) {
          rawSet('rcTxHistory', JSON.stringify(cloud.tx));
        }
        Object.keys(cloud).forEach(function (k) {
          if (k === 'balance' || k === 'tx' || k === 'updated' || k === 'progress' || k === 'epoch' || k === CLOUD_KEY) return;
          if (typeof cloud[k] === 'string') rawSet(k, cloud[k]);
        });
        rawSet('rcMeta', JSON.stringify({ ts: cloud.updated || Date.now() }));
      });
    }).catch(function () {});
  }

  function markLocalDirty() {
    rawSet('rcMeta', JSON.stringify({ ts: Date.now() }));
    scheduleCloud();
  }

  // A second open tab: pick up balance changes made elsewhere.
  window.addEventListener('storage', function (e) {
    if (e.key !== BAL_KEY || e.newValue === null) return;
    var v = parseInt(e.newValue, 10);
    if (isNaN(v)) return;
    try { window.dispatchEvent(new CustomEvent('rc:balance', { detail: v })); } catch (x) {}
  });

  // ------------------------------------------------------------------- API
  window.RCWallet = {
    getBalance: getBalance,
    setBalance: setBalance,
    addBalance: addBalance,
    recordTx: recordTx,
    getTxHistory: getTxHistory,
    setPending: setPending,
    hasPending: hasPending,
    recoverPending: recoverPending,
    rawSet: rawSet,
    lastForfeited: function () { return lastForfeited; },
    isPlausible: isPlausible,
    addTrust: addTrust,
    MAX_ROUND_GAIN: MAX_ROUND_GAIN,
    getStats: function (key) { return readJSON(key, null); },
    getGameStats: function () { return allStats(); },
    getTotals: function () { return totals(); },
    getHistory: mergedHistory,
    resetAll: resetAll,
    markDirty: markLocalDirty,
    pushCloud: pushCloud,
    scheduleCloud: scheduleCloud,
    setSdk: function (s) { ysdk = s; },
    getSdk: function () { return ysdk; },
    init: function () { return pullCloud(); },
    GAMES: GAMES,
    STORAGE_KEYS: { balance: BAL_KEY, stats: STATS_KEYS, tx: TX_KEYS }
  };
})();