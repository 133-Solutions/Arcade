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
// One weld symbol on one side of a reference line at height Y: d is 1 below the line (arrow side), -1 above it.
function mark(w,d,Y){
  const x=w.dx||0,y2=Y+d*24,cw=d>0?1:0,p=[];
  const P=s=>p.push(`<path d="${s}" fill="none"/>`);
  const T=(tx,ty,s,anchor,size)=>p.push(`<text x="${tx}" y="${ty}" stroke="none"${anchor?` text-anchor="${anchor}"`:''}${size?` font-size="${size}"`:''}>${esc(s)}</text>`);
  switch(w.type){
   case 'fillet':P(`M${160+x} ${Y} V${y2} L${184+x} ${Y}`);break;
   case 'v':P(`M${155+x} ${y2} L${170+x} ${Y} L${185+x} ${y2}`);break;
   case 'bevel':P(`M${163+x} ${Y} V${y2} M${163+x} ${Y} L${181+x} ${y2}`);break;
   case 'sq':P(`M${165+x} ${Y} V${y2} M${175+x} ${Y} V${y2}`);break;
   case 'u':P(`M${170+x} ${Y} V${Y+d*8} M${156+x} ${y2} A14 16 0 0 ${cw} ${184+x} ${y2}`);break;
   case 'j':P(`M${163+x} ${Y} V${y2} M${163+x} ${Y+d*8} A16 16 0 0 ${cw} ${179+x} ${y2}`);break;
   case 'flarev':P(`M${167+x} ${Y} A34 34 0 0 ${cw} ${157+x} ${y2} M${173+x} ${Y} A34 34 0 0 ${1-cw} ${183+x} ${y2}`);break;
   case 'flarebevel':P(`M${162+x} ${Y} V${y2} M${169+x} ${Y} A34 34 0 0 ${1-cw} ${179+x} ${y2}`);break;
   case 'plug':case 'backing':P(`M${156+x} ${Y} V${Y+d*14} H${184+x} V${Y}`);if(w.r)T(170+x,Y+d*7+4,'R','middle',11);break;
   case 'spot':p.push(`<circle cx="${170+x}" cy="${Y+d*10}" r="10" fill="none"/>`);break;
   case 'surf':P(`M${152+x} ${Y} A9 9 0 0 ${1-cw} ${170+x} ${Y} A9 9 0 0 ${1-cw} ${188+x} ${Y}`);break;
   case 'back':P(`M${159+x} ${Y} A11 11 0 0 ${1-cw} ${181+x} ${Y}`);break;
   case 'melt':p.push(`<path d="M${159+x} ${Y} A11 11 0 0 ${1-cw} ${181+x} ${Y} Z" fill="currentColor"/>`);break;
  }
  const ty=Y+d*14+5;
  if(w.size)T(150+x,ty,w.size,'end');
  if(w.lp)T(193+x,ty,w.lp);
  if(w.root)T(170+x,Y+d*20+3.5,w.root,'middle',9.5);
  let off=y2+d*6;
  if(w.contour==='flush'){P(`M${157+x} ${off} H${183+x}`);off+=d*4}
  if(w.contour==='convex'){P(`M${157+x} ${off} Q${170+x} ${off+d*9} ${183+x} ${off}`);off+=d*8}
  for(const s of [w.angle,w.finish])if(s){T(170+x,off+d*9+5,s,'middle',15);off+=d*17}
  return p.join('');
}
// A whole welding symbol. Marks under `arrow` go below the reference line and marks under `other` above it;
// the older short form (type, side, size, lp) still works. `second` adds a second reference line, further from the arrow.
function symSVG(o){
  const Y=85,parts=[];
  let arrow=o.arrow,other=o.other;
  if(o.type){const w={type:o.type,size:o.size,lp:o.lp};if(o.side!=='o')arrow=w;if(o.side!=='a')other=w}
  if(arrow)parts.push(mark(arrow,1,Y));
  if(other)parts.push(mark(other,-1,Y));
  if(o.second){parts.push(`<path d="M70 ${Y} L109.6 29 H290" fill="none"/>`);
    if(o.second.arrow)parts.push(mark(o.second.arrow,1,29));if(o.second.other)parts.push(mark(o.second.other,-1,29))}
  if(o.field)parts.push(`<path d="M70 ${Y} V52"/><path d="M70 52 L94 60 L70 68 Z" fill="currentColor"/>`);
  if(o.around)parts.push(`<circle cx="70" cy="${Y}" r="8" fill="none"/>`);
  if(o.tail)parts.push(`<path d="M290 ${Y} L306 70 M290 ${Y} L306 100" fill="none"/><text x="312" y="${Y+5}" stroke="none">${esc(o.tail)}</text>`);
  const lead=o.brk?`<path d="M70 ${Y} L46 97 L24 150" fill="none"/><path d="M24 150 L25 132 L36 136.6 Z" fill="currentColor"/>`
    :`<path d="M70 ${Y} L24 150"/><path d="M24 150 L27 133 L38 141 Z" fill="currentColor"/>`;
  return `<div class="symwrap"><svg viewBox="0 0 380 170" role="img" aria-label="Welding symbol" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" font-family="Inter,sans-serif" font-size="17" font-weight="600" fill="currentColor">
   <path d="M70 ${Y} H290"/>${lead}${parts.join('')}</svg></div>`;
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

// Symbol flashcards: each shows one drawn welding symbol and asks one thing about it.
// Format: [id, symbol to draw, question, [correct, wrong, wrong, wrong], explanation]
const CARDS=[
 ['c-size',{arrow:{type:'fillet',size:'1/4'}},'What does the 1/4 to the left of the triangle give?',
  ['The fillet weld\'s leg size','The weld\'s length','The pitch between welds','The root opening'],
  'Weld size goes to the left of the weld symbol. For a fillet weld, the size is the leg.'],
 ['c-length',{other:{type:'fillet',size:'5/16',lp:'6'}},'What does the 6 to the right of the triangle give?',
  ['The weld\'s length: 6 in','The pitch: welds 6 in apart','The number of welds: 6','The leg size: 6 mm'],
  'Length goes to the right of the weld symbol. With no hyphen and second number, it is one weld 6 inches long.'],
 ['c-nolength',{arrow:{type:'fillet',size:'1/4'}},'No length is shown to the right. How long is this weld?',
  ['It runs the full length of the joint','As long as the welder judges right','1/4 in, the same as the size','It is a tack weld only'],
  'With no length given, the weld is continuous for the full length of the joint.'],
 ['c-stagger',{arrow:{type:'fillet',size:'1/4',lp:'2-5'},other:{type:'fillet',size:'1/4',lp:'2-5',dx:18}},'The two triangles are offset from each other. What does that tell you?',
  ['Staggered intermittent welds: each side\'s segments sit opposite the other side\'s gaps','Chain intermittent welds: the segments sit directly opposite each other','The two sides have different leg sizes','Weld the arrow side first, then the other side'],
  'Offset fillet symbols mean staggered intermittent welds. When the triangles line up, it is chain intermittent and the segments face each other.'],
 ['c-cjp',{arrow:{type:'v'}},'This groove weld symbol has no depth or size beside it. What penetration does it call for?',
  ['Complete joint penetration','Partial penetration, depth left to the welder','A seal pass only','Penetration equal to half the thickness'],
  'A groove weld symbol with no depth of bevel and no groove weld size calls for complete joint penetration.'],
 ['c-rootangle',{arrow:{type:'v',root:'1/8',angle:'60°'}},'What do the 1/8 inside the V and the 60° outside it give?',
  ['A 1/8 in root opening and a 60 degree groove angle','A 1/8 in root face and a 60 degree groove angle','A 1/8 in depth of bevel and a 60 degree bevel on each member','A 1/8 in weld size and a 60 in length'],
  'Root opening is written inside the groove symbol and the groove angle just outside it. The groove angle is the whole included angle, so each member is bevelled 30 degrees. Root face is not shown on the symbol.'],
 ['c-pjp',{arrow:{type:'v',size:'1/2 (3/8)'}},'What do the 1/2 and the (3/8) to the left of the V give?',
  ['1/2 in depth of bevel and 3/8 in groove weld size','3/8 in depth of bevel and 1/2 in groove weld size','1/2 in root opening and 3/8 in root face','1/2 in leg and 3/8 in throat'],
  'To the left of a groove symbol, the depth of bevel comes first and the groove weld size follows in parentheses.'],
 ['c-break',{other:{type:'bevel'},brk:true},'The arrow has a break in it. What does the break tell you?',
  ['The arrow points to the member that gets the bevel','The weld is made in the field','The weld goes on the far side of the joint','The joint is welded from both sides'],
  'For bevel and J-groove welds only one member is prepared. A broken arrow points toward that member.'],
 ['c-u',{arrow:{type:'u'}},'Which groove weld does this symbol call for?',
  ['Single-U-groove weld','Single-J-groove weld','Flare-V-groove weld','Single-V-groove weld'],
  'The U-groove symbol is a short stem with a cup on it, like the rounded preparation on both members.'],
 ['c-j',{other:{type:'j'}},'Which groove weld does this symbol call for?',
  ['Single-J-groove weld','Single-U-groove weld','Single-bevel-groove weld','Flare-bevel-groove weld'],
  'The J-groove symbol is a straight vertical line with a curve leaving it: one member square, the other with a rounded preparation. The straight line is always drawn on the left.'],
 ['c-flarev',{arrow:{type:'flarev'}},'Which groove weld does this symbol call for?',
  ['Flare-V-groove weld','Single-V-groove weld','Single-U-groove weld','Flare-bevel-groove weld'],
  'Two curves that flare apart stand for two rounded surfaces, such as two round bars or two formed corners, with the weld in the groove between them.'],
 ['c-flarebevel',{other:{type:'flarebevel'}},'Which groove weld does this symbol call for?',
  ['Flare-bevel-groove weld','Flare-V-groove weld','Single-J-groove weld','Single-bevel-groove weld'],
  'One straight line and one curve stand for a rounded member against a flat one, such as round bar or the corner of a tube on a plate.'],
 ['c-plug',{arrow:{type:'plug'}},'A rectangle sits alone on the reference line. Which weld is it?',
  ['Plug or slot weld','Spot weld','Square-groove weld','Surfacing weld'],
  'A rectangle is the plug or slot weld symbol. The same rectangle placed opposite a groove weld symbol means backing instead.'],
 ['c-spot',{arrow:{type:'spot'}},'A circle sits on the reference line, away from the arrow\'s end. Which weld is it?',
  ['Spot weld','Weld all around','Plug weld','Melt-through'],
  'A circle at the weld symbol position is a spot weld. Weld all around is a circle drawn where the arrow meets the reference line.'],
 ['c-surf',{arrow:{type:'surf'}},'What do the two half circles under the reference line call for?',
  ['A surfacing weld, built up on the surface the arrow points to','A back weld on the arrow side','A seam weld','Melt-through on both members'],
  'Two half circles side by side are the surfacing symbol. It is always drawn below the line, because the arrow points at the surface to be built up.'],
 ['c-back',{arrow:{type:'v'},other:{type:'back'}},'What is the open half circle on the opposite side of the line from the V?',
  ['A back or backing weld on the other side of the joint','Melt-through','A convex contour','A backing bar'],
  'An open half circle opposite a groove symbol is a back or backing weld. A back weld is made after the groove weld and a backing weld before it; the tail or a second reference line says which.'],
 ['c-melt',{arrow:{type:'v'},other:{type:'melt'}},'What is the solid half circle on the opposite side of the line from the V?',
  ['Melt-through: full penetration with visible root reinforcement, welded from one side','A back weld','A backing bar','A spot weld on the other side'],
  'A filled half circle is the melt-through symbol. The open half circle is the back or backing weld.'],
 ['c-backing',{arrow:{type:'v'},other:{type:'backing'}},'What is the rectangle on the opposite side of the line from the V?',
  ['Backing, such as a bar or strip, on the other side of the joint','A plug weld on the other side','A spacer in the root','A flush contour'],
  'A rectangle opposite a groove weld symbol means backing. A spacer is drawn as a rectangle centred on the reference line itself.'],
 ['c-backing-r',{arrow:{type:'v'},other:{type:'backing',r:true}},'What does the R inside the rectangle mean?',
  ['Remove the backing after welding','Radiograph the weld','Root pass only','Reinforce the root'],
  'An R in the backing symbol means the backing is removed after welding.'],
 ['c-flush',{other:{type:'v',contour:'flush',finish:'G'}},'What do the straight line and the G over the V call for?',
  ['Finish the weld flush, by grinding','Grind the groove before welding','Leave the weld as welded and check it with a gauge','Weld in the flat position with a gas-shielded process'],
  'A straight line is the flush contour symbol, and the letter beside it is the finishing method: G grinding, M machining, C chipping.'],
 ['c-convex',{arrow:{type:'v',contour:'convex'}},'What does the curved line outside the V call for?',
  ['A convex weld face','A flush weld face','A concave weld face','Melt-through'],
  'A curve bulging away from the weld symbol is the convex contour symbol. A straight line is flush, and a curve bowing inward is concave.'],
 ['c-double-v',{arrow:{type:'v'},other:{type:'v'}},'Which weld does this symbol call for?',
  ['Double-V-groove weld','Single-V-groove weld with backing','Two separate single-V-groove welds','Single-U-groove weld'],
  'A V on each side of the reference line is one double-V-groove weld, prepared and welded from both sides of the joint.'],
 ['c-tail',{arrow:{type:'fillet',size:'1/4'},tail:'GTAW'},'What is the fork at the right end for, and what does it say here?',
  ['The tail holds a process, specification or other reference; here, gas tungsten arc welding','The tail names the welder who made the weld','The tail gives the weld size','The tail marks an inspection hold point'],
  'The tail carries references such as the welding process or a specification. When there is nothing to reference, the tail is left off.'],
 ['c-tail-cjp',{tail:'CJP'},'There is no weld symbol on the line, only CJP in the tail. What does that call for?',
  ['Complete joint penetration, with the joint details left to the fabricator','A visual inspection only, no weld','A weld chosen by the inspector','A partial penetration weld of any size'],
  'CJP in the tail with no weld symbol means complete joint penetration is required whatever the weld type or joint preparation.'],
 ['c-sequence',{arrow:{type:'v'},second:{other:{type:'back'}}},'This symbol has two reference lines. Which operation is done first?',
  ['The one on the line nearest the arrow: the V-groove weld','The one on the line farthest from the arrow: the half circle','Whichever the welder prefers','Both at the same time'],
  'With more than one reference line, the operations are done in order starting from the line nearest the arrow. Here the groove weld comes first, so the half circle is a back weld made afterwards.']
];

const ITEMS=BANK.map(([t,q,a,e,f])=>({id:t+'-'+hash(q),t,q,a,e,f:!!f})).concat(GENS.map(g=>({id:g.id,t:g.t,gen:g.make})))
  .concat(CARDS.map(([id,sym,q,a,e])=>({id,t:'sym',q,a,e,sym})));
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
  // Take from the topic with the most questions left, so a pair from one topic is never stranded at the end.
  while(pool.length){
    const left={};for(const x of pool)left[x.t]=(left[x.t]||0)+1;
    const last=out.length?out[out.length-1].t:null;let i=-1;
    pool.forEach((x,j)=>{if(x.t!==last&&(i<0||left[x.t]>left[pool[i].t]))i=j});
    if(i<0)i=0;out.push(pool.splice(i,1)[0]);
  }
  return out;
}
function pickFresh(S,pool,n){
  const byT={};for(const i of shuf(pool))(byT[i.t]=byT[i.t]||[]).push(i);
  const order=Object.keys(byT).sort((a,b)=>mastery(S,a)-mastery(S,b));
  const out=[];let k=0;while(out.length<n&&order.some(t=>byT[t].length)){const t=order[k++%order.length];if(byT[t].length)out.push(byT[t].shift())}
  return out;
}
function buildRun(S,n,topic,t=today()){return choose(S,n,ITEMS.filter(i=>!topic||i.t===topic),topic,t)}
// A flashcard deck: only welding symbol questions that come with a drawn symbol.
const PICTURED=ITEMS.filter(i=>i.t==='sym'&&(i.sym||i.gen));
function buildDeck(S,n,t=today()){return choose(S,n,PICTURED,'sym',t)}
function choose(S,n,pool,topic,t){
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
  const base=item.gen?item.gen():{q:item.q,a:item.a,e:item.e,svg:item.sym?symSVG(item.sym):''};
  const order=shuf(base.a.map((x,i)=>i));
  return{item,q:base.q,svg:base.svg||'',opts:order.map(i=>base.a[i]),right:order.indexOf(0),e:base.e,f:item.f};
}

return { TOPICS, BANK, FLAWS, IV, PASS, RANKS, GENS, CARDS, PICTURED, symSVG, buildDeck, ITEMS, BYID, TKEYS, esc, today, rnd, shuf,
  fresh, load, grade, repaired, mastery, acc, overall, dueCount, newCount, rank, bumpStreak,
  buildRun, buildMock, inst };
})();

if (typeof module !== 'undefined') {
  module.exports = CleanPassStudy;
}
