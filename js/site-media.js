(() => {
  'use strict';
  const $=id=>document.getElementById(id);
  const parse=id=>JSON.parse($(id).textContent);
  const artwork=parse('artwork'), published=parse('image-index');
  const imageBase=window.lineupImageBase||'';
  const backup=imageBase&&window.lineupImageFallback;
  const retryPaths=new Set();
  const legacyBase=/^https:\/\/(?:cdn\.jsdelivr\.net\/gh\/LKF9527\/CSL-images(?:@[\w.-]+)?|raw\.githubusercontent\.com\/LKF9527\/CSL-images\/[\w.-]+)\//;
  function relative(ref){
    if(typeof ref!=='string'||ref.length>=320)return '';
    const path=backup&&ref.startsWith(backup)?ref.slice(backup.length):
      imageBase&&ref.startsWith(imageBase)?ref.slice(imageBase.length):ref.replace(legacyBase,'');
    return /^images\/(?:[a-z0-9_-]+\/)*[a-z0-9_-]+\.(?:png|webp|jpe?g)$/i.test(path)?path:'';
  }
  const isPath=ref=>!!relative(ref);
  // Previews are derived views only. Keep roster fields, backups and the renderer full-size.
  const originals=new Map();
  for(const src of Object.values(published)){
    const path=relative(src);
    if(/^images\/[A-Z]{3}\//.test(path))originals.set('thumbs/'+path.slice(7).replace(/\.[^.]+$/,'.webp'),path);
  }
  const noPreview=new Set();
  function preview(src){
    const path=relative(src);
    if(!path||location.protocol==='file:')return src;
    const thumb='thumbs/'+path.slice(7).replace(/\.[^.]+$/,'.webp');
    return originals.get(thumb)===path&&!noPreview.has(thumb)?thumb:src;
  }
  document.addEventListener('error',event=>{
    const img=event.target;
    if(img.localName!=='img')return;
    const thumb=img.getAttribute('src'),path=originals.get(thumb);
    if(path){noPreview.add(thumb);img.src=resolve(path);}
  },true);
  function resolve(ref){
    const path=relative(ref);
    if(!path)return ref;
    return path.startsWith('images/uploads/')?path:(retryPaths.has(path)?backup:imageBase)+path;
  }
  // Warm the two opening shots first, then interleave starters with bounded concurrency.
  // Bench portraits are requested by the lineup/editor views when they are needed.
  const warm=new Map();
  let generation=0;
  function prioritize(teams){
    const token=++generation;
    const refs=teams.flatMap(t=>[t.crest,t.coach.photo]);
    const players=teams.map(t=>t.rows.flatMap(row=>row.players));
    for(let i=0;i<Math.max(...players.map(p=>p.length));i++){
      for(const squad of players)refs.push(squad[i]?.photo);
    }
    const wanted=new Map();
    refs.forEach((ref,i)=>{
      const path=relative(Object.hasOwn(artwork,ref)?artwork[ref]:ref);
      if(path&&!wanted.has(path))wanted.set(path,i<4?'high':'auto');
    });
    for(const [path,img] of warm){
      if(!wanted.has(path)){
        warm.delete(path);
        if(!img.complete)img.removeAttribute('src');
      }
    }
    const queue=[...wanted].filter(([path])=>!warm.has(path));
    function next(){
      if(token!==generation||!queue.length)return;
      const [path,priority]=queue.shift();
      const img=new Image();
      warm.set(path,img);
      img.decoding='async';img.fetchPriority=priority;
      img.onload=()=>{img.onload=img.onerror=null;next();};
      img.onerror=()=>{
        if(token===generation){
          const retry=retryURL(img.getAttribute('src')||'');
          if(retry){img.src=retry;return;}
        }
        if(warm.get(path)===img)warm.delete(path);
        img.onload();
      };
      img.src=resolve(path);
    }
    for(let i=0;i<4;i++)next();
  }
  // A CDN can retain a 404 after a new portrait has been published.
  function retryURL(url){
    if(!backup||!url.startsWith(imageBase)||url.startsWith(backup))return '';
    const path=relative(url);
    if(!path||path.startsWith('images/uploads/'))return '';
    retryPaths.add(path);
    return backup+path;
  }
  if(backup)document.addEventListener('error',event=>{
    const el=event.target;
    if(el.localName!=='img'&&el.localName!=='image')return;
    const key=el.localName==='img'?'src':'href';
    const next=retryURL(el.getAttribute(key)||'');
    if(next)el.setAttribute(key,next);
  },true);
  const dataImage=ref=>typeof ref==='string'&&ref.startsWith('data:image/');
  const imageBytes=url=>Uint8Array.from(atob(url.slice(url.indexOf(',')+1)),c=>c.charCodeAt(0));
  const paths=new Map();
  async function fetchLocal(url){
    const resp=await fetch(url,{mode:'same-origin',redirect:'error'});
    if(!resp.ok)throw Error('读取失败 '+url);
    return resp;
  }
  function readFile(blob){
    return new Promise((resolve,reject)=>{
      const reader=new FileReader();
      reader.onerror=()=>reject(Error('读取图片失败'));
      reader.onload=()=>resolve(reader.result);
      reader.readAsDataURL(blob);
    });
  }
  function asData(path){
    path=relative(path);
    if(!path)return Promise.reject(Error('无效的图片路径'));
    async function load(url){
      const resp=url===path?await fetchLocal(path):await fetch(url,{mode:'cors',credentials:'omit'});
      if(!resp.ok)throw Error('图片读取失败 '+resp.status+' '+url);
      const mime=path.toLowerCase().endsWith('.png')?'png':path.toLowerCase().endsWith('.webp')?'webp':'jpeg';
      const blob=await resp.blob();
      if(blob.size>12500000)throw Error('单张图片过大 '+path);
      const data=await readFile(blob.slice(0,blob.size,'image/'+mime));
      const img=new Image();img.src=data;
      await img.decode();
      return data;
    }
    if(!paths.has(path)){
      const url=resolve(path);
      paths.set(path,load(url).catch(e=>{
        const next=retryURL(url);
        if(!next)throw e;
        return load(next);
      }).catch(e=>{paths.delete(path);throw e;}));
    }
    return paths.get(path);
  }
  async function eachLimit(items,fn){
    let index=0;
    await Promise.all(Array.from({length:Math.min(8,items.length)},async()=>{
      while(index<items.length)await fn(items[index++]);
    }));
  }
  // Only visit the defined image fields. User-provided text never becomes a URL.
  function fields(teams){
    const result=[];
    for(const t of teams){
      result.push([t,'crest'],[t.coach,'photo']);
      for(const row of t.rows)for(const p of row.players)result.push([p,'photo']);
      for(const p of t.bench)result.push([p,'photo']);
    }
    return result;
  }
  function normalize(teams){
    for(const [p,k] of fields(teams))p[k]=relative(p[k])||p[k];
  }
  let db;
  async function store(op,key,value){
    db??=new Promise((resolve,reject)=>{
      const req=indexedDB.open('lineup-light-assets-v1',1);
      req.onupgradeneeded=()=>req.result.createObjectStore('files');
      req.onsuccess=()=>resolve(req.result);
      req.onerror=()=>reject(req.error);
    });
    const database=await db;
    return new Promise((resolve,reject)=>{
      const tx=database.transaction('files',op==='get'?'readonly':'readwrite');
      const records=tx.objectStore('files');
      const request=op==='get'?records.get(key):records.put(value,key);
      tx.oncomplete=()=>resolve(request.result);
      tx.onabort=()=>reject(tx.error);
    });
  }
  async function digest(bytes){
    if(!globalThis.crypto?.subtle)throw Error('请通过 HTTPS 或 localhost 打开网站，或改用完整版。');
    const hash=await crypto.subtle.digest('SHA-256',bytes);
    return Array.from(new Uint8Array(hash),n=>n.toString(16).padStart(2,'0')).join('');
  }
  async function restore(teams){
    normalize(teams);
    const slots=fields(teams);
    const refs=[...new Set(slots.map(([p,k])=>p[k]).filter(isPath))];
    const replacements=new Map(),missing=[];
    await eachLimit(refs,async path=>{
      if(path.startsWith('images/uploads/')){
        const saved=await store('get',path).catch(()=>null);
        if(saved){replacements.set(path,saved);return;}
      }
      try{await asData(path);}catch{missing.push(path);}
    });
    if(missing.length)throw Error('缺少 '+missing.length+' 张图片，请导入完整版或先部署配套图片包。首个缺失文件为 '+missing[0]);
    // Reuse a published file only if it exactly matches the bytes in the backup.
    // This also lets an untouched preset remain a preset after full JSON import.
    if(globalThis.crypto?.subtle&&location.protocol!=='file:'){
      const photos=[...new Set(slots.map(([p,k])=>p[k]).filter(dataImage))];
      await eachLimit(photos,async ref=>{
        const known=published[await digest(imageBytes(ref))];
        if(known&&await asData(known).catch(()=>null)===ref)replacements.set(ref,relative(known));
      });
    }
    for(const [person,key] of slots)if(replacements.has(person[key]))person[key]=replacements.get(person[key]);
  }
  async function convert(teams,light,extra){
    const slots=fields(teams),map=new Map();
    const refs=[...new Set(slots.map(([p,k])=>p[k]).filter(Boolean))];
    await eachLimit(refs,async original=>{
      const ref=Object.hasOwn(artwork,original)?artwork[original]:original;
      if(!light){
        map.set(original,isPath(ref)?await asData(ref):ref);
        return;
      }
      if(!dataImage(ref)){map.set(original,relative(ref)||ref);return;}
      const bytes=imageBytes(ref),sha=await digest(bytes);
      const known=published[sha];
      if(known&&location.protocol!=='file:'&&await asData(known).catch(()=>null)===ref){
        map.set(original,relative(known));return;
      }
      const ext=ref.split(';')[0].split('/')[1];
      const path='images/uploads/'+sha+'.'+ext;
      await store('put',path,ref).catch(()=>{throw Error('无法缓存新图片，请改用完整版或检查浏览器空间。');});
      extra.set(path,bytes);
      map.set(original,path);
    });
    for(const [person,key] of slots)if(map.has(person[key]))person[key]=map.get(person[key]);
  }
  function save(blob,name){
    const a=document.createElement('a');
    a.href=URL.createObjectURL(blob);a.download=name;
    document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),30000);
  }
  // ZIP store method. PNG and WebP already contain compressed data.
  function zip(files){
    const parts=[],central=[],table=Uint32Array.from({length:256},(_,v)=>{
      for(let i=0;i<8;i++)v=v&1?(v>>>1)^0xedb88320:v>>>1;return v;
    });
    const u16=v=>[v&255,v>>>8&255],u32=v=>[...u16(v),...u16(v>>>16)];
    let offset=0,size=0;
    for(const [key,bytes] of files){
      const name=new TextEncoder().encode(key);
      let crc=0xffffffff;
      for(const value of bytes)crc=table[(crc^value)&255]^(crc>>>8);
      const common=[20,0,0,8,0,0,0,0,33,0,...u32(crc^0xffffffff),...u32(bytes.length),...u32(bytes.length),...u16(name.length),0,0];
      const h=new Uint8Array([80,75,3,4,...common,...name]);
      const c=new Uint8Array([80,75,1,2,20,0,...common,0,0,0,0,0,0,0,0,0,0,...u32(offset),...name]);
      parts.push(h,bytes);central.push(c);offset+=h.length+bytes.length;size+=c.length;
    }
    const end=new Uint8Array([80,75,5,6,0,0,0,0,...u16(files.size),...u16(files.size),...u32(size),...u32(offset),0,0]);
    return new Blob([...parts,...central,end],{type:'application/zip'});
  }
  function exportJSON(doc,title,stem){
    const modal=$('json-options'),status=$('json-status'),pack=$('json-images');
    const buttons=modal.querySelectorAll('button');
    const snapshot=structuredClone(doc);
    const filename=stem.replace(/[<>:"/\\|?*\u0000-\u001f]/g,'-').slice(0,100);
    $('json-title').textContent='导出'+title+' JSON';
    status.textContent='';pack.hidden=true;
    let busy=false;
    modal.oncancel=e=>{if(busy)e.preventDefault();};
    modal.onclose=()=>{buttons.forEach(b=>b.onclick=null);modal.oncancel=null;modal.onclose=null;};
    $('json-close').onclick=()=>modal.close();
    async function write(light){
      if(busy)return;
      busy=true;buttons.forEach(b=>b.disabled=true);pack.hidden=true;
      status.textContent=light?'正在整理图片路径…':'正在打包图片…';
      try{
        const extra=new Map(),out=structuredClone(snapshot);
        await convert(out.teams,light,extra);
        out.imageMode=light?'relative':'embedded';
        const file=new Blob([JSON.stringify(out,null,2)],{type:'application/json'});
        save(file,filename+(light?'-轻量':'-完整')+'.json');
        if(extra.size){
          status.textContent='已导出轻量 JSON。另有 '+extra.size+' 张图片缓存在本机。其他电脑使用前，请下载图片包并解压到网站根目录后重新部署。';
          pack.hidden=false;pack.textContent='下载配套图片包 ZIP';
          pack.onclick=()=>save(zip(extra),filename+'-配套图片.zip');
        }else modal.close();
      }catch(e){status.textContent='导出失败，'+e.message;}
      finally{busy=false;buttons.forEach(b=>b.disabled=false);}
    }
    $('json-light').onclick=()=>write(true);
    $('json-full').onclick=()=>write(false);
    modal.showModal();
  }
  async function embedSprite(svg){
    await Promise.all([...svg.querySelectorAll('image,img')].map(async img=>{
      const attr=img.localName==='img'?'src':'href',ref=img.getAttribute(attr);
      if(isPath(ref))img.setAttribute(attr,await asData(ref));
    }));
  }
  async function standalone(doc,seed){
    const set=(id,value)=>doc.querySelector('#'+id).textContent=JSON.stringify(value).replaceAll('<','\\u003c');
    const edition=structuredClone(seed),clubs=parse('club-data'),flags=parse('flag-data'),art=parse('artwork');
    const portraitFields=clubs.clubs.flatMap(c=>[[c,'coachPhoto'],...[...c.starters,...c.bench,...(c.otherPortraits||[])].map(p=>[p,'photo'])]);
    const images=[...Object.values(art),...Object.values(flags).map(f=>f[1]),...clubs.clubs.map(c=>c.crest),...portraitFields.map(([item,key])=>item[key])];
    await eachLimit([...new Set(images.filter(isPath))],asData);
    for(const key in art)if(isPath(art[key]))art[key]=await asData(art[key]);
    for(const f of Object.values(flags))if(isPath(f[1]))f[1]=await asData(f[1]);
    for(const club of clubs.clubs)if(isPath(club.crest))club.crest=await asData(club.crest);
    for(const [item,key] of portraitFields)if(isPath(item[key]))item[key]=await asData(item[key]);
    await convert([...edition.config.teams,...Object.values(edition.clubTeams)],false);
    set('edition',edition);set('club-data',clubs);set('flag-data',flags);set('artwork',art);
    doc.querySelector('#site-boot')?.remove();
    doc.querySelector('#site-wait')?.remove();
    const encoder=doc.querySelector('script[src="js/video-encoder.js"]');
    if(encoder&&!doc.querySelector('script[src="js/video-software.js"]')){
      const software=document.createElement('script');
      software.src='js/video-software.js';encoder.before(software);
    }
    await Promise.all([...doc.querySelectorAll('link[rel=stylesheet],script[src]')].map(async el=>{
      const css=el.localName==='link';
      const src=el.getAttribute(css?'href':'src');
      const text=await (await fetchLocal(src)).text();
      const copy=document.createElement(css?'style':'script');
      copy.textContent=css?text:text.replace(/<\/script/gi,'<\\/script');
      el.replaceWith(copy);
    }));
  }
  window.SiteFiles={isPath,resolve,preview,prioritize,normalize,restore,exportJSON,embedSprite,standalone};
})();
