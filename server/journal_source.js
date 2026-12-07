import { closeBrace } from './projection.js';

// Keep offsets aligned so extracted fields preserve the original TeX verbatim.
const maskComments = text => text.replace(/(^|[^\\])((?:\\\\)*)%[^\r\n]*/gm,
  (match, before, escapes) => before + escapes + ' '.repeat(match.length - before.length - escapes.length));

function commands(text, name) {
  const clean = maskComments(text);
  const star = name === 'author' || name === 'affil' ? '\\*?' : '';
  const pattern = new RegExp('\\\\' + name + '\\b' + star + '(?:\\s*\\[[^\\]]*\\])?\\s*\\{', 'g');
  const results = [];
  for (const match of clean.matchAll(pattern)) {
    const open = match.index + match[0].length - 1;
    const end = closeBrace(clean, open);
    if (end > open) results.push({ start: match.index, open, end, option: /\[([^\]]*)\]/.exec(match[0])?.[1] || '', value: text.slice(open + 1, end - 1) });
  }
  return results;
}

function environment(text, name) {
  const clean = maskComments(text);
  const begin = new RegExp('\\\\begin\\s*\\{' + name + '\\}').exec(clean);
  const end = new RegExp('\\\\end\\s*\\{' + name + '\\}').exec(clean);
  if (!begin || !end || end.index < begin.index) return null;
  return { start: begin.index, end: end.index + end[0].length, content: text.slice(begin.index + begin[0].length, end.index) };
}

function commandRanges(text, name, argumentCount = 1) {
  const clean = maskComments(text);
  return commands(text, name).map(command => {
    let end = command.end;
    for (let argument = 1; argument < argumentCount; argument++) {
      const match = /^\s*\{/.exec(clean.slice(end));
      if (!match) break;
      end = closeBrace(clean, end + match[0].length - 1);
    }
    return { ...command, end };
  });
}
function replaceArguments(text, name, values) {
  const fields = commands(text, name);
  if (fields.length !== values.length) return null;
  return fields.reduceRight((current, field, index) =>
    current.slice(0, field.open + 1) + values[index] + current.slice(field.end - 1), text);
}

function firstBodySection(text) {
  return /^\s*\\(?:section|chapter)\*?\s*(?:\[[^\]]*\]\s*)?\{/m.exec(maskComments(text))?.index ?? -1;
}

function bibliographyRanges(text) {
  const ranges = commands(text, 'bibliography');
  const manual = environment(text, 'thebibliography');
  if (manual) ranges.push(manual);
  for (const match of maskComments(text).matchAll(/\\printbibliography(?:\[[^\]]*\])?/g)) {
    ranges.push({start: match.index, end: match.index + match[0].length});
  }
  return ranges.sort((x, y) => x.start - y.start);
}

function withoutRanges(text, ranges) {
  let end = text.length;
  for (const range of ranges.sort((a, b) => b.start - a.start || b.end - a.end)) {
    if (range.end > end) continue;
    text = text.slice(0, range.start) + text.slice(range.end);
    end = range.start;
  }
  return text;
}

function markedRegion(text, name) {
  const begin = '% manuscript-' + name + '-start';
  const end = '% manuscript-' + name + '-end';
  const start = text.indexOf(begin);
  const stop = text.indexOf(end, start + begin.length);
  return start >= 0 && stop > start ? text.slice(start + begin.length, stop).trim() : null;
}

function region(name, contents) {
  return ['% manuscript-' + name + '-start', ...contents, '% manuscript-' + name + '-end'];
}

function packageLines(preamble, selected) {
  const selectedNames = new Set(commands(selected, 'usepackage').flatMap(p => p.value.split(',').map(s => s.trim())));
  const layoutPackages = new Set(['geometry', 'fullpage', 'typearea', 'parskip', 'setspace', 'titlesec', 'fancyhdr', 'caption', 'natbib', 'biblatex']);
  const lines = [];
  const portable = markedRegion(preamble, 'portable');
  if (portable !== null) preamble = portable;
  for (const pkg of commands(preamble, 'usepackage')) {
    const names = pkg.value.split(',').map(name => name.trim());
    if (names.some(name => layoutPackages.has(name) || selectedNames.has(name))) continue;
    lines.push(preamble.slice(pkg.start, pkg.end));
  }
  for (const match of maskComments(preamble).matchAll(/^\s*\\(?:newcommand|providecommand|DeclareMathOperator|newcolumntype)\*?\s*\{\\?[a-zA-Z@]+\}(?:\s*\[[^\]]*\]){0,2}\s*\{/gm)) {
    const open = match.index + match[0].length - 1;
    const end = closeBrace(maskComments(preamble), open);
    if (end > open) lines.push(preamble.slice(match.index, end).trim());
  }
  return lines;
}

function linkGroupedFloatCaptions(text) {
  return commands(text, 'caption').reduceRight((body, caption) => {
    const next = /^(\s*\\end\{minipage\}\s*(?:\\centering\s*)?)(\\label\{[^{}]+\})/.exec(body.slice(caption.end));
    if (!next) return body;
    return body.slice(0, caption.end) + next[2] + next[1] + body.slice(caption.end + next[0].length);
  }, text);
}

