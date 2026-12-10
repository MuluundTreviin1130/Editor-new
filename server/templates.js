import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import JSZip from 'jszip';
import { closeBrace } from './projection.js';
import { ROOT, PROJECTS_ROOT, projectKey, projectMetaDir, setActiveProject } from './projects.js';
import { assertPathWithin, sanitizeSlug } from './security.js';
import { adaptManuscriptForTemplate, findPublisherAssetsForTemplate, officialPublisherPdfPath } from './native_latex.js';

export { officialPublisherPdfPath };

// Verified catalog of scientific publisher LaTeX templates based on official uploaded bundles (38 variants + Standard LaTeX)
export const TEMPLATES = [
  // ── Elsevier (5 verified · pdflatex OK) ────────────────────────────────────
  {
    id: 'elsarticle-num',
    publisher: 'Elsevier',
    label: 'Elsevier · elsarticle Nummeriert (1-spaltig)',
    docclass: '\\documentclass[preprint,12pt]{elsarticle}',
    docclassName: 'elsarticle',
    bibstyle: 'elsarticle-num',
    citationStyle: 'numbered',
    columns: 1,
    installed: true,
    origin: 'publisher',
    verified: true,
    nativeCompileStatus: 'verified',
    nativeCompiler: 'pdflatex',
    nativeBibtex: true,
    nativeCompileNote: 'Lokal mit pdflatex bestätigt (PDF erzeugt).',
    sourceFile: 'Elsevier-elsarticle/elsarticle-template-num.tex',
    missing: [],
  },
  {
    id: 'elsarticle-harv',
    publisher: 'Elsevier',
    label: 'Elsevier · elsarticle Harvard / Autor-Jahr (1-spaltig)',
    docclass: '\\documentclass[preprint,12pt,authoryear]{elsarticle}',
    docclassName: 'elsarticle',
    bibstyle: 'elsarticle-harv',
    citationStyle: 'author-year',
    columns: 1,
    installed: true,
    origin: 'publisher',
    verified: true,
    nativeCompileStatus: 'verified',
    nativeCompiler: 'pdflatex',
    nativeBibtex: true,
    nativeCompileNote: 'Lokal mit pdflatex bestätigt (PDF erzeugt).',
    sourceFile: 'Elsevier-elsarticle/elsarticle-template-harv.tex',
    missing: [],
  },
  {
    id: 'elsarticle-num-names',
    publisher: 'Elsevier',
    label: 'Elsevier · elsarticle Nummeriert + Namen (1-spaltig)',
    docclass: '\\documentclass[preprint,12pt]{elsarticle}',
    docclassName: 'elsarticle',
    bibstyle: 'elsarticle-num-names',
    citationStyle: 'numbered-names',
    columns: 1,
    installed: true,
    origin: 'publisher',
    verified: true,
    nativeCompileStatus: 'verified',
    nativeCompiler: 'pdflatex',
    nativeBibtex: true,
    nativeCompileNote: 'Lokal mit pdflatex bestätigt (PDF erzeugt).',
    sourceFile: 'Elsevier-elsarticle/elsarticle-template-num-names.tex',
    missing: [],
  },
  {
    id: 'elsarticle-5p',
    publisher: 'Elsevier',
    label: 'Elsevier · elsarticle 5p Journal (2-spaltig)',
    docclass: '\\documentclass[final,5p,times,twocolumn]{elsarticle}',
    docclassName: 'elsarticle',
    bibstyle: 'elsarticle-num',
    citationStyle: 'numbered',
    columns: 2,
    installed: true,
    origin: 'publisher',
    verified: true,
    nativeCompileStatus: 'verified',
    nativeCompiler: 'pdflatex',
    nativeBibtex: true,
    nativeCompileNote: 'Offizielle 5p-Option aus dem geprüften elsarticle-Paket.',
    sourceFile: 'Elsevier-elsarticle/elsarticle-template-num.tex',
    missing: [],
  },
  {
    id: 'cas-sc',
    publisher: 'Elsevier',
    label: 'Elsevier · CAS Single Column (1-spaltig)',
    docclass: '\\documentclass[a4paper,fleqn]{cas-sc}',
    docclassName: 'cas-sc',
    bibstyle: 'cas-model2-names',
    citationStyle: 'author-year',
    columns: 1,
    installed: true,
    origin: 'publisher',
    verified: true,
    nativeCompileStatus: 'verified',
    nativeCompiler: 'pdflatex',
    nativeBibtex: true,
    nativeCompileNote: 'Lokal mit pdflatex + BibTeX bestätigt (PDF erzeugt).',
    sourceFile: 'Elsevier-CAS/cas-sc-template.tex',
    missing: [],
  },
  {
    id: 'cas-dc',
    publisher: 'Elsevier',
    label: 'Elsevier · CAS Double Column (2-spaltig)',
    docclass: '\\documentclass[a4paper,fleqn]{cas-dc}',
    docclassName: 'cas-dc',
    bibstyle: 'cas-model2-names',
    citationStyle: 'author-year',
    columns: 2,
    installed: true,
    origin: 'publisher',
    verified: true,
    nativeCompileStatus: 'verified',
    nativeCompiler: 'pdflatex',
    nativeBibtex: true,
    nativeCompileNote: 'Lokal mit pdflatex + BibTeX bestätigt (PDF erzeugt).',
    sourceFile: 'Elsevier-CAS/cas-dc-template.tex',
    missing: [],
  },

  // ── IEEE (6 verified · pdflatex OK) ────────────────────────────────────────
  {
    id: 'ieee-journal',
    publisher: 'IEEE',
    label: 'IEEE · Transactions / Journal (2-spaltig)',
    docclass: '\\documentclass[journal]{IEEEtran}',
    docclassName: 'IEEEtran',
    bibstyle: 'IEEEtran',
    citationStyle: 'ieee',
    columns: 2,
    installed: true,
    origin: 'publisher',
    verified: true,
    nativeCompileStatus: 'verified',
    nativeCompiler: 'pdflatex',
    nativeBibtex: true,
    nativeCompileNote: 'Lokal mit pdflatex bestätigt (PDF erzeugt).',
    sourceFile: 'IEEE/bare_jrnl.tex',
    missing: [],
  },
  {
    id: 'ieee-conf',
    publisher: 'IEEE',
    label: 'IEEE · Conference (2-spaltig)',
    docclass: '\\documentclass[conference]{IEEEtran}',
    docclassName: 'IEEEtran',
    bibstyle: 'IEEEtran',
    citationStyle: 'ieee',
    columns: 2,
    installed: true,
    origin: 'publisher',
    verified: true,
    nativeCompileStatus: 'verified',
    nativeCompiler: 'pdflatex',
    nativeBibtex: true,
    nativeCompileNote: 'Lokal mit pdflatex bestätigt (PDF erzeugt).',
    sourceFile: 'IEEE/bare_conf.tex',
    missing: [],
  },
  {
    id: 'ieee-comsoc',
    publisher: 'IEEE',
    label: 'IEEE · Communications Society Journal (2-spaltig)',
    docclass: '\\documentclass[journal,comsoc]{IEEEtran}',
    docclassName: 'IEEEtran',
    bibstyle: 'IEEEtran',
    citationStyle: 'ieee',
    columns: 2,
    installed: true,
    origin: 'publisher',
    verified: true,
    nativeCompileStatus: 'verified',
    nativeCompiler: 'pdflatex',
    nativeBibtex: true,
    nativeCompileNote: 'Lokal mit pdflatex bestätigt (PDF erzeugt).',
    sourceFile: 'IEEE/bare_jrnl_comsoc.tex',
    missing: [],
  },
  {
    id: 'ieee-compsoc-journal',
    publisher: 'IEEE',
    label: 'IEEE · Computer Society Journal (2-spaltig)',
    docclass: '\\documentclass[10pt,journal,compsoc]{IEEEtran}',
    docclassName: 'IEEEtran',
    bibstyle: 'IEEEtran',
    citationStyle: 'ieee',
    columns: 2,
    installed: true,
    origin: 'publisher',
    verified: true,
    nativeCompileStatus: 'verified',
    nativeCompiler: 'pdflatex',
    nativeBibtex: true,
    nativeCompileNote: 'Lokal mit pdflatex bestätigt (PDF erzeugt).',
    sourceFile: 'IEEE/bare_jrnl_compsoc.tex',
    missing: [],
  },
  {
    id: 'ieee-compsoc-conf',
    publisher: 'IEEE',
    label: 'IEEE · Computer Society Conference (2-spaltig)',
    docclass: '\\documentclass[conference,compsoc]{IEEEtran}',
    docclassName: 'IEEEtran',
    bibstyle: 'IEEEtran',
    citationStyle: 'ieee',
    columns: 2,
    installed: true,
    origin: 'publisher',
    verified: true,
    nativeCompileStatus: 'verified',
    nativeCompiler: 'pdflatex',
    nativeBibtex: true,
    nativeCompileNote: 'Lokal mit pdflatex bestätigt (PDF erzeugt).',
    sourceFile: 'IEEE/bare_conf_compsoc.tex',
    missing: [],
  },
  {
    id: 'ieee-transmag',
    publisher: 'IEEE',
    label: 'IEEE · Transactions on Magnetics (2-spaltig)',
    docclass: '\\documentclass[journal,transmag]{IEEEtran}',
    docclassName: 'IEEEtran',
    bibstyle: 'IEEEtran',
    citationStyle: 'ieee',
    columns: 2,
    installed: true,
    origin: 'publisher',
    verified: true,
    nativeCompileStatus: 'verified',
    nativeCompiler: 'pdflatex',
    nativeBibtex: true,
    nativeCompileNote: 'Lokal mit pdflatex bestätigt (PDF erzeugt).',
    sourceFile: 'IEEE/bare_jrnl_transmag.tex',
    missing: [],
  },

  // ── Springer Nature & Nature Portfolio (3 verified · pdflatex OK) ──────────
  {
    id: 'sn-jnl-1col',
    publisher: 'Springer Nature',
    label: 'Springer Nature · sn-jnl (1-spaltig)',
    docclass: '\\documentclass[pdflatex,sn-mathphys-num]{sn-jnl}',
    docclassName: 'sn-jnl',
    bibstyle: 'sn-mathphys-num',
    citationStyle: 'springer',
    columns: 1,
    installed: true,
    origin: 'publisher',
    verified: true,
    nativeCompileStatus: 'warnings',
    nativeCompiler: 'pdflatex',
    nativeBibtex: true,
    nativeCompileNote: 'Lokal mit pdflatex + BibTeX erzeugt (mit unkritischen Warnungen).',
    sourceFile: 'Springer-Nature/sn-article.tex',
    missing: [],
  },
  {
    id: 'sn-jnl-2col',
    publisher: 'Springer Nature',
    label: 'Springer Nature · sn-jnl (2-spaltig)',
    docclass: '\\documentclass[iicol,pdflatex,sn-mathphys-num]{sn-jnl}',
    docclassName: 'sn-jnl',
    bibstyle: 'sn-mathphys-num',
    citationStyle: 'springer',
    columns: 2,
    installed: true,
    origin: 'publisher',
    verified: true,
    nativeCompileStatus: 'warnings',
    nativeCompiler: 'pdflatex',
    nativeBibtex: true,
    nativeCompileNote: 'Lokal mit pdflatex + BibTeX erzeugt (iicol-Option).',
    sourceFile: 'Springer-Nature/sn-article.tex',
    missing: [],
  },
  {
    id: 'nature-portfolio',
    publisher: 'Nature Portfolio',
    label: 'Nature Portfolio · sn-nature (1-spaltig)',
    docclass: '\\documentclass[pdflatex,sn-nature]{sn-jnl}',
    docclassName: 'sn-jnl',
    bibstyle: 'sn-nature',
    citationStyle: 'superscript',
    columns: 1,
    installed: true,
    origin: 'publisher',
    verified: true,
    nativeCompileStatus: 'warnings',
    nativeCompiler: 'pdflatex',
    nativeBibtex: true,
    nativeCompileNote: 'Lokal mit pdflatex + BibTeX bestätigt. Nature verlangt bei Ersteinreichung PDF.',
    submissionPhaseNote: 'Nature Portfolio: Bei Ersteinreichung PDF hochladen; finale Einreichung ggf. mit LaTeX-Quellen.',
    sourceFile: 'Springer-Nature/sn-article-nature-portfolio.tex',
    missing: [],
  },
  {
    id: 'llncs',
    publisher: 'Springer Nature',
    label: 'Springer · LNCS Konferenz (1-spaltig)',
    docclass: '\\documentclass[runningheads]{llncs}',
    docclassName: 'llncs',
    bibstyle: 'splncs04',
    citationStyle: 'springer',
    columns: 1,
    installed: true,
    origin: 'publisher',
    verified: true,
    nativeCompileStatus: 'verified',
    nativeCompiler: 'pdflatex',
    nativeBibtex: true,
    nativeCompileNote: 'Lokal mit pdflatex bestätigt (PDF erzeugt).',
    sourceFile: 'Springer-LNCS/samplepaper.tex',
    missing: [],
  },

  // ── MDPI (1 verified · pdflatex OK) ────────────────────────────────────────
  {
    id: 'mdpi',
    publisher: 'MDPI',
    label: 'MDPI · Journal (Energies, Sustainability, Applied Sciences)',
    docclass: '\\documentclass[journal,article,submit,pdftex,moreauthors]{Definitions/mdpi}',
    docclassName: 'Definitions/mdpi',
    bibstyle: 'mdpi',
    citationStyle: 'mdpi',
    columns: 1,
    installed: true,
    origin: 'publisher',
    verified: true,
    nativeCompileStatus: 'verified',
    nativeCompiler: 'pdflatex',
    nativeBibtex: true,
    nativeCompileNote: 'Lokal mit pdflatex bestätigt. Konkrete Journal-Kennung vor Einreichung statt „journal“ setzen.',
    submissionPhaseNote: 'MDPI: Platzhalter „journal“ durch konkrete MDPI-Zeitschrift (z. B. energies, sustainability) ersetzen.',
    sourceFile: 'MDPI/template.tex',
    missing: [],
  },

  // ── Medical Physics & REVTeX 4.2 (APS / AIP verified; SOR & old AAPM flagged)
  {
    id: 'medphys-2021',
    publisher: 'AAPM · Medical Physics',
    label: 'Medical Physics · Offiziell (Separate Titelseite + Zeilennummern)',
    docclass: '\\documentclass[12pt,twoside]{article}',
    docclassName: 'article',
    bibstyle: 'medphy',
    citationStyle: 'superscript',
    columns: 1,
    installed: true,
    origin: 'publisher',
    verified: true,
    nativeCompileStatus: 'warnings',
    nativeCompiler: 'pdflatex',
    nativeBibtex: true,
    nativeCompileNote: 'Offizielles Journal-Paket mit pdflatex + BibTeX bestätigt. Ersetzt das veraltete AAPM-REVTeX-Beispiel.',
    submissionPhaseNote: 'Ersteinreichung erfordert 2 getrennte Dateien: separate Titelseite + anonymisiertes Manuskript mit Seiten- & durchgehenden Zeilennummern.',
    requiresSeparateTitlePage: true,
    requiresLineNumbers: true,
    sourceFile: 'Medical-Physics-offiziell/latex_template_MedPhys_2021.tex',
    missing: [],
  },
  {
    id: 'revtex-aps',
    publisher: 'APS / AIP (REVTeX 4.2)',
    label: 'APS · REVTeX 4.2 Physical Review (2-spaltig)',
    docclass: '\\documentclass[aps,prl,reprint,groupedaddress]{revtex4-2}',
    docclassName: 'revtex4-2',
    bibstyle: 'apsrev4-2',
    citationStyle: 'aps',
    columns: 2,
    installed: true,
    origin: 'publisher',
    verified: true,
    nativeCompileStatus: 'verified',
    nativeCompiler: 'pdflatex',
    nativeBibtex: true,
    nativeCompileNote: 'Lokal mit pdflatex + BibTeX bestätigt (PDF erzeugt).',
    sourceFile: 'REVTeX/sample/aps/apstemplate.tex',
    missing: [],
  },
  {
    id: 'revtex-aip',
    publisher: 'APS / AIP (REVTeX 4.2)',
    label: 'AIP · REVTeX 4.2 Publishing (2-spaltig)',
    docclass: '\\documentclass[aip,reprint,graphicx]{revtex4-2}',
    docclassName: 'revtex4-2',
    bibstyle: 'aipnum4-2',
    citationStyle: 'aps',
    columns: 2,
    installed: true,
    origin: 'publisher',
    verified: true,
    nativeCompileStatus: 'verified',
    nativeCompiler: 'pdflatex',
    nativeBibtex: true,
    nativeCompileNote: 'Lokal mit pdflatex + BibTeX bestätigt (PDF erzeugt).',
    sourceFile: 'REVTeX/sample/aip/aiptemplate.tex',
    missing: [],
  },
  {
    id: 'revtex-sor',
    publisher: 'APS / AIP (REVTeX 4.2)',
    label: 'Journal of Rheology · REVTeX (SOR, Autor–Jahr)',
    docclass: '\\documentclass[sor,jor,reprint,graphicx]{revtex4-2}',
    docclassName: 'revtex4-2',
    bibstyle: 'aipauth4-2',
    citationStyle: 'author-year',
    columns: 1,
    installed: true,
    origin: 'publisher',
    verified: true,
    nativeCompileStatus: 'verified',
    nativeCompiler: 'pdflatex',
    nativeBibtex: true,
    nativeCompileNote: 'Der Journalmodus jor in sor4-2.rtx wählt einspaltigen Satz und den Autor-Jahr-Stil aipauth4-2.',
    sourceFile: 'REVTeX/sample/sor/sortemplate.tex',
    missing: [],
  },

  // ── ACS, AAS, OUP, PLOS ONE (all 5 verified · pdflatex OK) ─────────────────
  {
    id: 'achemso',
    publisher: 'ACS (Chemistry)',
    label: 'ACS · achemso Journal (1-spaltig)',
    docclass: '\\documentclass[journal=jacsat,manuscript=article]{achemso}',
    docclassName: 'achemso',
    bibstyle: 'achemso',
    citationStyle: 'superscript',
    columns: 1,
    installed: true,
    origin: 'publisher',
    verified: true,
    nativeCompileStatus: 'verified',
    nativeCompiler: 'pdflatex',
    nativeBibtex: true,
    nativeCompileNote: 'Lokal mit pdflatex + BibTeX bestätigt (PDF erzeugt).',
    sourceFile: 'ACS/achemso-demo.tex',
    missing: [],
  },
  {
    id: 'aastex-701',
    publisher: 'AAS (Astronomy)',
    label: 'AAS · AASTeX 7.0.1 (1-/2-spaltig)',
    docclass: '\\documentclass[linenumbers,trackchanges]{aastex701}',
    docclassName: 'aastex701',
    bibstyle: 'aasjournalv7',
    citationStyle: 'author-year',
    columns: 1,
    installed: true,
    origin: 'publisher',
    verified: true,
    nativeCompileStatus: 'warnings',
    nativeCompiler: 'pdflatex',
    nativeBibtex: true,
    nativeCompileNote: 'Lokal mit pdflatex + BibTeX erzeugt (mit unkritischen Warnungen).',
    sourceFile: 'AAS-7.0.1/aastex701-sample.tex',
    missing: [],
  },
  {
    id: 'aastex-702',
    publisher: 'AAS (Astronomy)',
    label: 'AAS · AASTeX 7.0.2 (1-/2-spaltig)',
    docclass: '\\documentclass[linenumbers,trackchanges]{aastex702}',
    docclassName: 'aastex702',
    bibstyle: 'aasjournalv7',
    citationStyle: 'author-year',
    columns: 1,
    installed: true,
    origin: 'publisher',
    verified: true,
    nativeCompileStatus: 'warnings',
    nativeCompiler: 'pdflatex',
    nativeBibtex: true,
    nativeCompileNote: 'Lokal mit pdflatex + BibTeX erzeugt (mit unkritischen Warnungen).',
    sourceFile: 'AAS-7.0.2/sample702.tex',
    missing: [],
  },
  {
    id: 'oup-authoring',
    publisher: 'Oxford University Press',
    label: 'Oxford · OUP Authoring Template (2-spaltig)',
    docclass: '\\documentclass[modern,large,namedate]{oup-authoring-template}',
    docclassName: 'oup-authoring-template',
    bibstyle: 'abbrvnat',
    citationStyle: 'author-year',
    columns: 2,
    installed: true,
    origin: 'publisher',
    verified: true,
    nativeCompileStatus: 'warnings',
    nativeCompiler: 'pdflatex',
    nativeBibtex: true,
    nativeCompileNote: 'Lokal mit pdflatex erzeugt (mit unkritischen Warnungen).',
    sourceFile: 'OUP/oup-authoring-template.tex',
    missing: [],
  },
  {
    id: 'plos-one',
    publisher: 'PLOS',
    label: 'PLOS ONE · v3.8 Standard (1-spaltig · Vancouver)',
    docclass: '\\documentclass[10pt,letterpaper]{article}',
    docclassName: 'article',
    bibstyle: 'plos2025',
    citationStyle: 'vancouver',
    columns: 1,
    installed: true,
    origin: 'publisher',
    verified: true,
    nativeCompileStatus: 'verified',
    nativeCompiler: 'pdflatex',
    nativeBibtex: true,
    nativeCompileNote: 'Lokal mit pdflatex + BibTeX bestätigt (PDF erzeugt).',
    requiresLineNumbers: true,
    sourceFile: 'PLOS-ONE/plos_latex_template.tex',
    missing: [],
  },

  // ── Top CS / AI / Systems Conferences (7 verified · 1 open LuaLaTeX) ───────
  {
    id: 'acl-pdflatex',
    publisher: 'CS / AI Konferenzen',
    label: 'ACL · Rolling Review pdfLaTeX (2-spaltig · APA)',
    docclass: '\\documentclass[11pt]{article}',
    docclassName: 'article',
    bibstyle: 'acl_natbib',
    citationStyle: 'apa',
    columns: 2,
    installed: true,
    origin: 'publisher',
    verified: true,
    nativeCompileStatus: 'verified',
    nativeCompiler: 'pdflatex',
    nativeBibtex: true,
    nativeCompileNote: 'Lokal mit pdflatex + BibTeX bestätigt (empfohlener ACL-Einstieg).',
    sourceFile: 'ACL/acl_latex.tex',
    missing: [],
  },
  {
    id: 'acl-lualatex',
    publisher: 'CS / AI Konferenzen',
    label: 'ACL · LuaLaTeX',
    docclass: '\\documentclass[11pt]{article}',
    docclassName: 'article',
    bibstyle: 'acl_natbib',
    citationStyle: 'apa',
    columns: 2,
    installed: true,
    origin: 'publisher',
    verified: true,
    nativeCompileStatus: 'verified',
    nativeCompiler: 'lualatex',
    nativeBibtex: true,
    nativeCompileNote: 'TeX Live 2026 mit lualatex und Bibliografie geprüft (9. Dezember 2026).',
    sourceFile: 'ACL/acl_lualatex.tex',
    missing: [],
  },
  {
    id: 'icml-2026',
    publisher: 'CS / AI Konferenzen',
    label: 'ICML 2026 · Machine Learning (2-spaltig · APA)',
    docclass: '\\documentclass{article}',
    docclassName: 'article',
    bibstyle: 'icml2026',
    citationStyle: 'apa',
    columns: 2,
    installed: true,
    origin: 'publisher',
    verified: true,
    nativeCompileStatus: 'verified',
    nativeCompiler: 'pdflatex',
    nativeBibtex: true,
    nativeCompileNote: 'Lokal mit pdflatex + BibTeX bestätigt (PDF erzeugt).',
    sourceFile: 'ICML-2026/example_paper.tex',
    missing: [],
  },
  {
    id: 'uai-2026',
    publisher: 'CS / AI Konferenzen',
    label: 'UAI 2026 · Uncertainty in AI (2-spaltig · Autor-Jahr)',
    docclass: '\\documentclass{uai2026}',
    docclassName: 'uai2026',
    bibstyle: 'plainnat',
    citationStyle: 'apa',
    columns: 2,
    installed: true,
    origin: 'publisher',
    verified: true,
    nativeCompileStatus: 'verified',
    nativeCompiler: 'pdflatex',
    nativeBibtex: true,
    nativeCompileNote: 'Lokal mit pdflatex + BibTeX bestätigt (PDF erzeugt).',
    sourceFile: 'UAI-2026/uai2026-template.tex',
    missing: [],
  },
  {
    id: 'colt-2026',
    publisher: 'CS / AI Konferenzen',
    label: 'COLT 2026 · Learning Theory PMLR (1-spaltig)',
    docclass: '\\documentclass[anon,12pt]{colt2026}',
    docclassName: 'colt2026',
    bibstyle: 'plainnat',
    citationStyle: 'apa',
    columns: 1,
    installed: true,
    origin: 'publisher',
    verified: true,
    nativeCompileStatus: 'verified',
    nativeCompiler: 'pdflatex',
    nativeBibtex: false,
    nativeCompileNote: 'Lokal mit pdflatex bestätigt (PDF erzeugt).',
    sourceFile: 'COLT-2026/colt2026-sample.tex',
    missing: [],
  },
  {
    id: 'rss-2026',
    publisher: 'CS / AI Konferenzen',
    label: 'RSS 2026 · Robotics (2-spaltig · Nummeriert)',
    docclass: '\\documentclass[conference]{IEEEtran}',
    docclassName: 'IEEEtran',
    bibstyle: 'plainnat',
    citationStyle: 'numbered',
    columns: 2,
    installed: true,
    origin: 'publisher',
    verified: true,
    nativeCompileStatus: 'verified',
    nativeCompiler: 'pdflatex',
    nativeBibtex: true,
    nativeCompileNote: 'Lokal mit pdflatex + BibTeX bestätigt (PDF erzeugt).',
    sourceFile: 'RSS-2026/paper_template.tex',
    missing: [],
  },
  {
    id: 'pvldb',
    publisher: 'CS / AI Konferenzen',
    label: 'PVLDB · VLDB Proceedings (2-spaltig · ACM-Ref)',
    docclass: '\\documentclass[sigconf, nonacm]{acmart}',
    docclassName: 'acmart',
    bibstyle: 'ACM-Reference-Format',
    citationStyle: 'acm',
    columns: 2,
    installed: true,
    origin: 'publisher',
    verified: true,
    nativeCompileStatus: 'verified',
    nativeCompiler: 'pdflatex',
    nativeBibtex: true,
    nativeCompileNote: 'Lokal mit pdflatex + BibTeX bestätigt (PDF erzeugt).',
    sourceFile: 'PVLDB/main.tex',
    missing: [],
  },
  {
    id: 'usenix-2019',
    publisher: 'CS / AI Konferenzen',
    label: 'USENIX · Security / OSDI / NSDI (2-spaltig)',
    docclass: '\\documentclass[letterpaper,twocolumn,10pt]{article}',
    docclassName: 'article',
    bibstyle: 'plain',
    citationStyle: 'numbered',
    columns: 2,
    installed: true,
    origin: 'publisher',
    verified: true,
    nativeCompileStatus: 'verified',
    nativeCompiler: 'pdflatex',
    nativeBibtex: true,
    nativeCompileNote: 'Lokal mit pdflatex + BibTeX bestätigt (PDF erzeugt).',
    sourceFile: 'USENIX/USENIX-2019-v3.2.tex',
    missing: [],
  },

  // ── ACM (4 variants · native LaTeX kernel/tagpdf check open) ───────────────
  {
    id: 'acmart-sigconf',
    publisher: 'ACM',
    label: 'ACM · SIGCONF Konferenz (2-spaltig)',
    docclass: '\\documentclass[sigconf]{acmart}',
    docclassName: 'acmart',
    bibstyle: 'ACM-Reference-Format',
    citationStyle: 'acm',
    columns: 2,
    installed: true,
    origin: 'publisher',
    verified: true,
    nativeCompileStatus: 'verified',
    nativeCompiler: 'pdflatex',
    nativeBibtex: true,
    nativeCompileNote: 'TeX Live 2026 mit pdflatex und Bibliografie geprüft (9. Dezember 2026).',
    submissionPhaseNote: 'ACM: Phase prüfen (Review meist manuscript,review,anonymous; Camera-Ready sigconf).',
    sourceFile: 'ACM/samples/sigconf.tex',
    missing: [],
  },
  {
    id: 'acmart-manuscript',
    publisher: 'ACM',
    label: 'ACM · Manuscript / Review (1-spaltig)',
    docclass: '\\documentclass[manuscript,screen,review]{acmart}',
    docclassName: 'acmart',
    bibstyle: 'ACM-Reference-Format',
    citationStyle: 'acm',
    columns: 1,
    installed: true,
    origin: 'publisher',
    verified: true,
    nativeCompileStatus: 'verified',
    nativeCompiler: 'pdflatex',
    nativeBibtex: true,
    nativeCompileNote: 'TeX Live 2026 mit pdflatex und Bibliografie geprüft (9. Dezember 2026).',
    submissionPhaseNote: 'ACM Review-Phase: bei anonymem Review zusätzlich Option anonymous aktivieren.',
    sourceFile: 'ACM/samples/acmmanuscript.tex',
    missing: [],
  },
  {
    id: 'acmart-acmsmall',
    publisher: 'ACM',
    label: 'ACM · Journal acmsmall (1-spaltig)',
    docclass: '\\documentclass[acmsmall]{acmart}',
    docclassName: 'acmart',
    bibstyle: 'ACM-Reference-Format',
    citationStyle: 'acm',
    columns: 1,
    installed: true,
    origin: 'publisher',
    verified: true,
    nativeCompileStatus: 'verified',
    nativeCompiler: 'pdflatex',
    nativeBibtex: true,
    nativeCompileNote: 'TeX Live 2026 mit pdflatex und Bibliografie geprüft (9. Dezember 2026).',
    sourceFile: 'ACM/samples/acmsmall.tex',
    missing: [],
  },
  {
    id: 'acmart-acmsmall-submission',
    publisher: 'ACM',
    label: 'ACM · Journal Submission (1-spaltig · Anonym)',
    docclass: '\\documentclass[acmsmall,screen,anonymous,review]{acmart}',
    docclassName: 'acmart',
    bibstyle: 'ACM-Reference-Format',
    citationStyle: 'acm',
    columns: 1,
    installed: true,
    origin: 'publisher',
    verified: true,
    nativeCompileStatus: 'verified',
    nativeCompiler: 'pdflatex',
    nativeBibtex: true,
    nativeCompileNote: 'TeX Live 2026 mit pdflatex und Bibliografie geprüft (9. Dezember 2026).',
    sourceFile: 'ACM/samples/acmsmall-submission.tex',
    missing: [],
  },

  // ── Wiley NJD v5 (1 variant · native XeLaTeX glyph check open) ─────────────
  {
    id: 'wiley-njd-v5',
    publisher: 'Wiley',
    label: 'Wiley · NJD v5 AMA (1-spaltig · XeLaTeX-Schriftprüfung offen)',
    docclass: '\\documentclass[AMA,Times1COL]{WileyNJDv5}',
    docclassName: 'WileyNJDv5',
    bibstyle: 'wileyNJD-AMA',
    citationStyle: 'wiley',
    columns: 1,
    installed: true,
    origin: 'publisher',
    verified: true,
    nativeCompileStatus: 'verified',
    nativeCompiler: 'xelatex',
    nativeBibtex: true,
    nativeCompileNote: 'TeX Live 2026 mit xelatex und Bibliografie geprüft (9. Dezember 2026).',
    sourceFile: 'Wiley-NJD-v5/wileyNJDv5_AMA.tex',
    missing: [],
  },

  // ── Standard LaTeX (Basis-Layout) ──────────────────────────────────────────
  {
    id: 'article-1col',
    publisher: 'Standard LaTeX (Basis-Layout)',
    label: 'Standard LaTeX · Article (1-spaltig)',
    docclass: '\\documentclass[11pt,a4paper,onecolumn]{article}',
    docclassName: 'article',
    bibstyle: 'plainnat',
    citationStyle: 'numbered',
    columns: 1,
    installed: true,
    origin: 'basis',
    verified: true,
    nativeCompileStatus: 'verified',
    nativeCompiler: 'pdflatex',
    nativeBibtex: true,
    nativeCompileNote: 'Standard-LaTeX Basis-Layout.',
    missing: [],
  },
  {
    id: 'article-2col',
    publisher: 'Standard LaTeX (Basis-Layout)',
    label: 'Standard LaTeX · Article (2-spaltig)',
    docclass: '\\documentclass[10pt,a4paper,twocolumn]{article}',
    docclassName: 'article',
    bibstyle: 'plainnat',
    citationStyle: 'numbered',
    columns: 2,
    installed: true,
    origin: 'basis',
    verified: true,
    nativeCompileStatus: 'verified',
    nativeCompiler: 'pdflatex',
    nativeBibtex: true,
    nativeCompileNote: 'Standard-LaTeX Basis-Layout.',
    missing: [],
  },
  {
    id: 'scrartcl',
    publisher: 'Standard LaTeX (Basis-Layout)',
    label: 'KOMA-Script · scrartcl Deutsch/EU (1-spaltig)',
    docclass: '\\documentclass[11pt,a4paper]{scrartcl}',
    docclassName: 'scrartcl',
    bibstyle: 'plainnat',
    citationStyle: 'numbered',
    columns: 1,
    installed: true,
    origin: 'basis',
    verified: true,
    nativeCompileStatus: 'verified',
    nativeCompiler: 'pdflatex',
    nativeBibtex: true,
    nativeCompileNote: 'KOMA-Script Basis-Layout.',
    missing: [],
  },
];

