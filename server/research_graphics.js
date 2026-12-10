import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import express from 'express';
import { GoogleGenAI } from '@google/genai';
import { PDFDocument } from 'pdf-lib';
import { feature } from 'topojson-client';
import countries from 'i18n-iso-countries';
import { requireAuthIfEnabled } from './security.js';
import { getSecret } from './services.js';
import { getProjectForRequest, resolveFigureFile, readSourceText } from './projects.js';

const require = createRequire(import.meta.url);
let world;

const GRAPHICAL_ABSTRACT_STYLES = {
  process: {
    label: 'Prozessfluss (Links → Rechts)',
    prompt: 'Clean left-to-right scientific process flow diagram with 3 to 4 crisp sequential stages connected by subtle directional arrows.',
    palette: ['#0f4c5c', '#1b7a78', '#e07a5f', '#2b2d42'],
  },
  architecture: {
    label: 'Systemarchitektur',
    prompt: 'Clean modular scientific system architecture schematic with clear input, core transformation/model block, and quantitative output panel.',
    palette: ['#1d3557', '#457b9d', '#2a9d8f', '#e76f51'],
  },
  comparison: {
    label: 'Vorher–Nachher / Vergleich',
    prompt: 'Crisp two-column scientific comparison visual contrasting baseline/conventional state vs. proposed method and key performance gains.',
    palette: ['#334155', '#0f766e', '#0369a1', '#b45309'],
  },
  study: {
    label: 'Studien- & Laborübersicht',
    prompt: 'Publication-grade graphical abstract summarizing study cohort or experimental setup, analytical workflow, and primary takeaway metrics.',
    palette: ['#1e3a5f', '#2d6a4f', '#6d597a', '#c8553d'],
  },
};

function resolveGeminiImageKey() {
  return String(process.env.GEMINI_API_KEY || getSecret('gemini') || '').trim();
}

function stripLatexToPlain(raw = '') {
  return String(raw || '')
    .replace(/%[^\n]*/g, ' ')
    .replace(/\\(?:cite[a-zA-Z]*|ref|eqref|label|autoref)\*?(?:\[[^\]]*\])*\{[^}]*\}/g, ' ')
    .replace(/\\(?:textbf|textit|emph|textrm|text|section|subsection|title|caption)\*?\{([^{}]*)\}/g, '$1')
    .replace(/\\(?:begin|end)\{[^}]*\}(?:\[[^\]]*\])?/g, ' ')
    .replace(/\\[a-zA-Z]+\*?(?:\[[^\]]*\])?/g, ' ')
    .replace(/[{}~]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractManuscriptSummary(sourceText = '') {
  const raw = String(sourceText || '');
  const titleMatch = /\\title(?:\[[^\]]*\])?\{([\s\S]*?)\}/.exec(raw);
  const absMatch = /\\begin\{abstract\}([\s\S]*?)\\end\{abstract\}/.exec(raw);
  const headings = [...raw.matchAll(/\\section\*?\{([^}]+)\}/g)]
    .map((m) => stripLatexToPlain(m[1]))
    .filter(Boolean)
    .slice(0, 6);
  const title = stripLatexToPlain(titleMatch?.[1] || '') || 'Wissenschaftliches Manuskript';
  const abstractText = stripLatexToPlain(absMatch?.[1] || '').slice(0, 1200);
  const bodySnippet = stripLatexToPlain(raw.slice(Math.max(0, raw.indexOf('\\begin{document}')))).slice(0, 1400);
  return {
    title,
    abstractText: abstractText || bodySnippet,
    headings,
  };
}

