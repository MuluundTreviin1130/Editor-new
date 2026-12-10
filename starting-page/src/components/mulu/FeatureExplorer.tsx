import { useState } from "react";
import { useSearchParams } from "react-router-dom";
import { BookMarked, Bot, Cloud, FileText, LayoutTemplate, MessagesSquare, SpellCheck } from "lucide-react";

type Area = { id: string; icon: typeof FileText; label: string; title: string; text: string; points: string[]; Demo: () => JSX.Element };

const AbbrDemo = () => {
  const [fixed, setFixed] = useState(false);
  return (
    <div className="space-y-3 text-sm">
      <p>Wir nutzen <b>Large Language Models (LLM)</b> zur Analyse.</p>
      <p>Anschließend werden {fixed ? <span className="rounded bg-mint/15 px-1 text-mint">LLM</span> : <span className="rounded bg-primary/15 px-1 underline decoration-wavy decoration-primary underline-offset-4">Large Language Models</span>} verglichen.</p>
      <button onClick={() => setFixed((v) => !v)} className="rounded-full bg-primary px-3 py-1 text-xs text-primary-foreground">{fixed ? "Rückgängig" : "Überall kürzen"}</button>
    </div>
  );
};

const ColumnsDemo = () => {
  const [two, setTwo] = useState(true);
  const [wide, setWide] = useState(false);
  return (
    <div className="text-sm">
      <div className="mb-3 flex gap-2 text-xs">
        <button onClick={() => setTwo(false)} className={`rounded-full px-3 py-1 ${!two ? "bg-primary text-primary-foreground" : "border border-border"}`}>1-spaltig</button>
        <button onClick={() => setTwo(true)} className={`rounded-full px-3 py-1 ${two ? "bg-primary text-primary-foreground" : "border border-border"}`}>2-spaltig</button>
        {two && <button onClick={() => setWide((v) => !v)} className="rounded-full border border-border px-3 py-1">Abb.: {wide ? "figure*" : "figure"}</button>}
      </div>
      <div className="mx-auto aspect-[1/1.2] max-w-[220px] rounded bg-foreground/90 p-3">
        <div className={`grid h-full gap-2 ${two ? "grid-cols-2" : "grid-cols-1"}`}>
          {[0, 1].slice(0, two ? 2 : 1).map((c) => (
            <div key={c} className="space-y-1">
              {Array.from({ length: 4 }).map((_, k) => <div key={k} className="h-1 rounded bg-background/30" />)}
              {c === 0 && <div className={`my-2 h-10 rounded bg-primary/70 ${two && wide ? "w-[calc(200%+0.5rem)]" : "w-full"}`} />}
              {Array.from({ length: 8 }).map((_, k) => <div key={k} className="h-1 rounded bg-background/30" />)}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

const DBS = ["OpenAlex", "Crossref", "Semantic Scholar", "Europe PMC", "arXiv"];
const SearchDemo = () => {
  const [on, setOn] = useState<string[]>(DBS);
  const [cited, setCited] = useState(false);
  return (
    <div className="space-y-3 text-sm">
      <div className="rounded-lg border border-border bg-background/60 px-3 py-2 text-muted-foreground">transformer protein folding</div>
      <div className="flex flex-wrap gap-1.5">
        {DBS.map((d) => (
          <button key={d} onClick={() => setOn((v) => (v.includes(d) ? v.filter((x) => x !== d) : [...v, d]))} className={`rounded-full px-2.5 py-0.5 text-xs ${on.includes(d) ? "bg-primary/20 text-primary" : "border border-border text-muted-foreground"}`}>{d}</button>
        ))}
      </div>
      <div className="rounded-lg border border-border p-3">
        <p className="font-medium">Highly accurate protein structure prediction</p>
        <p className="text-xs text-muted-foreground">Jumper et al. · Nature · 2021 · Open Access · {on.length * 1240} Treffer</p>
        <div className="mt-2 flex gap-2 text-xs">
          <button onClick={() => setCited(true)} className="rounded-full bg-primary px-3 py-1 text-primary-foreground">{cited ? "\\cite{jumper2021} eingefügt" : "Zitieren"}</button>
          <span className="rounded-full border border-border px-3 py-1">In .bib</span>
          <span className="rounded-full border border-border px-3 py-1">→ Zotero</span>
        </div>
      </div>
    </div>
  );
};

const CheckDemo = () => {
  const [ok, setOk] = useState(false);
  return (
    <div className="space-y-3 text-sm">
      <p>Die Daten {ok ? <span className="text-mint">wurden</span> : <span className="rounded bg-destructive/20 px-1">wurde</span>} sorgfältig erhoben.</p>
      <p className="text-xs text-muted-foreground">Nur das betroffene Wort, nicht der ganze Satz.</p>
      <button onClick={() => setOk((v) => !v)} className="rounded-full bg-primary px-3 py-1 text-xs text-primary-foreground">{ok ? "Rückgängig" : "„wurden“ übernehmen"}</button>
    </div>
  );
};

const MODELS = ["Gemini Flash", "OpenAI", "Claude", "Eigener Endpunkt", "Ollama (lokal)"];
const ModelDemo = () => {
  const [m, setM] = useState(MODELS[0]);
  return (
    <div className="space-y-3 text-sm">
      <div className="flex flex-wrap gap-1.5">
        {MODELS.map((x) => <button key={x} onClick={() => setM(x)} className={`rounded-full px-2.5 py-0.5 text-xs ${m === x ? "bg-primary text-primary-foreground" : "border border-border"}`}>{x}</button>)}
      </div>
      <div className="rounded-lg border border-border bg-background/60 p-3 text-xs">
        <p className="text-muted-foreground">Text generieren · 250 Wörter · Deutsch</p>
        <p className="mt-1">„Diskussion: Einordnung der Ergebnisse in den aktuellen Forschungsstand …“</p>
        <p className="mt-2 text-mint">{m === "Ollama (lokal)" ? "Läuft auf deinem Rechner. Nichts verlässt dein Gerät." : `Erzeugt mit ${m}`}</p>
      </div>
    </div>
  );
};

const COMMENTS = [{ t: "Quelle für diese Zahl?", done: false }, { t: "Abschnitt 2 kürzen", done: true }, { t: "Abb. 3 Achsen beschriften", done: false }];
const CommentDemo = () => {
  const [f, setF] = useState<"Alle" | "Offen" | "Erledigt">("Alle");
  const list = COMMENTS.filter((c) => f === "Alle" || (f === "Erledigt") === c.done);
  return (
    <div className="space-y-3 text-sm">
      <div className="flex gap-1.5 text-xs">
        {(["Alle", "Offen", "Erledigt"] as const).map((x) => <button key={x} onClick={() => setF(x)} className={`rounded-full px-3 py-1 ${f === x ? "bg-primary text-primary-foreground" : "border border-border"}`}>{x}</button>)}
      </div>
      {list.map((c) => (
        <div key={c.t} className="flex items-center justify-between rounded-lg border border-border p-2.5 text-xs">
          <span className={c.done ? "text-muted-foreground line-through" : ""}>{c.t}</span>
          <span className="text-muted-foreground">{c.done ? "erledigt" : "→ Todoist · An KI senden"}</span>
        </div>
      ))}
    </div>
  );
};

const FORMATS = [".docx", ".tex + .bib", "PDF", "Projekt-ZIP"];
const ExportDemo = () => {
  const [x, setX] = useState<string | null>(null);
  return (
    <div className="space-y-3 text-sm">
      <div className="grid grid-cols-2 gap-2">
        {FORMATS.map((f) => <button key={f} onClick={() => setX(f)} className={`rounded-lg border p-3 text-left ${x === f ? "border-primary bg-primary/10" : "border-border"}`}>{f}</button>)}
      </div>
      <p className="text-xs text-muted-foreground">{x ? `manuskript${x.startsWith(".") ? x.split(" ")[0] : x === "PDF" ? ".pdf" : ".zip"} bereit · Version in GitHub gesichert` : "Format wählen"}</p>
    </div>
  );
};

const AREAS: Area[] = [
  { id: "schreiben", icon: FileText, label: "Schreiben", title: "Schreiben wie in Word. Gespeichert als sauberes LaTeX.", text: "Formeln, Tabellen, Abbildungen, Querverweise und Zitate erscheinen gerendert im Fließtext. Wer will, schaut in den Quelltext.", points: ["Bearbeitbarer Lesemodus", "Gliederung, Fußnoten, Titelblatt mit ORCID-/ROR-Suche", "Ausfüllhilfe mit Strg+Leertaste", "Abkürzungen automatisch konsistent halten", "Live-Wortzähler für Abstract und Haupttext"], Demo: AbbrDemo },
  { id: "layout", icon: LayoutTemplate, label: "Layout & Verlage", title: "Über 20 Verlagsvorlagen. Oder deine eigene.", text: "Elsevier, IEEE, Springer Nature, ACM, MDPI, Wiley und mehr. Lade auch das Original-Paket des Verlags hoch und schreib direkt darauf weiter.", points: ["Echte A4-PDF-Kompilierung mit Build-Protokoll", "1- oder 2-spaltig nur fürs PDF", "Spalten pro Abbildung und Tabelle wählen", "Gemeinsamer und separater Zoom ohne Überlappung"], Demo: ColumnsDemo },
  { id: "recherche", icon: BookMarked, label: "Recherche & Zitate", title: "Fünf Datenbanken. Ein Klick zum Zitat.", text: "Suche parallel in OpenAlex, Crossref, Semantic Scholar, Europe PMC und arXiv. Filtere, öffne Open-Access-PDFs und zitiere direkt an der Cursorposition.", points: ["Zotero verbinden, DOI- und arXiv-Import", "BibTeX-Import mit Duplikatprüfung", "Zitierstile wie IEEE, APA, Elsevier", "Web-Recherche mit 1-Klick-Fußnote"], Demo: SearchDemo },
  { id: "pruefen", icon: SpellCheck, label: "Prüfen & Stil", title: "Prüft dein Paper, bevor es die Gutachter tun.", text: "Wortgenaue Schreibprüfung mit akademischen Stilregeln, ein grammatisch korrekter Thesaurus, Übersetzung mit Schutz aller LaTeX-Befehle und ein KI-Detektor.", points: ["Überlange und schwer lesbare Sätze markieren", "Stelle prüfen: Klarheit, Kürze, Ton", "Übersetzen inkl. Simultan-Modus", "Quellen per DOI, Crossref und OpenAlex verifizieren"], Demo: CheckDemo },
  { id: "ki", icon: Bot, label: "KI-Assistenten", title: "Deine KI. Dein Modell. Auch komplett lokal.", text: "Gemini, OpenAI, Claude, eigene Endpunkte oder Ollama auf deinem Rechner. Generiere ganze Abschnitte oder chatte mit markierten Textstellen.", points: ["Text generieren nach Kernaussage und Wortzahl", "KI-Chat in der Seitenleiste", "Review-Kommentare per „An KI senden“", "LaTeX-Anker bleiben immer erhalten"], Demo: ModelDemo },
  { id: "team", icon: MessagesSquare, label: "Zusammenarbeit", title: "Review ohne E-Mail-Pingpong.", text: "Kommentare direkt an Textstellen, Threads, Änderungsverfolgung und Aufgaben, die sich mit deinem Team-Werkzeug synchronisieren.", points: ["Track Changes annehmen oder ablehnen", "Kommentare in Aufgaben umwandeln", "Slack-Benachrichtigungen", "Todoist-Sync für offene Review-Punkte"], Demo: CommentDemo },
  { id: "cloud", icon: Cloud, label: "Cloud & Export", title: "Rein mit .docx. Raus in jedem Format.", text: "Word-Dateien öffnen und konvertieren, mit GitHub versionieren und als Word, LaTeX, PDF oder Projekt-ZIP exportieren.", points: ["Automatisches Speichern und Entwurfs-Historie", "GitHub-Sync und Versionierung", "API-Schlüssel nur serverseitig", "Geschützte Dateipfade, geprüfte Links"], Demo: ExportDemo },
];

const FeatureExplorer = () => {
  const [params, setParams] = useSearchParams();
  const active = AREAS.find((a) => a.id === params.get("bereich")) ?? AREAS[0];
  const select = (id: string) => { const p = new URLSearchParams(params); p.set("bereich", id); setParams(p, { replace: true, preventScrollReset: true }); };
  const { Demo } = active;
  return (
    <section id="funktionen" className="mx-auto max-w-7xl px-6 py-28">
      <p className="text-sm uppercase tracking-widest text-primary">Alle Funktionen</p>
      <h2 className="mt-3 max-w-3xl font-serif text-4xl md:text-5xl">Ein Editor für den ganzen Weg vom Entwurf bis zur Einreichung.</h2>
      <div className="mt-12 flex gap-2 overflow-x-auto pb-2">
        {AREAS.map(({ id, icon: I, label }) => (
          <button key={id} onClick={() => select(id)} className={`flex shrink-0 items-center gap-2 rounded-full px-4 py-2 text-sm transition-colors ${active.id === id ? "bg-primary text-primary-foreground" : "border border-border text-muted-foreground hover:text-foreground"}`}>
            <I className="h-4 w-4" /> {label}
          </button>
        ))}
      </div>
      <div key={active.id} className="mt-8 grid gap-8 rounded-3xl border border-border bg-card p-8 animate-fade-in lg:grid-cols-2 lg:p-12">
        <div>
          <h3 className="font-serif text-3xl">{active.title}</h3>
          <p className="mt-4 text-muted-foreground">{active.text}</p>
          <ul className="mt-6 space-y-2.5">
            {active.points.map((p) => (
              <li key={p} className="flex gap-3 text-sm"><span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-primary" />{p}</li>
            ))}
          </ul>
        </div>
        <div className="rounded-2xl border border-border bg-background/60 p-6">
          <p className="mb-4 text-xs uppercase tracking-widest text-muted-foreground">Probier's aus</p>
          <Demo />
        </div>
      </div>
    </section>
  );
};
export default FeatureExplorer;