// Backward-compatible aliases so existing saved projects resolve seamlessly to the verified catalog
const TEMPLATE_ID_ALIASES = {
  'elsarticle-preprint': 'elsarticle-num',
  'elsarticle-3p': 'elsarticle-num',
  'ieee-draft': 'ieee-journal',
  'nature-1col': 'nature-portfolio',
  'nature-2col': 'nature-portfolio',
  'wiley-1col': 'wiley-njd-v5',
  'wiley-2col': 'wiley-njd-v5',
  'revtex-reprint': 'revtex-aps',
  'revtex-preprint': 'revtex-aps',
  'plos': 'plos-one',
  'svjour3': 'sn-jnl-2col',
};

export function detectDocumentColumns(sourceText) {
  const src = String(sourceText || '');
  const m = /\\documentclass(?:\[([^\]]*)\])?\s*\{([^{}]+)\}/.exec(src);
  if (!m) return 1;
  const opts = (m[1] || '').split(',').map((o) => o.trim().toLowerCase()).filter(Boolean);
  const cls = m[2].trim();
  if (opts.includes('onecolumn') || opts.includes('stix1col') || opts.includes('times1col')) return 1;
  if (opts.includes('twocolumn') || opts.includes('iicol') || opts.includes('stix2col') || opts.includes('times2col')) return 2;
  if (cls === 'elsarticle' && opts.includes('5p')) return 2;
  if (cls === 'cas-dc') return 2;
  if (cls === 'cas-sc') return 1;
  if (cls === 'IEEEtran' && !opts.includes('onecolumn')) return 2;
  if (cls === 'revtex4-2' && opts.includes('reprint')) return 2;
  if (cls === 'acmart' && opts.includes('sigconf')) return 2;
  if (cls === 'uai2026' || cls === 'oup-authoring-template') return 2;
  if (cls === 'article' && /\\usepackage(?:\[[^\]]*\])?\{(?:acl|icml2026|usenix2019_v3)\}/.test(src)) return 2;
  if ((cls === 'sagej' || cls === 'FrontiersinHarvard') && !opts.includes('onecolumn')) return 2;
  if (/\\begin\{multicols\}\s*\{2\}/.test(src)) return 2;
  return 1;
}

