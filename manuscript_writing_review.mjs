const appearance={
  spelling:{label:'Rechtschreibung',short:'R',color:'#ac2331',dash:[]},
  grammar:{label:'Grammatik',short:'G',color:'#1759a8',dash:[]},
  style:{label:'Stil',short:'S',color:'#926018',dash:[4,2]},
  clarity:{label:'Klarheit',short:'K',color:'#6d28d9',dash:[2,2]},
  consistency:{label:'Konsistenz',short:'Z',color:'#0f766e',dash:[6,2]},
};

export function installWritingReview({editor,toggle,canvas,popup,project=()=>'',rich=()=>null}) {
  let worker, enabled=false, id=0, timer, frame=0, issues=[], boxes=[], checkedSource='';
  let running=false, pending=null;
  let selectionId=0;
  let currentIssue=null;
  let activeFilter='';
  let dialect=(localStorage.getItem('manuscript.englishDialect')==='en-US')?'en-US':'en-GB';
  const LT_KEY='manuscript.languagetool.public';
  const isPublicLanguageTool=()=>localStorage.getItem(LT_KEY)==='1';
  const setPublicLanguageTool=val=>{
    localStorage.setItem(LT_KEY,val?'1':'0');
    schedule();
  };
  const setDialect=next=>{
    dialect=next==='en-US'?'en-US':'en-GB';
    try{localStorage.setItem('manuscript.englishDialect',dialect);}catch{}
    schedule();
  };
  const dismissKey=()=>'manuscript.review.dismissed:'+project();
  const DICT_CACHE_KEY='manuscript.userDictionary.v1';
  let userDict=new Set((()=>{try{return (JSON.parse(localStorage.getItem(DICT_CACHE_KEY)||'[]')||[]).map(w=>String(w).trim().toLowerCase()).filter(Boolean);}catch{return [];}})());
  let userDictList=[...userDict];
  const syncDictCache=(words)=>{
    userDictList=(Array.isArray(words)?words:[]).map(w=>String(w).trim()).filter(Boolean);
    userDict=new Set(userDictList.map(w=>w.toLowerCase()));
    try{localStorage.setItem(DICT_CACHE_KEY,JSON.stringify(userDictList));}catch{}
  };
  fetch('/api/dictionary',{cache:'no-store'}).then(r=>r.ok?r.json():null).then(d=>{
    if(d?.ok&&Array.isArray(d.words)){syncDictCache(d.words);if(enabled)schedule();}
  }).catch(()=>{});
  const normalizeWordToken=w=>String(w||'').replace(/[.,;:!?()[\]{}"'«»„“‚‘]/g,'').trim();
  const isInDictionary=(source,issue)=>{
    if(!issue||issue.type!=='spelling')return false;
    const tok=normalizeWordToken(source.slice(issue.start,issue.end)).toLowerCase();
    return Boolean(tok&&userDict.has(tok));
  };
  const isDialectIssue=(issue)=>Boolean(issue&&(issue.categoryGroup==='dialect'||/Sprachvariante|UK\/US-Schreibweise/i.test(String(issue.message||''))));
  const signature=(source,issue)=>JSON.stringify([issue.type,issue.message,source.slice(Math.max(0,issue.start-30),issue.end+30)]);
  function dismissed(){try{return new Set(JSON.parse(localStorage.getItem(dismissKey())||'[]'));}catch{return new Set();}}
  const selections=new Map();
  const counters=document.createElement('span');
  counters.className='review-counts';
  counters.hidden=true;
  counters.setAttribute('role','group');
  counters.setAttribute('aria-label','Kategorien der Schreibprüfung');
  toggle.after(counters);
  const mirror=document.createElement('div');
  const text=document.createTextNode('');
  Object.assign(mirror.style,{position:'fixed',visibility:'hidden',left:'-10000px',top:'0',
    whiteSpace:'pre-wrap',overflowWrap:'break-word',boxSizing:'border-box'});
  mirror.append(text);
  document.body.append(mirror);

  function syncCounterPressed(){
    for(const button of counters.children){
      button.setAttribute('aria-pressed',String(button.dataset.reviewType===activeFilter));
    }
  }
  function setCategoryFilter(type){
    activeFilter=activeFilter===type?'':type;
    syncCounterPressed();
    document.dispatchEvent(new CustomEvent('manuscript-review-filter',{detail:{type:activeFilter}}));
  }
  document.addEventListener('manuscript-review-filter-sync',event=>{
    activeFilter=event.detail?.type||'';
    syncCounterPressed();
  });

  function redraw() {
    frame=0;
    const bounds=editor.getBoundingClientRect();
    const height=editor.clientHeight,width=editor.clientWidth;
    const scale=window.devicePixelRatio||1;
    canvas.width=Math.round(width*scale);canvas.height=Math.round(height*scale);
    canvas.style.width=width+'px';canvas.style.height=height+'px';
    const pen=canvas.getContext('2d');
    pen.scale(scale,scale);
    boxes=[];
    if(rich()?.active){rich().decorate(enabled&&editor.value===checkedSource?issues.filter(i=>!isDialectIssue(i)):[]);return;}
    if(!enabled || !issues.length || editor.value!==checkedSource)return;
    const style=getComputedStyle(editor);
    Object.assign(mirror.style,{width:width+'px',font:style.font,lineHeight:style.lineHeight,
      letterSpacing:style.letterSpacing,padding:style.padding,tabSize:style.tabSize});
    if(text.data!==checkedSource)text.data=checkedSource;
    const origin=mirror.getBoundingClientRect(), range=document.createRange();
    for(const issue of issues) {
      if(isDialectIssue(issue))continue;
      range.setStart(text,issue.start);range.setEnd(text,issue.end);
      const scheme=appearance[issue.type];
      pen.strokeStyle=scheme.color;pen.setLineDash(scheme.dash);
      pen.lineWidth=issue.type==='spelling'?1.6:2.5;
      for(const rect of range.getClientRects()) {
        const x=rect.left-origin.left-editor.scrollLeft;
        const y=rect.top-origin.top-editor.scrollTop;
        const bottom=y+rect.height;
        if(bottom<0 || y>height || rect.width<1)continue;
        boxes.push({left:bounds.left+x,right:bounds.left+x+rect.width,top:bounds.top+y,
          bottom:bounds.top+bottom+4,issue});
        pen.beginPath();
        pen.moveTo(x,bottom+1);
        pen.lineTo(x+rect.width,bottom+1);
        pen.stroke();
      }
    }
  }
  function requestRedraw() {if(!frame)frame=requestAnimationFrame(redraw)}
  function closePopup() {popup.hidden=true}

  function schedule() {
    clearTimeout(timer);closePopup();
    issues=[];checkedSource='';requestRedraw();
    for(const button of counters.children)button.disabled=true;
    const request=++id;
    pending=null;
    if(!enabled || !editor.value)return;
    timer=setTimeout(()=>{
      toggle.title='Lokale Schreibprüfung läuft';
      document.dispatchEvent(new CustomEvent('manuscript-review',{detail:{running:true,issues:[],source:editor.value}}));
      pending={id:request,source:editor.value,languagetool:true,usePublic:isPublicLanguageTool(),dialect};
      startPending();
    },600);
  }
  function startPending() {
    if(running || !pending || !enabled)return;
    running=true;worker.postMessage(pending);pending=null;
  }

  function handleResult({data}) {
    if(data.selection) {
      const request=selections.get(data.id);
      if(request) {
        selections.delete(data.id);
        if(data.error)request.reject(new Error('Selection review failed'));
        else {const hidden=dismissed();request.resolve(data.issues.filter(i=>!hidden.has(signature(request.source,i))));}
      }
      return;
    }
    if(!data.partial){running=false;startPending();}
    if(data.id!==id || !enabled)return;
    if(data.error) {
      toggle.title='Lokale Schreibprüfung nicht verfügbar';
      toggle.textContent='Schreibprüfung · Fehler';
      return;
    }
    checkedSource=editor.value;
    const hidden=dismissed();
    const aiConnected=Boolean(window.manuscriptAiModel?.hasReady?.()||window.__manuscriptHasAi);
    const normalizeCmp=s=>String(s||'').replace(/\s+/g,' ').trim();
    issues=data.issues
      .map(issue=>{
        if(!issue)return null;
        const orig=checkedSource.slice(issue.start,issue.end);
        const origNorm=normalizeCmp(orig);
        const filteredReps=Array.isArray(issue.replacements)
          ? issue.replacements.filter(r=>{
              const val=typeof r==='string'?r:String(r?.value||r?.text||'');
              return val && normalizeCmp(val)!==origNorm;
            })
          : [];
        return {...issue,replacements:filteredReps};
      })
      .filter(issue=>{
        if(!issue||!appearance[issue.type])return false;
        if((issue.type==='style'||issue.type==='clarity')&&!aiConnected)return false;
        if((issue.type==='style'||issue.type==='clarity')&&Array.isArray(issue.replacements)&&issue.replacements.length===0&&/ersetzen|umformulieren|statt|besser:/i.test(String(issue.message||'')))return false;
        return !hidden.has(signature(checkedSource,issue)) && !isInDictionary(checkedSource,issue) && issue.start>=0 &&
          issue.end<=checkedSource.length && issue.start<issue.end;
      });
    const totals={spelling:0,grammar:0,style:0,clarity:0,consistency:0};
    let dialectCount=0;
    for(const issue of issues){
      if(isDialectIssue(issue)){dialectCount++;continue;}
      if(totals[issue.type]!=null)totals[issue.type]++;
    }
    if(activeFilter && activeFilter!=='dialect' && !totals[activeFilter])activeFilter='';
    toggle.textContent='Schreibprüfung';
    toggle.title=aiConnected
      ? ('Rot: '+totals.spelling+' Rechtschreibung · Blau: '+totals.grammar+' Grammatik · Ocker: '+totals.style+' Stil · Violett: '+totals.clarity+' Klarheit · Petrol: '+totals.consistency+' Konsistenz. Markierung anklicken.')
      : ('Rot: '+totals.spelling+' Rechtschreibung · Blau: '+totals.grammar+' Grammatik · Petrol: '+totals.consistency+' Konsistenz (Stil & Klarheit aktivieren sich, sobald ein KI-Modell verbunden ist).');
    const visibleEntries=Object.entries(appearance).filter(([type])=>aiConnected||(type!=='style'&&type!=='clarity'));
    const catButtons=visibleEntries.map(([type,scheme])=>{
      const button=document.createElement('button');
      button.type='button';button.dataset.reviewType=type;
      button.style.color=scheme.color;
      button.textContent=scheme.label+' '+totals[type];
      button.title='Alle Vorschläge für '+scheme.label+' ('+totals[type]+') anzeigen';
      button.setAttribute('aria-label',scheme.label+' ('+totals[type]+')');
      button.setAttribute('aria-pressed',String(activeFilter===type));
      button.disabled=!totals[type];
      button.addEventListener('click',()=>setCategoryFilter(type));
      return button;
    });
    const dialectBtn=document.createElement('button');
    dialectBtn.type='button';
    dialectBtn.dataset.reviewType='dialect';
    dialectBtn.className='review-dialect-tab-btn';
    dialectBtn.textContent=dialectCount?`UK / US ${dialectCount}`:'UK / US';
    dialectBtn.title='British / American English prüfen und im gesamten Manuskript angleichen';
    dialectBtn.setAttribute('aria-label',dialectCount?`British und American English (${dialectCount} Abweichungen)`:'British und American English');
    dialectBtn.setAttribute('aria-pressed',String(activeFilter==='dialect'));
    dialectBtn.addEventListener('click',()=>setCategoryFilter('dialect'));
    catButtons.push(dialectBtn);
    counters.replaceChildren(...catButtons);
    counters.hidden=false;
    requestRedraw();
    document.dispatchEvent(new CustomEvent('manuscript-review',{detail:{issues:issues.map(issue=>({...issue})),source:checkedSource,filter:activeFilter,aiConnected}}));
  }
  function reveal(issue){
    if(!issue)return;
    currentIssue=issue;
    closePopup();
    const quote=checkedSource?checkedSource.slice(issue.start,issue.end):editor.value.slice(issue.start,issue.end);
    if(window.manuscriptJumpToRange){
      window.manuscriptJumpToRange(issue.start,issue.end,issue.type||'style',quote);
      requestRedraw();
      return;
    }
    if(rich()?.active){
      rich().focusRange(issue.start,issue.end,true,issue.type||'style');
      return;
    }
    editor.focus({preventScroll:true});
    editor.setSelectionRange(issue.start,issue.end);
    const line=editor.value.slice(0,issue.start).split('\n').length;
    const lh=parseFloat(getComputedStyle(editor).lineHeight)||20;
    const targetTop=Math.max(0,line*lh - editor.clientHeight*0.32);
    try{editor.scrollTo({top:targetTop,behavior:'smooth'});}catch{editor.scrollTop=targetTop;}
    requestRedraw();
  }

  function focusIssueInSidebar(issue){
    if(!issue)return;
    currentIssue=issue;
    closePopup();
    document.dispatchEvent(new CustomEvent('manuscript-review-focus',{detail:{issue:{...issue}}}));
  }

  function jumpToIssue(type) {
    if(editor.value!==checkedSource)return;
    const matches=issues.filter(issue=>issue.type===type);
    const next=matches.find(issue=>issue.start>(currentIssue?.start??editor.selectionStart)) || matches[0];
    if(!next)return;
    focusIssueInSidebar(next);
    reveal(next);
  }
  function ensureWorker() {
    if(worker)return;
    worker=new Worker('/writing/grammar_worker.mjs',{type:'module'});
    worker.addEventListener('message',handleResult);
    worker.addEventListener('error',()=>{
      worker.terminate();worker=undefined;
      running=false;pending=null;
      for(const request of selections.values())request.reject(new Error('Selection review not available'));
      selections.clear();
      if(enabled) {
        toggle.title='Lokale Schreibprüfung nicht verfügbar';
        toggle.textContent='Schreibprüfung · Fehler';
      }
    });
  }
  function setEnabled(value) {
    enabled=value;
    toggle.setAttribute('aria-pressed',String(enabled));
    if(enabled)ensureWorker();
    else {
      toggle.textContent='Schreibprüfung';
      toggle.title='Schreibprüfung einschalten';
      counters.hidden=true;
    }
    schedule();
  }
  function inspect(source,start,end) {
    if(source===checkedSource)return Promise.resolve(issues);
    ensureWorker();
    return new Promise((resolve,reject)=>{
      const request=++selectionId;
      selections.set(request,{resolve,reject,source});
      worker.postMessage({id:request,source,selection:{start,end},dialect});
    });
  }

  function showIssue(event) {
    if(!enabled || editor.selectionStart!==editor.selectionEnd)return;
    const candidates=boxes.filter(({left,right,top,bottom})=>left<=event.clientX &&
      event.clientX<=right && top<=event.clientY && event.clientY<=bottom);
    const hit=candidates.sort((a,b)=>(a.right-a.left)-(b.right-b.left))[0];
    if(!hit){closePopup();return}
    focusIssueInSidebar(hit.issue);
  }
  async function applyReplacement(source,issue,replacement){
    if(editor.value!==source)return closePopup();
    closePopup();
    const delta=replacement.length-(issue.end-issue.start);
    const remaining=issues
      .filter(i=>i!==issue && !(i.start<issue.end && i.end>issue.start))
      .map(i=>i.start>=issue.end ? {...i,start:i.start+delta,end:i.end+delta} : i);
    if(rich()?.active){
      await rich().editMarkup({source,start:issue.start,end:issue.end},{start:issue.start,end:issue.end,text:replacement,position:issue.start+replacement.length});
    }else{
      editor.setRangeText(replacement,issue.start,issue.end,'end');
      editor.focus({preventScroll:true});
      editor.dispatchEvent(new Event('input',{bubbles:true}));
    }
    // Immediately prune accepted/overlapping cards and keep offsets aligned while background recheck runs
    checkedSource=editor.value;
    issues=remaining;
    requestRedraw();
    document.dispatchEvent(new CustomEvent('manuscript-review',{detail:{issues:issues.map(item=>({...item})),source:checkedSource,filter:activeFilter}}));
    document.dispatchEvent(new CustomEvent('manuscript-request-save',{detail:{reason:'writing-review-accept'}}));
  }

  function openIssue(issue,hit) {
    const source=checkedSource;
    currentIssue=issue;
    const heading=document.createElement('strong'), description=document.createElement('p');
    heading.textContent=issue.sentenceLevel?'Satzprüfung · '+appearance[issue.type].label:appearance[issue.type].label;
    heading.style.color=appearance[issue.type].color;
    description.textContent=issue.message;
    const repButtons=(issue.replacements||[]).map(replacement=>{
      const button=document.createElement('button');
      button.type='button';
      button.textContent=replacement||'Stelle entfernen';
      button.addEventListener('click',()=>applyReplacement(source,issue,replacement));
      return button;
    });
    popup.replaceChildren(heading,description,...repButtons);
    if(issue.sentenceLevel||!repButtons.length){
      const rewriteBtn=document.createElement('button');
      rewriteBtn.type='button';
      rewriteBtn.textContent='Satz überarbeiten';
      rewriteBtn.addEventListener('click',()=>{
        closePopup();
        if(window.manuscriptRewriteRange){
          window.manuscriptRewriteRange({start:issue.start,end:issue.end,text:source.slice(issue.start,issue.end)});
          return;
        }
        if(rich()?.active)rich().focusRange(issue.start,issue.end);
        else{editor.focus({preventScroll:true});editor.setSelectionRange(issue.start,issue.end);}
        document.getElementById('open-style')?.click();
      });
      popup.append(rewriteBtn);
    }
    for(const [label,action] of [['Weiter',()=>jumpToIssue(issue.type)],['Verwerfen',()=>{
      const ignored=dismissed();ignored.add(signature(source,issue));
      try{localStorage.setItem(dismissKey(),JSON.stringify([...ignored]));}catch{description.textContent='Verwerfen konnte nicht gespeichert werden.';return;}
      const remaining=issues.filter(i=>i!==issue);
      handleResult({data:{id,issues:remaining}});
      closePopup();jumpToIssue(issue.type);
    }]]){
      const b=document.createElement('button');b.type='button';b.textContent=label;b.onclick=action;popup.append(b);
    }
    popup.hidden=false;
    popup.style.left=Math.max(8,Math.min(hit.left,window.innerWidth-popup.offsetWidth-8))+'px';
    popup.style.top=Math.max(8,hit.bottom+popup.offsetHeight+8<=window.innerHeight?
      hit.bottom+4:hit.top-popup.offsetHeight-4)+'px';
  }

  toggle.addEventListener('click',()=>setEnabled(!enabled));
  editor.addEventListener('input',schedule);
  editor.addEventListener('scroll',()=>{closePopup();requestRedraw()});
  editor.addEventListener('click',showIssue);
  popup.addEventListener('pointerdown',event=>event.preventDefault());
  document.addEventListener('pointerdown',event=>{if(!popup.contains(event.target))closePopup()});
  document.addEventListener('keydown',event=>{if(event.key==='Escape')closePopup()});
  new ResizeObserver(requestRedraw).observe(editor);
  setEnabled(true);
  const wordProseEl=document.getElementById('word-prose');
  const openRichIssueAtPoint=event=>{
    if(!enabled||!rich()?.active)return;
    if(event.target.closest('button,a,.citation-link,.word-edit-object,.margin-note'))return;
    const sel=getSelection();
    if(sel&&!sel.isCollapsed)return;
    const pos=document.caretRangeFromPoint?.(event.clientX,event.clientY);
    if(!pos)return;
    const n=rich().offsetAt(pos.startContainer,pos.startOffset);
    if(n==null)return;
    const issue=issues.find(i=>i.start<=n && n<i.end);
    if(issue)focusIssueInSidebar(issue);
  };
  wordProseEl?.addEventListener('click',openRichIssueAtPoint);
  wordProseEl?.addEventListener('dblclick',openRichIssueAtPoint);
  function dismiss(issue){
    const ignored=dismissed();
    ignored.add(signature(checkedSource,issue));
    try{localStorage.setItem(dismissKey(),JSON.stringify([...ignored]));}catch{return;}
    const remaining=issues.filter(i=>i!==issue);
    handleResult({data:{id,issues:remaining}});
  }
  async function addToDictionary(rawWord){
    const clean=normalizeWordToken(rawWord);
    if(!clean||clean.length<2)return false;
    userDict.add(clean.toLowerCase());
    if(!userDictList.some(w=>w.toLowerCase()===clean.toLowerCase()))userDictList.push(clean);
    syncDictCache(userDictList);
    try{
      const res=await fetch('/api/dictionary',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({word:clean})});
      const d=await res.json().catch(()=>({}));
      if(d?.ok&&Array.isArray(d.words))syncDictCache(d.words);
    }catch{}
    const remaining=issues.filter(i=>!isInDictionary(checkedSource||editor.value,i));
    handleResult({data:{id,issues:remaining}});
    return true;
  }
  async function removeFromDictionary(rawWord){
    const clean=normalizeWordToken(rawWord);
    if(!clean)return false;
    syncDictCache(userDictList.filter(w=>w.toLowerCase()!==clean.toLowerCase()));
    try{
      const res=await fetch('/api/dictionary/'+encodeURIComponent(clean),{method:'DELETE'});
      const d=await res.json().catch(()=>({}));
      if(d?.ok&&Array.isArray(d.words))syncDictCache(d.words);
    }catch{}
    schedule();
    return true;
  }
  return {schedule,inspect,redraw:requestRedraw,reveal,dismiss,addToDictionary,removeFromDictionary,getDictionary:()=>userDictList.slice(),applyReplacement,setCategoryFilter,focusIssueInSidebar,isPublicLanguageTool,setPublicLanguageTool,setDialect,getDialect:()=>dialect,current:()=>issues.slice()};
}
