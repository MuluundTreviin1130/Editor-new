// Dialogs of the shell: title page, abbreviations, cross reference, export,
// cloud folder, journal templates and the build log.
// Each dialog changes only the part of the LaTeX text that it is about.
import {showDocumentLayout,savedLayouts} from './layout_import.mjs';
import * as tex from './latexsource.mjs';
import {el,button,post,get} from './shell.mjs';

function sheet(id,title){
  document.getElementById(id)?.remove();
  const body=el('div'),status=el('p',{class:'muted',role:'status'}),actions=el('div',{class:'actions'});
  const heading=el('h2',{text:title,class:'ws-dialog-title'});
  const dialog=el('dialog',{id,tabindex:'-1'},heading,body,status,actions);
  document.body.append(dialog);
  dialog.addEventListener('close',()=>dialog.remove());
  return {
    dialog,body,status,actions,
    open(){
      try{window.getSelection?.()?.removeAllRanges?.();}catch{}
      dialog.showModal();
      requestAnimationFrame(()=>{
        try{window.getSelection?.()?.removeAllRanges?.();}catch{}
        if(!dialog.querySelector('input:not([type="hidden"]),textarea,select')?.matches(':focus')){
          dialog.focus({preventScroll:true});
        }
      });
    },
    close(){dialog.close();},
  };
}
const field=(label,control,wide=false)=>el('label',{class:wide?'wide':''},label,control);

// A list of proposals under an input. Nothing is taken over without a click.
function suggest(input,load,show,pick){
  const box=el('div',{class:'suggest',hidden:true,style:'top:100%;left:0'});
  const host=input.parentElement;
  host.style.position='relative';host.append(box);
  let timer,ticket=0;
  const close=()=>{box.hidden=true;};
  input.addEventListener('input',()=>{
    clearTimeout(timer);
    const query=input.value.trim();
    if(query.length<2){close();return;}
    timer=setTimeout(async()=>{
      const mine=++ticket;
      let rows=[];
      try{rows=await load(query);}catch{}
      if(mine!==ticket||document.activeElement!==input)return;
      box.replaceChildren(...rows.slice(0,8).map(row=>{
        const [main,sub]=show(row);
        const choice=button(main,()=>{pick(row);close();});
        choice.onmousedown=event=>event.preventDefault();
        if(sub)choice.append(el('small',{text:sub}));
        return choice;
      }));
      box.hidden=!rows.length;
    },250);
  });
  input.addEventListener('blur',()=>setTimeout(close,150));
  input.addEventListener('keydown',event=>{
    if(box.hidden)return;
    if(event.key==='Escape'){event.preventDefault();event.stopPropagation();close();}
    if(event.key==='ArrowDown'){event.preventDefault();box.querySelector('button')?.focus();}
  });
}

