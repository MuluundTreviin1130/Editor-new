import fs from 'node:fs/promises';
import { searchLiterature } from '../server/services.js';

const cases = [
  {
    discipline: 'Informationstheorie',
    title: 'A mathematical theory of communication',
    doi: '10.1002/j.1538-7305.1948.tb01338.x',
    topic: 'information theory communication channel capacity',
    synonym: 'Informationstheorie Kanalkapazität',
  },
  {
    discipline: 'Psychologie',
    title: 'Self-efficacy: Toward a unifying theory of behavioral change',
    doi: '10.1037/0033-295x.84.2.191',
    topic: 'self-efficacy perceived capability behavioral change',
    synonym: 'Selbstwirksamkeit Verhaltensänderung',
  },
  {
    discipline: 'Statistik',
    title: 'Controlling the False Discovery Rate: A Practical and Powerful Approach to Multiple Testing',
    doi: '10.1111/j.2517-6161.1995.tb02031.x',
    topic: 'multiple testing false discovery rate adjustment',
    synonym: 'Falsch-Entdeckungsrate multiples Testen',
  },
  {
    discipline: 'Biomedizin',
    title: 'The PRISMA 2020 statement: an updated guideline for reporting systematic reviews',
    doi: '10.1136/bmj.n71',
    topic: 'PRISMA 2020 reporting guideline systematic reviews',
    synonym: 'systematische Übersichtsarbeit PRISMA 2020',
  },
  {
    discipline: 'Informatik / KI',
    title: 'Attention Is All You Need',
    doi: '10.48550/arxiv.1706.03762',
    altTitleMatch: /^attention is all you need$/i,
    topic: 'transformer architecture self-attention neural sequence transduction',
    synonym: 'Aufmerksamkeitsmechanismus Transformer',
  },
  {
    discipline: 'Biotechnologie',
    title: 'A Programmable Dual-RNA–Guided DNA Endonuclease in Adaptive Bacterial Immunity',
    doi: '10.1126/science.1225829',
    topic: 'CRISPR Cas9 programmable dual-RNA DNA endonuclease',
    synonym: 'CRISPR-Cas9 Genomeditierung',
  },
];

const rows = [];
const sourceStats = new Map();

for (const c of cases) {
  const strategies = {
    DOI: c.doi,
    Titel: c.title,
    Fachbegriffe: c.topic,
    'Synonyme/DE': c.synonym,
  };
  for (const [strategy, query] of Object.entries(strategies)) {
    if (rows.length > 0) await new Promise((r) => setTimeout(r, 300));
    const t0 = Date.now();
    const result = await searchLiterature(query, { perPage: 50, skipPublisherFacets: true });
    const durationMs = Date.now() - t0;
    const rank = result.hits.findIndex((h) => {
      if (h.doi && h.doi.toLowerCase() === c.doi.toLowerCase()) return true;
      if (c.altTitleMatch && c.altTitleMatch.test(String(h.title || '').trim())) return true;
      return false;
    });
    const doiCounts = new Map();
    for (const h of result.hits) {
      if (!h.doi) continue;
      const d = h.doi.toLowerCase();
      doiCounts.set(d, (doiCounts.get(d) || 0) + 1);
    }
    const duplicateDois = [...doiCounts.values()].filter((n) => n > 1).length;
    for (const svc of result.databases) {
      const cur = sourceStats.get(svc.id) || { id: svc.id, queried: 0, ok: 0, totalHits: 0, errors: 0, rateLimited: 0 };
      if (svc.queried) cur.queried++;
      if (svc.status === 'ok') cur.ok++;
      else if (svc.status === 'rate_limited') cur.rateLimited++;
      else if (svc.queried) cur.errors++;
      cur.totalHits += svc.count || 0;
      sourceStats.set(svc.id, cur);
    }
    rows.push({
      discipline: c.discipline,
      strategy,
      query,
      expandedQuery: result.queryExpansion?.expandedQuery || '',
      expected: c.doi,
      rank: rank < 0 ? null : rank + 1,
      matchedTitle: rank >= 0 ? result.hits[rank].title : null,
      sources: rank >= 0 ? result.hits[rank].databases || [] : [],
      dedup: result.dedupStats || null,
      duplicateDois,
      durationMs,
    });
  }
}

const byStrategy = {};
for (const strat of ['DOI', 'Titel', 'Fachbegriffe', 'Synonyme/DE']) {
  const sub = rows.filter((r) => r.strategy === strat);
  const found = sub.filter((r) => r.rank !== null);
  const top5 = found.filter((r) => r.rank <= 5);
  const top1 = found.filter((r) => r.rank === 1);
  byStrategy[strat] = {
    total: sub.length,
    found: found.length,
    top1: top1.length,
    top5: top5.length,
    meanRank: found.length ? Number((found.reduce((s, r) => s + r.rank, 0) / found.length).toFixed(2)) : null,
  };
}

const summary = {
  totalQueries: rows.length,
  found: rows.filter((r) => r.rank !== null).length,
  top1: rows.filter((r) => r.rank === 1).length,
  top5: rows.filter((r) => r.rank !== null && r.rank <= 5).length,
  totalDuplicatesMerged: rows.reduce((s, r) => s + (r.dedup?.mergedCount || 0), 0),
  duplicateDoiViolations: rows.reduce((s, r) => s + r.duplicateDois, 0),
  byStrategy,
  sources: [...sourceStats.values()].filter((s) => s.queried > 0),
};

const out = JSON.stringify({ date: new Date().toISOString(), summary, rows }, null, 2);
if (process.argv[2]) await fs.writeFile(process.argv[2], out);
else console.log(out);
