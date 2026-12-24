// Original miniature sets for the story director. All motion is evaluated from
// the playhead. Scrubbing backwards and recording use exactly the same poses.
(function(){
  'use strict';
  const W=1280,H=720,tau=Math.PI*2,{sin,cos}=Math;
  const clamp=x=>Math.min(1,Math.max(0,x));
  function ease(x){x=clamp(x);return x*x*(3-2*x)}
  function random(seed){
    return ()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  }
  // Only the static scenic plates are cached. The sea, lighting and actors move.
  const plates=new Map();
  function plate(name,paint){
    if(!plates.has(name)){
      const el=document.createElement('canvas');el.width=W;el.height=H;
      paint(el.getContext('2d'));plates.set(name,el);
    }
    return plates.get(name);
  }
  function gradient(g,colors){
    colors.forEach((col,i)=>g.addColorStop(i/(colors.length-1),col));return g;
  }
  const vertical=(c,y,h,...stops)=>gradient(c.createLinearGradient(0,y,0,y+h),stops);
  const across=(c,x,w,...stops)=>gradient(c.createLinearGradient(x,0,x+w,0),stops);
  function box(c,x,y,w,h,color){c.fillStyle=color;c.fillRect(x,y,w,h)}
  function oval(c,x,y,w,h,color){
    c.fillStyle=color;c.beginPath();c.ellipse(x,y,w,h,0,0,tau);c.fill();
  }
  function path(c,points,fill,pen,width=1){
    c.beginPath();for(const p of points)c.lineTo(...p);
    if(fill){c.closePath();c.fillStyle=fill;c.fill()}
    if(pen){c.strokeStyle=pen;c.lineWidth=width;c.stroke()}
  }
  function glow(c,x,y,w,h,color){
    c.save();c.translate(x,y);c.scale(w,h);
    const g=gradient(c.createRadialGradient(0,0,0,0,0,1),[color,color.slice(0,7)+'00']);
    box(c,-1,-1,2,2,g);c.restore();
  }
  function light(c,x,y,r){
    glow(c,x,y,20*r,8*r,'#35d7ff35');glow(c,x,y,5*r,5*r,'#1edcff94');
    oval(c,x,y,r*1.5,r,'#ebffff');
  }
  // A small fractal cloud field in front of a moonlit sky.
  function sky(c){
    const rnd=random(103);
    // Overlap the waterline so a fractional camera scale cannot expose a
    // partially transparent seam or a pixel from a previous shot.
    box(c,0,0,W,325,vertical(c,0,320,'#091726','#22415a','#527686','#bbbdac'));
    glow(c,876,167,475,360,'#ffedc25e');
    for(let i=0;i<340;i++)oval(c,rnd()*W,rnd()*240,rnd(),.75,'#ffffef99');
    glow(c,876,167,95,95,'#fff7df8e');oval(c,876,167,22,22,'#fff9db');
  }
  function clouds(c){
    const rnd=random(1152);
    const texture=document.createElement('canvas');texture.width=416;texture.height=120;
    const ctx=texture.getContext('2d'),pixels=ctx.createImageData(416,120);
    const field=Float32Array.from({length:65536},rnd);
    function noise(x,y){
      const ix=Math.floor(x),iy=Math.floor(y),j=ix+iy*256;
      const u=ease(x-ix),v=ease(y-iy),f=i=>field[i%65536]*(1-u)+field[(i+1)%65536]*u;
      return f(j)*(1-v)+f(j+256)*v;
    }
    for(let i=0;i<416*120;i++){
      const x=i%416,y=Math.floor(i/416);
      let n=0;
      for(let k=1;k<=64;k*=2)n+=noise((x+y*.75)*k/95,y*k/27)/Math.pow(k,.74);
      const density=clamp((n-.7)*1.65),v=y*.31+12-12*density;
      const alpha=240*density*clamp((118-y)/24);
      const k=4*i;
      pixels.data[k]=v;pixels.data[k+1]=17+v;pixels.data[k+2]=33+v;pixels.data[k+3]=alpha;
    }
    ctx.putImageData(pixels,0,0);c.drawImage(texture,0,0,W,321);
  }
  function cliffs(c){
    const rnd=random(8953);
    for(let j=0;j<3;j++){
      const pts=[[0,321]];let crag=0;
      for(let x=0;x<=W;x+=3){
        crag=.93*crag+rnd()*6-3;
        pts.push([x,320-(65-j*19+18*sin(x*.017+j)+6*sin(x*.073)+crag)*clamp((Math.abs(x-696)-284)/244)]);
      }
      pts.push([W,321]);path(c,pts,['#697d81','#435c68','#203b47'][j]);
    }
    box(c,0,316,W,7,vertical(c,316,7,'#fdfff000','#dbedd599','#688c9200'));
  }
  function sea(c,t){
    c.drawImage(plate('sky',sky),0,0);
    // Separate drifting cloud layer keeps moon and horizon fixed.
    c.drawImage(plate('clouds',clouds),-134+126*sin(t*.18-.72),0,W+268,H);
    c.drawImage(plate('cliffs',cliffs),0,0);
    box(c,0,321,W,400,vertical(c,321,390,'#637e85','#264858','#092533','#061722'));
    glow(c,876,326,165,245,'#ecedd759');
    const rnd=random(1127);
    // Near bands of swell move faster and have larger wavelets.
    for(let i=0;i<3900;i++){
      const d=rnd()**2,a=rnd()*tau;
      const x=rnd()*(W+120)-65+(5+9*d)*sin(a+t*.65);
      const y=323+405*d+(1+6*d)*sin(a+t*1.3);
      // Always take the same number of samples, including glinting waves.
      const lit=Math.abs(x-876)<(64+144*d)*rnd()&&sin(a+t*2)>0;
      const width=(3+d*75)*rnd(),shade=rnd()<.5?'#0d203866':'#99d4dc38';
      box(c,x,y,width,.6+3*d,lit?'#fff8d999':shade);
    }
  }
  function beacon(c,t,x,y,strength){
    c.save();c.globalAlpha*=strength;
    light(c,x,y,4+sin(t*3)*.5);
    glow(c,x,352,24,92,'#53faff4f');
    for(let i=1;i<42;i++){
      const w=5+i*.7;
      box(c,x+sin(i*70+t)*w-w/2,320+i**1.4,w,1.8,'#88fdff8f');
    }
    c.restore();
  }
  function seaShot(c,t,p,visual){
    const travel=visual==='signal'?ease((p-.14)*4):0;
    const x=514+travel*436,y=252-6*travel;
    c.save();c.translate(-128,-37);c.scale(1.2,1.2);
    sea(c,t);
    if(visual!=='ring'){
      if(travel>0){
        const alpha=1-ease((p-.38)*1.8);
        beacon(c,t,514,252,.55*alpha);
        c.save();c.globalAlpha=alpha;
        path(c,[[514,252],[x,y-2],[x,y+2]],across(c,514,x-513,'#2ec8fc00','#9affff'));
        glow(c,x-50,y,125,7,'#4aecff98');c.restore();
      }
      beacon(c,t,x,y,1);
    }
    c.restore();
  }
  // The relic is a pitched, faceted annulus with a patinated brass rim.
  function ring(c,x,y,r,tilt,yaw,shine){
    c.save();c.translate(x,y);c.rotate(yaw);
    const f=4.7,depth=Math.sqrt(1-tilt*tilt);
    const at=(a,radius,h=0)=>{
      const z=radius*sin(a),k=r*f/(f-z*depth-h*tilt);
      return [radius*cos(a)*k,(z*tilt-h*depth)*k];
    };
    const rnd=random(261),N=72,da=tau/N;
    for(const inside of [true,false]){
      const k=inside ? .62 : 1;
      for(let i=inside?36:0;i<(inside?72:36);i++){
        const a=i*da,b=a+da;
        path(c,[at(a,k),at(b,k),at(b,k,-.2),at(a,k,-.2)],
          'hsl(31 49% '+(9+9*cos(5*a)+rnd()*6)+'%)','#2e2319',.65);
      }
    }
    for(let i=0;i<N;i++){
      const a=i*da,b=a+da,lit=37+21*sin(3*a)+10*cos(7*a)+rnd()*10;
      const edge='hsl(38 64% '+lit+'%)';
      path(c,[at(a,1),at(b,1),at(b,.62),at(a,.62)],edge,edge,.8);
      for(const [k,col] of [[1,'#ffdf9380'],[.945,'#201e1de0'],[.72,'#39271c'],[.62,'#fff1afbd']])
        path(c,[at(a,k),at(b,k)],null,col,r*.011);
      if(i%3===0){
        path(c,[at(a,.75),at(b,.9),at(b+da,.75)],null,'#232120',.024*r);
        if(shine>.01){
          c.save();c.globalAlpha*=shine;path(c,[at(a,.75),at(b,.9),at(b+da,.75)],null,'#96ffff',.015*r);c.restore();
        }
      }
      if(i%3===2)path(c,[at(b,.78),at(b,.87)],null,'#352820',r*.01);
    }
    for(let i=0;i<330;i++){
      const [u,v]=at(rnd()*tau,.62+rnd()*.36);
      oval(c,u,v,r*rnd()*.016,r*.007,rnd()<.6?'#173c3680':'#fff4c15e');
    }
    c.save();c.globalAlpha*=shine;
    for(let i=0;i<N;i++){
      const a=i*da;
      path(c,[at(a,.69),at(a+da,.69)],null,'#a9ffff',.026*r);
      if(i%4===0)glow(c,...at(a,.7),r*.32,r*.32,'#08edff91');
    }
    glow(c,0,0,r*1.72,r*1.52,'#00eaff45');c.restore();c.restore();
  }
  function discovery(c,t,p){
    // Grip on the near side, fingertips behind the band.
    c.save();c.translate(620+5*sin(t*2),359+13*cos(t*1.9)-22*ease(p));c.rotate(-.12+.055*sin(t*2));
    const neoprene=across(c,-215,432,'#08101b','#263846','#071320','#152a35','#07111b');
    path(c,[[-409,456],[-288,227],[-145,132],[119,157],[85,315],[46,407],[-48,478]],neoprene);
    for(const [x,y,angle,len,r] of [[144,68,.33,252,44],[68,38,.37,289,50],[-15,70,.42,284,49],[-90,103,.48,227,43]]){
      c.save();c.translate(x,y);c.rotate(angle);
      c.beginPath();c.moveTo(-r,-2);c.bezierCurveTo(-r,-60,r,-64,r,0);
      c.lineTo(.91*r,75);c.lineTo(r,92);c.lineTo(.78*r,len-54);
      c.quadraticCurveTo(.63*r,len-12,-r*.27,len);c.lineTo(-r*1.5,len+10);
      c.lineTo(-r*.9,112);c.closePath();
      c.fillStyle=across(c,-r,2*r,'#070f1c','#0d2530','#08131c','#1c3440');c.fill();
      c.strokeStyle='#43586a';c.lineWidth=2;c.stroke();
      for(let i=0;i<5;i++){
        const v=len-63+i*6;
        path(c,[[-r*.93,v-9],[0,v],[r*.62,v-3]],null,'#010914b3',4);
      }
      path(c,[[-r*.62,127],[r*.7,134],[r*.55,len-83],[-r*.78,len-88]],'#07101b','#71807e66');
      path(c,[[-r*.8,20],[-r*.34,29],[r*.76,22]],null,'#86969666',3);
      c.restore();
    }
    const power=ease(p*2.4)*(.88+.12*sin(t*6));
    ring(c,0,0,194,.89+.046*sin(t*2),-.14+.2*p,power);
    c.save();c.translate(-194,143);c.rotate(.62);
    c.beginPath();c.moveTo(-51,335);c.lineTo(-69,158);c.lineTo(-60,43);c.lineTo(-64,19);
    c.lineTo(-57,-74);c.bezierCurveTo(-54,-147,75,-138,66,-55);
    c.lineTo(59,10);c.lineTo(70,120);c.bezierCurveTo(85,179,139,186,149,263);
    c.lineTo(115,329);c.closePath();
    c.fillStyle=across(c,-69,132,'#071420','#233849','#142632','#07111c');c.fill();
    c.strokeStyle='#778589';c.stroke();
    for(let i=0;i<5;i++){
      const y=6+i*7;
      path(c,[[-53,y-3],[0,y+5],[52,y]],null,'#050a14',4);
    }
    path(c,[[-42,-55],[-36,-89],[-21,-105],[24,-101],[46,-84],[42,-47],[24,-31],[-36,-39]],'#071824','#354451');
    path(c,[[-38,51],[41,58],[51,142],[2,172],[-48,153]],'#091727','#334653',3);
    c.setLineDash([3,5]);
    path(c,[[-47,47],[47,52],[59,148],[2,181],[-52,159]],null,'#bea372',1.4);
    path(c,[[-46,-44],[-21,-29],[29,-25],[46,-38]],null,'#baa076',1.25);
    c.globalAlpha*=.15+.85*power;
    glow(c,37,-91,123,140,'#45eafd66');
    c.restore();c.restore();
  }
  // A pinhole projection keeps the inlays, rim, clasps and rivets on the same
  // planes in both the wide set and the insert. World units here are centimetres.
  function display(c,close,settle,power){
    const tilt=close ? .67 : .39,depth=Math.sqrt(1-tilt*tilt);
    const x=close?640:625,y=close?324:541,f=111,s=close?18:7.5;
    const pt=(u,v,z=0)=>{
      const k=s*f/(f-v*depth-z*tilt);
      return [x+u*k,y+(v*tilt-z*depth)*k];
    };
    const plank=vertical(c,y-200,400,'#352d2a','#654534','#382725','#171824');
    box(c,0,close?0:468,W,720,plank);
    const rnd=random(311);
    for(let i=0;i<550;i++)box(c,W*rnd(),(close?0:468)+(close?720:252)*rnd(),360*rnd(),.3+rnd(),'#fed89a0c');
    glow(c,x-392,y-90,515,270,'#ffae424d');
    oval(c,x+20,y+(close?136:55),s*31,s*9,'#110c0bbe');
    function plane(w,d,z,col,edge){
      path(c,[pt(-w,-d,z),pt(w,-d,z),pt(w,d,z),pt(-w,d,z)],col,edge,s*.1);
    }
    const brass=across(c,x-32*s,64*s,'#7b4a25','#efbe73','#945832','#e8b76a','#513127');
    const wood=across(c,x-32*s,64*s,'#261b15','#733d25','#3e221d','#1b1514');
    function front(a,b,top,bot,color){
      path(c,[pt(a,15,top),pt(b,15,top),pt(b,15,bot),pt(a,15,bot)],color,'#1d1c1a',.7);
    }
    front(-28,28,0,-5.5,wood);front(-28,28,-4.9,-5.4,brass);
    front(-28,28,-.3,-.6,brass);
    for(const a of [-28,26])front(a,a+2,0,-5.4,brass);
    for(const a of [-16,16]){
      front(a-2,a+2,0,-3.9,brass);front(a-1.6,a+1.6,-.6,-3.4,'#281e15');
      front(a-1,a+1,-2,-3.2,brass);
    }
    plane(28,15,0,wood,'#d6945a');plane(27,14,0,brass);plane(26.65,13.65,0,'#301c19');
    plane(25.5,12.5,0,'#0a1115','#bd824d');plane(25,12,-.8,'#162831');
    for(const a of [-1,1])for(const b of [-1,1]){
      path(c,[[27.8,14.8],[22,14.8],[22,13.4],[26,10],[26,9],[27.8,9]].map(([u,v])=>pt(u*a,v*b)),brass);
      oval(c,...pt(a*27,b*14),s*.33,s*.22,'#563323');
    }
    // The three finds share the same inscription and resonate together.
    for(const i of [-1,0,1]){
      const [u,v]=pt(i*16,0,-.6),r=s*(i?5.85:8.45);
      const [rx,ry]=pt(i*16,0,i ? .65 : .65+17*(1-settle));
      oval(c,u,v,r*1.15,r*tilt*1.15,'#957344');
      oval(c,u,v,r*1.12,r*tilt*1.12,'#080e12');
      oval(c,u,v,r*.54,r*tilt*.54,'#18242a');
      if(i||settle>=0){
        if(!i)glow(c,u,v,r*1.35,r*.94,'#00000080');
        ring(c,rx,ry,r,tilt,i*.01,power);
      }
      c.save();c.globalAlpha*=power;
      light(c,u,v,i?2:4);glow(c,u,v,r*1.95,r*1.5,'#00caff72');c.restore();
    }
    c.save();c.globalAlpha*=power;glow(c,x,y,s*37,s*24,'#2fecff54');c.restore();
  }
  function rails(c){
    const steel=vertical(c,348,10,'#ffe5ac','#ca8e50','#875029','#2a2928','#151b23');
    for(let x=202;x<1100;x+=208)box(c,x,351,9,94,across(c,x,9,'#d29d54','#3b3330','#0e1d29'));
    box(c,150,348,980,10,steel);box(c,150,383,980,5,'#15232b');box(c,150,383,980,1,'#c6ab79');
    box(c,150,417,980,35,vertical(c,417,35,'#466373','#172733','#0a1923'));
    for(let x=-1800;x<3100;x+=220)path(c,[[x,448],[x*.7+192,418]],null,'#7da2af44',2);
  }
  function vessel(c,p){
    // A single hull emerges out of the marine layer. The two rows of
    // running lights ignite successively before the plates become visible.
    c.save();c.translate(628,206-26*ease(p));c.scale(.94+.06*p,.94+.06*p);
    c.globalAlpha=ease((p-.18)*1.54);
    const trench=vertical(c,-75,194,'#334859','#0c1d2d','#05111c','#354858');
    path(c,[[-394,2],[-287,-32],[-235,-34],[-168,-63],[-83,-68],[-32,-91],[61,-91],[110,-68],[174,-62],[248,-32],[310,-27],[391,2],[350,15],[238,56],[122,104],[86,110],[69,121],[-72,121],[-134,100],[-261,46]],trench,'#607988',2);
    const rnd=random(561);
    for(const s of [-1,1]){
      for(let i=0;i<24;i++){
        const a=i/24,b=(i+.93)/24;
        const col='hsl(208 44% '+(6+rnd()*11)+'%)';
        path(c,[[s*386*a,31-28*a],[s*386*b,31-28*b],[s*230*b,85-36*b],[s*230*a,85-36*a]],col,'#071522',1);
        if(i%3===1)box(c,s*357*a,-13,3,-42*(1-a),'#182231');
        for(let k=0;k<4;k++)box(c,s*rnd()*155,-rnd()*55,rnd()*7,1,'#b7e6ea55');
      }
      path(c,[[s*385,1],[s*236,-26],[s*60,-31],[s*91,-14],[s*318,0]],'#132434','#47576a');
    }
    for(let i=0;i<8;i++)box(c,-68+i*9,82+i*6,136-i*18,3,'#06121a');
    for(let i=-1;i<=1;i++){
      glow(c,i*58,127,24,105,'#43e9f34b');
      light(c,i*58,99,3.8);
    }
    for(let j=0;j<2;j++)for(let i=-14;i<=14;i++){
      const u=i/14;
      c.globalAlpha=ease((p-.015*Math.abs(i)-j*.21)*14);
      const x=u*(j?307:366),y=j?-13-1*u*u:39-28*u*u;
      light(c,x,y,i%4===0?3.8:2.2);
    }
    c.globalAlpha=ease(p*4);
    glow(c,87,118,424,25,'#94b7bf73');glow(c,-195,131,327,36,'#9fc9cf68');
    c.restore();
  }
  function visitor(c,p){
    c.save();c.globalAlpha=ease(p*2);
    c.translate(748,407);
    glow(c,0,-84,127,170,'#b0f9fdd7');
    const ink=vertical(c,-218,212,'#09212a','#0a1d23','#132732','#163f4b');
    path(c,[[-12,-188],[-13,-204],[-8,-213],[3,-216],[11,-211],[15,-197],[11,-184],[27,-171],[33,-130],[39,-93],[36,-76],[30,-87],[22,-115],[15,-138],[14,-107],[20,-85],[15,-60],[13,-39],[12,-9],[19,0],[4,-1],[1,-50],[-2,-76],[-7,-43],[-10,-8],[-8,-2],[-23,-1],[-18,-10],[-20,-48],[-18,-78],[-22,-91],[-16,-133],[-24,-111],[-33,-82],[-37,-80],[-39,-95],[-31,-130],[-31,-154],[-26,-172],[-9,-183]],ink,'#7ac3c9',1.5);
    const rnd=random(461);
    for(let i=0;i<44;i++){
      const x=rnd()*48-24,y=-169+rnd()*34;
      path(c,[[x,y],[x*.7,y+33],[x*1.17,y+75+rnd()*52]],null,'#06202ba6',.5+rnd()*1.7);
    }
    light(c,-6,-197,1);light(c,4,-197,1);
    for(let i=0;i<28;i++)oval(c,55*sin(8*i+p*3),-240+((27*i+p*210)%255),.78,2,'#b0ffffa0');
    c.restore();
  }
  function cabinPlate(c){
    const dark='#081218',steel='#39494f',brass='#b8824c';
    const rnd=random(9432);
    // Rolled metal bulkhead and the welded, recessed viewport.
    box(c,0,0,W,470,across(c,0,W,'#1a1719','#4f362a','#181f24','#142327','#0e1a21'));
    glow(c,215,299,380,481,'#ff8a2a66');
    for(let i=0;i<1100;i++)box(c,rnd()*W,470*rnd(),2*rnd(),18*rnd(),'#ffcb8d08');
    function rim(p,color,width){
      c.beginPath();c.roundRect(176-p,53-p,928+2*p,382+2*p,27+p);
      c.strokeStyle=color;c.lineWidth=width;c.stroke();
    }
    rim(29,dark,8);rim(23,steel,6);
    rim(13,across(c,152,974,'#a96839','#453731','#282c2d','#1e2d30'),21);
    rim(2,'#050f18',13);rim(0,'#66848d',3);
    function bolt(x,y){
      oval(c,x+1,y+1,5,5,'#829094');oval(c,x,y,5,5,'#0c151b');
      oval(c,x-1,y-1,3,3,'#5c6160');path(c,[[x-2,y-2],[x+1,y+1]],null,dark);
    }
    for(let x=222;x<=1080;x+=71){bolt(x,37);bolt(x,451)}
    for(let y=89;y<435;y+=63){bolt(160,y);bolt(1120,y)}
    c.save();c.globalCompositeOperation='destination-out';c.beginPath();
    c.roundRect(178,55,924,378,26);c.fillStyle='#000';c.fill();c.restore();
    // Drops cling to the glass, reflecting both the deck and the lamp.
    for(let i=0;i<640;i++){
      const x=rnd()*902+189,y=rnd()*367+64,r=.4+rnd()**3*2.6;
      oval(c,x,y,r,r*1.42,'#08223455');
      oval(c,x-.2*r,y+.73*r,r*.71,r*.47,x<384?'#ffbd796b':'#aff1ff67');
      if(i%19===0)box(c,x,y,1,-Math.min(rnd()*66,y-55),'#efffff21');
    }
    for(const x of [40,72,1157,1194]){
      box(c,x,0,21,466,across(c,x,21,dark,'#615247','#473b32','#0d1418',dark));
      for(const y of [48,267,398])box(c,x-3,y,27,14,across(c,x,21,steel,'#929091',dark));
    }
    // A loop of flexible conduit, with heavy fittings at each end.
    c.beginPath();c.moveTo(1071,-4);c.bezierCurveTo(1040,184,1201,122,1140,268);
    c.bezierCurveTo(1133,282,1141,361,1216,378);c.strokeStyle='#060e14';c.lineWidth=14;c.stroke();
    c.lineWidth=2;c.strokeStyle=steel;c.stroke();
    box(c,1124,285,138,119,across(c,1124,136,'#29363b','#0a141e'));
    box(c,1131,292,124,106,dark);box(c,1134,295,117,100,'#17232b');
    for(let i=0;i<8;i++)box(c,1147,339+i*5,91,3,dark);
    for(let i=0;i<3;i++){
      const x=1156+i*31;
      oval(c,x,316,10,10,dark);oval(c,x,316,6,6,i?'#78321d':'#f4be60');
    }
    for(const x of [112,1230]){
      path(c,[[x,70],[x,115],[x+12,122],[x+12,155],[x,168],[x,349]],null,brass,5);
    }
    box(c,0,455,W,14,vertical(c,455,14,'#0d1118','#855430','#32221c','#070e15'));
    glow(c,292,290,177,272,'#ef992712');
    glow(c,876,200,271,208,'#badfff0e');
  }
  function lantern(c,brightness){
    const dark='#140e0e',base='#3e281e';
    const bronze=across(c,209,106,'#2b1c18','#8d562a','#f7b66b','#4c2719','#261816');
    box(c,225,0,7,185,dark);
    c.beginPath();c.moveTo(228,210);c.bezierCurveTo(225,143,292,142,295,213);
    c.lineWidth=5;c.strokeStyle=dark;c.stroke();
    box(c,246,178,32,21,bronze);box(c,234,190,56,17,bronze);
    path(c,[[233,198],[206,221],[205,227],[318,227],[318,220],[289,198]],bronze,dark,3);
    box(c,223,226,78,120,across(c,223,78,'#251818','#643a22','#2a1c18'));
    c.save();c.globalAlpha*=brightness;
    glow(c,258,277,352,427,'#fb862f59');
    box(c,224,228,76,112,across(c,224,76,'#c95621','#fff392','#ffffcc','#ffeb89','#e85511'));
    glow(c,262,279,108,164,'#ffb1428c');
    box(c,254,234,16,100,'#fffefe');c.restore();
    for(let x=217;x<=307;x+=22)box(c,x,222,4,133,dark);
    for(const y of [228,257,311,338])box(c,214,y,96,4,base);
    box(c,209,341,106,9,dark);box(c,216,350,92,13,bronze);box(c,232,363,60,9,dark);
    c.save();c.globalAlpha*=brightness;glow(c,262,283,189,180,'#ff862841');
    glow(c,255,280,355,86,'#ff8c211a');glow(c,203,524,282,116,'#ffbd513d');c.restore();
  }
  function bunk(c){
    // Chart, compass, oil-stained pencil and folded blanket at the foot of the bunk.
    path(c,[[54,499],[346,524],[315,626],[-15,602]],'#a0805d','#292024');
    for(let i=0;i<8;i++)path(c,[[54+i*34,502+i*3],[8+i*41,603+i*2]],null,'#483c3777');
    for(let i=0;i<5;i++)path(c,[[46-i*12,516+i*18],[345-i*6,541+i*19]],null,'#483c3777');
    path(c,[[112,515],[146,529],[156,552],[240,549],[281,564],[284,598],[167,572],[95,573]],'#483c3777','#644928');
    path(c,[[164,617],[380,530]],null,'#291a17',11);path(c,[[164,614],[380,527]],null,'#af4f2b',6);
    oval(c,254,539,42,29,'#1e1714');oval(c,254,533,42,26,'#8b6b42');oval(c,254,533,36,21,'#1c2426');
    for(let j=0;j<16;j++)oval(c,254+30*sin(j*tau/16),533+16*cos(j*tau/16),2,1,'#ceb576');
    path(c,[[242,548],[253,531],[266,517],[255,535]],'#da6338');
    const quilt=vertical(c,472,225,'#45606c','#273943','#18242f','#0f1721');
    for(let j=0;j<3;j++){
      c.beginPath();c.moveTo(1330,468+j*53);c.bezierCurveTo(1172,435+j*74,1063,538+j*38,967-j*62,564+j*52);
      c.bezierCurveTo(897-j*92,638+j*42,753-j*86,618+j*79,531,780);
      c.lineTo(1330,790);c.closePath();c.fillStyle=quilt;c.fill();
      c.strokeStyle='#7285884d';c.lineWidth=6;c.stroke();
    }
  }
  function weather(c,t){
    const rnd=random(156);
    for(let i=0;i<220;i++){
      const x=(rnd()*W+W-t*74%W)%W,y=(rnd()*H+t*492)%H;
      path(c,[[x,y],[x-3,y+17*rnd()]],null,'#bdedff27');
    }
  }
  function grain(c){
    const rnd=random(481);
    const tile=document.createElement('canvas');tile.width=tile.height=160;
    const ctx=tile.getContext('2d'),data=ctx.createImageData(160,160);
    for(let i=0;i<data.data.length;i+=4){
      const lum=rnd()<.5?245:4;
      data.data.set([lum,lum,lum,Math.round(rnd()*13)],i);
    }
    ctx.putImageData(data,0,0);box(c,0,0,W,H,c.createPattern(tile,'repeat'));
    const edge=c.createRadialGradient(640,334,223,640,334,745);
    edge.addColorStop(0,'#01081200');edge.addColorStop(.75,'#01081259');edge.addColorStop(1,'#010611dc');
    box(c,0,0,W,H,edge);
  }
  function draw(c,{visual,progress,time,branch,emptySocket=false}){
    const p=clamp(progress),t=time;
    c.save();
    try{
      if(['ring','horizon','signal'].includes(visual)){
        seaShot(c,t,p,visual);weather(c,t);
        if(visual==='ring')discovery(c,t,p);
      }else if(visual==='case'||visual==='pulse'){
        const charge=visual==='pulse'?Math.sin(Math.PI*p)*(.71-.29*cos(p*tau*3)):0;
        display(c,true,visual==='case'?ease(p*1.37):1,charge);
      }else{
        const wake=visual==='reveal'||visual==='aftermath';
        const q=visual==='aftermath'?1:p;
        sea(c,t);
        if(wake){
          if(branch==='supernatural')visitor(c,q);
          else vessel(c,q);
        }
        rails(c);weather(c,t);
        c.drawImage(plate('room',cabinPlate),0,0);
        if(wake)display(c,false,1,.22*ease(q*2));
        else c.drawImage(plate(emptySocket?'empty':'filled',ctx=>display(ctx,false,emptySocket?-1:1,0)),0,0);
        lantern(c,visual==='dark'?0:wake?1-ease(q*3)*.83:1);
        bunk(c);
        if(wake){
          c.save();c.globalAlpha=ease(q*3);
          glow(c,693,407,475,450,'#2dcbff32');c.restore();
        }
        if(visual==='dark'){
          box(c,0,0,W,H,'#021020c9');
          glow(c,735,551,560,41,'#1fbfffaf');glow(c,723,543,445,177,'#239bf460');
        }
      }
      c.drawImage(plate('grain',grain),0,0);
      if(visual==='dark'){
        c.globalAlpha=1-ease((p-.09)*1.2);box(c,0,0,W,H,'#000');
      }
    }finally{c.restore()}
  }
  globalThis.MidStage=Object.freeze({draw});
})();