export function installDialogs(api){
  const {editor,shared,hint,setSource,wordMode}=api;
  const $=selector=>document.querySelector(selector);
  const editorProjectUrl=project=>'/editor?ansicht=manuskript&doc='+encodeURIComponent(project)+(wordMode()?'&mode=word':'');

  function createCloudImportPanel({
    statusEl,
    githubSync=false,
    includeGdrive=false,
    heading='Aus der Cloud holen',
    intro='Nextcloud, Dropbox und OneDrive. Die Datei wird als neues Projekt geöffnet.',
    onImported,
  }={}){
    const wrap=el('section',{class:'cloud-import-panel'});
    const providers=el('div',{class:'tools cloud-import-providers'});
    const list=el('div',{class:'drive-list'},el('p',{class:'muted',text:'Verbundene Clouds werden geladen …'}));
    const extra=el('div');
    let provider='';
    let folder='';
    let stack=[];
    let connected={};
    let gdriveMod=null;
    let unsubDrive=null;
    const setStatus=msg=>{if(statusEl)statusEl.textContent=msg||'';};
    const markProviders=()=>{
      providers.querySelectorAll('button[data-provider]').forEach(btn=>{
        btn.classList.toggle('primary',btn.dataset.provider===provider);
      });
    };
    const finishImport=done=>{
      if(done?.message){try{sessionStorage.setItem('manuscript-cloud-notice',done.message);}catch{}}
      onImported?.(done);
    };
    const openServerFile=async(entry,sync)=>{
      setStatus((sync?'Öffne und synchronisiere ':'Öffne ')+entry.name+' …');
      if(api.isDirty())await api.saveAll();
      const done=await post('/cloud/import',{provider,path:entry.path,id:entry.id,name:entry.name,syncGithub:Boolean(sync)},'cloud-import');
      finishImport(done);
    };
    const paintServerFiles=async()=>{
      if(!provider||provider==='gdrive')return;
      list.replaceChildren(el('p',{class:'muted',text:'Ordner wird geladen …'}));
      extra.replaceChildren();
      try{
        const data=await get('/cloud/files?provider='+encodeURIComponent(provider)+'&folder='+encodeURIComponent(folder));
        const entries=data.entries||[];
        const rows=[];
        if(stack.length){
          rows.push(el('div',{class:'drive-row'},button('Übergeordneten Ordner',()=>{
            folder=stack.pop()||'';
            paintServerFiles();
          })));
        }
        if(!entries.length)rows.push(el('p',{class:'muted',text:'Keine Manuskripte in diesem Ordner.'}));
        if(data.truncated)rows.push(el('p',{class:'muted',text:'In diesem Ordner liegen noch weitere Dateien. Die Liste zeigt die ersten Manuskripte.'}));
        for(const entry of entries){
          if(entry.folder){
            rows.push(el('div',{class:'drive-row'},
              el('div',{class:'drive-meta'},el('strong',{text:entry.name})),
              button('Öffnen',()=>{stack.push(folder);folder=entry.path||entry.id;paintServerFiles();})));
            continue;
          }
          const actions=[button('Öffnen',()=>openServerFile(entry,false).catch(error=>setStatus(error.message)))];
          if(githubSync){
            actions.push(button('Öffnen + GitHub',()=>openServerFile(entry,true).catch(error=>setStatus(error.message)),{class:'primary'}));
          }
          rows.push(el('div',{class:'drive-row'},
            el('div',{class:'drive-meta'},
              el('strong',{text:entry.name}),
              el('span',{class:'muted',text:entry.kind||''})),
            ...actions));
        }
        list.replaceChildren(...rows);
      }catch(error){
        list.replaceChildren(el('p',{class:'muted',text:error.message}));
      }
    };
    const readBlobAsDataUrl=blob=>new Promise((resolve,reject)=>{
      const reader=new FileReader();
      reader.onerror=()=>reject(new Error('Datei konnte nicht gelesen werden.'));
      reader.onload=()=>resolve(String(reader.result||''));
      reader.readAsDataURL(blob);
    });
    const paintGdriveFiles=async(term='')=>{
      if(!gdriveMod)return;
      extra.replaceChildren();
      list.replaceChildren(el('p',{class:'muted',text:'Dateien werden aus Google Drive geladen …'}));
      try{
        const files=await gdriveMod.listDriveFiles(term);
        if(!files.length){
          list.replaceChildren(el('p',{class:'muted',text:'Keine passenden Dateien in Google Drive gefunden.'}));
          return;
        }
        list.replaceChildren(...files.slice(0,20).map(file=>{
          const isDoc=file.mimeType==='application/vnd.google-apps.document';
          const ext=isDoc?'Google Doc':(file.name.split('.').pop()||'Datei').toUpperCase();
          const when=file.modifiedTime?new Date(file.modifiedTime).toLocaleDateString('de-AT',{day:'2-digit',month:'2-digit',year:'2-digit'}):'';
          const openDrive=async(sync)=>{
            setStatus((sync?'Öffne und synchronisiere ':'Öffne ')+file.name+' …');
            if(api.isDirty())await api.saveAll();
            const downloaded=await gdriveMod.downloadDriveFile(file);
            const dataUrl=await readBlobAsDataUrl(downloaded.blob);
            const baseName=downloaded.name.replace(/\.[^.]+$/,'');
            const uploaded=await post('/project/upload',{name:baseName,files:[{name:downloaded.name,base64:dataUrl}]},'upload-project');
            let notice='Geöffnet.';
            if(sync){
              try{
                const pushed=await post('/github/push',{message:'Import aus Google Drive: '+baseName},'github-push');
                notice=pushed.repository?'Nach GitHub synchronisiert.':'Geöffnet.';
              }catch(error){
                notice=error.message||'Geöffnet. GitHub-Sync steht noch nicht.';
              }
            }
            finishImport({...uploaded,message:notice});
          };
          const actions=[button('Öffnen',()=>openDrive(false).catch(error=>setStatus(error.message)))];
          if(githubSync){
            actions.push(button('Öffnen + GitHub',()=>openDrive(true).catch(error=>setStatus(error.message)),{class:'primary'}));
          }
          return el('div',{class:'drive-row'},
            el('div',{class:'drive-meta'},
              el('strong',{text:file.name}),
              el('span',{class:'muted',text:[ext,when].filter(Boolean).join(' · ')})),
            ...actions);
        }));
      }catch(error){
        list.replaceChildren(el('p',{class:'muted',text:error.message}));
      }
    };
    const showGdriveSignedOut=async()=>{
      extra.replaceChildren();
      list.replaceChildren(el('p',{class:'muted',text:'Google Drive ist in diesem Browser noch nicht angemeldet.'}));
      if(!gdriveMod){
        extra.append(el('p',{class:'muted',text:'Google Drive wird geladen …'}));
        return;
      }
      extra.append(gdriveMod.createGoogleSignInButton(async()=>{
        setStatus('Google-Anmeldung läuft …');
        try{
          await gdriveMod.signInGoogleDrive();
          setStatus('Mit Google Drive verbunden.');
          paintGdriveFiles();
        }catch(error){setStatus(error.message);}
      }));
    };
    const selectProvider=async key=>{
      provider=key;
      folder='';
      stack=[];
      markProviders();
      extra.replaceChildren();
      if(key==='gdrive'){
        if(!gdriveMod){
          list.replaceChildren(el('p',{class:'muted',text:'Google Drive wird geladen …'}));
          try{
            gdriveMod=await import('/writing/gdrive.mjs');
            const ready=await gdriveMod.initGoogleDrive();
            if(!ready?.configured){
              list.replaceChildren(el('p',{class:'muted',text:ready?.reason||'Google Drive OAuth ist hier nicht eingerichtet.'}));
              return;
            }
            unsubDrive=gdriveMod.subscribeDriveAuth(state=>{
              if(provider!=='gdrive')return;
              if(state?.signedIn)paintGdriveFiles();
              else showGdriveSignedOut();
            });
          }catch(error){
            list.replaceChildren(el('p',{class:'muted',text:error.message||'Google Drive konnte nicht geladen werden.'}));
            return;
          }
        }
        const state=gdriveMod.getDriveAuthState();
        if(state?.signedIn)paintGdriveFiles();
        else showGdriveSignedOut();
        return;
      }
      if(!connected[key]){
        const labels={nextcloud:'Nextcloud',dropbox:'Dropbox',onedrive:'OneDrive'};
        list.replaceChildren(
          el('p',{class:'muted',text:(labels[key]||key)+' ist noch nicht verbunden.'}),
          button('Verbindungen öffnen',()=>window.manuscriptShell?.openConnectionsHub?.('cloud'))
        );
        return;
      }
      paintServerFiles();
    };
    const addProviderButton=(key,label,isOn)=>{
      const btn=button(label,()=>selectProvider(key),{class:isOn?'':'quiet'});
      btn.dataset.provider=key;
      providers.append(btn);
      return btn;
    };
    get('/api/connections?origin='+encodeURIComponent(window.location.origin)).then(conn=>{
      const cloud=conn.cloud||{};
      connected={
        nextcloud:Boolean(cloud.nextcloud?.connected),
        dropbox:Boolean(cloud.dropbox?.connected),
        onedrive:Boolean(cloud.onedrive?.connected),
      };
      providers.replaceChildren();
      addProviderButton('nextcloud','Nextcloud',connected.nextcloud);
      addProviderButton('dropbox','Dropbox',connected.dropbox);
      addProviderButton('onedrive','OneDrive',connected.onedrive);
      if(includeGdrive)addProviderButton('gdrive','Google Drive',Boolean(cloud.gdrive?.configured));
      const live=[['nextcloud','Nextcloud'],['dropbox','Dropbox'],['onedrive','OneDrive']].filter(([key])=>connected[key]);
      if(!live.length){
        list.replaceChildren(
          el('p',{class:'muted',text:includeGdrive
            ?'Noch kein Nextcloud-, Dropbox- oder OneDrive-Konto. Google Drive kannst du direkt wählen.'
            :'Noch kein Cloud-Konto verbunden. Unter Verbindungen Nextcloud, Dropbox oder OneDrive einrichten.'}),
          button('Verbindungen öffnen',()=>window.manuscriptShell?.openConnectionsHub?.('cloud'))
        );
        return;
      }
      if(live.length===1)selectProvider(live[0][0]);
      else list.replaceChildren(el('p',{class:'muted',text:'Wähle Nextcloud, Dropbox oder OneDrive.'}));
    }).catch(error=>{
      list.replaceChildren(el('p',{class:'muted',text:error.message}));
    });
    wrap.append(
      el('h3',{text:heading}),
      el('p',{class:'muted',text:includeGdrive
        ?intro.replace(/Nextcloud, Dropbox und OneDrive/,'Nextcloud, Dropbox, OneDrive und Google Drive')
        :intro}),
      providers,
      extra,
      list
    );
    return {
      node:wrap,
      destroy(){if(unsubDrive)unsubDrive();},
    };
  }

  // ------------------------------------------------------------ title page
  function titlePage(){
    const source=editor.value,front=tex.readFront(source);
    const view=sheet('front-dialog','Titelblatt');
    const title=el('textarea',{rows:2}),journal=el('input',{type:'text',autocomplete:'off'});
    const abstract=el('textarea',{rows:6}),keywords=el('input',{type:'text'});
    title.value=front.values.title;journal.value=tex.texToPlain(front.values.journal);
    abstract.value=front.values.abstract;keywords.value=front.values.keywords;
    title.disabled=!front.title;abstract.disabled=!front.abstract;keywords.disabled=!front.keyword;
    const grid=el('div',{class:'grid2'},field('Titel',title,true),field('Zeitschrift',journal,true));
    suggest(journal,async query=>(await get('/svc/journals?q='+encodeURIComponent(query))).journals||[],
      row=>[row.title,row.publisher||''],row=>{journal.value=row.title;});
    const people=el('div');
    const cards=[];
    const PROFILE_KEY='manuscript.authorProfile.v1';
    const loadProfile=()=>{try{return JSON.parse(localStorage.getItem(PROFILE_KEY)||'null');}catch{return null;}};
    function addCard(person,origin){
      const input=(value,type='text',ac='off')=>{const node=el('input',{type,autocomplete:ac});node.value=value||'';return node;};
      const f={name:input(person.name,'text','name'),email:input(person.email,'email','email'),orcid:input(person.orcid,'text','off'),org:input(person.org,'text','organization'),
        dept:input(person.dept,'text','organization-title'),city:input(person.city,'text','address-level2'),country:input(person.country,'text','country-name'),corr:el('input',{type:'checkbox'})};
      f.corr.checked=Boolean(person.corr);
      f.orcid.placeholder='0000-0000-0000-0000';
      const found=el('div',{class:'pick',hidden:true});
      const card=el('fieldset',{class:'author-card'},el('legend',{text:'Autor'}));
      const entry={f,origin,card};
      const fill=row=>{for(const key of ['name','email','orcid','org','dept','city','country'])if(row[key])f[key].value=row[key];};
      const fillProfile=button('Mein Profil einfügen',()=>{
        const saved=loadProfile();
        if(!saved){view.status.textContent='Noch kein Profil gespeichert. Trage deine Daten ein und klicke auf „Als Profil merken“.';return;}
        fill(saved);
        view.status.textContent='Gespeichertes Autorenprofil eingefügt.';
      },{class:'quiet',title:'Eigene gespeicherte Autorendaten automatisch ausfüllen'});
      const saveProfile=button('Als Profil merken',()=>{
        const prof={name:f.name.value.trim(),email:f.email.value.trim(),orcid:f.orcid.value.trim(),org:f.org.value.trim(),dept:f.dept.value.trim(),city:f.city.value.trim(),country:f.country.value.trim()};
        if(!prof.name){view.status.textContent='Bitte zuerst mindestens deinen Namen eintragen.';return;}
        localStorage.setItem(PROFILE_KEY,JSON.stringify(prof));
        view.status.textContent='Profil für die Ausfüllhilfe gespeichert.';
      },{class:'quiet',title:'Diese Autorendaten für zukünftige Manuskripte als Ausfüllhilfe merken'});
      const copyPrev=button('Einrichtung vom 1. Autor',()=>{
        const first=cards[0];
        if(!first||first===entry){view.status.textContent='Bitte zuerst die Einrichtung beim ersten Autor ausfüllen.';return;}
        for(const key of ['org','dept','city','country'])f[key].value=first.f[key].value;
        view.status.textContent='Einrichtung, Abteilung, Stadt und Land vom 1. Autor übernommen.';
      },{class:'quiet',title:'Einrichtung und Adresse vom ersten Autor übernehmen'});
      const searchOrcid=button('ORCID suchen',async()=>{
        const name=f.name.value.trim();
        if(name.length<3){view.status.textContent='Bitte zuerst den Namen eintragen.';return;}
        found.hidden=false;found.replaceChildren(el('span',{class:'muted',text:'Suche bei ORCID …'}));
        try{
          const rows=(await get('/svc/orcid?q='+encodeURIComponent(name))).people||[];
          found.replaceChildren(...(rows.length?rows.map(row=>{
            const choice=button(row.name+' · '+row.orcid,()=>{f.orcid.value=row.orcid;if(!f.email.value&&row.email)f.email.value=row.email;found.hidden=true;});
            choice.append(el('small',{text:(row.places||[]).join(' · ')||'ohne öffentliche Angabe zur Einrichtung'}));
            return choice;
          }):[el('span',{class:'muted',text:'Zu diesem Namen gibt es bei ORCID keinen öffentlichen Eintrag.'})]));
        }catch(error){found.replaceChildren(el('span',{class:'muted',text:error.message}));}
      },{title:'Zeigt alle Personen dieses Namens. Du wählst die richtige aus.'});
      const remove=button('Autor entfernen',()=>{cards.splice(cards.indexOf(entry),1);card.remove();});
      card.append(el('div',{class:'grid2'},field('Name',f.name),field('E-Mail',f.email),field('ORCID',f.orcid),
        field('Einrichtung',f.org),field('Abteilung oder Adresse',f.dept),field('Stadt',f.city),field('Land',f.country)),
        found,el('div',{class:'tools'},el('label',{},f.corr,' Korrespondenzautor'),fillProfile,saveProfile,cards.length?copyPrev:null,searchOrcid,remove));
      f.corr.onchange=()=>{if(f.corr.checked)for(const other of cards)if(other!==entry)other.f.corr.checked=false;};
      // Authors that were used before fill the whole card.
      suggest(f.name,async query=>(await get('/svc/people?q='+encodeURIComponent(query))).people||[],
        row=>[row.name,[row.org,row.city].filter(Boolean).join(', ')],fill);
      suggest(f.org,async query=>(await get('/svc/institutions?q='+encodeURIComponent(query))).institutions||[],
        row=>[row.name,[row.dept,row.city,row.country].filter(Boolean).join(', ')],
        row=>{f.org.value=row.name;if(row.city)f.city.value=row.city;if(row.country)f.country.value=row.country;if(row.dept&&!f.dept.value)f.dept.value=row.dept;});
      cards.push(entry);people.append(card);
      return entry;
    }
    if(front.els)front.people.forEach((person,index)=>addCard(person,index));
    const addAuthor=button('Weiteren Autor',()=>addCard({},undefined).f.name.focus());
    view.body.append(grid,el('h3',{text:'Autorinnen und Autoren'}),
      front.els?people:el('p',{class:'muted',text:'Autoren lassen sich hier bearbeiten, wenn das Manuskript die Elsevier-Vorlage (elsarticle mit frontmatter) nutzt. In anderen Vorlagen stehen sie im LaTeX-Text.'}),
      front.els?addAuthor:null,
      el('div',{class:'grid2'},field('Kurzfassung',abstract,true),field('Schlagwörter, mit Komma getrennt',keywords,true)),
      el('p',{class:'muted',text:'LaTeX-Befehle in Titel und Kurzfassung bleiben erhalten. Geändert wird nur, was du hier änderst.'}));
    view.actions.append(button('Übernehmen',async()=>{
      const next={title:title.value,journal:journal.value,abstract:abstract.value,keywords:keywords.value,
        people:cards.map(({f,origin})=>({origin,name:f.name.value,email:f.email.value.trim(),orcid:f.orcid.value.trim(),org:f.org.value.trim(),
          dept:f.dept.value.trim(),city:f.city.value.trim(),country:f.country.value.trim(),corr:f.corr.checked}))};
      const bad=next.people.find(person=>person.orcid&&!/^\d{4}-\d{4}-\d{4}-\d{3}[\dXx]$/.test(person.orcid));
      if(bad){view.status.textContent='Die ORCID von '+(bad.name||'einem Autor')+' hat nicht die Form 0000-0000-0000-0000.';return;}
      if(editor.value!==source){view.status.textContent='Der Text wurde inzwischen geändert. Bitte das Titelblatt neu öffnen.';return;}
      let result;
      try{result=tex.writeFront(source,next);}catch(error){view.status.textContent='Das Titelblatt konnte nicht geschrieben werden: '+error.message;return;}
      view.close();
      const changed=await setSource(result);
      post('/svc/people',{people:next.people.filter(person=>person.name.trim()).map(({origin,corr,...person})=>person)}).catch(()=>{});
      hint(changed?'Titelblatt übernommen.':'Am Titelblatt wurde nichts geändert.');
    }),button('Abbrechen',()=>view.close()));
    view.open();
  }
  const frontOpen=$('#front-open');
  if(frontOpen)frontOpen.onclick=titlePage;
  // The old dialog is replaced as a whole.
  document.querySelector('dialog#front-dialog')?.remove();

  // ------------------------------------------------------------ abbreviations
  const ABBR_BLOCK=/\\section\*\{([^{}]*(?:Abbreviations|Abkürzungen|Abk\\"urzungen|Abkürzungsverzeichnis|Nomenclature)[^{}]*)\}\s*\\begin\{description\}([\s\S]*?)\\end\{description\}/i;
  function abbreviations(){
    const source=editor.value,existing=ABBR_BLOCK.exec(source);
    const view=sheet('abbr-dialog','Abkürzungsverzeichnis');
    const listed=new Map();
    if(existing)for(const item of existing[2].matchAll(/\\item\[([^\]]*)\]\s*([^\n]*)/g))listed.set(tex.texToPlain(item[1]),tex.texToPlain(item[2]));
    const key='abbr-list:'+(api.projectId||api.sourcePath()||'default');
    let stored=[];try{stored=JSON.parse(localStorage.getItem(key)||'[]');}catch{}
    const remembered=new Map(stored.map(row=>[row.abbr,row]));
    const rows=new Map(),detected=new Map();
    for(const {abbr,long} of tex.findAbbreviations(source)){
      detected.set(abbr,long);
      const kept=remembered.get(abbr)?.long||'';
      rows.set(abbr,{abbr,long:kept||long,found:kept?long:'',use:existing?false:Boolean(kept||long)&&remembered.get(abbr)?.use!==false});
    }
    // An entry that is already in the list keeps its wording; what the text says is offered next to it.
    for(const [abbr,long] of listed)rows.set(abbr,{abbr,long,use:true,found:detected.get(abbr)||''});
    const body=el('tbody');
    const addRow=row=>{
      const use=el('input',{type:'checkbox',title:'Ins Verzeichnis aufnehmen'}),short=el('input',{type:'text'}),full=el('input',{type:'text',placeholder:'Langform eintragen'});
      use.checked=row.use;short.value=row.abbr;full.value=row.long;
      full.oninput=()=>{if(full.value.trim())use.checked=true;};
      const offer=row.found&&row.found.toLowerCase()!==row.long.toLowerCase()
        ?button('Im Text: '+row.found,()=>{full.value=row.found;offer.remove();},{title:'Diese Langform aus dem Text übernehmen',style:'white-space:normal;text-align:left;font-size:12px'}):null;
      const line=el('tr',{},el('td',{},use),el('td',{style:'width:9em'},short),el('td',{},full),el('td',{style:'width:15em'},offer));
      body.append(line);
      return line;
    };
    [...rows.values()].sort((a,b)=>Number(b.use)-Number(a.use)||a.abbr.localeCompare(b.abbr)).forEach(addRow);
    const heading=el('input',{type:'text'});
    const german=/\\usepackage\[[^\]]*n?german[^\]]*\]\{babel\}/.test(source);
    heading.value=existing?existing[1]:german?'Abkürzungen':'Abbreviations';
    const place=el('select');
    place.add(new Option('vor dem ersten Abschnitt','first'));
    const sections=/\\section\*?\{/g;
    let match;
    while((match=sections.exec(source))){
      const end=tex.closeBrace(source,match.index+match[0].length-1);
      const name=tex.texToPlain(source.slice(match.index+match[0].length,end-1));
      place.add(new Option('vor „'+name+'“','at:'+match.index));
      sections.lastIndex=end;
    }
    place.add(new Option('am Ende des Dokuments','end'));
    view.body.append(el('p',{class:'muted',text:'Gefunden im Text. Mit Haken kommt eine Zeile ins Verzeichnis. Die Langform lässt sich ändern.'}),
      el('div',{style:'max-height:46vh;overflow:auto'},el('table',{class:'plain'},el('thead',{},el('tr',{},el('th',{text:''}),el('th',{text:'Abkürzung'}),el('th',{text:'Langform'}),el('th',{text:''}))),body)),
      button('Zeile hinzufügen',()=>addRow({abbr:'',long:'',use:true}).querySelector('input[type=text]').focus()),
      el('div',{class:'grid2',style:'margin-top:10px'},field('Überschrift',heading),existing?null:field('Einfügen',place)));
    view.actions.append(button(existing?'Verzeichnis aktualisieren':'Verzeichnis einfügen',async()=>{
      const all=[...body.children].map(line=>{
        const [use,short,full]=line.querySelectorAll('input');
        return {abbr:short.value.trim(),long:full.value.trim(),use:use.checked};
      }).filter(row=>row.abbr);
      localStorage.setItem(key,JSON.stringify(all));
      const chosen=all.filter(row=>row.use&&row.long).sort((a,b)=>a.abbr.localeCompare(b.abbr));
      const missing=all.filter(row=>row.use&&!row.long);
      if(missing.length){view.status.textContent='Ohne Langform: '+missing.map(row=>row.abbr).join(', ')+'. Bitte eintragen oder den Haken entfernen.';return;}
      if(editor.value!==source){view.status.textContent='Der Text wurde inzwischen geändert. Bitte den Dialog neu öffnen.';return;}
      const block=chosen.length?'\\section*{'+heading.value.trim()+'}\n\\begin{description}\n'+
        chosen.map(row=>'\\item['+tex.plainToTex(row.abbr)+'] '+tex.plainToTex(row.long)).join('\n')+'\n\\end{description}':'';
      let next;
      if(existing){
        let end=existing.index+existing[0].length;
        if(!block)while(source[end]==='\n')end++;
        next=source.slice(0,existing.index)+block+source.slice(end);
      }else{
        if(!block){view.close();hint('Es ist keine Abkürzung ausgewählt.');return;}
        let at=source.lastIndexOf('\\end{document}');
        if(place.value==='first'){const first=source.search(/\\section\*?\{/);if(first>=0)at=first;}
        else if(place.value.startsWith('at:'))at=Number(place.value.slice(3));
        if(at<0)at=source.length;
        next=source.slice(0,at)+block+'\n\n'+source.slice(at);
      }
      view.close();
      const changed=await setSource(next,existing?existing.index:undefined);
      hint(changed?(block?'Abkürzungsverzeichnis mit '+chosen.length+' Einträgen eingesetzt.':'Abkürzungsverzeichnis entfernt.'):'Das Verzeichnis war bereits aktuell.');
    }),button('Abbrechen',()=>view.close()));
    view.open();
  }
  const abbrOpen=$('#abbr-open');
  if(abbrOpen)abbrOpen.onclick=abbreviations;
  document.querySelector('dialog#abbr-dialog')?.remove();

  // ------------------------------------------------------------ cross reference
  function crossReference(){
    const held=wordMode()?shared.currentSelection():{start:editor.selectionStart,end:editor.selectionEnd,source:editor.value};
    if(!held){hint('Setze den Cursor an die Stelle, an der der Verweis stehen soll.');return;}
    const source=editor.value;
    const kinds={fig:'Abbildung',tab:'Tabelle',eq:'Formel',sec:'Abschnitt',app:'Anhang'};
    const labels=[];
    for(const match of source.matchAll(/\\label\{([^{}]+)\}/g)){
      const before=source.slice(Math.max(0,match.index-1500),match.index);
      const env=[...before.matchAll(/\\begin\{(figure|table|equation|align|flalign|gather|multline)\*?\}/g)].at(-1);
      const closed=env&&before.indexOf('\\end{'+env[1],env.index)>=0;
      const prefix=match[1].split(':')[0];
      const kind=kinds[prefix]||(!closed&&env?(env[1]==='figure'?'Abbildung':env[1]==='table'?'Tabelle':'Formel'):'Abschnitt');
      let text='';
      if(kind==='Abschnitt'){
        const head=[...before.matchAll(/\\(?:sub)*section\*?\{/g)].at(-1);
        if(head)text=tex.texToPlain(before.slice(head.index+head[0].length,tex.closeBrace(before,head.index+head[0].length-1)-1));
      }else{
        const around=source.slice(Math.max(0,match.index-1200),match.index+1200);
        const caption=/\\caption\{/.exec(around);
        if(caption)text=tex.texToPlain(around.slice(caption.index+9,tex.closeBrace(around,caption.index+8)-1)).slice(0,90);
      }
      labels.push({label:match[1],kind,text});
    }
    const view=sheet('xref-dialog','Querverweis einfügen');
    if(!labels.length){
      view.body.append(el('p',{class:'muted',text:'Im Manuskript gibt es noch keine Marken. Abbildungen, Tabellen und Formeln bekommen eine Marke, sobald sie über Einfügen angelegt werden; im LaTeX-Text heißt sie \\label{…}.'}));
      view.actions.append(button('Schließen',()=>view.close()));view.open();return;
    }
    const filter=el('input',{type:'search',placeholder:'Suchen …','aria-label':'Marken durchsuchen'});
    const list=el('div',{class:'pick',style:'max-height:46vh;overflow:auto'});
    const page=el('input',{type:'checkbox'});
    const paint=()=>{
      const query=filter.value.trim().toLowerCase();
      list.replaceChildren(...labels.filter(row=>!query||(row.label+' '+row.kind+' '+row.text).toLowerCase().includes(query)).map(row=>{
        const choice=button(row.kind+' · '+row.label,async()=>{
          view.close();
          const text=(page.checked?'\\pageref{':'\\ref{')+row.label+'}';
          if(wordMode())await shared.editMarkup(held,{start:held.end,end:held.end,text,position:held.end+text.length});
          else{editor.focus();editor.setRangeText(text,held.end,held.end,'end');editor.dispatchEvent(new Event('input',{bubbles:true}));}
        });
        if(row.text)choice.append(el('small',{text:row.text}));
        return choice;
      }));
    };
    filter.oninput=paint;paint();
    view.body.append(filter,list,el('label',{},page,' Seitenzahl statt Nummer einsetzen'));
    view.actions.append(button('Schließen',()=>view.close()));
    view.open();filter.focus();
  }

  // ------------------------------------------------------------ export and cloud
  let cloudListeners=[];
  const tellCloud=target=>cloudListeners.forEach(listener=>listener(target));
  const folderRow=(input,start)=>el('div',{style:'display:flex;gap:6px'},input,button('Ordner wählen …',async()=>{
    try{const picked=(await post('/svc/pick-folder',{start:input.value||start||''})).folder;if(picked)input.value=picked;}
    catch(error){hint(error.message);}
  }));
  async function exportFiles(){
    const view=sheet('export-dialog','Exportieren');
    const docParam=api.projectId?'?doc='+encodeURIComponent(api.projectId):'';
    const downloadNow=async(endpoint,ext,label)=>{
      view.status.textContent=label+' wird erstellt …';
      try{
        if(api.isDirty())await api.saveAll();
        const res=await fetch(endpoint+docParam,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({text:editor.value})});
        if(!res.ok){const err=await res.json().catch(()=>({}));throw Error(err.message||'Download fehlgeschlagen.');}
        const blob=await res.blob();
        const url=URL.createObjectURL(blob);
        const a=document.createElement('a');
        a.href=url;a.download=(document.querySelector('#filename')?.textContent||'manuskript').replace(/[^a-z0-9äöüß_-]+/gi,'-').toLowerCase()+'.'+ext;
        document.body.append(a);a.click();a.remove();
        setTimeout(()=>URL.revokeObjectURL(url),4000);
        view.status.textContent=label+' heruntergeladen.';
      }catch(error){view.status.textContent=error.message;}
    };
    const folder=el('input',{type:'text',style:'flex:1',placeholder:'Ordner auf diesem Computer (nur Desktop)'});
    folder.value=localStorage.getItem('shell-export-folder')||'';
    const quick=el('div',{class:'studio-bar',style:'display:flex;gap:6px;flex-wrap:wrap;margin:8px 0'});
    view.body.append(
      el('p',{class:'muted',text:'Lädt das vollständige Projektpaket (.tex, .bib, Abbildungen, PDF und Word .docx) direkt im Browser herunter:'}),
      el('div',{class:'tools',style:'margin-bottom:12px'},
        button('Als ZIP herunterladen',()=>downloadNow('/project/export-zip','zip','ZIP-Paket'),{class:'primary'}),
        button('Als Word (.docx) herunterladen',()=>downloadNow('/project/export-docx','docx','Word-Dokument (.docx)'))
      ),
      el('details',{},el('summary',{class:'muted',text:'Optional: In lokalen Computer-Ordner exportieren'}),
        el('div',{style:'margin-top:8px'},folderRow(folder),quick,
          button('In Ordner exportieren',async()=>{
            if(!folder.value.trim()){view.status.textContent='Bitte einen Ordner wählen.';return;}
            view.status.textContent='Wird exportiert …';
            try{
              if(api.isDirty())await api.saveAll();
              const done=await post('/project/export',{folder:folder.value.trim()},'export-files');
              localStorage.setItem('shell-export-folder',folder.value.trim());
              view.status.textContent='Abgelegt in '+done.folder+': '+(done.files||[]).join(', ');
            }catch(error){view.status.textContent=error.message;}
          }))));
    get('/svc/cloud').then(data=>{
      for(const row of data.folders||[])quick.append(button(row.label,()=>{folder.value=row.path;},{title:row.path}));
      if(!folder.value&&data.home)folder.placeholder=data.home;
    }).catch(()=>{});
    view.actions.append(button('Schließen',()=>view.close()));
    view.open();
  }
  async function openOrCreateProject(mode='open'){
    const isNew=mode==='new';
    const view=sheet('project-dialog',isNew?'Neues Projekt anlegen':'Projekt öffnen oder hochladen');
    view.body.classList.add('project-dialog-body');
    const nameInput=el('input',{type:'text',placeholder:'z. B. Energiewende 2040'});
    const fileInput=el('input',{type:'file',multiple:true,accept:'.tex,.bib,.docx,.pdf,.zip,.png,.jpg,.jpeg'});
    const readAsDataUrl=file=>new Promise((resolve,reject)=>{
      const reader=new FileReader();
      reader.onerror=()=>reject(new Error('Datei konnte nicht gelesen werden.'));
      reader.onload=()=>resolve(String(reader.result||''));
      reader.readAsDataURL(file);
    });
    const presetsMod=await import('./workspace_presets.mjs'+(window.__ASSET_V__?'?v='+window.__ASSET_V__:''));
    const presets=presetsMod.WORKSPACE_PRESETS||[];
    let selectedPreset=presets[0]||{id:'paper',label:'Fachartikel / Paper',shortLabel:'Paper',subTypes:['Journal-Artikel'],defaultSubType:'Journal-Artikel',defaultLanguage:'de'};
    const subTypeSelect=el('select',{'aria-label':'Format / Dokumenttyp'});
    const langSelect=el('select',{'aria-label':'Sprache des Manuskripts'},
      new Option('Deutsch','de'),
      new Option('English','en'),
      new Option('Français','fr'),
      new Option('Español','es')
    );
    const citeStyleSelect=el('select',{'aria-label':'Zitierstil'},
      new Option('Standard (automatisch)',''),
      new Option('IEEE (Nummeriert [1])','ieee'),
      new Option('APA (Autor, Jahr)','apa'),
      new Option('Nature / Science','nature'),
      new Option('Harvard / Chicago','harvard')
    );
    const templateSelect=el('select',{'aria-label':'Verlagsvorlage (optional)'},
      new Option('Keine Verlagsvorlage (Neutral — empfohlen)','neutral')
    );
    get('/templates').then(data=>{
      const list=Array.isArray(data?.templates)?data.templates:Array.isArray(data)?data:[];
      for(const t of list){
        if(t?.id&&t?.name)templateSelect.append(new Option(`${t.name}${t.publisher?` (${t.publisher})`:''}`,t.id));
      }
    }).catch(()=>{});

    const presetGuide=el('p',{class:'muted',style:'margin:8px 0 4px'});
    const presetGrid=el('div',{class:'purpose-preset-grid',role:'radiogroup','aria-label':'Wofür ist das Projekt gedacht?'});
    const syncPresetUi=()=>{
      subTypeSelect.replaceChildren(...(selectedPreset.subTypes||[selectedPreset.label]).map(s=>new Option(s,s)));
      subTypeSelect.value=selectedPreset.defaultSubType||subTypeSelect.options[0]?.value||'';
      langSelect.value=selectedPreset.defaultLanguage||'de';
      presetGuide.textContent=selectedPreset.guide||selectedPreset.summary||'';
      presetGrid.querySelectorAll('button.purpose-card').forEach(btn=>{
        const active=btn.dataset.presetId===selectedPreset.id;
        btn.setAttribute('aria-checked',String(active));
        btn.classList.toggle('is-selected',active);
      });
    };
    for(const p of presets){
      const card=el('button',{
        type:'button',
        class:'purpose-card',
        role:'radio',
        'aria-checked':'false',
        'data-preset-id':p.id,
      },el('strong',{text:p.label}),el('span',{text:p.summary}));
      card.addEventListener('click',()=>{selectedPreset=p;syncPresetUi();});
      presetGrid.append(card);
    }
    syncPresetUi();

    const selectedFilesSummary=el('p',{class:'muted',style:'margin:6px 0 0',text:'Noch keine Datei ausgewählt (optional — du kannst auch leer mit Grundgliederung starten).'});
    fileInput.addEventListener('change',()=>{
      const list=[...(fileInput.files||[])];
      if(!list.length){
        selectedFilesSummary.textContent='Noch keine Datei ausgewählt (optional — du kannst auch leer mit Grundgliederung starten).';
        return;
      }
      selectedFilesSummary.textContent=`Ausgewählt (${list.length}): ${list.map(f=>f.name).join(', ')}`;
      if(!nameInput.value.trim()){
        const primary=list.find(f=>/\.(tex|docx|pdf|zip)$/i.test(f.name))||list[0];
        if(primary)nameInput.value=primary.name.replace(/\.[^.]+$/,'');
      }
    });

    const cloudPanel=createCloudImportPanel({
      statusEl:view.status,
      githubSync:false,
      includeGdrive:true,
      heading:'Oder direkt aus einer Cloud importieren',
      intro:'Eine Datei aus Google Drive, OneDrive, Dropbox oder Nextcloud wird als neues Projekt übernommen.',
      onImported:done=>{
        try{localStorage.setItem('4writing_onboarding_seen','1');}catch{}
        view.close();
        if(done?.project)location.assign(editorProjectUrl(done.project));
      },
    });
    view.dialog.addEventListener('close',()=>cloudPanel.destroy());

    let step=isNew?1:3;
    const stepper=el('div',{class:'wizard-stepper',style:'display:flex;gap:8px;margin-bottom:14px;font-size:12px;color:var(--muted)'});
    const stepBadges=[1,2,3].map(n=>{
      const labels={1:'1. Zweck',2:'2. Name & Format',3:'3. Datei hochladen'};
      const b=el('button',{type:'button',class:'wizard-step-pill',text:labels[n]});
      b.addEventListener('click',()=>{step=n;renderStep();});
      stepper.append(b);
      return b;
    });

    const step1El=el('div',{class:'wizard-step-pane'},
      el('h3',{text:'Schritt 1 von 3 — Wozu dient dieses Projekt?',style:'margin:0 0 6px'}),
      el('p',{class:'muted',text:'Wähle kurz die Art deiner Arbeit. Prüfungen und Grundgliederung passen sich neutral daran an.'}),
      presetGrid,
      presetGuide
    );
    const step2El=el('div',{class:'wizard-step-pane'},
      el('h3',{text:'Schritt 2 von 3 — Name, Format & Sprache',style:'margin:0 0 6px'}),
      el('p',{class:'muted',text:'Standardmäßig startet dein Projekt ohne Verlagsvorlage. Du kannst später jederzeit unter „Layout“ eine der 42 Vorlagen aktivieren.'}),
      el('div',{class:'purpose-meta-row',style:'display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:8px'},
        field('Projektname',nameInput,true),
        field('Format / Typ',subTypeSelect),
        field('Sprache',langSelect),
        field('Zitierstil',citeStyleSelect),
        field('Verlagsvorlage (optional)',templateSelect,true)
      )
    );
    const step3El=el('div',{class:'wizard-step-pane'},
      el('h3',{text:isNew?'Schritt 3 von 3 — Bestehende Datei hochladen (optional)':'Dokument hochladen (.tex, .docx, .pdf, .zip)',style:'margin:0 0 6px'}),
      el('p',{class:'muted',text:'Lade eine .tex-Datei, besser ein ZIP mit Figures-Ordner, oder mehrere Dateien inkl. PNGs. Einzelne .tex-Uploads bekommen fehlende Vienna-MES-Abbildungen aus dem Editor, sofern der Dateiname übereinstimmt. Oder starte direkt ohne Upload.'}),
      el('div',{class:'wizard-upload-box',style:'border:1px dashed var(--line);border-radius:10px;padding:14px;margin:10px 0;background:var(--surface-subtle,#f8faf9)'},
        fileInput,
        selectedFilesSummary
      ),
      cloudPanel.node
    );

    const submitProject=async()=>{
      const chosenFiles=[...(fileInput.files||[])];
      const name=nameInput.value.trim()||(chosenFiles[0]?chosenFiles[0].name.replace(/\.[^.]+$/,''):`${selectedPreset.shortLabel||'Manuskript'} – Entwurf`);
      const subType=subTypeSelect.value||selectedPreset.defaultSubType||selectedPreset.label;
      const language=langSelect.value||selectedPreset.defaultLanguage||'de';
      const citationStyle=citeStyleSelect.value||'';
      const templateId=templateSelect.value||'neutral';
      view.status.textContent=chosenFiles.length?'Dateien werden eingelesen und vorbereitet …':'Projekt wird erstellt …';
      try{
        if(api.isDirty())await api.saveAll();
        if(chosenFiles.length){
          const files=[];
          for(const f of chosenFiles){
            const dataUrl=await readAsDataUrl(f);
            files.push({name:f.webkitRelativePath||f.name,base64:dataUrl});
          }
          const uploaded=await post('/project/upload',{
            name,
            files,
            workProfile:selectedPreset.id,
            subType,
            language,
            citationStyle,
            templateId,
          },'upload-project');
          try{localStorage.setItem('4writing_onboarding_seen','1');}catch{}
          view.close();
          location.assign(editorProjectUrl(uploaded.project));
        }else{
          const starterTex=presetsMod.buildPresetStarterTex({
            title:name,
            presetId:selectedPreset.id,
            subType,
            language,
          });
          const created=await post('/project/new',{
            name,
            tex:starterTex,
            workProfile:selectedPreset.id,
            subType,
            language,
            citationStyle,
            templateId,
          },'new-project');
          try{localStorage.setItem('4writing_onboarding_seen','1');}catch{}
          view.close();
          location.assign(editorProjectUrl(created.project));
        }
      }catch(error){view.status.textContent=error.message||'Fehler beim Anlegen des Projekts.';}
    };

    const backBtn=button('← Zurück',()=>{if(step>1){step--;renderStep();}});
    const nextBtn=button('Weiter →',()=>{if(step<3){step++;renderStep();}},{class:'primary'});
    const finishBtn=button('Projekt erstellen & öffnen',submitProject,{class:'primary'});
    const closeBtn=button('Abbrechen',()=>view.close(),{class:'quiet'});

    const renderStep=()=>{
      step1El.hidden=step!==1;
      step2El.hidden=step!==2;
      step3El.hidden=step!==3;
      stepBadges.forEach((b,idx)=>{
        const n=idx+1;
        b.classList.toggle('is-active',n===step);
        b.classList.toggle('is-done',n<step);
      });
      backBtn.hidden=step===1;
      nextBtn.hidden=step===3;
      finishBtn.hidden=step!==3;
      finishBtn.textContent=fileInput.files?.length?'Hochladen & öffnen':'Projekt erstellen & öffnen';
      if(step===2)setTimeout(()=>nameInput.focus(),30);
    };
    fileInput.addEventListener('change',()=>{
      if(step===3)finishBtn.textContent=fileInput.files?.length?'Hochladen & öffnen':'Projekt erstellen & öffnen';
    });

    view.body.append(stepper,step1El,step2El,step3El);
    view.actions.append(closeBtn,backBtn,nextBtn,finishBtn);
    renderStep();
    view.open();
  }
  async function cloud(focusTarget=''){
    const view=sheet('cloud-dialog','Cloud & Google Drive');
    const folder=el('input',{type:'text',style:'flex:1',placeholder:'Ordner in OneDrive, Dropbox, Google Drive …'});
    const auto=el('input',{type:'checkbox'});
    const quick=el('div',{style:'display:flex;gap:6px;flex-wrap:wrap;margin:8px 0'});
    const who=$('#github-who')?.textContent||'GitHub nicht verbunden';

    // --- Google Drive Cloud Integration (Client-side OAuth, in-memory token only) ---
    const gdriveSection=el('section',{class:'drive-box'});
    const gdriveHead=el('div',{class:'drive-head'},el('h3',{text:'Google Drive'}));
    const gdriveAuthArea=el('div',{class:'drive-auth'});
    const gdriveControls=el('div',{hidden:true});
    const gdriveSearch=el('input',{type:'search',placeholder:'In Google Drive suchen (.tex, .bib, .docx, Google Docs) …','aria-label':'Google Drive durchsuchen'});
    const gdriveList=el('div',{class:'drive-list'});
    const gdriveConfirmBox=el('div',{class:'overwrite-confirm',hidden:true});
    const gdriveStatus=el('p',{class:'muted'});

    const readBlobAsDataUrl=blob=>new Promise((resolve,reject)=>{
      const reader=new FileReader();
      reader.onerror=()=>reject(new Error('Datei konnte nicht gelesen werden.'));
      reader.onload=()=>resolve(String(reader.result||''));
      reader.readAsDataURL(blob);
    });
    const safeBaseSlug=()=>(document.querySelector('#filename')?.textContent||'manuskript').replace(/[^a-z0-9äöüß_-]+/gi,'-').replace(/^-|-$/g,'').toLowerCase()||'manuskript';

    let gdriveMod=null,unsubDrive=null;
    async function paintDriveFiles(term=''){
      if(!gdriveMod)return;
      gdriveList.replaceChildren(el('p',{class:'muted',text:'Dateien werden aus Google Drive geladen …'}));
      try{
        const files=await gdriveMod.listDriveFiles(term);
        if(!files.length){
          gdriveList.replaceChildren(el('p',{class:'muted',text:'Keine passenden Dateien in Google Drive gefunden.'}));
          return;
        }
        gdriveList.replaceChildren(...files.slice(0,20).map(file=>{
          const isDoc=file.mimeType==='application/vnd.google-apps.document';
          const ext=isDoc?'Google Doc':(file.name.split('.').pop()||'Datei').toUpperCase();
          const when=file.modifiedTime?new Date(file.modifiedTime).toLocaleDateString('de-AT',{day:'2-digit',month:'2-digit',year:'2-digit'}):'';
          const openBtn=button('Öffnen',async()=>{
            openBtn.disabled=true;
            gdriveStatus.textContent='Lade „'+file.name+'“ aus Google Drive …';
            try{
              if(api.isDirty())await api.saveAll();
              const downloaded=await gdriveMod.downloadDriveFile(file);
              const dataUrl=await readBlobAsDataUrl(downloaded.blob);
              const baseName=downloaded.name.replace(/\.[^.]+$/,'');
              const uploaded=await post('/project/upload',{name:baseName,files:[{name:downloaded.name,base64:dataUrl}]},'upload-project');
              view.close();
              location.assign('/?ansicht=manuskript&doc='+encodeURIComponent(uploaded.project)+(wordMode()?'&mode=word':''));
            }catch(error){
              openBtn.disabled=false;
              gdriveStatus.textContent=error.message;
            }
          });
          const syncBtn=button('Öffnen + GitHub',async()=>{
            syncBtn.disabled=true;
            gdriveStatus.textContent='Lade „'+file.name+'“ und synchronisiere nach GitHub …';
            try{
              if(api.isDirty())await api.saveAll();
              const downloaded=await gdriveMod.downloadDriveFile(file);
              const dataUrl=await readBlobAsDataUrl(downloaded.blob);
              const baseName=downloaded.name.replace(/\.[^.]+$/,'');
              const uploaded=await post('/project/upload',{name:baseName,files:[{name:downloaded.name,base64:dataUrl}]},'upload-project');
              let notice='Geöffnet.';
              try{
                const pushed=await post('/github/push',{message:'Import aus Google Drive: '+baseName},'github-push');
                notice=pushed.repository?'Nach GitHub synchronisiert.':'Geöffnet.';
              }catch(error){
                notice=error.message||'Geöffnet. GitHub-Sync steht noch nicht.';
              }
              try{sessionStorage.setItem('manuscript-cloud-notice',notice);}catch{}
              view.close();
              location.assign('/?ansicht=manuskript&doc='+encodeURIComponent(uploaded.project)+(wordMode()?'&mode=word':''));
            }catch(error){
              syncBtn.disabled=false;
              gdriveStatus.textContent=error.message;
            }
          });
          return el('div',{class:'drive-row'},
            el('div',{class:'drive-meta'},
              el('strong',{text:file.name}),
              el('span',{class:'muted',text:[ext,when].filter(Boolean).join(' · ')})),
            openBtn,syncBtn);
        }));
      }catch(error){
        gdriveList.replaceChildren();
        gdriveStatus.textContent=error.message;
      }
    }

    async function startDriveSync(){
      if(!gdriveMod)return;
      gdriveConfirmBox.hidden=true;
      gdriveConfirmBox.replaceChildren();
      gdriveStatus.textContent='Prüfe Zielordner „Manuskript Editor“ in Google Drive …';
      try{
        if(api.isDirty())await api.saveAll();
        const slug=safeBaseSlug();
        const filesToSync=[
          {name:slug+'.tex',content:new Blob([editor.value],{type:'text/x-tex'}),mimeType:'text/x-tex'},
        ];
        const docParam=api.projectId?'?doc='+encodeURIComponent(api.projectId):'';
        try{
          const docxRes=await fetch('/project/export-docx'+docParam,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({text:editor.value})});
          if(docxRes.ok){
            const docxBlob=await docxRes.blob();
            filesToSync.push({name:slug+'.docx',content:docxBlob,mimeType:'application/vnd.openxmlformats-officedocument.wordprocessingml.document'});
          }
        }catch{}
        const plan=await gdriveMod.planDriveSync(filesToSync);
        const existing=plan.items.filter(item=>Boolean(item.existing));
        if(existing.length){
          gdriveStatus.textContent='';
          gdriveConfirmBox.hidden=false;
          gdriveConfirmBox.replaceChildren(
            el('strong',{text:'Vorhandene Dateien in Google Drive überschreiben?'}),
            el('p',{class:'muted',text:'Im Ordner „Manuskript Editor“ existieren bereits: '+existing.map(i=>i.name).join(', ')+'.'}),
            el('div',{class:'tools'},
              button('Überschreiben bestätigen',async()=>{
                gdriveConfirmBox.hidden=true;
                gdriveStatus.textContent='Synchronisiere mit Google Drive …';
                try{
                  const done=await gdriveMod.executeDriveSync(plan.items);
                  gdriveStatus.replaceChildren(document.createTextNode('In Google Drive gesichert: '+done.map(d=>d.name).join(', ')+' '));
                  if(done[0]?.webViewLink)gdriveStatus.append(el('a',{href:done[0].webViewLink,target:'_blank',rel:'noopener noreferrer',text:'Öffnen'}));
                  paintDriveFiles(gdriveSearch.value);
                }catch(error){gdriveStatus.textContent=error.message;}
              },{class:'primary'}),
              button('Abbrechen',()=>{gdriveConfirmBox.hidden=true;gdriveStatus.textContent='Sicherung nach Google Drive abgebrochen.';})));
          return;
        }
        const done=await gdriveMod.executeDriveSync(plan.items);
        gdriveStatus.replaceChildren(document.createTextNode('Neu in Google Drive gesichert: '+done.map(d=>d.name).join(', ')+' '));
        if(done[0]?.webViewLink)gdriveStatus.append(el('a',{href:done[0].webViewLink,target:'_blank',rel:'noopener noreferrer',text:'Öffnen'}));
        paintDriveFiles(gdriveSearch.value);
      }catch(error){
        gdriveStatus.textContent=error.message;
      }
    }

    gdriveControls.append(
      el('div',{style:'display:flex;gap:6px;margin:8px 0'},
        button('Aktuelles Manuskript nach Drive sichern',startDriveSync,{class:'primary'}),
        button('Dateiliste aktualisieren',()=>paintDriveFiles(gdriveSearch.value))),
      gdriveConfirmBox,
      el('div',{style:'display:flex;gap:6px;margin:8px 0'},gdriveSearch,button('Suchen',()=>paintDriveFiles(gdriveSearch.value))),
      gdriveList
    );
    gdriveSearch.addEventListener('keydown',event=>{if(event.key==='Enter'){event.preventDefault();paintDriveFiles(gdriveSearch.value);}});
    gdriveSection.append(gdriveHead,gdriveAuthArea,gdriveControls,gdriveStatus);

    const renderDriveAuth=state=>{
      gdriveAuthArea.replaceChildren();
      gdriveControls.hidden=!state?.signedIn;
      if(!gdriveMod)return;
      if(state?.signedIn){
        gdriveAuthArea.append(
          el('div',{style:'display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap'},
            el('span',{class:'muted',text:'Angemeldet als '+(state.user?.email||state.user?.name||'Google-Konto')}),
            button('Abmelden',()=>{gdriveMod.signOutGoogleDrive();gdriveList.replaceChildren();gdriveConfirmBox.hidden=true;gdriveStatus.textContent='Von Google Drive abgemeldet.';})));
        paintDriveFiles(gdriveSearch.value);
      }else{
        if(state?.needsToken){
          gdriveAuthArea.append(el('p',{class:'muted',text:'Bitte Google-Anmeldung bestätigen, um Drive-Dateien zu lesen oder zu sichern.'}));
        }
        gdriveAuthArea.append(gdriveMod.createGoogleSignInButton(async()=>{
          gdriveStatus.textContent='Google-Anmeldung läuft …';
          try{
            await gdriveMod.signInGoogleDrive();
            gdriveStatus.textContent='Mit Google Drive verbunden.';
          }catch(error){gdriveStatus.textContent=error.message;}
        }));
      }
    };

    // --- Direct Cloud Push (OneDrive, Dropbox, Nextcloud WebDAV) & Live GitHub Status ---
    const directPushHeading=el('h3',{text:'Direkter Cloud-Push (OneDrive, Dropbox, Nextcloud & GitHub)'});
    const directPushGrid=el('div',{class:'cloud-push-grid'},el('p',{class:'muted',text:'Lade Verbindungsstatus …'}));

    const runCloudPush=async(provider,label,msgEl,btn)=>{
      btn.disabled=true;
      msgEl.textContent=`Sende Manuskript an ${label} …`;
      try{
        if(api.isDirty())await api.saveAll();
        const done=await post('/cloud/push',{provider,text:editor.value,filename:safeBaseSlug()+'.tex'},'cloud-push');
        msgEl.textContent=`✓ Gespeichert in ${label}: ${done.path||done.filename||'Manuskript'}`;
      }catch(err){
        msgEl.textContent=err.message||`Push zu ${label} fehlgeschlagen.`;
      }finally{
        btn.disabled=false;
      }
    };

    get('/api/connections?origin='+encodeURIComponent(window.location.origin)).then(conn=>{
      const c=conn.cloud||{};
      const gh=conn.apps?.github||{};
      const makePushCard=(title,connected,desc,provider,customActions=null)=>{
        const msg=el('p',{class:'cp-msg',text:desc});
        const card=el('div',{class:'cloud-push-card'},
          el('div',{class:'cp-head'},
            el('span',{text:title}),
            el('span',{class:'conn-badge '+(connected?'on':'off'),text:connected?'Verbunden':'Nicht verbunden'})),
          msg);
        const acts=el('div',{class:'conn-actions'});
        if(customActions){
          acts.append(...customActions);
        }else if(connected){
          const pushBtn=button('Jetzt hochladen (Push)',()=>runCloudPush(provider,title,msg,pushBtn),{class:'primary'});
          acts.append(pushBtn);
        }else{
          acts.append(button('In Verbindungen einrichten',()=>{view.close();window.manuscriptShell?.openConnectionsHub?.('cloud');}));
        }
        card.append(acts);
        return card;
      };
      directPushGrid.replaceChildren(
        makePushCard('Microsoft OneDrive',Boolean(c.onedrive?.connected),
          c.onedrive?.connected?'Direkter Upload in /Manuskript-Editor auf OneDrive.':'Per OAuth oder Token verbinden für 1-Klick-Push.','onedrive'),
        makePushCard('Dropbox',Boolean(c.dropbox?.connected),
          c.dropbox?.connected?'Direkter Upload in /Manuskript-Editor auf Dropbox.':'Per OAuth oder Token verbinden für 1-Klick-Push.','dropbox'),
        makePushCard('Nextcloud / Uni-Cloud',Boolean(c.nextcloud?.connected),
          c.nextcloud?.connected?`WebDAV aktiv (${c.nextcloud.user||'Konto'}).`:'WebDAV-Zugang (Sciebo, Nextcloud, ownCloud) verbinden.','nextcloud'),
        makePushCard('GitHub',Boolean(gh.connected),
          gh.connected?`Verbunden als ${gh.account||'GitHub'}${gh.repository?' · '+gh.repository:''}`:'Per OAuth oder Token verbinden für Push & Vorlagen-Import.','github',[
            ...(gh.connected?[
              button('Auf GitHub pushen',()=>{view.close();$('#open-github')?.click();},{class:'primary'}),
              button('Vorlagen (.zip) laden',()=>{view.close();importGitHubTemplates();}),
            ]:[
              button('GitHub verbinden',()=>{view.close();window.manuscriptShell?.openConnectionsHub?.('apps');},{class:'primary'}),
            ]),
          ])
      );
    }).catch(()=>{
      directPushGrid.replaceChildren(el('p',{class:'muted',text:who}));
    });

    const cloudImport=createCloudImportPanel({
      statusEl:view.status,
      githubSync:true,
      includeGdrive:false,
      heading:'Dokumente aus der Cloud holen',
      intro:'Nextcloud, Dropbox und OneDrive. „Öffnen + GitHub“ legt das Dokument als Manuskript an und schiebt es ins verbundene Repository.',
      onImported:done=>{
        view.close();
        if(done?.project)location.assign(editorProjectUrl(done.project));
      },
    });
    view.dialog.addEventListener('close',()=>cloudImport.destroy());

    view.body.append(
      gdriveSection,
      directPushHeading,
      directPushGrid,
      cloudImport.node,
      el('h3',{text:'Lokaler Cloud-Ordner (iCloud Drive, Desktop-OneDrive, Dropbox)'}),
      el('p',{class:'muted',text:'Optional: Das Manuskript zusätzlich in einen lokalen Ordner kopieren, den dein Desktop-Cloud-Client abgleicht.'}),
      folderRow(folder),quick,el('label',{},auto,' Bei jedem Speichern abgleichen'));

    let home='';
    get('/svc/cloud').then(data=>{
      home=data.home||'';
      folder.value=data.target?.folder||'';auto.checked=Boolean(data.target?.auto);
      if(!(data.folders||[]).length)quick.append(el('span',{class:'muted',text:'Auf diesem Computer wurde kein Cloud-Ordner gefunden. Jeder andere Ordner geht auch.'}));
      for(const row of data.folders||[])quick.append(button(row.label,async()=>{
        try{const picked=(await post('/svc/pick-folder',{start:row.path})).folder;if(picked)folder.value=picked;}catch(error){view.status.textContent=error.message;}
      },{title:'Unterordner in '+row.path+' wählen'}));
    }).catch(error=>{view.status.textContent=error.message;});

    view.actions.append(button('Ordner-Abgleich starten',async()=>{
      if(!folder.value.trim()){view.status.textContent='Bitte einen lokalen Ordner wählen.';return;}
      view.status.textContent='Wird abgeglichen …';
      try{
        const target=(await post('/svc/sync',{folder:folder.value.trim(),auto:auto.checked})).target;
        tellCloud(target);
        if(api.isDirty())await api.saveAll();
        const done=await post('/svc/sync-now',{});
        view.status.textContent='Abgeglichen um '+done.time+': '+(done.files||[]).length+' Dateien in '+done.folder;
      }catch(error){view.status.textContent=error.message;}
    }),button('Ordner-Abgleich beenden',async()=>{
      try{await post('/svc/sync',{folder:'',auto:false});tellCloud(null);folder.value='';auto.checked=false;view.status.textContent='Der Abgleich ist beendet. Die Dateien im Cloud-Ordner bleiben liegen.';}
      catch(error){view.status.textContent=error.message;}
    }),button('Schließen',()=>view.close()));

    view.dialog.addEventListener('close',()=>{if(unsubDrive)unsubDrive();});
    view.open();
    if(focusTarget==='gdrive')gdriveSection.scrollIntoView({block:'start'});

    import('/writing/gdrive.mjs').then(async mod=>{
      gdriveMod=mod;
      const ready=await mod.initGoogleDrive();
      if(!ready.configured){
        gdriveStatus.textContent=ready.reason||'Google Drive OAuth ist in dieser lokalen Installation nicht eingerichtet.';
        return;
      }
      unsubDrive=mod.subscribeDriveAuth(renderDriveAuth);
      renderDriveAuth(mod.getDriveAuthState());
    }).catch(error=>{
      gdriveStatus.textContent=error.message||'Google Drive Modul konnte nicht geladen werden.';
    });
  }

  // ------------------------------------------------------------ scientific publisher & imported LaTeX templates
  let templates=[],lastTemplate='';
  const stateOf=row=>!row.installed?'Klasse nicht installiert':row.missing?.length?'Paket fehlt: '+row.missing.join(', '):'';
  function populateTemplateSelect(select,rows,includeCurrent=true){
    select.replaceChildren();
    const list=includeCurrent?rows:rows.filter(r=>!r.current);
    const groups=new Map();
    for(const row of list){
      const groupName=row.current?'Aktuelles Dokument':row.origin==='imported'?'Importierte Vorlagen':(row.publisher||'Weitere Verlage');
      if(!groups.has(groupName))groups.set(groupName,[]);
      groups.get(groupName).push(row);
    }
    for(const [groupName,items] of groups.entries()){
      const og=el('optgroup',{label:groupName});
      for(const row of items){
        const opt=new Option(row.label+(stateOf(row)?' ('+stateOf(row)+')':''),row.id);
        opt.disabled=Boolean(stateOf(row));
        og.append(opt);
      }
      select.append(og);
    }
    if(!list.length)select.add(new Option('Keine Vorlage verfügbar',''));
  }
  async function loadTemplates(){
    const select=$('#word-page-layout');
    try{
      const data=await get('/svc/templates');
      templates=data.templates||[];
      const activeId=data.activeTemplateId||lastTemplate||'';
      if(activeId)lastTemplate=activeId;
      if(select){
        populateTemplateSelect(select,templates,true);
        if(activeId&&[...select.options].some(o=>o.value===activeId)){
          select.value=activeId;
        }
        select.title='Wähle aus allen wissenschaftlichen Verlagsvorlagen (Elsevier, IEEE, Springer Nature, Nature, ACM, MDPI, Wiley, APS, ACS, …) oder importiere eigene .zip/.tex/.cls-Vorlagen.';
      }
      const reset=$('#template-reset');
      if(reset)reset.hidden=!data.backup;
    }catch(error){hint(error.message);}
  }
  document.addEventListener('manuscript-template',event=>{if(event.detail?.template)lastTemplate=event.detail.template;});
  async function testLayout(id,view){
    view.status.textContent='Testdokument wird kompiliert …';
    const out=window.manuscriptCompileTemplateTest
      ? await window.manuscriptCompileTemplateTest(id, msg=>{ view.status.textContent=msg; })
      : await post('/project/template-test',{template:id},'test-template');
    const data=Uint8Array.from(atob(out.pdf),c=>c.charCodeAt(0)),url=URL.createObjectURL(new Blob([data],{type:'application/pdf'}));
    view.dialog.addEventListener('close',()=>URL.revokeObjectURL(url),{once:true});
    view.status.replaceChildren(document.createTextNode([out.engine,out.loadedClass,out.bibliography,out.pages+' Seiten',...(out.warnings||[])].filter(Boolean).join(' · ')+' '),el('a',{href:url,target:'_blank',rel:'noopener',text:'Test-PDF öffnen'}));
    return !(out.warnings||[]).length;
  }
  function openImportedTemplateDialog(done,payload=null){
    const view=sheet('imported-template-dialog','LaTeX-Vorlage importiert');
    const titleInput=el('input',{type:'text',value:done.label.replace(/\s*\([^)]*\)\s*$/,'').trim()||'Neues Manuskript',placeholder:'Titel des neuen Manuskripts'});
    view.body.append(
      el('p',{text:done.label+' wurde erfolgreich eingelesen ('+done.files+' Dateien).'}),
      el('p',{class:'muted',text:'Du kannst die Vorlage direkt als neues Dokument im Word-Modus öffnen (alle .cls/.sty/.bst-Dateien bleiben im Hintergrund aktiv) oder auf dein aktuell geöffnetes Manuskript anwenden.'}),
      el('div',{class:'grid2'},field('Titel für neues Dokument',titleInput,true)));
    const engine=el('select',{'aria-label':'TeX-Engine'},...['pdflatex','xelatex','lualatex'].map(v=>new Option(v)));engine.value=done.nativeCompiler||'pdflatex';
    const main=el('select',{'aria-label':'Hauptdatei'},...(done.mainFiles||[]).map(v=>new Option(v)));main.value=done.starterTexFile||'';
    const filesPre=el('pre',{text:(done.assets||[]).join('\n')});
    const files=el('details',{},el('summary',{text:'Dateien und relative Pfade'}),filesPre);
    const missingBox=el('div',{class:'tpl-missing-box'});
    const readFileBase64=file=>new Promise((resolve,reject)=>{
      const reader=new FileReader();
      reader.onload=()=>resolve(String(reader.result||'').split(',')[1]||'');
      reader.onerror=()=>reject(new Error('Datei konnte nicht gelesen werden: '+file.name));
      reader.readAsDataURL(file);
    });
    const supplementInput=el('input',{id:'tpl-supplement-input',type:'file',multiple:true,hidden:true,accept:'.tex,.cls,.sty,.bst,.def,.cfg,.otf,.ttf,.woff,.png,.jpg,.jpeg,.pdf,.eps,.bib,.zip'});
    const renderMissing=()=>{
      missingBox.replaceChildren();
      filesPre.textContent=(done.assets||[]).join('\n');
      if(done.missing?.length){
        missingBox.append(
          el('p',{class:'muted',text:'Fehlende Ressourcen vor dem Build ('+done.missing.length+'): '+done.missing.join(', ')}),
          el('div',{class:'tools'},
            button('Fehlende Dateien nachladen',()=>supplementInput.click(),{id:'tpl-supplement-btn'}))
        );
      }else{
        missingBox.append(el('p',{class:'muted',text:'Alle erkannten Vorlagen-Ressourcen sind vorhanden ('+(done.assets?.length||done.files||0)+' Dateien).'}));
      }
    };
    supplementInput.onchange=async()=>{
      const picked=[...(supplementInput.files||[])];
      supplementInput.value='';
      if(!picked.length)return;
      view.status.textContent='Fehlende Dateien werden ergänzt …';
      try{
        const uploads=[];
        for(const f of picked)uploads.push({filename:f.name,base64:await readFileBase64(f)});
        done=await post('/svc/template-supplement',{template:done.id,files:uploads},'template-supplement');
        passed=false;
        renderMissing();
        view.status.textContent=done.missing?.length
          ?'Ergänzt ('+(done.added||[]).join(', ')+') – noch offen: '+done.missing.join(', ')
          :'Vorlage vervollständigt ('+(done.added||[]).join(', ')+'). Jetzt bereit für Test-PDF oder Übernahme.';
      }catch(error){view.status.textContent=error.message;}
    };
    renderMissing();
    view.body.append(el('div',{class:'grid2'},field('Hauptdatei',main),field('TeX-Engine',engine)),files,missingBox,supplementInput);
    let passed=false;
    const prepare=async()=>{
      if(payload && (main.value!==done.starterTexFile||engine.value!==done.nativeCompiler)){
        done=await post('/svc/template-import',{...payload,mainFile:main.value,engine:engine.value});passed=false;
        renderMissing();
      }
      if(done.missing?.length)throw Error('Fehlende Dateien vor dem Build bitte über „Fehlende Dateien nachladen“ ergänzen: '+done.missing.join(', '));
      if(!passed)passed=await testLayout(done.id,view);
      if(!passed)throw Error('Das Testdokument enthält Bibliografiewarnungen.');
    };
    view.actions.append(button('Test-PDF erstellen',async()=>{try{passed=false;await prepare();}catch(e){view.status.textContent=e.message;}}));
    view.actions.append(
      button('Als neues Dokument in Word öffnen',async()=>{
        view.status.textContent='Neues Dokument wird erstellt …';
        try{
          const created=await post('/svc/template-create-project',{template:done.id,title:titleInput.value.trim()},'template-create-project');
          view.close();
          hint('Vorlage „'+done.label+'“ als neues Dokument erstellt. Öffne Word-Ansicht …');
          location.href='/?doc='+encodeURIComponent(created.key||created.project)+'&mode=word';
        }catch(error){view.status.textContent=error.message;}
      },{class:'primary'}),
      button('Auf aktuelles Manuskript anwenden',async()=>{
        view.status.textContent='Wird umgestellt …';
        try{
          await prepare();
          const applied=await post('/svc/template-apply',{text:editor.value,template:done.id});
          view.close();
          await setSource(applied.text,0);
          lastTemplate=done.id;
          await loadTemplates();
          const select=$('#word-page-layout');
          if(select&&[...select.options].some(o=>o.value===done.id))select.value=done.id;
          document.dispatchEvent(new CustomEvent('manuscript-template',{detail:{template:done.id,title:applied.label||done.label,columns:applied.columns||1,applied:true}}));
          document.dispatchEvent(new CustomEvent('manuscript-live-preview-refresh'));
          const reset=$('#template-reset');if(reset)reset.hidden=false;
          hint('Vorlage übernommen'+(applied.copied?.length?', kopiert: '+applied.copied.join(', '):'')+'.');
        }catch(error){view.status.textContent=error.message;}
      }),
      button('Schließen',()=>view.close()));
    view.open();
  }
  async function applyTemplate(){
    await loadTemplates();
    const available=templates.filter(row=>!row.current);
    const view=sheet('template-dialog','Wissenschaftliche Verlagsvorlagen');
    const searchInput=el('input',{type:'search',placeholder:'Verlag oder Klasse filtern (z. B. Elsevier, IEEE, Springer, Nature, MDPI, Wiley, ACM, MedPhys …)','aria-label':'Vorlage suchen'});
    const select=el('select',{size:10,style:'width:100%'});
    const infoBox=el('div',{class:'ws-tpl-info-box',style:'margin-top:8px;padding:10px 12px;border:1px solid var(--line);border-radius:6px;background:var(--panel);font-size:12.5px;line-height:1.45'});
    const renderSelectedInfo=()=>{
      const chosen=available.find(r=>r.id===select.value);
      if(!chosen){infoBox.textContent='Wähle eine Vorlage, um Details zu Layout, Zitierstil und nativem LaTeX-Kompilierungsstatus zu sehen.';return;}
      const verified=chosen.verified===true;
      const statusBadge=el('span',{
        style:`display:inline-block;padding:2px 7px;border-radius:4px;font-size:11.5px;font-weight:600;margin-right:8px;${verified?'background:#e3f1ed;color:#145c4e':'background:#fef3c7;color:#92400e'}`,
        text:verified?'Nativ kompiliert':'Nativer Test verfügbar'
      });
      const metaText=`${chosen.publisher||'Verlag'} · ${chosen.columns===2?'2-spaltig':'1-spaltig'} · Compiler: ${chosen.nativeCompiler||'pdflatex'}${chosen.citationStyle?' · Zitierstil: '+chosen.citationStyle:''}`;
      const nodes=[
        el('div',{style:'display:flex;align-items:center;flex-wrap:wrap;gap:4px;margin-bottom:4px'},statusBadge,el('strong',{text:chosen.label||chosen.id})),
        el('div',{class:'muted',text:metaText}),
      ];
      if(chosen.nativeCompileNote)nodes.push(el('div',{style:'margin-top:4px;color:var(--warn)',text:'Hinweis zum nativen LaTeX-Lauf: '+chosen.nativeCompileNote}));
      if(chosen.submissionPhaseNote)nodes.push(el('div',{style:'margin-top:4px',text:'Einreichungsphase: '+chosen.submissionPhaseNote}));
      infoBox.replaceChildren(...nodes);
    };
    const repaintSelect=()=>{
      const q=searchInput.value.trim().toLowerCase();
      const filtered=q?available.filter(r=>`${r.publisher||''} ${r.label||''} ${r.docclassName||''} ${r.citationStyle||''}`.toLowerCase().includes(q)):available;
      populateTemplateSelect(select,filtered,false);
      if(lastTemplate&&filtered.some(r=>r.id===lastTemplate))select.value=lastTemplate;
      else if(filtered[0])select.value=filtered[0].id;
      renderSelectedInfo();
    };
    searchInput.addEventListener('input',repaintSelect);
    select.addEventListener('change',renderSelectedInfo);
    repaintSelect();
    const titleInput=el('input',{type:'text',placeholder:'Optionaler Titel für neues Dokument'});
    const verifiedCount=available.filter(r=>r.verified!==false&&r.nativeCompileStatus!=='open').length;
    view.body.append(
      el('p',{class:'muted',text:`${available.length} Verlagsvorlagen verfügbar (${verifiedCount} lokal mit MiKTeX bestätigt; Vorlagen mit offenem nativen TeX-Lauf sind transparent gekennzeichnet). Der bisherige Stand wird vor dem Umstellen gesichert.`}),
      el('div',{class:'grid2'},
        field('Verlag / Vorlage suchen',searchInput,true),
        field('Verlagsvorlage',select,true),
        field('Titel (bei neuem Dokument)',titleInput,true)),
      infoBox);
    view.actions.append(button('Test-PDF mit Formel, Tabelle und Abbildung',async()=>{try{await testLayout(select.value,view);}catch(e){view.status.textContent=e.message;}}));
    view.actions.append(
      button('Auf aktuelles Manuskript anwenden',async()=>{
        if(!select.value){view.status.textContent='Bitte eine Vorlage wählen.';return;}
        view.status.textContent='Wird umgestellt …';
        try{
          const done=await post('/svc/template-apply',{text:editor.value,template:select.value});
          view.close();
          await setSource(done.text,0);
          await loadTemplates();
          const topSelect=$('#word-page-layout');
          if(topSelect){
            topSelect.value=[...topSelect.options].some(o=>o.value===select.value)?select.value:'';
          }
          document.dispatchEvent(new CustomEvent('manuscript-template',{detail:{template:select.value,columns:done.columns,title:done.label||select.value,applied:true}}));
          document.dispatchEvent(new CustomEvent('manuscript-live-preview-refresh'));
          const reset=$('#template-reset');if(reset)reset.hidden=false;
          hint('Vorlage „'+(done.label||select.value)+'“ übernommen'+(done.copied?.length?', kopiert: '+done.copied.join(', '):'')+'.');
        }catch(error){view.status.textContent=error.message;}
      },{class:'primary'}),
      button('Als neues Dokument in Word öffnen',async()=>{
        if(!select.value){view.status.textContent='Bitte eine Vorlage wählen.';return;}
        view.status.textContent='Neues Dokument wird erstellt …';
        try{
          const created=await post('/svc/template-create-project',{template:select.value,title:titleInput.value.trim()},'template-create-project');
          view.close();
          location.href='/?doc='+encodeURIComponent(created.key||created.project)+'&mode=word';
        }catch(error){view.status.textContent=error.message;}
      }),
      button('Aus GitHub-Repo laden (.zip)',async()=>{view.close();await importGitHubTemplates();}),
      button('Eigene Vorlage importieren (.zip / .tex / .cls)',async()=>{view.close();await importTemplate();}),
      button('Abbrechen',()=>view.close()));
    view.open();
    searchInput.focus();
  }
  async function importGitHubTemplates(initialRepo=''){
    const view=sheet('github-templates-dialog','LaTeX-Vorlagen (.zip) aus GitHub laden');
    const repoSelect=el('select',{'aria-label':'GitHub Repository auswählen'});
    const listBox=el('div',{class:'gh-tpl-list'},el('p',{class:'muted',text:'Repositories werden geladen …'}));
    const importBtn=button('Ausgewählte Vorlagen importieren',async()=>{
      const checked=[...listBox.querySelectorAll('input[type="checkbox"]:checked')].map(cb=>({path:cb.value,name:cb.dataset.name}));
      if(!checked.length){view.status.textContent='Bitte mindestens eine Vorlage auswählen.';return;}
      importBtn.disabled=true;
      view.status.textContent=`Importiere ${checked.length} Vorlage(n) aus ${repoSelect.value} …`;
      try{
        const done=await post('/github/import-templates',{repository:repoSelect.value,files:checked},'import-github-templates');
        await loadTemplates();
        const okCount=(done.imported||[]).length;
        const errCount=(done.errors||[]).length;
        if(okCount){
          lastTemplate=done.imported[0].id;
          view.close();
          hint(`${okCount} LaTeX-Vorlage(n) aus ${done.repository} importiert`+(errCount?` (${errCount} übersprungen)`:'')+'.');
          await applyTemplate();
        }else{
          view.status.textContent=done.errors?.[0]?.message||'Keine Vorlage konnte importiert werden.';
          importBtn.disabled=false;
        }
      }catch(err){
        view.status.textContent=err.message;
        importBtn.disabled=false;
      }
    },{class:'primary',disabled:true});

    const loadRepoFiles=async()=>{
      const repo=repoSelect.value;
      if(!repo)return;
      importBtn.disabled=true;
      listBox.replaceChildren(el('p',{class:'muted',text:`Suche .zip / .cls / .tex Vorlagen in ${repo} …`}));
      view.status.textContent='';
      try{
        const data=await get('/github/repo-templates?repo='+encodeURIComponent(repo));
        const files=data.files||[];
        if(!files.length){
          listBox.replaceChildren(el('p',{class:'muted',text:`In „${repo}“ wurden keine .zip-, .cls- oder .tex-Vorlagen gefunden.`}));
          return;
        }
        listBox.replaceChildren(...files.map(f=>{
          const isZip=f.name.toLowerCase().endsWith('.zip');
          const cb=el('input',{type:'checkbox',value:f.path,data:{name:f.name}});
          if(isZip)cb.checked=true;
          const kb=f.size?`${Math.max(1,Math.round(f.size/1024))} KB`:'';
          return el('label',{class:'gh-tpl-row'},cb,el('strong',{text:f.name}),el('span',{class:'muted',text:f.path!==f.name?f.path:''}),el('small',{text:kb}));
        }));
        importBtn.disabled=false;
        view.status.textContent=`${files.length} Vorlagen-Datei(en) in ${repo} gefunden. Importierte .zip-Vorlagen gelten für das gesamte Dokument.`;
      }catch(err){
        listBox.replaceChildren();
        view.status.textContent=err.message;
      }
    };

    repoSelect.addEventListener('change',loadRepoFiles);
    view.body.append(
      el('p',{class:'muted',text:'Wähle dein GitHub-Repository (z. B. „editor new“), um hochgeladene LaTeX-Vorlagen (.zip) komplett einzulesen und auf das gesamte Dokument anzuwenden.'}),
      el('div',{class:'gh-repo-bar'},el('label',{text:'Repository'}),repoSelect,button('Aktualisieren',loadRepoFiles)),
      listBox);
    view.actions.append(importBtn,button('Schließen',()=>view.close()));
    view.open();

    try{
      const data=await get('/github/repos');
      const repos=data.repos||[];
      repoSelect.replaceChildren();
      if(!repos.length){
        listBox.replaceChildren(el('p',{class:'muted',text:'Bitte zuerst GitHub unter „Verbindungen → Apps & Dienste“ verbinden.'}));
        return;
      }
      for(const r of repos){
        repoSelect.add(new Option(r.fullName+(r.private?' (privat)':''),r.fullName));
      }
      const preferred=initialRepo||
        repos.find(r=>/editor[\s_-]*new/i.test(r.fullName))?.fullName||
        (data.current&&repos.some(r=>r.fullName===data.current)?data.current:repos[0].fullName);
      repoSelect.value=preferred;
      await loadRepoFiles();
    }catch(err){
      listBox.replaceChildren(el('p',{class:'muted',text:err.message||'GitHub ist noch nicht verbunden. Bitte unter „Verbindungen → Apps & Dienste“ anmelden.'}));
    }
  }
  async function importTemplate(){
    return new Promise(resolve=>{
      const picker=el('input',{type:'file',accept:'.zip,.cls,.tex,.docx,.dotx,.pdf'});
      picker.onchange=async()=>{
        const file=picker.files?.[0];
        if(!file){resolve();return;}
        hint('Vorlage wird eingelesen …');
        try{
          const base64=await new Promise((res,rej)=>{
            const reader=new FileReader();
            reader.onerror=()=>rej(new Error('Datei konnte nicht gelesen werden.'));
            reader.onload=()=>res(String(reader.result||''));
            reader.readAsDataURL(file);
          });
          const payload={filename:file.name,base64};
          if(/\.(docx|dotx|pdf)$/i.test(file.name)){const meta=await post('/project/layout/import',payload);await showDocumentLayout({el,button,editor,post},meta);resolve();return;}
          const done=await post('/svc/template-import',payload,'import-template');
          await loadTemplates();
          lastTemplate=done.id;
          const select=$('#word-page-layout');
          if(select)select.value=done.id;
          hint(done.label+' wurde eingelesen ('+done.files+' Dateien).');
          openImportedTemplateDialog(done,payload);
        }catch(error){hint(error.message);}
        resolve();
      };
      picker.click();
    });
  }
  async function resetTemplate(){
    if(!confirm('Das Manuskript wird auf den Stand vor der Vorlagenänderung zurückgesetzt. Änderungen am Text seit der Umstellung gehen dabei verloren.'))return;
    try{
      const done=await post('/svc/template-reset',{});
      await setSource(done.text,0);
      const reset=$('#template-reset');if(reset)reset.hidden=true;
      hint('Der Stand vor der Vorlagenänderung ist wiederhergestellt.');
    }catch(error){hint(error.message);}
  }

  // ------------------------------------------------------------ build log
  async function buildLog(){
    const view=sheet('buildlog-dialog','Build-Protokoll');
    const lead=el('p');
    const log=el('pre',{style:'max-height:50vh;overflow:auto;white-space:pre-wrap;background:#f6f8f7;padding:8px;border-radius:4px'});
    lead.textContent=$('#state')?.textContent||'Protokoll wird geladen …';
    log.textContent='Wird geladen …';
    view.body.append(lead,log);
    view.actions.append(button('PDF neu erstellen',()=>{view.close();$('#update')?.click();}),button('Schließen',()=>view.close()));
    view.open();
    try{
      const text=(await get('/build-log')).log||'';
      const blob=($('#state')?.textContent||'')+'\n'+text;
      const rules=[['Undefined control sequence','Ein Befehl ist unbekannt. Die Zeile mit dem Ausrufezeichen zeigt ihn.'],
        ['not found','Eine Datei fehlt, meist eine Abbildung oder die Literatur.'],
        ['Missing $','Ein Unterstrich oder ein Dach steht im Text. Eine Formel steht zwischen Dollarzeichen.'],
        ['Misplaced alignment tab','Ein & steht außerhalb einer Tabelle.'],
        ['Emergency stop','LaTeX ist an der genannten Zeile stehen geblieben.']];
      const known=rules.find(([needle])=>blob.includes(needle));
      const bang=text.split(/\r?\n/).map(line=>line.trim()).find(line=>line.startsWith('!'));
      lead.textContent=known?known[1]:bang?'PDF nicht erstellt. '+bang.replace(/^!\s*/,''):($('#state')?.textContent||'Protokoll des letzten Laufs.');
      log.textContent=text||'Zum letzten Lauf liegt kein Protokoll vor.';
      log.scrollTop=log.scrollHeight;
    }
    catch(error){log.textContent=error.message;}
  }

  return {savedLayouts:()=>savedLayouts({el,button,editor,post}),titlePage,abbreviations,crossReference,exportFiles,openOrCreateProject,cloud,applyTemplate,importTemplate,importGitHubTemplates,resetTemplate,buildLog,
    onCloud(listener){cloudListeners.push(listener);},
    ready(){
      loadTemplates();
      get('/svc/cloud').then(data=>tellCloud(data.target)).catch(()=>{});
    }};
}
