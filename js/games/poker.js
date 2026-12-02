(function () {
var ROOT = document.getElementById('screen-poker');

// ==================== CONSTANTS ====================
const SUITS = ['♠','♥','♦','♣'];
const RANKS = ['2','3','4','5','6','7','8','9','10','J','Q','K','A'];
const RED = new Set(['♥','♦']);
const BAL_KEY = 'casinoBalance';
const TX_KEY = 'pokerTxHistory';
const STATS_KEY = 'pokerStats';
const COMMUNITY_CARD_STAGGER_MS = 170;
const COMMUNITY_CARD_ANIMATION_MS = 580;
const POKER_REVEAL_SETTLE_MS = 950;

// ==================== STATE ====================
let casinoBalance = RC.getBalance();
window.addEventListener('rc:balance', function (e) {
  casinoBalance = e.detail;
  try { updateUI(); } catch (err) {}
});
let txHistory = (() => { try { return JSON.parse(localStorage.getItem(TX_KEY)||'[]'); } catch(e){return[];} })();
let pokerStats = (() => { try { return JSON.parse(localStorage.getItem(STATS_KEY)||'{}'); } catch(e){return {};} })();

let deck=[], playerCards=[], botCards=[], flop=[], turn=[], river=[];
let bbBet=0, anteBet=0, tripsBet=0, ultimateBet=0, currentPlayBet=0;
let stage='';
let lastBB=0, lastTrips=0, lastUltimate=0;

// ==================== BALANCE MODAL ====================
function openBalanceModal() {
  renderBalanceModal();
  document.getElementById('pk-balanceModalOverlay').classList.add('open');
}
function closeBalanceModal() { document.getElementById('pk-balanceModalOverlay').classList.remove('open'); }
function closeBMOnBg(e) { if(e.target===document.getElementById('pk-balanceModalOverlay')) closeBalanceModal(); }

function renderBalanceModal() {
  document.getElementById('pk-bmAmount').innerHTML = fmtMoney(casinoBalance);
  const list = document.getElementById('pk-bmTxList');
  if(!txHistory.length) { list.innerHTML='<div class="bm-empty">Нет операций</div>'; return; }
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


function recordTx(desc,amount){ RC.markDirty();
  txHistory.unshift({desc,amount,ts:Date.now()});
  if(txHistory.length>150) txHistory=txHistory.slice(0,150);
  RCWallet.rawSet(TX_KEY,JSON.stringify(txHistory));
}

function saveBalance() { RC.setBalance(casinoBalance); }

function updateUI() {
  document.getElementById('pk-topBalanceDisplay').innerHTML=fmtMoney(casinoBalance);
  document.getElementById('pk-balanceInGame').innerHTML=fmtMoney(casinoBalance);
  saveBalance();
}

function fmtMoney(n) { return window.RC_FMT(n); }

window.addEventListener('focus', ()=>{
  const s=RC.getBalance();
  if(s!==casinoBalance){casinoBalance=s;updateUI();}
});

// ==================== TABS ====================
function showTab(name,btn) {
  ROOT.querySelectorAll('.section').forEach(s=>s.classList.remove('active'));
  ROOT.querySelectorAll('.tab-btn').forEach(b=>b.classList.remove('active'));
  document.getElementById('pk-tab-'+name).classList.add('active');
  if(btn) btn.classList.add('active');
  if(name==='stats') renderStats();
}

// ==================== DECK ====================
function createDeck() {
  const d=[];
  for(const s of SUITS) for(const r of RANKS) d.push(r+s);
  for(let i=d.length-1;i>0;i--){ const j=Math.floor(Math.random()*(i+1)); [d[i],d[j]]=[d[j],d[i]]; }
  return d;
}
function draw(n) { return deck.splice(0,n); }

// ==================== RENDER CARDS (animated) ====================
function renderCards(containerId, cards, animationType='deal') {
  const el=document.getElementById('pk-' + containerId);
  el.innerHTML='';
  // Video-poker style: poker player cards are always face-up immediately and stable.
  const flipOn = false;
  cards.forEach((card,i)=>{
    const div=document.createElement('div');
    div.className='playing-card';
    const isCommunity = (animationType==='community');
    const isLive = (card!=='BACK');
    if(card==='BACK') {
      div.classList.add('card-back');
    } else {
      const rank=card.slice(0,-1), suit=card.slice(-1);
      const isRed=RED.has(suit);
      div.innerHTML=`
        <div class="card-corner-top ${isRed?'card-red':'card-black'}">${rank}<br>${suit}</div>
        <div class="card-suit-center ${isRed?'card-red':'card-black'}">${suit}</div>
        <div class="card-corner-bottom ${isRed?'card-red':'card-black'}">${rank}<br>${suit}</div>`;
    }
    el.appendChild(div);
    // Poker player cards are not RC_CARDFLIP face-down; show face-up immediately.
    // (Dealer/community rendering is unaffected.)

    const delay = i * 110;
    if(animationType==='community') {
      // community cards (flop / turn / river) appear immediately
      div.style.animation='none';
      div.style.opacity='1';
      div.style.transform='none';
      playCardSound();
    } else {
      // Card is visible immediately; keep only the sound delay.
      div.style.setProperty('--deal-delay', (i * 145) + 'ms');
      div.classList.add('show');
      setTimeout(()=>{
        // dealing always makes a soft card sound
        playCardSound();
      }, 80 + delay);
    }
  });
}

// Reveal bot cards with 3D flip animation + sound
function revealBotCards(cards) {
  const el=document.getElementById('pk-botCards');
  const backs=[...el.querySelectorAll('.playing-card.card-back')];
  cards.forEach((card,i)=>{
    const rank=card.slice(0,-1), suit=card.slice(-1), isRed=RED.has(suit);
    let div=backs[i];
    if(!div){ div=document.createElement('div'); div.className='playing-card card-back'; el.appendChild(div); }
    // Freeze the deal transform and rotate the same node around its centre.
    div.classList.remove('show');
    div.style.animation='none';
    div.style.transform='none';
    void div.offsetWidth;
    div.classList.add('poker-reveal-flip');
    const reveal=()=>{
      div.classList.remove('card-back');
      div.innerHTML=`
        <div class="card-corner-top ${isRed?'card-red':'card-black'}">${rank}<br>${suit}</div>
        <div class="card-suit-center ${isRed?'card-red':'card-black'}">${suit}</div>
        <div class="card-corner-bottom ${isRed?'card-red':'card-black'}">${rank}<br>${suit}</div>`;
    };
    setTimeout(reveal,420);
    setTimeout(()=>{
      div.classList.remove('poker-reveal-flip');
      // Do not restore the generic card-deal animation after the reveal.
      div.style.animation='none';
      div.style.transform='none';
    },900);
    setTimeout(playCardSound, i*180);
  });
}

// ==================== HAND EVALUATION ====================
function evaluateHand(cards) {
  const values=cards.map(c=>RANKS.indexOf(c.slice(0,-1))).sort((a,b)=>b-a);
  const suits=cards.map(c=>c.slice(-1));
  const count={};
  values.forEach(v=>count[v]=(count[v]||0)+1);
  const flushSuit=suits.find(s=>suits.filter(x=>x===s).length>=5);
  const flushVals=flushSuit?cards.filter(c=>c.slice(-1)===flushSuit).map(c=>RANKS.indexOf(c.slice(0,-1))).sort((a,b)=>b-a):[];
  const pairs=Object.keys(count).filter(k=>count[k]===2).map(Number).sort((a,b)=>b-a);
  const three=Object.keys(count).filter(k=>count[k]===3).map(Number).sort((a,b)=>b-a);
  const four=Object.keys(count).filter(k=>count[k]===4).map(Number);
  function getStraight(vals){
    const u=[...new Set(vals)].sort((a,b)=>b-a);
    for(let i=0;i<=u.length-5;i++) if(u[i]-u[i+4]===4) return u[i];
    if(u.includes(12)&&u.includes(3)&&u.includes(2)&&u.includes(1)&&u.includes(0)) return 3;
    return null;
  }
  const sfHigh=flushSuit?getStraight(flushVals):null;
  const stHigh=getStraight(values);
  if(sfHigh===12) return{score:9,name:'Роял-флеш',ranks:flushVals.slice(0,5)};
  if(sfHigh!==null) return{score:8,name:'Стрит-флеш',ranks:[sfHigh]};
  if(four.length) return{score:7,name:'Каре',ranks:[four[0],...values.filter(v=>v!==four[0]).slice(0,1)]};
  // two sets of three also make a full house (the lower set plays as the pair)
  const fhPair=Math.max(pairs.length?pairs[0]:-1,three.length>1?three[1]:-1);
  if(three.length&&fhPair>=0) return{score:6,name:'Фулл-хаус',ranks:[three[0],fhPair]};
  if(flushSuit) return{score:5,name:'Флеш',ranks:flushVals.slice(0,5)};
  if(stHigh!==null) return{score:4,name:'Стрит',ranks:[stHigh]};
  if(three.length) return{score:3,name:'Сет',ranks:[three[0],...values.filter(v=>v!==three[0]).slice(0,2)]};
  if(pairs.length>=2) return{score:2,name:'Две пары',ranks:[pairs[0],pairs[1],...values.filter(r=>r!==pairs[0]&&r!==pairs[1]).slice(0,1)]};
  if(pairs.length===1) return{score:1,name:'Пара',ranks:[pairs[0],...values.filter(r=>r!==pairs[0]).slice(0,3)]};
  return{score:0,name:'Старшая карта',ranks:values.slice(0,5)};
}

function compareHands(p,d){
  if(p.score!==d.score) return p.score>d.score?1:-1;
  for(let i=0;i<Math.min(p.ranks.length,d.ranks.length);i++) if(p.ranks[i]!==d.ranks[i]) return p.ranks[i]>d.ranks[i]?1:-1;
  return 0;
}

function evaluateUltimate(cards){
  const[c1,c2]=cards; const r1=c1.slice(0,-1),s1=c1.slice(-1),r2=c2.slice(0,-1),s2=c2.slice(-1);
  if(r1==='A'&&r2==='A') return 30;
  if(r1===r2&&['K','Q','J'].includes(r1)) return 15;
  const suited=s1===s2;
  const hasAK=(r1==='A'&&r2==='K')||(r1==='K'&&r2==='A');
  const hasAQ=(r1==='A'&&r2==='Q')||(r1==='Q'&&r2==='A');
  const hasAJ=(r1==='A'&&r2==='J')||(r1==='J'&&r2==='A');
  if(hasAK) return suited?25:10;
  if(hasAQ) return suited?20:5;
  if(hasAJ) return suited?15:2;
  return 0;
}

function evaluateSideBets(boardCards) {
  const playerEval = evaluateHand([...playerCards, ...boardCards]);
  const tripsMults = {'Сет':3,'Стрит':5,'Флеш':7,'Фулл-хаус':10,'Каре':25,'Стрит-флеш':40,'Роял-флеш':70};
  const tripsMultiplier = tripsMults[playerEval.name] || 0;
  const tripsPayout = tripsBet > 0 && tripsMultiplier > 0 ? tripsBet * (tripsMultiplier + 1) : 0;
  const ultimateMultiplier = evaluateUltimate(playerCards);
  const ultimatePayout = ultimateBet > 0 && ultimateMultiplier > 0 ? ultimateBet * ultimateMultiplier : 0;
  return {
    playerEval: playerEval,
    tripsMultiplier: tripsMultiplier,
    tripsPayout: tripsPayout,
    ultimateMultiplier: ultimateMultiplier,
    ultimatePayout: ultimatePayout,
    totalPayout: tripsPayout + ultimatePayout
  };
}

function communityDealDuration(cardCount) {
  if (cardCount <= 0) return 0;
  return (cardCount - 1) * COMMUNITY_CARD_STAGGER_MS + COMMUNITY_CARD_ANIMATION_MS + 50;
}

// ==================== UI HELPERS ====================
function setResult(html,cls){
  document.getElementById('pk-resultBox').innerHTML=`<span class="result-text ${cls}">${html}</span>`;
}

function updateCombo(show){
  const el=document.getElementById('pk-playerCombo');
  if(!show){el.textContent='';el.className='combo-display';return;}
  const all=[...playerCards,...flop,...turn,...river];
  const ev=evaluateHand(all);
  el.textContent=ev.name; el.className='combo-display neutral';
}

function updateStakeBar(){
  document.getElementById('pk-disp-ante').innerHTML=bbBet>0?fmtMoney(bbBet):'—';
  document.getElementById('pk-disp-play').innerHTML=currentPlayBet>0?fmtMoney(currentPlayBet):'—';
  document.getElementById('pk-disp-trips').innerHTML=tripsBet>0?fmtMoney(tripsBet):'—';
  document.getElementById('pk-disp-ult').innerHTML=ultimateBet>0?fmtMoney(ultimateBet):'—';
  updateUI();
}

function clearActions(){ document.getElementById('pk-actionBtns').innerHTML=''; }

function lockActions() {
  ROOT.querySelectorAll('#pk-actionBtns button').forEach(b => {
    b.disabled = true;
    b.style.opacity = '0.4';
    b.style.cursor = 'not-allowed';
  });
}

function showActions(hint,buttons){
  const area=document.getElementById('pk-actionBtns');
  area.innerHTML='';
  if(hint){ const h=document.createElement('div'); h.className='action-hint'; h.style.width='100%'; h.textContent=hint; area.appendChild(h); }
  buttons.forEach(({label,cls,onClick})=>{
    const b=document.createElement('button');
    b.className=cls||'btn-secondary';
    b.textContent=label;
    b.onclick=()=>{
      if (b.disabled) return;
      b.disabled=true;
      b.style.opacity='0.4';
      onClick();
    };
    area.appendChild(b);
  });
}

// Append only new cards to the table without re-animating existing ones
function appendCards(containerId, newCards) {
  const el = document.getElementById('pk-' + containerId);
  const existingCount = el.children.length;
  newCards.forEach((card, i) => {
    const div = document.createElement('div');
    div.className = 'playing-card';
    const rank = card.slice(0,-1), suit = card.slice(-1);
    const isRed = RED.has(suit);
    div.innerHTML = `
      <div class="card-corner-top ${isRed?'card-red':'card-black'}">${rank}<br>${suit}</div>
      <div class="card-suit-center ${isRed?'card-red':'card-black'}">${suit}</div>
      <div class="card-corner-bottom ${isRed?'card-red':'card-black'}">${rank}<br>${suit}</div>`;
    div.classList.add('community-deal-card');
    div.style.setProperty('--community-delay', (i * COMMUNITY_CARD_STAGGER_MS) + 'ms');
    el.appendChild(div);
    // Community cards fly in one-by-one from above the felt.
    setTimeout(playCardSound, i * COMMUNITY_CARD_STAGGER_MS);
  });
}

// ==================== GAME FLOW ====================
document.getElementById('pk-startBtn').onclick=startGame;

const MAX_BB = 25000, MAX_SIDE = 10000;
function clampBet(id, val, max){
  if(val>max){
    document.getElementById(id).value=max;
    showToast('Максимальная ставка: '+window.RC_FMT(max));
    return max;
  }
  return val;
}

function startGame(){ if (!RC.inPlay()) { return; }
  if(stage&&stage!=='done') return;   // a round is already running
  bbBet=Math.max(0,parseInt(document.getElementById('pk-bbBet').value)||0);
  bbBet=clampBet('pk-bbBet',bbBet,MAX_BB);
  anteBet=bbBet;
  tripsBet=clampBet('pk-tripsBet',Math.max(0,parseInt(document.getElementById('pk-tripsBet').value)||0),MAX_SIDE);
  ultimateBet=clampBet('pk-ultimateBet',Math.max(0,parseInt(document.getElementById('pk-ultimateBet').value)||0),MAX_SIDE);
  lastBB=bbBet; lastTrips=tripsBet; lastUltimate=ultimateBet;
  if(bbBet<1){showToast('BB / Ante минимум 1');return;}
  const cost=bbBet*2+tripsBet+ultimateBet;
  if(cost>casinoBalance){showToast('Недостаточно средств');return;}
  casinoBalance-=cost;
  RCWallet.setPending('poker',cost,true,casinoBalance);
  recordTx('Покер — ставка (Ante+BB)',-bbBet*2);
  if(tripsBet>0) recordTx('Покер — Trips',-tripsBet);
  if(ultimateBet>0) recordTx('Покер — Ultimate',-ultimateBet);
  currentPlayBet=0;
  updateStakeBar();
  deck=createDeck();
  playerCards=draw(2); botCards=draw(2);
  flop=[]; turn=[]; river=[];
  renderCards('playerCards',playerCards,'deal');
  renderCards('botCards',['BACK','BACK'],'deal');
  renderCards('tableCards',[],'deal');
  document.getElementById('pk-playerCombo').textContent='';
  document.getElementById('pk-dealerCombo').textContent='';
  document.getElementById('pk-resultBox').innerHTML='';
  stage='preflop';
  setTimeout(()=>{
    showActions('Префлоп',[
      {label:'Ставка 4×',cls:'btn-primary',onClick:()=>playerMove(4)},
      {label:'Чек',cls:'btn-secondary',onClick:()=>playerMove(0)},
    ]);
  }, 400);
}

function playerMove(mult){ if (!RC.inPlay()) { return; }
  if(mult>0){
    const stake=bbBet*mult;
    if(stake>casinoBalance){showToast('Недостаточно средств');return;}
    casinoBalance-=stake;
    recordTx(`Покер — Play bet ${mult}×`,-stake);
    currentPlayBet+=stake;
    RCWallet.setPending('poker',bbBet*2+tripsBet+ultimateBet+currentPlayBet,true,casinoBalance);
    updateStakeBar();
    playChipSound();
  }
  clearActions();   // one click per decision: no double stake while cards are dealt
  if(stage==='preflop'){
    if(mult===4){
      draw(1); flop=draw(3); draw(1); turn=draw(1); draw(1); river=draw(1);
      appendCards('tableCards',[...flop,...turn,...river]);
      setTimeout(()=>{updateCombo(true);stage='showdown';finishGame();},communityDealDuration(flop.length + turn.length + river.length));
      return;
    }
    draw(1); flop=draw(3);
    appendCards('tableCards',flop);
    setTimeout(()=>{
      updateCombo(true);
      stage='flop';
      showActions('Флоп',[
        {label:'Ставка 2×',cls:'btn-primary',onClick:()=>playerMove(2)},
        {label:'Чек',cls:'btn-secondary',onClick:()=>playerMove(0)},
      ]);
    }, communityDealDuration(flop.length));
  } else if(stage==='flop'){
    if(mult===2){
      draw(1); turn=draw(1); draw(1); river=draw(1);
      appendCards('tableCards',[...turn,...river]);
      setTimeout(()=>{updateCombo(true);stage='showdown';finishGame();},communityDealDuration(turn.length + river.length));
      return;
    }
    draw(1); turn=draw(1); draw(1); river=draw(1);
    appendCards('tableCards',[...turn,...river]);
    setTimeout(()=>{
      updateCombo(true);
      stage='turn_river';
      showActions('Терн / Ривер',[
        {label:'Ставка 1×',cls:'btn-primary',onClick:()=>playerMove(1)},
        {label:'Фолд',cls:'btn-danger',onClick:foldGame},
      ]);
    }, communityDealDuration(turn.length + river.length));
  } else if(stage==='turn_river'){
    stage='showdown';
    updateCombo(true);
    finishGame();
  }
}

function foldGame(){
  if(stage==='showdown'||stage==='done') return;
  stage='showdown';
  clearActions();
  revealBotCards(botCards);

  if(!flop.length){draw(1);flop=draw(3);}
  if(!turn.length){draw(1);turn=draw(1);draw(1);river=draw(1);}

  // Reveal the remaining board even after a fold so independent side bets can settle.
  const tableEl = document.getElementById('pk-tableCards');
  const existing = tableEl.children.length;
  const communityCards = [...flop,...turn,...river];
  const toAdd = communityCards.slice(existing);
  if(toAdd.length) appendCards('tableCards', toAdd);

  const dealerEval = evaluateHand([...botCards,...communityCards]);
  const sideEval = evaluateSideBets(communityCards);
  const totalBet = bbBet*2 + tripsBet + ultimateBet + currentPlayBet;
  const sidePayout = sideEval.totalPayout;

  if(sidePayout > 0){
    casinoBalance += sidePayout;
    recordTx('Покер — выплата по боковым ставкам', sidePayout);
  }
  updateStakeBar();
  RCWallet.setPending('poker',0);

  pokerStats.games=(pokerStats.games||0)+1;
  pokerStats.folds=(pokerStats.folds||0)+1;
  pokerStats.losses=(pokerStats.losses||0)+1;
  pokerStats.maxWin=Math.max(pokerStats.maxWin||0,sidePayout);
  pokerStats.totalWon=(pokerStats.totalWon||0)+sidePayout;
  pokerStats.totalLost=(pokerStats.totalLost||0)+totalBet;
  pokerStats.pnl=(pokerStats.pnl||0)+sidePayout-totalBet;
  if(!pokerStats.rounds) pokerStats.rounds=[];
  pokerStats.rounds.unshift({
    n:pokerStats.games,
    pHand:sideEval.playerEval.name,
    dHand:dealerEval.name,
    outcome:'loss',
    payout:sidePayout
  });
  if(pokerStats.rounds.length>80) pokerStats.rounds=pokerStats.rounds.slice(0,80);
  savePokerStats();

  const resultDelay = Math.max(POKER_REVEAL_SETTLE_MS, communityDealDuration(toAdd.length));
  setTimeout(()=>{
    document.getElementById('pk-dealerCombo').textContent=dealerEval.name;
    document.getElementById('pk-dealerCombo').className='combo-display better';
    updateCombo(true);
    const sideText = sidePayout > 0 ? ' &nbsp;·&nbsp; Боковые ставки: +' + fmtMoney(sidePayout) : '';
    setResult('Вы сбросили карты' + sideText, sidePayout > 0 ? 'result-push' : 'result-loss');
    clearActions();
    setTimeout(showNewGameBtn,500);
  },resultDelay);
}

function finishGame(){
  clearActions();
  setTimeout(()=>{
    revealBotCards(botCards);
    setTimeout(()=>{
      const communityCards=[...flop,...turn,...river];
      const dAll=[...botCards,...communityCards];
      const sideEval=evaluateSideBets(communityCards);
      const pEv=sideEval.playerEval;
      const dEv=evaluateHand(dAll);
      const cmp=compareHands(pEv,dEv);
      const pEl=document.getElementById('pk-playerCombo');
      const dEl=document.getElementById('pk-dealerCombo');
      pEl.textContent=pEv.name; dEl.textContent=dEv.name;
      if(cmp>0){pEl.className='combo-display better';dEl.className='combo-display worse';}
      else if(cmp<0){pEl.className='combo-display worse';dEl.className='combo-display better';}
      else{pEl.className='combo-display tie';dEl.className='combo-display tie';}
      const playerWins=cmp>0; const tie=cmp===0; const dealerQualified=dEv.score>=1;
      let totalWin=0; const msgs=[];
      if(playerWins){totalWin+=currentPlayBet*2;msgs.push('Play 1:1');}
      else if(tie){totalWin+=currentPlayBet;msgs.push('Play push');}
      if(tie||!dealerQualified){totalWin+=anteBet;msgs.push('Ante push');}
      else if(playerWins){totalWin+=anteBet*2;msgs.push('Ante 1:1');}
      const blindMults={'Стрит':1,'Флеш':2,'Фулл-хаус':3,'Каре':10,'Стрит-флеш':50,'Роял-флеш':500};
      if(tie){totalWin+=bbBet;msgs.push('Blind push');}
      else if(playerWins){
        const bm=blindMults[pEv.name]||0;
        if(bm>0){totalWin+=bbBet*(bm+1);msgs.push(`Blind ${bm}:1`);}
        else{totalWin+=bbBet;msgs.push('Blind push');}
      }
      if(sideEval.tripsPayout>0){totalWin+=sideEval.tripsPayout;msgs.push(`Trips ${sideEval.tripsMultiplier}:1`);}
      if(sideEval.ultimatePayout>0){totalWin+=sideEval.ultimatePayout;msgs.push(`Ultimate ${sideEval.ultimateMultiplier}×`);}
      casinoBalance+=totalWin;
      RCWallet.setPending('poker',0);
      if(totalWin>0) recordTx('Покер — выплата',totalWin);
      updateStakeBar();
      if(playerWins){
        playWinSound();
        setResult(`${totalWin>0?`+${fmtMoney(totalWin)}`:'—'} &nbsp;·&nbsp; ${msgs.join(' · ')}`,'result-win');
      } else if(tie&&totalWin>0){
        setResult(`Ничья &nbsp;·&nbsp; ${msgs.join(' · ')}`,'result-push');
      } else if(tie){
        setResult(`Ничья &nbsp;·&nbsp; ${msgs.join(' · ')}`,'result-push');
      } else {
        setResult('Проигрыш','result-loss');
      }
      // Stats
      const totalBet = bbBet*2 + tripsBet + ultimateBet + currentPlayBet;
      const netPnl = totalWin - totalBet;
      pokerStats.games=(pokerStats.games||0)+1;
      if(playerWins) pokerStats.wins=(pokerStats.wins||0)+1;
      else if(!tie) pokerStats.losses=(pokerStats.losses||0)+1;
      else pokerStats.pushes=(pokerStats.pushes||0)+1;
      if(totalWin>(pokerStats.maxWin||0)) pokerStats.maxWin=totalWin;
      pokerStats.totalWon=(pokerStats.totalWon||0)+totalWin;
      pokerStats.totalLost=(pokerStats.totalLost||0)+totalBet;
      pokerStats.pnl=(pokerStats.pnl||0)+netPnl;
      const comboRank={'Роял-флеш':9,'Стрит-флеш':8,'Каре':7,'Фулл-хаус':6,'Флеш':5,'Стрит':4,'Сет':3,'Две пары':2,'Пара':1};
      if((comboRank[pEv.name]||0)>(comboRank[pokerStats.bestCombo]||0)) pokerStats.bestCombo=pEv.name;
      if(!pokerStats.rounds) pokerStats.rounds=[];
      pokerStats.rounds.unshift({n:(pokerStats.games||1),pHand:pEv.name,dHand:dEv.name,outcome:playerWins?'win':tie?'push':'loss',payout:totalWin});
      if(pokerStats.rounds.length>80) pokerStats.rounds=pokerStats.rounds.slice(0,80);
      savePokerStats();
      setTimeout(showNewGameBtn,700);
    },POKER_REVEAL_SETTLE_MS);
  },300);
}

function showNewGameBtn(){
  stage='done';
  showActions('',[{
    label:'Новая игра',cls:'btn-primary',
    onClick:()=>{
      document.getElementById('pk-bbBet').value=lastBB||'';
      document.getElementById('pk-tripsBet').value=lastTrips||'';
      document.getElementById('pk-ultimateBet').value=lastUltimate||'';
      renderCards('playerCards',[],'deal');
      renderCards('botCards',[],'deal');
      renderCards('tableCards',[],'deal');
      document.getElementById('pk-playerCombo').textContent='';
      document.getElementById('pk-dealerCombo').textContent='';
      setResult('<span style="color:rgba(201,168,76,0.3);font-style:italic;">Сделайте ставку и нажмите «Раздать»</span>','');
      updateStakeBar();
      startGame();
    }
  }]);
}

// ==================== STATS ====================
function savePokerStats() { RC.markDirty(); RCWallet.rawSet(STATS_KEY, JSON.stringify(pokerStats)); }

function renderStats(){
  document.getElementById('pk-s-games').textContent=pokerStats.games||0;
  document.getElementById('pk-s-wins').textContent=pokerStats.wins||0;
  document.getElementById('pk-s-losses').textContent=pokerStats.losses||0;
  document.getElementById('pk-s-folds').textContent=pokerStats.folds||0;
  document.getElementById('pk-s-maxwin').innerHTML=fmtMoney(pokerStats.maxWin||0);
  document.getElementById('pk-s-best').textContent=pokerStats.bestCombo||'—';

  const won = pokerStats.totalWon||0;
  const lost = pokerStats.totalLost||0;
  const pnl = pokerStats.pnl||0;
  document.getElementById('pk-s-totalwon').innerHTML = fmtMoney(won);
  document.getElementById('pk-s-totallost').innerHTML = fmtMoney(lost);
  const pnlEl = document.getElementById('pk-s-pnl');
  pnlEl.innerHTML = (pnl >= 0 ? '+' : '') + fmtMoney(pnl);
  pnlEl.style.color = pnl > 0 ? '#2ecc71' : pnl < 0 ? '#e74c3c' : 'var(--gold)';

  const total=(pokerStats.games||0);
  const wins=pokerStats.wins||0;
  const losses=pokerStats.losses||0;
  const wPct=total>0?Math.round(wins/total*100):0;
  const lPct=total>0?Math.round(losses/total*100):0;
  document.getElementById('pk-bar-win').style.width=wPct+'%';
  document.getElementById('pk-bar-loss').style.width=lPct+'%';
  document.getElementById('pk-pct-win').textContent=`Победы ${wPct}%`;
  document.getElementById('pk-pct-loss').textContent=`Поражения ${lPct}%`;

  const rounds=pokerStats.rounds||[];
  const empty=document.getElementById('pk-empty-history');
  const wrap=document.getElementById('pk-history-table-wrap');
  if(!rounds.length){empty.style.display='block';wrap.style.display='none';return;}
  empty.style.display='none'; wrap.style.display='block';
  const tbody=document.getElementById('pk-history-body');
  tbody.innerHTML='';
  rounds.forEach(r=>{
    const pillMap={win:'pill-win',push:'pill-push',loss:'pill-loss'};
    const labelMap={win:'Победа',push:'Ничья',loss:'Проигрыш'};
    const pnlColor=r.payout>0?'#2ecc71':r.outcome==='push'?'var(--gold)':'#e74c3c';
    const tr=document.createElement('tr');
    tr.innerHTML=`<td style="opacity:0.5">#${r.n}</td><td>${r.pHand}</td><td>${r.dHand}</td><td><span class="pill ${pillMap[r.outcome]}">${labelMap[r.outcome]}</span></td><td style="color:${pnlColor}">${r.payout>0?'+':''}${fmtMoney(r.payout)}</td>`;
    tbody.appendChild(tr);
  });
}

function resetStats(){ RC.markDirty();
  RC.confirmBox('Сбросить всю статистику покера?').then(function(ok){ if(!ok) return;
  pokerStats={};
  savePokerStats();
  renderStats();
  showToast('Статистика сброшена');
});
}

// ==================== TOAST ====================
function showToast(msg){
  const t=document.getElementById('pk-toast');
  t.innerHTML=msg; t.classList.add('show');
  setTimeout(()=>t.classList.remove('show'),2500);
}

// ==================== AUDIO ENGINE ====================
let audioCtx = null;
let musicGain = null;
let musicNodes = [];
let musicLoopTimer = null;
let sfxEnabled = false;
let musicEnabled = false;

function getAudioCtx() {
  if (!audioCtx) {
    audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  }
  if (audioCtx.state === 'suspended') audioCtx.resume();
  return audioCtx;
}

// ── SFX ──────────────────────────────────────────────────────────────────────

function playCardSound() {
  try { if (window.RCSfx) RCSfx.play('card'); } catch (e) {}
}

function playChipSound() {
  return;   // sound removed
  if (!sfxEnabled) return;
  try {
    const ctx = getAudioCtx();
    const t = ctx.currentTime;
    // Stack of two coin-like pings
    [0, 0.04].forEach((dt, i) => {
      const o = ctx.createOscillator(); o.type='sine';
      o.frequency.setValueAtTime(1400-i*200, t+dt);
      o.frequency.exponentialRampToValueAtTime(700-i*100, t+dt+0.08);
      const g = ctx.createGain(); g.gain.setValueAtTime(0.13,t+dt); g.gain.exponentialRampToValueAtTime(0.001,t+dt+0.1);
      o.connect(g); g.connect(ctx.destination); o.start(t+dt); o.stop(t+dt+0.11);
    });
  } catch(e) {}
}

function playWinSound() {
  return;   // sound removed
  if (!sfxEnabled) return;
  try {
    const ctx = getAudioCtx();
    // Bright ascending fanfare: C E G C
    const melody = [523,659,784,1047,1319];
    melody.forEach((freq,i) => {
      const t = ctx.currentTime + i*0.09;
      const o = ctx.createOscillator(); o.type='triangle'; o.frequency.value=freq;
      const g = ctx.createGain(); g.gain.setValueAtTime(0.14,t); g.gain.exponentialRampToValueAtTime(0.001,t+0.28);
      o.connect(g); g.connect(ctx.destination); o.start(t); o.stop(t+0.3);
    });
  } catch(e) {}
}

// ── MUSIC ─────────────────────────────────────────────────────────────────────

function startMusic() {
  if (!musicEnabled) return;
  stopMusic();
  try {
    const ctx = getAudioCtx();

    const masterGain = ctx.createGain();
    masterGain.gain.value = 0.08;
    masterGain.connect(ctx.destination);
    musicGain = masterGain;

    // === Las Vegas swing feel: 126 BPM, Bb major ===
    const BPM = 126;
    const B = 60 / BPM;           // one beat = ~0.476s
    const bar = B * 4;             // one bar  = ~1.905s

    // Chord voicings (swing jazz in Bb major)
    // Bb6/9  →  Gm7  →  Cm7  →  F9  (classic I–vi–ii–V turnaround)
    const chordVoicings = [
      [116.5, 155.6, 174.6, 233.1, 311.1],  // Bb6/9
      [98.0,  146.8, 196.0, 220.0, 293.7],   // Gm7
      [130.8, 155.6, 196.0, 261.6, 329.6],   // Cm7
      [87.3,  138.6, 174.6, 207.7, 277.2],   // F9
    ];

    // Walking bass lines (one note per beat, root-based)
    const bassLines = [
      [58.3, 65.4, 69.3, 77.8],   // Bb walk
      [49.0, 55.0, 61.7, 65.4],   // Gm walk
      [65.4, 73.4, 77.8, 87.3],   // Cm walk
      [43.7, 49.0, 55.0, 58.3],   // F walk
    ];

    // Swing rhythm for chords: beats 2 & 4 (comping)
    const compBeats = [1, 3];     // 0-indexed beats in the bar

    function noteOn(freq, startT, dur, vol, type='sine') {
      try {
        const o = ctx.createOscillator(); o.type = type; o.frequency.value = freq;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0, startT);
        g.gain.linearRampToValueAtTime(vol, startT + 0.015);
        g.gain.setValueAtTime(vol, startT + dur * 0.75);
        g.gain.linearRampToValueAtTime(0, startT + dur);
        o.connect(g); g.connect(masterGain);
        o.start(startT); o.stop(startT + dur + 0.02);
        musicNodes.push(o);
      } catch(e) {}
    }

    function scheduleHiHat(startT, numBars) {
      try {
        const steps = numBars * 8; // 8th notes
        for (let i = 0; i < steps; i++) {
          const t0 = startT + i * (B / 2);
          // Swing: every odd 8th note slightly delayed
          const swingT = i % 2 === 1 ? t0 + B * 0.05 : t0;
          const bufSz = Math.floor(ctx.sampleRate * 0.025);
          const hbuf = ctx.createBuffer(1, bufSz, ctx.sampleRate);
          const d = hbuf.getChannelData(0);
          for (let j = 0; j < bufSz; j++) d[j] = (Math.random()*2-1) * Math.pow(1-j/bufSz,2.5);
          const src = ctx.createBufferSource(); src.buffer = hbuf;
          const hpf = ctx.createBiquadFilter(); hpf.type='highpass'; hpf.frequency.value=9000;
          const hg = ctx.createGain();
          // Accent on beats 1 & 3, lighter elsewhere
          const onBeat = i%4===0 || i%4===2;
          hg.gain.value = onBeat ? 0.055 : 0.025;
          src.connect(hpf); hpf.connect(hg); hg.connect(masterGain);
          src.start(swingT);
          musicNodes.push(src);
        }
      } catch(e) {}
    }

    function scheduleKick(startT, numBars) {
      // Kick on beat 1 of each bar
      for (let b = 0; b < numBars; b++) {
        const t0 = startT + b * bar;
        const o = ctx.createOscillator(); o.type = 'sine';
        o.frequency.setValueAtTime(90, t0);
        o.frequency.exponentialRampToValueAtTime(35, t0 + 0.09);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.45, t0);
        g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.12);
        o.connect(g); g.connect(masterGain);
        o.start(t0); o.stop(t0 + 0.15);
        musicNodes.push(o);
      }
    }

    function scheduleSnare(startT, numBars) {
      // Snare on beats 2 & 4
      for (let b = 0; b < numBars; b++) {
        [1, 3].forEach(beat => {
          const t0 = startT + b * bar + beat * B;
          const bufSz = Math.floor(ctx.sampleRate * 0.09);
          const sbuf = ctx.createBuffer(1, bufSz, ctx.sampleRate);
          const sd = sbuf.getChannelData(0);
          for (let j = 0; j < bufSz; j++) sd[j] = (Math.random()*2-1) * Math.pow(1-j/bufSz,1.2);
          const ssrc = ctx.createBufferSource(); ssrc.buffer = sbuf;
          const bpf = ctx.createBiquadFilter(); bpf.type='bandpass'; bpf.frequency.value=2200; bpf.Q.value=0.5;
          const sg = ctx.createGain(); sg.gain.value = 0.18;
          ssrc.connect(bpf); bpf.connect(sg); sg.connect(masterGain);
          ssrc.start(t0);
          musicNodes.push(ssrc);
          // Snare tone
          const so = ctx.createOscillator(); so.type='sine'; so.frequency.value=185;
          const stg = ctx.createGain(); stg.gain.setValueAtTime(0.08,t0); stg.gain.exponentialRampToValueAtTime(0.001,t0+0.05);
          so.connect(stg); stg.connect(masterGain); so.start(t0); so.stop(t0+0.06);
          musicNodes.push(so);
        });
      }
    }

    function scheduleBar(barIndex, startT, chord, bass) {
      // Comp chords on beats 2 & 4 (swing)
      compBeats.forEach(beat => {
        const t0 = startT + beat * B;
        chord.forEach(freq => noteOn(freq, t0, B * 0.55, 0.022 / chord.length, 'sine'));
      });
      // Walking bass: one note per beat, triangle wave
      bass.forEach((freq, i) => {
        const t0 = startT + i * B;
        noteOn(freq, t0, B * 0.82, 0.28, 'triangle');
      });
      // Simple melody hint (lead note from chord on beat 1 and 3)
      [0, 2].forEach((beat, j) => {
        const t0 = startT + beat * B + (beat===2 ? B*0.05 : 0); // swing feel on beat 3
        const melFreq = chord[chord.length-1] * (j===0 ? 2 : 1.5); // top chord note
        noteOn(melFreq, t0, B * 0.4, 0.018, 'sine');
      });
    }

    const LOOP_BARS = chordVoicings.length; // 4 bars

    function scheduleLoop(startT) {
      if (!musicEnabled) return;
      const loopDur = LOOP_BARS * bar;

      for (let i = 0; i < LOOP_BARS; i++) {
        scheduleBar(i, startT + i * bar, chordVoicings[i], bassLines[i]);
      }
      scheduleHiHat(startT, LOOP_BARS);
      scheduleKick(startT, LOOP_BARS);
      scheduleSnare(startT, LOOP_BARS);

      // Schedule next loop slightly before this one ends
      musicLoopTimer = setTimeout(() => {
        if (musicEnabled) scheduleLoop(ctx.currentTime + 0.15);
      }, (loopDur - 0.5) * 1000);
    }

    scheduleLoop(ctx.currentTime + 0.05);
  } catch(e) { console.warn('Music error:', e); }
}

