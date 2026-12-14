(() => {
  'use strict';
  const W = 1280, H = 720;
  const introRowPitch = 124;
  const layouts = {
    intro: {edge:384, badgeY:360, badgeScale:1},
    group: {edge:1152, badgeY:83, badgeScale:.79},
    board: {edge:448, badgeY:360, badgeScale:1}
  };
  const clamp = x => Math.max(0,Math.min(1,x));
  const tween = (a,b,p) => a + (b-a)*p;
  const ramp = (x,a,b) => {
    const u = clamp((x-a)/Math.max(.0001,b-a));
    return u*u*(3-2*u);
  };
  function el(tag, cls, parent, text) {
    const item = document.createElement(tag);
    if (cls) item.className = cls;
    if (text !== undefined) item.textContent = text;
    if (parent) parent.append(item);
    return item;
  }
  const meter = document.createElement('canvas').getContext('2d');
  const font = '"Arial","Microsoft YaHei",sans-serif';
  function fitText(item,text,width,size,weight=800) {
    meter.font = weight+' '+size+'px '+font;
    const measured = meter.measureText(text || '').width;
    item.style.fontSize = Math.max(9, Math.min(size, size*width/Math.max(measured,1)))+'px';
  }
  function luminance(hex) {
    const rgb=[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255);
    const lum=rgb.map(v=>v<=.04045 ? v/12.92 : ((v+.055)/1.055)**2.4);
    return .2126*lum[0]+.7152*lum[1]+.0722*lum[2];
  }
  function teamColors(node,team,visual) {
    node.style.setProperty('--lu-team',team.primary);
    node.style.setProperty('--lu-deep',team.deep);
    node.style.setProperty('--lu-ink',team.ink);
    node.style.setProperty('--lu-gradient-angle',(team.gradientAngle ?? 180)+'deg');
    node.style.setProperty('--lu-texture',visual.texture/100);
    node.style.setProperty('--lu-flag-width',visual.flagWidth+'px');
    node.style.setProperty('--lu-flag-height',Math.round(visual.flagWidth*2/3)+'px');
    const light = luminance(team.deep)>.37;
    node.style.setProperty('--lu-on-dark',light ? '#111b22' : '#fffefb');
    node.style.setProperty('--lu-label-shade',light ? 'color-mix(in srgb, var(--lu-deep), white 26%)' : 'color-mix(in srgb, var(--lu-deep), #080a12 33%)');
  }
  function flag(parent,code) {
    if (!code) return;
    const node = el('span','lu-flag',parent);
    const country = window.LineupFlags.name(code) || code;
    node.dataset.country = code;
    node.setAttribute('role','img');
    node.setAttribute('aria-label',country);
    node.title = country;
    const graphic = window.LineupFlags.svg(code);
    if (graphic) node.innerHTML = graphic;
    else { node.textContent = code; node.classList.add('lu-flag-code'); }
  }
  function image(parent,cls,src) {
    if (!src) return;
    const node = el('img',cls,parent);
    node.alt = '';
    node.draggable = false;
    node.src = src;
    return node;
  }
  function portrait(zone,person,asset,team) {
    const img = image(zone,'lu-portrait',asset(window.cslKit?.(person,team) || person.photo));
    if (img) img.style.transform = 'translate(-50%,'+(Number(person.y)||0)+'%) scale('+(Number(person.zoom)||1)+')';
  }
  function identity(parent,p,labels,maxWidth,base,footParent=parent) {
    const first = el('div','lu-first',parent,p.first);
    fitText(first,p.first,maxWidth,Math.min(21,base*.63),500);
    const last = el('div','lu-last',parent,p.last);
    fitText(last,p.last,maxWidth,base);
    const foot = el('div','lu-identity-foot',footParent);
    flag(foot,p.flag);
    if (p.captain) {
      const captain = el('span','lu-captain',foot,labels.captain || 'C');
      const free = maxWidth - (p.flag ? sFlagWidth(parent) + 11 : 0);
      fitText(captain,captain.textContent,Math.max(20,free-16),18);
      captain.style.maxWidth=Math.max(24,free)+'px';
    }
    if (!p.flag && !p.captain) parent.classList.add('lu-no-foot');
    return foot;
  }
  function sFlagWidth(parent) {
    return parseFloat(parent.closest('.lu-world').style.getPropertyValue('--lu-flag-width'));
  }
  function intro(s,team,labels,asset,visual) {
    const coach = el('div','lu-coach',s.world);
    portrait(el('div','lu-portrait-zone',coach),team.coach,asset);
    el('div','lu-coach-shade',coach);
    const meta = el('div','lu-coach-meta',coach);
    if (labels.coach && visual.showCoach) el('div','lu-coach-tag',meta,labels.coach);
    identity(meta,team.coach,labels,284,41);
    const type = el('div','lu-intro-type',s.sheet);
    s.outlines = el('div','lu-outline-stack',type);
    s.fills = [];
    for (let i=-3; i<=3; i++) {
      const row = el('div','lu-outline-row',s.outlines);
      const outline = el('span',null,row,team.short);
      row.style.top = (H/2+i*introRowPitch)+'px';
      row.style.setProperty('--lu-stroke-strength',(68-Math.abs(i)*5)+'%');
      fitText(row,team.short,553,145,900);
      s.fills.push({row,outline,solid:el('span','lu-abbr',row,team.short)});
    }
    s.name = el('div','lu-team-name',type,team.name);
    fitText(s.name,team.name,676,114,900);
  }
  function players(s,team,scene,labels,asset,visual) {
    const row = team.rows[scene.row], count = row.players.length;
    const columns = el('div','lu-columns',s.world);
    const width=count===1 ? W : count>4 ? 1184 : 1216;
    columns.style.width=width+'px';
    s.shadow=visual.shadow/100;
    s.columns = row.players.map((p,i) => {
      const card = el('div','lu-column',columns);
      card.dataset.count = count;
      const last=i===count-1, trim=last ? width-layouts.group.edge : 0;
      const inset=i===0 ? 36 : count>4 ? 12 : 17;
      const safeWidth=width/count-inset-trim-10;
      card.style.setProperty('--lu-inset',inset+'px');
      card.style.setProperty('--lu-trim',trim+'px');
      const num = el('div','lu-number',card);
      el('span','',num,p.number);
      fitText(num,String(p.number),safeWidth,114,900);
      const zone = el('div','lu-portrait-zone',card);
      portrait(zone,p,asset,team);
      const shade = el('div','lu-person-shade',card);
      const divider = el('div','lu-divider',card);
      const meta = el('div','lu-player-meta',card);
      const foot=identity(meta,p,labels,safeWidth,32,card);
      return {divider,num,zone,shade,meta,foot};
    });
    s.position = el('div','lu-position-label',s.sheet,row.label);
    fitText(s.position,row.label,411,67);
  }
  function board(s,team,labels,asset,visual={}) {
    const ground=luminance(team.boardColor),ink=luminance(team.ink);
    const contrast=(Math.max(ground,ink)+.05)/(Math.min(ground,ink)+.05);
    const onPitch=ground<.18 ? '#ffffff' : '#081525';
    s.sheet.style.setProperty('--lu-pitch-line',ground<.18 ? '#ffffff' : ground<.48 ? '#0a1420' : '#304451');
    if(contrast<4.5) s.sheet.style.color=onPitch;
    if(Math.abs(ground-luminance(team.primary))<.1) s.sheet.style.setProperty('--lu-rim',onPitch+'66');
    const bench = el('div','lu-bench',s.world);
    const head = el('div','lu-bench-title',bench,labels.bench);
    fitText(head,labels.bench,324,40);
    const list = el('div','lu-bench-list',bench);
    // Keep even a 20-player list in one column so full names have the same width.
    const line = Math.min(34,Math.floor(548/Math.max(1,team.bench.length)));
    const base = Math.min(21,Math.floor(line*.68));
    const smallFlag = Math.round(Math.max(15,Math.min(22,(visual.flagWidth??52)*.38)));
    list.style.setProperty('--lu-bench-line',line+'px');
    list.style.setProperty('--lu-bench-font',base+'px');
    list.style.setProperty('--lu-bench-flag',smallFlag+'px');
    team.bench.forEach(p=>{
      const item = el('div','lu-bench-item',list);
      el('span','lu-bench-num',item,p.number);
      flag(item,p.flag);
      const full = el('span','lu-bench-name',item);
      full.textContent = p.first ? p.first+' ' : '';
      el('b','',full,p.last);
      full.title = full.textContent;
      fitText(full,full.textContent,284-(p.flag?smallFlag+10:0)-(p.gk?43:0),base,650);
      if (p.gk) el('span','lu-bench-gk',item,'(GK)');
    });

    // Only the pitch is projected. Player photos, numbers and text stay upright.
    const k = Math.max(0,Math.min(1,(visual.perspective??80)/100));
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns,'svg');
    svg.setAttribute('class','lu-pitch');
    svg.setAttribute('viewBox','0 0 832 720');
    svg.setAttribute('aria-hidden','true');
    s.sheet.append(svg);
    const cx=416, far=24+100*k, mid=360+75*k, near=696+280*k;
    const half = y=>380-18*k+(y-far)*k*.39;
    const path = document.createElementNS(ns,'path');
    function lineBox(start,end,fraction,r) {
      const a=half(start)*fraction,b=half(end)*fraction,dir=Math.sign(end-start);
      const inset=r*(b-a)/Math.abs(end-start);
      return 'M '+(cx-a)+' '+start+
        ' L '+(cx-b+inset)+' '+(end-dir*r)+' Q '+(cx-b)+' '+end+' '+(cx-b+r)+' '+end+
        ' H '+(cx+b-r)+' Q '+(cx+b)+' '+end+' '+(cx+b-inset)+' '+(end-dir*r)+
        ' L '+(cx+a)+' '+start;
    }
    const a=half(far),b=half(near),d=28*.39*k;
    path.setAttribute('d',[
      'M '+(cx-a+28)+' '+far+' H '+(cx+a-28),
      'Q '+(cx+a)+' '+far+' '+(cx+a+d)+' '+(far+28),
      'L '+(cx+b-d)+' '+(near-28)+' Q '+(cx+b)+' '+near+' '+(cx+b-28)+' '+near,
      'H '+(cx-b+28)+' Q '+(cx-b)+' '+near+' '+(cx-b+d)+' '+(near-28),
      'L '+(cx-a-d)+' '+(far+28)+' Q '+(cx-a)+' '+far+' '+(cx-a+28)+' '+far+' Z',
      lineBox(far,far+124-30*k,.54,12),lineBox(far,far+46-12*k,.24,5),
      lineBox(near,near-124-55*k,.54,12),lineBox(near,near-46-24*k,.24,5),
      'M '+(cx-half(mid))+' '+mid+' H '+(cx+half(mid))
    ].join(' '));
    const circle = document.createElementNS(ns,'ellipse');
    circle.setAttribute('cx',cx);
    circle.setAttribute('cy',mid);
    circle.setAttribute('rx',90+35*k);
    circle.setAttribute('ry',90-39*k);
    svg.append(path,circle);
    if (visual.showFormation) {
      el('div','lu-board-formation',s.sheet,team.rows.slice(1).map(row=>row.players.length).join('–'));
    }

    const cards = el('div','lu-board-cards',s.sheet);
    const depth = team.rows.length;
    const ch = Math.min(116,Math.floor(662/depth)-16);
    const badgeWidth = Math.round(Math.max(19,Math.min(34,(visual.flagWidth??52)*.56)));
    cards.style.setProperty('--lu-tile-foot',Math.round(ch*.25)+'px');
    cards.style.setProperty('--lu-tile-flag',Math.min(badgeWidth,Math.round(ch*.29))+'px');
    team.rows.forEach((row,r)=>{
      const count = row.players.length;
      const cw = Math.min(count===6?96:108,Math.round(ch*.64+34));
      const step = Math.min(count===3?168:150,(696-cw)/Math.max(1,count-1));
      const top = 43+(H-63-ch)*r/Math.max(1,depth-1);
      row.players.forEach((p,c)=>{
        const card = el('div','lu-board-card',cards);
        const x = cx+(c-(count-1)/2)*step-cw/2;
        card.style.cssText='width:'+cw+'px;height:'+ch+'px;left:'+x+'px;top:'+top+'px';
        const num = el('div','lu-board-number',card,p.number);
        if (p.number>=10) card.dataset.pair='';
        num.style.fontSize=Math.round(ch*(p.number>=10 ? .251 : .32))+'px';
        portrait(el('div','lu-card-portrait',card),p,asset,team);
        const name=el('div','lu-board-name',el('div','lu-card-foot',card),p.last||p.first);
        name.title=name.textContent;
        fitText(name,name.textContent,cw-9,Math.min(18,Math.floor(ch*.18)));
        flag(card,p.flag);
        if (p.captain) {
          const captain = el('div','lu-card-captain',card,'C');
          captain.title=labels.captain||'Captain';
        }
      });
    });
  }
  function createLineupStage(root,getAsset) {
    root.classList.add('lu-stage');
    root.setAttribute('role','img');
    const backgrounds = el('div','lu-bg-wrap',root);
    const worlds = el('div','lu-world-wrap',root);
    const paper = el('div','lu-paper',root);
    const crest = el('div','lu-crest',root);
    let key,prev,now,lastConfig,lastScenes;
    function layer(config,scene) {
      if (!scene) return null;
      const team = config.teams[scene.team], type = scene.type;
      const sheetClass = {intro:'lu-intro-sheet',group:'lu-position-sheet',board:'lu-board-sheet'}[type];
      const s = {type,bg:el('div','lu-bg',backgrounds),world:el('div','lu-world',worlds),sheet:el('div','lu-paper-layout '+sheetClass,paper)};
      const visual=config.visual || window.LINEUP_DEFAULTS.visual;
      [s.bg,s.world,s.sheet].forEach(node=>teamColors(node,team,visual));
      s.badge = image(crest,'lu-crest-image',getAsset(window.cslBadge?.(team)||team.crest));
      if (type==='intro') intro(s,team,config.labels,getAsset,visual);
      if (type==='group') players(s,team,scene,config.labels,getAsset,visual);
      if (type==='board') board(s,team,config.labels,getAsset,visual);
      return s;
    }
    function clearLayers() {
      [backgrounds,worlds,paper,crest].forEach(n => n.replaceChildren());
    }
    // The first pass reveals the outlines. A second, shorter pass lands on
    // the central row. All transforms depend on timeline time, never on history.
    function introText(s,part,exit=0) {
      const firstPass=part<.289;
      const track=firstPass ? (part-.118)/.0245 : (part-.289)/.031;
      const index=firstPass ? Math.min(6,Math.floor(track)) : track>=2.68 ? 3 : Math.floor(track);
      const handoff=ramp(part,.458,.602);
      s.fills.forEach(({row,outline,solid},i)=>{
        const visible=firstPass ? ramp(track,i-.25,i+.05) : 1;
        const active=index===i;
        const offset=active && i===3 && !firstPass ? -introRowPitch*(1-ramp(track,2.68,3.93)) : 0;
        row.style.opacity=visible;
        outline.style.opacity=active || (i===3 && !firstPass && index>=3) ? 0 : 1;
        solid.style.opacity=active ? 1-ramp(handoff,.68,.98) : 0;
        solid.style.transform='translate('+(handoff*769)+'px,'+offset+'px)';
      });
      s.outlines.style.opacity=1-.52*handoff;
      s.name.style.opacity=ramp(handoff,.04,.31);
      const drift=57*ramp(part,.578,1);
      s.name.style.transform='translate('+((handoff-1)*748+drift+exit*260)+'px,-50%)';
    }

    function columnReveal(s,seconds,fadeTime,stagger,available) {
      const count=s.columns.length;
      const gap=count>1 ? Math.min(stagger,Math.max(0,(available-fadeTime*1.27-.07)/(count-1))) : 0;
      const travel=count===1 ? 296 : Math.min(200,1216/count*.33);
      s.columns.forEach(({divider,num,zone,shade,meta,foot},i)=>{
        const beat=(seconds-(count-1-i)*gap)/fadeTime;
        const offset=travel*Math.pow(1-clamp(beat),2.4);
        // The folds arrive together, just before the staggered portraits.
        divider.style.opacity=s.shadow*ramp(seconds/fadeTime,-.32,.37);
        num.style.opacity=.185*ramp(beat,.12,.94);
        num.style.transform='translateX('+(offset*.72)+'px)';
        zone.style.opacity=ramp(beat,0,.83);
        zone.style.transform='translateX('+offset+'px)';
        shade.style.opacity=ramp(seconds/fadeTime,-.44,.44);
        for (const [node,delay] of [[meta,.18],[foot,.29]]) {
          const u=clamp((beat-delay)/.9);
          node.style.opacity=ramp(u,0,.91);
          node.style.transform='translateX('+(travel*.76*(1-u)**2.4)+'px)';
        }
      });
    }
    // A fast centre, a longer deceleration and a small final settle.
    function sweep(value,a,b) {
      const u=clamp((value-a)/(b-a));
      const q=ramp(u,0,.92);
      return q*(1.008-.008*ramp(u,.88,1));
    }
    function render(config,scenes,index,localTime) {
      const scene=scenes[index];
      if (!scene) return;
      const oldScene=scenes[index-1];
      if (key!==index || lastConfig!==config || lastScenes!==scenes) {
        clearLayers();
        prev=layer(config,oldScene);
        now=layer(config,scene);
        const team=config.teams[scene.team];
        const caption=scene.type==='intro' ? config.labels.coach : scene.type==='board' ? config.labels.bench : team.rows[scene.row].label;
        root.setAttribute('aria-label',team.name+' · '+caption);
        key=index; lastConfig=config; lastScenes=scenes;
      }
      const t=Math.max(0,localTime);
      const duration=Math.max(.02,Math.min(config.timing.transition,scene.duration*.65));
      const p=clamp(t/duration);
      const source=layouts[oldScene?.type || scene.type], dest=layouts[scene.type];
      const boardIn=scene.type==='board' && oldScene?.type==='group';
      const titleOut=scene.type==='group' && oldScene?.type==='intro';
      const rowChange=scene.type==='group' && oldScene?.type==='group';
      const sameRole=rowChange && now.position.textContent===prev.position.textContent;
      const teamChange=!!oldScene && oldScene.team!==scene.team;
      const pan=boardIn ? sweep(p,.37,.98) : titleOut ? sweep(p,.02,.75) : ramp(p,.03,.94);
      const crestMove=boardIn ? ramp(p,0,.345) : titleOut ? ramp(p,.68,.98) : ramp(p,.05,.95);
      let edge=tween(source.edge,dest.edge,pan);
      const crestY=tween(source.badgeY,dest.badgeY,crestMove);
      let scale=tween(source.badgeScale,dest.badgeScale,crestMove);
      const opening=Math.min(duration*.78,scene.duration*.20);
      const lead=clamp(t/opening);
      if (now.type==='intro') {
        // A single moving seam carries the crest. During a team change the
        // old badge is fully outside the frame before the new one arrives.
        const out=ramp(lead,0,.328);
        const enter=sweep(lead,.33,1);
        edge=teamChange && lead<.33 ? tween(source.edge,1360,out) :
          tween(1360,354,enter)+30*ramp(t/scene.duration,.185,1);
        scale*=teamChange && lead<.33 ? 1-.38*out : .72+.28*ramp(lead,.34,.94);
      }
      // The same panel serves three shots. Tint only its formation phase,
      // retaining the outgoing color until the seam has left the screen.
      let surface='';
      if(scene.type==='board') {
        const tint=config.teams[scene.team].boardColor;
        const blend=boardIn ? ramp(p,.31,.51) : 1;
        if(blend===1) surface=tint;
        else if(blend>0) surface='color-mix(in srgb, var(--lu-paper), '+tint+' '+(blend*100)+'%)';
      } else if(oldScene?.type==='board' && lead<.33) {
        surface=config.teams[oldScene.team].boardColor;
      }
      paper.style.backgroundColor=surface;
      paper.style.transform='translateX('+edge+'px)';
      crest.style.transform='translate('+edge+'px,'+crestY+'px) scale('+scale+')';
      if (prev) {
        const out=teamChange ? 1-ramp(lead,.02,.31) :
          boardIn ? 1-ramp(p,.31,.62) : rowChange ? 1-ramp(p,.015,.309) : 1-ramp(p,.08,.53);
        prev.bg.style.opacity=1;
        prev.world.style.opacity=out;
        prev.sheet.style.opacity=sameRole ? 0 : boardIn ? 1-ramp(p,.13,.37) : rowChange ? 1-ramp(p,.19,.407) : out;
        if (prev.type==='board') prev.sheet.style.transform='translateX('+(layouts.board.edge-edge)+'px)';
        if (prev.badge) prev.badge.style.opacity=teamChange ? 1-ramp(lead,.22,.32) : 0;
        if (prev.type==='intro') introText(prev,1,pan);
        if (prev.type==='group') {
          columnReveal(prev,2,1,0,2);
          prev.position.style.transform='translate(-50%,calc(-50% + '+(442*ramp(p,.01,.41))+'px)) rotate(-90deg)';
        }
      }
      if (teamChange) {
        // Reveal the new shirt color as an opaque angled band, without blending team palettes.
        const x=tween(-400,1280,ramp(lead,.09,.57));
        now.bg.dataset.wipe=x;
        now.bg.style.clipPath='polygon(0 0,'+x+'px 0,'+(x+400)+'px 100%,0 100%)';
      }
      if (now.badge) now.badge.style.opacity=teamChange ? ramp(lead,.33,.43) : 1;
      now.world.style.opacity=1;
      now.sheet.style.opacity=1;
      if (boardIn) {
        now.sheet.style.transform='translateX('+(dest.edge-edge)+'px)';
        now.sheet.style.opacity=ramp(p,.33,.45);
        now.world.style.opacity=ramp(p,.52,.97);
      }
      if (now.type==='intro') {
        const part=lead<1 ? lead*.19 : .19+.81*clamp((t-opening)/(scene.duration-opening));
        now.world.style.opacity=ramp(lead,teamChange ? .24 : 0,.63);
        now.world.style.transform='translateX('+(-82*(1-ramp(lead,teamChange ? .24 : 0,.78)))+'px)';
        now.sheet.style.opacity=ramp(lead,.46,.66);
        introText(now,part);
      }
      if (now.type==='group') {
        const delay=duration*(titleOut ? .28 : .177);
        const fadeTime=duration*(now.columns.length===1 ? .48 : .37);
        columnReveal(now,prev ? t-delay : scene.duration,fadeTime,config.timing.stagger,scene.duration-delay);
        const railArrival=sameRole || !prev ? 1 : ramp(p,titleOut ? .48 : .023,titleOut ? .95 : .504);
        now.position.style.transform='translate(-50%,calc(-50% - '+((1-railArrival)*442)+'px)) rotate(-90deg)';
        now.sheet.style.opacity=sameRole || !prev ? 1 : ramp(p,titleOut ? .49 : .043,titleOut ? .83 : .347);
      }
    }
    return {render,reset(){clearLayers(); key=undefined; prev=now=null; lastConfig=lastScenes=null;}};
  }
  window.createLineupStage=createLineupStage;
})();
