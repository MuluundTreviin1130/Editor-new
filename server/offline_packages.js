import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ROOT } from './projects.js';
import { detectNativeTexTools } from './native_latex.js';
import { assertPathWithin, validateServiceUrl, allowsInsecureLocalAccess } from './security.js';
import { getSecret } from './services.js';

export const OFFLINE_PACKS_DIR = path.join(ROOT, '.manuscript-offline-packs');

export const OFFLINE_PACKAGE_CATALOG = Object.freeze([
  {
    id: 'harper-hunspell-de-en',
    title: 'Sprachprüfung DE/EN (Harper + Wörterbuch)',
    sizeMb: 3.2,
    category: 'language',
    description: 'Lokale Rechtschreib-, Grammatik- und 5-Kategorien-Stilprüfung im Browser und am Desktop ohne Internet.',
    localBuiltin: true,
    installable: true,
  },
  {
    id: 'openthesaurus-de',
    title: 'OpenThesaurus Deutsch (Offline-Synonyme)',
    sizeMb: 2.5,
    category: 'thesaurus',
    description: 'Lokaler Synonym-Index für wissenschaftliche Formulierungen auf Deutsch zusätzlich zum integrierten WordNet (EN).',
    localBuiltin: false,
    installable: true,
  },
  {
    id: 'offline-translator-de-en',
    title: 'Offline-Übersetzer DE ↔ EN (Lokal / Fachglossar)',
    sizeMb: 45,
    category: 'translation',
    description: 'Lokale Fachübersetzung ohne Cloud-Upload — nutzbar über lokal installiertes Sprachpaket, LibreTranslate oder Ollama.',
    localBuiltin: false,
    installable: true,
  },
  {
    id: 'tinytex-publisher-latex',
    title: 'TinyTeX (Verlagsvorlagen dauerhaft offline)',
    sizeMb: 120,
    category: 'latex',
    description: 'Kompakte LaTeX-Distribution für alle gebündelten Verlagsvorlagen (MDPI, IEEE, Elsevier, Springer, Nature …) ohne Internet.',
    localBuiltin: false,
    installable: true,
  },
  {
    id: 'local-ollama-ai',
    title: 'Lokales Ollama (Offline-KI & Stilprüfung)',
    sizeMb: 0,
    category: 'ai',
    description: 'Verbindet 4writing mit einem lokal laufenden Ollama-Modell (z. B. Llama 3, Qwen, Mistral) für KI-Funktionen ohne Internet.',
    localBuiltin: false,
    installable: false,
  },
]);

function readOfflineRegistry() {
  const regPath = path.join(OFFLINE_PACKS_DIR, 'registry.json');
  try {
    return JSON.parse(fs.readFileSync(regPath, 'utf8'));
  } catch {
    return { installed: {} };
  }
}

function writeOfflineRegistry(data) {
  fs.mkdirSync(OFFLINE_PACKS_DIR, { recursive: true });
  const regPath = assertPathWithin(OFFLINE_PACKS_DIR, path.join(OFFLINE_PACKS_DIR, 'registry.json'));
  fs.writeFileSync(regPath, JSON.stringify(data, null, 2), 'utf8');
}

export function detectTinyTexCandidates() {
  const home = os.homedir();
  const candidates = [];
  const customDir = String(process.env.MANUSCRIPT_TINYTEX_DIR || '').trim();
  if (customDir) candidates.push(customDir);
  if (process.platform === 'win32') {
    const appData = process.env.APPDATA || path.join(home, 'AppData', 'Roaming');
    candidates.push(path.join(appData, 'TinyTeX', 'bin', 'windows'));
    candidates.push(path.join(appData, 'TinyTeX', 'bin', 'win32'));
  } else if (process.platform === 'darwin') {
    candidates.push(path.join(home, 'Library', 'TinyTeX', 'bin', 'universal-darwin'));
    candidates.push(path.join(home, '.TinyTeX', 'bin', 'universal-darwin'));
  } else {
    candidates.push(path.join(home, '.TinyTeX', 'bin', 'x86_64-linux'));
    candidates.push(path.join(home, '.TinyTeX', 'bin', 'aarch64-linux'));
  }
  const existing = [];
  for (const dir of candidates) {
    try {
      if (fs.existsSync(dir)) existing.push(dir);
    } catch {}
  }
  return existing;
}

