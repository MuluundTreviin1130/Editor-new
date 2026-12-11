import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import JSZip from 'jszip';

const TMP_LIB = await fs.mkdtemp(path.join(os.tmpdir(), '4writing-lib-test-'));
process.env.MANUSCRIPT_LIBRARY_DIR = TMP_LIB;

const lib = await import('../server/library.js');
const research = await import('../server/research_ai.js');
const projects = await import('../server/projects.js');

const SAMPLE_PAPERS = [
  {
    id: 'p1',
    title: 'Biomass Combined Heat and Power with Thermal Energy Storage Optimization',
    authors: 'Mueller, A.; Weber, B.',
    year: 2023,
    journal: 'Applied Energy',
    publisher: 'Elsevier',
    doi: '10.1016/j.apenergy.2023.100001',
    abstract: 'This simulation study evaluates thermal storage dispatch in biomass CHP district heating grids, showing 14.5% cost reduction using MILP optimization.',
    cited_by_count: 42,
    keywords: ['biomass', 'thermal storage', 'district heating', 'MILP'],
    countries: ['DE', 'AT'],
    institutions: ['TU Wien'],
  },
  {
    id: 'p2',
    title: 'Techno-Economic Assessment of District Heating Networks with Heat Pumps',
    authors: 'Schmidt, C.; Gruber, D.',
    year: 2024,
    journal: 'Energy Conversion and Management',
    publisher: 'Elsevier',
    doi: '10.1016/j.enconman.2024.200002',
    abstract: 'Experimental and modeling analysis of heat pump integration into fourth generation district heating networks under dynamic electricity prices.',
    cited_by_count: 19,
    keywords: ['heat pump', 'district heating', 'techno-economic'],
    countries: ['AT', 'CH'],
    institutions: ['ETH Zurich'],
  },
  {
    id: 'p3',
    title: 'Life Cycle Assessment of Wood Pellet Gasification Systems',
    authors: 'Lindner, E.; Huber, F.',
    year: 2022,
    journal: 'Journal of Cleaner Production',
    publisher: 'Elsevier',
    doi: '10.1016/j.jclepro.2022.300003',
    abstract: 'A comprehensive life cycle assessment comparing emissions and carbon footprint of wood pellet gasification versus natural gas boilers.',
    cited_by_count: 63,
    keywords: ['life cycle assessment', 'biomass', 'gasification'],
    countries: ['DE'],
    institutions: ['Fraunhofer ISE'],
  },
  {
    id: 'p4',
    title: 'Machine Learning Forecasting for Renewable District Heating Demand',
    authors: 'Keller, G.; Novak, H.',
    year: 2024,
    journal: 'Applied Energy',
    publisher: 'Elsevier',
    doi: '10.1016/j.apenergy.2024.400004',
    abstract: 'Deep learning and gradient boosting models predict short-term thermal load profiles with 3.2% MAPE across European district heating systems.',
    cited_by_count: 27,
    keywords: ['machine learning', 'district heating', 'forecasting'],
    countries: ['AT', 'NL'],
    institutions: ['TU Wien', 'TU Delft'],
  },
];

