// Exercise the real-time recorder and decode its output in a fresh browser context.
const { chromium }=require('playwright');
const assert=require('node:assert/strict');
const path=require('node:path');
const fs=require('node:fs');
const {pathToFileURL}=require('node:url');
(async()=>{
  const browser=await chromium.launch({
    headless:true,channel:fs.existsSync(chromium.executablePath())?undefined:'chrome',
    args:['--disable-gpu','--disable-crashpad-for-testing']
  });
  try {
    const page=await browser.newPage({viewport:{width:1440,height:900}});
    const errors=[];page.on('pageerror',e=>errors.push(e.message));
    const args=process.argv.slice(2).filter(a=>!a.startsWith('--'));
    const file=args[0]||path.resolve(__dirname,'../index.html');
    const story=process.argv.includes('--story');
    await page.goto(pathToFileURL(path.resolve(file)).href);
    if(story){
      await page.click('#storyOpen');
      if(process.argv.includes('--supernatural'))await page.selectOption('#storyBranch','supernatural');
    }else await page.click('[data-panel=shots]');
    const [d]=await Promise.all([page.waitForEvent('download',{timeout:55000}),page.click(story?'#storyFilm':'#record')]);
    if(story)assert.ok(d.suggestedFilename().endsWith(process.argv.includes('--supernatural')?'-supernatural.webm':'-invasion.webm'));
    const bytes=fs.readFileSync(await d.path());
    assert.ok(bytes.length>20000);
    if(args[1])await d.saveAs(args[1]);
    const result=await page.evaluate(async data=>{
      const video=document.createElement('video');
      video.src=URL.createObjectURL(new Blob([Uint8Array.from(atob(data),c=>c.charCodeAt(0))],{type:'video/webm'}));
      const canvas=document.createElement('canvas');canvas.width=1280;canvas.height=720;
      const ctx=canvas.getContext('2d');
      let frames=0,first='',second='',prev=-1;
      video.muted=true;
      return new Promise((resolve,reject)=>{
        const timer=setTimeout(()=>reject(Error('Replay timed out')),55000);
        video.onended=()=>{clearTimeout(timer);resolve({width:video.videoWidth,height:video.videoHeight,
          time:video.currentTime,frames,changed:first.length>0&&second.length>0&&first!==second})};
        video.onerror=()=>reject(Error('Video did not decode'));
        function read(){
          if(video.currentTime!==prev){
            prev=video.currentTime;frames++;
            if(!first||(!second&&prev>6)){
              ctx.drawImage(video,0,0);
              const pixels=ctx.getImageData(490,310,70,70).data.toString();
              if(!first)first=pixels;else second=pixels;
            }
          }
          if(!video.ended)video.requestVideoFrameCallback(read);
        }
        video.requestVideoFrameCallback(read);video.play().catch(reject);
      });
    },bytes.toString('base64'));
    console.log('Decoded WebM',result,bytes.length,'bytes');
    assert.equal(result.width,1280);assert.equal(result.height,720);
    const expected=story?37:12;
    assert.ok(result.frames>20&&result.changed&&result.time>expected-1.1&&result.time<expected+2);
    assert.deepEqual(errors,[]);
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
