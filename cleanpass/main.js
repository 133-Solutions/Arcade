// The Clean Pass page: its screens and buttons, and keeping progress in the browser's storage.
// The study rules are in study.js, the questions in content.js, the inspection rounds in inspect.js and their drawings in bench.js.

(() => {
const { TOPICS, BANK, PASS, ITEMS, TKEYS, esc, shuf,
  load, grade, repaired, mastery, acc, overall, dueCount, newCount, rank, bumpStreak,
  buildRun, buildMock, buildDeck, PICTURED, inst } = CleanPassStudy;
const { weldRound, filmRound } = CleanPassInspect;
const { weldSVG, weld3D, film } = CleanPassBench;
const app=document.getElementById('app');
const calm=()=>window.matchMedia&&matchMedia('(prefers-reduced-motion:reduce)').matches;

/* ---------- progress, kept on this device ---------- */
const KEY='cleanpass-v1';
let stored=null;
try{stored=localStorage.getItem(KEY)}catch(e){}
const S=load(stored);
if(!S.best||typeof S.best!=='object')S.best={};
function save(){
  S.ts=Date.now();
  try{localStorage.setItem(KEY,JSON.stringify(S))}catch(e){}
}

/* ---------- shared pieces ---------- */
let view='home',R=null,timerId=null,drop3D=null;
function leaveScreen(){clearInterval(timerId);timerId=null;if(drop3D){drop3D();drop3D=null}}
function setStreak(){document.getElementById('streakN').textContent=S.streak||0}
const head=(label,chip)=>`<div class="runhead"><button class="x" id="quit" aria-label="Leave">×</button><span class="t">${label}</span>${chip?`<span class="chip">${esc(chip)}</span>`:''}</div>`;
// One mark per question: done ones lit (green right, red wrong), the current one orange.
const dots=(marks,cur,n)=>`<div class="dots" aria-hidden="true">${Array.from({length:n},(_,i)=>`<i class="${i<marks.length?(marks[i]?'ok':'no'):i===cur?'cur':''}"></i>`).join('')}</div>`;
const scrollTo=el=>el.scrollIntoView({behavior:calm()?'auto':'smooth',block:'nearest'});
const ART={
  review:'<path d="M8 12h28M8 20h28M8 28h18" stroke="currentColor" stroke-width="3" stroke-linecap="round" fill="none"/><path d="M30 27l4 4 7-8" stroke="#5fd38d" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" fill="none"/>',
  cards:'<rect x="5" y="6" width="38" height="28" rx="4" fill="#f4f1ea"/><path d="M12 20H38M12 20L8 30M22 20V29L31 20" fill="none" stroke="#1a1d21" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>',
  weld:'<path d="M4 28h40v8H4z" fill="#8f9aa6"/><path d="M14 4h8v24h-8z" fill="#8f9aa6"/><path d="M22 14v14h14z" fill="#e0b98f"/>',
  film:'<rect x="3" y="7" width="42" height="26" rx="3" fill="#0d0f11"/><rect x="3" y="15" width="42" height="10" fill="#9aa1a7"/><circle cx="20" cy="20" r="2.2" fill="#0d0f11"/><circle cx="26" cy="22" r="1.5" fill="#0d0f11"/><circle cx="29" cy="18" r="1.8" fill="#0d0f11"/>',
  sprint:'<circle cx="24" cy="22" r="13" fill="none" stroke="currentColor" stroke-width="3"/><path d="M24 22V13M20 4h8" stroke="currentColor" stroke-width="3" stroke-linecap="round"/><path d="M24 22l6 4" stroke="#ff7a2f" stroke-width="3" stroke-linecap="round"/>',
  exam:'<rect x="9" y="4" width="30" height="34" rx="3" fill="none" stroke="currentColor" stroke-width="3"/><path d="M15 13h18M15 20h18M15 27h10" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/>'
};

/* ---------- home ---------- */
function home(){
  view='home';leaveScreen();R=null;setStreak();
  const d=dueCount(S),nw=newCount(S),rk=rank(S),ov=Math.round(overall(S)*100);
  const lvl=rk.next?Math.min(100,(S.xp-rk.from)/(rk.next[0]-rk.from)*100):100;
  const tl=TKEYS.map(t=>({t,m:mastery(S,t)})).sort((a,b)=>a.m-b.m);
  const tile=(id,art,name,sub,hot)=>`<button class="mode${hot?' hot':''}" id="${id}"><svg viewBox="0 0 48 40" aria-hidden="true">${ART[art]}</svg><b>${name}</b><span>${sub}</span></button>`;
  app.innerHTML=`
  <section class="hero">
    <h2>Study for the CWI exam</h2>
    <p>Pick a way to study. A few minutes a day adds up.</p>
    <div class="stats">
      <span class="chip">Due today <b>${d}</b></span>
      <span class="chip">Seen <b>${ITEMS.length-nw} of ${ITEMS.length}</b></span>
      <span class="chip">Mastery <b>${ov}%</b></span>
    </div>
  </section>
  <div class="modes">
    ${tile('go','review','Daily review',d?`${d} due · 12 questions`:'12 questions, your weak spots first',true)}
    ${tile('cards','cards','Symbol flashcards',`${PICTURED.length} drawn symbols`)}
    ${tile('weld','weld','Accept or reject',S.best.weld!=null?`Best ${S.best.weld} of 8`:'Judge a weld against its limit')}
    ${tile('film','film','Read the film',S.best.film!=null?`Best ${S.best.film} of 8`:'Name what the radiograph shows')}
    ${tile('sprint','sprint','60-second sprint',S.best.sprint?`Best ${S.best.sprint} right`:'As many as you can')}
    ${tile('mock','exam','Practice exam','25 questions · 20 minutes')}
  </div>
  <div class="card" style="margin-top:12px">
    <div style="display:flex;justify-content:space-between;gap:8px;align-items:baseline"><b>${esc(rk.name)}</b><span class="small mut">${S.xp} XP${rk.next?` · ${rk.next[0]-S.xp} to ${esc(rk.next[1])}`:''}</span></div>
    <div class="lvl"><i style="width:${lvl}%"></i></div>
  </div>
  <button class="btn" id="rep" style="margin-top:10px">Progress report</button>
  <h3 class="sec">Drill a topic</h3>
  <div class="topics">${tl.map(({t,m})=>`<button class="tp" data-t="${t}"><span class="nm">${esc(TOPICS[t])}</span><span class="pct">${Math.round(m*100)}%</span><span class="bar${m<.3&&S.c&&Object.keys(S.c).length?' low':''}"><i style="width:${Math.max(2,m*100)}%"></i></span></button>`).join('')}</div>
  <details><summary>How Clean Pass helps you study</summary><ul>
   <li>You answer from memory before you see anything, which builds stronger recall than rereading.</li>
   <li>Questions you get right come back after 1, 3, 7, 14 and 30 days. Misses come back the same day.</li>
   <li>Topics are mixed in each review, and your weakest topics get more new questions.</li>
   <li>Every answer explains why, so a miss teaches the right fact on the spot.</li>
   <li>The pass line is 72%, the score AWS requires on each exam part.</li>
  </ul></details>
  <details><summary>What's covered, and what isn't</summary><ul>
   <li>Part A (Fundamentals) topics, using ${BANK.length} written questions, ${PICTURED.length} drawn welding symbol cards, and symbol and math problems that change every time.</li>
   <li>Accept or reject gives each weld a measurement and a limit for that job. Real limits come from the code or specification you are working to.</li>
   <li>The films in Read the film are drawings of what each discontinuity looks like on a radiograph, not real films.</li>
   <li>Not covered yet: Part C, which is an open-book test in the code book you choose, and the Part B practical itself.</li>
   <li>Questions marked "Check your edition" depend on a code or regulation. Confirm them against the edition you'll be tested on.</li>
   <li>All questions are original study material, not real exam questions, and Clean Pass isn't affiliated with the American Welding Society.</li>
  </ul></details>
  <p class="foot">Progress is saved on this device.</p>`;
  const on=(id,f)=>document.getElementById(id).onclick=f;
  on('go',()=>startRun(null));on('cards',startCards);on('weld',startWeld);on('film',startFilm);on('sprint',startSprint);on('mock',startMock);on('rep',report);
  app.querySelectorAll('.tp').forEach(b=>b.onclick=()=>startRun(b.dataset.t));
  if(!S.intro&&!document.querySelector('.overlay'))intro();
  window.scrollTo(0,0);
}
function intro(){
  const o=document.createElement('div');o.className='overlay';
  o.innerHTML=`<div class="card" role="dialog" aria-modal="true" aria-labelledby="ih"><h2 id="ih" style="font-size:32px">Welcome, inspector</h2>
  <p class="mut">Clean Pass helps you study for the Certified Welding Inspector exam a few minutes at a time.</p>
  <ol><li><b>Pick a way to study.</b> Questions, symbol flashcards, welds to accept or reject, films to read, or a 60-second sprint.</li>
  <li><b>Every miss explains why.</b> Missed questions come back the same day.</li>
  <li><b>Come back daily.</b> Clean Pass brings each question back right before you'd forget it.</li></ol>
  <button class="btn hot" id="ok">Start studying</button></div>`;
  document.body.appendChild(o);
  o.querySelector('#ok').onclick=()=>{S.intro=true;save();o.remove()};
  o.querySelector('#ok').focus();
}
const NAMES={run:'review',mock:'practice exam',cards:'deck',weld:'round',film:'round',sprint:'sprint'};
function quit(){
  if(document.querySelector('.overlay'))return;
  const o=document.createElement('div');o.className='overlay';
  o.innerHTML=`<div class="card" role="dialog" aria-modal="true"><h2 style="font-size:28px">Leave this ${NAMES[R.mode]}?</h2><p class="mut">Answers you've already given still count.</p><div class="row"><button class="btn" id="stay">Keep going</button><button class="btn hot" id="leave" style="font-size:16px">Leave</button></div></div>`;
  document.body.appendChild(o);
  o.querySelector('#stay').onclick=()=>o.remove();
  o.querySelector('#leave').onclick=()=>{o.remove();save();home()};
  o.querySelector('#stay').focus();
}

/* ---------- daily review and practice exam ---------- */
function startRun(topic){
  const items=buildRun(S,12,topic);
  if(!items.length)return home();
  R={mode:'run',topic,q:items.map(inst),i:0,first:[],again:[],phase:'first',xp:0};
  ask();
}
function startMock(){
  R={mode:'mock',q:buildMock(25).map(inst),i:0,ans:[],end:Date.now()+20*60*1000};
  ask();
  timerId=setInterval(tick,1000);
}
function tick(){
  if(!R||R.mode!=='mock')return clearInterval(timerId);
  const left=Math.max(0,R.end-Date.now());const el=document.getElementById('tm');
  if(el)el.textContent=`${Math.floor(left/60000)}:${String(Math.floor(left/1000)%60).padStart(2,'0')}`;
  if(!left){clearInterval(timerId);mockDone()}
}
function cur(){return R.phase==='again'?R.again[R.i]:R.q[R.i]}
function ask(){
  view='q';
  const Q=cur(),mock=R.mode==='mock',again=R.phase==='again';
  const total=again?R.again.length:R.q.length;
  const label=mock?`Question ${R.i+1} of ${total} · <span class="timer" id="tm"></span> left`:again?`Second look · ${R.i+1} of ${total}`:`Question ${R.i+1} of ${total}`;
  app.innerHTML=`
  ${head(label,TOPICS[Q.item.t])}
  ${mock?'':again?dots([],R.i,total):dots(R.first,R.i,total)}
  <div class="qa">${again?'<span class="tag rp">Second look</span>':''}${Q.f?'<span class="tag ed">Check your edition</span>':''}
  ${Q.svg}
  <p class="q">${esc(Q.q)}</p>
  <div class="opts">${Q.opts.map((o,i)=>`<button class="opt" data-i="${i}"><span class="k">${i+1}</span><span>${esc(o)}</span></button>`).join('')}</div></div>
  <div id="fb"></div>`;
  if(mock)tick();
  document.getElementById('quit').onclick=quit;
  app.querySelectorAll('.opt').forEach(b=>b.onclick=()=>answer(+b.dataset.i));
  window.scrollTo(0,0);
}
function answer(k){
  const Q=cur();if(Q.done)return;Q.done=true;
  const ok=k===Q.right;
  const btns=app.querySelectorAll('.opt');btns.forEach(b=>b.disabled=true);
  if(R.mode==='mock'){grade(S,Q.item.id,ok);R.ans.push({Q,k,ok});save();R.i++;if(R.i>=R.q.length){clearInterval(timerId);mockDone()}else ask();return}
  btns[Q.right].classList.add('right');if(!ok)btns[k].classList.add('wrong');
  let title,msg='';
  if(R.phase==='first'){
    grade(S,Q.item.id,ok);R.first.push(ok);
    if(ok){R.xp+=10;title='Correct'}
    else{R.again.push(inst(Q.item));title='Not quite';msg='<p class="mut small">This question comes back at the end.</p>'}
  }else{
    if(ok){R.xp+=5;repaired(S,Q.item.id);title='Got it this time';msg='<p class="mut small">You\'ll see this one again tomorrow.</p>'}
    else{title='Not yet';msg='<p class="mut small">It stays in your reviews for today.</p>'}
  }
  save();
  const endFirst=R.phase==='first'&&R.i===R.q.length-1;
  const last=endFirst?!R.again.length:R.phase==='again'&&R.i===R.again.length-1;
  const nextLabel=endFirst&&R.again.length?`Second look at ${R.again.length} missed`:last?'See results':'Next';
  const fb=document.getElementById('fb');
  fb.innerHTML=`<div class="fb ${ok?'good':'badf'}"><h3>${title}</h3>${ok?'':`<p><b>Answer:</b> ${esc(Q.opts[Q.right])}</p>`}<p>${esc(Q.e)}</p>${msg}</div>
  <div class="next"><button class="btn hot" id="nx">${nextLabel}</button></div>`;
  const nx=document.getElementById('nx');nx.onclick=next;nx.focus({preventScroll:true});
  scrollTo(fb);
}
function next(){
  R.i++;
  if(R.phase==='first'&&R.i>=R.q.length){if(R.again.length){R.phase='again';R.i=0}else return runDone()}
  if(R.phase==='again'&&R.i>=R.again.length)return runDone();
  ask();
}
function runDone(){
  view='done';
  const right=R.first.filter(Boolean).length,n=R.first.length,p=right/n,pass=p>=PASS;
  const before=rank(S).name;
  if(pass)R.xp+=20;
  S.xp+=R.xp;S.runs++;bumpStreak(S);save();setStreak();
  const after=rank(S).name;
  app.innerHTML=`
  <div class="result">
   <div class="big">${right} / ${n}</div>
   <div class="stamp ${pass?'acc':'rej'}">${pass?'PASS':'NOT YET'}</div>
   <p class="mut" style="margin:4px 0 0">${pass?'That clears the 72% line each exam part requires.':'Under the 72% line each exam part requires. The second looks still count toward learning.'}</p>
  </div>
  <div class="kv"><div><b>${Math.round(p*100)}%</b><span>Right first time</span></div><div><b>+${R.xp}</b><span>XP</span></div><div><b>${S.streak}</b><span>Day streak</span></div></div>
  ${after!==before?`<div class="card" style="text-align:center;border-color:var(--arc)"><b>Promoted to ${esc(after)}</b></div>`:''}
  ${R.again.length?`<h3 class="sec">Questions you missed</h3><div class="miss">${R.again.map(m=>`<div class="card"><span class="small mut">${esc(TOPICS[m.item.t])}</span><p><b>${esc(m.q)}</b></p><p class="mut">${esc(m.opts[m.right])}</p></div>`).join('')}</div>`:'<p class="card" style="text-align:center">Nothing missed. Nicely done.</p>'}
  <div class="row" style="margin-top:14px"><button class="btn" id="home">Home</button><button class="btn hot" id="again" style="font-size:16px">Another review</button></div>`;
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
  <div class="result">
    <div class="big">${right} / ${n}</div>
    <div class="stamp ${pass?'acc':'rej'}">${pass?'PASS':'NOT YET'}</div>
    <p class="mut" style="margin:4px 0 0">${Math.round(p*100)}% against a 72% passing line.${answered<n?` Time ran out with ${n-answered} unanswered, scored as wrong.`:''}</p>
  </div>
  <h3 class="sec">By topic</h3>
  <div class="topics">${Object.entries(byT).sort((a,b)=>a[1].k/a[1].n-b[1].k/b[1].n).map(([t,v])=>`<div class="tp" style="cursor:default"><span class="nm">${esc(TOPICS[t])}</span><span class="pct">${v.k}/${v.n}</span><span class="bar${v.k/v.n<PASS?' low':''}"><i style="width:${Math.max(2,v.k/v.n*100)}%"></i></span></div>`).join('')}</div>
  ${misses.length?`<h3 class="sec">Review your misses</h3><div class="miss">${misses.map(a=>`<div class="card"><span class="small mut">${esc(TOPICS[a.Q.item.t])}</span><p><b>${esc(a.Q.q)}</b></p><p style="color:var(--bad)">You chose: ${esc(a.Q.opts[a.k])}</p><p style="color:var(--ok)">Answer: ${esc(a.Q.opts[a.Q.right])}</p><p class="mut">${esc(a.Q.e)}</p></div>`).join('')}</div>`:''}
  <div class="row" style="margin-top:14px"><button class="btn" id="home">Home</button><button class="btn hot" id="again" style="font-size:16px">Review my misses</button></div>`;
  R=null;
  document.getElementById('home').onclick=home;
  document.getElementById('again').onclick=()=>startRun(null);
  window.scrollTo(0,0);
}

/* ---------- symbol flashcards ---------- */
// A deck of ten drawn symbols. You answer in your head, flip the card, and say whether you had it.
// A miss comes round once more at the end of the deck.
function startCards(){
  const items=buildDeck(S,10);
  if(!items.length)return home();
  R={mode:'cards',q:items.map(inst),i:0,n:items.length,known:0,marks:[],missed:[],again:false,xp:0};
  card();
}
function card(){
  view='card';
  const Q=R.q[R.i];
  app.innerHTML=`
  ${head(`${R.again?'Second look · ':''}Card ${R.i+1} of ${R.q.length}`,TOPICS.sym)}
  ${R.again?dots([],R.i,R.q.length):dots(R.marks,R.i,R.n)}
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
  scrollTo(document.getElementById('fcback'));
}
function rate(ok){
  const Q=R.q[R.i];if(!Q.shown||Q.rated)return;Q.rated=true;
  if(!R.again){grade(S,Q.item.id,ok);R.marks.push(ok);if(ok){R.known++;R.xp+=5}else R.missed.push(Object.assign({},Q,{shown:false,rated:false}))}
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
  <div class="result">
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

/* ---------- accept or reject ---------- */
// Eight welds. Each shows the weld, what was measured and the limit for the job; you make the call.
function startWeld(){
  R={mode:'weld',q:weldRound(8),i:0,marks:[],view3d:R&&R.view3d!=null?R.view3d:true};
  weldCase();
}
function weldCase(){
  view='weld';leaveScreen();
  const C=R.q[R.i];
  app.innerHTML=`
  ${head(`Weld ${R.i+1} of ${R.q.length}`,C.topic)}
  ${dots(R.marks,R.i,R.q.length)}
  <div class="bench" id="bench">
    <div class="viewer" id="viewer"><div class="sec2d" id="sec2d">${weldSVG(C.shape,false)}</div><div class="gl3d" id="gl3d"></div>
      <div class="seg" id="seg" hidden><button id="v3" aria-pressed="true">3D</button><button id="v2" aria-pressed="false">Section</button></div>
      <span class="hint3d" id="hint3d" hidden>Drag to turn</span>
      <div class="stampwrap" id="stampwrap"></div>
    </div>
    <dl class="facts"><div><dt>Measured</dt><dd>${esc(C.measured)}</dd></div><div><dt>Limit for this job</dt><dd>${esc(C.limit)}</dd></div></dl>
  </div>
  <div id="fb"></div>
  <div class="next" id="act"><div class="row"><button class="btn no" id="rej"><span class="k">1</span>Reject</button><button class="btn yes" id="acc"><span class="k">2</span>Accept</button></div></div>`;
  document.getElementById('quit').onclick=quit;
  document.getElementById('rej').onclick=()=>judge(false);
  document.getElementById('acc').onclick=()=>judge(true);
  const viewer=document.getElementById('viewer');
  const show=three=>{R.view3d=three;viewer.classList.toggle('three',three);document.getElementById('v3').setAttribute('aria-pressed',three);document.getElementById('v2').setAttribute('aria-pressed',!three);document.getElementById('hint3d').hidden=!three};
  drop3D=weld3D(document.getElementById('gl3d'),C.shape,ok=>{
    if(!ok||view!=='weld')return;
    document.getElementById('seg').hidden=false;
    document.getElementById('v3').onclick=()=>show(true);
    document.getElementById('v2').onclick=()=>show(false);
    show(R.view3d);
  });
  window.scrollTo(0,0);
}
function judge(call){
  const C=R.q[R.i];if(C.done)return;C.done=true;
  const ok=call===C.ok;R.marks.push(ok);
  document.getElementById('sec2d').innerHTML=weldSVG(C.shape,true);
  document.getElementById('stampwrap').innerHTML=`<div class="stamp ${C.ok?'acc':'rej'} slam">${C.ok?'ACCEPT':'REJECT'}</div>`;
  const last=R.i===R.q.length-1;
  document.getElementById('fb').innerHTML=`<div class="fb ${ok?'good':'badf'}"><h3>${ok?'Good call':`Not quite: this one is ${C.ok?'acceptable':'rejectable'}`}</h3><p>${esc(C.why)}</p></div>`;
  document.getElementById('act').innerHTML=`<button class="btn hot" id="nx">${last?'See results':'Next weld'}</button>`;
  const nx=document.getElementById('nx');
  nx.onclick=()=>{R.i++;if(R.i>=R.q.length)benchDone('weld');else weldCase()};
  nx.focus({preventScroll:true});
  scrollTo(document.getElementById('fb'));
}

/* ---------- read the film ---------- */
// Eight films. A viewer light follows your finger; name what the film shows.
function startFilm(){
  R={mode:'film',q:filmRound(8),i:0,marks:[]};
  filmCase();
}
function filmCase(){
  view='film';
  const F=R.q[R.i];
  app.innerHTML=`
  ${head(`Film ${R.i+1} of ${R.q.length}`,'Radiographic testing')}
  ${dots(R.marks,R.i,R.q.length)}
  <div class="filmbox" id="filmbox"><canvas id="filmc" role="img" aria-label="A radiograph of a weld"></canvas><div class="lamp" id="lamp"></div><div class="found" id="found" hidden></div></div>
  <p class="small mut" style="margin:8px 0 10px">Move the viewer light across the film. Thicker or denser metal shows lighter.</p>
  <p class="q">What does this film show?</p>
  <div class="opts">${F.opts.map((o,i)=>`<button class="opt" data-i="${i}"><span class="k">${i+1}</span><span>${esc(o)}</span></button>`).join('')}</div>
  <div id="fb"></div>`;
  document.getElementById('quit').onclick=quit;
  F.at=film(document.getElementById('filmc'),F.film.id,F.seed);
  const box=document.getElementById('filmbox'),lamp=document.getElementById('lamp');
  const aim=e=>{const r=box.getBoundingClientRect();lamp.style.setProperty('--x',((e.clientX-r.left)/r.width*100).toFixed(1)+'%');lamp.style.setProperty('--y',((e.clientY-r.top)/r.height*100).toFixed(1)+'%');lamp.classList.add('held')};
  box.addEventListener('pointerdown',aim);box.addEventListener('pointermove',aim);
  app.querySelectorAll('.opt').forEach(b=>b.onclick=()=>readFilm(+b.dataset.i));
  window.scrollTo(0,0);
}
function readFilm(k){
  const F=R.q[R.i];if(F.done)return;F.done=true;
  const ok=k===F.right;R.marks.push(ok);
  const btns=app.querySelectorAll('.opt');btns.forEach(b=>b.disabled=true);
  btns[F.right].classList.add('right');if(!ok)btns[k].classList.add('wrong');
  document.getElementById('lamp').classList.add('off');
  if(F.film.id!=='clean'){const f=document.getElementById('found');f.hidden=false;f.style.left=F.at.x*100+'%';f.style.top=F.at.y*100+'%';f.style.width=F.at.r*200+'%'}
  const last=R.i===R.q.length-1;
  const fb=document.getElementById('fb');
  fb.innerHTML=`<div class="fb ${ok?'good':'badf'}"><h3>${ok?'Correct':'Not quite'}</h3>${ok?'':`<p><b>Answer:</b> ${esc(F.film.name)}</p>`}<p>${esc(F.film.why)}</p></div>
  <div class="next"><button class="btn hot" id="nx">${last?'See results':'Next film'}</button></div>`;
  const nx=document.getElementById('nx');
  nx.onclick=()=>{R.i++;if(R.i>=R.q.length)benchDone('film');else filmCase()};
  nx.focus({preventScroll:true});
  scrollTo(fb);
}
// The end of an inspection round, for welds or films.
function benchDone(kind){
  view='done';leaveScreen();
  const n=R.marks.length,k=R.marks.filter(Boolean).length,pass=k/n>=PASS,xp=k*6;
  const best=S.best[kind]==null||k>S.best[kind];if(best)S.best[kind]=k;
  S.xp+=xp;bumpStreak(S);save();setStreak();
  const misses=R.q.filter((c,i)=>!R.marks[i]);
  app.innerHTML=`
  <div class="result">
    <div class="big">${k} / ${n}</div>
    <div class="stamp ${pass?'acc':'rej'}">${pass?'PASS':'NOT YET'}</div>
    <p class="mut" style="margin:4px 0 0">${kind==='weld'?'calls made right':'films read right'}${best&&k?' · your best so far':''}</p>
  </div>
  <div class="kv"><div><b>${S.best[kind]}</b><span>Best of ${n}</span></div><div><b>+${xp}</b><span>XP</span></div><div><b>${S.streak}</b><span>Day streak</span></div></div>
  ${misses.length?`<h3 class="sec">Worth another look</h3><div class="miss">${misses.map(c=>kind==='weld'?`<div class="card"><span class="small mut">${esc(c.topic)} · ${c.ok?'acceptable':'rejectable'}</span><p><b>${esc(c.measured)}</b></p><p class="mut">${esc(c.why)}</p></div>`:`<div class="card"><p><b>${esc(c.film.name)}</b></p><p class="mut">${esc(c.film.why)}</p></div>`).join('')}</div>`:'<p class="card" style="text-align:center">Every one right. Nicely done.</p>'}
  <div class="row" style="margin-top:14px"><button class="btn" id="home">Home</button><button class="btn hot" id="again" style="font-size:16px">Another round</button></div>`;
  document.getElementById('home').onclick=home;
  document.getElementById('again').onclick=kind==='weld'?startWeld:startFilm;
  window.scrollTo(0,0);
}

/* ---------- 60-second sprint ---------- */
// Short questions against the clock. No explanations until the end, so it stays fast.
// Calculations are left out: they take longer than a sprint allows.
const QUICK=ITEMS.filter(i=>!/^g-math/.test(i.id)&&(i.gen||(i.q.length<=110&&i.a.every(x=>x.length<=46))));
function startSprint(){
  R={mode:'sprint',pool:shuf(QUICK),i:0,right:0,streak:0,top:0,missed:[],end:Date.now()+60000,lock:false};
  view='sprint';
  app.innerHTML=`${head('60-second sprint')}
  <div class="clock"><i id="clockbar"></i></div>
  <div class="sprinthead"><span><b id="spt">60</b> s</span><span>Right <b id="spr">0</b></span><span>Streak <b id="sps">0</b></span></div>
  <div id="spq"></div>`;
  document.getElementById('quit').onclick=quit;
  sprintAsk();
  timerId=setInterval(sprintTick,200);sprintTick();
}
function sprintTick(){
  if(!R||R.mode!=='sprint')return clearInterval(timerId);
  const left=Math.max(0,R.end-Date.now());
  const t=document.getElementById('spt'),b=document.getElementById('clockbar');
  if(t)t.textContent=Math.ceil(left/1000);
  if(b){b.style.width=left/600+'%';b.classList.toggle('low',left<10000)}
  if(!left){clearInterval(timerId);sprintDone()}
}
function sprintAsk(){
  if(R.i>=R.pool.length){R.pool=R.pool.concat(shuf(QUICK))}
  const Q=R.cur=inst(R.pool[R.i]);R.lock=false;
  document.getElementById('spq').innerHTML=`<div class="qa">${Q.svg}<p class="q">${esc(Q.q)}</p>
  <div class="opts">${Q.opts.map((o,i)=>`<button class="opt" data-i="${i}"><span class="k">${i+1}</span><span>${esc(o)}</span></button>`).join('')}</div></div>`;
  app.querySelectorAll('.opt').forEach(b=>b.onclick=()=>sprintAnswer(+b.dataset.i));
}
function sprintAnswer(k){
  if(R.lock)return;R.lock=true;
  const Q=R.cur,ok=k===Q.right,btns=app.querySelectorAll('.opt');
  btns[Q.right].classList.add('right');if(!ok)btns[k].classList.add('wrong');
  grade(S,Q.item.id,ok);
  if(ok){R.right++;R.streak++;R.top=Math.max(R.top,R.streak)}else{R.streak=0;R.missed.push(Q)}
  document.getElementById('spr').textContent=R.right;document.getElementById('sps').textContent=R.streak;
  R.i++;
  const mine=R;setTimeout(()=>{if(R===mine&&view==='sprint'&&Date.now()<R.end)sprintAsk()},ok?260:900);
}
function sprintDone(){
  view='done';
  const best=R.right>(S.best.sprint||0);if(best)S.best.sprint=R.right;
  const xp=R.right*3;S.xp+=xp;if(R.i)bumpStreak(S);save();setStreak();
  const seen=new Set(),misses=R.missed.filter(m=>!seen.has(m.item.id)&&seen.add(m.item.id));
  app.innerHTML=`
  <div class="result">
    <div class="big">${R.right}</div>
    <p class="mut" style="margin:6px 0 0">right in 60 seconds${best&&R.right?' · a new best':''}</p>
  </div>
  <div class="kv"><div><b>${S.best.sprint||0}</b><span>Best</span></div><div><b>${R.top}</b><span>Longest streak</span></div><div><b>+${xp}</b><span>XP</span></div></div>
  ${misses.length?`<h3 class="sec">The ones that got away</h3><div class="miss">${misses.map(m=>`<div class="card"><span class="small mut">${esc(TOPICS[m.item.t])}</span><p><b>${esc(m.q)}</b></p><p style="color:var(--ok)">${esc(m.opts[m.right])}</p><p class="mut">${esc(m.e)}</p></div>`).join('')}</div>`:''}
  <div class="row" style="margin-top:14px"><button class="btn" id="home">Home</button><button class="btn hot" id="again" style="font-size:16px">Sprint again</button></div>`;
  R=null;
  document.getElementById('home').onclick=home;
  document.getElementById('again').onclick=startSprint;
  window.scrollTo(0,0);
}

/* ---------- progress report ---------- */
function report(){
  view='report';
  const rows=TKEYS.map(t=>{const its=ITEMS.filter(i=>i.t===t);return{t,m:mastery(S,t),a:acc(S,t),seen:its.filter(i=>S.c[i.id]).length,tot:its.length,strong:its.filter(i=>S.c[i.id]&&S.c[i.id].b>=3).length}}).sort((a,b)=>a.m-b.m);
  const learned=ITEMS.filter(i=>S.c[i.id]&&S.c[i.id].b>=3).length;
  const last=(S.mocks||[]).slice(-5);
  app.innerHTML=`
  <div class="runhead"><button class="x" id="back" aria-label="Back">‹</button><span class="t">Progress report</span></div>
  <h2 style="font-size:36px;margin:6px 0 4px">${Object.keys(S.c).length ? `${learned} of ${ITEMS.length} questions locked in` : 'No reviews yet'}</h2>
  <p class="mut" style="margin:0 0 12px">A question counts as locked in once you've answered it right three times in a row on spaced reviews. Weakest topics are listed first.</p>
  <div class="kv"><div><b>${Math.round(overall(S)*100)}%</b><span>Mastery</span></div><div><b>${dueCount(S)}</b><span>Due today</span></div><div><b>${last.length?last[last.length-1].score+'%':'–'}</b><span>Last practice exam</span></div></div>
  <div class="topics">${rows.map(r=>`<button class="tp" data-t="${r.t}"><span class="nm">${esc(TOPICS[r.t])}<br><span class="small mut" style="font-weight:400">${r.seen}/${r.tot} seen · ${r.a==null?'no answers yet':Math.round(r.a*100)+'% right'}</span></span><span class="pct">${Math.round(r.m*100)}%</span><span class="bar${r.seen&&r.m<.3?' low':''}"><i style="width:${Math.max(2,r.m*100)}%"></i></span></button>`).join('')}</div>
  <p class="small mut">Tap a topic to drill it.</p>
  ${last.length?`<h3 class="sec">Recent practice exams</h3><div class="topics">${last.map(m=>`<div class="tp" style="cursor:default"><span class="nm">${new Date(m.at).toLocaleDateString(undefined,{month:'short',day:'numeric'})}</span><span class="pct" style="color:${m.score>=72?'var(--ok)':'var(--bad)'}">${m.score}%</span><span class="bar"><i style="width:${m.score}%"></i></span></div>`).join('')}</div>`:''}
  <button class="btn" id="back2" style="margin-top:16px">Back home</button>`;
  document.getElementById('back').onclick=home;document.getElementById('back2').onclick=home;
  app.querySelectorAll('button.tp').forEach(b=>b.onclick=()=>startRun(b.dataset.t));
  window.scrollTo(0,0);
}
document.addEventListener('keydown',e=>{
  if(document.querySelector('.overlay'))return;
  const press=id=>{const b=document.getElementById(id);if(b)b.click()};
  if(view==='card'&&(e.key==='1'||e.key==='2'))press(e.key==='1'?'no':'yes');
  if(view==='weld'&&(e.key==='1'||e.key==='2'))press(e.key==='1'?'rej':'acc');
  if((view==='q'||view==='film'||view==='sprint')&&/^[1-4]$/.test(e.key)){const b=app.querySelector(`.opt[data-i="${+e.key-1}"]`);if(b&&!b.disabled)b.click()}
});
home();
})();