function documentFields(source) {
  const doc = environment(source, 'document');
  if (!doc) throw new Error('Das Manuskript braucht ein vollständiges LaTeX-Dokument.');
  const preamble = source.slice(0, doc.start);
  const frontmatter = environment(doc.content, 'frontmatter');
  const bodySection = firstBodySection(doc.content);
  const front = frontmatter?.content || (bodySection < 0 ? doc.content : doc.content.slice(0, bodySection));
  const fields = preamble + '\n' + front;
  const title = (commands(fields, 'Title')[0] || commands(fields, 'title')[0])?.value || '';
  const standardAuthors = commands(fields, 'author');
  const authors = standardAuthors.length ? standardAuthors : commands(fields, 'Author');
  const abstract = environment(fields, 'abstract')?.content.trim() || commands(fields, 'abstract')[0]?.value || '';
  const keywords = environment(fields, 'keyword')?.content.trim() || environment(fields, 'keywords')?.content.trim() ||
    environment(fields, 'IEEEkeywords')?.content.trim() || commands(fields, 'keywords')[0]?.value || commands(fields, 'keyword')[0]?.value || '';
  const metadataNames = ['affiliation', 'affil', 'address', 'email', 'ead', 'thanks', 'institute', 'cortext', 'orcid'];
  const extras = metadataNames.flatMap(name => commands(fields, name).map(command => ({...command, name: name === 'affil' ? 'affiliation' : name})))
    .sort((a, b) => a.start - b.start);
  const ranges = bibliographyRanges(doc.content);
  const bodyRanges = [...ranges, ...commands(doc.content, 'bibliographystyle')];
  if (frontmatter) {
    bodyRanges.push(frontmatter);
  } else {
    const header = ['title', 'author', 'date', 'keywords', ...metadataNames];
    for (const name of header) bodyRanges.push(...commands(front, name));
    for (const name of ['abstract', 'keyword', 'keywords', 'IEEEkeywords']) {
      const field = environment(front, name);
      if (field) bodyRanges.push(field);
    }
  }
  const body = markedRegion(doc.content, 'body') ??
    withoutRanges(doc.content, bodyRanges).replace(/^\s*\\(?:maketitle|IEEEpeerreviewmaketitle)\b[ \t]*$/gm, '').trim();
  return { preamble, header: fields, title, authors, abstract, body: linkGroupedFloatCaptions(body), extras, keywords, frontmatter,
    bibliography: ranges.map(range => doc.content.slice(range.start, range.end)) };
}

function authorName(author) {
  return author.value
    .replace(/\\(?:fnm|sur|spfx|sfx)\{([^{}]*)\}/g, '$1')
    .replace(/\\(?:corref|fnref|orcidID|inst)\{[^{}]*\}/g, '')
    .trim();
}

