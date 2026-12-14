(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const initialDocument = document.documentElement.cloneNode(true);
  const assets = JSON.parse($('artwork').textContent);
  const edition = JSON.parse($('edition').textContent);
  const clubLibrary={teams:edition.clubTeams||{},previous:null};
  const rawAsset=ref=>{
    const source=assets[ref]||window.cslAssets[ref]||ref||'';
    return window.SiteFiles?.resolve(source)||source;
  };
  const storeKey = ['lineup.animation.1', location.pathname, edition.id].join(':');
  const portraitUrls = new Map();
  const deepCopy = value => JSON.parse(JSON.stringify(value));

  function getAsset(ref) {
    const source = rawAsset(ref);
    if (!source.startsWith('data:image/')) return source;
    if (portraitUrls.has(source)) return portraitUrls.get(source);
    const split = source.indexOf(',');
    const type = source.slice(5, source.indexOf(';'));
    const string = atob(source.slice(split + 1));
    const bytes = Uint8Array.from(string, x => x.charCodeAt(0));
    const url = URL.createObjectURL(new Blob([bytes], {type}));
    portraitUrls.set(source, url);
    return url;
  }

  let dbPromise;
  function openStore() {
    if (!dbPromise) dbPromise = new Promise((resolve, reject) => {
      let request;
      try { request = indexedDB.open('lineup-configuration-v1', 1); }
      catch (error) { reject(error); return; }
      request.onupgradeneeded = () => {
        if (!request.result.objectStoreNames.contains('editions')) request.result.createObjectStore('editions');
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
      request.onblocked = () => reject(new Error('本地存储被占用'));
    });
    return dbPromise;
  }

  async function storedEdition() {
    let backup;
    try { backup = JSON.parse(localStorage.getItem(storeKey) || 'null'); } catch {}
    function readConfig(record) {
      if(record?.clubLibrary)Object.assign(clubLibrary,record.clubLibrary);
      const cfg=record?.config, t=cfg?.timing;
      if (t && !record.motionRevision && t.intro===5.2 && t.group===4.4 && t.board===6 && t.transition===.9 && t.stagger===.13) {
        cfg.timing={...window.LINEUP_DEFAULTS.timing};
      }
      return cfg;
    }
    try {
      const db = await openStore();
      const record = await new Promise((resolve, reject) => {
        const req = db.transaction('editions').objectStore('editions').get(storeKey);
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
      return readConfig(backup && (!record || backup.stamp > record.stamp) ? backup : record);
    } catch { return readConfig(backup); }
  }

  async function persist(config,library=clubLibrary) {
    const record = {stamp:Date.now(), motionRevision:3, config,clubLibrary:library};
    try {
      const db = await openStore();
      await new Promise((resolve, reject) => {
        const tx = db.transaction('editions','readwrite');
        tx.objectStore('editions').put(record,storeKey);
        tx.oncomplete = resolve;
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error);
      });
      try { localStorage.removeItem(storeKey); } catch {}
      return true;
    } catch {
      try { localStorage.setItem(storeKey,JSON.stringify(record)); return true; } catch { return false; }
    }
  }

  let noticeTimer;
  function notice(message) {
    const status = $('status');
    status.textContent = message;
    status.classList.add('visible');
    clearTimeout(noticeTimer);
    noticeTimer = setTimeout(() => status.classList.remove('visible'), 4400);
  }

  const groupNames = {Goalkeeper:'门将',Goalkeepers:'门将',Defenders:'后卫',Midfielders:'中场',Forwards:'前锋'};
  function sceneName(scene, config) {
    if (scene.type === 'intro') return '球队亮相';
    if (scene.type === 'board') return '阵型与替补';
    const row = config.teams[scene.team].rows[scene.row];
    return (Object.hasOwn(groupNames,row.label) ? groupNames[row.label] : row.label) + ' · ' + row.players.length + '人';
  }

  function timeline(config) {
    const scenes = [];
    let start = 0;
    function add(type,team,row) {
      const duration = Number(config.timing[type]);
      scenes.push({type,team,row,start,duration});
      start = Math.round((start + duration)*1e6)/1e6;
    }
    config.teams.forEach((team,i) => {
      add('intro',i);
      team.rows.forEach((_,row) => add('group',i,row));
      add('board',i);
    });
    return scenes;
  }

  const stage = window.createLineupStage($('broadcast'),getAsset);
  const screen = $('screen');
  const seek = $('seek');
  const scenePicker = $('scene-picker');
  let config, scenes = [], duration = 0, time = 0, active = -1;
  let playing = false, speed = 1, lastFrame = 0, frameRequest = 0, ready = false, editor;
  let cueButtons = [];
  const formatTime = n => {
    const sec = Math.max(0,Math.floor(n + .00001));
    return String(Math.floor(sec/60)).padStart(2,'0') + ':' + String(sec%60).padStart(2,'0');
  };

  function scaleScreen() {
    const scale = Math.min(screen.clientWidth/1280,screen.clientHeight/720);
    screen.style.setProperty('--stage-scale',String(scale));
  }
  new ResizeObserver(scaleScreen).observe(screen);
  scaleScreen();

  function paintScene(index,local) {
    stage.render(config,scenes,index,local);
    if (index !== active) {
      if (cueButtons[active]) cueButtons[active].removeAttribute('aria-current');
      active = index;
      cueButtons[active]?.setAttribute('aria-current','step');
      const s = scenes[index], team = config.teams[s.team];
      document.documentElement.style.setProperty('--team-accent',team.primary);
      scenePicker.value = String(index);
      $('scene-caption').textContent = team.short + ' · ' + sceneName(s,config);
    }
    $('prev').disabled = index === 0 && time <= .02;
    $('next').disabled = index === scenes.length-1;
  }

  function render(t) {
    time = Math.max(0,Math.min(duration,t));
    const index = scenes.findIndex((s,i) => i===scenes.length-1 || time<s.start+s.duration);
    if (index < 0) return;
    paintScene(index,time-scenes[index].start);
    const timeLabel = formatTime(time);
    if ($('clock').firstElementChild.textContent !== timeLabel) $('clock').firstElementChild.textContent = timeLabel;
    seek.value = String(time);
    const readableTime = timeLabel + '，' + $('scene-caption').textContent;
    if (seek.getAttribute('aria-valuetext') !== readableTime) seek.setAttribute('aria-valuetext',readableTime);
    $('transport').style.setProperty('--progress', (time/duration*100) + '%');
  }

  function setup(next, position = 0) {
    window.validateLineup(next);
    config = next; scenes = timeline(config);
    duration = Math.round((scenes.at(-1).start + scenes.at(-1).duration)*1e6)/1e6;
    active = -1;
    stage.reset();
    window.SiteFiles?.prioritize(config.teams);
    $('fixture').replaceChildren(); scenePicker.replaceChildren(); $('ticks').replaceChildren(); $('cue-rows').replaceChildren();
    cueButtons = [];
    for (const [i,team] of config.teams.entries()) {
      if (i) {
        const vs = document.createElement('em'); vs.textContent = '/'; $('fixture').append(vs);
      }
      const span = document.createElement('span'), dot = document.createElement('i');
      dot.style.background = team.primary; span.append(dot,document.createTextNode(team.short));
      span.title = team.name; $('fixture').append(span);
      const group = document.createElement('optgroup'); group.label=(i?'客队 · ':'主队 · ')+team.name;
      const cueGroup = document.createElement('div'), cueLabel = document.createElement('span'), cueList = document.createElement('div');
      cueGroup.className='cue-team'; cueLabel.className='cue-team-label'; cueList.className='cue-list';
      cueGroup.style.setProperty('--cue-team',team.primary);
      cueLabel.textContent = team.short;
      cueLabel.title = group.label;
      cueGroup.append(cueLabel,cueList);
      $('cue-rows').append(cueGroup);
      scenes.forEach((s,j) => {
        if (s.team !== i) return;
        group.append(new Option(formatTime(s.start) + '  ' + sceneName(s,config),String(j)));
        const cue = document.createElement('button');
        cue.type='button'; cue.dataset.scene=String(j);
        cue.textContent = s.type==='intro' ? '亮相' : s.type==='board' ? '阵型总览' : sceneName(s,config).replace(' · ',' ').replace(/人$/,'');
        cue.title = team.name+' · '+sceneName(s,config)+' · '+formatTime(s.start);
        cue.setAttribute('aria-label',cue.title);
        cueButtons[j]=cue; cueList.append(cue);
        if (!j) return;
        const tick = document.createElement('i');
        tick.style.left = (s.start/duration*100)+'%';
        if (s.type === 'intro') tick.className = 'team-break';
        $('ticks').append(tick);
      });
      scenePicker.append(group);
    }
    document.title=config.teams[0].name+' × '+config.teams[1].name+' · 首发阵容';
    $('total').textContent = formatTime(duration); seek.max = String(duration);
    render(position);
  }

  function tick(now) {
    if (!playing) return;
    const delta = (now-lastFrame)/1000;
    lastFrame = now;
    render(time + delta*speed);
    if (time >= duration) setPlaying(false);
    else frameRequest = requestAnimationFrame(tick);
  }
  function setPlaying(value) {
    if (!ready || value === playing) return;
    if (value && (time === 0 || time >= duration-.001)) render(0);
    playing=value;
    const label = playing ? '暂停' : time >= duration-.001 ? '重播' : '播放';
    for (const button of [$('play'), document.querySelector('[data-full="play"]')]) {
      button.title = label+'（空格）'; button.setAttribute('aria-label',label);
      button.querySelector('use').setAttribute('href',playing?'#i-pause':'#i-play');
    }
    if (playing) { lastFrame=performance.now(); frameRequest=requestAnimationFrame(tick); }
    else cancelAnimationFrame(frameRequest);
  }
  function jump(index, settle) {
    if (!ready) return;
    index = Math.max(0,Math.min(scenes.length-1,index));
    const s = scenes[index];
    let preview = 0;
    if (!playing && settle) {
      let stable = config.timing.transition+.12;
      if (s.type === 'intro') stable = Math.max(s.duration*.72,stable);
      if (s.type === 'group') {
        const people = config.teams[s.team].rows[s.row].players.length;
        stable = Math.max(stable,config.timing.transition*.95+(people-1)*config.timing.stagger+.12);
      }
      preview = Math.min(s.duration-.01,stable);
    }
    lastFrame=performance.now(); render(s.start+preview);
  }
  $('play').onclick = () => setPlaying(!playing);
  $('prev').onclick = () => jump(active-1,true);
  $('next').onclick = () => jump(active+1,true);
  scenePicker.onchange = () => jump(Number(scenePicker.value),true);
  $('cue-rows').onclick = e => {const button=e.target.closest('[data-scene]');if (button) jump(Number(button.dataset.scene),true);};
  $('replay-scene').onclick = () => {if (ready) {jump(active,false);setPlaying(true);}};
  $('speed').onchange = () => {speed=Number($('speed').value);$('speed-caption').textContent=speed+'×';lastFrame=performance.now();};
  let scrubWasPlaying = false;
  seek.addEventListener('pointerdown',e => {scrubWasPlaying=playing;setPlaying(false);seek.setPointerCapture(e.pointerId);});
  seek.oninput = () => {if(ready) {lastFrame=performance.now();render(Number(seek.value));}};
  function finishScrub() { if (scrubWasPlaying && time<duration) setPlaying(true); scrubWasPlaying=false; }
  seek.addEventListener('pointerup',finishScrub); seek.addEventListener('pointercancel',finishScrub);
  document.addEventListener('visibilitychange',() => {if(document.hidden) setPlaying(false);});

  function isFull() { return document.fullscreenElement===screen || screen.classList.contains('clean-fallback'); }
  let overlayTimer;
  function revealTools() {
    if (!isFull()) return;
    screen.classList.add('show-tools'); clearTimeout(overlayTimer);
    overlayTimer=setTimeout(()=>screen.classList.remove('show-tools'),1800);
  }
  async function toggleFull() {
    if (document.fullscreenElement) await document.exitFullscreen();
    else if (screen.classList.contains('clean-fallback')) screen.classList.remove('clean-fallback');
    else {
      try { await screen.requestFullscreen({navigationUI:'hide'}); }
      catch { screen.classList.add('clean-fallback'); }
      screen.focus({preventScroll:true}); revealTools();
    }
    scaleScreen();
  }
  $('full').onclick=toggleFull;
  document.addEventListener('fullscreenchange',scaleScreen);
  screen.addEventListener('pointermove',revealTools);
  screen.onclick=e=>{
    if (e.target.closest('button') || !ready) return;
    setPlaying(!playing); revealTools();
  };
  $('full-tools').onclick=e=>{
    const op=e.target.closest('button')?.dataset.full;
    if(op==='prev') jump(active-1,true);
    if(op==='next') jump(active+1,true);
    if(op==='play') setPlaying(!playing);
    if(op==='exit') toggleFull();
    revealTools();
  };
  document.addEventListener('keydown',e=>{
    if (!ready || !$('lineup-page').hidden || !$('clubs-page').hidden || e.altKey || e.metaKey || e.ctrlKey || e.target.closest('#lineup-editor-host,input,select,textarea,dialog,[contenteditable="true"]')) return;
    if (e.code==='Space' && !e.target.closest('button')) { e.preventDefault();setPlaying(!playing); }
    else if (e.key==='ArrowLeft') { e.preventDefault();jump(active-1,true); }
    else if (e.key==='ArrowRight') { e.preventDefault();jump(active+1,true); }
    else if (e.key.toLowerCase()==='f') { e.preventDefault();toggleFull(); }
    else if (e.key==='Escape' && screen.classList.contains('clean-fallback')) toggleFull();
  });

  async function applyEdit(next, context) {
    window.validateLineup(next);
    if(!context?.fromClubs){
      next.teams.forEach((team,i)=>{
        if(/^[A-Z]{3}$/.test(team.cslId)&&JSON.stringify(team)!==JSON.stringify(config.teams[i]))
          clubLibrary.teams[team.cslId]=team;
      });
    }
    setPlaying(false);
    const oldScene=scenes[active], fraction=(time-oldScene.start)/oldScene.duration;
    const nextScenes=timeline(next);
    const requested=context && nextScenes.findIndex(s=>s.team===context.team && s.type===context.type && (s.type!=='group'||s.row===context.row));
    if (Number.isInteger(requested) && requested>=0) {
      setup(next,nextScenes[requested].start);
      jump(requested,true);
    } else {
      const match=nextScenes.find(s=>s.team===oldScene.team && s.type===oldScene.type && s.row===oldScene.row) ||
        nextScenes.find(s=>s.team===oldScene.team && s.type==='board');
      setup(next,match.start+Math.min(.999,Math.max(0,fraction))*match.duration);
      if (time===0) paintScene(0,scenes[0].duration*.68);
    }
    const saved=await persist(next);
    notice(saved?'阵容已应用并保存':'当前阵容已更新。请用“保存 HTML”保留本次更改。');
  }

  function mountLineupRoute() {
    let resume=false, scroll=0, applied=false,view=null;
    const board=window.createLineupPage({
      getAsset,
      onCancel:leave,
      async onApply(next,side) {
        await applyEdit(next,{type:'board',team:side});
        editor.setConfig(next,side);
        applied=true;
        leave();
      }
    });
    const clubs=window.createClubPage({
      library:clubLibrary,onCancel:leave,getAsset,
      async onSaveTeams(teams){
        if(!await persist(config,{...clubLibrary,teams}))
          throw new Error('未能保存到本机。请检查浏览器存储权限和可用空间，再次保存。');
        clubLibrary.teams=teams;
      },
      async onApply(next,previous){
        window.validateLineup(next);
        clubLibrary.previous=previous;
        await applyEdit(next,{type:'board',team:0,fromClubs:true});
        editor.setConfig(next,0);
        applied=true;leave();
      }
    });
    const views={clubs,lineup:board};
    function enter(name,push) {
      if(view)return;
      let project;
      try { project=editor.exportSnapshot(); }
      catch(error) {
        notice(error.message);
        if(!push)history.replaceState(null,'',location.pathname+location.search);
        return;
      }
      if(push)history.pushState({lineupView:true},'','#'+name);
      view=name;
      scroll=window.scrollY;resume=playing;applied=false;
      setPlaying(false);
      $('status').classList.remove('visible');
      document.body.classList.add('lineup-view');
      views[name].open(project,editor.currentTeam()??scenes[active].team,editor.hasChanges());
      window.scrollTo(0,0);
    }
    function leave() {
      if(history.state?.lineupView && location.hash==='#'+view) history.back();
      else {
        history.replaceState(null,'',location.pathname+location.search);
        restoreStudio();
      }
    }
    function restoreStudio() {
      if(!view)return;
      const button=$('open-'+view);
      views[view].close();view=null;
      document.body.classList.remove('lineup-view');
      scaleScreen();
      window.scrollTo(0,applied ? 0 : scroll);
      button.focus({preventScroll:true});
      if(resume && !applied)setPlaying(true);
    }
    for(const name of Object.keys(views))$('open-'+name).addEventListener('click',()=>enter(name,true));
    function route(){
      const name=location.hash.slice(1);
      if(view===name)return;
      restoreStudio();
      if(Object.hasOwn(views,name))enter(name,false);
    }
    window.addEventListener('hashchange',route);route();
  }

  function exportFilename(project, extension) {
    const slug=s=>s.replace(/[<>:"/\\|?*\u0000-\u001f]/g,'').slice(0,35).trim() || '球队';
    return project.teams.map(team=>slug(team.short)).join('-')+'-阵容演播.'+extension;
  }

  $('export-html').onclick = async () => {
    if (!ready) return;
    if (editor.hasChanges() && !await editor.apply()) {
      notice('请按编辑器中的提示补全资料，再保存 HTML');
      return;
    }
    const doc=initialDocument.cloneNode(true);
    const seed = {id: (crypto.randomUUID?.() || 'edition-'+Date.now()),config,clubTeams:clubLibrary.teams};
    if(window.SiteFiles){
      const button=$('export-html');
      button.disabled=true;
      notice('正在打包网页和图片…');
      try{await window.SiteFiles.standalone(doc,seed);}
      catch(error){notice('保存失败，'+error.message);return;}
      finally{button.disabled=false;}
    }else doc.querySelector('#edition').textContent=JSON.stringify(seed).replaceAll('<','\\u003c');
    doc.querySelector('title').textContent=document.title;
    for (const select of doc.querySelectorAll('#video-options select')) {
      const selected=$(select.id).value;
      for (const option of select.options) option.toggleAttribute('selected',option.value===selected);
    }
    const blob = new Blob(['<!doctype html>\n',doc.outerHTML],{type:'text/html;charset=utf-8'});
    const url=URL.createObjectURL(blob), link=document.createElement('a');
    link.download=exportFilename(config,'html');
    link.href=url; document.body.append(link); link.click(); link.remove();
    setTimeout(()=>URL.revokeObjectURL(url),20000); notice('已导出包含当前阵容和图片的 HTML');
  };

  const videoButton=$('export-video'), cancelVideo=$('video-cancel'), videoDownload=$('video-download');
  const videoState=$('video-state'), videoProgress=$('video-progress'), videoPercent=$('video-percent');
  let videoJob, videoUrl;
  cancelVideo.onclick=()=>{
    if (!videoJob) return;
    cancelVideo.disabled=true;
    videoState.textContent='正在取消导出…';
    videoJob.abort();
  };
  videoButton.onclick=async ()=>{
    if (!ready || videoJob) return;
    let project;
    try { project=editor.exportSnapshot(); }
    catch(error) { notice(error.message); return; }

    const format=$('video-format').value, height=Number($('video-resolution').value), fps=Number($('video-fps').value);
    const width=height*16/9;
    const profile=width+' × '+height+' · '+fps+' fps';
    const shots=timeline(project), end=shots.at(-1);
    const length=end.start+end.duration;
    const job=new AbortController();
    videoJob=job;
    videoButton.disabled=true;
    $('video-options').disabled=true;
    cancelVideo.disabled=false;
    cancelVideo.hidden=false;
    videoDownload.hidden=true;
    videoProgress.hidden=false;
    videoProgress.value=0;
    videoPercent.hidden=false;
    videoPercent.textContent='0%';
    videoState.textContent='正在准备视频素材…';
    $('video-export-status').hidden=false;
    let painter;
    try {
      painter=await window.createVideoPainter({config:project,scenes:shots,getAsset:rawAsset,width,height,signal:job.signal});
      job.signal.throwIfAborted();
      videoState.textContent='正在导出 '+format.toUpperCase()+' · '+profile;
      const result=await window.encodeLineupVideo({
        painter,duration:length,format,fps,signal:job.signal,
        onProgress(fraction) {
          const percent=Math.min(99,Math.floor(fraction*100));
          if (!job.signal.aborted && percent!==videoProgress.value) {
            videoProgress.value=percent;
            videoPercent.textContent=percent+'%';
          }
        }
      });
      job.signal.throwIfAborted();
      const previous=videoUrl;
      videoUrl=URL.createObjectURL(result.blob);
      if (previous) setTimeout(()=>URL.revokeObjectURL(previous),20000);
      videoDownload.href=videoUrl;
      videoDownload.download=exportFilename(project,result.extension);
      videoDownload.hidden=false;
      videoProgress.value=100;
      videoState.textContent='视频已生成 · '+formatTime(length)+' · '+result.extension.toUpperCase()+'（'+result.codecLabel+'） · '+profile;
      videoDownload.click();
    } catch(error) {
      videoState.textContent=job.signal.aborted ? '已取消视频导出' : '视频导出失败。'+error.message;
    } finally {
      painter?.dispose();
      videoJob=null;
      videoButton.disabled=false;
      $('video-options').disabled=false;
      cancelVideo.hidden=true;
      videoProgress.hidden=true;
      videoPercent.hidden=true;
    }
  };

  async function initialise() {
    const saved=await storedEdition();
    if(window.lineupCacheReady)await Promise.race([window.lineupCacheReady,new Promise(ok=>setTimeout(ok,120))]);
    if(saved) {
      try { setup(saved); } catch {
        setup(deepCopy(edition.config || window.LINEUP_DEFAULTS));
        notice('已打开内置阵容。此浏览器保存的配置无法读取。');
      }
    }else setup(deepCopy(edition.config || window.LINEUP_DEFAULTS));
    // Poster only. Playback and the exported stream both start at time zero.
    paintScene(0,scenes[0].duration*.68);
    editor=window.mountLineupEditor($('lineup-editor-host'),config,applyEdit,getAsset);
    ready=true;
    mountLineupRoute();
    videoButton.disabled=false;
  }
  initialise().catch(error => {console.error(error);notice('阵容加载失败，请重新打开文件。');});
})();
