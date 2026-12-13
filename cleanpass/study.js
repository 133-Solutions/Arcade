// Clean Pass's study rules: which questions come up, when they come back, and how progress is scored.
// Right answers come back after 1, 3, 7, 14 and 30 days; a miss comes back the same day.
// No page or storage here, so the tests can run it. The page decides where progress is kept.
// A plain script (not a module) so the game works when opened from its folder.

const CleanPassStudy = (() => {
const inNode = typeof module !== 'undefined';
const { TOPICS, BANK, FLAWS } = inNode ? require('./content.js') : CleanPassContent;

const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const today=()=>{const d=new Date();return Math.floor(Date.UTC(d.getFullYear(),d.getMonth(),d.getDate())/864e5)};
const hash=s=>{let h=2166136261;for(let i=0;i<s.length;i++){h^=s.charCodeAt(i);h=Math.imul(h,16777619)}return(h>>>0).toString(36)};
const rnd=a=>a[Math.floor(Math.random()*a.length)];
const shuf=a=>{a=a.slice();for(let i=a.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]]}return a};
const IV=[0,1,3,7,14,30];
const PASS=0.72;
const RANKS=[[0,'Trainee'],[150,'Fitter'],[400,'Welder'],[800,'Lead welder'],[1400,'Inspector trainee'],[2200,'Senior inspector'],[3500,'Chief inspector']];

/* ---------- welding symbol drawing ---------- */
function symSVG(o){
  const Y=85,X=170,parts=[];
  const sides=o.side==='b'?[1,-1]:[o.side==='a'?1:-1];
  for(const d of sides){
    const y2=Y+d*24;
    if(o.type==='fillet'){parts.push(`<path d="M160 ${Y} V${y2} L184 ${Y}" fill="none"/>`)}
    else if(o.type==='v'){parts.push(`<path d="M155 ${y2} L170 ${Y} L185 ${y2}" fill="none"/>`)}
    else if(o.type==='bevel'){parts.push(`<path d="M163 ${Y} V${y2} M163 ${Y} L181 ${y2}" fill="none"/>`)}
    else {parts.push(`<path d="M165 ${Y} V${y2} M175 ${Y} V${y2}" fill="none"/>`)}
    const ty=Y+d*14+5;
    if(o.size)parts.push(`<text x="152" y="${ty}" text-anchor="end">${esc(o.size)}</text>`);
    if(o.lp)parts.push(`<text x="192" y="${ty}">${esc(o.lp)}</text>`);
  }
  if(o.field)parts.push(`<path d="M70 ${Y} V52"/><path d="M70 52 L94 60 L70 68 Z" fill="currentColor"/>`);
  if(o.around)parts.push(`<circle cx="70" cy="${Y}" r="8" fill="none"/>`);
  if(o.tail)parts.push(`<path d="M290 ${Y} L306 70 M290 ${Y} L306 100" fill="none"/><text x="312" y="${Y+5}">${esc(o.tail)}</text>`);
  return `<div class="symwrap"><svg viewBox="0 0 380 170" role="img" aria-label="Welding symbol" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" font-family="Inter,sans-serif" font-size="17" font-weight="600" fill="currentColor">
   <path d="M70 ${Y} H290"/><path d="M70 ${Y} L24 150"/><path d="M24 150 L27 133 L38 141 Z" fill="currentColor"/>${parts.join('')}</svg></div>`;
}
const TYPES={fillet:'Fillet weld',v:'Single-V-groove weld',bevel:'Single-bevel-groove weld',sq:'Square-groove weld'};
const SHAPE={fillet:'a right triangle with its vertical leg on the left',v:'a V',bevel:'a vertical line with a slanted line from its base',sq:'two parallel lines'};
const SIDE={a:'Arrow side',o:'Other side',b:'Both sides'};
const opt=(right,...wrong)=>{const seen=new Set([right]);const w=wrong.filter(x=>!seen.has(x)&&seen.add(x));return [right,...w].slice(0,4)};
const fmt=(n,d)=>Number(n).toLocaleString('en-US',{minimumFractionDigits:d,maximumFractionDigits:d});
function numOpts(vals,d,unit){ // vals[0] correct; make unique strings
  const out=[];const used=new Set();
  for(let v of vals){let s=fmt(v,d)+unit;let k=1;while(used.has(s)){v=vals[0]*(1+0.13*k++);s=fmt(v,d)+unit}used.add(s);out.push(s)}
  return out;
}
const FR=[['1/4',.25],['5/16',.3125],['3/8',.375],['1/2',.5],['5/8',.625],['3/16',.1875]];

