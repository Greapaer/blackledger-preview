(function () {
var ROOT = document.getElementById('screen-roulette');

// ==================== ROULETTE DATA ====================
const RED_NUMBERS = new Set([1,3,5,7,9,12,14,16,18,19,21,23,25,27,30,32,34,36]);
const WHEEL_ORDER = [0,32,15,19,4,21,2,25,17,34,6,27,13,36,11,30,8,23,10,5,24,16,33,1,20,14,31,9,22,18,29,7,28,12,35,3,26];

function getColor(n) {
  if(n===0) return 'green';
  return RED_NUMBERS.has(n) ? 'red' : 'black';
}

const CHIP_COLORS = {
  100:'#aaa', 250:'#c0392b', 500:'#27ae60', 1000:'#2980b9',
  2000:'#8e44ad', 5000:'#f39c12', 10000:'#c9a84c'
};

// ==================== STATE ====================
const BAL_KEY   = 'casinoBalance';
const TX_KEY    = 'rouletteTxHistory';
const STATS_KEY = 'rouletteStats';

let balance = RC.getBalance();
window.addEventListener('rc:balance', function (e) {
  balance = e.detail;
  try { updateUI(); } catch (err) {}
});
let txHistory   = (()=>{try{return JSON.parse(localStorage.getItem(TX_KEY)||'[]');}catch(e){return[];}})();
let rStats      = (()=>{try{return JSON.parse(localStorage.getItem(STATS_KEY)||'{}');}catch(e){return{};}})();
if(!rStats.rounds)     rStats.rounds=[];
if(!rStats.numHistory) rStats.numHistory=[];

let activeBets    = {};
let lastBets      = null;
let selectedChip  = 100;
let spinning      = false;
let wheelAngle    = 0;

// ==================== CONFIGURATIONS ====================
const CONFIG_KEY  = 'rouletteConfigs';
const MAX_CONFIGS = 3;
let savedConfigs = (()=>{
  try {
    const raw = JSON.parse(localStorage.getItem(CONFIG_KEY) || 'null');
    if (Array.isArray(raw)) return raw.filter(c => c && c.bets).slice(0, MAX_CONFIGS);
  } catch (e) {}
  // Migrate the old single saved layout, if it exists.
  try {
    const legacy = JSON.parse(localStorage.getItem('rouletteSavedBet') || 'null');
    if (legacy && legacy.bets) return [{ bets: legacy.bets, ts: legacy.ts || Date.now() }];
  } catch (e) {}
  return [];
})();
let savedBet = savedConfigs[0] || null;   // backwards-compatible mirror
let undoStack = [];
let hoveredBlock = null;
let hoveredNum = null;
let activeConfigIndex = -1;
const miniBoards = {};

// ==================== AUDIO ENGINE ====================
let audioCtx      = null;
let musicGain     = null;
let musicNodes    = [];
let musicLoopTimer= null;
let sfxEnabled = false;
let musicEnabled  = false;

// Spinner-interval reference for ball tick scheduling
let spinTickTimer = null;

function getAudioCtx() {
  if(!audioCtx) audioCtx = new (window.AudioContext||window.webkitAudioContext)();
  if(audioCtx.state==='suspended') audioCtx.resume();
  return audioCtx;
}

// ─────────────────────────────────────────────
// CASINO SFX LIBRARY
// ─────────────────────────────────────────────

/**
 * makeNoiseBuf(ctx, dur)
 * Returns a mono AudioBuffer filled with white noise of given duration.
 */
function makeNoiseBuf(ctx, dur) {
  const sz  = Math.ceil(ctx.sampleRate * dur);
  const buf = ctx.createBuffer(1, sz, ctx.sampleRate);
  const d   = buf.getChannelData(0);
  for(let i=0;i<sz;i++) d[i] = (Math.random()*2-1);
  return buf;
}

/**
 * playNode(ctx, node, gainNode, startT, stopT)
 * Connects node→gainNode→destination and schedules start/stop.
 */
function playNode(ctx, src, gain, startT, stopT) {
  src.connect(gain);
  gain.connect(ctx.destination);
  src.start(startT);
  if(stopT !== undefined) src.stop(stopT);
}

// ────────────────────────────────────────────────────────────────────────────
// CHIP PLACE SOUND  — ceramic chip on felt
// A short, bright "tick" with a woody resonance and cloth thud underneath.
// ────────────────────────────────────────────────────────────────────────────
function playChipSound(highValue) {
  return;   // sound removed
  if(!sfxEnabled) return;
  try {
    const ctx = getAudioCtx();
    const t   = ctx.currentTime;
    const vol = highValue ? 1.0 : 0.8;

    // ── 1. Ceramic "click" body — two detuned sine bursts ──
    [0, 0.008].forEach((dt, i) => {
      const freq  = highValue ? 2800 - i*300 : 2200 - i*200;
      const decay = 0.06 + i*0.01;
      const o = ctx.createOscillator();
      o.type = 'sine';
      o.frequency.setValueAtTime(freq, t+dt);
      o.frequency.exponentialRampToValueAtTime(freq*0.55, t+dt+decay);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0, t+dt);
      g.gain.linearRampToValueAtTime(0.18*vol, t+dt+0.002);
      g.gain.exponentialRampToValueAtTime(0.0001, t+dt+decay);
      playNode(ctx, o, g, t+dt, t+dt+decay+0.01);
    });

    // ── 2. High-pitched "clink" transient (triangle wave) ──
    const clink = ctx.createOscillator();
    clink.type = 'triangle';
    clink.frequency.setValueAtTime(highValue ? 4400 : 3600, t);
    clink.frequency.exponentialRampToValueAtTime(highValue ? 2800 : 2200, t+0.025);
    const clinkG = ctx.createGain();
    clinkG.gain.setValueAtTime(0.09*vol, t);
    clinkG.gain.exponentialRampToValueAtTime(0.0001, t+0.05);
    playNode(ctx, clink, clinkG, t, t+0.055);

    // ── 3. Felt "thud" — filtered noise punch ──
    const noise   = makeNoiseBuf(ctx, 0.08);
    const nSrc    = ctx.createBufferSource(); nSrc.buffer = noise;
    const lpf     = ctx.createBiquadFilter(); lpf.type='lowpass'; lpf.frequency.value = 800;
    const thudG   = ctx.createGain();
    thudG.gain.setValueAtTime(0.22*vol, t+0.003);
    thudG.gain.exponentialRampToValueAtTime(0.0001, t+0.08);
    nSrc.connect(lpf); lpf.connect(thudG); thudG.connect(ctx.destination);
    nSrc.start(t+0.003); nSrc.stop(t+0.09);

    // ── 4. Chip stack "rattle" for high value — extra fast double-tap ──
    if(highValue) {
      [0.014, 0.024].forEach((dt) => {
        const r = ctx.createOscillator(); r.type='sine'; r.frequency.value=3100;
        const rg= ctx.createGain();
        rg.gain.setValueAtTime(0.06, t+dt);
        rg.gain.exponentialRampToValueAtTime(0.0001, t+dt+0.025);
        playNode(ctx, r, rg, t+dt, t+dt+0.03);
      });
    }

  } catch(e){}
}

// ────────────────────────────────────────────────────────────────────────────
// CHIP SELECT SOUND — light ceramic pick-up
// ────────────────────────────────────────────────────────────────────────────
function playChipSelectSound(value) {
  return;   // sound removed
  if(!sfxEnabled) return;
  try {
    const ctx = getAudioCtx();
    const t   = ctx.currentTime;

    // Soft pick-up click
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(3000, t);
    o.frequency.exponentialRampToValueAtTime(1800, t+0.04);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.07, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t+0.05);
    playNode(ctx, o, g, t, t+0.055);

    // Tiny whisp of air/cloth
    const nb  = makeNoiseBuf(ctx, 0.03);
    const ns  = ctx.createBufferSource(); ns.buffer = nb;
    const hpf = ctx.createBiquadFilter(); hpf.type='highpass'; hpf.frequency.value=4000;
    const ng  = ctx.createGain(); ng.gain.setValueAtTime(0.04, t); ng.gain.exponentialRampToValueAtTime(0.0001, t+0.03);
    ns.connect(hpf); hpf.connect(ng); ng.connect(ctx.destination);
    ns.start(t); ns.stop(t+0.035);

  } catch(e){}
}

// WHEEL SPIN SOUND — recorded clip (audio/roulette-spin.mp3), played once per spin. Respects the site-wide sound button.
function playWheelSpinSound(spinDuration) {
  try { if (window.RCSfx) RCSfx.playFile('audio/roulette-spin.mp3', 0.5); } catch (e) {}
}