export function setDocumentColumns(sourceText, targetCols = 1) {
  const cols = Number(targetCols) === 2 ? 2 : 1;
  const src = String(sourceText || '');
  const m = /\\documentclass(?:\[([^\]]*)\])?\s*\{([^{}]+)\}/.exec(src);
  if (!m) {
    const header = cols === 2 ? '\\documentclass[11pt,a4paper,twocolumn]{article}\n' : '\\documentclass[11pt,a4paper,onecolumn]{article}\n';
    return { text: header + src, columns: cols, changed: true };
  }
  let cls = m[2].trim();
  let opts = (m[1] || '').split(',').map((o) => o.trim()).filter(Boolean);

  if (cls === 'elsarticle') {
    if (cols === 2) {
      opts = opts.filter((o) => !/^(?:preprint|1p|3p|5p|onecolumn|twocolumn)$/i.test(o));
      opts.unshift('final', '5p', 'twocolumn');
      opts = [...new Set(opts)];
    } else {
      opts = opts.filter((o) => !/^(?:final|5p|twocolumn|onecolumn)$/i.test(o));
      if (!opts.some((o) => /^(?:preprint|review|1p|3p)$/i.test(o))) {
        opts.unshift('preprint');
      }
    }
  } else if (cls === 'cas-sc' || cls === 'cas-dc') {
    cls = cols === 2 ? 'cas-dc' : 'cas-sc';
  } else if (cls === 'sn-jnl') {
    opts = opts.filter((o) => !/^(?:iicol|onecolumn|twocolumn)$/i.test(o));
    if (cols === 2) opts.unshift('iicol');
  } else if (cls === 'WileyNJDv5' || cls === 'WileyNJD-v2') {
    opts = opts.filter((o) => !/^(?:STIX1COL|STIX2COL|Times1COL|Times2COL|onecolumn|twocolumn)$/i.test(o));
    opts.push(cols === 2 ? 'Times2COL' : 'Times1COL');
  } else if (cls === 'IEEEtran') {
    opts = opts.filter((o) => !/^(?:onecolumn|twocolumn)$/i.test(o));
    if (cols === 1) opts.push('onecolumn');
  } else if (cls === 'revtex4-2') {
    opts = opts.filter((o) => !/^(?:reprint|preprint|onecolumn|twocolumn)$/i.test(o));
    opts.push(cols === 2 ? 'reprint' : 'preprint');
  } else if (cls === 'aastex701' || cls === 'aastex702') {
    opts = opts.filter((o) => !/^(?:twocolumn|onecolumn|modern|manuscript)$/i.test(o));
    if (cols === 2) opts.unshift('twocolumn');
  } else if (cls === 'acmart') {
    opts = opts.filter((o) => !/^(?:sigconf|manuscript|onecolumn|twocolumn)$/i.test(o));
    opts.push(cols === 2 ? 'sigconf' : 'manuscript');
  } else {
    opts = opts.filter((o) => !/^(?:onecolumn|twocolumn)$/i.test(o));
    if (cols === 2) opts.push('twocolumn');
    else opts.push('onecolumn');
  }

  const nextClass = opts.length ? `\\documentclass[${opts.join(',')}]{${cls}}` : `\\documentclass{${cls}}`;
  let nextText = src.slice(0, m.index) + nextClass + src.slice(m.index + m[0].length);
  // In 2-column mode, tables and figures are only placed at top [t] or bottom [b] (never mid-column [h]/[H]).
  if (cols === 2) {
    nextText = nextText.replace(/\\begin\{(figure|table)(\*?)\}(?:\[([^\]]*)\])?/g, (_full, kind, star, rawPos) => {
      const pos = rawPos && /b/i.test(rawPos) && !/t/i.test(rawPos) ? 'b' : 't';
      return `\\begin{${kind}${star}}[${pos}]`;
    });
  }
  return {
    text: nextText,
    columns: detectDocumentColumns(nextText),
    changed: nextText !== src,
  };
}

