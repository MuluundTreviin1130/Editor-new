import {getDocument,GlobalWorkerOptions} from '/assets/legacy/build/pdf.min.mjs';
import {download} from './graphics.mjs';
import {workDialog} from './planning.mjs';
GlobalWorkerOptions.workerSrc='/assets/legacy/build/pdf.worker.min.mjs';
const roleNames={title:'Titel',heading:'Überschrift',subheading:'Unterüberschrift',body:'Fließtext',caption:'Beschriftung',citation:'Zitat'};
async function response(path,body){
  const res=await fetch(path,{method:'POST',headers:{'Content-Type':'application/json','X-Editor-Action':'layout-preview'},body:JSON.stringify(body)});
  if(!res.ok)throw Error((await res.json().catch(()=>({}))).message||'Layout konnte nicht geöffnet werden.');
  return new Uint8Array(await res.arrayBuffer());
}
async function compare(before,after,host,el){
  const ds=await Promise.all([before,after].map(data=>getDocument({data,isEvalSupported:false,standardFontDataUrl:'/assets/standard_fonts/',cMapUrl:'/assets/cmaps/',cMapPacked:true}).promise));
  host.replaceChildren();
  try{
    for(let i=1;i<=Math.max(...ds.map(d=>d.numPages));i++){
      const canvases=await Promise.all(ds.map(async doc=>{
        if(i>doc.numPages)return null;
        const p=await doc.getPage(i),v=p.getViewport({scale:.7}),c=document.createElement('canvas');
        c.width=Math.ceil(v.width);c.height=Math.ceil(v.height);await p.render({canvas:c,viewport:v}).promise;return c;
      }));
      const [a,b]=canvases;
      let difference=(!a||!b)?'unterschiedliche Seitenzahl':(a.width!==b.width||a.height!==b.height)?'abweichendes Seitenformat':'';
      if(!difference){
        const x=a.getContext('2d').getImageData(0,0,a.width,a.height).data,y=b.getContext('2d').getImageData(0,0,b.width,b.height).data;
        for(let k=0;k<x.length;k+=4)if(Math.abs(x[k]-y[k])+Math.abs(x[k+1]-y[k+1])+Math.abs(x[k+2]-y[k+2])>54){
          const px=k/4%a.width,py=Math.floor(k/4/a.width);
          difference='erste Abweichung bei '+Math.round(px/a.width*100)+' % von links, '+Math.round(py/a.height*100)+' % von oben';
          for(const c of canvases){const ctx=c.getContext('2d');ctx.strokeStyle='#c15116';ctx.lineWidth=2;ctx.strokeRect(Math.max(0,px-4),Math.max(0,py-4),22,20);}
          break;
        }
      }
      if(difference||i===ds[0].numPages){host.append(el('p',{text:difference?'Seite '+i+' · '+difference:'Bei dieser Vorschauauflösung sehen alle Seiten gleich aus.'}),
        el('div',{class:'layout-diff'},...canvases.map((c,j)=>el('figure',{},el('figcaption',{text:j?'Mit Manuskript':'Vorlage'}),c||el('span',{text:'Keine Seite'})))));break;}
    }
  }finally{await Promise.all(ds.map(d=>d.destroy()));}
}
export async function showDocumentLayout({el,button,editor,post},meta,active={}){
  const {body,status,action}=workDialog(el,button,meta.name),grid=el('div',{class:'work-grid'}),preview=el('div');
  const field=(name,element)=>el('label',{class:'work-field'},name,element);
  const scope=new URLSearchParams(location.search).get('doc')||'';
  const endpoint=path=>path+(scope?'?doc='+encodeURIComponent(scope):'');
  body.append(grid);
  if(meta.format==='word'){
    body.prepend(el('p',{text:meta.sections+' Abschnitte · '+meta.headers+' Kopfzeilen · '+meta.footers+' Fußzeilen'}));
    const mapping={};
    for(const [role,name] of Object.entries(roleNames)){
      const style=el('select',{'aria-label':name},new Option('Standard der Vorlage',''),...meta.styles.filter(s=>s.type===(role==='citation'?'character':'paragraph')).map(s=>new Option(s.name,s.id)));
      const defaults={title:'Title',heading:'Heading1',subheading:'Heading2',body:'Normal',caption:'Caption',citation:'Citation'};
      style.value=active.id===meta.id?(active.mapping?.[role]||''):(meta.styles.find(s=>s.id===defaults[role])?.id||'');
      mapping[role]=style;grid.append(field(name,style));
    }
    const selected=()=>Object.fromEntries(Object.entries(mapping).map(([k,s])=>[k,s.value]));
    const req=extra=>response(endpoint('/project/layout/word-preview'),{id:meta.id,text:editor.value,mapping:selected(),...extra});
    body.append(el('div',{class:'tools'},action('Vorschau vergleichen',async()=>{
      await compare(...await Promise.all([req({original:true}),req({})]),preview,el);
    }),action('Word-Datei herunterladen',async()=>download(new Blob([await req({download:true})]),'manuskript.docx')),
      action('Für Word-Export verwenden',async()=>{await post(endpoint('/project/layout/select-word'),{id:meta.id,mapping:selected()});status.textContent='Als Word-Layout für dieses Projekt gespeichert.';},{class:'primary'}),
      action('Word-Standardlayout verwenden',async()=>{await post(endpoint('/project/layout/select-word'),{id:''});status.textContent='Word-Standardlayout ausgewählt.';})));
  }else{
    const fields=await post(endpoint('/project/layout/fields'),{text:editor.value}),inputs={},overlays=[];
    body.prepend(el('p',{text:meta.pages.length+' Seiten · '+(meta.fields.length?meta.fields.length+' Formularfelder':'Statisches PDF · Positionen in Punkt ab linker oberer Ecke')}));
    const inputFor=(name,inp)=>{const source=el('select',{'aria-label':'Manuskriptfeld für '+name},new Option('Eigener Text',''),...Object.entries({title:'Titel',author:'Autorenschaft',abstract:'Abstract',body:'Manuskripttext'}).map(([k,n])=>new Option(n,k)));
      source.onchange=()=>{if(source.value)inp.value=fields[source.value]||'';};return el('div',{},source,inp);};
    for(const f of meta.fields){
      if(f.type==='readonly'){grid.append(el('p',{text:f.name+' · schreibgeschützt'}));continue;}
      const inp=f.type==='check'?el('select',{},new Option('Unverändert',''),new Option('Markiert','true'),new Option('Leer','false')):f.type==='choice'?el('select',{},new Option('Unverändert',''),...f.options.map(x=>new Option(x))):el('textarea',{rows:2});
      inputs[f.name]=inp;grid.append(field(f.name,f.type==='text'?inputFor(f.name,inp):inp));
    }
    const overlayBox=el('div');
    if(!meta.fields.length)body.append(overlayBox,button('Textfeld auf Seite platzieren',()=>{
      const page=el('input',{type:'number',value:1,min:1,max:meta.pages.length}),x=el('input',{type:'number',value:45}),y=el('input',{type:'number',value:55}),size=el('input',{type:'number',value:11}),text=el('textarea',{rows:2});
      const obj={page,x,y,size,text};overlays.push(obj);const element=el('div',{class:'work-grid'},field('Seite',page),field('X',x),field('Y',y),field('Schriftgröße',size),field('Inhalt',inputFor('Textfeld',text)),button('Entfernen',()=>{overlays.splice(overlays.indexOf(obj),1);element.remove();}));overlayBox.append(element);
    }));
    const generate=()=>response(endpoint('/project/layout/pdf'),{id:meta.id,values:Object.fromEntries(Object.entries(inputs).filter(([,v])=>v.value!=='').map(([k,v])=>[k,v.value])),overlays:overlays.map(o=>Object.fromEntries(Object.entries(o).map(([k,i])=>[k,i.value])))});
    const url='/project/layout/original?'+new URLSearchParams({doc:scope,id:meta.id});
    body.append(el('div',{class:'tools'},el('a',{href:url,target:'_blank',rel:'noopener',text:'Original öffnen'}),action('Vorschau vergleichen',async()=>{
      const a=await fetch(url);if(!a.ok)throw Error('Vorlage nicht verfügbar.');await compare(new Uint8Array(await a.arrayBuffer()),await generate(),preview,el);
    }),action('PDF herunterladen',async()=>download(new Blob([await generate()],{type:'application/pdf'}),'manuskript-layout.pdf'),{class:'primary'})));
  }
  body.append(preview);
}
export async function savedLayouts(ctx){
  const {el,button}=ctx,{body,status}=workDialog(el,button,'Gespeicherte Word- und PDF-Vorlagen');
  try{const r=await fetch('/project/layout/list'+location.search),data=await r.json();if(!r.ok)throw Error(data.message);
    for(const item of data.rows)body.append(button(item.name+(data.active.id===item.id?' · aktiv':''),()=>showDocumentLayout(ctx,item,data.active)));
    if(!data.rows.length)body.textContent='In diesem Projekt ist noch keine Word- oder PDF-Vorlage importiert.';
  }catch(e){status.textContent=e.message;}
}