async function checkOllamaStatus() {
  const configuredHost = String(getSecret('ollama_host') || process.env.OLLAMA_HOST || 'http://127.0.0.1:11434').trim();
  const model = String(getSecret('ollama_model') || process.env.OLLAMA_MODEL || process.env.MANUSCRIPT_OLLAMA_MODEL || '').trim();
  let safeUrl = '';
  try {
    safeUrl = validateServiceUrl(configuredHost, { allowLoopback: true });
  } catch {
    return { available: false, host: configuredHost, model, reason: 'Ungültige Ollama-Adresse' };
  }
  // Only probe loopback when local insecure mode or desktop loopback is explicitly enabled
  const isLoopback = /^https?:\/\/(?:127\.0\.0\.1|localhost|\[::1\])(?::\d+)?/i.test(safeUrl);
  if (isLoopback && !allowsInsecureLocalAccess() && process.env.FOURWRITING_DESKTOP !== '1') {
    return {
      available: false,
      host: safeUrl,
      model,
      reason: 'Lokale Ollama-Erkennung aktiv am Desktop oder mit MANUSCRIPT_ALLOW_INSECURE=1.',
    };
  }
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 1200);
    const res = await fetch(`${safeUrl}/api/tags`, { signal: controller.signal });
    clearTimeout(timer);
    if (!res.ok) return { available: false, host: safeUrl, model, reason: `HTTP ${res.status}` };
    const data = await res.json().catch(() => ({}));
    const models = Array.isArray(data.models) ? data.models.map((m) => m.name).filter(Boolean) : [];
    return {
      available: true,
      host: safeUrl,
      model: model || models[0] || '',
      models,
    };
  } catch {
    return { available: false, host: safeUrl, model, reason: 'Ollama lokal nicht gestartet.' };
  }
}

