(function () {
  'use strict';
  var overlay = document.getElementById('rc-win-overlay');
  if (!overlay) return;
  var gameEl = document.getElementById('rc-win-game');
  var amountEl = document.getElementById('rc-win-amount');
  var detailEl = document.getElementById('rc-win-detail');
  var closeBtn = document.getElementById('rc-win-close');
  var timer = 0;
  var numberTimer = 0;

  function close() {
    clearTimeout(timer);
    clearInterval(numberTimer);
    overlay.classList.remove('show');
    window.setTimeout(function () { overlay.hidden = true; }, 260);
  }
  function show(game, payout, detail) {
    var value = Math.max(0, Number(payout) || 0);
    if (!value) return;
    clearTimeout(timer);
    clearInterval(numberTimer);
    gameEl.textContent = String(game || 'BLACK LEDGER');
    detailEl.textContent = detail ? String(detail) : '';
    amountEl.textContent = '+0';
    overlay.hidden = false;
    overlay.classList.remove('show');
    void overlay.offsetWidth;
    overlay.classList.add('show');
    var start = performance.now();
    var duration = 850;
    var locale = (window.RC_LOCALE && window.RC_LOCALE()) || 'de-DE';
    numberTimer = window.setInterval(function () {
      var t = Math.min(1, (performance.now() - start) / duration);
      var eased = 1 - Math.pow(1 - t, 3);
      amountEl.textContent = '+' + Math.round(value * eased).toLocaleString(locale);
      if (t >= 1) clearInterval(numberTimer);
    }, 24);
    timer = window.setTimeout(close, 3600);
  }
  closeBtn.addEventListener('click', close);
  overlay.addEventListener('click', function (e) { if (e.target === overlay) close(); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !overlay.hidden) close(); });
  window.RCShowWin = show;
  window.RCCloseWin = close;
})();