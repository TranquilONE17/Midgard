// Midgard Island Studio. All edits stay on this device.
(function(){
'use strict';
const $=id=>document.getElementById(id), all=q=>[...document.querySelectorAll(q)];
const P=MidProject, T=MidTerrain, G=MidGeometry, C=MidTimeline, V=MidView;
const canvas=$('overlay'), ctx=canvas.getContext('2d'), world=$('world');
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v)), cap=s=>s.charAt(0).toUpperCase()+s.slice(1);
const pin=o=>['marina','airstrip','outpost','lighthouse'].includes(o.kind);
const visible=o=>$(pin(o)?'pins':o.kind==='tree'?'trees':'solids').checked;
const uid=()=>Array.from(crypto.getRandomValues(new Uint32Array(3)),n=>n.toString(36)).join('-');
const home=()=>({angle:.55,tilt:.59,zoom:1.28,dx:0,dy:0});
let p=P.create(),past=[],future=[],sel=new Set(),cam=home(),plan=false,panel='sculpt',tool='raise';
let selectedAsset='',hover=null,drag=null,road=null,grid=false,contours=false;
let selectedKey=0,time=0,playing=false,returnView=null,then=0;
let renderer,w,h,scale,dpr,needsScene=true,needsTerrain=true,frame=0,toastTimer,saveTimer;
const key='midgard.studio.autosave.v4';
let autosaveLock=false,unsaved=false;
function note(msg){
  clearTimeout(toastTimer);$('status').textContent=msg;$('status').hidden=false;
  toastTimer=setTimeout(()=>$('status').hidden=true,3800);
}
function fail(e){$('fatal').textContent=e.message;$('fatal').hidden=false}
try{renderer=V.setup(world)}catch(e){fail(e);return}
world.addEventListener('webglcontextlost',e=>{e.preventDefault();fail(Error('View suspended. Save your project before reloading.'))});
world.addEventListener('webglcontextrestored',()=>{
  renderer=V.setup(world);$('fatal').hidden=true;redraw(true,true);
});
function resize(){
  const box=canvas.getBoundingClientRect();
  dpr=Math.min(2,window.devicePixelRatio||1);scale=Math.max(.1,Math.min(box.width,box.height*1.25)/1024);
  w=box.width/scale;h=box.height/scale;
  for(const el of [canvas,world]){el.width=Math.round(box.width*dpr);el.height=Math.round(box.height*dpr)}
  redraw();
}
function redraw(terrain=false,scene=false){
  needsTerrain||=terrain;needsScene||=scene||terrain;
  if(!frame)frame=requestAnimationFrame(render);
}
function render(){
  frame=0;
  if(needsTerrain)renderer.terrain(p.heights);
  if(needsScene)renderer.scene(p,sel,visible);
  needsTerrain=needsScene=false;
  renderer.draw(cam,w,h,{grid:grid&&!returnView,contours:contours&&!returnView});
  $('compass').style.transform='rotate('+cam.angle+'rad)';
  const k=scale*cam.zoom*2.75/15.625;
  const m=[1000,500,250,100,50,25,10].find(n=>k*n<120)||10;
  $('bar').textContent=m+' m';$('bar').style.width=m*k+'px';
  drawOverlay();
}
function xy(o){return V.project(cam,o.x,o.y,G.sample(p.heights,o.x,o.y)+(o.offset||0))}
function drawOverlay(){
  ctx.setTransform(1,0,0,1,0,0);ctx.clearRect(0,0,canvas.width,canvas.height);
  if(returnView)return;
  ctx.setTransform(scale*dpr,0,0,scale*dpr,canvas.width/2,canvas.height/2);
  const r=1/scale;
  for(const o of p.objects){
    if(!visible(o))continue;
    const [x,y]=xy(o), chosen=sel.has(o.id);
    if(!chosen&&!pin(o)&&panel!=='place')continue;
    if(Math.abs(x)>w/2+40||Math.abs(y)>h/2+40)continue;
    const color=chosen?'#ffcf72':pin(o)?'#ffdb98':'#e6ede588';
    if(pin(o)){
      ctx.font='600 '+12*r+'px Segoe UI, sans-serif';
      const text=cap(o.kind),lw=ctx.measureText(text).width;
      ctx.fillStyle='#091a22e8';ctx.beginPath();ctx.roundRect(x-(lw+18*r)/2,y-36*r,lw+18*r,22*r,5*r);ctx.fill();
      ctx.fillStyle=color;ctx.textAlign='center';ctx.fillText(text,x,y-21*r);
      ctx.strokeStyle=color;ctx.lineWidth=r;ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x,y-14*r);ctx.stroke();
    }
    if(!pin(o)&&!chosen&&o.kind==='tree')continue;
    ctx.fillStyle=color;ctx.strokeStyle='#0b2735';ctx.lineWidth=1.5*r;
    ctx.beginPath();ctx.arc(x,y,(chosen?6:pin(o)?4:3)*r,0,7);ctx.fill();ctx.stroke();
    if(chosen){ctx.strokeStyle=color;ctx.beginPath();ctx.arc(x,y,10*r,0,7);ctx.stroke()}
  }
  if(!hover||['orbit','pan'].includes(drag?.type))return;
  const [x,y]=xy(hover);
  ctx.lineWidth=1.5*r;ctx.strokeStyle='#fff';ctx.beginPath();
  if(panel==='sculpt'||tool==='grove'){
    const radius=(tool==='grove'?110:+$('radius').value)*cam.zoom*2.75/15.625;
    ctx.ellipse(x,y,radius,radius*cam.tilt,0,0,7);
    ctx.fillStyle='#effff614';ctx.fill();
  }else if(tool==='road'&&road){
    ctx.moveTo(...xy(road));ctx.lineTo(x,y);ctx.strokeStyle='#ffdc7c';
  }else if(panel==='place'){ctx.arc(x,y,4*r,0,7)}
  ctx.stroke();
}
function clicked(s,q){
  let best=17/scale,result=null;
  for(const o of p.objects){
    if(!visible(o))continue;
    const [x,y]=xy(o);
    let d=Math.hypot(x-s.x,y-s.y);
    if(pin(o)&&Math.abs(x-s.x)<36/scale&&Math.abs(y-s.y-25/scale)<11/scale)d=0;
    if(!pin(o)&&q){
      const a=o.yaw*Math.PI/180, u=q.x-o.x,v=q.y-o.y;
      if(Math.abs(u*Math.cos(a)+v*Math.sin(a))<=o.length/2&&Math.abs(v*Math.cos(a)-u*Math.sin(a))<=o.width/2)d=Math.min(d,9/scale);
    }
    if(d<=best){best=d;result=o}
  }
  return result;
}
// Edits form one undo entry per gesture. Autosave holds only a completed project.
function checkpoint(){
  past.push(P.snapshot(p));if(past.length>32)past.shift();future=[];
}
function flush(){
  if(!unsaved||autosaveLock)return;
  if(drag){saveTimer=setTimeout(flush,420);return}
  try{
    localStorage.setItem(key,P.stringify(p));$('recover').disabled=false;
    $('autosave').textContent='Autosaved on this device';unsaved=false;
  }catch{$('autosave').textContent='Autosave unavailable · Save JSON'}
}
function changed(){
  // Roll back an edit that would leave the user with an unsaveable map.
  if(p.assets.length){
    try{P.stringify(p)}catch(e){
      p=past.pop();sel.clear();note('Edit canceled. '+e.message);sync();return;
    }
  }
  clearTimeout(saveTimer);unsaved=true;
  if(autosaveLock)$('autosave').textContent='Earlier autosave kept · Save JSON';
  else{$('autosave').textContent='Saving…';saveTimer=setTimeout(flush,420)}
  sync();
}
function edit(fn){
  if(drag)return;
  stop();const before=P.snapshot(p);
  try{fn();P.budget(p.objects,p.assets);C.validate(p.keys)}
  catch(e){p=before;note(e.message);sync();return}
  past.push(before);if(past.length>32)past.shift();future=[];changed();
}
function history(from,to){
  if(!from.length||drag)return;
  stop();to.push(P.snapshot(p));p=from.pop();sel.clear();road=null;time=0;selectedKey=0;changed();
}
function load(next){
  stop();checkpoint();p=next;sel.clear();road=null;time=0;selectedKey=0;
  $('filter').value='';setPanel('sculpt');cam=home();view(false);changed();
}
function sync(){
  $('undo').disabled=!past.length;$('redo').disabled=!future.length;
  $('name').value=p.name;
  const ids=new Set(p.objects.map(o=>o.id));
  for(const id of sel)if(!ids.has(id))sel.delete(id);
  const a=T.stats(p.heights);
  $('landStats').replaceChildren();
  for(const s of [a.land.toFixed(2)+' km² land',Math.round(a.peak)+' m peak']){
    const el=document.createElement('span');el.textContent=s;$('landStats').append(el);
  }
  if(tool==='mesh'&&!p.assets.some(a=>a.id===selectedAsset))setTool('select');
  list();inspect();keys();assetList();redraw(true,true);
}
function button(parent,text,fn,id){
  const b=document.createElement('button');b.textContent=text;b.onclick=fn;
  if(id)b.id=id;parent.append(b);return b;
}
function label(o){return o.kind==='mesh'?p.assets.find(a=>a.id===o.asset).name:cap(o.kind)}
function row(parent,icon,title,end,on,fn){
  const b=button(parent,'',fn);b.classList.toggle('active',on);
  for(const [tag,s] of [['i',icon],['span',title],['small',end]]){
    const el=document.createElement(tag);el.textContent=s;b.append(el);
  }
}
function list(){
  $('objects').replaceChildren();$('count').textContent=p.objects.length;
  const filter=$('filter').value.trim().toLowerCase();
  let n=0;
  for(let i=p.objects.length-1;i>=0;i--){
    const o=p.objects[i],title=label(o)+' '+(i+1);
    if(!visible(o)||!title.toLowerCase().includes(filter))continue;
    row($('objects'),pin(o)?'◇':o.kind==='tree'?'▲':o.kind==='road'?'╱':'□',title,
      Math.round(G.sample(p.heights,o.x,o.y)+o.offset)+' m',sel.has(o.id),e=>{
        setPanel('place');setTool('select');pick(o,e.shiftKey||e.ctrlKey||e.metaKey);
      });
    if(++n>=250)break;
  }
  if(!n)$('objects').textContent=p.objects.length?'No matches':'No objects yet';
  if(n===250)$('objects').append('Filter to see more objects.');
}
function assetList(){
  $('assets').replaceChildren();
  for(const a of p.assets)row($('assets'),'□',a.name,'',tool==='mesh'&&selectedAsset===a.id,
    ()=>{selectedAsset=a.id;setTool('mesh')});
}
function pick(o,add=false){
  if(!add)sel.clear();
  if(o){if(sel.has(o.id))sel.delete(o.id);else sel.add(o.id)}
  list();inspect();redraw(false,true);
}
const chosen=()=>p.objects.filter(o=>sel.has(o.id));
function inspect(){
  const group=chosen(),o=group[0],multi=group.length>1;
  $('properties').hidden=!o;$('nothing').hidden=!!o;if(!o)return;
  $('selection').textContent=multi?group.length+' objects':label(o);
  $('fields').replaceChildren();
  $('level').hidden=group.some(x=>!['building','mesh'].includes(x.kind));
  if(multi)return;
  for(const [field,title,min,max] of [
    ['x','East X · m',-2000,2000],['y','North Y · m',-2000,2000],
    ['offset','Z offset · m',-1000,1000],['yaw','Yaw · °',-3600,3600],
    ['length','Length · m',.05,6000],['width','Width · m',.05,6000],['height','Height · m',.05,6000]
  ]){
    if(pin(o)&&min>0)continue;
    const l=document.createElement('label'),input=document.createElement('input');l.textContent=title;
    Object.assign(input,{id:'field-'+field,type:'number',min,max,step:'any',value:+o[field].toFixed(3)});
    input.onchange=()=>{
      if(!Number.isFinite(input.valueAsNumber)||!input.validity.valid){note('Choose a value between '+min+' and '+max);input.value=o[field];return}
      edit(()=>o[field]=input.valueAsNumber);
    };
    l.append(input);$('fields').append(l);
  }
}
function remove(){if(sel.size)edit(()=>{p.objects=p.objects.filter(o=>!sel.has(o.id));sel.clear()})}
function duplicate(){
  if(!sel.size)return;
  edit(()=>{
    const copies=chosen().map(o=>({...o,x:o.x+(o.x>1910?-90:90),y:o.y+(o.y>1940?-60:60),id:uid()}));
    p.objects.push(...copies);sel=new Set(copies.map(o=>o.id));
  });
}
$('level').onclick=()=>edit(()=>chosen().forEach(o=>T.level(p.heights,o)));
$('duplicate').onclick=duplicate;$('delete').onclick=remove;
$('focus').onclick=()=>{
  stop();const group=chosen();if(!group.length)return;
  const o=group[0];cam.zoom=clamp(1700/Math.max(o.length,o.width),1,6);cam.dx=cam.dy=0;
  const [x,y]=xy(o);cam.dx=-x;cam.dy=-y;redraw();
};
$('filter').oninput=list;
for(const id of ['pins','solids','trees'])$(id).onchange=()=>{
  sel=new Set(chosen().filter(visible).map(o=>o.id));list();inspect();redraw(false,true);
};
function setPanel(id){
  stop();panel=id;
  for(const b of all('[data-panel]')){
    const on=id===b.dataset.panel;b.classList.toggle('active',on);$(b.dataset.panel).hidden=!on;
  }
  setTool(id==='sculpt'?'raise':id==='place'?'select':'camera');redraw();
}
function setTool(name){
  road=null;tool=name;canvas.style.cursor=name==='select'?'default':name==='camera'?'grab':'crosshair';
  for(const b of all('[data-tool]'))b.classList.toggle('active',b.dataset.tool===name);
  $('tip').textContent=name==='flatten'?'Start on the height you want to match. Drag across the slope.':'Drag to '+name+' the terrain. Use Map to edit below sea level.';
  $('placeTip').textContent=({road:'Click two endpoints. Roads follow the terrain. Escape cancels.',select:'Drag a model to move it. Shift-click in the list or Ctrl-click on the map to select a group.',grove:'Click to scatter trees within 110 m on dry land.',erase:'Click a marker or model to remove it.'})[name]||'Click the map to place. Edit dimensions in the inspector.';
  assetList();drawOverlay();
}
for(const b of all('[data-panel]'))b.onclick=()=>setPanel(b.dataset.panel);
for(const b of all('[data-tool]'))b.onclick=()=>setTool(b.dataset.tool);
function ranges(){$('rv').textContent=$('radius').value+' m';$('sv').textContent=$('power').value;drawOverlay()}
$('radius').oninput=$('power').oninput=ranges;

