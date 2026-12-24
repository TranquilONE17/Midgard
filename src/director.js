// Story authoring and playtest share a renderer, but only deliberate
// playtest actions advance the mission. In-flight scenes are transient.
(function(){
  'use strict';
  const $=id=>document.getElementById(id);
  const S=MidStory, scenes=['find','case','wake'];
  const views={
    ring:'Relic',horizon:'Horizon',signal:'Signal',cabin:'Rig cabin',case:'Display case',
    pulse:'Blue pulse',dark:'Blackout',reveal:'Reveal',aftermath:'Aftermath',island:'Map flyover'
  };
  const location={wreck:'find',submerged:'find',rig:'case',waiting:'case',complete:'wake'};
  const hints={
    find:'The final relic is recovered at the wreck. The camera waits for the diver to surface.',
    case:'Place the last relic at the rig. Finishing or skipping this scene starts the delay.',
    wake:'Sleep at the rig after the delay. Reveal and Aftermath use the selected ending.'
  };

  function install(host){
    const modal=$('director'),canvas=$('storyCanvas'),ctx=canvas.getContext('2d');
    const list=$('storyList'),actions=$('testActions');
    let project,story,mission,scene,testing,map,time,frame=0,origin=0,active=-1,editScene,editTime,session=0;
    let continuous=false;
    const shots=()=>story.scenes[scene];
    const duration=()=>S.duration(story,scene);
    const inScene=()=>testing&&scenes.includes(mission.phase);
    function status(text,error=false){
      $('storyStatus').textContent=text;$('storyStatus').classList.toggle('error',error);
    }
    function guard(fn){
      try{fn()}catch(e){pause();status(e.message,true)}
    }
    function paint(out,s,t){
      const cue=S.sample(story,s,t);
      if(cue.visual==='cabin')cue.emptySocket=s!=='wake'&&
        !story.scenes[s].slice(0,cue.index).some(k=>k.visual==='case'||k.visual==='pulse');
      if(cue.visual==='island'){
        map??=MidFilm.openMap(project);
        const track=project.keys;
        const pose=track.length?MidTimeline.sample(track,cue.progress*MidTimeline.duration(track)):
          {angle:.55,tilt:.59,zoom:1.28,dx:0,dy:0};
        map.draw(out,pose);
      }else MidStage.draw(out,cue);
      MidFilm.caption(out,cue.caption);
      return cue;
    }
    function selectShot(i){
      active=i;
      const shot=shots()[i],radio=shot.caption==='{radio}';
      $('storyIndex').textContent=(i+1)+' / '+shots().length;
      $('storyVisual').value=shot.visual;$('storySeconds').value=shot.seconds;
      $('storyUseRadio').checked=radio;$('storyCaption').disabled=radio;
      $('storyCaption').value=radio?story.radio[story.branch]:shot.caption;
      $('storyEarlier').disabled=i===0;$('storyLater').disabled=i===shots().length-1;
      $('storyRemove').disabled=shots().length<=1;$('storyAdd').disabled=shots().length>=24;
      for(const [j,button] of [...list.children].entries()){
        button.classList.toggle('active',i===j);button.setAttribute('aria-pressed',i===j);
      }
      const el=list.children[i];
      if(el && !testing){
        const rect=el.getBoundingClientRect(),box=list.getBoundingClientRect();
        if(rect.left<box.left||rect.right>box.right)list.scrollLeft+=rect.left-box.left;
      }
      $('storyHint').textContent=shot.visual==='island'?
        (project.keys.length?'Map flyover runs the current Shots sequence in this shot’s duration. Its caption comes from Story.':
          'This map has no camera keys. Capture a view in Shots to replace the still map.'):hints[scene];
    }
    function seek(t){
      const cue=paint(ctx,scene,t);
      time=cue.time;
      if(cue.index!==active)selectShot(cue.index);
      $('storyTime').value=time;
      $('storyClock').textContent=time.toFixed(2)+' / '+duration().toFixed(2)+' s';
      canvas.setAttribute('aria-label',views[cue.visual]+(cue.caption?' · '+cue.caption:''));
      return cue.done;
    }
    function pause(){
      cancelAnimationFrame(frame);frame=0;
      continuous=false;$('storyAll').classList.remove('active');
      $('storyPlay').textContent=time>=duration()?'Replay':'Play';
    }
    function tick(now){
      if(!modal.open||!frame)return;
      guard(()=>{
        if(seek(Math.max(0,(now-origin)/1000))){
          if(continuous&&scene!=='wake'){
            scene=scenes[scenes.indexOf(scene)+1];time=0;refresh();play(true);
          }else{
            pause();
            if(inScene())transition('finish');
          }
        }else frame=requestAnimationFrame(tick);
      });
    }
    function play(all=false){
      if(frame){pause();return}
      continuous=all;$('storyAll').classList.toggle('active',all);
      if(time>=duration())seek(0);
      origin=performance.now()-time*1000;
      $('storyPlay').textContent='Pause';frame=requestAnimationFrame(tick);
    }
    function shotTime(i,sequence=shots()){
      return sequence.slice(0,i).reduce((sum,shot)=>sum+shot.seconds,0);
    }
    function refresh(){
      const run=scenes.reduce((n,s)=>n+S.duration(story,s),0);
      $('storyRun').textContent=+run.toFixed(2)+' s total';
      $('storyScene').value=scene;$('storyTime').max=duration();
      $('storyTitle').value=story.title;$('storyBranch').value=story.branch;
      $('storyDelay').value=story.delay;$('storyRadio').value=story.radio[story.branch];
      $('storyObjective').value=story.objectives[story.branch];
      list.replaceChildren();
      shots().forEach((shot,i)=>{
        const button=document.createElement('button'),length=document.createElement('small');
        button.textContent=views[shot.visual];length.textContent=String(i+1).padStart(2,'0')+'  /  '+shot.seconds+' s';
        button.style.flexGrow=shot.seconds;button.append(length);
        button.onclick=()=>guard(()=>{pause();seek(shotTime(i))});
        list.append(button);
      });
      active=-1;seek(time);pause();
    }
    function persist(next,state){
      project=host.commit(next,state);
      story=next;mission=state;
    }
    function edit(change,index=active,reset=false,keepTime=true){
      if(testing)return;
      pause();
      const draft=S.validate(story);
      try{
        change(draft,draft.scenes[scene],draft.scenes[scene][active]);
        const next=S.validate(draft);
        persist(next,reset?S.initial():mission);
        if(!keepTime||index!==active)time=shotTime(Math.min(index,shots().length-1));
        status(reset?'Ending settings saved. Playtest restarted.':'Edited in this project. Save project to keep a copy.');
      }catch(e){status('Story unchanged. '+e.message,true)}
      refresh();
    }
    for(const [id,name] of Object.entries(views))$('storyVisual').add(new Option(name,id));
    $('storyScene').onchange=()=>guard(()=>{scene=$('storyScene').value;time=0;refresh()});
    $('storyTitle').onchange=e=>edit(d=>d.title=e.target.value.trim());
    $('storyBranch').onchange=e=>edit(d=>d.branch=e.target.value,active,true);
    $('storyDelay').onchange=e=>edit(d=>d.delay=e.target.valueAsNumber,active,true);
    $('storyRadio').onchange=e=>edit(d=>d.radio[d.branch]=e.target.value);
    $('storyObjective').onchange=e=>edit(d=>d.objectives[d.branch]=e.target.value);
    $('storyVisual').onchange=e=>edit((d,l,k)=>k.visual=e.target.value);
    $('storySeconds').onchange=e=>edit((d,l,k)=>k.seconds=e.target.valueAsNumber,active,false,false);
    $('storyCaption').onchange=e=>edit((d,l,k)=>k.caption=e.target.value);
    $('storyUseRadio').onchange=e=>edit((d,l,k)=>k.caption=e.target.checked?'{radio}':'');
    $('storyAdd').onclick=()=>edit((d,l,k)=>l.splice(active+1,0,{...k}),active+1);
    $('storyRemove').onclick=()=>edit((d,l)=>l.splice(active,1),active,false,false);
    function reorder(by){
      edit((d,l)=>{const [shot]=l.splice(active,1);l.splice(active+by,0,shot)},active+by);
    }
    $('storyEarlier').onclick=()=>reorder(-1);$('storyLater').onclick=()=>reorder(1);
    $('storyPlay').onclick=()=>guard(play);
    $('storyAll').onclick=()=>guard(()=>{
      if(continuous){pause();return}
      scene='find';time=0;refresh();play(true);
    });
    $('storyTime').oninput=e=>guard(()=>{pause();seek(e.target.valueAsNumber);pause()});
    // Freeze before the active shot changes beneath a focused input.
    $('storyEdit').addEventListener('focusin',()=>pause());
    $('storyTitle').addEventListener('focus',()=>pause());

    function missionPanel(){
      const {phase,hours,due}=mission;
      const running=inScene();
      const index={wreck:0,submerged:0,find:0,rig:1,case:1,waiting:2,wake:2,complete:3}[phase];
      $('mission').dataset.phase=phase;
      $('testBranch').textContent=story.branch+' · playtest';
      [...$('testBeats').children].forEach((el,i)=>el.className=i<index?'done':i===index?'active':'');
      $('testHours').textContent=due===null?'Delay · '+story.delay+' game hours':
        'Elapsed '+hours+' h  /  '+Math.max(0,due-hours)+' h left';
      actions.replaceChildren();
      function action(event,label,enabled=true){
        const b=document.createElement('button');
        b.textContent=label;b.className='wide'+(!actions.childElementCount?' primary':'');
        b.dataset.event=event;b.disabled=!enabled;
        b.onclick=()=>guard(()=>transition(event));
        actions.append(b);
      }
      function copy(title,text){$('testTitle').textContent=title;$('testText').textContent=text}
      switch(phase){
        case 'wreck':
          copy('At the wreck','A brass ring lies beneath the broken keel. It’s the last piece missing from your collection.');
          action('pickup','Take the relic');break;
        case 'submerged':
          copy('Relic recovered','You’re still below the surface. Clear the wreck and come up for air before the first scene.');
          action('surface','Surface');break;
        case 'rig':
          copy('Back at the rig','There’s an empty socket in the display case beneath your cabin window.');
          action('place','Place the relic');break;
        case 'waiting':
          copy('The rig bunk',hours<due?'Go on another expedition or advance the game clock. The scene waits until you choose to sleep.':
            'The deck is quiet. Sleep at the rig when you’re ready to see what changed.');
          action('sleep','Sleep at the rig',hours>=due);
          if(hours<due){
            action('hour','Advance 1 hour');action('day','Advance 24 hours');action('wait','Advance to wake time');
          }
          break;
        case 'complete':
          copy('First objective',story.objectives[story.branch]);break;
        default:
          copy('Scene in progress','Skipping commits the same checkpoint as watching. Cancel to retry this interaction.');
          action('skip','Skip scene');action('cancel','Cancel scene');
      }
      if(!running&&phase!=='wreck')action('restart','Restart playtest');
      $('testNote').textContent=running?'An interrupted scene returns to the previous checkpoint.':
        'Save project to resume here. Playtest simulates mission events inside Midgard.';
      $('storyPlay').disabled=!running;
      scene=running?phase:location[phase];
      time=phase==='waiting'||phase==='complete'?duration():0;
      refresh();
      if(running)play();
      else if(phase==='complete')status('Playtest complete. Restart or edit the ending to try another route.');
      else status('Checkpoint · '+$('testTitle').textContent);
    }
    function transition(event){
      pause();
      const next=event==='restart'?S.initial():S.next(mission,story,event);
      // Only store stable checkpoints. Closing or interrupting never counts a scene twice.
      if(scenes.includes(next.phase))mission=next;
      else persist(story,next);
      status('Playing scene.');missionPanel();
    }
    function mode(test){
      pause();
      if(inScene())mission=S.next(mission,story,'cancel');
      if(!testing&&test){editScene=scene;editTime=time}
      testing=test;
      $('editMode').classList.toggle('active',!test);$('testMode').classList.toggle('active',test);
      $('editMode').setAttribute('aria-pressed',!test);$('testMode').setAttribute('aria-pressed',test);
      for(const id of ['storyEdit','storyList','storyHint','storyRecord','storyFilm','storyImport','storyAll'])$(id).hidden=test;
      $('mission').hidden=!test;
      $('storyTitle').readOnly=test;
      $('storyTime').disabled=$('storyScene').disabled=test;
      if(test)missionPanel();
      else{
        $('storyPlay').disabled=false;
        scene=editScene;time=editTime;refresh();
        status('Select a shot to edit it. Playtest checks story events. WebM recordings are silent.');
      }
    }
    $('editMode').onclick=()=>{if(testing)guard(()=>mode(false))};
    $('testMode').onclick=()=>{if(!testing)guard(()=>mode(true))};
    $('storyExport').onclick=()=>guard(()=>{
      host.download('-story.json',JSON.stringify(story,null,2));
      status('Story exported. Save project to include the map, camera path and checkpoint.');
    });
    $('storyImport').onclick=()=>$('storyFile').click();
    $('storyFile').onchange=async e=>{
      const file=e.target.files[0],token=session;
      e.target.value='';if(!file)return;
      pause();
      const before=story,checkpoint=mission;
      try{
        if(file.size>256000)throw Error('Story files are limited to 256 KB.');
        const next=S.validate(JSON.parse(await file.text()));
        if(!modal.open||token!==session)return;
        if(testing||before!==story||checkpoint!==mission)throw Error('The project changed during import. Please retry.');
        persist(next,S.initial());
      }catch(err){
        if(token===session)status('Story unchanged. '+err.message.slice(0,128),true);
        return;
      }
      scene='find';time=0;refresh();status('Story imported. Playtest restarted.');
    };
    function saveStory(){
      if(!project.story){
        const stable=inScene()?S.next(mission,story,'cancel'):mission;
        project=host.commit(story,stable);
      }
      host.save();status('Project download requested with the last completed checkpoint.');
    }
    $('storySave').onclick=()=>guard(saveStory);
    function record(all){
      pause();
      const order=all?scenes:[scene];
      const total=order.reduce((n,s)=>n+S.duration(story,s),0);
      MidFilm.record({
        title:all?'Recording all scenes':'Recording scene',total,notify:status,
        paint(out,t){
          for(const s of order){
            const length=S.duration(story,s);
            if(t<length||s===order[order.length-1]){paint(out,s,t);break}
            t-=length;
          }
        },
        deliver:blob=>host.download('-'+(all?'story':scene)+'-'+story.branch+'.webm',blob,'video/webm')
      });
    }
    $('storyRecord').onclick=()=>guard(()=>record(false));$('storyFilm').onclick=()=>guard(()=>record(true));
    $('storyOpen').onclick=()=>{
      session++;
      project=host.start();story=project.story||S.demo();mission=project.mission||S.initial();
      testing=false;editTime=time=0;editScene=scene='find';
      modal.showModal();guard(()=>mode(false));
    };
    $('storyClose').onclick=()=>modal.close();
    modal.addEventListener('close',()=>{
      if(modal.open)return;
      session++;pause();map?.close();map=null;project=null;
    });
    modal.addEventListener('keydown',e=>{
      if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='s'){
        e.preventDefault();e.target.blur?.();guard(saveStory);
      }
      if(e.code==='Space'&&e.target===modal&&!$('storyPlay').disabled){e.preventDefault();guard(play)}
    });
    document.addEventListener('visibilitychange',()=>{
      if(!modal.open||!document.hidden)return;
      if(inScene())guard(()=>transition('cancel'));else pause();
    });
  }
  globalThis.MidDirector={install};
})();
