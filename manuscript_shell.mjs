// Shell of the manuscript editor.
// It does not add a second set of tools: it takes the controls that the page
// already created (they keep their ids and their handlers) and arranges them in
// Word-like tabs, a side panel on the right and a status bar at the bottom.
import {escapeText} from './shared.mjs';
import * as tex from './latexsource.mjs';
import {installDialogs} from './shell_dialogs.mjs';
import {buildLocalStyleVariants} from './style_rules.mjs';

export const $=selector=>document.querySelector(selector);
export function el(tag,props={},...kids){
  const node=document.createElement(tag);
  for(const [key,value] of Object.entries(props)){
    if(key==='class')node.className=value;
    else if(key==='text')node.textContent=value;
    else if(key.startsWith('on'))node[key]=value;
    else if(key==='data')Object.assign(node.dataset,value);
    else if(value===true)node.setAttribute(key,'');
    else if(value!==false&&value!=null)node.setAttribute(key,value);
  }
  node.append(...kids.filter(kid=>kid!=null));
  return node;
}
export const button=(text,onclick,props={})=>el('button',{type:'button',text,onclick,...props});
export async function post(path,body={},action='svc'){
  const response=await fetch(path,{method:'POST',headers:{'Content-Type':'application/json','X-Editor-Action':action},body:JSON.stringify(body)});
  const data=await response.json().catch(()=>({}));
  if(!response.ok)throw Error(data.message||'Die Aktion ist nicht gelungen.');
  return data;
}
export async function get(path){
  const response=await fetch(path);
  const data=await response.json().catch(()=>({}));
  if(!response.ok)throw Error(data.message||'Die Abfrage ist nicht gelungen.');
  return data;
}

