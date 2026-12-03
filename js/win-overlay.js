(function () {
  'use strict';
  var overlay = document.getElementById('rc-win-overlay');
  if (!overlay) return;
  var amountEl = document.getElementById('rc-win-amount');
  var detailEl = document.getElementById('rc-win-detail');
  var eyebrowEl = document.getElementById('rc-win-eyebrow');
  var timer = 0;
  var numberTimer = 0;

  var LABELS = {
    ru: { win: 'ВЫ ВЫИГРАЛИ', loss: 'ВЫ ПРОИГРАЛИ', push: 'НИЧЬЯ' },
    en: { win: 'YOU WIN', loss: 'YOU LOSE', push: 'PUSH' },
    tr: { win: 'KAZANDINIZ', loss: 'KAYBETTİNİZ', push: 'BERABERE' }
  };

  function lang() {
    try { return (window.RCI18N && RCI18N.get && RCI18N.get()) || 'ru'; } catch (e) { return 'ru'; }
  }
  function tr(text) {
    try { return (window.RCI18N && RCI18N.tr && RCI18N.tr(text)) || text; } catch (e) { return text; }
  }
  function fmt(value) {
    if (window.RC_FMT) return window.RC_FMT(value);
    return String(Math.round(Number(value) || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  }
  function close() {
    clearTimeout(timer);
    clearInterval(numberTimer);
    overlay.classList.remove('show');
    window.setTimeout(function () { overlay.hidden = true; }, 220);
  }
  function outcomeName(value, outcome) {
    if (outcome === 'blackjack') return 'win';
    if (outcome === 'win' || outcome === 'loss' || outcome === 'push') return outcome;
    return value > 0 ? 'win' : value < 0 ? 'loss' : 'push';
  }
  function paintAmount(value, sign) {
    amountEl.innerHTML = sign + fmt(Math.abs(value));
  }

  function show(game, amount, detail, outcome) {
    var value = Number(amount) || 0;
    outcome = outcomeName(value, outcome || null);
    var labels = LABELS[lang()] || LABELS.ru;
    var sign = value > 0 ? '+' : value < 0 ? '-' : '';
    clearTimeout(timer);
    clearInterval(numberTimer);
    overlay.dataset.outcome = outcome;
    overlay.classList.toggle('is-loss', outcome === 'loss');
    overlay.classList.toggle('is-push', outcome === 'push');
    overlay.setAttribute('aria-label', String(game || 'BLACK LEDGER') + ' ' + labels[outcome]);
    if (eyebrowEl) eyebrowEl.textContent = labels[outcome];
    if (detailEl) detailEl.textContent = detail ? tr(String(detail)) : '';
    paintAmount(0, sign);
    overlay.hidden = false;
    overlay.classList.remove('show');
    void overlay.offsetWidth;
    overlay.classList.add('show');

    var start = performance.now();
    var duration = 650;
    var abs = Math.abs(value);
    numberTimer = window.setInterval(function () {
      var p = Math.min(1, (performance.now() - start) / duration);
      var eased = 1 - Math.pow(1 - p, 3);
      paintAmount(Math.round(abs * eased), sign);
      if (p >= 1) clearInterval(numberTimer);
    }, 24);
    timer = window.setTimeout(close, 3000);
  }

  overlay.addEventListener('click', close);
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !overlay.hidden) close(); });
  window.RCShowWin = show;
  window.RCShowResult = show;
  window.RCCloseWin = close;
})();