// World navigation and input
function view(isPlan){
  stop();plan=isPlan;
  if(plan){cam.angle=0;cam.tilt=1}
  else if(cam.tilt===1){cam.angle=.55;cam.tilt=.59}
  $('plan').classList.toggle('active',plan);$('persp').classList.toggle('active',!plan);hover=null;redraw();
}
function center(){
  stop();cam=home();if(plan)cam.zoom=1.04;view(plan);
}
$('home').onclick=center;
$('plan').onclick=()=>{view(true);center()};
$('persp').onclick=()=>{view(false);center()};
$('grid').onclick=()=>{$('grid').classList.toggle('active',grid=!grid);redraw()};
$('contours').onclick=()=>{$('contours').classList.toggle('active',contours=!contours);redraw()};
function screen(e){
  const r=canvas.getBoundingClientRect();
  return {x:(e.clientX-r.left-r.width/2)/scale,y:(e.clientY-r.top-r.height/2)/scale};
}
function locate(s){
  const q=V.locate(cam,s.x,s.y,p.heights);
  if(q)for(const k of ['x','y'])q[k]=clamp(q[k],-2000,2000);
  return q;
}
function snap(n){return clamp($('snap').checked?Math.round(n/25)*25:n,-2000,2000)}
function place(q){
  const x=snap(q.x),y=snap(q.y);
  if(tool==='road'&&!road){road={x,y};note('Click the end of the road.');return}
  const items=[];
  if(tool==='road'){
    const dx=x-road.x,dy=y-road.y,length=Math.hypot(dx,dy);
    if(length<2){note('Choose two distinct endpoints.');return}
    items.push(P.make('road',(road.x+x)/2,(road.y+y)/2,uid(),{length,yaw:Math.atan2(dy,dx)*180/Math.PI}));
    road=null;
  }else if(tool==='grove'){
    for(let i=0;i<28;i++){
      const r=110*Math.sqrt(Math.random()),a=Math.random()*2*Math.PI;
      const u=x+r*Math.cos(a),v=y+r*Math.sin(a);
      if(Math.max(Math.abs(u),Math.abs(v))>=2000||G.sample(p.heights,u,v)<2)continue;
      items.push(P.make('tree',u,v,uid(),{height:20+Math.random()*20,yaw:Math.random()*360}));
    }
    if(!items.length){note('Choose a dry area for trees.');return}
  }else if(tool==='mesh'){
    const {min,max}=G.bounds(p.assets.find(a=>a.id===selectedAsset).vertices);
    const dims=min.map((lo,i)=>Math.max(.05,max[i]-lo)),k=65/Math.max(...dims);
    const [length,width,height]=dims.map(v=>Math.max(.05,v*k));
    items.push(P.make('mesh',x,y,uid(),{length,width,height,asset:selectedAsset}));
  }else items.push(P.make(tool,x,y,uid()));
  $(pin(items[0])?'pins':items[0].kind==='tree'?'trees':'solids').checked=true;
  $('filter').value='';
  edit(()=>{p.objects.push(...items);sel=new Set(items.map(o=>o.id))});
}
function paint(q,prev){
  const a=prev||q,dx=q.x-a.x,dy=q.y-a.y;
  const n=Math.max(1,Math.ceil(Math.hypot(dx,dy)/Math.max(7,+$('radius').value/4)));
  for(let i=1;i<=n;i++)
    T.brush(p.heights,a.x+dx*i/n,a.y+dy*i/n,tool,+$('radius').value,+$('power').value,drag.flat);
  redraw(true);
}
canvas.oncontextmenu=e=>e.preventDefault();
canvas.onpointerdown=e=>{
  if(drag)return;
  stop();canvas.focus({preventScroll:true});canvas.setPointerCapture(e.pointerId);
  const s=screen(e),q=locate(s);
  const start=(type,more={})=>drag={type,prev:s,q,id:e.pointerId,...more};
  if(e.shiftKey||e.button===1||e.button===2||panel==='shots'){
    start(plan||e.shiftKey||e.button===1?'pan':'orbit');return;
  }
  if(e.button!==0)return;
  if(tool==='select'||tool==='erase'){
    const o=clicked(s,q);
    if(tool==='erase'){if(o){pick(o);remove()}return}
    if(!o){pick(null);return}
    if(e.ctrlKey||e.metaKey){pick(o,true);return}
    if(!sel.has(o.id))pick(o);
    if(q)start('move',{items:chosen().map(obj=>({obj,x:obj.x,y:obj.y}))});
  }else if(q&&panel==='sculpt'){
    checkpoint();start('sculpt',{flat:G.sample(p.heights,q.x,q.y)});paint(q);
  }else if(q)place(q);
};
canvas.onpointermove=e=>{
  if(drag&&drag.id!==e.pointerId)return;
  const s=screen(e);
  if(drag&&['pan','orbit'].includes(drag.type)){
    const x=s.x-drag.prev.x,y=s.y-drag.prev.y;
    if(drag.type==='orbit'){cam.angle+=x*.007;cam.tilt=clamp(cam.tilt+y*.002,.15,.98)}
    else{cam.dx=clamp(cam.dx+x,-20000,20000);cam.dy=clamp(cam.dy+y,-20000,20000)}
    drag.prev=s;redraw();return;
  }
  const q=locate(s);hover=q;
  if(q){
    $('coords').textContent='X '+Math.round(q.x)+'   Y '+Math.round(q.y)+'   Z '+G.sample(p.heights,q.x,q.y).toFixed(1)+' m';
    if(drag?.type==='sculpt'){paint(q,drag.q);drag.q=q}
    if(drag?.type==='move'){
      if(!drag.moved){checkpoint();drag.moved=true}
      const base=drag.items[0];
      for(const k of ['x','y']){
        let delta=snap(base[k]+q[k]-drag.q[k])-base[k];
        for(const item of drag.items)delta=clamp(delta,-2000-item[k],2000-item[k]);
        for(const item of drag.items)item.obj[k]=item[k]+delta;
      }
      redraw(false,true);
    }
  }
  if(!frame)drawOverlay();
};
function release(e){
  if(drag&&drag.id!==e.pointerId)return;
  const mutated=drag?.type==='sculpt'||drag?.moved;drag=null;hover=null;
  if(mutated)changed();else drawOverlay();
}
canvas.onpointercancel=canvas.onpointerup=canvas.onlostpointercapture=release;
canvas.onpointerleave=()=>{hover=null;drawOverlay()};
canvas.onwheel=e=>{
  e.preventDefault();if(drag)return;stop();
  const s=screen(e),next=clamp(cam.zoom*Math.exp(-e.deltaY*.0012),.4,12);
  cam.dx=clamp(s.x-(s.x-cam.dx)*next/cam.zoom,-20000,20000);
  cam.dy=clamp(s.y-18-(s.y-18-cam.dy)*next/cam.zoom,-20000,20000);cam.zoom=next;redraw();
};
// Camera cues are editable and saved as data, independent of the renderer.
function cameraOf(k){const {angle,tilt,zoom,dx,dy}=k;return {angle,tilt,zoom,dx,dy}}
function keyTime(i){return C.duration(p.keys.slice(0,i))}
function clock(){
  $('scrub').value=time;$('clock').textContent=time.toFixed(2)+' s';
  $('play').textContent=playing?'Ⅱ Pause':'▶ Play';$('stop').disabled=!returnView;
  $('tour').textContent=returnView?'■ Stop preview':'▶ Preview flyover';
}
function keys(){
  const total=C.duration(p.keys);
  $('keys').replaceChildren();$('scrub').max=total;
  time=clamp(time,0,total);selectedKey=clamp(selectedKey,0,Math.max(0,p.keys.length-1));
  $('play').disabled=$('scrub').disabled=$('tour').disabled=!p.keys.length;
  $('record').disabled=!p.keys.length;
  $('total').textContent=total.toFixed(2)+' s';
  p.keys.forEach((k,i)=>row($('keys'),String(i+1).padStart(2,'0'),k.label,k.seconds+'s',selectedKey===i,
    ()=>{stop();selectedKey=i;time=keyTime(i);cam=cameraOf(k);view(cam.tilt===1&&cam.angle===0);keys()}));
  const k=p.keys[selectedKey];$('keyEdit').hidden=!k;
  if(k){
    $('shotName').value=k.label;$('caption').value=k.caption;$('seconds').value=k.seconds;$('ease').value=k.ease;
    $('earlier').disabled=selectedKey===0;$('later').disabled=selectedKey===p.keys.length-1;
  }
  clock();
}
function seek(t){
  const sample=C.sample(p.keys,t);if(!sample)return;
  if(!returnView)returnView={...cam};
  time=clamp(t,0,C.duration(p.keys));cam=cameraOf(sample);
  $('sub').textContent=sample.caption;$('sub').hidden=!sample.caption;
  $('compass').hidden=$('bar').hidden=true;
  if(sample.done)playing=false;
  clock();redraw();
}
function stop(){
  playing=false;
  if(!returnView)return;
  cam=returnView;returnView=null;time=0;
  $('sub').hidden=true;$('compass').hidden=$('bar').hidden=false;clock();redraw();
}
let timer=0;
function tick(now){
  if(!playing)return;
  seek(time+Math.max(0,now-then)/1000);then=now;
  if(playing)timer=requestAnimationFrame(tick);
}
function play(){
  if(!p.keys.length)return;
  if(playing){playing=false;clock();return}
  if(time>=C.duration(p.keys))time=0;
  cancelAnimationFrame(timer);then=performance.now();playing=true;seek(time);timer=requestAnimationFrame(tick);
}
$('scrub').oninput=()=>{playing=false;seek(+$('scrub').value)};
$('tour').onclick=()=>{if(returnView)stop();else{time=0;play()}};
$('play').onclick=play;$('stop').onclick=stop;
$('capture').onclick=()=>{
  if(p.keys.length>=120){note('Maximum of 120 shots');return}
  const pose=cameraOf(cam);
  edit(()=>{selectedKey=p.keys.length;p.keys.push({...pose,id:uid(),seconds:3,label:'View '+(selectedKey+1),caption:'',ease:'smooth'})});
  $('keys').scrollTop=$('keys').scrollHeight;
};
$('updateView').onclick=()=>{
  const pose=cameraOf(cam);edit(()=>Object.assign(p.keys[selectedKey],pose));note('Camera updated');
};
for(const id of ['seconds','shotName','caption','ease'])$(id).onchange=()=>{
  const val=id==='seconds'?$(id).valueAsNumber:$(id).value;
  edit(()=>{p.keys[selectedKey][id==='shotName'?'label':id]=val});
};
function reorder(by){
  edit(()=>{const [x]=p.keys.splice(selectedKey,1);selectedKey+=by;p.keys.splice(selectedKey,0,x)});
}
$('earlier').onclick=()=>reorder(-1);$('later').onclick=()=>reorder(1);
$('removeKey').onclick=()=>edit(()=>p.keys.splice(selectedKey,1));

