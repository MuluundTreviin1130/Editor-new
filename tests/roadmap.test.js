import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import JSZip from 'jszip';
import {Document,Packer,Paragraph,Header,Footer,ImageRun,HeadingLevel} from 'docx';
import {PDFDocument} from 'pdf-lib';
import {inspectLayout,mergeWordLayout,fillLayoutPdf} from '../server/document_layouts.js';
import {importTemplateBundle,createProjectFromTemplate} from '../server/templates.js';
import {projectMetaDir,PROJECTS_ROOT,DEFAULT_SOURCE,setActiveProject} from '../server/projects.js';
import {auditNumericConsistency,auditIntroduction} from '../server/manuscript_qa.js';

test('Word layout keeps distinct sections, headers, footers, custom styles and generated image relationships',async()=>{
  const para=t=>new Paragraph(t);
  const template=await Packer.toBuffer(new Document({
    styles:{paragraphStyles:[{id:'ArtikelAbschnitt',name:'Artikelabschnitt',basedOn:'Normal'}]},
    sections:[1,2].map(n=>({properties:{page:{margin:{left:1000+n}}},headers:{default:new Header({children:[para('Kopf '+n)]})},footers:{default:new Footer({children:[para('Fuß '+n)]})},children:[para('Vorlagentext '+n)]}))
  }));
  const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jR00AAAAASUVORK5CYII=','base64');
  const generated=await Packer.toBuffer(new Document({sections:[{children:[
    new Paragraph({heading:HeadingLevel.HEADING_1,text:'Erster Abschnitt'}),para('Inhalt eins'),
    new Paragraph({heading:HeadingLevel.HEADING_1,text:'Zweiter Abschnitt'}),new Paragraph({children:[new ImageRun({data:png,type:'png',transformation:{width:12,height:12}})]})
  ]}]}));
  const meta=await inspectLayout(template,'journal.dotx');assert.equal(meta.sections,2);assert.equal(meta.headers,2);assert.equal(meta.footers,2);
  const result=await JSZip.loadAsync(await mergeWordLayout(template,generated,{heading:'ArtikelAbschnitt'}));
  const doc=await result.file('word/document.xml').async('string');
  assert.match(doc,/Erster Abschnitt/);assert.match(doc,/Zweiter Abschnitt/);assert.doesNotMatch(doc,/Vorlagentext/);
  assert.equal((doc.match(/<w:sectPr[\s>]/g)||[]).length,2);assert.equal((doc.match(/w:val="ArtikelAbschnitt"/g)||[]).length,2);
  assert.match(doc,/w:left="1001"/);assert.match(doc,/w:left="1002"/);
  assert.match(await result.file('word/header2.xml').async('string'),/Kopf 2/);
  assert.match(await result.file('word/footer1.xml').async('string'),/Fuß 1/);
  const rels=await result.file('word/_rels/document.xml.rels').async('string');
  const image=Object.keys(result.files).find(n=>/^word\/media\/manuscript-.*\.png$/.test(n));assert.ok(image);assert.ok(rels.includes(image.slice(5)));
  assert.match(doc,/r:embed="rIdManuscript/);
});

test('PDF layout separates fields and static pages, preserves unchecked inputs and page sizes',async()=>{
  const doc=await PDFDocument.create(),page=doc.addPage([310,400]);
  const form=doc.getForm(),title=form.createTextField('Titel'),box=form.createCheckBox('Freigabe');
  title.addToPage(page,{x:10,y:30});box.addToPage(page,{x:40,y:20});
  const bytes=await doc.save(),meta=await inspectLayout(bytes,'test.pdf');
  assert.deepEqual(meta.fields.map(f=>f.type),['text','check']);
  const filled=await PDFDocument.load(await fillLayoutPdf(bytes,{values:{Titel:'Überprüfung',Freigabe:'true'}}));
  assert.equal(filled.getForm().getTextField('Titel').getText(),'Überprüfung');assert.ok(filled.getForm().getCheckBox('Freigabe').isChecked());
  const plain=await PDFDocument.create();plain.addPage([250,350]);const original=await plain.save();
  assert.equal((await inspectLayout(original,'plain.pdf')).fields.length,0);
  const printed=await fillLayoutPdf(original,{overlays:[{page:1,x:15,y:25,size:11,text:'Messung'}]});
  assert.deepEqual((await PDFDocument.load(printed)).getPage(0).getSize(),{width:250,height:350});
  await assert.rejects(fillLayoutPdf(original,{overlays:[{page:3,x:0,y:0,text:'Text'}]}));
});

test('imported TeX keeps distinct nested paths, selected main file, font resources and missing resource diagnostics',async()=>{
  const tmp=await fs.mkdtemp(path.join(os.tmpdir(),'editor-layout-')),src=path.join(tmp,'main.tex');
  await fs.writeFile(src,'\\documentclass{article}\\begin{document}Original\\end{document}');
  let created;
  try{
    const pack=new JSZip();
    pack.file('journal/main.tex','% !TeX program = xelatex\n\\documentclass{article}\n\\begin{document}\\input{a/section}\\input{b/section}\\input{noch-offen}\\end{document}');
    pack.file('journal/a/section.tex','A');pack.file('journal/b/section.tex','B');pack.file('journal/fonts/font.otf','font fixture');
    const base64=(await pack.generateAsync({type:'nodebuffer'})).toString('base64');
    const result=await importTemplateBundle(src,{filename:'paket.zip',base64});
    assert.equal(result.nativeCompiler,'xelatex');assert.deepEqual(result.missing,['journal/noch-offen']);assert.equal(result.starterTexFile,'journal/main.tex');
    assert.equal(await fs.readFile(path.join(result.filesDir,'journal/a/section.tex'),'utf8'),'A');
    assert.equal(await fs.readFile(path.join(result.filesDir,'journal/b/section.tex'),'utf8'),'B');
    created=createProjectFromTemplate(src,result.id,'Regressionstest verschachtelte Vorlage');
    assert.ok(created.path.endsWith('/journal/main.tex'));
    await assert.rejects(importTemplateBundle(src,{filename:'paket.zip',base64,mainFile:'falsch.tex'}));
  }finally{
    setActiveProject(DEFAULT_SOURCE);await fs.rm(projectMetaDir(src),{recursive:true,force:true});await fs.rm(tmp,{recursive:true,force:true});
    if(created){await fs.rm(path.join(PROJECTS_ROOT,created.key),{recursive:true,force:true});
      const parts=created.path.replace(/\\/g,'/').split('/'),root=parts.indexOf('manuscript_projects');
      if(root>=0 && /^tpl-/.test(parts[root+1]))await fs.rm(path.join(PROJECTS_ROOT,parts[root+1]),{recursive:true,force:true});}
  }
});

test('scientific findings retain exact offsets and keep distinct scenarios separate',()=>{
  const paper=code=>'\\begin{document}\n\\begin{abstract}In scenario A the adoption rate reached 31\\%.\\end{abstract}\n\\section{Introduction}\nPrevious work describes adoption.\n\nHowever the local effect remains unknown. Our research question concerns uptake.\n\\section{Results}\nIn scenario '+code+' the adoption rate reached 27\\%.\n\\end{document}';
  const ms=paper('A'),a=auditNumericConsistency(ms);
  assert.ok(a.conflicts.length);const f=a.conflicts[0];
  for(const p of [f.first,f.second])assert.match(ms.slice(p.start,p.end),/^(?:27|31)\\%$/);
  assert.equal(auditNumericConsistency(paper('B')).conflicts.length,0);
  const intro=auditIntroduction(ms);assert.ok(intro.find(x=>x.name==='Forschungslücke').matched);
  for(const row of intro)assert.equal(ms.slice(row.start,row.end),row.quote);
});
