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
  const response=await fetch(path,{cache:'no-store'});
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
  const titleReadingBtn=button('Lesemodus',()=>toggleReadingMode(),{id:'title-reading-btn',title:'Ruhige Schreib- und Leseansicht (Alt+Umschalt+L)'});
  titleRow.append($('.document'),saveChip,titleReadingBtn,$('.editor-mode'));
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
  let pdfZoom=Number(localStorage.getItem('shell-pdf-zoom'))||zoom;
  const syncPdfZoomUi=()=>{
    document.documentElement.style.setProperty('--pdf-zoom',String(pdfZoom));
    const elVal=$('#pdf-zoom-val');
    if(elVal)elVal.textContent=Math.round(pdfZoom*100)+' %';
  };
  const setPdfZoom=value=>{
    pdfZoom=Math.max(.6,Math.min(2.2,Math.round(value*10)/10));
    localStorage.setItem('shell-pdf-zoom',String(pdfZoom));
    syncPdfZoomUi();
  };
  const setZoom=value=>{
    zoom=Math.max(.6,Math.min(2,Math.round(value*10)/10));
    localStorage.setItem('shell-zoom',String(zoom));
    document.documentElement.style.setProperty('--zoom',String(zoom));
    zoomValue.textContent=Math.round(zoom*100)+' %';
    setPdfZoom(zoom);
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
  let activeRibbonMenu=null;
  const closeRibbonMenu=()=>{
    if(!activeRibbonMenu)return;
    activeRibbonMenu.menu.remove();
    activeRibbonMenu.trigger.setAttribute('aria-expanded','false');
    activeRibbonMenu=null;
  };
  document.addEventListener('pointerdown',e=>{
    if(activeRibbonMenu&&!activeRibbonMenu.menu.contains(e.target)&&!activeRibbonMenu.trigger.contains(e.target))closeRibbonMenu();
  });
  document.addEventListener('keydown',e=>{if(e.key==='Escape'&&activeRibbonMenu)closeRibbonMenu();});
  window.addEventListener('resize',closeRibbonMenu);

  const ribbonDropdown=(label,entries,opts={})=>{
    const trigger=el('button',{type:'button',class:'ribbon-dd-trigger'+(opts.class?' '+opts.class:''),'aria-haspopup':'menu','aria-expanded':'false',title:opts.title||label,'aria-label':opts.ariaLabel||opts.title||label});
    if(opts.html)trigger.innerHTML=opts.html;
    else trigger.textContent=label;
    if(opts.id)trigger.id=opts.id;
    trigger.addEventListener('click',event=>{
      event.stopPropagation();
      if(activeRibbonMenu?.trigger===trigger){closeRibbonMenu();return;}
      closeRibbonMenu();
      const menu=el('div',{class:'ribbon-dd-menu'+(opts.swatchGrid?' swatch-menu':''),role:'menu'});
      for(const item of entries){
        const disabled=Boolean(item.wordOnly&&!wordMode());
        const btn=el('button',{type:'button',role:'menuitem',disabled});
        if(item.swatch){
          const sw=el('span',{class:'word-swatch',style:`background:${item.swatch==='none'?'transparent':item.swatch}`});
          if(item.swatch==='none')sw.classList.add('swatch-none');
          const row=el('span',{class:'dd-item-row'},sw,el('span',{text:item.label}));
          btn.append(row);
        }else{
          btn.append(el('span',{text:item.label}));
        }
        if(item.sub)btn.append(el('small',{text:item.sub}));
        btn.addEventListener('click',()=>{
          closeRibbonMenu();
          item.action?.();
        });
        menu.append(btn);
      }
      document.body.append(menu);
      const r=trigger.getBoundingClientRect();
      const mRect=menu.getBoundingClientRect();
      const left=Math.max(8,Math.min(window.innerWidth-mRect.width-8,r.left));
      const top=Math.min(window.innerHeight-mRect.height-8,r.bottom+4);
      menu.style.left=left+'px';
      menu.style.top=top+'px';
      trigger.setAttribute('aria-expanded','true');
      activeRibbonMenu={trigger,menu};
    });
    return trigger;
  };

  // Word-parity SVG icons & interactive controls (Start, Links, Kopf-/Fußzeile)
  const wordIconBtn=(svgBody,title,onclick,opts={})=>{
    const b=el('button',{type:'button',class:'word-icon-btn'+(opts.class?' '+opts.class:''),title,'aria-label':opts.ariaLabel||title,onclick});
    if(opts.id)b.id=opts.id;
    if(opts.pressed!=null)b.setAttribute('aria-pressed',String(opts.pressed));
    if(opts.data)Object.assign(b.dataset,opts.data);
    b.innerHTML=`<svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${svgBody}</svg>`+(opts.label?`<span>${opts.label}</span>`:'');
    return b;
  };
  const wordHtmlBtn=(html,title,onclick,opts={})=>{
    const b=el('button',{type:'button',class:'word-icon-btn'+(opts.class?' '+opts.class:''),title,'aria-label':opts.ariaLabel||title,onclick});
    if(opts.id)b.id=opts.id;
    if(opts.pressed!=null)b.setAttribute('aria-pressed',String(opts.pressed));
    if(opts.data)Object.assign(b.dataset,opts.data);
    b.innerHTML=html;
    return b;
  };

  // Format Painter (Format übertragen)
  let capturedPainterFormat=null;
  const painterBtn=wordIconBtn(
    '<path d="M3 3h8v4H3zM7 7v2.5c0 .8-.5 1.5-1.2 1.8L5 12v2h2v-2l.8-.7"/><path d="M11 5h2v2.5c0 .8-.7 1.5-1.5 1.5H9"/>',
    'Format übertragen (auf Markierung oder nächsten Absatz klicken)',
    ()=>{
      if(!wordMode())return;
      if(capturedPainterFormat){
        capturedPainterFormat=null;
        painterBtn.setAttribute('aria-pressed','false');
        document.body.classList.remove('format-painter-active');
        hint('Format übertragen beendet.');
        return;
      }
      const fmt=shared.captureFormat?.();
      if(!fmt){hint('Bitte zuerst Text oder Absatz markieren, dessen Format übertragen werden soll.');return;}
      capturedPainterFormat=fmt;
      painterBtn.setAttribute('aria-pressed','true');
      document.body.classList.add('format-painter-active');
      hint('Format aufgenommen – jetzt Zieltext oder Zielabsatz anklicken.');
    },
    {id:'word-format-painter',pressed:false,label:'Format übertragen',class:'word-clip-btn'});
  document.addEventListener('mouseup',async event=>{
    if(!capturedPainterFormat||!wordMode())return;
    if(!event.target.closest?.('#word-prose'))return;
    const fmt=capturedPainterFormat;
    capturedPainterFormat=null;
    painterBtn.setAttribute('aria-pressed','false');
    document.body.classList.remove('format-painter-active');
    await shared.applyCapturedFormat?.(fmt);
    hint('Format übertragen.');
  });

  // Clipboard helpers (Einfügen, Ausschneiden, Kopieren)
  const doClipboardPaste=async()=>{
    try{
      const clip=await navigator.clipboard.readText();
      if(!clip){hint('Die Zwischenablage ist leer.');return;}
      if(wordMode()){
        const sel=shared.currentSelection?.();
        if(sel&&sel.start!=null){
          await shared.editMarkup({source:editor.value},{start:sel.start,end:sel.end??sel.start,text:escapeText(clip)});
          hint('Aus Zwischenablage eingefügt.');
          return;
        }
      }
      document.execCommand('insertText',false,clip);
    }catch{
      hint('Bitte mit Strg+V einfügen (Browser-Zugriff auf Zwischenablage beschränkt).');
    }
  };
  const doClipboardCopy=async cut=>{
    const selText=window.getSelection()?.toString()||'';
    if(!selText){hint('Bitte zuerst Text markieren.');return;}
    try{await navigator.clipboard.writeText(selText);}catch{}
    if(cut){
      if(wordMode()){
        const sel=shared.currentSelection?.();
        if(sel&&sel.end>sel.start){await shared.editMarkup({source:editor.value},{start:sel.start,end:sel.end,text:''});}
      }else{
        document.execCommand('cut');
      }
      hint('Ausgeschnitten.');
    }else{
      hint('Kopiert.');
    }
  };

  // Helper to apply Word list kinds cleanly (Aufzählung / Nummerierung / Mehrebenenliste)
  const triggerWordList=(kind='itemize')=>{
    const sel=$('#word-list-kind');
    if(sel){sel.value=kind;sel.dispatchEvent(new Event('change',{bubbles:true}));}
    $('[data-word-list]')?.click();
  };
  const insertMultilevelList=async(outer='enumerate',inner='itemize')=>{
    const snippet=`\n\\begin{${outer}}\n  \\item Erster Hauptpunkt\n  \\begin{${inner}}\n    \\item Unterpunkt A\n    \\item Unterpunkt B\n  \\end{${inner}}\n  \\item Zweiter Hauptpunkt\n\\end{${outer}}\n`;
    const pos=wordMode()?(shared.currentSelection?.()?.end??editor.value.indexOf('\\end{document}')):(editor.selectionEnd??editor.value.length);
    const at=pos>=0?pos:editor.value.length;
    await setSource(editor.value.slice(0,at)+snippet+editor.value.slice(at),at+snippet.length);
    hint('Mehrebenenliste eingefügt.');
  };

  // Alignment buttons (Linksbündig, Zentriert, Rechtsbündig, Blocksatz)
  const alignButtons={};
  const syncAlignButtons=()=>{
    if(!wordMode())return;
    const cur=shared.currentBlock?.()?.align||'justify';
    for(const [k,btn] of Object.entries(alignButtons)){
      btn.setAttribute('aria-pressed',String(k===cur));
    }
  };
  const makeAlignBtn=(align,title,svg)=>{
    const btn=wordIconBtn(svg,title,async()=>{
      if(!wordMode())return;
      await shared.setParagraphAlign?.(align);
      syncAlignButtons();
      hint(`Absatz: ${title}`);
    },{id:`word-align-${align}`,pressed:align==='justify',data:{wordAlign:align}});
    alignButtons[align]=btn;
    return btn;
  };
  const alignLeftBtn=makeAlignBtn('left','Linksbündig','<path d="M2 3.5h12M2 6.5h8.5M2 9.5h12M2 12.5h7"/>');
  const alignCenterBtn=makeAlignBtn('center','Zentriert','<path d="M2 3.5h12M4 6.5h8M2 9.5h12M4.5 12.5h7"/>');
  const alignRightBtn=makeAlignBtn('right','Rechtsbündig','<path d="M2 3.5h12M5.5 6.5H14M2 9.5h12M7 12.5h7"/>');
  const alignJustifyBtn=makeAlignBtn('justify','Blocksatz','<path d="M2 3.5h12M2 6.5h12M2 9.5h12M2 12.5h12"/>');
  document.addEventListener('selectionchange',syncAlignButtons);
  document.addEventListener('manuscript-layout-rendered',syncAlignButtons);

  // Pilcrow (Absatzmarken ¶) toggle
  const pilcrowBtn=wordHtmlBtn('<span style="font-weight:700;font-size:13px">¶</span>','Absatzmarken anzeigen / ausblenden',()=>{
    const prose=$('#word-prose');
    if(!prose)return;
    const on=prose.classList.toggle('show-pilcrows');
    pilcrowBtn.setAttribute('aria-pressed',String(on));
  },{id:'word-pilcrow-btn',pressed:false,ariaLabel:'Absatzmarken anzeigen'});

  // Dialogs for Einfügen → Link, Textmarke, Kopfzeile, Fußzeile
  const openInsertLinkDialog=()=>{
    document.getElementById('word-link-dialog')?.remove();
    const selText=window.getSelection()?.toString()?.trim()||'';
    const dlg=el('dialog',{id:'word-link-dialog',class:'word-mini-dialog'});
    const urlIn=el('input',{type:'url',placeholder:'https://example.org',value:'https://','aria-label':'URL-Adresse'});
    const lblIn=el('input',{type:'text',placeholder:'Anzeigetext (optional)',value:selText,'aria-label':'Anzeigetext'});
    dlg.append(
      el('h3',{text:'Link einfügen'}),
      el('label',{},'Adresse (URL)',urlIn),
      el('label',{},'Anzeigetext',lblIn),
      el('div',{class:'actions'},
        button('Einfügen',async()=>{
          const u=urlIn.value.trim();
          if(!u||u==='https://'){hint('Bitte eine gültige URL eingeben.');return;}
          dlg.close();
          await shared.insertLink?.(u,lblIn.value.trim());
          hint('Link eingefügt.');
        },{class:'primary'}),
        button('Abbrechen',()=>dlg.close())));
    dlg.addEventListener('close',()=>dlg.remove());
    document.body.append(dlg);
    dlg.showModal();
    urlIn.focus();urlIn.select();
  };
  const openInsertBookmarkDialog=()=>{
    document.getElementById('word-bookmark-dialog')?.remove();
    const dlg=el('dialog',{id:'word-bookmark-dialog',class:'word-mini-dialog'});
    const nameIn=el('input',{type:'text',placeholder:'z. B. methodik-kernpunkt','aria-label':'Name der Textmarke'});
    dlg.append(
      el('h3',{text:'Textmarke einfügen'}),
      el('p',{class:'muted',text:'Erstellt eine LaTeX-Sprungmarke (\\label{bm:...}), auf die du per Querverweis verlinken kannst.'}),
      el('label',{},'Name der Textmarke',nameIn),
      el('div',{class:'actions'},
        button('Einfügen',async()=>{
          const n=nameIn.value.trim();
          if(!n){hint('Bitte einen Namen für die Textmarke eingeben.');return;}
          dlg.close();
          await shared.insertBookmark?.(n);
          hint(`Textmarke „${n}“ eingefügt.`);
        },{class:'primary'}),
        button('Abbrechen',()=>dlg.close())));
    dlg.addEventListener('close',()=>dlg.remove());
    document.body.append(dlg);
    dlg.showModal();
    nameIn.focus();
  };
  const openHeaderFooterDialog=(kind='header')=>{
    document.getElementById('word-hf-dialog')?.remove();
    const isHeader=kind==='header';
    const currentSrc=editor.value||'';
    const curMatch=currentSrc.match(isHeader?/\\fancyhead(?:\[[^\]]*\])?\{([^}]*)\}/:/\\fancyfoot(?:\[[^\]]*\])?\{([^}]*)\}/);
    const dlg=el('dialog',{id:'word-hf-dialog',class:'word-mini-dialog'});
    const txtIn=el('input',{type:'text',placeholder:isHeader?'z. B. Kurztitel des Manuskripts':'z. B. Vertraulich · Universität Wien',value:curMatch?.[1]||'',
      'aria-label':isHeader?'Kopfzeilentext':'Fußzeilentext'});
    dlg.append(
      el('h3',{text:isHeader?'Kopfzeile bearbeiten':'Fußzeile bearbeiten'}),
      el('p',{class:'muted',text:'Wird direkt im LaTeX-Dokument (\\fancyhead / \\fancyfoot) hinterlegt und in der PDF-Vorschau angezeigt.'}),
      el('label',{},isHeader?'Text in der Kopfzeile':'Text in der Fußzeile',txtIn),
      el('div',{class:'actions'},
        button('Übernehmen',async()=>{
          dlg.close();
          await shared.setHeaderFooter?.(isHeader?{header:txtIn.value.trim()}:{footer:txtIn.value.trim()});
          hint(isHeader?'Kopfzeile aktualisiert.':'Fußzeile aktualisiert.');
        },{class:'primary'}),
        button('Entfernen',async()=>{
          dlg.close();
          await shared.setHeaderFooter?.(isHeader?{header:''}:{footer:''});
          hint(isHeader?'Kopfzeile entfernt.':'Fußzeile entfernt.');
        }),
        button('Abbrechen',()=>dlg.close())));
    dlg.addEventListener('close',()=>dlg.remove());
    document.body.append(dlg);
    dlg.showModal();
    txtIn.focus();
  };

  // Compact 2-row Word group helper
  const twoRowGroup=(name,topItems,botItems,extraClass='')=>{
    const box=el('div',{class:'word-2row'+(extraClass?' '+extraClass:'')},
      el('div',{class:'word-row-top'},...topItems.filter(Boolean)),
      el('div',{class:'word-row-bot'},...botItems.filter(Boolean)));
    return el('div',{class:'group'},box,el('div',{class:'name',text:name}));
  };

  // Keep existing #word-list-kind and [data-word-list] mounted in hidden bridge so list button clicks work seamlessly
  const hiddenListBridge=el('span',{hidden:true},take('#word-list-kind'),take('[data-word-list]'));

  const tabs={
    Datei:[
      group('Dokument',take('[data-file="open"]','Öffnen','LaTeX-Datei öffnen'),take('[data-file="new"]','Neu','Neues LaTeX-Dokument'),
        take('#save-source','Speichern','Speichern (Strg+S)'),take('[data-file="save-as"]','Speichern unter'),take('[data-file="close"]','Schließen')),
      group('Word',take('[data-file="word-open"]','Word-Datei öffnen'),take('[data-file="word-new"]','Neues Word-Dokument'),take('#open-native','Als Word (.docx) laden')),
      group('Weitergeben',button('Exportieren',()=>dialogs.exportFiles(),{title:'Word, LaTeX und PDF in einen Ordner legen'}),
        button('Google Drive',()=>dialogs.cloud('gdrive'),{title:'Manuskripte mit Google Drive öffnen oder sichern'}),
        button('Cloud-Abgleich',()=>dialogs.cloud(),{title:'OneDrive, Dropbox, Nextcloud, Google Drive oder GitHub'}),
        take('#github-connect','GitHub verbinden'),take('#open-github','Auf GitHub veröffentlichen')),
      group('Verlauf',take('#drafts','Lokale Entwürfe'),take('#reload','Neu laden')),
    ],
    Start:[
      twoRowGroup('Zwischenablage',[
        wordIconBtn('<rect x="4" y="3" width="8" height="11" rx="1"/><path d="M6 3V2h4v1M6.5 7.5h3M6.5 10h3"/>','Einfügen (Strg+V)',doClipboardPaste,{id:'word-paste-btn',label:'Einfügen',class:'word-clip-btn'}),
        wordIconBtn('<circle cx="4.5" cy="11.5" r="2"/><circle cx="11.5" cy="11.5" r="2"/><path d="M5.8 9.8L11 3M10.2 9.8L5 3"/>','Ausschneiden (Strg+X)',()=>doClipboardCopy(true),{id:'word-cut-btn',ariaLabel:'Ausschneiden'}),
        wordIconBtn('<rect x="5" y="5" width="8" height="9" rx="1"/><path d="M3 11V3h8"/>','Kopieren (Strg+C)',()=>doClipboardCopy(false),{id:'word-copy-btn',ariaLabel:'Kopieren'}),
        wordOnly(undoButton),
        wordOnly(redoButton),
      ],[
        wordOnly(painterBtn),
        button('Ausfüllhilfe',()=>openWordAutofill(true),{id:'autofill-btn',class:'word-compact-btn',title:'Ausfüllhilfe / Autovervollständigung öffnen (Strg+Leertaste)'}),
      ],'word-clip-2row'),
      twoRowGroup('Schriftart',[
        wordOnly(take('#word-font')),
        wordOnly(take('#word-pt')),
        wordOnly(take('#word-font-up','A↑','Schriftgrad vergrößern')),
        wordOnly(take('#word-font-down','A↓','Schriftgrad verkleinern')),
        wordOnly(ribbonDropdown('Aa',[
          {label:'Erster Buchstabe im Satz groß',wordOnly:true,action:()=>shared.transformCase?.('sentence')},
          {label:'kleinschreibung',wordOnly:true,action:()=>shared.transformCase?.('lower')},
          {label:'GROSSBUCHSTABEN',wordOnly:true,action:()=>shared.transformCase?.('upper')},
          {label:'Ersten Buchstaben jedes Wortes groß',wordOnly:true,action:()=>shared.transformCase?.('title')},
          {label:'GROSS-/kleinschreibung umkehren',wordOnly:true,action:()=>shared.transformCase?.('toggle')},
        ],{id:'word-case-dd',class:'word-icon-btn',title:'Groß-/Kleinschreibung ändern',ariaLabel:'Groß-/Kleinschreibung'})),
        wordOnly(wordHtmlBtn('<span class="word-clear-ico">A<small>⌫</small></span>','Alle Formatierungen löschen',()=>shared.clearFormatting?.(),{id:'word-clear-fmt',ariaLabel:'Formatierung löschen'})),
      ],[
        ...[...document.querySelectorAll('[data-word-style]')].map(wordOnly),
        wordOnly(wordHtmlBtn('<span style="text-decoration:line-through;font-size:12px">abc</span>','Durchgestrichen (\\sout)',()=>shared.applyStyle?.('sout'),{id:'word-strike-btn',ariaLabel:'Durchgestrichen'})),
        wordOnly(wordHtmlBtn('<span>x<sub>2</sub></span>','Tiefgestellt (\\textsubscript)',()=>shared.applyStyle?.('textsubscript'),{id:'word-sub-btn',ariaLabel:'Tiefgestellt'})),
        wordOnly(wordHtmlBtn('<span>x<sup>2</sup></span>','Hochgestellt (\\textsuperscript)',()=>shared.applyStyle?.('textsuperscript'),{id:'word-sup-btn',ariaLabel:'Hochgestellt'})),
        wordOnly(ribbonDropdown('',[
          {label:'Gelb',swatch:'#FFF380',wordOnly:true,action:()=>shared.applyStyle?.('bg:#FFF380')},
          {label:'Hellgrün',swatch:'#C8F7C5',wordOnly:true,action:()=>shared.applyStyle?.('bg:#C8F7C5')},
          {label:'Hellblau',swatch:'#BAE6FD',wordOnly:true,action:()=>shared.applyStyle?.('bg:#BAE6FD')},
          {label:'Rosa',swatch:'#FBCFE8',wordOnly:true,action:()=>shared.applyStyle?.('bg:#FBCFE8')},
          {label:'Pfirsich',swatch:'#FED7AA',wordOnly:true,action:()=>shared.applyStyle?.('bg:#FED7AA')},
          {label:'Keine Farbe',swatch:'none',wordOnly:true,action:()=>shared.applyStyle?.('bg:none')},
        ],{id:'word-hl-dd',class:'word-icon-btn word-bar-btn',html:'<span class="bar-glyph">ab</span><span class="color-bar" style="background:#facc15"></span>',title:'Texthervorhebungsfarbe',ariaLabel:'Texthervorhebungsfarbe'})),
        wordOnly(ribbonDropdown('',[
          {label:'Automatisch (Standard)',swatch:'#1F2D2E',wordOnly:true,action:()=>shared.applyStyle?.('color:none')},
          {label:'Rot',swatch:'#C62828',wordOnly:true,action:()=>shared.applyStyle?.('color:#C62828')},
          {label:'Blau',swatch:'#1565C0',wordOnly:true,action:()=>shared.applyStyle?.('color:#1565C0')},
          {label:'Grün',swatch:'#1B5E20',wordOnly:true,action:()=>shared.applyStyle?.('color:#1B5E20')},
          {label:'Violett',swatch:'#6A1B9A',wordOnly:true,action:()=>shared.applyStyle?.('color:#6A1B9A')},
          {label:'Bernstein',swatch:'#B45309',wordOnly:true,action:()=>shared.applyStyle?.('color:#B45309')},
          {label:'Grau',swatch:'#5B6F6C',wordOnly:true,action:()=>shared.applyStyle?.('color:#5B6F6C')},
        ],{id:'word-color-dd',class:'word-icon-btn word-bar-btn',html:'<span class="bar-glyph"><b>A</b></span><span class="color-bar" style="background:#dc2626"></span>',title:'Schriftfarbe',ariaLabel:'Schriftfarbe'})),
      ]),
      twoRowGroup('Absatz',[
        hiddenListBridge,
        wordOnly(wordIconBtn('<circle cx="3" cy="4" r="1" fill="currentColor"/><path d="M6 4h8"/><circle cx="3" cy="8" r="1" fill="currentColor"/><path d="M6 8h8"/><circle cx="3" cy="12" r="1" fill="currentColor"/><path d="M6 12h8"/>','Aufzählungszeichen',()=>triggerWordList('itemize'),{id:'word-bullet-btn',ariaLabel:'Aufzählungszeichen'})),
        wordOnly(wordIconBtn('<path d="M2.2 4.5h1.6M3 3v3M2.2 8.2h1.6M2.2 12.2h1.6M6 4h8M6 8h8M6 12h8"/>','Nummerierung',()=>triggerWordList('enumerate'),{id:'word-num-btn',ariaLabel:'Nummerierung'})),
        wordOnly(ribbonDropdown('',[
          {label:'1. / • / – (Gliederung mit Aufzählung)',wordOnly:true,action:()=>insertMultilevelList('enumerate','itemize')},
          {label:'1. / 1.1 / 1.2 (Nummerierte Ebenen)',wordOnly:true,action:()=>insertMultilevelList('enumerate','enumerate')},
          {label:'Beschreibungsliste (Begriff: Text)',wordOnly:true,action:()=>triggerWordList('description')},
        ],{id:'word-multilist-dd',class:'word-icon-btn',html:'<svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.35"><path d="M2 3.5h12M5 7.5h9M8 11.5h6"/><circle cx="3" cy="7.5" r=".9" fill="currentColor"/><circle cx="6" cy="11.5" r=".9" fill="currentColor"/></svg>',title:'Liste mit mehreren Ebenen',ariaLabel:'Liste mit mehreren Ebenen'})),
        wordOnly(wordIconBtn('<path d="M6 4h8M6 8h8M2 12h12M4.5 6L2 8l2.5 2"/>','Einzug verkleinern',()=>shared.adjustIndent?.(-1),{id:'word-outdent-btn',ariaLabel:'Einzug verkleinern'})),
        wordOnly(wordIconBtn('<path d="M6 4h8M6 8h8M2 12h12M2 6l2.5 2L2 10"/>','Einzug vergrößern',()=>shared.adjustIndent?.(1),{id:'word-indent-btn',ariaLabel:'Einzug vergrößern'})),
        wordOnly(ribbonDropdown('',[
          {label:'Aufsteigend sortieren (A → Z)',wordOnly:true,action:()=>shared.sortSelection?.(true)},
          {label:'Absteigend sortieren (Z → A)',wordOnly:true,action:()=>shared.sortSelection?.(false)},
        ],{id:'word-sort-dd',class:'word-icon-btn',html:'<span style="font-size:11px;font-weight:700;letter-spacing:-.5px">A↓Z</span>',title:'Absätze oder Listeneinträge sortieren',ariaLabel:'Sortieren'})),
        wordOnly(pilcrowBtn),
        wordOnly(take('#word-block-style')),
        wordOnly(take('#word-paragraph-styles','Formatvorlagen')),
      ],[
        wordOnly(alignLeftBtn),
        wordOnly(alignCenterBtn),
        wordOnly(alignRightBtn),
        wordOnly(alignJustifyBtn),
        wordOnly(ribbonDropdown('',[
          {label:'1,0 (Einfach)',wordOnly:true,action:()=>shared.setLineSpacing?.('1.0')},
          {label:'1,15 (Standard)',wordOnly:true,action:()=>shared.setLineSpacing?.('1.15')},
          {label:'1,5 Zeilen',wordOnly:true,action:()=>shared.setLineSpacing?.('1.5')},
          {label:'2,0 (Doppelt)',wordOnly:true,action:()=>shared.setLineSpacing?.('2.0')},
        ],{id:'word-linespace-dd',class:'word-icon-btn',html:'<svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.35"><path d="M3.5 3v10M2 4.5L3.5 3 5 4.5M2 11.5L3.5 13 5 11.5M7.5 4h6.5M7.5 8h6.5M7.5 12h6.5"/></svg>',title:'Zeilen- und Absatzabstand',ariaLabel:'Zeilen- und Absatzabstand'})),
        wordOnly(ribbonDropdown('',[
          {label:'Keine Schattierung',swatch:'none',wordOnly:true,action:()=>shared.setParagraphShading?.('none')},
          {label:'Zartgrau',swatch:'#F3F4F6',wordOnly:true,action:()=>shared.setParagraphShading?.('#F3F4F6')},
          {label:'Mint (Hinweis)',swatch:'#E6F4F1',wordOnly:true,action:()=>shared.setParagraphShading?.('#E6F4F1')},
          {label:'Warmgelb',swatch:'#FEF9C3',wordOnly:true,action:()=>shared.setParagraphShading?.('#FEF9C3')},
          {label:'Hellblau',swatch:'#E0F2FE',wordOnly:true,action:()=>shared.setParagraphShading?.('#E0F2FE')},
          {label:'Rosé',swatch:'#FCE7F3',wordOnly:true,action:()=>shared.setParagraphShading?.('#FCE7F3')},
        ],{id:'word-shading-dd',class:'word-icon-btn',html:'<svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.35"><path d="M3 8.5L7.5 4l4.5 4.5-4.5 4.5L3 8.5z"/><path d="M12.5 10.5c0 .9.7 1.7 1.2 2 .5-.3 1.2-1.1 1.2-2s-.6-1.5-1.2-1.5-1.2.6-1.2 1.5z" fill="currentColor" stroke="none"/></svg>',title:'Absatz-Schattierung',ariaLabel:'Schattierung'})),
        wordOnly(ribbonDropdown('',[
          {label:'Kein Rahmen',wordOnly:true,action:()=>shared.setParagraphBorder?.('none')},
          {label:'Rahmenlinie unten',wordOnly:true,action:()=>shared.setParagraphBorder?.('bottom')},
          {label:'Rahmenlinie oben',wordOnly:true,action:()=>shared.setParagraphBorder?.('top')},
          {label:'Außenrahmen (Box)',wordOnly:true,action:()=>shared.setParagraphBorder?.('box')},
          {label:'Akzentlinie links',wordOnly:true,action:()=>shared.setParagraphBorder?.('left')},
        ],{id:'word-border-dd',class:'word-icon-btn',html:'<svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.35"><rect x="2.5" y="2.5" width="11" height="11" stroke-dasharray="2 1.5"/><path d="M2.5 13.5h11"/></svg>',title:'Rahmenlinien',ariaLabel:'Rahmenlinien'})),
      ]),
    ],
    'Einfügen':[
      group('Verzeichnisse',
        wordOnly(take('[data-word-insert="contents"]','Inhaltsverzeichnis','Inhaltsverzeichnis einfügen oder einrichten')),
        button('Abbildungsverzeichnis',()=>openOrInsertFloatList('lof'),{id:'insert-lof-btn',title:'Abbildungsverzeichnis (\\listoffigures) einfügen oder verwalten'}),
        button('Tabellenverzeichnis',()=>openOrInsertFloatList('lot'),{id:'insert-lot-btn',title:'Tabellenverzeichnis (\\listoftables) einfügen oder verwalten'}),
        take('#abbr-open','Abkürzungsverzeichnis'),
        button('Literaturverzeichnis',()=>openOrInsertBibliography(),{id:'insert-bib-btn',title:'Literaturverzeichnis einfügen, aktualisieren oder verwalten'})),
      group('Elemente',
        ribbonDropdown('Tabelle',[
          {label:'Tabelle einfügen',sub:'Neue Tabelle mit Spalten und Zeilen',wordOnly:true,action:()=>$('[data-word-insert="table"]')?.click()},
          {label:'Tabelle zeichnen',sub:'Interaktives Tabellenraster anlegen',wordOnly:true,action:()=>$('#word-draw-table')?.click()},
          {label:'Tabelle aus Text',sub:'Markierten Text per KI in Tabelle umwandeln',action:()=>$('#open-table')?.click()},
        ],{id:'insert-table-dd',title:'Tabellen-Werkzeuge öffnen'}),
        ribbonDropdown('Bild & Formel',[
          {label:'Bild hochladen',sub:'PNG oder JPEG vom Computer, Ordner oder Repository',wordOnly:true,action:()=>$('[data-word-insert="image"]')?.click()},
          {label:'Formel einfügen',sub:'Abgesetzte oder Inline-Formel (LaTeX-Math)',wordOnly:true,action:()=>$('#word-formula')?.click()},
        ],{id:'insert-media-dd',title:'Bilder und Formeln einfügen'}),
        wordOnly(take('[data-word-insert="footnote"]','Fußnote'))),
      group('Links',
        wordIconBtn('<circle cx="8" cy="8" r="6"/><path d="M2 8h12M8 2c2 2 2 10 0 12M8 2c-2 2-2 10 0 12"/>','Hyperlink einfügen (\\href)',openInsertLinkDialog,{id:'insert-link-btn',label:'Link',class:'word-tall-btn'}),
        wordIconBtn('<path d="M4 2.5h8v11.5l-4-2.8-4 2.8V2.5z"/>','Textmarke einfügen (\\label)',openInsertBookmarkDialog,{id:'insert-bookmark-btn',label:'Textmarke',class:'word-tall-btn'}),
        wordIconBtn('<rect x="2.5" y="2.5" width="7" height="9" rx="1"/><path d="M9.5 6.5h4v7h-7v-2M8 8.5l2.5 2"/>','Querverweis auf Abbildung, Tabelle, Formel oder Textmarke',()=>dialogs.crossReference(),{id:'insert-xref-btn',label:'Querverweis',class:'word-tall-btn'})),
      group('Kopf- und Fußzeile',
        ribbonDropdown('Kopfzeile',[
          {label:'Kopfzeile bearbeiten …',sub:'Eigenen Text in die Kopfzeile setzen',action:()=>openHeaderFooterDialog('header')},
          {label:'Standard (Dokumenttitel)',sub:'Titel automatisch oben anzeigen',action:()=>shared.setHeaderFooter?.({header:'\\leftmark'})},
          {label:'Kopfzeile entfernen',sub:'Kopfzeile leeren',action:()=>shared.setHeaderFooter?.({header:''})},
        ],{id:'insert-header-dd',title:'Kopfzeile bearbeiten'}),
        ribbonDropdown('Fußzeile',[
          {label:'Fußzeile bearbeiten …',sub:'Eigenen Text in die Fußzeile setzen',action:()=>openHeaderFooterDialog('footer')},
          {label:'Standard (Autor / Entwurf)',sub:'Dezenten Hinweis unten anzeigen',action:()=>shared.setHeaderFooter?.({footer:'Manuskript'})},
          {label:'Fußzeile entfernen',sub:'Fußzeile leeren',action:()=>shared.setHeaderFooter?.({footer:''})},
        ],{id:'insert-footer-dd',title:'Fußzeile bearbeiten'}),
        ribbonDropdown('Seitenzahl',[
          {label:'Seitenanfang · Links',action:()=>shared.setHeaderFooter?.({pageNum:'top-left'})},
          {label:'Seitenanfang · Zentriert',action:()=>shared.setHeaderFooter?.({pageNum:'top-center'})},
          {label:'Seitenanfang · Rechts',action:()=>shared.setHeaderFooter?.({pageNum:'top-right'})},
          {label:'Seitenende · Links',action:()=>shared.setHeaderFooter?.({pageNum:'bottom-left'})},
          {label:'Seitenende · Zentriert',action:()=>shared.setHeaderFooter?.({pageNum:'bottom-center'})},
          {label:'Seitenende · Rechts',action:()=>shared.setHeaderFooter?.({pageNum:'bottom-right'})},
          {label:'Seitenzahlen entfernen',action:()=>shared.setHeaderFooter?.({pageNum:'none'})},
        ],{id:'insert-pagenum-dd',title:'Position der Seitenzahl wählen'})),
      group('Dokument',
        ribbonDropdown('Bausteine',[
          {label:'Titelblatt',sub:'Titel, Autoren, Affiliations & Journal bearbeiten',action:()=>$('#front-open')?.click()},
          {label:'Danksagung',sub:'Acknowledgements-Abschnitt einfügen',wordOnly:true,action:()=>$('#word-ack')?.click()},
          {label:'Seitenumbruch',sub:'Neuen Seitenumbruch (\\newpage) einfügen',action:()=>insertPageBreak()},
        ],{id:'insert-doc-dd',title:'Titelblatt, Danksagung & Seitenumbruch'}),
        button('Text generieren (KI)',()=>openDraftGenerator(),{id:'insert-ai-draft',title:'Neuen Textabschnitt nach Vorgaben, Wortanzahl und Argumentationskette generieren'})),
    ],
    Referenzen:[
      group('Zitieren',take('#open-zotero','Zitat aus Zotero'),citeLabel,take('#open-references','Zitierte Quellen'),take('#refresh-bibliography','Literaturverzeichnis aktualisieren')),
      group('Verweise',button('Querverweis',()=>dialogs.crossReference(),{title:'Verweis auf Abbildung, Tabelle, Formel oder Abschnitt'}),wordOnly(take('#eq-numbers','Formelnummern'))),
      group('Nachschlagen',button('Web-Recherche',()=>openWebResearch(),{id:'web-research-btn',title:'Allgemeine Internet-Recherche in eigenem Fenster (Google, DuckDuckGo, Wikipedia, Bing, Ecosia, Brave u. a.)'}),
        button('Quelle suchen',()=>searchSources(),{title:'Markierten Satz mit Perplexity nach Quellen durchsuchen'}),
        button('Literatur suchen',()=>openLiterature(),{title:'OpenAlex, Crossref, arXiv, Google Books, Google Scholar, Patents und Scopus'})),
    ],
    'Überprüfen':[
      group('Sprache',take('#spelling','Schreibprüfung'),take('#word-thesaurus','Thesaurus','Wort markieren, dann Synonyme zeigen'),take('#wording','Stelle prüfen','Markierten Satz prüfen und einen Vorschlag zum Übernehmen zeigen'),take('#open-style','Stil überarbeiten')),
      group('Übersetzen',take('#translate-tools')),
      group('Kommentare',take('#note-selection','Neuer Kommentar','Text markieren, dann kommentieren'),button('Alle Kommentare',()=>side.show('notes'))),
      group('Änderungen',trackButton,button('Änderungen ansehen',()=>side.show('changes'))),
      group('KI',button('KI-Chat',()=>side.show('chat'),{title:'Frage an das gewählte Modell, auch das lokale'}),
        button('Text generieren (KI)',()=>openDraftGenerator(),{id:'review-ai-draft',title:'Text komplett per KI nach Thema, Wortanzahl und Argumentationskette erstellen'}),
        button('KI-Detektor',()=>openAiDetector(),{id:'ai-detect-btn',title:'Textstellen auf KI-typische Muster prüfen, markieren und Confidence anzeigen'})),
    ],
    Layout:[
      group('LaTeX-Vorlage',take('#word-page-layout'),button('Verlagsvorlagen',()=>dialogs.applyTemplate(),{title:'Alle wissenschaftlichen Verlagsvorlagen durchsuchen, übernehmen oder als neues Word-Dokument starten'}),
        button('Vorlage importieren',()=>dialogs.importTemplate(),{title:'Eigene LaTeX-Vorlage einer Zeitschrift (.zip, .tex oder .cls) einlesen'}),
        button('Zurücksetzen',()=>dialogs.resetTemplate(),{id:'template-reset',title:'Stand vor der Umstellung wiederherstellen',hidden:true})),
      group('PDF',take('#update','PDF aktualisieren'),button('Build-Protokoll',()=>dialogs.buildLog(),{title:'Ausgabe des letzten LaTeX-Laufs'})),
    ],
    Ansicht:[
      group('Bereiche',...paneButtons,button('Lesemodus',()=>toggleReadingMode(),{id:'reading-mode-btn',title:'Ruhige Schreib- und Leseansicht mit kompakter Seitenleiste (Alt+Umschalt+L)'}),take('#word-outline-toggle','Gliederung','Navigation und Abschnittsgliederung ein- oder ausblenden'),button('Seitenleiste',()=>side.toggle())),
      group('PDF',button('Vorschau aktualisieren',()=>$('#update')?.click(),{title:'Vorschau / PDF aktualisieren'}),
        button('PDF-Protokoll',()=>dialogs.buildLog(),{title:'Protokoll des letzten LaTeX-Laufs'}),take('#fix'),take('#jump')),
      group('Zoom',button('−',()=>setZoom(zoom-.1),{'aria-label':'Verkleinern',title:'Text und PDF verkleinern'}),zoomValue,button('+',()=>setZoom(zoom+.1),{'aria-label':'Vergrößern',title:'Text und PDF vergrößern'}),button('100 %',()=>setZoom(1),{title:'Zoom auf 100 % zurücksetzen'})),
    ],
  };
  const panels={};
  let currentTab=localStorage.getItem('shell-tab')||'Start';
  if(!tabs[currentTab])currentTab='Start';
  const openTab=name=>{
    closeRibbonMenu();
    currentTab=name;localStorage.setItem('shell-tab',name);
    for(const [key,node] of Object.entries(panels))node.hidden=key!==name;
    tabRow.querySelectorAll('[role=tab]').forEach(node=>node.setAttribute('aria-selected',String(node.dataset.tab===name)));
  };
  for(const [name,groups] of Object.entries(tabs)){
    const panel=el('div',{style:'display:contents'},...groups.filter(Boolean));
    panels[name]=panel;ribbon.append(panel);
    tabRow.append(button(name,()=>openTab(name),{role:'tab',data:{tab:name}}));
  }
  const connDot=el('span',{class:'conn-dot','aria-hidden':'true'});
  const connCount=el('span',{class:'conn-count',text:'0'});
  const connectionsTabBtn=el('button',{type:'button',id:'connections-tab-btn',title:'KI-Modelle (OpenRouter, Gemini, OpenAI, Claude, Ollama) und Apps (GitHub, Zotero, Todoist, Slack) zentral verbinden'},
    connDot,el('span',{text:'Verbindungen'}),connCount);
  connectionsTabBtn.addEventListener('click',()=>openConnectionsHub('ai'));
  const findOpen=button('Suchen',()=>find.open(),{id:'find-open',title:'Suchen und Ersetzen (Strg+F)'});
  tabRow.append(connectionsTabBtn,el('span',{class:'spacer'}),findOpen);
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
  let hasLocalLatex=true;
  let livePreviewMode=false;
  window.manuscriptLivePreviewActive=false;
  window.manuscriptPdfColumnsOverride=0;
  let livePreviewTimer=0;
  let livePreviewTicket=0;
  let activeTemplateId='';
  let activeTemplateLabel='';
  let activeTemplateToken='';
  let activeColumnsOverride=0;
  let initialPdfLoaded=false;

  let cachedFloats=[];
  let floatsPanelOpen=false;

  function detectColumns(sourceText){
    const src=String(sourceText||'');
    const m=/\\documentclass(?:\[([^\]]*)\])?\s*\{([^{}]+)\}/.exec(src);
    if(!m)return 1;
    const opts=(m[1]||'').split(',').map(o=>o.trim().toLowerCase()).filter(Boolean);
    const cls=m[2].trim();
    if(opts.includes('onecolumn')||opts.includes('stix1col'))return 1;
    if(opts.includes('twocolumn')||opts.includes('iicol')||opts.includes('stix2col'))return 2;
    if(cls==='elsarticle'&&opts.includes('5p'))return 2;
    if(cls==='cas-dc')return 2;
    if(cls==='IEEEtran'&&!opts.includes('onecolumn'))return 2;
    if(cls==='revtex4-2'&&opts.includes('reprint'))return 2;
    if(cls==='acmart'&&opts.includes('sigconf'))return 2;
    if((cls==='sagej'||cls==='FrontiersinHarvard')&&!opts.includes('onecolumn'))return 2;
    if(/\\begin\{multicols\}\s*\{2\}/.test(src))return 2;
    return 1;
  }

  function currentPdfColumns(){
    if(activeColumnsOverride===1||activeColumnsOverride===2)return activeColumnsOverride;
    return detectColumns(editor.value);
  }

  async function applyFloatSpan(kind,number,span,position){
    try{
      const payload={text:editor.value,kind,number};
      if(span===1||span===2)payload.span=span;
      if(position==='t'||position==='b')payload.position=position;
      const res=await post('/svc/float-span',payload,'float-span');
      if(res.floats)cachedFloats=res.floats;
      if(res.text&&res.text!==editor.value){
        await setSource(res.text);
      }
      renderFloatsPanel();
      if(livePreviewMode){
        await renderLivePreview(currentPdfColumns(),activeTemplateId);
      }else{
        await compileAndShowRealPdf({columns:currentPdfColumns()});
      }
      const what=kind==='all'?'Alle Abbildungen & Tabellen':kind==='table'?(number==='all'?'Alle Tabellen':'Tabelle '+number):(number==='all'?'Alle Abbildungen':'Abbildung '+number);
      if(position==='t'||position==='b'){
        hint(what+' im 2-spaltigen PDF auf '+(position==='b'?'Unten ([b])':'Oben ([t])')+' gestellt.');
      }else{
        hint(what+' auf '+(Number(span)===2?'2-spaltig (volle Breite)':'1-spaltig')+' gestellt.');
      }
    }catch(error){hint(error.message);}
  }

  function renderFloatsPanel(){
    const panel=$('#pdf-floats-panel');
    if(!panel)return;
    panel.hidden=!floatsPanelOpen;
    $('#pdf-floats-btn')?.setAttribute('aria-pressed',String(floatsPanelOpen));
    if(!floatsPanelOpen)return;
    const cols=currentPdfColumns();
    const figs=cachedFloats.filter(f=>f.kind==='figure');
    const tabs=cachedFloats.filter(f=>f.kind==='table');
    const allFigs2=figs.length>0&&figs.every(f=>f.span===2);
    const allFigs1=figs.length>0&&figs.every(f=>f.span===1);
    const allTabs2=tabs.length>0&&tabs.every(f=>f.span===2);
    const allTabs1=tabs.length>0&&tabs.every(f=>f.span===1);
    const allTop=cachedFloats.length>0&&cachedFloats.every(f=>(f.position||'t')==='t');
    const allBot=cachedFloats.length>0&&cachedFloats.every(f=>f.position==='b');
    const nodes=[
      el('div',{class:'floats-panel-head'},
        el('strong',{text:cols===2?'Abb. & Tab. im 2-spaltigen PDF':'Abb. & Tab. im 1-spaltigen PDF'}),
        button('Schließen',()=>{floatsPanelOpen=false;renderFloatsPanel();},{class:'floats-close-btn'})),
    ];
    if(cols===2){
      nodes.push(
        el('p',{class:'muted',style:'margin:0;font-size:11px',text:'Im 2-spaltigen Layout werden Abbildungen und Tabellen ausschließlich oben ([t]) oder unten ([b]) positioniert.'}),
        el('div',{class:'floats-bulk-row'},
          el('span',{class:'floats-bulk-label',text:'Alle Abbildungen ('+figs.length+')'}),
          el('span',{class:'pdf-cols-group'},
            button('1-spaltig',()=>applyFloatSpan('figure','all',1),{'aria-pressed':String(allFigs1),disabled:!figs.length}),
            button('2-spaltig',()=>applyFloatSpan('figure','all',2),{'aria-pressed':String(allFigs2),disabled:!figs.length}))),
        el('div',{class:'floats-bulk-row'},
          el('span',{class:'floats-bulk-label',text:'Alle Tabellen ('+tabs.length+')'}),
          el('span',{class:'pdf-cols-group'},
            button('1-spaltig',()=>applyFloatSpan('table','all',1),{'aria-pressed':String(allTabs1),disabled:!tabs.length}),
            button('2-spaltig',()=>applyFloatSpan('table','all',2),{'aria-pressed':String(allTabs2),disabled:!tabs.length}))),
        el('div',{class:'floats-bulk-row'},
          el('span',{class:'floats-bulk-label',text:'Position (alle)'}),
          el('span',{class:'pdf-cols-group'},
            button('Alle oben [t]',()=>applyFloatSpan('all','all',undefined,'t'),{'aria-pressed':String(allTop),disabled:!cachedFloats.length}),
            button('Alle unten [b]',()=>applyFloatSpan('all','all',undefined,'b'),{'aria-pressed':String(allBot),disabled:!cachedFloats.length}))),
      );
    }else{
      nodes.push(el('p',{class:'muted',style:'margin:0;font-size:11.5px',text:'Im 1-spaltigen Layout stehen Abbildungen und Tabellen frei im Textfluss (keine Oben/Unten-Einschränkung).'}));
    }
    if(cachedFloats.length){
      const list=el('div',{class:'floats-item-list'});
      for(const f of cachedFloats){
        const prefix=f.kind==='table'?'Tab. '+f.number:'Abb. '+f.number;
        const pos=f.position==='b'?'b':'t';
        const rowControls=cols===2
          ?[
            el('span',{class:'pdf-cols-group'},
              button('1-sp.',()=>applyFloatSpan(f.kind,f.number,1),{'aria-pressed':String(f.span===1),title:'In einer Spalte'}),
              button('2-sp.',()=>applyFloatSpan(f.kind,f.number,2),{'aria-pressed':String(f.span===2),title:'Über beide Spalten (volle Breite)'})),
            el('span',{class:'pdf-cols-group'},
              button('Oben',()=>applyFloatSpan(f.kind,f.number,undefined,'t'),{'aria-pressed':String(pos==='t'),title:'Ganz oben auf der Seite/Spalte ([t])'}),
              button('Unten',()=>applyFloatSpan(f.kind,f.number,undefined,'b'),{'aria-pressed':String(pos==='b'),title:'Ganz unten auf der Seite/Spalte ([b])'})),
          ]
          :[el('span',{class:'muted',style:'font-size:11px',text:'Frei im Textfluss'})];
        list.append(el('div',{class:'floats-item-row'},
          el('span',{class:'floats-item-name',text:prefix+(f.caption?' · '+f.caption:''),title:prefix+(f.caption?' · '+f.caption:'')}),
          ...rowControls));
      }
      nodes.push(list);
    }else{
      nodes.push(el('p',{class:'muted',text:'Noch keine Abbildungen oder Tabellen im Manuskript.'}));
    }
    panel.replaceChildren(...nodes);
  }

  function ensurePdfPaneStructure(){
    const pagesBox=$('#pages');
    if(!pagesBox)return null;
    let bar=pagesBox.querySelector('#pdf-pane-bar');
    let floatsPanel=pagesBox.querySelector('#pdf-floats-panel');
    let sheets=pagesBox.querySelector('#pdf-sheets');
    if(!bar){
      const cols=currentPdfColumns();
      bar=el('div',{id:'pdf-pane-bar',class:'live-preview-bar'},
        el('span',{class:'live-preview-title',text:'PDF'}),
        el('span',{id:'pdf-tpl-meta',class:'pdf-tpl-meta',text:''}),
        el('span',{class:'pdf-cols-group',role:'group','aria-label':'PDF-Spalten'},
          button('1-spaltig',()=>applyColumns(1),{id:'pdf-col-one-btn','aria-pressed':String(cols===1),title:'Klassisches 1-spaltiges A4-PDF'}),
          button('2-spaltig',()=>applyColumns(2),{id:'pdf-col-two-btn','aria-pressed':String(cols===2),title:'Klassisches 2-spaltiges A4-PDF (Seitenumbruch pro Seite)'})),
        el('span',{class:'pdf-zoom-group',role:'group','aria-label':'PDF-Zoom'},
          button('−',()=>setPdfZoom(pdfZoom-.15),{'aria-label':'PDF verkleinern',title:'PDF verkleinern'}),
          el('span',{id:'pdf-zoom-val',class:'pdf-zoom-val',text:Math.round(pdfZoom*100)+' %'}),
          button('+',()=>setPdfZoom(pdfZoom+.15),{'aria-label':'PDF vergrößern',title:'PDF vergrößern'}),
          button('100 %',()=>setPdfZoom(1),{title:'PDF-Zoom zurücksetzen'})),
        button('Abb. & Tab.',async()=>{
          floatsPanelOpen=!floatsPanelOpen;
          if(floatsPanelOpen){
            try{const r=await post('/svc/floats',{text:editor.value},'list-floats');if(Array.isArray(r.floats))cachedFloats=r.floats;}catch{}
          }
          renderFloatsPanel();
        },{id:'pdf-floats-btn','aria-pressed':String(floatsPanelOpen),title:'Für Abbildungen und Tabellen 1-spaltig oder 2-spaltig (volle Breite) auswählen'}),
        el('span',{class:'pdf-cols-group',role:'group','aria-label':'Ansichtsmodus'},
          button('PDF',async()=>{
            await compileAndShowRealPdf({columns:currentPdfColumns()});
          },{id:'pdf-mode-pdf-btn','aria-pressed':String(!livePreviewMode),title:'Klassisches A4-PDF mit echten Seiten, Kopf-/Fußzeilen und Verlagslayout'}),
          button('Live',()=>{
            livePreviewMode=true;
            window.manuscriptLivePreviewActive=true;
            syncColumnsUi();
            renderLivePreview(currentPdfColumns(),activeTemplateId);
          },{id:'pdf-mode-live-btn','aria-pressed':String(livePreviewMode),title:'Schnelle HTML-Entwurfsansicht während des Tippens'})),
        button('⬇ PDF',async()=>{
          try{
            hint('A4-PDF wird erstellt …');
            const cols=currentPdfColumns();
            const tpl=activeTemplateId||$('#word-page-layout')?.value||'';
            let href='';
            if(tpl){
              const prev=await post('/project/template-preview',{text:editor.value,template:tpl,columns:cols},'compile-download');
              activeTemplateToken=prev.token||'';
              href=ctx.scoped('/project/template.pdf?v='+encodeURIComponent(prev.token)+'&download=1');
            }else{
              await post('/update',{text:editor.value,columns:cols},'compile-download');
              href=ctx.scoped('/preview.pdf?download=1&v='+Date.now());
            }
            const a=document.createElement('a');
            a.href=href;
            a.download='';
            document.body.append(a);a.click();a.remove();
            hint('A4-PDF wurde erstellt und heruntergeladen.');
          }catch(error){hint(error.message);}
        },{id:'pdf-download-btn',title:'Aktuelles Manuskript in der gewählten Vorlage als A4-PDF herunterladen'}));
    }
    if(!floatsPanel){
      floatsPanel=el('div',{id:'pdf-floats-panel',class:'pdf-floats-panel',hidden:true});
    }
    if(!sheets){
      sheets=el('div',{id:'pdf-sheets'});
      const existing=[...pagesBox.children].filter(n=>n!==bar&&n!==floatsPanel);
      if(existing.length)sheets.append(...existing);
      sheets.addEventListener('click',event=>{
        const btn=event.target?.closest?.('.pdf-float-bar button[data-set-span], .pdf-page-float-pill button[data-set-span], .pdf-float-bar button[data-set-pos], .pdf-page-float-pill button[data-set-pos]');
        if(!btn)return;
        const wrap=btn.closest('.pdf-float-bar, .pdf-page-float-pill');
        const kind=wrap?.dataset.floatKind;
        const num=Number(wrap?.dataset.floatNum);
        const span=Number(btn.dataset.setSpan);
        const pos=btn.dataset.setPos;
        if(kind&&num&&(span===1||span===2)){
          event.preventDefault();
          applyFloatSpan(kind,num,span);
        }else if(kind&&num&&(pos==='t'||pos==='b')){
          event.preventDefault();
          applyFloatSpan(kind,num,undefined,pos);
        }
      });
    }
    if(!pagesBox.dataset.zoomWheelWired){
      pagesBox.dataset.zoomWheelWired='1';
      pagesBox.addEventListener('wheel',event=>{
        if(!(event.ctrlKey||event.metaKey))return;
        event.preventDefault();
        setPdfZoom(pdfZoom+(event.deltaY<0?.1:-.1));
      },{passive:false});
    }
    if(pagesBox.children.length!==3||pagesBox.children[0]!==bar||pagesBox.children[1]!==floatsPanel||pagesBox.children[2]!==sheets){
      pagesBox.replaceChildren(bar,floatsPanel,sheets);
    }
    return {pagesBox,bar,floatsPanel,sheets};
  }

  // Place clickable 1-sp. | 2-sp. and Oben | Unten float pills beside Figure/Table captions on 2-column A4 PDF pages
  function parseSourceFloatMeta(src){
    const map=new Map();
    const counts={figure:0,table:0};
    const re=/\\begin\{(figure|table)(\*?)\}(?:\[([^\]]*)\])?/g;
    let m;
    while((m=re.exec(String(src||'')))){
      const kind=m[1];
      counts[kind]+=1;
      const rawPos=String(m[3]||'');
      const pos=/b/i.test(rawPos)&&!/t/i.test(rawPos)?'b':'t';
      map.set(`${kind}:${counts[kind]}`,{span:m[2]==='*'?2:1,position:pos});
    }
    return map;
  }
  function romanToInt(str){
    const vals={I:1,V:5,X:10,L:50,C:100};
    let n=0;
    const s=String(str||'').toUpperCase();
    for(let i=0;i<s.length;i++){
      const cur=vals[s[i]]||0,next=vals[s[i+1]]||0;
      n+=cur<next?-cur:cur;
    }
    return n;
  }
  document.addEventListener('manuscript-pdf-page-rendered',event=>{
    const {sheet,textDivs}=event.detail||{};
    if(!sheet||!Array.isArray(textDivs)||currentPdfColumns()!==2)return;
    sheet.querySelectorAll('.pdf-page-float-pill').forEach(n=>n.remove());
    const meta=parseSourceFloatMeta(editor.value);
    const placed=new Set();
    const sheetRect=sheet.getBoundingClientRect();
    if(!sheetRect.width||!sheetRect.height)return;
    for(const div of textDivs){
      const txt=String(div.textContent||'').trim();
      const fm=/^(?:Fig\.?|Figure|Abb\.?|Abbildung)\s*(\d+)\s*[.:–—-]?/i.exec(txt);
      const tm=/^(?:Table|TABLE|Tab\.?|Tabelle)\s*(\d+|[IVXL]+)\s*[.:–—-]?/i.exec(txt);
      let kind='',num=0;
      if(fm){kind='figure';num=Number(fm[1]);}
      else if(tm){kind='table';num=/^\d+$/.test(tm[1])?Number(tm[1]):romanToInt(tm[1]);}
      if(!kind||!num)continue;
      const key=`${kind}:${num}`;
      if(placed.has(key)||!meta.has(key))continue;
      placed.add(key);
      const info=meta.get(key)||{span:1,position:'t'};
      const r=div.getBoundingClientRect();
      const topPct=Math.max(1,Math.min(94,((r.top-sheetRect.top)/sheetRect.height)*100));
      const rawLeftPct=((r.left-sheetRect.left)/sheetRect.width)*100;
      const horizPos=rawLeftPct>35?'right:6px':`left:${Math.max(1,rawLeftPct).toFixed(2)}%`;
      const pill=el('div',{class:'pdf-page-float-pill',data:{floatKind:kind,floatNum:String(num)},style:`top:calc(${topPct.toFixed(2)}% - 20px);${horizPos};max-width:calc(100% - 12px)`},
        el('span',{class:'fp-lbl',text:(kind==='table'?'Tab. ':'Abb. ')+num}),
        button('1-sp.',null,{data:{setSpan:'1'},'aria-pressed':String(info.span===1),title:'In einer Spalte platzieren'}),
        button('2-sp.',null,{data:{setSpan:'2'},'aria-pressed':String(info.span===2),title:'Über beide Spalten (volle Breite)'}),
        el('span',{class:'fp-sep'}),
        button('Oben',null,{data:{setPos:'t'},'aria-pressed':String(info.position==='t'),title:'Ganz oben positionieren ([t])'}),
        button('Unten',null,{data:{setPos:'b'},'aria-pressed':String(info.position==='b'),title:'Ganz unten positionieren ([b])'}));
      sheet.append(pill);
    }
  });

  async function compileAndShowRealPdf(opts={}){
    const pane=ensurePdfPaneStructure();
    if(!pane)return;
    livePreviewMode=false;
    window.manuscriptLivePreviewActive=false;
    const tpl=(opts.template!==undefined?opts.template:(activeTemplateId||$('#word-page-layout')?.value||''))||'';
    const cols=opts.columns||(activeColumnsOverride||detectColumns(editor.value));
    syncColumnsUi(cols);
    hint('A4-PDF wird erstellt …');
    try{
      if(tpl){
        const preview=await post('/project/template-preview',{text:editor.value,template:tpl,columns:cols},'compile-template-pdf');
        activeTemplateToken=preview.token||'';
        if(preview.title)activeTemplateLabel=preview.title;
        if(preview.columns)syncColumnsUi(preview.columns);
        await ctx.showPdf(preview.token,ctx.scoped('/project/template.pdf?v='+preview.token),true);
        hint('PDF aktuell · '+(preview.title||tpl)+' ('+(preview.columns||cols)+'-spaltig)');
      }else{
        const compiled=await post('/update',{text:editor.value,columns:cols},'compile-pdf');
        if(compiled.templateLabel)activeTemplateLabel=compiled.templateLabel;
        if(compiled.columns)syncColumnsUi(compiled.columns);
        await ctx.showPdf('pdf-'+(compiled?.revision||Date.now()),ctx.scoped('/preview.pdf?v='+(compiled?.revision||Date.now())),true);
        hint(compiled?.message||'PDF aktuell');
      }
      initialPdfLoaded=true;
    }catch(error){
      hint(error.message||'PDF-Erstellung fehlgeschlagen.');
    }
  }

  async function renderLivePreview(cols=currentPdfColumns(),previewTemplate=activeTemplateId){
    const pane=ensurePdfPaneStructure();
    if(!pane||!livePreviewMode)return;
    window.manuscriptLivePreviewActive=true;
    const ticket=++livePreviewTicket;
    const scroll=pane.pagesBox.scrollTop;
    syncColumnsUi(cols);
    try{
      const res=await post('/project/preview-html',{text:editor.value,columns:cols,template:previewTemplate||undefined},'preview-html');
      if(ticket!==livePreviewTicket||!livePreviewMode)return;
      if(res?.templateLabel)activeTemplateLabel=res.templateLabel;
      if(Array.isArray(res?.floats)){
        cachedFloats=res.floats;
        if(floatsPanelOpen)renderFloatsPanel();
      }
      if(res?.templateCss){
        let styleNode=document.getElementById('pdf-live-template-css');
        if(!styleNode){
          styleNode=document.createElement('style');
          styleNode.id='pdf-live-template-css';
          document.head.append(styleNode);
        }
        styleNode.textContent=res.templateCss;
      }
      if(res?.html){
        pane.sheets.innerHTML=res.html;
        pane.pagesBox.scrollTop=scroll;
      }
      syncColumnsUi(res?.columns||cols);
    }catch(error){
      if(ticket===livePreviewTicket)hint(error.message);
    }
  }

  function ensureInitialPdf(){
    ensurePdfPaneStructure();
    syncColumnsUi();
    if(!initialPdfLoaded&&editor.value&&!livePreviewMode){
      initialPdfLoaded=true;
      compileAndShowRealPdf();
    }
  }

  get('/health').then(h=>{
    hasLocalLatex=Boolean(h?.compiler&&h.compiler!=='prebuilt');
    ensureInitialPdf();
  }).catch(()=>{
    ensureInitialPdf();
  });

  function scheduleLivePreview(){
    if(!initialPdfLoaded&&editor.value&&!livePreviewMode){
      ensureInitialPdf();
      return;
    }
    if(!livePreviewMode)return;
    clearTimeout(livePreviewTimer);
    livePreviewTimer=setTimeout(()=>renderLivePreview(currentPdfColumns(),activeTemplateId),240);
  }
  editor.addEventListener('input',scheduleLivePreview);
  document.addEventListener('manuscript-layout-rendered',scheduleLivePreview);
  document.addEventListener('manuscript-live-preview-refresh',()=>{
    if(livePreviewMode)renderLivePreview(currentPdfColumns(),activeTemplateId);
    else compileAndShowRealPdf();
  });
  document.addEventListener('manuscript-pdf-updated',event=>{
    const d=event.detail||{};
    livePreviewMode=false;
    window.manuscriptLivePreviewActive=false;
    if(d.title||d.templateLabel)activeTemplateLabel=d.title||d.templateLabel;
    syncColumnsUi(d.columns||currentPdfColumns());
  });
  document.addEventListener('manuscript-template',event=>{
    const detail=event.detail||{};
    activeTemplateId=detail.template||'';
    activeTemplateLabel=detail.title||'';
    activeTemplateToken=detail.token||'';
    activeColumnsOverride=detail.columns?Number(detail.columns):0;
    window.manuscriptPdfColumnsOverride=activeColumnsOverride;
    livePreviewMode=false;
    window.manuscriptLivePreviewActive=false;
    const nextCols=activeColumnsOverride||detectColumns(editor.value);
    syncColumnsUi(nextCols);
    if(!detail.token&&!detail.applied){
      compileAndShowRealPdf({template:activeTemplateId,columns:nextCols});
    }
  });

  function syncColumnsUi(cols=currentPdfColumns()){
    ensurePdfPaneStructure();
    $('#word-prose')?.classList.remove('word-two-column');
    $('#pdf-col-one-btn')?.setAttribute('aria-pressed',String(cols===1));
    $('#pdf-col-two-btn')?.setAttribute('aria-pressed',String(cols===2));
    $('#pdf-mode-live-btn')?.setAttribute('aria-pressed',String(livePreviewMode));
    $('#pdf-mode-pdf-btn')?.setAttribute('aria-pressed',String(!livePreviewMode));
    $('#pdf-floats-btn')?.setAttribute('aria-pressed',String(floatsPanelOpen));
    if(floatsPanelOpen)renderFloatsPanel();
    const meta=$('#pdf-tpl-meta');
    if(meta){
      const shortLabel=activeTemplateLabel?activeTemplateLabel.replace(/\s*\([^)]*\)\s*$/,'').trim():'';
      meta.textContent=shortLabel?`· ${shortLabel}`:'';
      meta.title=activeTemplateLabel||'Aktuelle Vorlage';
    }
  }

  async function applyColumns(targetCols){
    const cols=Number(targetCols)===2?2:1;
    try{
      activeColumnsOverride=cols;
      window.manuscriptPdfColumnsOverride=cols;
      const res=await post('/svc/template-columns',{text:editor.value,columns:cols},'template-columns');
      if(res.text&&res.text!==editor.value){
        await setSource(res.text,0);
      }
      const resolved=cols;
      syncColumnsUi(resolved);
      if(livePreviewMode){
        await renderLivePreview(resolved,activeTemplateId);
        hint('Vorschau auf '+resolved+'-spaltig gestellt.');
      }else{
        await compileAndShowRealPdf({template:activeTemplateId,columns:resolved});
        hint('A4-PDF auf '+resolved+'-spaltig neu erstellt.');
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
    function close(){open=false;localStorage.setItem('shell-side-open','0');paint();document.dispatchEvent(new CustomEvent('shell-side',{detail:''}));}
    function toggle(){open=!open;localStorage.setItem('shell-side-open',open?'1':'0');paint();document.dispatchEvent(new CustomEvent('shell-side',{detail:open?current:''}));}
    paint();
    return {show,close,toggle,bodies,badges,get current(){return open?current:'';}};
  })();

  // KI-Chat: the existing chat moves into the panel; free and own services can be connected here.
  const chat=$('#ai-chat');
  let catalog=[];
  let lastConnSnapshot=null;
  const syncAiSidebarState=()=>{
    const ready=catalog.filter(m=>m.ready);
    const hasSelectOption=Boolean(document.querySelector('#ai-model option:not([disabled])'));
    const hasConnAi=Number(lastConnSnapshot?.connectedAiCount||0)>0;
    const isConnected=ready.length>0||hasSelectOption||hasConnAi;
    const callout=document.getElementById('ai-connect-callout');
    if(callout)callout.hidden=isConnected;
  };
  const refreshModelsEverywhere=async()=>{
    try{
      await Promise.all([
        ctx.loadModels?.(),
        ctx.paintGitHub?.(),
      ]);
      catalog=(await get('/authoring/capabilities')).models||[];
    }catch{catalog=[];}
    await refreshConnectionsBadge();
    syncAiSidebarState();
  };
  if(chat){
    chat.hidden=false;side.bodies.chat.append(chat);
    const draftTrigger=button('Text generieren (KI)',()=>openDraftGenerator(),{class:'primary',style:'width:100%;margin-bottom:8px',title:'Kompletten Text nach Thema, Wortzahl und Argumentationskette generieren'});
    side.bodies.chat.prepend(draftTrigger);

    // Streamlined model picker row: ONLY connected models + 1-click Verbindungen trigger (no key clutter!)
    const modelSel=$('#ai-model');
    const modelLabel=modelSel?.closest('label');
    const manageConnBtn=button('Verbindungen',()=>openConnectionsHub('ai'),{id:'side-ai-conn-btn',title:'KI-Modelle verbinden oder wechseln'});
    if(modelSel&&modelLabel){
      const bar=el('div',{class:'ai-model-bar'},modelSel,manageConnBtn);
      modelLabel.replaceWith(bar);
    }

    const callout=el('div',{id:'ai-connect-callout',class:'ai-connect-callout',hidden:true},
      el('p',{text:'Noch kein KI-Modell verbunden. Verbinde OpenRouter (1-Klick-Anmeldung für GPT, Claude & Gemini), Gemini, OpenAI, Claude oder lokales Ollama zentral unter „Verbindungen“.'}),
      button('KI jetzt verbinden →',()=>openConnectionsHub('ai'),{class:'primary'}));
    $('#ai-model-note')?.after(callout);

    $('#ai-model')?.addEventListener('change',()=>{sessionStorage.setItem('shell-model-picked','1');});
    const how=el('p',{class:'muted',text:'Modell wählen und schreiben. Eingabe sendet, Umschalt+Eingabe macht eine neue Zeile. Das Modell sieht Titel und Abstract.'});
    $('#ai-chat-text')?.before(how);
    const statusButton=$('#ai-chat-status');
    if(statusButton)statusButton.hidden=true;
    $('#ai-chat-text')?.addEventListener('keydown',event=>{
      if(event.key==='Enter'&&!event.shiftKey){event.preventDefault();$('#ai-chat-send')?.click();}
    });
    document.addEventListener('shell-side',async event=>{
      if(event.detail!=='chat')return;
      await refreshModelsEverywhere();
    });
    document.addEventListener('manuscript-models-loaded',event=>{
      if(Array.isArray(event.detail?.models))catalog=event.detail.models;
      syncAiSidebarState();
    });
    setTimeout(refreshModelsEverywhere,900);
  }

  // Full AI text generator dialog (topic, target words, argumentation chain, chosen model).
  async function openDraftGenerator(){
    document.getElementById('ai-draft-dialog')?.remove();
    const heldSelection=wordMode()?shared.currentSelection?.():{source:editor.value,start:editor.selectionStart,end:editor.selectionEnd};
    let models=[];
    try{models=(await get('/authoring/capabilities')).models||[];}catch{}
    const readyModels=models.filter(m=>m.ready);
    const dlg=el('dialog',{id:'ai-draft-dialog'});
    const modelSel=el('select',{'aria-label':'Sprachmodell'});
    if(readyModels.length){
      for(const m of readyModels){
        modelSel.add(new Option(m.label,m.id));
      }
      const curModel=$('#ai-model')?.value||'';
      if(curModel&&readyModels.some(m=>m.id===curModel))modelSel.value=curModel;
      else modelSel.value=readyModels[0].id;
    }else{
      const opt=new Option('Kein Modell verbunden','');
      opt.disabled=true;
      modelSel.add(opt);
      modelSel.disabled=true;
    }

    const topicInput=el('textarea',{rows:3,placeholder:'Beschreibe kurz, was dieser Abschnitt ausdrücken soll (z. B. Warum Sektorenkopplung die Netzspitzen in Wien 2040 reduziert …)'});
    const wordsInput=el('input',{type:'number',min:30,max:2500,step:10,value:'200','aria-label':'Ziel-Wortanzahl'});
    const presetRow=el('div',{class:'draft-presets'},
      ...[100,200,400,800].map(n=>button(n+' W.',()=>{wordsInput.value=String(n);},{class:'quiet'})));
    const argInput=el('textarea',{rows:4,placeholder:'Argumentationskette (ein Gedankenschritt pro Zeile):\n1. Ausgangslage / Problemstellung\n2. Methodik bzw. zentrale Evidenz\n3. Ergebnis und Einordnung\n4. Schlussfolgerung'});
    const langSel=el('select',{'aria-label':'Sprache'},
      new Option('Englisch (Wissenschaftlich)','en'),
      new Option('Deutsch (Wissenschaftlich)','de'));
    const toneSel=el('select',{'aria-label':'Stil / Ton'},
      new Option('Wissenschaftlich & sachlich','wissenschaftlich, sachlich und präzise'),
      new Option('Prägnant & verständlich','klar, direkt und gut lesbar'),
      new Option('Abstract / Zusammenfassung','kompakter Abstract-Stil'),
      new Option('Diskussion & kritische Einordnung','diskutierend, abwägend und analytisch'));
    const previewBox=el('textarea',{rows:8,placeholder:'Der generierte Text erscheint hier und kann vor dem Einfügen noch bearbeitet werden …','aria-label':'Generierter Text'});
    const wcLabel=el('span',{class:'muted',text:''});
    const status=el('p',{class:'muted',role:'status'});
    const updatePreviewWc=()=>{
      const n=(previewBox.value.trim().match(/\S+/g)||[]).length;
      wcLabel.textContent=n?(n+' Wörter im Entwurf'):'';
      insertBtn.disabled=!previewBox.value.trim();
    };
    previewBox.addEventListener('input',updatePreviewWc);

    const genBtn=button('Text generieren',async()=>{
      const topic=topicInput.value.trim();
      if(topic.length<5){status.textContent='Bitte beschreibe kurz, was im Text stehen soll.';topicInput.focus();return;}
      genBtn.disabled=true;
      status.textContent='Generiere Textentwurf mit '+(modelSel.selectedOptions[0]?.textContent||'gewähltem Modell')+' …';
      try{
        const abs=/\\begin\{abstract\}([\s\S]*?)\\end\{abstract\}/.exec(editor.value);
        const context=abs?abs[1].replace(/\\[a-zA-Z]+\*?(?:\[[^\]]*\])?(?:\{[^{}]*\})?/g,' ').replace(/\s+/g,' ').trim().slice(0,400):'';
        const res=await post('/authoring/generate',{
          feature:'draft',
          model:modelSel.value,
          topic,
          words:Number(wordsInput.value)||200,
          argumentation:argInput.value.trim(),
          language:langSel.value,
          tone:toneSel.value,
          context,
        },'generate-draft');
        const generated=String(res.text||res.answer||res.suggestion||'').trim();
        if(!generated)throw Error('Das Modell hat keinen Text geliefert.');
        previewBox.value=generated;
        updatePreviewWc();
        status.textContent='Entwurf fertig. Du kannst ihn bearbeiten und direkt an der Cursorstelle einfügen.';
      }catch(error){
        status.textContent=modelNotice(error.message);
      }finally{genBtn.disabled=false;}
    },{class:'primary'});

    const insertBtn=button('An Cursorstelle einfügen',async()=>{
      const text=previewBox.value.trim();
      if(!text)return;
      dlg.close();
      if(wordMode()){
        const sel=heldSelection||shared.currentSelection?.();
        if(sel&&Number.isInteger(sel.start)){
          const padBefore=sel.start>0&&!/[\s\n]$/.test(editor.value.slice(0,sel.start))?'\n\n':'';
          const padAfter=sel.end<editor.value.length&&!/^[\s\n]/.test(editor.value.slice(sel.end))?'\n\n':'';
          const ins=padBefore+text+padAfter;
          await shared.editMarkup({source:editor.value},{start:sel.start,end:sel.end,text:ins,position:sel.start+ins.length});
        }else{
          const endDoc=editor.value.lastIndexOf('\\end{document}');
          const pos=endDoc>0?endDoc:editor.value.length;
          await setSource(editor.value.slice(0,pos)+'\n\n'+text+'\n\n'+editor.value.slice(pos),pos+2);
        }
      }else{
        const start=heldSelection?.start??editor.selectionStart;
        const end=heldSelection?.end??editor.selectionEnd;
        await setSource(editor.value.slice(0,start)+text+editor.value.slice(end),start+text.length);
      }
      hint('KI-Text im Manuskript eingefügt.');
    },{class:'primary',disabled:true});

    dlg.append(
      el('h2',{text:'Text generieren (KI)'}),
      el('div',{class:'grid2'},
        el('label',{},'Modell',modelSel),
        el('label',{},'Ziel-Wortanzahl',el('div',{class:'draft-wc-row'},wordsInput,presetRow)),
        el('label',{},'Sprache',langSel),
        el('label',{},'Ton & Stil',toneSel),
        el('label',{class:'wide'},'Was möchtest du sagen? (Inhalt & Ziel)',topicInput),
        el('label',{class:'wide'},'Argumentationskette (optional, ein Schritt pro Zeile)',argInput),
      ),
      el('div',{class:'tools',style:'margin:8px 0'},genBtn,button('Verbindungen öffnen',()=>{dlg.close();openConnectionsHub('ai');},{class:'quiet'}),wcLabel),
      status,
      el('label',{class:'wide',style:'display:flex;flex-direction:column;gap:4px'},'Generierter Entwurf (editierbar)',previewBox),
      el('div',{class:'actions'},insertBtn,button('Schließen',()=>dlg.close())));
    dlg.addEventListener('close',()=>dlg.remove());
    document.body.append(dlg);
    dlg.showModal();
    topicInput.focus();
  }

  // Schreibprüfung: clean Grammarly-style category filter + card list in the sidebar.
  const reviewDock=$('#review-dock');
  if(reviewDock){
    const empty=el('p',{class:'empty',text:'Die Schreibprüfung ist aus. Einschalten unter Überprüfen › Schreibprüfung.'});
    const jump=el('div',{class:'panel-head review-filter-bar',hidden:true});
    side.bodies.review.append(jump,empty,reviewDock);
    document.addEventListener('manuscript-review',event=>{
      const pack=event.detail,issues=Array.isArray(pack)?pack:(pack?.issues||[]);
      const running=Boolean(pack?.running);
      const counts=$('.review-counts');
      if(counts&&counts.parentElement!==jump)jump.append(counts);
      jump.hidden=!counts||!issues.length;
      const on=$('#spelling')?.getAttribute('aria-pressed')==='true',total=issues.length;
      side.badges.review.textContent=on&&total?String(total):'';
      empty.hidden=on&&(total>0||running);
      empty.textContent=on?'Keine Auffälligkeiten gefunden. Einen Satz markieren und „Stil überarbeiten“ wählen holt direkte Formulierungs-Varianten.':'Die Schreibprüfung ist aus. Einschalten unter Überprüfen › Schreibprüfung.';
    });
    document.addEventListener('manuscript-review-focus',()=>{
      side.show('review');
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
  function openLiteraturePdfViewer(hit,pdfUrl,onDirectCite){
    document.getElementById('lit-pdf-dialog')?.remove();
    const dlg=el('dialog',{id:'lit-pdf-dialog'});
    const proxyUrl='/literature/pdf-proxy?url='+encodeURIComponent(pdfUrl);
    const citeBtn=button('Direkt zitieren',async()=>{
      citeBtn.disabled=true;
      const ok=await onDirectCite();
      if(ok)citeBtn.textContent='Zitiert ✓';
      else citeBtn.disabled=false;
    },{class:'primary'});
    const header=el('div',{class:'lit-pdf-head'},
      el('div',{class:'lit-pdf-meta'},
        el('strong',{text:hit.title||'PDF-Ansicht'}),
        el('span',{class:'muted',text:[hit.authors,hit.year,hit.journal||hit.publisher].filter(Boolean).join(' · ')})),
      el('div',{class:'lit-pdf-actions'},
        citeBtn,
        el('a',{class:'lit-link',href:pdfUrl,target:'_blank',rel:'noopener noreferrer',text:'PDF im Tab öffnen ↗'}),
        hit.url&&hit.url!==pdfUrl?el('a',{class:'lit-link',href:hit.url,target:'_blank',rel:'noopener noreferrer',text:'Verlagsseite ↗'}):null,
        button('Schließen',()=>dlg.close())));
    const status=el('p',{class:'muted lit-pdf-status',text:'PDF wird geladen …'});
    const frame=el('iframe',{class:'lit-pdf-frame',src:proxyUrl,title:hit.title||'PDF-Vorschau'});
    frame.addEventListener('load',()=>{status.textContent='Falls der Browser das PDF blockiert, nutze oben „PDF im Tab öffnen ↗“.';});
    dlg.append(header,status,frame);
    dlg.addEventListener('close',()=>dlg.remove());
    document.body.append(dlg);
    dlg.showModal();
  }

  function openLiterature(){
    document.getElementById('literature-dialog')?.remove();
    // Remember cursor/selection before opening the modal so "Direkt zitieren" inserts right at the cursor!
    let heldSelection=wordMode()?shared.currentSelection?.():{source:editor.value,start:editor.selectionStart,end:editor.selectionEnd};
    const dialog=el('dialog',{id:'literature-dialog'});
    dialog.append(el('h2',{text:'Literatur & Patente suchen'}));

    const query=el('input',{type:'search',placeholder:'Titel, Thema, Autor, DOI oder Patent …','aria-label':'Suchbegriff'});
    const marked=String(getSelection()||'').replace(/\s+/g,' ').trim();
    if(marked.length>=3&&marked.length<180)query.value=marked;

    const sortSel=el('select',{'aria-label':'Sortierung'},
      new Option('Sortierung: Relevanz','relevance'),
      new Option('Neueste zuerst','newest'),
      new Option('Älteste zuerst','oldest'),
      new Option('Meistzitiert','citations'));

    const dbBar=el('div',{class:'lit-db-bar'});
    const filterBar=el('div',{class:'lit-filter-bar'});
    const pubSel=el('select',{'aria-label':'Nach Verlag filtern'},new Option('Alle Verlage',''));
    const journalSel=el('select',{'aria-label':'Nach Journal filtern'},new Option('Alle Journals',''));
    const typeSel=el('select',{'aria-label':'Nach Dokumenttyp filtern'},
      new Option('Alle Typen',''),
      new Option('Zeitschriftenartikel','article'),
      new Option('Konferenzbeitrag','conference'),
      new Option('Preprint','preprint'),
      new Option('Buch','book'),
      new Option('Buchkapitel','chapter'));
    const yearFromIn=el('input',{type:'number',min:1800,max:2100,placeholder:'Jahr ab','aria-label':'Jahr ab',class:'lit-year-in'});
    const yearToIn=el('input',{type:'number',min:1800,max:2100,placeholder:'Jahr bis','aria-label':'Jahr bis',class:'lit-year-in'});
    const textFilterIn=el('input',{type:'search',placeholder:'In Treffern filtern (Autor, Titel …)','aria-label':'In Treffern filtern',class:'lit-local-search'});
    const oaOnlyChk=el('input',{type:'checkbox'});
    const resetFiltersBtn=button('Filter zurücksetzen',()=>{
      pubSel.value='';journalSel.value='';typeSel.value='';
      yearFromIn.value='';yearToIn.value='';textFilterIn.value='';
      oaOnlyChk.checked=false;
      paintHits();
    },{class:'quiet'});
    filterBar.append(
      pubSel,journalSel,typeSel,
      el('span',{class:'lit-year-group'},yearFromIn,el('span',{text:'–'}),yearToIn),
      textFilterIn,
      el('label',{class:'lit-oa-check'},oaOnlyChk,' Nur Open Access / PDF'),
      resetFiltersBtn);

    const linksBar=el('div',{class:'lit-links'});
    const summaryBar=el('div',{class:'lit-summary'});
    const list=el('div',{class:'lit-results-list'});
    const loadMoreWrap=el('div',{class:'lit-load-more',hidden:true});

    // Optional API keys & Zotero Cloud Connect drawer (clean, non-intrusive)
    const openAlexKeyIn=el('input',{type:'password',placeholder:'Optional: OpenAlex API-Key (kostenlos auf openalex.org)','aria-label':'OpenAlex API-Key',autocomplete:'off'});
    const scopusKeyIn=el('input',{type:'password',placeholder:'Optional: Scopus API-Key','aria-label':'Scopus-Schlüssel',autocomplete:'off'});
    const zoteroUserIn=el('input',{type:'text',placeholder:'Zotero User-ID (z. B. 1234567)','aria-label':'Zotero User-ID',autocomplete:'off'});
    const zoteroKeyIn=el('input',{type:'password',placeholder:'Zotero Web API-Key','aria-label':'Zotero Web API-Key',autocomplete:'off'});
    const keysDrawer=el('details',{class:'lit-keys-drawer'},
      el('summary',{text:'Optionale API-Schlüssel (OpenAlex, Scopus) & Zotero-Konto verbinden'}),
      el('div',{class:'lit-keys-grid'},
        el('div',{class:'key-row'},openAlexKeyIn,button('OpenAlex speichern',async()=>{
          try{await post('/svc/key',{name:'openalex',value:openAlexKeyIn.value});openAlexKeyIn.value='';hint('OpenAlex-Schlüssel gespeichert. Suche wird aktualisiert …');run(1,false);}
          catch(error){hint(error.message);}
        })),
        el('div',{class:'key-row'},scopusKeyIn,button('Scopus speichern',async()=>{
          try{await post('/svc/key',{name:'scopus',value:scopusKeyIn.value});scopusKeyIn.value='';hint('Scopus-Schlüssel gespeichert. Suche wird aktualisiert …');run(1,false);}
          catch(error){hint(error.message);}
        })),
        el('div',{class:'key-row'},zoteroUserIn,zoteroKeyIn,button('Zotero verbinden',async()=>{
          try{await post('/zotero/connect',{userId:zoteroUserIn.value.trim(),apiKey:zoteroKeyIn.value.trim()});zoteroKeyIn.value='';hint('Zotero Web API verbunden.');}
          catch(error){hint(error.message);}
        }))));

    const DB_DEFS=[
      {id:'crossref',label:'Crossref'},
      {id:'europepmc',label:'Europe PMC'},
      {id:'doaj',label:'DOAJ'},
      {id:'arxiv',label:'arXiv'},
      {id:'hal',label:'HAL'},
      {id:'openlibrary',label:'Open Library'},
      {id:'openalex',label:'OpenAlex'},
      {id:'scopus',label:'Scopus'},
    ];
    let allHits=[],dbInfoMap={},activeDbs=new Set(DB_DEFS.map(d=>d.id)),currentPage=1,hasMore=false,totalAvailable=0,lastTerm='';

    const fmtNum=n=>Number(n||0).toLocaleString('de-DE');

    const insertCitationIntoEditor=async(bibkey)=>{
      const citeTex='\\cite{'+bibkey+'}';
      if(wordMode()){
        const sel=heldSelection||shared.currentSelection?.();
        if(sel&&Number.isInteger(sel.end)&&sel.source===editor.value){
          const prevChar=editor.value[sel.end-1]||'';
          const lead=prevChar&&!/[\s([{]/.test(prevChar)?' ':'';
          const ins=lead+citeTex;
          await shared.editMarkup({source:editor.value},{start:sel.end,end:sel.end,text:ins,position:sel.end+ins.length});
          heldSelection={source:editor.value,start:sel.end+ins.length,end:sel.end+ins.length};
          return true;
        }
        const endDoc=editor.value.lastIndexOf('\\end{document}');
        const pos=endDoc>0?endDoc:editor.value.length;
        const ins=' '+citeTex;
        await setSource(editor.value.slice(0,pos)+ins+editor.value.slice(pos),pos+ins.length);
        heldSelection={source:editor.value,start:pos+ins.length,end:pos+ins.length};
        return true;
      }
      const start=heldSelection?.end??editor.selectionEnd??editor.value.length;
      const prevChar=editor.value[start-1]||'';
      const lead=prevChar&&!/[\s([{]/.test(prevChar)?' ':'';
      const ins=lead+citeTex;
      await setSource(editor.value.slice(0,start)+ins+editor.value.slice(start),start+ins.length);
      heldSelection={source:editor.value,start:start+ins.length,end:start+ins.length};
      return true;
    };

    const addHitToBib=async(hit)=>{
      const saved=await post('/references/add',{
        type:hit.type,
        title:hit.title,
        authors:hit.authors,
        year:hit.year,
        journal:hit.journal,
        publisher:hit.publisher,
        source:hit.source,
        doi:hit.doi,
        url:hit.url,
      },'add-to-bib');
      if(saved?.key){
        if(!globalThis.manuscriptCitations)globalThis.manuscriptCitations={};
        globalThis.manuscriptCitations[saved.key]={title:hit.title,creator:hit.authors,date:hit.year,venue:hit.journal||hit.publisher||hit.source};
      }
      return saved;
    };

    const citeHitDirectly=async(hit)=>{
      try{
        const saved=await addHitToBib(hit);
        const key=saved?.key||saved?.bibkey;
        if(!key)throw Error('Konnte keinen BibTeX-Schlüssel erzeugen.');
        await insertCitationIntoEditor(key);
        hint('Quelle '+key+' in references.bib übernommen und als \\cite{'+key+'} eingefügt.');
        return key;
      }catch(error){
        hint(error.message);
        return '';
      }
    };

    const rebuildFacetSelects=()=>{
      const prevPub=pubSel.value,prevJournal=journalSel.value;
      const pubCounts=new Map(),jCounts=new Map();
      for(const h of allHits){
        if(h.publisher)pubCounts.set(h.publisher,(pubCounts.get(h.publisher)||0)+1);
        if(h.journal)jCounts.set(h.journal,(jCounts.get(h.journal)||0)+1);
      }
      const sortEntries=m=>[...m.entries()].sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0]));
      pubSel.replaceChildren(new Option('Alle Verlage ('+pubCounts.size+')',''),...sortEntries(pubCounts).slice(0,120).map(([v,c])=>new Option(v+' ('+c+')',v)));
      journalSel.replaceChildren(new Option('Alle Journals ('+jCounts.size+')',''),...sortEntries(jCounts).slice(0,120).map(([v,c])=>new Option(v+' ('+c+')',v)));
      if(prevPub&&pubCounts.has(prevPub))pubSel.value=prevPub;
      if(prevJournal&&jCounts.has(prevJournal))journalSel.value=prevJournal;
    };

    const paintDbBar=()=>{
      const visibleDefs=DB_DEFS.filter(d=>{
        if(d.id==='scopus')return dbInfoMap.scopus?.configured||(dbInfoMap.scopus?.count||0)>0;
        return true;
      });
      const allActive=visibleDefs.every(d=>activeDbs.has(d.id));
      const allBtn=button('Alle'+(allHits.length?' ('+allHits.length+')':''),()=>{
        activeDbs=new Set(visibleDefs.map(d=>d.id));
        paintDbBar();paintHits();
      },{'aria-pressed':String(allActive),class:'lit-db-btn'});
      const btns=visibleDefs.map(d=>{
        const info=dbInfoMap[d.id]||{count:0,total:0,status:'ok',note:''};
        const cnt=allHits.filter(h=>(h.database||'crossref')===d.id).length;
        const pressed=activeDbs.has(d.id);
        const suffix=info.status==='rate_limited'?' (Limit)':allHits.length?' ('+cnt+')':'';
        const tip=info.note||(info.total?d.label+': '+fmtNum(info.total)+' Treffer insgesamt in der Datenbank':d.label);
        return button(d.label+suffix,()=>{
          if(info.status==='rate_limited'&&!cnt){
            keysDrawer.open=true;
            openAlexKeyIn.focus();
            hint(info.note||'Für OpenAlex bitte optional einen kostenlosen API-Key eintragen.');
            return;
          }
          if(allActive){
            activeDbs=new Set([d.id]);
          }else if(activeDbs.has(d.id)){
            activeDbs.delete(d.id);
            if(!activeDbs.size)activeDbs=new Set(visibleDefs.map(x=>x.id));
          }else{
            activeDbs.add(d.id);
          }
          paintDbBar();paintHits();
        },{'aria-pressed':String(pressed),class:'lit-db-btn','data-db':d.id,title:tip});
      });
      dbBar.replaceChildren(allBtn,...btns);
    };

    const paintHits=()=>{
      list.replaceChildren();
      const pubFilter=pubSel.value;
      const journalFilter=journalSel.value;
      const typeFilter=typeSel.value;
      const yf=Number(yearFromIn.value)||0;
      const yt=Number(yearToIn.value)||0;
      const tf=textFilterIn.value.trim().toLowerCase();
      const oaOnly=oaOnlyChk.checked;

      let filtered=allHits.filter(hit=>{
        if(!activeDbs.has(hit.database||'crossref'))return false;
        if(pubFilter&&hit.publisher!==pubFilter)return false;
        if(journalFilter&&hit.journal!==journalFilter)return false;
        if(typeFilter&&hit.type!==typeFilter)return false;
        const yr=Number(hit.year)||0;
        if(yf&&(!yr||yr<yf))return false;
        if(yt&&(!yr||yr>yt))return false;
        if(oaOnly&&!hit.openAccess&&!hit.pdfUrl)return false;
        if(tf){
          const hay=`${hit.title||''} ${hit.authors||''} ${hit.journal||''} ${hit.publisher||''} ${hit.doi||''} ${hit.year||''}`.toLowerCase();
          if(!tf.split(/\s+/).every(tok=>hay.includes(tok)))return false;
        }
        return true;
      });

      const mode=sortSel.value;
      if(mode==='newest')filtered=[...filtered].sort((a,b)=>(Number(b.year)||0)-(Number(a.year)||0));
      else if(mode==='oldest')filtered=[...filtered].sort((a,b)=>(Number(a.year)||9999)-(Number(b.year)||9999));
      else if(mode==='citations')filtered=[...filtered].sort((a,b)=>(Number(b.cited_by_count)||0)-(Number(a.cited_by_count)||0));

      const openAlexLimited=dbInfoMap.openalex?.status==='rate_limited';
      const summaryParts=[];
      if(allHits.length){
        summaryParts.push('Zeige '+fmtNum(filtered.length)+' von '+fmtNum(allHits.length)+' geladenen Treffern');
        if(totalAvailable>allHits.length)summaryParts.push('insgesamt '+fmtNum(totalAvailable)+' Treffer in den Datenbanken');
      }
      if(openAlexLimited){
        summaryParts.push('Hinweis: OpenAlex-Tageslimit ohne API-Key erreicht (optional kostenlos unter API-Schlüssel aktivierbar)');
      }
      summaryBar.textContent=summaryParts.join(' · ');

      if(!filtered.length){
        list.append(el('p',{class:'empty',text:allHits.length?'Keine Treffer passen zu den aktiven Filtern. Setze einzelne Filter zurück oder lade mehr Ergebnisse.':'Gib oben einen Suchbegriff ein (z. B. Thema, Autor, Methode oder DOI) und klicke auf „Suchen“.'}));
        return;
      }

      const frag=document.createDocumentFragment();
      for(const hit of filtered){
        const card=el('article',{class:'lit-card'});
        const titleEl=hit.url&&hit.url.startsWith('http')
          ?el('a',{class:'lit-title-link',href:hit.url,target:'_blank',rel:'noopener noreferrer',text:hit.title||'Ohne Titel'})
          :el('span',{class:'lit-title-text',text:hit.title||'Ohne Titel'});
        const sourceNote=[hit.databaseLabel||hit.database,...(hit.alsoIn||[])].filter(Boolean).join(' + ');
        const titleRow=el('div',{class:'lit-title-row'},titleEl,el('span',{class:'lit-db-meta',text:sourceNote}));

        const metaParts=[];
        if(hit.authors)metaParts.push(hit.authors);
        if(hit.year)metaParts.push(String(hit.year));
        if(hit.journal)metaParts.push(hit.journal);
        if(hit.publisher&&hit.publisher!==hit.journal)metaParts.push(hit.publisher);
        if(hit.typeLabel)metaParts.push(hit.typeLabel);
        if(hit.cited_by_count>0)metaParts.push(fmtNum(hit.cited_by_count)+' Zitationen');
        if(hit.openAccess)metaParts.push('Open Access');
        const metaRow=el('div',{class:'lit-meta-line'});
        metaRow.append(document.createTextNode(metaParts.join(' · ')));
        if(hit.doi){
          metaRow.append(document.createTextNode(' · '),el('a',{class:'lit-doi-link',href:'https://doi.org/'+encodeURIComponent(hit.doi),target:'_blank',rel:'noopener noreferrer',text:'DOI: '+hit.doi}));
        }

        const abstractEl=hit.abstract
          ?el('details',{class:'lit-abstract'},el('summary',{text:'Abstract anzeigen'}),el('p',{text:hit.abstract}))
          :null;

        const tools=el('div',{class:'tools'});
        const citeBtn=button('Direkt zitieren',async()=>{
          citeBtn.disabled=true;
          const key=await citeHitDirectly(hit);
          if(key){citeBtn.textContent='Zitiert ('+key+')';}
          else{citeBtn.disabled=false;}
        },{class:'primary',title:'In references.bib übernehmen und sofort als \\cite{…} an der Cursorstelle einfügen'});

        const bibBtn=button('In .bib übernehmen',async()=>{
          bibBtn.disabled=true;
          try{
            const saved=await addHitToBib(hit);
            bibBtn.textContent='In .bib ('+saved.key+')';
            hint('Eintrag '+saved.key+' zu references.bib hinzugefügt.');
          }catch(error){bibBtn.disabled=false;hint(error.message);}
        });

        const zoteroBtn=button('In Zotero',async()=>{
          zoteroBtn.disabled=true;
          try{
            const saved=await post('/zotero/save',{items:[{
              title:hit.title,authors:hit.authors,year:hit.year,journal:hit.journal,
              publisher:hit.publisher,type:hit.type,doi:hit.doi,url:hit.url,source:hit.source,
            }]},'save-zotero-sources');
            zoteroBtn.textContent=saved.target==='zotero-web'?'In Zotero ✓':'Gespeichert ✓';
            hint(saved.note||(saved.saved+' Quelle in Zotero abgelegt.'));
          }catch(error){zoteroBtn.disabled=false;hint(error.message);}
        });

        tools.append(citeBtn,bibBtn,zoteroBtn);

        if(hit.pdfUrl){
          tools.append(button('PDF ansehen',()=>openLiteraturePdfViewer(hit,hit.pdfUrl,()=>citeHitDirectly(hit)),{class:'lit-pdf-btn',title:'Verfügbares Open-Access-PDF direkt im Editor öffnen'}));
        }else if(hit.doi){
          const pdfLookupBtn=button('PDF suchen',async()=>{
            pdfLookupBtn.disabled=true;
            pdfLookupBtn.textContent='Prüfe OA-PDF …';
            try{
              const res=await get('/literature/resolve-pdf?doi='+encodeURIComponent(hit.doi));
              if(res.ok&&res.pdfUrl){
                hit.pdfUrl=res.pdfUrl;
                hit.openAccess=true;
                pdfLookupBtn.disabled=false;
                pdfLookupBtn.textContent='PDF ansehen';
                pdfLookupBtn.classList.add('lit-pdf-btn');
                openLiteraturePdfViewer(hit,res.pdfUrl,()=>citeHitDirectly(hit));
              }else{
                pdfLookupBtn.textContent='Kein freies PDF';
                hint(res.message||'Kein frei verfügbares PDF gefunden – über den verlinkten Titel direkt beim Verlag öffnen.');
              }
            }catch(error){
              pdfLookupBtn.disabled=false;
              pdfLookupBtn.textContent='PDF suchen';
              hint(error.message);
            }
          },{title:'Über Unpaywall / Europe PMC nach einem frei verfügbaren PDF suchen'});
          tools.append(pdfLookupBtn);
        }

        if(hit.url&&hit.url.startsWith('http')){
          tools.append(el('a',{class:'lit-link',href:hit.url,target:'_blank',rel:'noopener noreferrer',text:'Quelle öffnen ↗'}));
        }

        if(abstractEl)card.append(titleRow,metaRow,abstractEl,tools);
        else card.append(titleRow,metaRow,tools);
        frag.append(card);
      }
      list.append(frag);
    };

    const paintQuickLinks=(term,serverLinks)=>{
      const q=encodeURIComponent(term||'');
      const items=Array.isArray(serverLinks)&&serverLinks.length?serverLinks:[
        {label:'Google Scholar',url:'https://scholar.google.com/scholar?q='+q},
        {label:'Google Patents',url:'https://patents.google.com/?q='+q},
        {label:'Google Books',url:'https://books.google.com/books?q='+q},
        {label:'OpenAlex Web',url:'https://openalex.org/works?search='+q},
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

    const loadMoreBtn=button('Mehr Ergebnisse laden',()=>run(currentPage+1,true),{class:'primary'});
    loadMoreWrap.append(loadMoreBtn);

    async function run(page=1,append=false){
      const term=query.value.trim();
      paintQuickLinks(term);
      if(term.length<2){summaryBar.textContent='';list.textContent='Bitte mindestens zwei Zeichen eingeben.';return;}
      lastTerm=term;
      if(!append){
        allHits=[];
        currentPage=1;
        loadMoreWrap.hidden=true;
        summaryBar.textContent='Durchsuche Crossref, Europe PMC, DOAJ, arXiv, HAL, Open Library und OpenAlex …';
        list.replaceChildren(el('p',{class:'muted',text:'Ergebnisse aus allen wissenschaftlichen Datenbanken werden geladen …'}));
      }else{
        loadMoreBtn.disabled=true;
        loadMoreBtn.textContent='Lade Seite '+page+' …';
      }
      try{
        const data=await post('/literature/search',{
          query:term,
          page,
          yearFrom:Number(yearFromIn.value)||undefined,
          yearTo:Number(yearToIn.value)||undefined,
          sort:sortSel.value,
        },'search-literature');
        paintQuickLinks(term,data.links);
        const incoming=Array.isArray(data.hits)?data.hits:[];
        if(append){
          const seen=new Set(allHits.map(h=>h.doi?('doi:'+h.doi.toLowerCase()):('t:'+String(h.title||'').toLowerCase().slice(0,64))));
          for(const h of incoming){
            const k=h.doi?('doi:'+h.doi.toLowerCase()):('t:'+String(h.title||'').toLowerCase().slice(0,64));
            if(!seen.has(k)){seen.add(k);allHits.push(h);}
          }
        }else{
          allHits=incoming;
        }
        currentPage=data.page||page;
        hasMore=Boolean(data.hasMore);
        totalAvailable=Number(data.totalAvailable||0);
        dbInfoMap={};
        for(const d of data.databases||[])dbInfoMap[d.id]=d;
        rebuildFacetSelects();
        paintDbBar();
        paintHits();
        loadMoreWrap.hidden=!hasMore;
        loadMoreBtn.disabled=false;
        loadMoreBtn.textContent='Mehr Ergebnisse laden (Seite '+(currentPage+1)+')';
      }catch(error){
        loadMoreBtn.disabled=false;
        loadMoreBtn.textContent='Mehr Ergebnisse laden';
        summaryBar.textContent='';
        list.textContent=error.message;
      }
    }

    for(const ctrl of [pubSel,journalSel,typeSel,oaOnlyChk]){
      ctrl.addEventListener('change',paintHits);
    }
    sortSel.addEventListener('change',()=>{if(lastTerm)run(1,false);else paintHits();});
    for(const inp of [yearFromIn,yearToIn,textFilterIn]){
      inp.addEventListener('input',paintHits);
    }

    paintDbBar();
    paintQuickLinks(query.value.trim());
    dialog.append(
      el('div',{class:'panel-head lit-search-head'},query,sortSel,button('Suchen',()=>run(1,false),{class:'primary'})),
      dbBar,
      filterBar,
      linksBar,
      keysDrawer,
      summaryBar,
      list,
      loadMoreWrap,
      el('div',{class:'actions'},button('Schließen',()=>dialog.close(),{class:'primary'})));
    query.addEventListener('input',()=>paintQuickLinks(query.value.trim()));
    query.addEventListener('keydown',event=>{if(event.key==='Enter'){event.preventDefault();run(1,false);}});
    document.body.append(dialog);
    dialog.addEventListener('close',()=>dialog.remove());
    dialog.showModal();
    query.focus();
    if(query.value.trim().length>=3)run(1,false);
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
  async function rewritePassage(scope,contextHint=rightClickTarget,explicitRange=null){
    wordMenu.hidden=true;
    const range=explicitRange||passage(scope,contextHint);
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
        const diffView=typeof window.manuscriptFocusedDiff==='function'
          ?window.manuscriptFocusedDiff(range.text.trim(),text)
          :el('div',{class:'diff-new',text});
        card.append(
          el('div',{class:'meta'},el('b',{text:label}),el('span',{text:perKeySource[key]||sourceLabel})),
          diffView,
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
  window.manuscriptRewriteRange=range=>rewritePassage('sentence',null,range);
  function latexSentenceAt(from,to=from){
    const value=editor.value;
    if(to>from&&value.slice(from,to).trim().length>3){
      return {start:from,end:to,text:value.slice(from,to)};
    }
    const pos=Math.max(0,Math.min(value.length,from));
    const paraLeft=Math.max(0,value.lastIndexOf('\n\n',pos));
    const paraStart=paraLeft>0?paraLeft+2:0;
    const rawParaRight=value.indexOf('\n\n',pos);
    const paraEnd=rawParaRight>=0?rawParaRight:value.length;
    let left=paraStart;
    for(let i=pos-1;i>=paraStart;i--){
      if(/[.!?]/.test(value[i])&&/\s/.test(value[i+1]||' ')){left=i+1;break;}
      if(value[i]==='\n'&&/^\s*\\(?:section|subsection|subsubsection|chapter|begin|end)\b/.test(value.slice(i+1,i+24))){left=i+1;break;}
    }
    let right=paraEnd;
    for(let i=pos;i<paraEnd;i++){
      if(/[.!?]/.test(value[i])){right=i+1;break;}
    }
    while(left<right&&/\s/.test(value[left]))left++;
    const text=value.slice(left,right);
    return text.trim().length>5?{start:left,end:right,text}:null;
  }
  async function applyContextRevision(range,newText){
    const clean=String(newText||'').trim();
    if(!range||!clean)return;
    if(editor.value.slice(range.start,range.end)!==range.text){
      hint('Der Text hat sich geändert. Stelle bitte erneut per Rechtsklick wählen.');
      return;
    }
    closeWordMenu();
    if(wordMode()){
      await shared.editMarkup({source:editor.value},{start:range.start,end:range.end,text:clean,position:range.start+clean.length});
    }else{
      await setSource(editor.value.slice(0,range.start)+clean+editor.value.slice(range.end),range.start+clean.length);
    }
    hint('Ollama-Textänderung übernommen.');
  }
  async function applyContextExtension(range,extensionText){
    const clean=String(extensionText||'').trim();
    if(!range||!clean)return;
    if(editor.value.slice(range.start,range.end)!==range.text){
      hint('Der Text hat sich geändert. Stelle bitte erneut per Rechtsklick wählen.');
      return;
    }
    closeWordMenu();
    const headChar=range.text.slice(-1);
    const tailChar=editor.value[range.end]||'';
    const leadSpace=headChar&&!/\s/.test(headChar)&&!/^\s/.test(clean)?' ':'';
    const trailSpace=tailChar&&!/[\s.,;!?)\]}]/.test(tailChar)?' ':'';
    const insertion=leadSpace+clean+trailSpace;
    if(wordMode()){
      await shared.editMarkup({source:editor.value},{start:range.end,end:range.end,text:insertion,position:range.end+insertion.length});
    }else{
      await setSource(editor.value.slice(0,range.end)+insertion+editor.value.slice(range.end),range.end+insertion.length);
    }
    hint('Ollama-Texterweiterung eingefügt.');
  }
  function askModel(contextHint=rightClickTarget){
    closeWordMenu();
    const range=wordMode()?passage('sentence',contextHint):latexSentenceAt(contextHint?.texStart??editor.selectionStart,contextHint?.texEnd??editor.selectionEnd);
    const text=(range?.text||String(getSelection()||'')).replace(/\s+/g,' ').trim();
    if(text.length<3){hint('Markiere einen Satz.');return;}
    side.show('chat');
    const box=$('#ai-chat-text');
    if(box)box.value=text;
    $('#ai-chat-send')?.click();
  }
  const wordMenu=el('div',{id:'word-menu',hidden:true,role:'menu'});
  document.body.append(wordMenu);
  let ollamaMenuAbort=null,menuAnchor={x:12,y:12},cachedOllamaLabel='';
  function closeWordMenu(){
    ollamaMenuAbort?.abort();
    ollamaMenuAbort=null;
    wordMenu.hidden=true;
  }
  function repositionWordMenu(){
    if(wordMenu.hidden)return;
    const rect=wordMenu.getBoundingClientRect();
    const w=rect.width||360,h=rect.height||220;
    wordMenu.style.left=Math.max(8,Math.min(menuAnchor.x,window.innerWidth-w-8))+'px';
    wordMenu.style.top=Math.max(8,Math.min(menuAnchor.y,window.innerHeight-h-8))+'px';
  }
  document.addEventListener('pointerdown',event=>{if(!wordMenu.hidden&&!wordMenu.contains(event.target))closeWordMenu();});
  document.addEventListener('keydown',event=>{if(event.key==='Escape'&&!wordMenu.hidden)closeWordMenu();});

  async function openOllamaContextMenu(event,targetSnap,range){
    menuAnchor={x:event.clientX,y:event.clientY};
    rightClickTarget=targetSnap;
    ollamaMenuAbort?.abort();
    ollamaMenuAbort=new AbortController();
    const signal=ollamaMenuAbort.signal;

    const modelBadge=el('span',{class:'word-menu-model',text:cachedOllamaLabel||'(.env)'});
    const refreshBtn=button('↻ Neu',()=>openOllamaContextMenu(event,targetSnap,range),{class:'quiet word-menu-retry',title:'Neuen Ollama-Vorschlag anfordern'});
    refreshBtn.hidden=!range;
    const ollamaBody=el('div',{class:'word-menu-ollama-body'});
    const ollamaBox=el('div',{class:'word-menu-ollama'},
      el('div',{class:'word-menu-head'},el('strong',{text:'Ollama (Lokal)'}),modelBadge,refreshBtn),
      ollamaBody);

    const classicActions=wordMode()
      ?[
          button('Satz überarbeiten',()=>{closeWordMenu();rewritePassage('sentence',targetSnap);}),
          button('Absatz überarbeiten',()=>{closeWordMenu();rewritePassage('paragraph',targetSnap);}),
          button('Mit dem gewählten Modell fragen',()=>askModel(targetSnap)),
        ]
      :[
          button('Mit dem gewählten Modell fragen',()=>askModel(targetSnap)),
        ];

    wordMenu.replaceChildren(ollamaBox,el('hr',{class:'word-menu-sep'}),...classicActions);
    wordMenu.hidden=false;
    repositionWordMenu();

    if(!range?.text||range.text.trim().length<4){
      ollamaBody.replaceChildren(el('p',{class:'word-menu-note',text:'Bitte zuerst Text oder einen Satz markieren, damit Ollama direkte Änderungs- und Erweiterungsvorschläge erstellt.'}));
      repositionWordMenu();
      return;
    }

    const sample=range.text.replace(/\s+/g,' ').trim();
    ollamaBody.replaceChildren(
      el('div',{class:'word-menu-selection',text:'„'+(sample.length>110?sample.slice(0,107)+'…':sample)+'“'}),
      el('p',{class:'word-menu-note',text:'Vorschläge für Änderung & Erweiterung werden geladen …'}));
    repositionWordMenu();

    get('/authoring/capabilities').then(caps=>{
      if(signal.aborted)return;
      const lbl=caps?.ollamaConfiguredModel||caps?.ollamaModel||'';
      if(lbl){cachedOllamaLabel=lbl;modelBadge.textContent=lbl;}
    }).catch(()=>{});

    try{
      const before=editor.value.slice(Math.max(0,range.start-320),range.start);
      const after=editor.value.slice(range.end,Math.min(editor.value.length,range.end+260));
      const res=await fetch('/authoring/ollama-context',{
        method:'POST',
        headers:{'Content-Type':'application/json'},
        body:JSON.stringify({text:range.text,before,after}),
        signal,
      });
      const data=await res.json().catch(()=>({}));
      if(signal.aborted)return;
      if(data.model){cachedOllamaLabel=data.model;modelBadge.textContent=data.model;}

      const nodes=[el('div',{class:'word-menu-selection',text:'„'+(sample.length>110?sample.slice(0,107)+'…':sample)+'“'})];
      if(data.revision){
        nodes.push(el('div',{class:'word-menu-suggest'},
          el('div',{class:'word-menu-kind',text:'Textänderung'}),
          el('div',{class:'word-menu-preview',text:data.revision}),
          el('div',{class:'word-menu-tools'},button('Änderung übernehmen',()=>applyContextRevision(range,data.revision),{class:'primary'}))));
      }
      if(data.extension){
        nodes.push(el('div',{class:'word-menu-suggest'},
          el('div',{class:'word-menu-kind',text:'Texterweiterung'}),
          el('div',{class:'word-menu-preview',text:data.extension}),
          el('div',{class:'word-menu-tools'},button('Erweiterung einfügen',()=>applyContextExtension(range,data.extension),{class:'primary'}))));
      }
      if(!data.revision&&!data.extension){
        nodes.push(
          el('p',{class:'word-menu-note',text:data.message||'Kein Ollama-Vorschlag verfügbar.'}),
          el('div',{class:'word-menu-tools'},button('KI-Einstellungen öffnen',()=>{closeWordMenu();side.show('chat');})));
      }
      ollamaBody.replaceChildren(...nodes);
      repositionWordMenu();
    }catch(err){
      if(signal.aborted||err?.name==='AbortError')return;
      ollamaBody.replaceChildren(
        el('div',{class:'word-menu-selection',text:'„'+(sample.length>110?sample.slice(0,107)+'…':sample)+'“'}),
        el('p',{class:'word-menu-note',text:'Ollama-Anfrage fehlgeschlagen: '+(err?.message||'Verbindungsfehler')}));
      repositionWordMenu();
    }
  }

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
    const range=passage('sentence',targetSnap);
    openOllamaContextMenu(event,targetSnap,range);
  });

  let pendingTexSelection=null;
  editor?.addEventListener('mousedown',event=>{
    if(event.button!==2||document.body.classList.contains('word-mode'))return;
    if(editor.selectionEnd>editor.selectionStart){
      pendingTexSelection={start:editor.selectionStart,end:editor.selectionEnd};
    }else{
      pendingTexSelection=null;
    }
  });

  editor?.addEventListener('contextmenu',event=>{
    if(document.body.classList.contains('word-mode'))return;
    event.preventDefault();
    const hasActive=editor.selectionEnd>editor.selectionStart;
    const texStart=hasActive?editor.selectionStart:(pendingTexSelection?.start??editor.selectionStart??0);
    const texEnd=hasActive?editor.selectionEnd:(pendingTexSelection?.end??editor.selectionEnd??texStart);
    pendingTexSelection=null;
    const targetSnap={block:null,offset:texStart,texStart,texEnd};
    const range=latexSentenceAt(texStart,texEnd);
    openOllamaContextMenu(event,targetSnap,range);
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

    const slackHeaderBtn=button('Slack verbinden',()=>{
      channelsDrawer.open=true;
      channelsDrawer.scrollIntoView({block:'nearest'});
      if(!slackReady)slackInput.focus();
    },{id:'slack-quick-btn',class:'quiet',title:'Optional: Slack-Webhook verbinden oder verwalten'});

    panel.append(
      el('div',{class:'panel-head'},
        button('Neuer Kommentar',()=>$('#note-selection')?.click(),{class:'primary'}),
        button('An KI senden',()=>$('#notes-open')?.click(),{title:'Offene Kommentare an die KI übergeben'}),
        slackHeaderBtn),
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
      slackHeaderBtn.textContent=slackReady?'Slack ✓':'Slack verbinden';
      slackHeaderBtn.setAttribute('aria-pressed',String(slackReady));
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
    let todoistReady=false,todoistProjects=[];

    // Todoist integration bar inside Aufgaben panel
    const todoistBadge=el('span',{class:'muted',text:'Todoist: nicht verbunden'});
    const todoistToggle=button('Todoist verbinden',()=>{todoistSetup.hidden=!todoistSetup.hidden;if(!todoistSetup.hidden&&!todoistReady)todoistToken.focus();},{id:'todoist-toggle-btn',class:'quiet'});
    const todoistToken=el('input',{type:'password',placeholder:'Todoist API-Token einfügen',autocomplete:'off','aria-label':'Todoist API-Token'});
    const todoistProjectSel=el('select',{'aria-label':'Todoist-Projekt'});
    todoistProjectSel.add(new Option('Eingang (Standard)',''));
    const todoistImportBtn=button('Aus Todoist laden',async()=>{
      todoistImportBtn.disabled=true;
      try{
        const pid=todoistProjectSel.value;
        const data=await get('/svc/todoist/tasks'+(pid?'?project_id='+encodeURIComponent(pid):''));
        const incoming=Array.isArray(data.tasks)?data.tasks:[];
        const existingIds=new Set(rows.map(r=>r.todoistId).filter(Boolean));
        let added=0;
        for(const t of incoming){
          if(!t.id||existingIds.has(String(t.id)))continue;
          rows.unshift({
            id:Date.now()+Math.random(),
            text:String(t.content||'').slice(0,240),
            done:false,
            created:new Date().toISOString(),
            author:'Todoist',
            quote:'',
            start:null,
            todoistId:String(t.id),
            todoistUrl:t.url||'',
          });
          added++;
        }
        paint();queueReview();
        hint(added?added+' offene Aufgabe'+(added===1?'':'n')+' aus Todoist geladen.':'Alle offenen Todoist-Aufgaben sind bereits hier.');
      }catch(error){hint(error.message);}
      finally{todoistImportBtn.disabled=false;}
    });
    const todoistSaveBtn=button('Verbinden',async()=>{
      try{
        await post('/svc/key',{name:'todoist',value:todoistToken.value.trim()});
        todoistToken.value='';
        await refreshTodoist();
        if(todoistReady){todoistSetup.hidden=false;hint('Todoist verbunden. Du kannst jetzt Aufgaben importieren oder übertragen.');}
      }catch(error){hint(error.message);}
    },{class:'primary'});
    const todoistDiscBtn=button('Trennen',async()=>{
      try{
        await post('/svc/key',{name:'todoist',value:''});
        await refreshTodoist();
        hint('Todoist-Verbindung getrennt.');
      }catch(error){hint(error.message);}
    },{class:'quiet',hidden:true});
    const todoistTokenRow=el('div',{class:'key-row'},todoistToken,todoistSaveBtn);
    const todoistActionsRow=el('div',{class:'key-row',hidden:true},todoistProjectSel,todoistImportBtn,todoistDiscBtn);
    const todoistHelp=el('p',{class:'muted',style:'margin:4px 0;font-size:11.5px'},
      'API-Token aus ',
      el('a',{href:'https://app.todoist.com/app/settings/integrations/developer',target:'_blank',rel:'noopener noreferrer',text:'Todoist › Integrationen › Entwickler'}),
      ' einfügen.');
    const todoistSetup=el('div',{class:'todoist-setup',hidden:true},todoistHelp,todoistTokenRow,todoistActionsRow);
    const todoistBar=el('div',{class:'todoist-bar'},
      el('div',{class:'todoist-head'},todoistBadge,todoistToggle),
      todoistSetup);

    async function refreshTodoist(){
      try{
        const caps=await get('/authoring/capabilities');
        todoistReady=Boolean(caps.todoist);
      }catch{todoistReady=false;}
      todoistBadge.textContent=todoistReady?'Todoist ✓ verbunden':'Todoist (optional)';
      todoistToggle.textContent=todoistReady?'Todoist …':'Todoist verbinden';
      todoistToggle.setAttribute('aria-pressed',String(todoistReady));
      todoistTokenRow.hidden=todoistReady;
      todoistHelp.hidden=todoistReady;
      todoistActionsRow.hidden=!todoistReady;
      todoistDiscBtn.hidden=!todoistReady;
      if(todoistReady){
        try{
          const proj=await get('/svc/todoist/projects');
          todoistProjects=Array.isArray(proj.projects)?proj.projects:[];
          const keep=todoistProjectSel.value;
          todoistProjectSel.replaceChildren(new Option('Eingang (Standard)',''),...todoistProjects.map(p=>new Option(p.name,p.id)));
          if(keep&&todoistProjects.some(p=>p.id===keep))todoistProjectSel.value=keep;
        }catch{}
      }
      paint();
    }

    const openCount=()=>rows.filter(task=>!task.done).length;
    function paint(){
      side.badges.tasks.textContent=openCount()?String(openCount()):'';
      list.replaceChildren(...rows.map(task=>{
        const box=el('input',{type:'checkbox',title:'Erledigt'});
        box.checked=Boolean(task.done);
        box.onchange=async()=>{
          task.done=box.checked;
          task.doneAt=task.done?new Date().toISOString():'';
          paint();queueReview();
          const name=document.querySelector('#filename')?.textContent||'Manuskript';
          tellOptionalChannels((task.done?'Erledigt':'Wieder offen')+' in '+name+': '+task.text);
          if(task.done&&task.todoistId&&todoistReady){
            try{await post('/svc/todoist/tasks/'+encodeURIComponent(task.todoistId)+'/close',{},'todoist-close');hint('Auch in Todoist als erledigt markiert.');}
            catch(error){hint('Todoist-Abgleich: '+error.message);}
          }
        };
        const card=el('article',{class:'card'+(task.done?' done':'')});
        const tools=el('div',{class:'tools'});
        if(task.quote)tools.append(button('Textstelle',()=>{if(Number.isInteger(task.start))reveal(task.start,task.start+(task.quote||'').length);},{title:task.quote}));
        if(task.todoistId){
          tools.append(el('span',{class:'lit-db-badge',text:'Todoist'}));
        }else if(todoistReady){
          tools.append(button('→ Todoist',async event=>{
            const btn=event.currentTarget;btn.disabled=true;
            try{
              const docName=document.querySelector('#filename')?.textContent||'Manuskript';
              const res=await post('/svc/todoist/tasks',{
                content:task.text,
                description:task.quote?('Manuskript: '+docName+'\n> '+task.quote):('Manuskript: '+docName),
                project_id:todoistProjectSel.value||undefined,
              },'todoist-create');
              task.todoistId=String(res.task?.id||'');
              task.todoistUrl=res.task?.url||'';
              paint();queueReview();
              hint('Aufgabe nach Todoist übertragen.');
            }catch(error){btn.disabled=false;hint(error.message);}
          },{title:'Diese Aufgabe in Todoist anlegen'}));
        }
        tools.append(button('Entfernen',()=>{rows=rows.filter(item=>item.id!==task.id);paint();queueReview();},{class:'quiet'}));
        card.append(el('label',{class:'task-line'},box,el('span',{text:task.text})),tools);
        return card;
      }));
      if(!rows.length)list.append(el('p',{class:'empty',text:'Noch keine Aufgabe. Zum Beispiel: Abbildung 3 prüfen, Co-Autor um Freigabe bitten – oder direkt mit Todoist verbinden.'}));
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
    panel.append(el('div',{class:'panel-head'},input,button('Hinzufügen',add,{class:'primary'})),todoistBar,list);
    input.addEventListener('keydown',event=>{if(event.key==='Enter'){event.preventDefault();add();}});
    refreshTodoist();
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
    const pdfBad=hasLocalLatex&&/fehlgeschlagen|nicht erreichbar/i.test(message);
    const cols=detectColumns(editor.value);
    const isBuilding=/wird erstellt|wird kompiliert|aktualisiere|läuft|…/i.test(message)&&!/aktuell|aktualisiert/i.test(message);
    pdfChip.textContent=pdfBad?'PDF: Fehler':!hasLocalLatex?('PDF: '+cols+'-spaltig'):isBuilding?'PDF: wird erstellt':'PDF: aktuell';
    pdfChip.dataset.level=pdfBad?'bad':'';
    const style=$('#cite-style');
    styleChip.textContent='Zitierstil: '+(style?.selectedOptions[0]?.textContent||'–');
    const activeLayoutSel=$('#word-page-layout');
    const activeLayoutText=activeLayoutSel?.value?(activeLayoutSel.selectedOptions[0]?.textContent||'').replace(/\s*\([^)]*\)\s*$/,'').trim():'';
    const cls=/\\documentclass(?:\[[^\]]*\])?\s*\{([^{}]+)\}/.exec(editor.value);
    templateChip.textContent='Vorlage: '+(activeLayoutText||(cls?cls[1]:'–'));
    syncColumnsUi(cols);
    undoButton.disabled=!shared.canUndo;redoButton.disabled=!shared.canRedo;
    document.body.classList.toggle('mode-tex',!wordMode());document.body.classList.toggle('mode-word',wordMode());
  };
  setInterval(paintStatus,700);paintStatus();
  document.addEventListener('manuscript-layout-rendered',()=>syncColumnsUi());

  // ------------------------------------------------------------ Word-mode Autofill / Ausfüllhilfe
  const ACADEMIC_PHRASES=[
    {key:'figref',label:'As shown in Fig. …',detail:'Textbaustein (EN)',insert:'As shown in Figure~\\ref{}'},
    {key:'tabref',label:'Table … summarizes …',detail:'Textbaustein (EN)',insert:'Table~\\ref{} summarizes '},
    {key:'results',label:'The results demonstrate that …',detail:'Textbaustein (EN)',insert:'The results demonstrate that '},
    {key:'however',label:'However, these findings indicate …',detail:'Textbaustein (EN)',insert:'However, these findings indicate that '},
    {key:'furthermore',label:'Furthermore, the analysis shows …',detail:'Textbaustein (EN)',insert:'Furthermore, the analysis shows that '},
    {key:'conclusion',label:'In conclusion, this study highlights …',detail:'Textbaustein (EN)',insert:'In conclusion, this study highlights '},
    {key:'method',label:'To evaluate this approach, we …',detail:'Textbaustein (EN)',insert:'To evaluate this approach, we '},
    {key:'abbildung',label:'Wie Abbildung … zeigt, …',detail:'Textbaustein (DE)',insert:'Wie Abbildung~\\ref{} zeigt, '},
    {key:'ergebnis',label:'Die Ergebnisse zeigen, dass …',detail:'Textbaustein (DE)',insert:'Die Ergebnisse zeigen, dass '},
    {key:'zusammenfassend',label:'Zusammenfassend lässt sich feststellen …',detail:'Textbaustein (DE)',insert:'Zusammenfassend lässt sich feststellen, dass '},
    {key:'darueber',label:'Darüber hinaus verdeutlicht …',detail:'Textbaustein (DE)',insert:'Darüber hinaus verdeutlicht die Analyse, dass '},
  ];
  const autofillPopup=el('div',{id:'word-autofill',hidden:true,role:'listbox','aria-label':'Ausfüllhilfe'});
  document.body.append(autofillPopup);
  let autofillState=null;
  const closeWordAutofill=()=>{autofillPopup.hidden=true;autofillState=null;};
  function collectAutofillCandidates(prefix,mode='all'){
    const q=prefix.toLowerCase();
    const items=[];
    const seen=new Set();
    const push=item=>{if(!seen.has(item.insert)){seen.add(item.insert);items.push(item);}};
    // 1. Manuscript abbreviations
    if(mode==='all'){
      for(const ab of tex.findAbbreviations(editor.value)){
        const full=ab.long?`${ab.long} (${ab.abbr})`:ab.abbr;
        if(!q||ab.abbr.toLowerCase().includes(q)||full.toLowerCase().includes(q)){
          push({label:ab.abbr,detail:ab.long||'Abkürzung im Manuskript',insert:ab.long&&q.length>=3&&ab.long.toLowerCase().startsWith(q)?full:ab.abbr});
        }
      }
    }
    // 2. Citations (@ prefix or matching)
    if(mode==='all'||mode==='cite'){
      const citeMap=globalThis.manuscriptCitations||{};
      const keys=Object.keys(citeMap).length?Object.keys(citeMap):[...new Set([...editor.value.matchAll(/\\cite[a-zA-Z]*\{([^{}]+)\}/g)].flatMap(m=>m[1].split(',').map(s=>s.trim())))];
      for(const key of keys){
        const meta=citeMap[key];
        const info=meta?[meta.authors,meta.year].filter(Boolean).join(', '):'Zitat';
        if(!q||key.toLowerCase().includes(q)||info.toLowerCase().includes(q)){
          push({label:'\\cite{'+key+'}',detail:info||'Literaturzitat',insert:'\\cite{'+key+'}'});
        }
      }
    }
    // 3. Cross-references (# prefix or matching)
    if(mode==='all'||mode==='ref'){
      for(const m of editor.value.matchAll(/\\label\{([^{}]+)\}/g)){
        const lbl=m[1];
        if(!q||lbl.toLowerCase().includes(q)){
          push({label:'\\ref{'+lbl+'}',detail:'Querverweis',insert:'\\ref{'+lbl+'}'});
        }
      }
    }
    // 4. Academic phrases
    if(mode==='all'){
      for(const p of ACADEMIC_PHRASES){
        if(!q||p.key.includes(q)||p.label.toLowerCase().includes(q)||p.insert.toLowerCase().includes(q)){
          push({label:p.label,detail:p.detail,insert:p.insert});
        }
      }
    }
    return items.slice(0,9);
  }
  async function acceptWordAutofill(index){
    if(!autofillState)return;
    const choice=autofillState.items[index];
    if(!choice)return;
    const {start,end}=autofillState;
    closeWordAutofill();
    if(wordMode()){
      await shared.editMarkup({source:editor.value},{start,end,text:choice.insert,position:start+choice.insert.length});
    }else{
      await setSource(editor.value.slice(0,start)+choice.insert+editor.value.slice(end),start+choice.insert.length);
    }
  }
  function paintAutofill(){
    if(!autofillState||!autofillState.items.length){closeWordAutofill();return;}
    autofillPopup.replaceChildren(
      el('div',{class:'autofill-head',text:'Ausfüllhilfe (↑↓ wählen · Enter übernehmen)'}),
      ...autofillState.items.map((item,idx)=>{
        const btn=el('button',{type:'button',role:'option','aria-selected':String(idx===autofillState.active)},
          el('strong',{text:item.label}),
          el('small',{text:item.detail}));
        btn.addEventListener('pointerdown',event=>{event.preventDefault();acceptWordAutofill(idx);});
        return btn;
      }));
    autofillPopup.hidden=false;
    const sel=getSelection();
    const rect=wordMode()&&sel?.rangeCount?sel.getRangeAt(0).getBoundingClientRect():$('#word-prose')?.getBoundingClientRect();
    const x=rect?.left||260, y=(rect?.bottom||180)+6;
    autofillPopup.style.left=Math.max(10,Math.min(x,window.innerWidth-340))+'px';
    autofillPopup.style.top=Math.max(10,Math.min(y,window.innerHeight-280))+'px';
  }
  function openWordAutofill(manual=false){
    if(!wordMode()){
      editor.focus();
      editor.dispatchEvent(new KeyboardEvent('keydown',{key:' ',code:'Space',ctrlKey:true,bubbles:true}));
      return;
    }
    let sel=shared.currentSelection?.();
    if((!sel||sel.start!==sel.end)&&manual){
      const firstPara=$('#word-prose p.word-editable');
      if(firstPara){
        const range=document.createRange();
        range.selectNodeContents(firstPara);
        range.collapse(false);
        const s=getSelection();s.removeAllRanges();s.addRange(range);
        sel=shared.currentSelection?.();
      }
    }
    if(!sel||sel.start!==sel.end){
      if(manual){
        const docEnd=editor.value.indexOf('\\end{abstract}');
        const fallbackPos=docEnd>0?docEnd:editor.value.length;
        sel={start:fallbackPos,end:fallbackPos};
      }else return closeWordAutofill();
    }
    const before=editor.value.slice(Math.max(0,sel.start-40),sel.start);
    const trigger=/([@#])([A-Za-z0-9_:-]*)$/.exec(before);
    const wordMatch=/([A-Za-zÄÖÜäöüß]{2,})$/.exec(before);
    let mode='all',prefix='',start=sel.start;
    if(trigger){
      mode=trigger[1]==='@'?'cite':'ref';
      prefix=trigger[2];
      start=sel.start-trigger[0].length;
    }else if(wordMatch&&!manual){
      prefix=wordMatch[1];
      start=sel.start-prefix.length;
    }else if(wordMatch&&manual){
      prefix=wordMatch[1];
      start=sel.start-prefix.length;
    }else if(!manual){
      return closeWordAutofill();
    }
    if(!manual&&!trigger&&prefix.length<3)return closeWordAutofill();
    let items=collectAutofillCandidates(prefix,mode);
    if(!items.length&&manual&&prefix){
      prefix='';start=sel.start;
      items=collectAutofillCandidates('','all');
    }
    if(!items.length){
      if(manual)hint('Keine passenden Einträge für „'+prefix+'“ gefunden.');
      return closeWordAutofill();
    }
    autofillState={start,end:sel.end,items,active:0};
    paintAutofill();
  }
  $('#word-prose')?.addEventListener('keyup',event=>{
    if(['ArrowDown','ArrowUp','Enter','Tab','Escape','Shift','Control','Meta','Alt'].includes(event.key))return;
    if(event.key==='@'||event.key==='#'||/^[A-Za-zÄÖÜäöüß]$/.test(event.key))openWordAutofill(false);
    else if(event.key===' '||event.key==='Backspace')closeWordAutofill();
  });
  document.addEventListener('keydown',event=>{
    if((event.ctrlKey||event.metaKey)&&event.code==='Space'&&wordMode()){
      event.preventDefault();openWordAutofill(true);return;
    }
    if(!autofillState||autofillPopup.hidden)return;
    if(event.key==='ArrowDown'){event.preventDefault();autofillState.active=(autofillState.active+1)%autofillState.items.length;paintAutofill();}
    else if(event.key==='ArrowUp'){event.preventDefault();autofillState.active=(autofillState.active-1+autofillState.items.length)%autofillState.items.length;paintAutofill();}
    else if(event.key==='Enter'||event.key==='Tab'){event.preventDefault();acceptWordAutofill(autofillState.active);}
    else if(event.key==='Escape'){event.preventDefault();closeWordAutofill();}
  });
  document.addEventListener('pointerdown',event=>{if(!autofillPopup.hidden&&!autofillPopup.contains(event.target))closeWordAutofill();});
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

  // ------------------------------------------------------------ Abbildungsverzeichnis, Tabellenverzeichnis, Literaturverzeichnis & Seitenumbruch
  async function insertPageBreak(){
    const sel=wordMode()?shared.currentSelection?.():{start:editor.selectionStart,end:editor.selectionEnd};
    const at=sel?.end??editor.value.indexOf('\\end{document}');
    const pos=at>=0?at:editor.value.length;
    const next=editor.value.slice(0,pos).replace(/\n+$/,'')+'\n\n\\newpage\n\n'+editor.value.slice(pos).replace(/^\n+/,'');
    await setSource(next,pos+2);
    hint('Seitenumbruch eingefügt.');
  }

  function findListInsertPos(src,afterCmds=[]){
    for(const cmd of afterCmds){
      const m=new RegExp('\\\\'+cmd+'\\b[^\\n]*').exec(src);
      if(m)return m.index+m[0].length;
    }
    return findTocInsertPos(src);
  }
  function stripFloatListCmd(src,cmd){
    return String(src||'').replace(new RegExp('\\n?[ \\t]*\\\\'+cmd+'\\b[^\\n]*\\n*','g'),'\n\n');
  }
  function extractFloatItemsLocal(src,envKind){
    const out=[];
    const re=new RegExp('\\\\begin\\{'+envKind+'\\*?\\}([\\s\\S]*?)\\\\end\\{'+envKind+'\\*?\\}','g');
    let m,num=0;
    while((m=re.exec(src))!==null){
      num+=1;
      const cap=/\\caption(?:\[([^\]]*)\])?\{([^{}]*(?:\{[^{}]*\}[^{}]*)*)\}/.exec(m[1]);
      const title=(cap?(cap[1]||cap[2]):'').replace(/\\[a-zA-Z]+\{([^}]*)\}/g,'$1').replace(/[{}$\\]/g,'').replace(/\s+/g,' ').trim();
      out.push({number:num,title:title||(envKind==='figure'?`Abbildung ${num}`:`Tabelle ${num}`),start:m.index});
    }
    return out;
  }
  async function insertFloatList(kind,place='front'){
    const isFig=kind==='lof';
    const cmd=isFig?'listoffigures':'listoftables';
    const label=isFig?'Abbildungsverzeichnis':'Tabellenverzeichnis';
    const clean=stripFloatListCmd(editor.value,cmd);
    let at;
    if(place==='end'){
      const endDoc=clean.indexOf('\\end{document}');
      const bibPos=/\\(?:bibliography\s*\{|printbibliography\b)/.exec(clean)?.index;
      at=bibPos>=0?bibPos:(endDoc>=0?endDoc:clean.length);
    }else{
      at=findListInsertPos(clean,isFig?['tableofcontents']:['listoffigures','tableofcontents']);
    }
    const left=clean.slice(0,at).replace(/\n+$/,'');
    const right=clean.slice(at).replace(/^\n+/,'');
    await setSource(left+'\n\n\\'+cmd+'\n\n'+right,left.length+2);
    hint(label+' eingefügt.');
  }
  async function removeFloatList(kind){
    const isFig=kind==='lof';
    const cmd=isFig?'listoffigures':'listoftables';
    if(!new RegExp('\\\\'+cmd+'\\b').test(editor.value))return;
    await setSource(stripFloatListCmd(editor.value,cmd));
    hint((isFig?'Abbildungsverzeichnis':'Tabellenverzeichnis')+' entfernt.');
  }
  function openOrInsertFloatList(kind){
    const isFig=kind==='lof';
    const cmd=isFig?'listoffigures':'listoftables';
    const titleText=isFig?'Abbildungsverzeichnis':'Tabellenverzeichnis';
    if(!new RegExp('\\\\'+cmd+'\\b').test(editor.value)){
      insertFloatList(kind,'front');
      return;
    }
    const items=extractFloatItemsLocal(editor.value,isFig?'figure':'table');
    const dlg=el('dialog',{style:'width:min(620px,calc(100vw - 28px))'});
    const list=el('div',{class:'pick'});
    if(items.length){
      for(const item of items){
        list.append(button(`${isFig?'Abb.':'Tab.'} ${item.number}: ${item.title}`,()=>{
          dlg.close();
          if(wordMode())shared.revealOffset?.(item.start);
          else{editor.focus();editor.setSelectionRange(item.start,item.start);}
        }));
      }
    }else{
      list.append(el('p',{class:'muted',text:isFig?'Noch keine Abbildungen im Manuskript gefunden.':'Noch keine Tabellen im Manuskript gefunden.'}));
    }
    dlg.append(
      el('h2',{text:titleText+' verwalten'}),
      el('p',{class:'muted',text:`Befehl \\${cmd} ist aktiv (${items.length} ${isFig?'Abbildungen':'Tabellen'} erkannt). Klicke auf einen Eintrag, um direkt dorthin zu springen.`}),
      el('div',{class:'panel-head'},
        button('Nach Inhaltsverzeichnis setzen',async()=>{await insertFloatList(kind,'front');dlg.close();}),
        button('Vor Literaturverzeichnis setzen',async()=>{await insertFloatList(kind,'end');dlg.close();}),
        button('Entfernen',async()=>{await removeFloatList(kind);dlg.close();},{class:'quiet'})),
      list,
      el('div',{class:'actions'},button('Schließen',()=>dlg.close(),{class:'primary'})));
    document.body.append(dlg);
    dlg.addEventListener('close',()=>dlg.remove());
    dlg.showModal();
  }
  document.addEventListener('manuscript-lof',()=>openOrInsertFloatList('lof'));
  document.addEventListener('manuscript-lot',()=>openOrInsertFloatList('lot'));
  document.addEventListener('manuscript-lof-remove',()=>removeFloatList('lof'));
  document.addEventListener('manuscript-lot-remove',()=>removeFloatList('lot'));

  async function openOrInsertBibliography(){
    const src=editor.value;
    const bibMatch=/\\bibliography\{([^}]+)\}|\\printbibliography\b/.exec(src);
    if(!bibMatch){
      let bibBase='references';
      try{
        const refs=await get('/references');
        if(refs?.bib_file)bibBase=String(refs.bib_file).replace(/\.bib$/i,'').split(/[\\/]/).pop()||'references';
      }catch{}
      const endDoc=src.lastIndexOf('\\end{document}');
      const at=endDoc>=0?endDoc:src.length;
      const hasStyle=/\\bibliographystyle\{/.test(src);
      const snippet=(hasStyle?'':'\\bibliographystyle{elsarticle-num}\n')+`\\bibliography{${bibBase}}`;
      const left=src.slice(0,at).replace(/\n+$/,'');
      const right=src.slice(at).replace(/^\n+/,'');
      await setSource(left+'\n\n'+snippet+'\n\n'+right,left.length+2);
      $('#refresh-bibliography')?.click();
      hint(`Literaturverzeichnis (\\bibliography{${bibBase}}) eingefügt.`);
      return;
    }
    const bibName=bibMatch[1]||'BibLaTeX';
    const citeMatches=new Set([...src.matchAll(/\\cite[a-zA-Z]*\*?(?:\[[^\]]*\])*\{([^}]+)\}/g)].flatMap(m=>m[1].split(',').map(s=>s.trim()).filter(Boolean)));
    const dlg=el('dialog',{style:'width:min(560px,calc(100vw - 28px))'});
    dlg.append(
      el('h2',{text:'Literaturverzeichnis verwalten'}),
      el('p',{class:'muted',text:`Aktiv im Manuskript (${bibMatch[0]}). Aktuell ${citeMatches.size} eindeutige zitierte Quellen im Text.`}),
      el('div',{class:'conn-actions',style:'margin:10px 0'},
        button('Literaturverzeichnis aktualisieren',()=>{$('#refresh-bibliography')?.click();dlg.close();hint('Literaturverzeichnis aktualisiert.');},{class:'primary'}),
        button('Zitierte Quellen ansehen',()=>{dlg.close();$('#open-references')?.click();}),
        button('Literatur suchen',()=>{dlg.close();openLiterature();}),
        button('Aus Text entfernen',async()=>{
          const cleaned=editor.value.replace(/\n?[ \t]*\\(?:bibliographystyle\{[^}]+\}\s*\n?[ \t]*)?(?:\\bibliography\{[^}]+\}|\\printbibliography\b[^\n]*)\n*/g,'\n\n');
          await setSource(cleaned);
          dlg.close();
          hint('Literaturverzeichnis-Befehl entfernt.');
        },{class:'quiet'})),
      el('div',{class:'actions'},button('Schließen',()=>dlg.close())));
    document.body.append(dlg);
    dlg.addEventListener('close',()=>dlg.remove());
    dlg.showModal();
  }
  // ------------------------------------------------------------ Lesemodus (Distraction-Free Editable Focus Mode)
  let readingModeActive=false;
  const readingTopTitle=el('span',{class:'rt-title',text:''});
  const readingModeToggleLabel=el('button',{type:'button',text:'LaTeX / Word',title:'Zwischen Word- und LaTeX-Ansicht wechseln'});
  readingModeToggleLabel.onclick=()=>{
    const other=document.querySelector('.editor-mode button:not([aria-pressed="true"])');
    other?.click();
    syncReadingChrome();
  };
  const readingTopBar=el('div',{id:'reading-top-bar',role:'toolbar','aria-label':'Lesemodus-Werkzeuge'},
    readingTopTitle,
    button('↶',()=>shared.undo(),{title:'Rückgängig'}),
    button('↷',()=>shared.redo(),{title:'Wiederholen'}),
    button('F',()=>document.querySelector('[data-word-style="bold"]')?.click(),{title:'Fett (Word-Ansicht)'}),
    button('K',()=>document.querySelector('[data-word-style="italic"]')?.click(),{title:'Kursiv (Word-Ansicht)'}),
    button('−',()=>setZoom(zoom-.1),{title:'Verkleinern'}),
    button('+',()=>setZoom(zoom+.1),{title:'Vergrößern'}),
    button('Speichern',()=>ctx.save(),{title:'Speichern (Strg+S)'}),
    readingModeToggleLabel,
    button('Lesemodus beenden',()=>toggleReadingMode(false),{class:'primary',title:'Zur normalen Ansicht zurückkehren (Esc)'}));

  const miniButtons={};
  const toggleSideInReading=tabName=>{
    if(side.current===tabName){
      side.close();
    }else{
      side.show(tabName);
    }
    syncReadingChrome();
  };
  miniButtons.notes=button('',()=>toggleSideInReading('notes'),{title:'Kommentare öffnen/schließen'});
  miniButtons.notes.append(el('span',{class:'rm-ico',text:'💬'}),el('span',{text:'Komm.'}));
  miniButtons.chat=button('',()=>toggleSideInReading('chat'),{title:'KI-Chat öffnen/schließen'});
  miniButtons.chat.append(el('span',{class:'rm-ico',text:'✦'}),el('span',{text:'Chat'}));
  miniButtons.review=button('',()=>toggleSideInReading('review'),{title:'Schreibprüfung öffnen/schließen'});
  miniButtons.review.append(el('span',{class:'rm-ico',text:'✓'}),el('span',{text:'Prüfung'}));
  const miniNewNote=button('',()=>$('#note-selection')?.click(),{title:'Markierten Text kommentieren'});
  miniNewNote.append(el('span',{class:'rm-ico',text:'＋'}),el('span',{text:'Neu'}));
  const readingMiniBar=el('aside',{id:'reading-mini-bar','aria-label':'Schnellleiste im Lesemodus'},
    miniButtons.notes,miniButtons.chat,miniButtons.review,miniNewNote);
  document.body.prepend(readingTopBar);
  document.body.append(readingMiniBar);

  function syncReadingChrome(){
    document.body.classList.toggle('reading-mode',readingModeActive);
    $('#reading-mode-btn')?.setAttribute('aria-pressed',String(readingModeActive));
    $('#title-reading-btn')?.setAttribute('aria-pressed',String(readingModeActive));
    readingTopTitle.textContent=$('#filename')?.textContent||'Manuskript';
    readingModeToggleLabel.textContent=wordMode()?'Zu LaTeX wechseln':'Zu Word wechseln';
    const cur=side.current;
    for(const [k,btn] of Object.entries(miniButtons)){
      btn.setAttribute('aria-pressed',String(Boolean(cur&&cur===k)));
    }
  }
  function toggleReadingMode(force){
    readingModeActive=typeof force==='boolean'?force:!readingModeActive;
    if(readingModeActive){
      side.close();
    }
    syncReadingChrome();
  }
  document.addEventListener('shell-side',()=>syncReadingChrome());
  document.addEventListener('keydown',event=>{
    if(event.altKey&&event.shiftKey&&event.key.toLowerCase()==='l'){
      event.preventDefault();toggleReadingMode();
    }else if(event.key==='Escape'&&readingModeActive&&!document.querySelector('dialog[open]')){
      toggleReadingMode(false);
    }
  });

  // ------------------------------------------------------------ General Multi-Engine Web Research Window
  let lastWebQuery='';
  async function openWebResearch(prefill=''){
    document.getElementById('web-research-dialog')?.remove();
    const selected=String(prefill||getSelection()||'').replace(/\s+/g,' ').trim();
    const initialQ=(selected&&selected.length<=160?selected:lastWebQuery)||'';
    const dlg=el('dialog',{id:'web-research-dialog'});
    const qInput=el('input',{type:'search',value:initialQ,placeholder:'Im Internet recherchieren (z. B. Begriff, Norm, Statistik, Methode …)',style:'flex:1;min-width:220px'});
    const langSel=el('select',{'aria-label':'Sprache'});
    langSel.append(new Option('Deutsch','de'),new Option('English','en'));
    const engState={google:true,duckduckgo:true,wikipedia:true};
    const mkEng=(id,label)=>{
      const cb=el('input',{type:'checkbox'});
      cb.checked=engState[id];
      cb.onchange=()=>{engState[id]=cb.checked;};
      return el('label',{},cb,' '+label);
    };
    const engBar=el('div',{class:'web-engines-bar'},
      el('strong',{text:'Live-Suchmaschinen:'}),
      mkEng('google','Google (Live)'),
      mkEng('duckduckgo','DuckDuckGo'),
      mkEng('wikipedia','Wikipedia'),
      el('span',{style:'margin-left:auto'}),
      langSel);
    const quickLinks=el('div',{class:'web-quick-links'});
    const statusLine=el('p',{class:'muted',role:'status',text:'Suchbegriff eingeben oder Suchmaschine direkt öffnen.'});
    const summaryBox=el('div',{class:'web-summary-card',hidden:true});
    const resultsList=el('div',{class:'web-results-list'});

    const paintQuick=(q)=>{
      const term=String(q||'').trim();
      if(!term){quickLinks.replaceChildren();return;}
      const enc=encodeURIComponent(term);
      const engines=[
        ['Google',`https://www.google.com/search?q=${enc}`],
        ['Bing',`https://www.bing.com/search?q=${enc}`],
        ['DuckDuckGo',`https://duckduckgo.com/?q=${enc}`],
        ['Brave',`https://search.brave.com/search?q=${enc}`],
        ['Ecosia',`https://www.ecosia.org/search?q=${enc}`],
        ['Startpage',`https://www.startpage.com/sp/search?query=${enc}`],
        ['Wikipedia',`https://${langSel.value}.wikipedia.org/w/index.php?search=${enc}`],
        ['Google Scholar',`https://scholar.google.com/scholar?q=${enc}`],
      ];
      quickLinks.replaceChildren(
        el('span',{class:'muted',text:'Direkt öffnen:'}),
        ...engines.map(([lbl,href])=>el('a',{href,target:'_blank',rel:'noopener noreferrer',text:lbl}))
      );
    };

    const runSearch=async()=>{
      const q=qInput.value.trim();
      if(q.length<2){statusLine.textContent='Bitte mindestens 2 Zeichen eingeben.';return;}
      lastWebQuery=q;
      paintQuick(q);
      const activeEngines=Object.entries(engState).filter(([,v])=>v).map(([k])=>k);
      if(!activeEngines.length){statusLine.textContent='Bitte mindestens eine Suchmaschine auswählen.';return;}
      statusLine.textContent='Suche läuft über '+activeEngines.join(', ')+' …';
      summaryBox.hidden=true;summaryBox.textContent='';
      resultsList.replaceChildren();
      try{
        const data=await post('/svc/web-search',{query:q,engines:activeEngines,language:langSel.value},'web-search');
        const notes=[];
        if(data.engineStatus?.google?.note&&!data.engineStatus.google.ok)notes.push(data.engineStatus.google.note);
        statusLine.textContent=(data.results?.length||0)+' Treffer gefunden.'+(notes.length?' Hinweis: '+notes.join(' '):'');
        if(data.summary){
          summaryBox.textContent=data.summary;
          summaryBox.hidden=false;
        }
        const hits=Array.isArray(data.results)?data.results:[];
        if(!hits.length){
          resultsList.append(el('p',{class:'muted',text:'Keine direkten Live-Treffer – nutze die Direktlinks oben (Google, Bing, DuckDuckGo, Brave, Ecosia, Wikipedia).'}));
          return;
        }
        for(const hit of hits){
          const card=el('article',{class:'web-hit-card'});
          const link=el('a',{href:hit.url,target:'_blank',rel:'noopener noreferrer',text:hit.title||hit.url});
          const actions=el('div',{class:'tools'},
            button('Link kopieren',async()=>{
              try{await navigator.clipboard?.writeText(hit.url);hint('URL kopiert.');}catch{}
            }),
            button('Als Fußnote einfügen',async()=>{
              const safeUrl=String(hit.url||'').replace(/[{}%#]/g,'');
              const safeTitle=escapeText(String(hit.title||hit.domain||'Quelle').slice(0,90));
              const snippet=`\\footnote{${safeTitle}: \\url{${safeUrl}}}`;
              const sel=wordMode()?shared.currentSelection?.():{start:editor.selectionStart,end:editor.selectionEnd};
              const at=sel?.end??editor.value.length;
              await setSource(editor.value.slice(0,at)+snippet+editor.value.slice(at),at+snippet.length);
              hint('Quelle als Fußnote eingefügt.');
            }));
          card.append(
            el('div',{class:'web-hit-head'},link),
            el('div',{class:'web-hit-meta'},el('span',{class:'web-engine-tag',text:hit.engineLabel||hit.engine||'Web'}),el('span',{text:hit.domain||''})),
            el('p',{class:'web-hit-snippet',text:hit.snippet||''}),
            actions);
          resultsList.append(card);
        }
      }catch(err){
        statusLine.textContent=err.message||'Web-Recherche fehlgeschlagen.';
      }
    };

    qInput.addEventListener('input',()=>paintQuick(qInput.value));
    qInput.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();runSearch();}});
    langSel.addEventListener('change',()=>paintQuick(qInput.value));
    dlg.append(
      el('h2',{text:'Internet-Recherche'}),
      el('div',{class:'panel-head'},qInput,button('Suchen',runSearch,{class:'primary'})),
      engBar,
      quickLinks,
      statusLine,
      summaryBox,
      resultsList,
      el('div',{class:'actions'},button('Schließen',()=>dlg.close(),{class:'primary'})));
    document.body.append(dlg);
    dlg.addEventListener('close',()=>dlg.remove());
    dlg.showModal();
    paintQuick(initialQ);
    qInput.focus();
    if(initialQ.length>=3)runSearch();
  }

  // ------------------------------------------------------------ AI-Detection Checker (Highlights + Confidence)
  function clearAiHighlights(){
    CSS.highlights?.delete('shell-ai-high');
    CSS.highlights?.delete('shell-ai-med');
  }
  function paintAiHighlights(flagged){
    clearAiHighlights();
    if(!wordMode()||!globalThis.Highlight||!Array.isArray(flagged)||!flagged.length)return;
    const highRanges=[],medRanges=[];
    for(const item of flagged){
      const r=shared.domRange?.(item.start,item.end);
      if(!r)continue;
      if(item.level==='high')highRanges.push(r);
      else if(item.level==='medium')medRanges.push(r);
    }
    if(highRanges.length)CSS.highlights.set('shell-ai-high',new Highlight(...highRanges));
    if(medRanges.length)CSS.highlights.set('shell-ai-med',new Highlight(...medRanges));
  }
  async function openAiDetector(){
    side.show('review');
    const reviewPanel=side.panels?.review||$('#side');
    let box=document.getElementById('ai-detect-box');
    if(!box){
      box=el('section',{id:'ai-detect-box',class:'ai-detect-box'});
      reviewPanel.prepend(box);
    }
    box.replaceChildren(el('p',{class:'muted',text:'KI-Muster & Burstiness werden analysiert …'}));
    try{
      const model=$('#ai-model')?.value||'';
      const data=await post('/svc/ai-detect',{text:editor.value,useLlm:true,model},'ai-detect');
      const flagged=Array.isArray(data.flagged)?data.flagged:[];
      paintAiHighlights(flagged);
      const overall=Number(data.overallConfidence||0);
      const ovLevel=overall>=65?'high':overall>=45?'medium':'low';
      const head=el('div',{class:'ai-detect-score-row'},
        el('strong',{text:'KI-Detektor'}),
        el('span',{class:'ai-conf-badge '+ovLevel,text:`Gesamt: ${overall} % Confidence`}));
      const meta=el('p',{class:'muted',style:'margin:0 0 6px;font-size:11.5px',text:`${data.verdict||''} (${data.method||''}). Hinweis: Statistische Schätzung, kein Nachweis.`});
      const ctrl=el('div',{class:'tools',style:'margin-bottom:8px'},
        button('Neu prüfen',()=>openAiDetector()),
        button('Markierungen ausblenden',()=>{clearAiHighlights();box.remove();},{class:'quiet'}));
      const nodes=[head,meta,ctrl];
      if(!flagged.length){
        nodes.push(el('p',{class:'muted',text:'Keine auffälligen Passagen (≥ 45 % Confidence) gefunden.'}));
      }else{
        for(const item of flagged.slice(0,12)){
          const card=el('article',{class:'card'});
          const ul=el('ul',{class:'ai-detect-reasons'},...(item.reasons||[]).map(r=>el('li',{text:r})));
          const rewriteSlot=el('div',{class:'ai-humanize-slot'});
          const humanizeBtn=button('Natürlicher formulieren',async()=>{
            const srcText=editor.value.slice(item.start,item.end);
            if(srcText.trim().length<8){hint('Textstelle konnte nicht mehr zugeordnet werden – bitte neu prüfen.');return;}
            humanizeBtn.disabled=true;
            rewriteSlot.replaceChildren(el('p',{class:'muted',style:'margin:6px 0 0',text:'Formuliere Textstelle natürlicher …'}));
            try{
              const chosenModel=$('#ai-model')?.value||'';
              const res=await post('/authoring/generate',{feature:'humanize',text:srcText,model:chosenModel},'humanize-passage');
              const rewritten=String(res.text||res.answer||'').trim();
              if(!rewritten||rewritten===srcText.trim()){
                rewriteSlot.replaceChildren(el('p',{class:'muted',style:'margin:6px 0 0',text:'Lokal keine auffälligen Floskeln gefunden. Verbinde ein KI-Modell unter „Verbindungen“ für tiefere Umformulierungen.'}));
                return;
              }
              const diffEl=typeof window.manuscriptFocusedDiff==='function'
                ?window.manuscriptFocusedDiff(srcText.trim(),rewritten)
                :el('div',{class:'diff-new',text:rewritten});
              const badgeTxt=res.source==='ai'?`KI-Vorschlag (${res.model||'Modell'})`:'Lokale Glättung (für noch feinere Ergebnisse KI verbinden)';
              rewriteSlot.replaceChildren(
                el('div',{class:'ai-humanize-box',style:'margin-top:8px;padding:8px;border:1px solid #b5d6cc;border-radius:6px;background:#f5fbf9'},
                  el('div',{class:'muted',style:'font-size:11px;margin-bottom:4px',text:badgeTxt}),
                  diffEl,
                  el('div',{class:'tools',style:'margin-top:6px'},
                    button('Übernehmen & neu prüfen',async()=>{
                      if(editor.value.slice(item.start,item.end)!==srcText){hint('Text hat sich geändert – bitte KI-Detektor neu starten.');return;}
                      if(wordMode()){
                        await shared.editMarkup({source:editor.value,start:item.start,end:item.end},{start:item.start,end:item.end,text:rewritten,position:item.start+rewritten.length});
                      }else{
                        await setSource(editor.value.slice(0,item.start)+rewritten+editor.value.slice(item.end),item.start+rewritten.length);
                      }
                      hint('Natürlichere Formulierung übernommen.');
                      setTimeout(()=>openAiDetector(),350);
                    },{class:'primary'}),
                    button('Verwerfen',()=>rewriteSlot.replaceChildren(),{class:'quiet'}))));
            }catch(err){
              rewriteSlot.replaceChildren(el('p',{class:'muted',style:'margin:6px 0 0;color:#991b1b',text:modelNotice(err.message)}));
            }finally{
              humanizeBtn.disabled=false;
            }
          },{class:'primary'});
          card.append(
            el('div',{class:'meta'},
              el('span',{class:'ai-conf-badge '+item.level,text:`${item.confidence} % KI-Confidence`}),
              el('span',{text:`${item.wordCount} Wörter · ${item.sentenceCount} Sätze`})),
            el('div',{class:'quote',text:item.quote,onclick:()=>reveal(item.start,item.end)}),
            ul,
            el('div',{class:'tools'},
              button('Zur Stelle',()=>reveal(item.start,item.end)),
              humanizeBtn),
            rewriteSlot);
          nodes.push(card);
        }
      }
      box.replaceChildren(...nodes);
    }catch(err){
      box.replaceChildren(el('p',{class:'muted',text:'KI-Prüfung fehlgeschlagen: '+(err.message||'Fehler')}));
    }
  }

  // ------------------------------------------------------------ Automatic Repeated-Abbreviation Highlighter & 1-Click Fix
  const ABBR_IGNORE_SET=new Set('PDF PNG JPG JPEG HTML HTTP HTTPS DOI URL ISBN ISSN FIG TAB TEX LATEX IEEE ACM AMS APS MDPI EUR USD'.split(' '));
  const dismissedAbbrOffsets=new Set();

  function findRepeatedAbbreviations(sourceText){
    const src=String(sourceText||'');
    const docStart=src.indexOf('\\begin{document}');
    const bodyStart=docStart>=0?docStart+'\\begin{document}'.length:0;
    const defs=new Map(); // abbr -> { abbr, long, firstEnd }

    // 1. Definitions from \section*{Abbreviations} ... \begin{description}
    const abbrSec=/\\section\*\{Abbreviations\}[\s\S]*?\\end\{description\}/i.exec(src);
    const abbrSecRange=abbrSec?[abbrSec.index,abbrSec.index+abbrSec[0].length]:[-1,-1];
    if(abbrSec){
      for(const m of abbrSec[0].matchAll(/\\item\[([^\]]+)\]\s*([^\n\\]+)/g)){
        const abbr=m[1].trim();
        const long=m[2].replace(/\s+/g,' ').trim();
        if(abbr.length>=2&&long.length>=6&&!ABBR_IGNORE_SET.has(abbr.toUpperCase())){
          defs.set(abbr,{abbr,long,firstEnd:bodyStart});
        }
      }
    }

    // 2. Inline definitions like "multi-energy system (MES)"
    const inlineRe=/([A-Za-zÄÖÜäöüß][A-Za-zÄÖÜäöüß0-9-]{2,}(?:\s+[A-Za-zÄÖÜäöüß0-9-]{2,}){1,5})\s*\(([A-Z][A-Z0-9-]{1,9})\)/g;
    let im;
    while((im=inlineRe.exec(src))){
      if(im.index<bodyStart)continue;
      if(im.index>=abbrSecRange[0]&&im.index<=abbrSecRange[1])continue;
      const abbr=im[2].trim();
      if(ABBR_IGNORE_SET.has(abbr.toUpperCase()))continue;
      // Match trailing words whose initials align reasonably or take the captured phrase
      const rawPhrase=im[1].replace(/^(?:the|a|an|of|in|for|der|die|das|ein|eine|einem|einer)\s+/i,'').trim();
      if(rawPhrase.length<6)continue;
      const defEnd=im.index+im[0].length;
      const existing=defs.get(abbr);
      if(!existing||defEnd<existing.firstEnd){
        defs.set(abbr,{abbr,long:rawPhrase,firstEnd:defEnd});
      }
    }

    const repeats=[];
    for(const def of defs.values()){
      const escaped=def.long.replace(/[.*+?^${}()|[\]\\]/g,'\\$&').replace(/\s+/g,'\\s+');
      const re=new RegExp(`\\b(${escaped})\\b`,'gi');
      re.lastIndex=Math.max(bodyStart,def.firstEnd);
      let m;
      while((m=re.exec(src))){
        const start=m.index;
        const end=start+m[0].length;
        if(start>=abbrSecRange[0]&&start<=abbrSecRange[1])continue;
        // Skip if immediately followed by "(ABBR)"
        const after=src.slice(end,end+def.abbr.length+8);
        if(new RegExp(`^\\s*\\(${def.abbr.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')}\\)`).test(after))continue;
        // Skip inside LaTeX command names or \caption / \title / \cite / \label
        const lineBefore=src.slice(Math.max(0,start-60),start);
        if(/\\(?:label|ref|cite|includegraphics|title|journal)\{[^{}]*$/.test(lineBefore))continue;
        if(dismissedAbbrOffsets.has(`${def.abbr}:${start}`))continue;
        repeats.push({abbr:def.abbr,long:def.long,matched:m[1],start,end});
      }
    }
    return repeats.sort((a,b)=>a.start-b.start);
  }

  let cachedAbbrRepeats=[];
  const abbrRepeatPop=el('div',{id:'abbr-repeat-pop',hidden:true,role:'dialog','aria-label':'Abkürzungshinweis'});
  document.body.append(abbrRepeatPop);

  function refreshAbbrRepeatHighlights(){
    cachedAbbrRepeats=findRepeatedAbbreviations(editor.value);
    CSS.highlights?.delete('shell-abbr-repeat');
    if(!wordMode()||!globalThis.Highlight||!cachedAbbrRepeats.length)return;
    const ranges=[];
    for(const rep of cachedAbbrRepeats.slice(0,80)){
      const r=shared.domRange?.(rep.start,rep.end);
      if(r)ranges.push(r);
    }
    if(ranges.length)CSS.highlights.set('shell-abbr-repeat',new Highlight(...ranges));
  }

  async function replaceAllRepeatedAbbreviations(onlyAbbr=''){
    const list=findRepeatedAbbreviations(editor.value).filter(r=>!onlyAbbr||r.abbr===onlyAbbr);
    if(!list.length)return 0;
    let next=editor.value;
    for(const rep of list.slice().sort((a,b)=>b.start-a.start)){
      if(next.slice(rep.start,rep.end)===rep.matched){
        next=next.slice(0,rep.start)+rep.abbr+next.slice(rep.end);
      }
    }
    await setSource(next);
    abbrRepeatPop.hidden=true;
    refreshAbbrRepeatHighlights();
    hint(list.length+' ausgeschriebene Abkürzung'+(list.length===1?'':'en')+' ersetzt.');
    return list.length;
  }

  window.manuscriptFindRepeatedAbbreviations=findRepeatedAbbreviations;
  window.manuscriptReplaceAllRepeatedAbbreviations=replaceAllRepeatedAbbreviations;

  function maybeShowAbbrRepeatPopover(){
    if(!wordMode()||!cachedAbbrRepeats.length){abbrRepeatPop.hidden=true;return;}
    const sel=shared.currentSelection?.();
    if(!sel){abbrRepeatPop.hidden=true;return;}
    const hit=cachedAbbrRepeats.find(r=>sel.start>=r.start&&sel.start<=r.end);
    if(!hit){abbrRepeatPop.hidden=true;return;}
    const sameCount=cachedAbbrRepeats.filter(r=>r.abbr===hit.abbr).length;
    abbrRepeatPop.replaceChildren(
      el('span',{text:`„${hit.matched}“ wurde bereits als ${hit.abbr} abgekürzt.`}),
      button(`Durch ${hit.abbr} ersetzen`,async()=>{
        if(editor.value.slice(hit.start,hit.end)===hit.matched){
          await shared.editMarkup({source:editor.value},{start:hit.start,end:hit.end,text:hit.abbr});
          abbrRepeatPop.hidden=true;
          refreshAbbrRepeatHighlights();
          hint(`Durch ${hit.abbr} ersetzt.`);
        }
      },{class:'primary'}),
      ...(sameCount>1?[button(`Alle (${sameCount}) ersetzen`,()=>replaceAllRepeatedAbbreviations(hit.abbr))]:[]),
      button('Ignorieren',()=>{
        dismissedAbbrOffsets.add(`${hit.abbr}:${hit.start}`);
        abbrRepeatPop.hidden=true;
        refreshAbbrRepeatHighlights();
      }));
    const domRange=shared.domRange?.(hit.start,hit.end);
    const rect=domRange?.getBoundingClientRect?.();
    if(rect&&rect.width){
      abbrRepeatPop.style.left=Math.max(10,Math.min(window.innerWidth-420,rect.left))+'px';
      abbrRepeatPop.style.top=Math.max(10,Math.min(window.innerHeight-80,rect.bottom+6))+'px';
      abbrRepeatPop.hidden=false;
    }
  }
  let abbrTimer=0;
  const scheduleAbbrScan=()=>{clearTimeout(abbrTimer);abbrTimer=setTimeout(refreshAbbrRepeatHighlights,650);};
  editor.addEventListener('input',scheduleAbbrScan);
  document.addEventListener('manuscript-layout-rendered',scheduleAbbrScan);
  document.addEventListener('selectionchange',()=>{if(wordMode())maybeShowAbbrRepeatPopover();});
  document.addEventListener('pointerdown',e=>{if(!abbrRepeatPop.hidden&&!abbrRepeatPop.contains(e.target))abbrRepeatPop.hidden=true;});
  setTimeout(refreshAbbrRepeatHighlights,1400);

  // ------------------------------------------------------------ Lovable-Style Central Connections Hub (OAuth + API Keys + Live Test)
  let connHubState={activeTab:'ai',openDialog:null,rerender:null};
  let oauthPollTimer=0;
  let oauthPendingSince=0;

  async function refreshConnectionsBadge(){
    try{
      const data=await get('/api/connections?origin='+encodeURIComponent(window.location.origin));
      lastConnSnapshot=data;
      const total=(Number(data.connectedAiCount)||0)+(Number(data.connectedAppsCount)||0)+(Number(data.connectedCloudCount)||0);
      connCount.textContent=String(total);
      connDot.classList.toggle('on',total>0);
      connectionsTabBtn.classList.toggle('has-conn',total>0);
      syncAiSidebarState();
      return data;
    }catch{return null;}
  }

  function startOAuthWatcher(popup,prevTotal,statusOut){
    clearInterval(oauthPollTimer);
    oauthPendingSince=Date.now();
    let ticks=0;
    oauthPollTimer=setInterval(async()=>{
      ticks++;
      if(ticks>48){clearInterval(oauthPollTimer);oauthPollTimer=0;return;}
      const snap=await refreshConnectionsBadge();
      const total=(Number(snap?.connectedAiCount)||0)+(Number(snap?.connectedAppsCount)||0)+(Number(snap?.connectedCloudCount)||0);
      const closed=(()=>{try{return !popup||popup.closed;}catch{return false;}})();
      if(total>prevTotal){
        clearInterval(oauthPollTimer);oauthPollTimer=0;oauthPendingSince=0;
        if(statusOut){statusOut.className='conn-test-msg ok';statusOut.textContent='Erfolgreich verbunden!';statusOut.hidden=false;}
        await refreshModelsEverywhere();
        document.dispatchEvent(new CustomEvent('manuscript-connections-changed'));
        if(connHubState.rerender)await connHubState.rerender();
        return;
      }
      if(closed&&ticks>=2){
        clearInterval(oauthPollTimer);oauthPollTimer=0;oauthPendingSince=0;
        await refreshModelsEverywhere();
        document.dispatchEvent(new CustomEvent('manuscript-connections-changed'));
        if(connHubState.rerender)await connHubState.rerender();
      }
    },1800);
  }
  window.addEventListener('focus',async()=>{
    if(oauthPendingSince&&Date.now()-oauthPendingSince<120000){
      await refreshModelsEverywhere();
      document.dispatchEvent(new CustomEvent('manuscript-connections-changed'));
      if(connHubState.rerender)await connHubState.rerender();
    }
  });

  async function startOAuthPopup(provider,statusOut,preOpenedPopup=null){
    // Open popup synchronously inside user click gesture so browsers/iframes do not block it
    let popup=preOpenedPopup;
    const prevTotal=(Number(lastConnSnapshot?.connectedAiCount)||0)+(Number(lastConnSnapshot?.connectedAppsCount)||0)+(Number(lastConnSnapshot?.connectedCloudCount)||0);
    try{
      if(!popup||popup.closed){
        popup=window.open('about:blank','oauth_popup','width=620,height=720');
      }
      const data=await get(`/api/oauth/${encodeURIComponent(provider)}/url?origin=${encodeURIComponent(window.location.origin)}`);
      if(!data.ready||!data.url){
        try{popup?.close();}catch{}
        if(statusOut){
          statusOut.className='conn-test-msg err';
          statusOut.textContent=data.setupHint||'OAuth-Anmeldedaten sind noch nicht konfiguriert.';
          statusOut.hidden=false;
        }else{
          hint(data.setupHint||'OAuth ist noch nicht konfiguriert.');
        }
        return;
      }
      if(!popup||popup.closed){
        popup=window.open(data.url,'oauth_popup','width=620,height=720');
      }else{
        popup.location.href=data.url;
      }
      if(!popup){
        const msg='Popup wurde vom Browser blockiert. Bitte Popups für diese Seite erlauben.';
        if(statusOut){statusOut.className='conn-test-msg err';statusOut.textContent=msg;statusOut.hidden=false;}
        else hint(msg);
        return;
      }
      if(statusOut){
        statusOut.className='conn-test-msg ok';
        statusOut.textContent='Anmeldefenster geöffnet – bitte Anmeldung dort bestätigen …';
        statusOut.hidden=false;
      }
      startOAuthWatcher(popup,prevTotal,statusOut);
    }catch(err){
      try{popup?.close();}catch{}
      if(statusOut){statusOut.className='conn-test-msg err';statusOut.textContent=err.message;statusOut.hidden=false;}
      else hint(err.message);
    }
  }

  window.addEventListener('message',async event=>{
    const origin=String(event.origin||'');
    let trusted=origin===window.location.origin;
    if(!trusted&&origin){
      try{
        const u=new URL(origin);
        trusted=(u.protocol==='https:'&&u.hostname.endsWith('.run.app'))||
          (u.protocol==='http:'&&(u.hostname==='localhost'||u.hostname==='127.0.0.1'));
      }catch{}
    }
    if(!trusted)return;
    if(event.data?.type==='OAUTH_AUTH_SUCCESS'){
      clearInterval(oauthPollTimer);oauthPollTimer=0;oauthPendingSince=0;
      hint(event.data.message||`${event.data.provider||'Dienst'} erfolgreich per OAuth verbunden.`);
      await refreshModelsEverywhere();
      document.dispatchEvent(new CustomEvent('manuscript-connections-changed'));
      if(connHubState.rerender)await connHubState.rerender();
    }else if(event.data?.type==='OAUTH_AUTH_ERROR'){
      hint(event.data.message||'OAuth-Anmeldung fehlgeschlagen.');
    }
  });

  async function openConnectionsHub(initialTab='ai'){
    document.getElementById('connections-dialog')?.remove();
    connHubState.activeTab=initialTab==='apps'?'apps':initialTab==='cloud'?'cloud':'ai';
    const dlg=el('dialog',{id:'connections-dialog'});
    const aiTabBtn=button('KI-Modelle',()=>{connHubState.activeTab='ai';paintTabs();},{role:'tab'});
    const appsTabBtn=button('Apps & Dienste',()=>{connHubState.activeTab='apps';paintTabs();},{role:'tab'});
    const cloudTabBtn=button('Cloud-Anbieter',()=>{connHubState.activeTab='cloud';paintTabs();},{role:'tab'});
    const tabsBar=el('div',{class:'conn-tabs',role:'tablist'},aiTabBtn,appsTabBtn,cloudTabBtn);
    const bodyWrap=el('div',{class:'conn-scroll'});

    const paintTabs=()=>{
      aiTabBtn.setAttribute('aria-selected',String(connHubState.activeTab==='ai'));
      appsTabBtn.setAttribute('aria-selected',String(connHubState.activeTab==='apps'));
      cloudTabBtn.setAttribute('aria-selected',String(connHubState.activeTab==='cloud'));
      renderBody();
    };

    let snapshot=null;
    const loadSnapshot=async()=>{
      snapshot=await refreshConnectionsBadge();
      if(!snapshot)snapshot={ai:{},apps:{},cloud:{},appUrl:window.location.origin};
    };

    const runLiveTest=async(provider,msgBox)=>{
      msgBox.className='conn-test-msg ok';
      msgBox.textContent='Prüfe Verbindung …';
      msgBox.hidden=false;
      try{
        const res=await post('/api/connections/test',{provider});
        msgBox.className='conn-test-msg '+(res.ok?'ok':'err');
        msgBox.textContent=res.message+(res.latencyMs?` (${res.latencyMs} ms)`:'');
      }catch(err){
        msgBox.className='conn-test-msg err';
        msgBox.textContent=err.message||'Verbindungstest fehlgeschlagen.';
      }
    };

    const makeCard=({title,badgeText,badgeKind='off',desc,featured=false,oauthProvider='',oauthReady=false,oauthLabel='',callbackUrl='',oauthSetup=null,oauthFoldOpen=false,tokenLink=null,apiFoldOpen=false,connected=false,testId='',disconnectKeys=[],apiFoldLabel='Mit API-Schlüssel verbinden',apiFields=[],extraActions=[],extraNote=''})=>{
      const card=el('article',{class:'conn-card'+(featured?' featured':'')});
      const testMsg=el('p',{class:'conn-test-msg',hidden:true});
      const head=el('div',{class:'conn-card-head'},
        el('div',{class:'conn-card-title'},el('span',{text:title})),
        el('span',{class:'conn-badge '+badgeKind,text:badgeText}));
      card.append(head);
      if(desc)card.append(el('p',{class:'conn-desc',text:desc}));
      const actions=el('div',{class:'conn-actions'});
      if(oauthProvider&&oauthReady){
        const oauthBtn=button(oauthLabel||'Mit OAuth anmelden',()=>startOAuthPopup(oauthProvider,testMsg),{class:connected?'':'primary'});
        actions.append(oauthBtn);
      }
      for(const act of extraActions){
        actions.append(act);
      }
      if(testId&&connected){
        actions.append(button('Testen',()=>runLiveTest(testId,testMsg)));
      }
      if(connected&&disconnectKeys.length){
        actions.append(button('Trennen',async()=>{
          for(const k of disconnectKeys){await post('/svc/key',{name:k,value:''});}
          await refreshModelsEverywhere();
          await loadSnapshot();
          renderBody();
          hint(`${title} getrennt.`);
        },{class:'quiet'}));
      }
      if(actions.childElementCount)card.append(actions);
      card.append(testMsg);
      if(extraNote)card.append(el('div',{class:'conn-cb-hint',text:extraNote}));
      if(oauthProvider&&!oauthReady&&oauthSetup){
        const oFold=el('details',{class:'conn-api-fold'});
        if(oauthFoldOpen)oFold.open=true;
        oFold.append(el('summary',{text:oauthSetup.summary||'OAuth-Anmeldung einrichten (einmalig Client-ID & Secret)'}));
        const oInner=el('div',{class:'conn-api-fields'});
        if(oauthSetup.consoleUrl){
          oInner.append(el('a',{href:oauthSetup.consoleUrl,target:'_blank',rel:'noopener noreferrer',style:'font-size:11.5px;color:var(--accent);text-decoration:none;font-weight:500',text:oauthSetup.consoleLabel+' ↗'}));
        }
        if(callbackUrl){
          const copyBtn=button('Kopieren',async()=>{
            try{await navigator.clipboard?.writeText(callbackUrl);copyBtn.textContent='Kopiert ✓';setTimeout(()=>{copyBtn.textContent='Kopieren';},1600);}catch{}
          },{class:'quiet'});
          oInner.append(el('div',{class:'conn-cb-hint',style:'display:flex;align-items:center;justify-content:space-between;gap:6px'},
            el('span',{text:`Callback-URL: ${callbackUrl}`}),copyBtn));
        }
        const idIn=el('input',{type:'text',placeholder:oauthSetup.idPlaceholder||`${title} Client-ID`,autocomplete:'off','aria-label':`${title} Client-ID`});
        const secIn=el('input',{type:'password',placeholder:oauthSetup.secretPlaceholder||`${title} Client-Secret`,autocomplete:'off','aria-label':`${title} Client-Secret`});
        const saveOAuthBtn=button(oauthLabel?`Speichern & ${oauthLabel}`:'OAuth speichern & anmelden',async()=>{
          const cid=idIn.value.trim(),csec=secIn.value.trim();
          if(!cid||!csec){testMsg.className='conn-test-msg err';testMsg.textContent='Bitte Client-ID und Client-Secret eintragen.';testMsg.hidden=false;return;}
          // Open popup synchronously within click gesture before async POSTs so browsers never block OAuth window
          const prePopup=window.open('about:blank','oauth_popup','width=620,height=720');
          try{
            await post('/svc/key',{name:oauthSetup.idKey,value:cid});
            await post('/svc/key',{name:oauthSetup.secretKey,value:csec});
            await loadSnapshot();
            renderBody();
            await startOAuthPopup(oauthProvider,testMsg,prePopup);
          }catch(err){
            try{prePopup?.close();}catch{}
            testMsg.className='conn-test-msg err';
            testMsg.textContent=err.message;
            testMsg.hidden=false;
          }
        },{class:'primary'});
        oInner.append(idIn,secIn,el('div',{class:'conn-actions'},saveOAuthBtn));
        oFold.append(oInner);
        card.append(oFold);
      }
      if(apiFields.length){
        const fold=el('details',{class:'conn-api-fold'});
        if(apiFoldOpen)fold.open=true;
        fold.append(el('summary',{text:apiFoldLabel}));
        const inner=el('div',{class:'conn-api-fields'});
        if(tokenLink){
          inner.append(el('a',{href:tokenLink.url,target:'_blank',rel:'noopener noreferrer',style:'font-size:11.5px;color:var(--accent);text-decoration:none;font-weight:500',text:tokenLink.label+' ↗'}));
        }
        const inputs={};
        for(const f of apiFields){
          const inp=el('input',{type:f.type||'password',placeholder:f.placeholder||'',value:f.value||'',autocomplete:'off','aria-label':f.label||f.key});
          inputs[f.key]=inp;
          inner.append(inp);
        }
        const saveBtn=button('Speichern & verbinden',async()=>{
          try{
            for(const f of apiFields){
              const val=inputs[f.key].value.trim();
              if(f.required&&!val){throw Error(`Bitte ${f.label||f.key} eingeben.`);}
              if(val||f.allowEmpty){
                if(f.customSave){await f.customSave(inputs);}
                else{await post('/svc/key',{name:f.key,value:val});}
              }
            }
            for(const f of apiFields){if((f.type||'password')==='password')inputs[f.key].value='';}
            await refreshModelsEverywhere();
            await loadSnapshot();
            renderBody();
            hint(`${title} verbunden.`);
          }catch(err){
            testMsg.className='conn-test-msg err';
            testMsg.textContent=err.message;
            testMsg.hidden=false;
          }
        },{class:'primary'});
        inner.append(el('div',{class:'conn-actions'},saveBtn));
        fold.append(inner);
        card.append(fold);
      }
      return card;
    };

    const renderBody=()=>{
      if(!snapshot)return;
      if(connHubState.activeTab==='ai'){
        const ai=snapshot.ai||{};
        const mainGrid=el('div',{class:'conn-grid'},
          makeCard({
            title:'OpenRouter (Empfohlen · Alle Top-Modelle)',
            badgeText:ai.openrouter?.connected?'Verbunden':'OAuth bereit',
            badgeKind:ai.openrouter?.connected?'on':'oauth',
            featured:true,
            desc:'Einmalige 1-Klick-Anmeldung im Browser (OAuth PKCE) – ein zentraler Zugang für GPT-4o, Claude 3.7 Sonnet, Gemini 2.5 Flash und Llama 3.3 gleichzeitig.',
            oauthProvider:'openrouter',
            oauthReady:true,
            oauthLabel:ai.openrouter?.connected?'Neu mit OpenRouter anmelden':'Mit OpenRouter anmelden (OAuth)',
            connected:Boolean(ai.openrouter?.connected),
            testId:'openrouter',
            disconnectKeys:['openrouter'],
            apiFoldLabel:'Oder OpenRouter API-Schlüssel / eigenes Modell eintragen',
            apiFields:[
              {key:'openrouter',label:'OpenRouter API-Schlüssel',placeholder:'sk-or-v1-...',type:'password',required:true},
              {key:'openrouter_model',label:'Optional: eigenes Modell',placeholder:'Optional z. B. anthropic/claude-3.7-sonnet',type:'text',value:ai.openrouter?.customModel||''},
            ],
          }),
          makeCard({
            title:'Google Gemini',
            badgeText:ai.gemini?.connected?'Verbunden':'Nicht verbunden',
            badgeKind:ai.gemini?.connected?'on':'off',
            desc:ai.gemini?.envManaged
              ?'Serverseitig über Settings > Secrets verbunden (Gemini Flash & Google Web-Recherche).'
              :'Für Gemini Flash und Google-Live-Recherche. Am einfachsten in Settings > Secrets hinterlegen oder hier per API-Schlüssel verbinden.',
            connected:Boolean(ai.gemini?.connected),
            testId:'gemini',
            disconnectKeys:ai.gemini?.envManaged?[]:['gemini'],
            apiFoldLabel:ai.gemini?.connected?'API-Schlüssel aktualisieren':'Mit Gemini API-Schlüssel verbinden',
            apiFields:[{key:'gemini',label:'Gemini API-Schlüssel',placeholder:'AIza...',type:'password',required:true}],
          }),
          makeCard({
            title:'OpenAI (ChatGPT API)',
            badgeText:ai.openai?.connected?'Verbunden':'Nicht verbunden',
            badgeKind:ai.openai?.connected?'on':'off',
            desc:'Direkte Verbindung zu GPT-Modellen. OpenAI bietet keinen Dritt-App-OAuth-Login – nutze hier einen OpenAI API-Schlüssel oder oben den 1-Klick-Login via OpenRouter.',
            connected:Boolean(ai.openai?.connected),
            testId:'openai',
            disconnectKeys:['openai'],
            apiFoldLabel:ai.openai?.connected?'Schlüssel ändern':'Mit OpenAI API-Schlüssel verbinden',
            apiFields:[{key:'openai',label:'OpenAI API-Schlüssel',placeholder:'sk-...',type:'password',required:true}],
          }),
          makeCard({
            title:'Claude (Anthropic)',
            badgeText:ai.claude?.connected?'Verbunden':'Nicht verbunden',
            badgeKind:ai.claude?.connected?'on':'off',
            desc:'Direkte Verbindung zur Anthropic API (oder ohne API-Schlüssel-Kopieren oben über OpenRouter OAuth).',
            connected:Boolean(ai.claude?.connected),
            testId:'claude',
            disconnectKeys:['anthropic'],
            apiFoldLabel:ai.claude?.connected?'Schlüssel ändern':'Mit Anthropic API-Schlüssel verbinden',
            apiFields:[{key:'anthropic',label:'Anthropic API-Schlüssel',placeholder:'sk-ant-...',type:'password',required:true}],
          }),
          makeCard({
            title:'Ollama (Lokal & privat)',
            badgeText:ai.ollama?.connected?`Aktiv (${ai.ollama.model||'Lokal'})`:'Offline',
            badgeKind:ai.ollama?.connected?'on':'off',
            desc:'100 % lokales Sprachmodell auf deinem Rechner ohne Cloud-Übertragung. Laufende Modelle werden automatisch erkannt.',
            connected:Boolean(ai.ollama?.connected),
            testId:'ollama',
            disconnectKeys:['ollama_model'],
            apiFoldLabel:'Host & Modell konfigurieren',
            apiFields:[
              {key:'ollama_host',label:'Ollama Host',placeholder:'http://127.0.0.1:11434',type:'url',value:ai.ollama?.host||'http://127.0.0.1:11434'},
              {key:'ollama_model',label:'Ollama Modell',placeholder:'z. B. llama3.2 oder qwen2.5',type:'text',value:ai.ollama?.model||''},
            ],
          }),
          makeCard({
            title:'Perplexity (Quellensuche)',
            badgeText:ai.perplexity?.connected?'Verbunden':'Nicht verbunden',
            badgeKind:ai.perplexity?.connected?'on':'off',
            desc:'Für KI-gestützte Quellensuche („Referenzen → Quelle suchen“) und Chat mit Zitaten.',
            connected:Boolean(ai.perplexity?.connected),
            testId:'perplexity',
            disconnectKeys:['perplexity'],
            apiFoldLabel:'Mit Perplexity API-Schlüssel verbinden',
            apiFields:[{key:'perplexity',label:'Perplexity API-Schlüssel',placeholder:'pplx-...',type:'password',required:true}],
          })
        );

        const moreFold=el('details',{class:'conn-more-fold'},
          el('summary',{text:'Weitere KI-Anbieter (Groq, Grok / xAI, eigener OpenAI-Server)'}),
          el('div',{class:'conn-grid'},
            makeCard({
              title:'Groq',
              badgeText:ai.groq?.connected?'Verbunden':'Nicht verbunden',
              badgeKind:ai.groq?.connected?'on':'off',
              desc:'Sehr schnelle Llama-Inferenz über Groq.',
              connected:Boolean(ai.groq?.connected),
              testId:'groq',
              disconnectKeys:['groq'],
              apiFoldLabel:'API-Schlüssel eintragen',
              apiFields:[{key:'groq',label:'Groq API-Schlüssel',placeholder:'gsk_...',type:'password',required:true}],
            }),
            makeCard({
              title:'Grok (xAI)',
              badgeText:ai.grok?.connected?'Verbunden':'Nicht verbunden',
              badgeKind:ai.grok?.connected?'on':'off',
              desc:'xAI Grok API.',
              connected:Boolean(ai.grok?.connected),
              testId:'grok',
              disconnectKeys:['xai'],
              apiFoldLabel:'API-Schlüssel eintragen',
              apiFields:[{key:'xai',label:'xAI API-Schlüssel',placeholder:'xai-...',type:'password',required:true}],
            }),
            makeCard({
              title:'Eigener OpenAI-kompatibler Server',
              badgeText:ai.custom?.connected?'Verbunden':'Nicht verbunden',
              badgeKind:ai.custom?.connected?'on':'off',
              desc:'Für LM Studio, vLLM, LiteLLM oder eigene Instituts-Server.',
              connected:Boolean(ai.custom?.connected),
              testId:'custom',
              disconnectKeys:['llm_base_url','llm_model','llm_api_key'],
              apiFoldLabel:'Server-Daten eintragen',
              apiFields:[
                {key:'llm_base_url',label:'Basis-URL',placeholder:'https://api.example.org/v1',type:'url',value:ai.custom?.baseUrl||'',required:true},
                {key:'llm_model',label:'Modellname',placeholder:'z. B. mistral-small-latest',type:'text',value:ai.custom?.model||'',required:true},
                {key:'llm_api_key',label:'API-Schlüssel (optional)',placeholder:'Optionaler Schlüssel',type:'password'},
              ],
            })
          ));
        bodyWrap.replaceChildren(mainGrid,moreFold);
      }else if(connHubState.activeTab==='apps'){
        const apps=snapshot.apps||{};
        const appsGrid=el('div',{class:'conn-grid'},
          makeCard({
            title:'GitHub',
            badgeText:apps.github?.connected?`Verbunden (${apps.github.account||'Aktiv'})`:apps.github?.oauthReady?'OAuth bereit':'OAuth einrichten',
            badgeKind:apps.github?.connected?'on':apps.github?.oauthReady?'oauth':'off',
            featured:!apps.github?.connected,
            desc:'Synchronisiert Manuskripte, Branches und Abbildungen direkt mit deinem GitHub-Repository. Nach einmaligem Hinterlegen von Client-ID & Secret öffnet sich das GitHub-Anmeldefenster direkt per 1-Klick.',
            oauthProvider:'github',
            oauthReady:Boolean(apps.github?.oauthReady),
            oauthLabel:'Mit GitHub anmelden (OAuth)',
            callbackUrl:apps.github?.callbackUrl||'',
            oauthFoldOpen:!apps.github?.connected&&!apps.github?.oauthReady,
            oauthSetup:{
              summary:'Mit GitHub OAuth verbinden (Client-ID & Secret aus deiner GitHub OAuth App)',
              idKey:'github_client_id',
              secretKey:'github_client_secret',
              idPlaceholder:'GitHub Client-ID (z. B. Ov23li...)',
              secretPlaceholder:'GitHub Client-Secret',
              consoleUrl:'https://github.com/settings/developers',
              consoleLabel:'GitHub Developer Settings öffnen',
            },
            tokenLink:{url:'https://github.com/settings/tokens/new?scopes=repo,read:user&description=Manuskript-Editor',label:'GitHub Personal Access Token in 1 Klick erstellen'},
            apiFoldOpen:false,
            connected:Boolean(apps.github?.connected),
            extraActions:apps.github?.connected?[
              button('Auf GitHub pushen',()=>{dlg.close();$('#open-github')?.click();},{class:'primary'}),
              button('Vorlagen (.zip) laden',()=>{dlg.close();dialogs.importGitHubTemplates?.();}),
            ]:[],
            testId:'github',
            disconnectKeys:['github'],
            apiFoldLabel:'Alternativ: Mit Personal Access Token & Repository verbinden',
            apiFields:[
              {key:'github_token',label:'GitHub Token (PAT)',placeholder:'ghp_...',type:'password',required:true,customSave:async(inps)=>{
                await post('/github/connect',{token:inps.github_token.value.trim(),repository:inps.github_repo.value.trim()});
              }},
              {key:'github_repo',label:'Repository (owner/repo)',placeholder:'z. B. name/mein-paper',type:'text',value:apps.github?.repository||'',customSave:async()=>{}},
            ],
          }),
          makeCard({
            title:'Todoist',
            badgeText:apps.todoist?.connected?'Verbunden':apps.todoist?.oauthReady?'OAuth bereit':'Sofort per Token',
            badgeKind:apps.todoist?.connected?'on':apps.todoist?.oauthReady?'oauth':'off',
            desc:'Synchronisiert offene Review-Aufgaben und To-dos direkt zwischen Manuskript und Todoist.',
            oauthProvider:'todoist',
            oauthReady:Boolean(apps.todoist?.oauthReady),
            oauthLabel:'Mit Todoist anmelden (OAuth)',
            callbackUrl:apps.todoist?.callbackUrl||'',
            oauthSetup:{idKey:'todoist_client_id',secretKey:'todoist_client_secret',consoleUrl:'https://developer.todoist.com/appconsole.html',consoleLabel:'Todoist OAuth App anlegen'},
            tokenLink:{url:'https://app.todoist.com/app/settings/integrations/developer',label:'Todoist API-Token direkt öffnen'},
            apiFoldOpen:!apps.todoist?.connected&&!apps.todoist?.oauthReady,
            connected:Boolean(apps.todoist?.connected),
            testId:'todoist',
            disconnectKeys:['todoist'],
            apiFoldLabel:'Mit Todoist API-Token verbinden',
            apiFields:[{key:'todoist',label:'Todoist API-Token',placeholder:'Todoist API-Token einfügen',type:'password',required:true}],
          }),
          makeCard({
            title:'Slack',
            badgeText:apps.slack?.connected?'Verbunden':apps.slack?.oauthReady?'OAuth bereit':'Sofort per Webhook',
            badgeKind:apps.slack?.connected?'on':apps.slack?.oauthReady?'oauth':'off',
            desc:'Benachrichtigt dein Team automatisch bei neuen Kommentaren und Änderungen im Manuskript.',
            oauthProvider:'slack',
            oauthReady:Boolean(apps.slack?.oauthReady),
            oauthLabel:'Mit Slack anmelden (OAuth)',
            callbackUrl:apps.slack?.callbackUrl||'',
            oauthSetup:{idKey:'slack_client_id',secretKey:'slack_client_secret',consoleUrl:'https://api.slack.com/apps',consoleLabel:'Slack OAuth App anlegen'},
            tokenLink:{url:'https://api.slack.com/apps',label:'Slack Incoming Webhook erstellen'},
            apiFoldOpen:!apps.slack?.connected&&!apps.slack?.oauthReady,
            connected:Boolean(apps.slack?.connected),
            testId:'slack',
            disconnectKeys:['slack'],
            apiFoldLabel:'Mit Slack Incoming-Webhook-URL verbinden',
            apiFields:[{key:'slack',label:'Slack Webhook-URL',placeholder:'https://hooks.slack.com/services/...',type:'url',required:true}],
          }),
          makeCard({
            title:'Zotero',
            badgeText:apps.zotero?.connected?`Verbunden (ID ${apps.zotero.userId})`:'Nicht verbunden',
            badgeKind:apps.zotero?.connected?'on':'off',
            desc:'Importiert Referenzen aus deiner Zotero-Bibliothek und überträgt Literaturtreffer per 1-Klick nach Zotero.',
            connected:Boolean(apps.zotero?.connected),
            testId:'zotero',
            disconnectKeys:['zotero_key','zotero_user'],
            apiFoldLabel:apps.zotero?.connected?'Zotero-Daten ändern':'Mit Zotero User-ID & API-Schlüssel verbinden',
            apiFields:[
              {key:'zotero_user',label:'Zotero User-ID',placeholder:'Numerische User-ID (z. B. 1234567)',type:'text',value:apps.zotero?.userId||'',required:true},
              {key:'zotero_key',label:'Zotero API-Schlüssel',placeholder:'Zotero Private Key',type:'password',required:true},
            ],
          })
        );
        const litFold=el('details',{class:'conn-more-fold'},
          el('summary',{text:'Optionale Literatur-Datenbank-Schlüssel (OpenAlex, Scopus)'}),
          el('div',{class:'conn-grid'},
            makeCard({
              title:'OpenAlex API-Schlüssel (optional)',
              badgeText:apps.openalex?.connected?'Gespeichert':'Standard (ohne Key)',
              badgeKind:apps.openalex?.connected?'on':'off',
              desc:'OpenAlex funktioniert bereits ohne Schlüssel; ein eigener Schlüssel erhöht das Tageskontingent.',
              connected:Boolean(apps.openalex?.connected),
              disconnectKeys:['openalex'],
              apiFoldLabel:'Schlüssel hinterlegen',
              apiFields:[{key:'openalex',label:'OpenAlex API-Schlüssel',placeholder:'Optionaler OpenAlex Key',type:'password',required:true}],
            }),
            makeCard({
              title:'Elsevier Scopus (optional)',
              badgeText:apps.scopus?.connected?'Verbunden':'Nicht verbunden',
              badgeKind:apps.scopus?.connected?'on':'off',
              desc:'Schaltet zusätzliche Scopus-Treffer in der Literatursuche frei.',
              connected:Boolean(apps.scopus?.connected),
              disconnectKeys:['scopus'],
              apiFoldLabel:'Scopus API-Schlüssel hinterlegen',
              apiFields:[{key:'scopus',label:'Scopus API-Schlüssel',placeholder:'Elsevier Scopus Key',type:'password',required:true}],
            })
          ));
        bodyWrap.replaceChildren(appsGrid,litFold);
      }else{
        const cloud=snapshot.cloud||{};
        // Google Drive live card using real client-side OAuth (/writing/gdrive.mjs)
        const gdriveCard=el('article',{class:'conn-card featured'});
        const gBadge=el('span',{class:'conn-badge '+(cloud.gdrive?.configured?'oauth':'off'),text:cloud.gdrive?.configured?'OAuth bereit':'Nicht konfiguriert'});
        const gMsg=el('p',{class:'conn-test-msg',hidden:true});
        const gActions=el('div',{class:'conn-actions'});
        gdriveCard.append(
          el('div',{class:'conn-card-head'},
            el('div',{class:'conn-card-title'},el('span',{text:'Google Drive'})),
            gBadge),
          el('p',{class:'conn-desc',text:'Direkte Anmeldung mit deinem Google-Konto (OAuth) – Manuskripte, PDFs und Abbildungen direkt aus Google Drive öffnen und speichern.'}),
          gActions,
          gMsg);
        const paintGdriveCard=async()=>{
          try{
            const gd=await import('/writing/gdrive.mjs');
            await gd.initGoogleDrive();
            const st=gd.getDriveAuthState();
            gActions.replaceChildren();
            if(st.signedIn){
              gBadge.className='conn-badge on';
              gBadge.textContent=`Verbunden (${st.user?.email||st.user?.name||'Google'})`;
              gActions.append(
                button('Dateien & Sync öffnen',()=>{dlg.close();dialogs.cloud('gdrive');},{class:'primary'}),
                button('Abmelden',async()=>{await gd.signOutGoogleDrive();await paintGdriveCard();hint('Google Drive abgemeldet.');},{class:'quiet'}));
            }else{
              gBadge.className='conn-badge '+(st.configured||cloud.gdrive?.configured?'oauth':'off');
              gBadge.textContent=st.configured||cloud.gdrive?.configured?'OAuth bereit':'Nicht konfiguriert';
              const gsiBtn=gd.createGoogleSignInButton(async()=>{
                try{
                  await gd.signInGoogleDrive();
                  await paintGdriveCard();
                  hint('Google Drive erfolgreich verbunden.');
                }catch(err){
                  gMsg.className='conn-test-msg err';
                  gMsg.textContent=err.message||'Google-Anmeldung fehlgeschlagen.';
                  gMsg.hidden=false;
                }
              });
              gActions.append(gsiBtn,button('Cloud-Sync öffnen',()=>{dlg.close();dialogs.cloud('gdrive');},{class:'quiet'}));
            }
          }catch(err){
            gActions.replaceChildren(button('Google Drive öffnen',()=>{dlg.close();dialogs.cloud('gdrive');},{class:'primary'}));
          }
        };
        paintGdriveCard();

        const cloudGrid=el('div',{class:'conn-grid'},
          gdriveCard,
          makeCard({
            title:'Microsoft OneDrive',
            badgeText:cloud.onedrive?.connected?'Verbunden':cloud.onedrive?.oauthReady?'OAuth bereit':'OAuth / Ordner',
            badgeKind:cloud.onedrive?.connected?'on':cloud.onedrive?.oauthReady?'oauth':'off',
            desc:'Verbinde dein Microsoft-Konto per OAuth oder synchronisiere direkt mit deinem lokalen OneDrive-Ordner.',
            oauthProvider:'onedrive',
            oauthReady:Boolean(cloud.onedrive?.oauthReady),
            oauthLabel:'Mit Microsoft OneDrive anmelden',
            callbackUrl:cloud.onedrive?.callbackUrl||'',
            oauthSetup:{
              summary:'OneDrive OAuth einrichten (Microsoft Azure App)',
              idKey:'onedrive_client_id',
              secretKey:'onedrive_client_secret',
              consoleUrl:'https://portal.azure.com/#view/Microsoft_AAD_RegisteredApps/ApplicationsListBlade',
              consoleLabel:'Microsoft Azure App-Registrierung öffnen',
            },
            extraActions:[button('OneDrive-Ordner verknüpfen',()=>{dlg.close();dialogs.cloud();},{class:'quiet'})],
            connected:Boolean(cloud.onedrive?.connected),
            testId:'onedrive',
            disconnectKeys:['onedrive'],
            apiFoldLabel:'Alternativ: Mit OneDrive Access-Token verbinden',
            apiFields:[{key:'onedrive',label:'OneDrive Access-Token',placeholder:'Microsoft Graph Access-Token',type:'password',required:true}],
          }),
          makeCard({
            title:'Dropbox',
            badgeText:cloud.dropbox?.connected?'Verbunden':cloud.dropbox?.oauthReady?'OAuth bereit':'OAuth / Ordner',
            badgeKind:cloud.dropbox?.connected?'on':cloud.dropbox?.oauthReady?'oauth':'off',
            desc:'Synchronisiere Manuskripte direkt über dein Dropbox-Konto (OAuth) oder deinen lokalen Dropbox-Ordner.',
            oauthProvider:'dropbox',
            oauthReady:Boolean(cloud.dropbox?.oauthReady),
            oauthLabel:'Mit Dropbox anmelden (OAuth)',
            callbackUrl:cloud.dropbox?.callbackUrl||'',
            oauthSetup:{
              summary:'Dropbox OAuth einrichten (App-Key & App-Secret)',
              idKey:'dropbox_client_id',
              secretKey:'dropbox_client_secret',
              idPlaceholder:'Dropbox App-Key (Client-ID)',
              secretPlaceholder:'Dropbox App-Secret',
              consoleUrl:'https://www.dropbox.com/developers/apps',
              consoleLabel:'Dropbox App Console öffnen',
            },
            extraActions:[button('Dropbox-Ordner verknüpfen',()=>{dlg.close();dialogs.cloud();},{class:'quiet'})],
            connected:Boolean(cloud.dropbox?.connected),
            testId:'dropbox',
            disconnectKeys:['dropbox'],
            apiFoldLabel:'Alternativ: Mit Dropbox Access-Token verbinden',
            apiFields:[{key:'dropbox',label:'Dropbox Access-Token',placeholder:'sl.u....',type:'password',required:true}],
          }),
          makeCard({
            title:'Nextcloud / ownCloud / Uni-Cloud (WebDAV)',
            badgeText:cloud.nextcloud?.connected?`Verbunden (${cloud.nextcloud.user||'WebDAV'})`:'Nicht verbunden',
            badgeKind:cloud.nextcloud?.connected?'on':'off',
            desc:'Ideal für Hochschul- und Instituts-Clouds (Sciebo, TU-Cloud, Nextcloud, ownCloud) direkt über WebDAV.',
            connected:Boolean(cloud.nextcloud?.connected),
            testId:'nextcloud',
            disconnectKeys:['nextcloud_url','nextcloud_user','nextcloud_password'],
            apiFoldOpen:!cloud.nextcloud?.connected,
            apiFoldLabel:cloud.nextcloud?.connected?'WebDAV-Zugang ändern':'Mit Nextcloud / WebDAV verbinden',
            apiFields:[
              {key:'nextcloud_url',label:'WebDAV-URL',placeholder:'https://cloud.uni.example/remote.php/dav/files/name/',type:'url',value:cloud.nextcloud?.url||'',required:true},
              {key:'nextcloud_user',label:'Benutzername',placeholder:'Benutzername oder E-Mail',type:'text',value:cloud.nextcloud?.user||'',required:true},
              {key:'nextcloud_password',label:'App-Passwort',placeholder:'Nextcloud App-Passwort',type:'password',required:true},
            ],
          }),
          makeCard({
            title:'iCloud Drive / Lokaler Cloud-Ordner',
            badgeText:cloud.folder?.connected?'Verbunden':'Einrichtbar',
            badgeKind:cloud.folder?.connected?'on':'off',
            desc:cloud.folder?.connected
              ?`Aktiv synchronisiert mit: ${cloud.folder.path}`
              :'Verknüpft den Editor direkt mit iCloud Drive, Proton Drive, Box oder einem beliebigen synchronisierten Desktop-Ordner.',
            extraActions:[button(cloud.folder?.connected?'Ordner-Sync verwalten':'Cloud-Ordner einrichten',()=>{dlg.close();dialogs.cloud();},{class:cloud.folder?.connected?'':'primary'})],
          })
        );
        bodyWrap.replaceChildren(cloudGrid);
      }
    };

    connHubState.rerender=async()=>{await loadSnapshot();renderBody();};
    dlg.append(
      el('div',{class:'conn-header'},
        el('div',{},
          el('h2',{text:'Verbindungen'}),
          el('p',{text:'Einmal zentral verbinden – alle KI-Modelle, Apps und Cloud-Speicher stehen sofort im gesamten Editor bereit.'})),
        button('Schließen',()=>dlg.close(),{class:'quiet'})),
      tabsBar,
      bodyWrap,
      el('div',{class:'actions'},button('Fertig',()=>dlg.close(),{class:'primary'})));
    document.body.append(dlg);
    dlg.addEventListener('close',()=>{
      connHubState.openDialog=null;connHubState.rerender=null;dlg.remove();
      refreshModelsEverywhere();
      document.dispatchEvent(new CustomEvent('manuscript-connections-changed'));
    });
    connHubState.openDialog=dlg;
    dlg.showModal();
    bodyWrap.replaceChildren(el('p',{class:'muted',text:'Lade Verbindungsstatus …'}));
    await loadSnapshot();
    paintTabs();
  }

  setTimeout(()=>{refreshModelsEverywhere();},1000);

  dialogs.ready();
  window.manuscriptShell={...api,dialogs,side,find,openTab,toggleReadingMode,openWebResearch,openAiDetector,openConnectionsHub,openOrInsertFloatList,openOrInsertBibliography,setZoom,setPdfZoom,refreshModelsEverywhere};   // handle for tests and for the browser console
  document.dispatchEvent(new CustomEvent('shell-ready'));
  return api;
}
