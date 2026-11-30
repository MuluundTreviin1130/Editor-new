const $ = selector => document.querySelector(selector);
const fallback = {
  title:'Surrogate models in energy-system optimisation',
  sentence:'A surrogate model has the capability to approximate an expensive simulation.',
  introduction:'Multi-energy systems (MES) connect several forms of energy supply and demand.',
  abbreviation:'Multi-energy system',
};
async function loadReview() {
  try {
    const response = await fetch('/demo/review.json');
    if (response.ok) return await response.json();
  } catch {}
  return fallback;
}

const review = await loadReview();
const state = {corrected:false, latex:false, ai:false, comment:'', citation:false, abbreviation:false, columns:false};
const original = review.sentence;
const concise = original.replace('has the capability to', 'can');
const phrase = 'has the capability to';
const citation = review.citation;
const quote = () => state.corrected ? concise : original;
let index = 0;
let message = '';

const steps = [
  {
    name:'Manuskript & LaTeX', heading:'Dieselbe Quelle, zwei Ansichten',
    help:'Wechsle zwischen lesbarem Manuskript und TeX-Quelltext. Dein Text bleibt in beiden Ansichten synchron.',
    action:() => state.latex ? 'Manuskript anzeigen' : 'LaTeX anzeigen',
    run() { state.latex = !state.latex; message = state.latex ? 'Du siehst jetzt den TeX-Quelltext des Ausschnitts.' : 'Du siehst wieder den formatierten Text.'; },
  },
  {
    name:'Schreibprüfung', heading:'Eine Formulierung straffen',
    help:'Die lange Wendung „has the capability to“ lässt sich hier durch „can“ ersetzen. Inhalt und Aussage bleiben erhalten.',
    action:() => state.corrected ? 'Rückgängig' : 'Vorschlag übernehmen',
    run() { state.corrected = !state.corrected; message = state.corrected ? 'Übernommen. Der LaTeX-Quelltext enthält dieselbe Änderung.' : 'Die ursprüngliche Formulierung ist wieder sichtbar.'; },
  },
  {
    name:'KI', heading:'Mit einer konkreten Frage weiterarbeiten',
    help:'Frage zum Beispiel, ob der erste Satz des Abstracts die Forschungslücke schon deutlich macht.',
    action:() => state.ai ? 'Beispielantwort ausblenden' : 'Beispielantwort zeigen',
    run() { state.ai = !state.ai; message = state.ai ? 'Die Demo zeigt eine vorbereitete Antwort.' : ''; },
  },
  {
    name:'Kommentare & Änderungen', heading:'Rückmeldungen am Text festhalten',
    help:'Hinterlasse eine Anmerkung zu dieser Passage. Wenn du die Stilkorrektur übernommen hast, siehst du hier auch den Unterschied zum Original.',
    action:() => state.comment ? 'Kommentar aktualisieren' : 'Kommentar hinzufügen',
    run() {
      const input = $('#demo-comment-text');
      state.comment = input.value.trim();
      message = state.comment ? 'Der Kommentar ist an diesem Beispielausschnitt hinterlegt.' : 'Gib eine Anmerkung ein.';
    },
  },
  {
    name:'Referenzen', heading:'Eine Quelle im Manuskript wiederfinden',
    help:'Die Demo zeigt eine Referenz aus der Einleitung. Klappe den Kurzbeleg auf und sieh nach, welche Veröffentlichung dahintersteht.',
    action:() => state.citation ? 'Quelle einklappen' : 'Quelle anzeigen',
    run() { state.citation = !state.citation; message = state.citation && citation ? 'Diese Quelle ist im Literaturverzeichnis des Reviews enthalten.' : ''; },
  },
  {
    name:'Abkürzungen', heading:'Kürzel für Leser auflösen',
    help:'Füge „MES“ mit seiner Langform zum Verzeichnis hinzu. In LaTeX erscheint derselbe Eintrag.',
    action:() => state.abbreviation ? 'Eintrag entfernen' : 'MES ins Verzeichnis',
    run() { state.abbreviation = !state.abbreviation; message = state.abbreviation ? 'MES wurde im Beispielverzeichnis ergänzt.' : ''; },
  },
  {
    name:'PDF-Layout', heading:'Ein- und zweispaltig vergleichen',
    help:'Sieh dir an, wie derselbe Ausschnitt im Satz wirkt. Die Demo wechselt das Layout der Vorschau.',
    action:() => state.columns ? 'Einspaltig ansehen' : 'Zweispaltig ansehen',
    run() { state.columns = !state.columns; message = state.columns ? 'Zweispaltige Layoutvorschau' : 'Einspaltige Layoutvorschau'; },
  },
];

