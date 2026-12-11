// High-End Bibliometrics & Multi-Panel SVG Graphics Studio for 4writing.
// Renders 12 publication-grade vector SVG visualizations, supports 1/2/3/4-panel
// Drag & Drop composition, live customization (titles, axes, legend, palettes,
// font size, gridlines, Top-N filters), lossless SVG/PNG/PDF export, and 1-click
// save to the Project Figures Folder + LaTeX \begin{figure} insertion.

const SVG_NS = 'http://www.w3.org/2000/svg';

export const STUDIO_PALETTES = {
  teal: {
    name: '4writing Teal',
    colors: ['#16665b', '#2b59c3', '#d97706', '#0f766e', '#7c3aed', '#be123c', '#0284c7', '#4d7c0f'],
    heat: ['#f1f7f5', '#cce6df', '#86c5b7', '#3b9a8a', '#16665b'],
  },
  okabe: {
    name: 'Nature / Okabe-Ito (farbenblind-sicher)',
    colors: ['#0072B2', '#D55E00', '#009E73', '#CC79A7', '#E69F00', '#56B4E9', '#F0E442', '#333333'],
    heat: ['#f3f6fa', '#c6dbef', '#6baed6', '#2171b5', '#084594'],
  },
  science: {
    name: 'Science Navy & Coral',
    colors: ['#1d3557', '#e63946', '#457b9d', '#2a9d8f', '#e9c46a', '#f4a261', '#264653', '#6d597a'],
    heat: ['#f4f6f9', '#cbd5e1', '#64748b', '#334155', '#1d3557'],
  },
  viridis: {
    name: 'Viridis',
    colors: ['#440154', '#3b528b', '#21918c', '#5ec962', '#fde725', '#482878', '#2c728e', '#addc30'],
    heat: ['#f7fcf0', '#a8ddb5', '#4eb3d3', '#2b8cbe', '#440154'],
  },
  mono: {
    name: 'Monochrom / Druck (Graustufen)',
    colors: ['#1f2937', '#4b5563', '#6b7280', '#9ca3af', '#374151', '#111827', '#d1d5db', '#52525b'],
    heat: ['#f8fafc', '#e2e8f0', '#94a3b8', '#475569', '#0f172a'],
  },
};

export const CHART_DEFS = [
  { id: 'trend', label: 'Publikations- & Zitationstrend', short: 'Trend', defaultX: 'Jahr', defaultY: 'Publikationen' },
  { id: 'keywords', label: 'Keyword-Co-Occurrence-Netzwerk (VOSviewer)', short: 'Keywords', defaultX: '', defaultY: '' },
  { id: 'citations', label: 'Zitations- & Ähnlichkeits-Netzwerk', short: 'Zitationen', defaultX: '', defaultY: '' },
  { id: 'callon', label: 'Callon-Themenmatrix (Strategic Diagram)', short: 'Callon', defaultX: 'Zentralität (Relevanz)', defaultY: 'Dichte (Entwicklungsgrad)' },
  { id: 'sankey', label: 'Three-Field-Plot (Autoren → Themen → Journals)', short: 'Three-Field', defaultX: '', defaultY: '' },
  { id: 'coauthor', label: 'Ko-Autoren- & Institutions-Netzwerk', short: 'Ko-Autoren', defaultX: '', defaultY: '' },
  { id: 'worldmap', label: 'Weltkarte & Länder-Verteilung', short: 'Weltkarte', defaultX: '', defaultY: '' },
  { id: 'trendtopics', label: 'Trend-Themen im Zeitverlauf', short: 'Trend-Themen', defaultX: 'Publikationsjahr', defaultY: 'Thema' },
  { id: 'topvenues', label: 'Top Journals & Verlage', short: 'Top Journals', defaultX: 'Anzahl Publikationen', defaultY: 'Journal' },
  { id: 'prisma', label: 'PRISMA-2020 Flussdiagramm', short: 'PRISMA', defaultX: '', defaultY: '' },
  { id: 'gapmap', label: 'Evidence-Gap-Map (Forschungslücken-Heatmap)', short: 'Gap-Map', defaultX: 'Methodik / Ansatz', defaultY: 'Themencluster' },
  { id: 'taxonomy', label: 'Thematische Taxonomie (Review-Ordnung)', short: 'Taxonomie', defaultX: '', defaultY: '' },
];

export const LAYOUT_DEFS = [
  { id: '1', label: '1er (Einzelgrafik)', slots: 1, w: 960, h: 560, rects: [{ x: 16, y: 54, w: 928, h: 486 }] },
  { id: '1x2', label: '1×2 (nebeneinander)', slots: 2, w: 1200, h: 560, rects: [{ x: 16, y: 54, w: 576, h: 486 }, { x: 608, y: 54, w: 576, h: 486 }] },
  { id: '2x1', label: '2×1 (übereinander)', slots: 2, w: 960, h: 860, rects: [{ x: 16, y: 54, w: 928, h: 388 }, { x: 16, y: 458, w: 928, h: 388 }] },
  { id: '1+2', label: '1+2 (1 groß + 2 klein)', slots: 3, w: 1200, h: 780, rects: [{ x: 16, y: 54, w: 1168, h: 348 }, { x: 16, y: 418, w: 576, h: 346 }, { x: 608, y: 418, w: 576, h: 346 }] },
  { id: '2x2', label: '2×2 (4er-Panel)', slots: 4, w: 1240, h: 860, rects: [{ x: 16, y: 54, w: 596, h: 388 }, { x: 628, y: 54, w: 596, h: 388 }, { x: 16, y: 458, w: 596, h: 388 }, { x: 628, y: 458, w: 596, h: 388 }] },
];

const STOP_KW = new Set(['the', 'and', 'for', 'with', 'from', 'using', 'based', 'study', 'analysis', 'system', 'systems', 'model', 'models', 'review', 'approach', 'method', 'paper', 'data', 'results', 'eine', 'einer', 'und', 'über', 'durch']);

function svgEl(tag, attrs = {}, text = '') {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v != null && v !== '') node.setAttribute(k, String(v));
  }
  if (text !== '') node.textContent = String(text);
  return node;
}

function trunc(s, max = 24) {
  const str = String(s || '').trim();
  return str.length > max ? str.slice(0, max - 1) + '…' : str;
}

function extractKeywordsFromItem(it) {
  const raw = [...(it.keywords || []), ...(it.topics || [])].map((k) => String(k || '').trim()).filter(Boolean);
  if (raw.length) return [...new Set(raw.map((k) => k.slice(0, 42)))].slice(0, 10);
  // Fallback: salient title words
  const words = String(it.title || '')
    .toLowerCase()
    .replace(/[^a-z0-9äöüß-]+/gi, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 4 && !STOP_KW.has(w) && !/^\d+$/.test(w));
  return [...new Set(words.map((w) => w[0].toUpperCase() + w.slice(1)))].slice(0, 6);
}

function extractAuthorsFromItem(it) {
  if (Array.isArray(it.authorList) && it.authorList.length) {
    return it.authorList.map((a) => a.name).filter(Boolean).slice(0, 8);
  }
  return String(it.authors || '')
    .split(/\s*;\s*|\s+and\s+|\s*,\s*(?=[A-ZÄÖÜ])/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 3)
    .slice(0, 8);
}

// ISO-2 to ISO-3 / numeric fallback helper for world map
const ISO2_TO_NAME = {
  DE: 'Germany', AT: 'Austria', CH: 'Switzerland', US: 'United States of America', GB: 'United Kingdom', UK: 'United Kingdom',
  CN: 'China', FR: 'France', IT: 'Italy', ES: 'Spain', NL: 'Netherlands', SE: 'Sweden', NO: 'Norway', DK: 'Denmark',
  FI: 'Finland', JP: 'Japan', KR: 'South Korea', AU: 'Australia', CA: 'Canada', IN: 'India', BR: 'Brazil', PL: 'Poland',
  BE: 'Belgium', PT: 'Portugal', CZ: 'Czechia', TR: 'Turkey', SG: 'Singapore', IL: 'Israel', RU: 'Russia', IR: 'Iran',
  ZA: 'South Africa', MX: 'Mexico', GR: 'Greece', IE: 'Ireland', NZ: 'New Zealand', TW: 'Taiwan', SA: 'Saudi Arabia',
};

let worldFeaturesCache = null;
async function loadWorldFeatures() {
  if (worldFeaturesCache) return worldFeaturesCache;
  try {
    const res = await fetch('/graphics/world');
    if (!res.ok) return null;
    const data = await res.json();
    worldFeaturesCache = data;
    return data;
  } catch {
    return null;
  }
}

// Simple deterministic force/spring layout for networks
function layoutForceNodes(nodes, edges, cx, cy, rx, ry) {
  const n = nodes.length;
  if (!n) return;
  // Seed on cluster rings for clean separation
  const clusterGroups = new Map();
  nodes.forEach((nd, i) => {
    const c = nd.cluster || 0;
    if (!clusterGroups.has(c)) clusterGroups.set(c, []);
    clusterGroups.get(c).push(i);
  });
  const clusters = [...clusterGroups.keys()];
  clusters.forEach((c, cIdx) => {
    const angleC = (2 * Math.PI * cIdx) / Math.max(1, clusters.length);
    const ccx = cx + (clusters.length > 1 ? Math.cos(angleC) * rx * 0.42 : 0);
    const ccy = cy + (clusters.length > 1 ? Math.sin(angleC) * ry * 0.42 : 0);
    const list = clusterGroups.get(c);
    list.forEach((idx, j) => {
      const a = (2 * Math.PI * j) / Math.max(1, list.length) + cIdx * 0.7;
      const rad = 0.25 + 0.35 * ((j % 3) / 2);
      nodes[idx].x = ccx + Math.cos(a) * rx * rad;
      nodes[idx].y = ccy + Math.sin(a) * ry * rad;
    });
  });

  // 40 deterministic relaxation steps
  const idxById = new Map(nodes.map((nd, i) => [nd.id, i]));
  for (let step = 0; step < 40; step++) {
    const fx = new Float64Array(n);
    const fy = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        const dx = nodes[i].x - nodes[j].x;
        const dy = nodes[i].y - nodes[j].y;
        const distSq = dx * dx + dy * dy + 25;
        const dist = Math.sqrt(distSq);
        const minSep = (nodes[i].r + nodes[j].r + 16);
        const rep = (minSep * minSep * 1.4) / distSq;
        const ux = dx / dist;
        const uy = dy / dist;
        fx[i] += ux * rep;
        fy[i] += uy * rep;
        fx[j] -= ux * rep;
        fy[j] -= uy * rep;
      }
    }
    for (const e of edges) {
      const a = idxById.get(e.source);
      const b = idxById.get(e.target);
      if (a == null || b == null) continue;
      const dx = nodes[b].x - nodes[a].x;
      const dy = nodes[b].y - nodes[a].y;
      const dist = Math.sqrt(dx * dx + dy * dy) || 1;
      const pull = (dist - 58) * 0.018 * Math.min(3, Math.sqrt(e.weight || 1));
      fx[a] += (dx / dist) * pull;
      fy[a] += (dy / dist) * pull;
      fx[b] -= (dx / dist) * pull;
      fy[b] -= (dy / dist) * pull;
    }
    for (let i = 0; i < n; i++) {
      fx[i] += (cx - nodes[i].x) * 0.015;
      fy[i] += (cy - nodes[i].y) * 0.015;
      nodes[i].x = Math.max(cx - rx + 26, Math.min(cx + rx - 26, nodes[i].x + Math.max(-14, Math.min(14, fx[i]))));
      nodes[i].y = Math.max(cy - ry + 20, Math.min(cy + ry - 20, nodes[i].y + Math.max(-14, Math.min(14, fy[i]))));
    }
  }
}

