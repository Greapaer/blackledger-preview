/* Keep the one intended Crazy Time wallet dock; remove retired duplicate balance chips. */
(function () {
  'use strict';

  var gameIds = ['blackjack', 'poker', 'roulette', 'baccarat', 'videopoker'];
  gameIds.forEach(function (gameId) {
    var screen = document.getElementById('screen-' + gameId);
    if (!screen) return;
    var balanceDock = screen.querySelector('.top-bar-balance');
    if (balanceDock && balanceDock.parentElement !== screen) {
      screen.appendChild(balanceDock);
    }
  });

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
