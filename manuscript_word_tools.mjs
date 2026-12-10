import {request} from './authoring.mjs';
import {escapeText} from './shared.mjs';

function field(label,element){
  const wrapper=document.createElement('label');
  wrapper.append(label+' ',element);
  return wrapper;
}

function input(type,id){
  const element=document.createElement('input');
  element.type=type;
  element.id=id;
  return element;
}

function tableForm(body){
  const nr=input('number','word-table-rows'),nc=input('number','word-table-columns');
  Object.assign(nr,{min:'1',max:'20',value:'3',required:true});
  Object.assign(nc,{min:'1',max:'10',value:'3',required:true});
  const caption=input('text','word-table-caption'),grid=document.createElement('div');
  grid.id='word-table-grid';
  const values=new Map();
  function draw(){
    const table=document.createElement('table');
    for(let row=0;row<Math.max(1,Math.min(20,Number(nr.value)));row++){
      const tr=table.insertRow();
      for(let column=0;column<Math.max(1,Math.min(10,Number(nc.value)));column++){
        const key=row+','+column,cell=input('text','word-cell-'+row+'-'+column);
        cell.setAttribute('aria-label','Zeile '+(row+1)+', Spalte '+(column+1));
        cell.value=values.get(key)||'';
        cell.oninput=()=>values.set(key,cell.value);
        tr.insertCell().append(cell);
      }
    }
    grid.replaceChildren(table);
  }
  nr.oninput=nc.oninput=draw;
  draw();
  body.append(field('Zeilen',nr),field('Spalten',nc),field('Beschriftung (optional)',caption),grid);
  return ()=>{
    const rows=Array.from(grid.querySelectorAll('tr'),row=>
      Array.from(row.querySelectorAll('input'),cell=>escapeText(cell.value)).join(' & '));
    const heading=caption.value.trim()?'\\caption{'+escapeText(caption.value.trim())+'}\n':'';
    return '\\begin{table}[!htbp]\n\\centering\n'+heading+'\\begin{tabular}{'+'l'.repeat(Number(nc.value))+'}\n'
      +rows.join(' \\\\\n')+'\n\\end{tabular}\n\\end{table}';
  };
}