function stopMusic() {
  if (musicLoopTimer) { clearTimeout(musicLoopTimer); musicLoopTimer = null; }
  musicNodes.forEach(n => { try { n.stop(); } catch(e) {} });
  musicNodes = [];
  if (musicGain) { try { musicGain.disconnect(); } catch(e){} musicGain = null; }
}

function toggleSfx() {
  sfxEnabled = !sfxEnabled;
  RC.paintAudioBtn(document.getElementById('pk-sfx-btn'), sfxEnabled, 'sfx');
  if (sfxEnabled) playChipSound();
}

function toggleMusic() {
  musicEnabled = !musicEnabled;
  RC.paintAudioBtn(document.getElementById('pk-music-btn'), musicEnabled, 'music');
  if (musicEnabled) startMusic();
  else stopMusic();
}

// ==================== INIT ====================
updateUI();

window.addEventListener('rc:reset', function(){ pokerStats = {}; txHistory = []; });
window.RCG = window.RCG || {};
window.RCG['poker'] = { openBalanceModal, closeBalanceModal, closeBMOnBg, renderBalanceModal, recordTx, saveBalance, updateUI, fmtMoney, showTab, createDeck, draw, renderCards, revealBotCards, evaluateHand, compareHands, evaluateUltimate, setResult, updateCombo, updateStakeBar, clearActions, lockActions, showActions, appendCards, startGame, playerMove, foldGame, finishGame, showNewGameBtn, savePokerStats, resetStats, showToast, getAudioCtx, playCardSound, playChipSound, playWinSound, startMusic, stopMusic, toggleSfx, toggleMusic };
window.RCG['poker'].__bal = function () { return casinoBalance; };
window.RCG['poker'].__bal_set = function (v) { casinoBalance = v; };
window.RCG['poker'].destroy = function () {
  try { if (typeof stopMusic === 'function') stopMusic(); } catch (e) {}
  try { if (musicEnabled) { musicEnabled = false; RC.paintAudioBtn(document.getElementById('pk-music-btn'), false, 'music'); } } catch (e) {}
  if (stage === 'done') {
    playerCards=[]; botCards=[]; flop=[]; turn=[]; river=[];
    bbBet=0; anteBet=0; tripsBet=0; ultimateBet=0; currentPlayBet=0; stage='';
    renderCards('playerCards',[],'deal');
    renderCards('botCards',[],'deal');
    renderCards('tableCards',[],'deal');
    document.getElementById('pk-playerCombo').textContent='';
    document.getElementById('pk-dealerCombo').textContent='';
    document.getElementById('pk-resultBox').innerHTML='';
    clearActions(); updateStakeBar(); updateUI();
  }
};
})();
