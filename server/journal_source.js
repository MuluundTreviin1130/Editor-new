import { closeBrace, decodeLatexAccents } from './projection.js';

// Keep offsets aligned so extracted fields preserve the original TeX verbatim.
const maskComments = text => text.replace(/(^|[^\\])((?:\\\\)*)%[^\r\n]*/gm,
  (match, before, escapes) => before + escapes + ' '.repeat(match.length - before.length - escapes.length));

function commands(text, name) {
  const clean = maskComments(text);
  const pattern = new RegExp('\\\\' + name + '\\b(?:\\s*\\[[^\\]]*\\])?\\s*\\{', 'g');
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
  const keywords = environment(fields, 'keyword')?.content.trim() ||
    environment(fields, 'IEEEkeywords')?.content.trim() || commands(fields, 'keywords')[0]?.value || commands(fields, 'keyword')[0]?.value || '';
  const metadataNames = ['affiliation', 'address', 'email', 'ead', 'thanks', 'institute', 'cortext', 'orcid'];
  const extras = metadataNames.flatMap(name => commands(fields, name).map(command => ({...command, name})))
    .sort((a, b) => a.start - b.start);
  const ranges = bibliographyRanges(doc.content);
  const bodyRanges = [...ranges, ...commands(doc.content, 'bibliographystyle')];
  if (frontmatter) {
    bodyRanges.push(frontmatter);
  } else {
    const header = ['title', 'author', 'date', 'keywords', ...metadataNames];
    for (const name of header) bodyRanges.push(...commands(front, name));
    for (const name of ['abstract', 'keyword', 'IEEEkeywords']) {
      const field = environment(front, name);
      if (field) bodyRanges.push(field);
    }
  }
  const body = markedRegion(doc.content, 'body') ??
    withoutRanges(doc.content, bodyRanges).replace(/^\s*\\(?:maketitle|IEEEpeerreviewmaketitle)\b[ \t]*$/gm, '').trim();
  return { preamble, title, authors, abstract, body: linkGroupedFloatCaptions(body), extras, keywords, frontmatter,
    bibliography: ranges.map(range => doc.content.slice(range.start, range.end)) };
}

function authorName(author) {
  return author.value.replace(/\\(?:corref|fnref)\{[^}]*\}/g, '').trim();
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

export function assertSubmissionFormat(text, template) {
  const shape = commands(text, 'documentclass');
  const expected = commands(template.docclass, 'documentclass')[0];
  const options = optionsText => optionsText.split(',').map(part => part.replace(/\s+/g,'')).filter(Boolean);
  if (shape.length !== 1 || !expected || shape[0].value.trim() !== expected.value.trim()) {
    throw new Error('Die Dokumentklasse passt nicht zur gewählten Verlagsvorlage.');
  }
  const actual = options(shape[0].option);
  const required = options(expected.option);
  if (template.id === 'mdpi') {
    if (!actual[0] || actual[0] === 'journal') throw new Error('Bei MDPI muss im LaTeX-Quelltext das konkrete Zieljournal als Klassenoption angegeben sein.');
    actual.shift();
    required.shift();
  }
  if (actual.sort().join(',') !== required.sort().join(',')) {
    throw new Error('Die Klassenoptionen weichen vom gewählten Einreichungsprofil ab.');
  }
  for (const command of ['input','include','includegraphics','graphicspath','bibliography','addbibresource']) {
    if (commands(text,command).some(item => /(?:^|[{,])\s*(?:[A-Za-z]:[\\/]|[\\/]|\.\.[\\/])/.test(item.value))) {
      throw new Error('Das Manuskript verwendet einen absoluten oder übergeordneten Dateipfad: ' + command);
    }
  }
  const packages = commands(text,'usepackage');
  if (template.id.startsWith('acl-') && !packages.some(pkg => pkg.value === 'acl' && options(pkg.option).includes('review'))) {
    throw new Error('Das ACL-Review-Profil erfordert die Option review im ACL-Paket.');
  }
  if (template.id === 'icml-2026-original' && !packages.some(pkg => pkg.value === 'icml2026' && !options(pkg.option).length)) {
    throw new Error('Das ICML-Review-Profil erfordert das ICML-2026-Paket im Einreichungsmodus.');
  }
}

export function separatePlosFigures(source) {
  const clean = maskComments(source);
  const pattern = /\\begin\{(figure\*?)\}(?:\[[^\]]*\])?([\s\S]*?)\\end\{\1\}/g;
  const figures = [...clean.matchAll(pattern)];
  const assets = [];
  let text = source;
  for (let index = figures.length - 1; index >= 0; index--) {
    const figure = figures[index];
    const start = figure.index;
    const end = start + figure[0].length;
    const float = source.slice(start, end);
    const parts = ['caption', 'label'].flatMap(name => commands(float, name)).sort((a,b) => a.start-b.start);
    if (!commands(float, 'caption').length) throw new Error('Eine PLOS-ONE-Abbildung hat keine Bildlegende.');
    const graphics = commands(float, 'includegraphics');
    if (graphics.length !== 1) {
      throw new Error('PLOS ONE benötigt für Fig ' + (index + 1) + ' eine einzelne externe Datei mit allen Bildteilen.');
    }
    assets.unshift({ source: graphics[0].value.trim(), label: 'Fig' + (index + 1) });
    const legend = parts.map(item => float.slice(item.start,item.end)).join('\n');
    text = text.slice(0,start) + '\\begin{figure}\n' + legend + '\n\\end{figure}' + text.slice(end);
  }
  if (/\\includegraphics\*?\b/.test(maskComments(text))) {
    throw new Error('Eine Abbildung außerhalb eines figure-Blocks lässt sich nicht separat exportieren.');
  }
  return { text, files: assets };
}

