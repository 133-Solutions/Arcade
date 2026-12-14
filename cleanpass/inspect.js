// Clean Pass's inspection rounds: the welds to accept or reject, and the films to read.
// Each weld comes with a measurement and the limit for the job, so the call never depends on a code edition.
// No page here, so the tests can run it. Drawing is in bench.js.
// A plain script (not a module) so the game works when opened from its folder.

const CleanPassInspect = (() => {
const rnd=a=>a[Math.floor(Math.random()*a.length)];
const shuf=a=>{a=a.slice();for(let i=a.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]]}return a};
// A length in 64ths of an inch, written the way a drawing writes it: 20 gives "5/16".
function frac(n){
  if(n%64===0)return String(n/64);
  let d=64;while(n%2===0){n/=2;d/=2}
  return `${n}/${d}`;
}
const inch=n=>n/64;

/* ---------- welds to accept or reject ---------- */
// Each maker returns one case: what was measured, the job's limit, whether it passes, why, and the shape to draw.
const WELDS={
  undercut(){
    const lim=rnd([2,4]),d=rnd([1,2,3,4,6]),ok=d<=lim,leg=rnd([20,24]);
    return{joint:'tee',topic:'Undercut',measured:`Undercut at the toe is ${frac(d)} in deep`,limit:`Undercut may be no deeper than ${frac(lim)} in`,ok,
      why:ok?`${frac(d)} in is within the ${frac(lim)} in limit, so the undercut is acceptable.`:`${frac(d)} in is deeper than the ${frac(lim)} in limit. Undercut is a notch at the weld toe that raises stress there.`,
      shape:{joint:'tee',legV:inch(leg),legH:inch(leg),undercut:inch(d)}};
  },
  leg(){
    const s=rnd([16,20,24]),m=s+rnd([-4,-2,0,2,4]),ok=m>=s;
    return{joint:'tee',topic:'Fillet weld size',measured:`The smaller leg measures ${frac(m)} in`,limit:`The drawing calls for a ${frac(s)} in fillet weld, with no undersize allowed`,ok,
      why:ok?`${frac(m)} in meets the ${frac(s)} in size. A fillet weld's size is set by its smaller leg.`:`${frac(m)} in is under the ${frac(s)} in size. A fillet weld's size is set by its smaller leg, so this weld is undersized.`,
      shape:{joint:'tee',legV:inch(Math.max(s,m)+2),legH:inch(m)}};
  },
  convexity(){
    const lim=rnd([4,8]),c=rnd([2,4,6,8,12]),ok=c<=lim,leg=rnd([20,24]);
    return{joint:'tee',topic:'Convexity',measured:`The face bulges ${frac(c)} in above a flat face`,limit:`Convexity may be no more than ${frac(lim)} in`,ok,
      why:ok?`${frac(c)} in is within the ${frac(lim)} in limit for convexity.`:`${frac(c)} in is over the ${frac(lim)} in limit. Too much convexity wastes metal and leaves a sharp angle at the toes.`,
      shape:{joint:'tee',legV:inch(leg),legH:inch(leg),bulge:inch(c)}};
  },
  throat(){
    const s=rnd([16,20,24]),need=0.707*inch(s),t=+(need+rnd([-0.04,-0.02,0.004,0.02])).toFixed(3),ok=t>=need;
    return{joint:'tee',topic:'Concave fillet weld',measured:`The face is concave, and the gauge reads a ${t.toFixed(3)} in throat`,limit:`The drawing calls for a ${frac(s)} in fillet weld, so the throat must be at least 0.707 x the leg`,ok,
      why:`0.707 x ${inch(s)} = ${need.toFixed(3)} in. The measured ${t.toFixed(3)} in throat is ${ok?'at least that, so the weld has enough throat':'less than that, so the weld is short on throat'}. On a concave fillet the legs can look full while the throat is thin.`,
      shape:{joint:'tee',legV:inch(s)+0.03,legH:inch(s)+0.03,bulge:t-(inch(s)+0.03)*0.707}};
  },
  overlap(){
    const bad=Math.random()<.55,leg=rnd([20,24]);
    return{joint:'tee',topic:'Overlap',measured:bad?'Weld metal rolls out over the plate at the toe without fusing to it':'Both toes blend smoothly into the plates',limit:'Overlap is not permitted',ok:!bad,
      why:bad?'Metal lying on the plate past the toe without fusing is overlap. It leaves a sharp notch and is not permitted here.':'Smooth, fused toes with no metal lying on the plate: there is no overlap.',
      shape:{joint:'tee',legV:inch(leg),legH:inch(leg),bulge:bad?0.05:0.01,overlap:bad}};
  },
  crack(){
    const bad=Math.random()<.55,len=rnd([2,4,8]),leg=rnd([20,24]);
    return{joint:'tee',topic:'Cracks',measured:bad?`A crack ${frac(len)} in long shows at the toe`:'No linear indications on the weld or beside it',limit:'Cracks are not permitted, whatever their length',ok:!bad,
      why:bad?`A crack is rejectable at any length, even ${frac(len)} in. Cracks are sharp and can grow in service.`:'With no crack and no other indication, there is nothing here to reject.',
      shape:{joint:'tee',legV:inch(leg),legH:inch(leg),crack:bad}};
  },
  porosity(){
    const lim=rnd([4,6]),p=rnd([2,4,6,8]),ok=p<=lim,leg=24;
    return{joint:'tee',topic:'Porosity',measured:`The largest pore on the face is ${frac(p)} in across`,limit:`No visible pore may be larger than ${frac(lim)} in`,ok,
      why:ok?`${frac(p)} in is within the ${frac(lim)} in limit for a single pore.`:`${frac(p)} in is larger than the ${frac(lim)} in limit for a single pore.`,
      shape:{joint:'tee',legV:inch(leg),legH:inch(leg),pore:inch(p)}};
  },
  reinforcement(){
    const lim=8,r=rnd([2,4,6,8,10,12]),ok=r<=lim;
    return{joint:'butt',topic:'Weld reinforcement',measured:`The weld face stands ${frac(r)} in above the plate`,limit:`Reinforcement may be no more than ${frac(lim)} in`,ok,
      why:ok?`${frac(r)} in is within the ${frac(lim)} in limit for reinforcement.`:`${frac(r)} in is over the ${frac(lim)} in limit. Extra reinforcement adds no strength and sharpens the angle at the toes.`,
      shape:{joint:'butt',cap:inch(r)}};
  },
  underfill(){
    const u=rnd([0,0,2,4]),ok=u===0;
    return{joint:'butt',topic:'Underfill',measured:ok?'The weld face is flush with the plate or just above it':`The weld face sits ${frac(u)} in below the plate surface`,limit:'Underfill is not permitted: the groove must be filled at least flush',ok,
      why:ok?'The groove is filled to the plate surface, so there is no underfill.':`A face ${frac(u)} in below the plate surface is underfill. The joint is thinner than the plate there.`,
      shape:{joint:'butt',cap:ok?0.03:-inch(u)}};
  }
};
const WELD_KINDS=Object.keys(WELDS);
// One weld case of the given kind (or any kind), aiming for the wanted outcome when one is given.
function makeWeld(kind,want){
  kind=kind||rnd(WELD_KINDS);
  let c;for(let i=0;i<40;i++){c=WELDS[kind]();if(want==null||c.ok===want)break}
  c.kind=kind;return c;
}
// A round of welds: different kinds, about half of them acceptable.
function weldRound(n){
  const kinds=shuf(WELD_KINDS);
  const wants=shuf(Array.from({length:n},(_,i)=>i%2===0));
  return wants.map((w,i)=>makeWeld(kinds[i%kinds.length],w));
}