function imageForm(body,projectRequest){
  const file=input('file','word-image-file'),caption=input('text','word-image-caption');
  const source=document.createElement('select');source.id='word-image-source';
  for(const [value,label] of [['local','Von diesem Computer'],['folder','Aus dem Abbildungsordner'],['github','Aus dem Repository']])source.add(new Option(label,value));
  const library=document.createElement('div');library.id='word-image-library';
  const where=document.createElement('p');where.className='figure-folder';
  const github=input('text','word-image-github');github.placeholder='figures/plot.pdf';
  file.accept='image/png,image/jpeg';file.multiple=true;
  const uploadOnly=document.createElement('button');uploadOnly.type='button';uploadOnly.textContent='Nur hochladen';
  body.append(field('PNG oder JPEG, auch mehrere',file),uploadOnly,where,field('Herkunft',source),library,field('Beschriftung (optional)',caption));
  const show=()=>{
    const local=source.value==='local';
    file.parentElement.hidden=!local;
    uploadOnly.hidden=!local;
    library.hidden=false;
    where.hidden=source.value==='github';
  };
  let picked='',pickedCaption='';
  const paintCards=(rows,removable)=>{
    if(!rows.length){library.textContent=source.value==='github'?'Im Repository liegt kein Bild, oder GitHub ist nicht verbunden.':'Im Abbildungsordner und im Text liegt noch kein Bild.';return;}
    library.replaceChildren(...rows.map(row=>{
      const card=document.createElement('figure');
      const image=document.createElement('img');image.alt=row.name;image.src=row.preview;
      const label=document.createElement('input');label.placeholder='Beschriftung';label.value=row.caption||'';
      const place=document.createElement('small');
      place.textContent=row.in_text&&row.uploaded?'im Ordner und im Text':row.in_text?'im Text':'im Ordner';
      const choose=document.createElement('button');choose.type='button';choose.textContent='Nehmen';
      choose.onclick=()=>{
        picked=row.path;pickedCaption=label.value.trim();caption.value=pickedCaption;
        library.querySelectorAll('figure').forEach(node=>node.removeAttribute('aria-current'));
        card.setAttribute('aria-current','true');
      };
      if(source.value==='github')card.append(image,label,choose);
      else card.append(image,place,label,choose);
      if(removable&&row.uploaded){
        const remove=document.createElement('button');remove.type='button';remove.textContent='Entfernen';
        remove.onclick=async()=>{
          await fetch('/project/figure-remove',{method:'POST',headers:{'Content-Type':'application/json','X-Editor-Action':'remove-figure'},body:JSON.stringify({name:row.name})});
          card.remove();
        };
        card.append(remove);
      }
      return card;
    }));
  };
  const loadLibrary=()=>{
    library.textContent='Bilder werden geladen …';
    const url=source.value==='github'?'/github/images':'/project/figures';
    fetch(url).then(response=>response.json()).then(payload=>{
      const files=Array.isArray(payload)?payload:(payload.images||[]);
      if(payload.folder){where.textContent='Abbildungsordner: '+payload.folder;where.title=payload.folder;}
      paintCards(files.map(row=>({...row,preview:source.value==='github'?'/github/image?path='+encodeURIComponent(row.path):'/project/image?name='+encodeURIComponent(row.name)})),source.value!=='github');
      if(payload.message&&!files.length)library.textContent=payload.message;
    }).catch(()=>{library.textContent='Die Bilder sind gerade nicht lesbar.';});
  };
  async function readImage(image){
    return new Promise((resolve,reject)=>{
      const reader=new FileReader();
      reader.onerror=()=>reject(new Error('Die Bilddatei konnte nicht gelesen werden.'));
      reader.onload=()=>resolve(String(reader.result).split(',')[1]);
      reader.readAsDataURL(image);
    });
  }
  uploadOnly.onclick=async event=>{
    event.preventDefault();
    try{
      if(!file.files.length)throw Error('Bitte zuerst Bilder auswählen.');
      for(const image of file.files)await projectRequest('/project/figure','word-figure',{data:await readImage(image)});
      source.value='folder';show();loadLibrary();
    }catch(error){uploadOnly.textContent=error.message;}
  };
  source.onchange=()=>{picked='';show();loadLibrary();};
  show();
  loadLibrary();
  return async()=>{
    const written=(pickedCaption||caption.value.trim());
    const cap=written?'\\caption{'+escapeText(written)+'}\n':'';
    if(picked&&source.value!=='github'){
      return '\\begin{figure}[!htbp]\n\\centering\n\\includegraphics[width=0.85\\linewidth,keepaspectratio]{'+picked+'}\n'+cap+'\\end{figure}';
    }
    if(source.value==='folder'){
      throw Error('Bitte ein Bild aus dem Ordner oder aus dem Text wählen.');
    }
    if(source.value==='github'){
      const path=picked||github.value.trim();
      if(!/^[A-Za-z0-9_./-]+\.(?:png|jpe?g|pdf)$/.test(path))throw Error('Bitte ein Bild aus dem Repository wählen.');
      return '\\begin{figure}[!htbp]\n\\centering\n\\includegraphics[width=0.85\\linewidth,keepaspectratio]{'+path+'}\n'+cap+'\\end{figure}';
    }
    const image=file.files[0];
    if(!image||image.size>14_000_000)throw Error('Bitte ein PNG- oder JPEG-Bild mit höchstens 14 MB auswählen oder eines aus dem Ordner nehmen.');
    const data=await new Promise((resolve,reject)=>{
      const reader=new FileReader();
      reader.onerror=()=>reject(new Error('Die Bilddatei konnte nicht gelesen werden.'));
      reader.onload=()=>resolve(String(reader.result).split(',')[1]);
      reader.readAsDataURL(image);
    });
    const {figure}=await projectRequest('/project/figure','word-figure',{data});
    const text=caption.value.trim()?'\\caption{'+escapeText(caption.value.trim())+'}\n':'';
    return '\\begin{figure}[!htbp]\n\\centering\n\\includegraphics[width=0.85\\linewidth,keepaspectratio]{'
      +figure+'}\n'+text+'\\end{figure}';
  };
}

