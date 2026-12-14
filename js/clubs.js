(() => {
  'use strict';
  const $=id=>document.getElementById(id);
  const data=JSON.parse($('club-data').textContent);
  const ids=new Map(data.clubs.map(c=>[c.id,c]));
  const asset=(id,kind)=>'csl-'+id+'-'+kind;
  const base=new Map(), assets=window.cslAssets=Object.create(null);
  // Lightweight, original stand-ins. Resolve them the same way in the editor and encoder.
  function artwork(c,kind,number){
    const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d');
    const coach=kind==='coach';
    canvas.width=400;canvas.height=600;
    const fill=ctx.createLinearGradient(50,0,330,370);
    fill.addColorStop(0,coach?'#566371':c.primary);
    fill.addColorStop(1,coach?'#14191e':c.deep);
    ctx.fillStyle=fill;ctx.strokeStyle='#ffffff';ctx.lineWidth=10;
    {
      const shirt=new Path2D('M145 57Q200 97 255 57L341 91 388 195 319 225 302 199 302 426H98V199L81 225 12 195 59 91Z');
      ctx.fill(shirt);ctx.save();ctx.clip(shirt);
      ctx.lineWidth=8;ctx.strokeStyle='#ffffff99';ctx.stroke(shirt);
      ctx.strokeStyle='#ffffff24';ctx.lineWidth=24;
      for(let x=100;x<320;x+=56){ctx.beginPath();ctx.moveTo(x,55);ctx.lineTo(x,433);ctx.stroke();}
      ctx.fillStyle='#fff';ctx.fill(new Path2D('M140 54Q200 91 260 54Q244 104 200 111Q156 104 140 54'));
      ctx.fillRect(96,340,208,5);ctx.fillRect(96,354,208,2);
      ctx.textAlign='center';
      if(number){
        ctx.font='bold 32px Arial';ctx.fillText(c.id,200,157,168);
        ctx.font='bold 136px Arial';ctx.fillText(number,200,286,178);
      }else{
        ctx.font='bold 60px Arial';ctx.fillText(coach?'教练':c.id,200,241,180);
      }
      ctx.restore();
    }
    return canvas.toDataURL('image/png');
  }
  const generated=new Map();
  function themed(ref,t,kind,number){
    if(!t?.cslId||ref!==asset(t.cslId,kind))return ref;
    const key=[ref,t.primary,t.deep,t.short,number].join('|');
    if(!generated.has(key)){
      if(generated.size>=128)generated.delete(generated.keys().next().value);
      generated.set(key,artwork({id:t.short,primary:t.primary,deep:t.deep},kind,number));
    }
    return generated.get(key);
  }
  window.cslKit=(p,t)=>themed(p.photo,t,'shirt',p.number);
  window.cslBadge=t=>t.crest===asset(t.cslId,'mark')?assets[t.crest]:t.crest;
  for(const c of data.clubs){
    assets[asset(c.id,'mark')]=c.crest;
    for(const kind of ['shirt','coach']){
      let src;
      Object.defineProperty(assets,asset(c.id,kind),{enumerable:true,get(){return src ||= artwork(c,kind);}});
    }
    const portrait=(name,kind,flag=window.LINEUP_DEFAULT_FLAG,photo)=>({first:'',last:name,flag,photo:photo||asset(c.id,kind),zoom:1,y:0});
    const person=p=>({...portrait(p.name,'shirt',p.flag,p.photo),number:p.number,gk:!!p.gk,captain:false});
    const sizes=[1,...c.formation.split('-').map(Number)];
    let offset=0;
    const rows=sizes.map((n,i)=>{
      const players=c.starters.slice(offset,offset+n).map(person);offset+=n;
      return {label:i===0?'Goalkeeper':i===1?'Defenders':i===sizes.length-1?'Forwards':'Midfielders',players};
    });
    base.set(c.id,{cslId:c.id,name:c.name,short:c.id,primary:c.primary,deep:c.deep,ink:c.primary,
      gradientAngle:180,boardColor:'#ececed',crest:c.crest,coach:portrait(c.coach,'coach',c.coachFlag,c.coachPhoto),rows,bench:c.bench.map(person),nationalityVersion:1});
  }
  const full=p=>[p.first,p.last].filter(Boolean).join(' ');
  const photoKey=name=>name.replace(/[\s·•・-]/g,'');
  const portraits=new Map();
  for(const c of data.clubs){
    const players=new Map(),coaches=new Map();
    if(c.coachPhoto)coaches.set(photoKey(c.coach),c.coachPhoto);
    for(const p of [...c.starters,...c.bench,...(c.otherPortraits||[])]){
      if(!p.photo||p.role==='助理教练')continue;
      const photos=p.role==='主教练'?coaches:players;
      photos.set(photoKey(p.name),p.photo);
      if(p.photoName)photos.set(photoKey(p.photoName),p.photo);
    }
    portraits.set(c.id,{players,coaches});
  }
  // Early editor exports had no club IDs and allowed arbitrary display abbreviations.
  // Only bind a fixture when both teams resolve unambiguously to different clubs.
  window.resolveClubFixture=doc=>{
    if(doc?.format||!doc?.labels||!doc.timing||!Array.isArray(doc.teams)||doc.teams.length!==2)return false;
    const keys=doc.teams.map(t=>{
      if(t?.cslId)return ids.has(t.cslId)?t.cslId:null;
      if(typeof t?.name!=='string')return null;
      const matches=data.clubs.filter(c=>c.name===t.name.trim());
      return matches.length===1?matches[0].id:null;
    });
    if(!keys.every(Boolean)||keys[0]===keys[1])return false;
    doc.teams.forEach((team,i)=>{team.cslId=keys[i];});
    return true;
  };
  // Older saves used CN for everyone. Match names within the same club, even after swaps.
  window.applyClubDefaults=t=>{
    const c=ids.get(t.cslId);
    if(!c)return;
    // Expand only the old placeholder key so backups also contain the actual PNG.
    if(t.crest===asset(c.id,'mark'))t.crest=c.crest;
    // Migrate older shirt placeholders by club and person, never by shirt number alone.
    const {players,coaches}=portraits.get(c.id);
    function fill(p,kind,photos){
      if(p.photo&&p.photo!==asset(c.id,kind))return;
      const ref=photos.get(photoKey(full(p)));
      if(ref)p.photo=ref;
    }
    fill(t.coach,'coach',coaches);
    for(const p of [...t.rows.flatMap(r=>r.players),...t.bench])fill(p,'shirt',players);
    if(t.nationalityVersion>=1)return;
    const key=name=>name.replace(/[\s·•・]/g,'');
    const roster=new Map([...c.starters,...c.bench].map(p=>[key(p.name),p.flag]));
    const update=(person,code)=>{
      if(code&&person.flag==='CN'&&!person.hideFlag)person.flag=code;
    };
    if(key(full(t.coach))===key(c.coach))update(t.coach,c.coachFlag);
    for(const p of [...t.rows.flatMap(r=>r.players),...t.bench])update(p,roster.get(key(full(p))));
    t.nationalityVersion=1;
  };
  const pattern=t=>t.rows.slice(1).map(r=>r.players.length).join('-');
  function node(tag,cls,value){
    const n=document.createElement(tag);n.className=cls;
    if(value!==undefined)n.textContent=value;
    return n;
  }
  function link(title,url){
    const a=node('a','',title+' ↗');a.href=url;a.target='_blank';a.rel='noopener noreferrer';return a;
  }
  window.createClubPage=({onApply,onCancel,library,getAsset,onSaveTeams})=>{
    const preview=ref=>{
      const src=getAsset(ref);
      return window.SiteFiles?.preview(src)||src;
    };
    const page=$('clubs-page'),selects=[$('clubs-home'),$('clubs-away')],apply=$('clubs-apply');
    const dialog=$('club-dialog'),host=$('club-editor'),feedback=$('club-feedback');
    let project,pair,focus,saved,originals,saving=false,editor=null;
    const team=id=>!originals.has(id)&&saved.has(id)?saved.get(id):base.get(id);
    function dismiss(){
      dialog.close();editor?.destroy();editor=null;
    }
    dialog.oncancel=e=>{
      e.preventDefault();
      if(editor?.isBusy())return;
      if(editor?.hasChanges()){
        host.querySelector('.le-status').textContent='请保存修改，或点击「放弃修改」退出。';
      }else dismiss();
    };
    $('club-edit').onclick=()=>{
      const id=focus,fromPreset=originals.has(id)&&saved.has(id);
      const initial={...window.LINEUP_DEFAULTS,teams:[team(id)]};
      editor=window.mountLineupEditor(host,initial,async next=>{
        const edited=next.teams[0];
        await onSaveTeams({...library.teams,[id]:edited});
        if(!page.hidden){
          saved.set(id,edited);originals.delete(id);render();
          feedback.textContent='已保存到本机';
        }
      },preview,dismiss);
      if(fromPreset)host.querySelector('.le-status').textContent='正在编辑首轮副本。保存后会替换「我的阵容」，首轮原始名单继续保留。';
      dialog.showModal();
    };
    const select=(i,id)=>{
      if(pair[1-i]===id)pair.reverse();
      else pair[i]=id;
      focus=id;render();
    };
    const clubBtns=new Map();
    for(const s of selects){
      for(const c of data.clubs)s.add(new Option(c.name,c.id));
      s.onchange=()=>select(selects.indexOf(s),s.value);
    }
    function clubButton(id){
      const c=ids.get(id),b=node('button','cl-club');
      b.dataset.club=id;b.style.setProperty('--main',c.primary);b.style.setProperty('--deep',c.deep);
      const mark=node('span','cl-mark',id),words=node('span','cl-team');
      words.append(node('strong','',c.name),node('small','',c.formation));
      b.append(mark,words,node('span','cl-side'));
      b.onclick=()=>{
        focus=id;render();
        if(matchMedia('(max-width:920px)').matches)$('clubs-details').scrollIntoView({block:'start'});
      };
      clubBtns.set(id,b);return b;
    }
    for(const game of data.games){
      const row=node('div','cl-game'),pick=node('button','cl-score',game.score.replace('-',' : '));
      pick.title='选用本场对阵';pick.setAttribute('aria-label','选用'+ids.get(game.home).name+'对'+ids.get(game.away).name);
      pick.onclick=()=>{pair=[game.home,game.away];pair.forEach(id=>originals.delete(id));focus=game.home;render();};
      row.append(clubButton(game.home),pick,clubButton(game.away));$('clubs-games').append(row);
    }
    function render(){
      feedback.textContent='';
      for(const [id,b] of clubBtns){
        const t=team(id),side=pair.indexOf(id);
        b.style.setProperty('--main',t.primary);b.style.setProperty('--deep',t.deep);
        const mark=b.querySelector('.cl-mark');
        if(t.crest){
          const image=mark.querySelector('img')||node('img',''),src=preview(t.crest);
          image.alt='';image.loading='lazy';image.decoding='async';
          if(image.getAttribute('src')!==src)image.src=src;
          if(!image.parentNode)mark.replaceChildren(image);
        }else mark.textContent=t.short;
        b.setAttribute('aria-pressed',String(id===focus));
        b.querySelector('strong').textContent=t.name;
        b.querySelector('small').textContent=pattern(t);
        b.querySelector('.cl-side').textContent=side<0?'':side?'客':'主';
        b.dataset.side=side;
      }
      selects.forEach((s,i)=>{
        for(const option of s.options)option.textContent=team(option.value).name;
        s.value=pair[i];s.style.setProperty('--main',team(pair[i]).primary);
      });
      const t=team(focus),custom=saved.has(focus)&&!originals.has(focus);
      const crest=$('club-crest');
      crest.hidden=!t.crest;
      if(crest.hidden)crest.removeAttribute('src');else crest.src=preview(t.crest);
      const coach=$('club-coach');
      coach.hidden=!(t.coach.photo.startsWith('data:image/')||window.SiteFiles?.isPath(t.coach.photo));
      if(coach.hidden)coach.removeAttribute('src');else coach.src=preview(t.coach.photo);
      $('club-name').textContent=t.name;
      const country=window.LineupFlags.name(t.coach.flag);
      $('club-info').textContent='主教练  '+full(t.coach)+(country?'（'+country+'）':'')+'   ·   '+pattern(t);
      $('clubs-details').style.setProperty('--main',t.primary);
      $('club-home').disabled=focus===pair[0];$('club-away').disabled=focus===pair[1];
      $('club-saved').hidden=!saved.has(focus);
      $('club-saved').setAttribute('aria-pressed',String(custom));
      $('club-default').setAttribute('aria-pressed',String(!custom));
      const roster=$('club-roster');roster.replaceChildren();
      for(const [label,list] of [['首发',t.rows.flatMap(r=>r.players)],['替补',t.bench]]){
        const section=node('section','cl-squad'),title=node('h3','',label);
        title.append(node('small','',list.length));section.append(title);
        list.forEach((p,i)=>{
          const item=node('div','cl-person');
          item.append(node('b','',p.number));
          if(p.photo?.startsWith('data:image/')||window.SiteFiles?.isPath(p.photo)){
            const img=node('img','cl-face');img.alt='';img.decoding='async';img.src=preview(p.photo);item.append(img);
          }
          item.append(node('span','',full(p)));
          if(p.flag&&p.flag!=='CN'&&window.LineupFlags.name(p.flag)){
            const flag=node('span','cl-country');
            flag.title=window.LineupFlags.name(p.flag);
            flag.setAttribute('role','img');flag.setAttribute('aria-label',flag.title);
            flag.innerHTML=window.LineupFlags.svg(p.flag);
            item.append(flag);
          }
          if(label==='首发'?i===0:p.gk)item.append(node('small','','门将'));
          if(label==='首发'&&p.captain)item.append(node('small','','C'));
          section.append(item);
        });
        roster.append(section);
      }
      const game=data.games.find(g=>[g.home,g.away].includes(focus));
      $('club-sources').replaceChildren(node('span','',game.kickoff+' · 对阵 '+ids.get(focus===game.home?game.away:game.home).name),
        link('名单',game.lineupSource),link('阵型',game.shapeSource),link('教练',ids.get(focus).coachSource||data.coachSource));
    }
    function finish(previous=false){
      if(saving||pair[0]===pair[1])return;
      const teams=previous?library.previous:pair.map(team);
      saving=true;page.inert=true;
      onApply({...project,teams},project.teams).catch(error=>{
        $('clubs-status').textContent=error.message;saving=false;page.inert=false;
      });
    }
    const transfer=window.mountClubTransfer({
      data,base,library,onSaveTeams,getFocus:()=>focus,getCurrent:()=>project?.teams,
      afterImport(changed,preferred,fixture){
        if(page.hidden)return;
        for(const id of changed){
          originals.delete(id);
          if(library.teams[id])saved.set(id,library.teams[id]);else saved.delete(id);
        }
        if(fixture)pair=[...changed];
        if(preferred)focus=preferred;
        render();
        if(matchMedia('(max-width:920px)').matches)$('clubs-details').scrollIntoView({block:'start'});
        $('clubs-status').textContent=fixture?'已按文件选好主客队，点击「载入演播台」查看阵容和照片。':'已更新球队库。选好主客队后，点击「载入演播台」更新画面。';
      }
    });
    $('clubs-switch').onclick=()=>{pair.reverse();render();};
    $('club-home').onclick=()=>select(0,focus);
    $('club-away').onclick=()=>select(1,focus);
    $('club-saved').onclick=()=>{originals.delete(focus);render();};
    $('club-default').onclick=()=>{originals.add(focus);render();};
    $('clubs-previous').onclick=()=>finish(true);
    $('clubs-back').onclick=onCancel;apply.onclick=()=>finish();
    document.addEventListener('keydown',e=>{
      if(!page.hidden&&!saving&&!dialog.open&&!$('clubs-review').open&&e.key==='Escape'&&e.target.tagName!=='SELECT')onCancel();
    });
    return {
      open(snapshot,side,dirty){
        project=snapshot;saving=false;originals=new Set();saved=new Map();
        for(const [id,t] of Object.entries(library.teams)){
          if(ids.has(id)&&t?.cslId===id){
            try{window.validateLineup({...project,teams:[t,t]});saved.set(id,t);}catch{}
          }
        }
        const active=project.teams.map(t=>t.cslId);
        if(dirty)project.teams.forEach(t=>{if(ids.has(t.cslId)&&!saved.has(t.cslId))saved.set(t.cslId,t);});
        pair=active.every(id=>ids.has(id))&&active[0]!==active[1]?active:[data.games[0].home,data.games[0].away];
        focus=pair[side]||pair[0];
        $('clubs-previous').hidden=!library.previous;
        $('clubs-status').textContent=dirty?'载入将替换编辑区的两队名单。可在这里恢复上场对阵。':'';
        page.inert=false;page.hidden=false;render();$('clubs-title').focus({preventScroll:true});
      },
      close(){if(editor)dismiss();transfer.close();page.hidden=true;page.inert=false;project=saved=null;}
    };
  };
})();
