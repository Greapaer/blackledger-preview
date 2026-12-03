(function () {
var ROOT = document.getElementById('screen-baccarat');

// ==================== CONSTANTS ====================
const SUITS = ['♠','♥','♦','♣'];
const RANKS = ['A','2','3','4','5','6','7','8','9','10','J','Q','K'];
const RED_SUITS = new Set(['♥','♦']);
const BAL_KEY   = 'casinoBalance';
const STATS_KEY = 'baccarat_stats_v1';
const TX_KEY    = 'baccaratTxHistory';
const DECK_COUNT = 8;

// ==================== STATE ====================
let balance = RC.getBalance();
window.addEventListener('rc:balance', function (e) {
  balance = e.detail;
  try { updateUI(); } catch (err) {}
});
let selectedZone = null;
let selectedBonusZone = null;
let lastBets = null;
let gameInProgress = false;
let gameSpeed = 'slow';

let bets = { player: 0, banker: 0, tie: 0 };
let bonusBets = { 'panda': 0, 'dragon-p': 0, 'dragon-b': 0, 'either-pair': 0, 'perfect-pair': 0 };
let lastBonusBets = null;

let stats = loadStats();
let txHistory = (()=>{ try{ return JSON.parse(localStorage.getItem(TX_KEY)||'[]'); }catch(e){ return []; } })();

// ==================== HELPERS ====================
function cardValue(rank){ if(rank==='A') return 1; if(['10','J','Q','K'].includes(rank)) return 0; return parseInt(rank); }
function handTotal(hand){ return hand.reduce((s,c)=>s+cardValue(c.rank),0)%10; }

function newDeck(){
  const deck=[];
  // Baccarat uses an eight-deck shoe so same-rank, same-suit pairs are possible.
  for(let shoe=0;shoe<DECK_COUNT;shoe++)
    for(const s of SUITS) for(const r of RANKS) deck.push({rank:r,suit:s,deckId:shoe});
  for(let i=deck.length-1;i>0;i--){ const j=Math.floor(Math.random()*(i+1)); [deck[i],deck[j]]=[deck[j],deck[i]]; }
  return deck;
}

function renderCard(card, container, delayMs=0){
  const isRed=RED_SUITS.has(card.suit);
  const div=document.createElement('div'); div.className='playing-card baccarat-deal-card';
  const dur='1s';
  div.style.setProperty('--deal-duration',dur);
  if(delayMs) div.style.animationDelay=(delayMs/1000)+'s';
  div.innerHTML=`<div class="card-corner-top ${isRed?'card-red':'card-black'}">${card.rank}<br>${card.suit}</div><div class="card-suit-center ${isRed?'card-red':'card-black'}">${card.suit}</div><div class="card-corner-bottom ${isRed?'card-red':'card-black'}">${card.rank}<br>${card.suit}</div>`;
  container.appendChild(div);
  // Baccarat cards are always face-up; no RC_CARDFLIP face-down that hides them.
}

function fmtMoney(n){ return window.RC_FMT(n); }
function sleep(ms){ return new Promise(r=>setTimeout(r,ms)); }
function t(ms){ return ms * 5; }

// ==================== SPEED ====================
function setSpeed(){ gameSpeed = 'slow'; }

// ==================== BALANCE MODAL ====================
function openBalanceModal(){ renderBalanceModal(); document.getElementById('bk-balanceModalOverlay').classList.add('open'); }
function closeBalanceModal(){ document.getElementById('bk-balanceModalOverlay').classList.remove('open'); }
function closeBalanceModalOnBg(e){ if(e.target===document.getElementById('bk-balanceModalOverlay')) closeBalanceModal(); }

function renderBalanceModal(){
  document.getElementById('bk-bmAmount').innerHTML=fmtMoney(balance);
  const list=document.getElementById('bk-bmTxList');
  if(!txHistory.length){ list.innerHTML='<div class="bm-empty">Нет операций</div>'; return; }
  list.innerHTML='';
  txHistory.forEach(tx=>{
    const row=document.createElement('div'); row.className='tx-row';
    const credit=tx.amount>0;
    const d=new Date(tx.ts);
    const timeStr=d.toLocaleDateString(window.RC_LOCALE(),{day:'2-digit',month:'2-digit'})+' '+d.toLocaleTimeString(window.RC_LOCALE(),{hour:'2-digit',minute:'2-digit'});
    row.innerHTML=`<div><div class="tx-info-desc">${tx.desc}</div><div class="tx-info-time">${timeStr}</div></div><div class="tx-amount ${credit?'credit':'debit'}">${credit?'+':''}${fmtMoney(tx.amount)}</div>`;
    list.appendChild(row);
  });
}

function recordTx(desc,amount){ RC.markDirty(); txHistory.unshift({desc,amount,ts:Date.now()}); if(txHistory.length>150) txHistory=txHistory.slice(0,150); RCWallet.rawSet(TX_KEY,JSON.stringify(txHistory)); }
function saveBalance() { RC.setBalance(balance); }

function openBonusModal(){ document.getElementById('bk-bonusModalOverlay').classList.add('open'); }
function closeBonusModal(){ document.getElementById('bk-bonusModalOverlay').classList.remove('open'); }
function closeBonusModalOnBg(e){ if(e.target===document.getElementById('bk-bonusModalOverlay')) closeBonusModal(); }

function showTab(name,btn){
  ROOT.querySelectorAll('.section').forEach(s=>s.classList.remove('active'));
  ROOT.querySelectorAll('.tab-btn').forEach(b=>b.classList.remove('active'));
  document.getElementById('bk-tab-'+name).classList.add('active');
  if(btn) btn.classList.add('active');
  if(name==='stats') renderStats();
}

// ==================== BETTING ====================
function selectZone(zone){
  if(gameInProgress) return;
  selectedZone=zone; selectedBonusZone=null;
  ROOT.querySelectorAll('.bet-zone,.tie-zone').forEach(z=>z.classList.remove('selected'));
  ROOT.querySelectorAll('.bonus-zone').forEach(z=>z.classList.remove('selected'));
  document.getElementById('bk-zone-'+zone).classList.add('selected');
  playZoneSelectSound();
  // After choosing Игрок/Банкир/Ничья, place the entered amount and show it
  // on the zone instead of only highlighting. Avoid double-placing in deal().
  if(getInputBet()>0) placeBet();
}

function selectBonusZone(zone){
  if(gameInProgress) return;
  selectedBonusZone=zone; selectedZone=null;
  ROOT.querySelectorAll('.bonus-zone').forEach(z=>z.classList.remove('selected'));
  ROOT.querySelectorAll('.bet-zone,.tie-zone').forEach(z=>z.classList.remove('selected'));
  document.getElementById('bk-bzone-'+zone).classList.add('selected');
  playZoneSelectSound();
  document.getElementById('bk-betInput').focus();
}

function getInputBet(){ const val=parseInt(document.getElementById('bk-betInput').value); return isNaN(val)||val<=0?0:val; }
function setQuickBet(val){ document.getElementById('bk-betInput').value=val; playChipSelectSound(); }
function setBetMax(){ document.getElementById('bk-betInput').value=Math.min(balance,50000); playChipSelectSound(); }

const MAX_ZONE_BET=50000, MAX_BONUS_BET=10000;
// Returns how much of amt still fits under the per-zone limit (0 = none).
function capBet(cur,amt,max){
  const room=max-cur;
  if(room<=0||amt>room) showToast('Максимальная ставка: '+window.RC_FMT(max));
  return Math.max(0,Math.min(amt,room));
}

function placeBet(){
  if(gameInProgress) return;
  let betAmt=getInputBet();
  if(!betAmt){ showToast('Введите сумму ставки'); return; }
  if(selectedBonusZone){
    if(betAmt>balance){ showToast('Недостаточно средств'); return; }
    betAmt=capBet(bonusBets[selectedBonusZone],betAmt,MAX_BONUS_BET); if(!betAmt) return;
    bonusBets[selectedBonusZone]+=betAmt; balance-=betAmt;
    document.getElementById('bk-bbet-'+selectedBonusZone).innerHTML=fmtMoney(bonusBets[selectedBonusZone]);
    updateUI(); playChipSound(betAmt>=5000); return;
  }
  if(!selectedZone){ showToast('Выберите зону ставки'); return; }
  if(betAmt>balance){ showToast('Недостаточно средств'); return; }
  betAmt=capBet(bets[selectedZone],betAmt,MAX_ZONE_BET); if(!betAmt) return;
  bets[selectedZone]+=betAmt; balance-=betAmt;
  document.getElementById('bk-bet-'+selectedZone).innerHTML=fmtMoney(bets[selectedZone]);
  updateUI(); playChipSound(betAmt>=5000);
}

function clearBet(){
  if(gameInProgress) return;
  const total=Object.values(bets).reduce((a,b)=>a+b,0)+Object.values(bonusBets).reduce((a,b)=>a+b,0);
  const hasBets=total>0;
  balance+=total;
  bets={player:0,banker:0,tie:0};
  bonusBets={'panda':0,'dragon-p':0,'dragon-b':0,'either-pair':0,'perfect-pair':0};
  selectedZone=null; selectedBonusZone=null;
  ROOT.querySelectorAll('.bet-zone,.tie-zone').forEach(z=>z.classList.remove('selected'));
  ROOT.querySelectorAll('.bonus-zone').forEach(z=>z.classList.remove('selected'));
  for(const z of ['player','banker','tie']) document.getElementById('bk-bet-'+z).textContent='—';
  for(const z of Object.keys(bonusBets)) document.getElementById('bk-bbet-'+z).textContent='—';
  updateUI();
  if(hasBets) playClearBetsSound();
}

function rebet(){
  if(!lastBets||gameInProgress) return;
  const totalMain=Object.values(lastBets).reduce((a,b)=>a+b,0);
  const totalBonus=lastBonusBets?Object.values(lastBonusBets).reduce((a,b)=>a+b,0):0;
  const currentStake=Object.values(bets).reduce((a,b)=>a+b,0)+Object.values(bonusBets).reduce((a,b)=>a+b,0);
  if(totalMain+totalBonus>balance+currentStake){ showToast('Недостаточно средств'); return; }
  clearBet();
  bets={...lastBets};
  if(lastBonusBets) bonusBets={...lastBonusBets};
  balance-=(totalMain+totalBonus);
  for(const z of ['player','banker','tie']) document.getElementById('bk-bet-'+z).innerHTML=bets[z]>0?fmtMoney(bets[z]):'—';
  for(const z of Object.keys(bonusBets)) document.getElementById('bk-bbet-'+z).innerHTML=bonusBets[z]>0?fmtMoney(bonusBets[z]):'—';
  updateUI(); playChipSound(false);
}

function syncPending(){
  RCWallet.setPending('baccarat', Object.values(bets).reduce((a,b)=>a+b,0)+Object.values(bonusBets).reduce((a,b)=>a+b,0), gameInProgress, balance);
}

function updateUI(){
  syncPending();
  document.getElementById('bk-balance').innerHTML=fmtMoney(balance);
  document.getElementById('bk-topbar-balance').innerHTML=fmtMoney(balance);
  const clearBtn=document.getElementById('bk-clear-table-btn');
  if(clearBtn){ clearBtn.disabled=gameInProgress; clearBtn.classList.toggle('is-disabled',gameInProgress); }
  saveBalance();
}

// ==================== DEAL ====================
async function deal(){ if (!RC.inPlay()) { return; }
  const mainTotal=Object.values(bets).reduce((a,b)=>a+b,0);
  const bonusTotal=Object.values(bonusBets).reduce((a,b)=>a+b,0);

  if(mainTotal===0&&bonusTotal===0){
    let betAmt=getInputBet();
    if(betAmt>0&&selectedZone){
      if(betAmt>balance){ showToast('Недостаточно средств'); return; }
      betAmt=capBet(0,betAmt,MAX_ZONE_BET);
      bets[selectedZone]=betAmt; balance-=betAmt;
      document.getElementById('bk-bet-'+selectedZone).innerHTML=fmtMoney(bets[selectedZone]);
      updateUI();
    } else if(betAmt>0&&selectedBonusZone){
      if(betAmt>balance){ showToast('Недостаточно средств'); return; }
      betAmt=capBet(0,betAmt,MAX_BONUS_BET);
      bonusBets[selectedBonusZone]=betAmt; balance-=betAmt;
      document.getElementById('bk-bbet-'+selectedBonusZone).innerHTML=fmtMoney(bonusBets[selectedBonusZone]);
      updateUI();
    } else { showToast('Введите ставку и выберите зону'); return; }
  }

  const totalBet=Object.values(bets).reduce((a,b)=>a+b,0)+Object.values(bonusBets).reduce((a,b)=>a+b,0);
  if(totalBet===0){ showToast('Сделайте ставку'); return; }
  if(gameInProgress) return;

  gameInProgress=true;
  syncPending();   // cards are about to be shown: no refund on reload from here
  document.getElementById('bk-deal-btn').disabled=true;
  document.getElementById('bk-rebet-btn').disabled=true;

  const betZone=bets.player>0?'Игрок':bets.banker>0?'Банкир':bets.tie>0?'Ничья':'Бонус';
  if(Object.values(bets).reduce((a,b)=>a+b,0)>0) recordTx(`Баккара — ставка на ${betZone}`,-Object.values(bets).reduce((a,b)=>a+b,0));
  if(bonusTotal>0) recordTx('Баккара — бонусные ставки',-bonusTotal);

  document.getElementById('bk-player-cards').innerHTML='';
  document.getElementById('bk-banker-cards').innerHTML='';
  document.getElementById('bk-player-score').textContent='';
  document.getElementById('bk-banker-score').textContent='';
  document.getElementById('bk-result-msg').innerHTML='<span class="result-text" style="color:rgba(201,168,76,0.3); font-style:italic;">Раздача...</span>';
  const playerDecisionEl=document.getElementById('bk-player-decision');
  const bankerDecisionEl=document.getElementById('bk-banker-decision');
  if(playerDecisionEl) playerDecisionEl.textContent='';
  if(bankerDecisionEl) bankerDecisionEl.textContent='';

  const deck=newDeck(); let di=0;
  const draw=()=>deck[di++];

  const playerHand=[draw(),draw()];
  const bankerHand=[draw(),draw()];

  const pContainer=document.getElementById('bk-player-cards');
  const bContainer=document.getElementById('bk-banker-cards');

  // Deal initial 4 cards with sounds
  playDealSound('player', 0);
  renderCard(playerHand[0],pContainer);
  document.getElementById('bk-player-score').textContent=handTotal([playerHand[0]]);
  await sleep(t(200));
  playDealSound('banker', 0);
  renderCard(bankerHand[0],bContainer);
  document.getElementById('bk-banker-score').textContent=handTotal([bankerHand[0]]);
  await sleep(t(200));
  playDealSound('player', 1);
  renderCard(playerHand[1],pContainer);
  document.getElementById('bk-player-score').textContent=handTotal(playerHand);
  await sleep(t(200));
  playDealSound('banker', 1);
  renderCard(bankerHand[1],bContainer);
  document.getElementById('bk-banker-score').textContent=handTotal(bankerHand);
  await sleep(t(350));

  let pTotal=handTotal(playerHand);
  let bTotal=handTotal(bankerHand);
  document.getElementById('bk-player-score').textContent=pTotal;
  document.getElementById('bk-banker-score').textContent=bTotal;
  await sleep(t(200));

  const natural=pTotal>=8||bTotal>=8;
  if(natural) playNaturalSound();

  let playerThird=null, bankerThird=null;

  if(natural){
    if(playerDecisionEl) playerDecisionEl.textContent='Игрок: добор не нужен — одна из рук уже набрала 8 или 9 очков.';
    if(bankerDecisionEl) bankerDecisionEl.textContent='Банкир: добор не нужен — при натуральных 8 или 9 раздача сразу завершается.';
  } else {
    const playerStartTotal=pTotal;
    if(pTotal<=5){
      if(playerDecisionEl) playerDecisionEl.textContent='Игрок добирает карту: сумма первых двух карт — '+playerStartTotal+' (0–5 очков).';
      playerThird=draw(); playerHand.push(playerThird);
      playDealSound('player', 2);
      renderCard(playerThird,pContainer);
      pTotal=handTotal(playerHand);
      document.getElementById('bk-player-score').textContent=pTotal;
      await sleep(t(350));
      await sleep(t(150));
    } else {
      if(playerDecisionEl) playerDecisionEl.textContent='Игрок остаётся: сумма первых двух карт — '+playerStartTotal+' (6–7 очков).';
    }

    let bankerDraws=false;
    let bankerReason='';
    if(playerThird===null){
      bankerDraws=bTotal<=5;
      bankerReason=bankerDraws
        ? 'сумма Банкира '+bTotal+' — правило требует добор при 0–5 очках.'
        : 'сумма Банкира '+bTotal+' — при 6–7 очках Банкир остаётся.';
    } else {
      const p3=cardValue(playerThird.rank);
      if(bTotal<=2){
        bankerDraws=true;
        bankerReason='при сумме '+bTotal+' Банкир всегда добирает, независимо от третьей карты Игрока.';
      } else if(bTotal===3){
        bankerDraws=p3!==8;
        bankerReason=bankerDraws
          ? 'при сумме 3 Банкир добирает, кроме случая, когда третья карта Игрока — 8.'
          : 'при сумме 3 третья карта Игрока — 8, поэтому Банкир остаётся.';
      } else if(bTotal===4){
        bankerDraws=p3>=2&&p3<=7;
        bankerReason='при сумме 4 добор нужен, только если третья карта Игрока — от 2 до 7.';
      } else if(bTotal===5){
        bankerDraws=p3>=4&&p3<=7;
        bankerReason='при сумме 5 добор нужен, только если третья карта Игрока — от 4 до 7.';
      } else if(bTotal===6){
        bankerDraws=p3===6||p3===7;
        bankerReason='при сумме 6 добор нужен, только если третья карта Игрока — 6 или 7.';
      } else {
        bankerReason='при сумме 7 Банкир всегда остаётся.';
      }
      bankerReason+=' Карта Игрока: '+playerThird.rank+' ('+p3+').';
    }
    if(bankerDecisionEl) bankerDecisionEl.textContent=(bankerDraws?'Банкир добирает: ':'Банкир остаётся: ')+bankerReason;

    if(bankerDraws){
      bankerThird=draw(); bankerHand.push(bankerThird);
      playDealSound('banker', 2);
      renderCard(bankerThird,bContainer);
      bTotal=handTotal(bankerHand);
      document.getElementById('bk-banker-score').textContent=bTotal;
      await sleep(t(350));
      await sleep(t(150));
    }
  }

  let outcome;
  if(pTotal>bTotal) outcome='player';
  else if(bTotal>pTotal) outcome='banker';
  else outcome='tie';

  // ── MAIN BET PAYOUT ──
  let winAmount=0;
  if(outcome==='player'&&bets.player>0) winAmount+=bets.player*2;
  if(outcome==='banker'&&bets.banker>0) winAmount+=Math.floor(bets.banker*1.95);
  if(outcome==='tie'){
    if(bets.tie>0) winAmount+=bets.tie*9;
    if(bets.player>0) winAmount+=bets.player;
    if(bets.banker>0) winAmount+=bets.banker;
  }

  // ── BONUS BET PAYOUT ──
  let bonusWin=0;
  const bonusResults=[];

  if(bonusBets['panda']>0){
    if(outcome==='player'&&playerHand.length===3&&pTotal===8){
      bonusWin+=bonusBets['panda']*26;
      bonusResults.push('🐼 Panda 8: +'+fmtMoney(bonusBets['panda']*25));
    }
  }
  if(bonusBets['dragon-p']>0){
    let dbP=calcDragonBonus('player',outcome,pTotal,bTotal,playerHand,natural);
    if(dbP>0){ bonusWin+=bonusBets['dragon-p']*(dbP+1); bonusResults.push('🐉 Dragon Игрок: +'+fmtMoney(bonusBets['dragon-p']*dbP)); }
    else if(dbP===0){ bonusWin+=bonusBets['dragon-p']; bonusResults.push('🐉 Dragon Игрок: возврат'); }
  }
  if(bonusBets['dragon-b']>0){
    let dbB=calcDragonBonus('banker',outcome,bTotal,pTotal,bankerHand,natural);
    if(dbB>0){ bonusWin+=bonusBets['dragon-b']*(dbB+1); bonusResults.push('🐉 Dragon Банкир: +'+fmtMoney(bonusBets['dragon-b']*dbB)); }
    else if(dbB===0){ bonusWin+=bonusBets['dragon-b']; bonusResults.push('🐉 Dragon Банкир: возврат'); }
  }
  if(bonusBets['either-pair']>0){
    const pPair=playerHand[0].rank===playerHand[1].rank;
    const bPair=bankerHand[0].rank===bankerHand[1].rank;
    if(pPair||bPair){ bonusWin+=bonusBets['either-pair']*6; bonusResults.push('👑 Either Pair: +'+fmtMoney(bonusBets['either-pair']*5)); }
  }
  if(bonusBets['perfect-pair']>0){
    const pp=playerHand[0].rank===playerHand[1].rank;
    const pb=bankerHand[0].rank===bankerHand[1].rank;
    if(pp||pb){
      // a perfect pair in either hand counts, even when the other hand holds a plain pair
      const perfectSuit=(pp&&playerHand[0].suit===playerHand[1].suit)||(pb&&bankerHand[0].suit===bankerHand[1].suit);
      const mult=perfectSuit?26:9;
      bonusWin+=bonusBets['perfect-pair']*mult;
      bonusResults.push('🃏 Perfect Pair ('+(perfectSuit?'25:1':'8:1')+'): +'+fmtMoney(bonusBets['perfect-pair']*(mult-1)));
    }
  }

  balance+=winAmount+bonusWin;
  const mainPnl=winAmount-Object.values(bets).reduce((a,b)=>a+b,0);
  const totalPnl=mainPnl+bonusWin-Object.values(bonusBets).reduce((a,b)=>a+b,0);

  if(winAmount>0){ const outcomeLabel={player:'победа Игрока',banker:'победа Банкира',tie:'ничья'}[outcome]; recordTx(`Баккара — ${outcomeLabel}`,winAmount); }
  if(bonusWin>0) recordTx('Баккара — бонусные выплаты',bonusWin);

  // ── PLAY WIN/LOSS SOUND ──
  const anyWin = winAmount>0 || bonusWin>0;
  if(anyWin){
    const bigWin = totalPnl >= Object.values(bets).reduce((a,b)=>a+b,0)*3 || totalPnl >= 10000 || bonusWin > 5000;
    playWinSound(bigWin);
  } else {
    playLossSound();
  }

  const resultMap={
    player:{label:'Победа Игрока!',cls:'result-win'},
    banker:{label:'Победа Банкира!',cls:'result-loss'},
    tie:{label:'Ничья!',cls:'result-tie'},
  };
  const r=resultMap[outcome];
  const pnlStr=totalPnl>=0?`+${fmtMoney(totalPnl)}`:fmtMoney(totalPnl);
  const bonusLine=bonusResults.length?`<div style="font-size:0.8rem; color:#e8d08a; margin-top:6px;">${bonusResults.join(' &nbsp;|&nbsp; ')}</div>`:'';

  document.getElementById('bk-result-msg').innerHTML=`<div><div class="result-text ${r.cls}">${r.label}</div><div style="font-size:0.95rem; margin-top:5px; color:${totalPnl>=0?'#2ecc71':'#e74c3c'}">${pnlStr}</div>${bonusLine}</div>`;
  if(totalPnl!==0 && window.RCShowResult) window.RCShowResult('BACCARAT',totalPnl,r.label,totalPnl>0?'win':'loss');

  updateUI();
  lastBets={...bets};
  lastBonusBets={...bonusBets};
  recordGame(outcome,bets,totalPnl,pTotal,bTotal);


  bets={player:0,banker:0,tie:0};
  bonusBets={'panda':0,'dragon-p':0,'dragon-b':0,'either-pair':0,'perfect-pair':0};
  for(const z of ['player','banker','tie']) document.getElementById('bk-bet-'+z).textContent='—';
  for(const z of Object.keys(bonusBets)) document.getElementById('bk-bbet-'+z).textContent='—';
  syncPending();
  renderRoadMapGame();

  gameInProgress=false;
  document.getElementById('bk-deal-btn').disabled=false;
  document.getElementById('bk-rebet-btn').disabled=false;
  updateUI();
}

function clearTable(){
  if(gameInProgress) return;
  const p=document.getElementById('bk-player-cards'); if(p) p.innerHTML='';
  const b=document.getElementById('bk-banker-cards'); if(b) b.innerHTML='';
  const ps=document.getElementById('bk-player-score'); if(ps) ps.textContent='';
  const bs=document.getElementById('bk-banker-score'); if(bs) bs.textContent='';
  const r=document.getElementById('bk-result-msg'); if(r) r.innerHTML='<span class="result-text" style="opacity:.4;font-style:italic;">Сделайте ставку и нажмите «Раздать»</span>';
  updateUI();
}

function calcDragonBonus(side,outcome,myTotal,oppTotal,myHand,natural){
  if(outcome==='tie') return (natural&&myTotal>=8)?0:-1;
  if(outcome!==side) return -1;
  if(natural&&myTotal>=8){ if(myTotal>oppTotal) return 1; if(myTotal===oppTotal) return 0; }
  const diff=myTotal-oppTotal;
  if(diff<=0) return -1;
  if(diff>=9) return 30;
  if(diff===8) return 10;
  if(diff===7) return 6;
  if(diff===6) return 4;
  if(diff===5) return 2;
  if(diff===4) return 1;
  return -1;
}

// ==================== STATS ====================
function loadStats(){
  try{ const raw=localStorage.getItem(STATS_KEY); if(raw) return JSON.parse(raw); }catch(e){}
  return {games:0,wins:0,losses:0,ties:0,pnl:0,outcomeHistory:[],rounds:[]};
}
function saveStats(){ RC.markDirty(); RCWallet.rawSet(STATS_KEY,JSON.stringify(stats)); }

function recordGame(outcome,bets,pnl,pScore,bScore){
  stats.games++;
  const mainStake=(bets.player||0)+(bets.banker||0)+(bets.tie||0);
  let betWon=(outcome==='player'&&bets.player>0)||(outcome==='banker'&&bets.banker>0)||(outcome==='tie'&&bets.tie>0);
  if(!mainStake){                       // only side bets were played: judge the round by its result
    betWon=pnl>0;
    if(pnl>0) stats.wins++; else if(pnl<0) stats.losses++; else stats.ties++;
  }
  else if(outcome==='tie') stats.ties++;
  else if(betWon) stats.wins++;
  else stats.losses++;
  stats.pnl+=pnl;
  const outcomeChar=outcome==='player'?'P':outcome==='banker'?'B':'T';
  stats.outcomeHistory.push(outcomeChar);
  const betOn=bets.player>0?'Игрок':bets.banker>0?'Банкир':bets.tie>0?'Ничья':'Бонус';
  const betAmt=bets.player||bets.banker||bets.tie||0;
  stats.rounds.unshift({n:stats.games,betOn,betAmt,outcome:outcomeChar,pnl,score:`${pScore} — ${bScore}`,betWon});
  if(stats.rounds.length>100) stats.rounds=stats.rounds.slice(0,100);
  if(stats.outcomeHistory.length>80) stats.outcomeHistory=stats.outcomeHistory.slice(-80);
  saveStats();
}

function renderRoadMapGame(){
  const road=document.getElementById('bk-road-map-game'); road.innerHTML='';
  stats.outcomeHistory.slice(-40).forEach(o=>{
    const dot=document.createElement('div'); dot.className=`road-dot road-${o}`; dot.textContent=o; road.appendChild(dot);
  });
}

function renderStats(){
  document.getElementById('bk-s-games').textContent=stats.games;
  document.getElementById('bk-s-wins').textContent=stats.wins;
  document.getElementById('bk-s-losses').textContent=stats.losses;
  document.getElementById('bk-s-ties').textContent=stats.ties;
  const pnlEl=document.getElementById('bk-s-pnl');
  pnlEl.innerHTML=(stats.pnl>=0?'+':'')+fmtMoney(stats.pnl);
  pnlEl.style.color=stats.pnl>=0?'#2ecc71':'#e74c3c';
  document.getElementById('bk-s-winrate').textContent=(stats.games>0?Math.round(stats.wins/stats.games*100):0)+'%';
  const road=document.getElementById('bk-road-map-stats'); road.innerHTML='';
  stats.outcomeHistory.forEach(o=>{ const dot=document.createElement('div'); dot.className=`road-dot road-${o}`; dot.textContent=o; road.appendChild(dot); });
  const allO=stats.outcomeHistory.length;
  const pO=stats.outcomeHistory.filter(o=>o==='P').length;
  const bO=stats.outcomeHistory.filter(o=>o==='B').length;
  const tO=stats.outcomeHistory.filter(o=>o==='T').length;
  const pP=allO>0?Math.round(pO/allO*100):0;
  const bP=allO>0?Math.round(bO/allO*100):0;
  const tP=allO>0?Math.round(tO/allO*100):0;
  document.getElementById('bk-bar-player').style.width=pP+'%';
  document.getElementById('bk-bar-banker').style.width=bP+'%';
  document.getElementById('bk-bar-tie').style.width=tP+'%';
  document.getElementById('bk-pct-player').textContent=`Игрок ${pP}%`;
  document.getElementById('bk-pct-banker').textContent=`Банкир ${bP}%`;
  document.getElementById('bk-pct-tie').textContent=`Ничья ${tP}%`;
  const empty=document.getElementById('bk-empty-history');
  const tbody=document.getElementById('bk-history-body');
  if(stats.rounds.length===0){ empty.style.display='block'; document.getElementById('bk-history-table-wrap').style.display='none'; return; }
  empty.style.display='none'; document.getElementById('bk-history-table-wrap').style.display='block';
  tbody.innerHTML='';
  stats.rounds.forEach(r=>{
    const pnlStr=(r.pnl>=0?'+':'')+fmtMoney(r.pnl);
    const pnlColor=r.pnl>0?'#2ecc71':r.pnl<0?'#e74c3c':'var(--gold)';
    const outLabelMap={P:'Игрок',B:'Банкир',T:'Ничья'};
    const pillClass=r.betWon?'pill-win':r.outcome==='T'?'pill-tie':'pill-loss';
    const tr=document.createElement('tr');
    tr.innerHTML=`<td style="opacity:0.5">#${r.n}</td><td>${r.betOn}</td><td>${fmtMoney(r.betAmt)}</td><td><span class="pill ${pillClass}">${outLabelMap[r.outcome]}</span></td><td style="color:${pnlColor}">${pnlStr}</td><td style="font-family:'Playfair Display',serif; color:var(--gold)">${r.score}</td>`;
    tbody.appendChild(tr);
  });
}

function resetStats(){ RC.markDirty();
  RC.confirmBox('Сбросить всю статистику?').then(function(ok){ if(!ok) return;
  stats={games:0,wins:0,losses:0,ties:0,pnl:0,outcomeHistory:[],rounds:[]};
  saveStats(); renderStats(); renderRoadMapGame(); showToast('Статистика сброшена');
});
}

function showToast(msg){ const t=document.getElementById('bk-toast'); t.innerHTML=msg; t.classList.add('show'); setTimeout(()=>t.classList.remove('show'),2500); }

// ==================== AUDIO ENGINE ====================
let audioCtx   = null;
let musicGain  = null;
let musicNodes = [];
let musicLoopTimer = null;
let sfxEnabled = false;
let musicEnabled = false;

function getAudioCtx(){
  if(!audioCtx) audioCtx=new (window.AudioContext||window.webkitAudioContext)();
  if(audioCtx.state==='suspended') audioCtx.resume();
  return audioCtx;
}

function makeNoiseBuf(ctx,dur){
  const sz=Math.ceil(ctx.sampleRate*dur);
  const buf=ctx.createBuffer(1,sz,ctx.sampleRate);
  const d=buf.getChannelData(0);
  for(let i=0;i<sz;i++) d[i]=(Math.random()*2-1);
  return buf;
}

function playNode(ctx,src,gain,startT,stopT){
  src.connect(gain); gain.connect(ctx.destination);
  src.start(startT); if(stopT!==undefined) src.stop(stopT);
}

// ────────────────────────────────────────────────────────────────────────────
// CARD DEAL SOUND — realistic card slide on felt
// Each call sounds slightly different (randomised pitch/velocity)
// side: 'player' | 'banker'  cardIndex: 0,1,2
// ────────────────────────────────────────────────────────────────────────────
function playDealSound(side, cardIndex) {
  try { if (window.RCSfx) RCSfx.play('card'); } catch(e) {}
}

// ────────────────────────────────────────────────────────────────────────────
// CHIP PLACE SOUND — ceramic chip on felt
// ────────────────────────────────────────────────────────────────────────────
function playChipSound(highValue) {
  return;   // sound removed
  if(!sfxEnabled) return;
  try {
    const ctx = getAudioCtx();
    const t   = ctx.currentTime;
    const vol = highValue ? 1.0 : 0.8;

    [0, 0.008].forEach((dt, i) => {
      const freq  = highValue ? 2800 - i*300 : 2200 - i*200;
      const decay = 0.06 + i*0.01;
      const o = ctx.createOscillator(); o.type='sine';
      o.frequency.setValueAtTime(freq, t+dt);
      o.frequency.exponentialRampToValueAtTime(freq*0.55, t+dt+decay);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0, t+dt);
      g.gain.linearRampToValueAtTime(0.18*vol, t+dt+0.002);
      g.gain.exponentialRampToValueAtTime(0.0001, t+dt+decay);
      playNode(ctx, o, g, t+dt, t+dt+decay+0.01);
    });

    const clink = ctx.createOscillator(); clink.type='triangle';
    clink.frequency.setValueAtTime(highValue?4400:3600, t);
    clink.frequency.exponentialRampToValueAtTime(highValue?2800:2200, t+0.025);
    const clinkG = ctx.createGain(); clinkG.gain.setValueAtTime(0.09*vol, t); clinkG.gain.exponentialRampToValueAtTime(0.0001, t+0.05);
    playNode(ctx, clink, clinkG, t, t+0.055);

    const noise=makeNoiseBuf(ctx,0.08);
    const nSrc=ctx.createBufferSource(); nSrc.buffer=noise;
    const lpf=ctx.createBiquadFilter(); lpf.type='lowpass'; lpf.frequency.value=800;
    const thudG=ctx.createGain(); thudG.gain.setValueAtTime(0.22*vol, t+0.003); thudG.gain.exponentialRampToValueAtTime(0.0001, t+0.08);
    nSrc.connect(lpf); lpf.connect(thudG); thudG.connect(ctx.destination);
    nSrc.start(t+0.003); nSrc.stop(t+0.09);

    if(highValue){
      [0.014, 0.024].forEach(dt=>{
        const r=ctx.createOscillator(); r.type='sine'; r.frequency.value=3100;
        const rg=ctx.createGain(); rg.gain.setValueAtTime(0.06, t+dt); rg.gain.exponentialRampToValueAtTime(0.0001, t+dt+0.025);
        playNode(ctx, r, rg, t+dt, t+dt+0.03);
      });
    }
  } catch(e){}
}

// ────────────────────────────────────────────────────────────────────────────
// CHIP SELECT — light pick-up sound
// ────────────────────────────────────────────────────────────────────────────
function playChipSelectSound() {
  return;   // sound removed
  if(!sfxEnabled) return;
  try {
    const ctx = getAudioCtx();
    const t   = ctx.currentTime;
    const o   = ctx.createOscillator(); o.type='sine';
    o.frequency.setValueAtTime(3000, t); o.frequency.exponentialRampToValueAtTime(1800, t+0.04);
    const g   = ctx.createGain(); g.gain.setValueAtTime(0.07, t); g.gain.exponentialRampToValueAtTime(0.0001, t+0.05);
    playNode(ctx, o, g, t, t+0.055);
    const nb=makeNoiseBuf(ctx,0.03); const ns=ctx.createBufferSource(); ns.buffer=nb;
    const hpf=ctx.createBiquadFilter(); hpf.type='highpass'; hpf.frequency.value=4000;
    const ng=ctx.createGain(); ng.gain.setValueAtTime(0.04, t); ng.gain.exponentialRampToValueAtTime(0.0001, t+0.03);
    ns.connect(hpf); hpf.connect(ng); ng.connect(ctx.destination); ns.start(t); ns.stop(t+0.035);
  } catch(e){}
}

// ────────────────────────────────────────────────────────────────────────────
// ZONE SELECT SOUND — soft felt tap when clicking a bet zone
// ────────────────────────────────────────────────────────────────────────────
function playZoneSelectSound() {
  return;   // sound removed
  if(!sfxEnabled) return;
  try {
    const ctx = getAudioCtx();
    const t   = ctx.currentTime;

    // Muffled felt tap
    const nb  = makeNoiseBuf(ctx, 0.05);
    const ns  = ctx.createBufferSource(); ns.buffer=nb;
    const lpf = ctx.createBiquadFilter(); lpf.type='lowpass'; lpf.frequency.value=400;
    const g   = ctx.createGain(); g.gain.setValueAtTime(0.09, t); g.gain.exponentialRampToValueAtTime(0.0001, t+0.05);
    ns.connect(lpf); lpf.connect(g); g.connect(ctx.destination); ns.start(t); ns.stop(t+0.06);

    // Tiny resonant click
    const o = ctx.createOscillator(); o.type='sine'; o.frequency.value=800;
    const og= ctx.createGain(); og.gain.setValueAtTime(0.025, t); og.gain.exponentialRampToValueAtTime(0.0001, t+0.04);
    playNode(ctx, o, og, t, t+0.045);
  } catch(e){}
}

// ────────────────────────────────────────────────────────────────────────────
// NATURAL SOUND — distinctive two-tone chime when a natural is dealt
// ────────────────────────────────────────────────────────────────────────────
function playNaturalSound() {
  return;   // sound removed
  if(!sfxEnabled) return;
  try {
    const ctx = getAudioCtx();
    const t0  = ctx.currentTime;

    // Two-tone bell: major third
    [0, 0.14].forEach((dt, i) => {
      const freq = i===0 ? 880 : 1108;  // A5, C#6 (major third)
      const o = ctx.createOscillator(); o.type='sine';
      o.frequency.setValueAtTime(freq, t0+dt);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0, t0+dt);
      g.gain.linearRampToValueAtTime(0.1, t0+dt+0.008);
      g.gain.setValueAtTime(0.1, t0+dt+0.05);
      g.gain.exponentialRampToValueAtTime(0.0001, t0+dt+0.55);
      playNode(ctx, o, g, t0+dt, t0+dt+0.58);

      // Bell overtone
      const h = ctx.createOscillator(); h.type='triangle'; h.frequency.value=freq*2.756;
      const hg= ctx.createGain(); hg.gain.setValueAtTime(0.022, t0+dt); hg.gain.exponentialRampToValueAtTime(0.0001, t0+dt+0.2);
      playNode(ctx, h, hg, t0+dt, t0+dt+0.22);
    });

    // Anticipation shimmer
    const shNb  = makeNoiseBuf(ctx, 0.04);
    const shSrc = ctx.createBufferSource(); shSrc.buffer=shNb;
    const shHPF = ctx.createBiquadFilter(); shHPF.type='highpass'; shHPF.frequency.value=6000;
    const shG   = ctx.createGain(); shG.gain.setValueAtTime(0.04, t0); shG.gain.exponentialRampToValueAtTime(0.0001, t0+0.04);
    shSrc.connect(shHPF); shHPF.connect(shG); shG.connect(ctx.destination); shSrc.start(t0); shSrc.stop(t0+0.045);
  } catch(e){}
}

