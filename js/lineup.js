(() => {
  'use strict';
  const $=id=>document.getElementById(id);
  const name=p=>[p.first,p.last].filter(Boolean).join(' ');
  const label=p=>p.last || p.first;
  const roles={Goalkeeper:'门将',Goalkeepers:'门将',Defenders:'后卫',Midfielders:'中场',Forwards:'前锋'};
  const formations=[
    ['四后卫',['4-3-3','4-2-3-1','4-4-2','4-1-4-1','4-4-1-1','4-1-2-1-2','4-3-1-2','4-5-1','4-2-2-2','4-3-2-1']],
    ['三后卫',['3-4-3','3-5-2','3-4-2-1','3-4-1-2','3-1-4-2']],
    ['五后卫',['5-3-2','5-4-1','5-2-3']]
  ];
  const teamShape=team=>team.rows.slice(1).map(r=>r.players.length).join('-');
  const make=(tag,cls,text)=>{
    const node=document.createElement(tag);
    if(cls)node.className=cls;
    if(text!==undefined)node.textContent=text;
    return node;
  };
  const key=i=>i<11?'s'+i:'b'+(i-11);
  const grip='<svg viewBox="0 0 12 20" aria-hidden="true" fill="currentColor">'+
    [4,10,16].flatMap(y=>[3,9].map(x=>'<circle cx="'+x+'" cy="'+y+'" r="1.45"/>')).join('')+'</svg>';
  window.createLineupPage=function({getAsset,onCancel,onApply}){
    const page=$('lineup-page'),pitch=$('lineup-pitch'),bench=$('lineup-bench'),tabs=$('lineup-teams');
    const undo=$('lineup-undo'),apply=$('lineup-apply'),cancel=$('lineup-cancel');
    const status=$('lineup-result'),hint=$('lineup-hint'),title=$('lineup-title');
    const formation=$('lineup-formation'),diagram=$('lineup-shape');
    let project,side,original,order,shapes,edits,initialDraft,selected=-1,saving=false,drag=null,scrollFrame=0;
    const player=(i,t=side)=>order[t][i];
    const changedOrder=t=>order[t].some((p,i)=>p!==original[t][i]);
    const changedShape=t=>shapes[t]!==teamShape(project.teams[t]);
    const groupRows=(t,players)=>window.groupLineupRows(project.teams[t].rows,shapes[t].split('-').map(Number),players);
    function photo(p,index,t) {
      if(p.photo)return p.photo;
      if(index===0||p.gk)return 'keeper';
      return (t?'away':'home')+(p.number%2?'-player':'-player2');
    }
    function portrait(p,i) {
      const image=make('img','lp-photo');
      image.alt='';image.draggable=false;image.src=getAsset(window.cslKit?.(p,project.teams[side])||photo(p,i,side));
      image.style.transform='translate(-50%,'+p.y+'%) scale('+p.zoom+')';
      return image;
    }
    function iconFlag(code) {
      const flag=make('span','lp-flag');
      const svg=window.LineupFlags.svg(code);
      if(svg)flag.innerHTML=svg;
      else flag.textContent=code;
      flag.title=window.LineupFlags.name(code)||code;
      return flag;
    }
    function reserveAvatar(p,i) {
      const avatar=make('span','lp-avatar'),crop=make('span','lp-avatar-crop');
      crop.append(portrait(p,i));
      avatar.append(crop,make('b','lp-reserve-no',p.number));
      return avatar;
    }
    function stats() {
      const dirty=order.map((_,t)=>changedShape(t)||changedOrder(t));
      const changed=dirty.map((d,i)=>d?(i?'客队':'主队'):'').filter(Boolean);
      const chosen=selected<0?null:player(selected);
      hint.textContent=chosen?'已选中 '+chosen.number+' 号 '+label(chosen)+'，请选择另一人':'拖动球员互换位置，或依次点选两人';
      hint.classList.toggle('is-picked',!!chosen);
      tabs.querySelectorAll('button').forEach((b,i)=>b.classList.toggle('has-edits',dirty[i]));
      undo.disabled=!edits.length||saving;
      apply.disabled=(!initialDraft&&!changed.length)||saving;
      const reserveCaptain=order[side].slice(11).some(p=>p.captain) && !order[side].slice(0,11).some(p=>p.captain);
      status.textContent=changed.length ? changed.join('、')+'已调整，待应用'+(reserveCaptain?' · 队长已换下，可在首发阵容中重新指定':'') :
        initialDraft?'含编辑区未应用的修改':'尚未调整';
    }
    function paintSlot(button,i) {
      const p=player(i),starter=i<11;
      button.replaceChildren();
      button.dataset.number=String(p.number);
      button.classList.toggle('lp-touched',original[side][i]!==p);
      button.setAttribute('aria-pressed',String(i===selected));
      const keeper=starter?i===0:p===original[side][0]||p.gk;
      const desc=(starter?'首发':'替补')+' · '+p.number+' 号 '+name(p)+(keeper?' · 门将':'')+(starter&&p.captain?' · 队长':'');
      button.title=desc;
      button.setAttribute('aria-label',desc);
      if(starter) {
        const figure=make('span','lp-figure');
        figure.append(portrait(p,i));
        const tag=make('span','lp-shirt-no',''+p.number);
        const foot=make('span','lp-player-name');
        if(p.flag)foot.append(iconFlag(p.flag));
        foot.append(make('b',null,label(p)));
        const face=make('span','lp-card');
        face.append(figure,tag,foot);
        if(p.captain)face.append(make('span','lp-captain','C'));
        button.append(face);
      } else {
        const handle=make('span','lp-grip');handle.innerHTML=grip;
        const text=make('span','lp-person');
        if(p.first&&p.last)text.append(document.createTextNode(p.first+' '));
        text.append(make('b',null,label(p)));
        button.append(reserveAvatar(p,i),text);
        if(p.flag)button.append(iconFlag(p.flag));
        if(keeper)button.append(make('span','lp-gk','GK'));
        if(!p.photo)button.title+=' · 使用通用人像';
        button.append(handle);
      }
    }
    function slot(i){
      const b=make('button',i<11?'lp-starter':'lp-reserve');
      b.type='button';b.dataset.slot=key(i);b.dataset.index=i;
      paintSlot(b,i);return b;
    }
    const buttonFor=i=>page.querySelector('[data-slot="'+key(i)+'"]');
    function loadFormations(team) {
      const initial=teamShape(team);
      formation.replaceChildren();
      function addGroup(label,values) {
        const group=make('optgroup');group.label=label;
        values.forEach(value=>group.append(new Option(value,value)));
        formation.append(group);
      }
      if(!formations.some(([,values])=>values.includes(initial)))addGroup('自定义阵型',[initial]);
      formations.forEach(([label,values])=>addGroup(label,values));
    }
    function drawDiagram(rows) {
      diagram.replaceChildren();
      rows.forEach((row,r)=>{
        const count=row.players.length,spacing=Math.min(7,20/Math.max(count-1,1));
        row.players.forEach((_,i)=>{
          const dot=document.createElementNS('http://www.w3.org/2000/svg','circle');
          dot.setAttribute('cx',12+(i-(count-1)/2)*spacing);
          dot.setAttribute('cy',2+20*r/(rows.length-1));
          dot.setAttribute('r',rows.length>5?1.25:1.65);
          diagram.append(dot);
        });
      });
    }
    function drawPitch(reflow=false) {
      const rows=groupRows(side,order[side]);
      const buttons=reflow?[...pitch.querySelectorAll('.lp-starter')]:[];
      const moving=reflow&&!matchMedia('(prefers-reduced-motion: reduce)').matches;
      const cards=moving?buttons.map(b=>b.querySelector('.lp-card')):[];
      const before=cards.map(card=>card.getBoundingClientRect());
      cards.forEach(card=>card.getAnimations().forEach(animation=>animation.cancel()));
      formation.value=shapes[side];
      formation.classList.toggle('lp-wide',shapes[side].length>9);
      drawDiagram(rows);
      page.style.setProperty('--rows',rows.length);
      const lines=document.createDocumentFragment();
      let n=0;
      rows.forEach(row=>{
        const line=make('div','lp-row');
        line.setAttribute('role','group');line.setAttribute('aria-label',row.label);
        line.dataset.role=Object.hasOwn(roles,row.label)?roles[row.label]:row.label;
        line.style.setProperty('--players',row.players.length);
        row.players.forEach(()=>{line.append(buttons[n]||slot(n));n++;});
        lines.append(line);
      });
      pitch.replaceChildren(lines);
      // Animate the faces, leaving all new drop targets immediately available.
      const after=cards.map(card=>card.getBoundingClientRect());
      cards.forEach((card,i)=>{
        const from=before[i],to=after[i];
        if(!to.height)return;
        const dx=from.x-to.x+(from.width-to.width)/2,dy=from.y-to.y+(from.height-to.height)/2;
        card.animate([{transform:'translate('+dx+'px,'+dy+'px) scale('+(from.height/to.height)+')'},
          {transform:'none'}],{duration:340,easing:'cubic-bezier(.22,.8,.28,1)'});
      });
    }
    function changeFormation(next,reverse=false) {
      if(!next||next===shapes[side]||saving)return;
      stopDrag();
      if(!reverse)edits.push({side,shape:shapes[side]});
      shapes[side]=next;
      choose(-1);
      drawPitch(true);
    }
    function show(t) {
      stopDrag();side=t;selected=-1;
      const team=project.teams[t];
      page.style.setProperty('--lp-color',team.primary);
      tabs.querySelectorAll('button').forEach((b,i)=>b.setAttribute('aria-pressed',String(i===side)));
      $('lineup-crest').src=getAsset(window.cslBadge?.(team)||team.crest);
      $('lineup-name').textContent=team.name;
      $('lineup-count').textContent=team.bench.length+' 人';
      loadFormations(team);
      drawPitch();
      bench.replaceChildren();bench.scrollTop=0;
      team.bench.forEach((p,i)=>bench.append(slot(i+11)));
      if(!team.bench.length)bench.append(make('p','lp-empty','暂无替补，可在阵容编辑中添加。'));
      stats();
    }
    function choose(index) {
      selected=index;
      page.querySelectorAll('[data-slot]').forEach(b=>b.setAttribute('aria-pressed',String(+b.dataset.index===index)));
      stats();
    }
    function swap(a,b,reverse=false) {
      if(a===b||saving)return;
      const list=order[side],first=buttonFor(a),second=buttonFor(b);
      const A=first.getBoundingClientRect(),B=second.getBoundingClientRect();
      if(!reverse)edits.push({side,a,b});
      [list[a],list[b]]=[list[b],list[a]];
      choose(-1);
      paintSlot(first,a);paintSlot(second,b);
      if(!matchMedia('(prefers-reduced-motion: reduce)').matches){
        const travel=a<11&&b<11&&Math.abs(A.y-B.y)<innerHeight*.72;
        for(const [node,dx,dy] of [[first,B.x-A.x,B.y-A.y],[second,A.x-B.x,A.y-B.y]]) {
          // Keep drop targets fixed while the portraits cross the pitch.
          const content=node.querySelector('.lp-card')||node;
          content.animate(travel?[{transform:'translate('+dx+'px,'+dy+'px)'},{transform:'translate(0,0)'}]:
            [{opacity:.45,transform:'scale(.93)'},{opacity:1,transform:'scale(1)'}],
            {duration:230,easing:'cubic-bezier(.22,.8,.28,1)'});
        }
      }
    }
    function activate(i) {
      if(selected<0 || selected===i)choose(selected===i?-1:i);
      else swap(selected,i);
    }
    function revert() {
      if(saving||!edits.length)return;
      stopDrag();
      const step=edits.pop();
      if(side!==step.side)show(step.side);
      if(step.shape)changeFormation(step.shape,true);
      else swap(step.a,step.b,true);
    }
    function commitTeam(team,t){
      // Resolve once at apply time, preserving the row labels and every uploaded portrait.
      const players=order[t],starters=players.slice(0,11);
      if(!changedOrder(t))return changedShape(t)?{...team,rows:groupRows(t,starters)}:team;
      const captain=starters.find(p=>p.captain&&original[t].indexOf(p)<11) || starters.find(p=>p.captain);
      const rows=groupRows(t,starters.map((p,i)=>({...p,photo:photo(p,i,t),captain:p===captain})));
      const bench=players.slice(11).map(p=>({...p,gk:p===original[t][0]||!!p.gk}));
      return {...team,rows,bench};
    }
    async function save() {
      if(saving||apply.disabled)return;
      stopDrag();
      saving=true;page.inert=true;apply.disabled=true;
      try{
        const next={...project,teams:project.teams.map(commitTeam)};
        window.validateLineup(next);
        await onApply(next,side);
      }catch(error){
        saving=false;page.inert=false;stats();status.textContent=error.message;
      }
    }
    function targetAt(x,y){
      const b=document.elementFromPoint(x,y)?.closest('[data-slot]');
      return b && page.contains(b)&&b!==drag.source ? b : null;
    }
    function placeDrag(){
      const {x,y,ghost}=drag;
      ghost.style.transform='translate3d('+x+'px,'+y+'px,0) translate(-50%,-64%)';
      const target=targetAt(x,y);
      if(drag.target!==target){
        drag.target?.classList.remove('lp-target');
        target?.classList.add('lp-target');
        drag.target=target;
      }
    }
    function autoScroll(){
      if(!drag?.ghost)return;
      const {x,y}=drag,b=bench.getBoundingClientRect();
      const velocity=(v,lo,hi)=>v<lo+32?-11:v>hi-32?11:0;
      if(x>b.left&&x<b.right&&y>b.top&&y<b.bottom)bench.scrollTop+=velocity(y,b.top,b.bottom);
      const delta=velocity(y,page.querySelector('.lp-bar').getBoundingClientRect().bottom,innerHeight);
      if(delta)window.scrollBy(0,delta);
      placeDrag();
      scrollFrame=requestAnimationFrame(autoScroll);
    }
    function stopDrag() {
      if(!drag)return;
      const {ghost,target,source,id}=drag;
      drag=null;
      cancelAnimationFrame(scrollFrame);
      source.classList.remove('lp-dragged');target?.classList.remove('lp-target');
      if(source.hasPointerCapture(id))source.releasePointerCapture(id);
      ghost?.remove();page.classList.remove('is-dragging');
    }
    page.addEventListener('pointerdown',e=>{
      const source=e.target.closest('[data-slot]');
      if(!source||!e.isPrimary||e.button!==0||saving)return;
      stopDrag();source.setPointerCapture(e.pointerId);
      drag={source,id:e.pointerId,x:e.clientX,y:e.clientY,from:+source.dataset.index};
    });
    page.addEventListener('pointermove',e=>{
      if(!drag||drag.id!==e.pointerId)return;
      if(!drag.ghost){
        if(Math.hypot(e.clientX-drag.x,e.clientY-drag.y)<6)return;
        choose(-1);
        const ghost=make('div','lp-ghost'),p=player(drag.from);
        ghost.append(portrait(p,drag.from),make('b',null,p.number+' · '+label(p)));
        ghost.setAttribute('aria-hidden','true');page.append(ghost);drag.ghost=ghost;
        page.classList.add('is-dragging');drag.source.classList.add('lp-dragged');
        scrollFrame=requestAnimationFrame(autoScroll);
      }
      drag.x=e.clientX;drag.y=e.clientY;placeDrag();
    });
    page.addEventListener('pointerup',e=>{
      if(!drag||drag.id!==e.pointerId)return;
      const {from,ghost}=drag;
      const target=targetAt(e.clientX,e.clientY);
      stopDrag();
      if(ghost){if(target)swap(from,+target.dataset.index);}
      else activate(from);
    });
    for(const type of ['pointercancel','lostpointercapture'])page.addEventListener(type,e=>{
      if(drag?.id===e.pointerId)stopDrag();
    });
    window.addEventListener('blur',stopDrag);
    page.addEventListener('click',e=>{
      const slot=e.target.closest('[data-slot]');
      if(slot&&e.detail===0)activate(+slot.dataset.index);
      if(!slot&&e.target.closest('.lp-field'))choose(-1);
    });
    document.addEventListener('keydown',e=>{
      if(page.hidden||saving)return;
      if(e.key==='Escape'){
        if(drag)stopDrag();else if(selected>=0)choose(-1);else onCancel();
      }
      if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='z'){e.preventDefault();revert();}
    });
    formation.onchange=()=>changeFormation(formation.value);
    undo.onclick=revert;cancel.onclick=onCancel;apply.onclick=save;
    return {
      open(snapshot,t,dirty) {
        project=snapshot;initialDraft=dirty;saving=false;edits=[];
        shapes=project.teams.map(teamShape);
        original=project.teams.map(team=>[...team.rows.flatMap(r=>r.players),...team.bench]);
        order=original.map(list=>list.slice());
        tabs.replaceChildren();
        project.teams.forEach((team,i)=>{
          const b=make('button','lp-team');b.type='button';b.dataset.lineupTeam=i;
          const img=make('img');img.alt='';img.src=getAsset(window.cslBadge?.(team)||team.crest);
          b.append(img,make('span',null,i?'客队':'主队'),make('b',null,team.short));
          b.title=team.name;
          b.onclick=()=>{if(i!==side)show(i);};tabs.append(b);
        });
        page.hidden=false;page.inert=false;show(t);
        title.focus({preventScroll:true});
      },
      close(){
        stopDrag();page.hidden=true;page.inert=false;
        pitch.replaceChildren();bench.replaceChildren();tabs.replaceChildren();
        project=original=order=shapes=edits=null;
      }
    };
  };
})();