export function installWordTools(shared,hint,source,openPreview,projectRequest=request){
  const el=id=>document.getElementById(id);
  const toolbar=el('word-tools'),dialog=el('word-insert'),body=el('word-insert-body');
  const status=el('word-insert-status'),button=el('word-insert-submit');
  let pending;
  toolbar.addEventListener('pointerdown',event=>{
    if(event.target.closest('button'))event.preventDefault();
  });
  const layout=el('word-page-layout');
  if(layout)layout.onchange=async()=>{
    const chosen=layout.value||'';
    if(!chosen){
      document.dispatchEvent(new CustomEvent('manuscript-template',{detail:{template:'',token:'',title:'',columns:0}}));
      return;
    }
    const chosenLabel=layout.selectedOptions?.[0]?.textContent?.trim()||chosen;
    const refreshBtn=document.getElementById('pdf-refresh-btn');
    let mySeq=0;
    window.manuscriptPdfCompiling=true;
    if(refreshBtn){refreshBtn.disabled=true;refreshBtn.textContent='Kompiliere …';}
    window.manuscriptSetPdfCompilingState?.(true,`Natives LaTeX-PDF wird erstellt (${chosenLabel}) …`);
    hint('PDF wird nativ in der gewählten Verlagsvorlage kompiliert …');
    try{
      const journalOpt=chosen==='mdpi'?(window.manuscriptMdpiJournal||document.getElementById('mdpi-journal-select')?.value||'journal'):'';
      const compileFn=window.manuscriptCompileTemplatePreview;
      const previewPromise=compileFn
        ? compileFn({text:source(),template:chosen,journalOption:journalOpt||undefined,persistPreview:true},'word-template-preview',chosenLabel)
        : request('/project/template-preview','word-template-preview',{text:source(),template:chosen,journalOption:journalOpt||undefined,persistPreview:true});
      mySeq=window.manuscriptGetCompileSeq?window.manuscriptGetCompileSeq():0;
      const preview=await previewPromise;
      if(mySeq && window.manuscriptGetCompileSeq && mySeq!==window.manuscriptGetCompileSeq())return;
      window.manuscriptHideBuildError?.();
      window.manuscriptPdfCompiling=false;
      window.manuscriptSetPdfCompilingState?.(false);
      hint(preview.title+' ('+(preview.columns||1)+'-spaltig'+(preview.engine?', '+preview.engine:'')+') wird rechts als PDF angezeigt.');
      document.dispatchEvent(new CustomEvent('manuscript-template',{detail:{template:chosen,token:preview.token,title:preview.title,columns:preview.columns,publisher:preview.publisher,journalOption:preview.journalOption||journalOpt,engine:preview.engine||''}}));
    }catch(error){
      if(error?.cancelled)return;
      if(mySeq && window.manuscriptGetCompileSeq && mySeq!==window.manuscriptGetCompileSeq())return;
      window.manuscriptSetPdfCompilingState?.(false);
      hint(error.message||'Native LaTeX-Kompilierung fehlgeschlagen.');
      window.manuscriptShowBuildError?.({...(error.data||{}),message:error.message,template:chosen});
      document.dispatchEvent(new CustomEvent('manuscript-template-error',{detail:{...(error.data||{}),message:error.message,template:chosen}}));
    }
    finally{
      if(!mySeq || !window.manuscriptGetCompileSeq || mySeq===window.manuscriptGetCompileSeq()){
        window.manuscriptPdfCompiling=false;
        if(refreshBtn){refreshBtn.disabled=false;refreshBtn.textContent='Aktualisieren';}
      }
    }
  };
  el('word-paragraph-styles').onclick=()=>{
    if(typeof window.manuscriptWorkspace?.openStylesDesigner==='function'){
      window.manuscriptWorkspace.openStylesDesigner();
      return;
    }
    body.replaceChildren();status.textContent='';
    el('word-insert-title').textContent='Absatz- und Überschriftenstile';
    const rows=[];
    for(const [level,label] of Object.entries({prose:'Fließtext',section:'Überschrift 1',subsection:'Überschrift 2',
        subsubsection:'Überschrift 3',paragraph:'Überschrift 4'})){
      const settings=shared.paragraphStyles[level]||{};
      const row=document.createElement('fieldset'),name=document.createElement('legend');
      name.textContent=label;
      const family=document.createElement('select'),size=input('number','word-style-size-'+level);
      for(const [value,title] of Object.entries({template:'Wie in der LaTeX-Vorlage',serif:'Mit Serifen',
          sans:'Serifenlos',mono:'Festbreite'}))family.add(new Option(title,value));
      family.value=settings.family||'template';
      Object.assign(size,{min:'7',max:'36',placeholder:'Vorlage',value:settings.size??''});
      row.append(name,field('Schriftfamilie',family),field('Größe (pt)',size));
      rows.push({level,family,size});body.append(row);
    }
    pending={kind:'styles',create:()=>Object.fromEntries(rows.map(({level,family,size})=>
      [level,{family:family.value,size:size.value===''?null:Number(size.value)}]))};
    button.textContent='Übernehmen';
    dialog.showModal();
  };
  for(const item of toolbar.querySelectorAll('[data-word-style]')){
    item.onclick=()=>shared.applyStyle(item.dataset.wordStyle);
  }
  for(const item of toolbar.querySelectorAll('[data-word-list]')){
    item.onclick=async()=>{
      // In a list the button changes the list sign; otherwise the marked paragraphs become a list.
      const style=document.querySelector('#word-list-kind')?.value||'bullet';
      if(shared.restyleList(style))return;
      const made=await shared.insertStructure(style==='number'||style==='letter'?'enumerate':'itemize',undefined,true);
      if(made&&(style==='arrow'||style==='letter'))shared.restyleList(style);
    };
  }
  const applyWebFont=fontSpec=>{
    const prose=el('word-prose');
    if(!prose)return;
    if(!fontSpec||fontSpec==='reset'){
      prose.style.removeProperty('--word-font-family');
      localStorage.removeItem('manuscript.wordFont');
      return;
    }
    const family=fontSpec.replace(/^webfont:/,'').trim();
    const isMono=/mono/i.test(family);
    const isSans=/sans|inter/i.test(family);
    const fallback=isMono?'monospace':isSans?'sans-serif':'Georgia,serif';
    prose.style.setProperty('--word-font-family',`"${family}", ${fallback}`);
    localStorage.setItem('manuscript.wordFont',family);
  };
  const savedWebFont=localStorage.getItem('manuscript.wordFont');
  if(savedWebFont)applyWebFont(savedWebFont);
  for(const id of ['word-font','word-block-style']){
    const menu=el(id);
    if(!menu)continue;
    let held=null;
    menu.onpointerdown=()=>{held=shared.currentSelection();};
    menu.onchange=()=>{
      if(menu.value){
        if(id==='word-block-style')shared.applyBlockStyle(menu.value,held||undefined);
        else if(menu.value.startsWith('webfont:'))applyWebFont(menu.value);
        else shared.applyStyle(menu.value,held||undefined);
      }
      menu.value='';
    };
  }
  const pointSize=el('word-pt');
  let lastPt=11;
  if(pointSize){
    let heldPt=null;
    const grabPt=()=>{const s=shared.currentSelection();if(s&&s.end>s.start)heldPt=s;};
    pointSize.addEventListener('pointerdown',grabPt);
    pointSize.addEventListener('focus',grabPt);
    pointSize.onchange=()=>{
      const size=Number(pointSize.value);
      if(size>=8&&size<=36){
        lastPt=size;
        const target=shared.currentSelection();
        const use=target&&target.end>target.start?target:heldPt;
        shared.applyStyle('fontsize:'+size,use||undefined);
      }
      heldPt=null;
      pointSize.value='';
    };
  }
  const stepFontSize=delta=>{
    const sel=shared.currentSelection();
    if(!sel||sel.end<=sel.start){
      // Adjust overall Word view base font size cleanly when nothing is highlighted
      const prose=el('word-prose');
      if(prose){
        const cur=parseFloat(getComputedStyle(prose).fontSize)||16;
        const next=Math.max(12,Math.min(26,Math.round(cur+delta)));
        prose.style.fontSize=next+'px';
      }
      return;
    }
    const raw=sel.source.slice(sel.start,sel.end);
    const m=/\\fontsize\{(\d+(?:\.\d+)?)\}/.exec(raw);
    const base=m?Number(m[1]):lastPt;
    const next=Math.max(8,Math.min(36,Math.round(base+delta)));
    lastPt=next;
    shared.applyStyle('fontsize:'+next,sel);
  };
  el('word-font-up')?.addEventListener('pointerdown',e=>{e.preventDefault();stepFontSize(2);});
  el('word-font-down')?.addEventListener('pointerdown',e=>{e.preventDefault();stepFontSize(-2);});
  const place=()=>{
    const target=shared.currentSelection();
    if(target)return target;
    const value=source();
    const end=value.search(/\\end\{document\}/);
    const at=end<0?value.length:end;
    return {start:at,end:at,source:value};
  };
  for(const item of toolbar.querySelectorAll('[data-word-insert]')){
    item.onclick=()=>{
      const target=place();
      const kind=item.dataset.wordInsert;
      if(kind==='contents'){
        if(/\\tableofcontents\b/.test(source())){
          document.dispatchEvent(new CustomEvent('manuscript-toc'));
          return;
        }
        body.replaceChildren();status.textContent='';
        button.textContent='Inhaltsverzeichnis einfügen';
        el('word-insert-title').textContent='Inhaltsverzeichnis einfügen';
        const info=document.createElement('p');
        info.textContent='Wähle, wo und wie tief das Inhaltsverzeichnis erscheinen soll (wie in Word mit Abschnittsnummern):';
        const choices=[
          ['front',3,'Am Dokumentanfang (Empfohlen · alle Ebenen 1–3)'],
          ['compact',1,'Am Dokumentanfang (kompakt · nur Hauptkapitel)'],
          ['cursor',3,'An aktueller Cursorstelle (Ebenen 1–3)'],
        ];
        const wrap=document.createElement('div');wrap.className='toc-insert-choices';
        for(const [val,d,label] of choices){
          const row=document.createElement('label');row.className='toc-insert-choice';
          const radio=input('radio','word-toc-mode-'+val);
          radio.name='word-toc-mode';radio.value=val;radio.dataset.depth=String(d);
          if(val==='front')radio.checked=true;
          row.append(radio,' ',label);wrap.append(row);
        }
        body.append(info,wrap);
        pending={kind:'contents',create:()=>{
          const checked=wrap.querySelector('input:checked');
          return {mode:checked?.value||'front',depth:Number(checked?.dataset.depth||3)};
        }};
        dialog.showModal();
        return;
      }
      body.replaceChildren();status.textContent='';
      button.textContent='Einfügen';
      el('word-insert-title').textContent={table:'Tabelle einfügen',image:'Bild hochladen',footnote:'Fußnote einfügen'}[kind];
      let create;
      if(kind==='table')create=tableForm(body);
      if(kind==='image')create=imageForm(body,projectRequest);
      if(kind==='footnote'){
        const note=document.createElement('textarea');
        note.id='word-footnote-text';note.required=true;note.rows=4;
        body.append(field('Text der Fußnote',note));
        create=()=>note.value.trim()?'\\footnote{'+escapeText(note.value.trim().replace(/\s+/g,' '))+'}':'';
      }
      pending={kind,target,create};
      dialog.showModal();
      body.querySelector('input,textarea')?.focus();
    };
  }
  const drawTable=document.createElement('div');
  drawTable.id='draw-table';drawTable.hidden=true;
  const cells=[];
  for(let row=1;row<=8;row++)for(let column=1;column<=8;column++){
    const mark=document.createElement('i');mark.dataset.row=row;mark.dataset.column=column;cells.push(mark);drawTable.append(mark);
  }
  toolbar.append(drawTable);
  function shade(row,column){cells.forEach(mark=>{mark.classList.toggle('on',mark.dataset.row<=row&&mark.dataset.column<=column);});}
  drawTable.onpointermove=event=>{const mark=event.target.closest('i');if(mark)shade(mark.dataset.row,mark.dataset.column);};
  document.addEventListener('pointerdown',event=>{
    if(!drawTable.hidden&&!drawTable.contains(event.target)&&event.target.id!=='word-draw-table')drawTable.hidden=true;
  });
  drawTable.onclick=event=>{
    const mark=event.target.closest('i');if(!mark)return;
    const target=shared.currentSelection();
    drawTable.hidden=true;
    if(!target){hint('Setze den Cursor an die gewünschte Stelle im Manuskript.');return;}
    const rows=Number(mark.dataset.row),columns=Number(mark.dataset.column);
    const body=Array.from({length:rows},()=>Array.from({length:columns},()=>' ').join(' & ')+' \\\\').join('\n\\hline\n');
    const spec='|'+'l'.repeat(columns)+'|';
    shared.insertStructure('\\begin{table}[!htbp]\n\\centering\n\\begin{tabular}{'+spec+'}\n\\hline\n'+body+'\n\\hline\n\\end{tabular}\n\\end{table}',target);
  };
  el('word-draw-table').onclick=event=>{
    const rect=event.currentTarget.getBoundingClientRect();
    drawTable.hidden=false;drawTable.style.left=rect.left+'px';drawTable.style.top=(rect.bottom+4)+'px';shade(1,1);
  };
  el('word-ack').onclick=()=>{
    body.replaceChildren();status.textContent='';
    el('word-insert-title').textContent='Danksagung';
    const project=input('text','ack-project'),grant=input('text','ack-grant'),funder=input('text','ack-funder');
    project.placeholder='Projektname';grant.placeholder='Grant-Nummer';funder.placeholder='Fördergeber';
    body.append(field('Projekt',project),field('Grant-Nummer',grant),field('Fördergeber',funder));
    pending={kind:'ack',create:()=>{
      const name=project.value.trim()||'[project title]';
      const number=grant.value.trim()||'[grant number]';
      const who=funder.value.trim()||'the funding agency';
      return 'The authors gratefully acknowledge the financial support of '+who+' for the project '+name+' (grant number '+number+').';
    }};
    button.textContent='In die Danksagung setzen';
    dialog.showModal();
  };
  el('word-insert-cancel').onclick=()=>{if(!button.disabled)dialog.close();};
  el('word-insert-form').onsubmit=async event=>{
    event.preventDefault();
    const {kind,target,create}=pending;
    button.disabled=true;status.textContent='';
    try{
      const latex=await create();
      if(kind==='contents'){
        dialog.close();
        document.dispatchEvent(new CustomEvent('manuscript-toc-insert',{detail:latex}));
        return;
      }
      if(kind==='styles'){await shared.saveParagraphStyles(latex);dialog.close();return;}
      if(kind==='ack'){
        const text=source();
        const startMark='\\section*{Acknowledgements}';
        let start=text.indexOf(startMark);
        let insertAt, endAt;
        if(start<0){
          const bib=text.search(/\\bibliographystyle|\\bibliography\{/);
          const block='\n\\section*{Acknowledgements}\n\n'+latex+'\n\n';
          insertAt=bib<0?text.length:bib;endAt=insertAt;
          dialog.close();
          await shared.editMarkup({source:text},{start:insertAt,end:endAt,text:block});
          return;
        }
        insertAt=start+startMark.length;
        const next=text.slice(insertAt).search(/\n\\(?:bibliographystyle|bibliography\{|section)/);
        endAt=next<0?text.length:insertAt+next;
        dialog.close();
        await shared.editMarkup({source:text},{start:insertAt,end:endAt,text:'\n\n'+latex+'\n'});
        return;
      }
      if(!latex){status.textContent='Bitte gib den Text der Fußnote ein.';return;}
      dialog.close();
      if(kind==='footnote')await shared.editMarkup(target,{start:target.end,end:target.end,text:latex,position:target.end+latex.length});
      else await shared.insertStructure(latex,target);
    }catch(error){status.textContent=error.message;}
    finally{button.disabled=false;}
  };
}