// The cross-section of a case's shape as flat outlines, in inches: x across, y up, the joint's root at 0,0.
// Returns the outlines (plates and weld), any pores, a crack line, and the point the measurement is about.
function profile(sh){
  const polys=[];let mark,pores=[],crack=null;
  if(sh.joint==='tee'){
    const V=sh.legV,H=sh.legH,hyp=Math.hypot(V,H),nx=V/hyp,ny=H/hyp,b=sh.bulge||0;
    const face=[];for(let i=0;i<=12;i++){const t=i/12,k=4*t*(1-t)*b;face.push([H*t+nx*k,V*(1-t)+ny*k])}
    const base=[[-0.95,-0.36],[-0.95,0]];
    if(sh.undercut){const d=sh.undercut;base.push([H,0],[H+0.9*d,-d],[H+2.6*d+0.02,0]);mark=[H+0.9*d,-d]}
    base.push([1.15,0],[1.15,-0.36]);
    polys.push({role:'plate',pts:base},{role:'plate',pts:[[-0.36,0],[-0.36,1.05],[0,1.05],[0,0]]});
    const weld=[[0,0]].concat(face);
    if(sh.overlap){weld.pop();weld.push([H+0.02,0.075],[H+0.13,0.06],[H+0.16,0.022],[H+0.13,0.004],[H,0]);mark=[H+0.13,0.02]}
    polys.push({role:'weld',pts:weld});
    if(sh.pore){const t=.5,k=b;pores.push({x:H*t+nx*k,y:V*(1-t)+ny*k,r:sh.pore/2});mark=[pores[0].x,pores[0].y]}
    if(sh.crack){crack=[[H,0],[H+0.015,-0.03],[H-0.005,-0.06],[H+0.02,-0.09],[H+0.005,-0.12]];mark=[H+0.01,-0.05]}
    if(!mark)mark=sh.bulge?[H/2+nx*b,V/2+ny*b]:[H,0.01];
  }else{
    const T=0.375,w=0.27,r=0.05,c=sh.cap||0;
    polys.push({role:'plate',pts:[[-1.05,0],[-w,0],[-r,-T],[-1.05,-T]]},{role:'plate',pts:[[1.05,0],[w,0],[r,-T],[1.05,-T]]});
    const top=[];for(let i=0;i<=12;i++){const t=i/12;top.push([w-2*w*t,4*t*(1-t)*c])}
    polys.push({role:'weld',pts:[[w,0]].concat(top.slice(1,-1),[[-w,0],[-r,-T],[-r*0.6,-T-0.03],[r*0.6,-T-0.03],[r,-T]])});
    mark=[0,c];
  }
  return{polys,pores,crack,mark};
}

