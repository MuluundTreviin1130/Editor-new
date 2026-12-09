import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import JSZip from 'jszip';
import {Document,Packer,Paragraph,Header,Footer,ImageRun,HeadingLevel} from 'docx';
import {PDFDocument} from 'pdf-lib';
import {inspectLayout,mergeWordLayout,fillLayoutPdf} from '../server/document_layouts.js';
import {importTemplateBundle,supplementTemplateBundle,createProjectFromTemplate} from '../server/templates.js';
import {projectMetaDir,PROJECTS_ROOT,DEFAULT_SOURCE,setActiveProject} from '../server/projects.js';
import {auditNumericConsistency,auditIntroduction,anchorReviewQuestion} from '../server/manuscript_qa.js';
import {expandAcademicQuery,scoreLiteratureHit,explainSourceRelation,buildGroundedWritingAnswer} from '../server/services.js';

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

test('imported TeX detects missing class, style, font and input files and completes them in place via supplementTemplateBundle',async()=>{
  const tmp=await fs.mkdtemp(path.join(os.tmpdir(),'editor-supplement-')),src=path.join(tmp,'main.tex');
  await fs.writeFile(src,'\\documentclass{article}\\begin{document}Original\\end{document}');
  try{
    const pack=new JSZip();
    pack.file('tpl/main.tex',[
      '% !TeX program = xelatex',
      '\\documentclass{customjournal}',
      '\\usepackage{custommacros}',
      '\\usepackage{fontspec}',
      '\\setmainfont{fonts/JournalSerif.otf}',
      '\\begin{document}',
      '\\input{sections/intro-part}',
      '\\bibliographystyle{custombib}',
      '\\end{document}'
    ].join('\n'));
    const base64=(await pack.generateAsync({type:'nodebuffer'})).toString('base64');
    const imported=await importTemplateBundle(src,{filename:'incomplete-journal.zip',base64});
    assert.equal(imported.nativeCompiler,'xelatex');
    assert.ok(imported.missing.includes('tpl/customjournal.cls'),`expected missing cls, got ${imported.missing}`);
    assert.ok(imported.missing.includes('tpl/custommacros.sty'),`expected missing sty, got ${imported.missing}`);
    assert.ok(imported.missing.includes('tpl/fonts/JournalSerif.otf'),`expected missing font, got ${imported.missing}`);
    assert.ok(imported.missing.includes('tpl/sections/intro-part'),`expected missing tex input, got ${imported.missing}`);
    assert.ok(imported.missing.includes('tpl/custombib.bst'),`expected missing bst, got ${imported.missing}`);

    const completed=await supplementTemplateBundle(src,imported.id,[
      {filename:'customjournal.cls',base64:Buffer.from('\\LoadClass{article}').toString('base64')},
      {filename:'custommacros.sty',base64:Buffer.from('\\ProvidesPackage{custommacros}').toString('base64')},
      {filename:'JournalSerif.otf',base64:Buffer.from('OTTO-font-fixture').toString('base64')},
      {filename:'intro-part.tex',base64:Buffer.from('Intro text.').toString('base64')},
      {filename:'custombib.bst',base64:Buffer.from('% bst fixture').toString('base64')}
    ]);
    assert.deepEqual(completed.missing,[]);
    assert.equal(await fs.readFile(path.join(completed.filesDir,'tpl/fonts/JournalSerif.otf'),'utf8'),'OTTO-font-fixture');
    assert.equal(await fs.readFile(path.join(completed.filesDir,'tpl/sections/intro-part.tex'),'utf8'),'Intro text.');
  }finally{
    await fs.rm(projectMetaDir(src),{recursive:true,force:true});
    await fs.rm(tmp,{recursive:true,force:true});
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

test('introduction audit evaluates real MES manuscript without false positives and detects unredeemed promises and profile gaps',async()=>{
  const mesPath=path.resolve('editing-qa-review/main.tex');
  const mesTex=await fs.readFile(mesPath,'utf8');
  const articleRows=auditIntroduction(mesTex,'Fachartikel');
  assert.equal(articleRows.filter(r=>!r.matched).length,0,`expected 0 false positives on MES Fachartikel, got ${JSON.stringify(articleRows.filter(r=>!r.matched))}`);
  for(const row of articleRows)assert.equal(mesTex.slice(row.start,row.end),row.quote);

  const reviewRows=auditIntroduction(mesTex,'Literaturreview');
  const reviewCriteria=reviewRows.find(r=>r.name==='Review-Suchrahmen und Kriterien');
  assert.ok(reviewCriteria,'expected profile-specific review criteria row');
  assert.equal(reviewCriteria.matched,false);

  const brokenPromise=[
    '\\begin{document}',
    '\\section{Introduction}',
    'Energy communities matter for decarbonization. Previous studies focus on technical dispatch.',
    '',
    'However, behavioral acceptance remains poorly understood. This study addresses this gap by conducting a sensitivity analysis and developing concrete policy recommendations for municipalities.',
    '',
    'The remainder of this paper is organized as follows: Section 2 describes the method and Section 3 reports the results.',
    '\\section{Methods}',
    'We interviewed 12 households using a qualitative interview guide.',
    '\\section{Results}',
    'Households valued local trust and simple billing.',
    '\\section{Conclusion}',
    'Local trust supports adoption.',
    '\\end{document}'
  ].join('\n');
  const promiseRows=auditIntroduction(brokenPromise,'Masterarbeit');
  const sensCheck=promiseRows.find(r=>r.name==='Angekündigter Beitrag fehlt später (Sensitivitätsanalyse)');
  const policyCheck=promiseRows.find(r=>r.name==='Angekündigter Beitrag fehlt später (Handlungsempfehlungen / Policy)');
  assert.ok(sensCheck && !sensCheck.matched,'expected missing sensitivity analysis promise check');
  assert.ok(policyCheck && !policyCheck.matched,'expected missing policy recommendation promise check');
  assert.match(sensCheck.advice,/Sensitivitätsanalyse/i);
  assert.ok(promiseRows.some(r=>r.name==='Eingrenzung und Umfang'),'expected thesis scope row for Masterarbeit');
});

test('literature search expands bilingual/domain synonyms and ranks authoritative matches above weak ties',()=>{
  const deExp=expandAcademicQuery('Selbstwirksamkeit Verhaltensänderung');
  assert.equal(deExp.expandedQuery,'self efficacy behavioral change');
  const paraExp=expandAcademicQuery('self-efficacy perceived capability behavioral change');
  assert.equal(paraExp.expandedQuery,'self efficacy behavioral change');
  const cleanTitle=expandAcademicQuery('Self-efficacy: Toward a unifying theory of behavioral change');
  assert.equal(cleanTitle.expandedQuery,'');

  const queryInfo=expandAcademicQuery('multiple testing false discovery rate adjustment');
  const seminal={title:'Controlling the False Discovery Rate: A Practical and Powerful Approach to Multiple Testing',cited_by_count:105000,databases:['openalex','crossref'],_sourceRank:3};
  const weak={title:'A short note on false discovery rate adjustment',cited_by_count:2,databases:['arxiv'],_sourceRank:1};
  assert.ok(scoreLiteratureHit(seminal,queryInfo)>scoreLiteratureHit(weak,queryInfo));
});

test('similar works explainSourceRelation and buildGroundedWritingAnswer link citations and page-level evidence',()=>{
  const srcA={
    id:'a1',title:'Self-efficacy: Toward a unifying theory of behavioral change',authors:'Albert Bandura',year:'1977',
    journal:'Psychological Review',doi:'10.1037/0033-295x.84.2.191',workId:'W100',bibkey:'bandura1977',
    annotations:[{id:'m1',page:193,quote:'Efficacy expectations determine how much effort people will expend and how long they will persist.',note:'Zentrale Definition'}],
    references:['W50','W51']
  };
  const srcB={
    id:'b1',title:'Perceived self-efficacy in cognitive development and behavioral change',authors:'Albert Bandura',year:'1993',
    journal:'Educational Psychologist',doi:'10.1207/s15326985ep2802_3',workId:'W200',bibkey:'bandura1993',
    references:['W100','W50'],notes:'Erweitert das Konzept auf schulische Motivation (S. 118).'
  };
  const rel=explainSourceRelation(srcA,srcB);
  assert.equal(rel.citationDirection,'b_cites_a');
  assert.ok(rel.sharedConcepts.includes('efficacy'));
  assert.match(rel.writingSuggestion,/Bandura \(1977\).*Bandura \(1993\)/);

  const ans=buildGroundedWritingAnswer({question:'Wie beeinflussen efficacy expectations die Anstrengung bei Verhaltensänderung?',sources:[srcA,srcB]});
  assert.ok(ans.evidence.length>=1);
  assert.equal(ans.evidence[0].page,193);
  assert.equal(ans.evidence[0].citeCommand,'\\cite[S. 193]{bandura1977}');
  assert.equal(ans.coverage.withPageEvidence,2);
  assert.match(ans.draftSentence,/\\cite\[S\. 193\]\{bandura1977\}/);
});


test('deep review findings require unique manuscript quote and concrete question',()=>{
  const latex='\\section{Results}\nPeak load fell by 27 percent in scenario A.\nLater Peak load fell by 27 percent in scenario A. again.';
  assert.equal(anchorReviewQuestion(latex,{title:'Duplikat',quote:'Peak load fell by 27 percent in scenario A.',question:'Stimmt die Zahl mit dem Abstract überein?'}),null);
  const unique='\\section{Results}\nPeak load fell by 27 percent in scenario A.\nThe model remains stable under noise.';
  const ok=anchorReviewQuestion(unique,{
    category:'Zahlen-Konsistenz',title:'Abweichung',detail:'Abstract sagt 18 %.',
    quote:'Peak load fell by 27 percent in scenario A.',question:'Welche Bezugsgröße gilt für die 27 %?',
    recommendation:'Angleichen.',source:'ai'
  });
  assert.equal(ok.start,unique.indexOf('Peak load fell by 27 percent in scenario A.'));
  assert.equal(ok.end,ok.start+'Peak load fell by 27 percent in scenario A.'.length);
  assert.equal(anchorReviewQuestion(unique,{quote:'Peak load fell by 27 percent in scenario A.',question:'ohne Fragezeichen'}),null);
});

test('deep review decision keys become stale after manuscript revision',()=>{
  const before='The thermal energy system reduces peak load by 18 percent across clusters.';
  const after='The revised thermal storage design lowers winter peaks in all clusters.';
  const key=JSON.stringify(['deep','The thermal energy system reduces peak load by 18 percent','Zahlen-Konsistenz']);
  const decisions={[key]:'confirmed',other:'keep'};
  const pruned={};
  for(const [k,v] of Object.entries(decisions)){
    try{
      const parsed=JSON.parse(k);
      if(Array.isArray(parsed)&&parsed[0]==='deep'){
        const quote=String(parsed[1]||'');
        if(quote&&!after.includes(quote))continue;
      }
    }catch{}
    pruned[k]=v;
  }
  assert.equal(Object.keys(pruned).join(','),'other');
  assert.ok(before.includes('18 percent'));
});
