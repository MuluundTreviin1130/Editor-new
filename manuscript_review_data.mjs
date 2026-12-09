import { projectStore, workDialog } from './planning.mjs';
import { svgNode, chart, csv, download, exportChart } from './graphics.mjs';
const choices={new:'Titel/Abstract offen',excludeTitle:'Nach Titel/Abstract ausgeschlossen',retrieve:'Volltext beschaffen',unavailable:'Volltext nicht beschafft',assess:'Volltext prüfen',excludeFull:'Nach Volltext ausgeschlossen',include:'Eingeschlossen'};
const fields={population:'Population / Untersuchungsgegenstand',method:'Methode',results:'Ergebnisse',limits:'Limitationen',evidence:'Belegtes Zitat',page:'Seite / Fundstelle',study:'Studien-ID für zusammengehörige Berichte'};
const norm=v=>String(v||'').normalize('NFKC').toLowerCase().trim();
function match(a,b){
  if(a.doi&&b.doi)return norm(a.doi)===norm(b.doi);
  if(a.workId&&a.workId===b.workId)return true;
  return norm(a.title)===norm(b.title)&&String(a.year||'')===String(b.year||'');
}
function newData(){return {records:[],searches:[],from:'',to:'',cluster:''};}
function counts(d){
  const count=(...st)=>d.records.filter(r=>st.includes(r.status)).length;
  return {
    'Identifizierte Datensätze':d.searches.reduce((n,q)=>n+q.total,0),'Dubletten entfernt':d.searches.reduce((n,q)=>n+q.duplicates,0),
    'Titel/Abstract offen':count('new'),'Titel/Abstract geprüft':d.records.length-count('new'),'Nach Titel/Abstract ausgeschlossen':count('excludeTitle'),
    'Zur Volltextbeschaffung':count('retrieve','unavailable','assess','excludeFull','include'),'Beschaffung offen':count('retrieve'),'Nicht beschafft':count('unavailable'),
    'Volltextprüfung offen':count('assess'),'Volltexte beurteilt':count('include','excludeFull'),'Nach Volltext ausgeschlossen':count('excludeFull'),
    'Eingeschlossene Berichte':count('include'),'Eingeschlossene Studien':new Set(d.records.filter(r=>r.status==='include').map(r=>norm(r.study)||r.id)).size};
}
const listOf=v=>Array.isArray(v)?[...new Set(v.map(x=>String(x).trim()).filter(Boolean))]:[];
function values(r,field){
  if(field==='authors')return listOf(r.authorNames?.length?r.authorNames:r.authors?.split(/,\s*|\s+and\s+/i));
  return listOf(Array.isArray(r[field])?r[field]:[r[field]||'']);
}
function freq(rows,field){
  const map=new Map();
  for(const r of rows)for(const v of values(r,field))map.set(v,[...(map.get(v)||[]),r]);
  return [...map.entries()].sort((a,b)=>b[1].length-a[1].length||a[0].localeCompare(b[0]));
}
function label(svg,x,y,txt,size=13){svg.append(svgNode('text',{x,y,'font-size':size,fill:'#203b36'},txt));}
function clickable(node,label,fn){node.setAttribute('tabindex','0');node.setAttribute('role','button');node.setAttribute('aria-label',label);node.onclick=fn;node.onkeydown=e=>{if(['Enter',' '].includes(e.key)){e.preventDefault();fn();}};}
export function installReviewData({el,button,projectId,readingList}){
  async function importHits(hits,query,providers=[]){
    const store=await projectStore(projectId,'screening'),data=store.value||newData();
    let duplicates=0;
    for(const hit of hits){
      if(!hit.title)continue;
      if(data.records.some(r=>match(r,hit))){duplicates++;continue;}
      const r={id:crypto.randomUUID(),title:hit.title,status:'new'};
      for(const field of ['doi','workId','year','authors','authorNames','journal','countries','keywords','references','database','databases','abstract','url','bibkey'])if(hit[field])r[field]=hit[field];
      const mark=hit.annotations?.[0];if(mark){r.evidence=mark.quote;r.page=String(mark.page);}
      data.records.push(r);
    }
    const total=hits.filter(h=>h.title).length;
    data.searches.push({query,providers,date:new Date().toISOString(),total,duplicates});
    await store.save(data);return (total-duplicates)+' neue Datensätze, '+duplicates+' Dubletten.';
  }
  async function openReview(){
    const {body,status,action}=workDialog(el,button,'Literaturreview und Bibliometrie');
    try{
      let store=await projectStore(projectId,'screening'),data=store.value||newData(),active='Studien',selected=null;
      const nav=el('div',{class:'work-tabs',role:'tablist'}),panel=el('div');
      const tabs=['Studien','Suchprotokoll','PRISMA','Bibliometrie'].map(name=>button(name,()=>{active=name;paint();},{role:'tab'}));
      nav.append(...tabs);body.append(nav,panel);
      async function save(){await store.save(data);status.textContent='Review-Daten gespeichert.';}
      function sourceLink(r){const url=r.doi?'https://doi.org/'+r.doi:r.url;return /^https?:\/\//i.test(url||'')?el('a',{href:url,target:'_blank',rel:'noopener noreferrer',text:'Publikation öffnen'}):null;}
      function citeList(node,rows){
        node.replaceChildren(...rows.map(r=>el('p',{},button(r.title,()=>{selected=r.id;active='Studien';paint();}),sourceLink(r))));
      }
      function studies(){
        const list=el('select',{'aria-label':'Studie auswählen'},...data.records.map(r=>new Option(r.title,r.id)));
        if(selected)list.value=selected;list.onchange=()=>{selected=list.value;paint();};
        panel.append(el('div',{class:'tools'},action('Leseliste importieren',async()=>{
          const n=await importHits(readingList.items(),'Leseliste');store=await projectStore(projectId,'screening');data=store.value;status.textContent=n;paint();
        }),action('Evidenztabelle als CSV',()=>download(csv([['Titel','DOI','Status','Ausschlussgrund',...Object.values(fields)],...data.records.map(r=>[r.title,r.doi,choices[r.status],r.reason,...Object.keys(fields).map(k=>r[k])])]),'evidenz.csv'))));
        if(!data.records.length){panel.append(el('p',{text:'Übernimm Treffer aus der Literatursuche oder importiere die Projektleseliste.'}));return;}
        const r=data.records.find(r=>r.id===list.value)||data.records[0];selected=r.id;
        const state=el('select',{'aria-label':'Screening-Entscheidung'},...Object.entries(choices).map(([v,n])=>new Option(n,v)));state.value=r.status;
        const reason=el('input',{'aria-label':'Ausschlussgrund',value:r.reason||''});
        const form=el('div',{class:'work-grid'}),inputs={};
        for(const [key,name] of Object.entries(fields)){
          const inp=el(['page','study'].includes(key)?'input':'textarea',{'aria-label':name});inp.value=r[key]||'';inputs[key]=inp;form.append(el('label',{class:'work-field'},name,inp));
        }
        panel.append(list,el('h3',{text:r.title}),el('p',{text:[r.authors,r.year,r.journal].filter(Boolean).join(' · ')}),sourceLink(r)||'',el('p',{text:r.abstract||''}),
          el('div',{class:'work-grid'},el('label',{class:'work-field'},'Screening-Entscheidung',state),el('label',{class:'work-field'},'Ausschlussgrund / fehlender Volltext',reason)),form,
          action('Entscheidung und Evidenz speichern',async()=>{
            if(['excludeTitle','excludeFull','unavailable'].includes(state.value)&&!reason.value.trim())throw Error('Bitte einen Ausschlussgrund bzw. Beschaffungsgrund eintragen.');
            const previous={...r};r.status=state.value;r.reason=reason.value.trim();
            for(const [k,v] of Object.entries(inputs))r[k]=v.value.trim();
            try{await save();}catch(e){Object.assign(r,previous);throw e;}
          },{class:'primary'}));
      }
      function protocol(){
        panel.append(el('p',{text:'Pro Eintrag werden die übernommenen Treffer gezählt. Mehrere Berichte derselben Studie lassen sich über die Studien-ID verbinden.'}));
        for(const q of data.searches)panel.append(el('p',{text:new Date(q.date).toLocaleString('de-AT')+' · '+q.query+' · '+q.total+' Datensätze · '+q.duplicates+' Dubletten'+(q.providers?.length?' · '+q.providers.join(', '):'')}));
      }
      function prisma(){
        const c=counts(data),entries=Object.entries(c),svg=chart(890,510,'PRISMA 2020 · Datenbanken und Register');
        label(svg,18,28,'PRISMA 2020 · Identifikation, Screening und Einschluss',20);
        const places=[[18,44],[454,44],[454,115],[18,115],[454,164],[18,196],[454,215],[454,270],[454,328],[18,315],[454,380],[18,407],[18,460]];
        const connect=(a,b)=>{const [x,y]=places[a],[xx,yy]=places[b];svg.append(svgNode('line',{x1:x+(x===xx?180:365),y1:y+(x===xx?36:18),x2:xx+(x===xx?180:0),y2:yy+(x===xx?0:18),stroke:'#5a8075','stroke-width':2}));};
        [[0,1],[0,2],[0,3],[3,4],[3,5],[5,6],[5,7],[5,8],[5,9],[9,10],[9,11],[11,12]].forEach(([a,b])=>connect(a,b));
        entries.forEach(([key,v],i)=>{const [x,y]=places[i];svg.append(svgNode('rect',{x,y,width:365,height:37,rx:5,fill:'#eef5f2',stroke:'#9baea7'}));label(svg,x+8,y+24,key+' · '+v);});
        panel.append(svg);
        const reasons=new Map();for(const r of data.records.filter(r=>['excludeFull','excludeTitle','unavailable'].includes(r.status))){const k=choices[r.status]+' · '+r.reason;reasons.set(k,1+(reasons.get(k)||0));}
        for(const [s,n] of reasons)panel.append(el('p',{text:s+' ('+n+')'}));
        panel.append(el('div',{class:'tools'},...['svg','pdf'].map(f=>action(f.toUpperCase(),()=>exportChart(svg,f,'prisma'))),action('CSV',()=>download(csv([['Stufe','Anzahl'],...entries,...reasons]),'prisma.csv'))));
      }
      async function metrics(){
        const pane=panel;const mode=el('select',{'aria-label':'Analyse'},...Object.entries({year:'Jahresverlauf',journal:'Zeitschriften',keywords:'Schlagwörter',countries:'Länder-Weltkarte',citations:'Zitationsnetz',authors:'Koautorenschaft',coKeywords:'Keyword-Ko-Okkurrenz'}).map(([k,v])=>new Option(v,k)));
        mode.value=data.mode||'year';
        const from=el('input',{type:'number',placeholder:'Von',value:data.from||'','aria-label':'Von Jahr'}),to=el('input',{type:'number',placeholder:'Bis',value:data.to||'','aria-label':'Bis Jahr'});
        const cluster=el('select',{'aria-label':'Themenfilter'},new Option('Alle Themen',''),...freq(data.records,'keywords').map(([k])=>new Option(k)));cluster.value=data.cluster||'';
        const component=el('select',{'aria-label':'Netzwerkgruppe'},new Option('Alle Netzwerkgruppen',''));let wantedComponent=data.component||'';
        const graph=el('div'),detail=el('div'),downloads=el('div',{class:'tools'}),meta=el('p',{class:'muted'});let seq=0;
        pane.append(el('div',{class:'tools'},mode,from,to,cluster,component,action('Auswahl speichern',async()=>{Object.assign(data,{mode:mode.value,from:from.value,to:to.value,cluster:cluster.value,component:component.value});await save();})),graph,meta,downloads,detail);
        async function render(){
          const ticket=++seq;const field=mode.value;component.hidden=!['citations','authors','coKeywords'].includes(field);
          const rows=data.records.filter(r=>(!from.value||Number(r.year)>=Number(from.value))&&(!to.value||r.year&&Number(r.year)<=Number(to.value))&&(!cluster.value||values(r,'keywords').includes(cluster.value)));
          const name=mode.selectedOptions[0].text,svg=chart(800,490,name);label(svg,16,25,name,20);
          const missing=rows.filter(r=>!values(r,({citations:'workId',coKeywords:'keywords'})[field]||field).length).length;
          const provenance=[...new Set(rows.flatMap(r=>r.databases||[r.database||'Leseliste']))].join(', ');
          const caption=rows.length+' Berichte · Zeitraum '+(from.value||'offen')+'–'+(to.value||'offen')+' · Metadaten fehlen bei '+missing;
          label(svg,14,458,caption,12);label(svg,14,479,'Quelle: '+(provenance||'—')+' · je Bericht, Mehrfachzuordnung möglich',11);
          meta.textContent=caption+' · Quelle: '+(provenance||'—');detail.replaceChildren();
          const show=items=>citeList(detail,items);let table=[];
          if(field==='countries'){
            const result=await fetch('/graphics/world');if(!result.ok)throw Error('Kartendaten nicht verfügbar.');const map=await result.json();if(ticket!==seq)return;
            const totals=new Map(freq(rows,'countries'));const max=Math.max(1,...[...totals.values()].map(v=>v.length));
            for(const c of map){const items=totals.get(c.code)||[];const path=svgNode('path',{d:c.path,fill:items.length?'hsl(165 36% '+(76-44*items.length/max)+'%)':'#e6e9e9',stroke:'#fff','stroke-width':.45});path.append(svgNode('title',{},c.name+' · '+items.length));if(items.length)clickable(path,c.name,()=>show(items));svg.append(path);}
            table=[['Land','Berichte'],...[...totals].map(([country,rs])=>[country,rs.length])];
          }else if(['citations','authors','coKeywords'].includes(field)){
            const byNode=new Map(),edges=new Map();
            function addNode(id,r){if(!byNode.has(id))byNode.set(id,new Set());byNode.get(id).add(r);}
            function edge(a,b,r){const pair=field==='citations'?[a,b]:[a,b].sort();const k=JSON.stringify(pair);if(!edges.has(k))edges.set(k,{pair,rows:new Set()});edges.get(k).rows.add(r);}
            for(const r of rows){
              if(field==='citations'){if(!r.workId)continue;addNode(r.workId,r);for(const ref of r.references||[]){const other=rows.find(x=>x.workId===ref);if(other){addNode(ref,other);edge(r.workId,ref,r);}}}
              else {const ns=values(r,field==='authors'?'authors':'keywords');ns.forEach(n=>addNode(n,r));for(let i=0;i<ns.length;i++)for(let j=i+1;j<ns.length;j++)edge(ns[i],ns[j],r);}
            }
            const parents=new Map([...byNode.keys()].map(n=>[n,n]));
            function root(n){let r=n;while(parents.get(r)!==r)r=parents.get(r);while(n!==r){const next=parents.get(n);parents.set(n,r);n=next;}return r;}
            for(const e of edges.values()){const [a,b]=e.pair,ra=root(a),rb=root(b);if(ra!==rb)parents.set(rb,ra);}
            const parts=new Map();for(const n of byNode.keys()){const r=root(n);if(!parts.has(r))parts.set(r,[]);parts.get(r).push(n);}
            const groups=[...parts.values()].map(ns=>ns.sort()).sort((a,b)=>b.length-a.length||a[0].localeCompare(b[0]));
            component.replaceChildren(new Option('Alle Netzwerkgruppen',''),...groups.map(ns=>new Option(ns[0]+' · '+ns.length+' Knoten',ns[0])));component.value=groups.find(ns=>ns[0]===wantedComponent)?.[0]||'';
            const allowed=component.value?new Set(groups.find(ns=>ns[0]===component.value)):null;
            const nodes=[...byNode].filter(([n])=>!allowed||allowed.has(n)).sort((a,b)=>b[1].size-a[1].size||a[0].localeCompare(b[0])).slice(0,22);const points=new Map(nodes.map(([n],i)=>[n,[400+270*Math.cos(2*Math.PI*i/nodes.length),226+165*Math.sin(2*Math.PI*i/nodes.length)]]));
            for(const e of edges.values()){const [a,b]=e.pair;if(!points.has(a)||!points.has(b))continue;const [x,y]=points.get(a),[xx,yy]=points.get(b);const link=svgNode('line',{x1:x,y1:y,x2:xx,y2:yy,stroke:'#84a59a','stroke-width':Math.min(7,2+e.rows.size)});link.append(svgNode('title',{},a+(field==='citations'?' zitiert ':' · ')+b));clickable(link,a+' / '+b,()=>show([...new Set([...e.rows,...(field==='citations'?byNode.get(b):[])])]));svg.append(link);}
            for(const [n,list] of nodes){const [x,y]=points.get(n);const g=svgNode('g');g.append(svgNode('circle',{cx:x,cy:y,r:6+Math.min(7,list.size),fill:'#286b59'}),svgNode('text',{x:x+9,y:y-8,'font-size':10,fill:'#183d33'},String(n).slice(0,25)));clickable(g,n,()=>show([...list]));svg.append(g);}
            meta.textContent+=' · Gruppen sind zusammenhängende Komponenten. Die Grafik zeigt bis zu 22 Knoten. Eine Kante entspricht einer belegten Verknüpfung.';
            table=[['Von','Nach','Anzahl','Publikationen'],...[...edges.values()].filter(e=>!allowed||allowed.has(e.pair[0])).map(e=>[...e.pair,e.rows.size,[...e.rows].map(r=>r.doi||r.title).join(' | ')])];
          }else{
            let groups=freq(rows,field);if(field==='year')groups.sort(([a],[b])=>a.localeCompare(b));const visible=groups.slice(0,18),max=Math.max(1,...visible.map(([,a])=>a.length));const step=Math.min(32,390/Math.max(1,visible.length));
            visible.forEach(([key,list],i)=>{const y=45+i*step,g=svgNode('g');g.append(svgNode('text',{x:14,y:y+11,'font-size':12},key.slice(0,32)),svgNode('rect',{x:260,y,width:Math.max(2,list.length/max*470),height:Math.min(18,step-3),fill:'#387c6c'}),svgNode('text',{x:735,y:y+11,'font-size':12},String(list.length)));clickable(g,key,()=>show(list));svg.append(g);});
            table=[['Merkmal','Berichte','Publikationen'],...groups.map(([k,a])=>[k,a.length,a.map(r=>r.doi||r.title).join(' | ')])];
          }
          if(!rows.length)label(svg,20,255,'Keine Berichte für diese Auswahl.');
          graph.replaceChildren(svg);
          downloads.replaceChildren(...['svg','pdf'].map(f=>action(f.toUpperCase(),()=>exportChart(svg,f,'bibliometrie-'+field))),action('CSV',()=>download(csv(table),'bibliometrie-'+field+'.csv')),action('Datenstand als JSON',()=>download(new Blob([JSON.stringify({...data,filters:{mode:field,from:from.value,to:to.value,cluster:cluster.value}},null,2)],{type:'application/json'}),'review-datenstand.json')));
        }
        for(const c of [mode,from,to,cluster,component])c.onchange=()=>{wantedComponent=c===component?component.value:'';render().catch(e=>status.textContent=e.message);};
        await render();
      }
      function paint(){
        tabs.forEach(b=>b.setAttribute('aria-selected',String(b.textContent===active)));panel.replaceChildren();
        if(active==='Studien')studies();else if(active==='Suchprotokoll')protocol();else if(active==='PRISMA')prisma();else metrics().catch(e=>{status.textContent=e.message;});
      }
      paint();
    }catch(e){status.textContent=e.message;}
  }
  return {openReview,importHits};
}
