(async()=>{
  'use strict';
  const message=document.getElementById('site-wait');
  try{
    if(location.protocol==='file:')throw Error('静态网站需要通过 HTTP 打开。请使用 TRAE 预览或部署，离线使用请打开演播台另存的单文件 HTML。');
    // Register in parallel with loading the JSON. Never hold up a slow or unsupported host.
    if(navigator.serviceWorker && window.isSecureContext){
      const sw=navigator.serviceWorker, script=new URL('image-cache.js',location.href);
      const start=async()=>{
        const old=await sw.getRegistration();
        const current=old?.active||old?.waiting||old?.installing;
        if(current && current.scriptURL!==script.href)return;
        await sw.register(script.href,{updateViaCache:'none'});
        if(!sw.controller)await sw.ready;
      };
      window.lineupCacheReady=start().catch(()=>{});
    }
    const get=async name=>{
      const r=await fetch('data/'+name+'.json',{cache:'no-cache'});
      if(!r.ok)throw Error('未找到 data/'+name+'.json');
      return r.json();
    };
    const [clubs,match,library,media]=await Promise.all(['teams','lineup','library','media'].map(get));
    // Only site configuration chooses a host. Imported rosters cannot change it.
    window.lineupImageBase=media.imageBase||'';
    window.lineupImageFallback=media.imageFallback||'';
    const saved={};
    const roster=library.fromLineup?match.teams:library.teams;
    const ids=new Set(clubs.clubs.map(c=>c.id));
    for(const t of roster){
      if(ids.has(t.cslId)&&(library.fromLineup||!library.savedIds||library.savedIds.includes(t.cslId)))saved[t.cslId]=t;
    }
    function set(id,obj){document.getElementById(id).textContent=JSON.stringify(obj);}
    set('artwork',media.artwork);set('image-index',media.hashes);set('flag-data',media.flags);
    set('club-data',clubs);
    set('edition',{id:'studio-static-v1',config:match,clubTeams:saved});
    const files=["site-media", "defaults", "flags", "stage", "clubs", "club-transfer", "editor", "lineup", "video-painter", "video-mp4", "video-software", "video-encoder", "player"];
    function load(name){
      return new Promise((resolve,reject)=>{
        const script=document.createElement('script');
        script.async=false;script.src='js/'+name+'.js';
        script.onload=resolve;
        script.onerror=()=>reject(Error('无法加载 '+script.src));
        document.body.appendChild(script);
      });
    }
    // The software fallback is large and only needed on browsers without native AVC.
    let software;
    const fallback=async options=>{
      software??=load('video-software').catch(error=>{software=null;throw error;});
      await software;
      if(window.encodeSoftwareAvc===fallback)throw Error('无法加载 MP4 编码器');
      return window.encodeSoftwareAvc(options);
    };
    window.encodeSoftwareAvc=fallback;
    await Promise.all(files.filter(name=>name!=='video-software').map(load));
    message.remove();
  }catch(e){
    message.textContent='网站加载失败。'+e.message;
    message.classList.add('site-failed');
  }
})();