function buildStructuredPanels({ title, keyPoints, style, summary }) {
  const preset = GRAPHICAL_ABSTRACT_STYLES[style] || GRAPHICAL_ABSTRACT_STYLES.process;
  const userLines = String(keyPoints || '')
    .split(/\n+/)
    .map((s) => s.trim())
    .filter(Boolean);
  const defaultTitles =
    style === 'comparison'
      ? ['Ausgangslage / Referenz', 'Neuer Ansatz / Methode', 'Zentrale Verbesserung']
      : style === 'architecture'
        ? ['Eingangsdaten & Systemgrenze', 'Kernmodell / Verfahren', 'Ergebnisse & Wirkung']
        : style === 'study'
          ? ['Fragestellung & Design', 'Experiment / Analyse', 'Kernaussage']
          : ['Ausgangsproblem', 'Methode & Ablauf', 'Hauptergebnis'];

  const sentences = (summary.abstractText || '')
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 20);

  const panels = defaultTitles.map((heading, idx) => {
    const rawDetail = userLines[idx] || sentences[idx] || summary.headings[idx] || heading;
    const colonIdx = rawDetail.indexOf(':');
    const panelTitle =
      userLines[idx] && colonIdx > 2 && colonIdx < 36 ? rawDetail.slice(0, colonIdx).trim() : heading;
    const panelBody =
      userLines[idx] && colonIdx > 2 && colonIdx < 36
        ? rawDetail.slice(colonIdx + 1).trim()
        : rawDetail;
    return {
      index: idx + 1,
      title: panelTitle.slice(0, 44),
      body: panelBody.slice(0, 160),
      color: preset.palette[idx % preset.palette.length],
    };
  });
  return {
    title: String(title || summary.title || 'Graphical Abstract').slice(0, 110),
    styleLabel: preset.label,
    palette: preset.palette,
    panels,
  };
}

