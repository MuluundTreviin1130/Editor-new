import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import JSZip from 'jszip';
import { closeBrace } from './projection.js';
import { ROOT, PROJECTS_ROOT, projectKey, projectMetaDir, setActiveProject } from './projects.js';
import { assertPathWithin, sanitizeSlug } from './security.js';
import { composeImportedArticleSource, composeJournalSource, completeJournalBibliography } from './journal_source.js';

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
    label: 'Society of Rheology · Journal of Rheology (REVTeX)',
    docclass: '\\documentclass[sor,jor,reprint,graphicx]{revtex4-2}',
    docclassName: 'revtex4-2',
    bibstyle: 'aipauth4-2',
    citationStyle: 'author-year',
    columns: 2,
    installed: true,
    origin: 'publisher',
    verified: false,
    nativeCompileStatus: 'needs_native_check',
    nativeCompiler: 'pdflatex',
    nativeBibtex: true,
    nativeCompileNote: 'Journal of Rheology verwendet den jor-Unterstil von REVTeX mit Autor-Jahr-Zitaten.',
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
    label: 'ACL · LuaLaTeX (Offene Prüfung: LuaLaTeX-Zeitlimit)',
    docclass: '\\documentclass[11pt]{article}',
    docclassName: 'article',
    bibstyle: 'acl_natbib',
    citationStyle: 'apa',
    columns: 2,
    installed: true,
    origin: 'publisher',
    verified: false,
    nativeCompileStatus: 'needs_native_check',
    nativeCompiler: 'lualatex',
    nativeBibtex: true,
    nativeCompileNote: 'Offen: LuaLaTeX-Lauf erreichte Zeitlimit. Empfohlen: ACL pdfLaTeX-Variante verwenden.',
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
    label: 'ACM · SIGCONF Konferenz (2-spaltig · Nativer Kernel-Check offen)',
    docclass: '\\documentclass[sigconf]{acmart}',
    docclassName: 'acmart',
    bibstyle: 'ACM-Reference-Format',
    citationStyle: 'acm',
    columns: 2,
    installed: true,
    origin: 'publisher',
    verified: false,
    nativeCompileStatus: 'needs_native_check',
    nativeCompiler: 'pdflatex',
    nativeBibtex: true,
    nativeCompileNote: 'Offen: Erfordert aktuellen, zusammenpassenden LaTeX-Kernel + latex-lab/tagpdf-Stand. Für Review oft manuscript,review,anonymous nötig.',
    submissionPhaseNote: 'ACM: Phase prüfen (Review meist manuscript,review,anonymous; Camera-Ready sigconf).',
    sourceFile: 'ACM/samples/sigconf.tex',
    missing: [],
  },
  {
    id: 'acmart-manuscript',
    publisher: 'ACM',
    label: 'ACM · Manuscript / Review (1-spaltig · Nativer Kernel-Check offen)',
    docclass: '\\documentclass[manuscript,screen,review]{acmart}',
    docclassName: 'acmart',
    bibstyle: 'ACM-Reference-Format',
    citationStyle: 'acm',
    columns: 1,
    installed: true,
    origin: 'publisher',
    verified: false,
    nativeCompileStatus: 'needs_native_check',
    nativeCompiler: 'pdflatex',
    nativeBibtex: true,
    nativeCompileNote: 'Offen: Erfordert aktuellen, zusammenpassenden LaTeX-Kernel + latex-lab/tagpdf-Stand.',
    submissionPhaseNote: 'ACM Review-Phase: bei anonymem Review zusätzlich Option anonymous aktivieren.',
    sourceFile: 'ACM/samples/acmmanuscript.tex',
    missing: [],
  },
  {
    id: 'acmart-acmsmall',
    publisher: 'ACM',
    label: 'ACM · Journal acmsmall (1-spaltig · Nativer Kernel-Check offen)',
    docclass: '\\documentclass[acmsmall]{acmart}',
    docclassName: 'acmart',
    bibstyle: 'ACM-Reference-Format',
    citationStyle: 'acm',
    columns: 1,
    installed: true,
    origin: 'publisher',
    verified: false,
    nativeCompileStatus: 'needs_native_check',
    nativeCompiler: 'pdflatex',
    nativeBibtex: true,
    nativeCompileNote: 'Offen: Erfordert aktuellen, zusammenpassenden LaTeX-Kernel + latex-lab/tagpdf-Stand.',
    sourceFile: 'ACM/samples/acmsmall.tex',
    missing: [],
  },
  {
    id: 'acmart-acmsmall-submission',
    publisher: 'ACM',
    label: 'ACM · Journal Submission (1-spaltig · Anonym · Kernel-Check offen)',
    docclass: '\\documentclass[acmsmall,screen,anonymous,review]{acmart}',
    docclassName: 'acmart',
    bibstyle: 'ACM-Reference-Format',
    citationStyle: 'acm',
    columns: 1,
    installed: true,
    origin: 'publisher',
    verified: false,
    nativeCompileStatus: 'needs_native_check',
    nativeCompiler: 'pdflatex',
    nativeBibtex: true,
    nativeCompileNote: 'Offen: Erfordert aktuellen, zusammenpassenden LaTeX-Kernel + latex-lab/tagpdf-Stand.',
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
    verified: false,
    nativeCompileStatus: 'needs_native_check',
    nativeCompiler: 'xelatex',
    nativeBibtex: true,
    nativeCompileNote: 'Offen: Benötigt kompatiblen XeLaTeX-Stand inkl. vollständiger Wiley-Fonts (Tectonic meldete fehlende Glyphen).',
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
      const meta = JSON.parse(fs.readFileSync(path.join(dir, entry.name, 'template.json'), 'utf8'));
      if (meta?.id) items.push({ ...meta, filesDir: path.join(dir, entry.name) });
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
    if (cls === 'revtex4-2') {
      const options = opts.split(',').map(option => option.trim());
      if (options.includes('sor') || options.includes('jor')) return 'revtex-sor';
      if (options.includes('aip')) return 'revtex-aip';
      return 'revtex-aps';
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
      return tM && tM[2].trim().toLowerCase() === cls && (cls !== 'article' || t.id === (detectDocumentColumns(src) === 2 ? 'article-2col' : 'article-1col'));
    });
    if (match) return match.id;
  }
  return '';
}

