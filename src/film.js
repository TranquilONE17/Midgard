// The map recorder and story director share a single capture pipeline.
(function(){
  'use strict';
  const $=id=>document.getElementById(id);
  function openMap(project){
    const canvas=document.createElement('canvas');
    canvas.width=1280;canvas.height=720;
    const view=MidView.setup(canvas);
    const close=()=>canvas.getContext('webgl2')?.getExtension('WEBGL_lose_context')?.loseContext();
    try{
      view.terrain(project.heights);
      view.scene(project,new Set(),()=>true);
    }catch(e){close();throw e}
    return {
      draw(ctx,pose){
        view.draw(pose,1380,776.25,{grid:false,contours:false});
        ctx.drawImage(canvas,0,0);
      },close
    };
  }

  // Wrap captions at word boundaries, even for a single long unbroken string.
  function caption(ctx,text){
    if(!text.trim())return;
    ctx.save();
    ctx.font='500 31px "Segoe UI",sans-serif';
    ctx.textAlign='center';ctx.textBaseline='middle';
    const lines=[];
    let line='';
    for(const word of text.trim().split(/\s+/u)){
      if(line && ctx.measureText(line+' '+word).width>1110){lines.push(line);line=''}
      if(line)line+=' ';
      if(ctx.measureText(word).width<=1110){line+=word;continue}
      for(const ch of word){
        if(ctx.measureText(line+ch).width>1110){lines.push(line);line=''}
        line+=ch;
      }
    }
    if(line)lines.push(line);
    let y=651-(lines.length-1)*40;
    const fade=ctx.createLinearGradient(0,y-62,0,720);
    fade.addColorStop(0,'rgba(2,9,16,0)');fade.addColorStop(1,'rgba(2,9,16,.85)');
    ctx.fillStyle=fade;ctx.fillRect(0,y-62,1280,782-y);
    ctx.shadowColor='#000';ctx.shadowBlur=6;ctx.shadowOffsetY=2;ctx.fillStyle='#fff';
    for(const line of lines){ctx.fillText(line,640,y);y+=40}
    ctx.restore();
  }

  function record({title,total,paint,dispose,deliver,notify}){
    if(!total || total>120)throw Error('Record up to 120 seconds at once. Try a single scene.');
    const film=document.createElement('canvas');
    const mimeType=['video/webm;codecs=vp9','video/webm;codecs=vp8','video/webm'].find(
      m=>globalThis.MediaRecorder?.isTypeSupported(m));
    if(!mimeType||!film.captureStream)throw Error('WebM capture is unavailable. Try desktop Chrome.');
    film.width=1280;film.height=720;
    const ctx=film.getContext('2d'),counter=document.createElement('p'),m=$('modal');
    const hint=document.createElement('p');
    hint.textContent='Keep this window visible. Close to cancel.';
    film.style.cssText='position:static;width:100%;height:auto';
    $('heading').textContent=title;$('body').replaceChildren(hint,film,counter);
    const stream=film.captureStream(24),chunks=[];
    let rec,finished=false,frame=0,start=0,closed=false;
    function cleanup(){
      if(closed)return;
      closed=true;
      cancelAnimationFrame(frame);
      stream.getTracks().forEach(t=>t.stop());
      m.removeEventListener('close',cancel);
      document.removeEventListener('visibilitychange',hidden);
      if(m.open && film.isConnected)m.close();
      dispose?.();
    }
    function cancel(){
      if(closed||m.open)return;
      cancelAnimationFrame(frame);
      if(rec?.state==='recording'){finished=false;rec.stop()}
    }
    function hidden(){if(document.hidden&&m.open)m.close()}
    function failure(e){
      cleanup();notify('Recording failed. '+(e?.message||'Try again in desktop Chrome.'),true);
    }
    function step(now){
      if(rec.state!=='recording'||closed||!m.open)return;
      const t=Math.min(total,Math.max(0,(now-start)/1000));
      try{
        paint(ctx,t);
        counter.textContent=t.toFixed(1)+' / '+total.toFixed(1)+' seconds';
        if(t>=total){finished=true;rec.stop()}else frame=requestAnimationFrame(step);
      }catch(e){failure(e)}
    }
    try{
      rec=new MediaRecorder(stream,{mimeType,videoBitsPerSecond:5500000});
      rec.ondataavailable=e=>{if(e.data.size)chunks.push(e.data)};
      rec.onerror=e=>failure(e.error);
      rec.onstop=()=>{
        if(closed)return;
        cleanup();
        if(finished&&chunks.length){
          deliver(new Blob(chunks,{type:'video/webm'}));
          notify('WebM download requested.');
        }else notify(finished?'No frames captured. Please try again.':'Recording canceled.',finished);
      };
      m.addEventListener('close',cancel);
      document.addEventListener('visibilitychange',hidden);
      m.showModal();paint(ctx,0);rec.start(1000);
      start=performance.now();frame=requestAnimationFrame(step);
    }catch(e){cleanup();throw e}
  }
  globalThis.MidFilm={openMap,caption,record};
})();