/* ---------- films to read ---------- */
// Each is what a discontinuity looks like on a radiograph, where thicker or denser metal shows lighter.
const FILMS=[
  {id:'porosity',name:'Porosity',why:'Dark, rounded spots with smooth edges are gas pockets. They show dark because there is less metal for the radiation to pass through.'},
  {id:'slag',name:'Slag inclusions',why:'Dark, irregular shapes stretched along the weld, often between passes or along the groove wall, are trapped slag.'},
  {id:'ijp',name:'Incomplete joint penetration',why:'A dark, straight line down the centre of the weld, with sharp edges, is the unfused root: the weld did not reach through the joint.'},
  {id:'fusion',name:'Incomplete fusion',why:'A dark, straight line off to one side of the centre follows the groove wall, where weld metal did not fuse to the base metal.'},
  {id:'crack',name:'Crack',why:'A fine, dark, jagged line that wanders is a crack. It is thinner and less straight than incomplete fusion or penetration.'},
  {id:'tungsten',name:'Tungsten inclusions',why:'Tungsten is denser than steel, so it stops more radiation and shows as sharp, bright white spots.'},
  {id:'undercut',name:'Undercut',why:'A dark, uneven line running along the very edge of the weld, at the toe, is undercut: a groove melted into the base metal.'},
  {id:'burn',name:'Burn-through',why:'A dark, rounded patch on the weld centreline, often with a lighter rim, is where the root melted through and metal sagged away.'},
  {id:'clean',name:'No discontinuity',why:'An even, lighter band with nothing dark or bright inside it is a sound weld. Knowing a clean film matters as much as knowing a flawed one.'}
];
// A round of films to read: each with four names to choose from and a number that fixes how it is drawn.
function filmRound(n){
  return shuf(FILMS).slice(0,n).map(f=>{
    const opts=shuf([f].concat(shuf(FILMS.filter(x=>x!==f)).slice(0,3)));
    return{film:f,opts:opts.map(o=>o.name),right:opts.indexOf(f),seed:1+Math.floor(Math.random()*1e6)};
  });
}

return { frac, WELDS, WELD_KINDS, makeWeld, weldRound, profile, FILMS, filmRound };
})();

if (typeof module !== 'undefined') {
  module.exports = CleanPassInspect;
}