const GENS=[
 {id:'g-sym-side',t:'sym',make(){const type=rnd(['fillet','v','bevel','sq']),side=rnd(['a','o','b']);
   const e=side==='b'?'The symbol sits on both sides of the reference line, so weld both sides of the joint.':side==='a'?'The symbol is below the reference line. Below means arrow side, whichever way the arrow points.':'The symbol is above the reference line. Above means other side, the side opposite the arrow.';
   return{svg:symSVG({type,side}),q:'Where is this weld required?',a:opt(SIDE[side],...['Arrow side','Other side','Both sides','Either side, welder\'s choice'].filter(x=>x!==SIDE[side])),e}}},
 {id:'g-sym-type',t:'sym',make(){const type=rnd(['fillet','v','bevel','sq']),side=rnd(['a','o']);
   return{svg:symSVG({type,side,tail:Math.random()<.4?rnd(['SMAW','GMAW','FCAW']):''}),q:'Which weld does this symbol call for?',a:opt(TYPES[type],...Object.values(TYPES).filter(x=>x!==TYPES[type])),e:`The ${TYPES[type].toLowerCase()} symbol is drawn as ${SHAPE[type]}.`}}},
 {id:'g-sym-int',t:'sym',make(){const [s]=rnd(FR.slice(0,4));const L=rnd([2,3,4]),P=L+rnd([2,3,4,6]);const side=rnd(['a','o']);
   return{svg:symSVG({type:'fillet',side,size:s,lp:`${L}-${P}`}),q:'What does this fillet weld symbol call for?',
   a:opt(`${s} in leg, ${L} in segments spaced ${P} in center to center`,`${s} in leg, ${P} in segments spaced ${L} in center to center`,`${s} in leg, ${L} in segments with ${P} in gaps between them`,`${L} in leg, ${s} in segments spaced ${P} in apart`),
   e:`Size goes left of the triangle. To the right, ${L}-${P} means ${L}-inch segments at a ${P}-inch pitch, and pitch is measured center to center, not as the gap. It's on the ${side==='a'?'arrow':'other'} side.`}}},
 {id:'g-sym-junc',t:'sym',make(){const c=rnd([[1,0],[0,1],[1,1]]);const right=c[0]&&c[1]?'Field weld, all around the joint':c[0]?'Field weld':'Weld all around the joint';
   return{svg:symSVG({type:rnd(['fillet','v']),side:rnd(['a','o']),field:!!c[0],around:!!c[1]}),q:'What do the marks where the arrow meets the reference line mean?',
   a:opt(right,...['Field weld, all around the joint','Field weld','Weld all around the joint','Spot weld at the arrow'].filter(x=>x!==right)),e:'A flag at the junction means field weld. A circle at the junction means weld all around. Both can appear together.'}}},
 {id:'g-math-throat',t:'math',make(){const [f,v]=rnd(FR);return{q:`What is the theoretical throat of an equal-leg, 90-degree fillet weld with a ${f} in leg?`,a:numOpts([v*.707,v*.5,v*1.414,v],3,' in'),e:`Throat = 0.707 x leg = 0.707 x ${v} = ${fmt(v*.707,3)} in. The 0.707 comes from the 45-degree triangle (sin 45).`}}},
 {id:'g-math-mm',t:'math',make(){const [f,v]=rnd(FR);return{q:`Convert ${f} in to millimeters.`,a:numOpts([v*25.4,v*2.54,v*10,v*30.48],1,' mm'),e:`Multiply inches by 25.4: ${v} x 25.4 = ${fmt(v*25.4,1)} mm.`}}},
 {id:'g-math-uts',t:'math',make(){if(Math.random()<.5){const P=12000+100*Math.floor(Math.random()*70);return{q:`A 0.505 in diameter tensile bar breaks at a maximum load of ${fmt(P,0)} lbf. What is its tensile strength?`,a:numOpts([P/.2,P/.505,P*.2,P/.255],0,' psi'),e:`Area = pi x 0.505 squared / 4 = 0.200 sq in. Strength = load / area = ${fmt(P,0)} / 0.200 = ${fmt(P/.2,0)} psi.`}}
   const w=rnd([1,1.5]),t=rnd([.25,.375,.5]),A=w*t,P=Math.round(A*rnd([58,62,66,70,74])*1000/100)*100;return{q:`A ${w} in wide by ${t} in thick reduced-section specimen breaks at ${fmt(P,0)} lbf. What is its tensile strength?`,a:numOpts([P/A,P/w,P/(w+t),P*A],0,' psi'),e:`Area = ${w} x ${t} = ${fmt(A,4)} sq in. Strength = ${fmt(P,0)} / ${fmt(A,4)} = ${fmt(P/A,0)} psi.`}}},
 {id:'g-math-elong',t:'math',make(){const L0=2,Lf=+(2+0.2+Math.random()*0.5).toFixed(3);const c=(Lf-L0)/L0*100;return{q:`A 2.000 in gauge length measures ${Lf.toFixed(3)} in after fracture. What is the percent elongation?`,a:numOpts([c,(Lf-L0)/Lf*100,Lf/L0*100,c/2],1,'%'),e:`Elongation = (final - original) / original x 100 = (${Lf.toFixed(3)} - 2.000) / 2.000 x 100 = ${fmt(c,1)}%.`}}},
 {id:'g-math-ra',t:'math',make(){const d0=.505,df=+(0.30+Math.random()*0.1).toFixed(3);const A0=Math.PI*d0*d0/4,Af=Math.PI*df*df/4;const c=(A0-Af)/A0*100;return{q:`A 0.505 in diameter bar necks down to ${df.toFixed(3)} in at fracture. What is the reduction of area?`,a:numOpts([c,(d0-df)/d0*100,Af/A0*100,(A0-Af)/Af*100],1,'%'),e:`Use areas, not diameters. Original ${fmt(A0,4)} sq in, final ${fmt(Af,4)} sq in. RA = (${fmt(A0,4)} - ${fmt(Af,4)}) / ${fmt(A0,4)} x 100 = ${fmt(c,1)}%.`}}},
 {id:'g-math-temp',t:'math',make(){const C=rnd([50,65,95,120,150,175,200,250]);const F=C*9/5+32;return{q:`A WPS lists a minimum preheat of ${C} C. What is that in Fahrenheit?`,a:numOpts([F,C*5/9+32,(C-32)*5/9,C*9/5],0,' F'),e:`F = C x 9/5 + 32 = ${C} x 1.8 + 32 = ${fmt(F,0)} F.`}}},
 {id:'g-math-heat',t:'math',make(){const V=rnd([22,24,25,26,28,30]),A=rnd([140,160,180,200,220,250]),S=rnd([6,8,10,12,14]);const h=V*A*60/S/1000;return{q:`Arc voltage ${V} V, current ${A} A, travel speed ${S} in/min. What is the heat input?`,a:numOpts([h,V*A/S/1000,V*A*S/60/1000,V*A*60*S/1000/10],2,' kJ/in'),e:`Heat input = volts x amps x 60 / travel speed = ${V} x ${A} x 60 / ${S} = ${fmt(V*A*60/S,0)} J/in, or ${fmt(h,2)} kJ/in. The 60 converts minutes to seconds.`}}}
];

