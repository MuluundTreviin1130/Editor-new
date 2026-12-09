import { projectStore, workDialog, escapeProse } from './planning.mjs';
const ns='http://www.w3.org/2000/svg';
export function svgNode(name,attrs={},text=''){
  const node=document.createElementNS(ns,name);
  for(const [key,value] of Object.entries(attrs))node.setAttribute(key,value);
  if(text)node.textContent=text;
  return node;
}
export function chart(width,height,title){
  const node=svgNode('svg',{xmlns:ns,width,height,viewBox:'0 0 '+width+' '+height,role:'img','aria-label':title,style:'background:white;max-width:100%;height:auto;font-family:Arial,sans-serif'});
  node.append(svgNode('title',{},title),svgNode('rect',{width,height,fill:'white'}));
  return node;
}
export function download(blob,name){
  const url=URL.createObjectURL(blob),a=document.createElement('a');
  a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),2000);
}
export function csv(rows){
  const quote=v=>'"'+String(v??'').replace(/"/g,'""')+'"';
  return new Blob(['\uFEFF',rows.map(row=>row.map(quote).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'});
}
export async function exportChart(svg,format,name,physicalWidth){
  const clone=svg.cloneNode(true);clone.removeAttribute('style');clone.setAttribute('font-family','Arial, sans-serif');
  const xml=new XMLSerializer().serializeToString(clone),blob=new Blob([xml],{type:'image/svg+xml;charset=utf-8'});
  if(format==='svg'){download(blob,name+'.svg');return;}
  const width=Number(svg.getAttribute('width')),height=Number(svg.getAttribute('height'));
  const url=URL.createObjectURL(blob),img=new Image();
  try{img.src=url;await img.decode();}finally{URL.revokeObjectURL(url);}
  const canvas=document.createElement('canvas');canvas.width=width*3;canvas.height=height*3;
  canvas.getContext('2d').drawImage(img,0,0,canvas.width,canvas.height);
  if(format==='data')return canvas.toDataURL('image/png');
  const png=await new Promise((ok,fail)=>canvas.toBlob(b=>b?ok(b):fail(Error('PNG konnte nicht erstellt werden.')),'image/png'));
  if(format==='png'){download(png,name+'.png');return;}
  const res=await fetch('/graphics/pdf?width='+encodeURIComponent(physicalWidth||180),{method:'POST',headers:{'Content-Type':'image/png','X-Editor-Action':'export-graphic'},body:png});
  if(!res.ok)throw Error('PDF-Export fehlgeschlagen.');
  download(await res.blob(),name+'.pdf');
}
const layouts={Forschungsbeitrag:['Forschungsfrage','Methode','Hauptergebnis'],Studienablauf:['Rekrutierung','Erhebung','Auswertung'],Versuchsaufbau:['Eingang','Experiment','Messung'],Systemgrenze:['Umgebung','System','Ergebnis']};
function template(kind){
  return {title:kind,width:180,legend:'',nodes:layouts[kind].map((label,i)=>({id:crypto.randomUUID(),label,detail:'',anchor:'',group:'',image:'',x:22+i*248,y:60})),edges:[[0,1],[1,2]]};
}
function lines(text,max){
  const out=[];let line='';
  for(const word of String(text).split(/\s+/)){
    if(line && (line+' '+word).length>max){out.push(line);line='';}
    line+=(line?' ':'')+word;
  }
  if(line)out.push(line);return out;
}
export function installGraphics({el,button,projectId,editor,setSource,post}){
  return async function openGraphic(){
    const {body,status,action}=workDialog(el,button,'Graphical Abstract und Schema');
    try{
      const store=await projectStore(projectId,'graphics');let model=store.value||template('Forschungsbeitrag'),index=0;
      const stage=el('div',{class:'graphic-stage'}),controls=el('div',{class:'work-grid'}),fields=el('div',{class:'work-grid'}),links=el('div',{class:'tools'});
      const label=(title,input)=>el('label',{class:'work-field'},title,input);
      const kind=el('select',{'aria-label':'Layoutvorlage'},...Object.keys(layouts).map(x=>new Option(x)));
      const width=el('input',{type:'number',min:50,max:220,value:model.width||180});
      const desc=el('textarea',{rows:3,'aria-label':'Beschreibung',placeholder:'Ein Schritt pro Zeile'});
      const select=el('select',{'aria-label':'Element auswählen'});let graphic;
      function draw(){
        graphic=chart(760,Math.max(300,...model.nodes.map(n=>n.y+185)),model.title);
        const defs=svgNode('defs');const arrow=svgNode('marker',{id:'arrowhead',viewBox:'0 0 10 10',refX:9,refY:5,markerWidth:6,markerHeight:6,orient:'auto-start-reverse'});
        arrow.append(svgNode('path',{d:'M0 0L10 5L0 10Z',fill:'#456b67'}));defs.append(arrow);graphic.append(defs);
        graphic.append(svgNode('text',{x:18,y:28,'font-size':21,fill:'#183936'},model.title));
        for(const [from,to] of model.edges){
          const a=model.nodes[from],b=model.nodes[to];if(!a||!b)continue;
          const right=a.x<=b.x;
          graphic.append(svgNode('line',{x1:a.x+(right?213:0),y1:a.y+53,x2:b.x+(right?-2:215),y2:b.y+53,stroke:'#456b67','stroke-width':2,'marker-end':'url(#arrowhead)'}));
        }
        model.nodes.forEach((n,i)=>{
          const g=svgNode('g',{transform:'translate('+n.x+' '+n.y+')',cursor:'move'});
          g.append(svgNode('rect',{width:212,height:116,rx:9,fill:'#eff5f3',stroke:'#50796f'}));
          if(n.group)g.append(svgNode('text',{x:9,y:14,'font-size':10,fill:'#43685d'},n.group));
          lines(n.label,25).slice(0,2).forEach((l,j)=>g.append(svgNode('text',{x:10,y:32+j*16,'font-size':15,'font-weight':600,fill:'#182c29'},l)));
          if(n.image)g.append(svgNode('image',{href:n.image,x:10,y:54,width:70,height:50,preserveAspectRatio:'xMidYMid meet'}));
          lines(n.detail,n.image?19:31).slice(0,3).forEach((l,j)=>g.append(svgNode('text',{x:n.image?85:10,y:65+j*14,'font-size':12,fill:'#203b36'},l)));
          if(n.anchor)g.append(svgNode('title',{},n.anchor));
          g.onpointerdown=e=>{
            const root=graphic;const point=ev=>new DOMPoint(ev.clientX,ev.clientY).matrixTransform(root.getScreenCTM().inverse());
            const start=point(e),x=n.x,y=n.y;index=i;select.value=String(i);editFields();
            root.setPointerCapture(e.pointerId);
            root.onpointermove=ev=>{const p=point(ev);n.x=Math.min(546,Math.max(0,x+p.x-start.x));n.y=Math.min(1800,Math.max(38,y+p.y-start.y));g.setAttribute('transform','translate('+n.x+' '+n.y+')');};
            root.onpointerup=root.onpointercancel=()=>{root.onpointermove=null;root.onpointerup=root.onpointercancel=null;draw();};
          };graphic.append(g);
        });
        if(model.legend)graphic.append(svgNode('text',{x:18,y:Number(graphic.getAttribute('height'))-16,'font-size':13,fill:'#243c39'},model.legend));
        stage.replaceChildren(graphic);stage.style.width=model.width+'mm';stage.style.maxWidth='100%';
      }
      function control(text,key,multi=false){
        const node=model.nodes[index],input=el(multi?'textarea':'input',{'aria-label':text});input.value=node[key]||'';
        input.oninput=()=>{node[key]=input.value;if(key==='label')select.options[index].text=input.value;draw();};
        return label(text,input);
      }
      function editFields(){
        const n=model.nodes[index],file=el('input',{type:'file',accept:'image/png,image/jpeg','aria-label':'Eigene Abbildung'});
        file.onchange=async()=>{const f=file.files[0];if(!f)return;if(f.size>2e6){status.textContent='Bitte ein Bild unter 2 MB auswählen.';return;}
          try{const bitmap=await createImageBitmap(f),c=document.createElement('canvas');const ratio=Math.min(1,800/Math.max(bitmap.width,bitmap.height));c.width=Math.round(bitmap.width*ratio);c.height=Math.round(bitmap.height*ratio);c.getContext('2d').drawImage(bitmap,0,0,c.width,c.height);bitmap.close();n.image=c.toDataURL();draw();}catch(e){status.textContent=e.message;}};
        fields.replaceChildren(control('Beschriftung','label'),control('Inhalt','detail',true),control('Gruppe','group'),control('Fundstelle oder Zitierschlüssel','anchor'),label('Eigene Abbildung',file));
      }
      function refresh(){
        index=Math.min(index,model.nodes.length-1);select.replaceChildren(...model.nodes.map((n,i)=>new Option(n.label,i)));select.value=String(index);editFields();draw();
        const from=el('select',{'aria-label':'Pfeil von'}),to=el('select',{'aria-label':'Pfeil nach'});
        for(const c of [from,to])model.nodes.forEach((n,i)=>c.add(new Option(n.label,i)));
        to.selectedIndex=Math.min(1,to.options.length-1);
        links.replaceChildren(from,to,button('Pfeil setzen',()=>{const a=from.selectedIndex,b=to.selectedIndex;if(a!==b&&!model.edges.some(([x,y])=>a===x&&b===y))model.edges.push([a,b]);draw();}),button('Pfeil entfernen',()=>{model.edges=model.edges.filter(([x,y])=>x!==from.selectedIndex||y!==to.selectedIndex);draw();}));
      }
      select.onchange=()=>{index=select.selectedIndex;editFields();};
      const title=el('input',{value:model.title}),legend=el('input',{value:model.legend});
      title.oninput=()=>{model.title=title.value;draw();};legend.oninput=()=>{model.legend=legend.value;draw();};
      width.onchange=()=>{model.width=Math.min(220,Math.max(50,Number(width.value)||180));width.value=model.width;draw();};
      function layoutFrom(labels){
        if(!labels.length)return;
        model.nodes=labels.slice(0,18).map((text,i)=>({id:crypto.randomUUID(),label:text,detail:'',anchor:'',group:'',image:'',x:22+(i%3)*248,y:60+Math.floor(i/3)*153}));
        model.edges=model.nodes.slice(1).map((_,i)=>[i,i+1]);index=0;refresh();
      }
      const evidence=el('div',{class:'work-grid'});
      const paras=editor.value.slice(Math.max(0,editor.value.indexOf('\\begin{document}')+16)).split(/\n\s*\n|(?=\\(?:sub)?section\*?\{)/).map(p=>p.trim()).filter(p=>p.length>30);
      const roles=['Forschungsfrage','Methode','Hauptergebnis'];
      const sourceFields=roles.map(role=>{
        const select=el('select',{'aria-label':role+' im Manuskript wählen'},new Option('Manuskriptstelle auswählen',''),...paras.map((p,i)=>new Option(p.replace(/\s+/g,' ').slice(0,110),i)));
        evidence.append(label(role,select));return select;
      });
      evidence.append(action('Aus gewählten Fundstellen zeichnen',()=>{
        if(sourceFields.some(f=>f.value===''))throw Error('Für jede Aussage eine Manuskriptstelle auswählen.');
        layoutFrom(roles);sourceFields.forEach((f,i)=>{const quote=paras[Number(f.value)];model.nodes[i].anchor=quote;
          model.nodes[i].detail=quote.replace(/\\(?:sub)?section\*?\{[^}]*\}/g,'').trim().split(/(?<=[.!?])\s/)[0];});refresh();
      }));
      controls.append(label('Titel',title),label('Legende',legend),label('Zielbreite in mm',width));
      body.append(controls,el('details',{},el('summary',{text:'Entwurf aus Vorlage oder Beschreibung'}),kind,button('Vorlage laden',()=>{model=template(kind.value);title.value=model.title;legend.value='';width.value=model.width;index=0;refresh();}),desc,button('Schritte zeichnen',()=>layoutFrom(desc.value.split('\n').map(s=>s.trim()).filter(Boolean)))),el('details',{},el('summary',{text:'Aus Manuskriptstellen erstellen'}),evidence),
        stage,select,fields,el('div',{class:'tools'},button('Element hinzufügen',()=>{if(model.nodes.length>=18)return;model.nodes.push({id:crypto.randomUUID(),label:'Neues Element',detail:'',x:22+(model.nodes.length%3)*248,y:60+Math.floor(model.nodes.length/3)*153});index=model.nodes.length-1;refresh();}),button('Element entfernen',()=>{if(model.nodes.length<2)return;model.nodes.splice(index,1);model.edges=model.edges.filter(e=>!e.includes(index)).map(e=>e.map(n=>n>index?n-1:n));refresh();})),
        links,el('div',{class:'tools'},action('Entwurf speichern',async()=>{await store.save(model);status.textContent='Grafik im Projekt gespeichert.';},{class:'primary'}),...['svg','pdf','png'].map(fmt=>action(fmt.toUpperCase(),()=>exportChart(graphic,fmt,'manuskript-grafik',model.width))),
          action('Ins Manuskript einfügen',async()=>{const src=editor.value,pos=src.lastIndexOf('\\end{document}');if(pos<0)throw Error('Dokumentende fehlt.');
            const file=await post('/project/figure'+location.search,{data:await exportChart(graphic,'data')});
            if(src!==editor.value)throw Error('Der Text hat sich geändert. Bitte erneut einfügen.');
            const block='\n\\begin{figure}[htbp]\n\\centering\n\\includegraphics[width=\\linewidth]{'+file.figure+'}\n\\caption{'+escapeProse(model.title)+'}\n\\label{fig:graphic-'+crypto.randomUUID().slice(0,8)+'}\n\\end{figure}\n';
            let next=src.slice(0,pos)+block+src.slice(pos);
            if(!/\\(?:usepackage|RequirePackage)(?:\[[^\]]*\])?\{[^}]*graphicx/.test(src))next=next.replace('\\begin{document}','\\usepackage{graphicx}\n\\begin{document}');
            await setSource(next,next.indexOf(block)+block.length);status.textContent='Abbildung eingefügt.';})));
      refresh();
    }catch(e){status.textContent=e.message;}
  };
}