// Film camera tracks using a fixed aspect ratio, independent of editor chrome.
$('record').onclick=()=>safe(record);
function record(){
  stop();
  const total=C.duration(p.keys);
  if(!total)throw Error('Capture a camera view in Shots first.');
  if(total>120)throw Error('WebM recording is limited to two minutes.');
  const scene=document.createElement('canvas'),film=document.createElement('canvas');
  const mimeType=['video/webm;codecs=vp9','video/webm;codecs=vp8','video/webm'].find(
    m=>globalThis.MediaRecorder?.isTypeSupported(m));
  if(!mimeType||!film.captureStream)throw Error('WebM recording requires MediaRecorder and canvas capture. Try desktop Chrome.');
  scene.width=film.width=1280;scene.height=film.height=720;
  const out=film.getContext('2d'),r=V.setup(scene);
  r.terrain(p.heights);r.scene(p,new Set(),()=>true);
  const stream=film.captureStream(24);
  const chunks=[],rec=new MediaRecorder(stream,{mimeType,videoBitsPerSecond:5500000});
  let finished=false,timer=0,start=0;
  dialog('Recording flyover',['Keep this window visible. Close to cancel.']);
  const m=$('modal'),counter=document.createElement('p');
  film.style.width='100%';$('body').append(film,counter);
  function cleanup(){
    cancelAnimationFrame(timer);
    stream.getTracks().forEach(t=>t.stop());
    scene.getContext('webgl2')?.getExtension('WEBGL_lose_context')?.loseContext();
    m.removeEventListener('close',cancel);
    document.removeEventListener('visibilitychange',hidden);
  }
  function cancel(){
    if(finished)return;
    cancelAnimationFrame(timer);
    if(rec.state!=='inactive')rec.stop();
  }
  function hidden(){if(document.hidden&&m.open)m.close()}
  m.addEventListener('close',cancel);
  document.addEventListener('visibilitychange',hidden);
  rec.ondataavailable=e=>{if(e.data.size)chunks.push(e.data)};
  rec.onerror=()=>{finished=false;m.close();note('Video recording failed. Your project is unchanged.')};
  rec.onstop=()=>{
    cleanup();
    if(finished&&chunks.length){
      download('-flyover.webm',new Blob(chunks,{type:'video/webm'}),'video/webm');
      note('Flyover download requested');
    }else note('Recording canceled');
    if(m.open&&film.isConnected)m.close();
  };
  function paintFrame(t){
    const shot=C.sample(p.keys,t);
    r.draw(shot,1380,776.25,{grid:false,contours:false});
    out.drawImage(scene,0,0);
    if(shot.caption){
      out.save();out.font='36px Georgia,serif';out.textAlign='center';
      out.shadowColor='black';out.shadowBlur=9;out.shadowOffsetY=2;out.fillStyle='#fff';
      out.fillText(shot.caption,640,654,1150);out.restore();
    }
    counter.textContent=t.toFixed(1)+' / '+total.toFixed(1)+' seconds';
  }
  function step(){
    if(rec.state!=='recording')return;
    const t=Math.min(total,(performance.now()-start)/1000);
    paintFrame(t);
    if(t>=total){finished=true;rec.stop()}else timer=requestAnimationFrame(step);
  }
  try{
    paintFrame(0);rec.start(1000);start=performance.now();step();
  }catch(e){cleanup();m.close();throw e}
}
// Project files and export
function download(suffix,data,type='application/json'){
  const file=p.name.replace(/[^A-Za-z0-9_-]+/g,'-').replace(/^-+|-+$/g,'')||'Island';
  const a=document.createElement('a');
  a.href=URL.createObjectURL(new Blob([data],{type}));a.download=file+suffix;
  a.click();setTimeout(()=>URL.revokeObjectURL(a.href),20000);
}
function safe(fn){try{fn()}catch(e){note(e.message)}}
function save(){safe(()=>{
  const text=P.stringify(p);P.parse(text);download('.midgard.json',text);
  note('Project download requested. Keep the JSON to resume editing.');
})}
function dialog(title,description,actions=[]){
  stop();$('heading').textContent=title;$('body').replaceChildren();
  for(const s of description){
    const el=document.createElement('p');el.textContent=s;$('body').append(el);
  }
  for(const [id,text,fn] of actions){
    const b=button($('body'),text,()=>{$('modal').close();safe(fn)},id);b.className='wide';
  }
  $('modal').showModal();
}
$('newMap').onclick=()=>dialog('New map',['Start a 4 × 4 km map. Undo takes you back to the previous project. Save a copy first to keep it.'],[
  ['reset','Kestrel Cay · original terrain',()=>load(P.create())],
  ['generate','Generate a new island',()=>load(P.create(1+Math.floor(Math.random()*99999)))],
  ['flat','Flat map · 8 m plateau',()=>load(P.create(0,true))]
]);
$('export').onclick=()=>dialog('Export map',['All layers export, including hidden objects. Only a project JSON contains everything needed to resume editing.'],[
  ['obj','Wavefront OBJ · terrain and models',()=>download('.obj',G.obj(p),'text/plain')],
  ['layout','Layout JSON · objects and site markers',()=>download('-layout.json',JSON.stringify(G.layout(p),null,2))],
  ['sequence','Camera JSON · sequence and captions',()=>download('-shots.json',JSON.stringify({format:'Midgard-Shots-1',name:p.name,seconds:C.duration(p.keys),keys:p.keys},null,2))],
  ['movie','WebM · silent camera sequence',record],
  ['image','PNG · current map view',()=>{render();world.toBlob(blob=>{if(blob)download('.png',blob,'image/png')})}]
]);
$('validate').onclick=()=>safe(()=>{
  P.parse(P.stringify(p));
  const r=P.report(p);
  dialog('Map check',[
    'Project data passed validation. '+p.objects.length+' objects, '+p.assets.length+' imported meshes and '+p.keys.length+' camera shots.',
    'Elevation range '+r.stats.min.toFixed(1)+' to '+r.stats.peak.toFixed(1)+' m. Sea level is 0 m.',
    'Underwater centers · '+r.submerged+'   /   Beyond map edge · '+r.overhang+'   /   Uneven foundations · '+r.uneven,
    'Inspect flagged placements. Level building footprints with more than 3 m of corner height difference. This check does not test game collision or navigation.'
  ]);
});
$('help').onclick=()=>dialog('Island Studio',[
  'Left drag sculpts the map. Right drag orbits in 3D. Shift-drag pans. The wheel zooms. H recenters. Map mode makes underwater edits easier.',
  'Choose Objects to place a model or mark a site. Click both ends for a road. Select objects to move or edit them. Ctrl-click adds to the selection. Yaw turns counterclockwise from east.',
  'In Shots, set the camera and capture a view. Each shot moves to the next over its duration. Cut holds, then switches. Escape stops playback or cancels a road.',
  'Ctrl Z undoes, Ctrl Y redoes, Ctrl D duplicates, Delete removes, Ctrl S downloads a project. Save before closing. One recovery slot is kept when the browser permits it.',
  'Local editor preview · WebGL 2 · no native game integration. Import only OBJ geometry you have permission to use.'
]);
$('undo').onclick=()=>history(past,future);$('redo').onclick=()=>history(future,past);
$('name').onchange=()=>edit(()=>p.name=$('name').value.trim()||'Island');
$('save').onclick=save;$('open').onclick=()=>$('openFile').click();$('import').onclick=()=>$('meshFile').click();
$('openFile').onchange=async e=>{
  const file=e.target.files[0];e.target.value='';if(!file)return;
  try{
    if(file.size>16000000)throw Error('Project exceeds 16 MB');
    const next=P.parse(await file.text());P.stringify(next);load(next);note('Project loaded');
  }catch(err){note('Project unchanged. '+err.message.slice(0,140))}
};
$('meshFile').onchange=async e=>{
  const file=e.target.files[0];e.target.value='';if(!file)return;
  try{
    if(p.assets.length>=30||file.size>G.LIMITS.bytes)throw Error('Maximum 30 meshes and 4 MiB per OBJ');
    const asset=G.parseOBJ(await file.text(),uid(),file.name.slice(0,120));
    const assets=[...p.assets,asset];
    // Reserve room for thousands of placements, all shots and high-precision sculpting.
    if(new TextEncoder().encode(JSON.stringify(assets)).length>12000000)throw Error('Mesh library exceeds 12 MB');
    P.parse(P.stringify({...p,assets}));
    edit(()=>p.assets=assets);selectedAsset=asset.id;setTool('mesh');note('Click the map to place your mesh');
  }catch(err){note('OBJ unchanged. '+err.message.slice(0,120))}
};
function recover(){
  safe(()=>{
    const next=P.parse(localStorage.getItem(key));
    autosaveLock=false;load(next);note('Restored autosave');
  });
}
$('recover').onclick=()=>dialog('Local recovery',['Restore the last local snapshot or keep editing this map and resume autosaving. Save a separate project before replacing work.'],[
  ['restore','Restore snapshot',recover],
  ['resume','Replace snapshot with current project',()=>{autosaveLock=false;unsaved=true;flush()}]
]);
try{
  autosaveLock=!!localStorage.getItem(key);
  $('recover').disabled=!autosaveLock;
  if(autosaveLock)$('autosave').textContent='Previous session available';
}catch{$('autosave').textContent='Use Save project';$('recover').disabled=true}
window.addEventListener('pagehide',flush);
document.addEventListener('visibilitychange',()=>{if(document.hidden)flush()});
document.addEventListener('keydown',e=>{
  if($('modal').open||drag)return;
  if(e.key==='Escape'){stop();road=null;hover=null;drawOverlay();return}
  if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='s'){
    e.preventDefault();e.target.blur?.();save();return;
  }
  if(e.target.matches('input,select,textarea'))return;
  const k=e.key.toLowerCase();
  if(e.ctrlKey||e.metaKey){
    const fn={z:()=>$(e.shiftKey?'redo':'undo').click(),y:()=>$('redo').click(),d:duplicate}[k];
    if(fn){e.preventDefault();fn()}
  }else if(k==='h')center();
  else if(k==='delete')remove();
});
new ResizeObserver(resize).observe($('stage'));
resize();setPanel('sculpt');ranges();sync();
})();
