/* Keep one wallet dock per game. Phones use the screen-root dock; desktop
   returns the same chip to its natural top-bar slot so it does not float. */
(function () {
  'use strict';

  var phoneQuery = window.matchMedia('(max-width: 760px)');
  var gameIds = ['blackjack', 'poker', 'roulette', 'baccarat', 'videopoker'];
  var docks = [];

  gameIds.forEach(function (gameId) {
    var screen = document.getElementById('screen-' + gameId);
    if (!screen) return;
    var dock = screen.querySelector('.top-bar-balance');
    if (!dock) return;
    docks.push({
      screen: screen,
      dock: dock,
      home: dock.parentElement,
      next: dock.nextElementSibling
    });
  });

  function placeDocks() {
    var mobile = phoneQuery.matches;
    docks.forEach(function (item) {
      if (mobile) {
        if (item.dock.parentElement !== item.screen) item.screen.appendChild(item.dock);
        return;
      }
      // Reinsert before the profile button (or as the first top-bar item).
      if (!item.home) return;
      var before = item.next && item.next.parentElement === item.home ? item.next : null;
      if (item.dock.parentElement !== item.home || item.dock.nextElementSibling !== before) {
        item.home.insertBefore(item.dock, before);
      }
    });
  }

  placeDocks();
  if (phoneQuery.addEventListener) phoneQuery.addEventListener('change', placeDocks);
  else if (phoneQuery.addListener) phoneQuery.addListener(placeDocks);

  var crazyTimeScreen = document.getElementById('screen-crazytime');
  if (crazyTimeScreen) {
    var wallets = Array.prototype.slice.call(crazyTimeScreen.querySelectorAll('.ct-bottom-wallet'));
    var primaryWallet = wallets.shift() || null;
    wallets.forEach(function (duplicate) { duplicate.remove(); });

    // The old floating orb/top chip was retired in favour of this single dock.
    crazyTimeScreen.querySelectorAll('.ct-floating-balance, .top-bar-balance, .ct-topbar-balance, #ct-balance').forEach(function (legacy) {
      legacy.remove();
    });

    // Keep the balance inside the betting panel's document flow, not fixed to the viewport.
    var bettingPanel = crazyTimeScreen.querySelector('#ct-tab-game .ct-bet-panel');
    if (primaryWallet && bettingPanel) {
      var chipSelector = bettingPanel.querySelector('.ct-chip-selector');
      if (chipSelector) bettingPanel.insertBefore(primaryWallet, chipSelector);
      else if (primaryWallet.parentElement !== bettingPanel) bettingPanel.insertBefore(primaryWallet, bettingPanel.firstChild);
    }
  }
})();
