(function () {
var ROOT = document.getElementById('screen-home');

// ========== BALANCE ==========
const BAL_KEY = 'casinoBalance';

let balance = RC.getBalance();
window.addEventListener('rc:balance', function (e) {
  balance = e.detail;
  try { updateBalanceUI(); } catch (err) {}
});

function fmtMoney(n) {
  return window.RC_FMT(n);
}

function updateBalanceUI() {
  // always repaint from the wallet: the local copy may have missed an event
  balance = RC.getBalance();
  var el = document.getElementById('hm-balanceDisplay');
  if (el) el.innerHTML = fmtMoney(balance);
}

function saveBalance() { RC.setBalance(balance); }


// Sync balance if user returns from a game page
window.addEventListener('focus', () => {
  const stored = RC.getBalance();
  if (stored !== balance) {
    balance = stored;
    updateBalanceUI();
  }
});

// Also sync when tab becomes visible (mobile)
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') {
    const stored = RC.getBalance();
    if (stored !== balance) {
      balance = stored;
      updateBalanceUI();
    }
  }
});

// ========== MODAL ==========



// ========== STATS ==========




// ========== RESET ==========

// ========== TOAST ==========
function showToast(msg) {
  const t = document.getElementById('hm-toast');
  t.innerHTML = msg;
  t.classList.add('show');
  setTimeout(() => t.classList.remove('show'), 2600);
}

// ========== INIT ==========
updateBalanceUI();

window.RCG = window.RCG || {};
// updateUI is what app.js calls every time the menu is shown
window.RCG['home'] = { fmtMoney, updateBalanceUI, updateUI: updateBalanceUI, saveBalance, showToast };
window.RCG['home'].__bal = function () { return balance; };
window.RCG['home'].__bal_set = function (v) { balance = v; };
window.RCG['home'].destroy = function () {
  try { if (typeof stopMusic === 'function') stopMusic(); } catch (e) {}
  try { if (typeof sfxEnabled !== 'undefined') sfxEnabled = false; } catch (e) {}
};
})();
