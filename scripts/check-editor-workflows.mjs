import {chromium} from 'playwright-core';
import {spawn} from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import {fileURLToPath} from 'node:url';
const cwd=fileURLToPath(new URL('../',import.meta.url));
const root=await fs.mkdtemp(path.join(os.tmpdir(),'manuscript-workflow-test-'));
const probe=net.createServer();await new Promise(resolve=>probe.listen(0,'127.0.0.1',resolve));
const port=probe.address().port;await new Promise(resolve=>probe.close(resolve));
const base='http://127.0.0.1:'+port;
const server=spawn(process.execPath,['server.js'],{cwd,env:{...process.env,HOST:'127.0.0.1',APP_PORT:String(port),MANUSCRIPT_PROJECTS_DIR:root},stdio:['ignore','ignore','pipe']});
server.stderr.on('data',d=>process.stderr.write(d));
let browser;
try{
  for(let i=0;i<100;i++){try{if((await fetch(base+'/health')).ok)break;}catch{}await new Promise(r=>setTimeout(r,150));}
  const proj=await fetch(base+'/project/new',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name:'Funktionstest',tex:'\\documentclass{article}\n\\begin{document}\n\\section{Einleitung}\nEine Beobachtung.\n\\section{Ergebnisse}\nBeitrag.\n\\end{document}'})}).then(r=>r.json());
  const url=base+'/?ansicht=manuskript&doc='+proj.project+'&mode=word';
  browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--disable-dev-shm-usage']});
  const page=await browser.newPage({viewport:{width:1440,height:950}});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));

  await page.addInitScript(()=>{localStorage.setItem('shell-header-pinned','1');localStorage.setItem('shell-ribbon-pinned','1');});
  await page.goto(url);await page.locator('#tab-row [data-tab="Planen"]').waitFor({state:'attached',timeout:12000});
  console.log('tabs',await page.locator('#tab-row [role=tab]').allTextContents());
  const press=async(sel)=>page.locator(sel).first().click();
  await press('[data-tab="Planen"]');
  await page.getByRole('button',{name:'Material ordnen'}).click();
  await page.getByRole('textbox',{name:'Beobachtung oder Kernaussage'}).fill('Die Karte bleibt erhalten.');
  await page.getByRole('button',{name:'Karte hinzufügen'}).click();await page.locator('.material-card').waitFor();
  await page.getByRole('button',{name:'Absatzentwurf übernehmen'}).click();
  await page.waitForFunction(()=>document.querySelector('#source').value.includes('Die Karte bleibt erhalten.'));
  await page.locator('dialog[open] header button').click();
  await press('[data-tab="Recherchieren"]');
  await page.getByRole('button',{name:'Literatur suchen',exact:true}).first().click();
  const lit=page.locator('#literature-dialog');
  await lit.getByRole('searchbox',{name:'Suchbegriff'}).fill('Energiegemeinschaft');
  await lit.getByRole('tab',{name:'Erweiterte Suche',exact:true}).click();
  await lit.getByRole('tab',{name:'Datenbanken & Zugang',exact:true}).click();
  await lit.getByRole('tab',{name:'Suche & Treffer',exact:true}).click();
  if(await lit.getByRole('searchbox',{name:'Suchbegriff'}).inputValue()!=='Energiegemeinschaft')throw Error('Suchbegriff verloren');
  await page.route('**/literature/search**',route=>route.fulfill({json:{hits:[{title:'Energy communities study',workId:'W1',authors:'A. Autor',year:'2024',doi:'10.1234/qa',countries:['AT'],keywords:['Energy'],journal:'Demo',database:'crossref',databases:['crossref']}],databases:[{id:'crossref',label:'Crossref',status:'ok',count:1,queried:true}],page:1}}));
  await lit.getByRole('button',{name:'Suchen',exact:true}).click();await lit.locator('.lit-card').first().waitFor();
  await lit.getByRole('button',{name:'Geladene Treffer ins Review übernehmen'}).click();await page.waitForTimeout(300);
  await lit.getByRole('button',{name:'Schließen',exact:true}).click();
  console.log('Recherchewechsel mit Suchzustand OK');
  await page.getByRole('button',{name:'Literaturreview',exact:true}).click();
  const review=page.getByRole('dialog',{name:'Literaturreview und Bibliometrie'});
  await review.getByRole('combobox',{name:'Screening-Entscheidung'}).selectOption('include');
  await review.getByRole('button',{name:'Entscheidung und Evidenz speichern'}).click();
  await review.getByRole('tab',{name:'PRISMA'}).click();
  if(!await review.locator('svg').textContent().then(s=>s.includes('Eingeschlossene Studien · 1')))throw Error('PRISMA-Summe falsch');
  await review.getByRole('tab',{name:'Bibliometrie'}).click();
  await review.getByRole('combobox',{name:'Analyse'}).selectOption('countries');
  await review.locator('svg path[role=button]').first().waitFor();
  await review.getByRole('button',{name:'Schließen'}).click();
  await press('[data-tab="Einfügen"]');
  await page.getByRole('button',{name:'Graphical Abstract',exact:true}).click();
  const graphic=page.getByRole('dialog',{name:'Graphical Abstract und Schema'});
  await graphic.getByRole('textbox',{name:'Beschriftung',exact:true}).fill('Systemgrenze');
  await graphic.getByRole('button',{name:'Entwurf speichern'}).click();
  const pdfResponse=page.waitForResponse(r=>r.url().includes('/graphics/pdf'));
  await graphic.getByRole('button',{name:'PDF',exact:true}).click();
  if((await (await pdfResponse).body()).subarray(0,4).toString()!=='%PDF')throw Error('Grafik-PDF fehlt');
  await graphic.getByRole('button',{name:'Ins Manuskript einfügen'}).click();
  await page.waitForFunction(()=>document.querySelector('#source').value.includes('fig:graphic-'));
  await graphic.getByRole('button',{name:'Schließen'}).click();
  console.log('Review, PRISMA-Zählung, Weltkarte, Grafik speichern, PDF und Manuskript-Einfügung OK');
  await press('[data-tab="Ansicht"]');

  if(process.argv.includes('--layouts')){const {checkLayoutWorkflows}=await import('./check-layout-workflows.mjs');await checkLayoutWorkflows(page,proj.project,base);}
  await page.setViewportSize({width:390,height:844});
  if(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth))throw Error('Horizontaler Überlauf bei 390 Pixeln.');
  if(errors.length)throw Error(errors.join('\n'));
  console.log('Navigation bei 1440 und 390 Pixeln geprüft.');
}finally{
  await browser?.close();if(server.exitCode===null && !server.signalCode){const closed=new Promise(resolve=>server.once('exit',resolve));server.kill('SIGKILL');await closed;}
  await fs.rm(root,{recursive:true,force:true});
}
