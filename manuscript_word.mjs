import {request,installAuthoring} from './authoring.mjs';
import {installComments} from './comments.mjs';
import {getDocument,GlobalWorkerOptions,TextLayer} from '/assets/legacy/build/pdf.min.mjs';

GlobalWorkerOptions.workerSrc='/assets/legacy/build/pdf.worker.min.mjs';
const el=id=>document.getElementById(id);
const hint=message=>{el('word-status').textContent=message;};
const sheet=el('word-sheet'), pageInput=el('word-page');
let session='', pdf, currentPage=1, renderTicket=0, exportTicket=0, connectionTicket=0;
const wordSessionKey='manuscript-word:connection';
const projectId=new URLSearchParams(location.search).get('doc')||'';
if(projectId){
  const original=window.fetch.bind(window);
  window.fetch=(url,options)=>{
    if(typeof url==='string'&&url.startsWith('/')){const dest=new URL(url,location.href);dest.searchParams.set('doc',projectId);url=dest.href;}
    return original(url,options);
  };
}
const action=(name,payload={},id=session)=>request('/word/'+name,'word-'+name,{session:id,...payload});
function listen(id,handler) {
  el(id).addEventListener('click',async event=>{
    const button=event.currentTarget;
    button.closest('details')?.removeAttribute('open');
    button.disabled=true;
    try { await handler(); }
    catch(error){hint(error.message);}
    finally {button.disabled=button.hasAttribute('data-bound')&&!session;}
  });
}
async function connect(mode) {
  if(mode==='open'){
    const picker=document.createElement('input');
    picker.type='file';picker.accept='.docx,.tex';
    picker.onchange=async()=>{
      const file=picker.files?.[0];
      if(!file)return;
      hint('Dokument wird konvertiert …');
      try{
        const base64=await new Promise((res,rej)=>{
          const r=new FileReader();
          r.onerror=()=>rej(new Error('Datei konnte nicht gelesen werden.'));
          r.onload=()=>res(String(r.result||''));
          r.readAsDataURL(file);
        });
        const uploaded=await request('/word/upload','word-upload',{filename:file.name,base64});
        bindDocument(uploaded);
        sessionStorage.setItem(wordSessionKey,JSON.stringify(uploaded));
        hint('Dokument „'+uploaded.name+'“ geladen ('+(uploaded.wordCount||0)+' Wörter).');
      }catch(error){hint(error.message);}
    };
    picker.click();
    return;
  }
  const ticket=++connectionTicket;
  hint('Verbinde Projekt …');
  const result=await action('connect',{mode});
  if(ticket!==connectionTicket)return;
  bindDocument(result);
  try {sessionStorage.setItem(wordSessionKey,JSON.stringify(result));} catch {}
  currentPage=1;
  await updatePreview().catch(()=>{el('word-empty').textContent='Verbunden. Klicke auf „LaTeX“ oder exportiere als .docx.';});
}
function bindDocument(result) {
  session=result.session;
  el('word-name').textContent=result.name;
  el('filepath').textContent=result.path || 'Web-Sitzung';
  notes.updateCount();
  document.querySelectorAll('[data-bound]').forEach(button=>{button.disabled=false;});
  el('word-nav').hidden=sheet.hidden=true;
  el('word-empty').hidden=false;el('word-empty').textContent='PDF wird geladen …';
}
async function updatePreview() {
  const id=session, ticket=++exportTicket;
  hint('Vorschau wird geladen …');
  const data=await action('export',{},id);
  const url='/word/preview.pdf?'+new URLSearchParams({session:id,revision:data.revision});
  const next=await getDocument({url,cMapUrl:'/assets/cmaps/',cMapPacked:true,
    standardFontDataUrl:'/assets/standard_fonts/',wasmUrl:'/assets/wasm/',isEvalSupported:false}).promise;
  if(id!==session||ticket!==exportTicket){await next.destroy();return;}
  const old=pdf;
  pdf=next;
  ++renderTicket;
  await old?.destroy();
  el('word-empty').hidden=true;el('word-nav').hidden=sheet.hidden=false;
  el('word-total').textContent='/ '+pdf.numPages;
  pageInput.max=pdf.numPages;
  await showPage(Math.min(currentPage,pdf.numPages));
  if(id===session&&ticket===exportTicket)hint('PDF aktuell');
}
async function showPage(number) {
  if(!pdf || !Number.isInteger(number) || number<1 || number>pdf.numPages)return;
  const ticket=++renderTicket;
  currentPage=number;pageInput.value=number;
  el('word-prev').disabled=number===1;el('word-next').disabled=number===pdf.numPages;
  const page=await pdf.getPage(number);
  if(ticket!==renderTicket)return;
  const raw=page.getViewport({scale:1});
  const viewport=page.getViewport({scale:Math.max(1.4,sheet.clientWidth/raw.width*devicePixelRatio)});
  const canvas=document.createElement('canvas');
  canvas.width=Math.ceil(viewport.width);canvas.height=Math.ceil(viewport.height);
  await page.render({canvas,viewport}).promise;
  if(ticket!==renderTicket)return;
  const layer=document.createElement('div');layer.className='textLayer';
  sheet.dataset.width=raw.width;sheet.style.aspectRatio=raw.width+'/'+raw.height;
  sheet.style.setProperty('--total-scale-factor',sheet.clientWidth/raw.width);
  sheet.replaceChildren(canvas,layer);
  const text=new TextLayer({textContentSource:page.streamTextContent(),container:layer,viewport:raw});
  await text.render();
}
new ResizeObserver(()=>{if(sheet.dataset.width)sheet.style.setProperty('--total-scale-factor',sheet.clientWidth/Number(sheet.dataset.width));}).observe(sheet);
for(const [id,step] of [['word-prev',-1],['word-next',1]]) {
  el(id).addEventListener('click',()=>showPage(currentPage+step).catch(error=>hint(error.message)));
}
pageInput.addEventListener('change',()=>{
  const page=Math.max(1,Math.min(pdf?.numPages||1,Number(pageInput.value)||1));
  showPage(page).catch(error=>hint(error.message));
});
sheet.addEventListener('dblclick',async event=>{
  try {
    const result=await action('goto',{page:currentPage,text:event.target.closest('.textLayer span')?.textContent||''});
    if(!result.foreground)hint('Die Stelle ist im verbundenen Word-Dokument markiert.');
  }
  catch(error){hint(error.message);}
});
for(const mode of ['active','open','new'])listen('word-'+mode,()=>connect(mode));
for(const op of ['save','save-as'])listen('word-'+op,async()=>{
  const res=await fetch('/project/export-docx',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'});
  if(!res.ok)throw Error('Export als .docx fehlgeschlagen.');
  const blob=await res.blob();
  const url=URL.createObjectURL(blob);
  const a=document.createElement('a');
  a.href=url;a.download=(el('word-name').textContent||'manuskript').replace(/[^a-z0-9äöüß_-]+/gi,'-').toLowerCase()+'.docx';
  document.body.append(a);a.click();a.remove();
  setTimeout(()=>URL.revokeObjectURL(url),4000);
  hint('Word-Datei (.docx) heruntergeladen.');
});
listen('word-close-file',async()=>{
  sessionStorage.removeItem(wordSessionKey);
  location.assign('/?closed=1'+(projectId?'&doc='+projectId:''));
});
el('native-to-tex').addEventListener('click',async event=>{
  if(!session)return;
  event.preventDefault();
  try{
    const result=await action('tex-project');sessionStorage.removeItem(wordSessionKey);
    location.assign('/?ansicht=manuskript&doc='+result.project);
  }catch(error){hint(error.message);}
});
listen('word-update',updatePreview);
listen('word-arrange',()=>action('arrange'));
for(const [id,op] of [['word-cite','citation'],['word-bibliography','bibliography'],['word-proof','proof']]) {
  listen(id,async()=>{hint('Dialog in Word geöffnet …');await action(op);hint('');});
}
async function selection() {
  const id=session, data=await action('selection',{},id);
  if(id!==session)throw Error('Das verbundene Dokument wurde gewechselt.');
  return {...data,id,source:data.text,start:0,end:data.text.length};
}
async function apply(snapshot,op,payload) {
  if(snapshot.id!==session)throw Error('Bitte die Auswahl im aktuellen Dokument erneut markieren.');
  await action(op,{anchor:snapshot.anchor,...payload},snapshot.id);
  hint('In Word übernommen. Die Vorschau lässt sich jetzt aktualisieren.');
  return true;
}
installAuthoring({prepareGit:async()=>{await action('save');return true;},word:{selection,git:(op,payload)=>action('git-'+op,payload),replace:(s,text)=>apply(s,'replace',{text}),
  table:(s,t)=>apply(s,'table',{caption:t.caption,cells:[t.columns,...t.rows.map(r=>r.cells)]})},
  hint,isSaved:()=>!!session,citationKeys:()=>[],reviewSelection:async(text,start,end)=>(await import('./grammar_worker.mjs')).review(text,start,end)});
for(const id of ['open-style','open-table','open-translation'])el(id).addEventListener('click',()=>el(id).closest('details').open=false);
const extra=el('word-extra'), list=el('word-alternatives'), note=el('word-note');
let extraAnchor;
function extraDialog(title,excerpt='') {
  el('word-extra-title').textContent=title;el('word-excerpt').textContent=excerpt;el('word-excerpt').hidden=!excerpt;
  el('word-extra-status').textContent='';list.replaceChildren();note.value='';
  note.hidden=el('word-add-note').hidden=true;extra.showModal();
}
el('word-close').addEventListener('click',()=>extra.close());
listen('word-comment',async()=>{
  extraAnchor=await selection();extraDialog('Kommentar in Word',extraAnchor.text);
  note.hidden=el('word-add-note').hidden=false;note.focus();
});
el('word-add-note').addEventListener('click',async event=>{
  const button=event.currentTarget;button.disabled=true;
  try {await apply(extraAnchor,'comment',{text:note.value});extra.close();}
  catch(error){el('word-extra-status').textContent=error.message;}
  finally{button.disabled=false;}
});
listen('word-thesaurus',async()=>{
  const s=await selection(), term=s.text.trim();
  if(!term || term.split(/\s+/).length>5){hint('Bitte ein Wort oder eine kurze Wortgruppe in Word markieren.');return;}
  extraDialog('Thesaurus',s.text);
  const options=await request('/thesaurus','thesaurus',{word:term,before:s.before,after:s.after});
  if(!extra.open)return;
  for (const option of options) {
    const button=document.createElement('button');button.textContent=option.word;button.title=option.meaning||'';
    button.addEventListener('click',async()=>{
      button.disabled=true;
      const replacement=/^[A-Z]/.test(term)?option.word.charAt(0).toUpperCase()+option.word.slice(1):option.word;
      try{await apply(s,'replace',{text:s.text.replace(term,replacement)});extra.close();}
      catch(error){el('word-extra-status').textContent=error.message;}
      finally{button.disabled=false;}
    });list.append(button);
  }
  if(!options.length)el('word-extra-status').textContent='Für diese Stelle gibt es keinen passenden Eintrag.';
});
listen('word-count',async()=>{
  hint('Wörter werden gezählt …');
  const data=await action('counts');
  hint('');extraDialog('Wortzahl');
  const summary=document.createElement('p');summary.textContent='Abstract '+data.abstract+' · Haupttext '+data.main;
  list.append(summary);
  for(const section of data.sections){
    const line=document.createElement('div');line.textContent=section.title+' · '+section.words;list.append(line);
  }
});
async function restoreDocument() {
  let last;
  try {last=JSON.parse(sessionStorage.getItem(wordSessionKey));} catch {}
  if(!last?.session)return;
  const ticket=connectionTicket;
  bindDocument(last);
  try {await updatePreview();}
  catch(error){
    if(ticket!==connectionTicket)return;
    try {sessionStorage.removeItem(wordSessionKey);} catch {}
    session='';
    el('word-name').textContent='Word und PDF';
    el('filepath').textContent='Kein Dokument verbunden';
    el('word-empty').textContent='Verbinde das gewünschte Dokument erneut mit der Vorschau.';
    document.querySelectorAll('[data-bound]').forEach(button=>{button.disabled=true;});
    hint(error.message);
  }
}
let noteAnchor;
const notes=installComments({documentKey:()=>el('filepath').textContent,getAnchor:()=>noteAnchor,hint});
el('note-selection').onclick=async()=>{
  try{const s=await selection();noteAnchor={kind:'word',quote:s.text};notes.capture(noteAnchor);}catch(error){hint(error.message);}
};
const requested=new URLSearchParams(location.search).get('choose');
if(['open','new'].includes(requested)){
  const u=new URL(location.href);u.searchParams.delete('choose');history.replaceState(null,'',u);
  connect(requested).catch(error=>hint(error.message));
}else restoreDocument();
for(const mode of ['active','open','new'])el('word-'+mode).disabled=false;