test('Local Literature Library: folders, deduplicated bulk add, multi-format export & PDF ZIP', async () => {
  const folderRes = lib.createLibraryFolder({ name: 'Biomasse-Review' });
  assert.equal(folderRes.ok, true);
  assert.ok(folderRes.folder?.id);

  const bulk1 = lib.upsertLibraryItems(SAMPLE_PAPERS, { folderId: folderRes.folder.id });
  assert.equal(bulk1.added, 4);

  // Deduplication by DOI
  const bulk2 = lib.upsertLibraryItems([SAMPLE_PAPERS[0]], { folderId: folderRes.folder.id });
  assert.equal(bulk2.added, 0);
  assert.equal(bulk2.updated, 1);

  const snap = lib.getLibrarySnapshot();
  assert.equal(snap.items.length, 4);
  assert.ok(snap.stats && typeof snap.stats.totalBytes === 'number');

  // Multi-format exports
  const bib = lib.exportLibraryData({ format: 'bibtex' });
  assert.match(bib.content, /@article\{/);
  assert.match(bib.content, /10\.1016\/j\.apenergy\.2023\.100001/);

  const ris = lib.exportLibraryData({ format: 'ris' });
  assert.match(ris.content, /^TY  - /m);
  assert.match(ris.content, /^ER  - /m);

  const csl = JSON.parse(lib.exportLibraryData({ format: 'csl-json' }).content);
  assert.equal(csl.length, 4);

  const csv = lib.exportLibraryData({ format: 'csv' }).content;
  assert.match(csv, /Biomass Combined Heat and Power/);

  const vos = JSON.parse(lib.exportLibraryData({ format: 'vosviewer' }).content);
  assert.ok(vos.network && Array.isArray(vos.network.items));

  // Attach synthetic local PDF & test ZIP mass export
  const fakePdf = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n');
  const firstId = snap.items[0].id;
  await lib.attachLibraryPdf(firstId, {
    filename: 'sample.pdf',
    base64: fakePdf.toString('base64'),
    extractorFn: async () => ({ text: '[Seite 1]\nBiomass CHP achieves 14.5 percent cost savings.', pages: 1, engine: 'test' }),
  });

  const zipRes = await lib.buildLibraryPdfZip({
    ids: snap.items.map((x) => x.id),
    fetchMissingOa: false,
  });
  assert.ok(Buffer.isBuffer(zipRes.buffer));
  const zip = await JSZip.loadAsync(zipRes.buffer);
  assert.ok(zip.file('library.bib'));
  assert.ok(zip.file('metadata.csv'));
  assert.ok(zip.file('vosviewer_network.json'));
  assert.ok(zip.file('pdf_export_report.csv'));
  const pdfEntries = Object.keys(zip.files).filter((k) => k.startsWith('pdfs/') && k.endsWith('.pdf'));
  assert.equal(pdfEntries.length, 1);
});

test('Deterministic Review Structure: TF-IDF clustering, Evidence-Gap-Map & Taxonomy', () => {
  const det = research.computeDeterministicReviewStructure(SAMPLE_PAPERS);
  assert.ok(Array.isArray(det.themes) && det.themes.length >= 2);
  assert.ok(det.gapMatrix && Array.isArray(det.gapMatrix.rows) && Array.isArray(det.gapMatrix.cols));
  assert.ok(Array.isArray(det.gapMatrix.cells) && det.gapMatrix.cells.length > 0);
  assert.ok(det.taxonomy && Array.isArray(det.taxonomy.children) && det.taxonomy.children.length >= 2);
});

test('Active-Learning PRISMA Ranking (ASReview pattern) prioritizes relevant papers', () => {
  const res = research.rankPrismaActiveLearning({
    items: SAMPLE_PAPERS,
    decisions: { p1: 'include', p3: 'exclude' },
    researchQuestion: 'Thermal storage and heat pumps in district heating',
  });
  assert.equal(res.ok, true);
  assert.equal(res.ranked.length, 4);
  const undecided = res.ranked.filter((r) => r.status === 'unscreened');
  assert.equal(undecided.length, 2);
  assert.ok(Number.isFinite(undecided[0].relevanceScore));
});

test('Research Connectors Status lists 6 Open-Source services and optional Cloud APIs', async () => {
  const status = await research.getResearchConnectorsStatus();
  assert.equal(status.ok, true);
  assert.equal(status.openSource.length, 6);
  const osIds = status.openSource.map((s) => s.id);
  for (const reqId of ['docling', 'grobid', 'crawl4ai', 'searxng', 'perplexica', 'qdrant']) {
    assert.ok(osIds.includes(reqId), `Missing Open-Source connector: ${reqId}`);
  }
  assert.ok(status.cloud.length >= 4);
});

test('Per-Project Figures Folder: saveStudioFigure, reload .studio.json, rename & strict isolation', async () => {
  const projA = projects.createNewProject({ name: 'Figures-Iso-A', tex: '\\documentclass{article}\n\\begin{document}\nHello A\n\\end{document}\n' });
  const projB = projects.createNewProject({ name: 'Figures-Iso-B', tex: '\\documentclass{article}\n\\begin{document}\nHello B\n\\end{document}\n' });
  try {
    const tinyPng = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
    const saved = projects.saveStudioFigure(projA.path, {
      filename: 'review-panel-a',
      pngBase64: tinyPng,
      svgText: '<svg xmlns="http://www.w3.org/2000/svg" width="100" height="50"></svg>',
      caption: 'Bibliometrische Übersicht',
      studioConfig: { layout: '2x2', palette: 'teal', title: 'Test Panel' },
    });
    assert.ok(saved.relPath.endsWith('.png'));
    assert.match(saved.latexSnippet, /\\includegraphics/);

    projects.saveSourceText(projA.path, `\\documentclass{article}\n\\begin{document}\n\\begin{figure}\\includegraphics{${saved.relPath}}\\end{figure}\n\\end{document}\n`);
    const listA = projects.listProjectFigures(projA.path);
    assert.equal(listA.images.length, 1);
    assert.equal(listA.images[0].hasStudioConfig, true);
    assert.deepEqual(listA.images[0].figureNumbers, [1]);

    const loadedCfg = projects.getStudioFigureConfig(projA.path, saved.relPath);
    assert.equal(loadedCfg.config.layout, '2x2');
    assert.equal(loadedCfg.config.title, 'Test Panel');

    const renamed = projects.renameProjectFigure(projA.path, saved.relPath, 'panel-renamed');
    assert.equal(renamed.ok, true);
    assert.match(renamed.newName, /panel-renamed\.png$/);
    assert.match(projects.readSourceText(projA.path), /panel-renamed\.png/);

    // Project B must be completely isolated (0 figures)
    const listB = projects.listProjectFigures(projB.path, '');
    assert.equal(listB.images.length, 0);
  } finally {
    await fs.rm(path.dirname(projA.path), { recursive: true, force: true }).catch(() => {});
    await fs.rm(path.dirname(projB.path), { recursive: true, force: true }).catch(() => {});
    await fs.rm(TMP_LIB, { recursive: true, force: true }).catch(() => {});
  }
});
