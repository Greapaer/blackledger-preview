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
      else { start(); queueScrollParallax(); }
    });
    visibilityObserver.observe(root, { attributes: true, attributeFilter: ['hidden'] });
  }
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'hidden') stop();
    else { start(); queueScrollParallax(); }
  });

  // Load the supplied high-resolution artwork when the two user assets are present.
  // The slot remains functional with the bundled fallback artwork until then.
  function preloadArtwork(path) {
    return new Promise(function (resolve) {
      var img = new Image();
      img.onload = function () { resolve(path); };
      img.onerror = function () { resolve(null); };
      img.src = path;
    });
  }
  Promise.all([
    preloadArtwork('assets/dragonwild-user-backdrop.webp?v=1'),
    preloadArtwork('assets/dragonwild-user-symbols.webp?v=1')
  ]).then(function (assets) {
    if (assets[0]) root.style.setProperty('--dw-user-bg-image', 'url("' + assets[0] + '")');
    if (assets[1]) root.style.setProperty('--dw-user-symbols-image', 'url("' + assets[1] + '")');
    if (assets[0] && assets[1]) root.dataset.userArtworkReady = '1';
    queueScrollParallax();
  });

  // Scroll-linked parallax for the pinned slot scene.
  var dwScrollFrame = 0;
  var dwLastProgress = -1;
  function applyScrollParallax() {
    dwScrollFrame = 0;
    if (root.hidden || document.visibilityState === 'hidden') return;
    var rect = root.getBoundingClientRect();
    var travel = Math.max(1, root.offsetHeight - (window.innerHeight || 1));
    var progress = Math.max(0, Math.min(1, -rect.top / travel));
    if (Math.abs(progress - dwLastProgress) < 0.0008) return;
    dwLastProgress = progress;
    root.style.setProperty('--dw-scroll-progress', progress.toFixed(4));

    var bg = root.querySelector('.dw-backdrop-glow');
    if (bg) {
      bg.style.setProperty('--dw-bg-scroll-y', (-progress * 52).toFixed(2) + 'px');
      bg.style.setProperty('--dw-bg-scroll-scale', (1.045 + progress * 0.045).toFixed(4));
    }
    var cabinet = root.querySelector('.dw-machine-rim');
    if (cabinet) {
      cabinet.style.setProperty('--dw-machine-scroll-y', ((progress - 0.5) * -10).toFixed(2) + 'px');
      cabinet.style.setProperty('--dw-machine-scroll-tilt', ((progress - 0.5) * 1.8).toFixed(3) + 'deg');
    }
    var title = root.querySelector('.dw-brand h1');
    if (title) title.style.setProperty('--dw-title-scroll-y', (-progress * 14).toFixed(2) + 'px');
    var sideArt = root.querySelectorAll('.dw-side-dragon-art, .dw-free-eye');
    sideArt.forEach(function (art, index) {
      var depth = index % 2 ? 0.72 : 1;
      art.style.setProperty('--dw-side-scroll-y', ((progress - 0.5) * -22 * depth).toFixed(2) + 'px');
      art.style.setProperty('--dw-side-scroll-scale', (1 + progress * 0.035 * depth).toFixed(4));
    });

    // Each reel symbol travels at a slightly different depth/speed.
    root.querySelectorAll('.dw-symbol-image').forEach(function (art, index) {
      var depth = 0.28 + (index % 9) * 0.075;
      var wave = Math.sin((index + 1) * 0.73);
      art.style.setProperty('--dw-scroll-x', ((progress - 0.5) * 9 * depth * wave).toFixed(2) + 'px');
      art.style.setProperty('--dw-scroll-y', ((progress - 0.5) * -24 * depth).toFixed(2) + 'px');
      art.style.setProperty('--dw-scroll-rot-x', ((progress - 0.5) * 3.2 * depth).toFixed(2) + 'deg');
      art.style.setProperty('--dw-scroll-rot-y', ((progress - 0.5) * 4.8 * depth * wave).toFixed(2) + 'deg');
      art.style.setProperty('--dw-scroll-scale', (progress * 0.012 * depth).toFixed(4));
    });
  }
  function queueScrollParallax() {
    if (!dwScrollFrame) dwScrollFrame = window.requestAnimationFrame(applyScrollParallax);
  }
  window.addEventListener('scroll', queueScrollParallax, { passive: true });
  window.addEventListener('resize', queueScrollParallax, { passive: true });
  queueScrollParallax();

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