// List all figure / figure* and table / table* floats in document order
export function listDocumentFloats(sourceText) {
  const src = String(sourceText || '');
  const floats = [];
  const counts = { figure: 0, table: 0 };
  const beginRe = /\\begin\{(figure|table)(\*?)\}(?:\[([^\]]*)\])?/g;
  let m;
  while ((m = beginRe.exec(src)) !== null) {
    const kind = m[1];
    const starred = m[2] === '*';
    const rawPlacement = String(m[3] || '').trim();
    const position = /b/i.test(rawPlacement) && !/t/i.test(rawPlacement) ? 'b' : 't';
    const envName = `${kind}${m[2]}`;
    const endToken = `\\end{${envName}}`;
    const endIdx = src.indexOf(endToken, m.index + m[0].length);
    if (endIdx < 0) continue;
    const blockEnd = endIdx + endToken.length;
    const body = src.slice(m.index, blockEnd);
    let caption = '';
    const capMatch = /\\caption(?:\[[^\]]*\])?\s*\{/.exec(body);
    if (capMatch) {
      const openIdx = capMatch.index + capMatch[0].length - 1;
      const closeIdx = closeBrace(body, openIdx);
      if (closeIdx > openIdx) {
        caption = body
          .slice(openIdx + 1, closeIdx - 1)
          .replace(/\\(?:label|index)\{[^{}]*\}/g, '')
          .replace(/\\[a-zA-Z]+\*?(?:\[[^\]]*\])?\{([^{}]*)\}/g, '$1')
          .replace(/\\[a-zA-Z]+/g, ' ')
          .replace(/[{}~]/g, ' ')
          .replace(/\s+/g, ' ')
          .trim()
          .slice(0, 90);
      }
    }
    counts[kind] += 1;
    floats.push({
      index: floats.length,
      kind,
      number: counts[kind],
      starred,
      span: starred ? 2 : 1,
      position,
      rawPlacement,
      caption,
      beginStart: m.index,
      beginEnd: m.index + m[0].length,
      endStart: endIdx,
      endEnd: blockEnd,
    });
    beginRe.lastIndex = blockEnd;
  }
  return floats;
}

// Toggle 1-column (figure/table) vs 2-column full-width (figure*/table*) and/or top [t] vs bottom [b] placement
export function setFloatSpan(sourceText, { kind = 'figure', number = 'all', span, position } = {}) {
  const src = String(sourceText || '');
  const hasSpan = span === 1 || span === 2 || span === '1' || span === '2';
  const wantStar = hasSpan ? Number(span) === 2 : null;
  const wantPos = position === 't' || position === 'b' ? position : null;
  const targetKind = ['figure', 'table', 'all'].includes(kind) ? kind : 'figure';
  const floats = listDocumentFloats(src);
  const targets = floats.filter((f) => {
    if (targetKind !== 'all' && f.kind !== targetKind) return false;
    if (number === 'all' || number == null || number === '') return true;
    return f.number === Number(number);
  });

  if (!targets.length || (wantStar === null && wantPos === null)) {
    return { text: src, floats, changed: false };
  }

  let next = src;
  // Apply from back to front so offsets stay exact
  for (const f of [...targets].sort((a, b) => b.beginStart - a.beginStart)) {
    const nextStar = wantStar !== null ? wantStar : f.starred;
    const newEnv = `${f.kind}${nextStar ? '*' : ''}`;
    const placementBracket = wantPos
      ? `[${wantPos}]`
      : f.rawPlacement
        ? `[${f.rawPlacement}]`
        : '';
    const newBegin = `\\begin{${newEnv}}${placementBracket}`;
    const newEnd = `\\end{${newEnv}}`;
    next =
      next.slice(0, f.beginStart) +
      newBegin +
      next.slice(f.beginEnd, f.endStart) +
      newEnd +
      next.slice(f.endEnd);
  }

  return {
    text: next,
    floats: listDocumentFloats(next),
    changed: next !== src,
  };
}

// Direct PDF sizing for figures (width %, optional height cm) and tables (width %, fontSize, arraystretch)
export function updateFloatSize(sourceText, { kind = 'figure', number = 1, width, height, fontSize, arraystretch, span, position } = {}) {
  let next = String(sourceText || '');
  if (span === 1 || span === 2 || position === 't' || position === 'b') {
    const spanRes = setFloatSpan(next, { kind, number, span, position });
    next = spanRes.text;
  }
  const floats = listDocumentFloats(next);
  const target = floats.find((f) => f.kind === kind && f.number === Number(number));
  if (!target) return { text: next, floats, changed: next !== sourceText };

  let block = next.slice(target.beginStart, target.endEnd);

  if (kind === 'figure') {
    const pct = width != null ? Math.max(15, Math.min(100, Math.round(Number(width)))) : null;
    const hCm = height != null && height !== '' && Number(height) > 0 ? Math.max(2, Math.min(24, Number(height))) : null;
    block = block.replace(/\\includegraphics(?:\[([^\]]*)\])?\{([^{}]+)\}/, (_full, opts = '', file) => {
      const parts = String(opts || '')
        .split(',')
        .map((p) => p.trim())
        .filter((p) => p && !/^width\s*=/.test(p) && !/^height\s*=/.test(p) && !/^keepaspectratio/.test(p));
      if (pct != null) {
        parts.unshift(`width=${(pct / 100).toFixed(2)}\\linewidth`);
      } else {
        const prevW = /(?:^|,)\s*(width\s*=\s*[^,\]]+)/.exec(opts || '');
        if (prevW) parts.unshift(prevW[1].trim());
      }
      if (hCm != null) {
        parts.push(`height=${hCm.toFixed(1)}cm`, 'keepaspectratio');
      } else if (height === '' || height === 'auto' || height === 0) {
        // explicitly clear height
      } else {
        const prevH = /(?:^|,)\s*(height\s*=\s*[^,\]]+)/.exec(opts || '');
        if (prevH) parts.push(prevH[1].trim(), 'keepaspectratio');
      }
      return `\\includegraphics[${parts.join(',')}]{${file}}`;
    });
  } else if (kind === 'table') {
    // Update optional % manuscript-table-size metadata comment cleanly right after \begin{table...}
    const cleanBlock = block.replace(/^\s*%\s*manuscript-table-size:.*\r?\n/gm, '');
    const metaParts = [];
    const pct = width != null ? Math.max(40, Math.min(100, Math.round(Number(width)))) : null;
    const validFonts = ['normalsize', 'small', 'footnotesize', 'scriptsize'];
    const cleanFont = validFonts.includes(fontSize) ? fontSize : '';
    const stretch = arraystretch != null && Number(arraystretch) > 0 ? Math.max(0.8, Math.min(2.0, Number(arraystretch))) : null;

    let updated = cleanBlock;
    if (cleanFont) {
      updated = updated.replace(/\\(?:normalsize|small|footnotesize|scriptsize)\b\s*/g, '');
      updated = updated.replace(/(\\begin\{table\*?\}(?:\[[^\]]*\])?\s*\n?)/, `$1\\${cleanFont}\n`);
      metaParts.push(`font=${cleanFont}`);
    }
    if (stretch != null) {
      updated = updated.replace(/\\renewcommand\{\\arraystretch\}\{[0-9.]+\}\s*\n?/g, '');
      updated = updated.replace(/(\\begin\{table\*?\}(?:\[[^\]]*\])?\s*\n?)/, `$1\\renewcommand{\\arraystretch}{${stretch.toFixed(2)}}\n`);
      metaParts.push(`stretch=${stretch.toFixed(2)}`);
    }
    if (pct != null) {
      metaParts.push(`width=${pct}`);
      // Update existing \resizebox width if present
      if (/\\resizebox\{[^}]+\}\{!\}/.test(updated)) {
        updated = updated.replace(/\\resizebox\{[^}]+\}\{!\}/, `\\resizebox{${(pct / 100).toFixed(2)}\\linewidth}{!}`);
      }
    }
    if (metaParts.length) {
      updated = updated.replace(/(\\begin\{table\*?\}(?:\[[^\]]*\])?\s*\n?)/, `$1% manuscript-table-size: ${metaParts.join(' ')}\n`);
    }
    block = updated;
  }

  const finalSrc = next.slice(0, target.beginStart) + block + next.slice(target.endEnd);
  return {
    text: finalSrc,
    floats: listDocumentFloats(finalSrc),
    changed: finalSrc !== sourceText,
  };
}

const customTemplates = new Map();
const templatePreviewState = new Map();

function backupFile(sourcePath) {
  return path.join(projectMetaDir(sourcePath), 'template-backup.tex');
}

function hasBackup(sourcePath) {
  return fs.existsSync(backupFile(sourcePath));
}

function globalTemplatesDir() {
  return path.join(ROOT, '.manuscript-templates');
}

function customTemplatesDir(sourcePath) {
  return path.join(projectMetaDir(sourcePath), 'templates');
}

function readTemplatesFromDir(dir) {
  if (!dir || !fs.existsSync(dir)) return [];
  const items = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    try {
      const filesDir = path.join(dir, entry.name);
      const meta = JSON.parse(fs.readFileSync(path.join(filesDir, 'template.json'), 'utf8'));
      if (meta?.id) items.push({ ...meta, filesDir });
    } catch {
      // ignore invalid entries
    }
  }
  return items;
}

