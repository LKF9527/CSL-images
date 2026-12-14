(() => {
  'use strict';
  const $=id=>document.getElementById(id);
  const format='csl-team-library',version=1;
  const pictures=t=>[t.crest,t.coach.photo,...t.rows.flatMap(r=>r.players.map(p=>p.photo)),...t.bench.map(p=>p.photo)]
    .filter(embedded);
  function validate(team){
    window.validateLineup({...window.LINEUP_DEFAULTS,teams:[team]},true);
  }
  const embedded=src=>typeof src==='string'&&(src.startsWith('data:image/')||window.SiteFiles?.isPath(src));
  const players=t=>[...t.rows.flatMap(r=>r.players),...t.bench];
  const photoCount=t=>[t.coach,...players(t)].filter(p=>embedded(p.photo)).length;
  const identity=p=>[p.first,p.last].join('').replace(/[\s·•・]/g,'').toLowerCase();
  // Only fill absent images. A bench move or new shirt number does not change a player's identity.
  function supplement(incoming,local,preset,defaults){
    const t={...incoming,coach:{...incoming.coach},
      rows:incoming.rows.map(r=>({...r,players:r.players.map(p=>({...p}))})),
      bench:incoming.bench.map(p=>({...p}))};
    if(t.crest===preset.crest&&embedded(local.crest)&&local.crest!==preset.crest)t.crest=local.crest;
    function copy(target,source){
      if((!embedded(target.photo)||defaults.has(target.photo))&&embedded(source?.photo)&&!defaults.has(source.photo)){
        target.photo=source.photo;target.zoom=source.zoom;target.y=source.y;
      }
    }
    if(identity(t.coach)===identity(local.coach))copy(t.coach,local.coach);
    const pool=players(local),roster=players(t);
    for(const p of roster){
      if(embedded(p.photo)&&!defaults.has(p.photo))continue;
      const matches=pool.filter(q=>identity(q)===identity(p));
      const unique=matches.length===1&&roster.filter(q=>identity(q)===identity(p)).length===1;
      copy(p,unique?matches[0]:matches.find(q=>q.number===p.number));
    }
    return t;
  }
  window.mountClubTransfer=({data,base,library,getFocus,getCurrent,onSaveTeams,afterImport})=>{
    const file=$('clubs-file'),review=$('clubs-review'),confirm=$('clubs-confirm'),cancel=$('clubs-cancel');
    const summary=$('clubs-summary'),list=$('clubs-review-list'),note=$('clubs-warning'),result=$('clubs-result');
    const keep=$('clubs-keep'),keepRow=$('clubs-keep-row');
    let token=0,writing=false,pending=null,timer;
    function notify(msg){
      clearTimeout(timer);result.textContent=msg;result.hidden=false;
      timer=setTimeout(()=>{result.hidden=true;},5000);
    }
    function download(single){
      try{
        // Always back up saved teams, even when the user is previewing the round-one preset.
        const keys=single?[getFocus()]:[...base.keys()];
        const teams=keys.map(id=>library.teams[id]||base.get(id));
        const meta={format,version,scope:single?'team':'library',league:data.league,season:data.season,round:data.round,
          exportedAt:new Date().toISOString(),savedIds:keys.filter(id=>library.teams[id])};
        if(!single)Object.assign(meta,{games:data.games,scheduleSource:data.scheduleSource,coachSource:data.coachSource});
        if(window.SiteFiles){
          teams.forEach(validate);
          const name=single?teams[0].name:'全部球队';
          return window.SiteFiles.exportJSON({...meta,teams},name,'中超-'+data.season+'-'+name+'-'+meta.exportedAt.slice(0,10));
        }
        const chunks=[JSON.stringify(meta).slice(0,-1)+',\n"teams":[\n'];
        let portraits=0;
        for(const t of teams){
          validate(t);
          if(chunks.length>1)chunks.push(',\n');
          portraits+=photoCount(t);
          chunks.push(JSON.stringify(t));
        }
        chunks.push('\n]}');
        const url=URL.createObjectURL(new Blob(chunks,{type:'application/json;charset=utf-8'}));
        const a=document.createElement('a');
        const title=single?teams[0].name.replace(/[<>:"/\\|?*\u0000-\u001f]/g,'').slice(0,40)+'-'+keys[0]:'全部球队';
        a.download='中超-'+data.season+'-'+title+'-'+meta.exportedAt.slice(0,10)+'.json';
        a.href=url;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);
        notify('已导出'+(single?'「'+teams[0].name+'」':'全部 '+teams.length+' 支球队')+'，含队徽和 '+portraits+' 张人物照片。');
      }catch(e){notify('导出失败，'+e.message);}
    }
    function close(){
      token++;pending=null;keep.onchange=null;
      if(review.open)review.close();
      result.hidden=true;clearTimeout(timer);
    }
    async function inspect(f){
      const id=++token;
      pending=null;confirm.disabled=true;cancel.disabled=false;cancel.textContent='取消';
      keepRow.hidden=true;keep.checked=true;keep.disabled=false;keep.onchange=null;
      $('clubs-review-title').textContent='检查球队备份';
      $('clubs-file-name').textContent=f.name+' · '+(f.size/1048576).toFixed(2)+' MB';
      list.replaceChildren();note.textContent='';summary.textContent='正在读取文件…';
      review.showModal();
      try{
        const doc=JSON.parse((await f.text()).replace(/^\uFEFF/,''));
        if(id!==token)return;
        // Older uploads may only be present in the editor's two-team lineup.json.
        const fixture=window.resolveClubFixture(doc);
        if(!fixture&&doc?.format!==format)throw Error('请选择球队库备份，或包含两支中超球队的演播台对阵 JSON。');
        if(!fixture&&(doc.version!==version||doc.season!==data.season))throw Error('备份版本或赛季不匹配，请使用同一赛季的球队库。');
        const single=!fixture&&doc.scope==='team';
        if(!fixture&&((!single&&doc.scope!=='library')||!Array.isArray(doc.teams)||doc.teams.length!==(single?1:base.size)))
          throw Error('球队数量与备份类型不符，文件可能不完整。');
        const keys=new Set(),entries=[];
        if(window.SiteFiles)await window.SiteFiles.restore(doc.teams);
        if(id!==token)return;
        const files=new Set();let portraits=0,conflicts=0;
        for(const t of doc.teams){
          const key=t?.cslId;
          if(!base.has(key)||keys.has(key))throw Error('存在未知或重复的球队编号。');
          keys.add(key);
          try{validate(t);}catch(e){throw Error(base.get(key).name+' · '+e.message);}
          pictures(t).forEach(src=>files.add(src));
          const preset=base.get(key),local=library.teams[key];
          const isPreset=!doc.savedIds?.includes(key)&&JSON.stringify(t)===JSON.stringify(preset);
          const count=photoCount(t);
          portraits+=count;
          if(local)conflicts++;
          let merged=t;
          if(isPreset&&local)merged=local;
          {
            // An earlier full restore may have reset the library while the match still holds the photos.
            const defaults=new Set([preset.coach,...players(preset)].map(p=>p.photo).filter(embedded));
            const sources=[local,getCurrent()?.find(s=>s.cslId===key),library.previous?.find(s=>s.cslId===key)];
            for(const source of sources){
              if(!source||source===merged)continue;
              const candidate=supplement(merged,source,preset,defaults);
              const before=pictures(merged),after=pictures(candidate);
              if(before.length!==after.length||after.some((v,i)=>v!==before[i]))merged=candidate;
            }
          }
          entries.push({key,t,count,merged,isPreset,skip:isPreset&&!!local});
        }
        let index=0;
        for(const src of files){
          if(id!==token)return;
          summary.textContent='正在校验图片 '+(++index)+' / '+files.size;
          const img=new Image();img.src=window.SiteFiles?.resolve(src)||src;
          try{await img.decode();}catch{throw Error('有图片无法解码，请从原电脑重新导出。');}
          finally{img.removeAttribute('src');}
        }
        if(id!==token)return;
        $('clubs-review-title').textContent=fixture?'从演播对阵导入两支球队':single?'导入单支球队':'导入整个球队库';
        summary.textContent='文件中有 '+keys.size+' 支球队、'+portraits+' 张人物照片（不含队徽）';
        keepRow.hidden=!entries.some(e=>e.t!==e.merged);
        function preview(){
          list.replaceChildren();
          const next=single||fixture?{...library.teams}:{};
          let retained=0,skipped=0,firstPhoto,firstRetained,firstCustom;
          for(const {key,t,count,merged,isPreset,skip} of entries){
            const chosen=keep.checked?merged:t,kept=keep.checked&&skip;
            if(chosen===t&&isPreset)delete next[key];else next[key]=chosen;
            if(kept)skipped++;
            const extra=photoCount(chosen)-count;
            retained+=extra;
            if(count&&(!firstPhoto||key===getFocus()))firstPhoto=key;
            if(extra&&!firstRetained)firstRetained=key;
            if(!isPreset&&!firstCustom)firstCustom=key;
            const item=document.createElement('div'),name=document.createElement('strong'),detail=document.createElement('span');
            name.textContent=t.name;
            detail.className='cl-import-count'+(count?' cl-has-photos':'');
            detail.textContent=kept?'保留本机球队 · '+photoCount(chosen)+' 张人像':
              (library.teams[key]?'更新 · ':'')+count+' 张人像'+(extra?' · 补回 '+extra+' 张':'')+
              (chosen.crest!==t.crest?' · 保留队徽':'');
            item.append(name,detail);list.append(item);
          }
          note.textContent=(!portraits?'文件没有教练或球员照片。':'')+
            (skipped?'保留 '+skipped+' 支本机球队。':'')+
            (retained?'保留本机 '+retained+' 张人物照片。':'')+
            (conflicts>skipped?'将更新 '+(conflicts-skipped)+' 支已有球队。':'')+
            (!keep.checked?'按文件完整覆盖，可能清除本机图片。':'')+
            (fixture?'按文件顺序设为主客队，其他球队不变。导入后点击「载入演播台」。':'导入后请选好主客队，点击「载入演播台」。');
          pending={next,keys:[...keys],fixture,preferred:fixture?doc.teams[0].cslId:firstPhoto||firstRetained||firstCustom||(single?doc.teams[0].cslId:getFocus())};
        }
        keep.onchange=preview;preview();confirm.disabled=false;
      }catch(e){
        if(id!==token)return;
        $('clubs-review-title').textContent='无法导入';
        summary.textContent=e instanceof SyntaxError?'JSON 文件格式有误，请检查文件是否完整。':e.message;
        note.textContent='球队库未更改。';cancel.textContent='关闭';
      }
    }
    confirm.onclick=async()=>{
      if(!pending||writing)return;
      const {next,keys,preferred,fixture}=pending,id=token;
      writing=true;keep.disabled=cancel.disabled=confirm.disabled=true;summary.textContent='正在保存到本机…';
      try{
        // One storage transaction for the whole file. Publish only after successful commit.
        await onSaveTeams(next);
        if(id!==token)return;
        close();afterImport(keys,preferred,fixture);
        notify('已导入 '+keys.length+' 支球队，含 '+keys.reduce((n,k)=>n+photoCount(next[k]||base.get(k)),0)+' 张人物照片。');
      }catch(e){
        if(id!==token)return;
        summary.textContent=e.message;keep.disabled=cancel.disabled=confirm.disabled=false;
      }finally{writing=false;}
    };
    cancel.onclick=close;
    review.oncancel=e=>{e.preventDefault();if(!writing)close();};
    $('clubs-import').onclick=()=>file.click();
    file.onchange=()=>{const f=file.files[0];file.value='';if(f)inspect(f);};
    $('club-export').onclick=()=>download(true);
    $('clubs-export').onclick=()=>download(false);
    return {close};
  };
})();