export function listTemplates(sourcePath, sourceText = '') {
  const customs = loadCustomTemplates(sourcePath);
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
  return all.find((t) => t.id === canonicalId || t.id === templateId) || null;
}

const activeClassPattern = /^[ \t]*(\\documentclass(?:\s*\[[^\]]*\])?\s*\{[^{}]+\})/m;
const documentClassName = line => /\{([^{}]+)\}\s*$/.exec(line || '')?.[1];

function publisherStarter(template) {
  const configured = process.env.MANUSCRIPT_TEMPLATE_DIR?.trim();
  const roots = configured ? [path.resolve(configured)] : [
    path.join(ROOT, 'latex-publisher-packages'),
    path.join(ROOT, '..', 'output', '4writing-LaTeX-Pakete'),
  ];
  for (const root of roots) {
    const file = assertPathWithin(root, path.join(root, template.sourceFile));
    if (fs.existsSync(file)) return { file, templateDir: path.join(root, template.sourceFile.split('/')[0]) };
  }
  throw new Error('Das Originalpaket für ' + template.label + ' fehlt (' + template.sourceFile + '). MANUSCRIPT_TEMPLATE_DIR muss auf den entpackten Vorlagenordner zeigen.');
}

export function prepareNativeTemplate(sourcePath, sourceText, templateId = '') {
  const text = String(sourceText || '');
  const selected = templateId ? findTemplateById(sourcePath, templateId) : null;
  if (templateId && !selected) throw new Error('Unbekannte LaTeX-Vorlage.');
  const detected = findTemplateById(sourcePath, detectActiveTemplateId(sourcePath, text));
  const template = selected?.current ? detected : selected || detected;
  const engine = template?.nativeCompiler || (/\\usepackage(?:\[[^\]]*\])?\{fontspec\}/.test(text) ? 'xelatex' : 'pdflatex');
  if (!template || template.current || (!template.sourceFile && !template.hasStarterDoc)) {
    const activeClass = activeClassPattern.exec(text)?.[1];
    if (!activeClass) throw new Error('Das Manuskript enthält keine aktive LaTeX-Dokumentklasse.');
    let nativeText = selected && !selected.current && selected.docclass && selected.docclass !== activeClass
      ? text.replace(activeClassPattern, (_match) => selected.docclass)
      : text;
    if (template?.origin === 'basis') nativeText = completeJournalBibliography(nativeText, template);
    return { text: nativeText, engine, id: selected?.id || template?.id || '', label: selected?.label || template?.label || 'Aktuelle LaTeX-Vorlage', columns: detectDocumentColumns(nativeText), templateDir: template?.filesDir };
  }
  const { file, templateDir } = template.sourceFile ? publisherStarter(template) : {
    file: assertPathWithin(template.filesDir, path.join(template.filesDir, template.starterTexFile)),
    templateDir: template.filesDir,
  };
  const entryDir = path.relative(templateDir, path.dirname(file));
  let nativeText = text;
  const activeClass = activeClassPattern.exec(text)?.[1];
  const prepared = /^% manuscript-native-template: ([^\r\n]+)$/m.exec(text)?.[1] === template.id &&
    documentClassName(activeClass) === template.docclassName;
  const mdpiWithJournal = template.id === 'mdpi' && documentClassName(activeClass) === template.docclassName &&
    /^[ \t]*\\Title\s*\{/m.test(text);
  const savedSelection = /^%\s*manuscript-template-id:\s*([^\r\n]+)/m.test(text);
  if ((selected ? !selected.current : savedSelection) && !prepared && !mdpiWithJournal) {
    let starter = fs.readFileSync(file, 'utf8');
    const originalClass = activeClassPattern.exec(starter)?.[1];
    if (!originalClass) throw new Error('Die Einstiegsdatei enthält keine aktive LaTeX-Dokumentklasse.');
    if (template.docclass && originalClass !== template.docclass) starter = starter.replace(originalClass, () => template.docclass);
    const starterHasTitle = /^[ \t]*\\(?:title|Title|icmltitle)\b/m.test(starter);
    const customClass = template.origin === 'imported' && !starterHasTitle && /^[\w.-]+$/.test(template.docclassName)
      ? path.join(templateDir, template.docclassName + '.cls') : '';
    const articleBased = customClass && fs.existsSync(customClass) &&
      /^[ \t]*\\LoadClass(?:\[[^\]]*\])?\{article\}/m.test(fs.readFileSync(customClass, 'utf8'));
    nativeText = '% manuscript-native-template: ' + template.id + '\n% manuscript-template-id: ' + template.id + '\n' +
      (articleBased ? composeImportedArticleSource(starter, text) : composeJournalSource(starter, text, template.id));
    const classManagesBib = /^(?:sn-jnl|revtex4-2|Definitions\/mdpi|uai2026|achemso|colt2026)$/i.test(template.docclassName) ||
      template.id.startsWith('acl-');
    if (!classManagesBib) nativeText = completeJournalBibliography(nativeText, articleBased ? { ...template, bibstyle: template.bibstyle || 'plain' } : template);
  }
  return { text: nativeText, templateDir, entryDir, engine, id: template.id, label: template.label, columns: template.columns || detectDocumentColumns(nativeText) };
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

