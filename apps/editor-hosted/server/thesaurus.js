import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from './projects.js';

const WORDNET_DIR = path.join(ROOT, 'manuscript_wordnet');

const RULES = [
  ['utilise', ['use', 'employ', 'apply'], 'simpler academic verb'],
  ['utilize', ['use', 'employ', 'apply'], 'simpler academic verb'],
  ['methodology', ['method', 'approach', 'framework'], 'scientific practice'],
  ['demonstrate', ['show', 'indicate', 'illustrate', 'reveal'], 'evidence verb'],
  ['investigate', ['examine', 'analyse', 'study', 'assess'], 'research verb'],
  ['significant', ['substantial', 'notable', 'marked', 'considerable'], 'magnitude'],
  ['moreover', ['furthermore', 'in addition', 'additionally'], 'transition'],
  ['however', ['nevertheless', 'conversely', 'by contrast', 'yet'], 'contrast'],
  ['therefore', ['consequently', 'thus', 'hence', 'accordingly'], 'consequence'],
  ['obtain', ['achieve', 'derive', 'acquire', 'yield'], 'result verb'],
  ['evaluate', ['assess', 'quantify', 'benchmark', 'examine'], 'assessment'],
  ['framework', ['approach', 'architecture', 'model', 'structure'], 'system structure'],
  ['robust', ['resilient', 'stable', 'reliable', 'consistent'], 'performance'],
  ['mitigate', ['reduce', 'alleviate', 'limit', 'curb'], 'reduction'],
  ['enhance', ['improve', 'strengthen', 'increase', 'raise'], 'improvement'],
  ['optimal', ['best', 'most favourable', 'preferred'], 'optimisation'],
  ['scenario', ['case', 'pathway', 'configuration', 'regime'], 'modelling'],
  ['impact', ['effect', 'influence', 'consequence'], 'causation'],
  ['sufficient', ['adequate', 'enough', 'ample'], 'quantity'],
  ['subsequent', ['following', 'later', 'ensuing'], 'sequence'],
];

let indexCache = null;
const dataFiles = {};

function loadWordnetIndex() {
  if (indexCache) return indexCache;
  indexCache = new Map();
  if (!fs.existsSync(WORDNET_DIR)) return indexCache;

  for (const pos of ['noun', 'verb', 'adj', 'adv']) {
    const idxPath = path.join(WORDNET_DIR, `index.${pos}`);
    if (!fs.existsSync(idxPath)) continue;
    const lines = fs.readFileSync(idxPath, 'utf8').split(/\r?\n/);
    for (const line of lines) {
      if (!line || line.startsWith(' ')) continue;
      const parts = line.trim().split(/\s+/);
      if (parts.length < 6) continue;
      const lemma = parts[0];
      const synCnt = Number(parts[2]);
      const pCnt = Number(parts[3]);
      const offsetStart = 4 + pCnt + 2;
      const offsets = parts.slice(offsetStart, offsetStart + synCnt).map(Number).filter(Number.isFinite);
      if (!offsets.length) continue;
      if (!indexCache.has(lemma)) indexCache.set(lemma, []);
      indexCache.get(lemma).push({ pos, offsets });
    }
  }
  return indexCache;
}

function readSynsetLine(pos, offset) {
  const dataPath = path.join(WORDNET_DIR, `data.${pos}`);
  if (!fs.existsSync(dataPath)) return null;
  if (!dataFiles[pos]) {
    dataFiles[pos] = fs.readFileSync(dataPath);
  }
  const buf = dataFiles[pos];
  if (offset < 0 || offset >= buf.length) return null;
  let end = buf.indexOf(10, offset);
  if (end < 0) end = buf.length;
  const line = buf.subarray(offset, end).toString('utf8');
  const pipeIdx = line.indexOf('|');
  const head = (pipeIdx >= 0 ? line.slice(0, pipeIdx) : line).trim();
  const gloss = pipeIdx >= 0 ? line.slice(pipeIdx + 1).trim() : '';
  const tokens = head.split(/\s+/);
  const wCnt = parseInt(tokens[3], 16) || 0;
  const words = [];
  for (let i = 0; i < wCnt; i++) {
    const raw = tokens[4 + i * 2];
    if (raw) words.push(raw.replace(/_/g, ' ').replace(/\([^)]*\)$/, ''));
  }
  return { words, meaning: gloss.split(';')[0]?.trim() || '' };
}

export function lookupThesaurus({ word = '' }) {
  const clean = String(word || '').trim().toLowerCase().replace(/^[^a-z-]+|[^a-z-]+$/g, '');
  if (!clean) return [];

  const results = [];
  const seen = new Set([clean]);

  const add = (candidate, meaning) => {
    const norm = String(candidate || '').trim();
    if (!norm || seen.has(norm.toLowerCase())) return;
    seen.add(norm.toLowerCase());
    results.push({ word: norm, meaning: meaning || '' });
  };

  for (const [key, alts, note] of RULES) {
    if (key === clean || alts.includes(clean)) {
      if (key !== clean) add(key, note);
      for (const alt of alts) add(alt, note);
    }
  }

  try {
    const idx = loadWordnetIndex();
    const entries = idx.get(clean) || idx.get(clean.replace(/s$/, '')) || [];
    for (const { pos, offsets } of entries.slice(0, 4)) {
      for (const offset of offsets.slice(0, 5)) {
        const syn = readSynsetLine(pos, offset);
        if (!syn) continue;
        for (const w of syn.words) {
          add(w, syn.meaning);
          if (results.length >= 18) return results;
        }
      }
    }
  } catch {
    // WordNet lookup is best-effort
  }

  return results.slice(0, 18);
}
