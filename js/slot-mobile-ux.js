(function () {
  'use strict';
  if (window.__dragonMageUXReady) return;
  window.__dragonMageUXReady = true;

  var BONUS_KEY = 'dmBonusStateV1';
  var AUTO_KEY = 'dmAutoSettingsV1';
  var pendingFreeSpin = false;
  var lastSavedBonusWin = 0;
  var lineSequence = 0;
  var autoRemaining = 0;
  var settings = { spins: 25, stopOnBonus: true, stopOnBigWin: true, bigWinMultiplier: 5 };

  function readJSON(key, fallback) {
    try {
      var value = JSON.parse(localStorage.getItem(key) || 'null');
      return value && typeof value === 'object' ? value : fallback;
    } catch (e) { return fallback; }
  }
  function saveSettings() {
    try { localStorage.setItem(AUTO_KEY, JSON.stringify(settings)); } catch (e) {}
  }
  function loadSettings() {
    var saved = readJSON(AUTO_KEY, {});
    settings.spins = [10, 25, 50, 100].indexOf(Number(saved.spins)) !== -1 ? Number(saved.spins) : 25;
    settings.stopOnBonus = saved.stopOnBonus !== false;
    settings.stopOnBigWin = saved.stopOnBigWin !== false;
    settings.bigWinMultiplier = [3, 5, 10, 20].indexOf(Number(saved.bigWinMultiplier)) !== -1 ? Number(saved.bigWinMultiplier) : 5;
  }
  function saveBonus() {
    var active = !!(inFree || fs > 0 || fsWin > 0);
    try {
      if (!active) {
        localStorage.removeItem(BONUS_KEY);
        lastSavedBonusWin = 0;
        pendingFreeSpin = false;
        return;
      }
      var state = {
        version: 1,
        active: true,
        spins: Math.max(0, Number(fs) || 0),
        totalWin: Math.max(0, Number(fsWin) || 0),
        wilds: Math.max(1, Number(fsWilds) || 1),
        bet: Math.max(100, Number(bet) || 500),
        inFree: !!inFree,
        pending: !!pendingFreeSpin,
        savedAt: Date.now()
      };
      localStorage.setItem(BONUS_KEY, JSON.stringify(state));
      lastSavedBonusWin = state.totalWin;
    } catch (e) {}
  }
  function restoreBonus() {
    var state = readJSON(BONUS_KEY, null);
    if (!state || state.version !== 1 || !state.active) return;
    fs = Math.max(0, Math.floor(Number(state.spins) || 0));
    fsWin = Math.max(0, Number(state.totalWin) || 0);
    fsWilds = Math.max(1, Math.min(3, Math.floor(Number(state.wilds) || 1)));
    if (Number(state.bet) > 0) bet = Number(state.bet);
    inFree = true;
    pendingFreeSpin = !!state.pending;
    if (pendingFreeSpin) fs += 1;
    pendingFreeSpin = false;
    lastSavedBonusWin = fsWin;
    if (typeof setFs === 'function') setFs(true);
    if (typeof upd === 'function') upd();
    msg(fs > 0 ? 'БОНУС ВОССТАНОВЛЕН · осталось ' + fs + ' фриспинов' : 'БОНУС ЗАВЕРШЁН · восстановление выигрыша');
    saveBonus();
    if (fs === 0) {
      window.setTimeout(async function () {
        if (fsWin > 0) {
          await winScreen({ mode: 'total', title: 'TOTAL WIN', amount: fsWin, chips: true });
        }
        inFree = false; fs = 0; fsWin = 0; fsWilds = 0;
        setFs(false); saveBonus(); upd();
      }, 120);
    }
  }

  var lineStyle = document.createElement('style');
  lineStyle.textContent = '#lines polyline{stroke-width:.42!important;opacity:.94;filter:drop-shadow(0 0 1.4px #ffcf65)}#lines polyline.dm-line-active{stroke-dasharray:200;stroke-dashoffset:200;animation:draw .28s ease-out forwards}#dm-auto-launch{position:absolute;left:4%;top:10%;z-index:18;width:13%;height:5.8%;min-width:0;padding:0;border:1px solid rgba(255,208,112,.68);border-radius:1.2cqw;background:linear-gradient(180deg,#4a2615,#190b07);color:#ffe0a2;font:800 1.25cqw Cinzel,Georgia,serif;box-shadow:0 .25cqw .8cqw #0009;cursor:pointer}#dm-auto-launch:active{transform:scale(.97)}#dm-auto-panel{position:absolute;left:4%;top:17%;z-index:40;width:min(34cqw,360px);min-width:220px;padding:12px;border:1px solid #a87b38;border-radius:12px;background:linear-gradient(145deg,rgba(35,17,12,.98),rgba(8,5,5,.98));color:#f5e5c4;box-shadow:0 12px 38px #000b;font:500 13px Arial,sans-serif;display:flex;flex-direction:column;gap:9px}#dm-auto-panel[hidden]{display:none!important}.dm-auto-head,.dm-auto-actions{display:flex;align-items:center;justify-content:space-between;gap:8px}.dm-auto-head{color:#ffd36e;letter-spacing:.14em}.dm-auto-close{border:0;background:transparent;color:#ecd1a3;font-size:23px;cursor:pointer}#dm-auto-panel label{display:flex;flex-direction:column;gap:4px;color:#e5cfad;font-size:12px}#dm-auto-panel .dm-auto-check{flex-direction:row;align-items:center;gap:8px}#dm-auto-panel input[type=checkbox]{accent-color:#e4b54e;width:16px;height:16px}#dm-auto-panel select{width:100%;min-height:34px;padding:6px 8px;border:1px solid #75542d;border-radius:6px;background:#100b08;color:#fff0d1}#dm-auto-panel button:not(.dm-auto-close){min-height:36px;padding:7px 12px;border-radius:7px;font-weight:700;cursor:pointer}#dm-auto-panel .dm-auto-start{border:1px solid #f4d184;background:linear-gradient(#ffe69a,#c58b25);color:#211306}#dm-auto-panel .dm-auto-stop{border:1px solid #b7634b;background:#541b15;color:#ffe1d1}#dm-auto-panel button:disabled{opacity:.5;cursor:default}#dm-auto-status{margin:0;color:#d9bd8f;font-size:11px}@media(max-width:640px){#dm-auto-launch{width:20%;height:6.5%;left:3%;top:9%;font-size:2cqw}#dm-auto-panel{width:84%;min-width:0;left:3%;top:16%;font-size:14px;padding:10px}}';
  document.head.appendChild(lineStyle);

  loadSettings();

  // A free spin is checkpointed immediately after it is consumed. If the tab is
  // closed before the result is committed, restoreBonus gives that spin back.
  var originalOneSpin = oneSpin;
  oneSpin = async function () {
    var wasBonus = !!(inFree || fs > 0);
    var wasPaid = !wasBonus;
    if (wasBonus) {
      pendingFreeSpin = true;
      saveBonus();
    }
    var result = await originalOneSpin.apply(this, arguments);
    if (wasBonus && pendingFreeSpin) {
      pendingFreeSpin = false;
      saveBonus();
    }

    var bonusStarted = !wasBonus && !!(inFree && fs > 0);
    var bigWin = wasPaid && Number(lastWin) >= Number(bet) * settings.bigWinMultiplier && Number(lastWin) > 0;
    if (wasPaid && auto) {
      autoRemaining = Math.max(0, autoRemaining - 1);
      updateAutoStatus();
    }
    if (bonusStarted && settings.stopOnBonus && auto) {
      stopAuto('Автоспин остановлен: начался бонус');
      saveBonus();
      return false;
    }
    if (bigWin && settings.stopOnBigWin && auto) {
      stopAuto('Автоспин остановлен: крупный выигрыш');
      saveBonus();
      return false;
    }
    if (auto && autoRemaining <= 0) stopAuto('Автоспин завершён');
    saveBonus();
    return result;
  };

  // Commit bonus entry before its intro animation, and remove the checkpoint only
  // after the final total-win screen has been completed.
  var originalWinScreen = winScreen;
  winScreen = async function (options) {
    options = options || {};
    if (options.mode === 'intro') {
      inFree = true;
      saveBonus();
    }
    var result = await originalWinScreen.apply(this, arguments);
    if (options.mode === 'total') {
      inFree = false; fs = 0; fsWin = 0; fsWilds = 0;
      pendingFreeSpin = false;
      saveBonus();
      if (typeof setFs === 'function') setFs(false);
    }
    return result;
  };

  // Update calls happen once a winning free-spin result has been credited.
  // Clear the pending marker at that point so a reload cannot pay it twice.
  var originalUpdate = upd;
  upd = function () {
    if (pendingFreeSpin && inFree && Number(fsWin) > lastSavedBonusWin) {
      pendingFreeSpin = false;
    }
    var result = originalUpdate.apply(this, arguments);
    saveBonus();
    return result;
  };

  var originalClearFx = clearFx;
  clearFx = function () {
    lineSequence += 1;
    return originalClearFx.apply(this, arguments);
  };

  // Thin, sequential paylines. Duplicate left/right awards on the same visual
  // path are shown once; the individual payout calculation remains untouched.
  showLines = async function (wins) {
    var token = ++lineSequence;
    var svg = $('#lines');
    if (!svg || !Array.isArray(wins) || !wins.length) return;
    var unique = [];
    var seen = Object.create(null);
    wins.forEach(function (win) {
      if (!seen[win.li]) { seen[win.li] = true; unique.push(win.li); }
    });
    var scatter = !!wins.scat;
    var allCells = new Set();
    wins.forEach(function (win) {
      (win.cells || []).forEach(function (cellPos) { allCells.add(cellPos[0] + ',' + cellPos[1]); });
    });
    grid.forEach(function (column, reelIndex) {
      column.forEach(function (symbol, rowIndex) {
        var el = cell(reelIndex, rowIndex);
        if (!el) return;
        el.classList.toggle('dim', !allCells.has(reelIndex + ',' + rowIndex) && !(scatter && symbol === 'S'));
        el.classList.remove('win');
        if (scatter && symbol === 'S') el.classList.add('win');
      });
    });

    for (var n = 0; n < unique.length; n++) {
      if (token !== lineSequence) return;
      var li = unique[n];
      var path = LINES[li];
      if (!path) continue;
      svg.innerHTML = '<polyline class="dm-line-active" points="' +
        path.map(function (row, index) {
          return (index * 20 + 10) + ',' + (row * 20 + 10);
        }).join(' ') + '"/>';
      var lineCells = new Set();
      wins.filter(function (w) { return w.li === li; }).forEach(function (w) {
        (w.cells || []).forEach(function (p) { lineCells.add(p[0] + ',' + p[1]); });
      });
      grid.forEach(function (column, reelIndex) {
        column.forEach(function (_, rowIndex) {
          var el = cell(reelIndex, rowIndex);
          if (!el) return;
          el.classList.toggle('win', lineCells.has(reelIndex + ',' + rowIndex) ||
            (scatter && el.dataset.k === 'S'));
        });
      });
      await new Promise(function (resolve) { window.setTimeout(resolve, 270); });
    }
    if (token === lineSequence) {
      svg.innerHTML = '';
      grid.forEach(function (column, reelIndex) {
        column.forEach(function (_, rowIndex) {
          var el = cell(reelIndex, rowIndex);
          if (el) el.classList.remove('dim');
        });
      });
    }
  };

  // A compact settings panel replaces long-press-only autoplay.
  function makeAutoControls() {
    var stage = $('#stage');
    if (!stage || $('#dm-auto-launch')) return;
    var launch = document.createElement('button');
    launch.type = 'button'; launch.id = 'dm-auto-launch';
    launch.className = 'dm-auto-launch';
    launch.textContent = 'АВТО · ⚙';
    launch.setAttribute('aria-haspopup', 'dialog');
    launch.setAttribute('aria-expanded', 'false');

    var panel = document.createElement('section');
    panel.id = 'dm-auto-panel'; panel.className = 'dm-auto-panel';
    panel.hidden = true;
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-label', 'Настройки автоспина');
    panel.innerHTML =
      '<div class="dm-auto-head"><b>АВТОСПИН</b><button type="button" class="dm-auto-close" aria-label="Закрыть">×</button></div>' +
      '<label>Количество вращений<select id="dm-auto-count"><option value="10">10 вращений</option><option value="25">25 вращений</option><option value="50">50 вращений</option><option value="100">100 вращений</option></select></label>' +
      '<label class="dm-auto-check"><input id="dm-auto-bonus" type="checkbox"> Остановить при бонусе</label>' +
      '<label class="dm-auto-check"><input id="dm-auto-big" type="checkbox"> Остановить при крупном выигрыше</label>' +
      '<label>Порог выигрыша<select id="dm-auto-mult"><option value="3">От ×3 ставки</option><option value="5">От ×5 ставки</option><option value="10">От ×10 ставки</option><option value="20">От ×20 ставки</option></select></label>' +
      '<div class="dm-auto-actions"><button type="button" id="dm-auto-stop" class="dm-auto-stop" hidden>Остановить</button><button type="button" id="dm-auto-start" class="dm-auto-start">Запустить</button></div>' +
      '<p id="dm-auto-status" aria-live="polite"></p>';
    stage.appendChild(launch); stage.appendChild(panel);

    $('#dm-auto-count').value = String(settings.spins);
    $('#dm-auto-bonus').checked = settings.stopOnBonus;
    $('#dm-auto-big').checked = settings.stopOnBigWin;
    $('#dm-auto-mult').value = String(settings.bigWinMultiplier);
    launch.addEventListener('click', function () {
      var open = panel.hidden;
      panel.hidden = !open; launch.setAttribute('aria-expanded', String(open));
      if (open) syncAutoPanel();
    });
    panel.querySelector('.dm-auto-close').addEventListener('click', closeAutoPanel);
    $('#dm-auto-start').addEventListener('click', function () {
      settings.spins = Number($('#dm-auto-count').value) || 25;
      settings.stopOnBonus = $('#dm-auto-bonus').checked;
      settings.stopOnBigWin = $('#dm-auto-big').checked;
      settings.bigWinMultiplier = Number($('#dm-auto-mult').value) || 5;
      saveSettings();
      if (busy) return;
      autoRemaining = settings.spins;
      setAuto(true);
      syncAutoPanel();
      closeAutoPanel();
      go();
    });
    $('#dm-auto-stop').addEventListener('click', function () { stopAuto('Автоспин остановлен'); });
    sp.onpointerdown = null; sp.onpointerup = null; sp.onpointerleave = null; sp.onpointercancel = null;
    sp.onclick = function (event) {
      event.preventDefault();
      if (busy) {
        skipSp = true;
        if (auto) stopAuto('Автоспин остановлен');
      } else if (auto) stopAuto('Автоспин остановлен');
      else go();
    };
    syncAutoPanel();
  }
  function closeAutoPanel() {
    var panel = $('#dm-auto-panel'), launch = $('#dm-auto-launch');
    if (panel) panel.hidden = true;
    if (launch) launch.setAttribute('aria-expanded', 'false');
  }
  function updateAutoStatus(message) {
    var status = $('#dm-auto-status'), stop = $('#dm-auto-stop'), start = $('#dm-auto-start');
    if (status) status.textContent = message || (auto ? 'Осталось платных вращений: ' + autoRemaining : 'Автоспин выключен');
    if (stop) stop.hidden = !auto;
    if (start) start.disabled = !!auto || !!busy;
  }
  function syncAutoPanel() {
    updateAutoStatus();
    var start = $('#dm-auto-start');
    if (start) start.disabled = !!auto || !!busy;
  }
  function stopAuto(message) {
    setAuto(false);
    autoRemaining = 0;
    updateAutoStatus(message);
  }

  restoreBonus();
  makeAutoControls();
  window.addEventListener('pagehide', saveBonus);
  window.addEventListener('beforeunload', saveBonus);
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'hidden') saveBonus();
  });
})();