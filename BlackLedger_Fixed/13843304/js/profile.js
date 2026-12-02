(function () {
  'use strict';

  var BOARD_BALANCE = 'reaperBalance';
  var BOARD_WIN = 'reaperMaxWin';
  var HISTORY_LIMIT = 200;

  var activeTab = 'stats';
  var board = 'balance';
  var historyFilter = 'all';
  var boardAt = 0;

  function $(id) { return document.getElementById(id); }

  function fmt(n) {
    return window.RC_FMT(n);
  }

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function when(ts) {
    var d = new Date(num(ts));
    return d.toLocaleDateString(window.RC_LOCALE(), { day: '2-digit', month: '2-digit' }) + ' ' +
           d.toLocaleTimeString(window.RC_LOCALE(), { hour: '2-digit', minute: '2-digit' });
  }

  function num(v) {
    var n = Number(v);
    return isFinite(n) ? n : 0;
  }

  // ------------------------------------------------------------- identity
  function renderIdentity() {
    var p = RC.player();
    var name = $('pf-name');
    var sub = $('pf-sub');
    var av = $('pf-avatar');
    var auth = $('pf-auth');

    if (p) {
      var pname = '';
      try { pname = p.getName() || ''; } catch (e) {}
      var authorized = false;
      try { authorized = !!p.isAuthorized(); } catch (e) {}

      name.textContent = pname || 'Игрок';
      sub.textContent = authorized
        ? 'Авторизован • прогресс сохраняется в облаке'
        : 'Гость • войдите, чтобы прогресс сохранялся';

      var photo = '';
      try { photo = p.getPhoto('medium') || ''; } catch (e) {}
      if (photo) {
        av.innerHTML = '<img src="' + esc(photo) + '" alt="">';
      } else {
        av.innerHTML = '<span>' + (pname ? esc(pname.charAt(0).toUpperCase()) : '👤') + '</span>';
      }
      auth.hidden = authorized;
    } else {
      name.textContent = 'Игрок';
      sub.textContent = 'Рейтинг доступен в Яндекс Играх';
      auth.hidden = true;
    }
  }

  // ------------------------------------------------------------ statistics
  function renderStats() {
    var list = RCWallet.getGameStats();
    var t = RCWallet.getTotals(list);

    $('pf-games').textContent = t.games;
    $('pf-wins').textContent = t.wins;
    $('pf-losses').textContent = t.losses;
    $('pf-draws').textContent = t.draws;
    $('pf-won').innerHTML = fmt(t.won);
    $('pf-lost').innerHTML = fmt(t.lost);
    $('pf-best').innerHTML = fmt(t.best);

    var pnl = $('pf-pnl');
    pnl.innerHTML = (t.pnl >= 0 ? '+' : '') + fmt(t.pnl);
    pnl.className = 'pf-value ' + (t.pnl > 0 ? 'pf-win' : t.pnl < 0 ? 'pf-loss' : '');

    $('pf-rate').textContent = t.winRate + '%';

    var w = t.rounds > 0 ? Math.round((t.wins / t.rounds) * 100) : 0;
    var d = t.rounds > 0 ? Math.round((t.draws / t.rounds) * 100) : 0;
    var l = t.rounds > 0 ? Math.max(0, 100 - w - d) : 0;
    $('pf-bar-win').style.width = w + '%';
    $('pf-bar-draw').style.width = d + '%';
    $('pf-bar-loss').style.width = l + '%';
    $('pf-bar-win-label').textContent = 'Победы ' + w + '%';
    $('pf-bar-draw-label').textContent = 'Ничьи ' + d + '%';
    $('pf-bar-loss-label').textContent = 'Поражения ' + l + '%';

    $('pf-games-list').innerHTML = list.map(function (g) {
      var rounds = g.wins + g.losses + g.draws;
      var rate = rounds > 0 ? Math.round((g.wins / rounds) * 100) : 0;
      var extras = [];
      if (g.blackjacks) extras.push('Блэкджеков: ' + g.blackjacks);
      if (g.splits) extras.push('Сплитов: ' + g.splits);
      if (g.folds) extras.push('Фолдов: ' + g.folds);
      if (g.draws) extras.push('Ничьих: ' + g.draws);
      if (g.bestCombo) extras.push('Лучшая комбо: ' + g.bestCombo);

      return '<div class="pf-game">' +
        '<div class="pf-game-head">' +
          '<span class="pf-game-icon">' + g.icon + '</span>' +
          '<span class="pf-game-name">' + esc(g.name) + '</span>' +
          '<span class="pf-game-rate">винрейт ' + rate + '%</span>' +
        '</div>' +
        '<div class="pf-game-rows">' +
          row('Партий', g.games) +
          row('Побед', g.wins, 'pf-win') +
          row('Поражений', g.losses, 'pf-loss') +
          row('Выиграно', fmt(g.won), 'pf-win') +
          row('Проиграно', fmt(g.lost), 'pf-loss') +
          row('Чистый P&L', (g.pnl >= 0 ? '+' : '') + fmt(g.pnl), g.pnl >= 0 ? 'pf-win' : 'pf-loss') +
          row('Лучший выигрыш', fmt(g.best)) +
        '</div>' +
        (extras.length ? '<div class="pf-game-extra">' + extras.map(esc).join(' · ') + '</div>' : '') +
      '</div>';
    }).join('');
  }

  // Values are built here (numbers, fmt() output with the currency SVG), so they
  // must stay HTML — escaping them printed the raw <span class="rc-cur"> markup.
  function row(label, value, cls) {
    return '<div class="pf-row"><span class="pf-row-label">' + esc(label) +
           '</span><span class="pf-row-value ' + (cls || '') + '">' + value + '</span></div>';
  }

  // --------------------------------------------------------------- history
  function historyData() {
    var all = RCWallet.getHistory(HISTORY_LIMIT);
    return historyFilter === 'all' ? all : all.filter(function (t) { return t.game === historyFilter; });
  }

  function renderHistoryFilters() {
    var wrap = $('pf-history-filters');
    var games = [{ key: 'all', name: 'Все', icon: '✦' }].concat(RCWallet.GAMES);
    wrap.innerHTML = games.map(function (g) {
      return '<button class="pf-chip' + (historyFilter === g.key ? ' active' : '') +
             '" data-game="' + g.key + '" onclick="RCG.profile.filterHistory(\'' + g.key + '\', this)">' +
             (g.icon || '') + ' ' + esc(g.name) + '</button>';
    }).join('');
  }

  function renderHistory() {
    renderHistoryFilters();
    var list = historyData();

    var income = 0, expense = 0;
    list.forEach(function (t) {
      if (t.amount >= 0) income += t.amount; else expense += -t.amount;
    });
    $('pf-hx-count').textContent = list.length;
    $('pf-hx-in').innerHTML = fmt(income);
    $('pf-hx-out').innerHTML = fmt(expense);

    if (!list.length) {
      $('pf-history-list').innerHTML = '<div class="pf-empty">Операций пока нет — сыграйте партию</div>';
      return;
    }

    $('pf-history-list').innerHTML = list.map(function (t) {
      var credit = t.amount >= 0;
      return '<div class="pf-hx-row">' +
        '<span class="pf-hx-badge" data-game="' + (t.game || 'other') + '">' + esc(t.gameName) + '</span>' +
        '<span class="pf-hx-desc">' + esc(t.desc) + '<i>' + when(t.ts) + '</i></span>' +
        '<span class="pf-hx-sum ' + (credit ? 'pf-win' : 'pf-loss') + '">' +
          (credit ? '+' : '−') + fmt(Math.abs(t.amount)) + '</span>' +
      '</div>';
    }).join('');
  }

  // ------------------------------------------------------------ leaderboard
  function boardName() {
    return board === 'balance' ? BOARD_BALANCE : BOARD_WIN;
  }

  function renderBoardMeta() {
    var meta = $('pf-board-meta');
    var p = RC.player();
    var mine = board === 'balance' ? RC.getBalance() : RCWallet.getTotals().best;
    var auth = false;
    try { auth = !!(p && p.isAuthorized()); } catch (e) {}
    meta.innerHTML = 'Ваш результат: <b>' + fmt(mine) + '</b>' +
      (auth ? '' : ' • <span class="pf-note">войдите в Яндекс ID, чтобы попасть в рейтинг</span>');
  }

  function loadBoard(force) {
    var list = $('pf-board-list');
    renderBoardMeta();
    if (!list) return;

    var sdk = RCWallet.getSdk();
    if (!sdk || !sdk.leaderboards) {
      list.innerHTML = '<div class="pf-empty">Рейтинг доступен в Яндекс Играх</div>';
      return;
    }

    var now = Date.now();
    if (!force && now - boardAt < 4000) return;
    boardAt = now;

    list.innerHTML = '<div class="pf-empty">Загрузка…</div>';
    sdk.leaderboards.getEntries(boardName(), {
      quantityTop: 20,
      includeUser: true,
      quantityAround: 3
    }).then(function (res) {
      var entries = (res && res.entries) || [];
      if (!entries.length) {
        list.innerHTML = '<div class="pf-empty">Рейтинг пока пуст — сыграйте партию!</div>';
        return;
      }
      var me = RC.player();
      var myId = null;
      try { myId = me && me.getUniqueID(); } catch (e) {}

      list.innerHTML = entries.map(function (e) {
        var isMe = myId && e.player && e.player.uniqueID === myId;
        var avatar = '';
        try { avatar = e.player && e.player.getAvatarSrc ? e.player.getAvatarSrc('small') : ''; } catch (err) {}
        return '<div class="pf-board-row' + (isMe ? ' me' : '') + '">' +
          '<span class="pf-board-rank">' + (num(e.rank) + 1) + '</span>' +
          (avatar ? '<img class="pf-board-ava" src="' + esc(avatar) + '" alt="">' : '<span class="pf-board-ava pf-board-ava-empty">👤</span>') +
          '<span class="pf-board-name">' + esc((e.player && e.player.publicName) || 'Игрок') + (isMe ? ' (вы)' : '') + '</span>' +
          '<span class="pf-board-score">' + fmt(e.score) + '</span>' +
        '</div>';
      }).join('');
    }).catch(function () {
      list.innerHTML = '<div class="pf-empty">Рейтинг недоступен. Создайте лидерборд ' + boardName() + ' в консоли разработчика.</div>';
    });
  }

  // ------------------------------------------------------------------ tabs
  function showTab(name, btn) {
    activeTab = name;
    document.querySelectorAll('#screen-profile .pf-tab').forEach(function (b) { b.classList.remove('active'); });
    if (btn) btn.classList.add('active');
    ['stats', 'top', 'history'].forEach(function (t) {
      var p = $('pf-panel-' + t);
      if (p) p.classList.toggle('active', t === name);
    });
    render();
  }

  function render() {
    if (typeof RC_CARDFLIP !== 'undefined') RC_CARDFLIP.updateUI();
    renderIdentity();
    $('pf-balance').innerHTML = fmt(RC.getBalance());

    if (activeTab === 'stats') renderStats();
    else if (activeTab === 'top') loadBoard(false);
    else renderHistory();
  }

  function filterHistory(key, btn) {
    historyFilter = key;
    renderHistory();
  }

  function showBoard(kind) {
    board = kind;
    $('pf-subtab-balance').classList.toggle('active', kind === 'balance');
    $('pf-subtab-win').classList.toggle('active', kind === 'win');
    loadBoard(true);
  }

  function refreshBoard() {
    loadBoard(true);
  }

  function resetStats() {
    RC.confirmBox('Сбросить всю статистику и историю операций? Это нельзя отменить.').then(function (ok) {
      if (!ok) return;
      RCWallet.resetAll();
      RCWallet.setBalance(RC.START_BALANCE);
      render();
      RC.toast('Статистика сброшена');
    });
  }

  window.RCG = window.RCG || {};
  window.RCG.profile = {
    showTab: showTab,
    render: render,
    showBoard: showBoard,
    refreshBoard: refreshBoard,
    filterHistory: filterHistory,
    resetStats: resetStats,
    BOARD_BALANCE: BOARD_BALANCE,
    BOARD_WIN: BOARD_WIN
  };
})();