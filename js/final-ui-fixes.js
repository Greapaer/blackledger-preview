/* Move each game balance dock out of the header stacking context.
   The game modules update the existing IDs, so their data bindings stay intact. */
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
    var crazyTimeWallet = crazyTimeScreen.querySelector('.ct-bottom-wallet');
    if (crazyTimeWallet && crazyTimeWallet.parentElement !== crazyTimeScreen) {
      crazyTimeScreen.appendChild(crazyTimeWallet);
    }
  }
})();