const ITEMS=BANK.map(([t,q,a,e,f])=>({id:t+'-'+hash(q),t,q,a,e,f:!!f})).concat(GENS.map(g=>({id:g.id,t:g.t,gen:g.make})));
const BYID=Object.fromEntries(ITEMS.map(i=>[i.id,i]));
const TKEYS=Object.keys(TOPICS);

/* ---------- progress ---------- */
// A learner's progress: c holds one card per question seen (b box 0 to 5, d day due, n answers, k right).
function fresh(){return{v:1,c:{},xp:0,streak:0,last:null,runs:0,intro:false,mocks:[]}}
// Progress back from its stored text. Anything unreadable gives a fresh start, never half a record.
function load(text){
  const S=fresh();
  try{const r=JSON.parse(text);if(r&&typeof r==='object'&&!Array.isArray(r)){Object.assign(S,r);if(!S.c||typeof S.c!=='object')S.c={};if(!Array.isArray(S.mocks))S.mocks=[]}}catch(e){}
  return S;
}
function grade(S,id,ok,t=today()){
  const r=S.c[id]||{b:0,d:t,n:0,k:0};
  r.n++;if(ok){r.k++;r.b=Math.min(5,r.b+1);r.d=t+IV[r.b]}else{r.b=0;r.d=t}
  S.c[id]=r;
}
// A flaw repaired at the end of a run comes back tomorrow.
function repaired(S,id,t=today()){const c=S.c[id];if(c)c.d=t+1}
function mastery(S,t){const its=ITEMS.filter(i=>i.t===t);let s=0;for(const i of its){const c=S.c[i.id];if(c)s+=c.b/5}return s/its.length}
function acc(S,t){let n=0,k=0;for(const i of ITEMS)if(i.t===t&&S.c[i.id]){n+=S.c[i.id].n;k+=S.c[i.id].k}return n?k/n:null}
function overall(S){let s=0;for(const i of ITEMS){const c=S.c[i.id];if(c)s+=c.b/5}return s/ITEMS.length}
function dueCount(S,t=today()){return ITEMS.filter(i=>S.c[i.id]&&S.c[i.id].d<=t).length}
function newCount(S){return ITEMS.filter(i=>!S.c[i.id]).length}
function rank(S){let r=RANKS[0],nx=null;for(let i=0;i<RANKS.length;i++){if(S.xp>=RANKS[i][0]){r=RANKS[i];nx=RANKS[i+1]||null}}return{name:r[1],from:r[0],next:nx}}
function bumpStreak(S,t=today()){
  if(S.last===t)return;S.streak=S.last===t-1?(S.streak||0)+1:1;S.last=t;
}