export function applyTemplate(sourcePath, text, templateId) {
  const tpl = findTemplateById(sourcePath, templateId);
  if (!tpl) throw new Error('Unbekannte Vorlage. Bitte eine Verlagsvorlage wählen oder importieren.');
  if (tpl.current) {
    return { text: String(text || ''), copied: [], columns: tpl.columns || detectDocumentColumns(text), backup: hasBackup(sourcePath) };
  }
  const src = String(text || '');
  const prepared = tpl.sourceFile || tpl.hasStarterDoc ? prepareNativeTemplate(sourcePath, src, tpl.id) : null;

  const bFile = backupFile(sourcePath);
  if (!fs.existsSync(bFile)) {
    fs.mkdirSync(path.dirname(bFile), { recursive: true });
    fs.writeFileSync(bFile, src, 'utf8');
  }

  if (prepared) return {
    text: prepared.text, copied: [], columns: prepared.columns, templateId: tpl.id, label: tpl.label,
    verified: Boolean(tpl.verified), nativeCompileStatus: tpl.nativeCompileStatus,
    nativeCompileNote: tpl.nativeCompileNote, backup: true,
  };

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

  const copied = [];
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
        if (!/\.(cls|sty|bst|def|clo|cfg|fd|bbx|cbx|png|jpe?g|pdf|eps)$/i.test(entry.name)) continue;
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
    `\\title{${title || 'Neues Manuskript'}}`,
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

export async function importTemplateBundle(sourcePath, { filename, base64, publisher = 'Importierte Vorlagen', sourceRepo = '' }) {
  const cleanName = String(filename || '').trim();
  const ext = path.extname(cleanName).toLowerCase();
  if (!['.zip', '.cls', '.tex'].includes(ext)) {
    throw new Error('Bitte eine echte LaTeX-Vorlage (.zip, .cls oder .tex) auswählen.');
  }
  const buf = Buffer.from(String(base64 || '').replace(/^data:[^;]+;base64,/, ''), 'base64');
  if (!buf.length || buf.length > 25 * 1024 * 1024) {
    throw new Error('Vorlagendatei ungültig oder größer als 25 MB.');
  }

  const baseTitle = path.basename(cleanName, ext);
  const id = sanitizeSlug(baseTitle, 'custom-tpl');
  const tplDir = assertPathWithin(globalTemplatesDir(), path.join(globalTemplatesDir(), id));
  fs.mkdirSync(tplDir, { recursive: true });

  let fileCount = 0;
  let docclassName = id;
  let docclassLine = '';
  let bibstyle = '';
  let starterTexFile = '';
  const inspectedTexts = [];
  const allowedExts = new Set(['.cls', '.sty', '.bst', '.def', '.clo', '.cfg', '.fd', '.bbx', '.cbx', '.lbx', '.tex', '.bib', '.png', '.jpg', '.jpeg', '.pdf', '.eps', '.otf', '.ttf', '.rtx']);

  const inspectTex = (texStr, fileName) => {
    inspectedTexts.push(texStr.slice(0, 40000));
    const dm = /\\documentclass(?:\[[^\]]*\])?\s*\{([^{}]+)\}/.exec(texStr);
    if (dm) {
      // Prefer a starter .tex file that has \begin{document} over auxiliary snippets
      if (!docclassLine || (!starterTexFile && /\\begin\{document\}/.test(texStr))) {
        docclassLine = dm[0];
        docclassName = dm[1].trim();
      }
      if (!starterTexFile && /\\begin\{document\}/.test(texStr)) {
        starterTexFile = fileName;
      }
    }
    const bm = /\\bibliographystyle\s*\{([^{}]+)\}/.exec(texStr);
    if (bm && !bibstyle) bibstyle = bm[1].trim();
  };

  if (ext === '.zip') {
    const zip = await JSZip.loadAsync(buf);
    for (const [entryName, entry] of Object.entries(zip.files)) {
      if (entry.dir) continue;
      const cleanEntry = entryName.replace(/\\/g, '/').replace(/^\/+/, '');
      if (!cleanEntry || cleanEntry.split('/').some(part => part.startsWith('.') || part === '__MACOSX')) continue;
      const entryExt = path.extname(cleanEntry).toLowerCase();
      if (!allowedExts.has(entryExt)) continue;
      const safeFileName = path.basename(cleanEntry);
      if (!safeFileName || safeFileName.startsWith('.')) continue;
      const dest = assertPathWithin(tplDir, path.join(tplDir, cleanEntry));
      const content = await entry.async('nodebuffer');
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      fs.writeFileSync(dest, content);
      fileCount++;
      if (entryExt === '.cls') {
        if (!docclassLine) {
          docclassName = cleanEntry.slice(0, -4);
          docclassLine = '\\documentclass{' + docclassName + '}';
        }
        inspectedTexts.push(content.toString('utf8').slice(0, 40000));
      } else if (entryExt === '.sty') {
        inspectedTexts.push(content.toString('utf8').slice(0, 20000));
      } else if (entryExt === '.tex') {
        inspectTex(content.toString('utf8'), cleanEntry);
      } else if (entryExt === '.bst' && !bibstyle) {
        bibstyle = path.basename(safeFileName, '.bst');
      }
    }
    if (!fileCount) {
      throw new Error('Im ZIP-Archiv wurden keine LaTeX-Dateien (.tex, .cls, .sty, .bst) gefunden.');
    }
  } else {
    const safeFileName = path.basename(cleanName);
    const dest = assertPathWithin(tplDir, path.join(tplDir, safeFileName));
    fs.writeFileSync(dest, buf);
    fileCount = 1;
    if (ext === '.tex') {
      inspectTex(buf.toString('utf8'), safeFileName);
    } else {
      docclassName = path.basename(safeFileName, '.cls');
      docclassLine = `\\documentclass{${docclassName}}`;
      inspectedTexts.push(buf.toString('utf8').slice(0, 40000));
    }
  }

  if (!docclassLine) docclassLine = `\\documentclass{${docclassName}}`;
  const layoutProfile = extractTemplateLayoutProfile(inspectedTexts, docclassLine, docclassName);

  const meta = {
    id,
    publisher: sourceRepo ? `GitHub (${sourceRepo})` : publisher,
    label: `${baseTitle} (${docclassName})`,
    docclass: docclassLine,
    docclassName,
    bibstyle,
    columns: layoutProfile.columns || detectDocumentColumns(docclassLine),
    installed: true,
    origin: 'imported',
    sourceRepo,
    hasStarterDoc: Boolean(starterTexFile),
    starterTexFile,
    layoutProfile,
    missing: [],
    filesDir: tplDir,
    filesCount: fileCount,
  };
  fs.writeFileSync(path.join(tplDir, 'template.json'), JSON.stringify(meta, null, 2), 'utf8');
  return {
    ok: true,
    id,
    label: meta.label,
    docclass: meta.docclass,
    columns: meta.columns,
    files: fileCount,
    hasStarterDoc: meta.hasStarterDoc,
    layoutProfile,
  };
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

  if (tpl.filesDir && fs.existsSync(tpl.filesDir)) {
    fs.cpSync(tpl.filesDir, filesDir, { recursive: true, filter: (file) => path.basename(file) !== 'template.json' });
  }

  const mainTexPath = path.join(filesDir, 'main.tex');
  if (tpl.starterTexFile && fs.existsSync(path.join(filesDir, tpl.starterTexFile))) {
    if (tpl.starterTexFile !== 'main.tex') {
      fs.copyFileSync(path.join(filesDir, tpl.starterTexFile), mainTexPath);
    }
  } else {
    const starter = buildStarterTexFromTemplate(tpl, cleanTitle);
    const text = tpl.sourceFile ? prepareNativeTemplate(sourcePath, starter, tpl.id).text : starter;
    fs.writeFileSync(mainTexPath, text, 'utf8');
  }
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

export function createTemplatePreview(sourcePath, text, templateId, columnsOverride) {
  const tpl = findTemplateById(sourcePath, templateId) || listTemplates(sourcePath).templates[0] || { id: 'current', label: 'Aktuelle Vorlage', columns: 1 };
  const cols = Number(columnsOverride) === 2
    ? 2
    : Number(columnsOverride) === 1
      ? 1
      : (tpl.columns || detectDocumentColumns(text));
  const token = crypto.createHash('sha256').update(`${projectKey(sourcePath)}:${tpl.id}:${cols}:${Date.now()}:${Math.random()}`).digest('hex').slice(0, 16);
  const pdfPath = path.join(PROJECTS_ROOT, projectKey(sourcePath), 'layout-preview', token, 'preview.pdf');
  const entry = {
    token,
    project: projectKey(sourcePath),
    template: tpl.id,
    title: tpl.label,
    columns: cols,
    publisher: tpl.publisher || '',
    text,
    pdfPath,
  };
  templatePreviewState.set(token, entry);
  // Keep memory bounded to last 20 template previews
  if (templatePreviewState.size > 20) {
    const oldest = templatePreviewState.keys().next().value;
    if (oldest) templatePreviewState.delete(oldest);
  }
  return entry;
}

export function getTemplatePreview(token) {
  if (!token) return null;
  return templatePreviewState.get(String(token)) || null;
}