// ────────────────────────────────────────────────────────────────────────────
// CLEAR BETS — sweeping chips off table
// ────────────────────────────────────────────────────────────────────────────
function playClearBetsSound() {
  return;   // sound removed
  if(!sfxEnabled) return;
  try {
    const ctx = getAudioCtx();
    const t   = ctx.currentTime;
    const nb  = makeNoiseBuf(ctx, 0.25);
    const ns  = ctx.createBufferSource(); ns.buffer=nb;
    const bpf = ctx.createBiquadFilter(); bpf.type='bandpass'; bpf.frequency.value=3000; bpf.Q.value=0.8;
    const g   = ctx.createGain();
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.06, t+0.03); g.gain.exponentialRampToValueAtTime(0.0001, t+0.22);
    ns.connect(bpf); bpf.connect(g); g.connect(ctx.destination); ns.start(t); ns.stop(t+0.26);
    [0, 0.06, 0.11].forEach((dt, i)=>{
      const f=2400-i*200; const o=ctx.createOscillator(); o.type='sine'; o.frequency.value=f;
      const og=ctx.createGain(); og.gain.setValueAtTime(0.04, t+dt); og.gain.exponentialRampToValueAtTime(0.0001, t+dt+0.04);
      playNode(ctx, o, og, t+dt, t+dt+0.045);
    });
  } catch(e){}
}