function playWinSound(bigWin) {
  return;   // sound removed
  if(!sfxEnabled) return;
  try {
    const ctx = getAudioCtx();
    const t0  = ctx.currentTime;

    if(bigWin) {
      // BIG WIN: Full ascending fanfare + coin shower
      const fanfareNotes = [523, 659, 784, 988, 1047, 1319, 1568];
      fanfareNotes.forEach((freq, i) => {
        const t = t0 + i*0.075;

        // Main melody note
        const o = ctx.createOscillator(); o.type = 'triangle';
        o.frequency.setValueAtTime(freq, t);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0, t);
        g.gain.linearRampToValueAtTime(0.12, t+0.01);
        g.gain.setValueAtTime(0.12, t+0.07);
        g.gain.exponentialRampToValueAtTime(0.001, t+0.3);
        playNode(ctx, o, g, t, t+0.32);

        // Harmonics
        [2, 3].forEach(mult => {
          const h = ctx.createOscillator(); h.type='sine'; h.frequency.value=freq*mult;
          const hg= ctx.createGain(); hg.gain.setValueAtTime(0.025/mult, t); hg.gain.exponentialRampToValueAtTime(0.001, t+0.18);
          playNode(ctx, h, hg, t, t+0.2);
        });
      });

      // Coin shower — cascade of bright clicks
      for(let i=0; i<24; i++) {
        const dt  = 0.05 + i * 0.055 + Math.random()*0.03;
        const f   = 2000 + Math.random()*2000;
        const c   = ctx.createOscillator(); c.type='sine'; c.frequency.setValueAtTime(f,t0+dt); c.frequency.exponentialRampToValueAtTime(f*0.5,t0+dt+0.04);
        const cg  = ctx.createGain(); cg.gain.setValueAtTime(0.06, t0+dt); cg.gain.exponentialRampToValueAtTime(0.0001, t0+dt+0.05);
        playNode(ctx, c, cg, t0+dt, t0+dt+0.06);
      }

      // Low triumphant chord
      [130.8, 196, 261.6, 329.6].forEach(freq => {
        const o = ctx.createOscillator(); o.type='sawtooth'; o.frequency.value=freq;
        const lpf = ctx.createBiquadFilter(); lpf.type='lowpass'; lpf.frequency.value=800;
        const g = ctx.createGain(); g.gain.setValueAtTime(0, t0+0.05); g.gain.linearRampToValueAtTime(0.03, t0+0.15); g.gain.exponentialRampToValueAtTime(0.001, t0+0.8);
        o.connect(lpf); lpf.connect(g); g.connect(ctx.destination);
        o.start(t0+0.05); o.stop(t0+0.85);
      });

    } else {
      // NORMAL WIN: Short bright ding-ding-ding
      const notes = [659, 784, 988, 1319];
      notes.forEach((freq, i) => {
        const t = t0 + i*0.09;
        const o = ctx.createOscillator(); o.type='triangle'; o.frequency.value=freq;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.09, t);
        g.gain.setValueAtTime(0.09, t+0.04);
        g.gain.exponentialRampToValueAtTime(0.001, t+0.22);
        playNode(ctx, o, g, t, t+0.24);

        // Overtone sparkle
        const h = ctx.createOscillator(); h.type='sine'; h.frequency.value=freq*2.01;
        const hg= ctx.createGain(); hg.gain.setValueAtTime(0.025, t); hg.gain.exponentialRampToValueAtTime(0.001, t+0.1);
        playNode(ctx, h, hg, t, t+0.12);
      });

      // 2 coin drops
      [0, 0.08].forEach(dt => {
        const f  = 2600 + Math.random()*600;
        const c  = ctx.createOscillator(); c.type='sine'; c.frequency.setValueAtTime(f, t0+dt); c.frequency.exponentialRampToValueAtTime(f*0.55, t0+dt+0.04);
        const cg = ctx.createGain(); cg.gain.setValueAtTime(0.07, t0+dt); cg.gain.exponentialRampToValueAtTime(0.0001, t0+dt+0.05);
        playNode(ctx, c, cg, t0+dt, t0+dt+0.06);
      });
    }

  } catch(e){}
}

// ────────────────────────────────────────────────────────────────────────────
// LOSS SOUND — short dull thud/fail tone
// ────────────────────────────────────────────────────────────────────────────
function playLossSound() {
  return;   // sound removed
  if(!sfxEnabled) return;
  try {
    const ctx = getAudioCtx();
    const t   = ctx.currentTime;

    // Low descending tone
    const o = ctx.createOscillator(); o.type='sawtooth';
    o.frequency.setValueAtTime(220, t);
    o.frequency.exponentialRampToValueAtTime(80, t+0.35);
    const lpf= ctx.createBiquadFilter(); lpf.type='lowpass'; lpf.frequency.value=400;
    const g  = ctx.createGain(); g.gain.setValueAtTime(0.07, t); g.gain.exponentialRampToValueAtTime(0.0001, t+0.4);
    o.connect(lpf); lpf.connect(g); g.connect(ctx.destination);
    o.start(t); o.stop(t+0.42);

    // Short noise thud
    const nb = makeNoiseBuf(ctx, 0.12);
    const ns = ctx.createBufferSource(); ns.buffer = nb;
    const nlpf=ctx.createBiquadFilter(); nlpf.type='lowpass'; nlpf.frequency.value=300;
    const ng = ctx.createGain(); ng.gain.setValueAtTime(0.12, t+0.01); ng.gain.exponentialRampToValueAtTime(0.0001, t+0.14);
    ns.connect(nlpf); nlpf.connect(ng); ng.connect(ctx.destination);
    ns.start(t+0.01); ns.stop(t+0.15);

  } catch(e){}
}

// ────────────────────────────────────────────────────────────────────────────
// CLEAR BETS SOUND — sweeping chips off table
// ────────────────────────────────────────────────────────────────────────────
function playClearBetsSound(hasBets) {
  return;   // sound removed
  if(!sfxEnabled) return;
  if(!hasBets) return;
  try {
    const ctx = getAudioCtx();
    const t   = ctx.currentTime;

    // Soft sweep noise
    const nb  = makeNoiseBuf(ctx, 0.25);
    const ns  = ctx.createBufferSource(); ns.buffer = nb;
    const bpf = ctx.createBiquadFilter(); bpf.type='bandpass'; bpf.frequency.value=3000; bpf.Q.value=0.8;
    const g   = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.06, t+0.03);
    g.gain.exponentialRampToValueAtTime(0.0001, t+0.22);
    ns.connect(bpf); bpf.connect(g); g.connect(ctx.destination);
    ns.start(t); ns.stop(t+0.26);

    // 3 light chip taps
    [0, 0.06, 0.11].forEach((dt, i) => {
      const f = 2400 - i*200;
      const o = ctx.createOscillator(); o.type='sine'; o.frequency.value=f;
      const og= ctx.createGain(); og.gain.setValueAtTime(0.04, t+dt); og.gain.exponentialRampToValueAtTime(0.0001, t+dt+0.04);
      playNode(ctx, o, og, t+dt, t+dt+0.045);
    });

  } catch(e){}
}

// ────────────────────────────────────────────────────────────────────────────
// MUSIC
// ────────────────────────────────────────────────────────────────────────────
function startMusic() {
  if(!musicEnabled) return;
  stopMusic();
  try {
    const ctx = getAudioCtx();
    const masterGain = ctx.createGain();
    masterGain.gain.value = 0.08;
    masterGain.connect(ctx.destination);
    musicGain = masterGain;

    const BPM = 126, B = 60/BPM, bar = B*4;
    const chordVoicings = [
      [116.5,155.6,174.6,233.1,311.1],
      [98.0,146.8,196.0,220.0,293.7],
      [130.8,155.6,196.0,261.6,329.6],
      [87.3,138.6,174.6,207.7,277.2],
    ];
    const bassLines = [
      [58.3,65.4,69.3,77.8],
      [49.0,55.0,61.7,65.4],
      [65.4,73.4,77.8,87.3],
      [43.7,49.0,55.0,58.3],
    ];

    function noteOn(freq,startT,dur,vol,type='sine'){
      try{
        const o=ctx.createOscillator(); o.type=type; o.frequency.value=freq;
        const g=ctx.createGain();
        g.gain.setValueAtTime(0,startT);
        g.gain.linearRampToValueAtTime(vol,startT+0.015);
        g.gain.setValueAtTime(vol,startT+dur*0.75);
        g.gain.linearRampToValueAtTime(0,startT+dur);
        o.connect(g); g.connect(masterGain);
        o.start(startT); o.stop(startT+dur+0.02);
        musicNodes.push(o);
      }catch(e){}
    }

    function scheduleHiHat(startT,numBars){
      try{
        const steps=numBars*8;
        for(let i=0;i<steps;i++){
          const t0=startT+i*(B/2);
          const swingT=i%2===1?t0+B*0.05:t0;
          const bufSz=Math.floor(ctx.sampleRate*0.025);
          const hbuf=ctx.createBuffer(1,bufSz,ctx.sampleRate);
          const d=hbuf.getChannelData(0);
          for(let j=0;j<bufSz;j++) d[j]=(Math.random()*2-1)*Math.pow(1-j/bufSz,2.5);
          const src=ctx.createBufferSource(); src.buffer=hbuf;
          const hpf=ctx.createBiquadFilter(); hpf.type='highpass'; hpf.frequency.value=9000;
          const hg=ctx.createGain(); hg.gain.value=(i%4===0||i%4===2)?0.055:0.025;
          src.connect(hpf); hpf.connect(hg); hg.connect(masterGain);
          src.start(swingT); musicNodes.push(src);
        }
      }catch(e){}
    }

    function scheduleKick(startT,numBars){
      for(let b=0;b<numBars;b++){
        const t0=startT+b*bar;
        const o=ctx.createOscillator(); o.type='sine';
        o.frequency.setValueAtTime(90,t0); o.frequency.exponentialRampToValueAtTime(35,t0+0.09);
        const g=ctx.createGain(); g.gain.setValueAtTime(0.45,t0); g.gain.exponentialRampToValueAtTime(0.001,t0+0.12);
        o.connect(g); g.connect(masterGain); o.start(t0); o.stop(t0+0.15); musicNodes.push(o);
      }
    }

    function scheduleSnare(startT,numBars){
      for(let b=0;b<numBars;b++){
        [1,3].forEach(beat=>{
          const t0=startT+b*bar+beat*B;
          const bufSz=Math.floor(ctx.sampleRate*0.09);
          const sbuf=ctx.createBuffer(1,bufSz,ctx.sampleRate);
          const sd=sbuf.getChannelData(0);
          for(let j=0;j<bufSz;j++) sd[j]=(Math.random()*2-1)*Math.pow(1-j/bufSz,1.2);
          const ssrc=ctx.createBufferSource(); ssrc.buffer=sbuf;
          const bpf=ctx.createBiquadFilter(); bpf.type='bandpass'; bpf.frequency.value=2200; bpf.Q.value=0.5;
          const sg=ctx.createGain(); sg.gain.value=0.18;
          ssrc.connect(bpf); bpf.connect(sg); sg.connect(masterGain);
          ssrc.start(t0); musicNodes.push(ssrc);
          const so=ctx.createOscillator(); so.type='sine'; so.frequency.value=185;
          const stg=ctx.createGain(); stg.gain.setValueAtTime(0.08,t0); stg.gain.exponentialRampToValueAtTime(0.001,t0+0.05);
          so.connect(stg); stg.connect(masterGain); so.start(t0); so.stop(t0+0.06); musicNodes.push(so);
        });
      }
    }

    function scheduleBar(startT,chord,bass){
      [1,3].forEach(beat=>{
        const t0=startT+beat*B;
        chord.forEach(freq=>noteOn(freq,t0,B*0.55,0.022/chord.length));
      });
      bass.forEach((freq,i)=>noteOn(freq,startT+i*B,B*0.82,0.28,'triangle'));
      [0,2].forEach((beat,j)=>{
        const t0=startT+beat*B+(j===1?B*0.05:0);
        noteOn(chord[chord.length-1]*(j===0?2:1.5),t0,B*0.4,0.018);
      });
    }

    const LOOP_BARS=chordVoicings.length;
    function scheduleLoop(startT){
      if(!musicEnabled) return;
      const loopDur=LOOP_BARS*bar;
      for(let i=0;i<LOOP_BARS;i++) scheduleBar(startT+i*bar,chordVoicings[i],bassLines[i]);
      scheduleHiHat(startT,LOOP_BARS);
      scheduleKick(startT,LOOP_BARS);
      scheduleSnare(startT,LOOP_BARS);
      musicLoopTimer=setTimeout(()=>{ if(musicEnabled) scheduleLoop(ctx.currentTime+0.15); },(loopDur-0.5)*1000);
    }

    scheduleLoop(ctx.currentTime+0.05);
  } catch(e){ console.warn('Music error:',e); }
}