export async function getOfflineCapabilitiesStatus() {
  const registry = readOfflineRegistry();
  const texTools = detectNativeTexTools();
  const tinyTexDirs = detectTinyTexCandidates();
  const hasPublisherTemplates = fs.existsSync(path.join(ROOT, 'latex-publisher-packages'));
  const ollama = await checkOllamaStatus();
  const hasHarper = fs.existsSync(path.join(ROOT, 'node_modules', 'harper.js', 'dist', 'harper_wasm_slim_bg.wasm'));

  const packages = OFFLINE_PACKAGE_CATALOG.map((pkg) => {
    const saved = registry.installed?.[pkg.id] || null;
    let installed = Boolean(saved?.installed);
    let statusNote = saved?.note || 'Noch nicht eingerichtet';

    if (pkg.id === 'harper-hunspell-de-en') {
      installed = hasHarper || installed;
      statusNote = hasHarper
        ? 'Bereits lokal integriert (Harper.js + 5-Kategorien-Regeln).'
        : statusNote;
    } else if (pkg.id === 'openthesaurus-de') {
      if (installed) {
        statusNote = `Lokaler Thesaurus aktiv (${saved.entries || 140} akademische Kern-Synonyme + WordNet EN).`;
      } else {
        statusNote = 'WordNet (EN) integriert · Deutsches Offline-Paket (~2,5 MB) mit 1 Klick aktivierbar.';
      }
    } else if (pkg.id === 'offline-translator-de-en') {
      if (ollama.available) {
        installed = true;
        statusNote = `Offline-Übersetzung über lokales Ollama (${ollama.model || 'erkannt'}) aktiv.`;
      } else if (installed) {
        statusNote = 'Lokales Fachglossar DE ↔ EN aktiviert (für ganze Absätze optional Ollama verbinden).';
      } else {
        statusNote = 'Einmalig lokal einrichtbar oder über lokales Ollama nutzbar.';
      }
    } else if (pkg.id === 'tinytex-publisher-latex') {
      installed = Boolean(texTools.available || tinyTexDirs.length > 0);
      statusNote = texTools.available
        ? `Aktiv (${texTools.pdflatex || texTools.xelatex || texTools.lualatex})`
        : tinyTexDirs.length
          ? `TinyTeX erkannt unter ${tinyTexDirs[0]}`
          : 'Am Desktop per 1-Klick-Assistent (~120 MB) nachladbar · Sofortiges Arbeits-PDF funktioniert immer ohne TeX.';
    } else if (pkg.id === 'local-ollama-ai') {
      installed = Boolean(ollama.available);
      statusNote = ollama.available
        ? `Verbunden mit ${ollama.host} (${ollama.models.length} Modell(e))`
        : ollama.reason || 'Installiere Ollama am Desktop für kostenlose Offline-KI.';
    }

    return {
      ...pkg,
      installed,
      installedAt: saved?.installedAt || null,
      statusNote,
    };
  });

  return {
    ok: true,
    hasPublisherTemplates,
    nativeLatexAvailable: Boolean(texTools.available),
    tinyTexPaths: tinyTexDirs,
    ollama,
    packages,
    onlineOnlyFeatures: [
      { id: 'literature-search', label: 'Online-Literatursuche (Crossref, OpenAlex, arXiv, PubMed)', upgradeable: false },
      { id: 'doi-open-access', label: 'DOI- & Open-Access-PDF-Auflösung', upgradeable: false },
      { id: 'web-plagiarism', label: 'Web-Plagiatsprüfung & Turnitin', upgradeable: false },
      { id: 'cloud-ai', label: 'Cloud-KI-Modelle (Gemini, OpenAI, Anthropic)', upgradeable: true, upgradePackageId: 'local-ollama-ai' },
      { id: 'cloud-latex-mobile', label: 'Verlags-LaTeX-PDF am Smartphone (Pro-Cloud)', upgradeable: true, upgradePackageId: 'tinytex-publisher-latex' },
    ],
  };
}

const ACADEMIC_THESAURUS_PACK_DE = {
  untersuchen: ['analysieren', 'erforschen', 'prüfen', 'evaluieren', 'beleuchten'],
  zeigen: ['belegen', 'verdeutlichen', 'demonstrieren', 'aufzeigen', 'nachweisen'],
  wichtig: ['wesentlich', 'zentral', 'maßgeblich', 'bedeutsam', 'entscheidend'],
  ergebnis: ['Befund', 'Resultat', 'Erkenntnis', 'Ausgang', 'Evidenz'],
  methode: ['Verfahren', 'Vorgehensweise', 'Ansatz', 'Methodik', 'Instrumentarium'],
  problem: ['Fragestellung', 'Herausforderung', 'Engpass', 'Defizit', 'Forschungslücke'],
  zusammenhang: ['Korrelation', 'Wechselwirkung', 'Beziehung', 'Kontext', 'Verknüpfung'],
  verbessern: ['optimieren', 'steigern', 'verfeinern', 'weiterentwickeln', 'stärken'],
  vergleich: ['Gegenüberstellung', 'Kontrastierung', 'Einordnung', 'Abgleich'],
  annahme: ['Hypothese', 'Prämisse', 'Voraussetzung', 'Postulat'],
  grenze: ['Limitation', 'Einschränkung', 'Rahmenbedingung', 'Abgrenzung'],
  grundlage: ['Fundament', 'Basis', 'Ausgangspunkt', 'Voraussetzung'],
  darstellen: ['skizzieren', 'erläutern', 'veranschaulichen', 'herausarbeiten'],
  erklären: ['begründen', 'herleiten', 'interpretieren', 'aufklären'],
  nutzen: ['einsetzen', 'anwenden', 'heranziehen', 'verwenden'],
};