function affiliationText(item) {
  if (item.name === 'ead' || item.name === 'email') return '\\texttt{' + item.value.replaceAll('_', '\\_') + '}';
  const parts = [...item.value.matchAll(/\b(?:organization|addressline|city|postcode|state|country)\s*=\s*\{/g)];
  if (parts.length === 0) return item.value;
  return parts.map(part => {
    const open = part.index + part[0].length - 1;
    return item.value.slice(open + 1, closeBrace(item.value, open) - 1);
  }).filter(Boolean).join(', ');
}

function authorBlock(fields) {
  const institutions = fields.extras.filter(item => ['affiliation', 'address', 'institute'].includes(item.name));
  const labels = new Map(institutions.map((item, index) => [item.option, index + 1]));
  const names = fields.authors.map(author => {
    const marks = author.option.split(',').map(key => labels.get(key.trim())).filter(Boolean);
    return authorName(author) + (marks.length ? '\\textsuperscript{' + marks.join(',') + '}' : '');
  });
  const lines = institutions.map((item, index) => '\\textsuperscript{' + (index + 1) + '}' + affiliationText(item));
  lines.push(...fields.extras.filter(item => !institutions.includes(item) && item.name !== 'thanks').map(affiliationText));
  return { names: names.join(', ').replace(/\\and\b/g, ', '), lines };
}

function authorDetails(fields, author, index) {
  const next = fields.authors[index + 1]?.start ?? Infinity;
  const local = fields.extras.filter(item => item.start > author.start && item.start < next);
  const keys = author.option.split(',').map(key => key.trim()).filter(Boolean);
  const affiliations = keys.length
    ? fields.extras.filter(item => ['affiliation','address','institute'].includes(item.name) && keys.includes(item.option))
    : local.filter(item => ['affiliation','address','institute'].includes(item.name));
  return { affiliations, contacts: local.filter(item => ['email','ead','orcid'].includes(item.name)) };
}

function numberedAuthors(fields) {
  const institutions = [];
  const authors = fields.authors.map((author, index) => {
    const { affiliations, contacts } = authorDetails(fields, author, index);
    const keys = [...new Set(affiliations)].map(item => {
      let found = institutions.indexOf(item);
      if (found < 0) found = institutions.push(item) - 1;
      return found + 1;
    });
    const emails = contacts.filter(item => item.name === 'email' || item.name === 'ead').map(item => item.value);
    return { name: authorName(author), keys, emails };
  });
  return { authors, institutions };
}

function ieeeConferenceAuthors(fields) {
  if (fields.authors.length === 1 && /\\IEEEauthorblockN\s*\{/.test(fields.authors[0].value)) {
    return fields.authors[0].value;
  }
  const authors = fields.authors.map((author, index) => {
    const { affiliations, contacts } = authorDetails(fields, author, index);
    return { name: authorName(author), lines: [...affiliations, ...contacts].map(affiliationText) };
  });
  if (authors.length <= 3 && authors.every(author => author.lines.every(line => line.length <= 42))) {
    return authors.map(({ name, lines }) => '\\IEEEauthorblockN{' + name + '}' +
      (lines.length ? '\n\\IEEEauthorblockA{' + lines.join('\\\\\n') + '}' : '')).join('\n\\and\n');
  }
  const blocks = [...new Set(authors.filter(author => author.lines.length).map(author => author.lines.join('\\\\\n')))];
  const mark = index => '\\IEEEauthorrefmark{' + (index + 1) + '}';
  const names = authors.map(({ name, lines }) => {
    const index = blocks.indexOf(lines.join('\\\\\n'));
    return name + (index >= 0 ? mark(index) : '');
  });
  return '\\IEEEauthorblockN{' + names.join(', ') + '}' + blocks.map((block, index) =>
    '\n\\IEEEauthorblockA{' + mark(index) + block + '}').join('');
}

function articleAuthorBlock(fields, separator = '\n\\and\n') {
  return fields.authors.map((author, index) => {
    const { affiliations, contacts } = authorDetails(fields, author, index);
    return [authorName(author), ...affiliations.map(affiliationText),
      ...contacts.filter(item => item.name === 'email' || item.name === 'ead').map(affiliationText)].join('\\\\\n');
  }).join(separator);
}

export function composeImportedArticleSource(starter, source) {
  const fields = documentFields(source);
  const doc = environment(starter, 'document');
  if (!doc) throw new Error('Das importierte Paket enthält kein vollständiges Beispieldokument.');
  const preamble = starter.slice(0, doc.start);
  return [
    preamble.trimEnd(),
    ...region('portable', packageLines(fields.preamble, preamble)),
    '\\title{' + fields.title + '}',
    '\\author{' + articleAuthorBlock(fields) + '}',
    '\\date{}',
    '\\begin{document}',
    '\\maketitle',
    ...(fields.abstract ? ['\\begin{abstract}', fields.abstract, '\\end{abstract}'] : []),
    ...region('body', [fields.body]),
    ...fields.bibliography,
    '\\end{document}',
    '',
  ].join('\n');
}

function acmAffiliation(item) {
  if (commands(item.value, 'institution').length) return item.value;
  const names = {organization:'institution', addressline:'streetaddress', city:'city', state:'state', postcode:'postcode', country:'country'};
  const parts = [...item.value.matchAll(/\b(organization|addressline|city|postcode|state|country)\s*=\s*\{/g)];
  if (!parts.length) return '\\institution{' + item.value + '}';
  return parts.map(part => {
    const open = part.index + part[0].length - 1;
    return '\\' + names[part[1]] + item.value.slice(open, closeBrace(item.value, open));
  }).join(' ');
}

function removeSampleOxfordFields(text, fields) {
  const simple = ['otherabstract','keywords','access'];
  let clean = withoutRanges(text, [
    ...simple.flatMap(name => commands(text,name)),
    ...commandRanges(text, 'boxedtext', 2),
    ...['received','revised','accepted'].flatMap(name => commandRanges(text,name,3)),
  ]);
  const placeholders = {journaltitle:'Journal Title Here',DOI:'DOI added during production',copyrightyear:'YEAR',pubyear:'YEAR',vol:'XX',issue:'x'};
  for (const [command, sample] of Object.entries(placeholders)) {
    const entries = commands(clean,command);
    clean = replaceArguments(clean,command,entries.map(item => item.value.trim() === sample ? '' : item.value)) || clean;
  }
  const title = commands(clean,'title')[0];
  clean = clean.slice(0,title.start) + '\\title[{' + fields.title + '}]{' + fields.title + '}' + clean.slice(title.end);
  return clean;
}

function replacePublisherFields(header, source, names, additionalRanges = []) {
  const ranges = (text) => names.flatMap(([name, count]) => commandRanges(text, name, count));
  const data = ranges(source).sort((a, b) => a.start - b.start).map(item => source.slice(item.start, item.end));
  const cleaned = withoutRanges(header, [...ranges(header), ...additionalRanges]);
  return { cleaned, data };
}

function plosSource(starter, fields) {
  const sample = environment(starter, 'document');
  const preamble = starter.slice(0, sample.start);
  const {names: authorText, lines} = authorBlock(fields);
  const affiliations = lines.filter(Boolean).join('\\\\\n');
  const bib = fields.bibliography.join('\n');
  const sectionLabels = new Set();
  for (const name of ['section', 'subsection', 'subsubsection']) {
    for (const section of commands(fields.body.replace(/\\(section|subsection|subsubsection)\*/g, '\\$1 '), name)) {
      const label = /^\s*\\label\{([^{}]+)\}/.exec(fields.body.slice(section.end));
      if (label) sectionLabels.add(label[1]);
    }
  }
  const mainText = fields.body.replace(/\\ref\{([^{}]+)\}/g,
    (reference, label) => sectionLabels.has(label) ? '\\nameref{' + label + '}' : reference);
  return [
    preamble.trimEnd(),
    ...region('portable', packageLines(fields.preamble, preamble)),
    '\\setcounter{secnumdepth}{0}',
    '\\title{' + fields.title + '}',
    '\\author{' + authorText + '}',
    '\\renewenvironment{abstract}{\\section*{Abstract}}{}',
    '\\begin{document}',
    '\\vspace*{0.2in}',
    '\\begin{flushleft}',
    '{\\Large\\textbf{\\csname @title\\endcsname}}',
    ...(authorText ? ['\\par', '\\csname @author\\endcsname'] : []),
    ...(affiliations ? ['\\par\\medskip', affiliations] : []),
    '\\end{flushleft}',
    ...(fields.abstract ? ['\\begin{abstract}', fields.abstract, '\\end{abstract}'] : []),
    '\\clearpage',
    '\\newgeometry{top=0.85in,left=1in,right=1in,footskip=0.75in}',
    '\\linenumbers',
    ...region('body', [mainText]),
    '\\nolinenumbers',
    bib,
    '\\end{document}',
    '',
  ].join('\n');
}

function mdpiSource(starter, fields) {
  const document = environment(starter, 'document');
  if (!document) throw new Error('Das MDPI-Paket enthält keine vollständige Einstiegsdatei.');
  const samplePreamble = starter.slice(0, document.start);
  const presetFields = ['Title', 'Author', 'AuthorNames', 'address', 'corres', 'abstract', 'keyword', 'orcidauthorA', 'orcidauthorB'];
  const header = withoutRanges(samplePreamble, presetFields.flatMap(name => commands(samplePreamble, name)));
  const byline = authorBlock(fields);
  const institutions = fields.extras.filter(item => ['affiliation', 'address', 'institute'].includes(item.name));
  const addresses = institutions.map((item, index) => '\\textsuperscript{' + (index + 1) + '} ' + affiliationText(item));
  const contacts = fields.extras.filter(item => ['email', 'ead'].includes(item.name));
  return [
    header.trimEnd(),
    ...region('portable', packageLines(fields.preamble, header)),
    '\\Title{' + fields.title + '}',
    '\\Author{' + byline.names + '}',
    '\\AuthorNames{' + fields.authors.map(authorName).join(', ') + '}',
    '\\address{' + addresses.join(' \\\\ ') + '}',
    ...(contacts.length ? ['\\corres{' + contacts.map(affiliationText).join('; ') + '}'] : []),
    '\\abstract{' + fields.abstract.replace(/\r?\n(?:[ \t]*\r?\n)+/g, '\n') + '}',
    '\\keyword{' + fields.keywords.replace(/\\sep\b/g, '; ') + '}',
    '\\begin{document}',
    ...region('body', [fields.body]),
    ...(fields.bibliography.length ? ['\\begin{adjustwidth}{-\\extralength}{0cm}', '\\reftitle{References}', ...fields.bibliography, '\\end{adjustwidth}'] : []),
    '\\end{document}',
    '',
  ].join('\n');
}

function medicalPhysicsSource(starter, fields) {
  const document = environment(starter, 'document');
  if (!document) throw new Error('Das Medical-Physics-Paket enthält kein vollständiges LaTeX-Dokument.');
  const header = starter.slice(0, document.start).replace(/^[ \t]*\\usepackage(?:\[[^\]]*\])?\{showkeys\}[^\r\n]*/m, '');
  const { names, lines } = authorBlock(fields);
  return [
    header.trimEnd(),
    ...region('portable', packageLines(fields.preamble, header)),
    '\\begin{document}',
    '\\pagenumbering{arabic}',
    '\\pagestyle{plain}',
    '\\begin{center}',
    '{\\Large\\bfseries ' + fields.title + '}\\par',
    ...(names ? [names + '\\par'] : []),
    ...lines.map(line => line + '\\par'),
    '\\end{center}',
    ...(fields.abstract ? ['\\begin{abstract}', fields.abstract, '\\end{abstract}'] : []),
    ...region('body', [fields.body]),
    ...fields.bibliography,
    '\\end{document}',
    '',
  ].join('\n');
}

export function completeJournalBibliography(text, template) {
  const clean = maskComments(text);
  if (!/\\bibliography\s*\{/.test(clean)) return text;
  const styles = commands(text, 'bibliographystyle');
  if (styles.length) {
    return template.docclassName === 'uai2026' && styles.length > 1 ? withoutRanges(text, styles.slice(1)) : text;
  }
  const fallback = {
    IEEEtran: 'IEEEtran',
    elsarticle: /\\documentclass\[[^\]]*\bauthoryear\b/.test(clean) ? 'elsarticle-harv' : 'elsarticle-num',
    'oup-authoring-template': 'oup-plain',
  }[template.docclassName];
  const style = template.bibstyle || fallback;
  if (!style || template.docclassName === 'Definitions/mdpi') return text;
  const bibliography = commands(text, 'bibliography')[0];
  return text.slice(0, bibliography.start) + '\\bibliographystyle{' + style + '}\n' + text.slice(bibliography.start);
}

export function composeJournalSource(starter, source, adapter = '') {
  const fields = documentFields(source);
  if (adapter === 'plos-one') return plosSource(starter, fields);
  if (adapter === 'mdpi') return mdpiSource(starter, fields);
  if (adapter === 'medphys-2021') return medicalPhysicsSource(starter, fields);
  const document = environment(starter, 'document');
  const bodyStart = document ? firstBodySection(document.content) : -1;
  if (bodyStart < 0) throw new Error('In der Beispieldatei fehlt ein eindeutiger Beginn des Manuskripttexts.');
  let header = starter.slice(0, document.start) + '\\begin{document}\n' + document.content.slice(0, bodyStart);
  const titleCommand = commands(header, 'icmltitle').length ? 'icmltitle' : 'title';
  header = replaceArguments(header, titleCommand, [fields.title]);
  if (header === null) throw new Error('In der Beispieldatei fehlt ein eindeutiges Titelfeld.');
  const documentClass = commands(header, 'documentclass')[0];
  const className = documentClass?.value;
  const ieeeConference = className === 'IEEEtran' && documentClass.option.split(',').map(option => option.trim()).includes('conference');
  const isAcm = className === 'acmart' && adapter !== 'pvldb';
  const isWiley = className === 'WileyNJDv5';
  if (isAcm) {
    const sampleFields = [
      ['setcopyright'], ['copyrightyear'], ['acmYear'], ['acmDOI'], ['acmConference', 3],
      ['acmBooktitle'], ['acmISBN'], ['acmJournal'], ['acmVolume'], ['acmNumber'], ['acmArticle'],
      ['acmMonth'], ['acmSubmissionID'], ['received'], ['keywords'], ['ccsdesc'],
    ];
    const ccs = environment(header, 'CCSXML');
    const shortAuthors = commandRanges(header, 'renewcommand', 2).filter(item => item.value === '\\shortauthors');
    const { cleaned, data } = replacePublisherFields(header, fields.header, sampleFields, [ccs, ...shortAuthors].filter(Boolean));
    const originalCcs = environment(fields.header, 'CCSXML');
    if (originalCcs) data.push(fields.header.slice(originalCcs.start, originalCcs.end));
    if (!commands(fields.header, 'setcopyright').length) data.push('\\setcopyright{none}');
    if (!commands(fields.header, 'acmDOI').length) data.push('\\settopmatter{printacmref=false}');
    const position = /^\\maketitle\b/m.exec(maskComments(cleaned))?.index;
    if (position === undefined) throw new Error('Das ACM-Paket enthält kein Titelfeld für die Manuskriptausgabe.');
    header = cleaned.slice(0, position) + data.join('\n') + '\n' + cleaned.slice(position);
  }
  if (isWiley) {
    const sampleFields = [
      ['articletype'], ['received'], ['revised'], ['accepted'], ['journal'], ['volume'], ['copyyear'],
      ['startpage'], ['authormark'], ['titlemark'], ['corres'], ['presentaddress'], ['jnlcitation'], ['keywords'],
    ];
    const { cleaned, data } = replacePublisherFields(header, fields.header, sampleFields, commands(header, 'footnotetext'));
    if (!commands(fields.header, 'articletype').length) data.push('\\articletype{Article}');
    if (!commands(fields.header, 'startpage').length) data.push('\\startpage{1}');
    const position = /^\\maketitle\b/m.exec(maskComments(cleaned))?.index;
    if (position === undefined) throw new Error('Das Wiley-Paket enthält kein Titelfeld für die Manuskriptausgabe.');
    header = cleaned.slice(0, position) + data.join('\n') + '\n' + cleaned.slice(position);
  }
  if (/^cas-(sc|dc)$/.test(className || '')) {
    header = withoutRanges(header, ['graphicalabstract', 'highlights'].map(name => environment(header, name)).filter(Boolean));
    header = withoutRanges(header, ['tnotetext', 'fntext', 'cortext'].flatMap(name => commands(header, name)));
    header = header.replace(/^[ \t]*\\(?:tnotemark|fnmark|cormark)\s*\[[^\]\r\n]*\][ \t]*(?:%[^\r\n]*)?$/gm, '');
  }
  if (className === 'sn-jnl' || className === 'colt2026') {
    const title = commands(header, 'title')[0];
    if (title?.option) header = header.slice(0, title.start) + '\\title{' + title.value + '}' + header.slice(title.end);
  }
  if (className === 'elsarticle') {
    header = withoutRanges(header, commands(header, 'journal'));
    const journal = commands(fields.preamble, 'journal')[0];
    if (journal) {
      const position = environment(header + '\\end{document}', 'document').start;
      header = header.slice(0, position) + '\\journal{' + journal.value + '}\n' + header.slice(position);
    }
  }
  if (className === 'achemso') {
    header = withoutRanges(header, [
      ...['phone', 'fax', 'alsoaffiliation', 'abbreviations', 'keywords'].flatMap(name => commands(header, name)),
      environment(header, 'tocentry'),
    ].filter(Boolean));
    const title = commands(header, 'title')[0];
    header = header.slice(0, title.start) + '\\title{' + title.value + '}' + header.slice(title.end);
    if (fields.keywords) {
      const position = environment(header + '\\end{document}', 'document').start;
      header = header.slice(0, position) + '\\keywords{' + fields.keywords.replace(/\\sep\b/g, ', ') + '}\n' + header.slice(position);
    }
  }
  if (className === 'revtex4-2') {
    header = header.replace(/^[ \t]*\\draft[ \t]*(?:%[^\r\n]*)?$/m, '');
  }
  const authors = commands(header, 'author');
  if (className === 'elsarticle' && /\\begin\{frontmatter\}/.test(header)) {
    const shown = environment(header, 'frontmatter');
    if (!shown) throw new Error('Im Elsevier-Beispiel fehlt der vollständige Frontmatter-Block.');
    let frontmatter = fields.frontmatter?.content;
    if (!frontmatter) {
      const affiliations = [];
      const authorRows = fields.authors.flatMap((author, index) => {
        const details = authorDetails(fields, author, index);
        const keys = [...new Set(details.affiliations)].map(item => {
          let position = affiliations.indexOf(item);
          if (position === -1) position = affiliations.push(item) - 1;
          return 'inst' + (position + 1);
        });
        return ['\\author' + (keys.length ? '[' + keys.join(',') + ']' : '') + '{' + authorName(author) + '}',
          ...details.contacts.filter(item => item.name === 'email' || item.name === 'ead').map(item => '\\ead{' + item.value + '}')];
      });
      frontmatter = ['\\title{' + fields.title + '}', ...authorRows, ...affiliations.map((item, index) =>
        '\\affiliation[inst' + (index + 1) + ']{organization={' + affiliationText(item) + '}}'),
      ...(fields.abstract ? ['\\begin{abstract}', fields.abstract, '\\end{abstract}'] : []),
      ...(fields.keywords ? ['\\begin{keyword}', fields.keywords, '\\end{keyword}'] : [])].join('\n');
    }
    header = header.slice(0, shown.start) + '\\begin{frontmatter}\n' + frontmatter.trim() + '\n\\end{frontmatter}\n' + header.slice(shown.end);
  } else {
    const metadata = authorBlock(fields);
    const ieee = className === 'IEEEtran' || className === 'ieeeaccess';
    const isCas = /^cas-(sc|dc)$/.test(className || '');
    const isPvldb = /\\usepackage\{pvldb\}/.test(maskComments(header));
    const isOxford = className === 'oup-authoring-template';
    const isAcs = className === 'achemso';
    const isRevtex = className === 'revtex4-2';
    const fieldNames = ['affiliation', 'altaffiliation', 'address', 'email', 'ead', 'cortext', 'corref', 'corresp', 'fnref', 'fntext', 'credit', 'correspondingauthor'];
    if (titleCommand === 'icmltitle') {
      const list = environment(header, 'icmlauthorlist');
      if (!list) throw new Error('Im ICML-Beispiel fehlt die Autorenliste.');
      const { authors, institutions } = numberedAuthors(fields);
      const names = authors.map(({ name, keys }) => '\\icmlauthor{' + name + '}{' + keys.map(key => 'inst' + key).join(',') + '}');
      const affiliationRows = institutions.map((item, index) => '\\icmlaffiliation{inst' + (index + 1) + '}{' + affiliationText(item) + '}');
      const contactRows = authors.flatMap(({ name, emails }) => emails.map(email => '\\icmlcorrespondingauthor{' + name + '}{' + email + '}'));
      header = header.slice(0, list.start) + '\\begin{icmlauthorlist}\n' + names.join('\n') + '\n\\end{icmlauthorlist}' + header.slice(list.end);
      header = withoutRanges(header, ['icmlaffiliation', 'icmlcorrespondingauthor', 'icmlsetsymbol'].flatMap(name => commands(header, name).map(item => {
        const second = /^\s*\{/.exec(header.slice(item.end));
        return second ? {...item, end:closeBrace(maskComments(header),item.end + second[0].length - 1)} : item;
      })));
      const pos = environment(header, 'icmlauthorlist').end;
      header = header.slice(0, pos) + '\n' + affiliationRows.concat(contactRows).join('\n') + '\n' + header.slice(pos);
      header = replaceArguments(header, 'icmltitlerunning', [fields.title]) || header;
      header = replaceArguments(header, 'icmlkeywords', [fields.keywords.replace(/\\sep\b/g, ', ')]) || header;
    } else if (commands(header, 'coltauthor').length) {
      const rows = fields.authors.map((author, index) => {
        const { affiliations, contacts } = authorDetails(fields, author, index);
        const emails = contacts.filter(item => item.name === 'email' || item.name === 'ead');
        return '\\Name{' + authorName(author) + '}' + emails.map(item => ' \\Email{' + item.value + '}').join('') +
          (affiliations.length ? '\\\\\n\\addr ' + affiliations.map(affiliationText).join(', ') : '');
      });
      header = replaceArguments(header, 'coltauthor', [rows.join('\n\\AND\n')]);
    } else if (/^aastex/i.test(className || '')) {
      const firstAuthor = authors[0];
      if (!firstAuthor) throw new Error('In der AASTeX-Einstiegsdatei fehlen Autorenfelder.');
      const converted = [];
      const addresses = fields.extras.filter(item => item.name === 'affiliation' || item.name === 'address');
      for (const [index, author] of fields.authors.entries()) {
        const next = fields.authors[index + 1]?.start ?? Infinity;
        const email = fields.extras.find(item => ['email','ead'].includes(item.name) && item.start > author.start && item.start < next);
        if (!email) throw new Error('AASTeX braucht eine E-Mail-Adresse für ' + authorName(author) + '.');
        const keys = author.option.split(',').map(key => key.trim()).filter(Boolean);
        const institutions = keys.length
          ? addresses.filter(item => keys.includes(item.option))
          : addresses.filter(item => item.start > author.start && item.start < next);
        converted.push('\\author{' + authorName(author) + '}', '\\email{' + email.value + '}',
          ...institutions.map(item => '\\affiliation{' + affiliationText(item) + '}'));
      }
      const all = [...authors, ...fieldNames.flatMap(name => commands(header,name))];
      const index = Math.min(...all.map(item => item.start));
      header = withoutRanges(header,all);
      header = header.slice(0,index) + converted.join('\n') + '\n' + header.slice(index);
    } else if (className === 'sn-jnl') {
      const sampleFields = [...authors, ...['affil', 'email', 'equalcont'].flatMap(name => commands(header, name))];
      const start = Math.min(...sampleFields.map(item => item.start));
      if (!Number.isFinite(start)) throw new Error('Das Springer-Nature-Paket enthält keine Autorenfelder.');
      const affiliations = [];
      const authorRows = fields.authors.flatMap((author, index) => {
        const { affiliations: institutions, contacts } = authorDetails(fields, author, index);
        const indices = institutions.map(item => {
          let found = affiliations.indexOf(item);
          if (found < 0) found = affiliations.push(item) - 1;
          return found + 1;
        });
        const emails = contacts.filter(item => item.name === 'email' || item.name === 'ead');
        return ['\\author' + (emails.length ? '*' : '') + (indices.length ? '[' + indices.join(',') + ']' : '') + '{' + authorName(author) + '}',
          ...emails.map(item => '\\email{' + item.value + '}')];
      });
      const rows = authorRows.concat(affiliations.map((item, index) => '\\affil[' + (index + 1) + ']{\\orgname{' + affiliationText(item) + '}}'));
      header = withoutRanges(header, sampleFields);
      header = header.slice(0, start) + rows.join('\n') + '\n' + header.slice(start);
    } else if (className === 'llncs') {
      const sampleFields = [...authors, ...['institute', 'authorrunning', 'titlerunning'].flatMap(name => commands(header, name))];
      const start = Math.min(...sampleFields.map(item => item.start));
      if (!Number.isFinite(start)) throw new Error('Das LNCS-Paket enthält keine Autorenfelder.');
      const affiliations = [];
      const names = fields.authors.map((author, index) => {
        const { affiliations: institutions, contacts } = authorDetails(fields, author, index);
        const entries = institutions.map(affiliationText);
        const emails = contacts.filter(item => item.name === 'email' || item.name === 'ead');
        if (emails.length) entries.push('\\email{' + emails.map(item => item.value).join(', ') + '}');
        if (!entries.length) return authorName(author);
        const address = entries.join('\\\\');
        let found = affiliations.indexOf(address);
        if (found < 0) found = affiliations.push(address) - 1;
        return authorName(author) + '\\inst{' + (found + 1) + '}';
      });
      const rows = ['\\author{' + names.join(' \\and ') + '}', '\\institute{' + affiliations.join(' \\and ') + '}'];
      header = withoutRanges(header, sampleFields);
      header = header.slice(0, start) + rows.join('\n') + '\n' + header.slice(start);
    } else if (isPvldb || isOxford || isAcs || isRevtex || isAcm || isWiley) {
      const demo = ['orcid','authornote','authornotemark','shortauthors',...fieldNames];
      const ranges = [...authors, ...demo.flatMap(name => commands(header,name))];
      const first = Math.min(...ranges.map(item => item.start));
      if (!Number.isFinite(first)) throw new Error('Das Verlagspaket enthält keine Autorenfelder.');
      const converted = [];
      const oxfordAddresses = [];
      for (const [index, author] of fields.authors.entries()) {
        const { affiliations, contacts } = authorDetails(fields,author,index);
        const addressIds = [];
        for (const affiliation of affiliations) {
          if (isOxford || isWiley) {
            let at = oxfordAddresses.indexOf(affiliation.value);
            if (at < 0) { at = oxfordAddresses.length; oxfordAddresses.push(affiliation.value); }
            addressIds.push(at + 1);
          }
        }
        converted.push('\\author' + (addressIds.length ? '[' + addressIds.join(',') + ']' : '') + '{' + authorName(author) + '}');
        if (!isOxford && !isWiley) {
          const affiliationRows = affiliations.map(item => '\\affiliation{' + (isPvldb || isAcm ? acmAffiliation(item) : affiliationText(item)) + '}');
          const contactRows = contacts.filter(item => item.name !== 'orcid' || isPvldb || isAcm)
            .map(item => (item.name === 'orcid' ? '\\orcid' : '\\email') + '{' + item.value + '}');
          converted.push(...(isRevtex ? [...contactRows, ...affiliationRows] : [...affiliationRows, ...contactRows]));
        }
      }
      if (isOxford) {
        converted.push(...oxfordAddresses.map((value,index) => '\\address[' + (index + 1) + ']{' + affiliationText({value}) + '}'));
        const contacts = fields.extras.filter(item=>['email','ead'].includes(item.name));
        if (contacts.length) converted.push('\\corresp{' + contacts.map(affiliationText).join('; ') + '}');
      }
      if (isWiley) {
        converted.push(...oxfordAddresses.map((value, index) =>
          '\\address[' + (index + 1) + ']{\\orgname{' + affiliationText({ value }) + '}}'));
        const contacts = fields.extras.filter(item => item.name === 'email' || item.name === 'ead');
        if (contacts.length && !commands(fields.header, 'corres').length) {
          converted.push('\\corres{' + contacts.map(item => '\\email{' + item.value + '}').join('; ') + '}');
        }
      }
      header = withoutRanges(header,ranges);
      header = header.slice(0,first) + converted.join('\n') + '\n' + header.slice(first);
      if (isOxford) header = removeSampleOxfordFields(header,fields);
    } else if (isCas || className === 'uai2026') {
      const transferable = ['author','affiliation','ead','cortext','corref','fnref','fntext'];
      const existingCas = isCas && fields.frontmatter ? fields.frontmatter.content : '';
      const originalRows = transferable.flatMap(name => commands(existingCas,name))
        .sort((a,b)=>a.start-b.start)
        .map(item=>existingCas.slice(item.start,item.end));
      const profiles = numberedAuthors(fields);
      const sourceFields = existingCas ? originalRows : profiles.authors.flatMap(({ name, keys, emails }) => [
        '\\author' + (keys.length ? '[' + keys.join(',') + ']' : '') + '{' +
          (!isCas && emails.length ? '\\href{mailto:' + emails[0] + '}{' + name + '}' : name) + '}',
        ...(isCas ? emails.map(email => '\\ead{' + email + '}') : []),
      ]).concat(profiles.institutions.map((item, index) => isCas
        ? '\\affiliation[' + (index + 1) + ']{organization={' + affiliationText(item) + '}}'
        : '\\affil[' + (index + 1) + ']{' + affiliationText(item) + '}'));
      const sample = [...authors, ...[...fieldNames, 'affil'].flatMap(name=>commands(header,name))].sort((a,b)=>a.start-b.start);
      const offset=sample[0]?.start;
      if (offset === undefined) throw new Error('Im Originalbeispiel fehlen Autorenfelder.');
      header=withoutRanges(header,sample);
      header=header.slice(0,offset)+sourceFields.join('\n')+'\n'+header.slice(offset);
    } else if (adapter.startsWith('acl-') || adapter === 'usenix-2019') {
      header = replaceArguments(header, 'author', [articleAuthorBlock(fields, adapter.startsWith('acl-') ? '\n\\And\n' : '\n\\and\n')]);
      if (header === null) throw new Error('Die Beispielvorlage enthält kein eindeutiges Autorenfeld.');
    } else if (authors.length && !ieee && (authors.length !== fields.authors.length || fieldNames.some(name=>commands(header,name).length))) {
      if (fields.extras.length) throw new Error('Die Autoren- und Kontaktdaten brauchen eine profilbezogene Zuordnung.');
      const start = authors[0].start;
      header = withoutRanges(header, [...authors, ...fieldNames.flatMap(name=>commands(header,name))]);
      const names = fields.authors.map(authorName).map(name=>'\\author{'+name+'}');
      header = header.slice(0,start)+names.join('\n')+'\n'+header.slice(start);
    } else {
      const values = authors.length === 1
        ? [ieeeConference ? ieeeConferenceAuthors(fields) : ieee && metadata.lines.length
            ? metadata.names + '\\\\' + metadata.lines.join('\\\\')
            : fields.authors.map(authorName).join(' \\and ')]
        : fields.authors.map(authorName);
      header = replaceArguments(header, 'author', values);
      if (header === null) throw new Error('Die Autorenfelder der Vorlage brauchen eine Zuordnung.');
      if (fields.extras.length && !ieee) throw new Error('Die Kontaktdaten brauchen eine profilbezogene Zuordnung.');
    }
  }
  const keywordEnvironment = ['IEEEkeywords', 'keyword', 'keywords'].find(name => environment(header, name));
  const keywords = keywordEnvironment && environment(header, keywordEnvironment);
  const formattedKeywords = fields.keywords.replace(/\\sep\b/g, ', ');
  if (keywords && !(className === 'elsarticle' && fields.frontmatter)) {
    const name = keywordEnvironment;
    const value = name === 'keyword' || /^cas-(sc|dc)$/.test(className || '') ? fields.keywords : formattedKeywords;
    const block = value ? '\\begin{' + name + '}\n' + value + '\n\\end{' + name + '}' : '';
    header = header.slice(0, keywords.start) + block + header.slice(keywords.end);
  }
  if (className === 'sn-jnl') {
    const sampleKeywords = commands(header, 'keywords');
    header = formattedKeywords
      ? replaceArguments(header, 'keywords', [formattedKeywords]) || header
      : withoutRanges(header, sampleKeywords);
  }
  header = withoutRanges(header, ['markboth', 'IEEEpubid'].flatMap(name => commands(header, name).map(item => {
    if (name !== 'markboth') return item;
    const second = /^\s*\{/.exec(header.slice(item.end));
    const end = second ? closeBrace(maskComments(header), item.end + second[0].length - 1) : item.end;
    return {...item, end};
  })));
  const abstract = environment(header, 'abstract');
  if (abstract) {
    const lncsKeywords = className === 'llncs' && formattedKeywords ? '\n\\keywords{' + formattedKeywords + '}' : '';
    header = header.slice(0, abstract.start) + (fields.abstract ? '\\begin{abstract}\n' + fields.abstract + lncsKeywords + '\n\\end{abstract}\n' : '') + header.slice(abstract.end);
  } else if (commands(header, 'abstract').length === 1) {
    header = replaceArguments(header, 'abstract', [fields.abstract]);
  } else if (fields.abstract) {
    throw new Error('Die Vorlage braucht eine Zuordnung für die Zusammenfassung.');
  }
  if (ieeeConference && !keywords && fields.keywords) {
    const position = environment(header, 'abstract')?.end ?? header.length;
    header = header.slice(0, position) + '\n\\begin{IEEEkeywords}\n' + formattedKeywords + '\n\\end{IEEEkeywords}\n' + header.slice(position);
  }
  const begin = /\\begin\{document\}/.exec(maskComments(header));
  const packages = packageLines(fields.preamble, header.slice(0, begin.index));
  const next = header.slice(0, begin.index) + region('portable', packages).join('\n') + '\n' + header.slice(begin.index);
  const style = commands(starter, 'bibliographystyle')[0];
  const hasStyle = commands(next, 'bibliographystyle').length > 0;
  return [
    next.trimEnd(), '', ...region('body', [fields.body]), '',
    ...(style && !hasStyle ? [starter.slice(style.start, style.end)] : []),
    ...fields.bibliography,
    '\\end{document}', '',
  ].join('\n');
}