function stopMusic(){
  if(musicLoopTimer){ clearTimeout(musicLoopTimer); musicLoopTimer=null; }
  musicNodes.forEach(n=>{ try{n.stop();}catch(e){} });
  musicNodes=[];
  if(musicGain){ try{musicGain.disconnect();}catch(e){} musicGain=null; }
}

function toggleSfx(){
  sfxEnabled=!sfxEnabled;
  RC.paintAudioBtn(document.getElementById('rl-sfx-btn'), sfxEnabled, 'sfx');
  if(sfxEnabled) playChipSelectSound(100);
}

function toggleMusic(){
  musicEnabled=!musicEnabled;
  RC.paintAudioBtn(document.getElementById('rl-music-btn'), musicEnabled, 'music');
  if(musicEnabled) startMusic();
  else stopMusic();
}

// ==================== SPIN SPEED ====================
// Two pace modes: a slow ceremonial spin and a quick one. The choice persists.
const SPIN_MODES = {
  fast: { dur: 5.0, minSpins: 4, randSpins: 2 },
  slow: { dur: 11.0, minSpins: 8, randSpins: 3 }
};
let spinMode = 'slow';
try { if (localStorage.getItem('rlSpinMode') === 'fast') spinMode = 'fast'; } catch (e) {}

function setSpinMode(mode) {
  if (!SPIN_MODES[mode] || spinning) return;
  spinMode = mode;
  try { RCWallet.rawSet('rlSpinMode', mode); } catch (e) {}
  paintSpinMode();
  if (sfxEnabled) playChipSelectSound(60);
}

function toggleSpinMode() {
  setSpinMode(spinMode === 'fast' ? 'slow' : 'fast');
}

function paintSpinMode() {
  const bar = document.getElementById('rl-spinSpeed');
  if (!bar) return;
  const btn = document.getElementById('rl-spinSpeedBtn');
  if (btn) {
    const fast = spinMode === 'fast';
    btn.classList.toggle('active', fast);
    btn.dataset.mode = spinMode;
    btn.setAttribute('aria-pressed', fast ? 'true' : 'false');
    btn.title = fast ? 'Быстрая прокрутка включена · нажмите для медленной' : 'Быстрая прокрутка выключена · нажмите для быстрой';
    btn.setAttribute('aria-label', fast ? 'Быстрая прокрутка включена' : 'Быстрая прокрутка выключена');
    const speedLabel = btn.querySelector('.rl-spin-speed-label');
    if (speedLabel) speedLabel.textContent = fast ? '2×' : '1×';
  }
  bar.querySelectorAll('.speed-opt').forEach(b => b.classList.toggle('active', b.dataset.mode === spinMode));
}

// ==================== CHIP SELECTION ====================
function selectChip(val) {
  selectedChip = val;
  ROOT.querySelectorAll('.chip').forEach(c => c.classList.toggle('selected', parseInt(c.dataset.val)===val));
  document.getElementById('rl-selectedChipDisplay').innerHTML = fmtMoney(val);
  playChipSelectSound(val);
  try { paintConfigChips(); } catch (e) {}
  try { if (hoveredBlock) showBlockPreview(hoveredNum); } catch (e) {}
}

// ==================== BUILD WHEEL SVG ====================
function buildWheelSVG() {
  const svg = document.getElementById('rl-wheelSvg');
  const total=WHEEL_ORDER.length, cx=150, cy=150, r=140, innerR=60;
  const slice=(2*Math.PI)/total;
  let paths='', labels='';
  for(let i=0;i<total;i++){
    const sA=i*slice-Math.PI/2, eA=(i+1)*slice-Math.PI/2;
    const x1=cx+r*Math.cos(sA),y1=cy+r*Math.sin(sA);
    const x2=cx+r*Math.cos(eA),y2=cy+r*Math.sin(eA);
    const xi1=cx+innerR*Math.cos(sA),yi1=cy+innerR*Math.sin(sA);
    const xi2=cx+innerR*Math.cos(eA),yi2=cy+innerR*Math.sin(eA);
    const num=WHEEL_ORDER[i], col=getColor(num);
    const fill=col==='red'?'#c0392b':col==='green'?'#27ae60':'#111';
    paths+=`<path d="M${xi1},${yi1} L${x1},${y1} A${r},${r} 0 0,1 ${x2},${y2} L${xi2},${yi2} A${innerR},${innerR} 0 0,0 ${xi1},${yi1} Z" fill="${fill}" stroke="rgba(201,168,76,0.3)" stroke-width="0.8"/>`;
    const mA=(i+0.5)*slice-Math.PI/2;
    const lr=innerR+(r-innerR)*0.55;
    const lx=cx+lr*Math.cos(mA), ly=cy+lr*Math.sin(mA);
    const fs=num>=10?13:14.5;
    labels+=`<text x="${lx}" y="${ly}" text-anchor="middle" dominant-baseline="middle" fill="rgba(255,255,255,0.95)" font-size="${fs}" font-weight="700" font-family="Playfair Display,serif" stroke="rgba(0,0,0,0.55)" stroke-width="0.5" paint-order="stroke" transform="rotate(${(i+0.5)*360/total},${lx},${ly})">${num}</text>`;
  }
  svg.innerHTML=`<circle cx="${cx}" cy="${cy}" r="148" fill="none" stroke="rgba(201,168,76,0.4)" stroke-width="4"/><circle cx="${cx}" cy="${cy}" r="143" fill="none" stroke="rgba(201,168,76,0.2)" stroke-width="1"/>${paths}${labels}<circle cx="${cx}" cy="${cy}" r="${innerR}" fill="#0a0a0a" stroke="rgba(201,168,76,0.3)" stroke-width="2"/><circle cx="${cx}" cy="${cy}" r="${innerR-4}" fill="#050505"/>`;
  svg.style.transform = `rotate(${wheelAngle}deg)`;
}

// ==================== BUILD NUMBERS GRID ====================
function buildNumbersGrid() {
  const container = document.getElementById('rl-numbersGrid');
  for(let col=1; col<=12; col++) {
    for(let row=1; row<=3; row++) {
      const num = col*3 - (row-1);
      const isRed = RED_NUMBERS.has(num);
      const div = document.createElement('div');
      div.className = 'table-cell num-cell ' + (isRed ? 'num-red' : 'num-black');
      div.dataset.key = 'number_'+num;
      div.id = 'rl-cell-number_'+num;
      div.style.gridColumn = col+1;
      div.style.gridRow = row;
      div.innerHTML = `${num}<div class="cell-chips" id="rl-chips-number_${num}"></div>`;
      div.onclick = () => placeBetOnCell('number_'+num);
      container.appendChild(div);
    }
  }
}


// ==================== BETWEEN-NUMBER BETS ====================
function betKey(prefix, nums) { return prefix + "_" + nums.slice().sort((a,b)=>a-b).join("_"); }

function buildJunctions() {
  const host = document.getElementById("rl-betJunctions");
  if(!host) return;
  host.innerHTML = "";
  const add = (key, nums, type) => {
    const el = document.createElement("div");
    el.className = "junction " + (type==="corner" ? "j-corner" : "j-split");
    el.id = "rl-cell-" + key;
    el.setAttribute("data-key", key);
    el.dataset.nums = nums.join(",");
    el.dataset.type = type;
    el.innerHTML = '<div class="cell-chips" id="rl-chips-'+key+'"></div>';
    el.onclick = () => placeBetOnCell(key);
    // Highlight the 2 (split) or 4 (corner) adjacent numbers on hover.
    const numsList = nums.join(',');
    el.dataset.nums = numsList;
    const setAdj = on => (el.dataset.nums||'').split(',').forEach(s => {
      const cell = document.getElementById('rl-cell-number_' + s.trim());
      if(cell) cell.classList.toggle('hover-adjacent', on);
    });
    el.addEventListener('mouseenter', () => setAdj(true));
    el.addEventListener('mouseleave', () => setAdj(false));
    host.appendChild(el);
  };
  // split between two numbers in the same row, and 2x2 corners
  for(let col=1; col<=11; col++) {
    for(let row=1; row<=3; row++) {
      const n = col*3 - (row-1);
      add(betKey("split",[n,n+3]), [n,n+3], "split");
    }
    for(let row=2; row<=3; row++) {
      const n = col*3 - (row-1);
      add(betKey("corner",[n,n+1,n+3,n+4]), [n,n+1,n+3,n+4], "corner");
    }
  }
  // split between two vertically adjacent numbers
  for(let col=1; col<=12; col++) {
    for(let row=2; row<=3; row++) {
      const n = col*3 - (row-1);
      add(betKey("split",[n,n+1]), [n,n+1], "split");
    }
  }
  positionJunctions();
}

// Hover on outside/2:1 cells highlights every number they cover.
function highlightCovered(key, on) {
  for(let n = 1; n <= 36; n++) {
    if(!betCoversNumber(key, n)) continue;
    const cell = document.getElementById('rl-cell-number_' + n);
    if(cell) cell.classList.toggle('hover-adjacent', on);
  }
}
function wireOutsideHover() {
  const table = document.getElementById('rl-casinoTable');
  if(!table) return;
  table.querySelectorAll('.outside-cell, .dozen-cell, .col-cell').forEach(el => {
    const key = el.dataset.key;
    if(!key) return;
    el.addEventListener('mouseenter', () => highlightCovered(key, true));
    el.addEventListener('mouseleave', () => highlightCovered(key, false));
  });
}

