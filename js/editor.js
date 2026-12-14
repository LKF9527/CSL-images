(() => {
  "use strict";
  const builtInImages = new Set([
    "home-crest","away-crest","home-coach","away-coach",
    "home-player","home-player2","away-player","away-player2","keeper",...Object.keys(window.cslAssets||{})
  ]);
  const clockFields = [
    ["intro", "球队亮相", 2, 60], ["group", "每组球员", 2, 60], ["board", "阵型总览", 2, 120],
    ["transition", "场景过渡", 0.2, 3], ["stagger", "球员依次入场间隔", 0, 0.6]
  ];
  const validFlag = code => typeof code === "string" && /^(?:[A-Z]{2}(?:-[A-Z]{2,3})?)?$/.test(code);
  const basePattern = /^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/;
  function embeddedPicture(value) {
    if (typeof value !== "string" || value.length >= 17000000 || !basePattern.test(value)) return false;
    const start=value.indexOf(",")+1;
    if ((value.length-start)%4 !== 0) return false;
    try {
      const bytes=atob(value.slice(start,start+24));
      if (value.startsWith("data:image/png;")) return bytes.startsWith("\x89PNG\r\n\x1a\n");
      if (value.startsWith("data:image/jpeg;")) return bytes.startsWith("\xff\xd8\xff");
      return bytes.startsWith("RIFF") && bytes.slice(8,12)==="WEBP";
    } catch { return false; }
  }

  function validateLineup(config,clubOnly=false) {
    function ok(good, message) { if (!good) throw new Error(message); }
    const string = (value, label, max = 64, optional = false) => ok(
      typeof value === "string" && value.length <= max && (optional || value.trim()), label + "格式有误。");
    const range = (value, min, max, label) => ok(Number.isFinite(value) && value >= min && value <= max,
      label + "需在 " + min + " 至 " + max + " 之间。");
    function image(value, label) {
      ok(typeof value === "string" && (builtInImages.has(value) || embeddedPicture(value) || window.SiteFiles?.isPath(value)),
        label + "无效，请上传 PNG、JPEG 或 WebP 图片。");
    }
    function name(value, label) {
      ok(value && typeof value === "object", label + "资料缺失。");
      string(value.first, label + "的名", 64, true);
      string(value.last, label + "的显示名", 64, true);
      ok((value.first + value.last).trim(), "请填写" + label + "的姓名。");
    }
    function portrait(value, label, optionalPhoto=false) {
      name(value, label);
      // Older rosters left nationality blank. Keep an explicit opt-out from the picker.
      if(value.flag==null || (value.flag==="" && value.hideFlag!==true)) value.flag=window.LINEUP_DEFAULT_FLAG;
      ok(validFlag(value.flag), label + "的国籍代码有误。");
      if (!optionalPhoto || value.photo!=="") image(value.photo, label + "的人像");
      range(value.zoom, 0.6, 2, label + "的人像缩放");
      range(value.y, -40, 40, label + "的人像纵向偏移");
    }
    ok(config && Array.isArray(config.teams) && config.teams.length === (clubOnly?1:2), "球队配置不完整。");
    ok(config.labels && config.timing, "全局文案或时间设置缺失。");
    [["bench","替补标题"],["coach","教练标签"],["captain","队长标识"]].forEach(([key, label]) => string(config.labels[key],label,32));
    // Older editions stored the same teams and timing without visual settings.
    if (config.visual === undefined) config.visual = {};
    const visual = config.visual;
    ok(visual && typeof visual === "object" && !Array.isArray(visual), "画面设置格式有误。");
    for (const [key,value] of Object.entries(window.LINEUP_DEFAULTS.visual)) {
      if (visual[key] === undefined) visual[key] = value;
    }
    range(visual.texture, 0, 100, "背景纹理强度");
    range(visual.shadow, 0, 100, "分栏阴影强度");
    range(visual.flagWidth, 30, 68, "国旗宽度");
    range(visual.perspective, 0, 100, "阵型图透视");
    ok(typeof visual.showCoach === "boolean" && typeof visual.showFormation === "boolean", "画面文字显示设置有误。");
    clockFields.forEach(([key, label, min, max]) => range(config.timing[key], min, max, label));
    ok(config.timing.transition < Math.min(config.timing.intro, config.timing.group, config.timing.board), "场景过渡时间需短于每个场景的时长。");
    config.teams.forEach((team, i) => {
      const label = clubOnly ? "球队" : i ? "客队" : "主队";
      ok(team && typeof team === "object", label + "资料缺失。");
      string(team.name,label + "名称"); string(team.short,label + "缩写",12);
      ["primary","deep","ink"].forEach(key => ok(/^#[0-9a-fA-F]{6}$/.test(team[key]), label + "颜色需为六位十六进制色值。"));
      if (team.boardColor === undefined) team.boardColor=window.LINEUP_DEFAULTS.teams[i].boardColor;
      ok(typeof team.boardColor==="string" && /^#[0-9a-fA-F]{6}$/.test(team.boardColor),
        label+"阵型总览背景色需为六位十六进制色值，例如 #ECECED。");
      team.boardColor=team.boardColor.toLowerCase();
      if (team.gradientAngle === undefined) team.gradientAngle = 180;
      range(team.gradientAngle, 0, 360, label + "的渐变角度（度）");
      image(team.crest,label + "队徽"); portrait(team.coach,label + "教练");
      ok(Array.isArray(team.rows) && team.rows.length >= 3 && team.rows.length <= 7, label + "需有门将及 2 至 6 排场上球员。");
      let starters = 0, captains = 0;
      const numbers = new Set();
      function number(person, itemLabel) {
        ok(Number.isInteger(person.number) && person.number >= 1 && person.number <= 99, itemLabel + "的号码需为 1 至 99 的整数。");
        ok(!numbers.has(person.number), label + "中存在重复的 " + person.number + " 号。"); numbers.add(person.number);
      }
      team.rows.forEach((row,r) => {
        ok(row && Array.isArray(row.players) && row.players.length >= 1 && row.players.length <= 6, label + "每排可展示 1 至 6 人。");
        if (r === 0) ok(row.players.length === 1,label + "首排需有一名门将。");
        string(row.label,label + "位置名称",32);
        row.players.forEach((p,n) => {
          const who = label + "第 " + (r+1) + " 排第 " + (n+1) + " 人";
          portrait(p,who); number(p,who);
          ok(typeof p.captain === "boolean",who + "的队长标记有误。");
          starters++; if (p.captain) captains++;
        });
      });
      ok(starters === 11,label + "需有 11 名首发。"); ok(captains <= 1,label + "只能有一名首发队长。");
      ok(Array.isArray(team.bench) && team.bench.length <= 20, label + "替补人数最多为 20 人。");
      team.bench.forEach((p,n) => {
        const who = label + "第 " + (n+1) + " 名替补";
        ok(p && typeof p==="object",who+"资料缺失。");
        // Earlier lineups only stored substitute numbers and names.
        p.photo ??= "";
        if (p.zoom === undefined) p.zoom = 1;
        if (p.y === undefined) p.y = 0;
        if (p.captain === undefined) p.captain = false;
        if (p.gk === undefined) p.gk = false;
        portrait(p,who,true); number(p,who);
        ok(typeof p.captain === "boolean",who+"的队长标记有误。");
        ok(typeof p.gk === "boolean", who+"的门将标记有误。");
      });
      window.applyClubDefaults?.(team);
    });
    window.SiteFiles?.normalize(config.teams);
    return config;
  }
  window.validateLineup = validateLineup;

  // Both editors use the same grouping rule. Keep the keeper and divide the
  // remaining ten players in their current order, preserving custom row titles.
  window.groupLineupRows = function(rows, counts, starters) {
    const middle=rows.slice(2,-1);
    let offset=1;
    const result=[{...rows[0],players:[starters[0]]}];
    counts.forEach((count,i)=>{
      const template=i===0 ? rows[1] : i===counts.length-1 ? rows.at(-1) :
        middle[Math.min(i-1,middle.length-1)] || {label:"Midfielders"};
      result.push({...template,players:starters.slice(offset,offset+count)});
      offset+=count;
    });
    return result;
  };

  function el(tag, cls, text) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined) node.textContent = text;
    return node;
  }
  function button(text, cls, action) {
    const b = el("button",cls,text); b.type = "button"; b.addEventListener("click",action); return b;
  }
  function group(...children) { const n=el("div","le-grid"); n.append(...children); return n; }
  function field(label, input) { const wrap=el("label","le-field"); wrap.append(el("span","le-label",label),input); return wrap; }
  function inputField(label, obj, key, options = {}) {
    const n=el("input"); n.type=options.type || "text";
    if (n.type === "text") n.maxLength=options.maxLength || 64;
    for (const prop of ["min","max","step","list","placeholder"]) if(options[prop] !== undefined) n.setAttribute(prop,options[prop]);
    n.value=obj[key]; n.addEventListener("input",()=>{
      obj[key]=n.type === "number" ? n.valueAsNumber : options.upper ? n.value.trim().toUpperCase() : n.value;
      options.change?.();
    });
    return field(label,n);
  }
  function picker(items, current, action) {
    const n=el("select"); for (const [value,label] of items) {
      const opt=el("option",null,label); opt.value=String(value); n.append(opt);
    }
    n.value=String(current); n.addEventListener("change",()=>action(n.value));
    return n;
  }
  function heading(text, sub) {
    const h=el("div","le-heading"); h.append(el("h3",null,text)); if (sub) h.append(el("p",null,sub)); return h;
  }
  function rangeField(label,obj,key,min,max,step,format,change) {
    const i=el("input"); i.type="range"; i.min=min; i.max=max; i.step=step; i.value=obj[key];
    const out=el("output",null,format(obj[key]));
    i.addEventListener("input",()=>{obj[key]=Number(i.value);out.textContent=format(obj[key]);change?.();});
    const wrap=field(label,i);wrap.append(out);wrap.classList.add("le-range");return wrap;
  }
  function checkField(label,obj,key,change) {
    const wrap=el("label","le-check"),i=el("input");
    i.type="checkbox";i.checked=obj[key];
    i.addEventListener("change",()=>{obj[key]=i.checked;change?.();});
    wrap.append(i,el("span",null,label));return wrap;
  }
  function segment(labels,index,set,cls){
    const box=el("div",cls);
    labels.forEach((name,i)=>{const b=button(name,i===index?"is-active":"",()=>set(i)); b.setAttribute("aria-pressed",String(i===index)); box.append(b);});
    return box;
  }
  function clone(obj) { return JSON.parse(JSON.stringify(obj)); }
  function same(a,b) {
    if (a===b) return true;
    if (!a || !b || typeof a!=="object" || typeof b!=="object") return false;
    const keys=Object.keys(a);
    return keys.length===Object.keys(b).length && keys.every(k=>Object.hasOwn(b,k) && same(a[k],b[k]));
  }
  function nextShirt(team) {
    const nums=new Set([...team.rows.flatMap(r=>r.players), ...team.bench].map(p=>p.number));
    let n=1; while(nums.has(n) && n<99) n++;return n;
  }
  async function readPicture(file, crest) {
    if (!["image/jpeg","image/png","image/webp"].includes(file.type) || file.size>16000000)
      throw new Error("请选择小于 16 MB 的 PNG、JPEG 或 WebP 图片。");
    const url=URL.createObjectURL(file);
    try {
      const img = new Image();img.src=url;await img.decode();
      const scale=Math.min(1,(crest ? 550 : 1200)/Math.max(img.naturalWidth,img.naturalHeight));
      const canvas=el("canvas");canvas.width=Math.max(1,Math.round(img.naturalWidth*scale)); canvas.height=Math.max(1,Math.round(img.naturalHeight*scale));
      const ctx=canvas.getContext("2d"); if (!ctx) throw new Error("无法读取图片。");
      ctx.drawImage(img,0,0,canvas.width,canvas.height);return canvas.toDataURL("image/webp",0.89);
    } catch(e) { throw new Error("无法读取这张图片。请使用 PNG、JPEG 或 WebP。"); }
    finally { URL.revokeObjectURL(url); }
  }

  window.mountLineupEditor = function mountLineupEditor(host,config,onSave,getAsset,onClose) {
    const single=Boolean(onClose);
    let baseline=validateLineup(clone(config),single),draft=clone(baseline),tab=0,section=single?0:1,selected=0,busy=0,saving=null;
    host.classList.add("lineup-editor");
    const shell=el("div","le-shell"), head=el("header","le-head");
    const title=el("h2",null,single?"编辑球队 · "+config.teams[0].name:"阵容编辑");title.id=single?"club-editor-title":"le-title";
    host.setAttribute("aria-labelledby",title.id);
    const draftState=el("span","le-draft-state"),arrange=el("button");
    arrange.type="button";arrange.id="open-lineup";
    arrange.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 7h17l-4-4M21 17H4l4 4"/></svg>阵容调整';
    head.append(title,draftState);
    if(!single)head.append(arrange);
    const tabs=el("div","le-team-nav"),subnav=el("div","le-subnav"),body=el("div","le-body");
    const status=el("div","le-status");status.setAttribute("role","status");status.setAttribute("aria-live","polite");
    const footer=el("footer","le-foot"),dataTools=el("div","le-footgroup"),actions=el("div","le-footgroup");
    const fileInput=el("input");fileInput.type="file";fileInput.accept=".json,application/json";fileInput.hidden=true;
    dataTools.append(button("导入 JSON","le-ghost",()=>fileInput.click()),button("导出 JSON","le-ghost",exportJSON),fileInput);
    const save=button(single?"保存到球队库":"应用修改","le-primary",apply);
    const cancel=button("取消","le-ghost",()=>onClose());
    const restore=button("撤销未应用修改","le-ghost",()=>{
      if(busy||saving) return;
      draft=clone(baseline);render(false);message(single?"已撤销本次修改。":"已恢复至上次应用的阵容。");
    });
    actions.append(restore,save);
    if(single)restore.textContent="重置修改";
    footer.append(single?cancel:dataTools,actions);
    shell.append(head);
    if(!single)shell.append(tabs);
    shell.append(subnav,body,status,footer);host.replaceChildren(shell);
    const hasChanges=()=>!same(draft,baseline);
    function syncState() {
      const dirty=hasChanges();
      draftState.textContent=single?(dirty?"待保存":"未修改"):(dirty?"待应用":"已应用");
      draftState.classList.toggle("is-dirty",dirty);
      save.disabled=!dirty||busy>0||Boolean(saving);
      arrange.disabled=busy>0||Boolean(saving);
      if(single){
        cancel.disabled=arrange.disabled;
        cancel.textContent=dirty?"放弃修改":"取消";
      }else document.getElementById("open-clubs").disabled=arrange.disabled;
      restore.disabled=save.disabled;
    }
    shell.addEventListener("input",syncState);
    shell.addEventListener("change",syncState);
    function context() {
      if(tab===2) return undefined;
      if(section===0 && draft.teams[tab].boardColor!==baseline.teams[tab].boardColor) return {team:tab,type:"board"};
      if(section!==1) return {team:tab,type:section===0?"intro":"board"};
      let end=0;
      const row=draft.teams[tab].rows.findIndex(r=>{end+=r.players.length;return selected<end;});
      return {team:tab,type:"group",row:Math.max(0,row)};
    }
    function apply() {
      if(saving) return saving;
      if(busy) {message("素材处理中，请稍候。");return Promise.resolve(false);}
      if(!hasChanges()) return Promise.resolve(true);
      try {validateLineup(draft,single);} catch(error){message(error.message,true);return Promise.resolve(false);}
      const snapshot=clone(draft),where=context();
      shell.inert=true;
      saving=Promise.resolve().then(()=>onSave(clone(snapshot),where)).then(()=>{
        baseline=snapshot;
        if(single)onClose();else message("当前修改已应用至演播画面。");
        return true;
      }).catch(error=>{message(error.message,true);return false;}).finally(()=>{
        saving=null;shell.inert=false;syncState();
      });
      syncState();return saving;
    }
    function message(text,error=false) { status.textContent=text;status.classList.toggle("le-error",error); }
    function exportJSON() {
      if(busy) return message("素材处理中，请稍候。");
      try {
        validateLineup(draft);
        if(window.SiteFiles)return window.SiteFiles.exportJSON(draft,"当前对阵","lineup");
        const data=new Blob([JSON.stringify(draft,null,2)],{type:"application/json"});
        const url=URL.createObjectURL(data);const a=el("a");a.href=url;a.download="lineup.json";
        a.click();setTimeout(()=>URL.revokeObjectURL(url),2000);message("已导出当前配置。");
      } catch(e){message(e.message,true);}
    }
    fileInput.addEventListener("change",async()=>{
      const f=fileInput.files?.[0];fileInput.value="";if(!f) return;
      if(busy) return message("素材处理中，请稍候。");
      busy++;syncState();
      try {
        if(f.size>48000000&&!window.SiteFiles) throw new Error("配置文件超过 48 MB。");
        const v=JSON.parse((await f.text()).replace(/^\uFEFF/,""));
        if(v.format==='csl-team-library')throw Error('单队或全库备份请在「中超球队库」导入。');
        const clubs=window.resolveClubFixture?.(v);
        validateLineup(v);
        if(window.SiteFiles)await window.SiteFiles.restore(v.teams);
        draft=v;tab=0;section=1;selected=0;render();
        message(clubs?"已识别两支中超球队，点击「应用修改」同步到演播台和球队库。":"配置已载入，点击「应用修改」生效。");
      } catch(e) { message(e instanceof SyntaxError?"无法解析 JSON 文件。":e.message,true); }
      finally {busy--;syncState();}
    });
    function imagePicker(obj,key,crest=false,form=null) {
      const wrap=el("div","le-image-edit"),preview=el("div","le-preview"),img=el("img"),controls=el("div","le-image-controls");
      img.alt=crest?"队徽预览":"人像预览";preview.append(img);if(crest) preview.classList.add("le-emblem");
      const update=()=>{
        const ref=(crest?window.cslBadge?.(obj):window.cslKit?.(obj,draft.teams[tab]))||obj[key];
        const src=basePattern.test(ref)?ref:getAsset?.(ref);
        if(src) img.src=src;else img.removeAttribute("src");
        if(!crest) img.style.transform="translateY("+obj.y+"%) scale("+obj.zoom+")";
      };
      update();
      if(form && obj[key].startsWith("csl-")){
        form.addEventListener("input",event=>{
          if(!obj[key].startsWith("csl-"))return;
          const type=event.target.type;
          if(crest?(type==="color"||type==="text"):type==="number")update();
        });
      }
      const file=el("input");file.type="file";file.accept="image/png,image/jpeg,image/webp";file.hidden=true;
      const upload=button("上传图片","le-lite",()=>file.click());
      file.addEventListener("change",async()=>{
        const f=file.files?.[0];file.value="";if(!f)return;
        busy++;syncState();upload.disabled=true;upload.textContent="处理中…";
        try{obj[key]=await readPicture(f,crest);update();message("图片已载入当前草稿。");}
        catch(e){message(e.message,true);}finally{busy--;syncState();upload.disabled=false;upload.textContent="上传图片";}
      });
      const row=el("div","le-image-row");
      const hint=el("div","le-image-hint");
      const size=crest?"512 × 512 px":"800 × 1200 px";
      hint.append(el("span","le-image-size", "建议 "+size+"（宽 × 高）"),
        el("span",null,crest?"透明背景，徽标居中":"透明背景半身照，人物居中"));
      row.append(upload,file,hint);controls.append(row);
      if(!crest) {
        controls.append(group(rangeField("缩放",obj,"zoom",0.6,2,0.02,v=>Math.round(v*100)+"%",update),
          rangeField("上下位置",obj,"y",-40,40,1,v=>(v>0?"+":"")+v+"%",update)));
      }
      wrap.append(preview,controls);return wrap;
    }
    function nameFields(person,change) {
      return group(inputField("名",person,"first",{change}),inputField("姓 / 显示名",person,"last",{change}));
    }
    const flags=window.LineupFlags;
    const englishRegions=new Intl.DisplayNames(["en"],{type:"region",fallback:"none"});
    const regionNames={"GB-ENG":"England","GB-SCT":"Scotland","GB-WLS":"Wales","GB-NIR":"Northern Ireland"};
    const choices=flags.list.map(({code,name})=>({
      code,name,search:[name,code,/^[A-Z]{2}$/.test(code)?englishRegions.of(code):regionNames[code]].join(" ").toLowerCase()
    }));
    function countryName(code) {return code ? flags.name(code)||code : "未设置";}
    function drawFlag(box,code) {
      box.innerHTML=code ? flags.svg(code)||"" : "";
      box.classList.toggle("is-empty",!box.firstElementChild);
      box.setAttribute("aria-hidden","true");
    }
    function flagField(person,onChange=()=>{}) {
      const wrap=el("div","le-field le-country-field");
      const name=el("span","le-label","国籍"),dropdown=el("details","le-country");
      const current=el("summary","le-country-current");
      const badge=el("span","le-flag"),label=el("span","le-country-name");
      const glyph=el("span","le-country-arrow","⌄");glyph.setAttribute("aria-hidden","true");
      current.append(badge,label,glyph);
      const refresh=()=>{drawFlag(badge,person.flag);label.textContent=countryName(person.flag);
        current.setAttribute("aria-label","选择国籍，当前"+label.textContent);};
      refresh();
      const pane=el("div","le-country-options"),search=el("input","le-country-search");
      search.type="search";search.placeholder="搜索国家名称或代码";search.setAttribute("aria-label","搜索国籍");search.autocomplete="off";
      const list=el("select","le-country-list");list.size=6;list.setAttribute("aria-label","可选国籍");
      const empty=el("div","le-country-empty","没有匹配的国籍");
      function populate() {
        const q=search.value.trim().toLowerCase(),entries=q?choices.filter(item=>item.search.includes(q)):choices;
        const options=document.createDocumentFragment();
        if(!q) {
          options.append(new Option("未设置",""));
          if(person.flag&&!choices.some(item=>item.code===person.flag)) options.append(new Option(countryName(person.flag),person.flag));
        }
        for(const {code,name} of entries) options.append(new Option(name+" · "+code,code));
        list.replaceChildren(options);
        if([...list.options].some(opt=>opt.value===(person.flag||""))) list.value=person.flag||"";
        else if(list.length) list.selectedIndex=0;
        list.hidden=!list.length;empty.hidden=Boolean(list.length);
      }
      function choose() {
        if(list.selectedIndex<0) return;
        person.flag=list.value;
        if(person.flag)delete person.hideFlag;else person.hideFlag=true;
        refresh();onChange();syncState();dropdown.open=false;current.focus({preventScroll:true});
      }
      dropdown.addEventListener("toggle",()=>{
        if(!dropdown.open) return;
        for(const other of body.querySelectorAll(".le-country[open]")) if(other!==dropdown)other.open=false;
        search.value="";populate();search.focus({preventScroll:true});
      });
      search.addEventListener("input",populate);
      search.addEventListener("keydown",e=>{
        if(e.isComposing)return;
        if(e.key==="ArrowDown"&&list.length){e.preventDefault();list.focus();}
        if(e.key==="Enter"&&list.length){e.preventDefault();choose();}
      });
      list.addEventListener("change",choose);
      list.addEventListener("click",e=>{if(e.target.tagName==="OPTION")choose();});
      list.addEventListener("keydown",e=>{
        if(e.key==="Enter"){e.preventDefault();choose();}
        if(e.key==="ArrowDown"||e.key==="ArrowUp"){
          e.preventDefault();
          list.selectedIndex=Math.max(0,Math.min(list.length-1,list.selectedIndex+(e.key==="ArrowDown"?1:-1)));
          list.options[list.selectedIndex]?.scrollIntoView({block:"nearest"});
        }
      });
      dropdown.addEventListener("keydown",e=>{if(e.key==="Escape"){e.preventDefault();e.stopPropagation();dropdown.open=false;current.focus();}});
      dropdown.addEventListener("focusout",e=>{if(e.relatedTarget&&!dropdown.contains(e.relatedTarget))dropdown.open=false;});
      pane.append(search,list,empty);dropdown.append(current,pane);wrap.append(name,dropdown);return wrap;
    }
    function boardColorField(team) {
      const initial=window.LINEUP_DEFAULTS.teams[tab].boardColor;
      const row=el("div","le-board-setting"),well=el("input","le-board-color"),hex=el("input","le-board-hex");
      well.type="color";well.id=single?"club-board-color":"le-board-color";
      const label=el("label","le-label","阵型总览背景色");
      label.htmlFor=well.id;
      hex.type="text";hex.maxLength=7;hex.spellcheck=false;hex.placeholder="#ECECED";
      hex.setAttribute("aria-label","阵型总览背景色十六进制值");
      const reset=button("恢复默认","le-lite",()=>{setColor(initial);syncState();});
      reset.setAttribute("aria-label","恢复阵型总览默认背景色");
      function setColor(value,typing=false) {
        const color=value.trim().replace(/^#?/,"#");
        const valid=/^#[a-f0-9]{6}$/i.test(color);
        team.boardColor=valid ? color.toLowerCase() : color;
        if(valid) well.value=color;
        if(!typing) hex.value=color.toUpperCase();
        hex.setAttribute("aria-invalid",String(!valid));
        reset.disabled=team.boardColor===initial;
      }
      well.value=initial;
      well.addEventListener("input",()=>setColor(well.value));
      hex.addEventListener("input",()=>setColor(hex.value,true));
      hex.addEventListener("blur",()=>setColor(hex.value));
      setColor(team.boardColor);
      row.append(label,well,hex,reset);
      return row;
    }
    function teamForm(team){
      const part=el("section","le-section");part.append(heading("球队资料"),group(inputField("球队名称",team,"name"),inputField("球队缩写",team,"short",{maxLength:12})));
      const colors=el("div","le-colors");
      const gradient=el("div","le-gradient");
      const preview=el("div","le-gradient-preview");
      preview.setAttribute("aria-hidden","true");
      const angle=el("input","le-gradient-angle");
      angle.type="number";angle.min="0";angle.max="360";angle.step="any";angle.value=team.gradientAngle;
      const directions=[
        [0,"↑ 向上"],[45,"↗ 向右上"],[90,"→ 向右"],[135,"↘ 向右下"],
        [180,"↓ 向下"],[225,"↙ 向左下"],[270,"← 向左"],[315,"↖ 向左上"]
      ];
      const preset=picker([["","自定义"],...directions],"",value=>{
        angle.value=value;team.gradientAngle=Number(value);refreshGradient();
      });
      preset.className="le-gradient-direction";preset.options[0].disabled=true;
      function refreshGradient() {
        const degrees=team.gradientAngle;
        const valid=Number.isFinite(degrees)&&degrees>=0&&degrees<=360;
        preset.value=valid&&directions.some(([value])=>value===degrees%360)?String(degrees%360):"";
        preview.style.backgroundImage=valid?`linear-gradient(${degrees}deg, ${team.primary}, ${team.deep})`:"none";
      }
      angle.addEventListener("input",()=>{team.gradientAngle=angle.valueAsNumber;refreshGradient();});
      refreshGradient();
      gradient.append(field("渐变方向",preset),field("角度（°）",angle),preview);
      [["primary","主色"],["deep","深色渐变"],["ink","面板文字"]].forEach(([key,label])=>{
        const wrap=el("label","le-color"),i=el("input");i.type="color";i.value=team[key];
        const text=el("b",null,team[key].toUpperCase());i.addEventListener("input",()=>{team[key]=i.value;text.textContent=i.value.toUpperCase();refreshGradient();});
        wrap.append(i,el("span",null,label),text);colors.append(wrap);
      });part.append(colors,gradient,boardColorField(team),heading("队徽"),imagePicker(team,"crest",true,part),
        heading("主教练"),nameFields(team.coach),flagField(team.coach),imagePicker(team.coach,"photo"));return part;
    }
    function lineupForm(team){
      const part=el("section","le-section"),list=team.rows.flatMap(r=>r.players);
      selected=Math.max(0,Math.min(selected,list.length-1));
      const formation=el("div","le-formation"),pattern=el("input");
      pattern.value=team.rows.slice(1).map(r=>r.players.length).join("-");pattern.placeholder="4-2-3-1";
      const fields=field("场上阵型（不含门将）",pattern);
      const regroup=button("重新分行","le-lite",()=>{
        const text=pattern.value.trim();
        const counts=text.split(/\s*[-–—－,， ]\s*/).map(Number);
        if(counts.length<2||counts.length>6||counts.some(n=>!Number.isInteger(n)||n<1||n>6)||counts.reduce((a,b)=>a+b,0)!==10)
          return message("请输入 2 至 6 排人数，总数为 10。例如 4-2-3-1。",true);
        team.rows=window.groupLineupRows(team.rows,counts,list);
        render(false);message("已按新阵型排列原有 11 名首发。");
      });
      formation.append(fields,regroup);part.append(formation);
      const roster=el("div","le-roster");let k=0,selectedRow,refreshSelected;
      team.rows.forEach(row=>{
        const line=el("div","le-roster-line"),lab=el("span","le-row-label",row.label),items=el("div","le-roster-items");
        row.players.forEach(p=>{
          const ix=k++;const b=button("",ix===selected?"is-active":"",()=>{selected=ix;render(false);});
          const num=el("small"),flag=el("span","le-flag"),personName=el("span","le-roster-name");
          b.append(num,flag,personName);b.setAttribute("aria-pressed",String(ix===selected));items.append(b);
          function refresh() {
            num.textContent=Number.isFinite(p.number)?p.number:"";personName.textContent=p.last||p.first;
            drawFlag(flag,p.flag);b.title=[p.first,p.last].filter(Boolean).join(" ")+" · "+countryName(p.flag);
            b.setAttribute("aria-label",num.textContent+" 号 "+b.title);
          }
          refresh();
          if(ix===selected){selectedRow=row;refreshSelected=refresh;}
        });
        line.append(lab,items);roster.append(line);
      });
      part.append(roster);
      const player=list[selected],who=el("div","le-person-head");
      const h=heading("球员资料"),captain=el("label","le-check"),c=el("input");c.type="checkbox";c.checked=player.captain;
      c.addEventListener("change",()=>{if(c.checked)[...list,...team.bench].forEach(p=>{p.captain=false;});player.captain=c.checked;});
      captain.append(c,el("span",null,"场上队长"));who.append(h,captain);part.append(who);
      part.append(group(inputField("球衣号码",player,"number",{type:"number",min:1,max:99,change:refreshSelected}),flagField(player,refreshSelected)),
        nameFields(player,refreshSelected),imagePicker(player,"photo",false,part));
      const swap=picker(list.map((p,i)=>[i,p.number+" · "+(p.last||p.first)]),selected,value=>{
        const target=Number(value);if(target===selected)return;
        const pos=[];team.rows.forEach(r=>r.players.forEach((p,i)=>pos.push([r,i])));
        const [a,ai]=pos[selected],[b,bi]=pos[target];
        [a.players[ai],b.players[bi]]=[b.players[bi],a.players[ai]];
        selected=target;render(false);message("已交换两名球员的站位。");
      });
      const rowIndex=team.rows.indexOf(selectedRow);
      part.append(group(inputField("所在行的位置标题",selectedRow,"label",{maxLength:32,change:()=>{
        roster.children[rowIndex].querySelector(".le-row-label").textContent=selectedRow.label;
      }}),field("与球员交换站位",swap)));return part;
    }
    const pendingBenchPhotos=new WeakSet();
    function benchForm(team){
      const part=el("section","le-section");part.append(heading("替补名单",
        "建议上传 800 × 1200 px 透明背景半身照。可在「阵容调整」中拖动头像换人，演播时替补名单不显示照片。"));
      const table=el("div","le-bench");
      team.bench.forEach((person,i)=>{
        const row=el("div","le-bench-row");
        const remove=button("移除","le-remove",()=>{team.bench.splice(i,1);render(false);});remove.setAttribute("aria-label","移除第 "+(i+1)+" 名替补");
        const tools=el("div","le-bench-tools"),keeper=checkField("门将",person,"gk");
        keeper.querySelector("input").setAttribute("aria-label","第 "+(i+1)+" 名替补是门将");
        const file=el("input","le-bench-file");
        file.type="file";file.accept="image/png,image/jpeg,image/webp";file.hidden=true;
        const upload=button("","le-lite le-bench-upload",()=>file.click());
        function refreshUpload() {
          const pending=pendingBenchPhotos.has(person);
          const hasPhoto=Boolean(person.photo);
          upload.disabled=remove.disabled=pending;
          upload.classList.toggle("has-photo",hasPhoto);
          const action=pending?"处理中…":hasPhoto?"更换照片":"上传照片";
          upload.replaceChildren();
          if(hasPhoto){
            const preview=el("img","le-bench-thumb");
            preview.alt="";preview.draggable=false;
            preview.src=basePattern.test(person.photo)?person.photo:getAsset(person.photo);
            upload.append(preview);
          }
          upload.append(el("span",null,action));
          upload.title="第 "+(i+1)+" 名替补"+(hasPhoto?"已有照片，":" · ")+action;
          upload.setAttribute("aria-label",upload.title);
        }
        refreshUpload();
        file.addEventListener("change",async()=>{
          const f=file.files?.[0];file.value="";
          if(!f||pendingBenchPhotos.has(person))return;
          busy++;pendingBenchPhotos.add(person);refreshUpload();syncState();
          let failure;
          try { person.photo=await readPicture(f,false); }
          catch(error){ failure=error; }
          finally {
            pendingBenchPhotos.delete(person);busy--;
            if (upload.isConnected) refreshUpload();
            else if (section===2 && draft.teams[tab]===team) render(false);
            syncState();
          }
          message(failure?.message||("已为 "+person.number+" 号替补载入照片。"),Boolean(failure));
        });
        tools.append(upload,file,keeper,remove);
        const controls=el("div","le-bench-actions");controls.append(flagField(person),tools);
        row.append(inputField("号码",person,"number",{type:"number",min:1,max:99}),inputField("名",person,"first"),
          inputField("姓 / 显示名",person,"last"),controls);table.append(row);
      });part.append(table);
      const add=button("＋ 添加替补","le-lite",()=>{
        if(team.bench.length>=20)return message("最多可登记 20 名替补。",true);
        team.bench.push({number:nextShirt(team),first:"",last:"",flag:window.LINEUP_DEFAULT_FLAG,photo:"",zoom:1,y:0,captain:false,gk:false});render(false);
        body.querySelector(".le-bench-row:last-child input[type=text]")?.focus();
      });part.append(add);return part;
    }
    function globalForm(){
      const part=el("section","le-section"),visual=draft.visual;
      const percent=value=>value+"%";
      part.append(heading("画面样式","以下设置同时用于主客队。"),group(
        rangeField("背景纹理强度",visual,"texture",0,100,1,percent),
        rangeField("分栏阴影强度",visual,"shadow",0,100,1,percent),
        rangeField("国旗宽度",visual,"flagWidth",30,68,1,v=>v+" px"),
        rangeField("阵型图透视",visual,"perspective",0,100,1,percent)
      ));
      const coach=inputField("教练标签",draft.labels,"coach",{maxLength:32});
      const captain=inputField("队长标识",draft.labels,"captain",{maxLength:32,change:refreshCaptain});
      const presets=el("div","le-captain-presets");
      function refreshCaptain() {
        for(const b of presets.children) b.setAttribute("aria-pressed",String(draft.labels.captain===b.textContent));
      }
      for(const value of ["C","Captain"]) {
        presets.append(button(value,"le-lite",()=>{
          draft.labels.captain=value;captain.querySelector("input").value=value;
          refreshCaptain();syncState();
        }));
      }
      refreshCaptain();
      const row=el("div","le-captain-row");row.append(captain,presets);
      part.append(heading("画面文字"),group(inputField("替补名单标题",draft.labels,"bench",{maxLength:32}),
        coach,checkField("显示阵型数字",visual,"showFormation"),checkField("显示教练标签",visual,"showCoach")),row);
      part.append(heading("播放节奏","时长以秒为单位，过渡包含在每幕的时长内。"));
      part.append(group(...clockFields.map(([key,label,min,max])=>inputField(label,draft.timing,key,{type:"number",min,max,step:"0.01"}))));
      return part;
    }
    function render(toTop=true){
      const scroll=body.scrollTop;message("");
      if(!single)tabs.replaceChildren(segment(["主队","客队","通用设置"],tab,n=>{tab=n;selected=0;render();},"le-major"));
      if(tab===2){subnav.hidden=true;subnav.replaceChildren();body.replaceChildren(globalForm());}
      else {
        subnav.hidden=false;subnav.replaceChildren(segment(["球队与教练","首发阵容","替补名单"],section,n=>{section=n;render();},"le-minor"));
        const team=draft.teams[tab];
        body.replaceChildren([teamForm,lineupForm,benchForm][section](team));
      }
      body.scrollTop=toTop?0:scroll;syncState();
    }
    render();
    return {
      apply,hasChanges,
      isBusy(){return !!(busy||saving);},
      exportSnapshot() {
        if (busy) throw new Error("素材正在处理，请稍后再试。");
        validateLineup(draft);
        return clone(draft);
      },
      currentTeam() {return tab===2 ? null : tab;},
      setConfig(next,side) {
        validateLineup(next);baseline=clone(next);draft=clone(next);
        if(side!==undefined){tab=side;section=1;selected=0;}
        render(side!==undefined);
      },
      destroy() {shell.remove();host.classList.remove("lineup-editor");host.removeAttribute("aria-labelledby");}
    };
  };
})();
