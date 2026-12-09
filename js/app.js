(function () {
  'use strict';

  // Ads can be switched off with ?noads=1 (local runs, screenshots, tests).
var ADS_ENABLED = !/[?&]noads=1/.test(location.search);
  var LEADERBOARD = 'reaperMaxWin';
  var LEADERBOARD_BALANCE = 'reaperBalance';
  var START_BALANCE = 10000;

  var REWARD = 10000;
  var INTERSTITIAL_EVERY = 2;

  var screens = ['home', 'blackjack', 'poker', 'videopoker', 'roulette', 'baccarat', 'crazytime', 'dragonwild', 'profile', 'balance'];
  var current = null;
  var player = null;
  var ysdk = null;
  var sdkReady = false;
  var switchCount = 0;
  var adOpen = false;
  var submittedScore = 0;
  var submittedBalance = -1;
  var lbRequestAt = 0;
  var balanceScoreAt = 0;

  var themeLink = null;
  var loader = null;
  var toastTimer = 0;
  var confirmBoxEl = null;

  function $(id) { return document.getElementById(id); }
  function fmt(n) { return window.RC_FMT(n); }

  // ------------------------------------------------------------ SVG icons
  // Icon-only top-bar buttons. The games repaint these on every toggle.
  var AUDIO_ICONS = {
    sfxOn: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 5 6 9H3v6h3l5 4V5z"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M18.4 5.6a9 9 0 0 1 0 12.8"/></svg>',
    sfxOff: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 5 6 9H3v6h3l5 4V5z"/><line x1="16" y1="9" x2="22" y2="15"/><line x1="22" y1="9" x2="16" y2="15"/></svg>',
    musicOn: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/></svg>',
    musicOff: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/><line x1="3" y1="3" x2="21" y2="21"/></svg>'
  };

  function paintAudioBtn(btn, enabled, kind) {
    if (!btn) return;
    btn.innerHTML = AUDIO_ICONS[kind + (enabled ? 'On' : 'Off')] || '';
    btn.classList.toggle('muted', !enabled);
    btn.style.opacity = '';
  }

  // -------------------------------------------------------- avatar button
  // Every top bar carries a circular profile button; the photo comes from the
  // Yandex player profile, guests get the fallback person icon.
  function renderAvatars() {
    var photo = '';
    try { if (player && player.getPhoto) photo = player.getPhoto('small') || ''; } catch (e) {}
    var btns = document.querySelectorAll('.rc-ava-btn');
    for (var i = 0; i < btns.length; i++) {
      var img = btns[i].querySelector('.rc-ava-img');
      var fb = btns[i].querySelector('.rc-ava-fallback');
      if (!img || !fb) continue;
      if (photo) {
        if (img.getAttribute('src') !== photo) img.src = photo;
        img.hidden = false;
        fb.hidden = true;
      } else {
        img.hidden = true;
        fb.hidden = false;
      }
    }
  }

  // ------------------------------------------------------------ audio mute
  // Yandex requires silence during ads and while the tab is hidden.
  var audioCtxs = [], mediaEls = [], audioMuted = false, resumedMedia = [];
  (function () {
    var AC = window.AudioContext || window.webkitAudioContext;
    if (AC) {
      var origResume = AC.prototype.resume;
      AC.prototype.resume = function () { return audioMuted ? Promise.resolve() : origResume.call(this); };
      var Wrapped = function () { var c = new AC(); audioCtxs.push(c); return c; };
      Wrapped.prototype = AC.prototype;
      window.AudioContext = Wrapped; window.webkitAudioContext = Wrapped;
    }
    var origPlay = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function () {
      if (mediaEls.indexOf(this) === -1) mediaEls.push(this);
      if (audioMuted) return Promise.resolve();
      return origPlay.call(this);
    };
  })();
  function setAudioMuted(m) {
    if (m === audioMuted) return;
    audioMuted = m;
    if (m) {
      audioCtxs.forEach(function (c) { try { c.suspend(); } catch (e) {} });
      resumedMedia = mediaEls.filter(function (e) { return !e.paused; });
      resumedMedia.forEach(function (e) { try { e.pause(); } catch (x) {} });
    } else {
      audioCtxs.forEach(function (c) { try { c.resume(); } catch (e) {} });
      resumedMedia.forEach(function (e) { try { e.play(); } catch (x) {} });
      resumedMedia = [];
    }
  }
  document.addEventListener('contextmenu', function (e) { e.preventDefault(); });

  // ------------------------------------------------------------------ toast
  function toast(msg) {
    var el = $('rc-toast');
    if (!el) return;
    el.innerHTML = msg;
    el.classList.add('show');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.remove('show'); }, 2400);
  }

  // --------------------------------------------------------------- balance
  // Screens paint their own balance chips: games react to the rc:balance event
  // from the wallet, the menu and profile repaint on navigation. This hook stays
  // for anything that just needs "the wallet changed" bookkeeping.
  function renderBalance() {}

  // The "out of funds" offer is checked a moment later, not on the spot: a game
  // takes the stake from the wallet a few statements before it journals the
  // round, and the offer must never pop up over a round that is still running.
  var noFundsTimer = 0;
  function checkNoFunds(v) {
    var box = $('rc-nofunds');
    if (!box) return;
    var bal = typeof v === 'number' ? v : RCWallet.getBalance();
    if (bal > 0) { box.hidden = true; return; }              // funds came back some other way
    if (noFundsTimer) clearTimeout(noFundsTimer);
    noFundsTimer = setTimeout(showNoFundsIfIdle, 350);
  }

  function showNoFundsIfIdle() {
    noFundsTimer = 0;
    var box = $('rc-nofunds');
    if (!box || RCWallet.getBalance() > 0) return;
    if (['blackjack', 'poker', 'videopoker', 'roulette', 'baccarat', 'crazytime', 'dragonwild'].indexOf(current) === -1) return;
    // A stake is on the table (cards dealt, chips placed, wheel spinning): do not
    // cover the round. The wallet calls checkNoFunds again once it is settled.
    if (RCWallet.hasPending && RCWallet.hasPending()) return;
    box.hidden = false;
  }

  function closeNoFunds() {
    var box = $('rc-nofunds');
    if (box) box.hidden = true;
  }

  // --------------------------------------------------------- lazy game code
  var GAME_JS = {
    home: 'js/games/home.js',
    blackjack: 'js/games/blackjack.js',
    poker: 'js/games/poker.js',
    videopoker: 'js/games/videopoker.js',
    roulette: 'js/games/roulette.js',
    baccarat: 'js/games/baccarat.js',
    crazytime: 'js/games/crazytime.js',
    dragonwild: 'js/games/dragonmage-embed.js'
  };
  var loaded = {};

  function loadGame(key) {
    if (loaded[key]) return loaded[key];
    loaded[key] = new Promise(function (resolve, reject) {
      var s = document.createElement('script');
      s.src = GAME_JS[key] + '?v=28';
      s.onload = function () {
        if (!window.RCG || !window.RCG[key]) {
          reject(new Error('module did not register: ' + key));
          return;
        }
        resolve(true);
      };
      s.onerror = function () { reject(new Error('failed: ' + key)); };
      document.head.appendChild(s);
    }).catch(function (err) {
      console.error(err);
      delete loaded[key];
      toast('Не удалось загрузить игру. <button type="button" onclick="RC.retryGame()">Повторить</button>');
      return false;
    });
    return loaded[key];
  }

  function retryCurrentGame() {
    var key = current;
    if (!key || !GAME_JS[key] || loaded[key]) return;
    toast('Повторная загрузка игры…');
    loadGame(key).then(function (ok) {
      if (!ok || current !== key) return;
      refreshModule(key);
      renderBalance();
      toast('Игра успешно загружена');
    });
  }

  function mod(key) {
    return (window.RCG && window.RCG[key]) || null;
  }

  function refreshModule(key) {
    var m = mod(key);
    if (!m) return;
    try { if (typeof m.updateUI === 'function') m.updateUI(); } catch (e) {}
  }

  // ------------------------------------------------------------- navigation
  function go(key) {
    if (screens.indexOf(key) === -1) key = 'home';
    if (key === current) return;

    var from = current;
    if (from) {
      var prev = mod(from);
      if (prev && typeof prev.destroy === 'function') {
        try { prev.destroy(); } catch (e) {}
      }
      // A balance / bonus modal left open would still cover the screen on return.
      var prevEl = $('screen-' + from);
      if (prevEl && prevEl.querySelectorAll) {
        prevEl.querySelectorAll('.balance-modal-overlay.open, .bonus-modal-overlay.open').forEach(function (el) {
          el.classList.remove('open');
        });
      }
    }
    closeNoFunds();

    swapTheme(key);
    current = key;
    document.documentElement.classList.toggle('rc-crazytime-active', key === 'crazytime');

    screens.forEach(function (k) {
      var el = $('screen-' + k);
      if (el) el.hidden = (k !== key);
    });

    renderBalance();
    submitBestScore();
    submitBalanceScore();
    if (key !== 'home' && key !== 'profile' && key !== 'balance') checkNoFunds();

    if (key === 'profile' || key === 'balance') {
      // These screens ship with the page (no lazy game bundle).
      var ui = mod(key);
      if (ui && typeof ui.render === 'function') ui.render();
    } else {
      loadGame(key).then(function (ok) {
        if (!ok || current !== key) return;
        refreshModule(key);
        renderBalance();
      });
    }

    if (from && from !== 'home' && from !== 'profile' && from !== 'balance') {
      switchCount++;
      if (switchCount % INTERSTITIAL_EVERY === 0) interstitial();
    }

    try { window.scrollTo(0, 0); } catch (e) {}
    // menu / bonuses / profile scroll inside their own container, not the page
    try { var shown = $('screen-' + key); if (shown) shown.scrollTop = 0; } catch (e) {}
  }

  function swapTheme(key) {
    if (!themeLink) themeLink = $('rc-theme');
    if (!themeLink) return;
    // The profile and the bonus screens reuse the main menu look.
    themeLink.href = 'css/' + (key === 'profile' || key === 'balance' ? 'home' : key) + '.css?v=' + (key === 'dragonwild' ? '15' : '7');
  }

  // Every theme is fetched up front, so switching screens never shows a screen
  // painted by the previous theme (or by none at all).
  function preloadThemes() {
    ['home', 'blackjack', 'poker', 'videopoker', 'roulette', 'baccarat', 'crazytime', 'dragonwild'].forEach(function (key) {
      var l = document.createElement('link');
      l.rel = 'preload';
      l.as = 'style';
      l.href = 'css/' + key + '.css?v=' + (key === 'dragonwild' ? '15' : '7');
      document.head.appendChild(l);
    });
  }

  // -------------------------------------------------------------- rewarded
  // A stuck ad flag would freeze the whole casino, so every ad call is bounded
  // by a watchdog that releases gameplay even if no callback ever arrives.
  var AD_OPEN_TIMEOUT = 12000;   // ad never opened -> SDK is not answering
  var AD_WATCHDOG = 120000;      // ad opened but never closed

  function currentSdk() {
    return RCWallet.getSdk() || ysdk;
  }

  function releaseAd() {
    if (!adOpen) return;
    adOpen = false;
    if (document.visibilityState === 'visible') setAudioMuted(false);
    gameplayStart();
  }

  function runAd(kind, callbacks) {
    if (adOpen) return;
    var done = false;
    var earned = false;

    function finish() {
      if (done) return;
      done = true;
      if (watchdog) clearTimeout(watchdog);
      releaseAd();
      // Only onRewarded counts; a plain onClose must not grant anything.
      if (earned && callbacks.onDone) callbacks.onDone();
    }

    var watchdog = setTimeout(function () {
      console.warn('ad never opened:', kind);
      finish();
      toast('Реклама не запустилась, попробуйте позже');
    }, AD_OPEN_TIMEOUT);

    adOpen = true;
    setAudioMuted(true);
    gameplayStop();

    var sdk = currentSdk();

    var handlers = {
      onOpen: function () {
        if (watchdog) clearTimeout(watchdog);
        watchdog = setTimeout(function () {
          console.warn('ad open but never closed:', kind);
          finish();
        }, AD_WATCHDOG);
      },
      onRewarded: function () { earned = true; },
      onClose: function () {
        finish();
        if (!earned && callbacks.onAbort) callbacks.onAbort();
      },
      onError: function () {
        finish();
        if (callbacks.onError) callbacks.onError();
      }
    };

    try {
      if (kind === 'rewarded') {
        if (!sdk || !sdk.adv || !sdk.adv.showRewardedVideo) throw new Error('no adv api');
        sdk.adv.showRewardedVideo({ callbacks: handlers });
      } else {
        if (!sdk || !sdk.adv || !sdk.adv.showFullscreenAdv) throw new Error('no adv api');
        sdk.adv.showFullscreenAdv({ callbacks: handlers });
      }
    } catch (err) {
      console.warn('ad call failed', kind, err);
      finish();
      if (callbacks.onError) callbacks.onError();
    }
  }

  function rewardFunds(amount) {
    amount = amount || REWARD;
    if (adOpen) return;

    var sdk = currentSdk();
    if (!ADS_ENABLED) {
      // ?noads=1 (local tests only): credit without an ad.
      grantFunds(amount, 'Бонус (тест)');
      return;
    }
    if (!sdk || !sdk.adv || !sdk.adv.showRewardedVideo) {
      toast('Реклама недоступна, попробуйте позже');
      return;
    }

    runAd('rewarded', {
      onDone: function () { grantFunds(amount, 'Бонус за рекламу'); },
      onAbort: function () { toast('Бонус не начислен — нужно досмотреть ролик'); },
      onError: function () { toast('Реклама недоступна, попробуйте позже'); }
    });
  }

  function grantFunds(amount, desc) {
    RCWallet.addBalance(amount);
    RCWallet.addTrust(amount);
    RCWallet.recordTx(desc, amount);
    closeNoFunds();
    refreshModule(current);
    toast('+' + fmt(amount) + ' — ' + desc);
  }

  // Ad reward, timers and clicker live on the bonuses screen.
  function openBonuses() {
    go('balance');
  }

  // ---------------------------------------------------------- interstitial
  function interstitial() {
    if (!ADS_ENABLED) return;
    var s = currentSdk();
    if (adOpen || !s || !s.adv || !s.adv.showFullscreenAdv) return;
    runAd('interstitial', {});
  }

  // --------------------------------------------------------- leaderboard
  // ysdk.isAvailableMethod() returns a Promise<boolean>, so the availability
  // check must be awaited before writing a score.
  function leaderboardWrite(score, board, onDone) {
    if (!sdkReady || !player || !ysdk.leaderboards) return;
    try {
      var authorized = true;
      try { authorized = !!player.isAuthorized(); } catch (e) {}
      if (!authorized) return;

      var send = function () {
        ysdk.leaderboards.setScore(board, score).then(onDone).catch(function () {});
      };
      if (!ysdk.isAvailableMethod) { send(); return; }
      Promise.resolve(ysdk.isAvailableMethod('leaderboards.setScore'))
        .then(function (available) { if (available) send(); })
        .catch(function () {});
    } catch (e) {}
  }

  function bestScore() {
    var list = RCWallet.getGameStats();
    var best = 0;
    list.forEach(function (g) {
      if (g.best > best && g.best <= RCWallet.MAX_ROUND_GAIN) best = g.best;
      if (g.pnl > best) best = g.pnl;
    });
    return Math.max(0, Math.floor(best));
  }

  function submitBestScore() {
    var score = bestScore();
    if (score <= 0 || score <= submittedScore) return;
    leaderboardWrite(score, LEADERBOARD, function () {
      submittedScore = score;
    });
  }

  // Balance ranking. The platform allows one score write per second, so this
  // is throttled and only sent when the wallet actually moved.
  function submitBalanceScore(force) {
    var balance = RCWallet.getBalance();
    if (balance <= 0) return;
    if (!force && balance <= submittedBalance) return;

    var now = Date.now();
    if (now - balanceScoreAt < 15000) return;
    balanceScoreAt = now;
    if (!RCWallet.isPlausible()) return;   // balance jumped more than play can explain

    leaderboardWrite(balance, LEADERBOARD_BALANCE, function () {
      submittedBalance = balance;
    });
  }

  function login() {
    if (!sdkReady || !ysdk || !ysdk.auth || !ysdk.auth.openAuthDialog) {
      toast('Вход доступен в Яндекс Играх');
      return Promise.resolve(false);
    }
    return ysdk.auth.openAuthDialog().then(function () {
      return ysdk.getPlayer().then(function (p) {
        player = p;
        RC.setPlayer(p);
        submittedScore = 0;
        submittedBalance = -1;
        submitBestScore();
        submitBalanceScore(true);
        if (window.RCG && window.RCG.profile) window.RCG.profile.render();
        toast('Вы вошли в Яндекс ID');
        return true;
      });
    }).catch(function () {
      toast('Авторизация отменена');
      return false;
    });
  }

  // Native confirm() is unreliable inside the platform iframe, so destructive
  // actions go through this in-game dialog instead.
  function confirmBox(message) {
    var box = confirmBoxEl || ($('rc-confirm') || (function () {
      var el = document.createElement('div');
      el.id = 'rc-confirm';
      el.className = 'rc-modal';
      el.hidden = true;
      el.innerHTML =
        '<div class="rc-modal-box">' +
          '<div class="rc-modal-title">' + escapeHtml(message) + '</div>' +
          '<div class="rc-modal-actions">' +
            '<button class="rc-ghost" id="rc-confirm-no">Отмена</button>' +
            '<button class="rc-primary" id="rc-confirm-yes">Продолжить</button>' +
          '</div>' +
        '</div>';
      document.body.appendChild(el);
      return el;
    })());
    confirmBoxEl = box;
    var ttl = box.querySelector('.rc-modal-title'); if (ttl) ttl.textContent = message;

    return new Promise(function (resolve) {
      box.hidden = false;
      var yes = document.getElementById('rc-confirm-yes');
      var no = document.getElementById('rc-confirm-no');

      function done(v) {
        box.hidden = true;
        yes.removeEventListener('click', onYes);
        no.removeEventListener('click', onNo);
        box.removeEventListener('click', onBg);
        resolve(v);
      }
      function onYes() { done(true); }
      function onNo() { done(false); }
      function onBg(e) { if (e.target === box) done(false); }

      yes.addEventListener('click', onYes);
      no.addEventListener('click', onNo);
      box.addEventListener('click', onBg);
    });
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  // ---------------------------------------------------------- SDK wiring
  function gameplayStart() {
    if (ysdk && ysdk.features && ysdk.features.GameplayAPI) ysdk.features.GameplayAPI.start();
  }
  function gameplayStop() {
    if (ysdk && ysdk.features && ysdk.features.GameplayAPI) ysdk.features.GameplayAPI.stop();
  }

  // Yandex serves /sdk.js for games hosted on its platform. GitHub Pages
  // and other custom hosts must load the official SDK distribution URL.
  function sdkUrlForHost(hostname) {
    var host = String(hostname || '').toLowerCase();
    var localHost = host === 'localhost' || host === '127.0.0.1' || host.endsWith('.localhost');
    var yandexHost = host === 'yandex.ru' || host.endsWith('.yandex.ru') ||
      host === 'yandex.com' || host.endsWith('.yandex.com') ||
      host === 'yandex.net' || host.endsWith('.yandex.net');
    return (localHost || yandexHost)
      ? '/sdk.js'
      : 'https://sdk.games.s3.yandex.net/sdk.js';
  }

  function loadYandexSdk() {
    if (typeof YaGames !== 'undefined') return Promise.resolve(true);
    if (window.__rcYandexSdkPromise) return window.__rcYandexSdkPromise;

    var url = sdkUrlForHost(window.location && window.location.hostname);
    window.__rcYandexSdkPromise = new Promise(function (resolve) {
      var script = document.createElement('script');
      var settled = false;
      var timeout = window.setTimeout(function () { finish(false); }, 8000);

      function finish(ok) {
        if (settled) return;
        settled = true;
        window.clearTimeout(timeout);
        if (!ok) console.warn('Yandex Games SDK unavailable at ' + url + '; continuing in preview mode.');
        resolve(!!ok && typeof YaGames !== 'undefined');
      }

      script.src = url;
      script.async = true;
      script.onload = function () { finish(true); };
      script.onerror = function () { finish(false); };
      document.head.appendChild(script);
    });
    return window.__rcYandexSdkPromise;
  }

  function initSdk() {
    return loadYandexSdk().then(function (loaded) {
      if (!loaded || typeof YaGames === 'undefined') return null;
      return YaGames.init().then(function (sdk) {
        ysdk = sdk;
        sdkReady = true;
        try { if (window.RCI18N) RCI18N.useSdk(sdk); } catch (e) {}
        RCWallet.setSdk(sdk);

        return sdk.getPlayer().then(function (p) {
          player = p;
          renderAvatars();
          return p;
        }).catch(function () { return null; });
      });
    }).catch(function (err) {
      console.warn('SDK init failed', err);
      return null;
    });
  }

  function hideLoader() {
    if (loader) loader.classList.add('hidden');
    // LoadingAPI.ready() tells the platform the game is fully loaded and
    // playable — call it only when the first screen is actually shown.
    if (ysdk && ysdk.features && ysdk.features.LoadingAPI) {
      try { ysdk.features.LoadingAPI.ready(); } catch (e) {}
    }
    gameplayStart();
  }

  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'visible') {
      if (!adOpen) setAudioMuted(false);
      gameplayStart();
      renderBalance();
    } else {
      setAudioMuted(true);
      gameplayStop();
      RCWallet.pushCloud();
    }
  });

  window.addEventListener('pagehide', function () { RCWallet.pushCloud(); });
  window.addEventListener('beforeunload', function () { RCWallet.pushCloud(); });

  // --------------------------------------------------------------- public
  window.RC = {
    go: go,
    retryGame: retryCurrentGame,
    toast: toast,
    paintAudioBtn: paintAudioBtn,
    renderAvatars: renderAvatars,
    rewardFunds: rewardFunds,
    grantFunds: grantFunds,
    openBonuses: openBonuses,
    interstitial: interstitial,
    login: login,
    confirmBox: confirmBox,
    closeNoFunds: closeNoFunds,
    renderBalance: renderBalance,
    checkNoFunds: checkNoFunds,
    submitBalanceScore: submitBalanceScore,

    getBalance: function () { return RCWallet.getBalance(); },
    // Games already re-render through the rc:balance event that the wallet
    // dispatches, so this must not call back into their updateUI: that would
    // loop through saveBalance -> setBalance -> updateUI.
    setBalance: function (v) {
      RCWallet.setBalance(v);
    },
    recordTx: function (desc, amount) { RCWallet.recordTx(desc, amount); },
    markDirty: function () { RCWallet.markDirty(); },

    setPlayer: function (p) { player = p; renderAvatars(); },
    player: function () { return player; },
    isSdkReady: function () { return sdkReady; },
    inPlay: function () { return !adOpen; },
    current: function () { return current; },

    LEADERBOARD: LEADERBOARD,
    LEADERBOARD_BALANCE: LEADERBOARD_BALANCE,
    START_BALANCE: START_BALANCE
  };

  window.RCWallet.markDirty = RCWallet.markDirty;

  // ------------------------------------------------------------------ boot
  loader = $('rc-loader');
  themeLink = $('rc-theme');
  preloadThemes();

  initSdk()
    .then(function () { return RCWallet.init(); })
    .then(function () {
      // Only a genuinely new player starts with the welcome bankroll; an
      // existing player keeps whatever the cloud restore put in the wallet.
      if (localStorage.getItem('casinoBalance') === null) {
        RCWallet.setBalance(START_BALANCE);
      }
      var back = RCWallet.recoverPending();
      renderBalance();
      hideLoader();
      go('home');
      var forfeited = RCWallet.lastForfeited();
      if (back > 0) setTimeout(function () { toast('Ставка прерванного раунда возвращена: +' + fmt(back)); }, 600);
      else if (forfeited > 0) setTimeout(function () { toast('Раунд прервался после раздачи — ставка не возвращается'); }, 600);
    })
    .catch(function (err) {
      console.error(err);
      if (localStorage.getItem('casinoBalance') === null) {
        RCWallet.setBalance(START_BALANCE);
      }
      renderBalance();
      hideLoader();
      go('home');
    });
})();