function positionJunctions() {
  const host = document.getElementById("rl-betJunctions");
  if(!host) return;
  const or = host.getBoundingClientRect();
  const rect = n => { const e=document.getElementById("rl-cell-number_"+n); return e && e.getBoundingClientRect(); };
  host.querySelectorAll(".junction").forEach(el => {
    const nums = el.dataset.nums.split(",").map(Number);
    const a = rect(nums[0]);
    if(!a) return;
    let x, y;
    if(el.dataset.type === "corner") {
      const b=rect(nums[1]), c=rect(nums[2]);
      if(!b||!c) return;
      x = (a.right + c.left)/2 - or.left;
      y = (a.top + b.bottom)/2 - or.top;
    } else if(Math.abs(nums[0]-nums[1]) === 3) {
      const b=rect(nums[1]);
      if(!b) return;
      x = (a.right + b.left)/2 - or.left;
      y = (a.top+a.bottom)/2 - or.top;
    } else {
      const lower = rect(Math.min(nums[0],nums[1]));
      const upper = rect(Math.max(nums[0],nums[1]));
      if(!lower||!upper) return;
      x = (lower.left+lower.right)/2 - or.left;
      y = (upper.bottom + lower.top)/2 - or.top;
    }
    el.style.left = x+"px";
    el.style.top = y+"px";
  });
}

// ==================== BET PLACEMENT ====================
function syncPending() {
  RCWallet.setPending('roulette', Object.values(activeBets).reduce((a,b)=>a+b,0), false, balance);
}

const MAX_SPOT_BET = 50000;   // per betting spot
function placeBetOnCell(key) {
  if(spinning) return;
  if(!selectedChip) { showToast('Выберите фишку'); return; }
  if(selectedChip > balance) { showToast('Недостаточно средств'); return; }
  if((activeBets[key]||0) + selectedChip > MAX_SPOT_BET) { showToast('Максимальная ставка: ' + window.RC_FMT(MAX_SPOT_BET)); return; }
  balance -= selectedChip;
  activeBets[key] = (activeBets[key]||0) + selectedChip;
  pushUndo({ [key]: selectedChip });
  syncPending();
  renderChipsOnCell(key);
  updateUI();
  refreshOpenPreviews();
  const isHigh = selectedChip >= 5000;
  playChipSound(isHigh);
}

function renderChipsOnCell(key) {
  const container = document.getElementById("rl-chips-"+key);
  if(!container) return;
  const total = activeBets[key] || 0;
  const cellEl = document.getElementById("rl-cell-"+key);
  if(cellEl && cellEl.classList.contains("junction")) cellEl.classList.toggle("has-bet", total>0);
  container.innerHTML = "";
  if(!total) return;
  // One chip per spot, labelled with the whole amount placed there.
  const denoms = [10000,5000,2000,1000,500,250,100];
  const colorKey = denoms.find(d => total >= d) || 100;
  const tok = document.createElement("div");
  tok.className = "cell-chip-token single-chip";
  tok.style.background = `radial-gradient(circle at 38% 35%, ${CHIP_COLORS[colorKey]||"#666"}, rgba(0,0,0,0.6))`;
  tok.textContent = total>=1000 ? (total/1000).toFixed(total%1000===0?0:1)+"К" : String(total);
  container.appendChild(tok);
}

function clearChipVisuals(clearOutcomes) {
  ROOT.querySelectorAll('.cell-chips').forEach(c => { c.innerHTML = ''; });
  ROOT.querySelectorAll('.junction.has-bet').forEach(el => el.classList.remove('has-bet'));
  if (clearOutcomes) ROOT.querySelectorAll('.winning-cell,.losing-cell,.hover-adjacent').forEach(el => el.classList.remove('winning-cell','losing-cell','hover-adjacent'));
}

function clearBets() {
  if(spinning) return;
  const total = Object.values(activeBets).reduce((a,b)=>a+b,0);
  const hasBets = total > 0;
  balance += total;
  activeBets = {};
  undoStack = [];
  syncPending();
  clearChipVisuals(true);
  updateUI();
  refreshOpenPreviews();
  playClearBetsSound(hasBets);
  hideDouble();
}

// ---------- repeat / double (2x) ----------
// After pressing repeat, the same repeat button gains a `2x` mark and pressing
// it doubles the already-placed bet instead of repeating it.
function setRepeatDouble(on) {
  const b = document.getElementById('rl-rebetBtn');
  if(!b) return;
  b.classList.toggle('has-double', on);
  const x2 = b.querySelector('.rl-x2');
  if(x2) x2.hidden = !on;
}
function hideDouble() { setRepeatDouble(false); }
function showDouble() { setRepeatDouble(true); }
function onRepeatClick() {
  const b = document.getElementById('rl-rebetBtn');
  if(b && b.classList.contains('has-double')) { doubleBet(); return; }
  rebet();
}

function rebet() {
  if(!lastBets || spinning) return;
  const total = Object.values(lastBets).reduce((a,b)=>a+b,0);
  const currentTotal = Object.values(activeBets).reduce((a,b)=>a+b,0);
  if(total > balance + currentTotal) { showToast('Недостаточно средств для повтора'); return; }
  clearBets();
  activeBets = {...lastBets};
  balance -= total;
  pushUndo({ ...lastBets });
  syncPending();
  for(const key of Object.keys(activeBets)) renderChipsOnCell(key);
  updateUI();
  refreshOpenPreviews();
  playChipSound(false);
  showDouble();
}

// Double every currently placed bet (after repeat). Charges the extra amount.
function doubleBet() {
  if(spinning) return;
  const keys = Object.keys(activeBets);
  if(!keys.length) return;
  let need = 0;
  for(const key of keys) {
    const add = activeBets[key];
    if((activeBets[key] + add) > MAX_SPOT_BET) { showToast('Максимальная ставка: ' + window.RC_FMT(MAX_SPOT_BET)); return; }
    need += add;
  }
  if(need > balance) { showToast('Недостаточно средств для удвоения'); return; }
  const group = {};
  for(const key of keys) {
    const add = activeBets[key];
    balance -= add;
    activeBets[key] += add;
    group[key] = add;
    renderChipsOnCell(key);
  }
  pushUndo(group);
  syncPending();
  updateUI();
  refreshOpenPreviews();
  playChipSound(false);
  showDouble();
  showToast('x2');
}

// ==================== WIN CHECK ====================
function checkWin(result, key) {
  const c = getColor(result);
  if(key==='red')    return c==='red';
  if(key==='black')  return c==='black';
  if(key==='even')   return result!==0 && result%2===0;
  if(key==='odd')    return result%2===1;
  if(key==='low')    return result>=1 && result<=18;
  if(key==='high')   return result>=19 && result<=36;
  if(key==='dozen1') return result>=1 && result<=12;
  if(key==='dozen2') return result>=13 && result<=24;
  if(key==='dozen3') return result>=25 && result<=36;
  if(key==='col1')   return result!==0 && result%3===1;
  if(key==='col2')   return result!==0 && result%3===2;
  if(key==='col3')   return result!==0 && result%3===0;
  if(key.startsWith('number_')) return result===parseInt(key.split('_')[1]);
  if(key.startsWith('split_') || key.startsWith('corner_')) {
    return key.split('_').slice(1).map(Number).indexOf(result) !== -1;
  }
  return false;
}

function getMultiplier(key) {
  if(['red','black','even','odd','low','high'].includes(key)) return 2;
  if(['dozen1','dozen2','dozen3','col1','col2','col3'].includes(key)) return 3;
  if(key.startsWith('number_')) return 36;
  if(key.startsWith('split_')) return 18;   // 17:1 + stake
  if(key.startsWith('corner_')) return 9;   // 8:1 + stake
  return 2;
}