function add(tag, text, className) {
  const node = document.createElement(tag);
  node.textContent = text;
  if (className) node.className = className;
  $('#demo-extra').append(node);
  return node;
}

function render() {
  const step = steps[index];
  const intro = index === 4 || index === 5;
  $('#demo-title').textContent = review.title;
  $('#demo-title').title = review.title;
  $('#demo-kicker').textContent = review.isReview ? 'Ausschnitt aus dem PhD-Review' : 'Beispiel-Paper';
  $('#demo-heading').textContent = intro ? 'Introduction' : 'Abstract';
  const paragraph = $('#demo-paragraph');
  paragraph.textContent = intro ? review.introduction || fallback.introduction : quote();
  if (index === 1 && !state.corrected && original.includes(phrase)) {
    const [before, after] = original.split(phrase);
    const mark = document.createElement('mark');
    mark.textContent = phrase;
    paragraph.replaceChildren(before, mark, after);
  }
  $('#demo-extra').replaceChildren();
  if (index === 2 && state.ai) {
    add('strong', 'Beispielantwort', 'example-label');
    add('p', 'Der erste Satz erklärt den Vorteil von Surrogatmodellen. Die Forschungslücke folgt erst danach. Du könntest beides durch eine kurze Überleitung verbinden.', 'example-note');
  }
  if (index === 3) {
    if (state.corrected) add('p', 'Änderung im Entwurf: „' + phrase + '“ → „can“', 'example-note');
    if (state.comment) add('blockquote', state.comment, 'example-note');
  }
  if (index === 4 && state.citation && citation) {
    add('strong', citation.authors + ' (' + citation.year + ')', 'example-label');
    add('p', citation.title, 'example-note');
  }
  if (index === 4 && state.citation && !citation) {
    add('p', 'Hier wird der Eintrag zur ausgewählten Quelle geöffnet.', 'example-note');
  }
  if (index === 5 && state.abbreviation) add('p', 'MES · ' + review.abbreviation, 'example-note');
  const documentPanel = $('#demo-manuscript');
  documentPanel.classList.toggle('demo-two-columns', index === 6 && state.columns);
  if (index === 6) add('p', 'Surrogate-assisted optimisation · Review', 'example-label');
  const section = intro ? '\\section{Introduction}' : '\\begin{abstract}';
  const references = index === 4 && state.citation && citation ? ' \\cite{' + citation.key + '}' : '';
  const abbrev = index === 5 && state.abbreviation ? '\n\n\\begin{description}\n\\item[MES] ' + review.abbreviation + '\n\\end{description}' : '';
  $('#demo-code').textContent = section + '\n\n' + paragraph.textContent + references +
    (intro ? abbrev : '\n\n\\end{abstract}');
  documentPanel.hidden = state.latex;
  $('#demo-source').hidden = !state.latex;
  $('#demo-paper').setAttribute('aria-pressed', String(!state.latex));
  $('#demo-tex').setAttribute('aria-pressed', String(state.latex));
  $('#demo-tool').textContent = step.name;
  $('#demo-description').textContent = step.heading + '. ' + step.help;
  $('#demo-action').textContent = step.action();
  $('#demo-comment').hidden = index !== 3;
  const link = $('#demo-link');
  const doi = citation?.doi;
  link.hidden = !(index === 4 && state.citation && typeof doi === 'string' && /^10\.\d{4,}\/[\w.():;/-]+$/.test(doi));
  if (!link.hidden) link.href = 'https://doi.org/' + doi;
  $('#demo-status').textContent = message || String(index + 1) + ' / ' + steps.length;
  $('#demo-back').disabled = index === 0;
  $('#demo-next').disabled = index === steps.length - 1;
  for (const [position, button] of Array.from($('#demo-steps').children).entries()) {
    button.setAttribute('aria-pressed', String(position === index));
  }
}

function move(position) {
  index = position;
  state.latex = false;
  message = '';
  render();
}

for (const [position, step] of steps.entries()) {
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = step.name;
  button.onclick = () => move(position);
  $('#demo-steps').append(button);
}
$('#demo-action').onclick = () => { steps[index].run(); render(); };
$('#demo-back').onclick = () => move(index - 1);
$('#demo-next').onclick = () => move(index + 1);
$('#demo-paper').onclick = () => { state.latex = false; render(); };
$('#demo-tex').onclick = () => { state.latex = true; render(); };
render();

try {
  const video = '/demo/muluwrites-tour.webm';
  if ((await fetch(video, {method:'HEAD'})).ok) {
    const section = $('#video-info');
    section.querySelector('video').src = video;
    section.hidden = false;
    if (location.hash === '#video-info') section.scrollIntoView();
  }
} catch {}
