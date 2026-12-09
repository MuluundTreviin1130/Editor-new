import {request,writingSignature} from './authoring.mjs';

export function pdfSourceAnchor(source,quote){
  // Map display spacing, ligatures and TeX punctuation while keeping a source
  // index for each visible character. Ambiguous selections stay comments.
  function compact(value,tex){
    const chars=[],indexes=[],ends=[];
    const pattern=tex?/\\[,;! ]|\\[%&_#]|---?|~|\s+|./gs:/-\s*\n\s*|\s+|./gs;
    for(const m of value.matchAll(pattern)){
      let c=m[0];
      if(tex && c.startsWith('\\')&&c.length===2)c=/[,;! ]/.test(c[1])?' ':c[1];
      if(tex&&c==='~')c=' ';
      if(tex&&c==='--')c='–';
      if(tex&&c==='---')c='—';
      if(!tex&&c.startsWith('-')&&c.includes('\n'))continue;
      for(const char of c.normalize('NFKC')){
        if(/\s|\u00ad/.test(char))continue;
        chars.push(char);
        for(let i=0;i<char.length;i++){indexes.push(m.index);ends.push(m.index+m[0].length);}
      }
    }
    return {str:chars.join(''),indexes,ends};
  }
  const s=compact(source,true),q=compact(quote,false).str;
  if(q.length<4)return {};
  const at=s.str.indexOf(q);
  if(at<0||s.str.indexOf(q,at+1)>=0)return {};
  const start=s.indexes[at],end=s.ends[at+q.length-1];
  return {start,source_text:source.slice(start,end)};
}

export function installComments({documentKey,getAnchor,apply,hint}) {
  const el=id=>document.getElementById(id);
  const compose=el('note-compose'),box=el('note-text'),inbox=el('note-inbox'),list=el('note-list');
  const open=el('notes-open'),sendAll=el('notes-send'),sending=new Set();
  let draft=null;
  const prefix=()=>'manuscript.note:'+encodeURIComponent(documentKey())+':';
  const items=()=>Object.keys(localStorage).filter(k=>k.startsWith(prefix())).map(k=>JSON.parse(localStorage.getItem(k))).sort((a,b)=>a.created-b.created);
  function write(note){localStorage.setItem(prefix()+note.id,JSON.stringify(note));}
  function updateCount(){open.textContent='Kommentare ('+items().filter(n=>!n.response).length+')';}
  function capture(anchor=getAnchor()) {
    if(!anchor?.quote?.trim()){hint('Bitte zuerst eine Textstelle markieren.');return;}
    if(anchor.quote.length>12000){hint('Bitte eine kürzere Stelle markieren.');return;}
    draft={...anchor,id:crypto.randomUUID(),created:Date.now(),comment:'',audience:'team'};
    box.value='';el('note-quote').textContent=anchor.quote;el('note-error').textContent='';
    if(!compose.open)compose.show();
    box.focus();
  }
  function remember(){
    if(!draft)return true;
    try{
      draft.comment=box.value.trim();
      if(draft.comment)write(draft);else localStorage.removeItem(prefix()+draft.id);
      updateCount();el('note-error').textContent='';
      return true;
    }catch{el('note-error').textContent='Der lokale Speicher ist voll. Bitte den Kommentar vor dem Schließen kopieren.';return false;}
  }
  box.addEventListener('input',remember);
  const finish=()=>{if(remember()){compose.close();draft=null;}};
  function keep(audience){if(draft)draft.audience=audience;finish();}
  if(el('note-team')){
    el('note-team').onclick=()=>keep('team');
    el('note-ai').onclick=async()=>{
      if(!draft)return;
      draft.audience='ai';
      if(!remember())return;
      const note=draft;
      compose.close();draft=null;
      if(typeof window.manuscriptSendCommentToChat==='function'){
        await window.manuscriptSendCommentToChat(note,async(proposed)=>{
          if(!apply)return false;
          const ok=await apply(note,proposed);
          if(ok){note.applied=true;write(note);render();}
          return ok;
        });
        return;
      }
      showReply(note,true);
      await send(note);
    };
  }else el('note-done')?.addEventListener('click',finish);
  el('note-close')?.addEventListener('click',()=>{draft=null;compose.close();});
  const bar=el('note-bar');
  bar?.addEventListener('pointerdown',event=>{
    if(event.target.closest('button'))return;
    const origin=compose.getBoundingClientRect(),dx=event.clientX-origin.left,dy=event.clientY-origin.top;
    const move=ev=>{compose.style.left=Math.max(8,ev.clientX-dx)+'px';compose.style.top=Math.max(8,ev.clientY-dy)+'px';compose.style.right='auto';compose.style.bottom='auto';};
    const up=()=>{document.removeEventListener('pointermove',move);document.removeEventListener('pointerup',up);};
    document.addEventListener('pointermove',move);document.addEventListener('pointerup',up);
  });
  compose.addEventListener('cancel',e=>{e.preventDefault();finish();});
  box.addEventListener('keydown',e=>{if(e.key==='Enter'&&(e.ctrlKey||e.metaKey)){e.preventDefault();finish();}});
  function button(title,action){
    const b=document.createElement('button');b.type='button';b.textContent=title;b.onclick=action;return b;
  }
  async function send(note){
    if(sending.has(note.id)||note.response)return;
    sending.add(note.id);render();
    try{
      const data=await request('/comments','comment',{...note,review:true,model:document.querySelector('#ai-model')?.value||'codex'});
      note.response=data.response;delete note.error;
    }catch(e){note.error=e.message;}
    finally{sending.delete(note.id);write(note);render();showReply(note,false);}
  }
  function showReply(note,pending){
    const dock=el('ai-reply');
    if(!dock)return;
    dock.hidden=false;
    const answer=el('ai-answer'),replacement=el('ai-replacement'),applyButton=el('ai-apply');
    if(pending){answer.textContent='Die KI schreibt die Antwort …';replacement.textContent='';applyButton.hidden=true;return;}
    if(note.error){answer.textContent=note.error;replacement.textContent='';applyButton.hidden=true;return;}
    answer.textContent=note.response?.answer||'Die KI hat keine Antwort geschrieben.';
    replacement.textContent=note.response?.replacement?('Vorschlag: '+note.response.replacement):'';
    const proposed=note.response?.replacement;
    const usable=apply && proposed && !note.applied && writingSignature(note.source_text??note.quote)===writingSignature(proposed);
    applyButton.hidden=!usable;
    applyButton.onclick=async()=>{
      if(await apply(note,proposed)){note.applied=true;write(note);showReply(note,false);render();}
      else hint('Die Stelle ist inzwischen verändert oder mehrdeutig. Der Vorschlag bleibt bei den Kommentaren.');
    };
  }
  function render(){
    const all=items();list.replaceChildren();
    for(const n of all){
      const row=document.createElement('article'),q=document.createElement('blockquote'),t=document.createElement('p');
      q.textContent=n.quote;t.textContent=(n.audience==='ai'?'Für die KI: ':'Für Kollegen: ')+n.comment;row.append(q,t);
      if(n.response){
        const a=document.createElement('p');a.textContent=n.response.answer;row.append(a);
        const proposed=n.response.replacement;
        if(proposed){
          const p=document.createElement('p');p.textContent=proposed;row.append(p);
          if(apply && !n.applied && writingSignature(n.source_text??n.quote)===writingSignature(proposed))
            row.append(button('In Text übernehmen',async()=>{
              if(await apply(n,proposed)){n.applied=true;write(n);render();}
              else hint('Die Stelle ist inzwischen verändert oder mehrdeutig. Der Vorschlag bleibt im Posteingang.');
            }));
        }
      }else{
        if(n.audience!=='team'){
          const b=button(sending.has(n.id)?'Wird geprüft …':'An die KI senden',()=>send(n));
          b.disabled=sending.has(n.id);row.append(b);
        }
      }
      if(n.error){const e=document.createElement('p');e.textContent=n.error;row.append(e);}
      const remove=button('Entfernen',()=>{localStorage.removeItem(prefix()+n.id);render();});
      remove.disabled=sending.has(n.id);row.append(remove);list.append(row);
    }
    if(!all.length)list.textContent='Noch keine Kommentare gesammelt.';
    sendAll.disabled=!all.some(n=>(n.audience||'ai')==='ai'&&!n.response && !sending.has(n.id));updateCount();
  }
  sendAll.onclick=async()=>{for(const n of items().filter(n=>(n.audience||'ai')==='ai'&&!n.response))await send(n);};
  open.onclick=()=>{finish();render();inbox.showModal();};
  el('notes-copy').onclick=async()=>{
    try{
      const batch=items().filter(n=>!n.response);
      await navigator.clipboard.writeText(batch.map((n,i)=>(i+1)+'. '+n.comment+'\n'+(n.source_text||n.quote)).join('\n\n'));
      hint('Anmerkungen für den Chat kopiert.');
    }catch{hint('Die Zwischenablage ist nicht verfügbar.');}
  };
  el('notes-close').onclick=()=>inbox.close();
  el('note-selection').onclick=()=>capture();
  el('ai-reply-close')?.addEventListener('click',()=>{el('ai-reply').hidden=true;});
  window.addEventListener('storage',e=>{if(e.key?.startsWith(prefix()))render();});
  return {capture,updateCount,render};
}