// ==================== SPIN ====================
async function spin() { if (!RC.inPlay()) { return; }
  const totalBet = Object.values(activeBets).reduce((a,b)=>a+b,0);
  if(totalBet===0) { showToast('Сделайте ставку'); return; }
  if(spinning) return;

  spinning = true;
  document.getElementById('rl-spinBtn').disabled = true;
  document.getElementById('rl-rebetBtn').disabled = true;
  const trayRepeatStart = document.getElementById('rl-trayRepeat');
  if(trayRepeatStart) trayRepeatStart.disabled = true;
  hideDouble();

  const result = Math.floor(Math.random()*37);
  const roundId = Date.now();
  { let pre = 0; for(const [k,a] of Object.entries(activeBets)) if(checkWin(result,k)) pre += a*getMultiplier(k);
    // The result is already decided here; the journal keeps it so a closed tab still records the round.
    const desc = Object.keys(activeBets).map(describeKey).join(', ');
    RCWallet.setPending('roulette', pre, false, balance, { id: roundId, num: result, color: getColor(result), staked: totalBet, betType: desc }); }
  const resultColor = getColor(result);

  const wheelSvg = document.getElementById('rl-wheelSvg');
  const sliceDeg = 360 / WHEEL_ORDER.length;
  const idx = WHEEL_ORDER.indexOf(result);
  const slotCenter = idx * sliceDeg + sliceDeg / 2;
  const targetMod  = (360 - slotCenter % 360 + 360) % 360;
  const currentMod = ((wheelAngle % 360) + 360) % 360;
  const diff       = (targetMod - currentMod + 360) % 360;
  const modeCfg    = SPIN_MODES[spinMode] || SPIN_MODES.slow;
  const spinDur    = modeCfg.dur;
  const minSpins   = modeCfg.minSpins + Math.floor(Math.random()*modeCfg.randSpins);
  const addAngle   = minSpins * 360 + diff;
  wheelAngle += addAngle;

  wheelSvg.style.transition = `transform ${spinDur}s cubic-bezier(0.17,0.67,0.12,0.99)`;
  wheelSvg.style.transform  = `rotate(${wheelAngle}deg)`;

  // Fire the full wheel spin sound, matched to the spin duration
  playWheelSpinSound(spinDur);

  document.getElementById('rl-ballDisplay').textContent = '...';
  document.getElementById('rl-ballDisplay').className   = 'ball-display ball-idle';
  document.getElementById('rl-result-msg').innerHTML    = `<span class="result-text" style="color:rgba(201,168,76,0.4);font-style:italic;">Колесо крутится...</span>`;

  await sleep(spinDur * 1000 + 100);

  const colorClass = resultColor==='red'?'ball-red':resultColor==='black'?'ball-black':'ball-green';
  document.getElementById('rl-ballDisplay').textContent = result;
  document.getElementById('rl-ballDisplay').className   = 'ball-display '+colorClass;

  let totalWin = 0;
  const betsCopy = {...activeBets};
  const totalStaked = Object.values(betsCopy).reduce((a,b)=>a+b,0);
  let anyWin = false;
  const winKeys=[], loseKeys=[];

  for(const [key,amt] of Object.entries(betsCopy)) {
    if(checkWin(result,key)) {
      totalWin += amt * getMultiplier(key);
      anyWin = true;
      winKeys.push(key);
    } else {
      loseKeys.push(key);
    }
  }

  balance += totalWin;

  winKeys.forEach(k => {
    const el = document.getElementById('rl-cell-'+k) || ROOT.querySelector(`[data-key="${k}"]`);
    if(el) el.classList.add('winning-cell');
  });
  loseKeys.forEach(k => {
    const el = document.getElementById('rl-cell-'+k) || ROOT.querySelector(`[data-key="${k}"]`);
    if(el) el.classList.add('losing-cell');
  });
  const numCellEl = document.getElementById('rl-cell-number_'+result);
  if(numCellEl && !winKeys.includes('number_'+result)) numCellEl.classList.add('winning-cell');

  setTimeout(()=>{
    ROOT.querySelectorAll('.winning-cell,.losing-cell').forEach(el => {
      el.classList.remove('winning-cell','losing-cell');
    });
  }, 2200);

  // ── Play win/loss sound ──
  if(anyWin) {
    const isBigWin = totalWin >= totalStaked * 5 || totalWin >= 10000;
    playWinSound(isBigWin);
  } else {
    playLossSound();
  }

  recordTx('Рулетка — ставка', -totalStaked);
  if(totalWin>0) recordTx(`Рулетка — выплата (${result})`, totalWin);

  const pnl = totalWin - totalStaked;
  const colorLabel = resultColor==='red'?'🔴':resultColor==='green'?'🟢':'⚫';
  const pnlStr = (pnl>=0?'+':'')+fmtMoney(pnl);

  if(anyWin) {
    document.getElementById('rl-result-msg').innerHTML = `<span class="result-text result-win">${colorLabel} Выпало ${result} &nbsp;·&nbsp; ${pnlStr}</span>`;
  } else {
    document.getElementById('rl-result-msg').innerHTML = `<span class="result-text result-loss">${colorLabel} Выпало ${result} &nbsp;·&nbsp; ${fmtMoney(-totalStaked)}</span>`;
  }

  addHistoryBall(result, resultColor);

  rStats.games  = (rStats.games||0)+1;
  if(pnl>0) rStats.wins = (rStats.wins||0)+1;
  else if(pnl<0) rStats.losses = (rStats.losses||0)+1;
  else rStats.pushes = (rStats.pushes||0)+1;
  rStats.pnl = (rStats.pnl||0)+pnl;
  rStats.totalWon  = (rStats.totalWon||0) + totalWin;
  rStats.totalLost = (rStats.totalLost||0) + totalStaked;
  if(totalWin>(rStats.maxWin||0)) rStats.maxWin=totalWin;
  rStats.numHistory.push(result);
  if(rStats.numHistory.length>500) rStats.numHistory=rStats.numHistory.slice(-500);

  const betTypeDesc = Object.keys(betsCopy).map(describeKey).join(', ');
  rStats.rounds.unshift({n:rStats.games,num:result,color:resultColor,staked:totalStaked,betType:betTypeDesc,outcome:pnl>0?'win':pnl<0?'loss':'push',pnl,id:roundId});
  if(rStats.rounds.length>100) rStats.rounds=rStats.rounds.slice(0,100);
  saveStats();

  lastBets = {...betsCopy};
  activeBets = {};
  undoStack = [];
  RCWallet.setPending('roulette', 0);
  clearChipVisuals(false);
  updateUI();
  refreshOpenPreviews();


  spinning = false;
  document.getElementById('rl-spinBtn').disabled = false;
  document.getElementById('rl-rebetBtn').disabled = !lastBets;
  const trayRepeatEnd = document.getElementById('rl-trayRepeat');
  if(trayRepeatEnd) trayRepeatEnd.disabled = !lastBets;
}

function sleep(ms){ return new Promise(r=>setTimeout(r,ms)); }

// ==================== BALANCE MODAL ====================
function openBalanceModal() { renderBM(); document.getElementById('rl-balanceModalOverlay').classList.add('open'); }
function closeBalanceModal() { document.getElementById('rl-balanceModalOverlay').classList.remove('open'); }
function closeBMOnBg(e) { if(e.target===document.getElementById('rl-balanceModalOverlay')) closeBalanceModal(); }

function renderBM() {
  document.getElementById('rl-bmAmount').innerHTML = fmtMoney(balance);
  const list=document.getElementById('rl-bmTxList');
  if(!txHistory.length){list.innerHTML='<div class="bm-empty">Нет операций</div>';return;}
  list.innerHTML='';
  txHistory.forEach(tx=>{
    const row=document.createElement('div'); row.className='tx-row';
    const credit=tx.amount>0;
    const d=new Date(tx.ts);
    const time=d.toLocaleDateString(window.RC_LOCALE(),{day:'2-digit',month:'2-digit'})+' '+d.toLocaleTimeString(window.RC_LOCALE(),{hour:'2-digit',minute:'2-digit'});
    row.innerHTML=`<div><div class="tx-info-desc">${tx.desc}</div><div class="tx-info-time">${time}</div></div><div class="tx-amount ${credit?'credit':'debit'}">${credit?'+':''}${fmtMoney(tx.amount)}</div>`;
    list.appendChild(row);
  });
}


function recordTx(desc,amount){ RC.markDirty(); txHistory.unshift({desc,amount,ts:Date.now()}); if(txHistory.length>150) txHistory=txHistory.slice(0,150); RCWallet.rawSet(TX_KEY,JSON.stringify(txHistory)); }
function saveBalance() { RC.setBalance(balance); }
function saveStats(){ RC.markDirty(); RCWallet.rawSet(STATS_KEY,JSON.stringify(rStats)); }
function fmtMoney(n){ return window.RC_FMT(n); }

function describeKey(k) {
  if(k.startsWith('number_')) return '№'+k.split('_')[1];
  if(k.startsWith('split_')) return 'Сплит '+k.split('_').slice(1).join('/');
  if(k.startsWith('corner_')) return 'Угол '+k.split('_').slice(1).join('/');
  return BET_TYPE_NAMES[k]||k;
}

const BET_TYPE_NAMES = {
  red:'Красное',black:'Чёрное',even:'Чётное',odd:'Нечётное',
  low:'1–18',high:'19–36',dozen1:'1st 12',dozen2:'2nd 12',dozen3:'3rd 12',
  col1:'Колонна 1',col2:'Колонна 2',col3:'Колонна 3'
};

function updateUI(){
  document.getElementById('rl-topbar-balance').innerHTML  = fmtMoney(balance);
  document.getElementById('rl-balanceDisplay').innerHTML   = fmtMoney(balance);
  document.getElementById('rl-selectedChipDisplay').innerHTML = fmtMoney(selectedChip);
  const total = Object.values(activeBets).reduce((a,b)=>a+b,0);
  document.getElementById('rl-totalBetDisplay').innerHTML  = fmtMoney(total);
  const undoBtn = document.getElementById('rl-clearBtn');
  if(undoBtn) undoBtn.disabled = spinning || !undoStack.length;
  const trayRepeat = document.getElementById('rl-trayRepeat');
  if(trayRepeat) trayRepeat.disabled = spinning || !lastBets;
  const rebetBtn = document.getElementById('rl-rebetBtn');
  if(rebetBtn) rebetBtn.disabled = spinning || !lastBets;
  const doubleBtn = document.getElementById('rl-doubleBtn');
  if(doubleBtn) doubleBtn.disabled = spinning || !Object.keys(activeBets).length;
  saveBalance();
}

window.addEventListener('focus',()=>{
  const s=RC.getBalance();
  if(s!==balance){balance=s;updateUI();}
});

// ==================== TABS ====================
function showTab(name,btn){
  ROOT.querySelectorAll('.section').forEach(s=>s.classList.remove('active'));
  ROOT.querySelectorAll('.tab-btn').forEach(b=>b.classList.remove('active'));
  document.getElementById('rl-tab-'+name).classList.add('active');
  if(btn) btn.classList.add('active');
  if(name==='stats') renderStats();
}

// ==================== HISTORY STRIP ====================
let historyNumbers=[];
function addHistoryBall(num,color){
  historyNumbers.push({num,color});
  if(historyNumbers.length>30) historyNumbers=historyNumbers.slice(-30);
  renderHistoryStrip();
}
function renderHistoryStrip(){
  const strip=document.getElementById('rl-historyStrip'); strip.innerHTML='';
  // Latest results appear on the left.
  const ordered = historyNumbers.slice().reverse();
  ordered.forEach((item,i)=>{
    const div=document.createElement('div');
    div.className='hist-ball hist-'+item.color+(i===0?' hist-last':'');
    div.textContent=item.num; strip.appendChild(div);
    setTimeout(()=>div.classList.add('show'),20+i*15);
  });
}