function detectCurrentDocumentTemplate(sourcePath) {
  try {
    if (!sourcePath || !fs.existsSync(sourcePath)) return null;
    const src = fs.readFileSync(sourcePath, 'utf8');
    const m = /\\documentclass(?:\[([^\]]*)\])?\s*\{([^{}]+)\}/.exec(src);
    if (!m) return null;
    const cls = m[2].trim();
    const bib = /\\bibliographystyle\s*\{([^{}]+)\}/.exec(src)?.[1]?.trim() || '';
    const projectDir = path.dirname(sourcePath);
    const localCls = fs.existsSync(path.join(projectDir, `${cls}.cls`));
    return {
      id: `current:${sanitizeSlug(cls, 'doc')}`,
      publisher: 'Aktuelles Dokument',
      label: `Aktuelle Vorlage (${cls}${localCls ? ' · lokal' : ''})`,
      docclass: m[0],
      docclassName: cls,
      bibstyle: bib,
      columns: detectDocumentColumns(src),
      installed: true,
      current: true,
      origin: 'document',
      missing: [],
    };
  } catch {
    return null;
  }
}

function loadCustomTemplates(sourcePath) {
  const seen = new Map();
  for (const item of [...readTemplatesFromDir(globalTemplatesDir()), ...readTemplatesFromDir(customTemplatesDir(sourcePath))]) {
    seen.set(item.id, { publisher: 'Importierte Vorlagen', ...item });
  }
  return [...seen.values()];
}

export function detectActiveTemplateId(sourcePath, sourceText = '') {
  const src = String(sourceText || (sourcePath && fs.existsSync(sourcePath) ? fs.readFileSync(sourcePath, 'utf8') : '') || '');
  const marker = /^%\s*manuscript-template-id:\s*([^\r\n]+)/m.exec(src);
  if (marker && marker[1].trim()) {
    const raw = marker[1].trim();
    return TEMPLATE_ID_ALIASES[raw] || raw;
  }
  const docM = /\\documentclass(?:\[([^\]]*)\])?\s*\{([^{}]+)\}/.exec(src);
  if (docM) {
    const cls = docM[2].trim().toLowerCase();
    const opts = String(docM[1] || '').toLowerCase();
    const bib = /\\bibliographystyle\s*\{([^{}]+)\}/.exec(src)?.[1]?.trim().toLowerCase() || '';
    if (cls === 'elsarticle') {
      if (opts.includes('5p') || opts.includes('twocolumn')) return 'elsarticle-5p';
      if (opts.includes('authoryear') || bib.includes('harv')) return 'elsarticle-harv';
      if (bib.includes('num-names')) return 'elsarticle-num-names';
      return 'elsarticle-num';
    }
    if (cls === 'sn-jnl') {
      if (opts.includes('sn-nature')) return 'nature-portfolio';
      if (opts.includes('iicol')) return 'sn-jnl-2col';
      return 'sn-jnl-1col';
    }
    if (cls === 'ieeetran') {
      if (opts.includes('transmag')) return 'ieee-transmag';
      if (opts.includes('comsoc')) return 'ieee-comsoc';
      if (opts.includes('compsoc') && opts.includes('conference')) return 'ieee-compsoc-conf';
      if (opts.includes('compsoc')) return 'ieee-compsoc-journal';
      if (opts.includes('conference')) return 'ieee-conf';
      return 'ieee-journal';
    }
    if (cls === 'acmart') {
      if (opts.includes('nonacm') && /\\usepackage(?:\[[^\]]*\])?\{pvldb\}/.test(src)) return 'pvldb';
      if (opts.includes('acmsmall') && opts.includes('anonymous')) return 'acmart-acmsmall-submission';
      if (opts.includes('acmsmall')) return 'acmart-acmsmall';
      if (opts.includes('manuscript')) return 'acmart-manuscript';
      return 'acmart-sigconf';
    }
    if (cls === 'article') {
      if (bib.includes('medphy') || /\\captionv\b/.test(src)) return 'medphys-2021';
      if (bib.includes('plos')) return 'plos-one';
      if (/\\usepackage(?:\[[^\]]*\])?\{icml2026\}/.test(src)) return 'icml-2026';
      if (/\\usepackage(?:\[[^\]]*\])?\{acl\}/.test(src)) return /fontspec/.test(src) ? 'acl-lualatex' : 'acl-pdflatex';
      if (/\\usepackage(?:\[[^\]]*\])?\{usenix2019_v3\}/.test(src)) return 'usenix-2019';
    }
    const match = TEMPLATES.find((t) => {
      const tM = /\\documentclass(?:\[([^\]]*)\])?\s*\{([^{}]+)\}/.exec(t.docclass || '');
      return tM && tM[2].trim().toLowerCase() === cls;
    });
    if (match) return match.id;
  }
  return '';
}

export function listTemplates(sourcePath, sourceText = '') {
  const customs = loadCustomTemplates(sourcePath);
  for (const c of customs) customTemplates.set(c.id, c);
  const current = detectCurrentDocumentTemplate(sourcePath);
  const templates = [...(current ? [current] : []), ...customs, ...TEMPLATES];
  const detectedId = detectActiveTemplateId(sourcePath, sourceText);
  const activeTpl = templates.find((t) => t.id === detectedId) || current || templates[0] || null;
  const verifiedCount = TEMPLATES.filter((t) => t.origin === 'publisher' && t.verified).length;
  const openCheckCount = TEMPLATES.filter((t) => t.origin === 'publisher' && t.nativeCompileStatus === 'needs_native_check').length;
  return {
    templates,
    activeTemplateId: activeTpl?.id || '',
    activeTemplateLabel: activeTpl?.label || '',
    importedCount: customs.length,
    publisherCount: TEMPLATES.length,
    verifiedCount,
    openCheckCount,
    backup: hasBackup(sourcePath),
  };
}

export function findTemplateById(sourcePath, templateId) {
  const canonicalId = TEMPLATE_ID_ALIASES[templateId] || templateId;
  const all = listTemplates(sourcePath).templates;
  return all.find((t) => t.id === canonicalId || t.id === templateId) || customTemplates.get(canonicalId) || customTemplates.get(templateId) || null;
}

function extractTemplateLayoutProfile(texts = [], docclassLine = '', docclassName = '') {
  const combined = texts.join('\n');
  const cols = detectDocumentColumns(docclassLine || combined);
  const profile = {
    columns: cols,
    docclassName,
  };

  // Detect font size (9pt..12pt) from \documentclass[...] or \LoadClass[...]
  const ptMatch = /\\(?:documentclass|LoadClass)\s*\[[^\]]*\b(9|10|11|12)pt\b[^\]]*\]/i.exec(combined) || /\b(9|10|11|12)pt\b/.exec(docclassLine);
  if (ptMatch) {
    profile.fontSize1 = `${ptMatch[1]}pt`;
    profile.fontSize2 = `${Math.max(8.5, Number(ptMatch[1]) - 1)}pt`;
  }

  // Detect geometry margins (top, bottom, left, right, margin)
  const geoMatch = /\\(?:usepackage|geometry)\s*(?:\[([^\]]*)\])?\s*\{geometry\}|\\geometry\s*\{([^}]*)\}/i.exec(combined);
  const geoArgs = geoMatch ? (geoMatch[1] || geoMatch[2] || '') : '';
  if (geoArgs) {
    const parseDim = (key) => {
      const m = new RegExp(`\\b${key}\\s*=\\s*([0-9.]+)\\s*(mm|cm|in|pt)`, 'i').exec(geoArgs);
      if (!m) return null;
      const v = Number(m[1]);
      const unit = m[2].toLowerCase();
      if (!Number.isFinite(v) || v <= 0) return null;
      if (unit === 'cm') return `${Math.round(v * 10)}mm`;
      if (unit === 'in') return `${Math.round(v * 25.4)}mm`;
      if (unit === 'pt') return `${Math.round(v * 0.3527)}mm`;
      return `${Math.round(v)}mm`;
    };
    const allM = parseDim('margin');
    const top = parseDim('top') || allM;
    const bottom = parseDim('bottom') || allM;
    const left = parseDim('left') || parseDim('inner') || allM;
    const right = parseDim('right') || parseDim('outer') || allM;
    if (top || bottom || left || right) {
      profile.margins = {
        top: top || '20mm',
        right: right || '18mm',
        bottom: bottom || '20mm',
        left: left || '18mm',
      };
      profile.geometryArgs = geoArgs.trim();
    }
  }

  // Detect typography family from packages / fontspec
  const mainFontM = /\\setmainfont(?:\[[^\]]*\])?\{([^{}]+)\}/.exec(combined);
  if (mainFontM) {
    const f = mainFontM[1].trim();
    profile.bodyFont = `"${f}", "Liberation Serif", Georgia, serif`;
  } else if (/\\usepackage(?:\[[^\]]*\])?\{(?:helvet|tgheros|roboto|carlito|sourcesanspro)\}/.test(combined) || /\\renewcommand\{\\familydefault\}\{\\sfdefault\}/.test(combined)) {
    profile.bodyFont = '"Liberation Sans", Arial, Helvetica, sans-serif';
    profile.headingFont = '"Liberation Sans", Arial, Helvetica, sans-serif';
  } else if (/\\usepackage(?:\[[^\]]*\])?\{(?:palatino|mathpazo|tgpagella|newpxtext)\}/.test(combined)) {
    profile.bodyFont = '"Palatino Linotype", Palatino, "Liberation Serif", Georgia, serif';
  } else if (/\\usepackage(?:\[[^\]]*\])?\{(?:times|mathptmx|newtxtext|txfonts)\}/.test(combined)) {
    profile.bodyFont = '"Times New Roman", "Liberation Serif", Times, serif';
  }

  // Detect heading font & section numbering style
  if (/\\usepackage(?:\[[^\]]*\])?\{(?:helvet|tgheros|sectsty|titlesec)\}/.test(combined) && /\\sffamily/.test(combined)) {
    profile.headingFont = '"Liberation Sans", Arial, Helvetica, sans-serif';
  }
  if (/\\renewcommand\{\\thesection\}\{\\Roman\{section\}\}/.test(combined) || /ieee/i.test(docclassName)) {
    profile.sectionNumberStyle = 'roman';
    profile.sectionUpper = true;
    profile.sectionCenter = true;
  } else if (/elsevier|elsarticle|cas-/i.test(docclassName)) {
    profile.sectionNumberStyle = 'arabic-dot';
  } else if (/nature/i.test(docclassName)) {
    profile.sectionNumberStyle = 'none';
  }

  // Detect header/footer or journal banner
  const fhM = /\\(?:fancyhead|lhead|rhead|chead)(?:\[[^\]]*\])?\{([^{}]+)\}/.exec(combined);
  if (fhM) {
    const clean = fhM[1].replace(/\\[a-zA-Z]+\*?(?:\[[^\]]*\])?/g, ' ').replace(/[{}]/g, '').replace(/\s+/g, ' ').trim();
    if (clean) profile.customHeader = clean.slice(0, 90);
  }
  const clsLower = String(docclassName || '').toLowerCase();
  if (clsLower.includes('ieee')) profile.baseFamily = 'ieee';
  else if (clsLower.includes('els') || clsLower.includes('cas-')) profile.baseFamily = 'elsevier';
  else if (clsLower.includes('sn-jnl')) profile.baseFamily = 'springer';
  else if (clsLower.includes('llncs')) profile.baseFamily = 'llncs';
  else if (clsLower.includes('acmart')) profile.baseFamily = 'acm';
  else if (clsLower.includes('mdpi')) profile.baseFamily = 'mdpi';
  else if (clsLower.includes('wiley')) profile.baseFamily = 'wiley';
  else if (clsLower.includes('revtex')) profile.baseFamily = 'aps';
  else if (clsLower.includes('achemso')) profile.baseFamily = 'acs';
  else if (clsLower.includes('iopart')) profile.baseFamily = 'iop';
  else if (clsLower.includes('sage')) profile.baseFamily = 'sage';
  else if (clsLower.includes('frontiers')) profile.baseFamily = 'frontiers';
  else if (clsLower.includes('nature')) profile.baseFamily = 'nature';
  else if (clsLower.includes('scr')) profile.baseFamily = 'koma';

  return profile;
}

