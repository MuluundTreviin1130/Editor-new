import assert from 'node:assert/strict';
import { test } from 'node:test';
import { composeJournalSource } from '../server/journal_source.js';

const conferenceStarter = String.raw`\documentclass[conference]{IEEEtran}
\begin{document}
\title{Example title}
\author{\IEEEauthorblockN{Example author}}
\maketitle
\begin{abstract}Example abstract\end{abstract}
\section{Introduction}
Example body.
\end{document}`;

test('IEEE Conference uses the IEEEtran title and author-block commands', () => {
  const source = String.raw`\documentclass{article}
\title{Research Title}
\author{Avery Example}
\affiliation{First University}
\email{avery@example.org}
\author{Blake Example}
\affiliation{Second University}
\begin{document}
\maketitle
\begin{abstract}Actual abstract\end{abstract}
\keywords{energy, modelling}
\section{Introduction}
Actual body.
\end{document}`;
  const output = composeJournalSource(conferenceStarter, source, 'ieee-conf');
  assert.match(output, /\\documentclass\[conference\]\{IEEEtran\}/);
  assert.match(output, /\\title\{Research Title\}/);
  assert.match(output, /\\IEEEauthorblockN\{Avery Example\}\s*\\IEEEauthorblockA\{First University/);
  assert.match(output, /\\and\s*\\IEEEauthorblockN\{Blake Example\}\s*\\IEEEauthorblockA\{Second University\}/);
  assert.match(output, /\\maketitle\s*\\begin\{abstract\}\s*Actual abstract/);
  assert.match(output, /\\begin\{IEEEkeywords\}\s*energy, modelling/);
  assert.doesNotMatch(output, /Example title|Example author|Example abstract|Example keyword|Example body/);
});

test('Elsevier frontmatter carries manuscript metadata and removes demo-only material', () => {
  const starter = String.raw`\documentclass[preprint]{elsarticle}
\journal{Sample Journal}
\begin{document}
\begin{frontmatter}
\title{Sample title}
\author{Sample author}
\begin{abstract}Sample abstract\end{abstract}
\begin{highlights}\item Sample highlight\end{highlights}
\begin{graphicalabstract}Sample graphic\end{graphicalabstract}
\end{frontmatter}
\section{Introduction}
Sample text.
\end{document}`;
  const source = String.raw`\documentclass{article}
\title{Research Title}
\author{Avery Example}
\affiliation{Example University}
\email{avery@example.org}
\begin{document}
\maketitle
\begin{abstract}Actual abstract\end{abstract}
\section{Introduction}
Actual body.
\end{document}`;
  const output = composeJournalSource(starter, source, 'elsarticle-num');
  assert.match(output, /\\author\[inst1\]\{Avery Example\}/);
  assert.match(output, /\\ead\{avery@example.org\}/);
  assert.match(output, /\\affiliation\[inst1\]\{organization=\{Example University\}\}/);
  assert.match(output, /\\begin\{abstract\}\s*Actual abstract/);
  assert.doesNotMatch(output, /Sample (Journal|title|author|abstract|highlight|graphic|text)/);
});

test('ACM preserves PDF metadata setup while removing sample publication data', () => {
  const starter = String.raw`\DocumentMetadata{pdfversion=2.0}
\documentclass[sigconf]{acmart}
\setcopyright{acmlicensed}
\acmDOI{Sample DOI}
\acmConference[Sample acronym]{Sample conference}{Sample date}{Sample venue}
\begin{document}
\title{Sample title}
\author{Sample author}
\email{sample@example.org}
\renewcommand{\shortauthors}{Sample short authors}
\begin{CCSXML}Sample classification\end{CCSXML}
\ccsdesc{Sample descriptor}
\keywords{Sample keywords}
\begin{abstract}Sample abstract\end{abstract}
\maketitle
\section{Introduction}
Sample text.
\end{document}`;
  const source = String.raw`\documentclass{article}
\title{Research Title}
\author{Avery Example}
\affiliation{organization={Example University},city={Vienna},country={Austria}}
\email{avery@example.org}
\begin{document}
\maketitle
\begin{abstract}Actual abstract\end{abstract}
\keywords{energy, modelling}
\section{Introduction}
Actual body.
\end{document}`;
  const output = composeJournalSource(starter, source, 'acmart-sigconf');
  assert.match(output, /\\DocumentMetadata\{pdfversion=2\.0\}/);
  assert.match(output, /\\affiliation\{\\institution\{Example University\} \\city\{Vienna\} \\country\{Austria\}\}/);
  assert.match(output, /\\setcopyright\{none\}/);
  assert.match(output, /\\keywords\{energy, modelling\}[\s\S]*\\maketitle/);
  assert.doesNotMatch(output, /Sample |sample@example\.org/);
});