// ==================== STATS ====================
function renderStats(){
  document.getElementById('rl-s-games').textContent = rStats.games||0;
  document.getElementById('rl-s-wins').textContent  = rStats.wins||0;
  document.getElementById('rl-s-losses').textContent= rStats.losses||0;
  const pnl = rStats.pnl||0;
  const pnlEl = document.getElementById('rl-s-pnl');
  pnlEl.innerHTML = (pnl>=0?'+':'')+fmtMoney(pnl);
  pnlEl.style.color = pnl>=0?'#2ecc71':'#e74c3c';
  document.getElementById('rl-s-totalwon').innerHTML  = fmtMoney(rStats.totalWon||0);
  document.getElementById('rl-s-totallost').innerHTML = fmtMoney(rStats.totalLost||0);
  document.getElementById('rl-s-maxwin').innerHTML    = fmtMoney(rStats.maxWin||0);
  const hist = rStats.numHistory||[];
  if(hist.length>0){
    const freq={};
    hist.forEach(n=>freq[n]=(freq[n]||0)+1);
    const hot=Object.keys(freq).sort((a,b)=>freq[b]-freq[a])[0];
    document.getElementById('rl-s-hotnum').textContent=hot;
  }
  const reds   = hist.filter(n=>RED_NUMBERS.has(n)).length;
  const blacks = hist.filter(n=>n>0&&!RED_NUMBERS.has(n)).length;
  const greens = hist.filter(n=>n===0).length;
  document.getElementById('rl-s-reds').textContent   = reds;
  document.getElementById('rl-s-blacks').textContent = blacks;
  document.getElementById('rl-s-greens').textContent = greens;
  const total = rStats.games||1;
  const wPct  = Math.round((rStats.wins||0)/total*100);
  const lPct  = Math.round((rStats.losses||0)/total*100);
  document.getElementById('rl-bar-win').style.width  = wPct+'%';
  document.getElementById('rl-bar-loss').style.width = lPct+'%';
  document.getElementById('rl-pct-win').textContent  = `Победы ${wPct}%`;
  document.getElementById('rl-pct-loss').textContent = `Поражения ${lPct}%`;
  const rounds = rStats.rounds||[];
  const empty  = document.getElementById('rl-empty-history');
  const wrap   = document.getElementById('rl-history-table-wrap');
  if(!rounds.length){empty.style.display='block';wrap.style.display='none';return;}
  empty.style.display='none'; wrap.style.display='block';
  const tbody = document.getElementById('rl-history-body'); tbody.innerHTML='';
  rounds.forEach(r=>{
    const dot = r.color==='red'?'🔴':r.color==='green'?'🟢':'⚫';
    const pnlColor = r.pnl>0?'#2ecc71':r.pnl<0?'#e74c3c':'var(--gold)';
    const tr=document.createElement('tr');
    tr.innerHTML=`<td style="opacity:0.5">#${r.n}</td><td>${dot} ${r.num}</td><td>${fmtMoney(r.staked)}</td><td style="font-size:0.82rem;max-width:120px;overflow:hidden;">${r.betType}</td><td><span class="pill ${r.outcome==='win'?'pill-win':r.outcome==='push'?'pill-push':'pill-loss'}">${r.outcome==='win'?'Победа':r.outcome==='push'?'Ничья':'Пораж.'}</span></td><td style="color:${pnlColor}">${r.pnl>=0?'+':''}${fmtMoney(r.pnl)}</td>`;
    tbody.appendChild(tr);
  });
}

function resetStats(){ RC.markDirty();
  RC.confirmBox('Сбросить всю статистику рулетки?').then(function(ok){ if(!ok) return;
  rStats={rounds:[],numHistory:[]};
  saveStats(); historyNumbers=[]; renderHistoryStrip(); renderStats();
  showToast('Статистика сброшена');
});
}

// ==================== TOAST ====================
function showToast(msg){ const t=document.getElementById('rl-toast'); t.innerHTML=msg; t.classList.add('show'); setTimeout(()=>t.classList.remove('show'),2500); }


// ==================== SAVED CONFIGURATIONS + NUMBERS ====================
function savedTotal(bets) { return Object.values(bets||{}).reduce((a,b)=>a+b,0); }

function fmtChipShort(n) {
  n = Number(n) || 0;
  if(n >= 1000000) return (n/1000000).toFixed(n%1000000 ? 1 : 0) + 'M';
  if(n >= 1000) return (n/1000).toFixed(n%1000 ? 1 : 0) + 'К';
  return String(n);
}
function chipColorFor(n) {
  const denoms = [10000,5000,2000,1000,500,250,100];
  const d = denoms.find(x => n >= x) || 100;
  return CHIP_COLORS[d] || '#666';
}
function formatConfigDate(ts) {
  try {
    const d = new Date(ts || Date.now());
    return d.toLocaleDateString(window.RC_LOCALE(), {day:'2-digit',month:'2-digit'}) + ' ' +
           d.toLocaleTimeString(window.RC_LOCALE(), {hour:'2-digit',minute:'2-digit'});
  } catch (e) { return ''; }
}

// Which numbers a bet spot covers. Used by the preview boards.
function betCoversNumber(key, n) {
  if(key === 'red')    return getColor(n) === 'red';
  if(key === 'black')  return getColor(n) === 'black';
  if(key === 'even')   return n !== 0 && n % 2 === 0;
  if(key === 'odd')    return n % 2 === 1;
  if(key === 'low')    return n >= 1 && n <= 18;
  if(key === 'high')   return n >= 19 && n <= 36;
  if(key === 'dozen1') return n >= 1 && n <= 12;
  if(key === 'dozen2') return n >= 13 && n <= 24;
  if(key === 'dozen3') return n >= 25 && n <= 36;
  if(key === 'col1')   return n !== 0 && n % 3 === 1;
  if(key === 'col2')   return n !== 0 && n % 3 === 2;
  if(key === 'col3')   return n !== 0 && n % 3 === 0;
  if(key.startsWith('number_')) return n === parseInt(key.slice(7), 10);
  if(key.startsWith('split_') || key.startsWith('corner_')) {
    return key.split('_').slice(1).map(Number).indexOf(n) !== -1;
  }
  return false;
}
function coveredNumbers(bets) {
  const set = new Set();
  if(!bets) return [];
  for(const key of Object.keys(bets)) {
    if(!bets[key]) continue;
    for(let n = 0; n <= 36; n++) if(betCoversNumber(key, n)) set.add(n);
  }
  return Array.from(set);
}
function numbersLabel(n) {
  const mod10 = n % 10, mod100 = n % 100;
  let word = 'чисел';
  if(mod10 === 1 && mod100 !== 11) word = 'число';
  else if(mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) word = 'числа';
  return n + ' ' + word;
}

// A 3x3 block of numbers centred on the hovered table column.
// Near the edges it is clamped to the 12 columns that exist.
function blockNumbers(n) {
  n = Number(n);
  if(n === 0) return [0];
  const col = Math.ceil(n / 3);
  const out = [];
  for(let c = Math.max(1, col - 1); c <= Math.min(12, col + 1); c++) {
    for(let r = 1; r <= 3; r++) out.push(c * 3 - (r - 1));
  }
  return out;
}

// ---------- miniature betting table ----------
function buildMiniBoard(host) {
  if(!host) return;
  host.innerHTML = '';
  host.classList.add('rl-mini-table');
  const add = (cls, key, text, col, row) => {
    const d = document.createElement('div');
    d.className = 'rl-mini-cell ' + cls;
    if(key) d.dataset.key = key;
    if(col) d.style.gridColumn = col;
    if(row) d.style.gridRow = row;
    d.innerHTML = '<span class="rl-mini-num">' + text + '</span><div class="rl-mini-chips"></div>';
    host.appendChild(d);
    return d;
  };
  add('mini-zero', 'number_0', '0', 1, '1 / 4');
  for(let col = 1; col <= 12; col++) {
    for(let row = 1; row <= 3; row++) {
      const num = col * 3 - (row - 1);
      add('mini-num ' + (RED_NUMBERS.has(num) ? 'mini-red' : 'mini-black'),
          'number_' + num, String(num), col + 1, row);
    }
  }
  add('mini-col', 'col3', '2:1', 14, 1);
  add('mini-col', 'col2', '2:1', 14, 2);
  add('mini-col', 'col1', '2:1', 14, 3);
  add('mini-dozen', 'dozen1', '1st 12', '2 / 6', 4);
  add('mini-dozen', 'dozen2', '2nd 12', '6 / 10', 4);
  add('mini-dozen', 'dozen3', '3rd 12', '10 / 14', 4);
  add('mini-out', 'low', '1-18', '2 / 4', 5);
  add('mini-out', 'even', 'Even', '4 / 6', 5);
  add('mini-out mini-red-cell', 'red', '', '6 / 8', 5);
  add('mini-out mini-black-cell', 'black', '', '8 / 10', 5);
  add('mini-out', 'odd', 'Odd', '10 / 12', 5);
  add('mini-out', 'high', '19-36', '12 / 14', 5);
}

function renderMiniBoard(host, bets, opts) {
  if(!host) return;
  opts = opts || {};
  const preview = opts.preview || null;
  const chipVal = opts.chip || selectedChip;
  const previewSet = new Set((preview || []).map(Number));

  const cells = host.querySelectorAll('.rl-mini-cell');
  cells.forEach(c => {
    c.classList.remove('covered', 'preview');
    const chips = c.querySelector('.rl-mini-chips');
    if(chips) chips.innerHTML = '';
  });

  const covered = new Set();
  if(bets) {
    for(const key of Object.keys(bets)) {
      if(!bets[key]) continue;
      for(let n = 0; n <= 36; n++) if(betCoversNumber(key, n)) covered.add(n);
    }
  }

  cells.forEach(c => {
    const key = c.dataset.key;
    if(!key) return;
    const chips = c.querySelector('.rl-mini-chips');
    const isNum = key.startsWith('number_');
    const num = isNum ? parseInt(key.slice(7), 10) : -1;
    if(isNum && covered.has(num)) c.classList.add('covered');
    if(isNum && previewSet.has(num)) c.classList.add('preview');

    const amt = bets && bets[key];
    if(amt) {
      const tok = document.createElement('span');
      tok.className = 'rl-mini-chip';
      tok.style.background = chipColorFor(amt);
      tok.textContent = fmtChipShort(amt);
      chips.appendChild(tok);
    } else if(isNum && previewSet.has(num)) {
      const ghost = document.createElement('span');
      ghost.className = 'rl-mini-chip ghost';
      ghost.style.background = chipColorFor(chipVal);
      ghost.textContent = fmtChipShort(chipVal);
      chips.appendChild(ghost);
    }
  });
}