// Greedy modularity-like community detection
function assignCommunities(nodes, edges) {
  const adj = new Map(nodes.map((n) => [n.id, []]));
  for (const e of edges) {
    adj.get(e.source)?.push({ id: e.target, w: e.weight || 1 });
    adj.get(e.target)?.push({ id: e.source, w: e.weight || 1 });
  }
  const comm = new Map(nodes.map((n, i) => [n.id, i % 5]));
  for (let iter = 0; iter < 6; iter++) {
    for (const nd of nodes) {
      const counts = new Map();
      for (const nb of adj.get(nd.id) || []) {
        const c = comm.get(nb.id);
        counts.set(c, (counts.get(c) || 0) + nb.w);
      }
      let bestC = comm.get(nd.id);
      let bestW = -1;
      for (const [c, w] of counts.entries()) {
        if (w > bestW) { bestW = w; bestC = c; }
      }
      comm.set(nd.id, bestC);
    }
  }
  const uniq = [...new Set(comm.values())];
  const remap = new Map(uniq.map((c, idx) => [c, idx]));
  for (const nd of nodes) nd.cluster = remap.get(comm.get(nd.id)) || 0;
}

function interpolateHeat(t, heatPalette) {
  const clamped = Math.max(0, Math.min(1, t));
  const idx = Math.min(heatPalette.length - 1, Math.floor(clamped * heatPalette.length));
  return heatPalette[idx];
}

// ---------------- Individual Chart Renderers (into an SVG <g> panel box) ----------------