export function copyOfficialPublisherFiles(sourcePath, tpl) {
  if (!tpl || tpl.origin !== 'publisher') return [];
  const targetDir = path.dirname(sourcePath);
  const packageRoot = path.resolve(ROOT, 'latex-publisher-packages');
  const copied = [];
  const assets = findPublisherAssetsForTemplate(tpl);
  for (const subdir of assets.copyWholeSubdirs || []) {
    for (const packageDir of assets.packageDirs || []) {
      const cand = path.join(packageDir, subdir);
      if (!fs.existsSync(cand) || !fs.statSync(cand).isDirectory()) continue;
      const destSub = path.join(targetDir, subdir);
      fs.cpSync(cand, destSub, { recursive: true, force: true });
      copied.push(subdir.replace(/\\/g, '/'));
      break;
    }
  }
  for (const [name, src] of Object.entries(assets.resolvedFiles || {})) {
    if (!src || !fs.existsSync(src)) continue;
    const resolved = path.resolve(src);
    if (!resolved.startsWith(packageRoot + path.sep)) continue;
    const rel = name.includes('/') || name.includes('\\') ? name : path.basename(src);
    const dest = path.join(targetDir, rel);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.copyFileSync(src, dest);
    copied.push(rel.replace(/\\/g, '/'));
  }
  return copied;
}

export function applyTemplate(sourcePath, text, templateId) {
  const tpl = findTemplateById(sourcePath, templateId);
  if (!tpl) throw new Error('Unbekannte Vorlage. Bitte eine Verlagsvorlage wählen oder importieren.');
  if (tpl.current) {
    return { text: String(text || ''), copied: [], columns: tpl.columns || detectDocumentColumns(text), backup: hasBackup(sourcePath) };
  }
  const src = String(text || '');

  const bFile = backupFile(sourcePath);
  if (!fs.existsSync(bFile)) {
    fs.mkdirSync(path.dirname(bFile), { recursive: true });
    fs.writeFileSync(bFile, src, 'utf8');
  }

  let next = src;
  // Remove previous manuscript-template-id marker if present
  next = next.replace(/^%\s*manuscript-template-id:.*\r?\n/gm, '');

  const docMatch = /\\documentclass(?:\[[^\]]*\])?\s*\{/.exec(next);
  // Persist active template ID for BOTH built-in publisher templates and imported .zip templates
  const markerLine = tpl.id ? `\n% manuscript-template-id: ${tpl.id}` : '';
  if (docMatch) {
    const open = docMatch.index + docMatch[0].length - 1;
    const close = closeBrace(next, open);
    if (close > open) {
      next = next.slice(0, docMatch.index) + tpl.docclass + markerLine + next.slice(close);
    }
  } else {
    next = `${tpl.docclass}${markerLine}\n${next}`;
  }

  // Apply imported full-document geometry / packages cleanly into preamble when defined
  if (tpl.layoutProfile?.geometryArgs) {
    const geoCmd = `\\usepackage[${tpl.layoutProfile.geometryArgs}]{geometry}`;
    if (/\\usepackage(?:\[[^\]]*\])?\{geometry\}/.test(next)) {
      next = next.replace(/\\usepackage(?:\[[^\]]*\])?\{geometry\}/, geoCmd);
    } else if (/\\begin\{document\}/.test(next)) {
      next = next.replace(/\\begin\{document\}/, `${geoCmd}\n\\begin{document}`);
    }
  }

  if (tpl.bibstyle) {
    if (/\\bibliographystyle\s*\{[^}]*\}/.test(next)) {
      next = next.replace(/\\bibliographystyle\s*\{[^}]*\}/, `\\bibliographystyle{${tpl.bibstyle}}`);
    } else if (/\\bibliography\s*\{/.test(next)) {
      next = next.replace(/\\bibliography\s*\{/, `\\bibliographystyle{${tpl.bibstyle}}\n\\bibliography{`);
    }
  }

  // Prevent stale Elsevier \journal{Applied Energy} / \journal{...} banner from bleeding into IEEE, ACM, PLOS, or CS conference templates
  const isElsevierClass = /^(?:elsarticle|cas-sc|cas-dc)$/i.test(tpl.docclassName || '');
  if (!isElsevierClass && /\\journal\s*\{\s*Applied Energy\s*\}/i.test(next)) {
    next = next.replace(/^[ \t]*\\journal\s*\{\s*Applied Energy\s*\}\s*\r?\n?/gim, '');
  }

  // Enforce clean [t]/[b] float placement automatically on 2-column publisher templates
  const finalColumns = tpl.columns || detectDocumentColumns(next);
  if (finalColumns === 2) {
    next = next.replace(/\\begin\{(figure|table)(\*?)\}(?:\[([^\]]*)\])?/g, (_full, kind, star, rawPos) => {
      const pos = rawPos && /b/i.test(rawPos) && !/t/i.test(rawPos) ? 'b' : 't';
      return `\\begin{${kind}${star}}[${pos}]`;
    });
  }

  const copied = copyOfficialPublisherFiles(sourcePath, tpl);
  if (tpl.filesDir && fs.existsSync(tpl.filesDir)) {
    const targetDir = path.dirname(sourcePath);
    const copyTree = (dir, rel = '') => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        if (entry.name === 'template.json' || entry.name.startsWith('.')) continue;
        const srcFull = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          copyTree(srcFull, path.join(rel, entry.name));
          continue;
        }
        if (!templateExtensions.has(path.extname(entry.name).toLowerCase())) continue;
        if(entry.name==='main.tex'||entry.name==='references.bib'||path.join(rel,entry.name)===tpl.starterTexFile)continue;
        const destRel = rel ? path.join(rel, entry.name) : entry.name;
        const destFull = path.join(targetDir, destRel);
        fs.mkdirSync(path.dirname(destFull), { recursive: true });
        fs.copyFileSync(srcFull, destFull);
        copied.push(destRel.replace(/\\/g, '/'));
      }
    };
    copyTree(tpl.filesDir);
  }

  return {
    text: next,
    copied,
    columns: finalColumns,
    templateId: tpl.id,
    label: tpl.label,
    verified: Boolean(tpl.verified),
    nativeCompileStatus: tpl.nativeCompileStatus || 'verified',
    nativeCompileNote: tpl.nativeCompileNote || '',
    backup: true,
  };
}

// Phase-aware submission export helper (e.g. Medical Physics: separate title page + anonymized manuscript with continuous line numbers)
export function buildTemplateSubmissionBundle(sourceText, templateId = '', options = {}) {
  const src = String(sourceText || '');
  const tpl = TEMPLATES.find((t) => t.id === (TEMPLATE_ID_ALIASES[templateId] || templateId)) || null;
  const files = [];
  const checks = [];

  const titleM = /\\title(?:\[[^\]]*\])?\{([\s\S]*?)\}/.exec(src);
  const titleText = titleM ? titleM[1].trim() : 'Untitled Manuscript';
  const authors = [...src.matchAll(/\\author(?:\[[^\]]*\])?\{([\s\S]*?)\}/g)].map((m) => m[1].trim()).filter(Boolean);
  const affils = [...src.matchAll(/\\(?:affiliation|affil|institute|address)(?:\[[^\]]*\])?\{([\s\S]*?)\}/g)].map((m) => m[1].trim()).filter(Boolean);

  if (tpl?.id === 'medphys-2021' || options.separateTitlePage) {
    const titlePageTex = [
      '\\documentclass[12pt]{article}',
      '\\usepackage[utf8]{inputenc}',
      '\\begin{document}',
      `\\section*{Title Page}`,
      `\\textbf{Title:} ${titleText}\\\\[1em]`,
      `\\textbf{Authors:} ${authors.length ? authors.join(', ') : 'Author Name(s)'}\\\\[0.8em]`,
      `\\textbf{Affiliations:}\\\\`,
      ...(affils.length ? affils.map((a) => `${a}\\\\`) : ['Institution / Department\\\\']),
      '\\end{document}',
      '',
    ].join('\n');

    let blinded = src
      .replace(/\\author(?:\[[^\]]*\])?\{[\s\S]*?\}/g, '\\author{Blinded for Peer Review}')
      .replace(/\\(?:affiliation|affil|institute|address)(?:\[[^\]]*\])?\{[\s\S]*?\}/g, '')
      .replace(/\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g, '[redacted-email]')
      .replace(/\b\d{4}-\d{4}-\d{4}-\d{3}[\dX]\b/g, '[redacted-orcid]');

    if (!/\\usepackage(?:\[[^\]]*\])?\{lineno\}/.test(blinded)) {
      blinded = blinded.replace(/\\begin\{document\}/, '\\usepackage[mathlines]{lineno}\n\\linenumbers\n\\pagestyle{plain}\n\\begin{document}');
    } else if (!/\\linenumbers\b/.test(blinded)) {
      blinded = blinded.replace(/\\begin\{document\}/, '\\linenumbers\n\\begin{document}');
    }

    files.push(
      { name: '01_Title_Page.tex', content: titlePageTex, role: 'title_page' },
      { name: '02_Manuscript_Blinded_LineNumbers.tex', content: blinded, role: 'blinded_manuscript' },
    );
    checks.push(
      { ok: true, label: 'Separate Titelseite erzeugt (01_Title_Page.tex)' },
      { ok: /\\linenumbers\b/.test(blinded), label: 'Durchgehende Zeilennummern aktiv (\\linenumbers)' },
      { ok: !authors.some((a) => a.length > 3 && blinded.includes(a)), label: 'Autorenangaben im Begutachtungsmanuskript anonymisiert' },
    );
  } else {
    files.push({ name: 'manuscript.tex', content: src, role: 'manuscript' });
    checks.push({ ok: true, label: `Manuskript-Export (${tpl?.label || 'Aktuelle Vorlage'}) bereitgestellt` });
  }

  return {
    templateId: tpl?.id || templateId || '',
    compiler: tpl?.nativeCompiler || 'pdflatex',
    bibtex: tpl?.nativeBibtex ?? true,
    nativeCompileStatus: tpl?.nativeCompileStatus || 'verified',
    nativeCompileNote: tpl?.nativeCompileNote || '',
    submissionPhaseNote: tpl?.submissionPhaseNote || '',
    separateFiles: files.length > 1,
    files,
    checks,
  };
}

export function resetTemplate(sourcePath) {
  const bFile = backupFile(sourcePath);
  if (!fs.existsSync(bFile)) {
    throw new Error('Für dieses Manuskript liegt keine Sicherung vor.');
  }
  const backup = fs.readFileSync(bFile, 'utf8');
  fs.unlinkSync(bFile);
  return { text: backup, restored: true };
}

function buildStarterTexFromTemplate(tpl, title) {
  const cleanTitle = title || 'Neues Manuskript';
  if (tpl?.origin === 'publisher' && tpl?.id) {
    const genericStarter = [
      '\\documentclass[11pt,a4paper]{article}',
      '\\usepackage[utf8]{inputenc}',
      '\\usepackage{graphicx}',
      '\\usepackage{amsmath,amssymb}',
      '\\usepackage{booktabs}',
      `\\title{${cleanTitle}}`,
      '\\author{Autorin / Autor}',
      '\\begin{document}',
      '\\maketitle',
      '',
      '\\begin{abstract}',
      'Kurze Zusammenfassung des Beitrags.',
      '\\end{abstract}',
      '',
      '\\section{Introduction}',
      'Beginne hier direkt in der Word-Ansicht zu schreiben. Alle Formatierungen, Tabellen, Formeln und Zitate werden automatisch im Format deiner gewählten wissenschaftlichen LaTeX-Vorlage gespeichert.',
      '',
      '\\bibliographystyle{plain}',
      '\\bibliography{references}',
      '\\end{document}',
      '',
    ].join('\n');
    try {
      const adapted = adaptManuscriptForTemplate(genericStarter, tpl);
      if (adapted?.tex) return adapted.tex;
    } catch {
      // fall back to generic template skeleton
    }
  }
  const docline = tpl.docclass || `\\documentclass{${tpl.docclassName || 'article'}}`;
  const bibline = tpl.bibstyle ? `\\bibliographystyle{${tpl.bibstyle}}` : '';
  return [
    docline,
    ...(tpl.id ? [`% manuscript-template-id: ${tpl.id}`] : []),
    '\\usepackage[utf8]{inputenc}',
    '\\usepackage{graphicx}',
    '\\usepackage{amsmath,amssymb}',
    '\\usepackage{booktabs}',
    '',
    '\\begin{document}',
    '',
    `\\title{${cleanTitle}}`,
    '\\author{Autorin / Autor}',
    '\\maketitle',
    '',
    '\\begin{abstract}',
    'Kurze Zusammenfassung des Beitrags.',
    '\\end{abstract}',
    '',
    '\\section{Introduction}',
    'Beginne hier direkt in der Word-Ansicht zu schreiben. Alle Formatierungen, Tabellen, Formeln und Zitate werden automatisch im Format deiner gewählten wissenschaftlichen LaTeX-Vorlage gespeichert.',
    '',
    bibline,
    '\\bibliography{references}',
    '',
    '\\end{document}',
    '',
  ].filter((line, idx, arr) => !(line === '' && arr[idx - 1] === '')).join('\n');
}

