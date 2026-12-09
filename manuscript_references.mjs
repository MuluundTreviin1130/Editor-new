import {request} from './authoring.mjs';

export function installReferences({openPdf,allowImport}) {
  const byId=id=>document.getElementById('reference-'+id);
  const dialog=byId('dialog'), list=byId('list'), preview=byId('preview'), paper=byId('paper');
  const importButton=byId('import');
  let importing=false;
  let version=0, loading, documentPdf, pageNumber=1, rendering;

  function say(message){byId('status').textContent=message;}
  function action(label, callback){
    const button=document.createElement('button');
    button.type='button';button.textContent=label;button.onclick=callback;
    return button;
  }
  function link(label,url){
    const a=document.createElement('a');
    a.textContent=label;a.href=url;a.target='_blank';a.rel='noopener noreferrer';
    return a;
  }
  function stopPdf(){
    ++version;
    rendering?.cancel();rendering=null;
    loading?.destroy().catch(()=>{});
    loading=null;documentPdf=null;
  }
  function showList(){
    stopPdf();paper.replaceChildren();preview.hidden=true;list.hidden=false;
    importButton.hidden=!allowImport;
    byId('title').textContent='Quellen';say('');
  }
  async function renderPage(){
    const doc=documentPdf;
    if(!doc)return;
    const current=++version;
    rendering?.cancel();
    try{
      const page=await doc.getPage(pageNumber);
      if(current!==version)return;
      const viewport=page.getViewport({scale:1.5}),canvas=document.createElement('canvas');
      canvas.width=Math.ceil(viewport.width);canvas.height=Math.ceil(viewport.height);
      rendering=page.render({canvas,viewport});
      await rendering.promise;
      if(current!==version)return;
      paper.replaceChildren(canvas);paper.scrollTop=0;
      byId('page').textContent='Seite '+pageNumber+' von '+doc.numPages;
      byId('prev').disabled=pageNumber===1;byId('next').disabled=pageNumber===doc.numPages;
    }catch(error){if(current===version)say('PDF-Seite konnte nicht angezeigt werden.');}
  }
  async function showPdf(title, params, url='/references/pdf?'+params){
    stopPdf();
    const current=version;
    list.hidden=true;preview.hidden=false;paper.replaceChildren();
    importButton.hidden=true;
    byId('title').textContent=title;
    byId('page').textContent='';byId('prev').disabled=true;byId('next').disabled=true;
    say('PDF wird geladen …');
    try{
      loading=openPdf(url);
      const doc=await loading.promise;
      if(current!==version)return;
      documentPdf=doc;pageNumber=1;say('');
      await renderPage();
    }catch(error){if(current===version)say('Das Quellen-PDF konnte nicht geladen werden.');}
  }
  function openDocument(title,url){
    if(!dialog.open)dialog.showModal();
    byId('back').hidden=true;
    return showPdf(title,null,url);
  }
  async function open(keys=[],numbers=[]){
    showList();
    const current=version;
    list.replaceChildren();
    if(!dialog.open)dialog.showModal();
    say('Quellen werden geladen …');
    try{
      const params=new URLSearchParams(keys.map(key=>['cite',key]));
      let rows=await request('/references?'+params);
      if(current!==version)return;
      if(numbers.length)rows=rows.filter(row=>numbers.includes(Number(row.number)));
      say(rows.length?'':'Keine Quellen für diese Stelle gefunden.');
      for(const row of rows){
        const article=document.createElement('article');
        const meta=document.createElement('p'),controls=document.createElement('div');
        const numbering=row.number?'['+row.number+'] ':'';
        const details=[row.creator,row.title,row.venue,[row.volume,row.issue?'('+row.issue+')':'',row.pages].filter(Boolean).join(' '),
          [row.place,row.date].filter(Boolean).join(' '),row.note,row.doi?'doi:'+row.doi:''].filter(Boolean).join(', ');
        meta.className='bibliographic-entry';meta.textContent=numbering+(row.citation||details);
        controls.className='actions';article.append(meta,controls);list.append(article);
        if(row.local_pdf)controls.append(action('PDF im Editor öffnen',
          ()=>showPdf(row.title,new URLSearchParams({cite:row.bibkey}))));
        if(row.zotero){
          const {key,library}=row.zotero,scope=library==='personal'?'library':'groups/'+library;
          controls.append(link('In Zotero anzeigen','zotero://select/'+scope+'/items/'+key));
          const pdfAction=action('PDFs anzeigen',async()=>{
            pdfAction.disabled=true;
            try{
              const files=await request('/references/attachments?'+new URLSearchParams({key,library}));
              if(!pdfAction.isConnected||list.hidden)return;
              if(!files.length){pdfAction.replaceWith(document.createTextNode('Kein lokales PDF verfügbar'));return;}
              if(files.length===1){
                await showPdf(row.title,new URLSearchParams({key:files[0].key,library}));
                return;
              }
              pdfAction.replaceWith(...files.map(file=>action(file.title,()=>showPdf(row.title,new URLSearchParams({key:file.key,library})))));
            }catch(error){say(error.message);}finally{pdfAction.disabled=false;}
          });
          controls.append(pdfAction);
        }
        if(row.url)controls.append(link('Quelle öffnen',row.url));
        if(!row.zotero&&!row.url)controls.append(document.createTextNode(row.bibkey));
        if(window.manuscriptAddToReadingList)controls.append(action('Zur Leseliste',()=>{
          try{
            window.manuscriptAddToReadingList({
              title:row.title,authors:row.creator,year:row.date,journal:row.venue,doi:row.doi,
              url:row.url,bibkey:row.bibkey,localPdf:row.local_pdf,
            });
            say('Quelle in der Leseliste gespeichert.');
          }catch(error){say(error.message);}
        }));
      }
    }catch(error){if(current===version)say(error.message);}
  }
  function pdfCitations(spans){
    let text='';
    const positions=spans.map(span=>{
      const start=text.length;
      text+=span.textContent;
      return {span,start,end:text.length,slices:[]};
    });
    let index=0;
    for(const match of text.matchAll(/\[(\d+(?:\s*[,–−-]\s*\d+)*)\]/g)){
      const numbers=match[1].split(',').flatMap(piece=>{
        const [first,last=first]=piece.split(/[–−-]/).map(Number);
        return Array.from({length:Math.max(0,Math.min(last-first+1,100))},(_,i)=>first+i);
      });
      const start=match.index,end=start+match[0].length;
      while(positions[index]?.end<=start)index++;
      for(let i=index;positions[i]?.start<end;i++){
        const position=positions[i];
        const from=Math.max(0,start-position.start),to=Math.min(end,position.end)-position.start;
        if(to>from)position.slices.push({from,to,numbers});
      }
    }
    for(const {span,slices} of positions){
      if(!slices.length)continue;
      const content=span.textContent;
      const fragment=document.createDocumentFragment();
      let cursor=0;
      for(const {from,to,numbers} of slices){
        const mark=document.createElement('mark');
        mark.className='citation-link';mark.title='Zitierte Quellen öffnen';
        mark.textContent=content.slice(from,to);
        mark.addEventListener('click',event=>{if(getSelection()?.isCollapsed&&event.detail===1)open([],numbers);});
        fragment.append(content.slice(cursor,from),mark);cursor=to;
      }
      fragment.append(content.slice(cursor));span.replaceChildren(fragment);
    }
  }
  const doiRow=document.createElement('div');
  doiRow.className='actions';
  doiRow.style.margin='6px 0';
  const doiInput=document.createElement('input');
  doiInput.type='text';
  doiInput.placeholder='DOI (z. B. 10.1016/...) oder arXiv-ID in .bib übernehmen';
  doiInput.style.flex='1';
  const doiAdd=action('DOI in .bib übernehmen',async()=>{
    const val=doiInput.value.trim();
    if(!val){say('Bitte eine DOI oder arXiv-ID eingeben.');return;}
    doiAdd.disabled=true;
    say('Suche Metadaten über Crossref/arXiv …');
    try{
      const added=await request('/references/doi','import-doi',{doi:val});
      doiInput.value='';
      await open();
      say(added.duplicate?'Quelle bereits vorhanden: '+added.bibkey:'In references.bib ergänzt: '+added.bibkey+' ('+(added.title||'')+')');
    }catch(error){say(error.message);}
    finally{doiAdd.disabled=false;}
  });
  doiRow.append(doiInput,doiAdd);

  const bibDetails=document.createElement('details');
  bibDetails.style.margin='6px 0 10px';
  const bibSummary=document.createElement('summary');
  bibSummary.textContent='BibTeX einfügen (Google Scholar, IEEE, JabRef, Patente …)';
  bibSummary.style.cursor='pointer';
  const bibBox=document.createElement('textarea');
  bibBox.id='reference-bibtex-input';
  bibBox.rows=4;
  bibBox.placeholder='@article{mustermann2025,\n  author = {Mustermann, Max},\n  title = {...},\n  year = {2025}\n}';
  bibBox.style.cssText='width:100%;margin:6px 0;font:12px/1.4 Consolas,monospace';
  const bibImportBtn=action('BibTeX in .bib übernehmen',async()=>{
    const raw=bibBox.value.trim();
    if(!raw){say('Bitte einen oder mehrere BibTeX-Einträge einfügen.');return;}
    bibImportBtn.disabled=true;
    say('BibTeX wird geprüft und ergänzt …');
    try{
      const done=await request('/references/bibtex','import-bibtex',{bibtex:raw});
      bibBox.value='';
      await open();
      if(done.imported)say(done.imported+' Eintrag/Einträge in references.bib ergänzt: '+done.keys.join(', '));
      else say('Eintrag war bereits vorhanden ('+done.duplicates+' Duplikat).');
    }catch(error){say(error.message);}
    finally{bibImportBtn.disabled=false;}
  });
  bibDetails.append(bibSummary,bibBox,bibImportBtn);
  list.before(doiRow,bibDetails);
  document.getElementById('open-references').onclick=()=>open();
  importButton.onclick=async()=>{
    if(importing)return;
    importing=true;importButton.disabled=true;
    say('Zotero gleicht die Quellen ab. Bitte bestätige den Schreibdialog in Zotero, sobald er erscheint.');
    try{
      const result=await request('/references/import','import-vienna-references',{});
      if(dialog.open){
        await open();
        say(result.count+' Quellen sind in Zotero unter PhD → Vienna MES verlinkt.');
      }
    }catch(error){if(dialog.open)say(error.message);}
    finally{importing=false;importButton.disabled=false;}
  };
  byId('close').onclick=()=>dialog.close();
  byId('back').onclick=showList;
  byId('prev').onclick=()=>{if(pageNumber>1){pageNumber--;renderPage();}};
  byId('next').onclick=()=>{if(pageNumber<documentPdf?.numPages){pageNumber++;renderPage();}};
  dialog.addEventListener('close',()=>{stopPdf();byId('back').hidden=false;});
  return {open,pdfCitations,openDocument};
}
