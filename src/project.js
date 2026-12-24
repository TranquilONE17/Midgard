// Persistent data never contains browser state or file system paths.
(function () {
  "use strict";
  const G=globalThis.MidGeometry, T=globalThis.MidTerrain, C=globalThis.MidTimeline;
  const spacing=15.625;
  const sizes={
    building:[70,44,29], road:[100,20,0.65], tree:[18,18,31], mesh:[50,50,45],
    lighthouse:[1,1,1], airstrip:[1,1,1], outpost:[1,1,1], marina:[1,1,1]
  };
  const copy=o=>({...o});
  function make(kind,x,y,id,props={}) {
    const [length,width,height]=sizes[kind];
    return {id,kind,x,y,length,width,height,yaw:0,offset:0,...props};
  }
  function create(seed=0,flat=false) {
    const heights=flat?new Float32Array(66049).fill(8):T.generate(seed);
    const objects=[];
    if(!flat && !seed) {
      for(const [kind,x,y] of [['outpost',-480,299],['marina',50,-175],['lighthouse',1270,-670],['airstrip',565,905]])
        objects.push(make(kind,x,y,'pin-'+kind));
    }
    return {format:'Midgard-4',name:flat?'New plateau':seed?'Island '+seed:'Kestrel Cay',
            spacing,heights,objects,assets:[],keys:flat?[]:C.demo()};
  }
  // Assets and mesh data are immutable while editing. Snapshots share them.
  function snapshot(p) {
    const out={...p,heights:p.heights.slice(),objects:p.objects.map(copy),assets:p.assets.slice(),keys:p.keys.map(copy)};
    if(p.story){out.story=MidStory.validate(p.story);out.mission=copy(p.mission)}
    return out;
  }
  function check(ok,msg){if(!ok)throw Error(msg)}
  function num(n,min,max,label) {
    check(Number.isFinite(n)&&n>=min&&n<=max,'Invalid '+label);return n;
  }
  function str(s,n=80){
    check(typeof s==='string'&&s.length<=n,'Invalid text field');return s;
  }
  function unique(list){
    const ids=new Set();
    list.forEach(item=>{
      check(/^[\w-]{1,64}$/.test(str(item.id))&&!ids.has(item.id),'Invalid or duplicate ID');ids.add(item.id)
    });
    return ids;
  }
  function cleanAsset(a) {
    check(a&&typeof a==='object','Invalid mesh');
    const {id,name,vertices,faces}=a;
    check(Array.isArray(vertices)&&vertices.length>=3&&vertices.length<=G.LIMITS.vertices,'Check mesh vertices');
    check(Array.isArray(faces)&&faces.length>0&&faces.length<=G.LIMITS.faces,'Check mesh triangles');
    for(const v of vertices)check(Array.isArray(v)&&v.length===3&&
      v.every(n=>Number.isFinite(n)&&Math.abs(n)<=G.LIMITS.coordinate),'Invalid vertex');
    for(const f of faces) {
      check(Array.isArray(f)&&f.length===3&&f.every(i=>Number.isInteger(i)&&i>=0&&i<vertices.length),'Invalid triangle');
      const p=vertices[f[0]],q=vertices[f[1]],r=vertices[f[2]];
      const ux=q[0]-p[0],uy=q[1]-p[1],uz=q[2]-p[2];
      const vx=r[0]-p[0],vy=r[1]-p[1],vz=r[2]-p[2];
      // A nonzero cross product excludes repeated corners and collinear faces.
      check(uy*vz!==uz*vy || uz*vx!==ux*vz || ux*vy!==uy*vx,'Degenerate triangle');
    }
    return {id,name:str(name,120),vertices,faces};
  }
  function object(o,assets) {
    check(o&&typeof o.kind==='string'&&Object.hasOwn(sizes,o.kind),'Unknown object');
    const out={id:o.id,kind:o.kind};
    for(const k of ['length','width','height'])out[k]=num(o[k],0.05,6000,k);
    for(const k of ['x','y'])out[k]=num(o[k],-2000,2000,k);
    out.yaw=num(o.yaw,-3600,3600,'yaw');
    out.offset=num(o.offset,-1000,1000,'offset');
    if(o.kind==='mesh'){
      check(assets.has(o.asset),'Missing imported mesh');out.asset=o.asset;
    }
    return out;
  }
  function budget(objects,assets){
    check(objects.length<=5000,'Limit of 5,000 objects');
    let n=0;
    // Count every instance at its exported resolution, including unused vertices.
    for(const o of objects)n+=G.cost(o,assets);
    check(n<=300000,'Too much geometry. Reduce mesh copies or road lengths.');
  }
  function checkSize(text){
    check(typeof text==='string'&&text.length<=16000000&&new TextEncoder().encode(text).length<=16000000,'Project exceeds 16 MB');
  }
  function parse(text){
    checkSize(text);
    const p=JSON.parse(text);
    check(p&&['Midgard-1','Midgard-2','Midgard-4','Midgard-5'].includes(p.format),'Expected a Midgard 1, 2, 4 or 5 project');
    check(p.spacing===spacing&&Array.isArray(p.heights)&&p.heights.length===66049,'Expected a 257 × 257 map');
    p.heights.forEach(h=>num(h,-150,750,'terrain elevation'));
    if(p.format==='Midgard-1'||p.format==='Midgard-2'){
      check(p.objects===undefined,'Unrecognized legacy objects');
      const sites=p.sites??[];
      check(Array.isArray(sites)&&sites.length<=5000,'Invalid marker list');
      p.objects=sites.map((s,i)=>{
        check(s&&typeof s.key==='string'&&/^site:(outpost|marina|airstrip|lighthouse)$/.test(s.key),'Unknown marker');
        check(Number.isInteger(s.x)&&Number.isInteger(s.y),'Expected whole grid coordinates');
        return make(s.key.slice(5),(num(s.x,0,256,'column')-128)*spacing,(128-num(s.y,0,256,'row'))*spacing,'site-'+i);
      });
      p.assets=[];p.keys=[];p.name='Kestrel Cay';
    }
    check(Array.isArray(p.assets)&&p.assets.length<=30,'Invalid mesh library');
    const assets=p.assets.map(cleanAsset),refs=unique(assets);
    check(Array.isArray(p.objects)&&p.objects.length<=5000,'Invalid object list');
    const objects=p.objects.map(o=>object(o,refs));unique(objects);budget(objects,assets);
    check(Array.isArray(p.keys)&&p.keys.length<=120,'Invalid shot count');
    const keys=C.validate(p.keys);unique(keys);
    for(const k of keys){str(k.label,60);str(k.caption,160)}
    const out={format:'Midgard-4',name:str(p.name),spacing,heights:new Float32Array(p.heights),objects,assets,keys};
    if(p.format==='Midgard-5'){
      out.format=p.format;
      out.story=MidStory.validate(p.story);
      const state=MidStory.validateState(p.mission,out.story);
      // Loading a file must never start a cutscene or count it as watched.
      out.mission=Object.hasOwn(out.story.scenes,state.phase)?MidStory.next(state,out.story,'cancel'):state;
    }
    return out;
  }
  function stringify(p) {
    const text=JSON.stringify({...p,heights:Array.from(p.heights)});
    checkSize(text);
    return text;
  }
  function report(p){
    const stats=T.stats(p.heights);
    let submerged=0,overhang=0,uneven=0;
    for(const o of p.objects){
      if(!['building','mesh','tree','road'].includes(o.kind))continue;
      const r=o.yaw*Math.PI/180, a=Math.cos(r), b=Math.sin(r);
      const z=G.sample(p.heights,o.x,o.y)+o.offset;
      if(z<0)submerged++;
      let off=false,diff=0;
      for(const u of [-1,1])for(const v of [-1,1]){
        const x=o.x+(u*o.length*a-v*o.width*b)/2, y=o.y+(u*o.length*b+v*o.width*a)/2;
        if(Math.max(Math.abs(x),Math.abs(y))>2000)off=true;
        diff=Math.max(diff,Math.abs(G.sample(p.heights,x,y)-z));
      }
      if(off)overhang++;
      if(diff>3&&['building','mesh'].includes(o.kind))uneven++;
    }
    return {stats,submerged,overhang,uneven};
  }
  const api={create,make,snapshot,parse,stringify,budget,report};
  globalThis.MidProject=api;
  if(typeof module!=='undefined'&&module.exports) module.exports=api;
})();
