(() => {
  'use strict';
  const stageWidth = 1280, stageHeight = 720;
  const svgNS = 'http://www.w3.org/2000/svg';
  const serializer = new XMLSerializer();

  function surface(w, h) {
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    return canvas;
  }

  function stageStyles() {
    return Array.from(document.styleSheets).flatMap(sheet => {
      try {
        return Array.from(sheet.cssRules)
          .filter(rule => rule.selectorText?.includes('.lu-'))
          .map(rule => rule.cssText);
      } catch { return []; }
    }).join('\n');
  }

  // Keep inherited team variables, fonts and the original CSS selectors. The
  // shallow ancestor shells contribute no geometry to the isolated sprite.
  async function rasterize(item, css, stage, scale, signal) {
    const node = item.node;
    const w = node.offsetWidth, h = node.offsetHeight;
    if (!w || !h) return null;
    const pad = item.badge ? 8 : 0;
    const logicalWidth = w + 2*pad, logicalHeight = h + 2*pad;
    const bitmap = surface(Math.ceil(logicalWidth*scale), Math.ceil(logicalHeight*scale));
    const svg = document.createElementNS(svgNS,'svg');
    svg.setAttribute('width', bitmap.width);
    svg.setAttribute('height', bitmap.height);
    svg.setAttribute('viewBox', '0 0 '+logicalWidth+' '+logicalHeight);
    svg.setAttribute('preserveAspectRatio', 'none');
    const style = document.createElementNS(svgNS,'style');
    style.textContent = css;
    const foreign = document.createElementNS(svgNS,'foreignObject');
    foreign.setAttribute('width',logicalWidth);
    foreign.setAttribute('height',logicalHeight);
    svg.append(style,foreign);

    let child = node.cloneNode(true);
    Object.assign(child.style,{
      position:'absolute', margin:'0', left:pad+'px', top:pad+'px',
      right:'auto', bottom:'auto', width:w+'px', height:h+'px',
      opacity:'1', transform:'none', clipPath:'none'
    });
    if (item.outline) {
      child.querySelector('.lu-abbr')?.remove();
      child.firstElementChild.style.opacity = '1';
    }
    for (let original=node.parentElement; original; original=original.parentElement) {
      const shell = original.cloneNode(false);
      shell.removeAttribute('id');
      shell.style.cssText = '';
      for (const key of original.style) {
        if (key.startsWith('--') || key==='font-size') {
          shell.style.setProperty(key,original.style.getPropertyValue(key));
        }
      }
      shell.style.display = 'contents';
      // Divider styling distinguishes the first and only player in a group.
      if (original.classList.contains('lu-columns')) {
        const column = node.closest('.lu-column');
        if (column?.previousElementSibling) shell.append(document.createElement('i'));
        shell.append(child);
        if (column?.nextElementSibling) shell.append(document.createElement('i'));
      } else shell.append(child);
      child=shell;
      if (original===stage) break;
    }
    foreign.append(child);
    // Browsers do not load external resources inside a serialized SVG.
    if(window.SiteFiles)await window.SiteFiles.embedSprite(svg);
    const image = new Image();
    // Data URLs keep the self-contained XHTML/SVG image origin-clean for encoding.
    image.src = 'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(serializer.serializeToString(svg));
    await image.decode();
    signal?.throwIfAborted();
    bitmap.getContext('2d').drawImage(image,0,0);
    return {bitmap,w,h,pad};
  }

  function bindLayer(scene, index, bg, world, sheet, badge) {
    const item = (key,node,options={}) => ({key:index+'/'+key,node,alpha:[node],...options});
    const independent = [];
    const onPaper = [];
    if (scene.type==='intro') {
      independent.push(item('coach',world.querySelector('.lu-coach')));
      const clip=sheet.querySelector('.lu-intro-type');
      const stack=clip.querySelector('.lu-outline-stack');
      for (const [i,row] of Array.from(stack.children).entries()) {
        const outline=row.firstElementChild;
        const solid=row.querySelector('.lu-abbr');
        onPaper.push(item('line'+i,row,{outline:true,clip,alpha:[stack,row,outline]}));
        if (solid) onPaper.push(item('fill'+i,solid,{clip,alpha:[stack,row,solid]}));
      }
      onPaper.push(item('name',clip.querySelector('.lu-team-name'),{clip}));
    } else if (scene.type==='group') {
      Array.from(world.querySelectorAll('.lu-column')).forEach((column,i)=>{
        Array.from(column.children).forEach((node,j)=>{
          independent.push(item('player'+i+'-'+j,node,{clip:column}));
        });
      });
      onPaper.push(item('position',sheet.firstElementChild,{rotated:true,clip:sheet}));
    } else {
      independent.push(item('bench',world.querySelector('.lu-bench')));
      onPaper.push(item('formation',sheet,{alpha:[]}));
    }
    return {
      world,sheet,independent,onPaper,
      background:item('background',bg,{key:'background/'+scene.team+'/'+scene.type}),
      badge:badge ? item('badge',badge,{badge:true,key:'badge/'+scene.team}) : null
    };
  }

  window.createVideoPainter = async function({config,scenes,getAsset,signal,width=stageWidth,height=stageHeight}) {
    if (!Number.isSafeInteger(width) || !Number.isSafeInteger(height) || width<=0 || height<=0 ||
        width*stageHeight !== height*stageWidth) throw new Error('视频画布需要使用 16:9 的正整数尺寸。');
    const scale=width/stageWidth;
    const host=document.createElement('div');
    host.setAttribute('aria-hidden','true');
    host.style.cssText='position:fixed;left:-32000px;top:0;width:1280px;height:720px;pointer-events:none;overflow:hidden';
    document.body.append(host);
    const root=document.createElement('div');
    host.append(root);
    const stage=window.createLineupStage(root,getAsset);
    const canvas=surface(width,height), buffer=surface(width,height);
    const main=canvas.getContext('2d',{alpha:false}), scratch=buffer.getContext('2d');
    main.scale(scale,scale);
    scratch.scale(scale,scale);
    const css=stageStyles(), sprites=new Map();
    let current=-1, active=[], disposed=false;
    const opacity=node=>Number(node.style.opacity || getComputedStyle(node).opacity);
    function check() {
      signal?.throwIfAborted();
      if (disposed) throw new DOMException('已取消视频导出','AbortError');
    }
    function dispose() {
      if (disposed) return;
      disposed=true;
      host.remove();
      stage.reset();
      for (const sprite of sprites.values()) {
        if (sprite) sprite.bitmap.width=sprite.bitmap.height=0;
      }
      sprites.clear();
      buffer.width=buffer.height=0;
      canvas.width=canvas.height=0;
      active=[];
    }
    function layers(index) {
      const [backgrounds,worlds,paper,crests]=root.children;
      const ids=index ? [index-1,index] : [0];
      let badgeIndex=0;
      return ids.map((id,i)=>{
        const s=scenes[id];
        const badge=getAsset(config.teams[s.team].crest) ? crests.children[badgeIndex++] : null;
        return bindLayer(s,id,backgrounds.children[i],worlds.children[i],paper.children[i],badge);
      });
    }
    // Pre-render reusable artwork once. draw() only measures the live animation
    // and composites its cached sprites, including when the scene changes.
    try {
      for (let i=0;i<scenes.length;i++) {
        check();
        stage.render(config,scenes,i,scenes[i].duration);
        const layer=layers(i).at(-1);
        const items=[layer.background,...layer.independent,...layer.onPaper,layer.badge];
        for (const item of items) {
          if (!item || sprites.has(item.key)) continue;
          check();
          const sprite=await rasterize(item,css,root,scale,signal);
          sprites.set(item.key,sprite);
        }
      }
      check();
    } catch (error) {
      dispose();
      throw error;
    }

    function draw(time) {
      check();
      let index=scenes.findIndex(s=>time<s.start+s.duration);
      if (index<0) index=scenes.length-1;
      stage.render(config,scenes,index,Math.max(0,time-scenes[index].start));
      if (current!==index) {
        active=layers(index);
        current=index;
      }
      const origin=root.getBoundingClientRect();
      const box=node=>{
        const r=node.getBoundingClientRect();
        return {x:r.left-origin.left,y:r.top-origin.top,w:r.width,h:r.height};
      };
      function paint(ctx,item) {
        if (!item) return;
        const sprite=sprites.get(item.key);
        if (!sprite) return;
        const alpha=item.alpha.reduce((n,el)=>n*opacity(el),1);
        if (alpha<=0) return;
        const r=box(item.node);
        ctx.save();
        ctx.globalAlpha*=alpha;
      if (item.node.dataset.wipe!==undefined) {
        const x=Number(item.node.dataset.wipe);
        ctx.beginPath();ctx.moveTo(0,0);ctx.lineTo(x,0);ctx.lineTo(x+400,stageHeight);
        ctx.lineTo(0,stageHeight);ctx.closePath();ctx.clip();
      }
        if (item.clip) {
          const c=box(item.clip);
          ctx.beginPath();ctx.rect(c.x,c.y,c.w,c.h);ctx.clip();
        }
        if (item.rotated) {
          ctx.translate(r.x+r.w/2,r.y+r.h/2);
          ctx.rotate(-Math.PI/2);
          ctx.drawImage(sprite.bitmap,-r.h/2,-r.w/2,r.h,r.w);
        } else {
          const px=sprite.pad*r.w/sprite.w, py=sprite.pad*r.h/sprite.h;
          ctx.drawImage(sprite.bitmap,r.x-px,r.y-py,r.w+2*px,r.h+2*py);
        }
        ctx.restore();
      }
      function composite(group,items) {
        const alpha=opacity(group);
        if (!alpha) return;
        if (alpha>=1) {items.forEach(i=>paint(main,i));return;}
        scratch.clearRect(0,0,stageWidth,stageHeight);
        items.forEach(i=>paint(scratch,i));
        main.save();main.globalAlpha=alpha;main.drawImage(buffer,0,0,stageWidth,stageHeight);main.restore();
      }
      main.fillStyle='#111a23';
      main.fillRect(0,0,stageWidth,stageHeight);
      active.forEach(l=>paint(main,l.background));
      active.forEach(l=>composite(l.world,l.independent));
      const paper=root.querySelector('.lu-paper');
      const panel=box(paper);
      main.beginPath();
      main.roundRect(panel.x,panel.y,panel.w,panel.h,[50,0,0,50]);
      main.save();
      main.fillStyle=getComputedStyle(paper).backgroundColor;
      main.shadowColor='rgba(5,10,16,.05)';main.shadowBlur=16*scale;main.shadowOffsetX=-3*scale;
      main.fill();main.restore();
      main.save();main.clip();
      active.forEach(l=>composite(l.sheet,l.onPaper));
      main.restore();
      active.forEach(l=>paint(main,l.badge));
    }
    return {canvas,draw,dispose};
  };
})();
