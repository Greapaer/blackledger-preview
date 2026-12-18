(function () {
  'use strict';
  var layoutStyle = document.createElement('link');
  layoutStyle.rel = 'stylesheet';
  layoutStyle.href = 'css/game-layout-ux.css?v=1';
  document.head.appendChild(layoutStyle);

  function setupVideoPokerOptions() {
    var screen = document.getElementById('screen-videopoker');
    var choices = document.getElementById('vp-handBtns');
    if (!screen || !choices || choices.dataset.compactReady === '1') return;
    choices.dataset.compactReady = '1';
    var extras = Array.prototype.slice.call(choices.querySelectorAll('[data-hands="10"],[data-hands="19"],[data-hands="21"]'));
    var more = document.createElement('button');
    more.type = 'button'; more.id = 'vp-more-hands';
    more.className = 'vp-more-hands';
    more.textContent = 'Ещё';
    more.setAttribute('aria-expanded', 'false');
    choices.insertAdjacentElement('afterend', more);

    function setExpanded(expanded) {
      choices.classList.toggle('vp-expanded', expanded);
      extras.forEach(function (button) { button.hidden = !expanded; });
      more.textContent = expanded ? 'Скрыть' : 'Ещё';
      more.setAttribute('aria-expanded', String(expanded));
    }
    setExpanded(extras.some(function (button) { return button.classList.contains('active'); }));
    more.addEventListener('click', function () {
      setExpanded(more.getAttribute('aria-expanded') !== 'true');
    });
    choices.addEventListener('click', function (event) {
      var button = event.target.closest('button[data-hands]');
      if (!button) return;
      if (Number(button.dataset.hands) <= 5) setExpanded(false);
    });
  }

  function run() {
    setupVideoPokerOptions();
    var blackjack = document.getElementById('screen-blackjack');
    if (blackjack) blackjack.classList.add('bj-mobile-table');
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', run);
  else run();
})();