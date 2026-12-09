// These cues flag changes for the author's review; they never certify equivalence.
const contrasts = [
  ['Zusammenhang und Ursache', /\b(?:korrelier\w*|zusammenhang|zusammenhängt|assozi\w*|associated|correlat\w*|linked)\b/iu, /\b(?:bewirkt|erhöht|senkt|verursacht|führt zu|caus\w*|increases?|reduces?|leads? to)\b/iu],
  ['Absicht und tatsächliches Verhalten', /\b(?:\w*absicht(?:en)?|beabsichtigt|intention\w*|intend\w*|willingness)\b/iu, /\b(?:teilnahme|mitgliedschaft|beitritt|teilnehmen|participat(?:ion|ed|e)|membership|joined)\b/iu],
];
const qualifiers = [
  ['Unsicherheit', /\b(?:kann|könnt\w*|möglicherweise|vermutlich|may|might|could|possibly|suggests?)\b/iu],
  ['Verneinung', /\b(?:nicht|kein\w*|niemals|never|not|without|neither)\b/iu],
  ['Geltungsbereich', /\b(?:manche|einige|sämtliche|alle|immer|nur|some|all|always|only|under these conditions)\b/iu],
];
export function meaningChanges(before, after) {
  const findings = [];
  for (const [label, one, two] of contrasts) {
    for (const [left, right] of [[one,two],[two,one]]) {
      const was = before.match(left), now = after.match(right);
      if (was && now && !left.test(after) && !right.test(before))
        findings.push({label, before:was[0], after:now[0]});
    }
  }
  for (const [label, re] of qualifiers) {
    const a=before.match(re)?.[0] || '', b=after.match(re)?.[0] || '';
    if (a.toLocaleLowerCase() !== b.toLocaleLowerCase()) findings.push({label,before:a,after:b});
  }
  return findings;
}
function markWords(node, text, words) {
  node.replaceChildren();
  const matches = words.filter(Boolean).flatMap(word => {
    const at = text.indexOf(word);
    return at < 0 ? [] : [{at,end:at+word.length}];
  }).sort((a,b)=>a.at-b.at);
  let position=0;
  for (const m of matches) {
    if (m.at < position) continue;
    const mark=document.createElement('mark');
    mark.textContent=text.slice(m.at,m.end);
    node.append(text.slice(position,m.at),mark);
    position=m.end;
  }
  node.append(text.slice(position));
}
export function compareWording(before, proposed, display = String) {
  const wrapper=document.createElement('div'), columns=document.createElement('div');
  wrapper.className='meaning-comparison';columns.className='meaning-columns';
  const fields=['Original','Vorschlag'].map(label=>{
    const col=document.createElement('div'), title=document.createElement('strong'), paragraph=document.createElement('p');
    title.textContent=label;col.append(title,paragraph);columns.append(col);return paragraph;
  });
  const list=document.createElement('ul'), edit=document.createElement('textarea'), detail=document.createElement('details'), summary=document.createElement('summary');
  edit.setAttribute('aria-label','Formulierung anpassen');edit.value=proposed;
  summary.textContent='Vorschlag anpassen';detail.append(summary,edit);
  function paint() {
    const left=display(before),right=display(edit.value);
    const changes=meaningChanges(left,right);
    markWords(fields[0],left,changes.map(c=>c.before));markWords(fields[1],right,changes.map(c=>c.after));
    list.replaceChildren(...changes.map(c=>{const li=document.createElement('li');li.textContent=c.label+' prüfen';return li;}));
    list.hidden=!changes.length;
  }
  edit.oninput=paint;paint();
  wrapper.append(columns,list,detail);
  return {element:wrapper,value:()=>edit.value.trim()};
}
