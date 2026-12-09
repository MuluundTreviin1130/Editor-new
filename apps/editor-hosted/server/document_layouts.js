import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {pathToFileURL} from 'node:url';
import {exportLatexToDocxBuffer} from './docx_bridge.js';
import crypto from 'node:crypto';
import JSZip from 'jszip';
import { DOMParser, XMLSerializer } from '@xmldom/xmldom';
import {PDFDocument,PDFTextField,PDFCheckBox,PDFDropdown,PDFRadioGroup,PDFOptionList,StandardFonts} from 'pdf-lib';
import {getProjectForRequest,projectMetaDir} from './projects.js';
import {requireAuthIfEnabled} from './security.js';
import {latexToPlainProse} from './manuscript_qa.js';
import {browserBlocks} from './projection.js';
import {citationForms} from './references.js';
const w='http://schemas.openxmlformats.org/wordprocessingml/2006/main',rel='http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const pkgRel='http://schemas.openxmlformats.org/package/2006/relationships',ct='http://schemas.openxmlformats.org/package/2006/content-types';
const parse=xml=>new DOMParser().parseFromString(xml,'application/xml');
const serialize=doc=>new XMLSerializer().serializeToString(doc);
const elements=(parent,ns,name)=>Array.from(parent.getElementsByTagNameNS(ns,name));
const children=node=>Array.from(node.childNodes).filter(n=>n.nodeType===1);
const attr=(node,name)=>node?.getAttributeNS(w,name)||'';
const folder=p=>path.join(projectMetaDir(p),'document-layouts');
function disk(p,id){
  if(!/^[a-f0-9]{24}$/.test(id))throw Error('Ungültige Layoutvorlage.');
  return path.join(folder(p),id);
}
async function loadWord(bytes){
  const zip=await JSZip.loadAsync(bytes);
  const items=Object.values(zip.files);
  if(items.length>4000 || items.reduce((a,e)=>a+(e._data?.uncompressedSize||0),0)>120e6)throw Error('Office-Paket zu groß.');
  if(items.some(e=>/vbaProject\.bin$|\/activeX\//i.test(e.name)))throw Error('Bitte eine makrofreie DOCX- oder DOTX-Vorlage verwenden.');
  if(!zip.file('word/document.xml')||!zip.file('word/styles.xml')||!zip.file('[Content_Types].xml'))throw Error('Die Word-Vorlage ist unvollständig.');
  return zip;
}
async function xml(zip,name){return parse(await zip.file(name).async('string'));}
function formType(f){
  if(f instanceof PDFTextField)return 'text';if(f instanceof PDFCheckBox)return 'check';
  if(f instanceof PDFDropdown||f instanceof PDFRadioGroup||f instanceof PDFOptionList)return 'choice';return 'readonly';
}
export async function inspectLayout(bytes,filename){
  const ext=path.extname(filename).toLowerCase();
  if(ext==='.pdf'){
    const doc=await PDFDocument.load(bytes);
    return {format:'pdf',pages:doc.getPages().map(p=>p.getSize()),fields:doc.getForm().getFields().map(f=>({name:f.getName(),type:f.isReadOnly()?'readonly':formType(f),options:f.getOptions?.()||[]}))};
  }
  if(!['.docx','.dotx'].includes(ext))throw Error('Bitte ein DOCX-, DOTX- oder PDF-Dokument wählen.');
  const zip=await loadWord(bytes),styles=await xml(zip,'word/styles.xml'),doc=await xml(zip,'word/document.xml');
  return {format:'word',sections:elements(doc,w,'sectPr').length,headers:Object.keys(zip.files).filter(n=>/^word\/header\d+\.xml$/.test(n)).length,footers:Object.keys(zip.files).filter(n=>/^word\/footer\d+\.xml$/.test(n)).length,
    styles:elements(styles,w,'style').map(s=>({id:attr(s,'styleId'),name:attr(elements(s,w,'name')[0],'val')||attr(s,'styleId'),type:attr(s,'type')})).filter(s=>s.id)};
}
export async function mergeWordLayout(template,generated,mapping={}){
  const base=await loadWord(template),gen=await loadWord(generated);
  const [doc,content,rels,genRels,types,genTypes]=await Promise.all([xml(base,'word/document.xml'),xml(gen,'word/document.xml'),xml(base,'word/_rels/document.xml.rels'),xml(gen,'word/_rels/document.xml.rels'),xml(base,'[Content_Types].xml'),xml(gen,'[Content_Types].xml')]);
  const body=elements(doc,w,'body')[0],source=elements(content,w,'body')[0],nodes=children(source).filter(n=>n.localName!=='sectPr');
  const offered=elements(await xml(base,'word/styles.xml'),w,'style').map(n=>attr(n,'styleId'));
  const styles=new Set(offered);
  function setStyle(p,tag,id){
    if(!styles.has(id))return;const prName=tag==='pStyle'?'pPr':'rPr';
    let pr=children(p).find(n=>n.localName===prName);
    if(!pr){pr=content.createElementNS(w,'w:'+prName);p.insertBefore(pr,p.firstChild);}
    let style=children(pr).find(n=>n.localName===tag);if(!style){style=content.createElementNS(w,'w:'+tag);pr.insertBefore(style,pr.firstChild);}
    style.setAttributeNS(w,'w:val',id);
  }
  const headings=new Set();
  for(const n of nodes){
    const paras=n.localName==='p'?[n]:elements(n,w,'p');
    for(const p of paras){const id=attr(elements(p,w,'pStyle')[0],'val');
      if(id==='Heading1')headings.add(n);
      const role=({Title:'title',Heading1:'heading',Heading2:'subheading',Heading3:'subheading',Caption:'caption'})[id]||'body';
      setStyle(p,'pStyle',mapping[role]||id||'Normal');
      for(const run of elements(p,w,'r'))if(attr(elements(run,w,'rStyle')[0],'val')==='ManuscriptCitation')setStyle(run,'rStyle',mapping.citation||'DefaultParagraphFont');
    }
  }
  // Body image and hyperlink relationship IDs come from the generated document.
  const refs=new Map(elements(genRels,pkgRel,'Relationship').map(e=>[e.getAttribute('Id'),e]));
  const taken=new Set(elements(rels,pkgRel,'Relationship').map(e=>e.getAttribute('Id')));
  const renamed=new Map();let seq=0;
  for(const n of nodes)for(const e of [n,...Array.from(n.getElementsByTagName('*'))])for(const a of Array.from(e.attributes||[])){
    if(a.namespaceURI!==rel)continue;const old=a.value,r=refs.get(old);if(!r)continue;
    if(!renamed.has(old)){
      let id;do{id='rIdManuscript'+(++seq);}while(taken.has(id));taken.add(id);renamed.set(old,id);
      const copy=rels.importNode(r,true);copy.setAttribute('Id',id);
      if(r.getAttribute('TargetMode')!=='External'){
        const target=r.getAttribute('Target'),original=path.posix.normalize(target.startsWith('/')?target.slice(1):path.posix.join('word',target));
        const file=gen.file(original);if(!file)throw Error('Fehlender Word-Inhalt: '+original);
        const data=await file.async('nodebuffer'),suffix=path.posix.extname(original),hash=crypto.createHash('sha256').update(data).digest('hex').slice(0,20);
        const dest='word/media/manuscript-'+hash+suffix;
        base.file(dest,data);copy.setAttribute('Target',path.posix.relative('word',dest));
        const override=elements(genTypes,ct,'Override').find(t=>t.getAttribute('PartName')==='/'+original);
        if(override){const t=types.importNode(override,true);t.setAttribute('PartName','/'+dest);types.documentElement.appendChild(t);}
      }
      rels.documentElement.appendChild(copy);
    }
    e.setAttributeNS(rel,a.name,renamed.get(old));
  }
  for(const t of elements(genTypes,ct,'Default'))if(!elements(types,ct,'Default').some(x=>x.getAttribute('Extension')===t.getAttribute('Extension')))types.documentElement.appendChild(types.importNode(t,true));
  const main=elements(types,ct,'Override').find(t=>t.getAttribute('PartName')==='/word/document.xml');
  main.setAttribute('ContentType','application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml');
  const marker=children(body).find(n=>n.localName==='p' && n.textContent.trim()==='{{Manuskript}}');
  if(marker){
    for(const node of nodes)body.insertBefore(doc.importNode(node,true),marker);
    body.removeChild(marker);
  }else{
    const sections=elements(body,w,'sectPr').map(s=>s.cloneNode(true));
    while(body.firstChild)body.removeChild(body.firstChild);
    let next=0;const boundaries=[...headings].slice(1);
    function sectionBreak(s){const p=doc.createElementNS(w,'w:p'),pr=doc.createElementNS(w,'w:pPr');pr.appendChild(s);p.appendChild(pr);body.appendChild(p);}
    for(const node of nodes){if(next<sections.length-1 && boundaries.includes(node))sectionBreak(sections[next++]);body.appendChild(doc.importNode(node,true));}
    while(next<sections.length-1)sectionBreak(sections[next++]);
    if(sections.length)body.appendChild(sections.at(-1));
  }
  base.file('word/document.xml',serialize(doc));base.file('word/_rels/document.xml.rels',serialize(rels));base.file('[Content_Types].xml',serialize(types));
  return base.generateAsync({type:'nodebuffer',compression:'DEFLATE'});
}
export async function fillLayoutPdf(bytes,{values={},overlays=[]}={}){
  const doc=await PDFDocument.load(bytes),form=doc.getForm();
  for(const f of form.getFields()){
    const v=values[f.getName()];if(v===undefined||f.isReadOnly())continue;
    if(f instanceof PDFTextField)f.setText(String(v));
    else if(f instanceof PDFCheckBox){if(v===true||v==='true')f.check();else f.uncheck();}
    else if(formType(f)==='choice' && v && f.getOptions().includes(v))f.select(v);
  }
  if(overlays.length){
    const font=await doc.embedFont(StandardFonts.Helvetica);
    for(const o of overlays.slice(0,100)){
      const page=doc.getPages()[Number(o.page)-1],size=Number(o.size)||11,x=Number(o.x),y=Number(o.y);
      if(!page||!Number.isFinite(x)||!Number.isFinite(y)||x<0||y<0||size<4||size>72||x>=page.getWidth()||y>=page.getHeight())throw Error('Position oder Schriftgröße liegt außerhalb der PDF-Seite.');
      page.drawText(String(o.text||''),{x,y:page.getHeight()-y-size,size,font,maxWidth:page.getWidth()-x});
    }
  }
  return Buffer.from(await doc.save());
}
async function atomicJson(file,value){
  await fs.mkdir(path.dirname(file),{recursive:true});const tmp=file+'.'+crypto.randomUUID();
  await fs.writeFile(tmp,JSON.stringify(value));try{await fs.rename(tmp,file);}finally{await fs.rm(tmp,{force:true});}
}
export async function applySelectedWordLayout(project,bytes){
  let active;
  try{active=JSON.parse(await fs.readFile(path.join(folder(project),'active-word.json'),'utf8'));}
  catch(e){if(e.code==='ENOENT')return bytes;throw e;}
  if(!active?.id)return bytes;
  return mergeWordLayout(await fs.readFile(disk(project,active.id)),bytes,active.mapping);
}
export function registerDocumentLayouts(app){
  const route=fn=>async(req,res)=>{try{await fn(req,res,getProjectForRequest(req));}catch(e){res.status(400).json({message:e.message});}};
  app.post('/project/layout/import',requireAuthIfEnabled,route(async(req,res,project)=>{
    const bytes=Buffer.from(String(req.body.base64||'').replace(/^data:[^,]+,/,''),'base64');if(!bytes.length||bytes.length>25e6)throw Error('Datei ist leer oder größer als 25 MB.');
    const name=path.basename(String(req.body.filename||'')),data=await inspectLayout(bytes,name);
    const id=crypto.createHash('sha256').update(bytes).digest('hex').slice(0,24);
    await fs.mkdir(folder(project),{recursive:true});await fs.writeFile(disk(project,id),bytes);
    await atomicJson(disk(project,id)+'.json',{name,...data});res.json({id,name,...data});
  }));
  app.get('/project/layout/original',requireAuthIfEnabled,route(async(req,res,project)=>{
    const dest=disk(project,req.query.id),meta=JSON.parse(await fs.readFile(dest+'.json','utf8'));res.type(meta.format==='pdf'?'application/pdf':'application/vnd.openxmlformats-officedocument.wordprocessingml.document').send(await fs.readFile(dest));
  }));
  app.get('/project/layout/list',requireAuthIfEnabled,route(async(_req,res,project)=>{
    const files=await fs.readdir(folder(project)).catch(e=>{if(e.code==='ENOENT')return [];throw e;});
    const rows=await Promise.all(files.filter(f=>/^[a-f0-9]{24}\\.json$/.test(f)).map(async f=>({id:f.slice(0,-5),...JSON.parse(await fs.readFile(path.join(folder(project),f),'utf8'))})));
    const active=await fs.readFile(path.join(folder(project),'active-word.json'),'utf8').then(JSON.parse).catch(()=>({}));
    res.json({rows,active});
  }));
  app.post('/project/layout/word-preview',requireAuthIfEnabled,route(async(req,res,project)=>{
    const base=await fs.readFile(disk(project,req.body.id)),data=req.body.original?base:await mergeWordLayout(base,await exportLatexToDocxBuffer(project,req.body.text||''),req.body.mapping||{});
    if(req.body.download){res.type('application/vnd.openxmlformats-officedocument.wordprocessingml.document').send(data);return;}
    const tmp=await fs.mkdtemp(path.join(os.tmpdir(),'manuscript-layout-'));
    try{
      const meta=JSON.parse(await fs.readFile(disk(project,req.body.id)+'.json','utf8'));
      const src=path.join(tmp,'layout'+(req.body.original && meta.name.toLowerCase().endsWith('.dotx')?'.dotx':'.docx'));
      await fs.writeFile(src,data);
      try{await promisify(execFile)('soffice',['-env:UserInstallation='+pathToFileURL(path.join(tmp,'profile')).href,'--headless','--convert-to','pdf','--outdir',tmp,src],{timeout:45000});}
      catch{throw Error('Für die gerenderte Word-Vorschau wird LibreOffice Writer benötigt. Der DOCX-Export ist verfügbar.');}
      res.type('application/pdf').send(await fs.readFile(path.join(tmp,'layout.pdf')));
    }finally{await fs.rm(tmp,{recursive:true,force:true});}
  }));
  app.post('/project/layout/select-word',requireAuthIfEnabled,route(async(req,res,project)=>{
    const {id,mapping}=req.body;
    if(id){const meta=JSON.parse(await fs.readFile(disk(project,id)+'.json','utf8'));if(meta.format!=='word')throw Error('Eine Word-Vorlage ist erforderlich.');
      for(const [role,v] of Object.entries(mapping||{}))if(v && !meta.styles.some(s=>s.id===v&&s.type===(role==='citation'?'character':'paragraph')))throw Error('Ungültige Formatvorlage.');}
    await atomicJson(path.join(folder(project),'active-word.json'),{id:id||'',mapping:mapping||{}});res.json({ok:true});
  }));
  app.post('/project/layout/pdf',requireAuthIfEnabled,route(async(req,res,project)=>{
    res.type('application/pdf').send(await fillLayoutPdf(await fs.readFile(disk(project,req.body.id)),req.body));
  }));
  app.post('/project/layout/fields',requireAuthIfEnabled,route(async(req,res,project)=>{
    const text=String(req.body.text||''),blocks=browserBlocks(text,citationForms(project)),content=blocks.map(b=>b.runs?.map(r=>r[2]).join('')||'').filter(Boolean);
    res.json({title:latexToPlainProse(text.match(/\\title(?:\[[^\]]*\])?\{([^}]+)/)?.[1]||''),author:latexToPlainProse(text.match(/\\author(?:\[[^\]]*\])?\{([^}]+)/)?.[1]||''),abstract:latexToPlainProse(text.match(/\\begin\{abstract\}([\s\S]*?)\\end\{abstract\}/)?.[1]||''),body:content.join('\n\n')});
  }));
}
