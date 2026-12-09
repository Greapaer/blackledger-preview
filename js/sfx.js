/* Shared sound effects (synthesised with WebAudio — no audio files needed).
 * - one speaker button in every top bar (SVG icon, state persisted)
 * - a soft click on every button / tab / chip
 * - named effects games can trigger: RCSfx.play('card' | 'chip' | 'win' | ...)
 * Loaded after app.js, so the AudioContext is wrapped by the ad / hidden-tab muter. */
(function () {
  'use strict';
  var KEY = 'rc_sfx_on';
  var on = true;
  try { on = localStorage.getItem(KEY) !== '0'; } catch (e) {}

  var ctx = null, master = null, noiseBuf = null;

  var ICON_ON  = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 5 6 9H3v6h3l5 4V5z"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M18.4 5.6a9 9 0 0 1 0 12.8"/></svg>';
  var ICON_OFF = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 5 6 9H3v6h3l5 4V5z"/><line x1="16" y1="9" x2="22" y2="15"/><line x1="22" y1="9" x2="16" y2="15"/></svg>';

  function getCtx() {
    if (!ctx) {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      try {
        ctx = new AC();
        master = ctx.createGain();
        master.gain.value = 0.28;   // keep the whole site quiet
        master.connect(ctx.destination);
      } catch (e) { ctx = null; return null; }
    }
    if (ctx.state === 'suspended') { try { ctx.resume(); } catch (e) {} }
    return ctx;
  }

  function noise(c) {
    if (!noiseBuf) {
      noiseBuf = c.createBuffer(1, c.sampleRate * 0.5, c.sampleRate);
      var d = noiseBuf.getChannelData(0);
      for (var i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    return noiseBuf;
  }

  // oscillator blip with a soft attack and an exponential decay
  function tone(c, type, f0, f1, t0, dur, vol) {
    var o = c.createOscillator(), g = c.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f0, t0);
    if (f1 && f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(vol, t0 + 0.006);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    o.connect(g); g.connect(master);
    o.start(t0); o.stop(t0 + dur + 0.02);
  }

  // filtered noise burst (card swish, shuffle)
  function swish(c, t0, dur, f0, f1, vol) {
    var s = c.createBufferSource(), fl = c.createBiquadFilter(), g = c.createGain();
    s.buffer = noise(c);
    s.playbackRate.value = 0.9 + Math.random() * 0.2;
    fl.type = 'bandpass'; fl.Q.value = 0.9;
    fl.frequency.setValueAtTime(f0, t0);
    fl.frequency.exponentialRampToValueAtTime(f1, t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(vol, t0 + dur * 0.25);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    s.connect(fl); fl.connect(g); g.connect(master);
    s.start(t0, Math.random() * 0.2, dur + 0.02);
  }

  var FX = {
    click: function (c, t) {
      // soft wooden tick — warm, quiet, never harsh
      var f = 520 + Math.random() * 40;
      tone(c, 'sine', f, f * 0.82, t, 0.055, 0.06);
      tone(c, 'sine', f * 2, f * 1.7, t, 0.03, 0.014);
    },
    card: function (c, t) {
      // quiet paper glide + light touch on felt
      swish(c, t, 0.16, 1900, 650, 0.20);
      tone(c, 'sine', 165, 105, t + 0.09, 0.08, 0.05);
    },
    flip: function (c, t) {
      swish(c, t, 0.11, 1400, 2600, 0.16);
    },
    chip: function (c, t) {
      var f = 1450 + Math.random() * 300;
      tone(c, 'sine', f, f * 0.97, t, 0.13, 0.045);
      tone(c, 'sine', f * 1.5, f * 1.47, t + 0.012, 0.09, 0.02);
    },
    double: function (c, t) {
      FX.chip(c, t); FX.chip(c, t + 0.08);
    },
    split: function (c, t) {
      swish(c, t, 0.14, 1200, 2600, 0.20);
      tone(c, 'sine', 440, 554, t, 0.12, 0.035);
      tone(c, 'sine', 554, 659, t + 0.09, 0.12, 0.035);
    },
    shuffle: function (c, t) {
      for (var i = 0; i < 5; i++) swish(c, t + i * 0.08, 0.10, 1900, 900, 0.16);
    },
    win: function (c, t) {
      [523.25, 659.25, 783.99, 1046.5].forEach(function (f, i) {
        tone(c, 'sine', f, f, t + i * 0.10, 0.32, 0.06);
        tone(c, 'sine', f * 2, f * 2, t + i * 0.10, 0.20, 0.012);
      });
    },
    blackjack: function (c, t) {
      [523.25, 659.25, 783.99, 1046.5, 1318.5, 1568].forEach(function (f, i) {
        tone(c, 'sine', f, f, t + i * 0.08, 0.42, 0.06);
      });
      for (var i = 0; i < 4; i++) FX.chip(c, t + 0.55 + i * 0.08);
    },
    lose: function (c, t) {
      tone(c, 'sine', 330, 247, t, 0.25, 0.035);
      tone(c, 'sine', 247, 185, t + 0.18, 0.35, 0.03);
    },
    bust: function (c, t) {
      tone(c, 'sine', 220, 90, t, 0.40, 0.05);
      swish(c, t, 0.20, 700, 200, 0.15);
    },
    push: function (c, t) {
      tone(c, 'sine', 440, 440, t, 0.14, 0.045);
      tone(c, 'sine', 440, 440, t + 0.17, 0.14, 0.045);
    },
    alert: function (c, t) {            // dealer blackjack / warning
      tone(c, 'sine', 520, 520, t, 0.12, 0.04);
      tone(c, 'sine', 392, 392, t + 0.14, 0.20, 0.04);
    },
    toggle: function (c, t) {
      tone(c, 'sine', 660, 880, t, 0.12, 0.05);
    },
    slotSpin: function (c, t) {
      swish(c, t, 0.54, 170, 1180, 0.13);
      tone(c, 'sine', 92, 48, t, 0.48, 0.105);
      tone(c, 'triangle', 196, 82, t + 0.06, 0.42, 0.04);
    },
    slotReelStop: function (c, t) {
      tone(c, 'triangle', 196, 118, t, 0.16, 0.075);
      tone(c, 'sine', 659, 988, t + 0.025, 0.11, 0.027);
      tone(c, 'sine', 1318, 1180, t + 0.045, 0.08, 0.012);
    },
    slotWin: function (c, t) {
      [659.25, 783.99, 987.77, 1174.66].forEach(function (f, i) {
        tone(c, 'sine', f, f * 1.004, t + i * 0.105, 0.28, 0.047);
        tone(c, 'triangle', f * 2, f * 2, t + i * 0.105, 0.19, 0.012);
      });
      swish(c, t + 0.08, 0.32, 1800, 900, 0.045);
    },
    slotBigWin: function (c, t) {
      [523.25, 659.25, 783.99, 1046.5, 1318.5, 1568].forEach(function (f, i) {
        tone(c, 'sine', f, f, t + i * 0.09, 0.42, 0.055);
        tone(c, 'triangle', f * 1.5, f * 1.5, t + i * 0.09, 0.25, 0.018);
      });
      swish(c, t, 0.72, 420, 2600, 0.11);
      for (var i = 0; i < 5; i++) tone(c, 'sine', 1500 + i * 120, 950 + i * 100, t + 0.4 + i * 0.07, 0.17, 0.02);
    },
    slotJackpot: function (c, t) {
      [392, 493.88, 587.33, 783.99, 987.77, 1174.66, 1568, 1975.5].forEach(function (f, i) {
        tone(c, 'sine', f, f * 1.002, t + i * 0.085, 0.55, 0.052);
        tone(c, 'triangle', f * 2, f * 2, t + i * 0.085, 0.3, 0.015);
      });
      swish(c, t, 0.95, 250, 3200, 0.13);
      for (var i = 0; i < 8; i++) tone(c, 'sine', 1760 + i * 90, 1300 + i * 80, t + 0.48 + i * 0.06, 0.16, 0.018);
    },
    slotBonus: function (c, t) {
      [440, 554.37, 659.25, 880, 1108.73, 1318.5].forEach(function (f, i) {
        tone(c, 'sine', f, f, t + i * 0.095, 0.38, 0.052);
        tone(c, 'triangle', f * 2, f * 2, t + i * 0.095, 0.23, 0.014);
      });
      swish(c, t + 0.05, 0.68, 520, 2500, 0.1);
    }
  };

  function play(name) {
    if (!on) return;
    var fx = FX[name];
    if (!fx) return;
    var c = getCtx();
    if (!c) return;
    try { fx(c, c.currentTime + 0.005); } catch (e) {}
  }

  // ------------------------------------------------------------ one-shot clip
  // Plays a recorded clip exactly once (a new call replaces the previous one).
  var clipEl = null;
  function stopFile() {
    if (clipEl) { try { clipEl.pause(); } catch (e) {} clipEl = null; }
  }
  function playFile(url, vol) {
    stopFile();
    if (!on) return;
    try {
      var a = new Audio(url);
      a.loop = false;
      a.volume = (vol == null ? 0.5 : vol) * 0.6;   // overall quieter than the raw clip
      a.addEventListener('ended', function () { if (clipEl === a) clipEl = null; });
      clipEl = a;
      var p = a.play();
      if (p && p.catch) p.catch(function () {});
    } catch (e) {}
  }

  // ------------------------------------------------------------ toggle button
  function paint() {
    var btns = document.querySelectorAll('.rc-sound-btn');
    for (var i = 0; i < btns.length; i++) {
      btns[i].innerHTML = on ? ICON_ON : ICON_OFF;
      btns[i].classList.toggle('muted', !on);
      btns[i].setAttribute('aria-pressed', on ? 'true' : 'false');
      btns[i].title = on ? 'Звук включён' : 'Звук выключен';
      btns[i].setAttribute('aria-label', btns[i].title);
    }
  }

  function toggle() {
    on = !on;
    try { localStorage.setItem(KEY, on ? '1' : '0'); } catch (e) {}
    paint();
    if (!on) stopFile();
    if (on) play('toggle');
  }

  function injectButtons() {
    var bars = document.querySelectorAll('.top-bar-right');
    for (var i = 0; i < bars.length; i++) {
      if (bars[i].querySelector('.rc-sound-btn')) continue;
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'rc-sound-btn';
      b.addEventListener('click', function (e) { e.stopPropagation(); toggle(); });
      bars[i].insertBefore(b, bars[i].firstChild);
    }
    paint();
  }

  // ------------------------------------------------------------ global click
  var CLICKABLE = 'button, [role="button"], .tab-btn, .chip, .balance-chip, .top-bar-balance, a.rc-home-link, .back-link, .game-card, .game-card-link, .bet-zone, .tie-zone, .bonus-zone, .table-cell, .outside-cell, .dozen-cell';
  document.addEventListener('click', function (e) {
    var el = e.target && e.target.closest ? e.target.closest(CLICKABLE) : null;
    if (!el || el.classList.contains('rc-sound-btn') || el.disabled) return;
    play('click');
  }, true);

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', injectButtons);
  else injectButtons();

  window.RCSfx = { play: play, toggle: toggle, playFile: playFile, stopFile: stopFile, isOn: function () { return on; } };
})();
