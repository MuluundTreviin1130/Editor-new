import { getDocument, GlobalWorkerOptions, TextLayer } from '/assets/build/pdf.min.mjs';

// The device copy is separate from project annotations and never uploaded with a note.
async function devicePdf(key, file) {
  const db = await new Promise((resolve,reject) => {
    const req = indexedDB.open('manuscript-reading-pdfs',1);
    req.onupgradeneeded = () => req.result.createObjectStore('pdfs');
    req.onsuccess = () => resolve(req.result); req.onerror = () => reject(req.error);
  });
  try {
    return await new Promise((resolve,reject) => {
      const tx = db.transaction('pdfs',file?'readwrite':'readonly');
      const store = tx.objectStore('pdfs');
      const req = file ? store.put(file,key) : store.get(key);
      tx.oncomplete = () => resolve(req.result); tx.onabort = tx.onerror = () => reject(tx.error);
    });
  } finally { db.close(); }
}

export function createReadingList({ el, button, projectId, openSearch, onCite, onAsk, onInsertText, getAnchor, hint }) {
  GlobalWorkerOptions.workerSrc = '/assets/build/pdf.worker.min.mjs';
  const storageKey = 'manuscript-reading-list:' + (projectId || 'default');
  const read = () => {
    try { return JSON.parse(localStorage.getItem(storageKey) || '[]'); }
    catch { return []; }
  };
  const write = items => localStorage.setItem(storageKey, JSON.stringify(items));
  const webUrl = value => {
    try { const url = new URL(value); return ['https:', 'http:'].includes(url.protocol) ? url.href : ''; }
    catch { return ''; }
  };
  const scoped = value => {
    const url = new URL(value, location.href);
    if (projectId) url.searchParams.set('doc', projectId);
    return url.href;
  };

  function add(source) {
    const title = String(source.title || '').trim();
    if (!title) throw new Error('Die Quelle hat keinen Titel.');
    const doi = String(source.doi || '').replace(/^https?:\/\/(?:dx\.)?doi\.org\//i, '').trim();
    const id = (doi || source.bibkey || source.url || [title, source.year, source.authors].join('|')).toLowerCase();
    const items = read();
    const index = items.findIndex(item => item.id === id ||
      (doi && item.doi?.toLowerCase() === doi.toLowerCase()) ||
      (source.workId && source.workId === item.workId) || (source.bibkey && item.bibkey === source.bibkey) ||
      (!(item.doi && doi) && item.title.normalize('NFKC').toLowerCase() === title.normalize('NFKC').toLowerCase() && String(item.year) === String(source.year || '')));
    const previous = items[index] || {};
    const item = {
      ...previous, id:previous.id || id, title, doi:doi || previous.doi || '',
      ...Object.fromEntries(['keywords','countries','workId','references','authorNames','database','databases','abstract'].filter(k=>source[k]).map(k=>[k,source[k]])),
      authors: String(source.authors || previous.authors || ''),
      year: String(source.year || previous.year || ''),
      journal: String(source.journal || previous.journal || ''),
      url: webUrl(source.url) || previous.url || '',
      pdfUrl: webUrl(source.pdfUrl) || previous.pdfUrl || '',
      bibkey: String(source.bibkey || previous.bibkey || ''),
      localPdf: Boolean(source.localPdf || previous.localPdf),
      status: previous.status || 'Vorgemerkt', notes: previous.notes || '', tags: previous.tags || '',
      page: previous.page || 1, annotations: previous.annotations || [],
    };
    if (index >= 0) items[index] = item;
    else items.unshift(item);
    write(items);
    hint(index >= 0 ? 'Quelle in der Leseliste aktualisiert.' : 'Quelle in der Leseliste gespeichert.');
    if(index >= 0) open(item.id);
    return item;
  }

  function open(preferredId = '', preferredPage = 0) {
    if (document.getElementById('reading-list-dialog')) return;
    const anchor = getAnchor();
    const dialog = el('dialog', { id: 'reading-list-dialog', 'aria-labelledby': 'reading-list-title' });
    const resume = el('p', { class: 'muted', role: 'status' });
    const list = el('div', { class: 'reading-list-items' });
    const main = el('section', { class: 'reading-list-reader' });
    const filter = el('input', { type: 'search', 'aria-label': 'Leseliste filtern', placeholder: 'Titel oder Schlagwort' });
    let selected = read().find(item => item.id === preferredId) || read()[0];
    if(selected && preferredPage>0) selected={...selected,page:preferredPage};
    let loadTask;
    let renderTask;
    let generation = 0;
    let pendingMark;

    const stopPdf = () => {
      generation++;
      renderTask?.cancel();
      renderTask = null;
      loadTask?.destroy().catch(() => {});
      loadTask = null;
      pendingMark = null;
    };
    const update = changes => {
      const current = read();
      const index = current.findIndex(item => item.id === selected.id);
      if (index < 0) return;
      selected = { ...current[index], ...changes };
      current[index] = selected;
      try { write(current); }
      catch (error) { resume.textContent = 'Speichern fehlgeschlagen: ' + error.message; }
    };

    function paintList() {
      const search = filter.value.trim().toLowerCase();
      const matches = read().filter(item => [item.title, item.authors, item.tags].join(' ').toLowerCase().includes(search));
      list.replaceChildren(...matches.map(item => button(item.title, () => {
        selected = item;
        paintList();
        paintReader();
      }, { 'aria-pressed': String(selected?.id === item.id), title: item.status })));
      if (!matches.length) list.append(el('p', { class: 'muted', text: search ? 'Keine passenden Quellen.' : 'Speichere eine Quelle aus der Literatursuche oder aus „Zitierte Quellen“.' }));
    }

    function paintReader() {
      stopPdf();
      resume.textContent = '';
      main.replaceChildren();
      if (!selected) return;
      const item = selected;
      const stage = el('div', { class: 'reading-pdf-viewport', tabindex: '0', 'aria-label': 'PDF-Leseansicht' });
      const marks = el('div', { class: 'reading-mark-list' });
      const locationText = el('span', { class: 'muted', 'aria-live': 'polite' });
      const state = el('select', { 'aria-label': 'Lesestatus' }, ...['Vorgemerkt', 'In Arbeit', 'Gelesen'].map(value => new Option(value)));
      state.value = item.status;
      state.onchange = () => { update({ status: state.value }); paintList(); };
      const priority=el('select',{'aria-label':'Priorität'},...['Normal','Hoch','Niedrig'].map(v=>new Option(v)));
      priority.value=item.priority || 'Normal';priority.onchange=()=>update({priority:priority.value});
      const upload=el('input',{type:'file',accept:'application/pdf,.pdf','aria-label':'Eigenes PDF anhängen'});
      upload.onchange=async()=>{const file=upload.files[0];if(!file)return;
        try{if(new TextDecoder().decode(await file.slice(0,5).arrayBuffer())!=='%PDF-')throw Error('Bitte eine PDF-Datei auswählen.');
          await devicePdf(storageKey+'|'+item.id,file);if(selected?.id!==item.id)return;update({devicePdf:true,page:1});paintReader();
        }catch(e){resume.textContent=e.message;}};
      const notes = el('textarea', { rows: '3', 'aria-label': 'Lesenotizen', placeholder: 'Notizen zu dieser Quelle' });
      notes.value = item.notes;
      notes.onchange = () => update({ notes: notes.value });
      const tags = el('input', { 'aria-label': 'Schlagwörter', placeholder: 'Schlagwörter, durch Kommas getrennt', value: item.tags });
      tags.onchange = () => { update({ tags: tags.value }); paintList(); };
      let pageNumber = item.page;
      let pageCount = 0;
      const prev = button('Vorherige', () => void paintPage(pageNumber - 1), { disabled: true });
      const next = button('Nächste', () => void paintPage(pageNumber + 1), { disabled: true });
      const zoom=el('select',{'aria-label':'PDF-Zoom'},...[[1,'Seitenbreite'],[1.25,'125 %'],[1.5,'150 %'],[2,'200 %']].map(([v,n])=>new Option(n,v)));
      zoom.value=String(item.zoom || 1);zoom.onchange=()=>{update({zoom:Number(zoom.value)});void paintPage(pageNumber);};
      const contents=el('select',{'aria-label':'PDF-Inhaltsverzeichnis'},new Option('Inhaltsverzeichnis',''));
      contents.onchange=()=>{if(contents.value)void paintPage(Number(contents.value));};
      const find=el('input',{type:'search',placeholder:'Text im PDF','aria-label':'Text im PDF suchen'});
      const searchBtn=button('Weitersuchen',async()=>{
        const doc=pdf,term=find.value.trim().toLocaleLowerCase();if(!doc||!term)return;
        searchBtn.disabled=true;
        try{for(let i=1;i<=pageCount;i++){const n=(pageNumber-1+i)%pageCount+1;
          const page=await doc.getPage(n);const content=await page.getTextContent();
          if(!dialog.open || selected?.id!==item.id)return;
          if(content.items.map(t=>t.str).join(' ').toLocaleLowerCase().includes(term)){
            await paintPage(n);resume.textContent='Treffer auf Seite '+n+'.';return;}}
          resume.textContent='Kein Treffer im durchsuchbaren Text.';
        }catch(e){resume.textContent=e.message;}finally{searchBtn.disabled=false;}
      });
      const markBtn = button('Markierung speichern', () => {
        if (!pendingMark) return;
        update({ annotations: [...selected.annotations, { ...pendingMark, id: crypto.randomUUID(), note: '' }] });
        pendingMark = null;
        markBtn.disabled = true;
        window.getSelection()?.removeAllRanges();
        paintAnnotations();
        paintHighlights();
      }, { disabled: true });
      let highlights;
      function paintHighlights() {
        if (!highlights) return;
        highlights.replaceChildren(...selected.annotations.filter(mark => mark.page === pageNumber)
          .flatMap(mark => mark.rects.map(rect => el('span', { style: `left:${rect.x * 100}%;top:${rect.y * 100}%;width:${rect.w * 100}%;height:${rect.h * 100}%` }))));
      }
      function paintAnnotations() {
        marks.replaceChildren(...selected.annotations.map(mark => {
          const note = el('textarea', { rows: '2', 'aria-label': `Notiz zur Markierung auf Seite ${mark.page}`, placeholder: 'Notiz zur Markierung' });
          note.value = mark.note;
          const tagInput=el('input',{'aria-label':'Schlagwörter zur Markierung',value:mark.tags||'',placeholder:'Schlagwörter',maxLength:500});
          note.maxLength=5000;
          note.onchange=tagInput.onchange=async()=>{
            const change={...mark,note:note.value,tags:tagInput.value};
            try{if(mark.shared)await window.manuscriptShell.firebaseSync.readingMarks('publish',item.id,change);
              if(selected?.id===item.id)update({annotations:selected.annotations.map(old=>old.id===mark.id?change:old)});
              Object.assign(mark,change);
            }catch(e){resume.textContent=e.message;}
          };
          const visibility=el('select',{'aria-label':'Sichtbarkeit der Markierung'},new Option('Privat','private'),new Option('Im Projekt sichtbar','project'));
          visibility.value=mark.shared?'project':'private';
          visibility.onchange=async()=>{visibility.disabled=true;const share=visibility.value==='project';
            try{const team=window.manuscriptShell?.firebaseSync;if(!team?.readingMarks)throw Error('Für die Freigabe im Projekt anmelden.');
              await team.readingMarks(share?'publish':'remove',item.id,{...mark,note:note.value,tags:tagInput.value});
              if(selected?.id===item.id)update({annotations:selected.annotations.map(m=>m.id===mark.id?{...m,shared:share}:m)});
            }catch(e){visibility.value=mark.shared?'project':'private';resume.textContent=e.message;}
            finally{visibility.disabled=false;paintAnnotations();}};
          return el('article', { class: 'reading-mark-card' },
            button(`Seite ${mark.page}`, () => void paintPage(mark.page)),
            el('blockquote', { text: mark.quote }), note, tagInput,visibility,
            el('div', { class: 'tools' },
              button('KI dazu fragen', () => { dialog.close(); onAsk(selected, mark); }),
              button('Zitieren', () => void cite(mark.page)),
              button('Entfernen', async () => {
                if(mark.shared){try{await window.manuscriptShell.firebaseSync.readingMarks('remove',item.id,mark);}catch(e){resume.textContent=e.message;return;}}
                update({ annotations: selected.annotations.filter(old => old.id !== mark.id) });
                paintAnnotations();
                paintHighlights();
              })));
        }));
      }
      const cite = async page => {
        try {
          await onCite(selected, page, anchor);
          dialog.close();
        } catch (error) { resume.textContent = error.message; }
      };
      main.append(
        el('div', { class: 'reading-list-title' }, el('h3', { text: item.title }),
          el('p', { class: 'muted', text: [item.authors, item.year, item.journal].filter(Boolean).join(' · ') })),
        el('div', { class: 'tools' }, state, priority,
          button('Zitieren', () => void cite()),
          button('Mit KI besprechen', () => { dialog.close(); onAsk(selected); }),
          item.url ? el('a', { href: item.url, target: '_blank', rel: 'noopener noreferrer', text: 'Quelle öffnen' }) : null),
        el('div', { class: 'reading-page-controls' }, prev, locationText, next, markBtn),
        stage,
        el('details',{},el('summary',{text:'PDF-Werkzeuge'}),el('div',{class:'tools'},contents,zoom,find,searchBtn),el('label',{},'PDF auf diesem Gerät speichern',upload)),
        el('details', { class: 'reading-list-notes', open: true }, el('summary', { text: 'Notizen und Markierungen · auf diesem Gerät' }), tags, notes, marks));
      paintAnnotations();
      {
        const relWrap=el('div',{class:'reading-related-wrap'});
        const relTabs=el('div',{class:'tools'});
        const relList=el('div',{class:'reading-related-list'});
        const relCompareBox=el('div',{class:'reading-relation-explain'});
        let relGroups=[];
        let activeRelKey='all';

        const showRelationExplanation=async(otherSource)=>{
          relCompareBox.replaceChildren(el('p',{class:'muted',text:'Quellenbeziehung wird ausgewertet …'}));
          try{
            const resp=await fetch('/literature/explain-relation',{
              method:'POST',headers:{'Content-Type':'application/json'},
              body:JSON.stringify({sourceA:selected,sourceB:otherSource})
            });
            const info=await resp.json();
            if(!resp.ok)throw Error(info.message||'Beziehung konnte nicht ausgewertet werden.');
            const card=el('article',{class:'reading-mark-card'},
              el('strong',{text:info.relationLabel}),
              el('p',{class:'muted',text:`${selected.title} ↔ ${otherSource.title}`}),
              el('p',{text:info.summary}),
              el('p',{class:'muted',text:info.chronologicalNote}),
              info.sharedConcepts?.length?el('p',{class:'muted',text:'Gemeinsame Begriffe: '+info.sharedConcepts.join(' · ')}):null,
              (info.uniqueToA?.length||info.uniqueToB?.length)?el('p',{class:'muted',text:`Fokus Quelle A: ${(info.uniqueToA||[]).slice(0,4).join(', ')||'–'} · Fokus Quelle B: ${(info.uniqueToB||[]).slice(0,4).join(', ')||'–'}`}):null,
              el('blockquote',{text:info.writingSuggestion}),
              el('div',{class:'tools'},
                onInsertText?button('Übergangssatz ins Manuskript',async()=>{
                  try{await onInsertText(' '+info.writingSuggestion,anchor);dialog.close();}catch(err){resume.textContent=err.message;}
                },{class:'primary'}):null,
                button('Im Chat vertiefen',()=>{
                  dialog.close();
                  onAsk(selected,{page:selected.page||1,quote:`Beziehung zu „${otherSource.title}“: ${info.summary}`});
                }))
            );
            relCompareBox.replaceChildren(card);
          }catch(err){relCompareBox.replaceChildren(el('p',{class:'muted',text:err.message}));}
        };

        const renderRelGroups=()=>{
          relTabs.replaceChildren();
          relList.replaceChildren();
          if(!relGroups.length)return;
          const totalCount=relGroups.reduce((s,g)=>s+(g.works?.length||0),0);
          const tabDefs=[{key:'all',label:`Alle (${totalCount})`},...relGroups.map(g=>({key:g.key||g.relationship,label:`${g.relationship} (${g.works?.length||0})`}))];
          for(const t of tabDefs){
            relTabs.append(button(t.label,()=>{activeRelKey=t.key;renderRelGroups();},{'aria-pressed':String(activeRelKey===t.key)}));
          }
          const visible=activeRelKey==='all'?relGroups:relGroups.filter(g=>(g.key||g.relationship)===activeRelKey);
          for(const g of visible){
            const sec=el('section',{},el('h4',{text:`${g.relationship}${g.source?' · '+g.source:''}`}));
            if(g.error)sec.append(el('p',{class:'muted',text:g.error}));
            if(!g.works?.length){
              if(!g.error)sec.append(el('p',{class:'muted',text:'Keine Beziehungen gemeldet.'}));
            }else{
              for(const w of g.works){
                const meta=[w.authors,w.year,w.journal,w.cited_by_count?`${w.cited_by_count} Zit.`:''].filter(Boolean).join(' · ');
                sec.append(el('article',{class:'reading-mark-card'},
                  w.url?el('a',{href:w.url,target:'_blank',rel:'noopener noreferrer',text:w.title}):el('strong',{text:w.title}),
                  meta?el('p',{class:'muted',text:meta}):null,
                  el('div',{class:'tools'},
                    button('Zur Leseliste',()=>{add(w);paintList();}),
                    button('Zitieren',async()=>{try{await onCite(w,0,anchor);dialog.close();}catch(err){resume.textContent=err.message;}}),
                    button('Beziehung erklären',()=>void showRelationExplanation(w)))));
              }
            }
            relList.append(sec);
          }
        };

        const loadRelated=button('Ähnliche Arbeiten erkunden',async()=>{
          loadRelated.disabled=true;
          relList.replaceChildren(el('p',{class:'muted',text:'Zitationsnetzwerk und verwandte Arbeiten werden geladen …'}));
          try{
            const params=new URLSearchParams();
            if(item.doi)params.set('doi',item.doi);
            if(item.title)params.set('title',item.title);
            const r=await fetch('/literature/related?'+params);
            const data=await r.json();
            if(!r.ok)throw Error(data.message);
            relGroups=Array.isArray(data)?data:[];
            activeRelKey='all';
            renderRelGroups();
          }catch(e){relList.replaceChildren(el('p',{class:'muted',text:e.message}));}
          finally{loadRelated.disabled=false;}
        });

        // Direct comparison with any other source already in the reading list
        const others=read().filter(x=>x.id!==item.id);
        const compareRow=el('div',{class:'tools'});
        if(others.length){
          const peerSelect=el('select',{'aria-label':'Mit anderer Quelle aus der Leseliste vergleichen'},
            new Option('Mit Quelle aus Leseliste vergleichen …',''),
            ...others.map(o=>new Option(`${o.title.slice(0,55)}${o.year?' ('+o.year+')':''}`,o.id)));
          compareRow.append(peerSelect,button('Beziehung erklären',()=>{
            const target=others.find(o=>o.id===peerSelect.value);
            if(!target){relCompareBox.replaceChildren(el('p',{class:'muted',text:'Bitte zuerst eine zweite Quelle auswählen.'}));return;}
            void showRelationExplanation(target);
          }));
        }

        relWrap.append(el('div',{class:'tools'},loadRelated),compareRow,relCompareBox,relTabs,relList);
        main.append(el('details',{},el('summary',{text:'Ähnliche Arbeiten & Quellenbeziehungen'}),relWrap));
      }
      const teamMarks=el('div');
      main.append(el('details',{},el('summary',{text:'Fundstellen im Projekt'}),button('Freigegebene Fundstellen laden',async()=>{
        try{const team=window.manuscriptShell?.firebaseSync;if(!team?.readingMarks)throw Error('Bitte im Projekt anmelden.');
          const shared=await team.readingMarks('list',item.id);
          teamMarks.replaceChildren(...shared.map(m=>el('article',{class:'reading-mark-card'},button('Seite '+m.page,()=>void paintPage(m.page)),el('blockquote',{text:m.quote}),el('p',{text:[m.note,m.tags].filter(Boolean).join(' · ')}))));
          if(!shared.length)teamMarks.textContent='Noch keine Fundstellen freigegeben.';
        }catch(e){teamMarks.textContent=e.message;}
      }),teamMarks));
      const pdfRequest = item.localPdf && item.bibkey
        ? '/references/pdf?' + new URLSearchParams({ cite: item.bibkey })
        : item.pdfUrl ? '/literature/pdf-proxy?' + new URLSearchParams({ url: item.pdfUrl }) : '';
      let pdf;
      async function paintPage(number) {
        if (!pdf || number < 1 || number > pageCount) return;
        const id = ++generation;
        renderTask?.cancel();
        pendingMark = null;
        markBtn.disabled = true;
        pageNumber = number;
        prev.disabled = number <= 1;
        next.disabled = number >= pageCount;
        try {
          const pdfPage = await pdf.getPage(number);
          if (id !== generation) return;
          const original = pdfPage.getViewport({ scale: 1 });
          const scale = Number(zoom.value)*Math.min(1.7, Math.max(240, stage.clientWidth - 24) / original.width);
          const viewport = pdfPage.getViewport({ scale });
          const sheet = el('div', { class: 'reading-pdf-sheet', style: `width:${viewport.width}px;height:${viewport.height}px;--total-scale-factor:${scale}` });
          const canvas = el('canvas');
          canvas.width = Math.ceil(viewport.width);
          canvas.height = Math.ceil(viewport.height);
          highlights = el('div', { class: 'reading-pdf-marks', 'aria-hidden': 'true' });
          const layer = el('div', { class: 'textLayer' });
          sheet.append(canvas, highlights, layer);
          stage.replaceChildren(sheet);
          stage.scrollTop = 0;
          paintHighlights();
          const selectText = () => {
            const selection = window.getSelection();
            const quote = selection?.toString().trim().slice(0, 1000);
            if (!quote || !selection.rangeCount) return;
            const range = selection.getRangeAt(0);
            if (!layer.contains(range.commonAncestorContainer)) return;
            const bounds = sheet.getBoundingClientRect();
            const rects = [...range.getClientRects()].filter(rect => rect.width && rect.height).slice(0, 100)
              .map(rect => ({ x: (rect.left - bounds.left) / bounds.width, y: (rect.top - bounds.top) / bounds.height, w: rect.width / bounds.width, h: rect.height / bounds.height }));
            if (!rects.length) return;
            pendingMark = { page: number, quote, rects };
            markBtn.disabled = false;
          };
          layer.addEventListener('pointerup', selectText);
          layer.addEventListener('keyup', selectText);
          renderTask = pdfPage.render({ canvas, viewport });
          const textLayer = new TextLayer({ textContentSource: pdfPage.streamTextContent(), container: layer, viewport });
          await Promise.all([renderTask.promise, textLayer.render()]);
          if (id !== generation) return;
          locationText.textContent = `Seite ${number} von ${pageCount}`;
          update({ page: number });
        } catch {
          if (id === generation) resume.textContent = 'Die PDF-Seite konnte nicht angezeigt werden.';
        }
      }

      if (!pdfRequest && !item.devicePdf) {
        stage.append(el('p', { class: 'muted', text: 'Für diese Quelle ist noch kein PDF hinterlegt.' }));
        if (item.doi) stage.append(button('Open-Access-PDF suchen', async event => {
          const trigger = event.currentTarget;
          trigger.disabled = true;
          try {
            const response = await fetch('/literature/resolve-pdf?' + new URLSearchParams({ doi: item.doi }));
            const data = await response.json();
            if (!dialog.open || selected?.id !== item.id) return;
            if (!response.ok || !webUrl(data.pdfUrl)) throw new Error('Kein frei zugängliches PDF gefunden.');
            update({ pdfUrl: data.pdfUrl });
            paintReader();
          } catch (error) {
            if (trigger.isConnected) { resume.textContent = error.message; trigger.disabled = false; }
          }
        }));
        return;
      }
      const id = generation;
      resume.textContent = 'PDF wird geladen …';
      (async()=>{
        const local=item.devicePdf ? await devicePdf(storageKey+'|'+item.id) : null;
        if(id!==generation)return;
        if(item.devicePdf && !local)throw Error('Bitte die PDF-Datei erneut anhängen.');
        const input=local ? {data:new Uint8Array(await local.arrayBuffer())} : {url:scoped(pdfRequest)};
        if(id!==generation)return;
        loadTask=getDocument({...input,cMapUrl:'/assets/cmaps/',cMapPacked:true,standardFontDataUrl:'/assets/standard_fonts/',wasmUrl:'/assets/wasm/',isEvalSupported:false});
        const documentPdf=await loadTask.promise;if(id!==generation)return;
        pdf=documentPdf;pageCount=pdf.numPages;resume.textContent='';
        async function addOutline(items,depth=0){for(const node of items||[]){
          const dest=typeof node.dest==='string'?await pdf.getDestination(node.dest):node.dest;
          if(dest){const n=typeof dest[0]==='number'?dest[0]:await pdf.getPageIndex(dest[0]);contents.add(new Option('　'.repeat(depth)+node.title,n+1));}
          if(node.items?.length)await addOutline(node.items,depth+1);
        }}
        addOutline(await pdf.getOutline()).catch(()=>{});contents.disabled=pageCount===0;
        await paintPage(Math.min(pageNumber,pageCount));
      })().catch(error=>{if(id===generation)resume.textContent=error.message||'PDF konnte nicht geladen werden.';});
    }

    filter.oninput = paintList;
    dialog.append(el('header', { class: 'reading-list-header' },
      el('h2', { id: 'reading-list-title', text: 'Leseliste' }),
      el('div', { class: 'tools' },
        button('Literatur suchen', () => { dialog.close(); openSearch(); }),
        button('Zurück zum Manuskript', () => dialog.close(), { class: 'primary' }))),
      resume,
      el('div', { class: 'reading-list-layout' }, el('nav', { 'aria-label': 'Gespeicherte Quellen' }, filter, list), main));
    dialog.addEventListener('close', () => { stopPdf(); dialog.remove(); });
    document.body.append(dialog);
    dialog.showModal();
    paintList();
    paintReader();
  }

  function rememberCitation(id,bibkey){write(read().map(r=>r.id===id?{...r,bibkey}:r));}
  return { add, open, items: read, rememberCitation };
}