/* ---------- choosing questions ---------- */
function spread(list){ // avoid same topic back to back where possible
  const out=[];let pool=shuf(list);
  while(pool.length){let i=pool.findIndex(x=>!out.length||x.t!==out[out.length-1].t);if(i<0)i=0;out.push(pool.splice(i,1)[0])}
  return out;
}
function pickFresh(S,pool,n){
  const byT={};for(const i of shuf(pool))(byT[i.t]=byT[i.t]||[]).push(i);
  const order=Object.keys(byT).sort((a,b)=>mastery(S,a)-mastery(S,b));
  const out=[];let k=0;while(out.length<n&&order.some(t=>byT[t].length)){const t=order[k++%order.length];if(byT[t].length)out.push(byT[t].shift())}
  return out;
}
function buildRun(S,n,topic,t=today()){
  const pool=ITEMS.filter(i=>!topic||i.t===topic);
  const seen=pool.filter(i=>S.c[i.id]);
  const due=seen.filter(i=>S.c[i.id].d<=t).sort((a,b)=>S.c[a.id].b-S.c[b.id].b||S.c[a.id].d-S.c[b.id].d);
  const fresh=pool.filter(i=>!S.c[i.id]);
  const nNew=Math.min(fresh.length,Math.max(topic?4:3,n-due.length));
  const picks=due.slice(0,n-nNew).concat(pickFresh(S,fresh,nNew));
  if(picks.length<n){const later=seen.filter(i=>!picks.includes(i)).sort((a,b)=>S.c[a.id].b-S.c[b.id].b||S.c[a.id].d-S.c[b.id].d);picks.push(...later.slice(0,n-picks.length))}
  return spread(picks.slice(0,n));
}
// A mock exam's questions: the same number from every topic, in mixed order.
function buildMock(n){
  const per=Math.ceil(n/TKEYS.length);let picks=[];
  for(const t of TKEYS)picks.push(...shuf(ITEMS.filter(i=>i.t===t)).slice(0,per));
  return shuf(picks).slice(0,n);
}
// One question ready to ask: its answers in mixed order, and which one is right.
function inst(item){
  const base=item.gen?item.gen():{q:item.q,a:item.a,e:item.e};
  const order=shuf(base.a.map((x,i)=>i));
  return{item,q:base.q,svg:base.svg||'',opts:order.map(i=>base.a[i]),right:order.indexOf(0),e:base.e,f:item.f};
}

return { TOPICS, BANK, FLAWS, IV, PASS, RANKS, GENS, ITEMS, BYID, TKEYS, esc, today, rnd, shuf,
  fresh, load, grade, repaired, mastery, acc, overall, dueCount, newCount, rank, bumpStreak,
  buildRun, buildMock, inst };
})();

if (typeof module !== 'undefined') {
  module.exports = CleanPassStudy;
}
