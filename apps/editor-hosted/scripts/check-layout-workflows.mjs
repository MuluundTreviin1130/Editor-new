import assert from 'node:assert/strict';
import JSZip from 'jszip';
import {Document,Packer,Header,Footer,Paragraph} from 'docx';
import {PDFDocument} from 'pdf-lib';

// Called by check-editor-workflows with --layouts. The caller owns an isolated project.
export async function checkLayoutWorkflows(page,project,base){
  const api=async(path,payload)=>{
    const res=await fetch(base+path+(path.includes('?')?'&':'?')+'doc='+project,{method:'POST',headers:{'Content-Type':'application/json','X-Editor-Action':'test-layout'},body:JSON.stringify(payload)});
    if(!res.ok)throw Error(path+' · '+res.status+' · '+(await res.text()).slice(0,250));return res;
  };
  const text='\\documentclass{article}\n\\title{Layoutprobe}\\author{Testperson}\\begin{document}\\maketitle\\section{Einleitung}Anfang.\\section{Ergebnisse}Abschluss.\\end{document}';
  await page.locator('[data-tab="Layout"]').click();
  await page.getByRole('button',{name:'Verlagsvorlagen',exact:true}).click();
  const catalog=page.locator('#template-dialog');await catalog.locator('select').first().selectOption('article-1col');
  const native=page.waitForResponse(r=>r.url().includes('/project/template-test')&&r.request().method()==='POST',{timeout:100000});
  await catalog.getByRole('button',{name:/Test-PDF mit Formel/}).click();const res=await native;
  if(!res.ok())throw Error('Native Testvorschau: '+(await res.text()).slice(0,250));
  const result=await res.json();assert.ok(result.pages>0);assert.ok(result.engine);assert.equal(result.warnings.length,0);
  await catalog.getByRole('link',{name:'Test-PDF öffnen'}).waitFor();await page.keyboard.press('Escape');
  const current=await (await api('/project/template-preview',{template:'article-1col',text})).json();
  const download=await fetch(base+'/project/template.pdf?'+new URLSearchParams({v:current.token,doc:project}));
  assert.equal(download.status,200);assert.ok((await PDFDocument.load(await download.arrayBuffer())).getPageCount()>0);
  const bytes=await Packer.toBuffer(new Document({sections:[{properties:{page:{margin:{left:1050}}},headers:{default:new Header({children:[new Paragraph('Kopfzeile')]})},footers:{default:new Footer({children:[new Paragraph('Fußzeile')]})},children:[new Paragraph('Vorlage ohne Manuskript')]}]}));
  const dotx=await JSZip.loadAsync(bytes),types=dotx.file('[Content_Types].xml');
  dotx.file('[Content_Types].xml',(await types.async('string')).replace('wordprocessingml.document.main+xml','wordprocessingml.template.main+xml'));
  async function importFromUi(name,buffer){
    await page.locator('#custom-layouts-dd').click();
    const choose=page.waitForEvent('filechooser');await page.getByText('Vorlage importieren',{exact:true}).last().click();
    await (await choose).setFiles({name,mimeType:'application/octet-stream',buffer});
    const dialog=page.getByRole('dialog',{name,exact:true});await dialog.waitFor();return dialog;
  }
  const word=await importFromUi('test.dotx',await dotx.generateAsync({type:'nodebuffer'}));
  await word.getByRole('button',{name:'Vorschau vergleichen'}).click();
  await word.locator('.layout-diff canvas').first().waitFor({timeout:95000});
  await word.getByRole('button',{name:'Für Word-Export verwenden'}).click();
  await word.getByText('Als Word-Layout für dieses Projekt gespeichert.').waitFor();
  const exported=await JSZip.loadAsync(await (await api('/project/export-docx',{text})).arrayBuffer());
  assert.match(await exported.file('word/document.xml').async('string'),/Ergebnisse/);
  assert.match(await exported.file('word/header1.xml').async('string'),/Kopfzeile/);
  await word.getByRole('button',{name:'Schließen',exact:true}).click();
  const form=await PDFDocument.create(),cover=form.addPage([340,480]);form.getForm().createTextField('Titel').addToPage(cover,{x:20,y:280});const formBytes=Buffer.from(await form.save());
  const formDialog=await importFromUi('formular.pdf',formBytes);
  await formDialog.locator('textarea').fill('Ausgefüllter Titel');
  const filled=page.waitForResponse(r=>r.url().includes('/project/layout/pdf')&&r.request().method()==='POST');
  await formDialog.getByRole('button',{name:'PDF herunterladen'}).click();
  assert.equal((await PDFDocument.load(await (await filled).body())).getForm().getTextField('Titel').getText(),'Ausgefüllter Titel');
  await formDialog.getByRole('button',{name:'Schließen',exact:true}).click();
  const blank=await PDFDocument.create();blank.addPage([340,480]);const staticDialog=await importFromUi('hintergrund.pdf',Buffer.from(await blank.save()));
  await staticDialog.getByRole('button',{name:'Textfeld auf Seite platzieren'}).click();
  await staticDialog.locator('textarea').fill('Vergleich');
  await staticDialog.getByRole('button',{name:'Vorschau vergleichen'}).click();
  await staticDialog.getByText(/erste Abweichung/).waitFor({timeout:30000});
  await staticDialog.getByRole('button',{name:'Schließen',exact:true}).click();
  console.log('Katalog-Test-PDF und Download, DOTX-Import und Word-Export, Formular-PDF und statischer PDF-Vergleich geprüft.');
}
