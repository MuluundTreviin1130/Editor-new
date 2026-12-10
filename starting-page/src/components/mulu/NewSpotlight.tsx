import { useState } from "react";
import { BookOpenText, Columns2, Globe, ScanSearch, Wand2 } from "lucide-react";

const SYN = { stark: ["deutlich", "erheblich", "maßgeblich"], zeigt: ["belegt", "verdeutlicht", "legt nahe"] } as const;

const Thesaurus = () => {
  const [word, setWord] = useState<keyof typeof SYN>("stark");
  const [pick, setPick] = useState<string | null>(null);
  return (
    <div className="mt-5 rounded-xl bg-background/60 p-4 text-sm">
      <p>
        Die Studie{" "}
        <button onClick={() => { setWord("zeigt"); setPick(null); }} className={`rounded px-1 ${word === "zeigt" ? "bg-primary/20" : "hover:bg-muted"}`}>{word === "zeigt" && pick ? pick : "zeigt"}</button>
        , dass der Effekt{" "}
        <button onClick={() => { setWord("stark"); setPick(null); }} className={`rounded px-1 ${word === "stark" ? "bg-primary/20" : "hover:bg-muted"}`}>{word === "stark" && pick ? pick : "stark"}</button>{" "}
        ausfällt.
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        {SYN[word].map((w) => (
          <button key={w} onClick={() => setPick(w)} className="rounded-full border border-border px-3 py-1 text-xs hover:border-primary hover:text-primary">{w}</button>
        ))}
      </div>
    </div>
  );
};

const Detector = () => {
  const [on, setOn] = useState(false);
  return (
    <div className="mt-5 rounded-xl bg-background/60 p-4 text-sm">
      <p className={on ? "rounded bg-destructive/15 px-1" : ""}>Darüber hinaus ist es wichtig zu betonen, dass dieser Ansatz vielfältige Möglichkeiten eröffnet.</p>
      <div className="mt-3 flex items-center justify-between">
        <button onClick={() => setOn((v) => !v)} className="rounded-full bg-primary px-3 py-1 text-xs text-primary-foreground">{on ? "Zurücksetzen" : "Absatz prüfen"}</button>
        {on && <span className="text-xs text-muted-foreground">Auffällig · 82 % · Übergangsmuster, KI-Marker</span>}
      </div>
    </div>
  );
};

const SMALL = [
  { icon: BookOpenText, t: "Bearbeitbarer Lesemodus", d: "Alt+Umschalt+L blendet alles aus. Nur du, dein Text und eine schlanke Schnellleiste." },
  { icon: Columns2, t: "Spalten pro Abbildung", d: "Direkt auf der 2-spaltigen PDF-Seite wählen, ob eine Abbildung über eine oder beide Spalten läuft." },
  { icon: Globe, t: "Web-Recherche im eigenen Fenster", d: "Google, DuckDuckGo, Wikipedia live durchsuchen und Links als Fußnote einfügen." },
];

const NewSpotlight = () => (
  <section id="neu" className="mx-auto max-w-7xl px-6 py-28">
    <p className="text-sm uppercase tracking-widest text-primary">Neu in MuluWrites</p>
    <h2 className="mt-3 max-w-2xl font-serif text-4xl md:text-5xl">Die neuesten Werkzeuge. Probier sie gleich hier aus.</h2>
    <div className="mt-12 grid gap-5 md:grid-cols-2">
      <div className="rounded-2xl border border-border bg-card p-6">
        <Wand2 className="h-5 w-5 text-primary" />
        <h3 className="mt-4 text-xl">Kontext-Thesaurus</h3>
        <p className="mt-2 text-sm text-muted-foreground">Klick auf ein Wort: passende Synonyme, grammatisch angepasst an Kasus, Genus und Flexion.</p>
        <Thesaurus />
      </div>
      <div className="rounded-2xl border border-border bg-card p-6">
        <ScanSearch className="h-5 w-5 text-primary" />
        <h3 className="mt-4 text-xl">KI-Detektor</h3>
        <p className="mt-2 text-sm text-muted-foreground">Stylometrie markiert auffällige Absätze mit Begründung und formuliert sie auf Wunsch natürlicher.</p>
        <Detector />
      </div>
    </div>
    <div className="mt-5 grid gap-5 md:grid-cols-3">
      {SMALL.map(({ icon: I, t, d }) => (
        <div key={t} className="rounded-2xl border border-border bg-card/60 p-6 transition-colors hover:border-primary/50">
          <I className="h-5 w-5 text-primary" />
          <h3 className="mt-4">{t}</h3>
          <p className="mt-2 text-sm text-muted-foreground">{d}</p>
        </div>
      ))}
    </div>
  </section>
);
export default NewSpotlight;