const templateExtensions=new Set('cls sty bst def clo cfg fd bbx cbx tex bib png jpg jpeg pdf eps svg otf ttf woff tfm enc map pf bbl rtx'.split(' ').map(e=>'.'+e));
const STANDARD_TEX_CLASSES = new Set([
  'article', 'report', 'book', 'letter', 'minimal', 'proc', 'slides', 'standalone', 'memoir', 'beamer',
  'scrartcl', 'scrreprt', 'scrbook', 'scrlttr2', 'elsarticle', 'revtex4-2', 'revtex4-1', 'IEEEtran',
  'acmart', 'llncs', 'svjour3', 'sn-jnl', 'achemso', 'mdpi', 'iopart', 'aastex631', 'aastex7', 'aastex701',
  'jmlr', 'jmlr2e', 'WileyNJDv5', 'oup-authoring-template', 'cas-dc', 'cas-sc', 'apa7', 'frontiersFPHY',
]);
const STANDARD_TEX_PACKAGES = new Set([
  'inputenc', 'fontenc', 'babel', 'polyglossia', 'lmodern', 'mathptmx', 'times', 'helvet', 'courier', 'palatino',
  'newtxtext', 'newtxmath', 'tgtermes', 'tgheros', 'fontspec', 'unicode-math', 'microtype', 'geometry', 'setspace',
  'parskip', 'indentfirst', 'titlesec', 'fancyhdr', 'lastpage', 'lineno', 'amsmath', 'amssymb', 'amsfonts', 'amsthm',
  'mathtools', 'bm', 'siunitx', 'mhchem', 'physics', 'graphicx', 'grffile', 'epstopdf', 'float', 'subcaption', 'subfig',
  'caption', 'wrapfig', 'rotating', 'pdflscape', 'lscape', 'booktabs', 'tabularx', 'tabulary', 'longtable', 'multirow',
  'multicol', 'array', 'dcolumn', 'threeparttable', 'makecell', 'colortbl', 'xcolor', 'color', 'tikz', 'pgfplots',
  'hyperref', 'url', 'xurl', 'cleveref', 'nameref', 'varioref', 'natbib', 'cite', 'biblatex', 'apacite', 'csquotes',
  'enumitem', 'enumerate', 'listings', 'algorithm', 'algorithmic', 'algorithmicx', 'algpseudocode', 'algorithm2e',
  'verbatim', 'comment', 'soul', 'ulem', 'todonotes', 'changes', 'etoolbox', 'xparse', 'calc', 'ifthen', 'iftex',
  'ifluatex', 'ifxetex', 'kvoptions', 'authblk', 'orcidlink', 'appendix', 'placeins', 'balance', 'flushend', 'stfloats',
  'dblfloatfix', 'afterpage', 'lipsum', 'blindtext', 'textcomp', 'gensymb', 'eurosym', 'pifont', 'wasysym', 'marvosym',
  'pdfpages', 'embedfile', 'bookmark', 'footmisc', 'footnote', 'tablefootnote', 'endnotes', 'nomencl', 'glossaries',
  'acronym', 'makeidx', 'imakeidx', 'xr', 'xr-hyper', 'zref', 'adjustbox', 'framed', 'mdframed', 'tcolorbox', 'svg',
]);
const STANDARD_BIB_STYLES = new Set([
  'plain', 'unsrt', 'alpha', 'abbrv', 'acm', 'ieeetr', 'siam', 'apalike', 'plainnat', 'abbrvnat', 'unsrtnat',
  'IEEEtran', 'elsarticle-num', 'elsarticle-harv', 'elsarticle-num-names', 'ACM-Reference-Format', 'splncs04',
  'sn-mathphys-num', 'sn-basic', 'sn-vancouver-num', 'sn-nature', 'apsrev4-2', 'aipnum4-2', 'aipauth4-2',
  'achemso', 'aasjournal', 'aasjournalv7', 'plos2015', 'mdpi', 'acl_natbib', 'icml2026', 'abbrv-doi',
]);

export function detectMissingTemplateResources(filesMap, main, className, bibstyle) {
  const names = [...filesMap.keys()];
  const hasFile = (rel, rawPart, suffixes) =>
    suffixes.some((x) => {
      const a = rel + x;
      const b = rawPart + x;
      return names.includes(a) || names.includes(b) || names.some((n) => n === b || n.endsWith('/' + path.posix.basename(b)));
    });
  const missing = [];
  const pushUnique = (entry) => {
    const clean = String(entry || '').trim();
    if (clean && !missing.includes(clean)) missing.push(clean);
  };
  const src = main && filesMap.has(main) ? filesMap.get(main).toString('utf8') : '';
  const stripped = src.replace(/(?<!\\)%[^\n]*/g, '');
  const base = main ? path.posix.dirname(main) : '.';

  // 1. \input / \include / \includegraphics
  if (main) {
    for (const m of stripped.matchAll(/\\(input|include|includegraphics)(?:\[[^\]]*\])?\{([^{}\\]+)\}/g)) {
      const part = m[2].trim();
      const relative = path.posix.normalize(path.posix.join(base, part));
      const suffix = path.extname(part) ? [''] : m[1] === 'includegraphics' ? ['.pdf', '.png', '.jpg', '.jpeg', '.eps'] : ['.tex'];
      if (!suffix.some((x) => names.includes(relative + x) || names.includes(part + x))) {
        pushUnique(relative);
      }
    }
  }

  // 2. Custom document class (.cls)
  if (className && !STANDARD_TEX_CLASSES.has(className)) {
    const rel = path.posix.normalize(path.posix.join(base, className + '.cls'));
    if (!hasFile(rel, className + '.cls', [''])) {
      pushUnique(base && base !== '.' ? `${base}/${className}.cls` : `${className}.cls`);
    }
  }

  // 3. Custom local packages (\usepackage{...})
  if (main) {
    for (const m of stripped.matchAll(/\\usepackage(?:\[[^\]]*\])?\{([^{}]+)\}/g)) {
      for (const rawPkg of m[1].split(',')) {
        const pkg = rawPkg.trim();
        if (!pkg || pkg.includes('\\') || STANDARD_TEX_PACKAGES.has(pkg)) continue;
        const pkgFile = pkg.endsWith('.sty') ? pkg : `${pkg}.sty`;
        const rel = path.posix.normalize(path.posix.join(base, pkgFile));
        if (!hasFile(rel, pkgFile, [''])) {
          pushUnique(base && base !== '.' ? `${base}/${pkgFile}` : pkgFile);
        }
      }
    }
  }

  // 4. Custom bibliography style (.bst)
  if (bibstyle && !STANDARD_BIB_STYLES.has(bibstyle)) {
    const bstFile = bibstyle.endsWith('.bst') ? bibstyle : `${bibstyle}.bst`;
    const rel = path.posix.normalize(path.posix.join(base, bstFile));
    if (!hasFile(rel, bstFile, [''])) {
      pushUnique(base && base !== '.' ? `${base}/${bstFile}` : bstFile);
    }
  }

  // 5. Explicit font files referenced via fontspec (\setmainfont / \setsansfont / \setmonofont / \newfontfamily)
  if (main) {
    for (const m of stripped.matchAll(/\\(?:setmainfont|setsansfont|setmonofont|newfontfamily\s*\\[a-zA-Z]+)(?:\[([^\]]*)\])?\{([^{}]+)\}/g)) {
      const opts = m[1] || '';
      const fontArg = m[2].trim();
      const pathOpt = opts.match(/Path\s*=\s*([^,\]]+)/i)?.[1]?.trim() || '';
      const extOpt = opts.match(/Extension\s*=\s*([^,\]]+)/i)?.[1]?.trim() || '';
      const explicitFile = /\.(otf|ttf|woff)$/i.test(fontArg) || Boolean(pathOpt || extOpt);
      if (!explicitFile) continue;
      const fontFile = /\.(otf|ttf|woff)$/i.test(fontArg) ? fontArg : `${fontArg}${extOpt || '.otf'}`;
      const joined = path.posix.normalize(path.posix.join(base, pathOpt, fontFile));
      const suffixes = /\.(otf|ttf|woff)$/i.test(joined) ? [''] : ['.otf', '.ttf'];
      if (!hasFile(joined, fontFile, suffixes)) {
        pushUnique(joined);
      }
    }
  }

  return missing;
}

export async function importTemplateBundle(sourcePath,{filename,base64,publisher='Importierte Vorlagen',sourceRepo='',mainFile='',engine=''}){
  const name=path.basename(String(filename||'')),ext=path.extname(name).toLowerCase();
  if(!['.zip','.tex','.cls'].includes(ext))throw Error('Eine ZIP-, TEX- oder CLS-Datei auswählen.');
  const bytes=Buffer.from(String(base64||'').replace(/^data:[^;]+;base64,/,''),'base64');
  if(!bytes.length||bytes.length>25*1024*1024)throw Error('Vorlagenpakete dürfen bis zu 25 MB groß sein.');
  const files=new Map();
  if(ext==='.zip'){
    const zip=await JSZip.loadAsync(bytes);
    let total=0;const items=Object.values(zip.files).filter(e=>!e.dir);
    if(items.length>2200)throw Error('Das Paket enthält zu viele Dateien.');
    for(const entry of items){
      const rel=entry.name,original=entry.unsafeOriginalName||rel;
      if(rel!==original || rel.includes('\\') || path.isAbsolute(rel) || rel.split('/').some(v=>!v||v.startsWith('.')||v==='__MACOSX'))continue;
      if(!templateExtensions.has(path.extname(rel).toLowerCase()))continue;
      total+=entry._data?.uncompressedSize||0;if(total>90*1024*1024)throw Error('Entpackte Vorlage ist größer als 90 MB.');
      files.set(rel,await entry.async('nodebuffer'));
    }
  }else files.set(name,bytes);
  const names=[...files.keys()];
  const mains=names.filter(n=>n.endsWith('.tex')&&/\\documentclass(?:\[.*?\])?\s*\{/.test(files.get(n).toString('utf8')));
  if(mainFile&&!mains.includes(mainFile))throw Error('Diese Hauptdatei ist nicht im Paket enthalten.');
  const main=mainFile||mains.find(n=>/(?:^|\/)(?:main|template)\.tex$/i.test(n))||mains[0]||'';
  const cls=names.find(n=>n.endsWith('.cls'));if(!main&&!cls)throw Error('Im Paket fehlt eine Hauptdatei oder LaTeX-Klasse.');
  const src=main?files.get(main).toString('utf8'):'',dm=src.match(/\\documentclass(?:\[[^\]]*\])?\s*\{([^}]+)\}/);
  const className=dm?.[1]||path.parse(cls).name,docclass=dm?.[0]||'\\documentclass{'+className+'}';
  const detected=src.match(/%\s*!\s*TeX\s+(?:TS-)?program\s*=\s*(xelatex|lualatex|pdflatex)/i)?.[1]?.toLowerCase()||(/\\usepackage(?:\[[^\]]*\])?\{(?:fontspec|unicode-math)\}/.test(src)?'xelatex':'pdflatex');
  if(engine&&!['pdflatex','xelatex','lualatex'].includes(engine))throw Error('Unbekannte TeX-Engine.');
  const nativeCompiler=engine||detected,baseTitle=path.parse(name).name;
  const id=sanitizeSlug(baseTitle,'vorlage')+'-'+crypto.createHash('sha256').update(bytes).update('\0'+main+'\0'+nativeCompiler).digest('hex').slice(0,12);
  const root=customTemplatesDir(sourcePath),dir=path.join(root,id);
  const inspected=names.filter(n=>/\.(tex|cls|sty)$/i.test(n)).map(n=>files.get(n).toString('utf8').slice(0,40000));
  const layoutProfile=extractTemplateLayoutProfile(inspected,docclass,className);
  const bibstyle=src.match(/\\bibliographystyle\{([^}]+)\}/)?.[1]||path.parse(names.find(n=>n.endsWith('.bst'))||'').name||'';
  const missing=detectMissingTemplateResources(files,main,className,bibstyle);
  const meta={id,label:baseTitle+' ('+className+')',publisher:sourceRepo?'GitHub ('+sourceRepo+')':publisher,sourceRepo,docclass,docclassName:className,bibstyle,nativeCompiler,columns:layoutProfile.columns||detectDocumentColumns(docclass),origin:'imported',installed:true,hasStarterDoc:!!main,starterTexFile:main,layoutProfile,filesCount:names.length,assets:names,mainFiles:mains,missing};
  fs.mkdirSync(root,{recursive:true});
  if(!fs.existsSync(dir)){
    const tmp=fs.mkdtempSync(path.join(root,'.import-'));
    try{
      for(const [rel,content] of files){const dest=assertPathWithin(tmp,path.join(tmp,rel));fs.mkdirSync(path.dirname(dest),{recursive:true});fs.writeFileSync(dest,content);}
      fs.writeFileSync(path.join(tmp,'template.json'),JSON.stringify(meta,null,2));
      try{fs.renameSync(tmp,dir);}catch(e){if(!fs.existsSync(dir))throw e;}
    }finally{fs.rmSync(tmp,{recursive:true,force:true});}
  }
  return {...meta,ok:true,files:names.length,filesDir:dir};
}