function escapeXml(str = '') {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function wrapSvgLines(text, maxChars = 28, maxLines = 4) {
  const words = String(text || '').trim().split(/\s+/).filter(Boolean);
  const lines = [];
  let current = '';
  for (const word of words) {
    if (current && `${current} ${word}`.length > maxChars) {
      lines.push(current);
      current = word;
      if (lines.length >= maxLines) break;
    } else {
      current = current ? `${current} ${word}` : word;
    }
  }
  if (current && lines.length < maxLines) lines.push(current);
  return lines;
}

function buildEditableScientificSvg(brief, embeddedImages = []) {
  const W = 1280;
  const H = 720;
  const panels = brief.panels || [];
  const count = Math.max(1, panels.length);
  const padX = 54;
  const gap = 36;
  const cardW = Math.floor((W - padX * 2 - gap * (count - 1)) / count);
  const cardY = 148;
  const cardH = embeddedImages.length ? 430 : 450;

  const panelMarkup = panels
    .map((p, idx) => {
      const x = padX + idx * (cardW + gap);
      const bodyLines = wrapSvgLines(p.body, 30, 5);
      const img = embeddedImages[idx];
      const textStartY = img ? cardY + 266 : cardY + 114;
      const bodySvg = bodyLines
        .map(
          (line, li) =>
            `<text x="${x + 24}" y="${textStartY + li * 25}" font-size="17" fill="#334155" font-family="Inter, Arial, sans-serif">${escapeXml(line)}</text>`
        )
        .join('');
      const imgSvg = img
        ? `<clipPath id="clip-p-${idx}"><rect x="${x + 20}" y="${cardY + 84}" width="${cardW - 40}" height="154" rx="10"/></clipPath>
           <rect x="${x + 20}" y="${cardY + 84}" width="${cardW - 40}" height="154" rx="10" fill="#f8fafc" stroke="#e2e8f0"/>
           <image href="${img.dataUrl}" x="${x + 22}" y="${cardY + 86}" width="${cardW - 44}" height="150" preserveAspectRatio="xMidYMid meet" clip-path="url(#clip-p-${idx})"/>`
        : '';
      const arrowSvg =
        idx < count - 1
          ? `<line x1="${x + cardW + 6}" y1="${cardY + cardH / 2}" x2="${x + cardW + gap - 10}" y2="${cardY + cardH / 2}" stroke="#475569" stroke-width="3" marker-end="url(#ga-arrow)"/>`
          : '';
      return `
        <g id="panel-${idx + 1}">
          <rect x="${x}" y="${cardY}" width="${cardW}" height="${cardH}" rx="16" fill="#ffffff" stroke="${p.color}" stroke-width="2.2"/>
          <rect x="${x}" y="${cardY}" width="${cardW}" height="62" rx="16" fill="${p.color}"/>
          <rect x="${x}" y="${cardY + 42}" width="${cardW}" height="20" fill="${p.color}"/>
          <circle cx="${x + 30}" cy="${cardY + 31}" r="14" fill="rgba(255,255,255,0.22)"/>
          <text x="${x + 30}" y="${cardY + 36}" text-anchor="middle" font-size="14" font-weight="700" fill="#ffffff" font-family="Inter, Arial, sans-serif">${idx + 1}</text>
          <text x="${x + 54}" y="${cardY + 37}" font-size="19" font-weight="700" fill="#ffffff" font-family="Inter, Arial, sans-serif">${escapeXml(p.title)}</text>
          ${imgSvg}
          ${bodySvg}
        </g>
        ${arrowSvg}`;
    })
    .join('\n');

  const titleLines = wrapSvgLines(brief.title, 66, 2);
  const titleSvg = titleLines
    .map(
      (line, li) =>
        `<text x="${padX}" y="${58 + li * 34}" font-size="28" font-weight="700" fill="#0f172a" font-family="Inter, Arial, sans-serif">${escapeXml(line)}</text>`
    )
    .join('');

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${escapeXml(brief.title)}">
  <defs>
    <marker id="ga-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
      <path d="M 0 1 L 10 5 L 0 9 z" fill="#475569"/>
    </marker>
  </defs>
  <rect width="${W}" height="${H}" fill="#f8fafc"/>
  <rect x="24" y="20" width="${W - 48}" height="${H - 40}" rx="20" fill="#ffffff" stroke="#e2e8f0" stroke-width="1.5"/>
  <g id="header">
    ${titleSvg}
    <text x="${padX}" y="124" font-size="14" font-weight="600" fill="#0f766e" font-family="Inter, Arial, sans-serif">GRAPHICAL ABSTRACT · ${escapeXml(brief.styleLabel.toUpperCase())}</text>
  </g>
  ${panelMarkup}
  <g id="footer">
    <text x="${padX}" y="${H - 38}" font-size="13" fill="#64748b" font-family="Inter, Arial, sans-serif">4writing Graphical Abstract Vorlage · Editierbar in Inkscape, PowerPoint &amp; BioRender</text>
  </g>
</svg>`;
}

function buildBioRenderChecklist(brief, style) {
  const iconHints =
    style === 'study'
      ? ['Versuchsaufbau / Probanden-Icon', 'Analyse- & Messgerät-Icon', 'Ergebnis-Balken oder Trend-Pfeil']
      : style === 'architecture'
        ? ['Daten-/Eingangs-Symbol', 'Prozess-/System-Block mit Pfeilen', 'Leistungskennzahl / Output-Box']
        : style === 'comparison'
          ? ['Referenz-Symbol (neutral grau)', 'Neuer Ansatz (Akzentfarbe Petrol)', 'Prozentualer Gewinn / Delta-Badge']
          : ['Ausgangszustand-Icon', 'Kernprozess-Pfeile', 'Zielgröße / Hauptergebnis-Icon'];

  const lines = [
    `Graphical Abstract Briefing (16:9, weißer Hintergrund, Leserichtung links → rechts)`,
    `Titel: ${brief.title}`,
    `Layout-Typ: ${brief.styleLabel}`,
    `Farbpalette (farbfehlsicht-freundlich): ${brief.palette.join(', ')}`,
    ``,
    ...brief.panels.map(
      (p, i) =>
        `Panel ${p.index} – ${p.title}\n  • Kerninhalt: ${p.body}\n  • Empfohlenes Icon/Element: ${iconHints[i] || 'Klares wissenschaftliches Piktogramm'}`
    ),
    ``,
    `Gestaltungsregeln für ein starkes Graphical Abstract:`,
    `• Maximal 3–4 visuelle Blöcke, klare Pfeile von links nach rechts.`,
    `• Wenig Text (nur Schlagwörter & zentrale Zahlen), große serifenlose Schrift (≥ 14 pt).`,
    `• Weißer Hintergrund, maximal 3–4 abgestimmte Farben, keine überladenen Rahmen.`,
  ];
  return lines.join('\n');
}

function loadSelectedFigures(sourcePath, figureNames = []) {
  const out = [];
  if (!Array.isArray(figureNames) || !figureNames.length) return out;
  for (const rawName of figureNames.slice(0, 2)) {
    const name = String(rawName || '').trim();
    if (!name) continue;
    const abs = resolveFigureFile(sourcePath, name);
    if (!abs || !fs.existsSync(abs)) continue;
    const ext = path.extname(abs).toLowerCase();
    const mime =
      ext === '.png'
        ? 'image/png'
        : ext === '.jpg' || ext === '.jpeg'
          ? 'image/jpeg'
          : ext === '.webp'
            ? 'image/webp'
            : '';
    if (!mime) continue;
    try {
      const buf = fs.readFileSync(abs);
      if (buf.length > 6 * 1024 * 1024) continue;
      const base64 = buf.toString('base64');
      out.push({
        name: path.basename(abs),
        mimeType: mime,
        base64,
        dataUrl: `data:${mime};base64,${base64}`,
      });
    } catch {
      // ignore unreadable figure
    }
  }
  return out;
}

export function registerResearchGraphics(app) {
  app.get('/graphics/world', (_req, res) => {
    if (!world) {
      const topo = JSON.parse(fs.readFileSync(require.resolve('world-atlas/countries-110m.json'), 'utf8'));
      world = feature(topo, topo.objects.countries)
        .features.filter((f) => f.properties.name !== 'Antarctica')
        .map((f) => {
          const polygons = f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates;
          const p = polygons
            .flatMap((rings) =>
              rings.map(
                (ring) =>
                  ring
                    .map(([lon, lat], i) => (i ? 'L' : 'M') + (400 + lon * 2.15).toFixed(1) + ' ' + (253 - lat * 2.47).toFixed(1))
                    .join('') + 'Z'
              )
            )
            .join('');
          return { code: countries.numericToAlpha2(f.id) || '', name: f.properties.name, path: p };
        });
    }
    res.json(world);
  });

  app.post('/graphics/pdf', requireAuthIfEnabled, express.raw({ type: 'image/png', limit: '12mb' }), async (req, res) => {
    try {
      const widthMm = Math.min(300, Math.max(30, Number(req.query.width) || 180));
      const pdf = await PDFDocument.create();
      const img = await pdf.embedPng(req.body);
      const width = (widthMm * 72) / 25.4;
      const height = (width * img.height) / img.width;
      const page = pdf.addPage([width, height]);
      page.drawImage(img, { x: 0, y: 0, width, height });
      res.type('application/pdf').send(Buffer.from(await pdf.save()));
    } catch {
      res.status(400).json({ message: 'PNG-Grafik konnte nicht in ein PDF übernommen werden.' });
    }
  });

  app.post('/api/graphics/biorender-brief', requireAuthIfEnabled, (req, res) => {
    try {
      const sourcePath = getProjectForRequest(req);
      const sourceText = typeof req.body?.manuscriptText === 'string' && req.body.manuscriptText.trim()
        ? req.body.manuscriptText
        : readSourceText(sourcePath);
      const style = String(req.body?.style || 'process');
      const summary = extractManuscriptSummary(sourceText);
      const brief = buildStructuredPanels({
        title: req.body?.title || summary.title,
        keyPoints: req.body?.keyPoints || '',
        style,
        summary,
      });
      const figures = loadSelectedFigures(sourcePath, req.body?.referenceFigures || []);
      const svg = buildEditableScientificSvg(brief, figures);
      const checklist = buildBioRenderChecklist(brief, style);
      res.json({ ok: true, brief, checklist, svg });
    } catch (error) {
      res.status(400).json({ message: error?.message || 'Briefing konnte nicht erstellt werden.' });
    }
  });

  app.post('/api/graphics/generate-abstract', requireAuthIfEnabled, async (req, res) => {
    try {
      const sourcePath = getProjectForRequest(req);
      const sourceText = typeof req.body?.manuscriptText === 'string' && req.body.manuscriptText.trim()
        ? req.body.manuscriptText
        : readSourceText(sourcePath);
      const style = String(req.body?.style || 'process');
      const preset = GRAPHICAL_ABSTRACT_STYLES[style] || GRAPHICAL_ABSTRACT_STYLES.process;
      const figureMode = String(req.body?.figureMode || 'integrate'); // 'integrate' | 'restyle'
      const refinement = String(req.body?.refinement || '').trim();
      const summary = extractManuscriptSummary(sourceText);
      const brief = buildStructuredPanels({
        title: req.body?.title || summary.title,
        keyPoints: req.body?.keyPoints || '',
        style,
        summary,
      });
      const figures = loadSelectedFigures(sourcePath, req.body?.referenceFigures || []);
      const fallbackSvg = buildEditableScientificSvg(brief, figures);
      const checklist = buildBioRenderChecklist(brief, style);

      const apiKey = resolveGeminiImageKey();
      if (!apiKey) {
        return res.json({
          ok: true,
          mode: 'svg-fallback',
          notice:
            'Für fotorealistische KI-Grafiken bitte Gemini verbinden. Bis dahin wurde eine editierbare wissenschaftliche 16:9-Vektorgrafik (SVG) aus deinem Manuskript erstellt.',
          svg: fallbackSvg,
          brief,
          checklist,
        });
      }

      const panelSummary = brief.panels.map((p) => `${p.index}. ${p.title}: ${p.body}`).join('\n');
      const figureInstruction = figures.length
        ? figureMode === 'restyle'
          ? 'Use the attached scientific manuscript figure(s) as visual core and gently refine their visual styling, typography, alignment, and palette into a cohesive publication-grade graphical abstract without distorting technical meaning or data trends.'
          : 'Incorporate key visual elements from the attached manuscript figure(s) cleanly into the graphical abstract panels while preserving their scientific accuracy.'
        : 'Create original crisp flat scientific vector-style illustrations and clear schematics for each stage.';

      const fullPrompt = [
        'Create a publication-ready scientific Graphical Abstract in 16:9 landscape aspect ratio for a peer-reviewed journal (Nature / Elsevier / IEEE quality).',
        preset.prompt,
        `Manuscript Title: ${brief.title}`,
        `Key Visual Stages:\n${panelSummary}`,
        figureInstruction,
        refinement ? `User refinement request: ${refinement}` : '',
        'Strict scientific design rules:',
        '- Pure white (#FFFFFF) background, crisp visual hierarchy, generous whitespace, left-to-right reading flow.',
        '- Minimal, short, crystal-clear labels (no walls of tiny unreadable text, no gibberish text, no watermarks).',
        `- Cohesive colorblind-safe scientific palette anchored on ${preset.palette.join(', ')}.`,
      ]
        .filter(Boolean)
        .join('\n\n');

      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
      });

      const contents = figures.length
        ? [
            {
              role: 'user',
              parts: [
                { text: fullPrompt },
                ...figures.map((fig) => ({
                  inlineData: { mimeType: fig.mimeType, data: fig.base64 },
                })),
              ],
            },
          ]
        : fullPrompt;

      const imageModels = ['gemini-3.1-flash-lite-image', 'gemini-nano-banana-3'];
      let generatedImage = null;
      let usedModel = '';
      let lastError = '';

      for (const modelName of imageModels) {
        try {
          const response = await ai.models.generateContent({
            model: modelName,
            contents,
            config: {
              responseModalities: ['IMAGE'],
              imageConfig: { aspectRatio: '16:9' },
            },
          });
          const parts = response?.candidates?.[0]?.content?.parts || [];
          const imgPart = parts.find((p) => p?.inlineData?.data);
          if (imgPart?.inlineData?.data) {
            const mime = imgPart.inlineData.mimeType || 'image/png';
            generatedImage = `data:${mime};base64,${imgPart.inlineData.data}`;
            usedModel = modelName;
            break;
          }
        } catch (err) {
          lastError = String(err?.message || err || '');
        }
      }

      if (generatedImage) {
        return res.json({
          ok: true,
          mode: 'ai-image',
          model: usedModel,
          imageDataUrl: generatedImage,
          svg: fallbackSvg,
          brief,
          checklist,
          usedFigures: figures.map((f) => f.name),
        });
      }

      return res.json({
        ok: true,
        mode: 'svg-fallback',
        notice: lastError
          ? `KI-Bildgenerierung gerade nicht verfügbar (${lastError.slice(0, 140)}). Stattdessen wurde eine editierbare 16:9-Vektorgrafik (SVG) erstellt.`
          : 'KI-Bildmodell gab kein Bild zurück. Es wurde stattdessen eine editierbare 16:9-Vektorgrafik (SVG) erstellt.',
        svg: fallbackSvg,
        brief,
        checklist,
      });
    } catch (error) {
      res.status(500).json({ message: error?.message || 'Graphical Abstract konnte nicht erzeugt werden.' });
    }
  });
}
