// The Clean Pass page: its screens and buttons, and keeping progress in the browser's storage.
// The study rules are in study.js and the questions in content.js.

(() => {
const { TOPICS, BANK, FLAWS, PASS, ITEMS, TKEYS, esc, rnd,
  load, grade, repaired, mastery, acc, overall, dueCount, newCount, rank, bumpStreak,
  buildRun, buildMock, buildDeck, PICTURED, inst } = CleanPassStudy;
const app=document.getElementById('app');

/* ---------- progress, kept on this device ---------- */
const KEY='cleanpass-v1';
let stored=null;
try{stored=localStorage.getItem(KEY)}catch(e){}
const S=load(stored);
function save(){
  S.ts=Date.now();
  try{localStorage.setItem(KEY,JSON.stringify(S))}catch(e){}
}

/* ---------- joint picture ---------- */
function jointSVG(segs,cur){
  const n=segs.length,W=360,x0=10,w=(W-20)/n;let s='';
  segs.forEach((st,i)=>{const x=x0+i*w;
    if(st==='clean'||st==='fixed'||st==='flaw'){
      s+=`<rect x="${x+.5}" y="38" width="${w-1}" height="16" rx="7" fill="url(#bead)"/>`;
      for(let r=0;r<3;r++)s+=`<path d="M${x+w*(.2+r*.28)} 40 q${w*.12} 6 0 12" stroke="#5a4a3e" stroke-width="1.2" fill="none" opacity=".7"/>`;
      if(st==='flaw')s+=`<circle cx="${x+w/2}" cy="46" r="3.2" fill="#ff6363"/><circle cx="${x+w/2-5}" cy="43" r="1.8" fill="#ff6363"/><circle cx="${x+w/2+5}" cy="49" r="1.6" fill="#ff6363"/>`;
      if(st==='fixed')s+=`<rect x="${x+2}" y="36" width="${w-4}" height="20" rx="8" fill="none" stroke="#7aa8ff" stroke-width="2"/>`;
    }
  });
  let arc='';if(cur!=null&&cur<n){const cx=x0+cur*w+w/2;arc=`<g class="arcglow"><circle cx="${cx}" cy="46" r="16" fill="url(#glow)"/><circle cx="${cx}" cy="46" r="4.5" fill="#fff"/></g><path d="M${cx} 6 V38" stroke="#cfd6dd" stroke-width="5" stroke-linecap="round"/><path d="M${cx} 30 V40" stroke="#8a7d70" stroke-width="2.5"/>`}
  return `<svg class="plate" viewBox="0 0 360 92" aria-hidden="true"><defs>
  <linearGradient id="pl" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#7d8894"/><stop offset="1" stop-color="#4c5660"/></linearGradient>
  <linearGradient id="bead" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#e9d3b8"/><stop offset=".45" stop-color="#b99c82"/><stop offset="1" stop-color="#6e5d52"/></linearGradient>
  <radialGradient id="glow"><stop offset="0" stop-color="#ffffff"/><stop offset=".35" stop-color="#9be0ff" stop-opacity=".9"/><stop offset="1" stop-color="#9be0ff" stop-opacity="0"/></radialGradient></defs>
  <rect x="0" y="12" width="360" height="30" rx="3" fill="url(#pl)"/><rect x="0" y="50" width="360" height="30" rx="3" fill="url(#pl)"/>
  <rect x="0" y="40" width="360" height="12" fill="#2a2f35"/>${s}${arc}</svg>`;
}

/* ---------- views ---------- */
let view='home',R=null,timerId=null;
function setStreak(){document.getElementById('streakN').textContent=S.streak||0}
function home(){
  view='home';clearInterval(timerId);setStreak();
  const d=dueCount(S),nw=newCount(S),rk=rank(S),ov=Math.round(overall(S)*100);
  const segs=Array.from({length:12},(_,i)=>i<Math.round(overall(S)*12)?'clean':'empty');
  const lvl=rk.next?Math.min(100,(S.xp-rk.from)/(rk.next[0]-rk.from)*100):100;
  const tl=TKEYS.map(t=>({t,m:mastery(S,t)})).sort((a,b)=>a.m-b.m);
  app.innerHTML=`
  <section class="hero">
    <h2>Lay a clean pass</h2>
    <p>Each question is a stretch of weld. Miss one and it leaves a flaw you repair before inspection.</p>
    ${jointSVG(segs,Math.min(11,Math.round(overall(S)*12)))}
    <div class="stats">
      <span class="chip">Due today <b>${d}</b></span>
      <span class="chip">Seen <b>${ITEMS.length-nw} of ${ITEMS.length}</b></span>
      <span class="chip">Mastery <b>${ov}%</b></span>
    </div>
    <button class="btn hot" id="go">Strike an arc · 12 questions</button>
  </section>
  <div class="card">
    <div style="display:flex;justify-content:space-between;gap:8px;align-items:baseline"><b>${esc(rk.name)}</b><span class="small mut">${S.xp} XP${rk.next?` · ${rk.next[0]-S.xp} to ${esc(rk.next[1])}`:''}</span></div>
    <div class="lvl"><i style="width:${lvl}%"></i></div>
  </div>
  <button class="btn deckbtn" id="cards" style="margin-top:10px"><span class="deckart" aria-hidden="true"><svg viewBox="0 0 60 40"><path d="M10 18 H52 M10 18 L3 34 M24 18 V30 L36 18" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg></span><span>Symbol flashcards<br><span class="small mut" style="font-weight:500">${PICTURED.length} drawn welding symbols · flip and rate yourself</span></span></button>
  <div class="row" style="margin-top:10px">
    <button class="btn" id="mock">Mock Part A<br><span class="small mut" style="font-weight:500">25 questions · 20 min</span></button>
    <button class="btn" id="rep">Inspection report<br><span class="small mut" style="font-weight:500">Your weak spots</span></button>
  </div>
  <h3 class="sec">Drill a topic</h3>
  <div class="topics">${tl.map(({t,m})=>`<button class="tp" data-t="${t}"><span class="nm">${esc(TOPICS[t])}</span><span class="pct">${Math.round(m*100)}%</span><span class="bar${m<.3&&S.c&&Object.keys(S.c).length?' low':''}"><i style="width:${Math.max(2,m*100)}%"></i></span></button>`).join('')}</div>
  <details><summary>How Clean Pass helps you study</summary><ul>
   <li>You answer from memory before you see anything, which builds stronger recall than rereading.</li>
   <li>Questions you get right come back after 1, 3, 7, 14 and 30 days. Misses come back the same day.</li>
   <li>Topics are mixed in each run, and your weakest topics get more new questions.</li>
   <li>Every answer explains why, so a miss teaches the right fact on the spot.</li>
   <li>A run passes inspection at 72%, the score AWS requires on each exam part.</li>
  </ul></details>
  <details><summary>What's covered, and what isn't</summary><ul>
   <li>Part A (Fundamentals) topics, using ${BANK.length} written questions, ${PICTURED.length} drawn welding symbol cards, and symbol and math problems that change every time.</li>
   <li>Not covered yet: Part C, which is an open-book test in the code book you choose, and Part B, the hands-on practical.</li>
   <li>Questions marked "Check your edition" depend on a code or regulation. Confirm them against the edition you'll be tested on.</li>
   <li>All questions are original study material, not real exam questions, and Clean Pass isn't affiliated with the American Welding Society.</li>
  </ul></details>
  <p class="foot">Progress is saved on this device.</p>`;
  document.getElementById('go').onclick=()=>startRun(null);
  document.getElementById('cards').onclick=startCards;
  document.getElementById('mock').onclick=startMock;
  document.getElementById('rep').onclick=report;
  app.querySelectorAll('.tp').forEach(b=>b.onclick=()=>startRun(b.dataset.t));
  if(!S.intro&&!document.querySelector('.overlay'))intro();
  window.scrollTo(0,0);
}
function intro(){
  const o=document.createElement('div');o.className='overlay';
  o.innerHTML=`<div class="card" role="dialog" aria-modal="true" aria-labelledby="ih"><h2 id="ih" style="font-size:32px">Welcome, inspector</h2>
  <p class="mut">Clean Pass helps you study for the Certified Welding Inspector exam a few minutes at a time.</p>
  <ol><li><b>Answer to weld.</b> Each right answer lays a clean stretch of bead.</li>
  <li><b>Misses leave flaws.</b> Read why, then repair every flaw at the end of the run.</li>
  <li><b>Pass inspection at 72%.</b> Come back daily; the game brings questions back right before you'd forget them.</li></ol>
  <button class="btn hot" id="ok">Start my first pass</button></div>`;
  document.body.appendChild(o);
  o.querySelector('#ok').onclick=()=>{S.intro=true;save();o.remove();startRun(null)};
  o.querySelector('#ok').focus();
}

function startRun(topic){
  const items=buildRun(S,12,topic);
  if(!items.length)return home();
  R={mode:'run',topic,q:items.map(inst),i:0,segs:items.map(()=> 'empty'),first:[],repair:[],phase:'weld',xp:0};
  ask();
}
function startMock(){
  R={mode:'mock',q:buildMock(25).map(inst),i:0,ans:[],end:Date.now()+20*60*1000};
  ask();
  timerId=setInterval(tick,1000);
}
/* ---------- symbol flashcards ---------- */
// A deck of ten drawn symbols. You answer in your head, flip the card, and say whether you had it.
// A miss comes round once more at the end of the deck.
function startCards(){
  const items=buildDeck(S,10);
  if(!items.length)return home();
  R={mode:'cards',q:items.map(inst),i:0,n:items.length,known:0,missed:[],again:false,xp:0};
  card();
}
function card(){
  view='card';
  const Q=R.q[R.i];
  app.innerHTML=`
  <div class="runhead"><button class="x" id="quit" aria-label="Leave this deck">×</button><span class="t">${R.again?'Second look · ':''}Card ${R.i+1} of ${R.q.length}</span><span class="chip">${esc(TOPICS.sym)}</span></div>
  <div class="dots" aria-hidden="true">${R.q.map((_,i)=>`<i class="${i<R.i?'on':i===R.i?'cur':''}"></i>`).join('')}</div>
  <div class="fc" id="fc">${Q.svg}<p class="q">${esc(Q.q)}</p><div id="fcback"></div></div>
  <div class="next" id="act"><button class="btn hot" id="flip">Show answer</button><p class="small mut" style="text-align:center;margin:8px 0 0">Say your answer first, then flip.</p></div>`;
  document.getElementById('quit').onclick=quit;
  const f=document.getElementById('flip');f.onclick=flip;f.focus({preventScroll:true});
  window.scrollTo(0,0);
}
function flip(){
  const Q=R.q[R.i];if(Q.shown)return;Q.shown=true;
  document.getElementById('fc').classList.add('flipped');
  document.getElementById('fcback').innerHTML=`<div class="ans"><span class="small mut">Answer</span><h3>${esc(Q.opts[Q.right])}</h3><p>${esc(Q.e)}</p></div>`;
  document.getElementById('act').innerHTML=`<div class="row"><button class="btn no" id="no"><span class="k">1</span>Missed it</button><button class="btn yes" id="yes"><span class="k">2</span>Got it</button></div>`;
  document.getElementById('no').onclick=()=>rate(false);
  document.getElementById('yes').onclick=()=>rate(true);
  document.getElementById('yes').focus({preventScroll:true});
  document.getElementById('fcback').scrollIntoView({behavior:matchMedia('(prefers-reduced-motion:reduce)').matches?'auto':'smooth',block:'nearest'});
}
function rate(ok){
  const Q=R.q[R.i];if(!Q.shown||Q.rated)return;Q.rated=true;
  if(!R.again){grade(S,Q.item.id,ok);if(ok){R.known++;R.xp+=5}else R.missed.push(Object.assign({},Q,{shown:false,rated:false}))}
  else if(ok){repaired(S,Q.item.id);R.xp+=2}
  save();R.i++;
  if(R.i>=R.q.length){
    if(!R.again&&R.missed.length){R.again=true;R.q=R.missed.slice();R.i=0}
    else return cardsDone();
  }
  card();
}
function cardsDone(){
  view='done';
  S.xp+=R.xp;bumpStreak(S);save();setStreak();
  const all=R.known===R.n;
  app.innerHTML=`
  <div style="text-align:center;padding-top:16px">
    <div class="big">${R.known} / ${R.n}</div>
    <p class="mut" style="margin:6px 0 0">${all?'You knew every symbol in this deck.':'symbols known on the first look. The rest come back today.'}</p>
  </div>
  <div class="kv"><div><b>${Math.round(mastery(S,'sym')*100)}%</b><span>Symbols mastery</span></div><div><b>+${R.xp}</b><span>XP</span></div><div><b>${S.streak}</b><span>Day streak</span></div></div>
  ${R.missed.length?`<h3 class="sec">Symbols to look at again</h3><div class="miss">${R.missed.map(m=>`<div class="card">${m.svg}<p><b>${esc(m.q)}</b></p><p class="mut">${esc(m.opts[m.right])}</p></div>`).join('')}</div>`:''}
  <div class="row" style="margin-top:14px"><button class="btn" id="home">Home</button><button class="btn hot" id="again" style="font-size:16px">Another deck</button></div>`;
  R=null;
  document.getElementById('home').onclick=home;
  document.getElementById('again').onclick=startCards;
  window.scrollTo(0,0);
}
function tick(){
  if(!R||R.mode!=='mock')return clearInterval(timerId);
  const left=Math.max(0,R.end-Date.now());const el=document.getElementById('tm');
  if(el)el.textContent=`${Math.floor(left/60000)}:${String(Math.floor(left/1000)%60).padStart(2,'0')}`;
  if(!left){clearInterval(timerId);mockDone()}
}
function cur(){return R.phase==='repair'?R.repair[R.i]:R.q[R.i]}
function ask(){
  view='q';
  const Q=cur();const mock=R.mode==='mock';
  const total=mock?R.q.length:(R.phase==='repair'?R.repair.length:R.q.length);
  const label=mock?`Question ${R.i+1} of ${total}`:R.phase==='repair'?`Repair ${R.i+1} of ${total}`:`Segment ${R.i+1} of ${total}`;
  const segIdx=R.phase==='repair'?Q.seg:R.i;
  app.innerHTML=`
  <div class="runhead"><button class="x" id="quit" aria-label="Leave this run">×</button><span class="t">${label}${mock?' · <span class="timer" id="tm"></span> left':''}</span><span class="chip">${esc(TOPICS[Q.item.t])}</span></div>
  ${mock?'':`<div class="joint">${jointSVG(R.segs,segIdx)}</div>`}
  <div>${R.phase==='repair'?'<span class="tag rp">Repair pass</span>':''}${Q.f?'<span class="tag ed">Check your edition</span>':''}</div>
  ${Q.svg}
  <p class="q">${esc(Q.q)}</p>
  <div class="opts">${Q.opts.map((o,i)=>`<button class="opt" data-i="${i}"><span class="k">${i+1}</span><span>${esc(o)}</span></button>`).join('')}</div>
  <div id="fb"></div>`;
  if(mock)tick();
  document.getElementById('quit').onclick=quit;
  app.querySelectorAll('.opt').forEach(b=>b.onclick=()=>answer(+b.dataset.i));
  window.scrollTo(0,0);
}
function quit(){
  const o=document.createElement('div');o.className='overlay';
  o.innerHTML=`<div class="card" role="dialog" aria-modal="true"><h2 style="font-size:28px">Leave this ${R.mode==='mock'?'mock exam':R.mode==='cards'?'deck':'run'}?</h2><p class="mut">Answers you've already given still count toward your reviews.</p><div class="row"><button class="btn" id="stay">Keep going</button><button class="btn hot" id="leave" style="font-size:16px">Leave</button></div></div>`;
  document.body.appendChild(o);
  o.querySelector('#stay').onclick=()=>o.remove();
  o.querySelector('#leave').onclick=()=>{o.remove();R=null;save();home()};
  o.querySelector('#stay').focus();
}
function answer(k){
  const Q=cur();if(Q.done)return;Q.done=true;
  const ok=k===Q.right;
  const btns=app.querySelectorAll('.opt');btns.forEach(b=>b.disabled=true);
  if(R.mode==='mock'){grade(S,Q.item.id,ok);R.ans.push({Q,k,ok});save();R.i++;if(R.i>=R.q.length){clearInterval(timerId);mockDone()}else ask();return}
  btns[Q.right].classList.add('right');if(!ok)btns[k].classList.add('wrong');
  let head,msg='';
  if(R.phase==='weld'){
    grade(S,Q.item.id,ok);
    if(ok){R.segs[R.i]='clean';R.xp+=10;R.first.push(true);head=rnd(['Clean bead','Good fusion','Smooth pass','Sound weld'])}
    else{const fl=rnd(FLAWS);R.segs[R.i]='flaw';R.first.push(false);R.repair.push(Object.assign(inst(Q.item),{seg:R.i,flaw:fl}));head=`${fl} in segment ${R.i+1}`;msg='<p class="mut small">This question comes back in the repair pass at the end.</p>'}
  }else{
    if(ok){R.segs[Q.seg]='fixed';R.xp+=5;repaired(S,Q.item.id);head='Repaired';msg='<p class="mut small">Ground out and rewelded. You\'ll see this one again tomorrow.</p>'}
    else{head='Still flawed';msg='<p class="mut small">It stays in your reviews for today.</p>'}
  }
  save();
  const last=R.phase==='weld'?R.i===R.q.length-1&&!R.repair.length:R.i===R.repair.length-1;
  const nextLabel=R.phase==='weld'&&R.i===R.q.length-1&&R.repair.length?`Start repair pass (${R.repair.length})`:last?'Call for inspection':'Next';
  const fb=document.getElementById('fb');
  fb.innerHTML=`<div class="fb ${ok?'good':'badf'}"><h3>${esc(head)}</h3>${ok?'':`<p><b>Answer:</b> ${esc(Q.opts[Q.right])}</p>`}<p>${esc(Q.e)}</p>${msg}</div>
  <div class="next"><button class="btn hot" id="nx">${nextLabel}</button></div>`;
  if(R.phase==='weld'||R.phase==='repair'){const j=app.querySelector('.joint');if(j)j.innerHTML=jointSVG(R.segs,null)}
  const nx=document.getElementById('nx');nx.onclick=next;nx.focus({preventScroll:true});
  fb.scrollIntoView({behavior:matchMedia('(prefers-reduced-motion:reduce)').matches?'auto':'smooth',block:'nearest'});
}
function next(){
  R.i++;
  if(R.phase==='weld'&&R.i>=R.q.length){if(R.repair.length){R.phase='repair';R.i=0}else return runDone()}
  if(R.phase==='repair'&&R.i>=R.repair.length)return runDone();
  ask();
}
function runDone(){
  view='done';
  const clean=R.first.filter(Boolean).length,n=R.first.length,p=clean/n,pass=p>=PASS;
  const before=rank(S).name;
  if(pass)R.xp+=20;
  S.xp+=R.xp;S.runs++;bumpStreak(S);save();setStreak();
  const after=rank(S).name;
  const misses=R.repair;
  app.innerHTML=`
  <div style="text-align:center;padding-top:12px">
   <div class="joint">${jointSVG(R.segs,null)}</div>
   <div class="stamp ${pass?'acc':'rej'}">${pass?'ACCEPT':'REJECT'}</div>
   <p class="mut" style="margin:4px 0 0">${pass?'This pass clears the 72% line each exam part requires.':'Under the 72% line each exam part requires. The repairs still count toward learning.'}</p>
  </div>
  <div class="kv"><div><b>${Math.round(p*100)}%</b><span>Clean first try</span></div><div><b>+${R.xp}</b><span>XP</span></div><div><b>${S.streak}</b><span>Day streak</span></div></div>
  ${after!==before?`<div class="card" style="text-align:center;border-color:var(--arc)"><b>Promoted to ${esc(after)}</b></div>`:''}
  ${misses.length?`<h3 class="sec">Flaws you repaired</h3><div class="miss">${misses.map(m=>`<div class="card"><span class="tag">${esc(m.flaw)}</span><span class="small mut">${esc(TOPICS[m.item.t])}</span><p><b>${esc(m.q)}</b></p><p class="mut">${esc(m.opts[m.right])}</p></div>`).join('')}</div>`:'<p class="card" style="text-align:center">No flaws this pass. Nicely done.</p>'}
  <div class="row" style="margin-top:14px"><button class="btn" id="home">Home</button><button class="btn hot" id="again" style="font-size:16px">Another pass</button></div>`;
  const topic=R.topic;R=null;
  document.getElementById('home').onclick=home;
  document.getElementById('again').onclick=()=>startRun(topic);
  window.scrollTo(0,0);
}
function mockDone(){
  view='done';
  const n=R.q.length,answered=R.ans.length,right=R.ans.filter(a=>a.ok).length,p=right/n,pass=p>=PASS;
  const byT={};for(const Q of R.q){const t=Q.item.t;byT[t]=byT[t]||{n:0,k:0}}for(const a of R.ans){byT[a.Q.item.t].n++;if(a.ok)byT[a.Q.item.t].k++}
  for(const Q of R.q.slice(answered))byT[Q.item.t].n++;
  S.mocks=(S.mocks||[]).concat({at:Date.now(),score:Math.round(p*100)}).slice(-20);
  if(answered){S.xp+=right*4;bumpStreak(S)}save();setStreak();
  const misses=R.ans.filter(a=>!a.ok);
  app.innerHTML=`
  <div style="text-align:center;padding-top:16px">
    <div class="big">${right} / ${n}</div>
    <div class="stamp ${pass?'acc':'rej'}">${pass?'PASS':'NOT YET'}</div>
    <p class="mut" style="margin:4px 0 0">${Math.round(p*100)}% against a 72% passing line.${answered<n?` Time ran out with ${n-answered} unanswered, scored as wrong.`:''}</p>
  </div>
  <h3 class="sec">By topic</h3>
  <div class="topics">${Object.entries(byT).sort((a,b)=>a[1].k/a[1].n-b[1].k/b[1].n).map(([t,v])=>`<div class="tp" style="cursor:default"><span class="nm">${esc(TOPICS[t])}</span><span class="pct">${v.k}/${v.n}</span><span class="bar${v.k/v.n<PASS?' low':''}"><i style="width:${Math.max(2,v.k/v.n*100)}%"></i></span></div>`).join('')}</div>
  ${misses.length?`<h3 class="sec">Review your misses</h3><div class="miss">${misses.map(a=>`<div class="card"><span class="small mut">${esc(TOPICS[a.Q.item.t])}</span><p><b>${esc(a.Q.q)}</b></p><p style="color:var(--bad)">You chose: ${esc(a.Q.opts[a.k])}</p><p style="color:var(--ok)">Answer: ${esc(a.Q.opts[a.Q.right])}</p><p class="mut">${esc(a.Q.e)}</p></div>`).join('')}</div>`:''}
  <div class="row" style="margin-top:14px"><button class="btn" id="home">Home</button><button class="btn hot" id="again" style="font-size:16px">Drill my misses</button></div>`;
  R=null;
  document.getElementById('home').onclick=home;
  document.getElementById('again').onclick=()=>startRun(null);
  window.scrollTo(0,0);
}
function report(){
  view='report';
  const rows=TKEYS.map(t=>{const its=ITEMS.filter(i=>i.t===t);return{t,m:mastery(S,t),a:acc(S,t),seen:its.filter(i=>S.c[i.id]).length,tot:its.length,strong:its.filter(i=>S.c[i.id]&&S.c[i.id].b>=3).length}}).sort((a,b)=>a.m-b.m);
  const learned=ITEMS.filter(i=>S.c[i.id]&&S.c[i.id].b>=3).length;
  const last=(S.mocks||[]).slice(-5);
  app.innerHTML=`
  <div class="runhead"><button class="x" id="back" aria-label="Back">‹</button><span class="t">Inspection report</span></div>
  <h2 style="font-size:36px;margin:6px 0 4px">${Object.keys(S.c).length ? `${learned} of ${ITEMS.length} questions locked in` : 'No reviews yet'}</h2>
  <p class="mut" style="margin:0 0 12px">A question counts as locked in once you've answered it right three times in a row on spaced reviews. Weakest topics are listed first.</p>
  <div class="kv"><div><b>${Math.round(overall(S)*100)}%</b><span>Mastery</span></div><div><b>${dueCount(S)}</b><span>Due today</span></div><div><b>${last.length?last[last.length-1].score+'%':'–'}</b><span>Last mock</span></div></div>
  <div class="topics">${rows.map(r=>`<button class="tp" data-t="${r.t}"><span class="nm">${esc(TOPICS[r.t])}<br><span class="small mut" style="font-weight:400">${r.seen}/${r.tot} seen · ${r.a==null?'no answers yet':Math.round(r.a*100)+'% right'}</span></span><span class="pct">${Math.round(r.m*100)}%</span><span class="bar${r.seen&&r.m<.3?' low':''}"><i style="width:${Math.max(2,r.m*100)}%"></i></span></button>`).join('')}</div>
  <p class="small mut">Tap a topic to drill it.</p>
  ${last.length?`<h3 class="sec">Recent mock exams</h3><div class="topics">${last.map(m=>`<div class="tp" style="cursor:default"><span class="nm">${new Date(m.at).toLocaleDateString(undefined,{month:'short',day:'numeric'})}</span><span class="pct" style="color:${m.score>=72?'var(--ok)':'var(--bad)'}">${m.score}%</span><span class="bar"><i style="width:${m.score}%"></i></span></div>`).join('')}</div>`:''}
  <button class="btn" id="back2" style="margin-top:16px">Back home</button>`;
  document.getElementById('back').onclick=home;document.getElementById('back2').onclick=home;
  app.querySelectorAll('button.tp').forEach(b=>b.onclick=()=>startRun(b.dataset.t));
  window.scrollTo(0,0);
}
document.addEventListener('keydown',e=>{
  if(document.querySelector('.overlay'))return;
  if(view==='card'&&(e.key==='1'||e.key==='2')){const b=document.getElementById(e.key==='1'?'no':'yes');if(b)b.click()}
  if(view==='q'&&/^[1-4]$/.test(e.key)){const b=app.querySelector(`.opt[data-i="${+e.key-1}"]`);if(b&&!b.disabled)b.click()}
});
home();
})();