export async function supplementTemplateBundle(sourcePath, templateId, uploads = []) {
  const id = String(templateId || '').trim();
  const root = customTemplatesDir(sourcePath);
  const dir = assertPathWithin(root, path.join(root, id));
  const metaFile = path.join(dir, 'template.json');
  if (!id || !fs.existsSync(metaFile)) {
    throw new Error('Importierte Vorlage nicht gefunden.');
  }
  const meta = JSON.parse(fs.readFileSync(metaFile, 'utf8'));
  const incoming = Array.isArray(uploads) ? uploads : [];
  if (!incoming.length) throw new Error('Bitte mindestens eine fehlende Datei auswählen.');
  const mainDir = meta.starterTexFile ? path.posix.dirname(meta.starterTexFile) : '.';
  const missingList = Array.isArray(meta.missing) ? meta.missing : [];
  const added = [];

  const placeFile = (rawName, buffer, explicitRel = '') => {
    const cleanBase = path.basename(String(rawName || ''));
    const ext = path.extname(cleanBase).toLowerCase();
    if (!cleanBase || !templateExtensions.has(ext)) {
      throw new Error(`Dateityp für „${cleanBase || 'unbekannt'}“ wird in LaTeX-Vorlagen nicht unterstützt.`);
    }
    if (!buffer.length || buffer.length > 20 * 1024 * 1024) {
      throw new Error(`Datei „${cleanBase}“ ist leer oder größer als 20 MB.`);
    }
    let rel = String(explicitRel || '').replace(/\\/g, '/').replace(/^\/+/, '');
    if (!rel) {
      // Match against a reported missing path by exact filename or stem
      const stem = path.parse(cleanBase).name.toLowerCase();
      const matchedMissing = missingList.find((m) => {
        const mBase = path.posix.basename(m).toLowerCase();
        return mBase === cleanBase.toLowerCase() || mBase === stem || (mBase + ext) === cleanBase.toLowerCase();
      });
      if (matchedMissing) {
        rel = path.extname(matchedMissing) ? matchedMissing : `${matchedMissing}${ext}`;
      } else {
        rel = mainDir && mainDir !== '.' ? path.posix.join(mainDir, cleanBase) : cleanBase;
      }
    }
    rel = path.posix.normalize(rel);
    if (rel.startsWith('..') || path.isAbsolute(rel)) {
      throw new Error(`Ungültiger relativer Pfad: ${rel}`);
    }
    const dest = assertPathWithin(dir, path.join(dir, rel));
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.writeFileSync(dest, buffer);
    added.push(rel);
  };

  for (const item of incoming) {
    const fname = path.basename(String(item?.filename || ''));
    const buf = Buffer.from(String(item?.base64 || '').replace(/^data:[^;]+;base64,/, ''), 'base64');
    if (path.extname(fname).toLowerCase() === '.zip') {
      const zip = await JSZip.loadAsync(buf);
      for (const entry of Object.values(zip.files).filter((e) => !e.dir)) {
        const rel = entry.name;
        if (rel.includes('\\') || path.isAbsolute(rel) || rel.split('/').some((v) => !v || v.startsWith('.') || v === '__MACOSX')) continue;
        if (!templateExtensions.has(path.extname(rel).toLowerCase())) continue;
        placeFile(path.posix.basename(rel), await entry.async('nodebuffer'), rel);
      }
    } else {
      placeFile(fname, buf, item?.relativePath || '');
    }
  }

  // Re-index all template files in dir
  const filesMap = new Map();
  const walk = (cur) => {
    for (const e of fs.readdirSync(cur, { withFileTypes: true })) {
      const full = path.join(cur, e.name);
      const rel = path.relative(dir, full).replace(/\\/g, '/');
      if (rel === 'template.json') continue;
      if (e.isDirectory()) walk(full);
      else if (e.isFile()) filesMap.set(rel, fs.readFileSync(full));
    }
  };
  walk(dir);

  const names = [...filesMap.keys()].sort();
  const missing = detectMissingTemplateResources(filesMap, meta.starterTexFile || '', meta.docclassName || '', meta.bibstyle || '');
  const updated = {
    ...meta,
    filesCount: names.length,
    assets: names,
    missing,
  };
  fs.writeFileSync(metaFile, JSON.stringify(updated, null, 2));
  return { ...updated, ok: true, files: names.length, filesDir: dir, added };
}

export function createProjectFromTemplate(sourcePath, templateId, title = '') {
  const tpl = findTemplateById(sourcePath, templateId);
  if (!tpl) {
    throw new Error('Bitte eine wissenschaftliche Verlagsvorlage auswählen oder importieren.');
  }
  const cleanTitle = String(title || '').trim() || tpl.label.replace(/\s*\([^)]*\)\s*$/, '').trim() || 'Neues Manuskript';
  const slug = sanitizeSlug(cleanTitle, 'manuskript');
  const suffix = crypto.randomBytes(4).toString('hex');
  const filesDir = assertPathWithin(PROJECTS_ROOT, path.join(PROJECTS_ROOT, `tpl-${slug}-${suffix}`, 'files'));
  fs.mkdirSync(filesDir, { recursive: true });

  const starter=tpl.starterTexFile||'';
  if(tpl.filesDir&&fs.existsSync(tpl.filesDir))fs.cpSync(tpl.filesDir,filesDir,{recursive:true,filter:f=>path.basename(f)!=='template.json'});
  const mainTexPath=starter && fs.existsSync(path.join(filesDir,starter)) ? path.join(filesDir,starter) : path.join(filesDir,'main.tex');
  if(!fs.existsSync(mainTexPath))fs.writeFileSync(mainTexPath,buildStarterTexFromTemplate(tpl,cleanTitle),'utf8');
  if (!fs.existsSync(path.join(filesDir, 'references.bib'))) {
    fs.writeFileSync(path.join(filesDir, 'references.bib'), '', 'utf8');
  }

  const key = projectKey(mainTexPath);
  const metaDir = path.join(PROJECTS_ROOT, key);
  fs.mkdirSync(metaDir, { recursive: true });
  fs.writeFileSync(path.join(metaDir, 'source.json'), JSON.stringify(mainTexPath, null, 2), 'utf8');
  fs.writeFileSync(path.join(metaDir, 'name.json'), JSON.stringify({ name: cleanTitle.slice(0, 120) }, null, 2), 'utf8');
  setActiveProject(mainTexPath);
  return {
    ok: true,
    key,
    project: key,
    path: path.relative(ROOT, mainTexPath),
    name: cleanTitle,
    template: tpl.label,
  };
}

const activeProjectCompiles = new Map();

export function cancelActiveProjectCompile(sourcePath) {
  const key = projectKey(sourcePath);
  const prev = activeProjectCompiles.get(key);
  if (!prev) return;
  activeProjectCompiles.delete(key);
  try {
    prev.controller.abort();
  } catch {
    // ignore
  }
  const prevEntry = templatePreviewState.get(prev.token);
  if (prevEntry && prevEntry.status === 'pending') {
    prevEntry.status = 'cancelled';
    prevEntry.ok = false;
    prevEntry.finishedAt = Date.now();
    prevEntry.errorSummary = 'Kompilierung durch eine neuere Anfrage abgelöst.';
  }
}

export function registerActiveProjectCompile(sourcePath, token) {
  cancelActiveProjectCompile(sourcePath);
  const key = projectKey(sourcePath);
  const controller = new AbortController();
  activeProjectCompiles.set(key, { token, controller });
  return controller;
}

export function clearActiveProjectCompile(sourcePath, token) {
  const key = projectKey(sourcePath);
  const cur = activeProjectCompiles.get(key);
  if (cur && cur.token === token) {
    activeProjectCompiles.delete(key);
  }
}

export function updateTemplatePreviewPhase(token, phase) {
  const entry = templatePreviewState.get(String(token || ''));
  if (!entry || entry.status !== 'pending') return null;
  entry.phase = String(phase || '');
  return entry;
}

export function createTemplatePreview(sourcePath, text, templateId, columnsOverride, journalOption = '') {
  const tpl = findTemplateById(sourcePath, templateId) || listTemplates(sourcePath).templates[0] || { id: 'current', label: 'Aktuelle Vorlage', columns: 1, current: true };
  const cols = Number(columnsOverride) === 2
    ? 2
    : Number(columnsOverride) === 1
      ? 1
      : (tpl.columns || detectDocumentColumns(text));
  const cleanJournal = String(journalOption || '').trim();
  const token = crypto.createHash('sha256').update(`${projectKey(sourcePath)}:${tpl.id}:${cols}:${cleanJournal}:${Date.now()}:${Math.random()}`).digest('hex').slice(0, 16);
  const pdfPath = path.join(os.tmpdir(), '4writing-layout-preview', projectKey(sourcePath), token, 'preview.pdf');
  const entry = {
    token,
    status: 'pending',
    phase: 'Vorbereitung',
    template: tpl.id,
    templateObj: tpl,
    title: tpl.label,
    columns: cols,
    publisher: tpl.publisher || '',
    journalOption: cleanJournal,
    text,
    pdfPath,
    ok: false,
    engine: '',
    loadedClassPath: '',
    loadedBstPath: '',
    texPath: '',
    logPath: '',
    log: '',
    errorSummary: '',
    message: '',
    revision: '',
    missingFiles: [],
    startedAt: Date.now(),
    finishedAt: 0,
  };
  templatePreviewState.set(token, entry);
  // Keep memory and /tmp disk usage bounded to last 30 template previews
  if (templatePreviewState.size > 30) {
    const oldest = templatePreviewState.keys().next().value;
    if (oldest) {
      const oldEntry = templatePreviewState.get(oldest);
      templatePreviewState.delete(oldest);
      if (oldEntry?.pdfPath) {
        try {
          fs.rmSync(path.dirname(oldEntry.pdfPath), { recursive: true, force: true });
        } catch {}
      }
    }
  }
  return entry;
}

export function updateTemplatePreviewResult(token, result = {}) {
  const entry = templatePreviewState.get(String(token || ''));
  if (!entry) return null;
  if (result.cancelled || entry.status === 'cancelled') {
    entry.ok = false;
    entry.status = 'cancelled';
    entry.finishedAt = Date.now();
    entry.errorSummary = result.errorSummary || 'Kompilierung durch eine neuere Anfrage abgelöst.';
    entry.pdfPath = '';
    return entry;
  }
  entry.ok = Boolean(result.ok);
  entry.status = entry.ok ? 'ready' : 'error';
  entry.phase = entry.ok ? 'Fertig' : 'Fehler';
  entry.finishedAt = Date.now();
  entry.engine = result.engine || entry.engine;
  entry.loadedClassPath = result.loadedClassPath || '';
  entry.loadedBstPath = result.loadedBstPath || '';
  entry.bibliographyWarnings = result.bibliographyWarnings || [];
  entry.texPath = result.texPath || '';
  entry.logPath = result.logPath || '';
  entry.log = result.log || '';
  entry.errorSummary = result.errorSummary || result.message || '';
  entry.message = result.message || entry.errorSummary || '';
  if (result.revision) entry.revision = String(result.revision);
  entry.missingFiles = Array.isArray(result.missingFiles) ? result.missingFiles : [];
  if (result.journalOption) entry.journalOption = result.journalOption;
  if (result.columns) entry.columns = result.columns;
  if (!entry.ok) {
    entry.pdfPath = '';
  }
  return entry;
}

export function getTemplatePreview(token) {
  if (!token) return null;
  return templatePreviewState.get(String(token)) || null;
}



