(function () {
  'use strict';
  var root = document.getElementById('screen-dragonwild');
  if (!root || root.dataset.cinematicReady === '1') return;
  root.dataset.cinematicReady = '1';

  var canvas = document.createElement('canvas');
  canvas.className = 'dw-ambient-canvas';
  canvas.setAttribute('aria-hidden', 'true');
  var glow = root.querySelector('.dw-backdrop-glow');
  if (glow && glow.parentNode) glow.parentNode.insertBefore(canvas, glow.nextSibling);
  else root.insertBefore(canvas, root.firstChild);

  var ctx = canvas.getContext && canvas.getContext('2d');
  if (!ctx) return;
  var particles = [];
  var raf = 0;
  var width = 1;
  var height = 1;
  var dpr = 1;
  var lastFrame = 0;
  var reduced = false;
  try { reduced = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches); } catch (e) {}

  function resize() {
    var rect = root.getBoundingClientRect();
    width = Math.max(1, rect.width);
    height = Math.max(window.innerHeight || 1, root.scrollHeight || 1);
    dpr = Math.min(1.7, Math.max(1, window.devicePixelRatio || 1));
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    canvas.style.width = width + 'px';
    canvas.style.height = height + 'px';
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    var target = Math.min(100, Math.max(34, Math.round(width * height / 18500)));
    while (particles.length < target) particles.push(makeParticle(true));
    if (particles.length > target) particles.length = target;
  }

  function makeParticle(randomY) {
    return {
      x: Math.random() * width,
      y: randomY ? Math.random() * height : height + Math.random() * 45,
      radius: .7 + Math.random() * 2.1,
      speed: .18 + Math.random() * .8,
      drift: (Math.random() - .5) * .34,
      phase: Math.random() * Math.PI * 2,
      alpha: .22 + Math.random() * .56,
      hue: Math.random() < .72 ? 28 + Math.random() * 22 : 8 + Math.random() * 10
    };
  }

  function frame(now) {
    if (root.hidden || document.visibilityState === 'hidden') {
      raf = 0;
      return;
    }
    if (!lastFrame) lastFrame = now;
    var dt = Math.min(2.2, (now - lastFrame) / 16.67);
    lastFrame = now;
    ctx.clearRect(0, 0, width, height);
    for (var i = 0; i < particles.length; i++) {
      var p = particles[i];
      p.phase += .012 * dt;
      p.x += (p.drift + Math.sin(p.phase) * .22) * dt;
      p.y -= p.speed * dt;
      if (p.y < -12 || p.x < -18 || p.x > width + 18) particles[i] = makeParticle(false);
      ctx.beginPath();
      ctx.fillStyle = 'hsla(' + p.hue + ', 100%, ' + (58 + Math.sin(p.phase) * 12) + '%, ' + p.alpha + ')';
      ctx.shadowColor = 'rgba(255,116,36,.9)';
      ctx.shadowBlur = p.radius * 5;
      ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.shadowBlur = 0;
    raf = window.requestAnimationFrame(frame);
  }

  function start() {
    if (reduced || root.hidden || document.visibilityState === 'hidden' || raf) return;
    resize();
    lastFrame = 0;
    raf = window.requestAnimationFrame(frame);
  }
  function stop() {
    if (raf) window.cancelAnimationFrame(raf);
    raf = 0;
    lastFrame = 0;
    ctx.clearRect(0, 0, width, height);
  }

  if (window.ResizeObserver) {
    var observer = new ResizeObserver(function () {
      if (!root.hidden) resize();
    });
    observer.observe(root);
  } else {
    window.addEventListener('resize', resize, { passive: true });
  }
  if (window.MutationObserver) {
    var visibilityObserver = new MutationObserver(function () {
      if (root.hidden) stop();
      else start();
    });
    visibilityObserver.observe(root, { attributes: true, attributeFilter: ['hidden'] });
  }
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'hidden') stop();
    else start();
  });

  // Soft cabinet tilt follows the pointer without changing the reel layout.
  var machine = root.querySelector('.dw-machine-rim');
  if (machine && window.matchMedia && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    machine.addEventListener('pointermove', function (event) {
      if (event.pointerType === 'touch') return;
      var rect = machine.getBoundingClientRect();
      var x = (event.clientX - rect.left) / Math.max(1, rect.width) - .5;
      var y = (event.clientY - rect.top) / Math.max(1, rect.height) - .5;
      machine.style.setProperty('--dw-pointer-x', (x * 7).toFixed(2) + 'px');
      machine.style.setProperty('--dw-pointer-y', (y * 7).toFixed(2) + 'px');
      machine.querySelectorAll('.dw-symbol-image').forEach(function (art, index) {
        var depth = .35 + (index % 5) * .08;
        art.style.setProperty('--dw-art-x', (x * 12 * depth).toFixed(2) + 'px');
        art.style.setProperty('--dw-art-y', (y * 12 * depth).toFixed(2) + 'px');
      });
    });
    machine.addEventListener('pointerleave', function () {
      machine.style.setProperty('--dw-pointer-x', '0px');
      machine.style.setProperty('--dw-pointer-y', '0px');
      machine.querySelectorAll('.dw-symbol-image').forEach(function (art) {
        art.style.setProperty('--dw-art-x', '0px');
        art.style.setProperty('--dw-art-y', '0px');
      });
    });
  }

  start();
})();
