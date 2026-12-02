/* Card-deal flipping: cards are dealt face-down; clicking one flips it over.
 * Toggle lives in Settings (Profile screen) — persisted in localStorage. */
(function () {
  'use strict';

  var KEY = 'rc_cardflip_on';
  var on = true;
  try { on = localStorage.getItem(KEY) !== '0'; } catch (e) {}

  function isOn() { return on; }

  function setOn(v) {
    on = !!v;
    try { localStorage.setItem(KEY, on ? '1' : '0'); } catch (e) {}
    updateUI();
    return on;
  }

  function toggle() { return setOn(!on); }

  function updateUI() {
    var btn = document.getElementById('rc-cardflip-btn');
    if (!btn) return;
    btn.classList.toggle('on', on);
    btn.setAttribute('aria-pressed', String(on));
    btn.title = on ? 'Карты переворачиваются при раздаче' : 'Отключить переворачивание карт при раздаче';
    var state = document.getElementById('rc-cardflip-state');
    if (state) state.textContent = on ? 'Вкл' : 'Выкл';
  }

  // cardEl: a .playing-card element that was dealt face-up; makes it face-down,
  // and clicking flips it over with a 3D animation (readability.css `.card-flip`).
  function setupCard(cardEl) {
    if (!cardEl || !isOn()) return;
    cardEl.classList.add('card-back');
    cardEl.style.opacity = '1';
    cardEl.addEventListener('click', function () {
      if (cardEl.classList.contains('card-back')) {
        cardEl.classList.remove('card-back');
        cardEl.classList.add('card-flip');
        try { if (window.RCSfx) RCSfx.play('flip'); } catch (e) {}
        setTimeout(function () { cardEl.classList.remove('card-flip'); }, 600);
      }
    });
  }

  updateUI();
  window.RC_CARDFLIP = { isOn: isOn, setOn: setOn, toggle: toggle, updateUI: updateUI, setupCard: setupCard };
})();