export function reviewIdentity(source) {
  const clean = maskComments(source);
  const {authors, extras} = documentFields(source);
  const reviewAuthors = [...authors, ...commands(source,'icmlauthor'),
    ...commands(source,'coltauthor').flatMap(item => commands(item.value,'Name'))];
  const names = reviewAuthors.flatMap(author => decodeLatexAccents(authorName(author)).split(/\\and\b/))
    .map(name => name.trim()).filter(name => /^[\p{L}.’' -]+$/u.test(name) && name.includes(' '));
  const contacts = [
    ...extras.filter(item => ['email','ead','orcid'].includes(item.name)).map(item => item.value),
    ...commands(source,'coltauthor').flatMap(item => commands(item.value,'Email')).map(item => item.value),
    ...commands(source,'icmlcorrespondingauthor').map(item => /^\s*\{([^{}]+)\}/.exec(clean.slice(item.end))?.[1] || ''),
  ].map(value => value.trim()).filter(Boolean);
  if (/\\(?:begin\{(?:acks|acknowledg(?:e)?ments)\}|acknowledg(?:e)?ments\b|(?:sub)?section\*?\s*\{\s*(?:acknowledg(?:e)?ments|danksagung|funding)\b)/i.test(clean)) {
    throw new Error('Die anonyme Review-Fassung enthält eine Danksagung oder einen Förderhinweis.');
  }
  return [...new Set([...names, ...contacts])];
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
  const document = environment(starter, 'document');
  const bodyStart = document ? firstBodySection(document.content) : -1;
  if (bodyStart < 0) throw new Error('In der Beispieldatei fehlt ein eindeutiger Beginn des Manuskripttexts.');
  let header = starter.slice(0, document.start) + '\\begin{document}\n' + document.content.slice(0, bodyStart);
  const titleCommand = commands(header, 'icmltitle').length ? 'icmltitle' : 'title';
  header = replaceArguments(header, titleCommand, [fields.title]);
  if (header === null) throw new Error('In der Beispieldatei fehlt ein eindeutiges Titelfeld.');
  const className = commands(header, 'documentclass')[0]?.value;
  const authors = commands(header, 'author');
  if (className === 'elsarticle' && fields.frontmatter && /\\begin\{frontmatter\}/.test(header)) {
    const shown = environment(header + '\\end{frontmatter}', 'frontmatter');
    if (!shown) throw new Error('LaTeX-Frontmatter konnte nicht übernommen werden.');
    header = header.slice(0, shown.start) + '\\begin{frontmatter}' + fields.frontmatter.content + '\\end{frontmatter}\n';
  } else {
    const metadata = authorBlock(fields);
    const ieee = className === 'IEEEtran' || className === 'ieeeaccess';
    const isCas = /^cas-(sc|dc)$/.test(className || '');
    const isPvldb = /\\usepackage\{pvldb\}/.test(maskComments(header));
    const isOxford = className === 'oup-authoring-template';
    const isAcs = className === 'achemso';
    const fieldNames = ['affiliation', 'altaffiliation', 'address', 'email', 'ead', 'cortext', 'corref', 'corresp', 'fnref', 'fntext', 'credit', 'correspondingauthor'];
    if (titleCommand === 'icmltitle') {
      if (fields.extras.length) throw new Error('Die ICML-Affiliationen brauchen eine profilbezogene Zuordnung.');
      const list = environment(header, 'icmlauthorlist');
      const names = fields.authors.map(authorName).map(name => '\\icmlauthor{' + name + '}{}');
      if (!list) throw new Error('Im ICML-Beispiel fehlt die Autorenliste.');
      header = header.slice(0, list.start) + '\\begin{icmlauthorlist}\n' + names.join('\n') + '\n\\end{icmlauthorlist}' + header.slice(list.end);
      header = withoutRanges(header, ['icmlaffiliation', 'icmlcorrespondingauthor', 'icmlsetsymbol'].flatMap(name => commands(header, name).map(item => {
        const second = /^\s*\{/.exec(header.slice(item.end));
        return second ? {...item, end:closeBrace(maskComments(header),item.end + second[0].length - 1)} : item;
      })));
      header = replaceArguments(header, 'icmltitlerunning', [fields.title]) || header;
      header = replaceArguments(header, 'icmlkeywords', [fields.keywords.replace(/\\sep\b/g, ', ')]) || header;
    } else if (commands(header, 'coltauthor').length) {
      if (fields.extras.length) throw new Error('Die COLT-Autorenadressen brauchen eine profilbezogene Zuordnung.');
      header = replaceArguments(header, 'coltauthor', [fields.authors.map(authorName).map(name => '\\Name{' + name + '}').join(' \\AND ')]);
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
    } else if (isPvldb || isOxford || isAcs) {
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
          if (isOxford) {
            let at = oxfordAddresses.indexOf(affiliation.value);
            if (at < 0) { at = oxfordAddresses.length; oxfordAddresses.push(affiliation.value); }
            addressIds.push(at + 1);
          }
        }
        converted.push('\\author' + (addressIds.length ? '[' + addressIds.join(',') + ']' : '') + '{' + authorName(author) + '}');
        if (!isOxford) {
          converted.push(...affiliations.map(item => '\\affiliation{' + (isPvldb ? acmAffiliation(item) : affiliationText(item)) + '}'));
          converted.push(...contacts.filter(item => item.name !== 'orcid' || isPvldb)
            .map(item => (item.name === 'orcid' ? '\\orcid' : '\\email') + '{' + item.value + '}'));
        }
      }
      if (isOxford) {
        converted.push(...oxfordAddresses.map((value,index) => '\\address[' + (index + 1) + ']{' + affiliationText({value}) + '}'));
        const contacts = fields.extras.filter(item=>['email','ead'].includes(item.name));
        if (contacts.length) converted.push('\\corresp{' + contacts.map(affiliationText).join('; ') + '}');
      }
      header = withoutRanges(header,ranges);
      header = header.slice(0,first) + converted.join('\n') + '\n' + header.slice(first);
      if (isOxford) header = removeSampleOxfordFields(header,fields);
    } else if (isCas && fields.frontmatter && fields.extras.length) {
      const transferable = ['author','affiliation','ead','cortext','corref','fnref','fntext'];
      const sourceFields = transferable.flatMap(name => commands(fields.frontmatter.content,name))
        .sort((a,b)=>a.start-b.start)
        .map(item=>fields.frontmatter.content.slice(item.start,item.end));
      const sample = [...authors, ...fieldNames.flatMap(name=>commands(header,name))].sort((a,b)=>a.start-b.start);
      const offset=sample[0]?.start;
      if (offset === undefined) throw new Error('Im CAS-Beispiel fehlen Autorenfelder.');
      header=withoutRanges(header,sample);
      header=header.slice(0,offset)+sourceFields.join('\n')+'\n'+header.slice(offset);
    } else if (authors.length && !ieee && (authors.length !== fields.authors.length || fieldNames.some(name=>commands(header,name).length))) {
      if (fields.extras.length) throw new Error('Die Autoren- und Kontaktdaten brauchen eine profilbezogene Zuordnung.');
      const start = authors[0].start;
      header = withoutRanges(header, [...authors, ...fieldNames.flatMap(name=>commands(header,name))]);
      const names = fields.authors.map(authorName).map(name=>'\\author{'+name+'}');
      header = header.slice(0,start)+names.join('\n')+'\n'+header.slice(start);
    } else {
      const values = authors.length === 1
        ? [ieee && metadata.lines.length
            ? metadata.names + '\\\\' + metadata.lines.join('\\\\')
            : fields.authors.map(authorName).join(' \\and ')]
        : fields.authors.map(authorName);
      header = replaceArguments(header, 'author', values);
      if (header === null) throw new Error('Die Autorenfelder der Vorlage brauchen eine Zuordnung.');
      if (fields.extras.length && !ieee) throw new Error('Die Kontaktdaten brauchen eine profilbezogene Zuordnung.');
    }
  }
  const keywords = environment(header, 'IEEEkeywords') || environment(header, 'keyword');
  if (keywords && !fields.frontmatter) {
    const name = environment(header, 'IEEEkeywords') ? 'IEEEkeywords' : 'keyword';
    const value = fields.keywords.replace(/\\sep\b/g, ', ');
    const block = value ? '\\begin{' + name + '}\n' + value + '\n\\end{' + name + '}' : '';
    header = header.slice(0, keywords.start) + block + header.slice(keywords.end);
  }
  header = withoutRanges(header, ['markboth', 'IEEEpubid'].flatMap(name => commands(header, name).map(item => {
    if (name !== 'markboth') return item;
    const second = /^\s*\{/.exec(header.slice(item.end));
    const end = second ? closeBrace(maskComments(header), item.end + second[0].length - 1) : item.end;
    return {...item, end};
  })));
  const abstract = environment(header, 'abstract');
  if (abstract) {
    header = header.slice(0, abstract.start) + (fields.abstract ? '\\begin{abstract}\n' + fields.abstract + '\n\\end{abstract}\n' : '') + header.slice(abstract.end);
  } else if (commands(header, 'abstract').length === 1) {
    header = replaceArguments(header, 'abstract', [fields.abstract]);
  } else if (fields.abstract) {
    throw new Error('Die Vorlage braucht eine Zuordnung für die Zusammenfassung.');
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