// ────────────────────────────────────────────────────────────────────────────
// WIN SOUND — triumphant multi-layer casino jingle
// ────────────────────────────────────────────────────────────────────────────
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
        const o = ctx.createOscillator(); o.type='triangle'; o.frequency.setValueAtTime(freq, t);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.12, t+0.01);
        g.gain.setValueAtTime(0.12, t+0.07); g.gain.exponentialRampToValueAtTime(0.001, t+0.3);
        playNode(ctx, o, g, t, t+0.32);
        [2, 3].forEach(mult => {
          const h=ctx.createOscillator(); h.type='sine'; h.frequency.value=freq*mult;
          const hg=ctx.createGain(); hg.gain.setValueAtTime(0.025/mult, t); hg.gain.exponentialRampToValueAtTime(0.001, t+0.18);
          playNode(ctx, h, hg, t, t+0.2);
        });
      });
      for(let i=0;i<24;i++){
        const dt=0.05+i*0.055+Math.random()*0.03;
        const f=2000+Math.random()*2000;
        const c=ctx.createOscillator(); c.type='sine'; c.frequency.setValueAtTime(f,t0+dt); c.frequency.exponentialRampToValueAtTime(f*0.5,t0+dt+0.04);
        const cg=ctx.createGain(); cg.gain.setValueAtTime(0.06,t0+dt); cg.gain.exponentialRampToValueAtTime(0.0001,t0+dt+0.05);
        playNode(ctx, c, cg, t0+dt, t0+dt+0.06);
      }
      [130.8,196,261.6,329.6].forEach(freq=>{
        const o=ctx.createOscillator(); o.type='sawtooth'; o.frequency.value=freq;
        const lpf=ctx.createBiquadFilter(); lpf.type='lowpass'; lpf.frequency.value=800;
        const g=ctx.createGain(); g.gain.setValueAtTime(0,t0+0.05); g.gain.linearRampToValueAtTime(0.03,t0+0.15); g.gain.exponentialRampToValueAtTime(0.001,t0+0.8);
        o.connect(lpf); lpf.connect(g); g.connect(ctx.destination); o.start(t0+0.05); o.stop(t0+0.85);
      });
    } else {
      // NORMAL WIN
      const notes=[659,784,988,1319];
      notes.forEach((freq,i)=>{
        const t=t0+i*0.09;
        const o=ctx.createOscillator(); o.type='triangle'; o.frequency.value=freq;
        const g=ctx.createGain(); g.gain.setValueAtTime(0.09,t); g.gain.setValueAtTime(0.09,t+0.04); g.gain.exponentialRampToValueAtTime(0.001,t+0.22);
        playNode(ctx, o, g, t, t+0.24);
        const h=ctx.createOscillator(); h.type='sine'; h.frequency.value=freq*2.01;
        const hg=ctx.createGain(); hg.gain.setValueAtTime(0.025,t); hg.gain.exponentialRampToValueAtTime(0.001,t+0.1);
        playNode(ctx, h, hg, t, t+0.12);
      });
      [0,0.08].forEach(dt=>{
        const f=2600+Math.random()*600;
        const c=ctx.createOscillator(); c.type='sine'; c.frequency.setValueAtTime(f,t0+dt); c.frequency.exponentialRampToValueAtTime(f*0.55,t0+dt+0.04);
        const cg=ctx.createGain(); cg.gain.setValueAtTime(0.07,t0+dt); cg.gain.exponentialRampToValueAtTime(0.0001,t0+dt+0.05);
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
    const ctx=getAudioCtx(); const t=ctx.currentTime;
    const o=ctx.createOscillator(); o.type='sawtooth';
    o.frequency.setValueAtTime(220,t); o.frequency.exponentialRampToValueAtTime(80,t+0.35);
    const lpf=ctx.createBiquadFilter(); lpf.type='lowpass'; lpf.frequency.value=400;
    const g=ctx.createGain(); g.gain.setValueAtTime(0.07,t); g.gain.exponentialRampToValueAtTime(0.0001,t+0.4);
    o.connect(lpf); lpf.connect(g); g.connect(ctx.destination); o.start(t); o.stop(t+0.42);
    const nb=makeNoiseBuf(ctx,0.12); const ns=ctx.createBufferSource(); ns.buffer=nb;
    const nlpf=ctx.createBiquadFilter(); nlpf.type='lowpass'; nlpf.frequency.value=300;
    const ng=ctx.createGain(); ng.gain.setValueAtTime(0.12,t+0.01); ng.gain.exponentialRampToValueAtTime(0.0001,t+0.14);
    ns.connect(nlpf); nlpf.connect(ng); ng.connect(ctx.destination); ns.start(t+0.01); ns.stop(t+0.15);
  } catch(e){}
}

// ────────────────────────────────────────────────────────────────────────────
// BACKGROUND MUSIC — Vegas swing loop
// ────────────────────────────────────────────────────────────────────────────
function startMusic(){
  if(!musicEnabled) return;
  stopMusic();
  try {
    const ctx=getAudioCtx();
    const masterGain=ctx.createGain(); masterGain.gain.value=0.08; masterGain.connect(ctx.destination);
    musicGain=masterGain;
    const BPM=126,B=60/BPM,bar=B*4;
    const chordVoicings=[[116.5,155.6,174.6,233.1,311.1],[98.0,146.8,196.0,220.0,293.7],[130.8,155.6,196.0,261.6,329.6],[87.3,138.6,174.6,207.7,277.2]];
    const bassLines=[[58.3,65.4,69.3,77.8],[49.0,55.0,61.7,65.4],[65.4,73.4,77.8,87.3],[43.7,49.0,55.0,58.3]];
    function noteOn(freq,startT,dur,vol,type='sine'){
      try{
        const o=ctx.createOscillator(); o.type=type; o.frequency.value=freq;
        const g=ctx.createGain();
        g.gain.setValueAtTime(0,startT); g.gain.linearRampToValueAtTime(vol,startT+0.015);
        g.gain.setValueAtTime(vol,startT+dur*0.75); g.gain.linearRampToValueAtTime(0,startT+dur);
        o.connect(g); g.connect(masterGain); o.start(startT); o.stop(startT+dur+0.02); musicNodes.push(o);
      }catch(e){}
    }
    function scheduleHiHat(startT,numBars){
      try{
        const steps=numBars*8;
        for(let i=0;i<steps;i++){
          const t0=startT+i*(B/2); const swingT=i%2===1?t0+B*0.05:t0;
          const bufSz=Math.floor(ctx.sampleRate*0.025); const hbuf=ctx.createBuffer(1,bufSz,ctx.sampleRate);
          const d=hbuf.getChannelData(0);
          for(let j=0;j<bufSz;j++) d[j]=(Math.random()*2-1)*Math.pow(1-j/bufSz,2.5);
          const src=ctx.createBufferSource(); src.buffer=hbuf;
          const hpf=ctx.createBiquadFilter(); hpf.type='highpass'; hpf.frequency.value=9000;
          const hg=ctx.createGain(); hg.gain.value=(i%4===0||i%4===2)?0.055:0.025;
          src.connect(hpf); hpf.connect(hg); hg.connect(masterGain); src.start(swingT); musicNodes.push(src);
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
          const bufSz=Math.floor(ctx.sampleRate*0.09); const sbuf=ctx.createBuffer(1,bufSz,ctx.sampleRate);
          const sd=sbuf.getChannelData(0);
          for(let j=0;j<bufSz;j++) sd[j]=(Math.random()*2-1)*Math.pow(1-j/bufSz,1.2);
          const ssrc=ctx.createBufferSource(); ssrc.buffer=sbuf;
          const bpf=ctx.createBiquadFilter(); bpf.type='bandpass'; bpf.frequency.value=2200; bpf.Q.value=0.5;
          const sg=ctx.createGain(); sg.gain.value=0.18;
          ssrc.connect(bpf); bpf.connect(sg); sg.connect(masterGain); ssrc.start(t0); musicNodes.push(ssrc);
          const so=ctx.createOscillator(); so.type='sine'; so.frequency.value=185;
          const stg=ctx.createGain(); stg.gain.setValueAtTime(0.08,t0); stg.gain.exponentialRampToValueAtTime(0.001,t0+0.05);
          so.connect(stg); stg.connect(masterGain); so.start(t0); so.stop(t0+0.06); musicNodes.push(so);
        });
      }
    }
    function scheduleBar(startT,chord,bass){
      [1,3].forEach(beat=>{ const t0=startT+beat*B; chord.forEach(freq=>noteOn(freq,t0,B*0.55,0.022/chord.length)); });
      bass.forEach((freq,i)=>noteOn(freq,startT+i*B,B*0.82,0.28,'triangle'));
      [0,2].forEach((beat,j)=>{ const t0=startT+beat*B+(j===1?B*0.05:0); noteOn(chord[chord.length-1]*(j===0?2:1.5),t0,B*0.4,0.018); });
    }
    const LOOP_BARS=chordVoicings.length;
    function scheduleLoop(startT){
      if(!musicEnabled) return;
      const loopDur=LOOP_BARS*bar;
      for(let i=0;i<LOOP_BARS;i++) scheduleBar(startT+i*bar,chordVoicings[i],bassLines[i]);
      scheduleHiHat(startT,LOOP_BARS); scheduleKick(startT,LOOP_BARS); scheduleSnare(startT,LOOP_BARS);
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
  RC.paintAudioBtn(document.getElementById('bk-sfx-btn'), sfxEnabled, 'sfx');
  if(sfxEnabled) playChipSelectSound();
}

function toggleMusic(){
  musicEnabled=!musicEnabled;
  RC.paintAudioBtn(document.getElementById('bk-music-btn'), musicEnabled, 'music');
  if(musicEnabled) startMusic();
  else stopMusic();
}

// ==================== INIT ====================
document.getElementById('bk-betInput').addEventListener('keydown', function(e){
  if(e.key==='Enter'){
    // selectZone()/selectBonusZone() + placeBet() already place entered amounts;
    // avoid placing twice. deal() still handles a zone chosen before amount.
    deal();
  }
});

updateUI();
renderRoadMapGame();

window.addEventListener('rc:reset', function(){ stats = loadStats(); txHistory = []; });
window.RCG = window.RCG || {};
window.RCG['baccarat'] = { cardValue, handTotal, newDeck, renderCard, fmtMoney, sleep, t, setSpeed, openBalanceModal, closeBalanceModal, closeBalanceModalOnBg, renderBalanceModal, recordTx, saveBalance, openBonusModal, closeBonusModal, closeBonusModalOnBg, showTab, selectZone, selectBonusZone, getInputBet, setQuickBet, setBetMax, placeBet, clearBet, rebet, updateUI, deal, clearTable, calcDragonBonus, loadStats, saveStats, recordGame, renderRoadMapGame, resetStats, showToast, getAudioCtx, makeNoiseBuf, playNode, playDealSound, playChipSound, playChipSelectSound, playZoneSelectSound, playNaturalSound, playClearBetsSound, playWinSound, playLossSound, startMusic, stopMusic, toggleSfx, toggleMusic };
window.RCG['baccarat'].__bal = function () { return balance; };
window.RCG['baccarat'].__bal_set = function (v) { balance = v; };
window.RCG['baccarat'].destroy = function () {
  try { if (typeof stopMusic === 'function') stopMusic(); } catch (e) {}
  try { if (musicEnabled) { musicEnabled = false; RC.paintAudioBtn(document.getElementById('bk-music-btn'), false, 'music'); } } catch (e) {}
  if (!gameInProgress) {
    const p=document.getElementById('bk-player-cards'); if(p) p.innerHTML='';
    const b=document.getElementById('bk-banker-cards'); if(b) b.innerHTML='';
    const ps=document.getElementById('bk-player-score'); if(ps) ps.textContent='';
    const bs=document.getElementById('bk-banker-score'); if(bs) bs.textContent='';
    const r=document.getElementById('bk-result-msg'); if(r) r.innerHTML='<span class="result-text" style="opacity:.4;font-style:italic;">Сделайте ставку и нажмите «Раздать»</span>';
  }
};
})();
