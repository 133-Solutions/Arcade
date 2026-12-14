// Clean Pass's drawings for the inspection rounds: a weld's cross-section, the same weld in 3D, and a radiograph film.
// The shapes and film names come from inspect.js. Everything here needs a page, so it is checked by eye.

const CleanPassBench = (() => {
const { profile } = CleanPassInspect;

/* ---------- a weld's cross-section ---------- */
// The view is cropped close to the weld so a 1/32 in notch can be seen: 240 dots to the inch.
function weldSVG(sh,reveal){
  const P=profile(sh),S=240,tee=sh.joint==='tee';
  const x0=tee?-0.42:-0.75,y1=tee?0.72:0.42,W=1.5*S,H=(tee?1.02:0.97)*S;
  const X=x=>((x-x0)*S).toFixed(1),Y=y=>((y1-y)*S).toFixed(1);
  const path=pts=>'M'+pts.map(([x,y])=>`${X(x)} ${Y(y)}`).join(' L')+' Z';
  let s='';
  for(const p of P.polys)s+=`<path d="${path(p.pts)}" fill="url(#${p.role==='weld'?'bw':'bp'})" stroke="#15181c" stroke-width="2" stroke-linejoin="round"/>`;
  if(sh.overlap)s+=`<path d="M${X(sh.legH)} ${Y(0)} L${X(sh.legH+0.14)} ${Y(0)}" stroke="#0c0e10" stroke-width="2.4"/>`;
  for(const o of P.pores)s+=`<circle cx="${X(o.x)}" cy="${Y(o.y)}" r="${(o.r*S).toFixed(1)}" fill="#0f1114"/>`;
  if(P.crack)s+=`<path d="M${P.crack.map(([x,y])=>`${X(x)} ${Y(y)}`).join(' L')}" fill="none" stroke="#0c0e10" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round"/>`;
  if(reveal)s+=`<circle class="ring" cx="${X(P.mark[0])}" cy="${Y(P.mark[1])}" r="26" fill="none" stroke="#ffb070" stroke-width="3"/>`;
  return `<svg class="section" viewBox="0 0 ${W} ${H.toFixed(0)}" role="img" aria-label="Cross-section of the weld"><defs>
   <linearGradient id="bp" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#a3adb8"/><stop offset="1" stop-color="#66717c"/></linearGradient>
   <linearGradient id="bw" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f0cfa6"/><stop offset="1" stop-color="#b08660"/></linearGradient></defs>${s}</svg>`;
}

/* ---------- the same weld in 3D ---------- */
// The 3D library is the one Critical Path already uses, fetched only when a weld is first shown.
// If it can't load, or the phone has no 3D, the cross-section is still there.
let threeP=null;
function loadThree(){
  if(window.THREE)return Promise.resolve(window.THREE);
  if(!threeP)threeP=new Promise((res,rej)=>{
    const s=document.createElement('script');s.src='../critical-path/three.r159.min.js';
    s.onload=()=>window.THREE?res(window.THREE):rej(new Error('no THREE'));s.onerror=()=>{threeP=null;rej(new Error('load'))};
    document.head.appendChild(s);
  });
  return threeP;
}
// Puts a weld you can turn into `host`. Calls ready(true) once it shows, or ready(false) if it can't. Returns a function that removes it.
function weld3D(host,sh,ready){
  let dead=false,cleanup=()=>{};
  loadThree().then(T=>{
    if(dead)return;
    let r;try{r=new T.WebGLRenderer({antialias:true,alpha:true})}catch(e){return ready(false)}
    const w=host.clientWidth||340,h=host.clientHeight||220;
    r.setPixelRatio(Math.min(window.devicePixelRatio||1,2));r.setSize(w,h);
    const scene=new T.Scene(),cam=new T.PerspectiveCamera(30,w/h,.1,50),g=new T.Group(),made=[];
    const P=profile(sh),L=2.2,tee=sh.joint==='tee';
    const plate=new T.MeshStandardMaterial({color:0x8f9aa6,metalness:.45,roughness:.42});
    const weld=new T.MeshStandardMaterial({color:0xd8b088,metalness:.35,roughness:.55});
    const dark=new T.MeshStandardMaterial({color:0x0c0e10,metalness:0,roughness:1});
    const extrude=(pts,mat,len,z)=>{
      const geo=new T.ExtrudeGeometry(new T.Shape(pts.map(([x,y])=>new T.Vector2(x,y))),{depth:len,bevelEnabled:false,curveSegments:1});
      geo.translate(0,0,z);made.push(geo);g.add(new T.Mesh(geo,mat));
    };
    for(const p of P.polys)extrude(p.pts,p.role==='weld'?weld:plate,p.role==='weld'?L-0.3:L,p.role==='weld'?-(L-0.3)/2:-L/2);
    if(P.crack)extrude(P.crack.concat(P.crack.slice().reverse().map(([x,y])=>[x+0.014,y])),dark,0.9,-0.2);
    P.pores.forEach((o,i)=>{for(const [dz,k] of [[0.25,1],[-0.1,.55],[0.5,.4]]){const geo=new T.SphereGeometry(o.r*k,14,10);geo.translate(o.x,o.y,dz);made.push(geo);g.add(new T.Mesh(geo,dark))}});
    g.position.set(tee?-0.25:0,tee?-0.3:0.1,0);
    const pivot=new T.Group();pivot.add(g);scene.add(pivot);
    scene.add(new T.HemisphereLight(0xffffff,0x2a3340,1.5));
    const sun=new T.DirectionalLight(0xfff1dd,2.2);sun.position.set(3,4,5);scene.add(sun);
    const rim=new T.DirectionalLight(0x9be0ff,1.1);rim.position.set(-4,2,-3);scene.add(rim);
    cam.position.set(0,tee?0.9:0.7,tee?5.2:4.6);cam.lookAt(0,0,0);
    let yaw=-1.25,pitch=0.18,raf=0;
    const draw=()=>{pivot.rotation.set(pitch,yaw,0);r.render(scene,cam)};
    const still=window.matchMedia&&matchMedia('(prefers-reduced-motion:reduce)').matches;
    const t0=performance.now();
    const sway=now=>{const k=Math.min(1,(now-t0)/900),e=1-Math.pow(1-k,3);yaw=-1.25+0.6*e;draw();if(k<1&&!dead)raf=requestAnimationFrame(sway)};
    if(still){yaw=-0.65;draw()}else raf=requestAnimationFrame(sway);
    const el=r.domElement;el.className='gl';el.setAttribute('aria-label','The weld in 3D. Drag to turn it.');
    let down=null;
    const pd=e=>{down=[e.clientX,e.clientY];cancelAnimationFrame(raf);try{el.setPointerCapture(e.pointerId)}catch(x){}};
    const pm=e=>{if(!down)return;yaw+=(e.clientX-down[0])*.012;pitch=Math.max(-.5,Math.min(1.1,pitch+(e.clientY-down[1])*.008));down=[e.clientX,e.clientY];draw()};
    const pu=()=>{down=null};
    el.addEventListener('pointerdown',pd);el.addEventListener('pointermove',pm);el.addEventListener('pointerup',pu);el.addEventListener('pointercancel',pu);
    host.appendChild(el);
    cleanup=()=>{cancelAnimationFrame(raf);el.remove();made.forEach(x=>x.dispose());[plate,weld,dark].forEach(x=>x.dispose());r.dispose();try{r.forceContextLoss()}catch(e){}};
    ready(true);
  }).catch(()=>{if(!dead)ready(false)});
  return()=>{dead=true;cleanup()};
}

/* ---------- a radiograph film ---------- */
// The same number always draws the same film.
function rng(seed){let s=seed>>>0;return()=>{s=(s+0x6D2B79F5)|0;let t=Math.imul(s^s>>>15,1|s);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296}}
// Draws the film for one discontinuity and returns where it is, as fractions of the film's width and height.
function film(canvas,id,seed){
  const W=canvas.width=720,H=canvas.height=300,c=canvas.getContext('2d'),R=rng(seed);
  const y0=H/2+(R()-.5)*16,hb=44+R()*10,p1=R()*6,p2=R()*6;
  const edge=(x,sg)=>y0+sg*(hb+2.5*Math.sin(x/27+p1)+1.5*Math.sin(x/9+p2));
  c.fillStyle='#33373b';c.fillRect(0,0,W,H);
  // The weld is thicker than the plate, so it shows as a lighter band with soft edges.
  for(let k=0;k<7;k++){
    c.beginPath();c.moveTo(0,edge(0,-1)+k*4.5);
    for(let x=0;x<=W;x+=8)c.lineTo(x,edge(x,-1)+k*4.5);
    for(let x=W;x>=0;x-=8)c.lineTo(x,edge(x,1)-k*4.5);
    c.closePath();c.fillStyle='rgba(205,212,218,.13)';c.fill();
  }
  c.strokeStyle='rgba(255,255,255,.035)';c.lineWidth=2;
  for(let x=-20;x<W;x+=9+R()*3){c.beginPath();c.moveTo(x,y0-hb+6);c.quadraticCurveTo(x+16,y0,x,y0+hb-6);c.stroke()}
  const ink=a=>`rgba(14,16,18,${a})`,cx=200+R()*320;
  let at=[cx,y0,60];
  if(id==='porosity'){
    const n=6+Math.floor(R()*8);
    for(let i=0;i<n;i++){const x=cx+(R()-.5)*190,y=y0+(R()-.5)*hb*1.3,r=2.5+R()*5;const g=c.createRadialGradient(x,y,0,x,y,r);g.addColorStop(0,ink(.9));g.addColorStop(.7,ink(.7));g.addColorStop(1,ink(0));c.fillStyle=g;c.beginPath();c.arc(x,y,r,0,7);c.fill()}
    at=[cx,y0,110];
  }else if(id==='slag'){
    const n=2+Math.floor(R()*2),sg=R()<.5?-1:1;
    for(let i=0;i<n;i++){const x=cx-110+i*95+R()*20,y=y0+sg*hb*(.25+R()*.25),len=34+R()*52;
      c.beginPath();c.moveTo(x,y);const top=[],bot=[];
      for(let d=0;d<=len;d+=6){top.push([x+d,y-(1.5+R()*4.5)]);bot.push([x+d,y+(1.5+R()*4.5)])}
      top.forEach(p=>c.lineTo(p[0],p[1]));c.lineTo(x+len+4,y);bot.reverse().forEach(p=>c.lineTo(p[0],p[1]));c.closePath();c.fillStyle=ink(.72);c.fill()}
    at=[cx,y0+sg*hb*.35,125];
  }else if(id==='ijp'){
    const len=220+R()*180,x=cx-len/2;c.strokeStyle=ink(.88);c.lineWidth=3.2;c.lineCap='butt';
    c.beginPath();c.moveTo(x,y0);c.lineTo(x+len*.55,y0);c.moveTo(x+len*.62,y0);c.lineTo(x+len,y0);c.stroke();
    at=[cx,y0,Math.min(150,len/2+10)];
  }else if(id==='fusion'){
    const sg=R()<.5?-1:1,len=150+R()*150,x=cx-len/2,y=y0+sg*hb*.5;
    c.strokeStyle=ink(.28);c.lineWidth=6;c.beginPath();c.moveTo(x,y-sg*2.5);c.lineTo(x+len,y-sg*2.5);c.stroke();
    c.strokeStyle=ink(.85);c.lineWidth=2.4;c.beginPath();c.moveTo(x,y);c.lineTo(x+len,y);c.stroke();
    at=[cx,y,Math.min(130,len/2+10)];
  }else if(id==='crack'){
    const len=150+R()*150;let x=cx-len/2,y=y0+(R()-.5)*hb*.8;
    c.strokeStyle=ink(.92);c.lineWidth=1.5;c.lineJoin='miter';c.beginPath();c.moveTo(x,y);
    const end=x+len;while(x<end){x+=7+R()*8;y+=(R()-.5)*11;c.lineTo(x,y);if(R()<.12){c.lineTo(x+5,y+(R()-.5)*16);c.moveTo(x,y)}}
    c.stroke();at=[cx,y0,Math.min(130,len/2+10)];
  }else if(id==='tungsten'){
    const n=2+Math.floor(R()*3);
    for(let i=0;i<n;i++){const x=cx+(R()-.5)*150,y=y0+(R()-.5)*hb*1.2,r=2.2+R()*3;c.fillStyle='rgba(255,255,255,.96)';c.beginPath();
      for(let a=0;a<6;a++){const q=a/6*Math.PI*2,rr=r*(.7+R()*.6);c.lineTo(x+Math.cos(q)*rr,y+Math.sin(q)*rr)}c.closePath();c.fill()}
    at=[cx,y0,95];
  }else if(id==='undercut'){
    const sg=R()<.5?-1:1,len=200+R()*160;let x=cx-len/2;const end=x+len;
    c.strokeStyle=ink(.62);c.lineCap='round';
    while(x<end){const seg=22+R()*46;c.lineWidth=2.5+R()*2.5;c.beginPath();c.moveTo(x,edge(x,sg)+sg*1.5);for(let d=6;d<=seg;d+=6)c.lineTo(x+d,edge(x+d,sg)+sg*(1.5+R()*1.5));c.stroke();x+=seg+6+R()*16}
    at=[cx,y0+sg*hb,Math.min(150,len/2+10)];
  }else if(id==='burn'){
    const r=15+R()*8;c.save();c.translate(cx,y0);c.scale(1.25,1);
    const g=c.createRadialGradient(0,0,0,0,0,r);g.addColorStop(0,ink(.92));g.addColorStop(.75,ink(.8));g.addColorStop(1,ink(0));c.fillStyle=g;c.beginPath();c.arc(0,0,r,0,7);c.fill();
    c.strokeStyle='rgba(255,255,255,.22)';c.lineWidth=4;c.beginPath();c.arc(0,0,r+2,0,7);c.stroke();c.restore();
    at=[cx,y0,r+34];
  }
  // Film grain, darker corners, and the lead letters a radiographer tapes beside the weld.
  const im=c.getImageData(0,0,W,H),d=im.data;
  for(let i=0;i<d.length;i+=4){const n=(R()-.5)*20;d[i]+=n;d[i+1]+=n;d[i+2]+=n}
  c.putImageData(im,0,0);
  const v=c.createRadialGradient(W/2,H/2,H*.4,W/2,H/2,W*.62);v.addColorStop(0,'rgba(0,0,0,0)');v.addColorStop(1,'rgba(0,0,0,.5)');c.fillStyle=v;c.fillRect(0,0,W,H);
  c.fillStyle='rgba(236,241,246,.82)';c.font='700 20px ui-monospace,Menlo,monospace';
  c.fillText('W'+(10+Math.floor(R()*89)),20,34);c.fillText('0',20,H-18);c.fillText('1',W-32,H-18);
  c.fillStyle='rgba(255,255,255,.10)';c.fillRect(W-128,16,96,26);
  c.fillStyle=ink(.5);for(const hx of [W-108,W-84,W-58])c.fillRect(hx,26,5,5);
  return{x:at[0]/W,y:at[1]/H,r:at[2]/W};
}

return { weldSVG, weld3D, film };
})();
