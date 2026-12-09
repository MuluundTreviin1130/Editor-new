export function outline(tex) {
  // Ignore headings in comments. Store offsets in the original document.
  const source=tex.replace(/(?<!\\)%[^\n]*/g,s=>' '.repeat(s.length));
  return [...source.matchAll(/\\(?:chapter|section|subsection)\*?(?:\[[^\]]*\])?\{([^{}\n]*(?:\{[^{}]*\}[^{}\n]*)*)\}/g)]
    .map(m=>({name:m[1],start:m.index,body:m.index+m[0].length}));
}
export function escapeProse(s) {
  const special={'\\':'\\textbackslash{}','~':'\\textasciitilde{}','^':'\\textasciicircum{}'};
  return String(s).replace(/[\\{}%$#&_~^]/g,c=>special[c]||'\\'+c);
}
export const projectKinds=[
  'Bachelorarbeit',
  'Masterarbeit',
  'Dissertation / PhD',
  'Fachartikel',
  'Literaturreview',
  'Lehrveranstaltungsskript',
  'Fachbuch / Lehrbuch',
  'Förderantrag',
  'Technischer Bericht',
  'Seminararbeit / Exposé',
];
const chapters={
  Bachelorarbeit:['Einleitung','Forschungsstand','Methodik','Ergebnisse','Diskussion','Fazit'],
  Masterarbeit:['Einleitung','Theoretischer Rahmen','Forschungsfragen','Methodik','Ergebnisse','Diskussion','Fazit'],
  'Dissertation / PhD':['Einleitung','Forschungsstand und Theorie','Forschungsdesign','Empirische Studien','Synthese und Diskussion','Ausblick'],
  Fachartikel:['Introduction','Methods','Results','Discussion','Conclusions'],
  Literaturreview:['Forschungsfrage','Suchstrategie','Auswahl der Studien','Synthese','Limitationen','Fazit'],
  Lehrveranstaltungsskript:['Lernziele und Überblick','Grundlagen und Definitionen','Zentrale Konzepte','Anwendungsbeispiele','Übungsaufgaben','Weiterführende Literatur'],
  'Fachbuch / Lehrbuch':['Vorwort','Grundlagen','Vertiefung und Methoden','Praxis und Fallstudien','Ausblick'],
  'Förderantrag':['Zusammenfassung','Stand der Forschung und Vorarbeiten','Ziele und Arbeitspakete','Zeit- und Ressourcenplan','Risikomanagement und Impact'],
  'Technischer Bericht':['Executive Summary','Ausgangslage und Zielsetzung','Methodik und Datengrundlage','Ergebnisse und Kennzahlen','Handlungsempfehlungen'],
  'Seminararbeit / Exposé':['Einleitung und Fragestellung','Theoretischer Hintergrund','Analyse','Fazit'],
};
export async function projectStore(project,section) {
  if (!project) {
    const projects=await fetch('/projects',{cache:'no-store'}).then(r=>r.json());
    project=projects.find(p=>p.active)?.key;
  }
  if(!project)throw Error('Kein geöffnetes Projekt gefunden.');
  const url='/project/workspace/'+section+'?'+new URLSearchParams({doc:project});
  const response=await fetch(url,{cache:'no-store'});
  if(!response.ok)throw Error('Projektdaten konnten nicht geladen werden.');
  const stored=await response.json();
  return {value:stored.value,async save(value){
    const res=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json','X-Editor-Action':'workspace'},body:JSON.stringify({version:stored.version,value})});
    const result=await res.json();
    if(!res.ok)throw Error(result.message || 'Speichern fehlgeschlagen.');
    stored.version=result.version;
  }};
}
export function workDialog(el,button,title) {
  const dialog=el('dialog',{class:'planning-dialog','aria-label':title});
  const body=el('div',{class:'work-body'}),status=el('p',{role:'status',class:'muted'});
  dialog.append(el('header',{},el('h2',{text:title}),button('Schließen',()=>dialog.close())),body,status);
  dialog.addEventListener('close',()=>dialog.remove(),{once:true});
  document.body.append(dialog);dialog.showModal();
  function action(label,fn,attrs={}) {
    return button(label,async ev=>{const btn=ev.currentTarget;btn.disabled=true;try{await fn();}catch(e){status.textContent=e.message;}finally{btn.disabled=false;}},attrs);
  }
  return {dialog,body,status,action};
}
export function installPlanning({el,button,hint,editor,setSource,projectId,readingList,addHitToBib}) {
  const field=(title,input)=>el('label',{class:'work-field'},title,input);
  const input=(value='')=>el('input',{value});
  const option=(value,label)=>new Option(label,value);
  const kindSelect=()=>el('select',{},...projectKinds.map(k=>option(k,k)));
  async function openProfile(initialKind='') {
    const {body,status,action}=workDialog(el,button,'Projektprofil und Meilensteine');
    try{
      const store=await projectStore(projectId,'profile'),p=store.value || {};
      const kind=kindSelect();kind.value=projectKinds.includes(p.kind)?p.kind:(projectKinds.includes(initialKind)?initialKind:'Fachartikel');
      const fields={}; const grid=el('div',{class:'work-grid'},field('Arbeitsart',kind));
      for(const [key,title] of Object.entries({institution:'Hochschule / Fach',language:'Sprache',style:'Zitierstil',method:'Methode',deadline:'Abgabe',guidelines:'Vorgaben der Hochschule'})){
        const control=input(p[key]||'');if(key==='deadline')control.type='date';fields[key]=control;grid.append(field(title,control));
      }
      const plan=el('textarea',{rows:6}), milestones=el('textarea',{rows:5});
      plan.value=p.outline || (chapters[kind.value]||chapters.Fachartikel).join('\n');
      function plannedMilestones(){
        const due=fields.deadline.value?new Date(fields.deadline.value+'T12:00:00'):null,now=new Date();
        const steps=kind.value==='Literaturreview'?['Suchstrategie festlegen','Screening abschließen','Evidenz synthetisieren','Überarbeiten und einreichen']:
          kind.value==='Lehrveranstaltungsskript'?['Lernziele & Modulstruktur festlegen','Einheiten mit Beispielen schreiben','Übungsaufgaben ergänzen','Druck- und PDF-Layout prüfen']:
          kind.value==='Förderantrag'?['Ausschreibung & Seitenbudget prüfen','State of the Art & Ziele schärfen','Arbeitspakete & Ressourcenplan ausarbeiten','Formalprüfung & Einreichung']:
          ['Forschungsfrage eingrenzen','Literatur und Methode festlegen','Ergebnisse ausarbeiten','Überarbeiten und einreichen'];
        return steps.map((step,i)=>{if(!due || due<now)return step;
          const day=new Date(now.getTime()+(due-now)*[.15,.4,.75,1][i]);return day.toLocaleDateString('de-AT')+' · '+step;
        }).join('\n');
      }
      milestones.value=p.milestones||plannedMilestones();
      const guide=el('p',{class:'muted'});
      const guides={
        Literaturreview:'Lege vor der Suche die Forschungsfrage, Datenbanken und Einschlusskriterien fest.',
        Fachartikel:'Formuliere Forschungsfrage, Methode und Beitrag in je einem Satz.',
        Bachelorarbeit:'Grenze die Frage so ein, dass sie mit deiner Methode und dem verfügbaren Material beantwortbar ist.',
        Masterarbeit:'Leite deine Frage aus dem Forschungsstand ab und erkläre, welchen eigenständigen Beitrag deine Methode ermöglicht.',
        'Dissertation / PhD':'Verbinde den roten Faden aller Teilstudien klar mit dem übergeordneten theoretischen und methodischen Beitrag.',
        Lehrveranstaltungsskript:'Gliedere jede Einheit nach Lernziel, Definition, Beispiel und Übungsaufgabe für klare Nachvollziehbarkeit.',
        'Fachbuch / Lehrbuch':'Achte auf konsistente Terminologie, Kapitelübergänge sowie vollständige Abbildungs- und Stichwortverweise.',
        'Förderantrag':'Ordne jedes Forschungsziel einem messbaren Arbeitspaket, Meilenstein und realistischen Ressourcenbudget zu.',
        'Technischer Bericht':'Stelle zentrale Kennzahlen und Handlungsempfehlungen prägnant in der Executive Summary voran.',
        'Seminararbeit / Exposé':'Fokussiere dich auf eine eng gefasste Fragestellung, nachvollziehbare Struktur und saubere Belege.',
      };
      const showGuide=()=>{guide.textContent=(guides[kind.value]||guides.Fachartikel)+' Verknüpfe jedes Argument mit einer Fundstelle und verwende den vorgegebenen Zitierstil.';};
      kind.onchange=()=>{showGuide();};showGuide();
      const save=async()=>{const v=Object.fromEntries(Object.entries(fields).map(([k,c])=>[k,c.value]));await store.save({...p,...v,kind:kind.value,outline:plan.value,milestones:milestones.value});status.textContent='Projektprofil gespeichert.';};
      const sections=outline(editor.value), progress=el('ul');
      sections.forEach((s,i)=>{const part=editor.value.slice(s.body,sections[i+1]?.start??editor.value.length);
        const words=(part.replace(/\\[a-zA-Z]+/g,' ').match(/\p{L}{2,}/gu)||[]).length;
        const gaps=(part.match(/\[(?:Quelle fehlt|citation needed)\]|\\todo\{[^}]*[Qq]uelle/gi)||[]).length;
        progress.append(el('li',{text:s.name+' · '+words+' Wörter · '+gaps+' offene Quellenmarker'}));});
      body.append(grid,guide,field('Geplante Kapitel, eine Überschrift pro Zeile',plan),
        button('Gliederung für diese Arbeitsart laden',()=>{plan.value=(chapters[kind.value]||chapters.Fachartikel).join('\n');}),field('Meilensteine',milestones),button('Meilensteine aus Arbeitsart und Abgabedatum ableiten',()=>{milestones.value=plannedMilestones();}),
        el('div',{class:'tools'},action('Profil speichern',save,{class:'primary'}),action('Fehlende Kapitel in Entwurf einfügen',async()=>{
          const src=editor.value, at=src.search(/\\bibliograph(?:y|ystyle)\b|\\printbibliography\b|\\end\{document\}/);
          if(at<0)throw Error('Die Dokumentgrenze fehlt.');
          const names=new Set(outline(src).map(s=>s.name.toLowerCase()));
          const add=plan.value.split('\n').map(s=>s.trim()).filter(n=>n&&!names.has(n.toLowerCase())&&names.add(n.toLowerCase())).map(n=>'\\section{'+escapeProse(n)+'}\n').join('\n');
          if(!add){status.textContent='Alle geplanten Kapitel sind bereits vorhanden.';return;}
          await setSource(src.slice(0,at)+'\n'+add+'\n'+src.slice(at),at);await save();
        })),el('h3',{text:'Kapitel im Manuskript'}),progress);
    }catch(error){status.textContent=error.message;}
  }
  async function openBoard() {
    const {body,status,action}=workDialog(el,button,'Material ordnen');
    try {
      const storage=await projectStore(projectId,'cards');
      const cards=storage.value || [],material=el('select',{'aria-label':'Materialquelle'},option('','Eigene Beobachtung'));
      const sources=readingList.items().flatMap(item=>[
        {item,title:item.title},...(item.annotations||[]).map(mark=>({item,mark,title:item.title+' · S. '+mark.page}))]);
      const figs=[...editor.value.matchAll(/\\begin\{figure\*?\}([\s\S]*?)\\end\{figure\*?\}/g)].map(m=>m[1].match(/\\label\{([^}]+)\}/)?.[1]).filter(Boolean);
      sources.forEach((s,i)=>material.add(option('s'+i,s.title)));figs.forEach((f,i)=>material.add(option('f'+i,'Abbildung · '+f)));
      const note=el('textarea',{rows:3,'aria-label':'Beobachtung oder Kernaussage'}),group=input('Argument 1');
      material.onchange=()=>{if(material.value.startsWith('s'))note.value=sources[Number(material.value.slice(1))].mark?.quote || '';};
      const list=el('div',{class:'card-list'}),target=el('select',{'aria-label':'Zielabschnitt'});
      const refreshTargets=()=>{target.replaceChildren(...outline(editor.value).map((s,i)=>option(String(i),s.name)));};refreshTargets();
      let busy=false;
      async function change(next){if(busy)return;busy=true;try{await storage.save(next);cards.splice(0,cards.length,...next);paint();}finally{busy=false;}}
      function paint(){
        list.replaceChildren(...cards.map((c,i)=>el('article',{class:'material-card'},
          el('small',{text:c.group}),el('p',{text:c.note}),el('small',{text:c.sourceTitle||c.ref||''}),
          el('div',{class:'tools'},...[-1,1].map(d=>action(d<0?'↑':'↓',async()=>{
            if(i+d<0||i+d>=cards.length)return;const next=[...cards];[next[i],next[i+d]]=[next[i+d],next[i]];await change(next);
          },{disabled:i+d<0||i+d>=cards.length,'aria-label':d<0?'Karte nach oben':'Karte nach unten'})),
          action('Entfernen',()=>change(cards.filter(x=>x.id!==c.id)))))));
      }
      body.append(field('Materialquelle',material),field('Argument / Gruppe',group),field('Karte',note),action('Karte hinzufügen',async()=>{
        const value=material.value;const source=value.startsWith('s')?sources[Number(value.slice(1))]:null;
        const ref=value.startsWith('f')?figs[Number(value.slice(1))]:'';
        if(!note.value.trim()&&!ref&&!source)throw Error('Schreibe zuerst eine Beobachtung.');
        let key='';if(source)key=source.item.bibkey || (await addHitToBib(source.item))?.key;
        if(source&&!/^[^\s{},\\]+$/.test(key||''))throw Error('Die Quelle konnte nicht in der Projektbibliografie gespeichert werden.');
        const card={id:crypto.randomUUID(),group:group.value.trim()||'Argument 1',note:note.value.trim(),ref,key,page:source?.mark?.page,sourceTitle:source?.title};
        await change([...cards,card]);note.value='';
      }),list,field('Gruppe am Ende dieses Abschnitts einfügen',target),action('Absatzentwurf übernehmen',async()=>{
        const src=editor.value,sections=outline(src),i=Number(target.value);if(!sections[i])throw Error('Zuerst einen Manuskriptabschnitt anlegen.');
        const selected=cards.filter(c=>c.group===(group.value.trim()||'Argument 1'));
        if(!selected.length)throw Error('Für diese Gruppe fehlen Karten.');
        const end=(sections[i+1]?.start??src.length), stop=src.slice(sections[i].body,end).search(/\\bibliograph(?:y|ystyle)\b|\\printbibliography\b|\\end\{document\}/);
        const at=stop<0?end:sections[i].body+stop;
        const paragraph=selected.map(c=>[escapeProse(c.note),c.key?'\\cite'+(c.page?'[S. '+c.page+']':'')+'{'+c.key+'}':'',c.ref?'\\ref{'+c.ref+'}':''].filter(Boolean).join(' ')).join(' ');
        await setSource(src.slice(0,at)+'\n\n'+paragraph+'\n\n'+src.slice(at),at+paragraph.length+2);hint('Absatzentwurf eingefügt.');status.textContent='Im Abschnitt „'+sections[i].name+'“ eingefügt.';
      },{class:'primary'}));paint();
    }catch(error){status.textContent=error.message;}
  }
  if(projectKinds.includes(new URLSearchParams(location.search).get('profil')))queueMicrotask(()=>openProfile(new URLSearchParams(location.search).get('profil')));
  return {openBoard,openProfile};
}
