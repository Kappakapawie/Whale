// Model sheet: renders every 3D creature model (MODELS3D) from five angles into docs/creature-sheet.png.
// Needs Playwright and the game served on :8123. Usage: node tools/model-sheet.js
const {chromium}=require('playwright');const fs=require('fs');(async()=>{
const b=await chromium.launch();const p=await b.newPage();await p.goto('http://localhost:8123');await p.waitForTimeout(800);
const url=await p.evaluate(()=>{
  // one row per model: the creatures that use it (names) and a colour
  const users={};
  const add=(shape,name,color)=>{(users[shape]=users[shape]||{names:[],color}).names.push(name);};
  for(const s of CONFIG.species)add(s.shape,s.name,s.color);
  for(const h of CONFIG.hunters.list)add(h.shape,h.name,h.color);
  for(const f of CONFIG.fauna)add(f.shape,f.name,f.color);
  add('orca','Orca','#16181c');add('sub','Submarine','#3d444c');
  const shapes=Object.keys(MODELS3D).filter(k=>users[k]);
  const poses=[['side',0,0],['three-quarter',0.7,0.15],['head-on',Math.PI/2-0.12,0],['from behind',2.4,-0.1],['from above',0.25,1.15]];
  const LW=230,CW=190,RH=132,HEAD=70;
  const cv=document.createElement('canvas');cv.width=LW+CW*poses.length+20;cv.height=HEAD+RH*shapes.length+20;
  const ctx=cv.getContext('2d');
  const g=ctx.createLinearGradient(0,0,0,cv.height);g.addColorStop(0,'#0b2e4a');g.addColorStop(1,'#04101c');ctx.fillStyle=g;ctx.fillRect(0,0,cv.width,cv.height);
  ctx.fillStyle='#e6f7fa';ctx.font='bold 26px system-ui';ctx.fillText('Deep Echo - creature models',20,38);
  ctx.font='14px system-ui';ctx.fillStyle='#9ed9e3';poses.forEach(([n],i)=>{ctx.textAlign='center';ctx.fillText(n,LW+CW*i+CW/2,HEAD-10);});ctx.textAlign='left';
  M3D_VIEW.px=1;
  shapes.forEach((sh,r)=>{
    const y0=HEAD+r*RH;
    ctx.fillStyle=r%2?'rgba(255,255,255,0.03)':'rgba(255,255,255,0.06)';ctx.fillRect(10,y0,cv.width-20,RH-4);
    ctx.fillStyle='#e6f7fa';ctx.font='bold 15px system-ui';ctx.fillText(sh,20,y0+26);
    ctx.fillStyle='#9ed9e3';ctx.font='12px system-ui';
    const names=users[sh].names;let line='',ly=y0+46;
    for(const n of names){const t=line?line+', '+n:n;if(ctx.measureText(t).width>LW-30){ctx.fillText(line+',',20,ly);ly+=16;line=n;}else line=t;}
    if(line)ctx.fillText(line,20,ly);
    poses.forEach(([n,yaw,roll],i)=>{
      const c={x:LW+CW*i+CW/2,y:y0+RH/2-2,angle:0,scale:sh==='ray'?0.72:sh==='sunfish'?0.75:sh==='crab'?1.2:1.45,shapeName:sh,vx:30,vy:0,
        v3:{yaw,roll,phase:1.2,amp:0.6,t:0,a:0,seed:1}};
      drawCreature3D(ctx,c,0,{color:users[sh].color,frozen:true});
    });
  });
  return cv.toDataURL('image/png');
});
fs.writeFileSync('docs/creature-sheet.png',Buffer.from(url.split(',')[1],'base64'));console.log('wrote docs/creature-sheet.png');await b.close();})();