function renderChartIntoGroup(g, { rect, panel, items, global, reviewData, prismaCounts, worldData }) {
  const { x, y, w, h } = rect;
  const pal = STUDIO_PALETTES[global.palette] || STUDIO_PALETTES.teal;
  const primaryColor = panel.accentColor || pal.colors[0];
  const fontSize = Number(global.fontSize || 11);
  const showGrid = global.showGrid !== false;
  const legendPos = global.legendPos || 'bottom';
  const topN = Math.max(5, Math.min(35, Number(global.topN || 14)));

  // Crisp panel frame
  g.append(svgEl('rect', { x, y, width: w, height: h, rx: 6, fill: '#ffffff', stroke: '#d5dedb', 'stroke-width': 1 }));

  // Panel label (a)-(d) + title
  const def = CHART_DEFS.find((c) => c.id === panel.chartType) || CHART_DEFS[0];
  const titleText = (panel.panelLabel ? `${panel.panelLabel} ` : '') + (panel.title || def.label);
  g.append(svgEl('text', {
    x: x + 14,
    y: y + 22,
    fill: '#1f2d2e',
    'font-size': fontSize + 2,
    'font-weight': 700,
    'font-family': 'Inter, system-ui, sans-serif',
  }, trunc(titleText, Math.floor((w - 28) / (fontSize * 0.56)))));

  const inner = {
    x: x + 12,
    y: y + 34,
    w: w - 24,
    h: h - 46 - (legendPos === 'bottom' ? 22 : 0),
  };

  const validItems = Array.isArray(items) ? items : [];
  if (!validItems.length && panel.chartType !== 'prisma') {
    g.append(svgEl('text', {
      x: x + w / 2,
      y: y + h / 2,
      'text-anchor': 'middle',
      fill: '#5b6f6c',
      'font-size': fontSize + 1,
      'font-family': 'Inter, system-ui, sans-serif',
    }, 'Noch keine Literaturdaten geladen — zuerst suchen oder Bibliothek wählen.'));
    return;
  }

  const drawLegend = (entries) => {
    if (legendPos === 'none' || !entries.length) return;
    const ly = legendPos === 'top' ? y + 36 : y + h - 12;
    let lx = x + 14;
    for (const ent of entries.slice(0, 6)) {
      if (lx > x + w - 90) break;
      g.append(svgEl('rect', { x: lx, y: ly - 8, width: 9, height: 9, rx: 2, fill: ent.color }));
      const lbl = trunc(ent.label, 18);
      g.append(svgEl('text', {
        x: lx + 13,
        y: ly,
        fill: '#475569',
        'font-size': Math.max(9, fontSize - 1.5),
        'font-family': 'Inter, system-ui, sans-serif',
      }, lbl));
      lx += 22 + lbl.length * (fontSize * 0.52);
    }
  };

  // ---- 1. Publication & Citation Trend ----
  if (panel.chartType === 'trend') {
    const byYear = new Map();
    for (const it of validItems) {
      const yr = Number(it.year);
      if (!yr || yr < 1900 || yr > 2100) continue;
      const cur = byYear.get(yr) || { year: yr, count: 0, cites: 0 };
      cur.count += 1;
      cur.cites += Number(it.cited_by_count || 0);
      byYear.set(yr, cur);
    }
    const series = [...byYear.values()].sort((a, b) => a.year - b.year).slice(-22);
    if (!series.length) return;
    const padL = 44, padR = 46, padT = 16, padB = 34;
    const pw = inner.w - padL - padR;
    const ph = inner.h - padT - padB;
    const px = inner.x + padL;
    const py = inner.y + padT;
    const maxCnt = Math.max(1, ...series.map((s) => s.count));
    const maxCites = Math.max(1, ...series.map((s) => s.cites));

    if (showGrid) {
      for (let i = 0; i <= 4; i++) {
        const gy = py + (ph * i) / 4;
        g.append(svgEl('line', { x1: px, y1: gy, x2: px + pw, y2: gy, stroke: '#e8eeec', 'stroke-width': 1 }));
        const val = Math.round(maxCnt * (1 - i / 4));
        g.append(svgEl('text', { x: px - 6, y: gy + 3, 'text-anchor': 'end', fill: '#5b6f6c', 'font-size': fontSize - 1.5, 'font-family': 'Inter, system-ui, sans-serif' }, String(val)));
        const cVal = Math.round(maxCites * (1 - i / 4));
        g.append(svgEl('text', { x: px + pw + 6, y: gy + 3, 'text-anchor': 'start', fill: pal.colors[1], 'font-size': fontSize - 1.5, 'font-family': 'Inter, system-ui, sans-serif' }, cVal >= 1000 ? `${(cVal / 1000).toFixed(1)}k` : String(cVal)));
      }
    }

    const barStep = pw / series.length;
    const barW = Math.max(4, Math.min(28, barStep * 0.62));
    const linePts = [];
    series.forEach((s, i) => {
      const bx = px + i * barStep + (barStep - barW) / 2;
      const bh = (s.count / maxCnt) * ph;
      const by = py + ph - bh;
      const rectEl = svgEl('rect', { x: bx, y: by, width: barW, height: Math.max(1, bh), rx: 2, fill: primaryColor, opacity: 0.86 });
      rectEl.append(svgEl('title', {}, `${s.year}: ${s.count} Publikationen · ${s.cites} Zitationen`));
      g.append(rectEl);
      const cxPt = px + i * barStep + barStep / 2;
      const cyPt = py + ph - (s.cites / maxCites) * ph;
      linePts.push([cxPt, cyPt, s]);
      if (series.length <= 12 || i % Math.ceil(series.length / 10) === 0 || i === series.length - 1) {
        g.append(svgEl('text', { x: cxPt, y: py + ph + 14, 'text-anchor': 'middle', fill: '#475569', 'font-size': fontSize - 1.5, 'font-family': 'Inter, system-ui, sans-serif' }, String(s.year)));
      }
    });

    if (linePts.length > 1) {
      const d = linePts.map((p, i) => `${i === 0 ? 'M' : 'L'}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(' ');
      g.append(svgEl('path', { d, fill: 'none', stroke: pal.colors[1], 'stroke-width': 2.2 }));
    }
    for (const [cxPt, cyPt, s] of linePts) {
      const dot = svgEl('circle', { cx: cxPt, cy: cyPt, r: 3.2, fill: '#ffffff', stroke: pal.colors[1], 'stroke-width': 2 });
      dot.append(svgEl('title', {}, `${s.year}: ${s.cites} Zitationen`));
      g.append(dot);
    }

    // Axis labels
    g.append(svgEl('text', { x: px + pw / 2, y: py + ph + 28, 'text-anchor': 'middle', fill: '#334155', 'font-size': fontSize - 1, 'font-weight': 600, 'font-family': 'Inter, system-ui, sans-serif' }, panel.xLabel || def.defaultX));
    g.append(svgEl('text', {
      x: px - 32, y: py + ph / 2, 'text-anchor': 'middle', fill: '#334155', 'font-size': fontSize - 1, 'font-weight': 600,
      'font-family': 'Inter, system-ui, sans-serif', transform: `rotate(-90 ${px - 32} ${py + ph / 2})`,
    }, panel.yLabel || def.defaultY));

    drawLegend([{ color: primaryColor, label: 'Publikationen' }, { color: pal.colors[1], label: 'Zitationen' }]);
    return;
  }

  // ---- 2. Keyword Co-Occurrence Network (VOSviewer style + Year Overlay) ----
  if (panel.chartType === 'keywords') {
    const kwCount = new Map();
    const kwYr = new Map();
    const pairs = new Map();
    for (const it of validItems) {
      const kws = extractKeywordsFromItem(it);
      const yr = Number(it.year) || 0;
      for (const k of kws) {
        kwCount.set(k, (kwCount.get(k) || 0) + 1);
        if (yr) {
          const prev = kwYr.get(k) || { sum: 0, n: 0 };
          prev.sum += yr;
          prev.n += 1;
          kwYr.set(k, prev);
        }
      }
      for (let i = 0; i < kws.length; i++) {
        for (let j = i + 1; j < kws.length; j++) {
          const [a, b] = kws[i] < kws[j] ? [kws[i], kws[j]] : [kws[j], kws[i]];
          const key = `${a}|||${b}`;
          pairs.set(key, (pairs.get(key) || 0) + 1);
        }
      }
    }
    const minOcc = Math.max(1, Number(global.minOccurrence || 1));
    const topKws = [...kwCount.entries()].filter(([, c]) => c >= minOcc).sort((a, b) => b[1] - a[1]).slice(0, Math.min(26, topN + 6));
    const kept = new Set(topKws.map(([k]) => k));
    const maxCnt = Math.max(1, ...topKws.map(([, c]) => c));
    const nodes = topKws.map(([k, count]) => {
      const yInfo = kwYr.get(k);
      return {
        id: k,
        label: k,
        count,
        avgYear: yInfo && yInfo.n ? yInfo.sum / yInfo.n : 0,
        r: 7 + 14 * Math.sqrt(count / maxCnt),
        cluster: 0,
      };
    });
    const edges = [...pairs.entries()]
      .map(([key, weight]) => {
        const [source, target] = key.split('|||');
        return { source, target, weight };
      })
      .filter((e) => kept.has(e.source) && kept.has(e.target))
      .sort((a, b) => b.weight - a.weight)
      .slice(0, 80);

    assignCommunities(nodes, edges);
    layoutForceNodes(nodes, edges, inner.x + inner.w / 2, inner.y + inner.h / 2, inner.w * 0.45, inner.h * 0.44);
    const byId = new Map(nodes.map((n) => [n.id, n]));
    const years = nodes.map((n) => n.avgYear).filter((v) => v > 1900);
    const minY = years.length ? Math.min(...years) : 2018;
    const maxY = years.length ? Math.max(...years) : 2025;
    const yearOverlay = Boolean(global.yearOverlay);

    for (const e of edges) {
      const a = byId.get(e.source);
      const b = byId.get(e.target);
      if (!a || !b) continue;
      g.append(svgEl('line', {
        x1: a.x, y1: a.y, x2: b.x, y2: b.y,
        stroke: '#cbd5e1',
        'stroke-opacity': 0.65,
        'stroke-width': Math.min(4, 0.8 + e.weight * 0.45),
      }));
    }
    for (const nd of nodes) {
      const fill = yearOverlay && nd.avgYear
        ? interpolateHeat((nd.avgYear - minY) / Math.max(0.5, maxY - minY), pal.heat)
        : pal.colors[nd.cluster % pal.colors.length];
      const circ = svgEl('circle', { cx: nd.x, cy: nd.y, r: nd.r, fill, 'fill-opacity': 0.88, stroke: '#ffffff', 'stroke-width': 1.5 });
      circ.append(svgEl('title', {}, `${nd.label}: ${nd.count}×${nd.avgYear ? ` · Ø Jahr ${nd.avgYear.toFixed(1)}` : ''}`));
      g.append(circ);
      g.append(svgEl('text', {
        x: nd.x,
        y: nd.y + nd.r + fontSize,
        'text-anchor': 'middle',
        fill: '#1e293b',
        'font-size': Math.max(8.5, fontSize - 1.5),
        'font-weight': nd.count >= maxCnt * 0.5 ? 700 : 500,
        'font-family': 'Inter, system-ui, sans-serif',
      }, trunc(nd.label, 18)));
    }

    if (yearOverlay) {
      drawLegend([
        { color: pal.heat[0], label: `Älter (${Math.round(minY)})` },
        { color: pal.heat[2], label: `Mitte (${Math.round((minY + maxY) / 2)})` },
        { color: pal.heat[4], label: `Neuer (${Math.round(maxY)})` },
      ]);
    } else {
      const uniqC = [...new Set(nodes.map((n) => n.cluster))].slice(0, 5);
      drawLegend(uniqC.map((c) => ({ color: pal.colors[c % pal.colors.length], label: `Cluster ${c + 1}` })));
    }
    return;
  }

  // ---- 3. Citation & Similarity Network (ResearchRabbit Style) ----
  if (panel.chartType === 'citations') {
    const sample = [...validItems]
      .sort((a, b) => (Number(b.cited_by_count || 0) - Number(a.cited_by_count || 0)))
      .slice(0, Math.min(24, topN + 6));
    const maxC = Math.max(1, ...sample.map((p) => Number(p.cited_by_count || 0)));
    const kwSets = sample.map((p) => new Set(extractKeywordsFromItem(p).map((k) => k.toLowerCase())));
    const nodes = sample.map((p, idx) => {
      const firstAu = String(p.authors || 'Autor').split(/[,;]/)[0].trim().split(/\s+/).pop() || 'Paper';
      return {
        id: String(idx),
        label: `${firstAu} (${p.year || '?'})`,
        title: p.title,
        cites: Number(p.cited_by_count || 0),
        year: Number(p.year || 0),
        r: 7 + 13 * Math.sqrt((Number(p.cited_by_count || 0) + 1) / (maxC + 1)),
        cluster: 0,
      };
    });
    const edges = [];
    for (let i = 0; i < sample.length; i++) {
      for (let j = i + 1; j < sample.length; j++) {
        let shared = 0;
        for (const kw of kwSets[i]) if (kwSets[j].has(kw)) shared += 1;
        // Also link if referenced_works overlap
        const rA = new Set(sample[i].referenced_works || []);
        for (const r of sample[j].referenced_works || []) if (rA.has(r)) shared += 2;
        if (shared >= 1) edges.push({ source: String(i), target: String(j), weight: shared });
      }
    }
    const topEdges = edges.sort((a, b) => b.weight - a.weight).slice(0, 65);
    assignCommunities(nodes, topEdges);
    layoutForceNodes(nodes, topEdges, inner.x + inner.w / 2, inner.y + inner.h / 2, inner.w * 0.44, inner.h * 0.43);
    const byId = new Map(nodes.map((n) => [n.id, n]));

    for (const e of topEdges) {
      const a = byId.get(e.source);
      const b = byId.get(e.target);
      if (!a || !b) continue;
      g.append(svgEl('line', { x1: a.x, y1: a.y, x2: b.x, y2: b.y, stroke: '#cbd5e1', 'stroke-width': Math.min(3.5, 0.8 + e.weight * 0.5) }));
    }
    for (const nd of nodes) {
      const fill = pal.colors[nd.cluster % pal.colors.length];
      const circ = svgEl('circle', { cx: nd.x, cy: nd.y, r: nd.r, fill, 'fill-opacity': 0.88, stroke: '#ffffff', 'stroke-width': 1.5 });
      circ.append(svgEl('title', {}, `${nd.title}\n${nd.label} · ${nd.cites} Zitationen`));
      g.append(circ);
      g.append(svgEl('text', {
        x: nd.x, y: nd.y + nd.r + fontSize, 'text-anchor': 'middle', fill: '#1e293b',
        'font-size': Math.max(8.5, fontSize - 1.5), 'font-family': 'Inter, system-ui, sans-serif',
      }, trunc(nd.label, 18)));
    }
    drawLegend([{ color: pal.colors[0], label: 'Knotengröße = Zitationen' }, { color: '#94a3b8', label: 'Kanten = Themen-/Referenz-Ähnlichkeit' }]);
    return;
  }

  // ---- 4. Callon Strategic Map (Centrality vs Density) ----
  if (panel.chartType === 'callon') {
    const kwCount = new Map();
    const pairs = new Map();
    for (const it of validItems) {
      const kws = extractKeywordsFromItem(it);
      for (const k of kws) kwCount.set(k, (kwCount.get(k) || 0) + 1);
      for (let i = 0; i < kws.length; i++) {
        for (let j = i + 1; j < kws.length; j++) {
          const [a, b] = kws[i] < kws[j] ? [kws[i], kws[j]] : [kws[j], kws[i]];
          const key = `${a}|||${b}`;
          pairs.set(key, (pairs.get(key) || 0) + 1);
        }
      }
    }
    const topKws = [...kwCount.entries()].sort((a, b) => b[1] - a[1]).slice(0, Math.min(18, topN));
    const degree = new Map();
    const weightSum = new Map();
    for (const [key, wVal] of pairs.entries()) {
      const [a, b] = key.split('|||');
      degree.set(a, (degree.get(a) || 0) + 1);
      degree.set(b, (degree.get(b) || 0) + 1);
      weightSum.set(a, (weightSum.get(a) || 0) + wVal);
      weightSum.set(b, (weightSum.get(b) || 0) + wVal);
    }
    const bubbles = topKws.map(([k, cnt], idx) => ({
      label: k,
      count: cnt,
      centrality: degree.get(k) || 1,
      density: (weightSum.get(k) || 1) / Math.max(1, cnt),
      color: pal.colors[idx % pal.colors.length],
    }));
    const padL = 44, padR = 20, padT = 18, padB = 34;
    const px = inner.x + padL, py = inner.y + padT, pw = inner.w - padL - padR, ph = inner.h - padT - padB;
    const mx = px + pw / 2, my = py + ph / 2;

    // Quadrant guides & subtle labels
    g.append(svgEl('rect', { x: px, y: py, width: pw, height: ph, fill: '#fafcfb', stroke: '#d5dedb' }));
    g.append(svgEl('line', { x1: mx, y1: py, x2: mx, y2: py + ph, stroke: '#94a3b8', 'stroke-dasharray': '4 3' }));
    g.append(svgEl('line', { x1: px, y1: my, x2: px + pw, y2: my, stroke: '#94a3b8', 'stroke-dasharray': '4 3' }));
    const qLabels = [
      { x: px + 8, y: py + 14, anchor: 'start', text: 'Nischenthemen' },
      { x: px + pw - 8, y: py + 14, anchor: 'end', text: 'Motor-Themen' },
      { x: px + 8, y: py + ph - 6, anchor: 'start', text: 'Aufkommend / Rückläufig' },
      { x: px + pw - 8, y: py + ph - 6, anchor: 'end', text: 'Basisthemen' },
    ];
    for (const ql of qLabels) {
      g.append(svgEl('text', { x: ql.x, y: ql.y, 'text-anchor': ql.anchor, fill: '#64748b', 'font-size': Math.max(8.5, fontSize - 2), 'font-weight': 600, 'font-family': 'Inter, system-ui, sans-serif' }, ql.text));
    }

    const maxCent = Math.max(1, ...bubbles.map((b) => b.centrality));
    const maxDens = Math.max(1, ...bubbles.map((b) => b.density));
    const maxCnt = Math.max(1, ...bubbles.map((b) => b.count));

    for (const b of bubbles) {
      const bx = px + 22 + (b.centrality / maxCent) * (pw - 44);
      const by = py + ph - 22 - (b.density / maxDens) * (ph - 44);
      const r = 8 + 14 * Math.sqrt(b.count / maxCnt);
      const c = svgEl('circle', { cx: bx, cy: by, r, fill: b.color, 'fill-opacity': 0.72, stroke: '#ffffff', 'stroke-width': 1.4 });
      c.append(svgEl('title', {}, `${b.label}: ${b.count} Paper · Zentralität ${b.centrality} · Dichte ${b.density.toFixed(2)}`));
      g.append(c);
      g.append(svgEl('text', { x: bx, y: by + 3, 'text-anchor': 'middle', fill: '#0f172a', 'font-size': Math.max(8.5, fontSize - 2), 'font-weight': 600, 'font-family': 'Inter, system-ui, sans-serif' }, trunc(b.label, 14)));
    }

    g.append(svgEl('text', { x: px + pw / 2, y: py + ph + 24, 'text-anchor': 'middle', fill: '#334155', 'font-size': fontSize - 1, 'font-weight': 600, 'font-family': 'Inter, system-ui, sans-serif' }, panel.xLabel || def.defaultX));
    g.append(svgEl('text', { x: px - 28, y: py + ph / 2, 'text-anchor': 'middle', fill: '#334155', 'font-size': fontSize - 1, 'font-weight': 600, 'font-family': 'Inter, system-ui, sans-serif', transform: `rotate(-90 ${px - 28} ${py + ph / 2})` }, panel.yLabel || def.defaultY));
    return;
  }

  // ---- 5. Three-Field-Plot (Sankey: Authors/Countries -> Keywords -> Journals) ----
  if (panel.chartType === 'sankey') {
    const leftCounts = new Map();
    const midCounts = new Map();
    const rightCounts = new Map();
    const lmFlows = new Map();
    const mrFlows = new Map();

    for (const it of validItems) {
      const leftVals = (it.countries?.length ? it.countries : extractAuthorsFromItem(it).slice(0, 2)).slice(0, 2);
      const midVals = extractKeywordsFromItem(it).slice(0, 3);
      const rightVal = String(it.journal || it.publisher || 'Sonstige').trim();
      for (const lv of leftVals) leftCounts.set(lv, (leftCounts.get(lv) || 0) + 1);
      for (const mv of midVals) midCounts.set(mv, (midCounts.get(mv) || 0) + 1);
      if (rightVal) rightCounts.set(rightVal, (rightCounts.get(rightVal) || 0) + 1);
      for (const lv of leftVals) {
        for (const mv of midVals) {
          const k = `${lv}|||${mv}`;
          lmFlows.set(k, (lmFlows.get(k) || 0) + 1);
        }
      }
      for (const mv of midVals) {
        if (!rightVal) continue;
        const k = `${mv}|||${rightVal}`;
        mrFlows.set(k, (mrFlows.get(k) || 0) + 1);
      }
    }

    const colLimit = Math.min(8, Math.max(5, Math.floor(topN / 2)));
    const cols = [
      { title: validItems.some((i) => i.countries?.length) ? 'Länder' : 'Autoren', items: [...leftCounts.entries()].sort((a, b) => b[1] - a[1]).slice(0, colLimit), x: inner.x + 14 },
      { title: 'Keywords / Themen', items: [...midCounts.entries()].sort((a, b) => b[1] - a[1]).slice(0, colLimit), x: inner.x + inner.w / 2 - 7 },
      { title: 'Journals', items: [...rightCounts.entries()].sort((a, b) => b[1] - a[1]).slice(0, colLimit), x: inner.x + inner.w - 28 },
    ];
    const barW = 14;
    const topY = inner.y + 22;
    const availH = inner.h - 32;
    const nodePos = [new Map(), new Map(), new Map()];

    cols.forEach((col, cIdx) => {
      g.append(svgEl('text', {
        x: cIdx === 2 ? col.x + barW : cIdx === 1 ? col.x + barW / 2 : col.x,
        y: inner.y + 12,
        'text-anchor': cIdx === 2 ? 'end' : cIdx === 1 ? 'middle' : 'start',
        fill: '#475569', 'font-size': fontSize - 1, 'font-weight': 700, 'font-family': 'Inter, system-ui, sans-serif',
      }, col.title));
      const sum = Math.max(1, col.items.reduce((a, [, c]) => a + c, 0));
      const gap = 6;
      const usableH = Math.max(40, availH - gap * Math.max(0, col.items.length - 1));
      let curY = topY;
      col.items.forEach(([label, count], idx) => {
        const bh = Math.max(10, (count / sum) * usableH);
        const color = pal.colors[(idx + cIdx * 2) % pal.colors.length];
        nodePos[cIdx].set(label, { x: col.x, y: curY, h: bh, midY: curY + bh / 2, color });
        g.append(svgEl('rect', { x: col.x, y: curY, width: barW, height: bh, rx: 2, fill: color }));
        const tx = cIdx === 0 ? col.x + barW + 5 : cIdx === 2 ? col.x - 5 : col.x + barW + 5;
        g.append(svgEl('text', {
          x: tx, y: curY + bh / 2 + 3,
          'text-anchor': cIdx === 2 ? 'end' : 'start',
          fill: '#1e293b', 'font-size': Math.max(8.5, fontSize - 2), 'font-family': 'Inter, system-ui, sans-serif',
        }, trunc(`${label} (${count})`, 20)));
        curY += bh + gap;
      });
    });

    const drawRibbons = (flows, srcMap, dstMap) => {
      const topFlows = [...flows.entries()].sort((a, b) => b[1] - a[1]).slice(0, 35);
      const maxW = Math.max(1, ...topFlows.map(([, v]) => v));
      for (const [k, val] of topFlows) {
        const [a, b] = k.split('|||');
        const s = srcMap.get(a);
        const d = dstMap.get(b);
        if (!s || !d) continue;
        const x1 = s.x + barW, y1 = s.midY, x2 = d.x, y2 = d.midY;
        const cxMid = (x1 + x2) / 2;
        const path = svgEl('path', {
          d: `M${x1},${y1} C${cxMid},${y1} ${cxMid},${y2} ${x2},${y2}`,
          fill: 'none',
          stroke: s.color,
          'stroke-opacity': 0.28,
          'stroke-width': Math.max(1.2, (val / maxW) * 10),
        });
        path.append(svgEl('title', {}, `${a} → ${b}: ${val}×`));
        g.append(path);
      }
    };
    drawRibbons(lmFlows, nodePos[0], nodePos[1]);
    drawRibbons(mrFlows, nodePos[1], nodePos[2]);
    return;
  }

  // ---- 6. Co-Author / Institution Collaboration Network ----
  if (panel.chartType === 'coauthor') {
    const useInst = Boolean(global.useInstitutions) && validItems.some((i) => i.institutions?.length);
    const counts = new Map();
    const pairs = new Map();
    for (const it of validItems) {
      const ents = useInst ? (it.institutions || []).slice(0, 6) : extractAuthorsFromItem(it);
      for (const e of ents) counts.set(e, (counts.get(e) || 0) + 1);
      for (let i = 0; i < ents.length; i++) {
        for (let j = i + 1; j < ents.length; j++) {
          const [a, b] = ents[i] < ents[j] ? [ents[i], ents[j]] : [ents[j], ents[i]];
          const key = `${a}|||${b}`;
          pairs.set(key, (pairs.get(key) || 0) + 1);
        }
      }
    }
    const topEnts = [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, Math.min(24, topN + 6));
    const kept = new Set(topEnts.map(([k]) => k));
    const maxCnt = Math.max(1, ...topEnts.map(([, c]) => c));
    const nodes = topEnts.map(([name, count]) => ({ id: name, label: name, count, r: 7 + 12 * Math.sqrt(count / maxCnt), cluster: 0 }));
    const edges = [...pairs.entries()]
      .map(([k, weight]) => { const [source, target] = k.split('|||'); return { source, target, weight }; })
      .filter((e) => kept.has(e.source) && kept.has(e.target))
      .slice(0, 75);
    assignCommunities(nodes, edges);
    layoutForceNodes(nodes, edges, inner.x + inner.w / 2, inner.y + inner.h / 2, inner.w * 0.44, inner.h * 0.43);
    const byId = new Map(nodes.map((n) => [n.id, n]));
    for (const e of edges) {
      const a = byId.get(e.source), b = byId.get(e.target);
      if (a && b) g.append(svgEl('line', { x1: a.x, y1: a.y, x2: b.x, y2: b.y, stroke: '#94a3b8', 'stroke-opacity': 0.55, 'stroke-width': Math.min(4, 1 + e.weight * 0.6) }));
    }
    for (const nd of nodes) {
      const c = svgEl('circle', { cx: nd.x, cy: nd.y, r: nd.r, fill: pal.colors[nd.cluster % pal.colors.length], 'fill-opacity': 0.88, stroke: '#ffffff', 'stroke-width': 1.4 });
      c.append(svgEl('title', {}, `${nd.label}: ${nd.count} Publikationen`));
      g.append(c);
      g.append(svgEl('text', { x: nd.x, y: nd.y + nd.r + fontSize, 'text-anchor': 'middle', fill: '#1e293b', 'font-size': Math.max(8.5, fontSize - 1.5), 'font-family': 'Inter, system-ui, sans-serif' }, trunc(nd.label, 18)));
    }
    drawLegend([{ color: primaryColor, label: useInst ? 'Institutionen (Größe = Paper)' : 'Ko-Autoren (Größe = Paper)' }]);
    return;
  }

  // ---- 7. World Map / Country Distribution ----
  if (panel.chartType === 'worldmap') {
    const countryCounts = new Map();
    for (const it of validItems) {
      const cs = (it.countries || []).length
        ? it.countries
        : (it.authorList || []).map((a) => a.country).filter(Boolean);
      for (const code of cs) {
        const up = String(code || '').toUpperCase().trim();
        if (!up) continue;
        const name = ISO2_TO_NAME[up] || up;
        countryCounts.set(name, (countryCounts.get(name) || 0) + 1);
      }
    }
    const maxCnt = Math.max(1, ...countryCounts.values(), 1);
    const features = worldData?.features || [];
    if (features.length) {
      // Equirectangular projection inside inner box
      const projX = (lon) => inner.x + ((lon + 180) / 360) * inner.w;
      const projY = (lat) => inner.y + ((90 - lat) / 150) * inner.h;
      const ringToD = (ring) => ring.map(([lon, lat], i) => `${i === 0 ? 'M' : 'L'}${projX(lon).toFixed(1)},${projY(Math.max(-60, lat)).toFixed(1)}`).join(' ') + 'Z';
      for (const feat of features) {
        const name = String(feat.properties?.name || feat.name || '');
        const cnt = countryCounts.get(name) || 0;
        const fill = cnt > 0 ? interpolateHeat(0.2 + 0.8 * (cnt / maxCnt), pal.heat) : '#eef2f1';
        const geom = feat.geometry;
        if (!geom) continue;
        const polys = geom.type === 'Polygon' ? [geom.coordinates] : geom.type === 'MultiPolygon' ? geom.coordinates : [];
        let d = '';
        for (const poly of polys) {
          for (const ring of poly) {
            if (ring.length >= 3) d += ringToD(ring) + ' ';
          }
        }
        if (d) {
          const p = svgEl('path', { d, fill, stroke: '#ffffff', 'stroke-width': 0.55 });
          p.append(svgEl('title', {}, `${name}: ${cnt} Publikationen`));
          g.append(p);
        }
      }
      if (!countryCounts.size) {
        g.append(svgEl('text', { x: inner.x + inner.w / 2, y: inner.y + inner.h - 8, 'text-anchor': 'middle', fill: '#5b6f6c', 'font-size': fontSize - 1, 'font-family': 'Inter, system-ui, sans-serif' }, 'Tipp: OpenAlex-Batch oder „.bib anreichern“ liefert Länder-Metadaten für die Einfärbung.'));
      }
      drawLegend([
        { color: '#eef2f1', label: '0 Paper' },
        { color: pal.heat[2], label: `Mittel` },
        { color: pal.heat[4], label: `Max (${maxCnt})` },
      ]);
      return;
    }
    // Fallback bar chart of countries if world geometry isn't loaded yet
    const ranked = [...countryCounts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10);
    if (!ranked.length) {
      g.append(svgEl('text', { x: inner.x + inner.w / 2, y: inner.y + inner.h / 2, 'text-anchor': 'middle', fill: '#5b6f6c', 'font-size': fontSize, 'font-family': 'Inter, system-ui, sans-serif' }, 'Keine Länderdaten im Korpus — OpenAlex-Suche oder Anreicherung nutzen.'));
      return;
    }
    const rowH = Math.min(26, inner.h / ranked.length);
    ranked.forEach(([name, cnt], idx) => {
      const ry = inner.y + idx * rowH + 6;
      const bw = ((inner.w - 150) * cnt) / maxCnt;
      g.append(svgEl('text', { x: inner.x + 106, y: ry + 13, 'text-anchor': 'end', fill: '#1e293b', 'font-size': fontSize - 1, 'font-family': 'Inter, system-ui, sans-serif' }, trunc(name, 16)));
      g.append(svgEl('rect', { x: inner.x + 112, y: ry + 2, width: Math.max(4, bw), height: Math.max(8, rowH - 8), rx: 3, fill: primaryColor }));
      g.append(svgEl('text', { x: inner.x + 118 + bw, y: ry + 13, fill: '#475569', 'font-size': fontSize - 1, 'font-family': 'Inter, system-ui, sans-serif' }, String(cnt)));
    });
    return;
  }

  // ---- 8. Trend Topics over Time (Q1 - Median - Q3 spans) ----
  if (panel.chartType === 'trendtopics') {
    const kwYears = new Map();
    for (const it of validItems) {
      const yr = Number(it.year);
      if (!yr || yr < 1900) continue;
      for (const kw of extractKeywordsFromItem(it)) {
        if (!kwYears.has(kw)) kwYears.set(kw, []);
        kwYears.get(kw).push(yr);
      }
    }
    const rows = [...kwYears.entries()]
      .filter(([, arr]) => arr.length >= 1)
      .map(([kw, arr]) => {
        arr.sort((a, b) => a - b);
        const q1 = arr[Math.floor(arr.length * 0.25)];
        const med = arr[Math.floor(arr.length * 0.5)];
        const q3 = arr[Math.floor(arr.length * 0.75)];
        return { kw, count: arr.length, q1, med, q3 };
      })
      .sort((a, b) => b.count - a.count)
      .slice(0, Math.min(12, topN))
      .sort((a, b) => a.med - b.med);
    if (!rows.length) return;
    const minY = Math.min(...rows.map((r) => r.q1)) - 1;
    const maxY = Math.max(...rows.map((r) => r.q3)) + 1;
    const padL = 128, padR = 24, padT = 12, padB = 30;
    const px = inner.x + padL, py = inner.y + padT, pw = inner.w - padL - padR, ph = inner.h - padT - padB;
    const toX = (yr) => px + ((yr - minY) / Math.max(1, maxY - minY)) * pw;
    const maxCnt = Math.max(1, ...rows.map((r) => r.count));

    if (showGrid) {
      const steps = 5;
      for (let i = 0; i <= steps; i++) {
        const yr = Math.round(minY + ((maxY - minY) * i) / steps);
        const gx = toX(yr);
        g.append(svgEl('line', { x1: gx, y1: py, x2: gx, y2: py + ph, stroke: '#e8eeec' }));
        g.append(svgEl('text', { x: gx, y: py + ph + 14, 'text-anchor': 'middle', fill: '#5b6f6c', 'font-size': fontSize - 1.5, 'font-family': 'Inter, system-ui, sans-serif' }, String(yr)));
      }
    }

    const rowH = ph / rows.length;
    rows.forEach((r, idx) => {
      const cy = py + idx * rowH + rowH / 2;
      g.append(svgEl('text', { x: px - 8, y: cy + 3, 'text-anchor': 'end', fill: '#1e293b', 'font-size': Math.max(8.5, fontSize - 1.5), 'font-family': 'Inter, system-ui, sans-serif' }, trunc(r.kw, 20)));
      g.append(svgEl('line', { x1: toX(r.q1), y1: cy, x2: toX(r.q3), y2: cy, stroke: '#94a3b8', 'stroke-width': 2 }));
      const rad = 4 + 8 * Math.sqrt(r.count / maxCnt);
      const dot = svgEl('circle', { cx: toX(r.med), cy, r: rad, fill: pal.colors[idx % pal.colors.length], 'fill-opacity': 0.88, stroke: '#ffffff', 'stroke-width': 1.2 });
      dot.append(svgEl('title', {}, `${r.kw}: ${r.count}× · Median ${r.med} (Q1–Q3: ${r.q1}–${r.q3})`));
      g.append(dot);
    });
    g.append(svgEl('text', { x: px + pw / 2, y: py + ph + 28, 'text-anchor': 'middle', fill: '#334155', 'font-size': fontSize - 1, 'font-weight': 600, 'font-family': 'Inter, system-ui, sans-serif' }, panel.xLabel || def.defaultX));
    return;
  }

  // ---- 9. Top Journals & Publishers ----
  if (panel.chartType === 'topvenues') {
    const counts = new Map();
    for (const it of validItems) {
      const name = String(it.journal || it.publisher || '').trim();
      if (!name) continue;
      const prev = counts.get(name) || { count: 0, cites: 0 };
      prev.count += 1;
      prev.cites += Number(it.cited_by_count || 0);
      counts.set(name, prev);
    }
    const rows = [...counts.entries()].sort((a, b) => b[1].count - a[1].count).slice(0, Math.min(12, topN));
    if (!rows.length) return;
    const padL = 152, padR = 46, padT = 10, padB = 28;
    const px = inner.x + padL, py = inner.y + padT, pw = inner.w - padL - padR, ph = inner.h - padT - padB;
    const maxCnt = Math.max(1, ...rows.map(([, v]) => v.count));
    const rowH = ph / rows.length;
    rows.forEach(([name, info], idx) => {
      const ry = py + idx * rowH;
      const bh = Math.max(8, Math.min(20, rowH * 0.65));
      const bw = Math.max(3, (info.count / maxCnt) * pw);
      g.append(svgEl('text', { x: px - 8, y: ry + rowH / 2 + 3, 'text-anchor': 'end', fill: '#1e293b', 'font-size': Math.max(8.5, fontSize - 1.5), 'font-family': 'Inter, system-ui, sans-serif' }, trunc(name, 24)));
      const bar = svgEl('rect', { x: px, y: ry + (rowH - bh) / 2, width: bw, height: bh, rx: 3, fill: pal.colors[idx % 2 === 0 ? 0 : 3] });
      bar.append(svgEl('title', {}, `${name}: ${info.count} Artikel · ${info.cites} Zitationen`));
      g.append(bar);
      g.append(svgEl('text', { x: px + bw + 6, y: ry + rowH / 2 + 3, fill: '#334155', 'font-size': fontSize - 1.5, 'font-weight': 600, 'font-family': 'Inter, system-ui, sans-serif' }, `${info.count}`));
    });
    g.append(svgEl('text', { x: px + pw / 2, y: py + ph + 22, 'text-anchor': 'middle', fill: '#334155', 'font-size': fontSize - 1, 'font-weight': 600, 'font-family': 'Inter, system-ui, sans-serif' }, panel.xLabel || def.defaultX));
    return;
  }

  // ---- 10. PRISMA-2020 Flowchart ----
  if (panel.chartType === 'prisma') {
    const p = prismaCounts || {
      identified: validItems.length || 0,
      duplicatesRemoved: 0,
      screened: validItems.length || 0,
      excludedScreening: validItems.filter((i) => i.prismaStatus === 'excluded').length,
      fullTextAssessed: validItems.filter((i) => i.prismaStatus === 'included' || i.prismaStatus === 'maybe').length,
      excludedFullText: 0,
      included: validItems.filter((i) => i.prismaStatus === 'included').length,
    };
    const boxW = Math.min(250, inner.w * 0.44);
    const sideW = Math.min(210, inner.w * 0.36);
    const boxH = Math.min(54, (inner.h - 46) / 4);
    const gapY = (inner.h - 4 * boxH - 12) / 3;
    const leftX = inner.x + 20;
    const rightX = leftX + boxW + Math.min(44, inner.w - boxW - sideW - 36);

    const drawBox = (bx, by, bw, bh, title, sub, fill = '#f6f8f7', stroke = primaryColor) => {
      g.append(svgEl('rect', { x: bx, y: by, width: bw, height: bh, rx: 5, fill, stroke, 'stroke-width': 1.4 }));
      g.append(svgEl('text', { x: bx + bw / 2, y: by + bh * 0.42, 'text-anchor': 'middle', fill: '#0f172a', 'font-size': fontSize - 0.5, 'font-weight': 700, 'font-family': 'Inter, system-ui, sans-serif' }, title));
      g.append(svgEl('text', { x: bx + bw / 2, y: by + bh * 0.76, 'text-anchor': 'middle', fill: '#334155', 'font-size': fontSize - 1.5, 'font-family': 'Inter, system-ui, sans-serif' }, sub));
    };

    const y0 = inner.y + 6;
    const y1 = y0 + boxH + gapY;
    const y2 = y1 + boxH + gapY;
    const y3 = y2 + boxH + gapY;

    drawBox(leftX, y0, boxW, boxH, 'Identifikation', `Datensätze gefunden (n = ${p.identified})`);
    drawBox(rightX, y0, sideW, boxH, 'Duplikate entfernt', `n = ${p.duplicatesRemoved}`, '#fff8f6', '#b91c1c');
    drawBox(leftX, y1, boxW, boxH, 'Title/Abstract-Screening', `Geprüft (n = ${p.screened})`);
    drawBox(rightX, y1, sideW, boxH, 'Ausgeschlossen (Screening)', `n = ${p.excludedScreening}`, '#fff8f6', '#b91c1c');
    drawBox(leftX, y2, boxW, boxH, 'Volltext-Eignung', `Bewertet (n = ${p.fullTextAssessed})`);
    drawBox(rightX, y2, sideW, boxH, 'Ausgeschlossen (Volltext)', `n = ${p.excludedFullText}`, '#fff8f6', '#b91c1c');
    drawBox(leftX, y3, boxW, boxH, 'Eingeschlossen (Synthese)', `Finale Studien (n = ${p.included})`, '#e3f1ed', primaryColor);

    const arrow = (x1, y1a, x2, y2a) => {
      g.append(svgEl('line', { x1, y1: y1a, x2, y2: y2a, stroke: '#475569', 'stroke-width': 1.4 }));
      const ang = Math.atan2(y2a - y1a, x2 - x1);
      const sz = 5;
      g.append(svgEl('polygon', {
        points: `${x2},${y2a} ${x2 - sz * Math.cos(ang - 0.5)},${y2a - sz * Math.sin(ang - 0.5)} ${x2 - sz * Math.cos(ang + 0.5)},${y2a - sz * Math.sin(ang + 0.5)}`,
        fill: '#475569',
      }));
    };
    const midX = leftX + boxW / 2;
    arrow(midX, y0 + boxH, midX, y1);
    arrow(midX, y1 + boxH, midX, y2);
    arrow(midX, y2 + boxH, midX, y3);
    arrow(leftX + boxW, y0 + boxH / 2, rightX, y0 + boxH / 2);
    arrow(leftX + boxW, y1 + boxH / 2, rightX, y1 + boxH / 2);
    arrow(leftX + boxW, y2 + boxH / 2, rightX, y2 + boxH / 2);
    return;
  }

  // ---- 11. Evidence-Gap-Map (Heatmap: Themes × Methods) ----
  if (panel.chartType === 'gapmap') {
    let rows = reviewData?.gapMatrix?.rows || [];
    let cols = reviewData?.gapMatrix?.cols || [];
    let cells = reviewData?.gapMatrix?.cells || [];

    // Compute locally if no review synthesis was run yet
    if (!rows.length || !cols.length) {
      const topKws = [...validItems.reduce((m, it) => {
        for (const k of extractKeywordsFromItem(it).slice(0, 3)) m.set(k, (m.get(k) || 0) + 1);
        return m;
      }, new Map()).entries()].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([k]) => k);
      const methods = [
        { id: 'Simulation', re: /simulat|model|optimiz|modell/i },
        { id: 'Empirisch', re: /experiment|measur|empirical|field|messung/i },
        { id: 'ML / KI', re: /machine learning|deep learning|neural|ai\b|ki\b/i },
        { id: 'Ökonomie/LCA', re: /cost|economic|lca|policy|market/i },
        { id: 'Review', re: /review|survey|meta-analysis|bibliometric/i },
      ];
      rows = topKws.length ? topKws : ['Kernkorpus'];
      cols = methods.map((m) => m.id);
      cells = [];
      for (const r of rows) {
        const sub = validItems.filter((it) => `${it.title} ${it.abstract} ${(it.keywords || []).join(' ')}`.toLowerCase().includes(r.toLowerCase()));
        for (const m of methods) {
          const cnt = sub.filter((it) => m.re.test(`${it.title} ${it.abstract} ${(it.keywords || []).join(' ')}`)).length;
          cells.push({ row: r, col: m.id, count: cnt });
        }
      }
    }

    const padL = 136, padR = 14, padT = 36, padB = 22;
    const px = inner.x + padL, py = inner.y + padT, pw = inner.w - padL - padR, ph = inner.h - padT - padB;
    const cw = pw / Math.max(1, cols.length);
    const ch = ph / Math.max(1, rows.length);
    const maxCnt = Math.max(1, ...cells.map((c) => c.count || 0));

    cols.forEach((colName, cIdx) => {
      g.append(svgEl('text', {
        x: px + cIdx * cw + cw / 2, y: py - 8, 'text-anchor': 'middle',
        fill: '#334155', 'font-size': Math.max(8, fontSize - 2), 'font-weight': 600, 'font-family': 'Inter, system-ui, sans-serif',
      }, trunc(colName, 14)));
    });
    rows.forEach((rowName, rIdx) => {
      g.append(svgEl('text', {
        x: px - 8, y: py + rIdx * ch + ch / 2 + 3, 'text-anchor': 'end',
        fill: '#1e293b', 'font-size': Math.max(8.5, fontSize - 1.5), 'font-family': 'Inter, system-ui, sans-serif',
      }, trunc(rowName, 22)));
    });

    for (const cell of cells) {
      const rIdx = rows.indexOf(cell.row);
      const cIdx = cols.indexOf(cell.col);
      if (rIdx < 0 || cIdx < 0) continue;
      const isGap = cell.count === 0;
      const fill = isGap ? '#fff7ed' : interpolateHeat(0.2 + 0.8 * (cell.count / maxCnt), pal.heat);
      const stroke = isGap ? '#f59e0b' : '#ffffff';
      const rectCell = svgEl('rect', {
        x: px + cIdx * cw + 2, y: py + rIdx * ch + 2, width: Math.max(4, cw - 4), height: Math.max(4, ch - 4),
        rx: 4, fill, stroke, 'stroke-width': isGap ? 1.2 : 1, 'stroke-dasharray': isGap ? '3 2' : '',
      });
      rectCell.append(svgEl('title', {}, `${cell.row} × ${cell.col}: ${cell.count} Paper${isGap ? ' (Forschungslücke!)' : ''}`));
      g.append(rectCell);
      g.append(svgEl('text', {
        x: px + cIdx * cw + cw / 2, y: py + rIdx * ch + ch / 2 + 4, 'text-anchor': 'middle',
        fill: cell.count > maxCnt * 0.6 ? '#ffffff' : isGap ? '#b45309' : '#0f172a',
        'font-size': fontSize - 1, 'font-weight': 700, 'font-family': 'Inter, system-ui, sans-serif',
      }, isGap ? '0 (Lücke)' : String(cell.count)));
    }
    drawLegend([
      { color: '#fff7ed', label: '0 = Forschungslücke' },
      { color: pal.heat[2], label: 'Mittlere Evidenz' },
      { color: pal.heat[4], label: `Hohe Dichte (${maxCnt})` },
    ]);
    return;
  }

  // ---- 12. Thematic Taxonomy Diagram ----
  if (panel.chartType === 'taxonomy') {
    let children = reviewData?.taxonomy?.children || [];
    if (!children.length) {
      const kwMap = new Map();
      for (const it of validItems) {
        const k = extractKeywordsFromItem(it)[0] || 'Allgemein';
        if (!kwMap.has(k)) kwMap.set(k, { name: k, count: 0, subtopics: new Set() });
        const b = kwMap.get(k);
        b.count += 1;
        for (const sub of extractKeywordsFromItem(it).slice(1, 4)) b.subtopics.add(sub);
      }
      children = [...kwMap.values()]
        .sort((a, b) => b.count - a.count)
        .slice(0, 6)
        .map((c, i) => ({ id: `t_${i}`, name: c.name, count: c.count, subtopics: [...c.subtopics].slice(0, 3) }));
    }
    const rootW = Math.min(148, inner.w * 0.24);
    const rootX = inner.x + 12;
    const rootY = inner.y + inner.h / 2 - 20;
    g.append(svgEl('rect', { x: rootX, y: rootY, width: rootW, height: 40, rx: 6, fill: primaryColor }));
    g.append(svgEl('text', { x: rootX + rootW / 2, y: rootY + 18, 'text-anchor': 'middle', fill: '#ffffff', 'font-size': fontSize - 0.5, 'font-weight': 700, 'font-family': 'Inter, system-ui, sans-serif' }, 'Review-Taxonomie'));
    g.append(svgEl('text', { x: rootX + rootW / 2, y: rootY + 32, 'text-anchor': 'middle', fill: '#e2f1ed', 'font-size': fontSize - 2, 'font-family': 'Inter, system-ui, sans-serif' }, `${validItems.length} Paper`));

    const col2X = rootX + rootW + 38;
    const col2W = Math.min(180, inner.w * 0.34);
    const col3X = col2X + col2W + 26;
    const stepH = inner.h / Math.max(1, children.length);

    children.forEach((ch, idx) => {
      const cy = inner.y + idx * stepH + stepH / 2;
      const boxH = Math.min(34, stepH - 8);
      const color = pal.colors[idx % pal.colors.length];
      // Bezier connector root -> theme
      const midX = (rootX + rootW + col2X) / 2;
      g.append(svgEl('path', {
        d: `M${rootX + rootW},${rootY + 20} C${midX},${rootY + 20} ${midX},${cy} ${col2X},${cy}`,
        fill: 'none', stroke: color, 'stroke-width': 1.8, 'stroke-opacity': 0.75,
      }));
      g.append(svgEl('rect', { x: col2X, y: cy - boxH / 2, width: col2W, height: boxH, rx: 5, fill: '#f8faf9', stroke: color, 'stroke-width': 1.4 }));
      g.append(svgEl('text', { x: col2X + 8, y: cy + 3, fill: '#0f172a', 'font-size': Math.max(8.5, fontSize - 1.5), 'font-weight': 600, 'font-family': 'Inter, system-ui, sans-serif' }, trunc(`${ch.name} (${ch.count})`, 24)));

      const subs = (ch.subtopics || []).slice(0, 3);
      if (subs.length && col3X < inner.x + inner.w - 40) {
        g.append(svgEl('line', { x1: col2X + col2W, y1: cy, x2: col3X - 4, y2: cy, stroke: '#cbd5e1', 'stroke-width': 1.2 }));
        g.append(svgEl('text', { x: col3X, y: cy + 3, fill: '#475569', 'font-size': Math.max(8, fontSize - 2), 'font-family': 'Inter, system-ui, sans-serif' }, trunc(subs.join(' · '), 32)));
      }
    });
  }
}

// ---------------- Composite Multi-Panel SVG Builder ----------------

export function buildCompositeSvg({ config, items, reviewData = null, prismaCounts = null, worldData = null }) {
  const layout = LAYOUT_DEFS.find((l) => l.id === config.layout) || LAYOUT_DEFS[4];
  const svg = svgEl('svg', {
    xmlns: SVG_NS,
    viewBox: `0 0 ${layout.w} ${layout.h}`,
    width: layout.w,
    height: layout.h,
    class: 'bib-studio-svg',
  });
  svg.append(svgEl('rect', { x: 0, y: 0, width: layout.w, height: layout.h, fill: '#ffffff' }));

  // Master title
  const mainTitle = String(config.title || 'Bibliometrische Übersicht').trim();
  svg.append(svgEl('text', {
    x: 18,
    y: 32,
    fill: '#0f172a',
    'font-size': Number(config.fontSize || 11) + 5,
    'font-weight': 700,
    'font-family': 'Inter, system-ui, sans-serif',
  }, mainTitle));

  const subMeta = `${(items || []).length} Publikationen · Erstellt mit 4writing Grafik-Studio`;
  svg.append(svgEl('text', {
    x: layout.w - 18,
    y: 32,
    'text-anchor': 'end',
    fill: '#64748b',
    'font-size': 10.5,
    'font-family': 'Inter, system-ui, sans-serif',
  }, subMeta));

  const letters = ['(a)', '(b)', '(c)', '(d)'];
  layout.rects.forEach((rect, idx) => {
    const panel = config.panels[idx] || { chartType: CHART_DEFS[idx % CHART_DEFS.length].id, title: '', panelLabel: layout.slots > 1 ? letters[idx] : '' };
    const g = svgEl('g', { 'data-panel-index': idx });
    renderChartIntoGroup(g, {
      rect,
      panel: {
        ...panel,
        panelLabel: panel.panelLabel !== undefined ? panel.panelLabel : (layout.slots > 1 ? letters[idx] : ''),
      },
      items,
      global: config,
      reviewData,
      prismaCounts,
      worldData,
    });
    svg.append(g);
  });

  return { svg, width: layout.w, height: layout.h };
}

async function svgElementToPngDataUrl(svgNode, width, height, scale = 2.5) {
  const xml = new XMLSerializer().serializeToString(svgNode);
  const blob = new Blob([xml], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  try {
    const img = await new Promise((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error('SVG konnte nicht als PNG gerendert werden.'));
      image.src = url;
    });
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(width * scale);
    canvas.height = Math.round(height * scale);
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/png');
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function createDefaultStudioConfig(overrides = {}) {
  return {
    layout: '2x2',
    title: 'Bibliometrische Gesamtanalyse',
    filename: 'bibliometrie-panel',
    caption: 'Bibliometrische Übersicht des analysierten Literaturkorpus: (a) Publikations- und Zitationstrend, (b) Keyword-Co-Occurrence-Netzwerk, (c) Callon-Themenmatrix, (d) Top Journals',
    palette: 'teal',
    fontSize: 11,
    legendPos: 'bottom',
    showGrid: true,
    topN: 14,
    minOccurrence: 1,
    yearOverlay: false,
    useInstitutions: false,
    panels: [
      { chartType: 'trend', title: 'Publikations- & Zitationstrend', panelLabel: '(a)', xLabel: 'Jahr', yLabel: 'Publikationen', accentColor: '' },
      { chartType: 'keywords', title: 'Keyword-Co-Occurrence-Netzwerk', panelLabel: '(b)', xLabel: '', yLabel: '', accentColor: '' },
      { chartType: 'callon', title: 'Callon-Themenmatrix', panelLabel: '(c)', xLabel: 'Zentralität', yLabel: 'Dichte', accentColor: '' },
      { chartType: 'topvenues', title: 'Top Journals & Verlage', panelLabel: '(d)', xLabel: 'Publikationen', yLabel: '', accentColor: '' },
    ],
    ...overrides,
  };
}

// ---------------- Interactive Multi-Panel Studio UI Controller ----------------

export function mountBibliometricsStudio(container, { el, button, post, hint, editor, setSource, getItems, getReviewData, getPrismaCounts, initialConfig = null }) {
  const config = initialConfig
    ? { ...createDefaultStudioConfig(), ...initialConfig, panels: (initialConfig.panels || createDefaultStudioConfig().panels).map((p) => ({ ...p })) }
    : createDefaultStudioConfig();

  let selectedPanelIdx = 0;
  let dragFromIdx = -1;
  let worldData = null;
  let lastRendered = null;

  const root = el('div', { class: 'bib-studio-root' });
  const topBar = el('div', { class: 'bib-studio-topbar' });
  const body = el('div', { class: 'bib-studio-body' });
  const stageCol = el('div', { class: 'bib-studio-stage-col' });
  const slotsStrip = el('div', { class: 'bib-studio-slots-strip', title: 'Panels per Drag & Drop ziehen, um ihre Position im Multi-Panel zu tauschen' });
  const canvasWrap = el('div', { class: 'bib-studio-canvas-wrap' });
  const editorCol = el('aside', { class: 'bib-studio-editor-col' });

  const layoutSel = el('select', { 'aria-label': 'Panel-Layout' }, ...LAYOUT_DEFS.map((l) => new Option(l.label, l.id)));
  layoutSel.value = config.layout;
  const paletteSel = el('select', { 'aria-label': 'Farbpalette' }, ...Object.entries(STUDIO_PALETTES).map(([id, p]) => new Option(p.name, id)));
  paletteSel.value = config.palette;

  const presetReviewBtn = button('Review-Panel (Gap-Map & Taxonomie)', () => {
    config.layout = '2x2';
    layoutSel.value = '2x2';
    config.title = 'Systematische Review- & Lückenanalyse';
    config.panels = [
      { chartType: 'gapmap', title: 'Evidence-Gap-Map (Forschungslücken)', panelLabel: '(a)', xLabel: '', yLabel: '', accentColor: '' },
      { chartType: 'taxonomy', title: 'Thematische Taxonomie', panelLabel: '(b)', xLabel: '', yLabel: '', accentColor: '' },
      { chartType: 'prisma', title: 'PRISMA-2020 Flussdiagramm', panelLabel: '(c)', xLabel: '', yLabel: '', accentColor: '' },
      { chartType: 'trendtopics', title: 'Trend-Themen im Zeitverlauf', panelLabel: '(d)', xLabel: 'Jahr', yLabel: '', accentColor: '' },
    ];
    selectedPanelIdx = 0;
    repaintAll();
  }, { class: 'quiet' });

  const saveToFolder = async (alsoInsert) => {
    if (!lastRendered?.svg) {
      hint('Keine Grafik zum Speichern vorhanden.');
      return;
    }
    try {
      const svgText = new XMLSerializer().serializeToString(lastRendered.svg);
      const pngBase64 = await svgElementToPngDataUrl(lastRendered.svg, lastRendered.width, lastRendered.height, 2.5);
      const saved = await post('/api/project/figures/save-studio', {
        filename: config.filename || 'bibliometrie-panel',
        pngBase64,
        svgText,
        caption: config.caption || config.title,
        studioConfig: config,
      }, 'studio-save-figure');
      if (alsoInsert && saved?.latexSnippet && editor && setSource) {
        const pos = editor.selectionEnd ?? editor.value.length;
        const snippet = `\n${saved.latexSnippet}\n`;
        await setSource(editor.value.slice(0, pos) + snippet + editor.value.slice(pos), pos + snippet.length);
        hint(`Grafik-Panel in „${saved.relPath}“ gespeichert und direkt als \\begin{figure} eingefügt.`);
      } else {
        hint(`Grafik-Panel im Projekt-Bilderordner gespeichert (${saved.relPath} + SVG + bearbeitbare Studio-Datei).`);
      }
    } catch (err) {
      hint(err.message || 'Grafik konnte nicht gespeichert werden.');
    }
  };

  const downloadSvgBtn = button('SVG', () => {
    if (!lastRendered?.svg) return;
    const xml = new XMLSerializer().serializeToString(lastRendered.svg);
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([xml], { type: 'image/svg+xml;charset=utf-8' }));
    a.download = `${config.filename || 'bibliometrie-panel'}.svg`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1500);
  }, { class: 'quiet', title: 'Verlustfreies Vektor-SVG herunterladen' });

  const downloadPngBtn = button('PNG (300 DPI)', async () => {
    if (!lastRendered?.svg) return;
    const dataUrl = await svgElementToPngDataUrl(lastRendered.svg, lastRendered.width, lastRendered.height, 2.5);
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = `${config.filename || 'bibliometrie-panel'}.png`;
    a.click();
  }, { class: 'quiet', title: 'Hochauflösendes PNG herunterladen' });

  const saveFolderBtn = button('In Projekt-Bilderordner', () => saveToFolder(false));
  const saveInsertBtn = button('Speichern & einfügen', () => saveToFolder(true), { class: 'primary' });

  topBar.append(
    el('span', { class: 'bib-studio-lbl', text: 'Layout:' }),
    layoutSel,
    el('span', { class: 'bib-studio-lbl', text: 'Palette:' }),
    paletteSel,
    presetReviewBtn,
    el('span', { class: 'bib-studio-spacer' }),
    downloadSvgBtn,
    downloadPngBtn,
    saveFolderBtn,
    saveInsertBtn
  );

  const renderSvgCanvas = () => {
    const items = getItems?.() || [];
    const needsWorld = config.panels.slice(0, (LAYOUT_DEFS.find((l) => l.id === config.layout) || LAYOUT_DEFS[0]).slots).some((p) => p.chartType === 'worldmap');
    if (needsWorld && !worldData) {
      loadWorldFeatures().then((wd) => {
        if (wd) { worldData = wd; renderSvgCanvas(); }
      });
    }
    lastRendered = buildCompositeSvg({
      config,
      items,
      reviewData: getReviewData?.() || null,
      prismaCounts: getPrismaCounts?.() || null,
      worldData,
    });
    canvasWrap.replaceChildren(lastRendered.svg);
  };

  const renderSlotsStrip = () => {
    const layout = LAYOUT_DEFS.find((l) => l.id === config.layout) || LAYOUT_DEFS[0];
    const letters = ['(a)', '(b)', '(c)', '(d)'];
    while (config.panels.length < layout.slots) {
      const idx = config.panels.length;
      config.panels.push({ chartType: CHART_DEFS[idx % CHART_DEFS.length].id, title: '', panelLabel: letters[idx], xLabel: '', yLabel: '', accentColor: '' });
    }
    if (selectedPanelIdx >= layout.slots) selectedPanelIdx = 0;

    slotsStrip.replaceChildren(
      el('span', { class: 'muted', style: 'font-size:11.5px;margin-right:4px', text: 'Panels (per Ziehen tauschen):' }),
      ...Array.from({ length: layout.slots }, (_, idx) => {
        const p = config.panels[idx];
        const def = CHART_DEFS.find((c) => c.id === p.chartType) || CHART_DEFS[0];
        const chip = el('div', {
          class: 'bib-slot-chip' + (idx === selectedPanelIdx ? ' is-active' : ''),
          draggable: true,
          tabindex: 0,
        },
          el('strong', { text: layout.slots > 1 ? letters[idx] : 'Einzel' }),
          el('span', { text: p.title || def.short })
        );
        chip.onclick = () => { selectedPanelIdx = idx; renderSlotsStrip(); renderInspector(); };
        chip.ondragstart = (ev) => {
          dragFromIdx = idx;
          chip.classList.add('is-dragging');
          ev.dataTransfer?.setData('text/plain', String(idx));
        };
        chip.ondragend = () => { chip.classList.remove('is-dragging'); dragFromIdx = -1; };
        chip.ondragover = (ev) => { ev.preventDefault(); chip.classList.add('is-dragover'); };
        chip.ondragleave = () => { chip.classList.remove('is-dragover'); };
        chip.ondrop = (ev) => {
          ev.preventDefault();
          chip.classList.remove('is-dragover');
          const from = dragFromIdx >= 0 ? dragFromIdx : Number(ev.dataTransfer?.getData('text/plain'));
          if (Number.isInteger(from) && from >= 0 && from < layout.slots && from !== idx) {
            const tmp = config.panels[from];
            config.panels[from] = config.panels[idx];
            config.panels[idx] = tmp;
            // Re-assign letters (a)-(d) cleanly after swap
            config.panels.forEach((pl, i) => {
              if (/^\([a-d]\)$/.test(String(pl.panelLabel || ''))) pl.panelLabel = letters[i] || '';
            });
            selectedPanelIdx = idx;
            repaintAll();
          }
        };
        return chip;
      })
    );
  };

  const renderInspector = () => {
    const layout = LAYOUT_DEFS.find((l) => l.id === config.layout) || LAYOUT_DEFS[0];
    const panel = config.panels[selectedPanelIdx] || config.panels[0];

    const chartSel = el('select', { 'aria-label': 'Grafiktyp dieses Panels' }, ...CHART_DEFS.map((c) => new Option(c.label, c.id)));
    chartSel.value = panel.chartType;
    chartSel.onchange = () => {
      panel.chartType = chartSel.value;
      const def = CHART_DEFS.find((c) => c.id === panel.chartType);
      panel.title = def?.label || '';
      panel.xLabel = def?.defaultX || '';
      panel.yLabel = def?.defaultY || '';
      repaintAll();
    };

    const panelTitleIn = el('input', { type: 'text', value: panel.title || '', placeholder: 'Panel-Titel …' });
    panelTitleIn.oninput = () => { panel.title = panelTitleIn.value; renderSlotsStrip(); renderSvgCanvas(); };

    const panelLblIn = el('input', { type: 'text', value: panel.panelLabel ?? '', placeholder: '(a) oder leer' });
    panelLblIn.oninput = () => { panel.panelLabel = panelLblIn.value; renderSvgCanvas(); };

    const xLblIn = el('input', { type: 'text', value: panel.xLabel || '', placeholder: 'X-Achsentitel' });
    xLblIn.oninput = () => { panel.xLabel = xLblIn.value; renderSvgCanvas(); };

    const yLblIn = el('input', { type: 'text', value: panel.yLabel || '', placeholder: 'Y-Achsentitel' });
    yLblIn.oninput = () => { panel.yLabel = yLblIn.value; renderSvgCanvas(); };

    const colorIn = el('input', { type: 'color', value: panel.accentColor || (STUDIO_PALETTES[config.palette]?.colors[0] || '#16665b') });
    colorIn.oninput = () => { panel.accentColor = colorIn.value; renderSvgCanvas(); };

    const globalTitleIn = el('input', { type: 'text', value: config.title || '', placeholder: 'Gesamttitel der Grafik' });
    globalTitleIn.oninput = () => { config.title = globalTitleIn.value; renderSvgCanvas(); };

    const filenameIn = el('input', { type: 'text', value: config.filename || 'bibliometrie-panel', placeholder: 'Dateiname (ohne Endung)' });
    filenameIn.oninput = () => { config.filename = filenameIn.value; };

    const captionIn = el('textarea', { rows: 2, placeholder: 'LaTeX Bildunterschrift (\\caption) …' });
    captionIn.value = config.caption || '';
    captionIn.oninput = () => { config.caption = captionIn.value; };

    const legendSel = el('select', { 'aria-label': 'Legenden-Position' },
      new Option('Legende: Unten', 'bottom'),
      new Option('Legende: Oben', 'top'),
      new Option('Legende: Ausblenden', 'none')
    );
    legendSel.value = config.legendPos || 'bottom';
    legendSel.onchange = () => { config.legendPos = legendSel.value; renderSvgCanvas(); };

    const fontIn = el('input', { type: 'range', min: 9, max: 15, step: 0.5, value: String(config.fontSize || 11) });
    const fontVal = el('span', { class: 'muted', text: `${config.fontSize || 11} px` });
    fontIn.oninput = () => { config.fontSize = Number(fontIn.value); fontVal.textContent = `${config.fontSize} px`; renderSvgCanvas(); };

    const topNIn = el('input', { type: 'range', min: 5, max: 30, step: 1, value: String(config.topN || 14) });
    const topNVal = el('span', { class: 'muted', text: `Top ${config.topN || 14}` });
    topNIn.oninput = () => { config.topN = Number(topNIn.value); topNVal.textContent = `Top ${config.topN}`; renderSvgCanvas(); };

    const gridChk = el('input', { type: 'checkbox', checked: config.showGrid !== false });
    gridChk.onchange = () => { config.showGrid = gridChk.checked; renderSvgCanvas(); };

    const yearOverlayChk = el('input', { type: 'checkbox', checked: Boolean(config.yearOverlay) });
    yearOverlayChk.onchange = () => { config.yearOverlay = yearOverlayChk.checked; renderSvgCanvas(); };

    const instChk = el('input', { type: 'checkbox', checked: Boolean(config.useInstitutions) });
    instChk.onchange = () => { config.useInstitutions = instChk.checked; renderSvgCanvas(); };

    const field = (lbl, ctrl) => el('label', { class: 'bib-ed-field' }, el('span', { text: lbl }), ctrl);

    editorCol.replaceChildren(
      el('div', { class: 'bib-ed-section' },
        el('h4', { text: layout.slots > 1 ? `Aktives Panel ${['(a)', '(b)', '(c)', '(d)'][selectedPanelIdx]}` : 'Aktive Grafik' }),
        field('Grafiktyp (12 High-End-Plots)', chartSel),
        field('Plot-Titel', panelTitleIn),
        layout.slots > 1 ? field('Panel-Buchstabe', panelLblIn) : null,
        field('X-Achsentitel', xLblIn),
        field('Y-Achsentitel', yLblIn),
        el('div', { class: 'bib-ed-row' },
          el('label', { class: 'bib-ed-inline' }, el('span', { text: 'Akzentfarbe:' }), colorIn),
          button('Reset', () => { panel.accentColor = ''; renderInspector(); renderSvgCanvas(); }, { class: 'quiet' })
        )
      ),
      el('div', { class: 'bib-ed-section' },
        el('h4', { text: 'Darstellung & Datenfilter' }),
        field('Gesamttitel', globalTitleIn),
        field('Legende', legendSel),
        el('label', { class: 'bib-ed-field' }, el('span', {}, 'Schriftgröße · ', fontVal), fontIn),
        el('label', { class: 'bib-ed-field' }, el('span', {}, 'Daten-Limit (Top-N) · ', topNVal), topNIn),
        el('label', { class: 'bib-ed-chk' }, gridChk, ' Gitternetzlinien anzeigen'),
        el('label', { class: 'bib-ed-chk' }, yearOverlayChk, ' Keyword-Netz: Zeitverlauf-Overlay (Ø Jahr)'),
        el('label', { class: 'bib-ed-chk' }, instChk, ' Ko-Autoren-Netz: Institutionen statt Autoren')
      ),
      el('div', { class: 'bib-ed-section' },
        el('h4', { text: 'Projekt-Export' }),
        field('Dateiname (im Bilderordner)', filenameIn),
        field('LaTeX-Bildunterschrift', captionIn)
      )
    );
  };

  const repaintAll = () => {
    renderSlotsStrip();
    renderInspector();
    renderSvgCanvas();
  };

  layoutSel.onchange = () => {
    config.layout = layoutSel.value;
    repaintAll();
  };
  paletteSel.onchange = () => {
    config.palette = paletteSel.value;
    renderSvgCanvas();
  };

  stageCol.append(slotsStrip, canvasWrap);
  body.append(stageCol, editorCol);
  root.append(topBar, body);
  container.replaceChildren(root);

  repaintAll();

  return {
    refresh: () => renderSvgCanvas(),
    getConfig: () => ({ ...config }),
  };
}