// ---------- "Full Complete" number picker ----------
function buildFullGrid() {
  const host = document.getElementById('rl-fullGrid');
  if(!host) return;
  host.innerHTML = '';
  const zero = document.createElement('div');
  zero.className = 'rl-full-cell rl-full-zero';
  zero.dataset.num = '0';
  zero.style.gridColumn = '1';
  zero.style.gridRow = '1 / span 3';
  zero.innerHTML = '<span class="rl-full-num">0</span><div class="rl-full-chips"></div>';
  host.appendChild(zero);
  // Roulette layout: 12 columns x 3 rows (top 3,6,9...; middle 2,5,8...; bottom 1,4,7...)
  for(let col = 0; col < 12; col++) {
    const top = col * 3 + 3;
    const mid = col * 3 + 2;
    const bot = col * 3 + 1;
    const ordered = [ [top, 1], [mid, 2], [bot, 3] ];
    for(const pair of ordered) {
      const num = pair[0], row = pair[1];
      const d = document.createElement('div');
      d.className = 'rl-full-cell ' + (RED_NUMBERS.has(num) ? 'is-red' : 'is-black');
      d.dataset.num = String(num);
      d.style.gridColumn = String(col + 2);
      d.style.gridRow = String(row);
      d.innerHTML = '<span class="rl-full-num">' + num + '</span><div class="rl-full-chips"></div>';
      host.appendChild(d);
    }
  }
  host.addEventListener('mouseover', e => {
    const c = e.target.closest('.rl-full-cell');
    if(!c || !host.contains(c)) return;
    const n = parseInt(c.dataset.num, 10);
    if(!isNaN(n)) showBlockPreview(n);
  });
  host.addEventListener('mouseleave', clearBlockPreview);
  host.addEventListener('click', e => {
    const c = e.target.closest('.rl-full-cell');
    if(!c) return;
    const n = parseInt(c.dataset.num, 10);
    if(!isNaN(n)) placeBlock(n);
  });
}

function renderFullGridChips() {
  const host = document.getElementById('rl-fullGrid');
  if(!host) return;
  host.querySelectorAll('.rl-full-cell').forEach(c => {
    const n = parseInt(c.dataset.num, 10);
    const box = c.querySelector('.rl-full-chips');
    if(box) box.innerHTML = '';
    const amt = activeBets['number_' + n];
    if(amt && box) {
      const dot = document.createElement('span');
      dot.className = 'rl-full-chip';
      dot.style.background = chipColorFor(amt);
      box.appendChild(dot);
    }
  });
}

function showBlockPreview(n) {
  hoveredNum = n;
  hoveredBlock = blockNumbers(n);
  const host = document.getElementById('rl-fullGrid');
  if(host) host.querySelectorAll('.rl-full-cell.hover').forEach(c => c.classList.remove('hover'));
  const cell = host && host.querySelector('.rl-full-cell[data-num="' + n + '"]');
  if(cell) cell.classList.add('hover');
  const meta = document.getElementById('rl-numbersPreviewMeta');
  if(meta) {
    meta.textContent = n === 0
      ? '0 · одна ставка'
      : n + ' → ' + hoveredBlock.slice().sort((a,b)=>a-b).join(', ');
  }
  renderMiniBoard(miniBoards['rl-numbersPreview'], activeBets, {preview: hoveredBlock, chip: selectedChip});
}

function clearBlockPreview() {
  hoveredBlock = null;
  hoveredNum = null;
  const host = document.getElementById('rl-fullGrid');
  if(host) host.querySelectorAll('.rl-full-cell.hover').forEach(c => c.classList.remove('hover'));
  const meta = document.getElementById('rl-numbersPreviewMeta');
  if(meta) meta.textContent = 'Наведите на число';
  renderMiniBoard(miniBoards['rl-numbersPreview'], activeBets, {});
}

// All spots a block placement affects: every number in the 3x3 block plus the
// between-number splits and 4-number corners whose numbers are entirely inside the block.
function blockBetKeys(n) {
  const nums = blockNumbers(n);
  if(nums.length <= 1) return nums.map(num => 'number_' + num);
  const set = new Set(nums);
  const keys = nums.map(num => 'number_' + num);
  const host = document.getElementById('rl-betJunctions');
  if(host) {
    host.querySelectorAll('.junction').forEach(el => {
      const key = el.dataset.key;
      const type = el.dataset.type;
      const arr = (el.dataset.nums || '').split(',').map(Number).filter(x => !Number.isNaN(x));
      if(!key || !arr.length) return;
      if(type === 'split' && arr.length === 2 && arr.every(x => set.has(x))) keys.push(key);
      else if(type === 'corner' && arr.length === 4 && arr.every(x => set.has(x))) keys.push(key);
    });
  }
  return keys;
}

function placeBlock(n) {
  if(spinning) return;
  if(!selectedChip) { showToast('Выберите фишку'); return; }
  const nums = blockNumbers(n);
  const keys = blockBetKeys(n);
  const cost = selectedChip * keys.length;
  if(cost > balance) { showToast('Недостаточно средств: нужно ' + fmtMoney(cost)); return; }
  for(const key of keys) {
    if((activeBets[key] || 0) + selectedChip > MAX_SPOT_BET) {
      showToast('Максимальная ставка на число: ' + window.RC_FMT(MAX_SPOT_BET));
      return;
    }
  }
  const group = {};
  for(const key of keys) {
    balance -= selectedChip;
    activeBets[key] = (activeBets[key] || 0) + selectedChip;
    group[key] = selectedChip;
    renderChipsOnCell(key);
  }
  pushUndo(group);
  syncPending();
  updateUI();
  refreshOpenPreviews();
  playChipSound(selectedChip >= 5000);
  showToast(fmtChipShort(selectedChip) + ' × ' + numbersLabel(nums.length));
  if(hoveredNum !== null) showBlockPreview(hoveredNum);
}

// ---------- undo ----------
function pushUndo(group) {
  if(!group || !Object.keys(group).length) return;
  undoStack.push(group);
  if(undoStack.length > 60) undoStack.shift();
  const btn = document.getElementById('rl-clearBtn');
  if(btn) btn.disabled = false;
}
function undoLastBet() {
  if(spinning) return;
  const group = undoStack.pop();
  if(!group) { showToast('Нечего отменять'); return; }
  let refunded = 0;
  for(const key of Object.keys(group)) {
    const amt = Math.min(group[key], activeBets[key] || 0);
    if(!amt) continue;
    activeBets[key] -= amt;
    if(activeBets[key] <= 0) delete activeBets[key];
    balance += amt;
    refunded += amt;
  }
  // Repaint the complete chip layer after undo: this removes stale junction
  // highlights/ghosts instead of leaving fragments from the removed chip.
  clearChipVisuals(true);
  Object.keys(activeBets).forEach(function (key) { renderChipsOnCell(key); });
  hoveredBlock = null;
  hoveredNum = null;
  syncPending();
  updateUI();
  refreshOpenPreviews();
  showToast(refunded ? 'Ставка отменена: ' + fmtMoney(refunded) : 'Нечего отменять');
}