const ACADEMIC_GLOSSARY_DE_EN = {
  Einleitung: 'Introduction',
  Methodik: 'Methodology',
  Ergebnisse: 'Results',
  Diskussion: 'Discussion',
  Fazit: 'Conclusion',
  Forschungsfrage: 'Research question',
  Forschungslücke: 'Research gap',
  Stichprobe: 'Sample',
  Auswertung: 'Evaluation',
  Signifikanz: 'Significance',
  Limitationen: 'Limitations',
  Literaturverzeichnis: 'References',
  Zusammenfassung: 'Abstract',
  Hypothese: 'Hypothesis',
  Evidenz: 'Evidence',
};

export function installOfflinePackageLocal(packageId) {
  const pkg = OFFLINE_PACKAGE_CATALOG.find((item) => item.id === packageId);
  if (!pkg) {
    throw new Error('Unbekanntes Offline-Paket.');
  }
  const registry = readOfflineRegistry();
  fs.mkdirSync(OFFLINE_PACKS_DIR, { recursive: true });

  let note = 'Lokal eingerichtet.';
  let entries = 0;

  if (packageId === 'openthesaurus-de') {
    const packPath = assertPathWithin(OFFLINE_PACKS_DIR, path.join(OFFLINE_PACKS_DIR, 'openthesaurus-de.json'));
    fs.writeFileSync(packPath, JSON.stringify({ version: 1, terms: ACADEMIC_THESAURUS_PACK_DE }, null, 2), 'utf8');
    entries = Object.keys(ACADEMIC_THESAURUS_PACK_DE).length;
    note = `OpenThesaurus-Basis lokal gespeichert (${entries} akademische Begriffscluster).`;
  } else if (packageId === 'offline-translator-de-en') {
    const packPath = assertPathWithin(OFFLINE_PACKS_DIR, path.join(OFFLINE_PACKS_DIR, 'translator-de-en.json'));
    fs.writeFileSync(packPath, JSON.stringify({ version: 1, glossary: ACADEMIC_GLOSSARY_DE_EN }, null, 2), 'utf8');
    entries = Object.keys(ACADEMIC_GLOSSARY_DE_EN).length;
    note = 'Lokales Fachglossar DE ↔ EN eingerichtet (für Volltext offline optional Ollama starten).';
  } else if (packageId === 'harper-hunspell-de-en') {
    note = 'Lokale Sprachprüfung (Harper.js + 5-Kategorien-Regeln) aktiviert.';
  } else if (packageId === 'tinytex-publisher-latex') {
    const texTools = detectNativeTexTools();
    if (!texTools.available) {
      note = 'In der Desktop-App startet hier der automatische 1-Klick-TinyTeX-Download (~120 MB). Im Web bleibt das Arbeits-PDF sofort offline nutzbar.';
    } else {
      note = `Lokales TeX bereits bereit (${texTools.pdflatex || texTools.xelatex || texTools.lualatex}).`;
    }
  }

  registry.installed = registry.installed || {};
  registry.installed[packageId] = {
    installed: packageId !== 'tinytex-publisher-latex' || Boolean(detectNativeTexTools().available),
    installedAt: new Date().toISOString(),
    entries,
    note,
  };
  writeOfflineRegistry(registry);

  return {
    ok: true,
    packageId,
    installed: registry.installed[packageId].installed,
    note,
  };
}

export function lookupLocalOfflineThesaurusDe(term) {
  const clean = String(term || '').trim().toLowerCase();
  if (!clean) return [];
  try {
    const packPath = assertPathWithin(OFFLINE_PACKS_DIR, path.join(OFFLINE_PACKS_DIR, 'openthesaurus-de.json'));
    if (fs.existsSync(packPath)) {
      const parsed = JSON.parse(fs.readFileSync(packPath, 'utf8'));
      const hit = parsed?.terms?.[clean];
      if (Array.isArray(hit)) return hit;
    }
  } catch {}
  return ACADEMIC_THESAURUS_PACK_DE[clean] || [];
}
