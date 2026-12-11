// Shell of the manuscript editor.
// It does not add a second set of tools: it takes the controls that the page
// already created (they keep their ids and their handlers) and arranges them in
// Word-like tabs, a side panel on the right and a status bar at the bottom.
import {escapeText} from './shared.mjs';
import * as tex from './latexsource.mjs';
import {installDialogs} from './shell_dialogs.mjs';
import {buildLocalStyleVariants,normalizeStyleComparable} from './style_rules.mjs';
import {initWorkspaceSuite} from './workspace.mjs';
import {initI18n,openLanguagePicker} from './i18n.mjs';
import {initFirebaseTeamSync} from './firebase_sync.mjs';
import {initReviewMode} from './review_mode.mjs';
import {installEditorialSuite} from './editorial_suite.mjs';
import {installReviewData} from './review_data.mjs';
import {installGraphics} from './graphics.mjs';
import {installPlanning,projectStore} from './planning.mjs';
import {createReadingList} from './reading_list.mjs';
import {shouldPromptProjectPurpose} from './workspace_presets.mjs';
import {createPwaInstallController} from './platform_bridge.mjs';
import {installOfflineAndSyncController} from './offline.mjs';
import {installMobileTouchShell} from './mobile.mjs';
import {mountBibliometricsStudio} from './bibliometrics_studio.mjs';
import {installLibraryManager} from './library.mjs';
import {installFiguresManager} from './figures_manager.mjs';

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
  if(!response.ok){
    const err=new Error(data.message||'Die Aktion ist nicht gelungen.');
    err.data=data;
    err.status=response.status;
    throw err;
  }
  return data;
}
export async function get(path){
  const response=await fetch(path,{cache:'no-store'});
  const data=await response.json().catch(()=>({}));
  if(!response.ok){
    const err=new Error(data.message||'Die Abfrage ist nicht gelungen.');
    err.data=data;
    err.status=response.status;
    throw err;
  }
  return data;
}

export function installShell(ctx){
  const {editor,shared,hint}=ctx;
  const cssVer=window.__ASSET_V__||Date.now();
  document.head.append(el('link',{rel:'stylesheet',href:'/writing/shell.css?v='+encodeURIComponent(String(cssVer))}));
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

  // ------------------------------------------------------------ header (calm reductive chrome)
  const header=$('body > header');
  const titleRow=el('div',{id:'title-row'}),tabRow=el('div',{id:'tab-row',role:'tablist','aria-label':'Werkzeuge'}),ribbon=el('div',{id:'ribbon',role:'toolbar'});
  const saveChip=el('span',{id:'save-chip',role:'status'});
  const railRestoreBtn=button('☰ Leiste & Design',()=>{window.manuscriptOpenAppearance?.();},{id:'rail-restore-btn',class:'rail-restore-btn',title:'Seitenleiste & Design-Einstellungen öffnen',hidden:true});
  // Language button stays mounted with #top-lang-btn so i18n.mjs syncs it automatically; placed inside left sidebar Settings
  const topLangBtn=button('Deutsch',()=>openLanguagePicker(topLangBtn),{id:'top-lang-btn',class:'ws-rail-item rail-lang-btn',title:'Oberflächensprache wählen','aria-label':'Sprache wählen'});
  window.manuscriptTopLangBtn=topLangBtn;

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
  const undoButton=el('button',{type:'button',id:'header-undo-btn',class:'chrome-icon-btn',title:'Rückgängig (Strg+Z)','aria-label':'Rückgängig',onclick:()=>shared.undo()});
  undoButton.innerHTML='<svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4.5 6.5H10a3.5 3.5 0 1 1 0 7H7"/><path d="M6.8 4L4.2 6.5 6.8 9"/></svg>';
  const redoButton=el('button',{type:'button',id:'header-redo-btn',class:'chrome-icon-btn',title:'Wiederholen (Strg+Y)','aria-label':'Wiederholen',onclick:()=>shared.redo()});
  redoButton.innerHTML='<svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11.5 6.5H6a3.5 3.5 0 1 0 0 7h3"/><path d="M9.2 4l2.6 2.5-2.6 2.5"/></svg>';
  const headerFindBtn=el('button',{type:'button',id:'find-open',class:'chrome-icon-btn','data-i18n-title':'btn_find_replace',title:'Suchen & Ersetzen (Strg+F / Strg+H)','aria-label':'Suchen und Ersetzen',onclick:()=>find.open('find')});
  headerFindBtn.innerHTML='<svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="7.2" cy="7.2" r="4.5"/><path d="M10.8 10.8L14 14"/></svg>';

  const leftRailToggleBtn=el('button',{type:'button',id:'left-rail-toggle',class:'chrome-icon-btn',title:'Linke Seitenleiste ein-/ausblenden','aria-label':'Linke Seitenleiste ein- oder ausblenden','aria-expanded':'true'});
  leftRailToggleBtn.innerHTML='<svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2" y="2.5" width="12" height="11" rx="1.8"/><path d="M6 2.5v11"/></svg>';

  const zoomValue=el('span',{class:'zoom-value',text:'100 %'});
  const statusZoomValue=el('span',{class:'status-zoom-val',text:'100 %'});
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
    const pct=Math.round(zoom*100)+' %';
    zoomValue.textContent=pct;
    statusZoomValue.textContent=pct;
    setPdfZoom(zoom);
  };
  setZoom(zoom);
  const main=$('body > main');
  let activePaneMode='both';
  const statusPaneBtns=[];
  const paneButtons=[];
  const setPaneMode=mode=>{
    activePaneMode=mode;
    main.classList.toggle('only-editor',mode==='text');
    main.classList.toggle('only-preview',mode==='pdf');
    const idx=['text','both','pdf'].indexOf(mode);
    paneButtons.forEach((node,i)=>node.setAttribute('aria-pressed',String(i===idx)));
    statusPaneBtns.forEach((node,i)=>node.setAttribute('aria-pressed',String(i===idx)));
  };
  const paneButton=(text,mode,title)=>button(text,()=>setPaneMode(mode),{title});
  paneButtons.push(
    paneButton('Nur Text','text','PDF ausblenden'),
    paneButton('Text & PDF','both','Text links, PDF rechts'),
    paneButton('Nur PDF','pdf','Text ausblenden')
  );
  for(const [lbl,mode,ttl] of [['Text','text','Nur Text anzeigen'],['Split','both','Text und PDF nebeneinander'],['PDF','pdf','Nur PDF anzeigen']]){
    const b=el('button',{type:'button',class:'status-pane-btn',text:lbl,title:ttl,'aria-pressed':String(mode==='both'),onclick:()=>setPaneMode(mode)});
    statusPaneBtns.push(b);
  }
  paneButtons[1].setAttribute('aria-pressed','true');
  const dialogs=installDialogs(api);
  const citeLabel=$('#cite-style')?.closest('label');
  const trackButton=take('#track-toggle','Änderungen verfolgen','Ab jetzt jede Änderung festhalten');
  let activeRibbonMenu=null;
  let onRibbonMenuClosed=null;
  const closeRibbonMenu=()=>{
    if(!activeRibbonMenu)return;
    activeRibbonMenu.menu.remove();
    activeRibbonMenu.trigger.setAttribute('aria-expanded','false');
    activeRibbonMenu=null;
    onRibbonMenuClosed?.();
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
      const resolvedEntries=typeof entries==='function'?entries():entries;
      const menu=el('div',{class:'ribbon-dd-menu'+(opts.swatchGrid?' swatch-menu':'')+(opts.menuClass?' '+opts.menuClass:''),role:'menu'});
      for(const item of resolvedEntries){
        if(!item)continue;
        if(item.sep){menu.append(el('hr',{class:'word-menu-sep'}));continue;}
        if(item.heading){menu.append(el('div',{class:'dd-menu-heading',text:item.heading}));continue;}
        const disabled=Boolean(item.disabled||(item.wordOnly&&!wordMode()));
        const btn=el('button',{type:'button',role:'menuitem',disabled});
        if(item.swatch){
          const sw=el('span',{class:'word-swatch',style:`background:${item.swatch==='none'?'transparent':item.swatch}`});
          if(item.swatch==='none')sw.classList.add('swatch-none');
          const row=el('span',{class:'dd-item-row'},sw,el('span',{text:item.label}));
          btn.append(row);
        }else if(item.shortcut){
          btn.append(el('span',{class:'dd-item-line'},el('span',{text:item.label}),el('kbd',{class:'dd-kbd',text:item.shortcut})));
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
    const top=topItems.filter(Boolean),bottom=botItems.filter(Boolean),extra=[];
    if(name==='Schrift'||name==='Absatz')extra.push(...top.splice(3),...bottom.splice(3));
    const box=el('div',{class:'word-2row '+extraClass},el('div',{class:'word-row-top'},...top),el('div',{class:'word-row-bot'},...bottom));
    if(extra.length){
      const pop=el('div',{class:'ribbon-format-more',popover:'auto','aria-label':name+' – weitere Werkzeuge'},...extra);
      const toggle=button('Weitere …',()=>{if(pop.matches(':popover-open'))pop.hidePopover();else{
        const r=toggle.getBoundingClientRect();pop.style.left=Math.max(6,Math.min(innerWidth-290,r.left))+'px';pop.style.top=Math.min(innerHeight-140,r.bottom+5)+'px';pop.showPopover();
      }},{class:'word-compact-btn','aria-label':'Weitere Werkzeuge für '+name,'aria-expanded':'false'});
      pop.addEventListener('toggle',()=>toggle.setAttribute('aria-expanded',String(pop.matches(':popover-open'))));
      box.lastChild.append(toggle,pop);
    }
    return el('div',{class:'group'},box,el('div',{class:'name',text:name}));
  };

  // Keep legacy command-bar buttons mounted in a hidden bridge so existing programmatic clicks stay 100% functional
  const hiddenListBridge=el('span',{hidden:true},take('#word-list-kind'),take('[data-word-list]'));
  const fileActionBridge=el('div',{id:'file-action-bridge',hidden:true},
    take('[data-file="open"]'),take('[data-file="new"]'),take('#save-source'),take('[data-file="save-as"]'),take('[data-file="close"]'),
    take('[data-file="word-open"]'),take('[data-file="word-new"]'),take('#open-native'),
    take('#github-connect'),take('#open-github'),take('#drafts'),take('#reload'),
    take('[data-word-insert="contents"]'),take('#abbr-open'),take('#note-selection'));
  document.body.append(fileActionBridge);

  // Clean "Datei ▾" dropdown menu in the top-left header (includes SI, Abgabe & Export Hub, and Download)
  const fileMenuBtn=ribbonDropdown('Datei',[
    {heading:'Dokument'},
    {label:'Neues Projekt (Assistent)',sub:'Zweck, Name & optional Datei hochladen',action:()=>dialogs.openOrCreateProject('new')},
    {label:'Öffnen / Hochladen (.tex, .docx, .pdf)',action:()=>dialogs.openOrCreateProject('open')},
    {label:'Speichern',shortcut:'Strg+S',action:()=>$('#save-source')?.click()},
    {label:'Speichern unter …',action:()=>$('[data-file="save-as"]')?.click()},
    {label:'Projektprofil & Meilensteine',action:()=>planning.openProfile()},
    {label:'Schließen',action:()=>$('[data-file="close"]')?.click()},
    {sep:true},
    {heading:'Anhang, Abgabe & Export'},
    {label:'Supplementary Information (SI)',sub:'Eigener SI-Arbeitsbereich mit S1-Nummerierung & Konsistenzcheck',action:()=>window.manuscriptSetSiMode?.(true)},
    {label:'Abgabe & Export …',sub:'Export, Journal-Richtlinien, KI-Erklärung, Abgabepaket & Cloud',action:()=>window.manuscriptEditorial?.openDeliveryExportHub?.('export')},
    {label:'Direkt exportieren (PDF, LaTeX, Word, ZIP)',action:()=>dialogs.exportFiles()},
    {label:'Als Word (.docx) laden',action:()=>$('#open-native')?.click()},
    {sep:true},
    {heading:'Apps & Cloud'},
    {label:'Download (Desktop & Mobile)',sub:'Installationspaket für macOS, Windows, Linux, iOS & Android',action:()=>window.manuscriptOpenDownloadDialog?.()},
    {label:'Cloud & OAuth-Verbindungen',sub:'Google Drive, OneDrive, Dropbox, GitHub, Notion, Zotero …',action:()=>openConnectionsHub('cloud')},
    {label:'Obsidian Markdown exportieren',action:()=>window.manuscriptExportObsidian?.()},
    {sep:true},
    {heading:'Verlauf'},
    {label:'Snapshots (Zeitreise)',sub:'Stände vergleichen & wiederherstellen',action:()=>window.manuscriptWorkspace?.openSnapshotsModal?.()},
    {label:'Lokale Entwürfe',action:()=>$('#drafts')?.click()},
    {label:'Neu laden',action:()=>$('#reload')?.click()},
  ],{
    id:'file-menu-btn',
    class:'file-menu-trigger',
    menuClass:'file-dropdown-menu',
    html:'<span>Datei</span><svg width="11" height="11" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 4.5l3 3 3-3"/></svg>',
    title:'Datei, SI, Abgabe & Export, Download, Cloud & Verlauf',
    ariaLabel:'Dateimenü öffnen',
  });

  // Pinnable top header bar (pinned by default; 1-click unpins to auto-hide with smooth top-edge hover reveal)
  const HEADER_PIN_KEY='shell-header-pinned';
  let headerPinned=localStorage.getItem(HEADER_PIN_KEY)!=='0';
  const headerPinBtn=el('button',{
    type:'button',
    id:'header-pin-btn',
    class:'ribbon-pin-btn header-pin-btn',
    'aria-pressed':String(headerPinned),
    title:headerPinned?'Kopfleiste lösen (automatisch ausblenden)':'Kopfleiste dauerhaft anheften',
    'aria-label':'Kopfleiste anheften oder automatisch ausblenden',
  });
  headerPinBtn.innerHTML='<svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5.5 2.5h5l-.8 4.2 2.3 2.1v1.2H4V8.8l2.3-2.1-.8-4.2zM8 10v4"/></svg>';

  // Compose calm single-line top chrome with clear spacing between history, find, LaTeX|Word mode switch, and header pin
  titleRow.append(
    leftRailToggleBtn,
    railRestoreBtn,
    fileMenuBtn,
    $('.document'),
    saveChip,
    el('span',{class:'chrome-history-group','aria-label':'Rückgängig und Wiederholen'},undoButton,redoButton),
    el('span',{class:'chrome-find-group','aria-label':'Suchen'},headerFindBtn),
    $('.editor-mode'),
    headerPinBtn
  );

  // Dictation button with clean inline microphone SVG (no emoji), placed logically in Einfügen -> Text & Sprache
  const dictationBtn=wordIconBtn(
    '<rect x="6" y="2" width="4" height="7" rx="2"/><path d="M3.5 7.5a4.5 4.5 0 0 0 9 0M8 12v2.5M6 14.5h4"/>',
    'Sofort-Sprachdiktat direkt am Cursor (Browser Web Speech API)',
    ()=>window.manuscriptWorkspace?.toggleDictation?.(document.getElementById('dictation-btn')),
    {id:'dictation-btn',pressed:false,label:'Diktat',class:'word-clip-btn'});
  dictationBtn.setAttribute('data-i18n','btn_dictation');

  // Inline Word-style Formatvorlagen gallery (permanently visible under "Schreiben")
  const blockStyleSelect=take('#word-block-style');
  const styleManagerBtn=take('#word-paragraph-styles','Verwalten');
  if(blockStyleSelect)blockStyleSelect.hidden=true;
  const STYLE_PRESETS=[
    {id:'prose',label:'Fließtext',sample:'Aa',cls:'ws-sg-prose'},
    {id:'section',label:'Überschrift 1',sample:'H1',cls:'ws-sg-h1'},
    {id:'subsection',label:'Überschrift 2',sample:'H2',cls:'ws-sg-h2'},
    {id:'subsubsection',label:'Überschrift 3',sample:'H3',cls:'ws-sg-h3'},
    {id:'quote',label:'Zitat',sample:'„“',cls:'ws-sg-quote'},
    {id:'paragraph',label:'Untertitel',sample:'Aa',cls:'ws-sg-sub'},
  ];
  const styleGalleryBtns=new Map();
  const applyInlineStylePreset=(styleId)=>{
    if(styleId==='quote'){
      if(wordMode()&&shared.setParagraphIndent){shared.setParagraphIndent(1);}
      else if(editor){
        const s=editor.selectionStart??0,e=editor.selectionEnd??s;
        const sel=editor.value.slice(s,e)||'Zitattext';
        const wrapped=`\\begin{quote}\n${sel}\n\\end{quote}`;
        setSource(editor.value.slice(0,s)+wrapped+editor.value.slice(e),s+wrapped.length);
      }
      updateActiveStyleHighlight('quote');
      return;
    }
    if(blockStyleSelect){
      blockStyleSelect.value=styleId;
      blockStyleSelect.dispatchEvent(new Event('change',{bubbles:true}));
    }else if(editor&&styleId!=='prose'){
      const s=editor.selectionStart??0,e=editor.selectionEnd??s;
      const sel=editor.value.slice(s,e)||'Überschrift';
      const cmd=`\\${styleId}{${sel}}`;
      setSource(editor.value.slice(0,s)+cmd+editor.value.slice(e),s+cmd.length);
    }
    updateActiveStyleHighlight(styleId);
  };
  const updateActiveStyleHighlight=(activeId)=>{
    const key=String(activeId||'prose').toLowerCase();
    for(const [id,btn] of styleGalleryBtns.entries()){
      const isAct=id===key;
      btn.classList.toggle('is-active',isAct);
      btn.setAttribute('aria-pressed',String(isAct));
    }
  };
  const detectCurrentStyleFromCursor=()=>{
    if(blockStyleSelect&&blockStyleSelect.value){
      updateActiveStyleHighlight(blockStyleSelect.value);
      return;
    }
    const pos=editor?.selectionStart??0;
    const src=editor?.value||'';
    const lineStart=src.lastIndexOf('\n',Math.max(0,pos-1))+1;
    const lineEnd=src.indexOf('\n',pos);
    const line=src.slice(lineStart,lineEnd<0?src.length:lineEnd).trim();
    if(/^\\(?:chapter|section)\*?\{/.test(line))updateActiveStyleHighlight('section');
    else if(/^\\subsection\*?\{/.test(line))updateActiveStyleHighlight('subsection');
    else if(/^\\subsubsection\*?\{/.test(line))updateActiveStyleHighlight('subsubsection');
    else if(/^\\paragraph\*?\{/.test(line))updateActiveStyleHighlight('paragraph');
    else if(/\\begin\{quote\}/.test(src.slice(Math.max(0,pos-160),pos+10)))updateActiveStyleHighlight('quote');
    else updateActiveStyleHighlight('prose');
  };
  const styleGalleryStrip=el('div',{class:'ws-style-gallery',role:'group','aria-label':'Formatvorlagen'},
    ...STYLE_PRESETS.map(p=>{
      const b=el('button',{
        type:'button',
        class:'ws-style-tile '+p.cls,
        'aria-pressed':'false',
        title:`Formatvorlage „${p.label}“ anwenden`,
      },el('span',{class:'ws-sg-sample',text:p.sample}),el('span',{class:'ws-sg-name',text:p.label}));
      b.addEventListener('click',()=>applyInlineStylePreset(p.id));
      styleGalleryBtns.set(p.id,b);
      return b;
    }),
    blockStyleSelect,
    styleManagerBtn
  );
  if(blockStyleSelect){
    new MutationObserver(()=>updateActiveStyleHighlight(blockStyleSelect.value)).observe(blockStyleSelect,{attributes:true,childList:true});
    blockStyleSelect.addEventListener('change',()=>updateActiveStyleHighlight(blockStyleSelect.value));
  }
  editor?.addEventListener('click',detectCurrentStyleFromCursor);
  editor?.addEventListener('keyup',detectCurrentStyleFromCursor);
  document.addEventListener('selectionchange',()=>{
    if(wordMode()){
      const selNode=document.getSelection()?.anchorNode;
      const blk=selNode?.nodeType===1?selNode.closest?.('[data-kind]'):selNode?.parentElement?.closest?.('[data-kind]');
      const kind=blk?.dataset?.kind;
      if(kind)updateActiveStyleHighlight(kind==='title'?'section':kind);
      else if(blockStyleSelect?.value)updateActiveStyleHighlight(blockStyleSelect.value);
    }
  });
  updateActiveStyleHighlight('prose');

  // 7 clean, logical ribbon tabs (no Planen, no Einreichen; SI & Abgabe/Export live in Datei)
  const tabs={
    Schreiben:[
      twoRowGroup('Ablage',[
        wordIconBtn('<rect x="4" y="3" width="8" height="11" rx="1"/><path d="M6 3V2h4v1M6.5 7.5h3M6.5 10h3"/>','Einfügen (Strg+V)',doClipboardPaste,{id:'word-paste-btn',label:'Einfügen',class:'word-clip-btn'}),
        wordIconBtn('<circle cx="4.5" cy="11.5" r="2"/><circle cx="11.5" cy="11.5" r="2"/><path d="M5.8 9.8L11 3M10.2 9.8L5 3"/>','Ausschneiden (Strg+X)',()=>doClipboardCopy(true),{id:'word-cut-btn',ariaLabel:'Ausschneiden'}),
        wordIconBtn('<rect x="5" y="5" width="8" height="9" rx="1"/><path d="M3 11V3h8"/>','Kopieren (Strg+C)',()=>doClipboardCopy(false),{id:'word-copy-btn',ariaLabel:'Kopieren'}),
      ],[
        wordOnly(painterBtn),
        button('Ausfüllhilfe',()=>openWordAutofill(true),{id:'autofill-btn',class:'word-compact-btn',title:'Ausfüllhilfe / Autovervollständigung öffnen (Strg+Leertaste)'}),
      ],'word-clip-2row'),
      twoRowGroup('Schrift',[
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
      group('Formatvorlagen',styleGalleryStrip),
      group('Text & Sprache',
        button('Text generieren (KI)',()=>openDraftGenerator(),{id:'insert-ai-draft',title:'Neuen Textabschnitt nach Vorgaben, Wortanzahl und Argumentationskette generieren'}),
        dictationBtn,
        take('#translate-tools')),
    ],
    'Einfügen':[
      group('Elemente',
        ribbonDropdown('Tabelle ▾',[
          {label:'Tabelle einfügen',sub:'Neue Tabelle mit Spalten und Zeilen',wordOnly:true,action:()=>$('[data-word-insert="table"]')?.click()},
          {label:'Tabelle zeichnen',sub:'Interaktives Tabellenraster anlegen',wordOnly:true,action:()=>$('#word-draw-table')?.click()},
          {label:'Tabelle aus Text (KI)',sub:'Markierten Text per KI in Tabelle mit interaktiver Vorschau umwandeln',action:()=>$('#open-table')?.click()},
        ],{id:'insert-table-dd',title:'Tabellen-Werkzeuge öffnen'}),
        ribbonDropdown('Bild & Formel ▾',[
          {label:'Bild hochladen',sub:'PNG oder JPEG vom Computer oder Projektordner',wordOnly:true,action:()=>$('[data-word-insert="image"]')?.click()},
          {label:'Formel-Studio (Palette & KI)',sub:'Vollständige Word-Formelpalette + notationskonsistenter KI-Assistent',action:()=>$('#word-formula')?.click()},
        ],{id:'insert-media-dd',title:'Bilder und Formeln einfügen'}),
        wordOnly(take('[data-word-insert="footnote"]','Fußnote'))),
      group('Verweise & Nummern',
        button('Querverweis',()=>dialogs.crossReference(),{title:'Verweis auf Abbildung, Tabelle, Formel oder Abschnitt einfügen'}),
        wordOnly(take('#eq-numbers','Formelnummern')),
        ribbonDropdown('Link & Marke ▾',[
          {label:'Hyperlink einfügen',sub:'Externe URL (\\href)',action:openInsertLinkDialog},
          {label:'Textmarke setzen',sub:'Sprungmarke (\\label)',action:openInsertBookmarkDialog},
        ],{id:'insert-link-dd',title:'Hyperlink oder Textmarke einfügen'})),
      group('Abbildungen',
        button('Projekt-Bilderordner',()=>figuresManager.openFiguresFolder(),{id:'ribbon-figures-folder',title:'Alle Abbildungen dieses Projekts verwalten, einfügen, umbenennen oder im Studio bearbeiten'}),
        button('Bibliometrie- & Grafik-Studio',async()=>{
          try{const s=await get('/api/library');libraryManager.openStandaloneStudio(s.items||[]);}
          catch{libraryManager.openStandaloneStudio([]);}
        },{id:'ribbon-bib-studio',title:'12 Publikations-Grafiken & Multi-Panel-Komposition per Drag & Drop'}),
        button('Graphical Abstract Studio',()=>openGraphic(),{title:'KI-Generator (inkl. Manuskript-Grafiken) + Übergabe an BioRender, Inkscape & PowerPoint'})),
      group('Verzeichnisse',
        ribbonDropdown('Verzeichnis ▾',[
          {label:'Inhaltsverzeichnis',sub:'Abschnitte automatisch auflisten',wordOnly:true,action:()=>$('[data-word-insert="contents"]')?.click()},
          {label:'Abbildungsverzeichnis',sub:'\\listoffigures einfügen oder verwalten',action:()=>openOrInsertFloatList('lof')},
          {label:'Tabellenverzeichnis',sub:'\\listoftables einfügen oder verwalten',action:()=>openOrInsertFloatList('lot')},
          {label:'Abkürzungsverzeichnis',sub:'Glossar & Akronyme verwalten',action:()=>$('#abbr-open')?.click()},
          {label:'Literaturverzeichnis',sub:'Bibliografie einfügen oder aktualisieren',action:()=>openOrInsertBibliography()},
        ],{id:'insert-lists-dd',title:'Inhalts-, Abbildungs-, Tabellen-, Abkürzungs- und Literaturverzeichnis'})),
      group('Dokument',
        ribbonDropdown('Bausteine ▾',[
          {label:'Titelblatt',sub:'Titel, Autoren, Affiliations & Journal bearbeiten',action:()=>$('#front-open')?.click()},
          {label:'Danksagung',sub:'Acknowledgements-Abschnitt einfügen',wordOnly:true,action:()=>$('#word-ack')?.click()},
          {label:'KI-Erklärung (AI Declaration)',sub:'Offizielle Verlags- oder Hochschul-KI-Erklärung einfügen',action:()=>window.manuscriptEditorial?.openAiDeclarationModal?.()},
          {label:'Seitenumbruch',sub:'Neuen Seitenumbruch (\\newpage) einfügen',action:()=>insertPageBreak()},
        ],{id:'insert-doc-dd',title:'Titelblatt, Danksagung, KI-Erklärung & Seitenumbruch'}),
        ribbonDropdown('Kopf- & Fußzeile ▾',[
          {heading:'Kopfzeile'},
          {label:'Kopfzeile bearbeiten …',action:()=>openHeaderFooterDialog('header')},
          {label:'Standard (Dokumenttitel)',action:()=>shared.setHeaderFooter?.({header:'\\leftmark'})},
          {label:'Kopfzeile entfernen',action:()=>shared.setHeaderFooter?.({header:''})},
          {sep:true},
          {heading:'Fußzeile'},
          {label:'Fußzeile bearbeiten …',action:()=>openHeaderFooterDialog('footer')},
          {label:'Standard (Manuskript)',action:()=>shared.setHeaderFooter?.({footer:'Manuskript'})},
          {label:'Fußzeile entfernen',action:()=>shared.setHeaderFooter?.({footer:''})},
          {sep:true},
          {heading:'Seitenzahl'},
          {label:'Seitenanfang · Rechts',action:()=>shared.setHeaderFooter?.({pageNum:'top-right'})},
          {label:'Seitenanfang · Zentriert',action:()=>shared.setHeaderFooter?.({pageNum:'top-center'})},
          {label:'Seitenende · Zentriert',action:()=>shared.setHeaderFooter?.({pageNum:'bottom-center'})},
          {label:'Seitenende · Rechts',action:()=>shared.setHeaderFooter?.({pageNum:'bottom-right'})},
          {label:'Seitenzahlen entfernen',action:()=>shared.setHeaderFooter?.({pageNum:'none'})},
        ],{id:'insert-hf-dd',title:'Kopfzeile, Fußzeile und Seitenzahlen'}),
        ribbonDropdown('Kommentar ▾',[
          {label:'Neuer Kommentar zur Markierung',action:()=>$('#note-selection')?.click()},
          {label:'Alle Kommentare öffnen',action:()=>side.show('notes')},
        ],{id:'insert-comment-dd',title:'Kommentare einfügen oder anzeigen'})),
    ],
    'Recherchieren & Zitieren':[
      group('Zitieren',take('#open-zotero','Zitat'),citeLabel,take('#open-references','Zitierte Quellen'),take('#refresh-bibliography','Literaturverzeichnis aktualisieren')),
      group('Recherche',
        button('Meine Bibliothek',()=>libraryManager.openLibrary(),{id:'ribbon-my-library',title:'Integrierte Literaturverwaltung mit Ordnern, PDFs, Notizen, KI-PDF-Analyse, Review-Synthese & Massenexport'}),
        button('Leseliste',()=>readingList.open(),{id:'ribbon-reading-list'}),
        button('Literatur suchen',()=>openLiterature(),{title:'Erweiterte Literatursuche mit Massenabruf (bis 10.000), Bibliometrie-Studio, Evidenz & PRISMA'}),
        button('Quelle suchen',()=>searchSources(),{title:'Markierten Satz auf passende Fachquellen prüfen'}),
        button('Literaturreview',()=>reviewData.openReview(),{title:'Screening, Evidenztabelle, PRISMA und Bibliometrie'}),
        button('Web-Recherche',()=>openWebResearch(),{id:'web-research-btn',title:'Internet-Recherche (DuckDuckGo, Wikipedia u. a.)'})),
    ],
    Layout:[
      group('Vorlage & Seite',
        take('#word-page-layout'),
        el('select',{
          id:'mdpi-journal-select',
          'aria-label':'MDPI-Journal',
          title:'MDPI-Journal-Option für Definitions/mdpi.cls wählen',
          hidden:true,
          onchange:ev=>{
            const j=String(ev.target?.value||'').trim();
            window.manuscriptMdpiJournal=j;
            if((activeTemplateId||$('#word-page-layout')?.value||'')==='mdpi'){
              compileAndShowRealPdf({template:'mdpi',journalOption:j});
            }
          },
        },...[
          ['journal','MDPI: Journal (Standard)'],
          ['energies','MDPI: Energies'],
          ['sustainability','MDPI: Sustainability'],
          ['applsci','MDPI: Applied Sciences'],
          ['smartcities','MDPI: Smart Cities'],
          ['cleanstechnol','MDPI: Clean Technologies'],
          ['buildings','MDPI: Buildings'],
          ['climate','MDPI: Climate'],
          ['environments','MDPI: Environments'],
          ['sensors','MDPI: Sensors'],
          ['electronics','MDPI: Electronics'],
          ['materials','MDPI: Materials'],
          ['processes','MDPI: Processes'],
          ['algorithms','MDPI: Algorithms'],
        ].map(([val,txt])=>el('option',{value:val,text:txt}))),
        button('Verlagsvorlagen',()=>dialogs.applyTemplate(),{title:'Alle 42 offiziellen Verlagsvorlagen durchsuchen und automatisch anwenden'}),
        ribbonDropdown('Eigene Vorlagen ▾',[
          {label:'Vorlage importieren',sub:'LaTeX, Word oder PDF',action:()=>dialogs.importTemplate()},
          {label:'Word- und PDF-Vorlagen öffnen',action:()=>dialogs.savedLayouts()},
        ],{id:'custom-layouts-dd',title:'Eigene Vorlagen importieren und verwenden'}),
        button('Zurücksetzen',()=>dialogs.resetTemplate(),{id:'template-reset',title:'Stand vor der Umstellung wiederherstellen',hidden:true})),
    ],
    Ansicht:[
      group('Darstellung',
        ...paneButtons,
        take('#word-outline-toggle','Gliederung','Navigation und Abschnittsgliederung ein- oder ausblenden'),
        button('Fokus-Ansicht',()=>toggleReadingMode(),{id:'reading-mode-btn',title:'Dunkle Fokus-Ansicht mit hellem Papierblatt (Alt+Umschalt+L)'})),
      group('PDF',
        take('#update','PDF aktualisieren'),
        button('Build-Protokoll',()=>dialogs.buildLog(),{title:'Ausgabe des letzten LaTeX-Laufs'}),
        take('#jump')),
    ],
    Prüfen:[
      group('Sprache & Stil',
        take('#spelling','Schreibprüfung'),
        take('#word-thesaurus','Thesaurus','Wort markieren, dann Synonyme zeigen'),
        take('#wording','Stelle prüfen','Markierte Aussage gegen Quellen und KI auf Korrektheit prüfen'),
        take('#open-style','Stil überarbeiten','Markierte Stelle in mehreren klaren akademischen Varianten umformulieren')),
      group('Manuskript & Herkunft',
        button('Manuskript-Prüfung',()=>window.manuscriptOpenDockedReview?.('manuscript'),{id:'ribbon-qa-btn',title:'Vereinheitlichte Manuskript-Prüfung in der rechten Seitenleiste (Qualität, Konsistenz, Argumentation & Formalia für alle Dokumentarten)'}),
        button('Ideen & Notizen',()=>window.manuscriptOpenDockedReview?.('ideas'),{id:'ribbon-ideas-btn',title:'Ideen-Panel im Prüf-Bereich der rechten Seitenleiste öffnen'}),
        button('KI-Herkunftsprüfung',()=>openAiDetector(),{id:'ai-detect-btn',title:'KI-Herkunftsprüfung für Argumentationsstruktur und Sprachstil'}),
        button('Plagiatscheck',()=>window.manuscriptWorkspace?.openPlagiarismModal?.(),{id:'plagiarism-check-btn',title:'Plagiats- & Ähnlichkeitsprüfung'})),
    ],
    'Überarbeiten':[
      group('Peer-Review Studio',
        button('Peer-Review öffnen',()=>window.manuscriptSetReviewMode?.(true),{id:'ribbon-review-studio-btn',title:'Geführtes 3-Schritte-Peer-Review-Studio mit Rückkehr-Button zum Manuskript'})),
      group('Änderungen & Rückmeldungen',
        trackButton,
        button('Änderungen ansehen',()=>side.show('changes')),
        button('Kommentare',()=>side.show('notes')),
        button('Aufgaben',()=>side.show('tasks'))),
    ],
  };

  const legacyTabMap={
    Start:'Schreiben',
    Planen:'Prüfen',
    Formatierung:'Schreiben',
    Datei:'Schreiben',
    Referenzen:'Recherchieren & Zitieren',
    Recherchieren:'Recherchieren & Zitieren',
    'Überprüfen':'Prüfen',
    Quellen:'Recherchieren & Zitieren',
    Review:'Überarbeiten',
    'Feedback bearbeiten':'Überarbeiten',
    Einreichen:'Überarbeiten',
    Format:'Schreiben',
    Begutachtung:'Überarbeiten',
  };
  const panels={};
  const savedTab=localStorage.getItem('shell-tab')||'Schreiben';
  let currentTab=legacyTabMap[savedTab]||savedTab;
  if(!tabs[currentTab])currentTab='Schreiben';

  // Hover-reveal + Pinnable Ribbon (collapsed by default for calm maximum writing space)
  const RIBBON_PIN_KEY='shell-ribbon-pinned';
  let ribbonPinned=localStorage.getItem(RIBBON_PIN_KEY)==='1';
  let ribbonHoverTimer=0;
  const ribbonPinBtn=el('button',{type:'button',id:'ribbon-pin-btn',class:'ribbon-pin-btn','aria-pressed':String(ribbonPinned),title:ribbonPinned?'Menüband lösen (automatisch ausblenden)':'Menüband dauerhaft anheften','aria-label':'Menüband anheften oder automatisch ausblenden'});
  ribbonPinBtn.innerHTML='<svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5.5 2.5h5l-.8 4.2 2.3 2.1v1.2H4V8.8l2.3-2.1-.8-4.2zM8 10v4"/></svg>';

  let headerHoverTimer=0;
  const headerHoverZone=el('div',{id:'header-hover-zone','aria-hidden':'true'});
  document.body.append(headerHoverZone);

  const syncDrawerClearance=()=>{
    const root=document.documentElement;
    if(document.body.classList.contains('reading-mode')){
      root.style.setProperty('--shell-head-clear','22px');
      root.style.setProperty('--shell-foot-clear','22px');
      return;
    }
    const statusH=Math.round($('#status-bar')?.getBoundingClientRect().height||28);
    root.style.setProperty('--shell-foot-clear',`${statusH+10}px`);
    if(!headerPinned){
      root.style.setProperty('--shell-head-clear','14px');
      return;
    }
    const headH=Math.round(header.getBoundingClientRect().height||74);
    root.style.setProperty('--shell-head-clear',`${Math.max(48,headH+10)}px`);
  };

  const applyHeaderPinState=()=>{
    document.body.classList.toggle('header-pinned',headerPinned);
    document.body.classList.toggle('header-autohide',!headerPinned);
    if(headerPinned)document.body.classList.remove('header-hover-open');
    headerPinBtn.setAttribute('aria-pressed',String(headerPinned));
    headerPinBtn.title=headerPinned?'Kopfleiste lösen (automatisch ausblenden)':'Kopfleiste dauerhaft anheften';
    requestAnimationFrame(syncDrawerClearance);
  };
  const openHeaderHover=()=>{
    clearTimeout(headerHoverTimer);
    if(!headerPinned&&!document.body.classList.contains('reading-mode')){
      document.body.classList.add('header-hover-open');
    }
  };
  const scheduleCloseHeaderHover=()=>{
    clearTimeout(headerHoverTimer);
    if(headerPinned)return;
    headerHoverTimer=setTimeout(()=>{
      if(headerPinned)return;
      if(activeRibbonMenu&&header.contains(activeRibbonMenu.trigger))return;
      const focused=document.activeElement;
      if(focused&&header.contains(focused)&&/^(SELECT|INPUT)$/.test(focused.tagName))return;
      if(header.matches(':hover')||ribbon.matches(':hover')||headerHoverZone.matches(':hover'))return;
      if(document.querySelector('.ribbon-dd-menu:hover'))return;
      document.body.classList.remove('header-hover-open');
      if(!ribbonPinned)document.body.classList.remove('ribbon-hover-open');
    },300);
  };

  const applyRibbonPinState=()=>{
    document.body.classList.toggle('ribbon-pinned',ribbonPinned);
    document.body.classList.toggle('ribbon-autohide',!ribbonPinned);
    if(ribbonPinned)document.body.classList.remove('ribbon-hover-open');
    ribbonPinBtn.setAttribute('aria-pressed',String(ribbonPinned));
    ribbonPinBtn.title=ribbonPinned?'Menüband lösen (per Hover einblenden)':'Menüband dauerhaft anheften';
    requestAnimationFrame(syncDrawerClearance);
  };
  const openRibbonHover=()=>{
    clearTimeout(ribbonHoverTimer);
    if(!ribbonPinned&&!document.body.classList.contains('reading-mode')){
      document.body.classList.add('ribbon-hover-open');
    }
  };
  const scheduleCloseRibbonHover=()=>{
    clearTimeout(ribbonHoverTimer);
    if(ribbonPinned)return;
    ribbonHoverTimer=setTimeout(()=>{
      if(ribbonPinned)return;
      if(activeRibbonMenu&&header.contains(activeRibbonMenu.trigger))return;
      const focused=document.activeElement;
      if(focused&&ribbon.contains(focused)&&/^(SELECT|INPUT)$/.test(focused.tagName))return;
      if(ribbon.matches(':hover')||tabRow.matches(':hover'))return;
      document.body.classList.remove('ribbon-hover-open');
    },260);
  };
  onRibbonMenuClosed=()=>{
    scheduleCloseRibbonHover();
    scheduleCloseHeaderHover();
  };
  ribbon.addEventListener('focusout',()=>scheduleCloseRibbonHover());
  header.addEventListener('focusout',()=>scheduleCloseHeaderHover());
  headerHoverZone.addEventListener('pointerenter',openHeaderHover);
  header.addEventListener('pointerenter',openHeaderHover);
  header.addEventListener('pointerleave',scheduleCloseHeaderHover);
  headerPinBtn.addEventListener('click',()=>{
    headerPinned=!headerPinned;
    localStorage.setItem(HEADER_PIN_KEY,headerPinned?'1':'0');
    applyHeaderPinState();
    hint(headerPinned?'Kopfleiste dauerhaft angeheftet.':'Kopfleiste blendet sich am oberen Bildschirmrand automatisch ein.');
  });
  ribbonPinBtn.addEventListener('click',()=>{
    ribbonPinned=!ribbonPinned;
    localStorage.setItem(RIBBON_PIN_KEY,ribbonPinned?'1':'0');
    applyRibbonPinState();
    hint(ribbonPinned?'Menüband angeheftet.':'Menüband blendet sich beim Überfahren der Reiter automatisch ein.');
  });

  const openTab=(name,{reveal=true}={})=>{
    const resolved=legacyTabMap[name]||name;
    if(!tabs[resolved])return;
    closeRibbonMenu();
    document.querySelectorAll('.ribbon-format-more:popover-open').forEach(p=>p.hidePopover());
    currentTab=resolved;localStorage.setItem('shell-tab',resolved);
    for(const [key,node] of Object.entries(panels))node.hidden=key!==resolved;
    tabRow.querySelectorAll('[role=tab]').forEach(node=>node.setAttribute('aria-selected',String(node.dataset.tab===resolved)));
    if(reveal&&!ribbonPinned)openRibbonHover();
  };
  for(const name of Object.keys(tabs)){
    const groups=Array.isArray(tabs[name])?tabs[name]:[];
    const panel=el('div',{style:'display:contents'},...groups.filter(Boolean));
    panels[name]=panel;ribbon.append(panel);
    const tb=button(name,()=>openTab(name,{reveal:true}),{role:'tab',data:{tab:name}});
    tb.addEventListener('pointerenter',()=>{
      if(!ribbonPinned&&!document.body.classList.contains('reading-mode')){
        openTab(name,{reveal:true});
      }
    });
    tb.addEventListener('keydown',event=>{
      const buttons=[...tabRow.querySelectorAll('[role=tab]')];
      const i=buttons.indexOf(tb);
      const next={ArrowRight:(i+1)%buttons.length,ArrowLeft:(i+buttons.length-1)%buttons.length,Home:0,End:buttons.length-1}[event.key];
      if(next===undefined)return;
      event.preventDefault();buttons[next].focus();openTab(buttons[next].dataset.tab);
    });
    tabRow.append(tb);
  }
  tabRow.addEventListener('pointerleave',scheduleCloseRibbonHover);
  ribbon.addEventListener('pointerenter',openRibbonHover);
  ribbon.addEventListener('pointerleave',scheduleCloseRibbonHover);
  document.addEventListener('pointerdown',e=>{
    if(!ribbonPinned&&document.body.classList.contains('ribbon-hover-open')){
      if(!header.contains(e.target)&&!e.target.closest?.('.ribbon-dd-menu')){
        document.body.classList.remove('ribbon-hover-open');
      }
    }
    if(!headerPinned&&document.body.classList.contains('header-hover-open')){
      if(!header.contains(e.target)&&!e.target.closest?.('.ribbon-dd-menu')){
        document.body.classList.remove('header-hover-open');
      }
    }
  });
  document.addEventListener('keydown',e=>{
    if(e.key==='Escape'){
      if(!ribbonPinned&&document.body.classList.contains('ribbon-hover-open'))document.body.classList.remove('ribbon-hover-open');
      if(!headerPinned&&document.body.classList.contains('header-hover-open'))document.body.classList.remove('header-hover-open');
    }
  });
  if(typeof ResizeObserver==='function'){
    const headResizeObs=new ResizeObserver(syncDrawerClearance);
    headResizeObs.observe(header);
  }
  window.addEventListener('resize',syncDrawerClearance);
  applyHeaderPinState();
  applyRibbonPinState();

  const uploadsDot=el('span',{class:'upload-ai-dot','aria-hidden':'true'});
  const uploadsCount=el('span',{class:'conn-count',text:'0'});
  const uploadsTabBtn=el('button',{type:'button',id:'uploads-tab-btn',title:'Projekt-Material hochladen (PDF, CSV, Bilder, BibTeX, Text) & optional für KI freigeben'});
  uploadsTabBtn.innerHTML='<svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M13.5 7.6 7.4 13.7a3.6 3.6 0 0 1-5.1-5.1L8.9 2a2.4 2.4 0 0 1 3.4 3.4L6 11.7a1.2 1.2 0 1 1-1.7-1.7l5.5-5.5"/></svg>';
  uploadsTabBtn.append(el('span',{text:'Material'}),uploadsDot,uploadsCount);
  uploadsTabBtn.addEventListener('click',()=>openUploadsHub());

  const connDot=el('span',{class:'conn-dot','aria-hidden':'true'});
  const connCount=el('span',{class:'conn-count',text:'0'});
  const connectionsTabBtn=el('button',{type:'button',id:'connections-tab-btn',title:'KI-Modelle, Zitierprogramme, Literaturdatenbanken, Zenodo, GitHub & Cloud verbinden'},
    connDot,el('span',{text:'Verbindungen'}),connCount);
  connectionsTabBtn.addEventListener('click',()=>openConnectionsHub('ai'));

  // Central AI Model state & quiet status-bar quick-switcher (no broken top-header select)
  const CENTRAL_AI_KEY='manuscript.centralAiModel';
  let centralReadyModels=[];
  const statusAiChip=el('button',{
    type:'button',
    id:'status-ai-chip',
    class:'status-ai-chip',
    text:'KI: verbinden …',
    title:'Aktives KI-Modell für Chat, Prüfen, Reviewer #2, Faktenprüfung & Einreichungspaket wechseln',
  });
  const updateStatusAiChip=()=>{
    const current=window.manuscriptAiModel?.get?.()||'';
    const found=centralReadyModels.find(m=>m.id===current);
    if(found){
      statusAiChip.textContent='KI: '+(found.label||found.id);
      statusAiChip.dataset.connected='true';
    }else if(centralReadyModels.length){
      statusAiChip.textContent='KI: '+(centralReadyModels[0].label||centralReadyModels[0].id);
      statusAiChip.dataset.connected='true';
    }else{
      statusAiChip.textContent='KI: verbinden …';
      statusAiChip.dataset.connected='false';
    }
  };
  let cachedOpenAiQuick=null;
  statusAiChip.addEventListener('click',event=>{
    event.stopPropagation();
    if(!centralReadyModels.length){openConnectionsHub('ai');return;}
    if(activeRibbonMenu?.trigger===statusAiChip){closeRibbonMenu();return;}
    closeRibbonMenu();
    const cur=window.manuscriptAiModel?.get?.()||'';
    const menu=el('div',{class:'ribbon-dd-menu status-ai-menu',role:'menu',style:'min-width:290px;max-width:360px'});
    for(const m of centralReadyModels){
      const item=el('button',{type:'button',role:'menuitem',class:m.id===cur?'is-active':''},
        el('span',{text:(m.id===cur?'✓ ':'')+m.label}));
      item.addEventListener('click',()=>{
        closeRibbonMenu();
        window.manuscriptAiModel.set(m.id);
        hint('Aktives KI-Modell gewechselt: '+m.label);
      });
      menu.append(item);
    }
    const hasOpenAi=centralReadyModels.some(m=>m.id==='openai');
    if(hasOpenAi){
      const quickWrap=el('div',{style:'padding:8px 10px;border-top:1px solid var(--border);display:grid;gap:6px'});
      quickWrap.addEventListener('click',e=>e.stopPropagation());
      const modelSel=el('select',{'aria-label':'OpenAI-Modell schnell wechseln',style:'width:100%;font-size:12px;padding:4px 6px;border:1px solid var(--border);border-radius:6px;background:var(--surface);color:var(--ink)'});
      const effortSel=el('select',{'aria-label':'OpenAI Reasoning-Stufe',style:'width:100%;font-size:12px;padding:4px 6px;border:1px solid var(--border);border-radius:6px;background:var(--surface);color:var(--ink)'});
      for(const [val,lbl] of [
        ['none','Reasoning: none (Aus)'],
        ['minimal','Reasoning: minimal (Ultraschnell)'],
        ['low','Reasoning: low (Schnell)'],
        ['medium','Reasoning: medium (Ausgewogen)'],
        ['high','Reasoning: high (Tiefes Denken)'],
        ['xhigh','Reasoning: xhigh (Maximal)'],
      ]){effortSel.append(new Option(lbl,val));}
      const statusMsg=el('div',{style:'font-size:11px;color:var(--muted)',text:'Lade OpenAI-Modelle …'});
      const populateQuick=(data)=>{
        const models=Array.isArray(data?.models)&&data.models.length?data.models:[
          {id:'gpt-6.2-astra',label:'gpt-6.2-astra'},{id:'gpt-6.2-sol',label:'gpt-6.2-sol'},
          {id:'gpt-6.1-terra',label:'gpt-6.1-terra'},{id:'gpt-6-luna',label:'gpt-6-luna'},
          {id:'gpt-5.4',label:'gpt-5.4'},{id:'o3-pro',label:'o3-pro'},{id:'o4-mini',label:'o4-mini'},{id:'gpt-4.1',label:'gpt-4.1'},
        ];
        modelSel.replaceChildren();
        for(const m of models){modelSel.append(new Option(m.label||m.id,m.id));}
        if(data?.currentModel){
          if(![...modelSel.options].some(o=>o.value===data.currentModel))modelSel.prepend(new Option(data.currentModel,data.currentModel));
          modelSel.value=data.currentModel;
        }
        if(data?.currentEffort)effortSel.value=data.currentEffort;
        statusMsg.textContent=data?.source==='live'||data?.source==='live-cache'
          ?`OpenAI Live-Konto (${models.length} Modelle)`
          :'OpenAI Modell- & Reasoning-Schnellwahl';
      };
      if(cachedOpenAiQuick)populateQuick(cachedOpenAiQuick);
      get('/api/openai/models').then(data=>{cachedOpenAiQuick=data;populateQuick(data);}).catch(()=>{statusMsg.textContent='OpenAI Schnellwahl';});
      const applyQuick=async()=>{
        statusMsg.textContent='Speichere …';
        try{
          await post('/svc/key',{name:'openai_model',value:modelSel.value});
          await post('/svc/key',{name:'openai_reasoning_effort',value:effortSel.value});
          if(cachedOpenAiQuick){cachedOpenAiQuick.currentModel=modelSel.value;cachedOpenAiQuick.currentEffort=effortSel.value;}
          await refreshModelsEverywhere();
          window.manuscriptAiModel?.set?.('openai');
          statusMsg.textContent=`Aktiv: ${modelSel.value} (${effortSel.value})`;
          hint(`OpenAI umgestellt auf ${modelSel.value} (${effortSel.value}).`);
        }catch(err){statusMsg.textContent=err.message||'Speichern fehlgeschlagen.';}
      };
      modelSel.addEventListener('change',applyQuick);
      effortSel.addEventListener('change',applyQuick);
      quickWrap.append(statusMsg,modelSel,effortSel);
      menu.append(quickWrap);
    }
    const manage=el('button',{type:'button',role:'menuitem'},el('span',{text:'Alle KI-Einstellungen & Verbindungen …'}));
    manage.addEventListener('click',()=>{closeRibbonMenu();openConnectionsHub('ai');});
    menu.append(el('hr',{class:'word-menu-sep'}),manage);
    document.body.append(menu);
    const r=statusAiChip.getBoundingClientRect();
    const mRect=menu.getBoundingClientRect();
    menu.style.left=Math.max(8,Math.min(window.innerWidth-mRect.width-8,r.left))+'px';
    menu.style.top=Math.max(8,r.top-mRect.height-6)+'px';
    statusAiChip.setAttribute('aria-expanded','true');
    activeRibbonMenu={trigger:statusAiChip,menu};
  });
  const syncCentralAiModel=(readyModels=[])=>{
    centralReadyModels=Array.isArray(readyModels)?readyModels:[];
    const aiModelSel=$('#ai-model');
    const saved=localStorage.getItem(CENTRAL_AI_KEY)||'';
    const current=saved||aiModelSel?.value||'';
    if(centralReadyModels.length){
      const chosen=centralReadyModels.some(m=>m.id===current)?current:centralReadyModels[0].id;
      if(aiModelSel&&aiModelSel.value!==chosen){
        aiModelSel.value=chosen;
        aiModelSel.dispatchEvent(new Event('change'));
      }
      localStorage.setItem(CENTRAL_AI_KEY,chosen);
    }
    updateStatusAiChip();
  };
  document.addEventListener('manuscript-models-loaded',ev=>{
    syncCentralAiModel(ev.detail?.readyModels||[]);
  });
  const aiModelObserver=$('#ai-model');
  if(aiModelObserver){
    aiModelObserver.addEventListener('change',()=>{
      const val=aiModelObserver.value;
      if(val){
        localStorage.setItem(CENTRAL_AI_KEY,val);
        updateStatusAiChip();
      }
    });
  }
  window.manuscriptAiModel={
    get:()=>{
      const v=$('#ai-model')?.value||localStorage.getItem(CENTRAL_AI_KEY)||centralReadyModels[0]?.id||'';
      return (v&&v!=='null'&&v!=='undefined')?v:'';
    },
    set:(id)=>{
      if(!id)return;
      localStorage.setItem(CENTRAL_AI_KEY,id);
      const s=$('#ai-model');
      if(s&&[...s.options].some(o=>o.value===id)){s.value=id;s.dispatchEvent(new Event('change'));}
      updateStatusAiChip();
      document.dispatchEvent(new CustomEvent('manuscript-central-model-changed',{detail:{model:id}}));
    },
    label:()=>{
      const cur=window.manuscriptAiModel?.get?.()||'';
      return centralReadyModels.find(m=>m.id===cur)?.label||$('#ai-model')?.selectedOptions?.[0]?.textContent||'KI-Modell';
    },
    readyModels:()=>centralReadyModels.slice(),
  };

  tabRow.append(el('span',{class:'spacer'}),uploadsTabBtn,connectionsTabBtn,ribbonPinBtn);

  // Clean click-collapsible Left Sidebar (#project-rail) — no accidental hover-zone pop-ins
  const LEFT_RAIL_KEY='shell-left-rail-open';
  let leftRailOpen=localStorage.getItem(LEFT_RAIL_KEY)!=='0';
  const applyLeftRailState=()=>{
    document.body.classList.remove('rail-autohide','rail-hover-open');
    document.body.classList.toggle('rail-collapsed',!leftRailOpen);
    leftRailToggleBtn.setAttribute('aria-expanded',String(leftRailOpen));
    leftRailToggleBtn.setAttribute('aria-pressed',String(leftRailOpen));
    leftRailToggleBtn.title=leftRailOpen?'Linke Seitenleiste ausblenden':'Linke Seitenleiste einblenden';
    const innerToggle=$('#rail-toggle');
    if(innerToggle){
      innerToggle.textContent=leftRailOpen?'⟨':'⟩';
      innerToggle.setAttribute('aria-label',leftRailOpen?'Seitenleiste ausblenden':'Seitenleiste einblenden');
    }
  };
  const toggleLeftRail=(force)=>{
    leftRailOpen=typeof force==='boolean'?force:!leftRailOpen;
    localStorage.setItem(LEFT_RAIL_KEY,leftRailOpen?'1':'0');
    applyLeftRailState();
  };
  leftRailToggleBtn.addEventListener('click',()=>toggleLeftRail());
  const existingRailToggle=$('#rail-toggle');
  if(existingRailToggle){
    existingRailToggle.onclick=()=>toggleLeftRail();
  }
  applyLeftRailState();

  // Mount #top-lang-btn into #project-rail (manuscript_workspace.mjs moves it cleanly into Einstellungen & Design)
  const railHost=$('#ws-rail-settings')||$('#project-rail');
  if(railHost&&!topLangBtn.isConnected)railHost.append(topLangBtn);

  // A click on a tool must not take the cursor out of the text.
  ribbon.addEventListener('mousedown',event=>{if(event.target.closest('button'))event.preventDefault();});

  // Old menus closed themselves on click; the moved buttons no longer sit in a menu.
  header.replaceChildren(titleRow,tabRow,ribbon,...[...header.children].filter(node=>node!==titleRow));
  openTab(currentTab,{reveal:false});

  // ------------------------------------------------------------ Microsoft Word-style "Suchen und Ersetzen" dialog
  const find=(()=>{
    const HIST_FIND='manuscript.find.history.v1';
    const HIST_REPL='manuscript.replace.history.v1';
    const loadHist=key=>{try{return JSON.parse(localStorage.getItem(key)||'[]').slice(0,12);}catch{return [];}};
    const pushHist=(key,val)=>{
      const v=String(val||'').trim();if(!v)return;
      const list=[v,...loadHist(key).filter(x=>x!==v)].slice(0,12);
      try{localStorage.setItem(key,JSON.stringify(list));}catch{}
      refreshLists();
    };
    const findList=el('datalist',{id:'word-find-history'});
    const replList=el('datalist',{id:'word-replace-history'});
    const refreshLists=()=>{
      findList.replaceChildren(...loadHist(HIST_FIND).map(v=>el('option',{value:v})));
      replList.replaceChildren(...loadHist(HIST_REPL).map(v=>el('option',{value:v})));
    };
    refreshLists();

    let activeTab='replace'; // 'find' | 'replace' | 'goto'
    let expanded=false;
    let scope='text';
    let hits=[], at=-1;

    const findInput=el('input',{type:'text',list:'word-find-history','aria-label':'Suchen nach',placeholder:'Begriff oder Muster eingeben …'});
    const replInput=el('input',{type:'text',list:'word-replace-history','aria-label':'Ersetzen durch',placeholder:'Neuer Text …'});
    const gotoKind=el('select',{'aria-label':'Elementtyp'},
      el('option',{value:'section',text:'Abschnitt'}),
      el('option',{value:'page',text:'Seite (PDF)'}),
      el('option',{value:'line',text:'Zeile (LaTeX)'}),
      el('option',{value:'footnote',text:'Fußnote'}),
      el('option',{value:'table',text:'Tabelle'}),
      el('option',{value:'figure',text:'Abbildung'}),
      el('option',{value:'equation',text:'Gleichung'})
    );
    const gotoInput=el('input',{type:'text','aria-label':'Nummer oder Name',placeholder:'z. B. 2, +1, -1 oder Titel …'});
    const statusLine=el('div',{class:'wfr-status',role:'status'});

    const dirSelect=el('select',{'aria-label':'Suchrichtung'},
      el('option',{value:'all',text:'Gesamt'}),
      el('option',{value:'down',text:'Nach unten'}),
      el('option',{value:'up',text:'Nach oben'})
    );
    const optCase=el('input',{type:'checkbox'});
    const optWhole=el('input',{type:'checkbox'});
    const optWild=el('input',{type:'checkbox'});
    const optFuzzy=el('input',{type:'checkbox'});
    const optPrefix=el('input',{type:'checkbox'});
    const optSuffix=el('input',{type:'checkbox'});
    const optIgnorePunct=el('input',{type:'checkbox'});
    const scopePdfChk=el('input',{type:'checkbox'});

    const tabFind=button('Suchen',()=>setTab('find'),{class:'wfr-tab'});
    const tabReplace=button('Ersetzen',()=>setTab('replace'),{class:'wfr-tab'});
    const tabGoto=button('Gehe zu',()=>setTab('goto'),{class:'wfr-tab'});

    const expandBtn=button('Erweitern >>',()=>{expanded=!expanded;syncLayout();},{class:'wfr-expand-btn'});
    const btnReplace=button('Ersetzen',()=>replaceOne());
    const btnReplaceAll=button('Alle ersetzen',()=>replaceAll());
    const btnFindNext=button('Weitersuchen',()=>step(dirSelect.value==='up'?-1:1),{class:'primary'});
    const btnGotoGo=button('Gehe zu',()=>runGoto(),{class:'primary'});
    const btnCancel=button('Abbrechen',()=>close(),{class:'quiet'});

    const rowFind=el('div',{class:'wfr-row'},el('label',{text:'Suchen nach:'}),findInput);
    const rowReplace=el('div',{class:'wfr-row'},el('label',{text:'Ersetzen durch:'}),replInput);
    const rowGoto=el('div',{class:'wfr-goto-grid'},
      el('label',{},'Gehe zu Element:',gotoKind),
      el('label',{},'Nummer oder Titel:',gotoInput)
    );
    const optionsBox=el('div',{class:'wfr-options',hidden:true},
      el('div',{class:'wfr-opt-title',text:'Suchoptionen'}),
      el('div',{class:'wfr-dir-row'},el('label',{text:'Suchen:'}),dirSelect,el('label',{class:'wfr-inline-chk'},scopePdfChk,' Im PDF suchen')),
      el('div',{class:'wfr-checks-grid'},
        el('label',{},optCase,' Groß-/Kleinschreibung beachten'),
        el('label',{},optPrefix,' Präfix beachten'),
        el('label',{},optWhole,' Nur ganzes Wort suchen'),
        el('label',{},optSuffix,' Suffix beachten'),
        el('label',{},optWild,' Platzhalter verwenden (*, ?)'),
        el('label',{},optIgnorePunct,' Interpunktionszeichen ignorieren'),
        el('label',{},optFuzzy,' Ähnliche Schreibweise')
      )
    );

    const titleBar=el('div',{class:'wfr-head'},
      el('strong',{text:'Suchen und Ersetzen'}),
      button('✕',()=>close(),{class:'wfr-close',title:'Schließen (Esc)','aria-label':'Schließen'})
    );
    const tabStrip=el('div',{class:'wfr-tabs',role:'tablist'},tabFind,tabReplace,tabGoto);
    const actionBar=el('div',{class:'wfr-actions'},
      expandBtn,
      el('div',{class:'wfr-actions-right'},btnReplace,btnReplaceAll,btnFindNext,btnGotoGo,btnCancel)
    );

    const panel=el('aside',{id:'word-find-dialog',class:'wfr-dialog',hidden:true,role:'dialog','aria-label':'Suchen und Ersetzen'},
      titleBar,tabStrip,el('div',{class:'wfr-body'},rowFind,rowReplace,rowGoto,statusLine,actionBar,optionsBox),findList,replList
    );
    document.body.append(panel);

    // Draggable header
    titleBar.addEventListener('pointerdown',ev=>{
      if(ev.target.closest('button'))return;
      const r=panel.getBoundingClientRect();
      const dx=ev.clientX-r.left, dy=ev.clientY-r.top;
      panel.style.right='auto';
      const move=e=>{
        panel.style.left=Math.max(8,Math.min(window.innerWidth-panel.offsetWidth-8,e.clientX-dx))+'px';
        panel.style.top=Math.max(8,Math.min(window.innerHeight-80,e.clientY-dy))+'px';
      };
      const up=()=>{document.removeEventListener('pointermove',move);document.removeEventListener('pointerup',up);};
      document.addEventListener('pointermove',move);document.addEventListener('pointerup',up);
    });

    const syncLayout=()=>{
      tabFind.classList.toggle('is-active',activeTab==='find');
      tabReplace.classList.toggle('is-active',activeTab==='replace');
      tabGoto.classList.toggle('is-active',activeTab==='goto');
      rowFind.hidden=activeTab==='goto';
      rowReplace.hidden=activeTab!=='replace';
      rowGoto.hidden=activeTab!=='goto';
      btnReplace.hidden=activeTab!=='replace';
      btnReplaceAll.hidden=activeTab!=='replace';
      btnFindNext.hidden=activeTab==='goto';
      btnGotoGo.hidden=activeTab!=='goto';
      expandBtn.hidden=activeTab==='goto';
      expandBtn.textContent=expanded?'<< Reduzieren':'Erweitern >>';
      optionsBox.hidden=!expanded||activeTab==='goto';
      scope=scopePdfChk.checked?'pdf':'text';
      replInput.disabled=scope==='pdf';
      btnReplace.disabled=scope==='pdf'||!hits.length;
      btnReplaceAll.disabled=scope==='pdf'||!hits.length;
    };
    const setTab=next=>{
      activeTab=next;syncLayout();
      if(next==='goto'){gotoInput.focus();gotoInput.select();}
      else{findInput.focus();findInput.select();run(true);}
    };

    const clear=()=>{
      CSS.highlights?.delete('shell-find');CSS.highlights?.delete('shell-find-now');
      document.querySelectorAll('#pages .find-hit').forEach(node=>node.classList.remove('find-hit'));
    };

    const escapeReg=s=>s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
    const buildRegex=rawQuery=>{
      const q=String(rawQuery||'');
      if(!q)return null;
      let pat='';
      if(optWild.checked){
        pat=q.split(/([*?])/).map(part=>part==='*'?'.*?':part==='?'?'.':escapeReg(part)).join('');
      }else if(optIgnorePunct.checked){
        const stripped=q.replace(/[\s.,;:!?"'()\[\]–—-]+/g,' ').trim();
        pat=stripped.split(' ').map(escapeReg).join('[\\s.,;:!?"\'()\\[\\]–—-]*');
      }else if(optFuzzy.checked){
        pat=escapeReg(q).replace(/ss|ß/gi,'(?:ss|ß)').replace(/ae|ä/gi,'(?:ae|ä)').replace(/oe|ö/gi,'(?:oe|ö)').replace(/ue|ü/gi,'(?:ue|ü)').replace(/s|z/gi,'[sz]');
      }else{
        pat=escapeReg(q);
      }
      if(optWhole.checked)pat=`\\b${pat}\\b`;
      else{
        if(optPrefix.checked)pat=`\\b${pat}`;
        if(optSuffix.checked)pat=`${pat}\\b`;
      }
      try{return new RegExp(pat,optCase.checked?'gu':'giu');}catch{return null;}
    };

    function run(keep=false){
      clear();hits=[];
      scope=scopePdfChk.checked?'pdf':'text';
      const raw=findInput.value;
      if(!raw||raw.length<1){statusLine.textContent='';at=-1;syncLayout();return;}
      const re=buildRegex(raw);
      if(!re){statusLine.textContent='Ungültiges Suchmuster.';at=-1;syncLayout();return;}
      if(scope==='pdf'){
        hits=[...document.querySelectorAll('#pages .textLayer span')].filter(node=>{re.lastIndex=0;return re.test(node.textContent||'');}).map(node=>({node}));
      }else if(wordMode()){
        const walker=document.createTreeWalker($('#word-prose'),NodeFilter.SHOW_TEXT,{acceptNode:node=>node.parentElement.closest('.object-tools,.item-mark,.heading-number,.shell-del,button,select')?NodeFilter.FILTER_REJECT:NodeFilter.FILTER_ACCEPT});
        let node;
        while((node=walker.nextNode())){
          const text=node.data||'';
          re.lastIndex=0;
          let m;
          while((m=re.exec(text))!==null){
            if(!m[0].length){re.lastIndex++;continue;}
            const range=document.createRange();range.setStart(node,m.index);range.setEnd(node,m.index+m[0].length);
            hits.push({range});
            if(hits.length>2000)break;
          }
          if(hits.length>2000)break;
        }
        if(globalThis.Highlight&&hits.length)CSS.highlights.set('shell-find',new Highlight(...hits.map(hit=>hit.range)));
      }else{
        const text=editor.value;
        re.lastIndex=0;
        let m;
        while((m=re.exec(text))!==null){
          if(!m[0].length){re.lastIndex++;continue;}
          hits.push({start:m.index,end:m.index+m[0].length});
          if(hits.length>3000)break;
        }
      }
      at=keep&&at>=0?Math.min(at,hits.length-1):hits.length?0:-1;
      syncLayout();
      show();
    }

    function smoothUpperScroll(elNode,range){
      const scroller=wordMode()?$('#word-prose'):editor;
      const box=(range?.getBoundingClientRect?.()?.height>0?range.getBoundingClientRect():elNode?.getBoundingClientRect?.());
      if(box&&scroller&&scroller.scrollHeight>scroller.clientHeight+10){
        const sr=scroller.getBoundingClientRect();
        const nextTop=Math.max(0,scroller.scrollTop+(box.top-sr.top)-scroller.clientHeight*0.32);
        try{scroller.scrollTo({top:nextTop,behavior:'smooth'});return;}catch{scroller.scrollTop=nextTop;return;}
      }
      elNode?.scrollIntoView({behavior:'smooth',block:'center'});
    }

    function show(){
      statusLine.textContent=hits.length?`Treffer ${at+1} von ${hits.length}`:(findInput.value?'Keine Treffer gefunden.':'');
      const hit=hits[at];
      if(!hit)return;
      if(hit.node){
        document.querySelectorAll('#pages .find-hit').forEach(node=>node.classList.remove('find-hit'));
        hit.node.classList.add('find-hit');
        hit.node.scrollIntoView({behavior:'smooth',block:'center'});
      }else if(hit.range){
        if(globalThis.Highlight)CSS.highlights.set('shell-find-now',new Highlight(hit.range));
        smoothUpperScroll(hit.range.startContainer.parentElement||$('#word-prose'),hit.range);
      }else{
        editor.setSelectionRange(hit.start,hit.end);
        const line=editor.value.slice(0,hit.start).split('\n').length,height=parseFloat(getComputedStyle(editor).lineHeight)||20;
        const targetTop=Math.max(0,line*height-editor.clientHeight*0.32);
        try{editor.scrollTo({top:targetTop,behavior:'smooth'});}catch{editor.scrollTop=targetTop;}
      }
    }

    const step=by=>{
      if(!hits.length){run();return;}
      pushHist(HIST_FIND,findInput.value);
      if(dirSelect.value==='down'&&at+by>=hits.length){statusLine.textContent='Dokumentende erreicht.';return;}
      if(dirSelect.value==='up'&&at+by<0){statusLine.textContent='Dokumentanfang erreicht.';return;}
      at=(at+by+hits.length)%hits.length;
      show();
    };
    const offsets=hit=>hit.range?[shared.offsetAt(hit.range.startContainer,hit.range.startOffset),shared.offsetAt(hit.range.endContainer,hit.range.endOffset)]:[hit.start,hit.end];

    async function replaceOne(){
      const hit=hits[at];
      if(!hit||scope==='pdf')return;
      pushHist(HIST_FIND,findInput.value);pushHist(HIST_REPL,replInput.value);
      const [start,end]=offsets(hit);
      if(start==null||end==null||end<=start){hint('Diese Stelle liegt in einem Zitat, einer Formel oder einer Tabelle und wird nicht ersetzt.');step(1);return;}
      const text=wordMode()?escapeText(replInput.value):replInput.value;
      await setSource(editor.value.slice(0,start)+text+editor.value.slice(end),start+text.length);
      setTimeout(()=>run(true),wordMode()?260:0);
    }

    async function replaceAll(){
      if(!hits.length||scope==='pdf')return;
      pushHist(HIST_FIND,findInput.value);pushHist(HIST_REPL,replInput.value);
      const text=wordMode()?escapeText(replInput.value):replInput.value;
      const spans=hits.map(offsets).filter(([start,end])=>start!=null&&end!=null&&end>start).sort((a,b)=>b[0]-a[0]);
      let next=editor.value;
      for(const [start,end] of spans)next=next.slice(0,start)+text+next.slice(end);
      await setSource(next);
      statusLine.textContent=spans.length+' Stellen ersetzt.'+(spans.length<hits.length?' ('+(hits.length-spans.length)+' geschützte Elemente übersprungen)':'');
      hint(statusLine.textContent);
      setTimeout(()=>run(),wordMode()?260:0);
    }

    function runGoto(){
      const kind=gotoKind.value;
      const raw=gotoInput.value.trim();
      const num=parseInt(raw,10);
      const src=editor.value;
      if(kind==='page'){
        const pages=[...document.querySelectorAll('#pages .page, #pages canvas')];
        const idx=Number.isFinite(num)?Math.max(0,Math.min(pages.length-1,num-1)):0;
        if(pages[idx]){pages[idx].scrollIntoView({behavior:'smooth',block:'start'});statusLine.textContent=`Seite ${idx+1} von ${pages.length}`;}
        else statusLine.textContent='Keine PDF-Seite gefunden.';
        return;
      }
      if(kind==='line'){
        const lines=src.split('\n');
        const targetLine=Number.isFinite(num)?Math.max(1,Math.min(lines.length,num)):1;
        let offset=0;for(let i=0;i<targetLine-1;i++)offset+=lines[i].length+1;
        if(wordMode())shared.revealOffset(offset);
        else{editor.setSelectionRange(offset,offset);const lh=parseFloat(getComputedStyle(editor).lineHeight)||20;editor.scrollTo({top:Math.max(0,(targetLine-1)*lh-editor.clientHeight*0.32),behavior:'smooth'});}
        statusLine.textContent=`Zeile ${targetLine} von ${lines.length}`;
        return;
      }
      const patterns={
        section:/\\(?:section|subsection|subsubsection)\*?\{([^{}]*)\}/g,
        footnote:/\\footnote\{/g,
        table:/\\begin\{(?:table|sidewaystable|longtable)\*?\}/g,
        figure:/\\begin\{(?:figure|subfigure)\*?\}/g,
        equation:/\\begin\{(?:equation|align|gather|multline)\*?\}/g,
      };
      const matches=[...src.matchAll(patterns[kind]||patterns.section)];
      if(!matches.length){statusLine.textContent='Keine passenden Elemente im Manuskript gefunden.';return;}
      let pick=null;
      if(Number.isFinite(num)&&num>=1&&num<=matches.length)pick=matches[num-1];
      else if(raw)pick=matches.find(m=>String(m[1]||m[0]).toLowerCase().includes(raw.toLowerCase()));
      if(!pick)pick=matches[0];
      const offset=pick.index;
      if(wordMode())shared.revealOffset(offset);
      else{editor.setSelectionRange(offset,offset+pick[0].length);const line=src.slice(0,offset).split('\n').length;const lh=parseFloat(getComputedStyle(editor).lineHeight)||20;editor.scrollTo({top:Math.max(0,line*lh-editor.clientHeight*0.32),behavior:'smooth'});}
      statusLine.textContent=`Gesprungen zu ${gotoKind.options[gotoKind.selectedIndex].text} ${matches.indexOf(pick)+1} von ${matches.length}.`;
    }

    const close=()=>{panel.hidden=true;clear();};
    let timer;
    findInput.addEventListener('input',()=>{clearTimeout(timer);timer=setTimeout(()=>run(),140);});
    for(const ctl of [dirSelect,optCase,optWhole,optWild,optFuzzy,optPrefix,optSuffix,optIgnorePunct,scopePdfChk]){
      ctl.addEventListener('change',()=>run());
    }
    panel.addEventListener('keydown',event=>{
      if(event.key==='Escape'){event.preventDefault();close();}
      if(event.key==='Enter'&&event.target===findInput){event.preventDefault();step(event.shiftKey?-1:1);}
      if(event.key==='Enter'&&event.target===replInput){event.preventDefault();replaceOne();}
      if(event.key==='Enter'&&event.target===gotoInput){event.preventDefault();runGoto();}
    });
    document.addEventListener('manuscript-layout-rendered',()=>{if(!panel.hidden&&scope==='text'&&activeTab!=='goto')setTimeout(()=>run(true),0);});

    return {
      open(tab='replace'){
        panel.hidden=false;
        activeTab=tab;
        syncLayout();
        const marked=String(getSelection()||'').trim();
        if(marked&&marked.length<80&&!marked.includes('\n'))findInput.value=marked;
        if(tab==='goto'){gotoInput.focus();gotoInput.select();}
        else{findInput.focus();findInput.select();run();}
      },
      close,
    };
  })();
  window.manuscriptFind=find;
  document.addEventListener('keydown',event=>{
    if((event.ctrlKey||event.metaKey)&&!event.altKey&&event.key.toLowerCase()==='f'){event.preventDefault();find.open('find');}
    if((event.ctrlKey||event.metaKey)&&!event.altKey&&event.key.toLowerCase()==='h'){event.preventDefault();find.open('replace');}
    if((event.ctrlKey||event.metaKey)&&!event.altKey&&event.key.toLowerCase()==='g'){event.preventDefault();find.open('goto');}
  });

  // ------------------------------------------------------------ side panel
  const colors=['#2d7dd2','#e07a1f','#3c9d5d','#b0489a','#8a7a1c','#c0392b','#3aa7a0'];
  const colorOf=name=>{let sum=0;for(const ch of String(name||''))sum=(sum*31+ch.charCodeAt(0))%997;return colors[sum%colors.length];};
  let me=(localStorage.getItem('manuscript.reviewer')||'Ich').trim()||'Ich';
  let hasLocalLatex=false;
  let livePreviewMode=false;
  window.manuscriptLivePreviewActive=false;
  window.manuscriptPdfColumnsOverride=0;
  let livePreviewTimer=0;
  let livePreviewTicket=0;
  let pdfCompileSeq=0;
  let templateSwitchLockUntil=0;
  let activeTemplateId='';
  let activeTemplateLabel='';
  let activeTemplateToken='';
  let activeTemplateCompiledState=null;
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

  async function applyFloatSize(kind,number,patch){
    try{
      const payload={text:editor.value,kind,number,...patch};
      const res=await post('/svc/float-size',payload,'float-size');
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
      const what=(kind==='table'?'Tabelle ':'Abbildung ')+number;
      hint(what+'-Größe im PDF aktualisiert.');
    }catch(error){hint(error.message);}
  }

  function renderFloatsPanel(){
    const panel=$('#pdf-floats-panel');
    if(!panel)return;
    panel.hidden=!floatsPanelOpen;
    $('#pdf-floats-btn')?.setAttribute('aria-pressed',String(floatsPanelOpen));
    $('#pdf-floats-btn')?.setAttribute('aria-expanded',String(floatsPanelOpen));
    if(!floatsPanelOpen)return;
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
        el('strong',{text:'Tabellen & Abbildungen im PDF'}),
        button('Schließen',()=>{floatsPanelOpen=false;renderFloatsPanel();},{class:'floats-close-btn'})),
      el('p',{class:'muted',style:'margin:0;font-size:11px',text:'1- oder 2-spaltig sowie oben oder unten platzieren. Größe direkt an der unteren rechten Ecke ziehen.'}),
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
          button('Oben',()=>applyFloatSpan('all','all',undefined,'t'),{'aria-pressed':String(allTop),disabled:!cachedFloats.length}),
          button('Unten',()=>applyFloatSpan('all','all',undefined,'b'),{'aria-pressed':String(allBot),disabled:!cachedFloats.length}))),
    ];
    if(cachedFloats.length){
      const list=el('div',{class:'floats-item-list'});
      for(const f of cachedFloats){
        const prefix=f.kind==='table'?'Tabelle '+f.number:'Abbildung '+f.number;
        const pos=f.position==='b'?'b':'t';
        list.append(el('div',{class:'floats-item-row'},
          el('span',{class:'floats-item-name',text:prefix+(f.caption?' · '+f.caption:''),title:prefix+(f.caption?' · '+f.caption:'')}),
          el('span',{class:'pdf-cols-group'},
            button('1-spaltig',()=>applyFloatSpan(f.kind,f.number,1),{'aria-pressed':String(f.span===1),title:'In einer Spalte'}),
            button('2-spaltig',()=>applyFloatSpan(f.kind,f.number,2),{'aria-pressed':String(f.span===2),title:'Über beide Spalten (volle Breite)'})),
          el('span',{class:'pdf-cols-group'},
            button('Oben',()=>applyFloatSpan(f.kind,f.number,undefined,'t'),{'aria-pressed':String(pos==='t'),title:'Ganz oben platzieren ([t])'}),
            button('Unten',()=>applyFloatSpan(f.kind,f.number,undefined,'b'),{'aria-pressed':String(pos==='b'),title:'Ganz unten platzieren ([b])'}))));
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
        button('Tab. & Abb. ▾',async()=>{
          floatsPanelOpen=!floatsPanelOpen;
          if(floatsPanelOpen){
            try{const r=await post('/svc/floats',{text:editor.value},'list-floats');if(Array.isArray(r.floats))cachedFloats=r.floats;}catch{}
          }
          renderFloatsPanel();
        },{id:'pdf-floats-btn','aria-pressed':String(floatsPanelOpen),'aria-expanded':String(floatsPanelOpen),'aria-haspopup':'true',title:'Tabellen & Abbildungen 1-/2-spaltig sowie oben/unten platzieren'}),
        el('span',{class:'pdf-cols-group',role:'group','aria-label':'Ansichtsmodus'},
          button('PDF',async()=>{
            await compileAndShowRealPdf({columns:currentPdfColumns()});
          },{id:'pdf-mode-pdf-btn','aria-pressed':String(!livePreviewMode),title:'Klassisches A4-PDF mit echten Seiten, Kopf-/Fußzeilen und Verlagslayout'}),
          button('Live',()=>{
            livePreviewMode=true;
            window.manuscriptLivePreviewActive=true;
            syncColumnsUi();
            renderLivePreview(currentPdfColumns(),activeTemplateId);
          },{id:'pdf-mode-live-btn','aria-pressed':String(livePreviewMode),title:'Schnelle HTML-Entwurfsansicht mit direktem Ziehen an der Ecke'})),
        button('Aktualisieren',async()=>{
          await compileAndShowRealPdf({columns:currentPdfColumns()});
        },{id:'pdf-refresh-btn',title:'A4-PDF mit aktuellem Manuskriptstand neu kompilieren'}),
        button('⬇ PDF',async()=>{
          try{
            const cols=currentPdfColumns();
            const rawTpl=activeTemplateId||$('#word-page-layout')?.value||'';
            const tpl=rawTpl.startsWith('current:')?'':rawTpl;
            const journalOpt=tpl==='mdpi'?(window.manuscriptMdpiJournal||$('#mdpi-journal-select')?.value||'journal'):'';
            let href='';
            if(tpl){
              const canReuse=Boolean(
                activeTemplateToken &&
                activeTemplateCompiledState &&
                activeTemplateCompiledState.token===activeTemplateToken &&
                activeTemplateCompiledState.template===tpl &&
                activeTemplateCompiledState.journalOption===journalOpt &&
                activeTemplateCompiledState.text===editor.value
              );
              let tokenToDownload=canReuse?activeTemplateToken:'';
              if(!tokenToDownload){
                const dlLabel=hasLocalLatex?'Natives LaTeX-PDF wird kompiliert …':'A4-Vorschau-PDF wird erstellt …';
                hint(dlLabel);
                window.manuscriptSetPdfCompilingState?.(true,dlLabel);
                const compileFn=window.manuscriptCompileTemplatePreview;
                const prev=compileFn
                  ? await compileFn({text:editor.value,template:tpl,columns:cols,journalOption:journalOpt||undefined,persistPreview:true},'compile-download',activeTemplateLabel||tpl)
                  : await post('/project/template-preview',{text:editor.value,template:tpl,columns:cols,journalOption:journalOpt||undefined,persistPreview:true},'compile-download');
                window.manuscriptHideBuildError?.();
                tokenToDownload=prev.token||'';
                activeTemplateToken=tokenToDownload;
                activeTemplateCompiledState={token:tokenToDownload,template:tpl,journalOption:prev.journalOption||journalOpt,text:editor.value};
                window.manuscriptActiveTemplatePreviewToken=activeTemplateToken;
                if(prev.title)activeTemplateLabel=prev.title;
                if(prev.columns)syncColumnsUi(prev.columns);
                if(tokenToDownload){
                  ctx.showPdf(tokenToDownload,ctx.scoped('/project/template.pdf?v='+encodeURIComponent(tokenToDownload)),true).catch(()=>{});
                }
              }
              href=ctx.scoped('/project/template.pdf?v='+encodeURIComponent(tokenToDownload)+'&download=1');
            }else{
              const dlLabel=hasLocalLatex?'Natives LaTeX-PDF wird kompiliert …':'A4-Vorschau-PDF wird erstellt …';
              hint(dlLabel);
              window.manuscriptSetPdfCompilingState?.(true,dlLabel);
              const compiled=window.manuscriptCompileUpdate
                ? await window.manuscriptCompileUpdate({text:editor.value,columns:cols},'compile-download','Manuskript')
                : await post('/update',{text:editor.value,columns:cols},'compile-download');
              window.manuscriptHideBuildError?.();
              const revKey=String(compiled?.revision||compiled?.token||Date.now());
              const viewUrl=compiled?.token?ctx.scoped('/project/template.pdf?v='+encodeURIComponent(compiled.token)):ctx.scoped('/preview.pdf?v='+encodeURIComponent(revKey));
              ctx.showPdf(compiled?.token||revKey,viewUrl,true).catch(()=>{});
              href=compiled?.token
                ? ctx.scoped('/project/template.pdf?download=1&v='+encodeURIComponent(compiled.token))
                : ctx.scoped('/preview.pdf?download=1&v='+encodeURIComponent(revKey));
            }
            const dlResp=await fetch(href,{credentials:'same-origin',cache:'no-store'});
            if(!dlResp.ok)throw new Error('PDF-Download fehlgeschlagen (HTTP '+dlResp.status+').');
            const blob=await dlResp.blob();
            const blobUrl=URL.createObjectURL(blob);
            const a=document.createElement('a');
            a.href=blobUrl;
            a.download=(document.title||'manuskript').replace(/[^A-Za-z0-9._-]+/g,'_')+'.pdf';
            document.body.append(a);a.click();a.remove();
            setTimeout(()=>URL.revokeObjectURL(blobUrl),10000);
            window.manuscriptSetPdfCompilingState?.(false);
            hint(hasLocalLatex?'Natives LaTeX-PDF wurde heruntergeladen.':'A4-PDF wurde heruntergeladen.');
          }catch(error){
            if(error?.cancelled)return;
            window.manuscriptSetPdfCompilingState?.(false);
            hint(error.message||'PDF-Export fehlgeschlagen.');
            window.manuscriptShowBuildError?.({...(error.data||{}),message:error.message,template:activeTemplateId||$('#word-page-layout')?.value||''});
          }
        },{id:'pdf-download-btn',title:'Aktuelles Manuskript als A4-PDF herunterladen'}));
    }
    if(!floatsPanel){
      floatsPanel=el('div',{id:'pdf-floats-panel',class:'pdf-floats-panel',hidden:true});
    }
    if(!sheets){
      sheets=el('div',{id:'pdf-sheets'});
      const existing=[...pagesBox.children].filter(n=>n!==bar&&n!==floatsPanel&&n.id!=='pdf-compile-banner');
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
      // Corner drag-resize on BOTH figures AND tables (no % inputs or sliders)
      sheets.addEventListener('pointerdown',event=>{
        const handle=event.target?.closest?.('.pdf-fig-resize-handle, .pdf-pill-resize-handle');
        if(!handle)return;
        event.preventDefault();
        const kind=handle.dataset.floatKind||'figure';
        const num=Number(handle.dataset.floatNum||0);
        if(!num)return;
        // Mode A: direct corner handle on Live-preview figure or table frame
        const frame=handle.closest('.pdf-fig-frame');
        const floatWrap=handle.closest('.pdf-figure, .pdf-table');
        if(frame&&floatWrap){
          const hostBox=floatWrap.parentElement||floatWrap;
          const startX=event.clientX;
          const startW=kind==='table'?floatWrap.getBoundingClientRect().width:frame.getBoundingClientRect().width;
          const maxW=Math.max(140,(kind==='table'?hostBox.getBoundingClientRect().width:floatWrap.getBoundingClientRect().width)-8);
          let latestPct=Math.max(25,Math.min(100,Math.round((startW/maxW)*100)));
          frame.classList.add('is-resizing');
          const onMove=ev=>{
            const dx=ev.clientX-startX;
            const nextPct=Math.max(25,Math.min(100,Math.round(((startW+dx)/maxW)*100)));
            latestPct=nextPct;
            if(kind==='table'){
              floatWrap.style.width=nextPct+'%';
            }else{
              frame.style.setProperty('--pdf-fig-w',nextPct+'%');
            }
          };
          const onUp=()=>{
            frame.classList.remove('is-resizing');
            document.removeEventListener('pointermove',onMove);
            document.removeEventListener('pointerup',onUp);
            applyFloatSize(kind,num,{width:latestPct});
          };
          document.addEventListener('pointermove',onMove);
          document.addEventListener('pointerup',onUp);
          return;
        }
        // Mode B: corner drag grip on compiled PDF page pill (drag right = larger, left = smaller)
        const startX=event.clientX;
        const basePct=Math.max(25,Math.min(100,Number(handle.dataset.widthPct||85)));
        const sheetEl=handle.closest('.sheet');
        const refW=Math.max(200,(sheetEl?.getBoundingClientRect().width||520)*0.7);
        let latestPct=basePct;
        handle.classList.add('is-resizing');
        const onMove=ev=>{
          const dx=ev.clientX-startX;
          latestPct=Math.max(25,Math.min(100,Math.round(basePct+(dx/refW)*100)));
          hint((kind==='table'?'Tabelle ':'Abbildung ')+num+' · Größe wird angepasst …');
        };
        const onUp=()=>{
          handle.classList.remove('is-resizing');
          document.removeEventListener('pointermove',onMove);
          document.removeEventListener('pointerup',onUp);
          if(latestPct!==basePct){
            handle.dataset.widthPct=String(latestPct);
            applyFloatSize(kind,num,{width:latestPct});
          }
        };
        document.addEventListener('pointermove',onMove);
        document.addEventListener('pointerup',onUp);
      });
    }
    if(!pagesBox.dataset.zoomWheelWired){
      pagesBox.dataset.zoomWheelWired='1';
      pagesBox.addEventListener('wheel',event=>{
        if(!(event.ctrlKey||event.metaKey))return;
        event.preventDefault();
        setPdfZoom(pdfZoom+(event.deltaY<0?.1:-.1));
      },{passive:false});
      document.addEventListener('pointerdown',event=>{
        if(!floatsPanelOpen)return;
        if(!floatsPanel.contains(event.target)&&!bar.querySelector('#pdf-floats-btn')?.contains(event.target)){
          floatsPanelOpen=false;
          renderFloatsPanel();
        }
      });
      document.addEventListener('keydown',event=>{
        if(event.key==='Escape'&&floatsPanelOpen){
          floatsPanelOpen=false;
          renderFloatsPanel();
        }
      });
    }
    const compileBanner=pagesBox.querySelector('#pdf-compile-banner');
    const desired=compileBanner?[bar,compileBanner,floatsPanel,sheets]:[bar,floatsPanel,sheets];
    if(pagesBox.children.length!==desired.length||desired.some((node,idx)=>pagesBox.children[idx]!==node)){
      pagesBox.replaceChildren(...desired);
    }
    return {pagesBox,bar,floatsPanel,sheets};
  }

  // Place clean, crisp 1-sp./2-sp., Oben/Unten & corner-drag-resize control beside Figure/Table captions on PDF pages
  function parseSourceFloatMeta(src){
    const map=new Map();
    const counts={figure:0,table:0};
    const re=/\\begin\{(figure|table)(\*?)\}(?:\[([^\]]*)\])?([\s\S]*?)\\end\{\1\2\}/g;
    let m;
    while((m=re.exec(String(src||'')))){
      const kind=m[1];
      counts[kind]+=1;
      const rawPos=String(m[3]||'');
      const body=String(m[4]||'');
      const pos=/b/i.test(rawPos)&&!/t/i.test(rawPos)?'b':'t';
      const wM=/width\s*=\s*([0-9.]+)\s*\\(?:linewidth|textwidth|columnwidth)/.exec(body)||/\\resizebox\{([0-9.]+)\\(?:linewidth|textwidth|columnwidth)\}/.exec(body);
      const widthPct=wM?Math.max(25,Math.min(100,Math.round(Number(wM[1])*100))):85;
      map.set(`${kind}:${counts[kind]}`,{span:m[2]==='*'?2:1,position:pos,widthPct});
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
    if(!sheet||!Array.isArray(textDivs))return;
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
      const info=meta.get(key)||{span:1,position:'t',widthPct:85};
      const r=div.getBoundingClientRect();
      const topPct=Math.max(1.5,Math.min(92,((r.top-sheetRect.top)/sheetRect.height)*100));
      const pill=el('div',{class:'pdf-page-float-pill',data:{floatKind:kind,floatNum:String(num)},style:`top:calc(${topPct.toFixed(2)}% - 24px);right:8px;max-width:calc(100% - 16px)`},
        el('span',{class:'fp-lbl',text:(kind==='table'?'Tabelle ':'Abbildung ')+num}),
        button('1-sp.',null,{data:{setSpan:'1'},'aria-pressed':String(info.span===1),title:'1-spaltig platzieren'}),
        button('2-sp.',null,{data:{setSpan:'2'},'aria-pressed':String(info.span===2),title:'2-spaltig (volle Breite)'}),
        el('span',{class:'fp-sep'}),
        button('Oben',null,{data:{setPos:'t'},'aria-pressed':String(info.position==='t'),title:'Oben platzieren ([t])'}),
        button('Unten',null,{data:{setPos:'b'},'aria-pressed':String(info.position==='b'),title:'Unten platzieren ([b])'}),
        el('span',{class:'fp-sep'}),
        el('button',{type:'button',class:'pdf-pill-resize-handle',text:'⤡',data:{floatKind:kind,floatNum:String(num),widthPct:String(info.widthPct)},title:'Ziehen nach rechts/links, um Größe direkt anzupassen','aria-label':(kind==='table'?'Tabelle ':'Abbildung ')+num+' durch Ziehen skalieren'}));
      sheet.append(pill);
    }
  });

  async function compileAndShowRealPdf(opts={}){
    const pane=ensurePdfPaneStructure();
    if(!pane)return;
    const seq=++pdfCompileSeq;
    livePreviewMode=false;
    window.manuscriptLivePreviewActive=false;
    window.manuscriptPdfCompiling=true;
    const refreshBtn=$('#pdf-refresh-btn');
    const updateBtn=$('#update');
    if(refreshBtn){refreshBtn.disabled=true;refreshBtn.textContent='Kompiliere …';}
    if(updateBtn)updateBtn.disabled=true;
    const rawTpl=(opts.template!==undefined?opts.template:(activeTemplateId||$('#word-page-layout')?.value||''))||'';
    const tpl=rawTpl.startsWith('current:')?'':rawTpl;
    if(tpl)window.manuscriptActiveTemplateId=tpl;
    const mdpiSel=$('#mdpi-journal-select');
    if(mdpiSel)mdpiSel.hidden=(tpl!=='mdpi');
    const journalOpt=opts.journalOption!==undefined?opts.journalOption:(tpl==='mdpi'?(window.manuscriptMdpiJournal||mdpiSel?.value||'journal'):'');
    const cols=opts.columns||(activeColumnsOverride||detectColumns(editor.value));
    syncColumnsUi(cols);
    const compileLabel=tpl
      ? `Natives Verlags-PDF wird erstellt (${activeTemplateLabel||tpl}) …`
      : (hasLocalLatex ? 'Natives LaTeX-PDF wird erstellt …' : 'A4-Vorschau-PDF wird erstellt …');
    window.manuscriptSetPdfCompilingState?.(true,compileLabel);
    hint(compileLabel);
    try{
      if(tpl){
        const compileFn=window.manuscriptCompileTemplatePreview;
        const preview=compileFn
          ? await compileFn({text:editor.value,template:tpl,columns:cols,journalOption:journalOpt||undefined,persistPreview:true},'compile-template-pdf',activeTemplateLabel||tpl)
          : await post('/project/template-preview',{text:editor.value,template:tpl,columns:cols,journalOption:journalOpt||undefined,persistPreview:true},'compile-template-pdf');
        if(seq!==pdfCompileSeq)return;
        window.manuscriptHideBuildError?.();
        activeTemplateToken=preview.token||'';
        activeTemplateCompiledState={token:activeTemplateToken,template:tpl,journalOption:preview.journalOption||journalOpt,text:editor.value};
        window.manuscriptActiveTemplatePreviewToken=activeTemplateToken;
        if(preview.title)activeTemplateLabel=preview.title;
        if(preview.columns)syncColumnsUi(preview.columns);
        window.manuscriptPdfCompiling=false;
        await ctx.showPdf(preview.token,ctx.scoped('/project/template.pdf?v='+encodeURIComponent(preview.token)),true);
        if(seq!==pdfCompileSeq)return;
        const engNote=preview.engine?` · ${preview.engine}`:'';
        const jNote=preview.journalOption?` · ${preview.journalOption}`:'';
        hint('PDF aktuell · '+(preview.title||tpl)+' ('+(preview.columns||cols)+'-spaltig'+engNote+jNote+')'+(preview.bibliographyWarnings?.length?' · Literaturverzeichnis prüfen: '+preview.bibliographyWarnings.join(' / '):''));
      }else{
        activeTemplateToken='';
        activeTemplateCompiledState=null;
        window.manuscriptActiveTemplatePreviewToken='';
        const compiled=window.manuscriptCompileUpdate
          ? await window.manuscriptCompileUpdate({text:editor.value,columns:cols},'compile-pdf','Manuskript')
          : await post('/update',{text:editor.value,columns:cols},'compile-pdf');
        if(seq!==pdfCompileSeq)return;
        window.manuscriptHideBuildError?.();
        if(compiled.templateLabel)activeTemplateLabel=compiled.templateLabel;
        if(compiled.columns)syncColumnsUi(compiled.columns);
        const revKey=String(compiled?.revision||compiled?.token||Date.now());
        const pdfUrl=compiled?.token?ctx.scoped('/project/template.pdf?v='+encodeURIComponent(compiled.token)):ctx.scoped('/preview.pdf?v='+encodeURIComponent(revKey));
        window.manuscriptPdfCompiling=false;
        await ctx.showPdf(compiled?.token||revKey,pdfUrl,true);
        if(seq!==pdfCompileSeq)return;
        hint(compiled?.message||'PDF aktuell');
      }
      initialPdfLoaded=true;
    }catch(error){
      if(error?.cancelled)return;
      if(seq===pdfCompileSeq){
        window.manuscriptSetPdfCompilingState?.(false);
        activeTemplateToken='';
        activeTemplateCompiledState=null;
        window.manuscriptActiveTemplatePreviewToken='';
        hint(error.message||'PDF-Erstellung fehlgeschlagen.');
        window.manuscriptShowBuildError?.({...(error.data||{}),message:error.message,template:tpl});
      }
    }finally{
      if(seq===pdfCompileSeq && (!window.manuscriptGetCompileSeq || window.__manuscriptCompileSeq===window.manuscriptGetCompileSeq())){
        window.manuscriptPdfCompiling=false;
        window.manuscriptSetPdfCompilingState?.(false);
        if(refreshBtn){refreshBtn.disabled=false;refreshBtn.textContent='Aktualisieren';}
        if(updateBtn)updateBtn.disabled=false;
      }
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

  async function ensureInitialPdf(){
    const pane=ensurePdfPaneStructure();
    syncColumnsUi();
    if(initialPdfLoaded||livePreviewMode||!healthKnown)return;
    initialPdfLoaded=true;
    const hasRawUnicode=/[\u00B1\u00B5\u00B7\u00D7\u0370-\u03FF\u1D400-\u1D7FF\u2013\u2014\u2018-\u201D\u2212\u2260\u2264\u2265]/.test(editor.value||'');
    try{
      const st=await get('/status');
      if(st?.pdf_ready && (!hasLocalLatex || !st?.stale) && !hasRawUnicode){
        const rev=String(st.revision||Date.now());
        await ctx.showPdf(rev,ctx.scoped('/preview.pdf?v='+encodeURIComponent(rev)),true);
        return;
      }
    }catch(err){
      console.warn('[PDF] Initial PDF load failed:', err);
    }
    if(editor.value){
      await compileAndShowRealPdf();
      const publisherTpl=activeTemplateId && !String(activeTemplateId).startsWith('current:');
      if(!publisherTpl && pane?.sheets && !pane.sheets.querySelector('.sheet, .pdf-page, canvas')){
        livePreviewMode=true;
        window.manuscriptLivePreviewActive=true;
        syncColumnsUi();
        await renderLivePreview(currentPdfColumns(),activeTemplateId);
      }
    }else{
      initialPdfLoaded=false;
    }
  }

  let healthKnown=false;
  get('/health').then(h=>{
    hasLocalLatex=Boolean(h?.native_tex ?? (h?.compiler&&h.compiler!=='prebuilt'&&h.compiler!=='built-in-pdf'));
    const ver=String(h?.git||h?.revision||h?.compiler_stamp||'').replace(/^.*-/,'');
    const short=ver.slice(0,12);
    if(short){
      const pane=ensurePdfPaneStructure();
      let chip=document.getElementById('build-ver-chip');
      if(!chip){
        chip=el('span',{id:'build-ver-chip',class:'build-ver-chip',title:'Server-Stand dieser Cloud-Run-Instanz'});
        pane?.bar?.append?.(chip);
      }
      if(chip)chip.textContent='Build '+short;
    }
    healthKnown=true;
    ensureInitialPdf();
  }).catch(()=>{
    healthKnown=true;
    ensureInitialPdf();
  });

  function scheduleLivePreview(){
    if(!healthKnown)return;
    if(!initialPdfLoaded&&editor.value&&!livePreviewMode){
      ensureInitialPdf();
      return;
    }
    if(!livePreviewMode)return;
    clearTimeout(livePreviewTimer);
    livePreviewTimer=setTimeout(()=>renderLivePreview(currentPdfColumns(),activeTemplateId),450);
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
    templateSwitchLockUntil=Date.now()+1800;
    ++livePreviewTicket;
    ++pdfCompileSeq;
    activeTemplateId=detail.template||'';
    window.manuscriptActiveTemplateId=activeTemplateId;
    activeTemplateLabel=detail.title||'';
    activeTemplateToken=detail.token||'';
    const mdpiSel=$('#mdpi-journal-select');
    if(mdpiSel){
      mdpiSel.hidden=(activeTemplateId!=='mdpi');
      if(detail.journalOption&&[...mdpiSel.options].some(o=>o.value===detail.journalOption)){
        mdpiSel.value=detail.journalOption;
        window.manuscriptMdpiJournal=detail.journalOption;
      }
    }
    activeColumnsOverride=detail.columns?Number(detail.columns):0;
    window.manuscriptPdfColumnsOverride=activeColumnsOverride;
    livePreviewMode=false;
    window.manuscriptLivePreviewActive=false;
    const nextCols=activeColumnsOverride||detectColumns(editor.value);
    const jOpt=activeTemplateId==='mdpi'?(detail.journalOption||window.manuscriptMdpiJournal||mdpiSel?.value||'journal'):'';
    activeTemplateCompiledState=activeTemplateToken?{token:activeTemplateToken,template:activeTemplateId,journalOption:jOpt,text:editor.value}:null;
    syncColumnsUi(nextCols);
    if(detail.token){
      ctx.showPdf(detail.token,ctx.scoped('/project/template.pdf?v='+encodeURIComponent(detail.token)),true).catch(err=>{
        hint(err?.message||'PDF-Vorschau konnte nicht geladen werden.');
      });
    }else if(!detail.applied){
      compileAndShowRealPdf({template:activeTemplateId,columns:nextCols});
    }
  });
  document.addEventListener('manuscript-template-error',()=>{
    activeTemplateToken='';
    activeTemplateCompiledState=null;
    window.manuscriptActiveTemplatePreviewToken='';
  });
  document.addEventListener('manuscript-open-side-tab',ev=>{
    const tab=ev?.detail;
    if(tab)side.show(tab);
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
    const aside=el('aside',{id:'side','aria-label':'Dokument-Werkzeuge und Schnellleiste'});
    const drawer=el('div',{class:'side-drawer'});
    const drawerHead=el('div',{class:'side-drawer-head'});
    const drawerTitle=el('strong',{class:'side-drawer-title',text:'Kommentare'});
    const subTabsRow=el('div',{class:'side-subtabs',role:'tablist','aria-label':'Änderungen, Aufgaben und Team',hidden:true});
    const aiSettings=el('div',{class:'side-ai-settings',role:'group','aria-label':'KI-Einstellungen',hidden:true});
    const body=el('div',{class:'side-body'});
    const names={outline:'Gliederung',notes:'Kommentare',tasks:'Aufgaben',talk:'Team',changes:'Änderungen',review:'Prüfung',chat:'KI'};
    const collabKeys=['changes','tasks','talk'];
    const tabButtons={},badges={},bodies={};
    for(const [key,label] of Object.entries(names)){
      badges[key]=el('span',{class:'badge'});
      bodies[key]=el('section',{class:'panel',hidden:true});
      body.append(bodies[key]);
      if(collabKeys.includes(key)){
        tabButtons[key]=button(label,()=>show(key),{role:'tab',data:{sideKey:key}});
        tabButtons[key].append(badges[key]);
        subTabsRow.append(tabButtons[key]);
      }
    }
    const closeBtn=el('button',{type:'button',id:'side-toggle',class:'side-close-btn',title:'Bereich schließen','aria-label':'Bereich schließen',onclick:()=>close()});
    closeBtn.innerHTML='<svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M4 4l8 8M12 4l-8 8"/></svg>';
    drawerHead.append(drawerTitle,subTabsRow,aiSettings,closeBtn);
    drawer.append(drawerHead,body);

    // Live Section Outline panel inside #side (works identically in Normal & Focus View)
    const outlineFilter=el('input',{type:'search',class:'side-outline-filter',placeholder:'Abschnitte filtern …','aria-label':'Abschnitte filtern'});
    const outlineList=el('div',{class:'side-outline-list'});
    const jumpToOutlineItem=(it,btnEl)=>{
      outlineList.querySelectorAll('.side-outline-item[aria-current="true"]').forEach(n=>n.removeAttribute('aria-current'));
      btnEl?.setAttribute('aria-current','true');
      const norm=s=>String(s||'').replace(/\s+/g,' ').trim().toLowerCase();
      const stripNum=s=>norm(s).replace(/^[a-z]?\d+(?:\.\d+)*\.?\s+/,'');
      const targetNorm=norm(it.title);
      const scrollContainerTo=(elNode)=>{
        const prose=$('#word-prose');
        const pane=prose?.closest('.source-pane');
        const scroller=(prose&&prose.scrollHeight>prose.clientHeight+4)?prose:pane;
        if(!scroller){
          elNode.scrollIntoView({behavior:'auto',block:'start'});
          return;
        }
        const alignNow=()=>{
          const sRect=scroller.getBoundingClientRect();
          const eRect=elNode.getBoundingClientRect();
          const delta=(eRect.top-sRect.top)-64;
          if(Math.abs(delta)>4){
            scroller.scrollTop=Math.max(0,Math.round(scroller.scrollTop+delta));
          }
        };
        alignNow();
        requestAnimationFrame(()=>{
          alignNow();
          requestAnimationFrame(alignNow);
        });
        setTimeout(alignNow,120);
      };
      const scrollWordHeading=()=>{
        const prose=$('#word-prose');
        if(!prose||prose.hidden)return false;
        const headings=[...prose.querySelectorAll('h1,h2,h3,h4,h5,h6,[data-block-kind="heading"],.word-heading')];
        // 1) Exact source-offset match among headings
        let hit=headings.find(n=>{
          const ds=Number(n.dataset?.start),de=Number(n.dataset?.end);
          return Number.isFinite(ds)&&Number.isFinite(de)&&it.titleStart>=ds&&it.titleStart<=de;
        });
        // 2) Exact heading title match (respecting duplicate title occurrence index)
        if(!hit){
          const exactMatches=headings.filter(n=>{
            const full=norm(n.textContent);
            const plain=stripNum(n.textContent);
            return plain===targetNorm||full===targetNorm||(it.num&&full===norm(`${it.num} ${it.title}`));
          });
          if(exactMatches.length){
            hit=exactMatches[Math.min(it.occIdx||0,exactMatches.length-1)];
          }
        }
        // 3) Partial fallback among headings
        if(!hit&&targetNorm.length>=4){
          hit=headings.find(n=>stripNum(n.textContent).includes(targetNorm));
        }
        if(!hit)return false;
        scrollContainerTo(hit);
        hit.classList.remove('outline-jump-flash');
        void hit.offsetWidth;
        hit.classList.add('outline-jump-flash');
        setTimeout(()=>hit.classList.remove('outline-jump-flash'),1400);
        return true;
      };
      const scrollPdfHeading=()=>{
        const pagesEl=$('#pages');
        if(!pagesEl||pagesEl.hidden||pagesEl.offsetParent===null)return;
        const pdfNodes=[...pagesEl.querySelectorAll('.live-preview-sheet h1,.live-preview-sheet h2,.live-preview-sheet h3,.live-preview-sheet h4,.textLayer span')];
        const hit=pdfNodes.find(n=>{
          const plain=stripNum(n.textContent);
          return plain.length>=3&&(plain===targetNorm||(targetNorm.length>=6&&plain.includes(targetNorm)));
        });
        if(hit){
          const pRect=pagesEl.getBoundingClientRect();
          const hRect=hit.getBoundingClientRect();
          const nextTop=Math.max(0,Math.round(pagesEl.scrollTop+(hRect.top-pRect.top)-64));
          try{pagesEl.scrollTo({top:nextTop,behavior:'smooth'});}catch{pagesEl.scrollTop=nextTop;}
        }
      };
      if(wordMode()){
        const scrolledDirectly=scrollWordHeading();
        if(!scrolledDirectly){
          const ok=typeof window.manuscriptJumpToRange==='function'
            ?window.manuscriptJumpToRange(it.titleStart,it.titleEnd,'style',it.title)
            :false;
          if(!ok)reveal(it.titleStart,it.titleEnd);
        }
      }else if(typeof window.manuscriptJumpToRange==='function'){
        window.manuscriptJumpToRange(it.titleStart,it.titleEnd,'style',it.title);
      }else{
        reveal(it.titleStart,it.titleEnd);
      }
      scrollPdfHeading();
    };
    const renderSideOutline=()=>{
      const src=String(editor?.value||'');
      const q=outlineFilter.value.trim().toLowerCase();
      const re=/\\(part|chapter|section|subsection|subsubsection)\*?(?:\[[^\]]*\])?\{([^}]*)\}/g;
      const items=[];
      const seenTitles=new Map();
      let m;
      let s1=0,s2=0,s3=0;
      while((m=re.exec(src))){
        const lvl=m[1];
        const rawInner=m[2];
        const rawTitle=rawInner.replace(/\\[a-zA-Z]+\*?(?:\[[^\]]*\])?\{([^}]*)\}/g,'$1').replace(/[{}~]/g,' ').replace(/\s+/g,' ').trim();
        if(!rawTitle)continue;
        let num='';
        if(lvl==='section'){s1++;s2=0;s3=0;num=`${s1}`;}
        else if(lvl==='subsection'){s2++;s3=0;num=`${s1}.${s2}`;}
        else if(lvl==='subsubsection'){s3++;num=`${s1}.${s2}.${s3}`;}
        const titleKey=rawTitle.toLowerCase();
        const occIdx=seenTitles.get(titleKey)||0;
        seenTitles.set(titleKey,occIdx+1);
        if(q&&!titleKey.includes(q)&&!num.includes(q))continue;
        const braceIdx=m[0].lastIndexOf('{');
        const titleStart=braceIdx>=0?m.index+braceIdx+1:m.index;
        const titleEnd=braceIdx>=0?titleStart+rawInner.length:m.index+m[0].length;
        items.push({lvl,num,title:rawTitle,occIdx,pos:m.index,len:m[0].length,titleStart,titleEnd});
      }
      outlineList.replaceChildren();
      if(!items.length){
        outlineList.append(el('p',{class:'empty',text:q?'Kein passender Abschnitt gefunden.':'Noch keine Abschnitte (\\section) im Manuskript.'}));
        return;
      }
      for(const it of items){
        const btn=el('button',{type:'button',class:'side-outline-item','data-level':it.lvl},
          el('span',{class:'so-num',text:it.num||'·'}),
          el('span',{class:'so-title',text:it.title}));
        btn.addEventListener('click',()=>jumpToOutlineItem(it,btn));
        outlineList.append(btn);
      }
    };
    outlineFilter.addEventListener('input',renderSideOutline);
    bodies.outline.append(
      el('div',{class:'side-outline-head'},outlineFilter),
      outlineList
    );

    // Unified sleek right quick-rail (~50px, inspired by Reading Mode mini-bar)
    const quickRail=el('nav',{id:'quick-rail','aria-label':'Schnellleiste'});
    const qrButtons={};
    const qrBadges={};
    const makeQrBtn=(id,label,svgBody,title,onclick,opts={})=>{
      const b=el('button',{type:'button',id,class:'qr-btn'+(opts.class?' '+opts.class:''),title,'aria-label':opts.ariaLabel||title,'aria-pressed':'false',onclick});
      const ico=el('span',{class:'qr-ico','aria-hidden':'true'});
      ico.innerHTML=`<svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round">${svgBody}</svg>`;
      const lbl=el('span',{class:'qr-lbl',text:label});
      b.append(ico,lbl);
      if(opts.badgeKey){
        const bd=el('span',{class:'qr-badge'});
        qrBadges[opts.badgeKey]=bd;
        b.append(bd);
      }
      return b;
    };
    const toggleDrawerKey=key=>{
      if(open&&((key==='changes'&&collabKeys.includes(current))||current===key)){
        close();
      }else{
        show(key);
      }
    };
    qrButtons.outline=makeQrBtn('qr-outline-btn','Gliederung','<path d="M3 4h10M5.5 8h7.5M5.5 12h7.5M3 8h.01M3 12h.01"/>','Gliederung & Abschnitte',()=>toggleDrawerKey('outline'));
    qrButtons.notes=makeQrBtn('qr-notes-btn','Kommentare','<path d="M2.5 3.5h11v7.5H7l-3 2.5V11H2.5z"/>','Kommentare',()=>toggleDrawerKey('notes'),{badgeKey:'notes'});
    qrButtons.changes=makeQrBtn('qr-changes-btn','Änderungen','<path d="M3 5.5h8.5M9 3l2.5 2.5L9 8M13 10.5H4.5M7 8l-2.5 2.5L7 13"/>','Änderungen, Aufgaben & Team',()=>toggleDrawerKey('changes'),{badgeKey:'changes'});
    qrButtons.review=makeQrBtn('qr-review-btn','Prüfung','<path d="M3 8.5l3.2 3.2L13 4.8"/>','Schreibprüfung',()=>toggleDrawerKey('review'),{badgeKey:'review'});
    qrButtons.chat=makeQrBtn('qr-chat-btn','KI','<path d="M8 2.2l1.4 3.9 3.9 1.4-3.9 1.4L8 12.8l-1.4-3.9-3.9-1.4 3.9-1.4z"/>','KI-Assistent und Chat',()=>toggleDrawerKey('chat'));

    const qrFocusToggle=makeQrBtn('qr-focus-mode-btn','Fokus','<circle cx="8" cy="8" r="5.2"/><circle cx="8" cy="8" r="2"/>','Fokus-Ansicht umschalten (Alt+Umschalt+L)',()=>toggleReadingMode(),{class:'qr-util'});
    const qrParaDimBtn=makeQrBtn('rm-focus-btn','Absatz','<path d="M3 4h10" opacity=".4"/><path d="M2.5 8h11" stroke-width="1.9"/><path d="M3 12h10" opacity=".4"/>','Absatz-Fokus ein-/ausschalten',()=>{
      readingFocusRuler=!readingFocusRuler;
      document.body.classList.toggle('reading-focus-soft',readingModeActive&&readingFocusRuler);
      qrParaDimBtn.setAttribute('aria-pressed',String(readingFocusRuler));
    },{class:'qr-util qr-focus-only'});
    const qrDesignBtn=makeQrBtn('rm-design-btn','Ansicht','<circle cx="8" cy="8" r="5.5"/><path d="M8 2.5a5.5 5.5 0 0 1 0 11z" fill="currentColor" stroke="none"/>','Darstellung, Helligkeit & barrierearme Ansicht',()=>{
      readingDesignPopover.hidden=!readingDesignPopover.hidden;
      qrDesignBtn.setAttribute('aria-expanded',String(!readingDesignPopover.hidden));
    },{class:'qr-util'});
    const qrExitFocusBtn=makeQrBtn('rm-exit-btn','Beenden','<path d="M4 4l8 8M12 4l-8 8"/>','Fokus-Ansicht beenden (Esc)',()=>toggleReadingMode(false),{class:'qr-util qr-focus-only qr-exit'});

    quickRail.append(
      el('div',{class:'qr-group'},qrButtons.outline,qrButtons.notes,qrButtons.changes,qrButtons.review,qrButtons.chat),
      el('div',{class:'qr-sep','aria-hidden':'true'}),
      el('div',{class:'qr-group qr-bottom'},qrFocusToggle,qrParaDimBtn,qrDesignBtn,qrExitFocusBtn)
    );

    aside.append(drawer,quickRail);
    main.after(aside);

    // Sync badge text from legacy side.badges.* to quick-rail icons automatically
    const syncQrBadges=()=>{
      const numVal=k=>Number.parseInt(String(badges[k]?.textContent||'').trim(),10)||0;
      if(qrBadges.notes)qrBadges.notes.textContent=badges.notes?.textContent?.trim()||'';
      if(qrBadges.review)qrBadges.review.textContent=badges.review?.textContent?.trim()||'';
      if(qrBadges.changes){
        const total=numVal('changes')+numVal('tasks')+numVal('talk');
        qrBadges.changes.textContent=total>0?String(total):'';
      }
    };
    const badgeObs=new MutationObserver(syncQrBadges);
    for(const b of Object.values(badges))badgeObs.observe(b,{childList:true,characterData:true,subtree:true});

    let current=localStorage.getItem('shell-side')||'notes';
    if(!names[current])current='notes';
    let open=localStorage.getItem('shell-side-open')==='1';
    function paint(){
      aside.dataset.open=String(open);
      document.body.classList.toggle('side-is-closed',!open);
      const isCollab=collabKeys.includes(current);
      const isAi=current==='chat';
      drawerTitle.hidden=isCollab||isAi;
      subTabsRow.hidden=!isCollab;
      aiSettings.hidden=!isAi;
      if(!isCollab)drawerTitle.textContent=names[current]||'';
      for(const key of Object.keys(names)){
        bodies[key].hidden=key!==current;
        if(tabButtons[key])tabButtons[key].setAttribute('aria-selected',String(open&&key===current));
      }
      qrButtons.outline.setAttribute('aria-pressed',String(open&&current==='outline'));
      qrButtons.notes.setAttribute('aria-pressed',String(open&&current==='notes'));
      qrButtons.changes.setAttribute('aria-pressed',String(open&&isCollab));
      qrButtons.review.setAttribute('aria-pressed',String(open&&current==='review'));
      qrButtons.chat.setAttribute('aria-pressed',String(open&&current==='chat'));
      if(open&&current==='outline')renderSideOutline();
    }
    function show(key){
      if(!names[key])return;
      current=key;open=true;
      localStorage.setItem('shell-side',key);
      localStorage.setItem('shell-side-open','1');
      paint();
      document.dispatchEvent(new CustomEvent('shell-side',{detail:key}));
    }
    function close(){
      open=false;
      localStorage.setItem('shell-side-open','0');
      paint();
      document.dispatchEvent(new CustomEvent('shell-side',{detail:''}));
    }
    function toggle(){
      open=!open;
      localStorage.setItem('shell-side-open',open?'1':'0');
      paint();
      document.dispatchEvent(new CustomEvent('shell-side',{detail:open?current:''}));
    }
    editor?.addEventListener('input',()=>{if(open&&current==='outline')renderSideOutline();});
    document.addEventListener('manuscript-layout-rendered',()=>{if(open&&current==='outline')renderSideOutline();});
    paint();
    return {show,close,toggle,bodies,badges,aiSettings,quickRail,qrFocusToggle,qrParaDimBtn,qrDesignBtn,get current(){return open?current:'';}};
  })();

  // Barrierearme HTML- & MathML-Ansicht (WCAG 2.2 AA alternative view next to PDF)
  async function openAccessibleHtmlPreview(){
    document.getElementById('accessible-html-dialog')?.remove();
    const dlg=el('dialog',{id:'accessible-html-dialog',class:'a11y-html-dialog','aria-labelledby':'a11y-html-title'});
    const bodyBox=el('div',{class:'a11y-html-body',text:'Barrierearme HTML- & MathML-Ansicht wird erstellt …'});
    const statsBar=el('p',{class:'muted',role:'status'});
    dlg.append(
      el('div',{class:'panel-head'},
        el('h2',{id:'a11y-html-title',text:'Barrierearme HTML- & MathML-Ansicht'}),
        el('div',{style:'display:flex;gap:6px'},
          button('Aktualisieren',()=>loadHtml()),
          button('Schließen',()=>dlg.close(),{class:'primary'}))),
      el('p',{class:'muted',style:'margin:0 0 8px;font-size:12px',text:'Semantische Bildschirmansicht für Screenreader & Zoom (Überschriften h1–h4, Tabellen mit Kopfzellen <th scope>, Abbildungs-Alternativtexte und MathML-Formeln). LaTeX-Quelltext und Exportformat bleiben unverändert.'}),
      statsBar,
      bodyBox);
    document.body.append(dlg);
    dlg.addEventListener('close',()=>dlg.remove());
    dlg.showModal();
    async function loadHtml(){
      try{
        const res=await post('/project/accessible-html',{text:editor.value,language:document.documentElement.lang||'de'});
        bodyBox.innerHTML=res.html||'<p>Kein Inhalt gefunden.</p>';
        const st=res.stats||{};
        statsBar.textContent=`Struktur: ${st.sections||0} Abschnitte · ${st.tables||0} Tabellen (mit <th>) · ${st.figures||0} Abbildungen · ${st.equations||0} MathML-Gleichungen`;
      }catch(err){
        bodyBox.textContent=err.message||'Ansicht konnte nicht geladen werden.';
      }
    }
    loadHtml();
  }

  // KI-Chat: the existing chat moves into the panel; free and own services can be connected here.
  const chat=$('#ai-chat');
  let lastConnSnapshot=null;
  const refreshModelsEverywhere=async()=>{
    try{
      await Promise.all([
        ctx.loadModels?.(),
        ctx.paintGitHub?.(),
      ]);
    }catch{}
    await refreshConnectionsBadge();
    await refreshUploadsBadge();
    updateStatusAiChip();
  };
  if(chat){
    chat.hidden=false;side.bodies.chat.append(chat);

    const modelSel=$('#ai-model');
    const modelLabel=modelSel?.closest('label');
    const ctxRow=$('#ai-context-row');
    const manageConnBtn=button('Verbinden',()=>openConnectionsHub('ai'),{id:'side-ai-conn-btn',title:'KI-Modelle verbinden oder wechseln'});
    if(modelSel&&modelLabel&&ctxRow){
      modelLabel.replaceChildren(el('span',{text:'Modell'}),modelSel);
      side.aiSettings.append(modelLabel,manageConnBtn,ctxRow);
    }

    const privacyWrap=$('#ai-privacy-optin');
    if(privacyWrap)privacyWrap.hidden=true;
    const googleChkWrap=$('#ai-chat-google-search')?.closest('label');
    if(googleChkWrap)googleChkWrap.hidden=true;
    const statusButton=$('#ai-chat-status');
    if(statusButton)statusButton.hidden=true;

    // Unified Proactive Assistant Strip (reads all editor features + optional deep AI analysis)
    const dismissedProactive=new Set();
    let proactiveCollapsed=false;
    let proactiveLoading=false;
    let proactiveRefreshPending=false;
    let proactiveRefreshTimer;
    let proactiveItems=[];
    const proactiveCountEl=el('span',{class:'ai-proactive-count',text:''});
    const proactiveToggleBtn=button('▾',()=>{
      proactiveCollapsed=!proactiveCollapsed;
      proactiveToggleBtn.textContent=proactiveCollapsed?'▸':'▾';
      proactiveToggleBtn.setAttribute('aria-expanded',String(!proactiveCollapsed));
      proactiveList.hidden=proactiveCollapsed;
    },{class:'quiet ai-proactive-toggle','aria-label':'Proaktive Hinweise ein- oder ausklappen','aria-expanded':'true'});
    const proactiveAiBtn=button('KI-Analyse',()=>loadProactiveInsights(true),{
      id:'ai-proactive-run-btn',
      class:'ai-proactive-run',
      title:'Aktives KI-Modell liest das Manuskript und gibt proaktive Hinweise',
    });
    const proactiveList=el('div',{class:'ai-proactive-list'});
    const proactiveStrip=el('section',{id:'ai-proactive-strip',class:'ai-proactive-strip','aria-label':'Proaktiver Manuskript-Assistent'},
      el('div',{class:'ai-proactive-head'},
        el('div',{class:'ai-proactive-title-wrap'},
          el('span',{class:'ai-proactive-title',text:'Assistent'}),
          proactiveCountEl
        ),
        el('div',{class:'ai-proactive-head-actions'},proactiveAiBtn,proactiveToggleBtn)
      ),
      proactiveList
    );
    const chatLogEl=$('#ai-chat-log');
    const chatPanel=el('div',{id:'ai-tab-panel-chat',class:'ai-tab-panel',role:'tabpanel','aria-labelledby':'ai-tab-chat'});
    const assistantPanel=el('div',{id:'ai-tab-panel-assistant',class:'ai-tab-panel',role:'tabpanel','aria-labelledby':'ai-tab-assistant'},proactiveStrip);
    const selectionTools=el('details',{class:'ai-selection-actions'},el('summary',{text:'Markierte Passage bearbeiten'}),
      button('Formulierungen vergleichen',()=>$('#open-style')?.click()),button('Beleg suchen',()=>searchSources()),
      button('Zur Passage fragen',()=>{const sel=getLiveSelection();const quote=typeof sel==='string'?sel:sel?.text||sel?.quote||(sel?.source?.slice(sel.start,sel.end))||'';
        if(!quote.trim()){hint('Markiere zuerst eine Passage im Manuskript.');return;}
        side.show('chat');const box=$('#ai-chat-text');if(box){box.value='Zur markierten Passage „'+quote+'“\n\nMeine Frage: ';box.focus();}}));
    assistantPanel.append(selectionTools);

    const panels={assistant:assistantPanel,chat:chatPanel};
    const selectAiTab=(key,{focus=false}={})=>{
      for(const [name,tab] of Object.entries(aiTabs)){
        const active=name===key;
        tab.setAttribute('aria-selected',String(active));
        tab.tabIndex=active?0:-1;
        panels[name].hidden=!active;
      }
      if(focus)aiTabs[key].focus();
    };
    const aiTabs=Object.fromEntries([['assistant','KI-Assistent'],['chat','Chat']].map(([key,label])=>[
      key,button(label,()=>selectAiTab(key),{id:'ai-tab-'+key,role:'tab','aria-controls':'ai-tab-panel-'+key}),
    ]));
    const assistantBadge=el('span',{class:'ai-proactive-count','aria-hidden':'true'});
    aiTabs.assistant.append(assistantBadge);
    const tabList=el('div',{class:'ai-tab-list',role:'tablist','aria-label':'KI in der Seitenleiste'},...Object.values(aiTabs));
    tabList.addEventListener('keydown',event=>{
      const current=Object.keys(aiTabs).find(key=>aiTabs[key]===event.target);
      if(!current||!['ArrowLeft','ArrowRight','Home','End'].includes(event.key))return;
      event.preventDefault();
      const next=event.key==='Home'?'assistant':event.key==='End'?'chat':current==='chat'?'assistant':'chat';
      selectAiTab(next,{focus:true});
    });
    if(chatLogEl){
      chatLogEl.before(tabList,assistantPanel,chatPanel);
      while(chatPanel.nextSibling)chatPanel.append(chatPanel.nextSibling);
    }
    selectAiTab('chat');

    const renderProactiveInsights=(items,note='')=>{
      const visible=(Array.isArray(items)?items:[]).filter(it=>it&&!dismissedProactive.has(it.id));
      const count=visible.length?String(visible.length):'';
      proactiveCountEl.textContent=count;
      assistantBadge.textContent=count;
      proactiveList.replaceChildren();
      if(note){
        proactiveList.append(el('p',{class:'ai-proactive-note',text:note}));
      }
      if(!visible.length){
        proactiveList.append(el('p',{class:'ai-proactive-empty',text:'Die lokale Prüfung hat noch keine Hinweise. „KI-Analyse“ prüft das Manuskript mit dem verbundenen Modell.'}));
        return;
      }
      for(const item of visible){
        const card=el('article',{class:'ai-proactive-card','data-insight-id':item.id||''},
          el('div',{class:'ai-proactive-card-top'},
            el('span',{class:'ai-proactive-cat',text:item.category||'Hinweis'}),
            button('×',()=>{
              if(item.id)dismissedProactive.add(item.id);
              renderProactiveInsights(proactiveItems);
            },{class:'quiet ai-proactive-dismiss','aria-label':'Hinweis ausblenden',title:'Ausblenden'})
          ),
          el('div',{class:'ai-proactive-card-title',text:item.title||''}),
          el('p',{class:'ai-proactive-card-body',text:item.body||''}),
          el('div',{class:'ai-proactive-card-actions'},
            item.qaTab?button('Befunde ansehen',()=>window.manuscriptOpenDockedReview?.('manuscript'),{class:'ai-proactive-act'}):null,
            button('Vertiefen',()=>{
              const box=$('#ai-chat-text');
              side.show('chat');
              selectAiTab('chat');
              if(box){
                const ctxQuote=item.quote?`\n\nRelevante Passage:\n„${item.quote}“`:'';
                box.value=(item.actionPrompt||`Vertiefe diesen Punkt zu meinem Manuskript: ${item.title}.\n${item.body}`)+ctxQuote;
                box.focus();
                requestAnimationFrame(()=>{
                  $('#ai-chat-send')?.click();
                  const log=$('#ai-chat-log');
                  if(log)log.scrollTop=log.scrollHeight;
                });
              }
            },{class:'ai-proactive-act'}),
            button('Als Kommentar',()=>{
              document.dispatchEvent(new CustomEvent('manuscript-add-task',{
                detail:{
                  title:`[Assistent · ${item.category||'Hinweis'}] ${item.title||'Prüfpunkt'}`,
                  note:item.body||'',
                },
              }));
              hint('Hinweis in Aufgaben/Kommentare übernommen.');
            },{class:'quiet ai-proactive-act'})
          )
        );
        proactiveList.append(card);
      }
    };

    const loadProactiveInsights=async(useAi=false)=>{
      if(proactiveLoading){
        if(!useAi)proactiveRefreshPending=true;
        return;
      }
      proactiveLoading=true;
      if(useAi){
        proactiveAiBtn.disabled=true;
        proactiveAiBtn.textContent='Analysiert …';
        if(proactiveCollapsed){
          proactiveCollapsed=false;
          proactiveToggleBtn.textContent='▾';
          proactiveToggleBtn.setAttribute('aria-expanded','true');
          proactiveList.hidden=false;
        }
      }
      try{
        const sourceText=editor?.value||'';
        const data=await post('/api/assistant/proactive',{
          sourceText,
          reviewSummary:window.__latestReviewSummary||null,
          model:window.manuscriptAiModel?.get?.()||$('#ai-model')?.value||'',
          useAi:Boolean(useAi),
        },'assistant-proactive');
        if(sourceText!==editor?.value){proactiveRefreshPending=true;return;}
        proactiveItems=Array.isArray(data?.insights)?data.insights:[];
        const aiNote=useAi&&data?.aiError?`KI-Analyse nicht aktiv (${modelNotice(data.aiError)}) — lokale Hinweise angezeigt.`:'';
        renderProactiveInsights(proactiveItems,aiNote);
      }catch(err){
        if(useAi)renderProactiveInsights(proactiveItems,err?.message||'Analyse fehlgeschlagen.');
      }finally{
        proactiveLoading=false;
        proactiveAiBtn.disabled=false;
        proactiveAiBtn.textContent='KI-Analyse';
        if(proactiveRefreshPending){
          proactiveRefreshPending=false;
          if(side.current==='chat')void loadProactiveInsights(false);
        }
      }
    };
    window.manuscriptRefreshProactive=loadProactiveInsights;
    editor?.addEventListener('input',()=>{
      clearTimeout(proactiveRefreshTimer);
      if(side.current==='chat')proactiveRefreshTimer=setTimeout(()=>loadProactiveInsights(false),1000);
    });

    $('#ai-model')?.addEventListener('change',()=>{sessionStorage.setItem('shell-model-picked','1');});
    $('#ai-chat-text')?.addEventListener('keydown',event=>{
      if(event.key==='Enter'&&!event.shiftKey){event.preventDefault();$('#ai-chat-send')?.click();}
    });
    document.addEventListener('shell-side',async event=>{
      if(event.detail!=='chat')return;
      selectAiTab('chat');
      await refreshModelsEverywhere();
      loadProactiveInsights(false);
    });
    document.addEventListener('manuscript-models-loaded',updateStatusAiChip);
    setTimeout(()=>{
      refreshModelsEverywhere();
      loadProactiveInsights(false);
    },900);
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

  // Schreibprüfung: 5-category Grammarly-style filter + Whole-Manuscript AI Deep Check + Scientific QA Suite.
  const reviewDock=$('#review-dock');
  async function openScientificQaSuite(initialTab='rigor'){
    document.getElementById('ws-qa-suite-modal')?.remove();
    const dlg=el('dialog',{id:'ws-qa-suite-modal',class:'ws-modal ws-qa-modal'});
    const body=el('div',{class:'ws-qa-body'});
    const tabsBar=el('div',{class:'ws-pf-tabs'});
    let curTab=initialTab;
    const strictness='strict';
    let qaData=null,qualityStore=null,profile=null,decisions={};
    const decide=async(key,value)=>{try{
      if(!qualityStore)throw Error('Projektdaten sind nicht geladen.');
      const next={...decisions,[key]:value};await qualityStore.save(next);decisions=next;paint();
    }catch(error){status.textContent=error.message;body.prepend(status);}};
    const status=el('p',{class:'muted',text:'Analysiere Methodik, Zitate, Querverweise, SI-Labels, Abkürzungen, Belege, Zahlen und Roten Faden …'});
    const cleanText=v=>String(v||'').replace(/\bnullnull\b/gi,'').replace(/^(?:null|undefined)$/i,'').trim();
    const cleanDisplay=v=>typeof window.manuscriptLatexToWordDisplay==='function'?window.manuscriptLatexToWordDisplay(cleanText(v)):cleanText(v);

    const jumpTo=(start,end=start+20,type='consistency',quote='')=>{
      dlg.close();
      if(typeof window.manuscriptJumpToRange==='function'){
        window.manuscriptJumpToRange(start,Math.max(start+1,end),type,quote);
        return;
      }
      if(wordMode())shared.focusRange(start,Math.max(start+1,end),true,type);
      else{
        editor.focus({preventScroll:true});
        editor.setSelectionRange(start,Math.max(start,end));
        const line=editor.value.slice(0,start).split('\n').length;
        const lh=parseFloat(getComputedStyle(editor).lineHeight)||20;
        editor.scrollTo({top:Math.max(0,line*lh-editor.clientHeight*0.32),behavior:'smooth'});
      }
    };

    const insertFirstMention=(abbrItem)=>{
      const abbr=cleanText(abbrItem.abbr);
      if(!abbr)return;
      const start=Number(abbrItem.start)||0;
      const end=Number(abbrItem.end)||(start+abbr.length);
      const expansionInput=el('input',{type:'text',placeholder:`Vollständige Bezeichnung für ${abbr} …`,value:cleanText(abbrItem.expansion||'')});
      const subDlg=el('dialog',{class:'ws-modal',style:'max-width:460px'});
      const applyInsert=async()=>{
        const exp=expansionInput.value.trim();
        if(!exp){expansionInput.focus();return;}
        const replacement=`${exp} (${abbr})`;
        const cur=editor.value;
        let s=start,e=end;
        if(cur.slice(s,e)!==abbr){
          const re=new RegExp(`\\b${abbr.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')}\\b`);
          const docPos=cur.indexOf('\\begin{document}');
          const searchBase=docPos>=0?docPos:0;
          const m=re.exec(cur.slice(searchBase));
          if(m){s=searchBase+m.index;e=s+m[0].length;}
        }
        const next=cur.slice(0,s)+replacement+cur.slice(e);
        subDlg.close();
        await setSource(next,s+replacement.length);
        hint(`Erstbenennung „${replacement}“ an der ersten Fundstelle eingefügt.`);
        loadAudit();
      };
      subDlg.append(
        el('h3',{text:`Erstbenennung für „${abbr}“ einfügen`}),
        el('p',{class:'muted',text:`Ersetzt das erste Vorkommen von „${abbr}“ automatisch durch „Langform (${abbr})“.`} ),
        expansionInput,
        el('div',{class:'actions',style:'margin-top:12px'},
          button('Einfügen',applyInsert,{class:'primary'}),
          button('Abbrechen',()=>subDlg.close())
        )
      );
      expansionInput.addEventListener('keydown',ev=>{if(ev.key==='Enter'){ev.preventDefault();applyInsert();}});
      subDlg.addEventListener('close',()=>subDlg.remove());
      document.body.append(subDlg);
      subDlg.showModal();
      expansionInput.focus();
    };

    const loadAudit=async()=>{
      qaData=null;
      status.textContent='Analysiere Manuskript nach Peer-Review-Kriterien …';
      paint();
      try{
        [qualityStore,profile]=await Promise.all([projectStore(ctx.projectId,'quality'),projectStore(ctx.projectId,'profile')]);decisions=qualityStore.value||{};
        qaData=await post('/api/qa/manuscript-audit',{text:editor.value,strictness,profileKind:profile?.value?.kind||'Fachartikel'},'qa-audit');
        paint();
      }catch(err){
        status.textContent='Prüfung fehlgeschlagen: '+err.message;
      }
    };

    const paint=()=>{
      const defs=[
        ['overview','Prüfliste'],['intro','Einleitung'],
        ['rigor',`Methodik & Aussagekraft (${qaData?.summary?.rigorIssues||0})`],
        ['consistency',`Konsistenz & Abkürzungen (${(qaData?.summary?.missingBib||0)+(qaData?.summary?.brokenRefs||0)+(qaData?.summary?.undefinedAbbrs||0)})`],
        ['claims',`Beleg-Audit (${qaData?.summary?.unsupportedClaims||0})`],
        ['numbers',`Zahlen-Konsistenz (${qaData?.summary?.numberConflicts||0})`],
        ['redthread',`Roter Faden (${qaData?.redThread?.items?.length||0})`],
        ['deep',`KI-Tiefenprüfung`],
      ];
      tabsBar.replaceChildren(...defs.map(([id,label])=>button(label,()=>{curTab=id;paint();},{class:curTab===id?'is-active':''})));
      body.innerHTML='';
      if(!qaData){body.append(status);return;}

      if(curTab==='overview'){
        const hard=[...qaData.citations.brokenRefs,...qaData.citations.missingBibKeys];
        const heur=[...qaData.abbreviations.undefinedAbbrs,...qaData.claims];
        for(const [name,items] of [['Fehler in Verweisen und Bibliografie',hard],['Hinweise zur inhaltlichen Prüfung',heur]]){
          body.append(el('h3',{text:name+' ('+items.length+')'}));
          for(const f of items){body.append(el('article',{class:'ws-qa-card'},el('p',{text:f.message||f.reason}),el('blockquote',{text:editor.value.slice(f.start,f.end)}),button('Textstelle öffnen',()=>jumpTo(f.start,f.end,'consistency',f.excerpt))));}
        }
        for(const n of qaData.numbers.conflicts)body.append(el('article',{class:'ws-qa-card'},el('p',{text:n.message}),...[n.first,n.second].map(f=>button(f.section+' · '+f.display,()=>jumpTo(f.start,f.end,'consistency',f.display)))));
      }else if(curTab==='intro'){
        const kind=profile?.value?.kind||'Fachartikel';
        const question=({Literaturreview:'Sind Einschlusskriterien und Suchstrategie aus der Forschungsfrage abgeleitet?',Bachelorarbeit:'Ist die Frage mit dem verfügbaren Material und im vorgesehenen Umfang beantwortbar?',Masterarbeit:'Wie begründet der Forschungsstand den eigenständigen Beitrag?',Fachartikel:'Welche Daten, Stichprobe und Auswertung beantworten die Forschungsfrage?'})[kind];
        body.append(el('p',{text:kind+' · '+question}));
        if(!qaData.introduction.length)body.append(el('p',{text:'Keine Einleitung mit auswertbaren Absätzen gefunden.'}));
        for(const f of qaData.introduction){
          body.append(el('article',{class:'ws-qa-card'},el('strong',{text:f.name+' · Absatz '+f.paragraph}),el('small',{text:f.matched?' · Textsignal gefunden':' · Verbindung prüfen'}),el('blockquote',{text:f.quote}),el('p',{text:f.question}),button('Absatz öffnen',()=>jumpTo(f.start,f.end,'consistency',f.quote))));
        }
      }else if(curTab==='rigor'){
        const rigor=qaData.rigorFindings||[];
        if(!rigor.length){
          body.append(el('p',{class:'ws-state-ok',text:'Keine kritischen methodischen oder statistischen Auffälligkeiten gefunden.'}));
        }else{
          body.append(
            el('p',{class:'muted',text:`${rigor.length} konkrete Prüfpunkte (${qaData.summary?.rigorMajor||0} kritisch) – direkt anspringbar im Manuskript.`}),
            ...rigor.map(r=>el('div',{class:`ws-pf-item ${r.severity==='major'?'ws-pf-error':'ws-pf-warn'}`},
              el('div',{},
                el('strong',{text:cleanDisplay(r.title)}),
                el('div',{class:'muted',text:cleanDisplay(r.category)}),
                el('div',{class:'muted',text:cleanDisplay(r.message)})
              ),
              button('Im Text zeigen',()=>jumpTo(r.start||0,r.end||(r.start||0)+30,'consistency',cleanText(r.quote||r.title)),{class:'ws-btn-sm'})
            ))
          );
        }
      }else if(curTab==='consistency'){
        const {citations,abbreviations}=qaData;
        const cards=[];
        if(citations.missingBibKeys.length){
          cards.push(el('div',{class:'ws-qa-section'},el('h4',{text:`Fehlende .bib-Einträge (${citations.missingBibKeys.length})`}),
            ...citations.missingBibKeys.map(m=>el('div',{class:'ws-pf-item ws-pf-error'},
              el('span',{text:cleanDisplay(m.message)}),
              button('Im Text zeigen',()=>jumpTo(m.start,m.end,'consistency',m.key),{class:'ws-btn-sm'})
            ))
          ));
        }
        if(citations.brokenRefs.length){
          cards.push(el('div',{class:'ws-qa-section'},el('h4',{text:`Defekte Querverweise (${citations.brokenRefs.length})`}),
            ...citations.brokenRefs.map(b=>el('div',{class:'ws-pf-item ws-pf-error'},
              el('span',{text:cleanDisplay(b.message)}),
              button('Im Text zeigen',()=>jumpTo(b.start,b.end,'consistency',b.label),{class:'ws-btn-sm'})
            ))
          ));
        }
        if(citations.brokenSiMentions.length){
          cards.push(el('div',{class:'ws-qa-section'},el('h4',{text:`Offene SI-Verweise (${citations.brokenSiMentions.length})`}),
            ...citations.brokenSiMentions.map(s=>el('div',{class:'ws-pf-item ws-pf-warn'},
              el('span',{text:cleanDisplay(s.message)}),
              button('Im Text zeigen',()=>jumpTo(s.start,s.end,'consistency',s.mention),{class:'ws-btn-sm'})
            ))
          ));
        }
        if(abbreviations.undefinedAbbrs.length||abbreviations.usedBeforeDefinition.length){
          const list=[...abbreviations.undefinedAbbrs,...abbreviations.usedBeforeDefinition];
          cards.push(el('div',{class:'ws-qa-section'},el('h4',{text:`Abkürzungen prüfen (${list.length})`}),
            ...list.map(a=>el('div',{class:'ws-pf-item ws-pf-warn'},
              el('span',{text:cleanDisplay(a.message)}),
              el('div',{class:'tools'},
                button('Erstbenennung einfügen',()=>insertFirstMention(a),{class:'primary ws-btn-sm'}),
                button('Zeigen',()=>jumpTo(a.start,a.end,'consistency',a.abbr),{class:'ws-btn-sm'})
              )
            ))
          ));
        }
        if(citations.unusedBibKeys.length){
          cards.push(el('div',{class:'ws-qa-section'},el('h4',{text:`Unbenutzte .bib-Quellen (${citations.unusedBibKeys.length})`}),
            el('p',{class:'muted',text:citations.unusedBibKeys.slice(0,24).join(', ')+(citations.unusedBibKeys.length>24?' …':'')})
          ));
        }
        if(abbreviations.nomenclature.length){
          cards.push(el('div',{class:'ws-qa-section'},
            el('div',{class:'ws-snap-diff-head'},
              el('h4',{text:`Erkannte Nomenklatur (${abbreviations.nomenclature.length} Einträge)`}),
              button('Abkürzungsverzeichnis einfügen',async()=>{
                const pos=editor.value.indexOf('\\end{document}');
                const block='\n\n'+abbreviations.latexNomenclature+'\n\n';
                const next=pos>0?editor.value.slice(0,pos)+block+editor.value.slice(pos):editor.value+block;
                await setSource(next);
                hint('Nomenklatur / Abkürzungsverzeichnis eingefügt.');
                dlg.close();
              },{class:'primary ws-btn-sm'})
            ),
            el('div',{class:'ws-qa-nomen'},...abbreviations.nomenclature.slice(0,30).map(n=>el('div',{class:'ws-qa-nomen-row'},el('strong',{text:n.abbr}),el('span',{text:n.expansion,class:n.defined?'':'muted'}))))
          ));
        }
        if(!cards.length)cards.push(el('p',{class:'ws-state-ok',text:'Keine fehlenden Zitierschlüssel, Querverweise oder unklaren Abkürzungen gefunden.'}));
        body.append(...cards);
      }else if(curTab==='claims'){
        const evidence=qaData.evidence||qaData.claims||[];
        const unresolved=evidence.filter(item=>item.evidence==='missing'||item.missingKeys?.length);
        const items=[...unresolved,...evidence.filter(item=>!unresolved.includes(item))];
        body.append(el('p',{class:'muted',text:items.length
          ? `${unresolved.length} Aussagen ohne auflösbaren Verweis. Vorhandene Zitate zeigen, welche Quelle geprüft werden kann.`
          : 'Für die lokalen Suchmuster wurden keine passenden Aussagen erkannt. Mit der KI-Tiefenprüfung kannst du Belege auch inhaltlich prüfen.'}));
        for(const c of items){
          const linked=readingList.items().filter(r=>c.citeKeys?.includes(r.bibkey));
          const marks=linked.flatMap(r=>(r.annotations||[]).map(mark=>({r,mark})));
          const claimKey=JSON.stringify(['evidence',editor.value.slice(c.start,c.end),c.citeKeys]);
          const checked=marks.find(({r,mark})=>decisions[claimKey]===JSON.stringify([r.id,mark.id,mark.quote]));
          const label=checked?'Aussage durch Fundstelle geprüft':c.missingKeys?.length?'Zitierschlüssel fehlt':c.evidence==='citation'?'Quelle zugeordnet':c.evidence==='reference'?'Interner Verweis':'Direkter Beleg fehlt';
          body.append(el('article',{class:'ws-qa-card'},
            el('strong',{text:label}),
            el('div',{class:'ws-qa-excerpt',text:cleanDisplay(c.excerpt)}),
            el('p',{class:'muted',text:cleanDisplay(c.reason)}),
            ...marks.map(({r,mark})=>el('div',{},el('blockquote',{text:mark.quote}),button(r.title+' · S. '+mark.page,()=>{dlg.close();readingList.open(r.id,mark.page);}),button('Als Beleg bestätigen',()=>decide(claimKey,JSON.stringify([r.id,mark.id,mark.quote]))))),
            c.citeKeys?.length?el('p',{class:'muted',text:c.citeKeys.join(', ')}):null,
            el('div',{class:'tools'},
              button('Im Text zeigen',()=>jumpTo(c.start,c.end,'consistency',c.excerpt),{class:'ws-btn-sm'}),
              c.citeKeys?.length?button('Zugeordnete Quellen öffnen',()=>{dlg.close();window.manuscriptOpenReferences?.(c.citeKeys);},{class:'ws-btn-sm'}):null,
              button('Literatur suchen',()=>{dlg.close();openLiterature(c.query);},{class:'ws-btn-sm'})
            )
          ));
        }
      }else if(curTab==='numbers'){
        const {numbers}=qaData;
        body.append(el('p',{class:'muted',text:`Insgesamt ${numbers.totalMetrics} Kennzahlen über ${numbers.bySection.length} Abschnitte extrahiert.`}));
        if(numbers.conflicts.length){
          body.append(el('h4',{text:`Mögliche Abweichungen zwischen Abschnitten (${numbers.conflicts.length})`}),
            ...numbers.conflicts.map(cf=>el('div',{class:'ws-pf-item ws-pf-warn'},
              el('div',{},el('strong',{text:cleanDisplay(cf.message)}),el('div',{class:'muted',text:`${cf.first.section}: „…${cleanDisplay(cf.first.context)}…“ | ${cf.second.section}: „…${cleanDisplay(cf.second.context)}…“`})),
              el('div',{class:'tools'},
                button('Erste Fundstelle',()=>jumpTo(cf.first.start,cf.first.start+24,'consistency',cf.first.display),{class:'ws-btn-sm'}),
                button('Zweite Fundstelle',()=>jumpTo(cf.second.start,cf.second.start+24,'consistency',cf.second.display),{class:'ws-btn-sm'}))
            ))
          );
        }else{
          body.append(el('p',{class:'ws-state-ok',text:'Keine offensichtlichen Zahlen-Widersprüche zwischen Abstract, Ergebnissen und Fazit gefunden.'}));
        }
        body.append(el('h4',{text:'Kennzahlen-Übersicht je Abschnitt'}),
          ...numbers.bySection.map(s=>el('div',{class:'ws-pf-item'},
            el('strong',{text:`${s.section} (${s.count})`}),
            el('span',{class:'muted',text:s.samples.join(' · ')||'—'})
          ))
        );
      }else if(curTab==='redthread'){
        const rt=qaData.redThread;
        body.append(el('p',{class:'muted',text:'Die Stichwortsuche liefert mögliche Fundstellen. Prüfe für jedes Ziel, welche Methode es untersucht, welches Ergebnis es beantwortet und was daraus folgt.'}));
        if(!rt.items.length)body.append(el('p',{text:'Formuliere in Abstract oder Einleitung eine explizite Forschungsfrage oder ein überprüfbares Ziel.'}));
        const stages=[
          ['methods','Methode','Erkläre, mit welchen Daten und welchem Verfahren du die Frage beantwortest.'],
          ['results','Ergebnis','Benenne das Ergebnis, das die Forschungsfrage beantwortet.'],
          ['conclusion','Fazit','Verknüpfe die Schlussfolgerung mit dem Ergebnis und nenne ihre Grenzen.'],
        ];
        for(const item of rt.items){
          body.append(el('article',{class:'ws-qa-card'},
            el('h4',{text:cleanDisplay(item.text)}),
            ...stages.map(([key,label,advice])=>{
              const finding=item[key];
              return el('div',{class:'ws-pf-item'},
                el('div',{},el('strong',{text:label+(finding.covered?' · Mögliche Fundstelle':' · Verbindung prüfen')}),
                  el('div',{class:'muted',text:finding.excerpt?cleanDisplay(finding.excerpt):advice})),
                finding.section?button('Abschnitt öffnen',()=>jumpTo(finding.start,finding.start+1,'consistency',finding.excerpt),{class:'ws-btn-sm'}):null
              );
            })
          ));
        }
      }else if(curTab==='deep'){
        const activeModelLabel=window.manuscriptAiModel?.getLabel?.()||'Zentrales KI-Modell';
        const modelReady=Boolean(window.manuscriptAiModel?.get?.());
        const outBox=el('div',{class:'ws-qa-deep-out'},el('p',{class:'muted',text:`Prüft dein vollständiges Manuskript mit „${activeModelLabel}“ auf konkrete methodische, logische und belegbezogene Schwachstellen — mit Zitat, Prüffrage, Bestätigen/Ausblenden und erneutem Lauf nach Überarbeitung.`}));
        if(!modelReady){
          outBox.append(el('p',{class:'muted',text:'Noch kein Modell verbunden: lokale Befunde laufen trotzdem. Für die KI-Stufe unter KI › Verbinden ein Modell wählen.'}));
        }
        let deepRuns=0;
        const runBtn=button('KI-Tiefenprüfung starten',async()=>{
          runBtn.disabled=true;
          outBox.replaceChildren(el('p',{class:'muted',text:deepRuns?'Erneute Prüfung nach Überarbeitung …':'Analysiere das vollständige Manuskript nach strengen Gutachterkriterien …'}));
          try{
            const manuscript=editor.value;
            // Drop stale deep decisions whose quote no longer exists after revision.
            const pruned={};let prunedResolved=0;
            for(const [key,value] of Object.entries(decisions||{})){
              try{
                const parsed=JSON.parse(key);
                if(Array.isArray(parsed)&&parsed[0]==='deep'){
                  const quote=String(parsed[1]||'');
                  if(quote&&!manuscript.includes(quote)){prunedResolved++;continue;}
                }
              }catch{/* keep non-JSON keys */}
              pruned[key]=value;
            }
            if(prunedResolved){
              decisions=pruned;
              try{await qualityStore.save(pruned);}catch(e){hint(e.message);}
            }
            const res=await post('/api/qa/deep-review',{
              text:manuscript,
              strictness,
              model:window.manuscriptAiModel?.get?.()||'',
              profileKind:profile?.value?.kind||'Fachartikel',
            },'qa-deep-review');
            const items=(Array.isArray(res.findings)?res.findings:[]).filter(f=>f.quote && (manuscript.includes(f.quote) || (Number.isInteger(f.start)&&f.start>=0&&f.end>f.start&&cleanDisplay(manuscript.slice(f.start,f.end)).includes(cleanDisplay(f.quote)))));
            outBox.replaceChildren();
            deepRuns+=1;
            runBtn.textContent='Erneut prüfen';
            const cleanNotes=cleanDisplay(res.notes);
            const statusBits=[
              res.model?`Modell: ${res.model}`:'Lokale Prüfung (kein Live-Modell)',
              prunedResolved?`${prunedResolved} frühere Befunde nach Überarbeitung als erledigt entfernt`:'',
            ].filter(Boolean);
            outBox.append(el('div',{class:'ws-qa-card'},
              el('strong',{text:statusBits[0]}),
              statusBits[1]?el('p',{class:'muted',text:statusBits[1]}):null,
              cleanNotes?el('p',{style:'white-space:pre-wrap;margin-top:6px',text:cleanNotes}):null
            ));
            if(items.length){
              for(const f of items){
                const titleStr=cleanDisplay(f.title);
                const detailStr=cleanDisplay(f.detail);
                const quoteStr=cleanDisplay(f.quote);
                const questionStr=cleanDisplay(f.question);
                if(!titleStr&&!detailStr)continue;
                const key=JSON.stringify(['deep',f.quote,f.category]);if(decisions[key]==='hidden')continue;
                const markDecision=async(value,ev)=>{const target=ev.currentTarget;try{const next={...decisions,[key]:value};await qualityStore.save(next);decisions=next;const card=target.closest('.ws-qa-card');if(value==='hidden')card.remove();else target.textContent='Bestätigt';}catch(e){hint(e.message);}};
                outBox.append(el('div',{class:'ws-qa-card'},
                  el('strong',{text:titleStr}),button(decisions[key]==='confirmed'?'Bestätigt':'Bestätigen',e=>markDecision('confirmed',e)),button('Ausblenden',e=>markDecision('hidden',e)),
                  el('div',{class:'muted',text:cleanDisplay(f.category)||'Hinweis'}),
                  quoteStr?el('div',{class:'ws-qa-excerpt',style:'margin:6px 0;font-size:12px',text:`„${quoteStr}“`}):null,
                  questionStr?el('p',{text:'Prüffrage: '+questionStr}):null,
                  detailStr?el('p',{text:detailStr}):null,
                  cleanText(f.recommendation)?el('p',{class:'muted',text:'Empfehlung: '+cleanText(f.recommendation)}):null,
                  (Number.isInteger(f.start)&&f.start>=0&&f.end>f.start)?el('div',{class:'tools',style:'margin-top:6px'},
                    button('Im Text zeigen',()=>jumpTo(Number(f.start)||0,Number(f.end)||((Number(f.start)||0)+35),'consistency',cleanText(f.quote||f.title)),{class:'ws-btn-sm'})
                  ):null
                ));
              }
            }else if(!cleanNotes){
              outBox.append(el('p',{class:'muted',text:'Keine weiteren Tiefenbefunde gemeldet.'}));
            }
          }catch(err){
            outBox.replaceChildren(el('p',{class:'ws-state-err',text:modelNotice(err.message)}));
          }finally{runBtn.disabled=false;}
        },{class:'primary'});
        body.append(el('div',{class:'tools'},runBtn),outBox);
      }
    };

    dlg.append(
      el('div',{class:'ws-modal-head'},
        el('div',{},el('h2',{text:'Wissenschaftliche Qualitäts- & Konsistenzprüfung'}),el('p',{class:'muted',text:'Konkrete Prüfung auf Methodik, Zitate & SI, Abkürzungen, Beleg-Audit, Zahlen-Konsistenz, Roten Faden und KI-Tiefenbefunde.'})),
        button('Schließen',()=>dlg.close(),{class:'quiet'})
      ),
      tabsBar,
      body
    );
    dlg.addEventListener('close',()=>dlg.remove());
    document.body.append(dlg);
    dlg.showModal();
    loadAudit();
  }
  window.manuscriptOpenQaSuite=openScientificQaSuite;

  if(reviewDock){
    const currentProjectKeyForReview=()=>{
      const docParam=new URLSearchParams(window.location.search).get('doc')||'';
      const fp=($('#filepath')?.textContent||'').trim();
      return (docParam||fp||'default').slice(0,120);
    };
    const resolveHumanLabels=(rawText,src)=>{
      const text=String(rawText||'');
      if(!text)return '';
      const labelInfo=new Map();
      const buildEnvMap=(env,prefix)=>{
        const re=new RegExp(`\\\\begin\\{${env}\\*?\\}([\\s\\S]*?)\\\\end\\{${env}\\*?\\}`,'g');
        let idx=0,m;
        while((m=re.exec(src))!==null){
          idx++;
          const body=m[1];
          const lbl=body.match(/\\label\{([^{}]+)\}/)?.[1]?.trim();
          const cap=body.match(/\\caption(?:\[[^\]]*\])?\{([^{}]+)\}/)?.[1]?.replace(/\\[a-zA-Z]+\*?\{([^{}]*)\}/g,'$1').replace(/\s+/g,' ').trim()||'';
          if(lbl)labelInfo.set(lbl,cap?`${prefix} ${idx} (${cap.slice(0,55)})`:`${prefix} ${idx}`);
        }
      };
      buildEnvMap('figure','Abbildung');
      buildEnvMap('table','Tabelle');
      let eqIdx=0;
      for(const m of src.matchAll(/\\begin\{(?:equation|align)\}([\s\S]*?)\\end\{(?:equation|align)\}/g)){
        eqIdx++;
        const lbl=m[1].match(/\\label\{([^{}]+)\}/)?.[1]?.trim();
        if(lbl)labelInfo.set(lbl,`Gleichung (${eqIdx})`);
      }
      return text
        .replace(/\\(?:eq|auto|page|[cC])?ref\*?\{([^{}]+)\}/g,(_m,id)=>labelInfo.get(id.trim())||id.trim())
        .replace(/\b((?:fig|tab|eq|sec):[A-Za-z0-9_.:-]+)\b/g,(_m,id)=>labelInfo.get(id)||id.replace(/^fig:/,'Abbildung ').replace(/^tab:/,'Tabelle ').replace(/^eq:/,'Gleichung ').replace(/^sec:/,'Abschnitt ').replace(/[_-]+/g,' '));
    };

    const empty=el('p',{class:'empty',text:'Die Schreibprüfung ist aus. Einschalten unter Prüfen › Schreibprüfung.'});
    const jump=el('div',{class:'panel-head review-filter-bar',hidden:true});
    const spellPane=el('div',{class:'review-subpane',id:'review-subpane-spell'},jump,empty,reviewDock);

    // Unified Docked Manuskript-Prüfung (merges quality/consistency + critical review + preflight; works for all doc types)
    const msReviewList=el('div',{class:'ms-docked-list'});
    const msReviewStatus=el('p',{class:'muted',style:'margin:4px 0 8px;font-size:12px',text:'Prüft Argumentation, Konsistenz, Verweise, Zahlen und Formalia für alle Dokumentarten.'});
    const runDockedManuscriptReview=async(useAi=true)=>{
      const projKey=currentProjectKeyForReview();
      const cacheKey=`manuscript.unified.review.v2:${projKey}`;
      msReviewStatus.textContent='Analysiere Manuskript …';
      msReviewList.replaceChildren(el('p',{class:'muted',text:'Prüfung läuft …'}));
      try{
        const src=editor?.value||'';
        const hasAi=Boolean(useAi&&window.manuscriptAiModel?.hasReady?.());
        const [qaRes,revRes]=await Promise.all([
          post('/api/qa/audit',{text:src,model:hasAi?(window.manuscriptAiModel?.get?.()||''):'',useAi:hasAi},'docked-qa').catch(()=>null),
          hasAi?post('/api/review/simulate-reviewer2',{text:src,profileId:window.manuscriptEditorial?.getActiveProfileId?.()||'',useAi:true,model:window.manuscriptAiModel?.get?.()||''},'docked-review').catch(()=>null):Promise.resolve(null),
        ]);
        const unified=[];
        const pushItem=(it)=>{
          if(!it)return;
          const title=resolveHumanLabels(String(it.title||it.category||'Hinweis').replace(/\bnullnull\b/gi,'').trim(),src);
          const detail=resolveHumanLabels(String(it.detail||it.message||it.fix||'').replace(/\bnullnull\b/gi,'').trim(),src);
          const quote=resolveHumanLabels(String(it.quote||it.excerpt||'').trim(),src);
          if(!title&&!detail)return;
          const sevRaw=String(it.severity||it.level||'info').toLowerCase();
          const priority=sevRaw==='major'||sevRaw==='error'||sevRaw==='high'?'Kritisch':sevRaw==='warn'||sevRaw==='warning'||sevRaw==='medium'?'Empfohlen':'Hinweis';
          unified.push({
            priority,
            category:String(it.category||'Qualität & Struktur'),
            title,
            detail,
            quote,
            replacement:String(it.replacement||it.suggestion||'').trim(),
            start:Number(it.start)||0,
            end:Number(it.end)||0,
          });
        };
        for(const f of (qaRes?.findings||qaRes?.items||[]))pushItem(f);
        for(const persona of (revRes?.personas||[])){
          for(const c of (persona.comments||[])){
            pushItem({...c,category:'Inhalt & Methodik'});
          }
        }
        try{localStorage.setItem(cacheKey,JSON.stringify({savedAt:new Date().toISOString(),items:unified}));}catch{}
        renderDockedReviewItems(unified,hasAi);
      }catch(err){
        msReviewStatus.textContent=err.message||'Prüfung fehlgeschlagen.';
        msReviewList.replaceChildren();
      }
    };
    const renderDockedReviewItems=(items,hasAi=false)=>{
      msReviewList.replaceChildren();
      if(!items.length){
        msReviewStatus.textContent=hasAi?'Keine offenen Prüfpunkte gefunden.':'Lokale Prüfung abgeschlossen — keine offenen Punkte. Verbinde ein KI-Modell für tiefere Argumentationsprüfung.';
        return;
      }
      msReviewStatus.textContent=`${items.length} Prüfpunkte für dieses Manuskript (klicke auf einen Punkt, um direkt zur Stelle zu springen).`;
      for(const it of items){
        const pClass=it.priority==='Kritisch'?'ws-state-err':it.priority==='Empfohlen'?'ws-state-warn':'ws-state-ok';
        const card=el('article',{class:'card ms-review-card'},
          el('div',{class:'ms-review-card-top'},
            el('span',{class:pClass,style:'font-size:11px;font-weight:600',text:it.priority}),
            el('span',{class:'muted',style:'font-size:11px',text:it.category})
          ),
          el('strong',{style:'display:block;margin:4px 0;font-size:13px',text:it.title}),
          it.quote?el('div',{class:'ws-qa-excerpt',style:'font-size:11.5px;margin:4px 0',text:`„${it.quote}“` }):null,
          el('p',{style:'margin:4px 0 8px;font-size:12.5px',text:it.detail}),
          el('div',{class:'tools',style:'gap:6px;flex-wrap:wrap'},
            button('Im Text zeigen',()=>{
              const src=editor?.value||'';
              let s=it.start,e=it.end;
              if((!s||e<=s)&&it.quote){
                const idx=src.indexOf(it.quote.slice(0,32));
                if(idx>=0){s=idx;e=idx+it.quote.length;}
              }
              if(typeof window.manuscriptJumpToRange==='function')window.manuscriptJumpToRange(s,Math.max(s+24,e),'clarity',it.quote||it.title);
            },{class:'ws-btn-sm'}),
            it.replacement&&it.quote?button('Vorschlag übernehmen',async()=>{
              const src=editor?.value||'';
              const idx=src.indexOf(it.quote);
              if(idx>=0){
                await setSource(src.slice(0,idx)+it.replacement+src.slice(idx+it.quote.length),idx);
                hint('Änderungsvorschlag ins Manuskript übernommen.');
                card.remove();
              }else{hint('Textstelle konnte nicht eindeutig zugeordnet werden.');}
            },{class:'primary ws-btn-sm'}):null,
            button('Im Chat vertiefen',()=>{
              side.show('chat');
              const box=$('#ai-chat-text');
              if(box){
                box.value=`Hilf mir, diesen Prüfpunkt konkret zu verbessern:\n**${it.title}**\n${it.detail}${it.quote?`\n\nTextstelle: „${it.quote}“`:''}\n\nBitte schlage eine konkrete verbesserte Formulierung vor.`;
                requestAnimationFrame(()=>$('#ai-chat-send')?.click());
              }
            },{class:'quiet ws-btn-sm'})
          )
        );
        msReviewList.append(card);
      }
    };
    const msReviewPane=el('div',{class:'review-subpane',id:'review-subpane-manuscript',hidden:true},
      el('div',{class:'tools',style:'margin-bottom:8px;justify-content:space-between'},
        button('Manuskript prüfen',()=>runDockedManuscriptReview(true),{class:'primary ws-btn-sm'}),
        button('Nur lokal',()=>runDockedManuscriptReview(false),{class:'quiet ws-btn-sm'})
      ),
      msReviewStatus,
      msReviewList
    );

    // Sleek Ideen-Panel inside right-sidebar Prüfung (per-project isolated)
    const ideasStorageKey=()=>`manuscript.ideas.v1:${currentProjectKeyForReview()}`;
    const loadIdeas=()=>{try{return JSON.parse(localStorage.getItem(ideasStorageKey())||'[]');}catch{return [];}};
    const saveIdeas=(list)=>{try{localStorage.setItem(ideasStorageKey(),JSON.stringify(list));}catch{}};
    let ideaFilter='Alle';
    const ideaTitleIn=el('input',{type:'text',placeholder:'Kurzer Gedanke oder Stichwort …',style:'width:100%'});
    const ideaTagSel=el('select',{'aria-label':'Kategorie'},
      new Option('Idee','Idee'),
      new Option('Argument','Argument'),
      new Option('Zitat-Notiz','Zitat'),
      new Option('Methodik','Methodik'),
      new Option('Offene Frage','Frage')
    );
    const ideaBodyIn=el('textarea',{rows:3,placeholder:'Ausformulierung, Quellennotiz oder Textbaustein …',style:'width:100%'});
    const ideaFilterBar=el('div',{class:'tools',style:'margin:6px 0;flex-wrap:wrap;gap:4px'});
    const ideaListEl=el('div',{class:'ms-docked-list'});
    const renderIdeas=()=>{
      const all=loadIdeas();
      const tags=['Alle','Idee','Argument','Zitat','Methodik','Frage'];
      ideaFilterBar.replaceChildren(...tags.map(t=>button(t,()=>{ideaFilter=t;renderIdeas();},{class:ideaFilter===t?'primary ws-btn-sm':'quiet ws-btn-sm'})));
      const shown=ideaFilter==='Alle'?all:all.filter(x=>x.tag===ideaFilter);
      if(!shown.length){
        ideaListEl.replaceChildren(el('p',{class:'muted',style:'font-size:12px',text:'Noch keine Ideen gespeichert. Halte Gedanken, Textbausteine oder Zitat-Ideen fest und füge sie per Klick an der Schreibstelle ein.'}));
        return;
      }
      ideaListEl.replaceChildren(...shown.map(item=>el('article',{class:'card ms-idea-card'},
        el('div',{class:'ms-review-card-top'},
          el('span',{class:'ws-gl-badge',text:item.tag||'Idee'}),
          button('×',()=>{saveIdeas(loadIdeas().filter(x=>x.id!==item.id));renderIdeas();},{class:'quiet ws-btn-sm','aria-label':'Idee löschen'})
        ),
        item.title?el('strong',{style:'display:block;margin:3px 0;font-size:13px',text:item.title}):null,
        item.body?el('p',{style:'margin:2px 0 8px;font-size:12.5px;white-space:pre-wrap',text:item.body}):null,
        el('div',{class:'tools',style:'gap:6px'},
          button('Am Cursor einfügen',async()=>{
            const snippet=(item.body||item.title||'').trim();
            if(!snippet)return;
            const pos=editor?.selectionStart??(editor?.value?.length||0);
            const src=editor?.value||'';
            await setSource(src.slice(0,pos)+snippet+src.slice(pos),pos+snippet.length);
            hint('Idee an der Cursor-Position eingefügt.');
          },{class:'primary ws-btn-sm'}),
          button('Mit KI ausformulieren',()=>{
            side.show('chat');
            const box=$('#ai-chat-text');
            if(box){
              box.value=`Formuliere diese Notiz passend zum Stil meines Manuskripts als klaren Absatz aus:\n\n${item.title?item.title+'\n':''}${item.body||''}`;
              requestAnimationFrame(()=>$('#ai-chat-send')?.click());
            }
          },{class:'quiet ws-btn-sm'})
        )
      )));
    };
    const ideasPane=el('div',{class:'review-subpane',id:'review-subpane-ideas',hidden:true},
      el('div',{class:'ms-idea-composer',style:'display:flex;flex-direction:column;gap:6px;margin-bottom:8px'},
        el('div',{style:'display:flex;gap:6px'},ideaTitleIn,ideaTagSel),
        ideaBodyIn,
        el('div',{class:'tools',style:'justify-content:space-between'},
          button('+ Idee merken',()=>{
            const title=ideaTitleIn.value.trim(),body=ideaBodyIn.value.trim();
            if(!title&&!body){hint('Bitte zuerst einen Gedanken oder Text eingeben.');return;}
            const list=loadIdeas();
            list.unshift({id:'idea-'+Date.now().toString(36),title,body,tag:ideaTagSel.value||'Idee',createdAt:new Date().toISOString()});
            saveIdeas(list);
            ideaTitleIn.value='';ideaBodyIn.value='';
            renderIdeas();
            hint('Idee im Projekt gespeichert.');
          },{class:'primary ws-btn-sm'}),
          el('div',{style:'display:flex;gap:4px'},
            button('Notion',()=>window.manuscriptImportNotionIdeas?.(renderIdeas),{class:'quiet ws-btn-sm',title:'Notizen aus Notion importieren'}),
            button('Obsidian',()=>window.manuscriptImportObsidianIdeas?.(renderIdeas),{class:'quiet ws-btn-sm',title:'Markdown-Notizen aus Obsidian importieren'})
          )
        )
      ),
      ideaFilterBar,
      ideaListEl
    );

    let activeReviewSubTab='spell';
    const subTabBtns={};
    const switchReviewSubTab=(tabKey)=>{
      activeReviewSubTab=tabKey;
      spellPane.hidden=tabKey!=='spell';
      msReviewPane.hidden=tabKey!=='manuscript';
      ideasPane.hidden=tabKey!=='ideas';
      for(const [k,b] of Object.entries(subTabBtns)){
        const on=k===tabKey;
        b.classList.toggle('is-active',on);
        b.setAttribute('aria-selected',String(on));
      }
      if(tabKey==='ideas')renderIdeas();
      if(tabKey==='manuscript'){
        try{
          const cached=JSON.parse(localStorage.getItem(`manuscript.unified.review.v2:${currentProjectKeyForReview()}`)||'null');
          if(cached?.items?.length&&!msReviewList.children.length)renderDockedReviewItems(cached.items,true);
        }catch{}
      }
    };
    const reviewSubNav=el('div',{class:'ws-review-subtabs',role:'tablist','aria-label':'Prüf-Bereiche'},
      ...[['spell','Schreibprüfung'],['manuscript','Manuskript'],['ideas','Ideen']].map(([k,lbl])=>{
        const b=button(lbl,()=>switchReviewSubTab(k),{class:'ws-review-subtab',role:'tab','aria-selected':String(k==='spell')});
        subTabBtns[k]=b;
        return b;
      })
    );
    window.manuscriptOpenDockedReview=(subTab='manuscript')=>{
      side.show('review');
      switchReviewSubTab(subTab);
      if(subTab==='manuscript'&&!msReviewList.children.length){
        runDockedManuscriptReview(true);
      }
    };
    side.bodies.review.append(reviewSubNav,spellPane,msReviewPane,ideasPane);
    switchReviewSubTab('spell');

    const isDialectHit=(i)=>Boolean(i&&(i.categoryGroup==='dialect'||/Sprachvariante|UK\/US-Schreibweise/i.test(String(i.message||''))));
    document.addEventListener('manuscript-review',event=>{
      const pack=event.detail,allIssues=Array.isArray(pack)?pack:(pack?.issues||[]);
      const issues=allIssues.filter(i=>!isDialectHit(i));
      const counts=$('.review-counts');
      if(counts&&counts.parentElement!==jump)jump.append(counts);
      const on=$('#spelling')?.getAttribute('aria-pressed')==='true',total=issues.length;
      jump.hidden=!counts||!on;
      side.badges.review.textContent=on&&total?String(total):'';
      empty.hidden=on;
      empty.textContent='Die Schreibprüfung ist aus. Einschalten unter Prüfen › Schreibprüfung.';
      const byType={spelling:0,grammar:0,style:0};
      for(const it of issues){
        const t=String(it?.type||it?.categoryGroup||'').toLowerCase();
        if(t==='spelling')byType.spelling++;
        else if(t==='grammar')byType.grammar++;
        else if(t==='style'||t==='clarity')byType.style++;
      }
      window.__latestReviewSummary={
        total,
        spelling:byType.spelling,
        grammar:byType.grammar,
        style:byType.style,
        topIssues:issues.slice(0,5).map(i=>String(i.message||i.shortMessage||'').trim()).filter(Boolean),
      };
      if(side.open&&side.current==='chat'){
        window.manuscriptRefreshProactive?.(false);
      }
    });
    document.addEventListener('manuscript-review-focus',()=>{
      side.show('review');
      switchReviewSubTab('spell');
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
    if(marked.length<12){hint('Markiere zuerst einen Satz. Dann sucht das aktive KI-Modell reale Fachquellen (OpenAlex/Crossref oder Perplexity).');return;}
    side.show('chat');
    const log=$('#ai-chat-log');
    const say=text=>{const line=document.createElement('p');line.className='reply';line.textContent=text;log.append(line);line.scrollIntoView({block:'end'});};
    const chosenModel=$('#ai-model')?.value||'';
    say('Prüfe die markierte Aussage und suche reale Fachquellen …');
    try{
      const data=await post('/authoring/generate',{
        feature:'sources',
        model:chosenModel||'',
        text:'Prüfe diese Aussage aus dem Manuskript und bewerte sie anhand realer wissenschaftlicher Quellen.\n\n'+marked.slice(0,1800)
      },'generate-selection');
      const headerNote=[data.model?`Modell: ${data.model}`:'',data.query?`Suchbegriff: „${data.query}“` :''].filter(Boolean).join(' · ');
      if(headerNote){
        const metaLine=el('p',{class:'muted',style:'font-size:11.5px;margin:2px 0',text:headerNote});
        log.append(metaLine);
      }
      say(data.answer||'Keine Einschätzung verfügbar.');
      const sources=Array.isArray(data.sources)?data.sources.filter(item=>typeof item?.url==='string'&&item.url.startsWith('http')):[];
      if(!sources.length){
        const altRow=el('div',{class:'tools'},
          button('In Literatursuche weitersuchen',()=>openLiterature(data.query||marked.slice(0,110)),{class:'primary'}));
        log.append(altRow);
        return;
      }
      const box=el('div',{class:'card'});
      box.append(el('div',{class:'meta'},el('b',{text:`Gefundene Fachquellen (${sources.length})`})));
      for(const source of sources){
        const line=el('div',{class:'tools'});
        line.append(
          el('a',{href:source.url,target:'_blank',rel:'noreferrer',text:source.title||source.url}),
          button('In .bib',async()=>{
            try{
              const saved=await post('/references/add',{title:source.title,authors:source.authors||'',year:source.year||'',journal:source.journal||'',publisher:source.publisher||'',doi:source.doi||'',url:source.url,type:source.type||'article'},'add-to-bib');
              hint(`Quelle ${saved.key||''} zu references.bib hinzugefügt.`);
            }catch(err){hint(err.message);}
          }),
          button('In Zotero',async()=>{
            try{const saved=await post('/zotero/save',{items:[source]},'save-zotero-sources');hint(saved.saved+' Quelle in Zotero abgelegt.');}
            catch(error){hint(error.message);}
          }));
        box.append(line);
      }
      box.append(el('div',{class:'tools'},
        button('Alle in Zotero',async()=>{
          try{const saved=await post('/zotero/save',{items:sources},'save-zotero-sources');hint(saved.saved+' Quellen in Zotero abgelegt.');}
          catch(error){hint(error.message);}
        },{class:'primary'}),
        button('Volle Literatursuche öffnen',()=>openLiterature(data.query||marked.slice(0,110)))));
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
        button('Zur Leseliste',()=>{
          try{readingList.add({...hit,pdfUrl});}catch(error){hint(error.message);}
        }),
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

  const readingList=createReadingList({
    el,button,hint,projectId:ctx.projectId,openSearch:()=>openLiterature(),
    getAnchor:()=>wordMode()?shared.currentSelection?.():{source:editor.value,end:editor.selectionEnd},
    onCite:async(item,page,anchor)=>{
      if(!anchor||anchor.source!==editor.value||!Number.isInteger(anchor.end)){
        throw Error('Setze im Manuskript zuerst den Cursor an die gewünschte Zitierstelle.');
      }
      const key=item.bibkey||(await addHitToBib(item))?.key;
      if(!key||!/^[^\s{},\\]+$/.test(key))throw Error('Kein gültiger Zitierschlüssel für diese Quelle.');
      if(anchor.source!==editor.value)throw Error('Der Text hat sich geändert. Öffne die Leseliste erneut an der gewünschten Stelle.');
      readingList.rememberCitation(item.id,key);
      const note=page?`[S. ${page}]`:'';
      const text=` \\cite${note}{${key}}`;
      const inserted=await setSource(editor.value.slice(0,anchor.end)+text+editor.value.slice(anchor.end),anchor.end+text.length);
      if(!inserted)throw Error('Das Zitat konnte hier nicht eingefügt werden.');
      hint('Zitat an der Cursorstelle eingefügt.');
    },
    onAsk:(item,mark)=>{
      side.show('chat');
      const box=$('#ai-chat-text');
      if(!box)return;
      const context=$('#ai-context-mode');
      if(context){context.value='chat_only';context.dispatchEvent(new Event('change'));}
      box.value=mark?`Zu „${item.title}“ (S. ${mark.page}): „${mark.quote}“\n\nMeine Frage: `:`Zur Quelle „${item.title}“${item.doi?' (DOI: '+item.doi+')':''}: `;
      box.focus();
    },
    onInsertText:async(snippet,anchor)=>{
      if(!anchor||anchor.source!==editor.value||!Number.isInteger(anchor.end)){
        throw Error('Setze im Manuskript zuerst den Cursor an die gewünschte Schreibstelle.');
      }
      const inserted=await setSource(editor.value.slice(0,anchor.end)+snippet+editor.value.slice(anchor.end),anchor.end+snippet.length);
      if(!inserted)throw Error('Der Entwurf konnte hier nicht eingefügt werden.');
      hint('Textentwurf an der Cursorstelle eingefügt.');
    },
  });

  function openGroundedEvidenceDialog(seedSource=null){
    document.getElementById('grounded-evidence-dialog')?.remove();
    const anchor=wordMode()?shared.currentSelection?.():{source:editor.value,start:editor.selectionStart,end:editor.selectionEnd};
    const dialog=el('dialog',{id:'grounded-evidence-dialog','aria-labelledby':'grounded-evidence-title',style:'width:min(960px,94vw);max-height:88vh'});
    const status=el('p',{class:'muted',role:'status'});
    let activeTab=seedSource?'similar':'grounded';

    const insertAtAnchor=async(text)=>{
      if(!anchor||anchor.source!==editor.value||!Number.isInteger(anchor.end)){
        status.textContent='Setze zuerst den Cursor im Manuskript an die gewünschte Stelle.';
        return false;
      }
      const ok=await setSource(editor.value.slice(0,anchor.end)+text+editor.value.slice(anchor.end),anchor.end+text.length);
      if(!ok){status.textContent='Text konnte an dieser Stelle nicht eingefügt werden.';return false;}
      dialog.close();
      hint('Belegte Stelle ins Manuskript übernommen.');
      return true;
    };

    const citeSourceAtAnchor=async(src,page=0)=>{
      if(!anchor||anchor.source!==editor.value||!Number.isInteger(anchor.end)){
        status.textContent='Setze zuerst den Cursor im Manuskript an die gewünschte Zitierstelle.';
        return;
      }
      try{
        const key=src.bibkey||(await addHitToBib(src))?.key;
        if(!key)throw Error('Kein gültiger Zitierschlüssel verfügbar.');
        if(src.id)readingList.rememberCitation(src.id,key);
        const note=page?`[S. ${page}]`:'';
        await insertAtAnchor(` \\cite${note}{${key}}`);
      }catch(err){status.textContent=err.message;}
    };

    const tabBar=el('div',{class:'tools',role:'tablist'});
    const tabGrounded=button('Belegte Antworten beim Schreiben',()=>{activeTab='grounded';renderBody();},{role:'tab',id:'ge-tab-grounded'});
    const tabSimilar=button('Ähnliche Arbeiten & Beziehungen',()=>{activeTab='similar';renderBody();},{role:'tab',id:'ge-tab-similar'});
    tabBar.append(tabGrounded,tabSimilar);
    const body=el('div',{style:'display:grid;gap:12px;margin-top:10px'});

    // --- Tab 1: Grounded Answer (Consensus + Jenni AI style) ---
    const selectedText=String(getSelection()||'').replace(/\s+/g,' ').trim();
    const questionInput=el('textarea',{id:'ge-question-input',rows:'2',placeholder:'Behauptung, Forschungsfrage oder Schreibstelle aus dem Manuskript …',value:selectedText.slice(0,320)});
    const groundedOut=el('div',{id:'ge-grounded-results',style:'display:grid;gap:10px'});

    const runGroundedAnswer=async()=>{
      const qText=questionInput.value.trim();
      if(qText.length<3){status.textContent='Bitte eine Frage oder Textstelle eingeben.';return;}
      status.textContent='Passende Passagen und Seitenangaben aus der Leseliste werden ausgewertet …';
      groundedOut.replaceChildren();
      try{
        const sources=readingList.items();
        const data=await post('/literature/grounded-answer',{question:qText,sources},'grounded-answer');
        status.textContent=data.coverage?.statusLabel||'';
        const synthCard=el('article',{class:'reading-mark-card'},
          el('strong',{text:'Belegte Synthese aus deiner Leseliste'}),
          el('p',{text:data.synthesis}),
          data.draftSentence?el('blockquote',{text:data.draftSentence}):null,
          data.draftSentence?el('div',{class:'tools'},
            button('Belegten Satz ins Manuskript',async()=>{
              // Ensure bib entries exist for top cited sources before inserting draft sentence
              let draft=data.draftSentence;
              for(const ev of (data.evidence||[]).slice(0,2)){
                if(!ev.hasBibkey){
                  try{
                    const saved=await addHitToBib(ev);
                    if(saved?.key){
                      if(ev.sourceId)readingList.rememberCitation(ev.sourceId,saved.key);
                      draft=draft.replaceAll(`{${ev.bibkey}}`,`{${saved.key}}`);
                    }
                  }catch{}
                }
              }
              await insertAtAnchor(' '+draft);
            },{class:'primary',id:'ge-insert-draft-btn'}),
            button('In KI-Chat übernehmen',()=>{
              dialog.close();
              side.show('chat');
              const box=$('#ai-chat-text');
              if(box){box.value=`Formuliere diese belegte Aussage flüssig für mein Manuskript aus (behalte alle Zitate und Seitenzahlen bei):\n\n${data.draftSentence}\n\nFundstellen:\n${data.synthesis}`;box.focus();}
            })):null);
        groundedOut.append(synthCard);

        for(const ev of data.evidence||[]){
          const meta=[ev.authors,ev.year,ev.journal,ev.evidenceLabel].filter(Boolean).join(' · ');
          groundedOut.append(el('article',{class:'reading-mark-card'},
            el('strong',{text:ev.title}),
            el('p',{class:'muted',text:meta}),
            el('blockquote',{text:ev.quote}),
            ev.note?el('p',{class:'muted',text:'Notiz: '+ev.note}):null,
            el('div',{class:'tools'},
              button(`Zitat einfügen (${ev.citeCommand})`,()=>void citeSourceAtAnchor(ev,ev.page)),
              button(ev.page?`Fundstelle öffnen (S. ${ev.page})`:'In Leseliste öffnen',()=>{dialog.close();readingList.open(ev.sourceId,ev.page||0);})))
          );
        }
      }catch(err){status.textContent=err.message;}
    };

    // --- Tab 2: Similar Works & Relation Explorer (ResearchRabbit style) ---
    const savedItems=readingList.items();
    const seedSelect=el('select',{id:'ge-seed-select','aria-label':'Ausgangsquelle wählen'},
      new Option('Quelle aus Leseliste wählen …',''),
      ...savedItems.map(s=>new Option(`${s.title.slice(0,62)}${s.year?' ('+s.year+')':''}`,s.id)));
    const seedInput=el('input',{id:'ge-seed-input',type:'search',placeholder:'Oder DOI / Titel einer Arbeit eingeben …',value:seedSource?(seedSource.doi||seedSource.title||''):''});
    const peerSelect=el('select',{id:'ge-peer-select','aria-label':'Zweite Quelle zum Vergleichen'},
      new Option('Mit zweiter Quelle aus Leseliste vergleichen …',''),
      ...savedItems.map(s=>new Option(`${s.title.slice(0,55)}${s.year?' ('+s.year+')':''}`,s.id)));
    const explainOut=el('div',{id:'ge-explain-out'});
    const similarOut=el('div',{id:'ge-similar-out',style:'display:grid;gap:10px'});
    let currentSeed=seedSource||savedItems[0]||null;
    if(currentSeed&&savedItems.some(s=>s.id===currentSeed.id))seedSelect.value=currentSeed.id;

    const runExplain=async(srcA,srcB)=>{
      if(!srcA||!srcB){status.textContent='Bitte zwei Quellen für die Beziehungserklärung auswählen.';return;}
      explainOut.replaceChildren(el('p',{class:'muted',text:'Beziehung zwischen beiden Quellen wird analysiert …'}));
      try{
        const info=await post('/literature/explain-relation',{sourceA:srcA,sourceB:srcB},'explain-relation');
        explainOut.replaceChildren(el('article',{class:'reading-mark-card'},
          el('strong',{text:info.relationLabel}),
          el('p',{class:'muted',text:`${srcA.title} ↔ ${srcB.title}`}),
          el('p',{text:info.summary}),
          el('p',{class:'muted',text:info.chronologicalNote}),
          info.sharedConcepts?.length?el('p',{class:'muted',text:'Gemeinsame Konzepte: '+info.sharedConcepts.join(' · ')}):null,
          el('blockquote',{text:info.writingSuggestion}),
          el('div',{class:'tools'},
            button('Übergangssatz ins Manuskript',()=>void insertAtAnchor(' '+info.writingSuggestion),{class:'primary'}),
            button('Beide in Leseliste sichern',()=>{
              try{readingList.add(srcA);}catch{}
              try{readingList.add(srcB);}catch{}
            }))));
      }catch(err){explainOut.replaceChildren(el('p',{class:'muted',text:err.message}));}
    };

    const runSimilar=async()=>{
      const picked=savedItems.find(s=>s.id===seedSelect.value);
      const raw=seedInput.value.trim();
      const isDoi=/^(?:https?:\/\/(?:dx\.)?doi\.org\/)?10\.\d{4,9}\/\S+$/i.test(raw);
      const active=picked||currentSeed||(raw?{title:isDoi?'':raw,doi:isDoi?raw:''}:null);
      if(!active||(!active.doi&&!active.title)){status.textContent='Bitte eine Quelle aus der Leseliste wählen oder DOI/Titel eingeben.';return;}
      currentSeed=active;
      status.textContent='Ähnliche Arbeiten und Zitationsbeziehungen werden geladen …';
      similarOut.replaceChildren();
      try{
        const params=new URLSearchParams();
        if(active.doi)params.set('doi',active.doi);
        if(active.title)params.set('title',active.title);
        const groups=await get('/literature/related?'+params);
        const total=(Array.isArray(groups)?groups:[]).reduce((s,g)=>s+(g.works?.length||0),0);
        status.textContent=`${total} verknüpfte Arbeiten geladen.`;
        for(const g of Array.isArray(groups)?groups:[]){
          const sec=el('section',{style:'display:grid;gap:6px'},
            el('h4',{text:`${g.relationship} (${g.works?.length||0})${g.source?' · '+g.source:''}`}));
          if(g.error)sec.append(el('p',{class:'muted',text:g.error}));
          for(const w of g.works||[]){
            const meta=[w.authors,w.year,w.journal,w.cited_by_count?`${w.cited_by_count} Zit.`:''].filter(Boolean).join(' · ');
            sec.append(el('article',{class:'reading-mark-card'},
              w.url?el('a',{href:w.url,target:'_blank',rel:'noopener noreferrer',text:w.title}):el('strong',{text:w.title}),
              meta?el('p',{class:'muted',text:meta}):null,
              el('div',{class:'tools'},
                button('Zur Leseliste',()=>{try{readingList.add(w);}catch(e){status.textContent=e.message;}}),
                button('Direkt zitieren',()=>void citeSourceAtAnchor(w,0)),
                button('Beziehung erklären',()=>void runExplain(active,w)))));
          }
          similarOut.append(sec);
        }
      }catch(err){status.textContent=err.message;}
    };

    const renderBody=()=>{
      tabGrounded.setAttribute('aria-selected',String(activeTab==='grounded'));
      tabSimilar.setAttribute('aria-selected',String(activeTab==='similar'));
      tabGrounded.classList.toggle('primary',activeTab==='grounded');
      tabSimilar.classList.toggle('primary',activeTab==='similar');
      body.replaceChildren();
      if(activeTab==='grounded'){
        body.append(
          el('p',{class:'muted',text:'Verknüpft Aussagen beim Schreiben direkt mit deinen PDF-Markierungen (inkl. Seitenzahl), Lesenotizen und Abstracts aus der Leseliste.'}),
          questionInput,
          el('div',{class:'tools'},
            button('Belegte Fundstellen finden',()=>void runGroundedAnswer(),{class:'primary',id:'ge-run-grounded-btn'}),
            button('Leseliste öffnen',()=>{dialog.close();readingList.open();}),
            button('Literatur suchen',()=>{dialog.close();openLiterature(questionInput.value.trim());})),
          groundedOut);
      }else{
        body.append(
          el('p',{class:'muted',text:'Erkunde Zitationsbeziehungen (Thematisch verwandt, Zitiert von, Referenzen) und lass dir die fachliche Verbindung zwischen zwei Quellen erklären.'}),
          el('div',{class:'grid2'},seedSelect,seedInput),
          el('div',{class:'tools'},
            button('Ähnliche Arbeiten laden',()=>void runSimilar(),{class:'primary',id:'ge-run-similar-btn'}),
            peerSelect,
            button('Beziehung vergleichen',()=>{
              const srcA=savedItems.find(s=>s.id===seedSelect.value)||currentSeed;
              const srcB=savedItems.find(s=>s.id===peerSelect.value);
              void runExplain(srcA,srcB);
            },{id:'ge-run-explain-btn'})),
          explainOut,
          similarOut);
      }
    };

    dialog.append(
      el('header',{class:'reading-list-header'},
        el('h2',{id:'grounded-evidence-title',text:'Ähnliche Arbeiten & Belege beim Schreiben'}),
        button('Schließen',()=>dialog.close())),
      tabBar,
      status,
      body);
    dialog.addEventListener('close',()=>dialog.remove());
    document.body.append(dialog);
    dialog.showModal();
    renderBody();
    if(seedSource)void runSimilar();
    else if(selectedText.length>=6 && savedItems.length)void runGroundedAnswer();
  }

  const reviewData=installReviewData({el,button,projectId:ctx.projectId,readingList});
  const openGraphic=installGraphics({el,button,projectId:ctx.projectId,editor,setSource,post});
  const planning=installPlanning({el,button,hint,editor,shared,setSource,projectId:ctx.projectId,readingList,addHitToBib});
  const libraryManager=installLibraryManager({el,button,get,post,hint,editor,setSource,projectId:ctx.projectId,openConnectionsHub,addHitToBib,openSearch:()=>openLiterature()});
  const figuresManager=installFiguresManager({
    el,button,get,post,hint,editor,setSource,
    openStudioWithConfig:(cfg)=>get('/api/library')
      .then(s=>libraryManager.openStandaloneStudio(s.items||[],cfg))
      .catch(()=>libraryManager.openStandaloneStudio([],cfg)),
  });
  window.manuscriptAddToReadingList=source=>readingList.add(source);
  window.manuscriptOpenGroundedEvidence=seed=>openGroundedEvidenceDialog(seed);
  window.manuscriptOpenLibrary=opts=>libraryManager.openLibrary(opts);
  window.manuscriptOpenFiguresFolder=()=>figuresManager.openFiguresFolder();

  function openLiterature(prefillQuery=''){
    document.getElementById('literature-dialog')?.remove();
    // Remember cursor/selection before opening the modal so "Direkt zitieren" inserts right at the cursor!
    let heldSelection=wordMode()?shared.currentSelection?.():{source:editor.value,start:editor.selectionStart,end:editor.selectionEnd};
    const dialog=el('dialog',{id:'literature-dialog'});
    dialog.append(el('h2',{text:'Literatur & Fachbücher suchen'}));

    const query=el('input',{type:'search',placeholder:'Titel, Thema, Autor, DOI, ISBN oder Verlag …','aria-label':'Suchbegriff'});
    const marked=String(prefillQuery||getSelection()||'').replace(/\s+/g,' ').trim();
    if(marked.length>=3&&marked.length<180)query.value=marked;

    const sortSel=el('select',{'aria-label':'Sortierung'},
      new Option('Sortierung: Relevanz','relevance'),
      new Option('Neueste zuerst','newest'),
      new Option('Älteste zuerst','oldest'),
      new Option('Meistzitiert','citations'));

    // Collapsible 3-Tab Advanced Search (Advanced Search | Command Search | Citation Search)
    let activeAdvTab='advanced';
    let advModeActive=false;
    const advClauses=[
      {op:'AND',term:'',field:'all'},
      {op:'AND',term:'',field:'all'},
      {op:'AND',term:'',field:'all'},
    ];
    const advDrawer=el('details',{class:'lit-adv-drawer'});
    const advSummary=el('summary',{text:'Erweiterte Suche (Boolean · Command Search · Citation Search)'});
    advDrawer.append(advSummary);
    const advTabsBar=el('div',{class:'lit-adv-tabs',role:'tablist'});
    const advBody=el('div',{class:'lit-adv-body'});
    const advTabDefs=[
      {id:'advanced',label:'Erweiterte Suche (Boolean)'},
      {id:'command',label:'Command Search'},
      {id:'citation',label:'Citation Search'},
    ];
    const advTabBtns={};
    for(const td of advTabDefs){
      advTabBtns[td.id]=button(td.label,()=>{activeAdvTab=td.id;paintAdvTabs();},{role:'tab','aria-selected':String(td.id===activeAdvTab)});
      advTabsBar.append(advTabBtns[td.id]);
    }

    const cmdInput=el('textarea',{rows:3,class:'lit-cmd-input',placeholder:'z. B. ("Document Title":"energy transition" AND "Author":Smith) NOT nuclear','aria-label':'Command Search Ausdruck'});
    const cmdFieldSel=el('select',{'aria-label':'Datenfeld einfügen'},
      new Option('Datenfeld einfügen …',''),
      new Option('Document Title','"Document Title":'),
      new Option('Author','"Author":'),
      new Option('Abstract','"Abstract":'),
      new Option('Publication Title','"Publication Title":'),
      new Option('Index Terms','"Index Terms":'),
      new Option('DOI','"DOI":'));
    cmdFieldSel.onchange=()=>{
      if(!cmdFieldSel.value)return;
      cmdInput.value=(cmdInput.value?cmdInput.value+' ':'')+cmdFieldSel.value+'""';
      cmdInput.focus();
      cmdFieldSel.value='';
    };
    const cmdOpSel=el('select',{'aria-label':'Operator einfügen'},
      new Option('Operator einfügen …',''),
      new Option('AND','AND'),
      new Option('OR','OR'),
      new Option('NOT','NOT'),
      new Option('NEAR/5','NEAR/5'),
      new Option('ONEAR/5','ONEAR/5'));
    cmdOpSel.onchange=()=>{
      if(!cmdOpSel.value)return;
      cmdInput.value=(cmdInput.value?cmdInput.value.trim()+' ':'')+cmdOpSel.value+' ';
      cmdInput.focus();
      cmdOpSel.value='';
    };

    const citFields={
      doi:el('input',{type:'text',placeholder:'DOI (z. B. 10.1109/...)','aria-label':'DOI'}),
      pubTitle:el('input',{type:'text',placeholder:'Publication Title / Journal','aria-label':'Publication Title'}),
      volume:el('input',{type:'text',placeholder:'Volume','aria-label':'Volume'}),
      issue:el('input',{type:'text',placeholder:'Issue','aria-label':'Issue'}),
      year:el('input',{type:'number',min:1800,max:2100,placeholder:'Year','aria-label':'Year'}),
      startPage:el('input',{type:'text',placeholder:'Start Page','aria-label':'Start Page'}),
      endPage:el('input',{type:'text',placeholder:'End Page','aria-label':'End Page'}),
      author:el('input',{type:'text',placeholder:'Author Name','aria-label':'Author Name'}),
      docTitle:el('input',{type:'text',placeholder:'Document Title','aria-label':'Document Title'}),
      articleNumber:el('input',{type:'text',placeholder:'Article Sequence Number','aria-label':'Article Sequence Number'}),
    };

    const paintAdvBody=()=>{
      advBody.replaceChildren();
      if(activeAdvTab==='advanced'){
        const rowsWrap=el('div',{class:'lit-adv-rows'});
        advClauses.forEach((cl,idx)=>{
          const row=el('div',{class:'lit-adv-row'});
          if(idx>0){
            const opSel=el('select',{'aria-label':'Boolean Operator'},
              new Option('AND','AND'),new Option('OR','OR'),new Option('NOT','NOT'));
            opSel.value=cl.op;
            opSel.onchange=()=>{cl.op=opSel.value;};
            row.append(opSel);
          }else{
            row.append(el('span',{class:'lit-adv-first-lbl',text:'Suche:'}));
          }
          const termIn=el('input',{type:'text',value:cl.term,placeholder:'Suchbegriff oder Phrase …','aria-label':`Suchbegriff ${idx+1}`});
          termIn.oninput=()=>{cl.term=termIn.value;};
          const fldSel=el('select',{'aria-label':'Suchfeld'},
            new Option('Alle Metadaten','all'),
            new Option('Dokumenttitel','title'),
            new Option('Autor','author'),
            new Option('Abstract','abstract'),
            new Option('Zeitschrift / Verlag','venue'));
          fldSel.value=cl.field;
          fldSel.onchange=()=>{cl.field=fldSel.value;};
          row.append(termIn,el('span',{class:'muted',text:'in'}),fldSel);
          if(idx>0){
            row.append(button('↑',()=>{
              const tmp=advClauses[idx-1];advClauses[idx-1]=advClauses[idx];advClauses[idx]=tmp;paintAdvBody();
            },{class:'quiet',title:'Zeile nach oben','aria-label':'Zeile nach oben'}));
          }
          if(advClauses.length>1){
            row.append(button('✕',()=>{
              advClauses.splice(idx,1);paintAdvBody();
            },{class:'quiet',title:'Zeile entfernen','aria-label':'Zeile entfernen'}));
          }
          if(idx===advClauses.length-1&&advClauses.length<8){
            row.append(button('＋',()=>{
              advClauses.push({op:'AND',term:'',field:'all'});paintAdvBody();
            },{class:'quiet',title:'Weitere Zeile hinzufügen','aria-label':'Weitere Zeile hinzufügen'}));
          }
          rowsWrap.append(row);
        });
        const actionsRow=el('div',{class:'lit-adv-actions'},
          button('Zurücksetzen',()=>{
            advClauses.splice(0,advClauses.length,{op:'AND',term:'',field:'all'},{op:'AND',term:'',field:'all'});
            advModeActive=false;paintAdvBody();
          },{class:'quiet'}),
          button('Erweiterte Suche starten',()=>{advModeActive=true;run(1,false);},{class:'primary'}));
        advBody.append(rowsWrap,actionsRow);
      }else if(activeAdvTab==='command'){
        advBody.append(
          el('div',{class:'lit-adv-row'},cmdFieldSel,cmdOpSel,el('span',{class:'muted',style:'font-size:11.5px',text:'Operatoren in Großbuchstaben: AND / OR / NOT / NEAR / ONEAR'})),
          cmdInput,
          el('div',{class:'lit-adv-actions'},
            button('Reset All',()=>{cmdInput.value='';advModeActive=false;},{class:'quiet'}),
            button('Command Search starten',()=>{advModeActive=true;run(1,false);},{class:'primary'})));
      }else{
        advBody.append(
          el('div',{class:'lit-cit-grid'},
            el('div',{class:'lit-cit-doi'},citFields.doi),
            el('div',{class:'lit-cit-or',text:'ODER nach bibliografischen Angaben:'}),
            el('div',{class:'lit-cit-row-top'},citFields.pubTitle,citFields.volume,citFields.issue,citFields.year,citFields.startPage,citFields.endPage),
            el('div',{class:'lit-cit-row-bot'},citFields.author,citFields.docTitle,citFields.articleNumber)),
          el('div',{class:'lit-adv-actions'},
            button('Reset All',()=>{Object.values(citFields).forEach(i=>{i.value='';});advModeActive=false;},{class:'quiet'}),
            button('Citation Search starten',()=>{advModeActive=true;run(1,false);},{class:'primary'})));
      }
    };
    const paintAdvTabs=()=>{
      for(const td of advTabDefs)advTabBtns[td.id].setAttribute('aria-selected',String(td.id===activeAdvTab));
      paintAdvBody();
    };
    const nlBoolInput=el('textarea',{
      rows:2,
      class:'lit-nl-input',
      placeholder:'Beschreibe in eigenen Worten, wonach du suchst (z. B. „Studien zu Biomasse-KWK mit Wärmespeichern, aber keine reine Photovoltaik, ab 2020“) …'
    });
    const nlBoolExplain=el('div',{class:'lit-nl-explain',hidden:true});
    const nlBoolBtn=button('In Boolean-Abfrage umwandeln',async()=>{
      const raw=nlBoolInput.value.trim();
      if(raw.length<3){hint('Bitte kurz beschreiben, wonach du suchst.');nlBoolInput.focus();return;}
      nlBoolBtn.disabled=true;
      const oldTxt=nlBoolBtn.textContent;
      nlBoolBtn.textContent='Übersetze …';
      try{
        const chosenModel=window.manuscriptAiModel?.get?.()||$('#ai-model')?.value||'';
        const res=await post('/api/literature/nl-to-boolean',{text:raw,model:chosenModel},'nl-to-boolean');
        if(res?.booleanQuery){
          activeAdvTab='command';
          cmdInput.value=res.booleanQuery;
          if(res.yearFrom&&!yearFromIn.value)yearFromIn.value=String(res.yearFrom);
          if(res.yearTo&&!yearToIn.value)yearToIn.value=String(res.yearTo);
          paintAdvTabs();
          nlBoolExplain.hidden=false;
          nlBoolExplain.replaceChildren(
            el('strong',{text:'Erklärung der Suchanfrage:'}),
            el('p',{text:res.explanation||res.booleanQuery}),
            el('div',{class:'tools'},
              button('Mit dieser Boolean-Abfrage suchen',()=>{advModeActive=true;showLiteratureTab(0);run(1,false);},{class:'primary'}))
          );
        }
      }catch(err){
        hint(err.message||'Boolean-Übersetzung fehlgeschlagen.');
      }finally{
        nlBoolBtn.disabled=false;
        nlBoolBtn.textContent=oldTxt;
      }
    },{class:'primary'});
    const nlBoolBox=el('div',{class:'lit-nl-box'},
      el('div',{class:'lit-nl-head'},
        el('strong',{text:'Natürlichsprachliche Suche → Boolean-Abfrage'}),
        el('span',{class:'muted',text:'Übersetzt deine Frage automatisch in AND / OR / NOT und erklärt verständlich, wonach gesucht wird.'})
      ),
      nlBoolInput,
      el('div',{class:'tools'},nlBoolBtn),
      nlBoolExplain
    );
    advDrawer.append(nlBoolBox,advTabsBar,advBody);
    paintAdvTabs();

    const dbBar=el('div',{class:'lit-db-bar'});
    const pubQuickBar=el('div',{class:'lit-pub-bar'});
    let activePublisherPreset='';
    const PUBLISHER_PRESETS=[
      {id:'',label:'Alle Verlage & Formate'},
      {id:'ieee',label:'IEEE Xplore',match:h=>h.database==='ieee'||/ieee/i.test(`${h.publisher||''} ${h.journal||''} ${h.source||''}`)},
      {id:'sciencedirect',label:'ScienceDirect / Elsevier',match:h=>h.database==='sciencedirect'||h.database==='scopus'||/elsevier|sciencedirect|cell press/i.test(`${h.publisher||''} ${h.journal||''} ${h.source||''}`)},
      {id:'springer',label:'Springer Nature',match:h=>h.database==='springer'||/springer|nature|palgrave|biomed central|bmc|lecture notes|lncs/i.test(`${h.publisher||''} ${h.journal||''} ${h.source||''}`)},
      {id:'wiley',label:'Wiley',match:h=>/wiley|blackwell/i.test(`${h.publisher||''} ${h.journal||''} ${h.source||''}`)},
      {id:'acm',label:'ACM Digital Library',match:h=>/\bacm\b|association for computing machinery/i.test(`${h.publisher||''} ${h.journal||''} ${h.source||''}`)},
      {id:'mdpi',label:'MDPI',match:h=>/\bmdpi\b/i.test(`${h.publisher||''} ${h.journal||''} ${h.source||''}`)},
      {id:'taylor',label:'Taylor & Francis',match:h=>/taylor\s*&\s*francis|routledge/i.test(`${h.publisher||''} ${h.journal||''} ${h.source||''}`)},
      {id:'ebooks',label:'eBooks & Fachbücher',match:h=>h.type==='book'||h.type==='chapter'||h.database==='doab'||h.database==='openlibrary'},
    ];

    const filterBar=el('div',{class:'lit-filter-bar'});
    const pubSel=el('select',{'aria-label':'Nach Verlag filtern'},new Option('Alle Verlage',''));
    const journalSel=el('select',{'aria-label':'Nach Journal filtern'},new Option('Alle Journals',''));
    const typeSel=el('select',{'aria-label':'Nach Dokumenttyp filtern'},
      new Option('Alle Typen',''),
      new Option('Zeitschriftenartikel','article'),
      new Option('Konferenzbeitrag','conference'),
      new Option('Preprint','preprint'),
      new Option('eBook / Buch','book'),
      new Option('Buchkapitel','chapter'));
    const quartileSel=el('select',{'aria-label':'Journal-Quartil filtern',title:'Journal-Quartil nach OpenAlex 2-Jahres-Zitationsrate & h-Index (für Zeitschriftenartikel)'},
      new Option('Alle Quartile (Q1–Q4)',''),
      new Option('Q1 (Top 25 %)','Q1'),
      new Option('Q2 (25–50 %)','Q2'),
      new Option('Q3 (50–75 %)','Q3'),
      new Option('Q4 (75–100 %)','Q4'));
    quartileSel.hidden=true;
    const syncQuartileVisibility=()=>{
      quartileSel.hidden=typeSel.value!=='article';
      if(quartileSel.hidden)quartileSel.value='';
    };
    const yearFromIn=el('input',{type:'number',min:1800,max:2100,placeholder:'Jahr ab','aria-label':'Jahr ab',class:'lit-year-in'});
    const yearToIn=el('input',{type:'number',min:1800,max:2100,placeholder:'Jahr bis','aria-label':'Jahr bis',class:'lit-year-in'});
    const textFilterIn=el('input',{type:'search',placeholder:'In Treffern filtern (Autor, Titel, Verlag …)','aria-label':'In Treffern filtern',class:'lit-local-search'});
    const oaOnlyChk=el('input',{type:'checkbox'});
    const resetFiltersBtn=button('Filter zurücksetzen',()=>{
      const hadServerPub=Boolean(activePublisherPreset);
      activePublisherPreset='';
      pubSel.value='';journalSel.value='';typeSel.value='';quartileSel.value='';
      syncQuartileVisibility();
      yearFromIn.value='';yearToIn.value='';textFilterIn.value='';
      oaOnlyChk.checked=false;
      paintPubQuickBar();
      if(hadServerPub&&lastTerm)run(1,false);
      else paintHits();
    },{class:'quiet'});
    filterBar.append(
      pubSel,journalSel,typeSel,quartileSel,
      el('span',{class:'lit-year-group'},yearFromIn,el('span',{text:'–'}),yearToIn),
      textFilterIn,
      el('label',{class:'lit-oa-check'},oaOnlyChk,' Nur Open Access / PDF'),
      resetFiltersBtn);

    const linksBar=el('div',{class:'lit-links'});
    const summaryBar=el('div',{class:'lit-summary',role:'status','aria-live':'polite'});
    const list=el('div',{class:'lit-results-list'});
    const loadMoreWrap=el('div',{class:'lit-load-more',hidden:true});

    // Optional API keys & Zotero Cloud Connect drawer (clean, non-intrusive)
    const scopusKeyIn=el('input',{type:'password',placeholder:'Elsevier API-Key (schaltet Scopus & ScienceDirect frei — dev.elsevier.com)','aria-label':'Elsevier Scopus/ScienceDirect API-Key',autocomplete:'off'});
    const elsevierInstIn=el('input',{type:'password',placeholder:'Optional: Elsevier Insttoken (Uni-/Institutszugang)','aria-label':'Elsevier Insttoken',autocomplete:'off'});
    const springerKeyIn=el('input',{type:'password',placeholder:'Optional: Springer Nature API-Key (dev.springernature.com)','aria-label':'Springer Nature API-Key',autocomplete:'off'});
    const ieeeKeyIn=el('input',{type:'password',placeholder:'Optional: IEEE Xplore API-Key (developer.ieee.org)','aria-label':'IEEE Xplore API-Key',autocomplete:'off'});
    const openAlexKeyIn=el('input',{type:'password',placeholder:'Optional: OpenAlex API-Key (OpenAlex ist ohne Key kostenlos!)','aria-label':'OpenAlex API-Key',autocomplete:'off'});
    const zoteroUserIn=el('input',{type:'text',placeholder:'Zotero User-ID (z. B. 1234567)','aria-label':'Zotero User-ID',autocomplete:'off'});
    const zoteroKeyIn=el('input',{type:'password',placeholder:'Zotero Web API-Key','aria-label':'Zotero Web API-Key',autocomplete:'off'});
    const keysDrawer=el('details',{class:'lit-keys-drawer'},
      el('summary',{text:'Optionale Verlags-API-Schlüssel (Scopus/ScienceDirect, Springer, IEEE, OpenAlex) & Zotero'}),
      el('div',{class:'lit-keys-grid'},
        el('p',{class:'muted',style:'margin:0;font-size:11.5px',text:'Die Administration kann lizenzierte Schnittstellen für die integrierte Suche einrichten. Die Anmeldung zum Lesen beim Verlag erfolgt separat.'}),
        el('div',{class:'key-row'},scopusKeyIn,elsevierInstIn,button('Elsevier speichern',async()=>{
          try{
            if(scopusKeyIn.value.trim())await post('/svc/key',{name:'scopus',value:scopusKeyIn.value});
            if(elsevierInstIn.value.trim())await post('/svc/key',{name:'elsevier_insttoken',value:elsevierInstIn.value});
            scopusKeyIn.value='';elsevierInstIn.value='';
            hint('Elsevier-Schlüssel (Scopus & ScienceDirect) gespeichert.');
            if(query.value.trim().length>=2)run(1,false);
          }catch(error){hint(error.message);}
        })),
        el('div',{class:'key-row'},springerKeyIn,button('Springer speichern',async()=>{
          try{await post('/svc/key',{name:'springer',value:springerKeyIn.value});springerKeyIn.value='';hint('Springer Nature API-Key gespeichert.');if(query.value.trim().length>=2)run(1,false);}
          catch(error){hint(error.message);}
        })),
        el('div',{class:'key-row'},ieeeKeyIn,button('IEEE speichern',async()=>{
          try{await post('/svc/key',{name:'ieee',value:ieeeKeyIn.value});ieeeKeyIn.value='';hint('IEEE Xplore API-Key gespeichert.');if(query.value.trim().length>=2)run(1,false);}
          catch(error){hint(error.message);}
        })),
        el('div',{class:'key-row'},openAlexKeyIn,button('OpenAlex-Key (optional)',async()=>{
          try{await post('/svc/key',{name:'openalex',value:openAlexKeyIn.value});openAlexKeyIn.value='';hint('Optionaler OpenAlex-Schlüssel gespeichert.');if(query.value.trim().length>=2)run(1,false);}
          catch(error){hint(error.message);}
        })),
        el('div',{class:'key-row'},zoteroUserIn,zoteroKeyIn,button('Zotero verbinden',async()=>{
          try{await post('/zotero/connect',{userId:zoteroUserIn.value.trim(),apiKey:zoteroKeyIn.value.trim()});zoteroKeyIn.value='';hint('Zotero Web API verbunden.');}
          catch(error){hint(error.message);}
        }))));

    const DB_DEFS=[
      {id:'openalex',label:'OpenAlex',free:true},
      {id:'crossref',label:'Crossref',free:true},
      {id:'semanticscholar',label:'Semantic Scholar',free:true},
      {id:'dblp',label:'DBLP',free:true},
      {id:'europepmc',label:'Europe PMC',free:true},
      {id:'doaj',label:'DOAJ',free:true},
      {id:'arxiv',label:'arXiv',free:true},
      {id:'hal',label:'HAL',free:true},
      {id:'doab',label:'DOAB eBooks',free:true},
      {id:'openlibrary',label:'Open Library',free:true},
      {id:'scopus',label:'Scopus',free:false},
      {id:'sciencedirect',label:'ScienceDirect',free:false},
      {id:'springer',label:'Springer Nature',free:false},
      {id:'ieee',label:'IEEE Xplore',free:false},
    ];
    let allHits=[],dbInfoMap={},publisherCounts={},activeDbs=new Set(DB_DEFS.map(d=>d.id)),currentPage=1,hasMore=false,totalAvailable=0,lastTerm='';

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

    const paintPubQuickBar=()=>{
      const btns=PUBLISHER_PRESETS.map(p=>{
        const isActive=activePublisherPreset===p.id;
        const upstreamTotal=p.id&&publisherCounts[p.id]?Number(publisherCounts[p.id]):0;
        const localCnt=p.id&&allHits.length&&!activePublisherPreset&&!upstreamTotal?allHits.filter(h=>p.match(h)).length:0;
        const label=upstreamTotal
          ? `${p.label} (${fmtNum(upstreamTotal)})`
          : (isActive&&p.id&&totalAvailable>allHits.length
            ? `${p.label} (${fmtNum(totalAvailable)})`
            : (isActive&&p.id&&allHits.length ? `${p.label} (${fmtNum(allHits.length)})` : (localCnt ? `${p.label} (${localCnt})` : p.label)));
        return button(label,()=>{
          activePublisherPreset=activePublisherPreset===p.id?'':p.id;
          if(activePublisherPreset){
            pubSel.value='';
            // Always re-enable all databases when switching publisher presets so Crossref/OpenAlex publisher hits are never hidden!
            activeDbs=new Set(DB_DEFS.map(d=>d.id));
          }
          paintPubQuickBar();
          paintDbBar();
          if(lastTerm||query.value.trim().length>=2||advModeActive){
            run(1,false);
          }else{
            paintHits();
          }
        },{'aria-pressed':String(isActive),class:'lit-pub-btn',title:upstreamTotal?`${p.label}: ${fmtNum(upstreamTotal)} Gesamttreffer im Verlagskatalog (klicken für direkte Vollsuche)`:p.label});
      });
      pubQuickBar.replaceChildren(el('span',{class:'lit-pub-lbl',text:'Verlag / Format:'}),...btns);
    };

    const paintDbBar=()=>{
      const visibleDefs=DB_DEFS;
      const allActive=visibleDefs.every(d=>activeDbs.has(d.id));
      const allBtn=button('Alle DBs'+(allHits.length?' ('+allHits.length+')':''),()=>{
        activeDbs=new Set(visibleDefs.map(d=>d.id));
        paintDbBar();paintHits();
      },{'aria-pressed':String(allActive),class:'lit-db-btn'});
      const btns=visibleDefs.map(d=>{
        const info=dbInfoMap[d.id]||{count:0,total:0,status:'ok',note:''};
        const cnt=allHits.filter(h=>(h.databases||[h.database]).includes(d.id)).length;
        const pressed=activeDbs.has(d.id);
        const suffix=info.status==='rate_limited'?' (Limit)':allHits.length?' ('+cnt+')':'';
        const tip=info.note||(info.total?d.label+': '+fmtNum(info.total)+' Treffer insgesamt in der Datenbank':(d.free?d.label+' (kostenlos, ohne Key)':d.label));
        return button(d.label+suffix,()=>{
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
      const states={ok:'Abgefragt',missing_key:'Institutions-API nicht eingerichtet',login:'Anmeldung erforderlich',forbidden:'Zugriff verweigert',rate_limited:'Anfragelimit erreicht',skipped:'Durch Verlagsfilter ausgelassen',error:'Technischer Fehler'};
      dbBar.replaceChildren(allBtn,...btns,el('ul',{class:'lit-db-status'},...visibleDefs.map(d=>{
        const info=dbInfoMap[d.id];
        return el('li',{text:d.label+' · '+(info ? (states[info.status]||info.status)+(info.queried?' · '+info.count+' Treffer':'') : 'Noch keine Suche')});
      })));
    };

    const paintHits=()=>{
      list.replaceChildren();
      const pubFilter=pubSel.value;
      const journalFilter=journalSel.value;
      const typeFilter=typeSel.value;
      const qFilter=quartileSel.value;
      const yf=Number(yearFromIn.value)||0;
      const yt=Number(yearToIn.value)||0;
      const tf=textFilterIn.value.trim().toLowerCase();
      const oaOnly=oaOnlyChk.checked;

      let filtered=allHits.filter(hit=>{
        if(!(hit.databases||[hit.database||'crossref']).some(db=>activeDbs.has(db)))return false;
        if(pubFilter&&hit.publisher!==pubFilter)return false;
        if(journalFilter&&hit.journal!==journalFilter)return false;
        if(typeFilter&&hit.type!==typeFilter)return false;
        if(qFilter&&hit.quartile!==qFilter)return false;
        const yr=Number(hit.year)||0;
        if(yf&&(!yr||yr<yf))return false;
        if(yt&&(!yr||yr>yt))return false;
        if(oaOnly&&!hit.openAccess&&!hit.pdfUrl)return false;
        if(tf){
          const hay=`${hit.title||''} ${hit.authors||''} ${hit.journal||''} ${hit.publisher||''} ${hit.doi||''} ${hit.year||''} ${hit.quartile||''}`.toLowerCase();
          if(!tf.split(/\s+/).every(tok=>hay.includes(tok)))return false;
        }
        return true;
      });

      const mode=sortSel.value;
      if(mode==='newest')filtered=[...filtered].sort((a,b)=>(Number(b.year)||0)-(Number(a.year)||0));
      else if(mode==='oldest')filtered=[...filtered].sort((a,b)=>(Number(a.year)||9999)-(Number(b.year)||9999));
      else if(mode==='citations')filtered=[...filtered].sort((a,b)=>(Number(b.cited_by_count)||0)-(Number(a.cited_by_count)||0));

      const summaryParts=[];
      if(allHits.length){
        const pubLbl=activePublisherPreset?(PUBLISHER_PRESETS.find(p=>p.id===activePublisherPreset)?.label||''):'';
        const totalLabel=totalAvailable>allHits.length?` von ${fmtNum(totalAvailable)} Gesamttreffern${pubLbl?' ('+pubLbl+')':''}`:(pubLbl?` (${pubLbl})`:'');
        summaryParts.push(`Geladen: ${fmtNum(allHits.length)}${totalLabel} · Seite ${currentPage} (angezeigt: ${fmtNum(filtered.length)})`);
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
        const qBadge=hit.quartile
          ?el('span',{class:'lit-quartile-badge lit-q-'+hit.quartile.toLowerCase(),text:hit.quartile,title:`Journal-Quartil ${hit.quartile} (Schätzung über OpenAlex · ${hit.quartileMetric||''})`})
          :null;
        const titleRow=el('div',{class:'lit-title-row'},titleEl,el('span',{class:'lit-title-badges'},...(qBadge?[qBadge]:[]),el('span',{class:'lit-db-meta',text:sourceNote})));

        const metaParts=[hit.pdfUrl?'PDF-Link vorhanden':hit.abstract?'Abstract verfügbar':'Metadaten'];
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
          metaRow.append(document.createTextNode(' · '),el('a',{class:'lit-doi-link',href:'https://doi.org/'+hit.doi.split('/').map(encodeURIComponent).join('/'),target:'_blank',rel:'noopener noreferrer',text:'DOI: '+hit.doi}));
        }

        const abstractEl=hit.abstract
          ?el('details',{class:'lit-abstract'},el('summary',{text:'Abstract anzeigen'}),el('p',{text:hit.abstract}))
          :null;

        const tools=el('div',{class:'tools'});
        const landing=hit.doi?'https://doi.org/'+hit.doi:hit.url;
        if(/^https?:\/\//i.test(landing||'')){
          const via=campusType.value==='univie'?'https://uaccess.univie.ac.at/login?'+new URLSearchParams({url:landing}):landing;
          tools.append(el('a',{href:via,target:'_blank',rel:'noopener noreferrer',text:campusType.value==='univie'?'Mit u:access öffnen':campusType.value==='tuwien'?'Artikel über Campus/VPN öffnen':'Institutionellen Zugang beim Artikel öffnen'}));
        }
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

        const myLibBtn=button('In Meine Bibliothek',async()=>{
          myLibBtn.disabled=true;
          try{
            const res=await post('/api/library/items',{item:{
              title:hit.title,authors:hit.authors,year:hit.year,journal:hit.journal,
              publisher:hit.publisher,type:hit.type,doi:hit.doi,url:hit.url,pdfUrl:hit.pdfUrl,
              abstract:hit.abstract,openAccess:hit.openAccess,cited_by_count:hit.cited_by_count,
              database:hit.database,source:hit.source,countries:hit.countries,institutions:hit.institutions,keywords:hit.keywords,
            }},'library-add-hit');
            myLibBtn.textContent=res.duplicate?'Bereits in Bibliothek':'✓ In Bibliothek';
            myLibBtn.classList.add('is-saved');
            hint(res.duplicate?'Quelle ist bereits in „Meine Bibliothek“ vorhanden.':'Quelle in „Meine Bibliothek“ gespeichert.');
          }catch(error){myLibBtn.disabled=false;hint(error.message);}
        },{title:'In deine integrierte lokale Literaturverwaltung „Meine Bibliothek“ übernehmen'});

        const zoteroBtn=button('Externe Literaturverwaltung',async()=>{
          zoteroBtn.disabled=true;
          try{
            const saved=await post('/zotero/save',{items:[{
              title:hit.title,authors:hit.authors,year:hit.year,journal:hit.journal,
              publisher:hit.publisher,type:hit.type,doi:hit.doi,url:hit.url,source:hit.source,
            }]},'save-zotero-sources');
            zoteroBtn.textContent=saved.target==='zotero-web'?'Gesendet ✓':'Gespeichert ✓';
            hint(saved.note||(saved.saved+' Quelle an externe Literaturverwaltung übergeben.'));
          }catch(error){zoteroBtn.disabled=false;hint(error.message);}
        },{title:'An verbundene externe Literaturverwaltung (z. B. Zotero Web API) übergeben'});

        const alreadySaved=Boolean(readingList.has?.(hit));
        const rlBtn=button(alreadySaved?'✓ In Leseliste':'Zur Leseliste',()=>{
          try{
            readingList.add(hit);
            rlBtn.textContent='✓ In Leseliste';
            rlBtn.classList.add('is-saved');
            rlBtn.disabled=true;
          }catch(error){hint(error.message);}
        },{class:alreadySaved?'is-saved':'',disabled:alreadySaved});
        if(hit.retracted){
          titleRow.append(el('span',{class:'lit-retracted-note',text:'⚠ Retracted',title:'Diese Publikation wurde laut OpenAlex/Crossref zurückgezogen.'}));
        }
        tools.append(citeBtn,myLibBtn,bibBtn,zoteroBtn,rlBtn,button('Ähnliche Arbeiten',()=>{
          dialog.close();
          openGroundedEvidenceDialog(hit);
        },{title:'Zitationsbeziehungen und ähnliche Arbeiten zu diesem Treffer erkunden'}));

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
        {label:'IEEE Xplore',url:'https://ieeexplore.ieee.org/search/searchresult.jsp?newsearch=true&queryText='+q},
        {label:'ScienceDirect',url:'https://www.sciencedirect.com/search?qs='+q},
        {label:'SpringerLink',url:'https://link.springer.com/search?query='+q},
        {label:'Wiley Online Library',url:'https://onlinelibrary.wiley.com/action/doSearch?AllField='+q},
        {label:'DOAB eBooks',url:'https://directory.doabooks.org/discover?query='+q},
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

    const loadMoreBtn=button('Weitere 100 Treffer laden',()=>run(currentPage+1,true),{class:'primary'});
    const jumpPageIn=el('input',{type:'number',min:1,max:50,value:'2',style:'width:62px','aria-label':'Zu Seite springen'});
    const jumpPageBtn=button('Zu Seite springen',()=>{
      const target=Math.max(1,Math.min(50,Number(jumpPageIn.value)||1));
      run(target,false);
    },{class:'quiet'});
    loadMoreWrap.append(loadMoreBtn,el('span',{class:'muted',style:'margin-left:10px;font-size:11.5px',text:'Seite:'}),jumpPageIn,jumpPageBtn);

    async function run(page=1,append=false){
      showLiteratureTab(0);
      const token=++searchVersion;
      const term=query.value.trim();
      const useAdv=advModeActive;
      const citationPayload=Object.fromEntries(Object.entries(citFields).map(([k,inp])=>[k,inp.value.trim()]));
      const hasAdvInput=useAdv&&(
        (activeAdvTab==='advanced'&&advClauses.some(c=>c.term.trim().length>=2))||
        (activeAdvTab==='command'&&cmdInput.value.trim().length>=2)||
        (activeAdvTab==='citation'&&Object.values(citationPayload).some(v=>v.length>=2)));
      paintQuickLinks(term||(advClauses[0]?.term||''));
      if(!hasAdvInput&&term.length<2){summaryBar.textContent='';list.textContent='Bitte mindestens zwei Zeichen eingeben oder die Erweiterte Suche ausfüllen.';return;}
      lastTerm=term||cmdInput.value.trim()||advClauses.map(c=>c.term).filter(Boolean).join(' ')||citationPayload.doi||citationPayload.docTitle;
      if(!append){
        allHits=[];
        currentPage=1;
        loadMoreWrap.hidden=true;
        const pubLbl=activePublisherPreset?(PUBLISHER_PRESETS.find(p=>p.id===activePublisherPreset)?.label||''):'';
        summaryBar.textContent=pubLbl
          ?`Durchsuche ${pubLbl} (OpenAlex, Crossref & direkte Verlags-APIs) …`
          :'Durchsuche 10 kostenlose Datenbanken (OpenAlex, Crossref, Semantic Scholar, DBLP, Europe PMC, DOAJ, arXiv, HAL, DOAB eBooks, Open Library) & verbundene Verlage …';
        list.replaceChildren(el('p',{class:'muted',text:'Ergebnisse werden geladen …'}));
      }else{
        loadMoreBtn.disabled=true;
        loadMoreBtn.textContent='Lade Seite '+page+' …';
      }
      try{
        const data=await post('/literature/search',{
          query:term,
          page,
          perPage:100,
          yearFrom:Number(yearFromIn.value)||undefined,
          yearTo:Number(yearToIn.value)||undefined,
          sort:sortSel.value,
          publisherFilter:activePublisherPreset||'all',
          quartileFilter:quartileSel.value||'all',
          docTypeFilter:typeSel.value||'all',
          advancedMode:useAdv?activeAdvTab:'simple',
          clauses:useAdv&&activeAdvTab==='advanced'?advClauses:undefined,
          commandQuery:useAdv&&activeAdvTab==='command'?cmdInput.value.trim():undefined,
          citation:useAdv&&activeAdvTab==='citation'?citationPayload:undefined,
        },'search-literature');
        if(token!==searchVersion)return;
        paintQuickLinks(lastTerm,data.links);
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
        if(data.publisherCounts&&typeof data.publisherCounts==='object'&&Object.keys(data.publisherCounts).length){
          publisherCounts={...publisherCounts,...data.publisherCounts};
        }
        dbInfoMap={};
        for(const d of data.databases||[])dbInfoMap[d.id]=d;
        // If a publisher filter is active or none of the returned hits match the current DB subset, restore all DBs so hits stay visible
        if(allHits.length && !allHits.some(h=>(h.databases||[h.database||'crossref']).some(db=>activeDbs.has(db)))){
          activeDbs=new Set(DB_DEFS.map(d=>d.id));
        }
        rebuildFacetSelects();
        paintDbBar();
        paintPubQuickBar();
        paintHits();
        loadMoreWrap.hidden=!hasMore;
        loadMoreBtn.disabled=false;
        jumpPageIn.value=String(Math.min(50,currentPage+1));
        loadMoreBtn.textContent=`Weitere 100 Treffer laden (Seite ${currentPage+1}${totalAvailable>allHits.length?' · '+fmtNum(totalAvailable)+' gesamt':''})`;
      }catch(error){
        if(token!==searchVersion)return;
        loadMoreBtn.disabled=false;
        loadMoreBtn.textContent='Weitere 100 Treffer laden';
        summaryBar.textContent='';
        list.textContent=error.message;
      }
    }

    pubSel.addEventListener('change',()=>{
      const v=pubSel.value.toLowerCase();
      const mapToPreset=v.includes('ieee')?'ieee'
        :v.includes('elsevier')||v.includes('sciencedirect')?'sciencedirect'
        :v.includes('springer')||v.includes('nature')?'springer'
        :v.includes('wiley')?'wiley'
        :v.includes('acm')||v.includes('computing machinery')?'acm'
        :v.includes('mdpi')?'mdpi'
        :v.includes('taylor')||v.includes('routledge')?'taylor':'';
      if(mapToPreset&&mapToPreset!==activePublisherPreset&&lastTerm){
        activePublisherPreset=mapToPreset;
        pubSel.value='';
        paintPubQuickBar();
        run(1,false);
        return;
      }
      paintHits();
    });
    for(const ctrl of [journalSel,quartileSel,oaOnlyChk]){
      ctrl.addEventListener('change',paintHits);
    }
    typeSel.addEventListener('change',()=>{
      syncQuartileVisibility();
      paintHits();
    });
    sortSel.addEventListener('change',()=>{if(lastTerm)run(1,false);else paintHits();});
    for(const inp of [yearFromIn,yearToIn,textFilterIn]){
      inp.addEventListener('input',paintHits);
    }

    const aiQueryBtn=button('Mit KI optimieren',async()=>{
      const raw=query.value.trim();
      if(raw.length<3){hint('Bitte zuerst eine Forschungsfrage, ein Thema oder einen Satz eingeben.');return;}
      aiQueryBtn.disabled=true;
      const oldLbl=aiQueryBtn.textContent;
      aiQueryBtn.textContent='KI formuliert …';
      try{
        const chosenModel=$('#ai-model')?.value||'';
        const res=await post('/authoring/generate',{feature:'literature_query',model:chosenModel,text:raw},'literature-ai-query');
        if(res?.query){
          query.value=res.query;
          if(res.explanation)summaryBar.textContent=`KI-Suchbegriff: ${res.query} (${res.explanation})`;
          advModeActive=false;
          await run(1,false);
        }
      }catch(err){
        hint(err.message||'KI-Suchformulierung fehlgeschlagen.');
      }finally{
        aiQueryBtn.disabled=false;
        aiQueryBtn.textContent=oldLbl;
      }
    },{title:'Formuliert deine Forschungsfrage mit dem aktiven KI-Modell in optimale englische Fachbegriffe um und startet die Suche'});

    paintDbBar();
    paintPubQuickBar();
    paintQuickLinks(query.value.trim());
    let searchVersion=0;
    const searchHead=el('div',{class:'panel-head lit-search-head'},query,sortSel,aiQueryBtn,button('Suchen',()=>{advModeActive=false;run(1,false);},{class:'primary'}));
    const campusType=el('select',{'aria-label':'Hochschulzugang'},new Option('Verlagsportal','publisher'),new Option('Universität Wien · u:access','univie'),new Option('TU Wien · Campus/VPN','tuwien'),new Option('OpenAthens · Hochschule auswählen','athens'));
    campusType.value=localStorage.getItem('editor.campus.access')||'publisher';
    const campusPages={univie:'https://bibliothek.univie.ac.at/u-access-verbindung.html',tuwien:'https://www.tuwien.at/bibliothek/recherchieren-und-ausleihen/online-zugreifen',athens:'https://my.openathens.net'};
    const campusLogin=el('a',{target:'_blank',rel:'noopener noreferrer'});
    const setCampus=()=>{localStorage.setItem('editor.campus.access',campusType.value);
      campusLogin.href=campusPages[campusType.value]||provider.value;campusLogin.textContent=campusType.value==='athens'?'Bei OpenAthens anmelden':campusType.value==='publisher'?'Institutionellen Zugang beim Verlag öffnen':'Offiziellen Bibliothekszugang öffnen';};
    const institution=el('input',{type:'search','aria-label':'Hochschule suchen',placeholder:'Name der Hochschule'});
    const sites=el('div',{role:'status'}), provider=el('select',{'aria-label':'Verlag'},...Object.entries({Springer:'https://link.springer.com',ScienceDirect:'https://www.sciencedirect.com',IEEE:'https://ieeexplore.ieee.org',Wiley:'https://onlinelibrary.wiley.com'}).map(([label,url])=>new Option(label,url)));
    const outbound=(title,url)=>el('a',{href:url,target:'_blank',rel:'noopener noreferrer',text:title});
    const publisherPage=outbound('Verlagsportal öffnen',provider.value);
    provider.onchange=()=>{publisherPage.href=provider.value;setCampus();};
    campusType.onchange=()=>{setCampus();paintHits();};setCampus();
    const campus=el('section',{},el('h3',{text:'Über Hochschule anmelden'}),el('div',{class:'tools'},campusType,campusLogin),
      el('p',{text:'Öffne die Website deiner Hochschule oder den Artikel beim Verlag und wähle dort den institutionellen Zugang. Die Anmeldung und der Zugriff auf den Volltext erfolgen dort.'}),
      el('div',{class:'tools'},institution,button('Hochschule finden',async()=>{
        try{const response=await fetch('/svc/institutions?'+new URLSearchParams({q:institution.value}));const data=await response.json();
          const options=(data.institutions||[]).filter(i=>/^https:\/\//.test(i.website));
          sites.replaceChildren(...options.map(i=>el('p',{},outbound([i.name,i.city].filter(Boolean).join(' · '),i.website))));
          if(!options.length)sites.textContent='Keine Hochschulwebsite gefunden. Der Zugang über das Verlagsportal ist ebenfalls möglich.';
        }catch{sites.textContent='Das Hochschulverzeichnis ist derzeit nicht erreichbar.';}
      })),sites,el('div',{class:'tools'},provider,publisherPage));
    const saveReview=button('Geladene Treffer ins Review übernehmen',async()=>{
      if(!allHits.length){hint('Zuerst eine Suche ausführen.');return;}saveReview.disabled=true;
      try{hint(await reviewData.importHits(allHits,lastTerm,Object.values(dbInfoMap).filter(db=>db.queried).map(db=>db.label)));}catch(e){hint(e.message);}finally{saveReview.disabled=false;}
    });

    // ---- High-Volume Cursor-Paginated Batch Harvest (500 to 10,000+ papers) ----
    let activeHarvestId='';
    let harvestTimer=null;
    const harvestLimitSel=el('select',{'aria-label':'Massenabruf Zielmenge'},
      new Option('500 Treffer','500'),
      new Option('1.000 Treffer','1000'),
      new Option('2.500 Treffer','2500'),
      new Option('5.000 Treffer','5000'),
      new Option('10.000 Treffer','10000'));
    harvestLimitSel.value='1000';
    const harvestStatus=el('span',{class:'lit-harvest-status',text:''});
    const harvestCancelBtn=button('Abbrechen',async()=>{
      if(!activeHarvestId)return;
      await post(`/api/literature/harvest/${encodeURIComponent(activeHarvestId)}/cancel`,{},'harvest-cancel').catch(()=>{});
      harvestCancelBtn.hidden=true;
    },{class:'quiet',hidden:true});
    const harvestStartBtn=button('Massenabruf starten',async()=>{
      const term=query.value.trim()||lastTerm;
      if(term.length<2){hint('Bitte zuerst einen Suchbegriff eingeben.');query.focus();return;}
      harvestStartBtn.disabled=true;
      harvestCancelBtn.hidden=false;
      harvestStatus.textContent='Starte Cursor-Massenabruf (OpenAlex + Crossref) …';
      try{
        const startRes=await post('/api/literature/harvest/start',{
          query:term,
          maxResults:Number(harvestLimitSel.value)||1000,
          yearFrom:Number(yearFromIn.value)||undefined,
          yearTo:Number(yearToIn.value)||undefined,
          sort:sortSel.value,
        },'harvest-start');
        activeHarvestId=startRes.jobId;
        const poll=async()=>{
          if(!activeHarvestId)return;
          try{
            const st=await get(`/api/literature/harvest/${encodeURIComponent(activeHarvestId)}?includeHits=1`);
            harvestStatus.textContent=`${fmtNum(st.fetched)} / ${fmtNum(st.target||st.maxResults||0)} Paper abgerufen (${st.pages||0} Seiten · ${st.status})`;
            const incomingHits=Array.isArray(st.hits)?st.hits:(Array.isArray(st.items)?st.items:[]);
            if(incomingHits.length){
              const seen=new Set(allHits.map(h=>h.doi?('doi:'+h.doi.toLowerCase()):('t:'+String(h.title||'').toLowerCase().slice(0,64))));
              for(const h of incomingHits){
                const k=h.doi?('doi:'+h.doi.toLowerCase()):('t:'+String(h.title||'').toLowerCase().slice(0,64));
                if(!seen.has(k)){seen.add(k);allHits.push(h);}
              }
              totalAvailable=Math.max(totalAvailable,st.totalAvailable||allHits.length);
              rebuildFacetSelects();
              paintDbBar();
              paintPubQuickBar();
              paintHits();
            }
            if(st.status==='running'){
              harvestTimer=setTimeout(poll,900);
            }else{
              activeHarvestId='';
              harvestStartBtn.disabled=false;
              harvestCancelBtn.hidden=true;
              hint(`Massenabruf abgeschlossen: ${fmtNum(allHits.length)} eindeutige Treffer geladen.`);
            }
          }catch(err){
            activeHarvestId='';
            harvestStartBtn.disabled=false;
            harvestCancelBtn.hidden=true;
            harvestStatus.textContent=err.message||'Abruf unterbrochen.';
          }
        };
        harvestTimer=setTimeout(poll,700);
      }catch(err){
        harvestStartBtn.disabled=false;
        harvestCancelBtn.hidden=true;
        harvestStatus.textContent=err.message||'Massenabruf fehlgeschlagen.';
      }
    },{title:'Lädt bis zu 10.000 deduplizierte Treffer via Cursor-Pagination (ohne 500er-Grenze)'});

    const bulkExportFmtSel=el('select',{'aria-label':'Exportformat'},
      new Option('Export: BibTeX (.bib)','bibtex'),
      new Option('Export: RIS (.ris)','ris'),
      new Option('Export: CSL-JSON','csl-json'),
      new Option('Export: CSV / Excel','csv'),
      new Option('Export: VOSviewer-Netzwerk','vosviewer'));
    const bulkActionsBar=el('div',{class:'lit-bulk-bar'},
      el('div',{class:'lit-bulk-group'},
        el('span',{class:'lit-bulk-lbl',text:'Massenabruf:'}),
        harvestLimitSel,harvestStartBtn,harvestCancelBtn,harvestStatus),
      el('div',{class:'lit-bulk-group'},
        button('Alle in Meine Bibliothek',async()=>{
          if(!allHits.length){hint('Keine Treffer geladen.');return;}
          try{
            const res=await post('/api/library/items',{items:allHits},'library-bulk-add');
            hint(`${fmtNum(res.added)} neue Quellen in „Meine Bibliothek“ gespeichert (${fmtNum(res.updated||0)} aktualisiert).`);
          }catch(e){hint(e.message);}
        }),
        button('PDFs als ZIP laden',async()=>{
          if(!allHits.length){hint('Keine Treffer geladen.');return;}
          hint('Erstelle PDF-ZIP-Paket inkl. library.bib, metadata.csv & Open-Access-Abruf …');
          try{
            const r=await fetch('/api/library/export-pdf-zip',{method:'POST',headers:{'Content-Type':'application/json','X-Editor-Action':'lit-pdf-zip'},body:JSON.stringify({items:allHits.slice(0,250),fetchMissingOa:true,maxOaFetch:40})});
            if(!r.ok)throw Error('ZIP-Export fehlgeschlagen.');
            const blob=await r.blob();
            const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download='literatur-pdfs-paket.zip';a.click();
            setTimeout(()=>URL.revokeObjectURL(a.href),1500);
            hint('PDF-ZIP-Paket heruntergeladen (inkl. BibTeX, CSV, VOSviewer & Report).');
          }catch(e){hint(e.message);}
        }),
        bulkExportFmtSel,
        button('Exportieren',async()=>{
          if(!allHits.length){hint('Keine Treffer geladen.');return;}
          try{
            const data=await post('/api/library/export',{format:bulkExportFmtSel.value,items:allHits},'lit-bulk-export');
            const ext=bulkExportFmtSel.value==='bibtex'?'bib':bulkExportFmtSel.value==='ris'?'ris':bulkExportFmtSel.value==='csv'?'csv':'json';
            const blob=new Blob([data.content||''],{type:data.mime||'text/plain;charset=utf-8'});
            const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=data.filename||`literatursuche.${ext}`;a.click();
            setTimeout(()=>URL.revokeObjectURL(a.href),1500);
            hint(`${fmtNum(allHits.length)} Treffer als ${data.filename||('.'+ext)} exportiert.`);
          }catch(e){hint(e.message);}
        }),
        button('Meine Bibliothek öffnen',()=>{dialog.close();libraryManager.openLibrary();},{class:'quiet'}),
        saveReview));

    const dbAccessDrawer=el('details',{class:'lit-adv-drawer'},
      el('summary',{text:'Datenbanken, Hochschulzugang & optionale Verlags-APIs'}),
      el('div',{class:'lit-adv-body'},campus,el('h3',{text:'Datenbanken und Beiträge zur letzten Suche'}),dbBar,linksBar,keysDrawer));

    // ---- Shared Review & PRISMA State across Tabs 2, 3, 4 ----
    let latestReviewSynthesis=null;
    let studioLibraryCache=[];
    let studioSourceMode='search';
    const prismaDecisions=new Map();
    let prismaOrder=[];

    const getCurrentPrismaCounts=()=>{
      let included=0,excluded=0,maybe=0;
      for(const v of prismaDecisions.values()){
        if(v==='include')included++;
        else if(v==='exclude')excluded++;
        else if(v==='maybe')maybe++;
      }
      const identified=Math.max(allHits.length,totalAvailable>0?Math.min(totalAvailable,allHits.length):allHits.length);
      const screened=allHits.length;
      const assessed=included+maybe;
      return {
        identified,
        duplicates:0,
        screened,
        excludedScreening:excluded,
        assessed,
        excludedFulltext:0,
        included:included||Math.max(0,screened-excluded),
      };
    };

    // ---- Tab 2: Grafiken (High-End 12-Chart Multi-Panel Bibliometrics Studio) ----
    const studioSourceSel=el('select',{'aria-label':'Datenquelle für Grafiken'},
      new Option('Datenquelle: Aktuelle Suchtreffer','search'),
      new Option('Datenquelle: Meine Bibliothek','library'));
    const studioHost=el('div',{class:'lit-studio-host'});
    const studioBar=el('div',{class:'lit-tab-toolbar'},
      studioSourceSel,
      button('Projekt-Bilderordner öffnen',()=>figuresManager.openFiguresFolder(),{class:'quiet'}),
      button('Review-Synthese für Gap-Map berechnen',()=>showLiteratureTab(2),{class:'quiet'}));
    const studioCtrl=mountBibliometricsStudio(studioHost,{
      el,button,post,hint,editor,setSource,
      getItems:()=>studioSourceMode==='library'?studioLibraryCache:(allHits.length?allHits:studioLibraryCache),
      getReviewData:()=>latestReviewSynthesis,
      getPrismaCounts:()=>getCurrentPrismaCounts(),
    });
    studioSourceSel.onchange=async()=>{
      studioSourceMode=studioSourceSel.value;
      if(studioSourceMode==='library'){
        const s=await get('/api/library').catch(()=>({items:[]}));
        studioLibraryCache=s.items||[];
      }
      studioCtrl.refresh();
    };

    // ---- Tab 3: Evidenz (Consensus · Elicit · Review-Synthese · Graue Literatur) ----
    const aiStatusBanner=el('div',{class:'lit-ai-status'},
      el('span',{text:'Prüfe aktive KI- & Recherche-Verbindungen …'}),
      button('Verbindungen konfigurieren',()=>{dialog.close();openConnectionsHub('lit');},{class:'quiet'}));
    const consensusQ=el('input',{type:'text',placeholder:'Forschungsfrage für Evidenz-Barometer (z. B. „Erhöhen Wärmespeicher die Wirtschaftlichkeit von Biomasse-KWK?“)'});
    const consensusOut=el('div',{class:'lit-ev-out'});
    const consensusBtn=button('Consensus Evidenz prüfen',async()=>{
      const items=allHits.length?allHits:studioLibraryCache;
      if(!items.length){hint('Zuerst Literatur suchen oder aus Meine Bibliothek laden.');return;}
      const q=consensusQ.value.trim()||query.value.trim();
      if(!q){hint('Bitte eine Forschungsfrage eingeben.');return;}
      consensusBtn.disabled=true;consensusBtn.textContent='Analysiere Evidenz …';
      try{
        const chosenModel=window.manuscriptAiModel?.get?.()||$('#ai-model')?.value||'';
        const res=await post('/api/research/consensus',{question:q,items:items.slice(0,25),model:chosenModel},'research-consensus');
        const t=Math.max(1,(res.support||0)+(res.mixed||0)+(res.contradict||0));
        const pSup=Math.round((res.support||0)/t*100);
        const pMix=Math.round((res.mixed||0)/t*100);
        const pCon=Math.max(0,100-pSup-pMix);
        consensusOut.replaceChildren(
          el('div',{class:'lit-consensus-meter'},
            el('div',{class:'lit-cm-seg is-sup',style:`width:${pSup}%`,title:`Unterstützt: ${pSup}%`}),
            el('div',{class:'lit-cm-seg is-mix',style:`width:${pMix}%`,title:`Gemischt: ${pMix}%`}),
            el('div',{class:'lit-cm-seg is-con',style:`width:${pCon}%`,title:`Widerspricht: ${pCon}%`})),
          el('div',{class:'lit-cm-legend'},
            el('span',{text:`Unterstützt: ${res.support||0} (${pSup} %)`}),
            el('span',{text:`Gemischt / unklar: ${res.mixed||0} (${pMix} %)`}),
            el('span',{text:`Widerspricht: ${res.contradict||0} (${pCon} %)`}),
            el('span',{class:'muted',text:`Quelle: ${res.engine==='ai'?'KI-Modell':'Heuristik (ohne KI-Key)'}`})),
          res.summary?el('p',{class:'lit-ev-summary',text:res.summary}):null,
          el('div',{class:'lit-ev-rows'},...(res.papers||[]).slice(0,15).map(p=>el('div',{class:'lit-ev-row'},
            el('strong',{text:`[${p.stance||'mixed'}] ${p.title||p.id}`}),
            el('p',{class:'muted',text:p.rationale||''})))));
      }catch(err){consensusOut.textContent=err.message;}
      finally{consensusBtn.disabled=false;consensusBtn.textContent='Consensus Evidenz prüfen';}
    },{class:'primary'});

    const elicitColsIn=el('input',{type:'text',value:'Methode, Stichprobe / Datensatz, Hauptergebnis, Limitationen',placeholder:'Kommagetrennte Extraktions-Spalten …'});
    const elicitOut=el('div',{class:'lit-ev-out'});
    const elicitBtn=button('Elicit-Tabelle extrahieren',async()=>{
      const items=allHits.length?allHits:studioLibraryCache;
      if(!items.length){hint('Zuerst Literatur suchen.');return;}
      const columns=elicitColsIn.value.split(',').map(s=>s.trim()).filter(Boolean);
      elicitBtn.disabled=true;elicitBtn.textContent='Extrahiere Spalten …';
      try{
        const chosenModel=window.manuscriptAiModel?.get?.()||$('#ai-model')?.value||'';
        const res=await post('/api/research/elicit',{items:items.slice(0,20),columns,model:chosenModel},'research-elicit');
        const cols=res.columns||columns;
        const tbl=el('table',{class:'lib-review-table'},
          el('thead',{},el('tr',{},el('th',{text:'Paper'}),...cols.map(c=>el('th',{text:c})))),
          el('tbody',{},...(res.rows||[]).map(row=>el('tr',{},
            el('td',{},el('strong',{text:row.title||row.id}),el('div',{class:'muted',text:row.year||''})),
            ...cols.map(c=>el('td',{text:row.values?.[c]||'–'}))))));
        elicitOut.replaceChildren(tbl);
      }catch(err){elicitOut.textContent=err.message;}
      finally{elicitBtn.disabled=false;elicitBtn.textContent='Elicit-Tabelle extrahieren';}
    });

    const synthOut=el('div',{class:'lit-ev-out'});
    const synthBtn=button('Korpus-Review-Synthese (Lücken, Fragen, Taxonomie)',async()=>{
      const items=allHits.length?allHits:studioLibraryCache;
      if(!items.length){hint('Zuerst Literatur suchen.');return;}
      synthBtn.disabled=true;synthBtn.textContent='Synthetisiere Korpus …';
      try{
        const chosenModel=window.manuscriptAiModel?.get?.()||$('#ai-model')?.value||'';
        const res=await post('/api/research/review-synthesis',{items:items.slice(0,120),researchFocus:query.value.trim(),model:chosenModel},'lit-review-synth');
        latestReviewSynthesis=res;
        synthOut.replaceChildren(
          el('p',{class:'lit-ev-summary',text:res.narrative||`Synthese für ${items.length} Paper abgeschlossen.`}),
          el('div',{class:'tools'},
            button('Gap-Map & Taxonomie in Grafiken öffnen',()=>{showLiteratureTab(1);studioCtrl.refresh();},{class:'primary'}),
            button('Vollständigen Synthese-Dialog öffnen',()=>libraryManager.openReviewSynthesisDialog(items),{class:'quiet'})),
          res.researchGaps?.length?el('div',{class:'lit-ev-sub'},el('strong',{text:'Forschungslücken:'}),el('ul',{},...res.researchGaps.slice(0,5).map(g=>el('li',{text:typeof g==='string'?g:`${g.gap}: ${g.evidence||''}`})))):null,
          res.researchQuestions?.length?el('div',{class:'lit-ev-sub'},el('strong',{text:'Vorgeschlagene Forschungsfragen:'}),el('ul',{},...res.researchQuestions.slice(0,4).map(q=>el('li',{text:typeof q==='string'?q:q.question})))):null);
      }catch(err){synthOut.textContent=err.message;}
      finally{synthBtn.disabled=false;synthBtn.textContent='Korpus-Review-Synthese (Lücken, Fragen, Taxonomie)';}
    });

    const greyQ=el('input',{type:'search',placeholder:'Graue Literatur & Reports (SearXNG / Perplexica / Exa / Tavily) …'});
    const greyOut=el('div',{class:'lit-ev-out'});
    const greyBtn=button('Graue Literatur suchen',async()=>{
      const q=greyQ.value.trim()||query.value.trim();
      if(q.length<2){hint('Bitte Suchbegriff eingeben.');return;}
      greyBtn.disabled=true;greyBtn.textContent='Suche …';
      try{
        const res=await post('/api/research/grey-search',{query:q,limit:12},'lit-grey-search');
        const hits=res.results||[];
        greyOut.replaceChildren(
          el('p',{class:'muted',text:`Quelle: ${res.provider||'Standard'} · ${hits.length} Treffer${res.answer?' · Antwort: '+res.answer.slice(0,220):''}`}),
          ...hits.map(r=>el('div',{class:'lit-ev-row'},
            el('a',{href:r.url,target:'_blank',rel:'noopener noreferrer',text:r.title||r.url}),
            r.snippet?el('p',{class:'muted',text:r.snippet}):null)));
      }catch(err){greyOut.textContent=err.message;}
      finally{greyBtn.disabled=false;greyBtn.textContent='Graue Literatur suchen';}
    });

    const evidencePanel=el('section',{class:'lit-ev-panel'},
      aiStatusBanner,
      el('div',{class:'lit-ev-card'},
        el('h3',{text:'Consensus Evidenz-Barometer'}),
        el('div',{class:'tools'},consensusQ,consensusBtn),
        consensusOut),
      el('div',{class:'lit-ev-card'},
        el('h3',{text:'Elicit Strukturierte Datenextraktion'}),
        el('div',{class:'tools'},elicitColsIn,elicitBtn),
        elicitOut),
      el('div',{class:'lit-ev-card'},
        el('h3',{text:'Korpus-Synthese (Gemeinsamkeiten, Forschungslücken & Forschungsfragen)'}),
        el('div',{class:'tools'},synthBtn),
        synthOut),
      el('div',{class:'lit-ev-card'},
        el('h3',{text:'Graue Literatur & Web-Reports (Open-Source SearXNG / Perplexica / Cloud-APIs)'}),
        el('div',{class:'tools'},greyQ,greyBtn),
        greyOut));

    // ---- Tab 4: PRISMA (AI Criteria from Manuscript + ASReview Active Learning + AI Screening) ----
    const prismaRqIn=el('input',{type:'text',placeholder:'Forschungsfrage / Review-Ziel …'});
    const prismaIncIn=el('textarea',{rows:2,placeholder:'Einschlusskriterien (eine pro Zeile oder kommagetrennt) …'});
    const prismaExcIn=el('textarea',{rows:2,placeholder:'Ausschlusskriterien (eine pro Zeile oder kommagetrennt) …'});
    const prismaStatus=el('div',{class:'lit-prisma-summary',text:'Noch kein Screening gestartet.'});
    const prismaList=el('div',{class:'lit-prisma-list'});

    const paintPrismaList=()=>{
      const counts=getCurrentPrismaCounts();
      prismaStatus.textContent=`Identifiziert: ${fmtNum(counts.identified)} · Gescreent: ${fmtNum(counts.screened)} · Eingeschlossen: ${fmtNum(counts.included)} · Ausgeschlossen: ${fmtNum(counts.excludedScreening)} · Unklar: ${Math.max(0,counts.assessed-counts.included)}`;
      const items=prismaOrder.length?prismaOrder:allHits;
      if(!items.length){
        prismaList.replaceChildren(el('p',{class:'empty',text:'Suche zuerst Literatur im Tab „Treffer“, um das PRISMA-Screening und Active Learning zu starten.'}));
        return;
      }
      const frag=document.createDocumentFragment();
      for(const item of items.slice(0,80)){
        const id=item.id||item.doi||item.title;
        const dec=prismaDecisions.get(id)||'';
        const row=el('div',{class:'lit-prisma-row'+(dec?` is-${dec}`:'')});
        const meta=el('div',{class:'lit-prisma-info'},
          el('strong',{text:item.title||'Ohne Titel'}),
          el('div',{class:'muted',text:`${item.authors||''} ${item.year?'('+item.year+')':''}${item._activePct!=null?' · Relevanz: '+item._activePct+' %':''}${item._aiReason?' · KI: '+item._aiReason:''}`}),
          item.abstract?el('p',{class:'lit-prisma-abs',text:String(item.abstract).slice(0,260)+(String(item.abstract).length>260?' …':'')}):null);
        const setDec=(next)=>{
          prismaDecisions.set(id,dec===next?'':next);
          paintPrismaList();
        };
        const acts=el('div',{class:'lit-prisma-acts'},
          button('✓ Einschließen',()=>setDec('include'),{class:dec==='include'?'primary':'quiet'}),
          button('? Unklar',()=>setDec('maybe'),{class:dec==='maybe'?'primary':'quiet'}),
          button('✕ Ausschließen',()=>setDec('exclude'),{class:dec==='exclude'?'primary':'quiet'}));
        row.append(meta,acts);
        frag.append(row);
      }
      prismaList.replaceChildren(frag);
    };

    const derivePrismaBtn=button('Aus offenem Manuskript ableiten',async()=>{
      derivePrismaBtn.disabled=true;derivePrismaBtn.textContent='Analysiere Manuskript …';
      try{
        const chosenModel=window.manuscriptAiModel?.get?.()||$('#ai-model')?.value||'';
        const res=await post('/api/research/prisma/criteria',{manuscriptText:editor?.value||'',model:chosenModel},'prisma-criteria');
        if(res.researchQuestion)prismaRqIn.value=res.researchQuestion;
        const inc=res.inclusionCriteria||res.inclusion;
        const exc=res.exclusionCriteria||res.exclusion;
        if(Array.isArray(inc))prismaIncIn.value=inc.join('\n');
        if(Array.isArray(exc))prismaExcIn.value=exc.join('\n');
        hint('PRISMA-Kriterien aus dem offenen Manuskript abgeleitet.');
      }catch(err){hint(err.message);}
      finally{derivePrismaBtn.disabled=false;derivePrismaBtn.textContent='Aus offenem Manuskript ableiten';}
    },{class:'primary'});

    const activeRankBtn=button('Active-Learning neu sortieren (ASReview)',async()=>{
      if(!allHits.length){hint('Keine Treffer vorhanden.');return;}
      const decisions=Object.fromEntries(prismaDecisions.entries());
      try{
        const res=await post('/api/research/prisma/active-rank',{
          items:allHits.map(h=>({id:h.id||h.doi||h.title,title:h.title,abstract:h.abstract,keywords:h.keywords})),
          decisions,
          researchQuestion:prismaRqIn.value,
        },'prisma-active-rank');
        const byId=new Map(allHits.map(h=>[h.id||h.doi||h.title,h]));
        prismaOrder=(res.ranked||[]).map(r=>{const h=byId.get(r.id);return h?{...h,_activePct:r.relevancePct}:null;}).filter(Boolean);
        paintPrismaList();
        hint('Treffer per Active-Learning nach geschätzter Relevanz neu gereiht.');
      }catch(err){hint(err.message);}
    });

    const aiScreenBtn=button('KI-Screening starten',async()=>{
      if(!allHits.length){hint('Keine Treffer vorhanden.');return;}
      aiScreenBtn.disabled=true;aiScreenBtn.textContent='KI screent …';
      try{
        const chosenModel=window.manuscriptAiModel?.get?.()||$('#ai-model')?.value||'';
        const res=await post('/api/research/prisma/screen',{
          items:allHits.slice(0,30).map(h=>({id:h.id||h.doi||h.title,title:h.title,abstract:h.abstract,year:h.year,journal:h.journal})),
          researchQuestion:prismaRqIn.value,
          inclusionCriteria:prismaIncIn.value.split(/\n+/).map(s=>s.trim()).filter(Boolean),
          exclusionCriteria:prismaExcIn.value.split(/\n+/).map(s=>s.trim()).filter(Boolean),
          model:chosenModel,
        },'prisma-ai-screen');
        const byId=new Map(allHits.map(h=>[h.id||h.doi||h.title,h]));
        for(const d of res.decisions||[]){
          if(d.id&&d.decision){
            prismaDecisions.set(d.id,d.decision);
            const item=byId.get(d.id);
            if(item&&d.reason)item._aiReason=d.reason;
          }
        }
        paintPrismaList();
        hint(`KI-Screening abgeschlossen (${(res.decisions||[]).length} Paper bewertet — jederzeit manuell überstimmbar).`);
      }catch(err){hint(err.message);}
      finally{aiScreenBtn.disabled=false;aiScreenBtn.textContent='KI-Screening starten';}
    });

    const exportAsReviewBtn=button('ASReview-CSV exportieren',()=>{
      if(!allHits.length){hint('Keine Treffer vorhanden.');return;}
      const esc=v=>`"${String(v??'').replace(/"/g,'""')}"`;
      const lines=[['title','abstract','doi','year','included'].join(',')];
      for(const h of allHits){
        const dec=prismaDecisions.get(h.id||h.doi||h.title)||'';
        const inc=dec==='include'?'1':dec==='exclude'?'0':'';
        lines.push([esc(h.title),esc(h.abstract),esc(h.doi),esc(h.year),esc(inc)].join(','));
      }
      const blob=new Blob([lines.join('\n')],{type:'text/csv;charset=utf-8'});
      const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download='asreview-screening.csv';a.click();
      setTimeout(()=>URL.revokeObjectURL(a.href),1500);
      hint('ASReview-kompatible CSV heruntergeladen.');
    },{class:'quiet'});

    const prismaPanel=el('section',{class:'lit-prisma-panel'},
      el('div',{class:'lit-prisma-criteria'},
        el('div',{class:'tools'},
          derivePrismaBtn,
          activeRankBtn,
          aiScreenBtn,
          exportAsReviewBtn,
          button('PRISMA-Diagramm in Grafiken öffnen',()=>{showLiteratureTab(1);studioCtrl.refresh();},{class:'quiet'})),
        el('div',{class:'lit-prisma-grid'},
          el('label',{},'Forschungsfrage',prismaRqIn),
          el('label',{},'Einschlusskriterien',prismaIncIn),
          el('label',{},'Ausschlusskriterien',prismaExcIn))),
      prismaStatus,
      prismaList);

    const panels=[
      el('section',{},searchHead,pubQuickBar,filterBar,advDrawer,dbAccessDrawer,bulkActionsBar,summaryBar,list,loadMoreWrap),
      el('section',{},studioBar,studioHost),
      evidencePanel,
      prismaPanel,
    ];
    const tabs=['Treffer','Grafiken','Evidenz','PRISMA'].map((name,i)=>button(name,()=>showLiteratureTab(i),{role:'tab',id:'lit-tab-'+i,'aria-controls':'lit-panel-'+i}));
    function showLiteratureTab(index){
      tabs.forEach((tab,i)=>{tab.setAttribute('aria-selected',String(index===i));tab.tabIndex=index===i?0:-1;panels[i].hidden=index!==i;});
      if(index===1){
        if(!allHits.length&&!studioLibraryCache.length){
          get('/api/library').then(s=>{studioLibraryCache=s.items||[];studioCtrl.refresh();}).catch(()=>studioCtrl.refresh());
        }else{
          studioCtrl.refresh();
        }
      }
      if(index===2){
        get('/api/research/connectors').then(c=>{
          const osActive=(c.openSource||[]).filter(x=>x.configured).map(x=>x.label);
          const clActive=(c.cloud||[]).filter(x=>x.configured).map(x=>x.label);
          const activeModel=window.manuscriptAiModel?.get?.()||$('#ai-model')?.value||'Standard-KI';
          aiStatusBanner.firstChild.textContent=`KI-Modell: ${activeModel} · Open-Source-Stack: ${osActive.length?osActive.join(', '):'lokaler Fallback aktiv'}${clActive.length?' · Cloud-APIs: '+clActive.join(', '):''}`;
        }).catch(()=>{});
      }
      if(index===3)paintPrismaList();
    }
    tabs.forEach((tab,i)=>{panels[i].id='lit-panel-'+i;panels[i].setAttribute('role','tabpanel');panels[i].setAttribute('aria-labelledby',tab.id);
      tab.onkeydown=ev=>{const dest=({ArrowLeft:(i+3)%4,ArrowRight:(i+1)%4,Home:0,End:3})[ev.key];if(dest!==undefined){ev.preventDefault();showLiteratureTab(dest);tabs[dest].focus();}};});
    dialog.append(el('div',{class:'work-tabs',role:'tablist','aria-label':'Literatursuche'},...tabs),...panels,
      el('div',{class:'actions'},button('Schließen',()=>dialog.close(),{class:'primary'})));
    showLiteratureTab(0);
    query.addEventListener('input',()=>paintQuickLinks(query.value.trim()));
    query.addEventListener('keydown',event=>{if(event.key==='Enter'){event.preventDefault();advModeActive=false;run(1,false);}});
    document.body.append(dialog);
    dialog.addEventListener('close',()=>{
      if(harvestTimer)clearTimeout(harvestTimer);
      activeHarvestId='';
      dialog.remove();
    });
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
    const anchorCard=explicitRange?.anchorCard&&explicitRange.anchorCard.isConnected?explicitRange.anchorCard:null;
    side.show('review');
    const dock=$('#review-dock');
    if(!dock)return;
    dock.hidden=false;

    // Mount cleanly right inside the clicked style card when triggered from Schreibprüfung,
    // otherwise as a dedicated box at the top of #review-dock.
    const hostBox=el('div',{class:'rewrite-inline-box','data-variant-card':anchorCard?'0':'1'});
    if(anchorCard){
      anchorCard.querySelectorAll('.rewrite-inline-box').forEach(n=>n.remove());
      anchorCard.append(hostBox);
    }else{
      dock.querySelectorAll(':scope > .rewrite-inline-box').forEach(n=>n.remove());
      dock.prepend(hostBox);
    }

    const statusLine=el('div',{class:'rewrite-inline-status',text:scope==='paragraph'?'Absatz wird stilistisch überarbeitet …':'Satz wird stilistisch überarbeitet …'});
    hostBox.append(statusLine);
    try{
      if(anchorCard)anchorCard.scrollIntoView({behavior:'smooth',block:'nearest'});
      else{
        const sideBody=dock.closest('.side-body');
        if(sideBody)sideBody.scrollTop=0;
      }
    }catch{}
    if(!range?.text?.trim()){statusLine.textContent='Kein Satz an dieser Stelle erkannt.';return;}

    const applyRewriteText=async(nextRawText,chosenLabel)=>{
      const finalText=String(nextRawText||'').trim();
      if(!finalText){hint('Bitte eine nicht-leere Formulierung eingeben.');return false;}
      const currentVal=editor.value;
      let s=range.start,e=range.end;
      if(currentVal.slice(s,e)!==range.text){
        const relocated=currentVal.indexOf(range.text);
        if(relocated<0){
          hint('Der Originalsatz wurde zwischenzeitlich verändert. Bitte erneut auf „Satz überarbeiten“ klicken.');
          return false;
        }
        s=relocated;e=relocated+range.text.length;
      }
      const liveCard=hostBox.closest('.card')||anchorCard;
      hostBox.remove();
      if(liveCard)liveCard.remove();
      const nextSource=currentVal.slice(0,s)+finalText+currentVal.slice(e);
      if(wordMode()){
        const ok=await shared.patchSource(nextSource,s+finalText.length);
        if(!ok){
          await setSource(nextSource,s+finalText.length);
        }
      }else{
        await setSource(nextSource,s+finalText.length);
      }
      window.manuscriptReview?.schedule?.();
      document.dispatchEvent(new CustomEvent('manuscript-request-save',{detail:{reason:'style-rewrite'}}));
      hint(chosenLabel?`Formulierung („${chosenLabel}“) übernommen.`:'Überarbeiteten Satz übernommen.');
      return true;
    };

    const critiqueReason=String(range.reason||'').trim();
    const renderInlineRewriteUi=(variants,sourceLabel,perKeySource={},aiError='')=>{
      hostBox.replaceChildren();
      const headRow=el('div',{class:'rewrite-inline-head'},
        el('strong',{text:'Vorschläge zum Überarbeiten'}),
        button('Schließen',()=>hostBox.remove(),{class:'rewrite-inline-close'})
      );
      hostBox.append(headRow);
      if(critiqueReason){
        hostBox.append(el('p',{class:'rewrite-inline-critique',text:'Ziel: '+critiqueReason}));
      }

      const labels=[['concise','Straffer'],['plain','Verständlicher'],['academic','Akademisch']];
      const origClean=range.text.trim();
      const origDisplay=typeof window.manuscriptLatexToWordDisplay==='function'?window.manuscriptLatexToWordDisplay(origClean):origClean;
      const seenNorm=new Set([normalizeStyleComparable(origClean),normalizeStyleComparable(origDisplay)]);
      let created=0;

      // Inline editable custom draft (pre-filled with current sentence, updated when clicking "Anpassen")
      const editInput=el('textarea',{
        class:'rewrite-custom-input',
        rows:'3',
        'aria-label':'Satz direkt bearbeiten',
      });
      editInput.value=origClean;

      for(const [key,label] of labels){
        const text=typeof variants?.[key]==='string'?variants[key].trim().replace(/^```(?:latex|tex)?\s*|```$/g,''):'';
        const cleanDisplay=typeof window.manuscriptLatexToWordDisplay==='function'?window.manuscriptLatexToWordDisplay(text):text;
        const normText=normalizeStyleComparable(text);
        const normDisplay=normalizeStyleComparable(cleanDisplay);
        if(!text||!normText||seenNorm.has(normText)||seenNorm.has(normDisplay))continue;
        seenNorm.add(normText);seenNorm.add(normDisplay);
        created++;
        const opt=el('div',{class:'rewrite-option'});
        const optHead=el('div',{class:'rewrite-option-head'},
          el('span',{class:'rewrite-option-label',text:label}),
          el('span',{class:'rewrite-option-src',text:perKeySource[key]||sourceLabel})
        );
        const fullPreview=el('div',{class:'rewrite-option-text',text:cleanDisplay});
        const optTools=el('div',{class:'tools'},
          button('Übernehmen',()=>applyRewriteText(text,label),{class:'primary'}),
          button('Anpassen',()=>{editInput.value=text;editInput.focus();})
        );
        opt.append(optHead,fullPreview,optTools);
        hostBox.append(opt);
      }

      if(!created){
        const info=el('p',{class:'rewrite-inline-note',text:aiError
          ?`Kein automatischer KI-Vorschlag (${modelNotice(aiError)}). Du kannst den Satz unten direkt anpassen oder über „Verbinden“ ein KI-Modell aktivieren.`
          :'Kein echter Alternativsatz ohne Wiederholung verfügbar. Du kannst den Satz unten direkt bearbeiten oder über „Verbinden“ ein KI-Modell für stilistische Umformulierungen aktivieren.'});
        hostBox.append(info);
      }else if(aiError){
        hostBox.append(el('p',{class:'rewrite-inline-note',text:'Lokale Vorschläge aktiv ('+modelNotice(aiError)+').'}));
      }

      const customBox=el('div',{class:'rewrite-custom-box'},
        el('label',{class:'rewrite-custom-label',text:'Direkt bearbeiten & übernehmen'}),
        editInput,
        el('div',{class:'tools'},
          button('Änderung übernehmen',()=>applyRewriteText(editInput.value,'Eigene Fassung'),{class:'primary'}),
          button('Neu generieren',()=>rewritePassage(scope,contextHint,range)),
          !created?button('KI verbinden',()=>openConnectionsHub('ai')):null
        )
      );
      hostBox.append(customBox);
      return created;
    };

    try{
      const caps=await get('/authoring/capabilities').catch(()=>({models:[]}));
      const models=Array.isArray(caps.models)?caps.models:[];
      const picked=window.manuscriptAiModel?.get?.()||$('#ai-model')?.value||'';
      const chosen=models.find(m=>m.id===picked&&m.ready)||models.find(m=>m.ready)||null;
      const localVariants=buildLocalStyleVariants(range.text,critiqueReason);
      let variants={...localVariants};
      let sourceLabel='Lokale Stilprüfung';
      const perKeySource={};
      let aiError='';
      const origNorm=normalizeStyleComparable(range.text);
      if(chosen){
        sourceLabel=chosen.label||chosen.id;
        try{
          const data=await post('/authoring/generate',{feature:'style',model:chosen.id,text:range.text,reason:critiqueReason},'generate-selection');
          if(data?.aiError)aiError=String(data.aiError);
          let ai={};
          if(data&&(data.concise||data.plain||data.academic))ai=data;
          else if(typeof data?.answer==='string'&&!/^(?:null|undefined)$/i.test(data.answer.trim())){
            try{const parsed=JSON.parse(data.answer);if(parsed&&typeof parsed==='object')ai=parsed;}catch{ai={concise:data.answer};}
          }else if(data?.suggestion&&!/^(?:null|undefined)$/i.test(String(data.suggestion).trim()))ai={concise:data.suggestion};
          const resolvedSource=data?._source==='local'?'Lokale Stilprüfung':sourceLabel;
          const merged={};
          for(const key of ['concise','plain','academic']){
            const aiText=typeof ai[key]==='string'&&!/^(?:null|undefined)$/i.test(ai[key].trim())?ai[key].trim():'';
            if(aiText&&normalizeStyleComparable(aiText)!==origNorm){
              merged[key]=aiText;
              perKeySource[key]=resolvedSource;
            }else if(localVariants[key]&&normalizeStyleComparable(localVariants[key])!==origNorm){
              merged[key]=localVariants[key];
              perKeySource[key]='Lokale Stilprüfung';
            }
          }
          variants=merged;
        }catch(err){
          aiError=err?.message||'KI-Anfrage fehlgeschlagen.';
          variants=localVariants;
          sourceLabel='Lokale Stilprüfung';
        }
      }
      renderInlineRewriteUi(variants,sourceLabel,perKeySource,aiError);
    }catch(error){
      statusLine.textContent=modelNotice(error.message);
    }
  }
  window.manuscriptRewriteRange=range=>rewritePassage('sentence',null,range);
  window.manuscriptOpenConnections=(tab='ai')=>openConnectionsHub(tab);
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
    const ctxSel=$('#ai-context-mode');
    if(ctxSel){ctxSel.value='selection';ctxSel.dispatchEvent(new Event('change'));}
    const box=$('#ai-chat-text');
    if(box){
      box.value=`Zu dieser markierten Stelle („${text.slice(0,140)}${text.length>140?'…':''}“): `;
      box.focus();
    }
  }

  // Right-click Action 3: Combined Normal Literature Search + AI Source Research on highlighted sentence
  async function openSourceResearchDialog(sentenceText='',range=null){
    document.getElementById('source-research-dialog')?.remove();
    const cleanText=String(sentenceText||'').replace(/\s+/g,' ').trim();
    if(cleanText.length<3){hint('Bitte zuerst einen Satz oder Begriff markieren.');return;}
    const dlg=el('dialog',{id:'source-research-dialog',class:'src-research-dialog','aria-labelledby':'src-research-title'});
    const litBox=el('div',{class:'src-res-col'},el('h3',{text:'Klassische Literatursuche (OpenAlex, Crossref, IEEE, Springer, DOAJ …)'}),el('p',{class:'muted',text:'Durchsuche Datenbanken …'}));
    const aiBox=el('div',{class:'src-res-col'},el('h3',{text:'KI-Quellenrecherche & Einordnung'}),el('p',{class:'muted',text:'Analysiere Aussage & suche passende Belege …'}));

    const insertKey=async(bibkey)=>{
      const citeTex='\\cite{'+bibkey+'}';
      const at=range?.end??editor.selectionEnd??editor.value.length;
      const lead=editor.value[at-1]&&!/[\s([{]/.test(editor.value[at-1])?' ':'';
      await setSource(editor.value.slice(0,at)+lead+citeTex+editor.value.slice(at),at+lead.length+citeTex.length);
      hint(`Zitat \\cite{${bibkey}} eingefügt.`);
    };

    dlg.append(
      el('div',{class:'panel-head'},
        el('h2',{id:'src-research-title',text:'Quellen recherchieren'}),
        el('div',{style:'display:flex;gap:6px'},
          button('In voller Literatursuche öffnen',()=>{dlg.close();openLiterature(cleanText.slice(0,120));}),
          button('Schließen',()=>dlg.close(),{class:'primary'}))),
      el('div',{class:'word-menu-selection',text:`„${cleanText.slice(0,220)}${cleanText.length>220?'…':''}“`}),
      el('div',{class:'src-res-grid'},litBox,aiBox));
    document.body.append(dlg);
    dlg.addEventListener('close',()=>dlg.remove());
    dlg.showModal();

    // 1. Run real literature search in parallel
    post('/literature/search',{query:cleanText.slice(0,160),page:1,sort:'relevance'},'search-literature')
      .then(data=>{
        const hits=(data?.hits||[]).slice(0,8);
        const listEl=el('div',{class:'lit-results-list'});
        if(!hits.length){
          listEl.append(el('p',{class:'muted',text:'Keine direkten Literaturtreffer für den vollständigen Satz. Nutze „In voller Literatursuche öffnen“ mit kürzeren Fachbegriffen.'}));
        }else{
          for(const h of hits){
            const card=el('article',{class:'lit-card'});
            const tLink=h.url?el('a',{href:h.url,target:'_blank',rel:'noopener noreferrer',class:'lit-title-link',text:h.title}):el('strong',{text:h.title});
            const meta=el('div',{class:'lit-meta-line',text:[h.authors,h.year,h.journal||h.publisher,h.quartile||''].filter(Boolean).join(' · ')});
            const citeBtn=button('Zitieren',async()=>{
              citeBtn.disabled=true;
              try{
                const saved=await post('/references/add',{type:h.type,title:h.title,authors:h.authors,year:h.year,journal:h.journal,publisher:h.publisher,doi:h.doi,url:h.url},'add-to-bib');
                if(saved?.key){await insertKey(saved.key);citeBtn.textContent=`Zitiert (${saved.key})`;}
              }catch(err){citeBtn.disabled=false;hint(err.message);}
            },{class:'primary'});
            card.append(tLink,meta,el('div',{class:'tools'},citeBtn));
            listEl.append(card);
          }
        }
        litBox.replaceChildren(el('h3',{text:`Klassische Literatursuche (${hits.length} Top-Treffer)`}),listEl);
      })
      .catch(err=>{
        litBox.replaceChildren(el('h3',{text:'Klassische Literatursuche'}),el('p',{class:'muted',text:err.message||'Suche fehlgeschlagen.'}));
      });

    // 2. Run AI source search & evidence check in parallel
    const chosenModel=$('#ai-model')?.value||'';
    post('/authoring/generate',{
      feature:'chat',
      model:chosenModel,
      useGoogleSearch:true,
      contextMode:'selection',
      sourceText:editor.value,
      selection:{text:cleanText,start:range?.start||0,end:range?.end||0},
      question:`Recherchiere passende wissenschaftliche Quellen, Standards oder Schlüsselstudien, die folgende Aussage belegen oder kritisch einordnen können. Nenne konkrete Suchbegriffe und Autor/Jahr-Anker (keine erfundenen DOIs):\n\n„${cleanText}“`,
    },'generate-selection')
      .then(res=>{
        const ans=res?.answer||res?.text||res?.suggestion||'Keine KI-Antwort verfügbar.';
        const wrap=el('div',{class:'src-ai-answer',text:ans});
        const nodes=[el('h3',{text:`KI-Quellenrecherche${res?.model?` (${res.model})`:''}`}),wrap];
        if(Array.isArray(res?.sources)&&res.sources.length){
          const srcList=el('div',{class:'ws-chat-sources'},el('div',{class:'ws-chat-sources-title',text:'Verifizierte Web-Quellen (Google-Suche):'}));
          for(const s of res.sources.slice(0,6)){
            if(s?.uri)srcList.append(el('a',{href:s.uri,target:'_blank',rel:'noopener noreferrer',text:s.title||s.uri}));
          }
          nodes.push(srcList);
        }
        aiBox.replaceChildren(...nodes);
      })
      .catch(err=>{
        aiBox.replaceChildren(
          el('h3',{text:'KI-Quellenrecherche'}),
          el('p',{class:'muted',text:err.message||'Kein aktives KI-Modell verbunden.'}),
          button('KI verbinden …',()=>{dlg.close();openConnectionsHub('ai');}));
      });
  }

  // Right-click Action 4: Find Matching Citation from local project .bib AND all connected citation managers (Zotero, Mendeley, JabRef, EndNote, Citavi)
  async function openFindCitationDialog(sentenceText='',range=null){
    document.getElementById('find-citation-dialog')?.remove();
    const cleanText=String(sentenceText||'').replace(/\s+/g,' ').trim();
    const dlg=el('dialog',{id:'find-citation-dialog',class:'find-cite-dialog','aria-labelledby':'find-cite-title'});
    const queryIn=el('input',{type:'search',value:cleanText.slice(0,200),placeholder:'Satz, Fachbegriff, Autor oder Jahr …','aria-label':'Suchtext für passendes Zitat',style:'flex:1'});
    const sourcesInfo=el('p',{class:'muted',role:'status',text:'Durchsuche Projekt-Bibliothek (.bib) und verbundene Zitierprogramme …'});
    const resultsWrap=el('div',{class:'lit-results-list'});

    const runMatch=async()=>{
      const q=queryIn.value.trim();
      resultsWrap.replaceChildren(el('p',{class:'muted',text:'Suche passende Referenzen …'}));
      try{
        const data=await post('/svc/citations/match',{sentence:q,includeExternal:true,limit:14});
        const srcLabels=(data.searchedSources||[]).map(s=>`${s.label} (${s.count})`).join(' · ');
        sourcesInfo.textContent=srcLabels?`Durchsucht: ${srcLabels}`:'Noch keine Quellen in Projekt-.bib oder Zitierprogrammen.';
        const matches=Array.isArray(data.matches)?data.matches:[];
        resultsWrap.replaceChildren();
        if(!matches.length){
          resultsWrap.append(
            el('p',{class:'muted',text:'Keine passende Quelle in deiner Projekt-Bibliothek oder verbundenen Zitierprogrammen gefunden.'}),
            el('div',{class:'tools'},
              button('Zitierprogramm verbinden (Zotero, Mendeley, JabRef, EndNote, Citavi)',()=>{dlg.close();openConnectionsHub('citations');},{class:'primary'}),
              button('Online in Literatur suchen',()=>{dlg.close();openLiterature(q.slice(0,120));})));
          return;
        }
        for(const m of matches){
          const card=el('article',{class:'lit-card'});
          const badge=el('span',{class:'lit-db-meta',text:`${m.sourceLabel}${m.score>0?` · Relevanz ${m.score}`:''}`});
          const head=el('div',{class:'lit-title-row'},el('strong',{text:m.title||m.key}),badge);
          const meta=el('div',{class:'lit-meta-line',text:[m.authors,m.year,m.journal,m.key?`Schlüssel: ${m.key}`:''].filter(Boolean).join(' · ')});
          const citeBtn=button(m.inProjectBib?`\\cite{${m.key}} einfügen`:'In .bib übernehmen & zitieren',async()=>{
            citeBtn.disabled=true;
            try{
              let finalKey=m.key;
              if(!m.inProjectBib){
                const saved=m.bibtex
                  ?await post('/references/bibtex',{bibtex:m.bibtex},'add-to-bib')
                  :await post('/references/add',{title:m.title,authors:m.authors,year:m.year,journal:m.journal,doi:m.doi,url:m.url},'add-to-bib');
                finalKey=saved?.key||saved?.keys?.[0]||finalKey;
              }
              const citeTex='\\cite{'+finalKey+'}';
              const at=range?.end??(wordMode()?shared.currentSelection?.()?.end:editor.selectionEnd)??editor.value.length;
              const lead=editor.value[at-1]&&!/[\s([{]/.test(editor.value[at-1])?' ':'';
              await setSource(editor.value.slice(0,at)+lead+citeTex+editor.value.slice(at),at+lead.length+citeTex.length);
              hint(`Zitat \\cite{${finalKey}} eingefügt (${m.sourceLabel}).`);
              dlg.close();
            }catch(err){
              citeBtn.disabled=false;
              hint(err.message);
            }
          },{class:'primary'});
          card.append(head,meta,el('div',{class:'tools'},citeBtn));
          resultsWrap.append(card);
        }
      }catch(err){
        sourcesInfo.textContent=err.message||'Suche fehlgeschlagen.';
      }
    };

    queryIn.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();runMatch();}});
    dlg.append(
      el('div',{class:'panel-head'},
        el('h2',{id:'find-cite-title',text:'Passendes Zitat finden'}),
        button('Zitierprogramme verwalten',()=>{dlg.close();openConnectionsHub('citations');},{class:'quiet'})),
      el('div',{class:'panel-head'},queryIn,button('Suchen',runMatch,{class:'primary'})),
      sourcesInfo,
      resultsWrap,
      el('div',{class:'actions'},button('Schließen',()=>dlg.close())));
    document.body.append(dlg);
    dlg.addEventListener('close',()=>dlg.remove());
    dlg.showModal();
    runMatch();
  }

  const wordMenu=el('div',{id:'word-menu',hidden:true,role:'menu','aria-label':'Textaktionen'});
  document.body.append(wordMenu);
  let ollamaMenuAbort=null,menuAnchor={x:12,y:12};
  function closeWordMenu(){
    ollamaMenuAbort?.abort();
    ollamaMenuAbort=null;
    wordMenu.hidden=true;
  }
  function repositionWordMenu(){
    if(wordMenu.hidden)return;
    const rect=wordMenu.getBoundingClientRect();
    const w=rect.width||300,h=rect.height||220;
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

    const sample=(range?.text||String(getSelection()||'')).replace(/\s+/g,' ').trim();
    const headerNode=sample.length>=3
      ?el('div',{class:'word-menu-selection',text:'„'+(sample.length>95?sample.slice(0,92)+'…':sample)+'“'})
      :el('p',{class:'word-menu-note',text:'Tipp: Satz oder Begriff markieren für gezielte Aktionen.'});

    // Focused 4-action right-click menu: Fragen stellen | Überarbeiten | Quellen recherchieren | Passendes Zitat finden
    const actions=[
      button('Fragen stellen',()=>{closeWordMenu();askModel(targetSnap);},{role:'menuitem',title:'Markierte Stelle im KI-Chat besprechen (Kontext: Markierte Stelle)'}),
      button('Überarbeiten',()=>{
        closeWordMenu();
        if(wordMode())rewritePassage('sentence',targetSnap);
        else $('#wording')?.click();
      },{role:'menuitem',title:'Markierten Satz oder Absatz unter Wahrung der Fachbegriffe überarbeiten'}),
      button('Quellen recherchieren',()=>{
        closeWordMenu();
        openSourceResearchDialog(sample,range);
      },{role:'menuitem',title:'Klassische Literatursuche & KI-Quellenrecherche parallel für diese Stelle starten'}),
      button('Passendes Zitat finden',()=>{
        closeWordMenu();
        openFindCitationDialog(sample,range);
      },{role:'menuitem',title:'Passende Referenz aus Projekt-.bib, Zotero, Mendeley, JabRef, EndNote oder Citavi finden'}),
    ];

    wordMenu.replaceChildren(headerNode,el('hr',{class:'word-menu-sep'}),...actions);
    wordMenu.hidden=false;
    repositionWordMenu();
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
          el('div',{class:'quote',text:String(note.quote||'').slice(0,160),title:span?'Zur Textstelle springen':'Die Textstelle wurde inzwischen geändert.',onclick:()=>{if(span)reveal(span[0],span[1]);}}));
        const commentBox=el('div',{class:'text note-editable-text',text:note.comment||'(Kommentar anklicken zum Bearbeiten)',title:'Klicken, um Kommentar zu bearbeiten'});
        commentBox.onclick=()=>{
          if(commentBox.dataset.editing==='1')return;
          commentBox.dataset.editing='1';
          const editTa=el('textarea',{rows:3,style:'width:100%;margin-top:4px',value:note.comment||''});
          editTa.value=note.comment||'';
          const saveEdit=()=>{
            note.comment=editTa.value.trim();
            note.updated=new Date().toISOString();
            write(key,note);
            paint();
          };
          const editTools=el('div',{class:'tools'},
            button('Speichern',saveEdit,{class:'primary'}),
            button('Abbrechen',()=>paint(),{class:'quiet'}));
          commentBox.replaceChildren(editTa,editTools);
          editTa.focus();
        };
        card.append(commentBox);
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
            if(window.manuscriptWorkspace?.createTaskFromContext){
              window.manuscriptWorkspace.createTaskFromContext({kind:'comment',label:note.comment||note.quote||'Kommentar prüfen',quote:note.quote||'',start:span?.[0]??null});
            }else{
              tasksApi.addTask(note.comment||note.quote||'Kommentar prüfen',note.quote||'',span?.[0]??null);
              hint('Kommentar als Aufgabe übernommen.');
            }
          },{title:'Aus diesem Kommentar eine Aufgabe erstellen'}),
          button('An KI-Chat',()=>{
            if(typeof window.manuscriptSendCommentToChat==='function'){
              window.manuscriptSendCommentToChat(note);
            }else{
              side.show('chat');
              const ta=$('#ai-chat-text');
              if(ta){ta.value=`Kommentar zu „${String(note.quote||'').slice(0,180)}“: ${note.comment||''}`;ta.focus();}
            }
          },{title:'Diesen Kommentar im KI-Chat besprechen'}),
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
      document.body.classList.toggle('track-changes-active',on);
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
  const reviewDataRef={current:{tasks:[]}};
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
    return {
      addTask,
      all:()=>rows,
      load(data){
        if(Array.isArray(data.tasks))rows=data.tasks;
        reviewDataRef.current.tasks=rows;
        paint();
        document.dispatchEvent(new CustomEvent('manuscript-review-loaded'));
      },
      syncRef(){
        if(Array.isArray(reviewDataRef.current.tasks))rows=reviewDataRef.current.tasks;
        side.badges.tasks.textContent=openCount()?String(openCount()):'';
      },
      paint,
    };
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
    return {
      all:()=>Array.isArray(reviewDataRef.current?.talk)?reviewDataRef.current.talk:rows,
      load(data){
        if(Array.isArray(data.talk)){
          rows=data.talk;
          if(reviewDataRef.current)reviewDataRef.current.talk=data.talk;
        }
        if(window.manuscriptShell?.firebaseSync?.refreshChat){
          window.manuscriptShell.firebaseSync.refreshChat();
        }else{
          paint();
        }
      },
      paint,
    };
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
    const msg=el('p',{class:'muted',role:'status'});
    if(auth.quickSignInAvailable&&!auth.passcodeConfigured){
      const nameField=el('input',{type:'text',placeholder:'Anzeigename (optional)','aria-label':'Anzeigename',autocomplete:'name'});
      const dlg=el('dialog',{id:'auth-gate'},
        el('h2',{text:'4writing · Vorab-Anmeldung'}),
        el('p',{class:'muted',text:'Im Vorab-Zugang sind noch keine Zugangsdaten erforderlich. Ein Klick startet deine Sitzung.'}),
        nameField,msg,
        el('div',{class:'actions'},
          button('Zur Startseite',()=>{location.assign('/start');}),
          button('Ohne Zugangsdaten fortfahren',async()=>{
            try{
              const res=await post('/auth/quick',{name:nameField.value.trim()},'auth-quick');
              if(res?.token)window.__SESSION_TOKEN__=res.token;
              dlg.close();
              const check=await get('/auth/status').catch(()=>null);
              if(check?.authenticated){location.reload();}
            }catch(error){msg.textContent=error.message||'Anmeldung fehlgeschlagen.';}
          },{class:'primary'})));
      document.body.append(dlg);dlg.showModal();
      return;
    }
    const pass=el('input',{type:'password',placeholder:'Zugangscode eingeben','aria-label':'Zugangscode',autocomplete:'current-password'});
    const dlg=el('dialog',{id:'auth-gate'},el('h2',{text:'Geschützte Instanz'}),el('p',{class:'muted',text:'Bitte den Zugangscode dieser Manuskript-Instanz eingeben.'}),pass,msg,
      el('div',{class:'actions'},button('Zur Startseite',()=>{location.assign('/start');}),button('Anmelden',async()=>{
        try{
          const res=await post('/auth/login',{passcode:pass.value},'auth-login');
          if(res?.token)window.__SESSION_TOKEN__=res.token;
          dlg.close();location.reload();
        }catch(error){msg.textContent=error.message||'Falscher Code.';}
      },{class:'primary'})));
    pass.addEventListener('keydown',event=>{if(event.key==='Enter'){event.preventDefault();dlg.querySelector('button.primary')?.click();}});
    document.body.append(dlg);dlg.showModal();pass.focus();
  }).catch(()=>{});

  // ------------------------------------------------------------ status bar & far-left live activity tracker
  const status=el('footer',{id:'status-bar'});
  const stateBox=$('#state');

  // Live Activity Tracker (far-left slot of #status-bar)
  const activitySpinner=el('span',{class:'activity-spinner','aria-hidden':'true'});
  const activityLabel=el('span',{class:'activity-label',text:'Bereit'});
  const activityTimer=el('span',{class:'activity-timer',text:''});
  const activityBar=el('div',{id:'activity-indicator',class:'activity-indicator',role:'status','aria-live':'polite','data-busy':'false',title:'Aktive Hintergrundprozesse'},
    activitySpinner,activityLabel,activityTimer);

  const activeTasks=[];
  let taskSeq=0;
  let lastDoneText='';
  let lastDoneUntil=0;
  let stateBuildToken=null;

  const describeNetworkTask=(urlStr,method='GET',actionHeader='')=>{
    const u=String(urlStr||'');
    const act=String(actionHeader||'').toLowerCase();
    const m=String(method||'GET').toUpperCase();
    if(!u.startsWith('/')&&!u.startsWith(location.origin))return '';
    const path=u.startsWith(location.origin)?u.slice(location.origin.length):u;
    // Never track silent background polling, saves, comments/tasks review sync, or lightweight status checks
    if(/^\/(save\b|svc\/review\b|api\/billing|auth\/status|api\/connections|project\/styles|project\/snapshots|github\/status|cloud\/status|health\b)/.test(path))return '';
    // Only track major user-triggered long-running operations
    if(/\/(build|compile|render|pdf-build|project\/pdf)/.test(path)||act.includes('build'))return 'PDF wird kompiliert …';
    if(/\/project\/plagiarism\/check/.test(path)||act.includes('plagiarism-open'))return 'Plagiatsprüfung läuft …';
    if(/\/project\/plagiarism\/turnitin\/submit/.test(path)||act.includes('turnitin-submit'))return 'Sende an Turnitin / iThenticate …';
    if(/\/project\/plagiarism\/turnitin\/status/.test(path))return 'Prüfe Turnitin-Bericht …';
    if(/\/project\/preflight/.test(path)||act.includes('preflight'))return 'Pre-Flight-Prüfung läuft …';
    if(/critique|gutachten/i.test(path+act))return 'KI-Gesamtgutachten wird erstellt …';
    if(/\/svc\/ai-detect|ai-detect/.test(path+act))return 'KI-Erkennung läuft …';
    if(/\/svc\/(spelling|languagetool|language\/check)/.test(path)||act==='spelling-check')return 'Schreibprüfung läuft …';
    if(/\/svc\/(author|rewrite|rephrase|humanize|wording|language\/(?!check))/.test(path)||act.includes('rewrite')||act.includes('author')||act.includes('humanize')||act.includes('wording'))return 'KI überarbeitet Text …';
    if(/\/svc\/translate/.test(path)||act.includes('translate'))return 'Übersetzung läuft …';
    if(/\/svc\/(chat|assistant)/.test(path)||act.includes('chat'))return 'KI antwortet …';
    if(/\/(literature\/search|literature\/resolve-pdf|svc\/zotero|zotero\/import)/.test(path)||act==='search-literature')return 'Literatursuche läuft …';
    if(/\/github\/(push|sync|commit|templates|import)/.test(path)||act.includes('github-push')||act.includes('github-sync'))return 'GitHub-Abgleich läuft …';
    if(/\/cloud\/(sync|push|pull|upload)/.test(path)||act.includes('cloud-sync'))return 'Cloud-Synchronisation läuft …';
    if(/\/(docx|export)\b/.test(path)||act.includes('export'))return 'Dokument wird exportiert …';
    if(/\/(templates|guidelines)\/(apply|import|sync)/.test(path)&&m==='POST')return 'Vorlage / Richtlinien werden angewendet …';
    return '';
  };

  const renderActivity=()=>{
    const now=Date.now();
    const visibleTasks=activeTasks.filter(t=>t.visible);
    if(visibleTasks.length){
      const current=visibleTasks[visibleTasks.length-1];
      const extra=visibleTasks.length>1?` (+${visibleTasks.length-1})`:'';
      const elapsedSec=Math.max(0,Math.floor((now-current.startedAt)/1000));
      activityBar.dataset.busy='true';
      activityLabel.textContent=current.label+extra;
      activityTimer.textContent=elapsedSec>=2?`${elapsedSec} s`:'';
      activityBar.title=visibleTasks.map(t=>`• ${t.label}`).join('\n');
    }else if(lastDoneText&&now<lastDoneUntil){
      activityBar.dataset.busy='done';
      activityLabel.textContent=lastDoneText;
      activityTimer.textContent='';
      activityBar.title=lastDoneText;
    }else{
      activityBar.dataset.busy='false';
      activityLabel.textContent='Bereit';
      activityTimer.textContent='';
      activityBar.title='Zeigt nur laufende längere Aufgaben (z. B. PDF-Kompilierung, Plagiatscheck, KI-Gutachten)';
    }
  };

  const ACTIVITY_GRACE_MS=420;
  const activityApi={
    start(label,id,{immediate=false}={}){
      const token=id||`act-${++taskSeq}`;
      const existing=activeTasks.find(t=>t.id===token);
      if(existing){
        existing.label=String(label||'Wird ausgeführt …');
        if(immediate){
          clearTimeout(existing.timer);
          existing.visible=true;
        }
      }else{
        const entry={id:token,label:String(label||'Wird ausgeführt …'),startedAt:Date.now(),visible:Boolean(immediate),timer:null};
        if(!immediate){
          entry.timer=setTimeout(()=>{
            entry.visible=true;
            renderActivity();
          },ACTIVITY_GRACE_MS);
        }
        activeTasks.push(entry);
      }
      renderActivity();
      return ()=>activityApi.finish(token);
    },
    finish(token,doneLabel){
      const idx=activeTasks.findIndex(t=>t.id===token);
      if(idx>=0){
        const [removed]=activeTasks.splice(idx,1);
        clearTimeout(removed.timer);
        // Only show "Fertig: …" if the operation was actually visible (lasted > grace period)
        if(removed.visible){
          const clean=(doneLabel||removed.label).replace(/\s*…\s*$/,'').replace(/\s+läuft$/i,' abgeschlossen').replace(/\s+wird kompiliert$/i,' erstellt');
          lastDoneText=`Fertig: ${clean}`;
          lastDoneUntil=Date.now()+2200;
        }
      }
      renderActivity();
    },
    async track(label,fn){
      const done=activityApi.start(label,undefined,{immediate:true});
      try{return await fn();}finally{done();}
    },
    list:()=>activeTasks.map(({id,label,startedAt,visible})=>({id,label,startedAt,visible})),
  };
  window.manuscriptActivity=activityApi;

  // Instrument window.fetch once so PDF builds, AI calls, plagiarism, cloud & GitHub sync always show live progress
  if(!window.__manuscriptFetchInstrumented&&typeof window.fetch==='function'){
    window.__manuscriptFetchInstrumented=true;
    const origFetch=window.fetch.bind(window);
    window.fetch=(input,init)=>{
      const url=typeof input==='string'?input:input?.url||'';
      const method=(init?.method||input?.method||'GET').toUpperCase();
      let actionHeader='';
      try{
        const h=init?.headers;
        if(h instanceof Headers)actionHeader=h.get('X-Editor-Action')||'';
        else if(h&&typeof h==='object')actionHeader=h['X-Editor-Action']||h['x-editor-action']||'';
      }catch{}
      const label=describeNetworkTask(url,method,actionHeader);
      if(!label)return origFetch(input,init);
      const done=activityApi.start(label);
      return Promise.resolve(origFetch(input,init)).finally(()=>done());
    };
  }

  const pdfChip=button('PDF',()=>dialogs.buildLog(),{id:'status-pdf-chip',title:'Build-Protokoll öffnen'});
  const autoBox=el('input',{type:'checkbox'});
  autoBox.checked=localStorage.getItem('shell-autosave')!=='0';
  autoBox.onchange=()=>localStorage.setItem('shell-autosave',autoBox.checked?'1':'0');
  const langChip=el('span',{id:'status-lang-chip',text:'Englisch (GB)',title:'Sprache der Schreibprüfung'});
  const styleChip=button('',()=>{openTab('Quellen',{reveal:true});$('#cite-style')?.focus();},{id:'status-style-chip',title:'Zitierstil ändern'});
  const templateChip=button('',()=>openTab('Layout',{reveal:true}),{id:'status-template-chip',title:'Vorlage ändern'});
  const cloudChip=button('Cloud: aus',()=>dialogs.cloud(),{id:'status-cloud-chip',title:'Cloud-Abgleich einrichten'});
  const who=$('#github-who');
  const autoSaveLabel=el('label',{id:'status-autosave-label',title:'Nach kurzer Schreibpause von selbst speichern'},autoBox,' Auto-Speichern');
  const statusPaneGroup=el('span',{id:'status-pane-group',class:'status-pane-group',role:'group','aria-label':'Ansicht wechseln'},...statusPaneBtns);
  const statusZoomGroup=el('span',{id:'status-zoom-group',class:'status-zoom-group',role:'group','aria-label':'Zoom'},
    el('button',{type:'button',class:'status-zoom-btn',text:'−','aria-label':'Verkleinern',title:'Text und PDF verkleinern',onclick:()=>setZoom(zoom-.1)}),
    el('button',{type:'button',class:'status-zoom-reset',title:'Zoom auf 100 % zurücksetzen',onclick:()=>setZoom(1)},statusZoomValue),
    el('button',{type:'button',class:'status-zoom-btn',text:'+','aria-label':'Vergrößern',title:'Text und PDF vergrößern',onclick:()=>setZoom(zoom+.1)}));
  status.append(activityBar,stateBox,pdfChip,$('.word-count'),statusPaneGroup,statusAiChip,langChip,styleChip,templateChip,cloudChip,
    ...(who?[who]:[]),autoSaveLabel,statusZoomGroup);
  document.body.append(status);
  const paintStatus=()=>{
    const dirty=ctx.isDirty();
    saveChip.dataset.state=dirty?'dirty':'saved';
    saveChip.textContent=dirty?'Nicht gespeichert':'Gespeichert';
    const message=(stateBox.textContent||'').trim();
    // Prevent duplicate "PDF aktuell" next to #status-pdf-chip
    stateBox.hidden=!message||/^(?:pdf[:\s]+aktuell|pdf\s+erstellt|gespeichert|gespeichert\s*·\s*live-vorschau\s+aktiv)$/i.test(message);
    const pdfBad=hasLocalLatex&&/fehlgeschlagen|nicht erreichbar/i.test(message);
    const cols=currentPdfColumns();
    const isBuilding=Boolean(window.manuscriptPdfCompiling)||(/wird erstellt|wird kompiliert|aktualisiere|läuft|…/i.test(message)&&!/aktuell|aktualisiert/i.test(message));
    if(isBuilding&&!stateBuildToken){
      stateBuildToken='state-pdf-build';
      activityApi.start(/pdf/i.test(message)?'PDF wird kompiliert …':message.slice(0,48),stateBuildToken);
    }else if(!isBuilding&&stateBuildToken){
      activityApi.finish(stateBuildToken);
      stateBuildToken=null;
    }
    renderActivity();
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
  setInterval(paintStatus,500);paintStatus();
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
  // ------------------------------------------------------------ Fokus-Ansicht (Dark Backdrop + Crisp Light Sheet + Active Paragraph Focus)
  let readingModeActive=false;
  let readingFocusRuler=true;
  let readingHeaderHover=false;
  let readingHeaderHideTimer=null;

  // Sleek top reading progress hairline + invisible hover zone that glides in the real <header>
  const readingProgressFill=el('div',{class:'reading-progress-fill'});
  const readingProgressBar=el('div',{id:'reading-progress-bar','aria-hidden':'true'},readingProgressFill);
  const readingHoverZone=el('div',{id:'reading-hover-zone',title:'Maus nach oben bewegen, um Menüleiste einzublenden'});
  document.body.prepend(readingProgressBar,readingHoverZone);

  const showReadingHeader=()=>{
    if(!readingModeActive)return;
    clearTimeout(readingHeaderHideTimer);
    readingHeaderHover=true;
    document.body.classList.add('reading-header-open');
  };
  const scheduleHideReadingHeader=()=>{
    clearTimeout(readingHeaderHideTimer);
    readingHeaderHideTimer=setTimeout(()=>{
      if(!readingModeActive)return;
      if(activeRibbonMenu||header.matches(':hover')||readingHoverZone.matches(':hover'))return;
      readingHeaderHover=false;
      document.body.classList.remove('reading-header-open');
    },260);
  };
  readingHoverZone.addEventListener('mouseenter',showReadingHeader);
  header.addEventListener('mouseenter',showReadingHeader);
  header.addEventListener('focusin',showReadingHeader);
  readingHoverZone.addEventListener('mouseleave',scheduleHideReadingHeader);
  header.addEventListener('mouseleave',scheduleHideReadingHeader);

  // Reading progress tracking
  const updateReadingProgress=()=>{
    if(!readingModeActive)return;
    const pane=document.querySelector('main > .source-pane');
    if(!pane)return;
    const max=Math.max(1,pane.scrollHeight-pane.clientHeight);
    const pct=Math.max(0,Math.min(100,(pane.scrollTop/max)*100));
    readingProgressFill.style.width=`${pct.toFixed(1)}%`;
  };
  document.querySelector('main > .source-pane')?.addEventListener('scroll',updateReadingProgress,{passive:true});

  // Compact Design & View Popover (accessible anytime from the unified right quick-rail in BOTH Normal & Focus View)
  const readingThemeBtns=[
    {id:'petrol-standard',label:'Petrol · Hell',title:'Ruhiges Hell-Design'},
    {id:'warm-paper',label:'Warmes Papier',title:'Warmes Papier-Design'},
    {id:'night',label:'Nachtmodus',title:'Dunkles Manuskript, helle Schrift'},
    {id:'hc-light',label:'Hoher Kontrast Hell',title:'WCAG 2.2 AA Hell'},
    {id:'hc-dark',label:'Hoher Kontrast Dunkel',title:'WCAG 2.2 AA Dunkel'},
  ].map(opt=>button(opt.label,()=>{
    window.manuscriptAppearance?.update?.({theme:opt.id,darkKeepWhitePaper:false});
    syncReadingChrome();
  },{class:'rt-theme-btn','data-rt-theme':opt.id,title:opt.title}));

  const readingBrightSlider=el('input',{
    type:'range',min:70,max:115,step:5,value:100,
    class:'rt-bright-slider',
    'aria-label':'Helligkeit anpassen',
    oninput:()=>{
      const val=Number(readingBrightSlider.value)||100;
      readingBrightVal.textContent=`${val}%`;
      window.manuscriptAppearance?.update?.({brightness:val});
    },
  });
  const readingBrightVal=el('span',{class:'rt-bright-val',text:'100%'});
  const readingDesignPopover=el('div',{id:'reading-design-popover',hidden:true,role:'dialog','aria-label':'Darstellung und Ansicht'},
    el('div',{class:'rdp-title',text:'Darstellung & Ansicht'}),
    el('div',{class:'rdp-themes'},...readingThemeBtns),
    el('div',{class:'rdp-bright'},el('span',{text:'Helligkeit'}),readingBrightSlider,readingBrightVal),
    el('div',{class:'rdp-foot'},
      button('Barrierearme HTML-Ansicht',()=>{readingDesignPopover.hidden=true;openAccessibleHtmlPreview();},{class:'quiet'}),
      button('Alle Design-Optionen …',()=>{readingDesignPopover.hidden=true;window.manuscriptAppearance?.openDarstellung?.()||window.manuscriptAppearance?.open?.('design');},{class:'quiet'})));
  document.body.append(readingDesignPopover);
  document.addEventListener('pointerdown',e=>{
    if(!readingDesignPopover.hidden&&!readingDesignPopover.contains(e.target)&&!e.target.closest?.('#rm-design-btn')){
      readingDesignPopover.hidden=true;
      side.qrDesignBtn?.setAttribute('aria-expanded','false');
    }
  });

  function syncReadingChrome(){
    document.body.classList.toggle('reading-mode',readingModeActive);
    document.body.classList.toggle('reading-focus-soft',readingModeActive&&readingFocusRuler);
    if(!readingModeActive){
      document.body.classList.remove('reading-header-open','reading-focus-soft');
    }else{
      updateReadingProgress();
    }
    $('#reading-mode-btn')?.setAttribute('aria-pressed',String(readingModeActive));
    side.qrFocusToggle?.setAttribute('aria-pressed',String(readingModeActive));
    side.qrParaDimBtn?.setAttribute('aria-pressed',String(readingModeActive&&readingFocusRuler));
    const ap=window.manuscriptAppearance?.get?.();
    if(ap){
      for(const tb of readingThemeBtns){
        tb.setAttribute('aria-pressed',String(ap.theme===tb.dataset.rtTheme));
      }
      const bVal=Math.max(70,Math.min(115,Number(ap.brightness)||100));
      readingBrightSlider.value=String(bVal);
      readingBrightVal.textContent=`${bVal}%`;
    }
  }
  document.addEventListener('manuscript-appearance-changed',()=>syncReadingChrome());
  const syncActiveFocusParagraph=()=>{
    if(!readingModeActive||!readingFocusRuler)return;
    const prose=$('#word-prose');
    if(!prose)return;
    const sel=window.getSelection();
    const anchor=sel?.anchorNode;
    const elNode=anchor?(anchor.nodeType===1?anchor:anchor.parentElement):null;
    let active=elNode?.closest?.('#word-prose [data-block]')||null;
    if(!active)active=prose.querySelector('[data-block]');
    prose.querySelectorAll('[data-block].is-active-block').forEach(n=>{if(n!==active)n.classList.remove('is-active-block');});
    if(active)active.classList.add('is-active-block');
  };
  document.addEventListener('selectionchange',syncActiveFocusParagraph);
  function toggleReadingMode(force){
    readingModeActive=typeof force==='boolean'?force:!readingModeActive;
    if(readingModeActive){
      side.close();
      document.body.classList.remove('ribbon-hover-open');
      setTimeout(syncActiveFocusParagraph,30);
    }
    syncReadingChrome();
  }
  document.addEventListener('shell-side',()=>syncReadingChrome());
  document.addEventListener('keydown',event=>{
    if(event.altKey&&event.shiftKey&&event.key.toLowerCase()==='l'){
      event.preventDefault();toggleReadingMode();
    }else if(event.key==='Escape'&&!document.querySelector('dialog[open]')){
      if(!readingDesignPopover.hidden){
        readingDesignPopover.hidden=true;
        side.qrDesignBtn?.setAttribute('aria-expanded','false');
      }else if(side.current){
        side.close();
      }else if(readingModeActive){
        toggleReadingMode(false);
      }
    }
  });

  // ------------------------------------------------------------ General Multi-Engine Web Research Window (Keyless + Google AI Mode)
  let lastWebQuery='';
  async function openWebResearch(prefill=''){
    document.getElementById('web-research-dialog')?.remove();
    const selected=String(prefill||getSelection()||'').replace(/\s+/g,' ').trim();
    const initialQ=(selected&&selected.length<=160?selected:lastWebQuery)||'';
    const dlg=el('dialog',{id:'web-research-dialog'});
    const qInput=el('input',{type:'search',value:initialQ,placeholder:'Im Internet recherchieren (z. B. Begriff, Norm, Statistik, Methode …)',style:'flex:1;min-width:220px'});
    const langSel=el('select',{'aria-label':'Sprache'});
    langSel.append(new Option('Deutsch','de'),new Option('English','en'),new Option('Français','fr'),new Option('Español','es'));
    const engState={duckduckgo:true,wikipedia:true,google:true};
    const mkEng=(id,label)=>{
      const cb=el('input',{type:'checkbox'});
      cb.checked=engState[id];
      cb.onchange=()=>{engState[id]=cb.checked;};
      return el('label',{},cb,' '+label);
    };
    const engBar=el('div',{class:'web-engines-bar'},
      el('strong',{text:'Quellen (ohne API-Schlüssel):'}),
      mkEng('duckduckgo','DuckDuckGo'),
      mkEng('wikipedia','Wikipedia'),
      mkEng('google','KI-Synthese (kostenlos)'),
      el('span',{style:'margin-left:auto'}),
      langSel);
    const aiModeLink=el('a',{
      class:'web-google-ai-btn',
      href:`https://www.google.com/search?udm=50&q=${encodeURIComponent(initialQ||'wissenschaftliche Methode')}`,
      target:'_blank',
      rel:'noopener noreferrer',
      text:'✦ Im Google KI-Modus öffnen ↗',
      title:'Öffnet die normale Google-Suche direkt im Google KI-Modus (udm=50) ohne API-Schlüssel',
    });
    const quickLinks=el('div',{class:'web-quick-links'});
    const statusLine=el('p',{class:'muted',role:'status','aria-live':'polite',text:'Suchbegriff eingeben – kostenlose Live-Treffer im Editor plus 1-Klick-Start im Google KI-Modus (ohne API-Schlüssel).'});
    const summaryBox=el('div',{class:'web-summary-card',hidden:true});
    const resultsList=el('div',{class:'web-results-list'});

    const paintQuick=(q)=>{
      const term=String(q||'').trim();
      const enc=encodeURIComponent(term||'wissenschaftliche Recherche');
      aiModeLink.href=`https://www.google.com/search?udm=50&q=${enc}`;
      if(!term){quickLinks.replaceChildren(aiModeLink);return;}
      const engines=[
        ['Google',`https://www.google.com/search?q=${enc}`],
        ['Bing',`https://www.bing.com/search?q=${enc}`],
        ['DuckDuckGo',`https://duckduckgo.com/?q=${enc}`],
        ['Brave',`https://search.brave.com/search?q=${enc}`],
        ['Ecosia',`https://www.ecosia.org/search?q=${enc}`],
        ['Wikipedia',`https://${langSel.value}.wikipedia.org/w/index.php?search=${enc}`],
      ];
      quickLinks.replaceChildren(
        aiModeLink,
        el('span',{class:'muted',text:'Weitere:'}),
        ...engines.map(([lbl,href])=>el('a',{href,target:'_blank',rel:'noopener noreferrer',text:lbl})),
        button('Wissenschaftliche Literatur →',()=>{dlg.close();openLiterature(term);},{class:'quiet',style:'margin-left:auto;font-size:11.5px'})
      );
    };

    const runSearch=async()=>{
      const q=qInput.value.trim();
      if(q.length<2){statusLine.textContent='Bitte mindestens 2 Zeichen eingeben.';return;}
      lastWebQuery=q;
      paintQuick(q);
      const activeEngines=Object.entries(engState).filter(([,v])=>v).map(([k])=>k);
      if(!activeEngines.length){statusLine.textContent='Bitte mindestens eine Quelle auswählen.';return;}
      statusLine.textContent='Suche läuft (ohne API-Schlüssel) …';
      summaryBox.hidden=true;summaryBox.replaceChildren();
      resultsList.replaceChildren();
      try{
        const data=await post('/svc/web-search',{query:q,engines:activeEngines,language:langSel.value},'web-search');
        statusLine.textContent=`${data.results?.length||0} Live-Treffer gefunden. Für den vollen KI-Dialog direkt „Im Google KI-Modus öffnen“ klicken.`;
        if(data.summary){
          summaryBox.replaceChildren(
            el('div',{style:'font-weight:700;font-size:11.5px;margin-bottom:4px;color:var(--accent)',text:'✦ KI-Kurzantwort aus Live-Quellen'}),
            el('div',{text:data.summary}));
          summaryBox.hidden=false;
        }
        const hits=Array.isArray(data.results)?data.results:[];
        if(!hits.length){
          resultsList.append(el('p',{class:'muted',text:'Keine direkten Live-Treffer – nutze oben „Im Google KI-Modus öffnen“ oder die weiteren Direktlinks.'}));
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

  // ------------------------------------------------------------ Dual-Lens IdeaLens + ProseLens AI Detector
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
    if(window.manuscriptEditorial?.openIdeaLensModal){
      return window.manuscriptEditorial.openIdeaLensModal();
    }
    hint('IdeaLens KI-Detektor wird initialisiert …');
  }
  async function _legacyOpenAiDetectorUnused(){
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

  // ------------------------------------------------------------ Project Material Uploads Hub (Top Menüleiste -> Material)
  let uploadsCache=[];
  const formatFileSize=(bytes)=>{
    const n=Number(bytes)||0;
    if(n<1024)return `${n} B`;
    if(n<1024*1024)return `${(n/1024).toFixed(1)} KB`;
    return `${(n/(1024*1024)).toFixed(1)} MB`;
  };
  const updateUploadsBadge=(items)=>{
    const list=Array.isArray(items)?items:[];
    uploadsCache=list;
    const activeAiCount=list.filter(x=>x.aiContext).length;
    uploadsCount.textContent=String(list.length);
    uploadsCount.hidden=list.length===0;
    uploadsDot.classList.toggle('on',activeAiCount>0);
    uploadsTabBtn.classList.toggle('has-uploads',list.length>0);
    uploadsTabBtn.classList.toggle('has-ai',activeAiCount>0);
    uploadsTabBtn.title=list.length
      ?`Projekt-Material (${list.length} Datei${list.length===1?'':'en'}, ${activeAiCount} im KI-Kontext)`
      :'Projekt-Material hochladen (PDF, CSV, Bilder, BibTeX, Text) & optional für KI freigeben';
  };
  async function refreshUploadsBadge(){
    try{
      const data=await get('/api/uploads');
      updateUploadsBadge(data.items||[]);
      return data.items||[];
    }catch{
      return [];
    }
  }
  const insertLatexBlockAtCursor=async(snippet,asBlock=true)=>{
    const text=editor.value||'';
    const rawPos=wordMode()
      ?(shared.currentSelection?.()?.end ?? editor.selectionEnd ?? text.length)
      :(editor.selectionEnd ?? text.length);
    const beginIdx=text.indexOf('\\begin{document}');
    const endIdx=text.lastIndexOf('\\end{document}');
    let pos=Number.isFinite(rawPos)?rawPos:text.length;
    if(beginIdx>=0&&pos<beginIdx+16){
      pos=endIdx>beginIdx?endIdx:text.length;
    }else if(endIdx>=0&&pos>endIdx){
      pos=endIdx;
    }
    const clean=String(snippet||'').trim();
    if(!clean)return false;
    const prefix=asBlock?(text.slice(0,pos).endsWith('\n\n')?'':text.slice(0,pos).endsWith('\n')?'\n':'\n\n'):(text[pos-1]&&!/[\s([{]/.test(text[pos-1])?' ':'');
    const suffix=asBlock?'\n\n':'';
    const next=text.slice(0,pos)+prefix+clean+suffix+text.slice(pos);
    const cursorAfter=pos+prefix.length+clean.length;
    const ok=await setSource(next,cursorAfter);
    document.dispatchEvent(new CustomEvent('manuscript-request-save',{detail:{reason:'upload-insert'}}));
    return ok;
  };
  const readFileAsBase64=(file)=>new Promise((resolve,reject)=>{
    const reader=new FileReader();
    reader.onload=()=>resolve(String(reader.result||''));
    reader.onerror=()=>reject(new Error('Datei konnte im Browser nicht gelesen werden.'));
    reader.readAsDataURL(file);
  });

  async function openUploadsHub(){
    document.getElementById('ws-uploads-modal')?.remove();
    const dlg=el('dialog',{id:'ws-uploads-modal',class:'ws-uploads-modal','aria-labelledby':'ws-uploads-title'});
    const closeBtn=el('button',{type:'button',class:'ws-uploads-close',text:'×','aria-label':'Schließen',onclick:()=>dlg.close()});
    const head=el('div',{class:'ws-uploads-head'},
      el('div',{},
        el('h3',{id:'ws-uploads-title',text:'Projekt-Material & Dateien'}),
        el('p',{class:'ws-uploads-sub',text:'PDFs, Datentabellen (CSV/TSV), Abbildungen, BibTeX oder Notizen hochladen — und gezielt einfügen oder für die KI freigeben.'})
      ),
      closeBtn
    );

    const fileInput=el('input',{
      type:'file',
      multiple:true,
      hidden:true,
      accept:'.pdf,.csv,.tsv,.png,.jpg,.jpeg,.webp,.svg,.bib,.txt,.md,.docx',
    });
    const pickBtn=button('Dateien auswählen',()=>fileInput.click(),{class:'primary'});
    const dropStatus=el('div',{class:'ws-uploads-status',hidden:true});
    const dropZone=el('div',{class:'ws-uploads-dropzone',tabIndex:0},
      el('div',{class:'ws-uploads-drop-title',text:'Dateien hierher ziehen oder auswählen'}),
      el('div',{class:'ws-uploads-drop-meta',text:'PDF · CSV / TSV · PNG / JPG / WEBP / SVG · BIB · TXT / MD / DOCX (max. 15 MB)'}),
      el('div',{class:'ws-uploads-drop-actions'},pickBtn),
      fileInput
    );

    const summaryBar=el('div',{class:'ws-uploads-summary'});
    const listWrap=el('div',{class:'ws-uploads-list'});
    const body=el('div',{class:'ws-uploads-body'},dropZone,dropStatus,summaryBar,listWrap);
    dlg.append(head,body);

    const showStatus=(msg,isError=false)=>{
      dropStatus.textContent=msg;
      dropStatus.className='ws-uploads-status'+(isError?' is-error':'');
      dropStatus.hidden=!msg;
    };

    const renderList=(items)=>{
      updateUploadsBadge(items);
      const aiCount=items.filter(x=>x.aiContext).length;
      summaryBar.replaceChildren(
        el('span',{text:`${items.length} Datei${items.length===1?'':'en'} im Projekt`}),
        el('span',{class:'ws-uploads-ai-note',text:aiCount
          ?`${aiCount} aktiv im KI-Kontext (wird bei KI-Chat & Faktenprüfung mitgelesen)`
          :'KI-Kontext ist opt-in: nur aktivierte Dateien werden an die KI übergeben'})
      );
      listWrap.replaceChildren();
      if(!items.length){
        listWrap.append(el('div',{class:'ws-uploads-empty',text:'Noch keine Dateien hochgeladen. Ziehe z. B. ein Referenz-PDF, eine CSV-Ergebnistabelle oder eine Grafik oben hinein.'}));
        return;
      }
      const kindLabels={pdf:'PDF',data:'CSV',image:'Bild',bib:'BibTeX',doc:'Text'};
      for(const item of items){
        const row=el('article',{class:'ws-upload-row'+(item.aiContext?' is-ai-on':''),'data-upload-id':item.id});
        const thumb=item.previewUrl
          ?el('img',{class:'ws-upload-thumb',src:item.previewUrl,alt:item.name,loading:'lazy'})
          :el('div',{class:'ws-upload-badge ws-upload-kind-'+item.kind,text:kindLabels[item.kind]||item.ext.replace('.','').toUpperCase()});

        const info=el('div',{class:'ws-upload-info'},
          el('div',{class:'ws-upload-name',text:item.name,title:item.name}),
          el('div',{class:'ws-upload-meta',text:[formatFileSize(item.size),item.summary].filter(Boolean).join(' · ')})
        );

        const aiSwitchWrap=el('div',{class:'ws-upload-ai-wrap'});
        if(item.hasText){
          const chk=el('input',{type:'checkbox',checked:Boolean(item.aiContext),'aria-label':`KI-Kontext für ${item.name}`});
          chk.addEventListener('change',async()=>{
            chk.disabled=true;
            try{
              const res=await fetch('/api/uploads/'+encodeURIComponent(item.id),{
                method:'PATCH',
                headers:{'Content-Type':'application/json'},
                body:JSON.stringify({aiContext:chk.checked}),
              });
              const data=await res.json().catch(()=>({}));
              if(!res.ok)throw new Error(data.message||'Speichern fehlgeschlagen.');
              renderList(data.items||[]);
              hint(chk.checked?`„${item.name}“ ist jetzt im KI-Kontext aktiv.`:`„${item.name}“ aus dem KI-Kontext entfernt.`);
            }catch(err){
              chk.checked=!chk.checked;
              showStatus(err.message||'Einstellung konnte nicht gespeichert werden.',true);
            }finally{
              chk.disabled=false;
            }
          });
          aiSwitchWrap.append(el('label',{class:'ws-upload-ai-toggle',title:'Datei bei KI-Chat und Faktenprüfung automatisch mitlesen'},chk,el('span',{text:'KI-Kontext'})));
        }

        const actions=el('div',{class:'ws-upload-actions'});
        const openInAiChat=async(promptPrefix)=>{
          try{
            if(item.hasText&&!item.aiContext){
              const res=await fetch('/api/uploads/'+encodeURIComponent(item.id),{
                method:'PATCH',
                headers:{'Content-Type':'application/json'},
                body:JSON.stringify({aiContext:true}),
              });
              const data=await res.json().catch(()=>({}));
              if(res.ok&&data.items)updateUploadsBadge(data.items);
            }
          }catch{}
          dlg.close();
          side.show('chat');
          const box=$('#ai-chat-text');
          if(box){
            box.value=promptPrefix;
            box.focus();
          }
          hint(`„${item.name}“ im KI-Kontext aktiviert.`);
        };

        const previewBox=el('pre',{class:'ws-upload-preview',hidden:true});
        const togglePreview=async()=>{
          if(!previewBox.hidden){previewBox.hidden=true;return;}
          previewBox.hidden=false;
          if(previewBox.dataset.loaded==='1')return;
          previewBox.textContent='Lade Textvorschau …';
          try{
            const res=await get('/api/uploads/'+encodeURIComponent(item.id)+'/text');
            const raw=String(res?.text||'').trim();
            previewBox.textContent=raw?raw.slice(0,2200)+(raw.length>2200?'\n… (gekürzt)':''):'Kein extrahierter Text verfügbar (evtl. reines Scan-PDF).';
            previewBox.dataset.loaded='1';
          }catch(err){
            previewBox.textContent=err?.message||'Vorschau konnte nicht geladen werden.';
          }
        };

        if(item.kind==='pdf'){
          actions.append(
            button('Vorschau',togglePreview,{title:'Extrahierten Text des PDFs direkt ansehen'}),
            button('Auszug einfügen',async()=>{
              try{
                const res=await get('/api/uploads/'+encodeURIComponent(item.id)+'/text');
                const raw=String(res?.text||'').trim();
                if(!raw)throw new Error('Dieses PDF enthält keinen extrahierbaren Text (evtl. Scan).');
                const excerpt=raw.replace(/\s+/g,' ').slice(0,900).trim();
                await insertLatexBlockAtCursor(excerpt,true);
                hint(`Textauszug aus „${item.name}“ am Cursor eingefügt.`);
                dlg.close();
              }catch(err){showStatus(err.message,true);}
            }),
            button('Als Quelle (.bib)',async()=>{
              try{
                const res=await post('/api/uploads/'+encodeURIComponent(item.id)+'/to-bib',{});
                const key=res.keys?.[0]||'';
                showStatus(key?`Quelle „${key}“ in references.bib gespeichert.`:'In references.bib gespeichert.');
                hint(key?`PDF als Quelle \\cite{${key}} in references.bib angelegt.`:'PDF in references.bib angelegt.');
                if(res.citeCommand){
                  await insertLatexBlockAtCursor(res.citeCommand,false);
                }
              }catch(err){showStatus(err.message,true);}
            }),
            button('In KI-Chat fragen',()=>openInAiChat(`Nutze die hochgeladene PDF-Datei „${item.name}“: Fasse die wichtigsten Ergebnisse zusammen und schlage vor, wie sie zu unserem Manuskript passen.`))
          );
        }else if(item.kind==='data'){
          actions.append(
            button('Vorschau',togglePreview),
            button('Als Tabelle einfügen',async()=>{
              try{
                const res=await post('/api/uploads/'+encodeURIComponent(item.id)+'/to-table',{});
                await insertLatexBlockAtCursor(res.latexSnippet,true);
                hint(`LaTeX-Tabelle (${res.rows} Zeilen × ${res.cols} Spalten) aus „${item.name}“ eingefügt.`);
                dlg.close();
              }catch(err){showStatus(err.message,true);}
            },{class:'primary'}),
            button('In KI-Chat fragen',()=>openInAiChat(`Analysiere die hochgeladenen Messdaten aus „${item.name}“ und formuliere einen prägnanten Ergebnisabsatz für das Manuskript.`))
          );
        }else if(item.kind==='image'){
          actions.append(
            button('Als Abbildung einfügen',async()=>{
              try{
                const res=await post('/api/uploads/'+encodeURIComponent(item.id)+'/to-figure',{});
                await insertLatexBlockAtCursor(res.latexSnippet,true);
                hint(`Abbildung „${res.relPath}“ eingefügt.`);
                dlg.close();
              }catch(err){showStatus(err.message,true);}
            },{class:'primary'})
          );
        }else if(item.kind==='bib'){
          actions.append(
            button('Vorschau',togglePreview),
            button('In references.bib importieren',async()=>{
              try{
                const res=await post('/api/uploads/'+encodeURIComponent(item.id)+'/to-bib',{});
                const msg=res.added>0
                  ?`${res.added} neue BibTeX-Einträge in references.bib übernommen.`
                  :'Alle Einträge waren bereits in references.bib vorhanden.';
                showStatus(msg);
                hint(msg);
              }catch(err){showStatus(err.message,true);}
            },{class:'primary'})
          );
        }else if(item.kind==='doc'){
          actions.append(
            button('Vorschau',togglePreview),
            button('Am Cursor einfügen',async()=>{
              try{
                const res=await get('/api/uploads/'+encodeURIComponent(item.id)+'/text');
                if(!res.text?.trim())throw new Error('Die Datei enthält keinen einfügbaren Text.');
                await insertLatexBlockAtCursor(res.text.slice(0,12000),true);
                hint(`Text aus „${item.name}“ am Cursor eingefügt.`);
                dlg.close();
              }catch(err){showStatus(err.message,true);}
            }),
            button('In KI-Chat fragen',()=>openInAiChat(`Arbeite die hochgeladenen Notizen aus „${item.name}“ in wissenschaftlichem Stil für das Manuskript aus.`))
          );
        }

        actions.append(button('Löschen',async()=>{
          try{
            const res=await fetch('/api/uploads/'+encodeURIComponent(item.id),{method:'DELETE'});
            const data=await res.json().catch(()=>({}));
            if(!res.ok)throw new Error(data.message||'Löschen fehlgeschlagen.');
            renderList(data.items||[]);
            showStatus(`„${item.name}“ entfernt.`);
          }catch(err){showStatus(err.message,true);}
        },{class:'ws-upload-del'}));

        const topLine=el('div',{class:'ws-upload-top'},thumb,info,aiSwitchWrap);
        row.append(topLine,actions,previewBox);
        listWrap.append(row);
      }
    };

    const uploadFiles=async(fileList)=>{
      const files=[...(fileList||[])];
      if(!files.length)return;
      showStatus(`Lade ${files.length} Datei${files.length===1?'':'en'} hoch …`);
      let latestItems=uploadsCache;
      let okCount=0;
      const errors=[];
      for(const file of files){
        try{
          const base64=await readFileAsBase64(file);
          const data=await post('/api/uploads',{filename:file.name,base64,aiContext:false});
          latestItems=data.items||latestItems;
          okCount++;
        }catch(err){
          errors.push(`${file.name}: ${err.message||'Upload fehlgeschlagen'}`);
        }
      }
      renderList(latestItems);
      if(errors.length){
        showStatus(errors.join(' | '),true);
      }else{
        showStatus(`${okCount} Datei${okCount===1?'':'en'} hochgeladen.`);
      }
    };

    fileInput.addEventListener('change',()=>{
      if(fileInput.files?.length)uploadFiles(fileInput.files);
      fileInput.value='';
    });
    dropZone.addEventListener('dragover',e=>{e.preventDefault();dropZone.classList.add('is-dragover');});
    dropZone.addEventListener('dragleave',()=>dropZone.classList.remove('is-dragover'));
    dropZone.addEventListener('drop',e=>{
      e.preventDefault();
      dropZone.classList.remove('is-dragover');
      if(e.dataTransfer?.files?.length)uploadFiles(e.dataTransfer.files);
    });
    dlg.addEventListener('click',e=>{if(e.target===dlg)dlg.close();});
    dlg.addEventListener('close',()=>dlg.remove());
    document.body.append(dlg);
    dlg.showModal();

    const items=await refreshUploadsBadge();
    renderList(items);
  }
  window.manuscriptOpenUploads=openUploadsHub;
  document.addEventListener('manuscript-project-changed',()=>{refreshUploadsBadge();});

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
      updateStatusAiChip();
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

  async function openZenodoPushModal(){
    document.getElementById('zenodo-push-dialog')?.remove();
    const dlg=el('dialog',{id:'zenodo-push-dialog',class:'ws-modal'});
    const st=await get('/api/zenodo/status').catch(()=>({connected:false,sandbox:false}));
    const metaResp=await post('/api/zenodo/metadata',{text:editor.value}).catch(()=>({fields:{title:'',description:'',keywords:[]},zenodoJson:{},citationCff:''}));
    const fields=metaResp.fields||{};
    const titleIn=el('input',{type:'text',value:fields.title||'',placeholder:'Titel des Manuskripts / Datensatzes',style:'width:100%'});
    const descIn=el('textarea',{rows:3,value:fields.description||'',placeholder:'Kurzbeschreibung / Abstract',style:'width:100%'});
    const typeSel=el('select',{},
      new Option('Publikation / Preprint (publication)','publication'),
      new Option('Forschungsdaten (dataset)','dataset'),
      new Option('Forschungssoftware / Code (software)','software'),
      new Option('Präsentation (presentation)','presentation'),
      new Option('Poster (poster)','poster'));
    const sandboxChk=el('input',{type:'checkbox',checked:Boolean(st.sandbox)});
    const statusLine=el('p',{class:'muted',role:'status',text:st.connected
      ?`Verbunden mit ${st.sandbox?'Zenodo Sandbox':'Zenodo (Live)'}. Lädt manuscript.tex, references.bib, supplementary.tex, .zenodo.json & CITATION.cff hoch.`
      :'Zenodo ist noch nicht verbunden. Bitte zuerst unter Verbindungen → Apps & Dienste ein Zenodo Personal Access Token eintragen.'});
    const resultBox=el('div',{class:'ws-zenodo-result'});
    const pushBtn=button('Auf Zenodo hochladen & DOI reservieren',async()=>{
      pushBtn.disabled=true;
      statusLine.textContent='Erstelle Zenodo-Entwurf und lade Dateien hoch …';
      try{
        const res=await post('/api/zenodo/push',{
          text:editor.value,
          title:titleIn.value.trim(),
          description:descIn.value.trim(),
          uploadType:typeSel.value,
          sandbox:sandboxChk.checked,
        },'zenodo-push');
        statusLine.textContent=res.message||'Upload erfolgreich.';
        resultBox.replaceChildren(
          el('div',{class:'fact-verdict-box ok'},
            el('div',{class:'fact-verdict-badge',text:res.doi?`✓ DOI reserviert: ${res.doi}`:`✓ Entwurf #${res.depositionId} erstellt`}),
            el('p',{text:`Hochgeladene Dateien: ${(res.uploadedFiles||[]).join(', ')}`}),
            res.editUrl?el('a',{href:res.editUrl,target:'_blank',rel:'noopener noreferrer',text:'Auf Zenodo prüfen & veröffentlichen ↗'}):null));
        hint(res.doi?`Zenodo-Entwurf erstellt (DOI: ${res.doi})`:'Auf Zenodo hochgeladen.');
      }catch(err){
        statusLine.textContent=err.message||'Zenodo-Upload fehlgeschlagen.';
      }finally{pushBtn.disabled=false;}
    },{class:'primary',disabled:!st.connected});

    const cffFold=el('details',{class:'conn-api-fold'},
      el('summary',{text:'Generierte Metadaten anzeigen (.zenodo.json & CITATION.cff)'}),
      el('pre',{style:'max-height:180px;overflow:auto;font-size:11px;padding:8px;background:var(--bg);border-radius:6px',text:(metaResp.citationCff||'')+'\n---\n'+JSON.stringify(metaResp.zenodoJson||{},null,2)}));

    dlg.append(
      el('div',{class:'ws-modal-head'},
        el('div',{},el('h2',{text:'Auf Zenodo veröffentlichen · Open Science & DOI'}),el('p',{class:'muted',text:'Gleichwertige Open-Science-Alternative zu GitHub mit automatischer DOI-Reservierung, .zenodo.json und CITATION.cff.'})),
        button('Schließen',()=>dlg.close(),{class:'quiet'})),
      el('div',{style:'display:grid;gap:10px;padding:12px 0'},
        el('label',{},'Titel',titleIn),
        el('label',{},'Beschreibung / Abstract',descIn),
        el('div',{style:'display:flex;gap:12px;align-items:center;flex-wrap:wrap'},
          el('label',{},'Upload-Typ ',typeSel),
          el('label',{style:'display:inline-flex;align-items:center;gap:6px'},sandboxChk,'Zenodo Sandbox (Test-Modus)')),
        cffFold,
        statusLine,
        resultBox,
        el('div',{class:'actions'},
          pushBtn,
          !st.connected?button('Zenodo jetzt verbinden',()=>{dlg.close();openConnectionsHub('apps');},{class:'primary'}):null,
          button('Schließen',()=>dlg.close()))));
    dlg.addEventListener('close',()=>dlg.remove());
    document.body.append(dlg);
    dlg.showModal();
  }
  window.manuscriptOpenZenodoPush=openZenodoPushModal;

  async function openConnectionsHub(initialTab='ai'){
    document.getElementById('connections-dialog')?.remove();
    connHubState.activeTab=['ai','lit','citations','apps','cloud'].includes(initialTab)?initialTab:'ai';
    const dlg=el('dialog',{id:'connections-dialog'});
    const aiTabBtn=button('KI-Modelle',()=>{connHubState.activeTab='ai';paintTabs();},{role:'tab'});
    const litTabBtn=button('Literaturdatenbanken',()=>{connHubState.activeTab='lit';paintTabs();},{role:'tab'});
    const citTabBtn=button('Literaturverwaltung',()=>{connHubState.activeTab='citations';paintTabs();},{role:'tab'});
    const appsTabBtn=button('Repos & Apps',()=>{connHubState.activeTab='apps';paintTabs();},{role:'tab'});
    const cloudTabBtn=button('Cloud-Anbieter',()=>{connHubState.activeTab='cloud';paintTabs();},{role:'tab'});
    const tabsBar=el('div',{class:'conn-tabs',role:'tablist'},aiTabBtn,litTabBtn,citTabBtn,appsTabBtn,cloudTabBtn);
    const bodyWrap=el('div',{class:'conn-scroll'});

    const paintTabs=()=>{
      aiTabBtn.setAttribute('aria-selected',String(connHubState.activeTab==='ai'));
      litTabBtn.setAttribute('aria-selected',String(connHubState.activeTab==='lit'));
      citTabBtn.setAttribute('aria-selected',String(connHubState.activeTab==='citations'));
      appsTabBtn.setAttribute('aria-selected',String(connHubState.activeTab==='apps'));
      cloudTabBtn.setAttribute('aria-selected',String(connHubState.activeTab==='cloud'));
      renderBody();
    };

    let snapshot=null;
    let citationManagersList=[];
    let openAiModelsData=null;
    let researchConnectorsData=null;
    const loadSnapshot=async(forceOpenAi=false)=>{
      const [snap,cm,oa,rc]=await Promise.all([
        refreshConnectionsBadge(),
        get('/svc/citation-managers').catch(()=>({managers:[]})),
        get('/api/openai/models'+(forceOpenAi?'?force=1':'')).catch(()=>null),
        get('/api/research/connectors').catch(()=>null),
      ]);
      snapshot=snap||{ai:{},apps:{},cloud:{},appUrl:window.location.origin};
      citationManagersList=Array.isArray(cm?.managers)?cm.managers:[];
      if(oa)openAiModelsData=oa;
      if(rc)researchConnectorsData=rc;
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
          let ctrl;
          if(f.type==='select'){
            ctrl=el('select',{'aria-label':f.label||f.key});
            for(const opt of (f.options||[])){
              const o=new Option(opt.label||opt.value,opt.value);
              ctrl.append(o);
            }
            if(f.value!=null)ctrl.value=String(f.value);
          }else{
            ctrl=el('input',{type:f.type||'password',placeholder:f.placeholder||'',value:f.value||'',autocomplete:'off','aria-label':f.label||f.key});
          }
          inputs[f.key]=ctrl;
          if(f.showLabel){
            inner.append(el('label',{style:'display:flex;flex-direction:column;gap:3px;font-size:11.5px;color:var(--muted);font-weight:500'},f.label||f.key,ctrl));
          }else{
            inner.append(ctrl);
          }
        }
        const saveBtn=button(connected?'Einstellungen speichern':'Speichern & verbinden',async()=>{
          try{
            for(const f of apiFields){
              const val=String(inputs[f.key].value||'').trim();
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
            hint(`${title} gespeichert.`);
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
          (()=>{
            const oaModels=Array.isArray(openAiModelsData?.models)&&openAiModelsData.models.length
              ?openAiModelsData.models
              :[
                {id:'gpt-6.2-astra',label:'gpt-6.2-astra (Flaggschiff · Tiefstes Reasoning · 1M Kontext)'},
                {id:'gpt-6.2-sol',label:'gpt-6.2-sol (Ausgewogenes Flaggschiff · 1M Kontext)'},
                {id:'gpt-6.1-terra',label:'gpt-6.1-terra (Schnell · Schreiben & Vision)'},
                {id:'gpt-6-luna',label:'gpt-6-luna (Ultraschnell & kostensparend)'},
                {id:'gpt-oss-120b',label:'gpt-oss-120b (Open-Weight Reasoning)'},
                {id:'gpt-5.4',label:'gpt-5.4 (Vorherige Generation · Reasoning)'},
                {id:'gpt-5.4-pro',label:'gpt-5.4-pro (Maximales Reasoning)'},
                {id:'gpt-5.4-mini',label:'gpt-5.4-mini (Schnelles Reasoning)'},
                {id:'o3-pro',label:'o3-pro (Deep Reasoning)'},
                {id:'o3',label:'o3 (Reasoning)'},
                {id:'o4-mini',label:'o4-mini (Schnelles Reasoning)'},
                {id:'gpt-4.1',label:'gpt-4.1 (Präzise · Ohne Reasoning)'},
              ];
            const currentOaModel=ai.openai?.model||openAiModelsData?.currentModel||'gpt-6.2-sol';
            const oaModelIds=oaModels.map(m=>m.id);
            const isListedOaModel=oaModelIds.includes(currentOaModel);
            const oaOptions=oaModels.map(m=>({value:m.id,label:m.label||m.id}));
            const liveSourceNote=openAiModelsData?.source==='live'||openAiModelsData?.source==='live-cache'
              ?`Live-Modelle direkt aus deinem OpenAI-Konto geladen (${oaModels.length} Chat-/Reasoning-Modelle).`
              :(openAiModelsData?.error?`Fallback-Modellliste aktiv (${openAiModelsData.error}). Du kannst unten jede beliebige Modell-ID direkt eintragen.`:'Aktuelle GPT-6.2 Astra / Sol, GPT-6.1 Terra & GPT-6 Luna Modelle direkt wählbar.');
            const refreshModelsBtn=button('Live-Modelle aktualisieren',async()=>{
              refreshModelsBtn.disabled=true;
              refreshModelsBtn.textContent='Lade /v1/models …';
              try{
                await loadSnapshot(true);
                renderBody();
                hint(`OpenAI-Modelle aktualisiert (${openAiModelsData?.models?.length||0} verfügbar).`);
              }finally{
                refreshModelsBtn.disabled=false;
              }
            });
            return makeCard({
              title:'OpenAI (ChatGPT API)',
              badgeText:ai.openai?.connected?`Verbunden (${currentOaModel} · ${ai.openai?.reasoningEffort||'medium'})`:'Nicht verbunden',
              badgeKind:ai.openai?.connected?'on':'off',
              desc:'Direkte Verbindung zu deinem OpenAI-Konto inkl. GPT-6.2 Astra & Sol, Live-Modellliste (/v1/models), Reasoning-Stufe und Detailgrad.',
              connected:Boolean(ai.openai?.connected),
              testId:'openai',
              disconnectKeys:['openai'],
              extraActions:ai.openai?.connected?[refreshModelsBtn]:[],
              extraNote:liveSourceNote,
              apiFoldOpen:Boolean(ai.openai?.connected),
              apiFoldLabel:ai.openai?.connected?'Modell, Reasoning, Detailgrad, Token & Schlüssel konfigurieren':'Mit OpenAI Secret Key verbinden',
              apiFields:[
                {
                  key:'openai_model',
                  label:`OpenAI-Modell (${oaOptions.length} verfügbar)`,
                  type:'select',
                  showLabel:true,
                  value:isListedOaModel?currentOaModel:(oaOptions[0]?.value||'gpt-6.2-sol'),
                  options:oaOptions,
                  customSave:async(inps)=>{
                    const custom=String(inps.openai_model_custom?.value||'').trim();
                    const chosen=custom||String(inps.openai_model?.value||'gpt-6.2-sol').trim();
                    await post('/svc/key',{name:'openai_model',value:chosen});
                    cachedOpenAiQuick=null;
                  },
                },
                {
                  key:'openai_model_custom',
                  label:'Optional: eigene Modell-ID (überschreibt Auswahl)',
                  placeholder:'z. B. gpt-6.2-astra, gpt-6.2-sol oder Snapshot-ID',
                  type:'text',
                  showLabel:true,
                  allowEmpty:true,
                  value:isListedOaModel?'':currentOaModel,
                  customSave:async()=>{},
                },
                {
                  key:'openai_reasoning_effort',
                  label:'Reasoning-Stufe (für GPT-6.2 / GPT-5 / o3)',
                  type:'select',
                  showLabel:true,
                  value:ai.openai?.reasoningEffort||openAiModelsData?.currentEffort||'medium',
                  options:[
                    {value:'none',label:'none — kein Reasoning (direkte Antwort)'},
                    {value:'minimal',label:'minimal — extrem schnell'},
                    {value:'low',label:'low — schnell & kostensparend'},
                    {value:'medium',label:'medium — ausgewogen (Standard)'},
                    {value:'high',label:'high — tiefes wissenschaftliches Denken'},
                    {value:'xhigh',label:'xhigh — maximales Reasoning (falls vom Modell unterstützt)'},
                  ],
                },
                {
                  key:'openai_verbosity',
                  label:'Antwort-Detailgrad (Verbosity · GPT-6 / GPT-5)',
                  type:'select',
                  showLabel:true,
                  value:ai.openai?.verbosity||openAiModelsData?.currentVerbosity||'medium',
                  options:[
                    {value:'low',label:'low — kompakt & prägnant'},
                    {value:'medium',label:'medium — ausgewogen (Standard)'},
                    {value:'high',label:'high — ausführlich & tiefgehend'},
                  ],
                },
                {
                  key:'openai_max_tokens',
                  label:'Max. Ausgabetoken pro Antwort',
                  type:'select',
                  showLabel:true,
                  value:String(ai.openai?.maxTokens||openAiModelsData?.currentMaxTokens||'16384'),
                  options:[
                    {value:'4096',label:'4.096 Token (kurz)'},
                    {value:'8192',label:'8.192 Token (normal)'},
                    {value:'16384',label:'16.384 Token (Standard · ausführliche Gutachten)'},
                    {value:'32768',label:'32.768 Token (sehr lang)'},
                    {value:'65536',label:'65.536 Token (Maximum)'},
                  ],
                },
                {
                  key:'openai_temperature',
                  label:'Temperatur (für Nicht-Reasoning-Modelle wie GPT-4.1 / GPT-4o)',
                  type:'select',
                  showLabel:true,
                  value:String(ai.openai?.temperature||openAiModelsData?.currentTemperature||'0.2'),
                  options:[
                    {value:'0',label:'0.0 — streng deterministisch'},
                    {value:'0.2',label:'0.2 — wissenschaftlich präzise (Standard)'},
                    {value:'0.4',label:'0.4 — leicht flexibel'},
                    {value:'0.7',label:'0.7 — kreativer Stil / Titelideen'},
                    {value:'1',label:'1.0 — maximal kreativ'},
                  ],
                },
                {key:'openai',label:ai.openai?.connected?'Neuer OpenAI Secret Key (leer lassen zum Beibehalten)':'OpenAI Secret Key (beginnt mit sk-...)',placeholder:ai.openai?.connected?'Leer lassen, um gespeicherten Key zu behalten':'sk-proj-... (nicht key_...)',type:'password',required:!ai.openai?.connected,showLabel:true},
              ],
            });
          })(),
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

        const moreFold=el('details',{class:'conn-more-fold',open:true},
          el('summary',{text:'Weitere KI-Modelle (Mistral, DeepSeek, Qwen, Cohere, Grok, GitHub Copilot, Groq, eigener Server)'}),
          el('div',{class:'conn-grid'},
            makeCard({
              title:'Mistral AI',
              badgeText:ai.mistral?.connected?'Verbunden':'Nicht verbunden',
              badgeKind:ai.mistral?.connected?'on':'off',
              desc:'Europäische Sprachmodelle (Mistral Large) mit starker Deutsch- und Englisch-Qualität.',
              connected:Boolean(ai.mistral?.connected),
              testId:'mistral',
              disconnectKeys:['mistral'],
              tokenLink:{url:'https://console.mistral.ai/api-keys/',label:'Mistral API-Schlüssel erstellen'},
              apiFoldLabel:'Mistral API-Schlüssel eintragen',
              apiFields:[{key:'mistral',label:'Mistral API-Schlüssel',placeholder:'Mistral API-Key',type:'password',required:true}],
            }),
            makeCard({
              title:'DeepSeek',
              badgeText:ai.deepseek?.connected?'Verbunden':'Nicht verbunden',
              badgeKind:ai.deepseek?.connected?'on':'off',
              desc:'DeepSeek Chat & Reasoning-Modelle für komplexe Analysen, Struktur und Formeln.',
              connected:Boolean(ai.deepseek?.connected),
              testId:'deepseek',
              disconnectKeys:['deepseek'],
              tokenLink:{url:'https://platform.deepseek.com/api_keys',label:'DeepSeek API-Schlüssel erstellen'},
              apiFoldLabel:'DeepSeek API-Schlüssel eintragen',
              apiFields:[{key:'deepseek',label:'DeepSeek API-Schlüssel',placeholder:'sk-...',type:'password',required:true}],
            }),
            makeCard({
              title:'Qwen (Alibaba DashScope)',
              badgeText:ai.qwen?.connected?'Verbunden':'Nicht verbunden',
              badgeKind:ai.qwen?.connected?'on':'off',
              desc:'Qwen Plus / Max über die OpenAI-kompatible DashScope-API.',
              connected:Boolean(ai.qwen?.connected),
              testId:'qwen',
              disconnectKeys:['qwen'],
              tokenLink:{url:'https://dashscope-intl.console.aliyun.com/apiKey',label:'DashScope API-Schlüssel erstellen'},
              apiFoldLabel:'Qwen / DashScope API-Schlüssel eintragen',
              apiFields:[{key:'qwen',label:'Qwen / DashScope API-Schlüssel',placeholder:'sk-...',type:'password',required:true}],
            }),
            makeCard({
              title:'Cohere Command',
              badgeText:ai.cohere?.connected?'Verbunden':'Nicht verbunden',
              badgeKind:ai.cohere?.connected?'on':'off',
              desc:'Cohere Command A (v2 Chat API) – besonders stark für präzise Zusammenfassungen und quellennahe Arbeit.',
              connected:Boolean(ai.cohere?.connected),
              testId:'cohere',
              disconnectKeys:['cohere'],
              tokenLink:{url:'https://dashboard.cohere.com/api-keys',label:'Cohere API-Schlüssel erstellen'},
              apiFoldLabel:'Cohere API-Schlüssel eintragen',
              apiFields:[{key:'cohere',label:'Cohere API-Schlüssel',placeholder:'Cohere API-Key',type:'password',required:true}],
            }),
            makeCard({
              title:'GitHub Copilot / Models',
              badgeText:ai.copilot?.connected?(ai.copilot?.viaGithub?'Aktiv über GitHub':'Verbunden'):'Per GitHub / Token',
              badgeKind:ai.copilot?.connected?'on':'off',
              desc:'Nutzt GitHub Models (GPT-4o u. a.) automatisch über dein verbundenes GitHub-Konto oder ein eigenes GitHub-Token mit models:read.',
              connected:Boolean(ai.copilot?.connected),
              testId:'copilot',
              disconnectKeys:['copilot'],
              tokenLink:{url:'https://github.com/settings/personal-access-tokens/new',label:'GitHub Models Token erstellen (models:read)'},
              apiFoldLabel:'Optional: separates Copilot-/Models-Token eintragen',
              apiFields:[{key:'copilot',label:'GitHub Models / Copilot Token',placeholder:'github_pat_...',type:'password',required:true}],
            }),
            makeCard({
              title:'Grok (xAI)',
              badgeText:ai.grok?.connected?'Verbunden':'Nicht verbunden',
              badgeKind:ai.grok?.connected?'on':'off',
              desc:'xAI Grok API für schnelles wissenschaftliches Schreiben & Analysieren.',
              connected:Boolean(ai.grok?.connected),
              testId:'grok',
              disconnectKeys:['xai'],
              tokenLink:{url:'https://console.x.ai/',label:'xAI API-Schlüssel erstellen'},
              apiFoldLabel:'API-Schlüssel eintragen',
              apiFields:[{key:'xai',label:'xAI API-Schlüssel',placeholder:'xai-...',type:'password',required:true}],
            }),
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
            }),
            makeCard({
              title:'KI-Herkunftsprüfung GPU-Endpoint (optional)',
              badgeText:ai.idealensLora?.connected?'Verbunden':'Optional (GPU-Server)',
              badgeKind:ai.idealensLora?.connected?'on':'off',
              desc:'Optionaler eigener GPU-Inference-Endpoint für vertiefte KI-Herkunftsprüfung. Ohne GPU läuft die Analyse sofort lokal.',
              connected:Boolean(ai.idealensLora?.connected),
              disconnectKeys:['idealens_lora_url','idealens_lora_key'],
              apiFoldLabel:'GPU-Endpoint verbinden',
              apiFields:[
                {key:'idealens_lora_url',label:'Endpoint-URL (POST JSON)',placeholder:'https://dein-gpu-endpoint/predict',type:'url',value:ai.idealensLora?.url||'',required:true},
                {key:'idealens_lora_key',label:'Bearer-Token (optional)',placeholder:'Optionaler API-Schlüssel',type:'password'},
              ],
            })
          ));
        bodyWrap.replaceChildren(mainGrid,moreFold);
      }else if(connHubState.activeTab==='citations'){
        const apps=snapshot.apps||{};
        const makeImportBlock=(mgrId,mgrLabel,acceptExts)=>{
          const wrap=el('div',{class:'conn-api-fields'});
          const msg=el('p',{class:'conn-test-msg',hidden:true});
          const fileIn=el('input',{type:'file',accept:acceptExts,'aria-label':`${mgrLabel} Bibliothek hochladen`});
          const pasteArea=el('textarea',{rows:3,placeholder:`Oder ${mgrLabel}-Export (${acceptExts}) hier einfügen …`,'aria-label':`${mgrLabel} Export einfügen`});
          const doImport=async(content,label)=>{
            try{
              const res=await post('/svc/citation-managers/import',{manager:mgrId,format:'auto',content,label});
              msg.className='conn-test-msg ok';
              msg.textContent=`${res.imported} Einträge importiert (Gesamt: ${res.total}).`;
              msg.hidden=false;
              await loadSnapshot();
              renderBody();
              hint(`${mgrLabel}: ${res.imported} Quellen importiert.`);
            }catch(err){
              msg.className='conn-test-msg err';
              msg.textContent=err.message;
              msg.hidden=false;
            }
          };
          fileIn.onchange=async()=>{
            const f=fileIn.files?.[0];
            if(!f)return;
            const txt=await f.text();
            await doImport(txt,f.name);
          };
          wrap.append(
            el('label',{style:'font-size:11.5px',text:`Datei hochladen (${acceptExts}):`},fileIn),
            pasteArea,
            el('div',{class:'conn-actions'},
              button('Importieren',()=>{if(pasteArea.value.trim())doImport(pasteArea.value,`${mgrLabel} Text`);},{class:'primary'})),
            msg);
          return wrap;
        };

        const cmById=Object.fromEntries(citationManagersList.map(m=>[m.id,m]));
        const makeCmCard=(id,title,desc,acceptExts,extraCardProps={})=>{
          const info=cmById[id]||{count:0,connected:false,apiConnected:false};
          const card=makeCard({
            title,
            badgeText:info.count>0?`${info.count} Quellen aktiv`:info.apiConnected?'API verbunden':'Nicht verbunden',
            badgeKind:(info.count>0||info.apiConnected)?'on':'off',
            desc,
            connected:Boolean(info.connected||info.apiConnected),
            extraActions:[
              ...(info.apiConnected&&(id==='zotero'||id==='mendeley')?[button('Bibliothek jetzt synchronisieren',async()=>{
                try{
                  const res=await post('/svc/citation-managers/sync',{manager:id});
                  await loadSnapshot();
                  renderBody();
                  hint(`${title}: ${res.synced} Einträge synchronisiert.`);
                }catch(err){hint(err.message);}
              },{class:'primary'})]:[]),
              ...(info.count>0?[button('Import leeren',async()=>{
                await fetch(`/svc/citation-managers/${id}`,{method:'DELETE'});
                await loadSnapshot();
                renderBody();
                hint(`${title}-Import geleert.`);
              },{class:'quiet'})]:[]),
            ],
            ...extraCardProps,
          });
          const impFold=el('details',{class:'conn-api-fold',open:info.count===0&&!extraCardProps.apiFields?.length},
            el('summary',{text:`Bibliothek aus ${title} importieren (${acceptExts})`}),
            makeImportBlock(id,title,acceptExts));
          card.append(impFold);
          return card;
        };

        const connectLocalZoteroBtn=button('Lokales Zotero / Better BibTeX verbinden (1-Klick)',async()=>{
          connectLocalZoteroBtn.disabled=true;
          connectLocalZoteroBtn.textContent='Prüfe lokales Zotero (Port 23119) …';
          try{
            const localUrls=[
              'http://127.0.0.1:23119/better-bibtex/export/library?/1/library.bibtex',
              'http://localhost:23119/better-bibtex/export/library?/1/library.bibtex',
            ];
            let bibText='';
            for(const u of localUrls){
              try{
                const resp=await fetch(u,{mode:'cors'});
                if(resp.ok){
                  const txt=await resp.text();
                  if(txt&&txt.includes('@')){bibText=txt;break;}
                }
              }catch{}
            }
            if(!bibText){
              hint('Kein laufendes lokales Zotero mit Better BibTeX gefunden. Alternativ unten einfach deine .bib/.ris-Datei mit 1 Klick wählen – ganz ohne API-Schlüssel.');
              return;
            }
            const res=await post('/svc/citation-managers/import',{manager:'zotero',format:'bibtex',content:bibText,label:'Lokales Zotero (Better BibTeX)'});
            await loadSnapshot();
            renderBody();
            hint(`Lokales Zotero verbunden: ${res.imported} Quellen direkt übernommen!`);
          }catch(err){
            hint('Lokales Zotero nicht erreichbar – nutze einfach den 1-Klick-.bib/.ris-Import unten.');
          }finally{
            connectLocalZoteroBtn.disabled=false;
            connectLocalZoteroBtn.textContent='Lokales Zotero / Better BibTeX verbinden (1-Klick)';
          }
        },{class:'primary',title:'Liest deine laufende Zotero-Desktop-Bibliothek direkt über Better BibTeX (Port 23119) – ohne User-ID und ohne API-Key'});

        const citGrid=el('div',{class:'conn-grid'},
          makeCard({
            title:'4writing — Meine Bibliothek (integriert · lokal)',
            badgeText:'Lokal aktiv (unbegrenzt)',
            badgeKind:'on',
            featured:true,
            desc:'Deine eingebaute Vollwert-Literaturverwaltung mit Ordnern, Tags, PDF-Speicher, KI-PDF-Analyse, Review-Synthese, BibTeX/RIS/CSL-JSON/VOSviewer-Export und optionalem Sync in deine eigene Cloud (Dropbox, OneDrive, Nextcloud).',
            connected:true,
            extraActions:[
              button('Meine Bibliothek öffnen',()=>{dlg.close();libraryManager.openLibrary();},{class:'primary'}),
            ],
          }),
          makeCmCard('zotero','Zotero','1-Klick-Verbindung mit lokalem Zotero (Better BibTeX), geführter Zotero-Web-Key-Freigabe oder direktem .bib/.ris-Import. Speichert Quellen auch direkt in deine Zotero-Ordner.','.bib,.ris',{
            testId:'zotero',
            disconnectKeys:['zotero_key','zotero_user'],
            tokenLink:{url:'https://www.zotero.org/settings/keys/new?name=4writing&library_access=1&notes_access=1&write_access=1&all_groups=write',label:'Zotero Web-Key mit 1 Klick freigeben (inkl. Ordner-Schreibrecht)'},
            extraActions:[connectLocalZoteroBtn],
            apiFoldOpen:false,
            apiFoldLabel:apps.zotero?.connected?'Zotero Web API ändern':'Zotero Cloud Web API (User-ID & Key)',
            apiFields:[
              {key:'zotero_user',label:'Zotero User-ID',placeholder:'Numerische User-ID (oben auf zotero.org/settings/keys sichtbar)',type:'text',value:apps.zotero?.userId||'',required:true},
              {key:'zotero_key',label:'Zotero API-Schlüssel',placeholder:'Zotero Private Key',type:'password',required:true},
            ],
          }),
          makeCmCard('mendeley','Mendeley','Synchronisiere deine Mendeley-Bibliothek per OAuth 2.0, Access-Token oder .bib/.ris-Export und speichere Quellen direkt in Mendeley-Ordner.','.bib,.ris',{
            oauthProvider:'mendeley',
            oauthReady:Boolean(apps.mendeley?.oauthReady),
            oauthLabel:'Mit Mendeley anmelden (OAuth)',
            callbackUrl:apps.mendeley?.callbackUrl||'',
            oauthSetup:{
              summary:'Mendeley OAuth einrichten (Client-ID & Secret)',
              idKey:'mendeley_client_id',
              secretKey:'mendeley_client_secret',
              consoleUrl:'https://dev.mendeley.com/myapps.html',
              consoleLabel:'Mendeley Developer Portal öffnen',
            },
            testId:'mendeley',
            disconnectKeys:['mendeley_token'],
            apiFoldLabel:apps.mendeley?.connected?'Mendeley Access-Token ändern':'Alternativ: Mit Mendeley Access-Token verbinden',
            apiFields:[
              {key:'mendeley_token',label:'Mendeley Access-Token',placeholder:'Mendeley OAuth/Bearer Access-Token',type:'password',required:true},
            ],
          }),
          makeCmCard('jabref','JabRef','Importiere deine bestehende JabRef-.bib-Datenbank (auch mehrere tausend Einträge). Wird automatisch beim Zitat-Finder durchsucht.','.bib'),
          makeCmCard('endnote','EndNote','Importiere Referenzen direkt aus EndNote (.ris, .enw, EndNote XML oder .bib).','.ris,.enw,.xml,.bib'),
          makeCmCard('citavi','Citavi','Importiere dein Citavi-Projekt per BibTeX- oder RIS-Export für 1-Klick-Zitate im Editor.','.bib,.ris')
        );
        bodyWrap.replaceChildren(
          el('p',{class:'muted',style:'margin:0 0 10px;font-size:12px',text:'Deine integrierte Bibliothek und alle optional verbundenen externen Literaturverwaltungen werden beim Zitieren gemeinsam mit deiner Projekt-.bib durchsucht.'}),
          citGrid);
      }else if(connHubState.activeTab==='lit'){
        const apps=snapshot.apps||{};
        const rc=researchConnectorsData||{openSource:[],cloud:[]};
        const makeConnectorCard=(item)=>{
          const msg=el('p',{class:'conn-test-msg',hidden:true});
          const testBtn=button('Verbindung testen',async()=>{
            msg.className='conn-test-msg ok';msg.textContent='Prüfe Dienst …';msg.hidden=false;
            try{
              const r=await post('/api/research/connectors/test',{provider:item.id},'connector-test');
              msg.className='conn-test-msg '+(r.ok?'ok':'err');
              msg.textContent=r.message+(r.latencyMs?` (${r.latencyMs} ms)`:'');
            }catch(e){msg.className='conn-test-msg err';msg.textContent=e.message;}
          });
          const fields=[];
          if(item.urlKey){
            fields.push({key:item.urlKey,label:`${item.label} URL`,placeholder:item.defaultUrl||'http://127.0.0.1:8080',type:'url',value:item.url||'',required:true});
          }
          if(item.secretKey){
            fields.push({key:item.secretKey,label:item.urlKey?`${item.label} Token / API-Key (optional)`:`${item.label} API-Key / E-Mail`,placeholder:item.secretPlaceholder||'API-Key oder Token',type:item.secretKey==='unpaywall_email'?'email':'password',required:!item.urlKey});
          }
          const card=makeCard({
            title:item.label,
            badgeText:item.configured?'Verbunden':'Optional',
            badgeKind:item.configured?'on':'off',
            desc:item.description||'',
            connected:Boolean(item.configured),
            disconnectKeys:[item.urlKey,item.secretKey].filter(Boolean),
            extraActions:item.configured?[testBtn]:[],
            apiFoldLabel:item.configured?`${item.label} bearbeiten`:`${item.label} einrichten`,
            apiFields:fields,
          });
          card.append(msg);
          return card;
        };

        const litGrid=el('div',{class:'conn-grid'},
          makeCard({
            title:'OpenAlex + Crossref + 8 weitere freie Datenbanken',
            badgeText:'Kostenlos & dauerhaft aktiv',
            badgeKind:'on',
            featured:true,
            desc:'OpenAlex (inkl. Cursor-Massenabruf bis 10.000+ Treffer), Crossref, Semantic Scholar, OpenCitations, Unpaywall, DBLP, Europe PMC, DOAJ, arXiv, HAL, DOAB & Open Library sind dauerhaft kostenlos aktiv.',
            connected:true,
            extraActions:[
              button('Literatursuche öffnen',()=>{dlg.close();openLiterature();},{class:'primary'}),
            ],
            apiFoldOpen:false,
            apiFoldLabel:'Optional: eigenen OpenAlex-Key für höheres Kontingent hinterlegen',
            apiFields:[{key:'openalex',label:'Optionaler OpenAlex API-Schlüssel',placeholder:'Nicht erforderlich — nur für sehr hohe Abfragemengen',type:'password',required:true}],
          }),
          makeCard({
            title:'Elsevier: Scopus & ScienceDirect (optional)',
            badgeText:apps.scopus?.connected?'Verbunden':'Optional (Institutions-Key)',
            badgeKind:apps.scopus?.connected?'on':'off',
            desc:'Elsevier-Metadaten erscheinen bereits kostenlos über Crossref & OpenAlex. Ein kostenloser Elsevier API-Key (dev.elsevier.com, optional + Uni-Insttoken) schaltet zusätzlich die direkte Scopus- & ScienceDirect-API frei.',
            connected:Boolean(apps.scopus?.connected),
            disconnectKeys:['scopus','elsevier_insttoken'],
            apiFoldLabel:'Elsevier API-Key (& optional Insttoken) hinterlegen',
            apiFields:[
              {key:'scopus',label:'Elsevier API-Key (Scopus & ScienceDirect)',placeholder:'X-ELS-APIKey von dev.elsevier.com',type:'password',required:true},
              {key:'elsevier_insttoken',label:'Elsevier Insttoken (optional)',placeholder:'Optionaler X-ELS-Insttoken deiner Universität',type:'password'},
            ],
          }),
          makeCard({
            title:'Springer Nature (optional)',
            badgeText:apps.springer?.connected?'Verbunden':'Optional (API-Key)',
            badgeKind:apps.springer?.connected?'on':'off',
            desc:'SpringerLink-, Nature- und eBook-Metadaten sind bereits kostenlos über Crossref & OpenAlex durchsuchbar. Optional kannst du hier deinen Springer Nature Meta-API-Key ergänzen.',
            connected:Boolean(apps.springer?.connected),
            disconnectKeys:['springer'],
            apiFoldLabel:'Springer Nature API-Key hinterlegen',
            apiFields:[{key:'springer',label:'Springer Nature API-Key',placeholder:'API-Key von dev.springernature.com',type:'password',required:true}],
          }),
          makeCard({
            title:'IEEE Xplore Direkt-API (optional)',
            badgeText:apps.ieee?.connected?'Verbunden':'Optional (API-Key)',
            badgeKind:apps.ieee?.connected?'on':'off',
            desc:'Alle IEEE-Xplore-Journals & Konferenzen sind bereits kostenlos mit voller Trefferzahl über Crossref (10.1109) & OpenAlex durchsuchbar. Optional kannst du hier einen direkten IEEE API-Key hinterlegen.',
            connected:Boolean(apps.ieee?.connected),
            disconnectKeys:['ieee'],
            apiFoldLabel:'IEEE Xplore API-Key hinterlegen',
            apiFields:[{key:'ieee',label:'IEEE Xplore API-Key',placeholder:'API-Key von developer.ieee.org',type:'password',required:true}],
          })
        );

        const osHeader=el('div',{class:'conn-section-head'},
          el('div',{},
            el('h3',{text:'Open-Source Research-Stack (Self-Hosted · 0 € API-Kosten)'}),
            el('p',{class:'muted',text:'Optional lokal oder per Docker startbar: Docling (PDF-Tabellen/Formeln), GROBID (Referenzen & Snowballing), Crawl4AI (Web-zu-Markdown), SearXNG & Perplexica (Graue Literatur), Qdrant (Vektor-Suche). Ohne Einrichtung greift automatisch der eingebaute lokale Fallback.'})),
          button('docker-compose.research.yml laden',async()=>{
            try{
              const r=await fetch('/api/research/docker-compose');
              if(!r.ok)throw Error('Vorlage nicht verfügbar.');
              const txt=await r.text();
              const blob=new Blob([txt],{type:'text/yaml;charset=utf-8'});
              const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download='docker-compose.research.yml';a.click();
              setTimeout(()=>URL.revokeObjectURL(a.href),1500);
              hint('docker-compose.research.yml heruntergeladen.');
            }catch(e){hint(e.message);}
          },{class:'quiet'}));
        const osGrid=el('div',{class:'conn-grid'},...(rc.openSource||[]).map(makeConnectorCard));

        const cloudHeader=el('div',{class:'conn-section-head'},
          el('div',{},
            el('h3',{text:'Optionale Cloud- & Wissenschafts-APIs'}),
            el('p',{class:'muted',text:'Optionale Schlüssel für Semantic Scholar (höhere Limits), CORE, Unpaywall, Firecrawl, Exa, Parallel AI und Tavily.'})));
        const cloudGrid=el('div',{class:'conn-grid'},...(rc.cloud||[]).map(makeConnectorCard));

        bodyWrap.replaceChildren(
          el('p',{class:'muted',style:'margin:0 0 10px;font-size:12px',text:'Freie Literaturdatenbanken sind immer sofort aktiv. Open-Source Self-Hosted-Dienste und optionale APIs erweitern PDF-Parsing, Zitations-Snowballing, Web-Crawling und graue Literatur.'}),
          litGrid,
          osHeader,
          osGrid,
          cloudHeader,
          cloudGrid);
      }else if(connHubState.activeTab==='apps'){
        const apps=snapshot.apps||{};
        const ghCbDev=apps.github?.callbackUrl||`${window.location.origin}/auth/callback/github`;
        const zenSandboxChk=el('input',{type:'checkbox',checked:Boolean(apps.zenodo?.sandbox)});
        const zenCard=makeCard({
          title:'Zenodo (Open Science · DOI-Archiv)',
          badgeText:apps.zenodo?.connected?(apps.zenodo?.sandbox?'Verbunden (Sandbox)':'Verbunden (Live · DOI)'):apps.zenodo?.oauthReady?'OAuth bereit':'OAuth / Token',
          badgeKind:apps.zenodo?.connected?'on':apps.zenodo?.oauthReady?'oauth':'off',
          featured:!apps.zenodo?.connected,
          desc:'Gleichwertige Open-Science-Alternative zu GitHub: Manuskripte, Datensätze, Supplementary Information (.tex/.bib), .zenodo.json & CITATION.cff direkt auf Zenodo archivieren und sofort eine zitierbare DOI reservieren.',
          oauthProvider:'zenodo',
          oauthReady:Boolean(apps.zenodo?.oauthReady),
          oauthLabel:'Mit Zenodo anmelden (OAuth)',
          callbackUrl:apps.zenodo?.callbackUrl||'',
          oauthSetup:{
            summary:'Zenodo OAuth einrichten (Client-ID & Secret)',
            idKey:'zenodo_client_id',
            secretKey:'zenodo_client_secret',
            consoleUrl:'https://zenodo.org/account/settings/applications/',
            consoleLabel:'Zenodo Developer Apps öffnen',
          },
          tokenLink:{url:'https://zenodo.org/account/settings/applications/tokens/new/',label:'Zenodo Personal Access Token erstellen (deposit:write & deposit:actions)'},
          apiFoldOpen:!apps.zenodo?.connected&&!apps.zenodo?.oauthReady,
          connected:Boolean(apps.zenodo?.connected),
          extraActions:apps.zenodo?.connected?[
            button('Auf Zenodo hochladen (DOI)',()=>{dlg.close();openZenodoPushModal();},{class:'primary'}),
            button('Trennen',async()=>{
              await post('/api/zenodo/disconnect',{});
              await loadSnapshot();
              renderBody();
              hint('Zenodo getrennt.');
            },{class:'quiet'}),
          ]:[],
          apiFoldLabel:apps.zenodo?.connected?'Zenodo-Token aktualisieren':'Alternativ: Mit Zenodo Personal Access Token verbinden',
          apiFields:[
            {key:'zenodo_token',label:'Zenodo Access Token',placeholder:'Zenodo Personal Access Token einfügen',type:'password',required:true,customSave:async(inps)=>{
              await post('/api/zenodo/connect',{token:inps.zenodo_token.value.trim(),sandbox:zenSandboxChk.checked});
            }},
          ],
        });
        const zenFieldsBox=zenCard.querySelector('.conn-api-fields');
        if(zenFieldsBox){
          zenFieldsBox.insertBefore(
            el('label',{style:'display:inline-flex;align-items:center;gap:6px;font-size:12px'},zenSandboxChk,'Zenodo Sandbox (sandbox.zenodo.org für Test-Uploads verwenden)'),
            zenFieldsBox.querySelector('.conn-actions')
          );
        }
        const appsGrid=el('div',{class:'conn-grid'},
          makeCard({
            title:'GitHub',
            badgeText:apps.github?.connected?`Verbunden (${apps.github.account||'Aktiv'})`:apps.github?.oauthReady?'OAuth gespeichert · Bereit':'Sofort per Token (PAT)',
            badgeKind:apps.github?.connected?'on':apps.github?.oauthReady?'oauth':'off',
            featured:!apps.github?.connected,
            desc:'Versionsverwaltung & Repository-Sync per GitHub Personal Access Token (PAT) oder GitHub OAuth — bleibt dauerhaft verschlüsselt gespeichert.',
            oauthProvider:'github',
            oauthReady:Boolean(apps.github?.oauthReady),
            oauthLabel:'Mit GitHub anmelden (OAuth)',
            callbackUrl:ghCbDev,
            oauthFoldOpen:false,
            oauthSetup:{
              summary:'Optional: GitHub OAuth einrichten (Client-ID & Secret einmalig speichern)',
              idKey:'github_client_id',
              secretKey:'github_client_secret',
              idPlaceholder:'GitHub Client-ID (z. B. Ov23li...)',
              secretPlaceholder:'GitHub Client-Secret',
              consoleUrl:'https://github.com/settings/developers',
              consoleLabel:'GitHub Developer Settings öffnen',
            },
            tokenLink:{url:'https://github.com/settings/tokens/new?scopes=repo,read:user&description=4writing-Editor',label:'GitHub Personal Access Token in 1 Klick erstellen'},
            apiFoldOpen:!apps.github?.connected,
            connected:Boolean(apps.github?.connected),
            extraActions:apps.github?.connected?[
              button('Auf GitHub pushen',()=>{dlg.close();$('#open-github')?.click();},{class:'primary'}),
            ]:[],
            testId:'github',
            disconnectKeys:['github'],
            apiFoldLabel:'Empfohlen: Mit Personal Access Token (PAT) verbinden',
            apiFields:[
              {key:'github_token',label:'GitHub Token (PAT)',placeholder:'ghp_... oder github_pat_...',type:'password',required:true,customSave:async(inps)=>{
                await post('/github/connect',{token:inps.github_token.value.trim(),repository:inps.github_repo.value.trim()});
              }},
              {key:'github_repo',label:'Repository (owner/repo, optional)',placeholder:'z. B. name/mein-paper',type:'text',value:apps.github?.repository||'',customSave:async()=>{}},
            ],
          }),
          zenCard,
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
            title:'Notion (Wissen & Notizen)',
            badgeText:apps.notion?.connected?'Verbunden':apps.notion?.oauthReady?'OAuth bereit':'OAuth / Token',
            badgeKind:apps.notion?.connected?'on':apps.notion?.oauthReady?'oauth':'off',
            desc:'Importiert Forschungsnotizen und Seiten direkt aus deinem Notion-Workspace in das Ideen-Panel der rechten Seitenleiste.',
            oauthProvider:'notion',
            oauthReady:Boolean(apps.notion?.oauthReady),
            oauthLabel:'Mit Notion anmelden (OAuth)',
            callbackUrl:apps.notion?.callbackUrl||'',
            oauthSetup:{
              summary:'Notion OAuth einrichten (Public Integration Client-ID & Secret)',
              idKey:'notion_client_id',
              secretKey:'notion_client_secret',
              consoleUrl:'https://www.notion.so/profile/integrations',
              consoleLabel:'Notion Integrations öffnen',
            },
            tokenLink:{url:'https://www.notion.so/profile/integrations',label:'Notion Integration Token erstellen'},
            connected:Boolean(apps.notion?.connected),
            testId:'notion',
            disconnectKeys:['notion'],
            extraActions:apps.notion?.connected?[
              button('Ideen aus Notion holen',()=>{dlg.close();window.manuscriptImportNotionIdeas?.();},{class:'primary'}),
            ]:[],
            apiFoldLabel:'Alternativ: Notion Integration Token eintragen',
            apiFields:[{key:'notion',label:'Notion Integration Token',placeholder:'ntn_... oder secret_...',type:'password',required:true}],
          }),
          makeCard({
            title:'Obsidian (Lokaler Markdown-Vault)',
            badgeText:'Direkt nutzbar',
            badgeKind:'on',
            desc:'Importiere .md-Notizen aus deinem Obsidian-Vault ins Ideen-Panel oder exportiere dein Manuskript inkl. Frontmatter & Ideen als Obsidian-Markdown.',
            connected:true,
            extraActions:[
              button('Notizen (.md) importieren',()=>{dlg.close();window.manuscriptImportObsidianIdeas?.();},{class:'primary'}),
              button('Als Obsidian .md exportieren',()=>{dlg.close();window.manuscriptExportObsidian?.();},{class:'quiet'}),
            ],
          }),
          makeCard({
            title:'BioRender (Grafik & Graphical Abstracts)',
            badgeText:'Studio-Brücke aktiv',
            badgeKind:'on',
            desc:'Erstelle im Graphical Abstract Studio ein KI-Briefing inkl. Panel-Struktur & Farbpalette und übernimm es nahtlos nach BioRender, Inkscape oder PowerPoint.',
            connected:true,
            extraActions:[
              button('Graphical Abstract Studio öffnen',()=>{dlg.close();window.manuscriptOpenGraphicsStudio?.();},{class:'primary'}),
              el('a',{href:'https://app.biorender.com',target:'_blank',rel:'noopener noreferrer',class:'button quiet',text:'BioRender öffnen ↗',style:'text-decoration:none;display:inline-flex;align-items:center'}),
            ],
          }),
          makeCard({
            title:'ORCID (Autorenprofil)',
            badgeText:apps.orcid?.connected?(apps.orcid?.orcidId?`Verbunden (${apps.orcid.orcidId})`:'Verbunden'):apps.orcid?.oauthReady?'OAuth bereit':'OAuth / ID',
            badgeKind:apps.orcid?.connected?'on':apps.orcid?.oauthReady?'oauth':'off',
            desc:'Verbinde deine ORCID-iD per OAuth 2.0 für Autorenmetadaten, Cover-Letter und Open-Science-Einreichungen.',
            oauthProvider:'orcid',
            oauthReady:Boolean(apps.orcid?.oauthReady),
            oauthLabel:'Mit ORCID anmelden (OAuth)',
            callbackUrl:apps.orcid?.callbackUrl||'',
            oauthSetup:{
              summary:'ORCID OAuth einrichten (Client-ID & Secret)',
              idKey:'orcid_client_id',
              secretKey:'orcid_client_secret',
              consoleUrl:'https://orcid.org/developer-tools',
              consoleLabel:'ORCID Developer Tools öffnen',
            },
            connected:Boolean(apps.orcid?.connected),
            testId:'orcid',
            disconnectKeys:['orcid','orcid_id'],
            apiFoldLabel:'Alternativ: ORCID-iD direkt speichern',
            apiFields:[{key:'orcid_id',label:'ORCID-iD',placeholder:'0000-0002-1825-0097',type:'text',value:apps.orcid?.orcidId||'',required:true}],
          }),
          makeCard({
            title:'Turnitin / iThenticate (Core API)',
            badgeText:apps.turnitin?.connected?'Verbunden':'Uni-/Verlagslizenz',
            badgeKind:apps.turnitin?.connected?'on':'off',
            desc:'Optionaler Anschluss für den offiziellen Turnitin- bzw. iThenticate-v2-Ähnlichkeitsbericht (erfordert Institutions- oder Verlags-API-Zugang; ohne Lizenz steht im Plagiatscheck automatisch die freie Open-Science-Prüfung bereit).',
            connected:Boolean(apps.turnitin?.connected),
            extraActions:apps.turnitin?.connected?[
              button('Plagiatscheck öffnen',()=>{dlg.close();window.manuscriptWorkspace?.openPlagiarismModal?.();},{class:'primary'}),
            ]:[],
            testId:'turnitin',
            disconnectKeys:['turnitin_url','turnitin_key','turnitin_integration_name'],
            apiFoldLabel:apps.turnitin?.connected?'Turnitin-Zugangsdaten ändern':'Mit Turnitin / iThenticate Tenant-URL & API-Key verbinden',
            apiFields:[
              {key:'turnitin_url',label:'Tenant-URL (*.turnitin.com / *.ithenticate.com)',placeholder:'https://deine-uni.turnitin.com',type:'url',value:apps.turnitin?.tenantUrl||'',required:true},
              {key:'turnitin_key',label:'Turnitin / iThenticate API-Key',placeholder:'Bearer API-Key aus dem Admin-Portal',type:'password',required:true},
              {key:'turnitin_integration_name',label:'Integrationsname (optional)',placeholder:'Manuskript-Editor',type:'text',value:apps.turnitin?.integrationName||'Manuskript-Editor'},
            ],
          })
        );
        bodyWrap.replaceChildren(appsGrid);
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
            disconnectKeys:['onedrive','onedrive_refresh_token','onedrive_expires_at'],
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
            disconnectKeys:['dropbox','dropbox_refresh_token','dropbox_expires_at'],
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
  const wrappedQueueReview=()=>{
    tasksApi.syncRef?.();
    queueReview();
  };
  const workspace=initWorkspaceSuite({
    editor,
    get,
    post,
    hint,
    setSource,
    reveal,
    side,
    dialogs,
    openConnectionsHub,
    reviewDataRef,
    queueReview:wrappedQueueReview,
  });
  const firebaseSync=initFirebaseTeamSync({
    projectId:ctx.projectId||'default-project',
    editor,
    get,
    post,
    hint,
    setSource,
    reveal,
    side,
    reviewDataRef,
    queueReview:wrappedQueueReview,
  });
  const reviewMode=initReviewMode({
    editor,
    get,
    post,
    hint,
    setSource,
    reveal,
    firebaseSync,
  });
  const getLiveSelection=()=>{
    if(wordMode()){
      const sel=shared.currentSelection?.();
      if(sel&&sel.end>sel.start){
        return {text:editor.value.slice(sel.start,sel.end),start:sel.start,end:sel.end};
      }
      const txt=String(window.getSelection?.()||'').trim();
      if(txt.length>=2){
        const idx=editor.value.indexOf(txt.slice(0,40));
        return {text:txt,start:idx>=0?idx:0,end:idx>=0?idx+txt.length:0};
      }
      return null;
    }
    if(editor.selectionEnd>editor.selectionStart){
      return {text:editor.value.slice(editor.selectionStart,editor.selectionEnd),start:editor.selectionStart,end:editor.selectionEnd};
    }
    return null;
  };
  const jumpToOffset=(offset=0)=>{
    const off=Math.max(0,Math.min(editor.value.length,Number(offset)||0));
    if(wordMode()&&shared.revealOffset){
      shared.revealOffset(off);
      return;
    }
    reveal(off,Math.min(editor.value.length,off+80));
  };

  const editorial=installEditorialSuite({
    el,button,get,post,editor,setSource,hint,wordMode,shared,openConnectionsHub,
    openExportFiles:()=>dialogs.exportFiles(),
    openCloudDialog:()=>dialogs.cloud(),
    openZenodoDialog:()=>openZenodoPushModal(),
  });
  document.addEventListener('manuscript-add-task',(ev)=>{
    const d=ev?.detail;
    if(!d||!d.title)return;
    const list=Array.isArray(reviewDataRef.current?.tasks)?reviewDataRef.current.tasks:[];
    list.unshift({
      id:'rev2-'+Date.now().toString(36)+Math.random().toString(36).slice(2,5),
      title:String(d.title).slice(0,180),
      note:String(d.note||'').slice(0,600),
      done:false,
      created:new Date().toISOString(),
    });
    reviewDataRef.current.tasks=list;
    tasksApi.load?.(list);
    wrappedQueueReview();
  });

  const pwaController=createPwaInstallController();
  pwaController.registerServiceWorker().catch(()=>{});
  const offlineController=installOfflineAndSyncController({
    el,button,get,post,hint,editor,ctx,pwaController,
  });
  const mobileShell=installMobileTouchShell({
    el,
    button,
    offlineController,
    pwaController,
    openNewProject:()=>dialogs.openOrCreateProject('new'),
  });

  // Compact status-bar access to Offline-Paket-Manager, Cloud-Sync/Pins, and Startseite
  const statusBar=$('#status-bar');
  if(statusBar){
    const syncBtn=button('Sync & Offline',()=>offlineController.openSyncAndPinsDialog(),{
      id:'status-sync-offline-btn',
      class:'status-journal-chip',
      title:'Cloud-Sync, selektive Offline-Pins & PWA-Installation',
    });
    const packBtn=button('Offline-Pakete',()=>offlineController.openOfflinePackageManager(),{
      id:'status-offline-packs-btn',
      class:'status-journal-chip',
      title:'Offline-Sprachpakete, Thesaurus, TinyTeX & Ollama verwalten',
    });
    const startLink=el('a',{
      id:'status-start-link',
      class:'status-journal-chip',
      href:'/start',
      text:'Startseite',
      title:'Zur 4writing-Startseite (Desktop- & Smartphone-App)',
      style:'text-decoration:none',
    });
    statusBar.append(syncBtn,packBtn,startLink);
  }

  // Strict one-time onboarding check: ONLY when arriving fresh from Startseite without an active doc deep link
  // and never again on normal reloads or opening existing projects!
  const urlParams=new URLSearchParams(location.search);
  const hasDocDeepLink=Boolean(urlParams.get('doc'));
  const cameFromStart=urlParams.get('from')==='start';
  const hasSeenOnboarding=(()=>{try{return localStorage.getItem('4writing_onboarding_seen')==='1';}catch{return true;}})();
  const hasStoredProfile=(()=>{try{return Boolean(localStorage.getItem('4writing_project_purpose')||localStorage.getItem('manuscript_workspace_preset'));}catch{return false;}})();
  const hasActiveProject=Boolean(String(editor?.value||'').trim().length>80)||Boolean(window.manuscriptActiveProjectId);
  if(cameFromStart&&shouldPromptProjectPurpose({
    isNewProjectFlow:false,
    hasActiveProject,
    hasStoredProfile,
    hasSeenOnboarding,
    isExistingDocDeepLink:hasDocDeepLink,
  })){
    try{localStorage.setItem('4writing_onboarding_seen','1');}catch{}
    setTimeout(()=>{
      if(!document.querySelector('#auth-gate[open]')){
        dialogs.openOrCreateProject('new');
      }
    },320);
  }

  try{
    const note=sessionStorage.getItem('manuscript-cloud-notice');
    if(note){
      sessionStorage.removeItem('manuscript-cloud-notice');
      hint(note);
    }
  }catch{}
  const docQuery=new URLSearchParams(location.search).get('doc');
  const githubQuery=docQuery?'?doc='+encodeURIComponent(docQuery):'';
  let githubWatching=false;
  const watchGithub=async()=>{
    if(githubWatching||ctx.isDirty?.())return;
    githubWatching=true;
    try{
      const head=await get('/github/head'+githubQuery);
      if(!head?.connected||!head.sha||ctx.isDirty?.())return;
      const seen=sessionStorage.getItem('manuscript-github-sha');
      if(!seen){
        sessionStorage.setItem('manuscript-github-sha',head.sha);
        return;
      }
      if(seen===head.sha)return;
      const pulled=await post('/github/pull'+githubQuery,{});
      if(!pulled?.ok||ctx.isDirty?.())return;
      if(pulled.skipped){
        sessionStorage.setItem('manuscript-github-sha',head.sha);
        return;
      }
      if(!pulled.changed){
        sessionStorage.setItem('manuscript-github-sha',pulled.sha||head.sha);
        return;
      }
      if(!pulled.token||ctx.isDirty?.())return;
      const confirmed=await post('/github/pull/confirm'+githubQuery,{token:pulled.token});
      if(!confirmed?.ok)return;
      if(confirmed.deferred){
        sessionStorage.setItem('manuscript-github-sha',confirmed.sha||pulled.sha||head.sha);
        return;
      }
      sessionStorage.setItem('manuscript-github-sha',confirmed.sha||pulled.sha||head.sha);
      if(!ctx.isDirty?.())location.reload();
    }catch{}
    finally{githubWatching=false;}
  };
  setInterval(watchGithub,20000);
  watchGithub();

  // Notion & Obsidian Knowledge Bridges (synced with right-sidebar Prüfung -> Ideen panel)
  const ideasKeyForCurrentProject=()=>`manuscript.ideas.v1:${String(window.manuscriptActiveProjectId||ctx.projectId||'default')}`;
  const appendImportedIdeas=(items)=>{
    const key=ideasKeyForCurrentProject();
    let existing=[];
    try{existing=JSON.parse(localStorage.getItem(key)||'[]');}catch{existing=[];}
    const existingTitles=new Set(existing.map(x=>`${x.title||''}::${(x.body||'').slice(0,80)}`));
    let added=0;
    for(const it of items){
      const title=String(it.title||'').trim();
      const body=String(it.body||it.text||'').trim();
      if(!title&&!body)continue;
      const sig=`${title}::${body.slice(0,80)}`;
      if(existingTitles.has(sig))continue;
      existing.unshift({
        id:'idea-'+Date.now().toString(36)+Math.random().toString(36).slice(2,5),
        title,
        body,
        tag:it.tag||'Idee',
        createdAt:new Date().toISOString(),
      });
      existingTitles.add(sig);
      added++;
    }
    try{localStorage.setItem(key,JSON.stringify(existing));}catch{}
    return added;
  };

  window.manuscriptImportNotionIdeas=async(onDone)=>{
    try{
      hint('Lade Seiten aus Notion …');
      const res=await post('/api/notion/ideas',{limit:12});
      const items=Array.isArray(res?.ideas)?res.ideas:[];
      if(!items.length){
        hint('Keine freigegebenen Notion-Seiten gefunden. Bitte in Notion Seiten mit deiner Integration teilen.');
        return;
      }
      const added=appendImportedIdeas(items.map(p=>({title:p.title,body:p.text,tag:'Idee'})));
      if(typeof onDone==='function')onDone();
      else {
        side.show('review');
        document.querySelectorAll('.ws-review-subtab').forEach(b=>{if(b.textContent==='Ideen')b.click();});
      }
      hint(added>0?`${added} Notion-Seiten ins Ideen-Panel übernommen.`:'Alle gefundenen Notion-Seiten sind bereits im Ideen-Panel.');
    }catch(err){
      if(/nicht verbunden/i.test(String(err?.message||''))){
        hint('Notion ist noch nicht verbunden – öffne „Verbindungen → Apps“.');
        openConnectionsHub('apps');
      }else{
        hint(err?.message||'Notion-Import fehlgeschlagen.');
      }
    }
  };

  window.manuscriptImportObsidianIdeas=(onDone)=>{
    const inp=el('input',{type:'file',accept:'.md,.markdown,.txt',multiple:true,hidden:true});
    inp.onchange=async()=>{
      const files=[...(inp.files||[])];
      inp.remove();
      if(!files.length)return;
      const imported=[];
      for(const f of files.slice(0,25)){
        const raw=await f.text();
        // Strip YAML frontmatter for clean note body
        const body=raw.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n*/,'').trim().slice(0,2400);
        const title=f.name.replace(/\.(md|markdown|txt)$/i,'');
        imported.push({title,body,tag:'Idee'});
      }
      const added=appendImportedIdeas(imported);
      if(typeof onDone==='function')onDone();
      else{
        side.show('review');
        document.querySelectorAll('.ws-review-subtab').forEach(b=>{if(b.textContent==='Ideen')b.click();});
      }
      hint(`${added} Obsidian-Notiz(en) ins Ideen-Panel importiert.`);
    };
    document.body.append(inp);
    inp.click();
  };

  window.manuscriptExportObsidian=()=>{
    const src=String(editor?.value||'');
    const titleMatch=src.match(/\\title(?:\[[^\]]*\])?\{([\s\S]*?)\}/);
    const title=(titleMatch?titleMatch[1].replace(/\\[a-zA-Z]+\*?(\[[^\]]*\])?/g,'').replace(/[{}]/g,'').trim():'')
      ||String(document.querySelector('#doc-title')?.textContent||'Manuskript').trim();
    const slug=title.toLowerCase().replace(/[^a-z0-9äöüß]+/gi,'-').replace(/^-+|-+$/g,'')||'manuskript';
    let body=src;
    const bodyMatch=src.match(/\\begin\{document\}([\s\S]*?)\\end\{document\}/);
    if(bodyMatch)body=bodyMatch[1];
    body=body
      .replace(/\\maketitle/g,'')
      .replace(/\\section\*?\{([^}]*)\}/g,'\n## $1\n')
      .replace(/\\subsection\*?\{([^}]*)\}/g,'\n### $1\n')
      .replace(/\\subsubsection\*?\{([^}]*)\}/g,'\n#### $1\n')
      .replace(/\\textbf\{([^}]*)\}/g,'**$1**')
      .replace(/\\emph\{([^}]*)\}/g,'*$1*')
      .replace(/\\textit\{([^}]*)\}/g,'*$1*')
      .replace(/\\cite[a-z]*\*?(?:\[[^\]]*\])*\{([^}]*)\}/g,'[@$1]')
      .replace(/\n{3,}/g,'\n\n')
      .trim();
    let ideas=[];
    try{ideas=JSON.parse(localStorage.getItem(ideasKeyForCurrentProject())||'[]');}catch{ideas=[];}
    const ideasMd=ideas.length
      ? '\n\n---\n\n## Ideen & Notizen\n\n'+ideas.map(i=>`### ${i.title||i.tag||'Notiz'} (#${(i.tag||'idee').toLowerCase()})\n${i.body||''}`).join('\n\n')
      : '';
    const md=`---\ntitle: "${title.replace(/"/g,'\\"')}"\ncreated: "${new Date().toISOString().slice(0,10)}"\ntags:\n  - 4writing\n  - manuscript\n---\n\n# ${title}\n\n${body}${ideasMd}\n`;
    const blob=new Blob([md],{type:'text/markdown;charset=utf-8'});
    const a=el('a',{href:URL.createObjectURL(blob),download:`${slug}-obsidian.md`});
    document.body.append(a);
    a.click();
    setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove();},1000);
    hint(`Als Obsidian-Markdown exportiert (${slug}-obsidian.md).`);
  };

  window.manuscriptOpenDownloadDialog=async()=>{
    document.querySelector('#download-apps-dialog')?.remove();
    const dlg=el('dialog',{id:'download-apps-dialog',class:'conn-hub-dialog','aria-label':'4writing herunterladen'});
    const bodyWrap=el('div',{class:'conn-body'});
    const tabsBar=el('div',{class:'conn-tabs'});
    let activeTab='desktop';
    let catalog=null;

    const renderBody=()=>{
      if(!catalog){
        bodyWrap.replaceChildren(el('p',{class:'muted',text:'Lade verfügbare Pakete …'}));
        return;
      }
      if(activeTab==='desktop'){
        const cards=(catalog.desktop||[]).map(item=>el('article',{class:'conn-card'},
          el('div',{class:'conn-card-head'},
            el('div',{class:'conn-card-title'},el('span',{text:item.name})),
            el('span',{class:'conn-badge on',text:item.directInstaller?'Installer':'1-Klick-Paket'})),
          el('p',{class:'conn-desc',text:`${item.arch} · ${item.packageLabel}`}),
          el('p',{class:'muted',style:'font-size:12px;margin:4px 0 10px',text:item.requirements}),
          el('div',{class:'conn-actions'},
            el('a',{href:item.downloadUrl,download:item.filename,class:'button primary',text:'Paket herunterladen',style:'text-decoration:none;display:inline-flex;align-items:center'}))
        ));
        bodyWrap.replaceChildren(
          el('p',{class:'muted',style:'margin:0 0 10px;font-size:12.5px',text:'Die Desktop-App startet 4writing lokal auf deinem Rechner (inkl. Electron-Fenster, voller LaTeX-Vorlagen und lokalem Dateisystem).'}),
          el('div',{class:'conn-grid'},...cards)
        );
      }else{
        const cards=(catalog.mobile||[]).map(item=>el('article',{class:'conn-card'},
          el('div',{class:'conn-card-head'},
            el('div',{class:'conn-card-title'},el('span',{text:item.name})),
            el('span',{class:'conn-badge oauth',text:item.mode==='apk'?'APK':'PWA / Mobil'})),
          el('p',{class:'conn-desc',text:item.packageLabel}),
          el('ol',{style:'margin:6px 0 10px;padding-left:18px;font-size:12px;line-height:1.5'},
            ...(item.steps||[]).map(s=>el('li',{text:s}))),
          el('div',{class:'conn-actions'},
            pwaController?.canInstall?.()?button('Jetzt als App installieren',async()=>{
              await pwaController.promptInstall();
            },{class:'primary'}):null,
            item.downloadUrl?el('a',{href:item.downloadUrl,download:item.filename||'',class:'button quiet',text:'Android-Paket (.zip)',style:'text-decoration:none;display:inline-flex;align-items:center'}):null)
        ));
        bodyWrap.replaceChildren(
          el('p',{class:'muted',style:'margin:0 0 10px;font-size:12.5px',text:'Nutze 4writing auf iPhone, iPad oder Android als installierbare Web-App (offline-fähig mit Touch-Toolbar) oder lade das Android-Paket herunter.'}),
          el('div',{class:'conn-grid'},...cards)
        );
      }
    };

    const paintTabs=()=>{
      tabsBar.replaceChildren(
        ...[['desktop','Desktop-App (macOS · Windows · Linux)'],['mobile','Mobile-App (iOS · Android)']].map(([k,lbl])=>
          button(lbl,()=>{activeTab=k;paintTabs();renderBody();},{class:activeTab===k?'conn-tab active':'conn-tab'})
        )
      );
    };

    dlg.append(
      el('div',{class:'conn-header'},
        el('div',{},
          el('h2',{text:'4writing herunterladen'}),
          el('p',{text:'Wähle Desktop oder Mobile und das passende Betriebssystem für deinen Download.'})),
        button('Schließen',()=>dlg.close(),{class:'quiet'})),
      tabsBar,
      bodyWrap,
      el('div',{class:'actions',style:'justify-content:space-between'},
        el('a',{href:'https://github.com/MuluundTreviin1130/Editor-new/releases/latest',target:'_blank',rel:'noopener noreferrer',class:'muted',style:'font-size:12px',text:'Alle Releases auf GitHub ↗'}),
        button('Fertig',()=>dlg.close(),{class:'primary'}))
    );
    document.body.append(dlg);
    dlg.addEventListener('close',()=>dlg.remove());
    paintTabs();
    renderBody();
    dlg.showModal();
    try{
      const res=await fetch('/api/downloads/catalog');
      if(res.ok)catalog=await res.json();
    }catch{}
    if(!catalog){
      catalog={
        desktop:[
          {id:'macos',name:'macOS',arch:'Apple Silicon & Intel',packageLabel:'Desktop-Paket (.zip)',downloadUrl:'/api/downloads/package/macos',filename:'4writing-desktop-macos.zip',requirements:'Entpacken & Start-4writing.command doppelklicken.'},
          {id:'windows',name:'Windows',arch:'Windows 10 / 11 (64-Bit)',packageLabel:'Desktop-Paket (.zip)',downloadUrl:'/api/downloads/package/windows',filename:'4writing-desktop-windows.zip',requirements:'Entpacken & Start-4writing.bat doppelklicken.'},
          {id:'linux',name:'Linux',arch:'Ubuntu, Debian, Fedora, Arch',packageLabel:'Desktop-Paket (.zip)',downloadUrl:'/api/downloads/package/linux',filename:'4writing-desktop-linux.zip',requirements:'Entpacken & ./start-4writing.sh ausführen.'},
        ],
        mobile:[
          {id:'ios',name:'iOS (iPhone & iPad)',mode:'pwa',packageLabel:'Safari → Teilen → Zum Home-Bildschirm',steps:['Editor in Safari öffnen','Teilen-Symbol antippen → Zum Home-Bildschirm']},
          {id:'android',name:'Android',mode:'pwa+kit',packageLabel:'Chrome PWA oder Android-Paket (.zip)',downloadUrl:'/api/downloads/package/android',filename:'4writing-android-kit.zip',steps:['In Chrome → App installieren','Oder Android-Paket (.zip) für APK-Build laden']},
        ],
      };
    }
    renderBody();
  };

  window.manuscriptOpenLiteratureWithQuery=(q)=>openLiterature(q);
  window.manuscriptEditorial=editorial;
  window.manuscriptWorkspace=workspace;
  window.manuscriptShell={
    ...api,dialogs,side,find,openTab,toggleReadingMode,openWebResearch,openAiDetector,openConnectionsHub,openUploadsHub,
    openOrInsertFloatList,openOrInsertBibliography,openAccessibleHtmlPreview,openSourceResearchDialog,openFindCitationDialog,
    getLiveSelection,jumpToOffset,setZoom,setPdfZoom,refreshModelsEverywhere,workspace,firebaseSync,reviewMode,editorial,
    pwaController,offlineController,mobileShell,
  };
  initI18n().catch(()=>{});
  document.dispatchEvent(new CustomEvent('shell-ready'));
  return api;
}
