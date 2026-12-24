// Orthographic terrain and scene renderer. Camera units use a 1024-unit design plane.
(function(){
  'use strict';
  const V=15.625;
  const vert=`#version 300 es
  precision highp float;
  layout(location=0) in vec3 position;
  layout(location=1) in vec3 attr;
  uniform vec4 camera;
  uniform vec4 screen;
  uniform bool objects;
  out vec3 world;
  out vec3 shade;
  void main(){
    float tilt=camera.z;
    float rise=sqrt(1.0-tilt*tilt);
    float x=dot(position.xy,camera.xy);
    float y=dot(position.xy,vec2(camera.y,-camera.x));
    float z=objects?position.z:max(position.z,0.0);
    vec2 q=vec2(x,y*tilt-z*rise)*camera.w+screen.xy;
    gl_Position=vec4(q*screen.zw,-(y*rise+z*tilt)/12000.0,1.0);
    world=position;
    shade=attr;
  }`;
  const frag=`#version 300 es
  precision highp float;
  in vec3 world;
  in vec3 shade;
  out vec4 col;
  uniform bool objects,grid,contours;
  float hash(vec2 p){
    vec3 q=fract(vec3(p.xyx)*.1031);
    q+=dot(q,q.yzx+33.33);
    return fract((q.x+q.y)*q.z);
  }
  float noise(vec2 p){
    vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
    return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),
               mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);
  }
  void main(){
    if(objects){col=vec4(shade,1);return;}
    float z=world.z;
    vec2 p=world.xy;
    float fine=noise(p*.125)-.5;
    float n=noise(p*.027)+.4*noise(p*.008)+.28*fine-.7;
    vec3 c;
    if(z<0.){
      c=mix(vec3(.047,.167,.214),vec3(.058,.363,.428),smoothstep(-87.,-13.,z));
      c=mix(c,vec3(.16,.68,.68),smoothstep(-25.,-2.,z));
      c=mix(c,vec3(.65,.905,.817),smoothstep(-4.5,0.,z+.75*fine));
      c+=vec3(.012,.034,.035)*(n+fine)*smoothstep(-75.,0.,z);
      c=mix(vec3(.047,.167,.214),c,smoothstep(0.,155.,2000.-max(abs(p.x),abs(p.y))));
    }else{
      vec3 normal=normalize(shade);
      float h=z+14.*n*smoothstep(0.,30.,z);
      float rock=smoothstep(.12,.52,1.-normal.z+0.19*n);
      c=mix(vec3(.89,.826,.624),vec3(.72,.743,.403),smoothstep(3.,14.,h));
      c=mix(c,vec3(.244,.52,.31),smoothstep(11.,48.,h));
      c=mix(c,vec3(.122,.314,.237),smoothstep(42.,130.,h));
      c=mix(c,vec3(.566,.581,.389),smoothstep(120.,225.,h));
      c=mix(c,vec3(.598,.551,.466),max(rock,smoothstep(210.,286.,h)));
      c=mix(c,vec3(.917,.896,.797),smoothstep(266.,322.,h));
      float light=dot(normal,normalize(vec3(-.58,.55,.63)));
      c*=.62+.64*max(-.42,light)+.19*n+.105*fine;
    }
    if(contours){
      float line=abs(fract(z/25.+.5)-.5)*25./max(.01,fwidth(z));
      c=mix(c,vec3(.043,.09,.10),.47*(1.-smoothstep(.15,1.,line)));
    }
    if(grid){
      vec2 d=abs(fract(p/250.+.5)-.5)*250./max(fwidth(p),vec2(.01));
      c=mix(c,vec3(.85,.98,.94),.13*(1.-smoothstep(.1,.94,min(d.x,d.y))));
    }
    col=vec4(c,1);
  }`;
  function setup(canvas){
    const gl=canvas.getContext('webgl2',{antialias:true,alpha:false,preserveDrawingBuffer:true});
    if(!gl)throw Error('WebGL 2 is unavailable. Enable graphics acceleration or try another browser.');
    const program=gl.createProgram();
    for(const [kind,source] of [[gl.VERTEX_SHADER,vert],[gl.FRAGMENT_SHADER,frag]]){
      const shader=gl.createShader(kind);
      gl.shaderSource(shader,source);gl.compileShader(shader);
      if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(shader));
      gl.attachShader(program,shader);
    }
    gl.linkProgram(program);if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program));
    gl.useProgram(program);
    gl.clearColor(.047,.167,.214,1);gl.enable(gl.DEPTH_TEST);gl.depthFunc(gl.LEQUAL);
    const uni=key=>gl.getUniformLocation(program,key);
    const grid=uni('grid'),lines=uni('contours'),camera=uni('camera'),screen=uni('screen'),objects=uni('objects');
    const land=gl.createBuffer(),index=gl.createBuffer(),models=gl.createBuffer();
    const world=new Float32Array(66049*6),faces=new Uint32Array(256*256*6);
    let count=0;
    for(let y=0;y<257;y++)for(let x=0;x<257;x++){
      const i=y*257+x;world[i*6]=(x-128)*V;world[i*6+1]=(128-y)*V;
      if(x<256&&y<256) faces.set([i,i+257,i+1,i+1,i+257,i+258],6*(y*256+x));
    }
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,index);gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,faces,gl.STATIC_DRAW);
    function terrain(H){
      for(let i=0;i<H.length;i++){
        const j=i*6,x=i%257;
        world[j+2]=H[i];
        world[j+3]=H[x?i-1:i]-H[x<256?i+1:i];
        world[j+4]=H[i+257]??H[i];world[j+4]-=H[i-257]??H[i];
        world[j+5]=2*V;
      }
      gl.bindBuffer(gl.ARRAY_BUFFER,land);gl.bufferData(gl.ARRAY_BUFFER,world,gl.DYNAMIC_DRAW);
    }
    function scene(project,selection,visible){
      const data=[];
      for(const o of project.objects){
        if(!visible(o))continue;
        const piece=MidGeometry.shape(o,project.heights,project.assets);
        const selected=selection.has(o.id);
        for(let i=0;i<piece.faces.length;i++){
          const face=piece.faces[i],a=piece.vertices[face[0]],b=piece.vertices[face[1]],c=piece.vertices[face[2]];
          const x=b[0]-a[0],y=b[1]-a[1],z=b[2]-a[2],u=c[0]-a[0],v=c[1]-a[1],w=c[2]-a[2];
          const l=y*w-z*v,m=z*u-x*w,n=x*v-y*u;
          const light=.69+.44*(-.56*l+.43*m+.7*n)/(Math.hypot(l,m,n)||1);
          const color=selected?[1,.72,.24]:o.kind==='tree'?(i<28?[.38,.26,.14]:[.14,.37,.21]):
            o.kind==='road'?[.29,.31,.31]:o.kind==='mesh'?[.52,.81,.8]:[.94,.85,.68];
          for(const q of [a,b,c]) data.push(q[0],q[1],q[2],color[0]*light,color[1]*light,color[2]*light);
        }
      }
      count=data.length/6;
      gl.bindBuffer(gl.ARRAY_BUFFER,models);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(data),gl.DYNAMIC_DRAW);
    }
    function bind(buffer){
      gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
      for(let i=0;i<2;i++){gl.enableVertexAttribArray(i);gl.vertexAttribPointer(i,3,gl.FLOAT,false,24,i*12)}
    }
    function draw(cam,w,h,opts){
      gl.viewport(0,0,canvas.width,canvas.height);
      gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
      gl.uniform4f(camera,Math.cos(cam.angle),Math.sin(cam.angle),cam.tilt,cam.zoom*2.75/V);
      gl.uniform4f(screen,cam.dx,cam.dy+18,2/w,-2/h);
      gl.uniform1i(grid,+opts.grid);gl.uniform1i(lines,+opts.contours);gl.uniform1i(objects,0);
      bind(land);gl.drawElements(gl.TRIANGLES,faces.length,gl.UNSIGNED_INT,0);
      if(count){
        gl.uniform1i(objects,1);bind(models);
        gl.enable(gl.POLYGON_OFFSET_FILL);gl.polygonOffset(-1,-1);
        gl.drawArrays(gl.TRIANGLES,0,count);gl.disable(gl.POLYGON_OFFSET_FILL);
      }
    }
    return {draw,terrain,scene};
  }
  // A vertical ray in screen space crosses the nearest visible terrain first.
  function locate(cam,x,y,H){
    const a=Math.cos(cam.angle),b=Math.sin(cam.angle),r=Math.sqrt(1-cam.tilt**2);
    const s=cam.zoom*2.75/V, u=(x-cam.dx)/s, v=(y-cam.dy-18)/s;
    const point=z=>{
      const d=(v+z*r)/cam.tilt;
      return {x:a*u+b*d,y:b*u-a*d};
    };
    const inside=q=>Math.max(Math.abs(q.x),Math.abs(q.y))<=2000.0001;
    const test=q=>Math.max(0,MidGeometry.sample(H,q.x,q.y));
    if(r<1e-6){const q=point(0);return inside(q)?q:null}
    const step=Math.min(15,6*cam.tilt/r);
    for(let z=751;z>=-step;z-=step){
      const lo=Math.max(0,z), q=point(lo);
      if(!inside(q)||lo>test(q))continue;
      let left=lo,right=lo+step;
      for(let j=0;j<12;j++){
        const mid=(left+right)*.5,p=point(mid);
        if(inside(p)&&mid<=test(p))left=mid;else right=mid;
      }
      return point(left);
    }
    return null;
  }
  function project(cam,x,y,z){
    const a=Math.cos(cam.angle),b=Math.sin(cam.angle),k=cam.zoom*2.75/V;
    return [cam.dx+k*(a*x+b*y),cam.dy+18+k*(cam.tilt*(b*x-a*y)-Math.sqrt(1-cam.tilt**2)*Math.max(0,z))];
  }
  globalThis.MidView={setup,locate,project};
  if(typeof module!=='undefined'&&module.exports)module.exports=globalThis.MidView;
})();
