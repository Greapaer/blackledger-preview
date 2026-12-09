(function () {
  'use strict';

  var root = document.getElementById('screen-dragonwild');
  if (!root || root.dataset.dragonMageEmbed === '1') return;
  root.dataset.dragonMageEmbed = '1';

  var frame = root.querySelector('#dm-game-frame');
  if (!frame) return;

  function renderBalance() {
    var target = root.querySelector('#dm-host-balance');
    if (!target || !window.RC || typeof RC.getBalance !== 'function') return;
    var value = Math.max(0, Number(RC.getBalance()) || 0);
    target.textContent = Math.round(value).toLocaleString('ru-RU');
  }

  function startFrame() {
    if (!frame.getAttribute('src')) {
      frame.setAttribute('src', frame.getAttribute('data-src') || 'games/dragon-mage.html?v=1');
    }
    renderBalance();
  }

  function stopAutoPlay() {
    try {
      if (frame.contentWindow) {
        frame.contentWindow.postMessage({ type: 'dragon-mage:stop-auto' }, window.location.origin);
      }
    } catch (e) {}
  }

  window.addEventListener('rc:balance', renderBalance);
  frame.addEventListener('load', renderBalance);
  startFrame();

  window.RCG = window.RCG || {};
  window.RCG.dragonwild = {
    updateUI: renderBalance,
    destroy: stopAutoPlay,
    getState: function () { return { game: 'Dragon Mage', embedded: true }; }
  };
})();