export function installShell(ctx){
  const {editor,shared,hint}=ctx;
  document.head.append(el('link',{rel:'stylesheet',href:'/writing/shell.css'}));
  document.body.classList.add('shell');
  const wordMode=()=>Boolean(shared?.active);
  // Put text into the manuscript: through the Word view when it is open, otherwise into the LaTeX box.
  const setSource=(next,position)=>{
    if(next===editor.value)return Promise.resolve(false);
    if(wordMode())return shared.patchSource(next,position);
    const now=editor.value;
    let start=0;while(start<now.length&&start<next.length&&now[start]===next[start])start++;
    let tail=0;while(tail<now.length-start&&tail<next.length-start&&now[now.length-1-tail]===next[next.length-1-tail])tail++;
    editor.setRangeText(next.slice(start,next.length-tail),start,now.length-tail,'end');
    editor.dispatchEvent(new Event('input',{bubbles:true}));
    return Promise.resolve(true);
  };
  const reveal=(start,end=start)=>{
    if(wordMode()){if(!shared.focusRange(start,end))shared.revealOffset(start);return;}
    editor.focus();editor.setSelectionRange(start,end);
    const line=editor.value.slice(0,start).split('\n').length,height=parseFloat(getComputedStyle(editor).lineHeight)||20;
    editor.scrollTop=Math.max(0,line*height-editor.clientHeight/2);
  };
  const api={...ctx,setSource,reveal,wordMode};

  // ------------------------------------------------------------ header
  const header=$('body > header');
  const titleRow=el('div',{id:'title-row'}),tabRow=el('div',{id:'tab-row',role:'tablist','aria-label':'Werkzeuge'}),ribbon=el('div',{id:'ribbon',role:'toolbar'});
  const saveChip=el('span',{id:'save-chip',role:'status'});
  titleRow.append($('.document'),saveChip,$('.editor-mode'));
  const take=(selector,label,title)=>{
    const node=typeof selector==='string'?$(selector):selector;
    if(!node)return null;
    if(label)node.textContent=label;
    if(title)node.title=title;
    return node;
  };
  const wordOnly=node=>{if(node)node.dataset.wordOnly='';return node;};
  const group=(name,...items)=>{
    const row=el('div',{class:'row'});
    row.append(...items.filter(Boolean));
    return row.childElementCount?el('div',{class:'group'},row,el('div',{class:'name',text:name})):null;
  };
  const undoButton=button('↶',()=>shared.undo(),{title:'Rückgängig (Strg+Z)','aria-label':'Rückgängig'});
  const redoButton=button('↷',()=>shared.redo(),{title:'Wiederholen (Strg+Y)','aria-label':'Wiederholen'});
  const zoomValue=el('span',{class:'zoom-value',text:'100 %'});
  let zoom=Number(localStorage.getItem('shell-zoom'))||1;
  const setZoom=value=>{
    zoom=Math.max(.6,Math.min(2,Math.round(value*10)/10));
    localStorage.setItem('shell-zoom',String(zoom));
    document.documentElement.style.setProperty('--zoom',String(zoom));
    zoomValue.textContent=Math.round(zoom*100)+' %';
  };
  setZoom(zoom);
  const main=$('body > main');
  const paneButton=(text,mode,title)=>button(text,()=>{
    main.classList.toggle('only-editor',mode==='text');main.classList.toggle('only-preview',mode==='pdf');
    for(const node of paneButtons)node.setAttribute('aria-pressed',String(node===paneButtons[['text','both','pdf'].indexOf(mode)]));
  },{title});
  const paneButtons=[paneButton('Nur Text','text','PDF ausblenden'),paneButton('Text und PDF','both','Text links, PDF rechts'),paneButton('Nur PDF','pdf','Text ausblenden')];
  paneButtons[1].setAttribute('aria-pressed','true');
  const dialogs=installDialogs(api);
  const citeLabel=$('#cite-style')?.closest('label');
  const trackButton=take('#track-toggle','Änderungen verfolgen','Ab jetzt jede Änderung festhalten');
  const tabs={
    Datei:[
      group('Dokument',take('[data-file="open"]','Öffnen','LaTeX-Datei öffnen'),take('[data-file="new"]','Neu','Neues LaTeX-Dokument'),
        take('#save-source','Speichern','Speichern (Strg+S)'),take('[data-file="save-as"]','Speichern unter'),take('[data-file="close"]','Schließen')),
      group('Word',take('[data-file="word-open"]','Word-Datei öffnen'),take('[data-file="word-new"]','Neues Word-Dokument'),take('#open-native','Als Word (.docx) laden')),
      group('Weitergeben',button('Exportieren',()=>dialogs.exportFiles(),{title:'Word, LaTeX und PDF in einen Ordner legen'}),
        button('Google Drive',()=>dialogs.cloud('gdrive'),{title:'Manuskripte mit Google Drive öffnen oder sichern'}),
        button('Cloud-Abgleich',()=>dialogs.cloud(),{title:'OneDrive, Dropbox, Google Drive oder GitHub'}),
        take('#github-connect','GitHub verbinden'),take('#open-github','Auf GitHub veröffentlichen')),
      group('Verlauf',take('#drafts','Lokale Entwürfe'),take('#reload','Neu laden')),
    ],
    Start:[
      group('Bearbeiten',wordOnly(undoButton),wordOnly(redoButton)),
      group('Schrift',wordOnly(take('#word-font')),wordOnly(take('#word-pt')),...[...document.querySelectorAll('[data-word-style]')].map(wordOnly)),
      group('Absatz',wordOnly(take('#word-block-style')),wordOnly(take('#word-paragraph-styles','Formatvorlagen'))),
      group('Liste',wordOnly(take('#word-list-kind')),wordOnly(take('[data-word-list]','Liste'))),
    ],
    'Einfügen':[
      group('Tabelle',wordOnly(take('[data-word-insert="table"]','Tabelle')),wordOnly(take('#word-draw-table','Tabelle zeichnen')),take('#open-table','Tabelle aus Text')),
      group('Bild und Formel',wordOnly(take('[data-word-insert="image"]','Bild hochladen','PNG oder JPEG vom Computer, aus dem Ordner oder aus dem Repository')),wordOnly(take('#word-formula','Formel'))),
      group('Text',wordOnly(take('[data-word-insert="footnote"]','Fußnote')),wordOnly(take('[data-word-insert="contents"]','Inhaltsverzeichnis','Verzeichnis einfügen oder einstellen, was darin steht')),
        take('#abbr-open','Abkürzungsverzeichnis'),wordOnly(take('#word-ack','Danksagung')),take('#front-open','Titelblatt')),
    ],
    Referenzen:[
      group('Zitieren',take('#open-zotero','Zitat aus Zotero'),citeLabel,take('#open-references','Zitierte Quellen'),take('#refresh-bibliography','Literaturverzeichnis aktualisieren')),
      group('Verweise',button('Querverweis',()=>dialogs.crossReference(),{title:'Verweis auf Abbildung, Tabelle, Formel oder Abschnitt'}),wordOnly(take('#eq-numbers','Formelnummern'))),
      group('Nachschlagen',button('Quelle suchen',()=>searchSources(),{title:'Markierten Satz mit Perplexity nach Quellen durchsuchen'}),
        button('Literatur suchen',()=>openLiterature(),{title:'OpenAlex, Crossref, Google Books, Google Scholar, Patents und Scopus'})),
    ],
    'Überprüfen':[
      group('Sprache',take('#spelling','Schreibprüfung'),take('#word-thesaurus','Thesaurus','Wort markieren, dann Synonyme zeigen'),take('#wording','Stelle prüfen','Markierten Satz prüfen und einen Vorschlag zum Übernehmen zeigen'),take('#open-style','Stil überarbeiten')),
      group('Übersetzen',take('#translate-tools')),
      group('Kommentare',take('#note-selection','Neuer Kommentar','Text markieren, dann kommentieren'),button('Alle Kommentare',()=>side.show('notes'))),
      group('Änderungen',trackButton,button('Änderungen ansehen',()=>side.show('changes'))),
      group('KI',button('KI-Chat',()=>side.show('chat'),{title:'Frage an das gewählte Modell, auch das lokale'})),
    ],
    Layout:[
      group('Spaltenlayout',
        button('1-spaltig',()=>applyColumns(1),{id:'col-one-btn',title:'Manuskript einspaltig formatieren (LaTeX & Word-Ansicht)'}),
        button('2-spaltig',()=>applyColumns(2),{id:'col-two-btn',title:'Manuskript zweispaltig formatieren (LaTeX & Word-Ansicht)'})),
      group('Zeitschriftenvorlage',take('#word-page-layout'),button('Übernehmen',()=>dialogs.applyTemplate(),{title:'Das Manuskript auf die gewählte Vorlage umstellen'}),
        button('Vorlage importieren',()=>dialogs.importTemplate(),{title:'Vorlage einer Zeitschrift als zip, cls oder tex einlesen'}),
        button('Zurücksetzen',()=>dialogs.resetTemplate(),{id:'template-reset',title:'Stand vor der Umstellung wiederherstellen',hidden:true})),
      group('PDF',take('#update','PDF aktualisieren'),button('Build-Protokoll',()=>dialogs.buildLog(),{title:'Ausgabe des letzten LaTeX-Laufs'})),
    ],
    Ansicht:[
      group('Bereiche',...paneButtons,take('#word-outline-toggle','Gliederung','Navigation und Abschnittsgliederung ein- oder ausblenden'),button('Seitenleiste',()=>side.toggle())),
      group('Spalten',
        button('1-/2-spaltig',()=>applyColumns(detectColumns(editor.value)===2?1:2),{id:'view-columns-toggle',title:'Zwischen 1-spaltigem und 2-spaltigem Layout wechseln'})),
      group('PDF',button('PDF erstellen',()=>$('#update')?.click(),{title:'PDF mit dem vorhandenen Compiler erstellen'}),
        button('PDF-Protokoll',()=>dialogs.buildLog(),{title:'Protokoll des letzten LaTeX-Laufs'}),take('#fix'),take('#jump')),
      group('Zoom',wordOnly(button('−',()=>setZoom(zoom-.1),{'aria-label':'Verkleinern'})),zoomValue,wordOnly(button('+',()=>setZoom(zoom+.1),{'aria-label':'Vergrößern'})),wordOnly(button('100 %',()=>setZoom(1)))),
    ],
  };
  const panels={};
  let currentTab=localStorage.getItem('shell-tab')||'Start';
  if(!tabs[currentTab])currentTab='Start';
  const openTab=name=>{
    currentTab=name;localStorage.setItem('shell-tab',name);
    for(const [key,node] of Object.entries(panels))node.hidden=key!==name;
    tabRow.querySelectorAll('[role=tab]').forEach(node=>node.setAttribute('aria-selected',String(node.dataset.tab===name)));
  };
  for(const [name,groups] of Object.entries(tabs)){
    const panel=el('div',{style:'display:contents'},...groups.filter(Boolean));
    panels[name]=panel;ribbon.append(panel);
    tabRow.append(button(name,()=>openTab(name),{role:'tab',data:{tab:name}}));
  }
  const findOpen=button('Suchen',()=>find.open(),{id:'find-open',title:'Suchen und Ersetzen (Strg+F)'});
  tabRow.append(el('span',{class:'spacer'}),findOpen);
  // A click on a tool must not take the cursor out of the text.
  ribbon.addEventListener('mousedown',event=>{if(event.target.closest('button'))event.preventDefault();});
  // Old menus closed themselves on click; the moved buttons no longer sit in a menu.
  header.replaceChildren(titleRow,tabRow,ribbon,...[...header.children].filter(node=>node!==titleRow));
  openTab(currentTab);

  // ------------------------------------------------------------ find and replace
  const find=(()=>{
    const input=el('input',{type:'search',placeholder:'Suchen','aria-label':'Suchen'});
    const replace=el('input',{type:'text',placeholder:'Ersetzen durch','aria-label':'Ersetzen durch'});
    const count=el('span',{class:'count',role:'status'});
    const scopeText=button('Text',()=>setScope('text'),{'aria-pressed':'true'}),scopePdf=button('PDF',()=>setScope('pdf'),{'aria-pressed':'false'});
    const caseBox=el('input',{type:'checkbox'});
    const bar=el('div',{class:'find-bar',hidden:true},input,button('↑',()=>step(-1),{title:'Vorheriger Treffer (Umschalt+Eingabe)'}),button('↓',()=>step(1),{title:'Nächster Treffer (Eingabe)'}),count,
      el('span',{class:'scope'},scopeText,scopePdf),el('label',{},caseBox,' Groß/klein'),replace,
      button('Ersetzen',()=>replaceOne()),button('Alle ersetzen',()=>replaceAll()),button('Schließen',()=>close(),{class:'quiet'}));
    header.append(bar);
    let scope='text',hits=[],at=-1;
    const setScope=next=>{scope=next;scopeText.setAttribute('aria-pressed',String(next==='text'));scopePdf.setAttribute('aria-pressed',String(next==='pdf'));
      replace.disabled=next==='pdf';run();};
    const clear=()=>{
      CSS.highlights?.delete('shell-find');CSS.highlights?.delete('shell-find-now');
      document.querySelectorAll('#pages .find-hit').forEach(node=>node.classList.remove('find-hit'));
    };
    const needle=()=>caseBox.checked?input.value:input.value.toLowerCase();
    const fold=text=>caseBox.checked?text:text.toLowerCase();
    function run(keep=false){
      clear();hits=[];
      const query=needle();
      if(query.length<2){count.textContent='';at=-1;return;}
      if(scope==='pdf'){
        hits=[...document.querySelectorAll('#pages .textLayer span')].filter(node=>fold(node.textContent).includes(query)).map(node=>({node}));
      }else if(wordMode()){
        const walker=document.createTreeWalker($('#word-prose'),NodeFilter.SHOW_TEXT,{acceptNode:node=>node.parentElement.closest('.object-tools,.item-mark,.heading-number,.shell-del,button,select')?NodeFilter.FILTER_REJECT:NodeFilter.FILTER_ACCEPT});
        let node;
        while((node=walker.nextNode())){
          const text=fold(node.data);let from=0,hit;
          while((hit=text.indexOf(query,from))>=0){
            const range=document.createRange();range.setStart(node,hit);range.setEnd(node,hit+query.length);
            hits.push({range});from=hit+query.length;
          }
        }
        if(globalThis.Highlight)CSS.highlights.set('shell-find',new Highlight(...hits.map(hit=>hit.range)));
      }else{
        const text=fold(editor.value);let from=0,hit;
        while((hit=text.indexOf(query,from))>=0){hits.push({start:hit,end:hit+query.length});from=hit+query.length;}
      }
      at=keep?Math.min(at,hits.length-1):hits.length?0:-1;
      show();
    }
    function show(){
      count.textContent=hits.length?(at+1)+' von '+hits.length:'kein Treffer';
      const hit=hits[at];
      if(!hit)return;
      if(hit.node){document.querySelectorAll('#pages .find-hit').forEach(node=>node.classList.remove('find-hit'));hit.node.classList.add('find-hit');hit.node.scrollIntoView({block:'center'});}
      else if(hit.range){
        if(globalThis.Highlight)CSS.highlights.set('shell-find-now',new Highlight(hit.range));
        (hit.range.startContainer.parentElement||$('#word-prose')).scrollIntoView({block:'center'});
      }else{
        editor.setSelectionRange(hit.start,hit.end);
        const line=editor.value.slice(0,hit.start).split('\n').length,height=parseFloat(getComputedStyle(editor).lineHeight)||20;
        editor.scrollTop=Math.max(0,line*height-editor.clientHeight/2);
      }
    }
    const step=by=>{if(!hits.length)return;at=(at+by+hits.length)%hits.length;show();};
    const offsets=hit=>hit.range?[shared.offsetAt(hit.range.startContainer,hit.range.startOffset),shared.offsetAt(hit.range.endContainer,hit.range.endOffset)]:[hit.start,hit.end];
    async function replaceOne(){
      const hit=hits[at];
      if(!hit||scope==='pdf')return;
      const [start,end]=offsets(hit);
      if(start==null||end==null||end<=start){hint('Diese Stelle liegt in einem Zitat, einer Formel oder einer Tabelle und wird nicht ersetzt.');step(1);return;}
      const text=wordMode()?escapeText(replace.value):replace.value;
      await setSource(editor.value.slice(0,start)+text+editor.value.slice(end),start+text.length);
      setTimeout(()=>run(true),wordMode()?250:0);
    }
    async function replaceAll(){
      if(!hits.length||scope==='pdf')return;
      const text=wordMode()?escapeText(replace.value):replace.value;
      const spans=hits.map(offsets).filter(([start,end])=>start!=null&&end!=null&&end>start).sort((a,b)=>b[0]-a[0]);
      let next=editor.value;
      for(const [start,end] of spans)next=next.slice(0,start)+text+next.slice(end);
      await setSource(next);
      hint(spans.length+' Stellen ersetzt.'+(spans.length<hits.length?' '+(hits.length-spans.length)+' Treffer in Zitaten, Formeln oder Tabellen blieben stehen.':''));
      setTimeout(()=>run(),wordMode()?250:0);
    }
    const close=()=>{bar.hidden=true;clear();};
    let timer;
    input.addEventListener('input',()=>{clearTimeout(timer);timer=setTimeout(()=>run(),150);});
    caseBox.addEventListener('change',()=>run());
    bar.addEventListener('keydown',event=>{
      if(event.key==='Escape'){event.preventDefault();close();}
      if(event.key==='Enter'&&event.target===input){event.preventDefault();step(event.shiftKey?-1:1);}
      if(event.key==='Enter'&&event.target===replace){event.preventDefault();replaceOne();}
    });
    document.addEventListener('manuscript-layout-rendered',()=>{if(!bar.hidden&&scope==='text')setTimeout(()=>run(true),0);});
    return {open(){
      bar.hidden=false;
      const marked=String(getSelection()||'').trim();
      if(marked&&marked.length<80&&!marked.includes('\n'))input.value=marked;
      input.focus();input.select();run();
    }};
  })();
  document.addEventListener('keydown',event=>{
    if((event.ctrlKey||event.metaKey)&&!event.altKey&&event.key.toLowerCase()==='f'){event.preventDefault();find.open();}
    if((event.ctrlKey||event.metaKey)&&!event.altKey&&event.key.toLowerCase()==='h'){event.preventDefault();find.open();}
  });

  // ------------------------------------------------------------ side panel
  const colors=['#2d7dd2','#e07a1f','#3c9d5d','#b0489a','#8a7a1c','#c0392b','#3aa7a0'];
  const colorOf=name=>{let sum=0;for(const ch of String(name||''))sum=(sum*31+ch.charCodeAt(0))%997;return colors[sum%colors.length];};
  let me=(localStorage.getItem('manuscript.reviewer')||'Ich').trim()||'Ich';
  let hasLocalLatex=false;
  get('/health').then(h=>{hasLocalLatex=Boolean(h?.compiler&&h.compiler!=='prebuilt');}).catch(()=>{});
  function detectColumns(sourceText){
    const src=String(sourceText||'');
    const m=/\\documentclass(?:\[([^\]]*)\])?\s*\{([^{}]+)\}/.exec(src);
    if(!m)return 1;
    const opts=(m[1]||'').split(',').map(o=>o.trim().toLowerCase()).filter(Boolean);
    const cls=m[2].trim();
    if(opts.includes('onecolumn'))return 1;
    if(opts.includes('twocolumn')||(cls==='elsarticle'&&opts.includes('5p')))return 2;
    if(cls==='IEEEtran'&&!opts.includes('onecolumn'))return 2;
    if(cls==='revtex4-2'&&opts.includes('reprint'))return 2;
    if(cls==='acmart'&&opts.includes('sigconf'))return 2;
    if(/\\begin\{multicols\}\s*\{2\}/.test(src))return 2;
    return 1;
  }
  function syncColumnsUi(cols=detectColumns(editor.value)){
    $('#col-one-btn')?.setAttribute('aria-pressed',String(cols===1));
    $('#col-two-btn')?.setAttribute('aria-pressed',String(cols===2));
    const vbtn=$('#view-columns-toggle');
    if(vbtn){
      vbtn.setAttribute('aria-pressed',String(cols===2));
      vbtn.textContent=cols===2?'2-spaltig':'1-spaltig';
    }
    $('#word-prose')?.classList.toggle('word-two-column',cols===2);
  }
  async function applyColumns(targetCols){
    const cols=Number(targetCols)===2?2:1;
    try{
      const res=await post('/svc/template-columns',{text:editor.value,columns:cols},'template-columns');
      if(res.text&&res.text!==editor.value){
        await setSource(res.text,0);
      }
      syncColumnsUi(res.columns||cols);
      if(hasLocalLatex){
        hint(cols+'-spaltig gesetzt. PDF wird aktualisiert …');
        ctx.saveAll?.().then(()=>$('#update')?.click()).catch(()=>{});
      }else{
        hint(cols+'-spaltiges Layout im Manuskript und in der Schreibansicht aktiv.');
      }
    }catch(error){hint(error.message);}
  }
  const side=(()=>{
    const aside=el('aside',{id:'side','aria-label':'Kommentare, Änderungen, Schreibprüfung und KI'});
    const tabsRow=el('div',{class:'side-tabs',role:'tablist'}),body=el('div',{class:'side-body'});
    const names={notes:'Kommentare',tasks:'Aufgaben',talk:'Team',changes:'Änderungen',review:'Prüfung',chat:'KI'};
    const tabButtons={},badges={},bodies={};
    for(const [key,label] of Object.entries(names)){
      badges[key]=el('span',{class:'badge'});
      tabButtons[key]=button(label,()=>show(key),{role:'tab'});tabButtons[key].append(badges[key]);
      bodies[key]=el('section',{class:'panel',hidden:true});
      tabsRow.append(tabButtons[key]);body.append(bodies[key]);
    }
    const toggleButton=button('›',()=>toggle(),{id:'side-toggle',title:'Seitenleiste ein- oder ausklappen'});
    tabsRow.append(toggleButton);
    aside.append(tabsRow,body);
    main.after(aside);
    let current=localStorage.getItem('shell-side')||'notes',open=localStorage.getItem('shell-side-open')!=='0';
    function paint(){
      aside.dataset.open=String(open);toggleButton.textContent=open?'›':'‹';
      for(const key of Object.keys(names)){bodies[key].hidden=key!==current;tabButtons[key].setAttribute('aria-selected',String(open&&key===current));}
    }
    function show(key){current=key;open=true;localStorage.setItem('shell-side',key);localStorage.setItem('shell-side-open','1');paint();document.dispatchEvent(new CustomEvent('shell-side',{detail:key}));}
    function toggle(){open=!open;localStorage.setItem('shell-side-open',open?'1':'0');paint();}
    paint();
    return {show,toggle,bodies,badges,get current(){return open?current:'';}};
  })();

  // KI-Chat: the existing chat moves into the panel; free and own services can be connected here.
  const chat=$('#ai-chat');
  if(chat){
    chat.hidden=false;side.bodies.chat.append(chat);
    const keyRow=el('div',{class:'key-row',hidden:true});
    const keyInput=el('input',{type:'password',placeholder:'Schlüssel einfügen',autocomplete:'off','aria-label':'Schlüssel'});
    const keySave=button('Verbinden',async()=>{
      const model=$('#ai-model');
      const name=model.value||model.selectedOptions[0]?.value;
      try{await post('/svc/key',{name,value:keyInput.value});keyInput.value='';await ctx.loadModels();enableAll();model.value=name;model.dispatchEvent(new Event('change'));hint('Verbunden.');}
      catch(error){hint(error.message);}
    });
    keyRow.append(keyInput,keySave);
    const ollamaRow=el('div',{class:'key-row',hidden:true,style:'flex-direction:column;align-items:stretch'});
    const ollamaHost=el('input',{type:'url',placeholder:'http://127.0.0.1:11434','aria-label':'Ollama-Host',value:'http://127.0.0.1:11434'});
    const ollamaModel=el('input',{type:'text',placeholder:'Modellname, z. B. llama3.2 oder qwen2.5','aria-label':'Ollama-Modell'});
    const ollamaSave=button('Ollama speichern',async()=>{
      try{
        if(ollamaHost.value.trim())await post('/svc/key',{name:'ollama_host',value:ollamaHost.value.trim()});
        if(ollamaModel.value.trim())await post('/svc/key',{name:'ollama_model',value:ollamaModel.value.trim()});
        await ctx.loadModels();enableAll();
        $('#ai-model').value='ollama';$('#ai-model').dispatchEvent(new Event('change'));
        hint('Ollama-Konfiguration gespeichert.');
      }catch(error){hint(error.message);}
    },{class:'primary'});
    ollamaRow.append(ollamaHost,ollamaModel,ollamaSave);

    const customRow=el('div',{class:'key-row',hidden:true,style:'flex-direction:column;align-items:stretch'});
    const customUrl=el('input',{type:'url',placeholder:'Basis-URL, z. B. https://api.mistral.ai/v1','aria-label':'OpenAI-kompatible Basis-URL'});
    const customModel=el('input',{type:'text',placeholder:'Modellname, z. B. mistral-small-latest','aria-label':'OpenAI-kompatibles Modell'});
    const customKey=el('input',{type:'password',placeholder:'API-Schlüssel (optional bei lokalem Endpunkt)',autocomplete:'off','aria-label':'API-Schlüssel'});
    const customSave=button('Endpunkt speichern',async()=>{
      try{
        await post('/svc/key',{name:'llm_base_url',value:customUrl.value.trim()});
        if(customModel.value.trim())await post('/svc/key',{name:'llm_model',value:customModel.value.trim()});
        if(customKey.value.trim())await post('/svc/key',{name:'llm_api_key',value:customKey.value.trim()});
        customKey.value='';
        await ctx.loadModels();enableAll();
        $('#ai-model').value='custom';$('#ai-model').dispatchEvent(new Event('change'));
        hint('Benutzerdefinierter Endpunkt gespeichert.');
      }catch(error){hint(error.message);}
    },{class:'primary'});
    customRow.append(customUrl,customModel,customKey,customSave);

    $('#ai-model-note').after(keyRow,ollamaRow,customRow);
    // Services that only miss a key stay selectable, so the key can be entered right here.
    let catalog=[];
    const enableAll=async()=>{
      try{catalog=(await get('/authoring/capabilities')).models||[];}catch{catalog=[];}
      for(const option of $('#ai-model').options){
        const model=catalog.find(item=>item.id===option.value);
        if(!model)continue;
        option.disabled=!(model.ready||model.needs_key||model.id==='ollama'||model.id==='custom');
        option.textContent=model.label+(model.ready?'':model.needs_key?' (Schlüssel fehlt)':' (konfigurieren)');
        option.dataset.note=model.note||'';
      }
      showKey();
    };
    const showKey=()=>{
      const id=$('#ai-model').value;
      const model=catalog.find(item=>item.id===id);
      keyRow.hidden=id==='ollama'||id==='custom'||!(model?.needs_key&&!model.ready);
      ollamaRow.hidden=id!=='ollama';
      customRow.hidden=id!=='custom';
      keyInput.placeholder=model?.id==='gemini'?'Gemini-Schlüssel von aistudio.google.com/apikey':'Schlüssel einfügen';
    };
    $('#ai-model').addEventListener('change',()=>{sessionStorage.setItem('shell-model-picked','1');showKey();});
    const how=el('p',{class:'muted',text:'Modell wählen und schreiben. Eingabe sendet, Umschalt+Eingabe macht eine neue Zeile. Das Modell sieht Titel und Abstract. Ein Schlüssel oder Host erscheint nur bei Bedarf.'});
    $('#ai-chat-text')?.before(how);
    const statusButton=$('#ai-chat-status');
    if(statusButton)statusButton.hidden=true;
    $('#ai-chat-text')?.addEventListener('keydown',event=>{
      if(event.key==='Enter'&&!event.shiftKey){event.preventDefault();$('#ai-chat-send')?.click();}
    });
    document.addEventListener('shell-side',async event=>{
      if(event.detail!=='chat')return;
      await enableAll();
      const local=catalog.find(item=>item.id==='ollama'&&item.ready);
      if(local&&!sessionStorage.getItem('shell-model-picked')){
        $('#ai-model').value='ollama';
        $('#ai-model').dispatchEvent(new Event('change'));
      }
    });
    setTimeout(enableAll,1500);
  }
  // Schreibprüfung: the list of suggestions lives in the panel instead of floating over the PDF.
  const reviewDock=$('#review-dock');
  if(reviewDock){
    const empty=el('p',{class:'empty',text:'Die Schreibprüfung ist aus. Einschalten unter Überprüfen › Schreibprüfung.'});
    const ltToggle=button('LanguageTool Online',()=>{
      const next=!window.manuscriptReview?.isPublicLanguageTool?.();
      window.manuscriptReview?.setPublicLanguageTool?.(next);
      ltToggle.setAttribute('aria-pressed',String(next));
      hint(next?'LanguageTool Online (gratis) für Grammatik & Stil aktiviert.':'LanguageTool Online ausgeschaltet (nur lokale Prüfung).');
    },{'aria-pressed':String(Boolean(window.manuscriptReview?.isPublicLanguageTool?.())),title:'Zusätzlich die kostenlose LanguageTool-Prüfung nutzen (sendet Textabschnitte zur Prüfung)'});
    const applyAllBtn=button('Alle eindeutigen anwenden',async()=>{
      const list=window.manuscriptReview?.current?.()||[];
      const candidates=list.filter(i=>i.replacements?.length===1).sort((a,b)=>b.start-a.start);
      const nonOverlapping=[];
      let lastStart=Infinity;
      for(const item of candidates){
        if(item.end<=lastStart){nonOverlapping.push(item);lastStart=item.start;}
      }
      if(!nonOverlapping.length){hint('Keine eindeutigen 1-Klick-Korrekturen offen.');return;}
      let next=editor.value;
      for(const item of nonOverlapping){
        next=next.slice(0,item.start)+item.replacements[0]+next.slice(item.end);
      }
      await setSource(next);
      hint(nonOverlapping.length+' Korrektur'+(nonOverlapping.length===1?'':'en')+' übernommen.');
    },{title:'Alle Korrekturen mit eindeutigem Vorschlag auf einmal übernehmen'});
    const actionsBar=el('div',{class:'review-actions-bar'},ltToggle,applyAllBtn);
    const jump=el('div',{class:'panel-head',hidden:true},el('span',{class:'muted',text:'Zur nächsten Fundstelle:'}));
    const legend=el('p',{class:'muted',hidden:true,text:'R Rechtschreibung · G Grammatik · S Stil'});
    side.bodies.review.append(actionsBar,jump,legend,empty,reviewDock);
    document.addEventListener('manuscript-review',event=>{
      ltToggle.setAttribute('aria-pressed',String(Boolean(window.manuscriptReview?.isPublicLanguageTool?.())));
      const pack=event.detail,issues=Array.isArray(pack)?pack:(pack?.issues||[]);
      const counts=$('.review-counts');
      if(counts&&counts.parentElement!==jump)jump.append(counts);
      jump.hidden=legend.hidden=!counts||!issues.length;
      const on=$('#spelling')?.getAttribute('aria-pressed')==='true',total=issues.length;
      side.badges.review.textContent=on&&total?String(total):'';
      empty.hidden=on&&total>0;
      empty.textContent=on?'Keine Auffälligkeiten gefunden. Einen Satz markieren und „Stil überarbeiten“ wählen holt direkte Formulierungs-Varianten.':'Die Schreibprüfung ist aus. Einschalten unter Überprüfen › Schreibprüfung.';
    });
  }

  // Comments and tracked changes are kept in one file next to the manuscript
  // (<name>.review.json), so colleagues working on the same folder see them too.
  let reviewLoaded=false,reviewTimer,tasksApi={all:()=>[]},talkApi={all:()=>[]},talkHold=0;
  const queueReview=()=>{
    clearTimeout(reviewTimer);
    reviewTimer=setTimeout(()=>{
      if(!reviewLoaded||ctx.closed)return;
      post('/svc/review',{notes:notes.all(),changes:track.stored(),tasks:tasksApi.all(),talk:talkApi.all()}).catch(error=>hint('Kommentare, Aufgaben und das Gespräch konnten nicht neben dem Manuskript abgelegt werden: '+error.message));
    },800);
  };
  async function tellChannel(channel,text){
    const route=channel==='webhook'?'/svc/webhook':'/svc/slack';
    try{await post(route,{text});}
    catch(error){if(!/Webhook/i.test(error.message))hint(error.message);}
  }
  async function tellOptionalChannels(text){
    try{
      const caps=await get('/authoring/capabilities');
      if(caps.slack)await tellChannel('slack',text);
      if(caps.webhook)await tellChannel('webhook',text);
    }catch{}
  }
  async function searchSources(){
    const marked=String(getSelection()||'').replace(/\s+/g,' ').trim();
    if(marked.length<12){hint('Markiere einen Satz. Dann prüft Perplexity die Aussage und legt gefundene Quellen in Zotero ab.');return;}
    side.show('chat');
    const log=$('#ai-chat-log');
    const say=text=>{const line=document.createElement('p');line.textContent=text;log.append(line);line.scrollIntoView({block:'end'});};
    let ready=false;
    try{ready=Boolean((await get('/authoring/capabilities')).perplexity);}catch{}
    if(!ready){
      say('Für den Faktencheck fehlt der Perplexity-Schlüssel von perplexity.ai/settings/api. Er gilt nur fürs Nachschlagen.');
      const input=el('input',{type:'password',placeholder:'Perplexity-Schlüssel einfügen','aria-label':'Perplexity-Schlüssel'});
      const row=el('div',{class:'key-row'},input,button('Verbinden',async()=>{
        try{await post('/svc/key',{name:'perplexity',value:input.value});input.value='';row.remove();say('Perplexity ist verbunden. Markiere den Satz noch einmal und wähle Quelle suchen.');}
        catch(error){say(error.message);}
      }));
      log.append(row);
      return;
    }
    say('Prüfe die markierte Aussage …');
    try{
      const data=await post('/authoring/generate',{feature:'sources',model:'perplexity',text:'Prüfe diese Aussage aus dem Manuskript und nenne nur Quellen, die die Suche wirklich liefert.\n\n'+marked.slice(0,1800)},'generate-selection');
      say(data.answer||'Keine Einschätzung.');
      const sources=Array.isArray(data.sources)?data.sources.filter(item=>typeof item?.url==='string'&&item.url.startsWith('http')):[];
      if(!sources.length){say('Perplexity hat keine ablegebare Adresse geliefert. Es wurde nichts in Zotero geschrieben.');return;}
      const box=el('div',{class:'card'});
      box.append(el('div',{class:'meta'},el('b',{text:'Gefundene Quellen'})));
      for(const source of sources){
        const line=el('div',{class:'tools'});
        line.append(el('a',{href:source.url,target:'_blank',rel:'noreferrer',text:source.title||source.url}),
          button('In Zotero',async()=>{
            try{const saved=await post('/zotero/save',{items:[source]},'save-zotero-sources');hint(saved.saved+' Quelle in Zotero abgelegt.');}
            catch(error){hint(error.message);}
          }));
        box.append(line);
      }
      box.append(button('Alle in Zotero',async()=>{
        try{const saved=await post('/zotero/save',{items:sources},'save-zotero-sources');hint(saved.saved+' Quellen in Zotero abgelegt.');}
        catch(error){hint(error.message);}
      },{class:'primary'}));
      log.append(box);
      box.scrollIntoView({block:'end'});
    }catch(error){say(modelNotice(error.message));}
  }
  function openLiterature(){
    const dialog=el('dialog');
    dialog.append(el('h2',{text:'Literatur & Patente suchen'}));
    const query=el('input',{type:'search',placeholder:'Titel, Autor, Thema oder Patent …','aria-label':'Suchbegriff'});
    const marked=String(getSelection()||'').replace(/\s+/g,' ').trim();
    if(marked.length>=3&&marked.length<180)query.value=marked;
    const linksBar=el('div',{class:'lit-links'});
    const list=el('div');
    const scopusBox=el('div',{hidden:true});
    const scopusKey=el('input',{type:'password',placeholder:'Scopus-Schlüssel','aria-label':'Scopus-Schlüssel',autocomplete:'off'});
    scopusBox.append(scopusKey,button('Speichern',async()=>{
      try{await post('/svc/key',{name:'scopus',value:scopusKey.value});scopusKey.value='';scopusBox.hidden=true;hint('Scopus-Schlüssel gespeichert.');}
      catch(error){hint(error.message);}
    }));
    const paintQuickLinks=(term,serverLinks)=>{
      const q=encodeURIComponent(term||'');
      const items=Array.isArray(serverLinks)&&serverLinks.length?serverLinks:[
        {label:'Google Scholar',url:'https://scholar.google.com/scholar?q='+q},
        {label:'Google Patents',url:'https://patents.google.com/?q='+q},
        {label:'Google Books',url:'https://books.google.com/books?q='+q},
      ];
      linksBar.replaceChildren(
        ...(term.length>=2?items.map(link=>el('a',{class:'lit-link',href:link.url,target:'_blank',rel:'noopener noreferrer',text:link.label+' ↗'})):[]),
        button('BibTeX manuell einfügen',()=>{
          dialog.close();
          $('#open-references')?.click();
          setTimeout(()=>{
            const refDialog=$('#reference-dialog');
            const details=refDialog?.querySelector('details');
            if(details){details.open=true;details.querySelector('textarea')?.focus();}
          },150);
        }));
    };
    paintQuickLinks(query.value.trim());
    async function run(){
      const term=query.value.trim();
      paintQuickLinks(term);
      if(term.length<3){list.textContent='Bitte mindestens drei Zeichen eingeben.';return;}
      list.textContent='Suche in OpenAlex, Crossref und Google Books …';
      try{
        const data=await post('/literature/search',{query:term},'search-literature');
        paintQuickLinks(term,data.links);
        scopusBox.hidden=data.scopus!=='missing';
        const hits=Array.isArray(data.hits)?data.hits:[];
        list.replaceChildren();
        if(data.note)list.append(el('p',{class:'muted',text:data.note}));
        if(data.scopus&&data.scopus!=='ok'&&data.scopus!=='missing')list.append(el('p',{class:'muted',text:data.scopus}));
        if(!hits.length)list.append(el('p',{class:'empty',text:'Keine Treffer in den direkt abgefragten Datenbanken.'}));
        for(const hit of hits){
          const card=el('article',{class:'card'});
          card.append(el('div',{class:'text',text:hit.title||''}),el('div',{class:'muted',text:[hit.authors,hit.year,hit.source,hit.doi?'DOI: '+hit.doi:''].filter(Boolean).join(' · ')}));
          const tools=el('div',{class:'tools'});
          tools.append(button('In .bib übernehmen',async event=>{
            const btn=event.currentTarget;btn.disabled=true;
            try{
              const saved=await post('/references/add',{title:hit.title,authors:hit.authors,year:hit.year,source:hit.source,doi:hit.doi,url:hit.url},'add-to-bib');
              btn.textContent='In .bib ('+saved.key+')';
              hint('Eintrag '+saved.key+' zu references.bib hinzugefügt.');
            }catch(error){btn.disabled=false;hint(error.message);}
          },{class:'primary'}));
          if(typeof hit.url==='string'&&hit.url.startsWith('http'))tools.append(button('In Zotero',async()=>{
            try{const saved=await post('/zotero/save',{items:[{title:hit.title,url:hit.url}]},'save-zotero-sources');hint(saved.saved+' Quelle in Zotero abgelegt.');}
            catch(error){hint(error.message);}
          }));
          card.append(tools);
          list.append(card);
        }
      }catch(error){list.textContent=error.message;}
    }
    dialog.append(el('div',{class:'panel-head'},query,button('Suchen',run,{class:'primary'})),linksBar,scopusBox,list,
      el('div',{class:'actions'},button('Schließen',()=>dialog.close(),{class:'primary'})));
    query.addEventListener('input',()=>paintQuickLinks(query.value.trim()));
    query.addEventListener('keydown',event=>{if(event.key==='Enter'){event.preventDefault();run();}});
    document.body.append(dialog);
    dialog.addEventListener('close',()=>dialog.remove());
    dialog.showModal();
    query.focus();
  }
  function modelNotice(message,status){
    const text=String(message||'');
    if(status===429||/429|quota|resource_exhausted|exceeded your current quota/i.test(text)){
      const detail=text.replace(/AIza[0-9A-Za-z_\-]{8,}/g,'').replace(/Bearer\s+\S+/gi,'').replace(/\s+/g,' ').trim().slice(0,220);
      return detail.startsWith('Das Kontingent')?detail:('Das Kontingent dieses Modells ist aufgebraucht.'+(detail?' '+detail:'')).trim();
    }
    return text||'Das Modell hat nicht geantwortet.';
  }
  let rightClickTarget=null;
  function passage(scope,contextHint=null){
    const current=shared.currentBlock?.();
    const sel=shared.currentSelection?.();
    const block=current||((contextHint?.block&&contextHint.block.kind!=='object'&&contextHint.block.kind!=='label')?contextHint.block:null);
    const value=editor.value;
    if(!block||block.kind==='object'||block.kind==='label'){
      const marked=String(getSelection()||'').replace(/\s+/g,' ').trim();
      return marked.length>8?{start:editor.selectionStart,end:editor.selectionEnd,text:value.slice(editor.selectionStart,editor.selectionEnd)||marked}:null;
    }
    if(scope==='paragraph')return {start:block.start,end:block.end,text:value.slice(block.start,block.end)};
    const hintOffset=contextHint?.offset!=null&&contextHint.offset>=block.start&&contextHint.offset<=block.end?contextHint.offset:null;
    const from=sel&&sel.start>=block.start&&sel.start<=block.end?sel.start:(hintOffset??block.start);
    const to=sel&&sel.end>from&&sel.end<=block.end?sel.end:from;
    if(to>from&&value.slice(from,to).trim().length>8)return {start:from,end:to,text:value.slice(from,to)};
    let left=block.start;
    for(let i=from-1;i>=block.start;i--){
      if(/[.!?]/.test(value[i])&&/\s/.test(value[i+1]||' ')){left=i+1;break;}
    }
    let right=block.end;
    for(let i=Math.max(from,to);i<block.end;i++){
      if(/[.!?]/.test(value[i])){right=i+1;break;}
    }
    const text=value.slice(left,right);
    return text.trim().length>8?{start:left,end:right,text}:null;
  }
  async function rewritePassage(scope,contextHint=rightClickTarget){
    wordMenu.hidden=true;
    const range=passage(scope,contextHint);
    side.show('review');
    const dock=$('#review-dock');
    if(!dock)return;
    dock.hidden=false;
    const statusCard=el('article',{class:'card style','data-variant-card':'1'});
    const statusTitle=el('div',{class:'text',text:scope==='paragraph'?'Absatz wird stilistisch analysiert …':'Satz wird stilistisch analysiert …'});
    statusCard.append(statusTitle);dock.prepend(statusCard);
    if(!range?.text?.trim()){statusTitle.textContent='Kein Satz an dieser Stelle.';return;}
    const renderVariantCards=(variants,sourceLabel,perKeySource={})=>{
      statusCard.remove();
      const labels=[['concise','Straffer'],['plain','Verständlicher'],['academic','Akademisch']];
      const seen=new Set([range.text.trim()]);
      let created=0;
      for(const [key,label] of labels){
        const text=typeof variants?.[key]==='string'?variants[key].trim().replace(/^```(?:latex|tex)?\s*|```$/g,''):'';
        if(!text||seen.has(text))continue;
        seen.add(text);
        created++;
        const card=el('article',{class:'card style','data-variant-card':'1'});
        card.append(
          el('div',{class:'meta'},el('b',{text:label}),el('span',{text:perKeySource[key]||sourceLabel})),
          el('div',{class:'diff-orig',text:range.text.trim()}),
          el('div',{class:'diff-new',text}),
          el('div',{class:'tools'},
            button('Übernehmen',async()=>{
              if(editor.value.slice(range.start,range.end)!==range.text){hint('Der Text hat sich geändert. Den Satz erneut überarbeiten.');return;}
              if(wordMode()){
                await shared.editMarkup({source:editor.value,start:range.start,end:range.end},{start:range.start,end:range.end,text,position:range.start+text.length});
              }else{
                await setSource(editor.value.slice(0,range.start)+text+editor.value.slice(range.end),range.start+text.length);
              }
              card.remove();
              hint('Vorschlag („'+label+'“) übernommen.');
            },{class:'primary'}),
            button('Ignorieren',()=>card.remove())));
        dock.prepend(card);
      }
      return created;
    };
    try{
      const caps=await get('/authoring/capabilities').catch(()=>({models:[]}));
      const models=Array.isArray(caps.models)?caps.models:[];
      const picked=$('#ai-model')?.value||'';
      const chosen=models.find(m=>m.id===picked&&m.ready)||models.find(m=>m.ready)||null;
      const localVariants=buildLocalStyleVariants(range.text);
      let variants={...localVariants};
      let sourceLabel='Lokale Stilprüfung';
      const perKeySource={};
      if(chosen){
        sourceLabel=chosen.label||chosen.id;
        try{
          const data=await post('/authoring/generate',{feature:'style',model:chosen.id,text:range.text},'generate-selection');
          let ai={};
          if(data&&(data.concise||data.plain||data.academic))ai=data;
          else if(typeof data?.answer==='string'){
            try{ai=JSON.parse(data.answer);}catch{ai={concise:data.answer};}
          }else if(data?.suggestion)ai={concise:data.suggestion};
          const resolvedSource=data?._source==='local'?'Lokale Stilprüfung':sourceLabel;
          const merged={};
          for(const key of ['concise','plain','academic']){
            const aiText=typeof ai[key]==='string'?ai[key].trim():'';
            if(aiText&&aiText!==range.text.trim()){
              merged[key]=aiText;
              perKeySource[key]=resolvedSource;
            }else if(localVariants[key]){
              merged[key]=localVariants[key];
              perKeySource[key]='Lokale Stilprüfung';
            }
          }
          variants=merged;
        }catch{
          variants=localVariants;
          sourceLabel='Lokale Stilprüfung';
        }
      }
      const count=renderVariantCards(variants,sourceLabel,perKeySource);
      if(!count){
        const fallback=el('article',{class:'card style','data-variant-card':'1'});
        fallback.append(
          el('div',{class:'text',text:'Bitte mindestens einen vollständigen Satz (ab 4 Wörtern) markieren oder im Reiter „KI“ Ollama / Codex / Gemini verbinden.'}),
          el('div',{class:'tools'},
            button('Stil-Dialog öffnen',()=>{fallback.remove();$('#open-style')?.click();}),
            button('Schließen',()=>fallback.remove())));
        dock.prepend(fallback);
      }
    }catch(error){statusTitle.textContent=modelNotice(error.message);}
  }
  function askModel(){
    wordMenu.hidden=true;
    const range=passage('sentence',rightClickTarget);
    const text=(range?.text||String(getSelection()||'')).replace(/\s+/g,' ').trim();
    if(text.length<3){hint('Markiere einen Satz.');return;}
    side.show('chat');
    const box=$('#ai-chat-text');
    if(box)box.value=text;
    $('#ai-chat-send')?.click();
  }
  const wordMenu=el('div',{id:'word-menu',hidden:true,role:'menu'});
  document.body.append(wordMenu);
  document.addEventListener('pointerdown',event=>{if(!wordMenu.hidden&&!wordMenu.contains(event.target))wordMenu.hidden=true;});
  $('#word-prose')?.addEventListener('contextmenu',event=>{
    if(!document.body.classList.contains('word-mode'))return;
    event.preventDefault();
    const row=event.target?.closest?.('[data-block]');
    const blockIdx=row?Number(row.dataset.block):-1;
    let offset=null;
    const docRange=document.caretRangeFromPoint?.(event.clientX,event.clientY);
    if(docRange&&shared.offsetAt){
      try{offset=shared.offsetAt(docRange.startContainer,docRange.startOffset);}catch{}
    }
    const targetSnap={block:blockIdx>=0?(shared.layout?.[blockIdx]||null):null,offset};
    rightClickTarget=targetSnap;
    wordMenu.replaceChildren(
      button('Satz überarbeiten',()=>rewritePassage('sentence',targetSnap)),
      button('Absatz überarbeiten',()=>rewritePassage('paragraph',targetSnap)),
      button('Mit dem gewählten Modell fragen',()=>askModel()));
    wordMenu.hidden=false;
    wordMenu.style.left=Math.max(8,Math.min(event.clientX,window.innerWidth-230))+'px';
    wordMenu.style.top=Math.max(8,Math.min(event.clientY,window.innerHeight-140))+'px';
  });

  // ------------------------------------------------------------ comments
  const notes=(()=>{
    const panel=side.bodies.notes;
    const list=el('div');
    const emptyText='Noch keine Kommentare. Text markieren und „Neuer Kommentar“ wählen – funktioniert direkt im Dokument, ganz ohne Slack.';
    let filterMode='all',slackReady=false,webhookReady=false;

    const datalist=el('datalist',{id:'reviewer-names'});
    const authorInput=el('input',{type:'text',list:'reviewer-names',value:me,placeholder:'Ihr Name / Rolle','aria-label':'Verfasser für Kommentare und Antworten'});
    const refreshReviewerNames=async()=>{
      const names=new Set([me,'Reviewer','Co-Autor']);
      for(const m of String(editor.value||'').matchAll(/\\author(?:\[[^\]]*\])?\{([^}]+)\}/g)){
        const clean=m[1].replace(/\\corref\{[^}]*\}/g,'').replace(/\\[a-zA-Z]+\{([^}]*)\}/g,'$1').replace(/[{}]/g,'').trim();
        if(clean)names.add(clean);
      }
      try{
        const people=await get('/svc/people');
        for(const p of Array.isArray(people)?people:[])if(p?.name)names.add(p.name);
      }catch{}
      datalist.replaceChildren(...[...names].map(n=>el('option',{value:n})));
    };
    const setReviewer=val=>{
      me=(String(val||'').trim()||'Ich').slice(0,60);
      localStorage.setItem('manuscript.reviewer',me);
    };
    authorInput.onchange=()=>{setReviewer(authorInput.value);authorInput.value=me;talkApi?.paint?.();};
    const reviewerRow=el('div',{class:'note-reviewer-row'},el('label',{text:'Verfasser:'},authorInput),datalist);

    const filterBtns={
      all:button('Alle',()=>{filterMode='all';paint();}),
      open:button('Offen',()=>{filterMode='open';paint();}),
      resolved:button('Erledigt',()=>{filterMode='resolved';paint();}),
    };
    const filterRow=el('div',{class:'note-filter-row'},filterBtns.all,filterBtns.open,filterBtns.resolved);

    // Collapsible optional integrations & universal sharing drawer (E-Mail, Markdown, JSON, optional Slack/Webhook)
    const slackInput=el('input',{type:'password',placeholder:'Optional: Slack-Webhook einfügen',autocomplete:'off','aria-label':'Slack-Webhook'});
    const slackStatus=el('p',{class:'muted',text:'Slack ist optional und derzeit nicht verbunden.'});
    const slackConnect=button('Verbinden',async()=>{
      try{await post('/svc/key',{name:'slack',value:slackInput.value});slackInput.value='';await refreshChannels();paint();hint('Slack verbunden (nur bei Klick auf „An Slack“).');}
      catch(error){hint(error.message);}
    });
    const slackDisc=button('Trennen',async()=>{
      try{await post('/svc/key',{name:'slack',value:''});await refreshChannels();paint();hint('Slack-Verbindung getrennt.');}
      catch(error){hint(error.message);}
    },{class:'quiet',hidden:true});
    const slackRow=el('div',{class:'key-row'},slackInput,slackConnect);

    const webhookInput=el('input',{type:'url',placeholder:'Optional: Teams / Discord / Mattermost Webhook-URL',autocomplete:'off','aria-label':'Team-Webhook-URL'});
    const webhookStatus=el('p',{class:'muted',text:'Alternativer Kanal-Webhook (z. B. MS Teams, Discord, Mattermost) ist optional.'});
    const webhookConnect=button('Verbinden',async()=>{
      try{await post('/svc/key',{name:'webhook',value:webhookInput.value});webhookInput.value='';await refreshChannels();paint();hint('Kanal-Webhook verbunden.');}
      catch(error){hint(error.message);}
    });
    const webhookDisc=button('Trennen',async()=>{
      try{await post('/svc/key',{name:'webhook',value:''});await refreshChannels();paint();hint('Kanal-Webhook getrennt.');}
      catch(error){hint(error.message);}
    },{class:'quiet',hidden:true});
    const webhookRow=el('div',{class:'key-row'},webhookInput,webhookConnect);

    const mailLink=el('a',{class:'note-share-link',text:'Per E-Mail teilen',href:'mailto:'});
    const importInput=el('input',{type:'file',accept:'.json',hidden:true});
    const formatMarkdown=items=>{
      const name=$('#filename')?.textContent||'Manuskript';
      if(!items.length)return `# Kommentare zu ${name}\n\nKeine offenen Kommentare.`;
      return [`# Kommentare zu ${name}`,'',...items.map(({note},idx)=>{
        const stateLabel=note.resolved?'[Erledigt]':'[Offen]';
        const replies=(note.replies||[]).map(r=>`  - **${r.author||'Ich'}**: ${r.text}`).join('\n');
        return `${idx+1}. ${stateLabel} **${note.author||'Ich'}**: ${note.comment||''}\n   > ${String(note.quote||'').replace(/\s+/g,' ').slice(0,180)}`+(replies?'\n'+replies:'');
      })].join('\n\n');
    };
    const updateShareControls=openItems=>{
      const name=$('#filename')?.textContent||'Manuskript';
      const subject=encodeURIComponent('Kommentare zu '+name);
      const bodyText=openItems.slice(0,12).map(({note},i)=>`${i+1}. [${note.author||'Ich'}] ${note.comment||''}\n   "${String(note.quote||'').replace(/\s+/g,' ').slice(0,120)}"`).join('\n\n');
      mailLink.href='mailto:?subject='+subject+'&body='+encodeURIComponent(bodyText||'Keine offenen Kommentare.');
    };
    const shareBar=el('div',{class:'tools'},
      button('Als Markdown kopieren',async()=>{
        const items=read().filter(r=>!r.note.resolved);
        const md=formatMarkdown(items.length?items:read());
        try{await navigator.clipboard?.writeText(md);hint('Kommentare als Markdown kopiert.');}
        catch{hint('Kopieren nicht möglich – über JSON-Export speichern.');}
      }),
      mailLink,
      button('Review-JSON exportieren',()=>{
        const payload={exportedAt:new Date().toISOString(),document:$('#filename')?.textContent||'Manuskript',notes:read().map(r=>r.note),tasks:tasksApi.all(),talk:talkApi.all()};
        const blob=new Blob([JSON.stringify(payload,null,2)],{type:'application/json'});
        const url=URL.createObjectURL(blob);
        const a=document.createElement('a');
        a.href=url;a.download=($('#filename')?.textContent||'manuskript').replace(/[^a-z0-9äöüß_-]+/gi,'-').toLowerCase()+'.review.json';
        document.body.append(a);a.click();a.remove();
        setTimeout(()=>URL.revokeObjectURL(url),4000);
        hint('Kommentare und Aufgaben als JSON exportiert.');
      }),
      button('Review-JSON importieren',()=>importInput.click()),
      importInput);
    importInput.onchange=async()=>{
      const file=importInput.files?.[0];
      importInput.value='';
      if(!file)return;
      try{
        const data=JSON.parse(await file.text());
        notes.load(data);
        if(Array.isArray(data.tasks))tasksApi.load(data);
        if(Array.isArray(data.talk))talkApi.load(data);
        queueSave();
        hint('Kommentare aus JSON importiert.');
      }catch(error){hint('Import fehlgeschlagen: '+(error.message||'ungültiges JSON'));}
    };

    const channelsDrawer=el('details',{class:'note-channels'},
      el('summary',{text:'Teilen & Benachrichtigungen (E-Mail, Export, optional Slack/Teams)'}),
      el('div',{class:'note-channels-body'},
        el('p',{class:'muted',text:'Alle Kommentare und Antworten lassen sich direkt hier oder per E-Mail / JSON / Markdown mit Co-Autoren teilen – ohne Slack-Konto.'}),
        shareBar,
        el('hr',{class:'note-sep'}),
        slackStatus,slackRow,slackDisc,
        webhookStatus,webhookRow,webhookDisc));

    panel.append(
      el('div',{class:'panel-head'},button('Neuer Kommentar',()=>$('#note-selection')?.click(),{class:'primary'}),button('An KI senden',()=>$('#notes-open')?.click(),{title:'Offene Kommentare an die KI übergeben'})),
      reviewerRow,
      filterRow,
      list,
      channelsDrawer);

    async function refreshChannels(){
      try{
        const caps=await get('/authoring/capabilities');
        slackReady=Boolean(caps.slack);
        webhookReady=Boolean(caps.webhook);
      }catch{slackReady=false;webhookReady=false;}
      slackStatus.textContent=slackReady?'Slack ist optional verbunden. Kommentare gehen nur bei Klick auf „An Slack“.':'Slack (optional): Incoming Webhook eintragen, falls genutzt.';
      slackRow.hidden=slackReady;slackDisc.hidden=!slackReady;
      webhookStatus.textContent=webhookReady?'Team-Webhook ist verbunden. Kommentare gehen nur bei Klick auf „An Kanal“.':'Teams / Discord / Mattermost (optional): HTTPS-Webhook eintragen.';
      webhookRow.hidden=webhookReady;webhookDisc.hidden=!webhookReady;
    }
    refreshChannels();
    refreshReviewerNames();

    const prefix=()=>'manuscript.note:'+encodeURIComponent(ctx.sourcePath())+':';
    let known='';
    const queueSave=()=>queueReview();
    const read=()=>{
      const rows=[];
      for(const key of Object.keys(localStorage)){
        if(!key.startsWith(prefix()))continue;
        try{const note=JSON.parse(localStorage.getItem(key));if(note?.id!=null)rows.push({key,note});}catch{}
      }
      return rows.sort((a,b)=>(a.note.start??1e12)-(b.note.start??1e12)||String(a.note.created).localeCompare(String(b.note.created)));
    };
    const write=(key,note)=>{localStorage.setItem(key,JSON.stringify(note));queueSave();};
    const locate=note=>{
      const quote=String(note.source_text??note.quote??'');
      if(!quote)return null;
      if(Number.isInteger(note.start)&&editor.value.slice(note.start,note.start+quote.length)===quote)return [note.start,note.start+quote.length];
      const at=editor.value.indexOf(quote);
      return at>=0?[at,at+quote.length]:null;
    };
    function paint(){
      const rows=read();
      for(const row of rows)if(!row.note.author){row.note.author=me;localStorage.setItem(row.key,JSON.stringify(row.note));}
      const openRows=rows.filter(r=>!r.note.resolved);
      const resolvedRows=rows.filter(r=>r.note.resolved);
      side.badges.notes.textContent=openRows.length?String(openRows.length):'';
      filterBtns.all.textContent='Alle ('+rows.length+')';
      filterBtns.open.textContent='Offen ('+openRows.length+')';
      filterBtns.resolved.textContent='Erledigt ('+resolvedRows.length+')';
      filterBtns.all.setAttribute('aria-pressed',String(filterMode==='all'));
      filterBtns.open.setAttribute('aria-pressed',String(filterMode==='open'));
      filterBtns.resolved.setAttribute('aria-pressed',String(filterMode==='resolved'));
      updateShareControls(openRows);

      const visible=filterMode==='open'?openRows:filterMode==='resolved'?resolvedRows:rows;
      list.replaceChildren(...visible.map(({key,note})=>{
        const span=locate(note);
        const card=el('article',{class:'card'+(note.resolved?' resolved':''),style:'--who:'+colorOf(note.author)});
        card.dataset.noteId=String(note.id);
        const when=note.created?new Date(note.created).toLocaleString('de-AT',{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'}):'';
        card.append(
          el('div',{class:'meta'},
            el('b',{text:note.author||'Ich'}),
            el('span',{class:'tools'},
              el('span',{text:(note.resolved?'Erledigt · ':'')+(note.audience==='ai'?'an die KI · ':'')+when}),
              button(note.resolved?'Öffnen':'Erledigen',()=>{note.resolved=!note.resolved;write(key,note);paint();},{class:'quiet',title:note.resolved?'Kommentar wieder öffnen':'Kommentar als erledigt markieren'}),
              button('Löschen',()=>{localStorage.removeItem(key);queueSave();paint();},{class:'quiet',title:'Diesen Kommentar löschen'}))),
          el('div',{class:'quote',text:String(note.quote||'').slice(0,160),title:span?'Zur Textstelle springen':'Die Textstelle wurde inzwischen geändert.',onclick:()=>{if(span)reveal(span[0],span[1]);}}),
          el('div',{class:'text',text:note.comment||''}));
        for(const reply of note.replies||[]){
          const rWhen=reply.time?new Date(reply.time).toLocaleString('de-AT',{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'}):'';
          card.append(el('div',{class:'reply'},el('b',{text:(reply.author||'Ich')+(rWhen?' · '+rWhen:'')+': '}),reply.text));
        }
        const answer=el('input',{type:'text',placeholder:'Antwort schreiben …','aria-label':'Antwort auf Kommentar'});
        const submitReply=()=>{
          const replyText=answer.value.trim();
          if(!replyText)return;
          setReviewer(authorInput.value||me);
          note.replies=[...(note.replies||[]),{author:me,text:replyText,time:new Date().toISOString()}];
          answer.value='';
          write(key,note);paint();
        };
        answer.onkeydown=event=>{if(event.key==='Enter'){event.preventDefault();submitReply();}};
        const replyRow=el('div',{class:'note-reply-row'},answer,button('Antworten',submitReply,{title:'Antwort speichern'}));
        const tools=el('div',{class:'tools'},
          button('Als Aufgabe',()=>{
            tasksApi.addTask(note.comment||note.quote||'Kommentar prüfen',note.quote||'',span?.[0]??null);
            hint('Kommentar als Aufgabe übernommen.');
          },{title:'Aus diesem Kommentar eine Aufgabe erstellen'}),
          button('Kopieren',async()=>{
            const replies=(note.replies||[]).map(r=>`${r.author}: ${r.text}`).join('\n');
            const summary=`[${note.author||'Ich'}] ${note.comment||''}\n> ${String(note.quote||'').slice(0,160)}`+(replies?'\n'+replies:'');
            try{await navigator.clipboard?.writeText(summary);hint('Kommentar in die Zwischenablage kopiert.');}
            catch{hint('Kopieren nicht möglich.');}
          },{title:'Kommentar samt Antworten kopieren'}));
        if(slackReady)tools.append(button('An Slack',async()=>{
          const text=(note.author||'Kommentar')+': '+(note.comment||note.quote||'');
          try{await post('/svc/slack',{text});hint('Kommentar an Slack geschickt.');}
          catch(error){hint(error.message);}
        },{title:'Diesen Kommentar an Slack senden'}));
        if(webhookReady)tools.append(button('An Kanal',async()=>{
          const text=(note.author||'Kommentar')+': '+(note.comment||note.quote||'');
          try{await post('/svc/webhook',{text,author:note.author||me,quote:note.quote||''});hint('Kommentar an Team-Webhook gesendet.');}
          catch(error){hint(error.message);}
        },{title:'Diesen Kommentar an den verbundenen Kanal senden'}));
        card.append(replyRow,tools);
        if(!span)card.append(el('div',{class:'muted',text:'Textstelle nicht mehr gefunden'}));
        return card;
      }));
      if(!visible.length)list.append(el('p',{class:'empty',text:rows.length?'Keine Kommentare in diesem Filter.':emptyText}));
      CSS.highlights?.delete('shell-note');
      document.querySelectorAll('#word-prose .margin-note').forEach(node=>node.remove());
      const prose=$('#word-prose');
      prose?.classList.toggle('has-notes',Boolean(wordMode()&&openRows.length));
      if(wordMode()){
        for(const {note} of openRows){
          const span=locate(note);
          if(!span||!(note.comment||note.quote))continue;
          const range=shared.rangeFor(span[0],span[0]);
          let host=range?.startContainer;
          if(host?.nodeType===Node.TEXT_NODE)host=host.parentElement;
          host=host?.closest?.('[data-block]');
          if(!host)continue;
          const text=(note.comment||'Kommentar').replace(/\s+/g,' ').trim();
          const bubble=el('button',{type:'button',class:'margin-note',text:text.slice(0,90)||'Kommentar',title:'Kommentar in der Seitenleiste öffnen'});
          bubble.style.background=colorOf(note.author);
          bubble.onclick=event=>{
            event.preventDefault();event.stopPropagation();
            side.show('notes');
            const card=list.querySelector('[data-note-id="'+note.id+'"]');
            card?.scrollIntoView({block:'nearest'});
          };
          host.append(bubble);
        }
      }
      known=JSON.stringify(rows.map(row=>row.note));
    }
    // Comments made elsewhere on this page are picked up without a reload.
    setInterval(()=>{const now=JSON.stringify(read().map(row=>row.note));if(now!==known){paint();queueSave();}},1200);
    document.addEventListener('manuscript-layout-rendered',()=>{refreshReviewerNames();setTimeout(paint,0);});
    return {paint,all:()=>read().map(row=>row.note),load(data){
      me=data.me||me;authorInput.value=me;
      const have=new Set(read().map(row=>String(row.note.id)));
      for(const note of data.notes||[])if(note?.id!=null&&!have.has(String(note.id)))localStorage.setItem(prefix()+note.id,JSON.stringify(note));
      paint();
    }};
  })();

  // ------------------------------------------------------------ tracked changes
  // The text at the moment tracking was switched on is kept as the reference.
  // What differs from it is a change. Accepting moves the reference, rejecting
  // puts the old text back. So nothing depends on positions that drift while typing.
  const track=(()=>{
    const panel=side.bodies.changes;
    const key='shell-track:'+(ctx.projectId||'default');
    let state=null;  // {base, since, author}
    try{state=JSON.parse(localStorage.getItem(key)||'null');}catch{}
    const list=el('div');
    const head=el('div',{class:'panel-head'});
    const viewSelect=$('#track-view');
    panel.append(head,list);
    const changes=()=>state?tex.textChanges(state.base,editor.value):[];
    const persist=()=>{
      if(state)localStorage.setItem(key,JSON.stringify(state));else localStorage.removeItem(key);
      queueReview();
    };
    const stored=()=>state?[state]:[];
    function accept(change){
      state.base=tex.acceptChange(state.base,change);
      persist();paint();
    }
    async function reject(change){
      await setSource(tex.rejectChange(editor.value,change),change.cur0);
      setTimeout(paint,wordMode()?250:0);
    }
    const clip=text=>{const flat=text.replace(/\s+/g,' ');return flat.length>90?flat.slice(0,60)+' … '+flat.slice(-24):flat;};
    function paint(){
      const on=Boolean(state);
      trackButton?.setAttribute('aria-pressed',String(on));
      document.querySelectorAll('#word-prose .shell-del').forEach(node=>node.remove());
      const rows=on?changes():[];
      side.badges.changes.textContent=rows.length?String(rows.length):'';
      head.replaceChildren(
        button(on?'Verfolgung beenden':'Änderungen verfolgen',()=>toggle(),{class:on?'':'primary'}),
        ...(rows.length?[button('Alle annehmen',()=>{state.base=editor.value;persist();paint();}),
          button('Alle ablehnen',async()=>{await setSource(state.base);setTimeout(paint,300);})]:[]));
      const since=on?new Date(state.since).toLocaleString('de-AT',{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'}):'';
      list.replaceChildren(...rows.map(change=>{
        const card=el('article',{class:'card',style:'--who:'+colorOf(state.author)});
        const body=el('div',{class:'text',title:'Zur Textstelle springen',onclick:()=>reveal(change.cur0,change.cur1)});
        if(change.removed.trim()||!change.added)body.append(el('del',{text:clip(change.removed)||'Leerraum'}),' ');
        if(change.added)body.append(el('ins',{text:clip(change.added)}));
        card.append(el('div',{class:'meta'},el('b',{text:state.author}),el('span',{text:'seit '+since})),body,
          el('div',{class:'tools'},button('Annehmen',()=>accept(change)),button('Ablehnen',()=>reject(change))));
        return card;
      }));
      if(!rows.length)list.append(el('p',{class:'empty',text:on?'Seit '+since+' wurde nichts geändert.':'Die Verfolgung ist aus. Einschalten, dann wird jede Änderung hier aufgeführt und lässt sich annehmen oder ablehnen.'}));
      // Marks in the text: additions highlighted, deletions struck through next to the spot.
      const mode=viewSelect?.value||'all';
      const ranges=[];
      if(on&&wordMode()&&mode!=='none'){
        for(const change of rows){
          if(change.added){const range=shared.rangeFor(change.cur0,change.cur1);if(range)ranges.push(range);}
          if(mode==='all'&&change.removed.trim()){
            const point=shared.rangeFor(change.cur0,change.cur0);
            let host=point?.startContainer;
            while(host&&host.parentElement&&!host.parentElement.hasAttribute?.('data-editable-row'))host=host.parentElement;
            const row=host?.parentElement;
            if(row?.hasAttribute('data-editable-row')){
              const gone=el('span',{class:'shell-del',contenteditable:'false',text:clip(change.removed),title:'Gelöscht'});
              if(host.nodeType===Node.TEXT_NODE||host===row)row.append(gone);else host.after(gone);
            }
          }
        }
      }
      if(globalThis.Highlight)CSS.highlights.set('shell-ins',new Highlight(...ranges));
    }
    function toggle(){
      if(state){
        if(changes().length&&!confirm('Die Verfolgung endet. Die offenen Änderungen gelten dann als angenommen.'))return;
        state=null;
      }else state={base:editor.value,since:new Date().toISOString(),author:me};
      persist();paint();
    }
    if(trackButton)trackButton.onclick=()=>{toggle();if(state)side.show('changes');};
    if(viewSelect){
      viewSelect.onchange=()=>paint();
      for(const [value,label] of [['all','Einfügungen und Löschungen zeigen'],['simple','Nur Einfügungen zeigen'],['none','Markierungen ausblenden']]){
        const option=[...viewSelect.options].find(item=>item.value===value);if(option)option.textContent=label;
      }
      head.after(viewSelect);
    }
    let timer;
    editor.addEventListener('input',()=>{if(!state)return;clearTimeout(timer);timer=setTimeout(paint,500);});
    document.addEventListener('manuscript-layout-rendered',()=>setTimeout(paint,0));
    return {paint,stored,load(data){
      const saved=(data.changes||[])[0];
      if(!state&&saved?.base){state=saved;localStorage.setItem(key,JSON.stringify(state));}
      paint();
    }};
  })();
  const oldChanges=$('#changes-dock');
  if(oldChanges)oldChanges.hidden=true;
  tasksApi=(()=>{
    const panel=side.bodies.tasks;
    const input=el('input',{type:'text',placeholder:'Aufgabe für dieses Manuskript','aria-label':'Neue Aufgabe'});
    const list=el('div');
    let rows=[];
    const openCount=()=>rows.filter(task=>!task.done).length;
    function paint(){
      side.badges.tasks.textContent=openCount()?String(openCount()):'';
      list.replaceChildren(...rows.map(task=>{
        const box=el('input',{type:'checkbox',title:'Erledigt'});
        box.checked=Boolean(task.done);
        box.onchange=()=>{
          task.done=box.checked;
          task.doneAt=task.done?new Date().toISOString():'';
          paint();queueReview();
          const name=document.querySelector('#filename')?.textContent||'Manuskript';
          tellOptionalChannels((task.done?'Erledigt':'Wieder offen')+' in '+name+': '+task.text);
        };
        const card=el('article',{class:'card'+(task.done?' done':'')});
        card.append(el('label',{class:'task-line'},box,el('span',{text:task.text})),
          el('div',{class:'tools'},task.quote?button('Textstelle',()=>{if(Number.isInteger(task.start))reveal(task.start,task.start+(task.quote||'').length);},{title:task.quote}):null,
            button('Entfernen',()=>{rows=rows.filter(item=>item.id!==task.id);paint();queueReview();},{class:'quiet'})));
        return card;
      }));
      if(!rows.length)list.append(el('p',{class:'empty',text:'Noch keine Aufgabe. Zum Beispiel: Abbildung 3 prüfen, Co-Autor um Freigabe bitten.'}));
    }
    function addTask(rawText,quote='',start=null){
      const text=String(rawText||'').trim();
      if(!text)return;
      rows.unshift({id:Date.now(),text:text.slice(0,240),done:false,created:new Date().toISOString(),author:me,quote:String(quote||'').slice(0,400),start:Number.isInteger(start)?start:null});
      paint();queueReview();
      tellOptionalChannels('Neue Aufgabe in '+(document.querySelector('#filename')?.textContent||'Manuskript')+': '+text.slice(0,240));
    }
    function add(){
      const text=input.value.trim();
      if(!text)return;
      const marked=String(getSelection()||'').replace(/\s+/g,' ').trim();
      const quote=marked.length>12&&marked.length<400?marked:'';
      input.value='';
      addTask(text,quote,quote?editor.selectionStart:null);
    }
    panel.append(el('div',{class:'panel-head'},input,button('Hinzufügen',add,{class:'primary'})),list);
    input.addEventListener('keydown',event=>{if(event.key==='Enter'){event.preventDefault();add();}});
    paint();
    return {addTask,all:()=>rows,load(data){if(Array.isArray(data.tasks))rows=data.tasks;paint();},paint};
  })();
  talkApi=(()=>{
    const panel=side.bodies.talk;
    const log=el('div',{class:'talk-log'});
    const input=el('textarea',{rows:'2',placeholder:'Nachricht an die Kollegen','aria-label':'Nachricht an die Kollegen'});
    let rows=[];
    const when=value=>value?new Date(value).toLocaleString('de-AT',{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'}):'';
    function paint(){
      side.badges.talk.textContent=rows.length?String(rows.length):'';
      log.replaceChildren(...rows.map(message=>{
        const mine=(message.author||'')===me;
        const line=el('p',{class:mine?'mine':'reply'});
        line.append(el('b',{text:(message.author||'Kollege')+' · '+when(message.time)}),document.createTextNode('\n'+(message.text||'')));
        return line;
      }));
      if(!rows.length)log.append(el('p',{class:'empty',text:'Noch keine Nachricht. Wer dieselbe Manuskriptdatei öffnet, sieht dieses Gespräch.'}));
    }
    function send(){
      const text=input.value.trim();
      if(!text)return;
      rows.push({id:Date.now()+Math.random(),author:me,text:text.slice(0,2000),time:new Date().toISOString()});
      input.value='';talkHold=Date.now()+2500;paint();log.lastElementChild?.scrollIntoView({block:'end'});queueReview();
    }
    panel.append(el('p',{class:'muted',text:'Gespräch zu diesem Manuskript. Es liegt neben der Datei, deshalb sehen es Kollegen im selben Ordner.'}),log,el('div',{class:'panel-head'},input,button('Senden',send,{class:'primary'})));
    input.addEventListener('keydown',event=>{if(event.key==='Enter'&&!event.shiftKey){event.preventDefault();send();}});
    paint();
    return {all:()=>rows,load(data){if(Array.isArray(data.talk))rows=data.talk;paint();},paint};
  })();
  setInterval(async()=>{
    if(!reviewLoaded||Date.now()<talkHold)return;
    try{
      const data=await get('/svc/review');
      if(JSON.stringify(data.talk||[])!==JSON.stringify(talkApi.all()))talkApi.load(data);
    }catch{}
  },4000);
  if(typeof EventSource!=='undefined'){
    try{
      const stream=new EventSource('/svc/review/stream'+(ctx.projectId?'?doc='+encodeURIComponent(ctx.projectId):''));
      stream.addEventListener('review',event=>{
        if(!reviewLoaded||Date.now()<talkHold)return;
        try{
          const data=JSON.parse(event.data||'{}');
          notes.load(data);tasksApi.load(data);talkApi.load(data);track.load(data);
        }catch{}
      });
    }catch{}
  }
  get('/svc/review').then(data=>{reviewLoaded=true;notes.load(data);tasksApi.load(data);talkApi.load(data);track.load(data);}).catch(()=>{notes.paint();tasksApi.paint();talkApi.paint();track.paint();});
  get('/auth/status').then(auth=>{
    if(!auth?.protected||auth.authenticated)return;
    const pass=el('input',{type:'password',placeholder:'Zugangscode eingeben','aria-label':'Zugangscode',autocomplete:'current-password'});
    const msg=el('p',{class:'muted',role:'status'});
    const dlg=el('dialog',{id:'auth-gate'},el('h2',{text:'Geschützte Instanz'}),el('p',{class:'muted',text:'Bitte den Zugangscode dieser Manuskript-Instanz eingeben.'}),pass,msg,
      el('div',{class:'actions'},button('Anmelden',async()=>{
        try{
          await post('/auth/login',{passcode:pass.value},'auth-login');
          dlg.close();location.reload();
        }catch(error){msg.textContent=error.message||'Falscher Code.';}
      },{class:'primary'})));
    pass.addEventListener('keydown',event=>{if(event.key==='Enter'){event.preventDefault();dlg.querySelector('button.primary')?.click();}});
    document.body.append(dlg);dlg.showModal();pass.focus();
  }).catch(()=>{});

  // ------------------------------------------------------------ status bar
  const status=el('footer',{id:'status-bar'});
  const stateBox=$('#state');
  const pdfChip=button('PDF',()=>dialogs.buildLog(),{title:'Build-Protokoll öffnen'});
  const autoBox=el('input',{type:'checkbox'});
  autoBox.checked=localStorage.getItem('shell-autosave')!=='0';
  autoBox.onchange=()=>localStorage.setItem('shell-autosave',autoBox.checked?'1':'0');
  const styleChip=button('',()=>{openTab('Referenzen');$('#cite-style')?.focus();},{title:'Zitierstil ändern'});
  const templateChip=button('',()=>openTab('Layout'),{title:'Vorlage ändern'});
  const cloudChip=button('Cloud: aus',()=>dialogs.cloud(),{title:'Cloud-Abgleich einrichten'});
  const who=$('#github-who');
  status.append(stateBox,pdfChip,$('.word-count'),el('span',{text:'Englisch (GB)',title:'Sprache der Schreibprüfung'}),styleChip,templateChip,cloudChip,
    ...(who?[who]:[]),el('label',{title:'Nach kurzer Schreibpause von selbst speichern'},autoBox,' Automatisch speichern'));
  document.body.append(status);
  const paintStatus=()=>{
    const dirty=ctx.isDirty();
    saveChip.dataset.state=dirty?'dirty':'saved';
    saveChip.textContent=dirty?'Nicht gespeichert':'Gespeichert';
    const message=stateBox.textContent||'';
    const pdfBad=/fehlgeschlagen|nicht erreichbar/i.test(message);
    pdfChip.textContent=pdfBad?'PDF: Fehler':/aktualisiert|wird|läuft/i.test(message)?'PDF: wird erstellt':'PDF: aktuell';
    pdfChip.dataset.level=pdfBad?'bad':'';
    const style=$('#cite-style');
    styleChip.textContent='Zitierstil: '+(style?.selectedOptions[0]?.textContent||'–');
    const cls=/\\documentclass(?:\[[^\]]*\])?\s*\{([^{}]+)\}/.exec(editor.value);
    const cols=detectColumns(editor.value);
    templateChip.textContent='Vorlage: '+(cls?cls[1]:'–')+' · '+cols+'-spaltig';
    syncColumnsUi(cols);
    undoButton.disabled=!shared.canUndo;redoButton.disabled=!shared.canRedo;
    document.body.classList.toggle('mode-tex',!wordMode());document.body.classList.toggle('mode-word',wordMode());
  };
  setInterval(paintStatus,700);paintStatus();
  document.addEventListener('manuscript-layout-rendered',()=>syncColumnsUi());
  dialogs.onCloud(target=>{cloudChip.textContent=target?.folder?'Cloud: '+target.folder.split(/[\\/]/).slice(-2).join('/')+(target.auto?' ↻':''):'Cloud: aus';});
  // Automatic saving after a short pause, as in Word and Overleaf.
  // It only starts after the person has really typed or clicked on this page, so a
  // draft that the page restores by itself is never written to the file unasked.
  let idle,touched=false;
  for(const type of ['keydown','paste','drop','pointerdown'])document.addEventListener(type,event=>{if(event.isTrusted)touched=true;},true);
  editor.addEventListener('input',()=>{
    clearTimeout(idle);
    idle=setTimeout(()=>{if(touched&&autoBox.checked&&ctx.isDirty()&&!ctx.isBusy()&&!ctx.closed)ctx.save();},2500);
  });
  const tocRows=text=>tex.headingRows(text);
  function stripToc(src){
    return String(src||'').replace(/(?:\n?[ \t]*\\setcounter\{tocdepth\}\{\d+\}[ \t]*)*\n?[ \t]*\\tableofcontents\b[^\n]*\n*/g,'\n\n');
  }
  function findTocInsertPos(src){
    const docStart=src.indexOf('\\begin{document}');
    const afterDoc=docStart>=0?docStart+'\\begin{document}'.length:0;
    const frontEnd=/\\end\{frontmatter\}/.exec(src.slice(afterDoc));
    if(frontEnd)return afterDoc+frontEnd.index+frontEnd[0].length;
    const absEnd=/\\end\{abstract\}/.exec(src.slice(afterDoc));
    if(absEnd)return afterDoc+absEnd.index+absEnd[0].length;
    const makeTitle=/\\maketitle\b/.exec(src.slice(afterDoc));
    if(makeTitle)return afterDoc+makeTitle.index+makeTitle[0].length;
    const firstSection=/\\(?:subsubsection|subsection|section)\*?\{/.exec(src.slice(afterDoc));
    if(firstSection)return afterDoc+firstSection.index;
    return afterDoc;
  }
  async function insertToc(mode='front',customDepth=3){
    const depthVal=Math.min(3,Math.max(1,Number(customDepth)||3));
    const clean=stripToc(editor.value);
    const snippet=(depthVal<3?'\\setcounter{tocdepth}{'+depthVal+'}\n':'')+'\\tableofcontents';
    let at;
    if(mode==='cursor'){
      const sel=wordMode()?shared.currentSelection?.():{start:editor.selectionStart};
      const rawAt=sel?.start??findTocInsertPos(editor.value);
      const before=stripToc(editor.value.slice(0,rawAt));
      at=Math.min(clean.length,before.length);
    }else{
      at=findTocInsertPos(clean);
    }
    const left=clean.slice(0,at).replace(/\n+$/,'');
    const right=clean.slice(at).replace(/^\n+/,'');
    const next=left+'\n\n'+snippet+'\n\n'+right;
    await setSource(next,left.length+2);
    hint('Inhaltsverzeichnis eingefügt (Tiefe '+depthVal+').');
  }
  async function setTocDepth(depthVal){
    const n=Math.min(3,Math.max(1,Number(depthVal)||3));
    const value=editor.value;
    if(!/\\tableofcontents\b/.test(value))return;
    const next=/\\setcounter\{tocdepth\}\{\d+\}/.test(value)
      ?value.replace(/\\setcounter\{tocdepth\}\{\d+\}/,'\\setcounter{tocdepth}{'+n+'}')
      :value.replace(/\\tableofcontents/,'\\setcounter{tocdepth}{'+n+'}\n\\tableofcontents');
    await setSource(next);
  }
  async function moveTocToFront(){
    if(!/\\tableofcontents\b/.test(editor.value))return;
    const set=/\\setcounter\{tocdepth\}\{(\d+)\}/.exec(editor.value);
    const n=set?Number(set[1]):3;
    const clean=stripToc(editor.value);
    const at=findTocInsertPos(clean);
    const snippet=(n<3?'\\setcounter{tocdepth}{'+n+'}\n':'')+'\\tableofcontents';
    const left=clean.slice(0,at).replace(/\n+$/,'');
    const right=clean.slice(at).replace(/^\n+/,'');
    await setSource(left+'\n\n'+snippet+'\n\n'+right,left.length+2);
    hint('Inhaltsverzeichnis an den Dokumentanfang verschoben.');
  }
  async function removeToc(){
    if(!/\\tableofcontents\b/.test(editor.value))return;
    await setSource(stripToc(editor.value));
    hint('Inhaltsverzeichnis entfernt.');
  }
  function openToc(){
    if(!/\\tableofcontents\b/.test(editor.value)){
      insertToc('front',3);
      return;
    }
    const dialog=el('dialog');
    dialog.append(el('h2',{text:'Inhaltsverzeichnis verwalten'}),el('p',{class:'muted',text:'Tiefe, angezeigte Abschnitte und Reihenfolge wie in Word anpassen. Ein Haken nimmt die Überschrift ins Verzeichnis auf.'}));
    const depth=el('select',{'aria-label':'Tiefe des Verzeichnisses'});
    for(const [value,label] of [['1','Tiefe 1: Nur Hauptkapitel'],['2','Tiefe 2: Bis Unterabschnitte'],['3','Tiefe 3: Alle Ebenen']])depth.append(el('option',{value,text:label}));
    const set=/\\setcounter\{tocdepth\}\{(\d+)\}/.exec(editor.value);
    depth.value=String(Math.min(3,Math.max(1,set?Number(set[1]):3)));
    const list=el('div',{class:'toc-editor'});
    async function write(next){
      try{
        if(next&&next!==editor.value)await setSource(next);
      }finally{
        paint();
      }
    }
    function paint(){
      const rows=tocRows(editor.value);
      list.replaceChildren(...rows.map((row,index)=>{
        const box=el('input',{type:'checkbox',title:'Im Verzeichnis'});
        box.checked=!row.starred;
        box.onchange=()=>{
          const fresh=tocRows(editor.value)[index];
          if(!fresh)return;
          const at=fresh.cmd+1+fresh.level.length;
          const starred=editor.value[at]==='*';
          if(box.checked!==starred)return;
          const next=starred?editor.value.slice(0,at)+editor.value.slice(at+1):editor.value.slice(0,at)+'*'+editor.value.slice(at);
          write(next);
        };
        const title=el('input',{type:'text',value:row.title,'aria-label':'Eintrag'});
        title.onchange=()=>{
          const fresh=tocRows(editor.value)[index];
          const nextTitle=title.value.replace(/\s+/g,' ').trim();
          if(!fresh||!nextTitle||nextTitle===fresh.title)return;
          if(nextTitle.includes('\\')||fresh.title.includes('\\')){hint('Diese Überschrift enthält Befehle. Ändere sie im Text, das Verzeichnis folgt.');title.value=fresh.title;return;}
          write(editor.value.slice(0,fresh.titleStart)+escapeText(nextTitle)+editor.value.slice(fresh.titleEnd));
        };
        const shift=dir=>()=>{
          const moved=tex.moveHeading(editor.value,index,dir);
          if(!moved)return;
          if(moved.error){hint(moved.error);return;}
          write(moved.text);
        };
        return el('div',{class:'toc-row'},box,el('span',{text:row.number||'ohne Nr.',title:row.level}),title,button('↑',shift(-1),{title:'Nach oben'}),button('↓',shift(1),{title:'Nach unten'}));
      }));
      if(!rows.length)list.append(el('p',{class:'empty',text:'Keine Überschrift gefunden.'}));
    }
    depth.onchange=async()=>{await setTocDepth(depth.value);paint();};
    const quickBar=el('div',{class:'panel-head'},
      el('label',{text:'Anzeigetiefe:'},depth),
      button('An Dokumentanfang setzen',async()=>{await moveTocToFront();paint();},{title:'Verschiebt \\tableofcontents sauber an den Beginn des Manuskripts'}),
      button('Entfernen',async()=>{await removeToc();dialog.close();},{class:'quiet'}));
    dialog.append(quickBar,list,el('div',{class:'actions'},button('Schließen',()=>dialog.close(),{class:'primary'})));
    document.body.append(dialog);
    dialog.addEventListener('close',()=>dialog.remove());
    paint();
    dialog.showModal();
  }
  document.addEventListener('manuscript-toc',openToc);
  document.addEventListener('manuscript-toc-insert',event=>insertToc(event.detail?.mode||'front',event.detail?.depth||3));
  document.addEventListener('manuscript-toc-depth',event=>setTocDepth(event.detail?.depth||3));
  document.addEventListener('manuscript-toc-move-front',moveTocToFront);
  document.addEventListener('manuscript-toc-remove',removeToc);
  document.addEventListener('manuscript-toc-move',async event=>{
    const headings=tex.headingRows(editor.value);
    const index=headings.findIndex(row=>row.cmd===event.detail?.cmd);
    const moved=tex.moveHeading(editor.value,index,event.detail?.dir);
    if(!moved)return;
    if(moved.error){hint(moved.error);return;}
    await setSource(moved.text);
  });
  dialogs.ready();
  window.manuscriptShell={...api,dialogs,side,find,openTab};   // handle for tests and for the browser console
  document.dispatchEvent(new CustomEvent('shell-ready'));
  return api;
}