// ---------- configuration modal ----------
function persistConfigs() {
  try { localStorage.setItem(CONFIG_KEY, JSON.stringify(savedConfigs)); } catch (e) {}
}
function paintConfigChips() {
  const host = document.getElementById('rl-configChips');
  if(!host) return;
  host.innerHTML = '';
  for(const n of [100,250,500,1000,2000,5000,10000]) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'rl-cfg-chip' + (n === selectedChip ? ' selected' : '');
    b.dataset.val = String(n);
    b.style.background = 'radial-gradient(circle at 35% 30%, ' + chipColorFor(n) + ', rgba(0,0,0,.72))';
    b.innerHTML = '<span>' + fmtChipShort(n) + '</span>';
    b.onclick = () => selectChip(n);
    host.appendChild(b);
  }
}
function renderSavedBetLine() {
  // The saved-count status is deliberately kept inside the configurations
  // dialog; no extra line is shown between the roulette controls and wheel.
  const el = document.getElementById('rl-savedBetLine');
  if (!el) return;
  el.textContent = '';
  el.hidden = true;
}
function setConfigPreview(i) {
  if(!savedConfigs[i]) return;
  activeConfigIndex = i;
  document.querySelectorAll('#rl-configList .rl-cfg-card').forEach((c, idx) => {
    c.classList.toggle('active', idx === i);
  });
  const cfg = savedConfigs[i];
  renderMiniBoard(miniBoards['rl-configPreview'], cfg.bets, {});
  const meta = document.getElementById('rl-configPreviewMeta');
  if(meta) {
    meta.innerHTML = 'Конфигурация ' + (i + 1) + ' · ' +
      numbersLabel(coveredNumbers(cfg.bets).length) + ' · ' + fmtMoney(savedTotal(cfg.bets));
  }
}
function renderConfigs() {
  const list = document.getElementById('rl-configList');
  if(!list) return;
  list.innerHTML = '';
  const count = document.getElementById('rl-configCount');
  if(count) count.textContent = savedConfigs.length + ' / ' + MAX_CONFIGS;
  const saveBtn = document.getElementById('rl-configSaveBtn');
  if(saveBtn) {
    const full = savedConfigs.length >= MAX_CONFIGS;
    saveBtn.disabled = full;
    saveBtn.textContent = full ? 'Максимум 3 конфигурации' : 'Сохранить текущую ставку';
  }

  if(!savedConfigs.length) {
    const empty = document.createElement('div');
    empty.className = 'rl-cfg-empty';
    empty.innerHTML = 'Пока нет сохранённых конфигураций.<br>Сделайте ставку и нажмите «Сохранить текущую ставку».';
    list.appendChild(empty);
    activeConfigIndex = -1;
    renderMiniBoard(miniBoards['rl-configPreview'], {}, {});
    const meta = document.getElementById('rl-configPreviewMeta');
    if(meta) meta.textContent = 'Нет конфигураций';
    return;
  }

  savedConfigs.forEach((cfg, i) => {
    const total = savedTotal(cfg.bets);
    const nums = coveredNumbers(cfg.bets);
    const card = document.createElement('div');
    card.className = 'rl-cfg-card' + (i === activeConfigIndex ? ' active' : '');
    card.tabIndex = 0;
    card.dataset.index = String(i);
    card.innerHTML =
      '<div class="rl-cfg-card-head">' +
        '<div>' +
          '<div class="rl-cfg-card-name">Конфигурация ' + (i + 1) + '</div>' +
          '<div class="rl-cfg-card-meta">' + numbersLabel(nums.length) + ' · ' + fmtMoney(total) + '</div>' +
        '</div>' +
        '<div class="rl-cfg-card-time">' + formatConfigDate(cfg.ts) + '</div>' +
      '</div>' +
      '<div class="rl-cfg-card-actions">' +
        '<button class="rl-cfg-load" type="button">Загрузить</button>' +
        '<button class="rl-cfg-del" type="button" title="Удалить">✕</button>' +
      '</div>';
    card.addEventListener('mouseenter', () => setConfigPreview(i));
    card.addEventListener('focusin', () => setConfigPreview(i));
    card.addEventListener('click', e => {
      if(e.target.closest('.rl-cfg-del')) { e.stopPropagation(); deleteConfig(i); return; }
      if(e.target.closest('.rl-cfg-load')) { e.stopPropagation(); loadConfig(i); return; }
      setConfigPreview(i);
      if(window.innerWidth <= 760) {
        const panel = document.querySelector('#rl-cfg-page-saved .rl-cfg-board-panel');
        if(panel && panel.scrollIntoView) panel.scrollIntoView({behavior:'smooth', block:'start'});
      }
    });
    list.appendChild(card);
  });

  if(activeConfigIndex < 0 || !savedConfigs[activeConfigIndex]) activeConfigIndex = 0;
  setConfigPreview(activeConfigIndex);
}
function saveCurrentConfig() {
  const total = savedTotal(activeBets);
  if(!total) { showToast('Сначала сделайте ставку'); return; }
  if(savedConfigs.length >= MAX_CONFIGS) {
    showToast('Максимум 3 конфигурации. Удалите одну.');
    return;
  }
  savedConfigs.unshift({ bets: {...activeBets}, ts: Date.now() });
  savedBet = savedConfigs[0];
  persistConfigs();
  activeConfigIndex = 0;
  renderConfigs();
  renderSavedBetLine();
  showToast('Конфигурация сохранена');
  playChipSelectSound(100);
}
function loadConfig(i) {
  if(spinning) return;
  const cfg = savedConfigs[i];
  if(!cfg || !cfg.bets) { showToast('Конфигурация не найдена'); return; }
  const total = savedTotal(cfg.bets);
  if(!total) { showToast('Конфигурация пуста'); return; }
  // Loading replaces the current bets, so their stake is refunded first.
  if(total > balance + savedTotal(activeBets)) { showToast('Недостаточно средств для конфигурации'); return; }
  clearBets();
  activeBets = {...cfg.bets};
  balance -= total;
  undoStack = [];
  pushUndo({ ...cfg.bets });
  syncPending();
  Object.keys(activeBets).forEach(renderChipsOnCell);
  updateUI();
  closeConfigs();
  showToast('Конфигурация загружена');
  playChipSound(false);
}
function deleteConfig(i) {
  if(!savedConfigs[i]) return;
  RC.confirmBox('Удалить конфигурацию ' + (i + 1) + '?').then(ok => {
    if(!ok) return;
    savedConfigs.splice(i, 1);
    savedBet = savedConfigs[0] || null;
    persistConfigs();
    if(activeConfigIndex >= savedConfigs.length) activeConfigIndex = savedConfigs.length - 1;
    renderConfigs();
    renderSavedBetLine();
    showToast('Конфигурация удалена');
  });
}
function openConfigs(tab) {
  const overlay = document.getElementById('rl-configOverlay');
  if(!overlay) return;
  overlay.classList.add('open');
  document.body.classList.add('rl-cfg-open');
  showConfigTab(tab || 'saved');
  renderConfigs();
  paintConfigChips();
  renderFullGridChips();
  renderMiniBoard(miniBoards['rl-numbersPreview'], activeBets,
    hoveredBlock ? {preview:hoveredBlock, chip:selectedChip} : {});
}
function closeConfigs() {
  const overlay = document.getElementById('rl-configOverlay');
  if(overlay) overlay.classList.remove('open');
  document.body.classList.remove('rl-cfg-open');
  clearBlockPreview();
}
function closeConfigsOnBg(e) {
  if(e.target === document.getElementById('rl-configOverlay')) closeConfigs();
}
function showConfigTab(name, btn) {
  const overlay = document.getElementById('rl-configOverlay');
  if(overlay) {
    overlay.querySelectorAll('.rl-cfg-tab').forEach(b => b.classList.toggle('active', b.dataset.tab === name));
    overlay.querySelectorAll('.rl-cfg-page').forEach(p => p.classList.toggle('active', p.id === 'rl-cfg-page-' + name));
  }
  if(name === 'saved') renderConfigs();
  if(name === 'numbers') {
    paintConfigChips();
    renderFullGridChips();
    renderMiniBoard(miniBoards['rl-numbersPreview'], activeBets,
      hoveredBlock ? {preview:hoveredBlock, chip:selectedChip} : {});
  }
}
function refreshOpenPreviews() {
  const overlay = document.getElementById('rl-configOverlay');
  if(!overlay || !overlay.classList.contains('open')) return;
  renderMiniBoard(miniBoards['rl-numbersPreview'], activeBets,
    hoveredBlock ? {preview:hoveredBlock, chip:selectedChip} : {});
  if(activeConfigIndex >= 0 && savedConfigs[activeConfigIndex]) {
    renderMiniBoard(miniBoards['rl-configPreview'], savedConfigs[activeConfigIndex].bets, {});
  }
  paintConfigChips();
  renderFullGridChips();
}

// Backwards-compatible wrappers used by older callers.
function saveBetLayout() { saveCurrentConfig(); }
function loadBetLayout() {
  if(savedConfigs.length) loadConfig(0);
  else showToast('Схема не сохранена');
}

// ==================== INIT ====================
buildWheelSVG();
paintSpinMode();
buildNumbersGrid();
buildJunctions();
wireOutsideHover();
miniBoards['rl-configPreview'] = document.getElementById('rl-configPreview');
miniBoards['rl-numbersPreview'] = document.getElementById('rl-numbersPreview');
buildMiniBoard(miniBoards['rl-configPreview']);
buildMiniBoard(miniBoards['rl-numbersPreview']);
buildFullGrid();
paintConfigChips();
renderConfigs();
renderSavedBetLine();
const idleResultMessage = document.getElementById('rl-result-msg');
if (idleResultMessage && !spinning) idleResultMessage.textContent = '';
if(savedConfigs.length) persistConfigs();
window.addEventListener('resize', positionJunctions);
if(window.ResizeObserver) { try { new ResizeObserver(positionJunctions).observe(document.getElementById('rl-casinoTable')); } catch(e) {} }
document.addEventListener('keydown', function(e) {
  if(e.key === 'Escape') {
    const overlay = document.getElementById('rl-configOverlay');
    if(overlay && overlay.classList.contains('open')) closeConfigs();
  }
});
selectChip(100);
updateUI();

if(rStats.numHistory && rStats.numHistory.length>0){
  rStats.numHistory.slice(-30).forEach(n=>historyNumbers.push({num:n,color:getColor(n)}));
  renderHistoryStrip();
}

window.addEventListener('rc:reset', function(){ try { rStats = {rounds:[],numHistory:[]}; txHistory = []; historyNumbers = []; renderHistoryStrip(); } catch (e) {} });
window.RCG = window.RCG || {};
window.RCG['roulette'] = { getColor, getAudioCtx, makeNoiseBuf, playNode, playChipSound, playChipSelectSound, playWheelSpinSound, playWinSound, playLossSound, playClearBetsSound, startMusic, stopMusic, toggleSfx, toggleMusic, selectChip, setSpinMode, toggleSpinMode, paintSpinMode, buildWheelSVG, buildNumbersGrid, placeBetOnCell, renderChipsOnCell, clearBets, rebet, onRepeatClick, doubleBet, checkWin, getMultiplier, spin, sleep, openBalanceModal, closeBalanceModal, closeBMOnBg, renderBM, recordTx, saveBalance, saveStats, fmtMoney, updateUI, showTab,
  buildJunctions, positionJunctions, saveBetLayout, loadBetLayout, renderSavedBetLine, describeKey,
  openConfigs, closeConfigs, closeConfigsOnBg, showConfigTab, saveCurrentConfig, loadConfig, deleteConfig,
  undoLastBet, placeBlock, blockNumbers, coveredNumbers, betCoversNumber, buildMiniBoard, renderMiniBoard,
  renderConfigs, paintConfigChips, refreshOpenPreviews, setConfigPreview,
  getBets: function () { return {...activeBets}; },
  getSavedBet: function () { return savedBet; },
  getSavedConfigs: function () { return savedConfigs.map(c => ({ bets: {...c.bets}, ts: c.ts })); },
  getBalance: function () { return balance; }, addHistoryBall, renderHistoryStrip, resetStats, showToast };
window.RCG['roulette'].__bal = function () { return balance; };
window.RCG['roulette'].__bal_set = function (v) { balance = v; };
window.RCG['roulette'].destroy = function () {
  try {
    const overlay = document.getElementById('rl-configOverlay');
    if(overlay) overlay.classList.remove('open');
    document.body.classList.remove('rl-cfg-open');
  } catch (e) {}
  try { if (window.RCSfx) RCSfx.stopFile(); } catch (e) {}
  try { if (typeof stopMusic === 'function') stopMusic(); } catch (e) {}
  try { if (musicEnabled) { musicEnabled = false; RC.paintAudioBtn(document.getElementById('rl-music-btn'), false, 'music'); } } catch (e) {}

  if (typeof spinTickTimer !== 'undefined' && spinTickTimer) { clearTimeout(spinTickTimer); spinTickTimer = null; }
  // A settled round may leave transient result/hover highlights on junction cells.
  // Clear only those marks on exit; unplayed bets remain intact.
  if (!spinning) {
    try {
      ROOT.querySelectorAll('.winning-cell,.losing-cell,.hover-adjacent').forEach(el => el.classList.remove('winning-cell','losing-cell','hover-adjacent'));
      // A settled round has no live bets; clear every residual marker as well.
      if (Object.keys(activeBets).length === 0) clearChipVisuals(true);
    } catch (e) {}
  }
};
})();
