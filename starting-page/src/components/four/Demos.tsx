import { useEffect, useState } from "react";
import useEmblaCarousel from "embla-carousel-react";
import { ArrowLeft, ArrowRight, BookOpen, Check, ClipboardCheck, FileText, Languages, LayoutTemplate, MessageSquare, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { MS, useReducedMotion } from "./shared";

const SCENES = [
  { label: "Stil & Klarheit", icon: Sparkles, title: "Dein Argument. Ohne die Füllwörter.", text: "Aus einer vagen Formulierung wird eine präzise Aussage. Übernimm nur, was deinen Gedanken wirklich besser ausdrückt.", tool: "Schreibprüfung", ribbon: "Überprüfen", benefit: "Gezielt überarbeiten statt den ganzen Absatz neu schreiben." },
  { label: "Literatur", icon: BookOpen, title: "Die passende Quelle. Direkt im Satz.", text: "Recherche, Zotero und Zitate gehören zum Schreiben – nicht in fünf andere Fenster. Finde eine Quelle und bring sie direkt in dein Manuskript.", tool: "Literatur suchen", ribbon: "Referenzen", benefit: "Quelle und Literaturverzeichnis bleiben zusammen." },
  { label: "Übersetzung", icon: Languages, title: "Deine Forschung spricht mehr als eine Sprache.", text: "Schreib in der Sprache, in der du denkst. Übersetze für dein Publikum, ohne Formeln, Zitate und Verweise neu einzusetzen.", tool: "Übersetzen", ribbon: "Überprüfen", benefit: "Der Inhalt wechselt die Sprache. Die Struktur bleibt." },
  { label: "Kommentar → KI", icon: MessageSquare, title: "Aus einem Kommentar wird ein nächster Schritt.", text: "Übergib einen Review-Punkt direkt an den KI-Chat. Besprich die markierte Passage im Kontext, statt alles noch einmal zu erklären.", tool: "KI-Chat", ribbon: "Überprüfen", benefit: "Weniger Kopieren. Mehr Arbeit am eigentlichen Argument." },
  { label: "Review", icon: ClipboardCheck, title: "Gutachten beantworten. Den Überblick behalten.", text: "Kommentar, Änderung und Antwort stehen nebeneinander. So wird aus vielen Review-Punkten eine nachvollziehbare Überarbeitung.", tool: "Review Studio", ribbon: "Review", benefit: "Jeder Einwand bekommt eine Passage und eine Antwort." },
  { label: "Verlagslayout", icon: LayoutTemplate, title: "Ein Manuskript. Das Format deines Ziels.", text: "Arbeite mit Original-Verlagspaketen und sieh dein Paper als PDF. Vom Journalartikel bis zum Konferenzpaper bleibt dein Inhalt im selben Projekt.", tool: "PDF-Vorschau", ribbon: "Layout", benefit: "Schreiben und Satz gehören endlich zum selben Projekt." },
  { label: "Einreichung", icon: FileText, title: "Die Deadline ist nah. Die offenen Punkte sind sichtbar.", text: "Prüfe dein Projekt nach Ziel, Artikeltyp und Phase. Hinweise führen zur betroffenen Textstelle oder zur fehlenden Datei.", tool: "Einreichungsprüfung", ribbon: "Überprüfen", benefit: "Nicht auf gut Glück einreichen. Offene Punkte gezielt klären." },
];

function EditorExample({ index }: { index: number }) {
  const scene = SCENES[index];
  const [done, setDone] = useState(false);
  const [choice, setChoice] = useState(0);
  const [model, setModel] = useState("Claude");
  const [answer, setAnswer] = useState("Vielen Dank für den Hinweis. Wir haben die Ergebnisse nach Sedimenttyp aufgeschlüsselt und Tabelle 2 ergänzt.");
  const sources = ["Microplastic degradation in marine sediments", "Sediment composition and polymer persistence"];
  const journals = ["Elsevier", "Springer Nature", "IEEE"];
  const btn = "mt-4 h-auto min-h-9 whitespace-normal rounded-md px-3 py-2 text-xs";
  return <div className="overflow-hidden rounded-lg border border-border bg-paper shadow-paper font-inter">
    <div className="flex items-center justify-between gap-3 bg-foreground px-4 py-3 text-background"><span className="text-sm font-semibold">4writing <span className="ml-3 font-normal text-background/65">manuskript.tex</span></span><span className="hidden text-xs text-background/65 sm:block">Beispielprojekt · Küstensedimente</span></div>
    <div className="flex flex-wrap gap-x-5 gap-y-2 border-b border-border bg-card px-4 py-2 text-xs text-muted-foreground">{["Datei", "Start", "Einfügen", "Referenzen", "Überprüfen", "Review", "Layout", "Ansicht"].map(t => <span key={t} className={t === scene.ribbon ? "font-semibold text-primary" : ""}>{t}</span>)}</div>
    <div className="grid lg:grid-cols-[150px_minmax(0,1fr)_300px]">
      <aside className="hidden bg-foreground p-4 text-background lg:block"><p className="text-[10px] uppercase text-background/60">Dein Projekt</p><p className="mt-5 rounded bg-background/10 p-2 text-xs">▤ Küstensedimente</p><div className="mt-5 space-y-3 text-xs text-background/70"><p>1 · Einleitung</p><p>2 · Methoden</p><p className="text-background">3 · Ergebnisse</p><p>4 · Diskussion</p></div><p className="mt-8 border-t border-background/20 pt-4 text-[10px] text-background/60">Literatur<br />Abbildungen<br />Versionen</p></aside>
      <article className="min-w-0 p-4 sm:p-7"><div className="min-h-[330px] border border-border bg-card p-5 sm:p-7"><p className="text-[10px] text-muted-foreground">{MS.authors}</p><h3 className="mt-3 font-serif text-xl leading-snug">{MS.title}</h3><p className="mt-6 text-xs font-semibold">3 · Ergebnisse</p>
        <p className="mt-4 font-serif text-base leading-relaxed">{index === 2 && done ? "Across 48 samples, the mean half-life was 3.2 years. Degradation was faster in sandy sediments than in silt." : <>Bei 48 Proben ergab sich eine mittlere Halbwertszeit von 3,2 Jahren. Der Abbau verläuft <span className={index === 0 ? "bg-accent text-primary" : ""}>{index === 0 ? done ? "deutlich" : "sehr viel" : "deutlich"}</span> schneller in sandigen Sedimenten als in Schlick{index === 1 && done && <span className="bg-accent text-primary"> {choice === 0 ? "[Wang et al., 2023]" : "[Larsen et al., 2024]"}</span>}{index === 6 && done && <span className="bg-accent text-primary"> (Tab. 2)</span>}.</>}</p>
        <p className="my-5 text-center font-serif italic">k = ln 2 / t<sub>½</sub></p>
        {index === 1 && done && <div className="border-t border-border pt-3 text-xs"><p className="font-semibold">Literaturverzeichnis</p><p className="mt-2 text-muted-foreground">{sources[choice]} · {choice === 0 ? "Wang et al. · 2023" : "Larsen et al. · 2024"}</p></div>}
        {index === 3 && <blockquote className="border-l-2 border-primary bg-paper p-3 text-xs leading-relaxed">Kommentar: „Bitte begründe den Unterschied zwischen Sand und Schlick.“</blockquote>}
        {index === 4 && <div className="border-l-2 border-primary bg-paper p-3 text-xs leading-relaxed"><span className="text-muted-foreground line-through">Der Abbau ist in allen Sedimenttypen gleich.</span><p className="mt-2 text-primary">Der Abbau ist in Sand schneller als in Schlick (Tab. 2).</p></div>}
        {index === 5 && <div className="border-t border-border pt-3"><p className="text-xs font-medium">{journals[choice]} · Beispiel-Satzspiegel</p><div className={`mt-3 grid gap-4 ${choice === 2 ? "grid-cols-2" : "grid-cols-1"}`}>{Array.from({length: choice === 2 ? 2 : 1}, (_, i) => <div key={i} className="space-y-1.5">{Array.from({length: 4}, (_, n) => <div key={n} className={`h-1 rounded bg-muted-foreground/20 ${n === 3 ? "w-2/3" : "w-full"}`} />)}</div>)}</div></div>}
      </div></article>
      <aside className="min-w-0 border-t border-border bg-card p-5 lg:border-l lg:border-t-0"><p className="flex items-center gap-2 text-sm font-semibold"><scene.icon className="h-4 w-4 text-primary" />{scene.tool}</p>
        {index === 0 && <><p className="mt-5 text-xs text-muted-foreground">Klarheit · Abschnitt 3</p><div className="mt-3 rounded border border-border p-4"><p className="text-sm">„sehr viel schneller“</p><p className="mt-3 text-xs leading-relaxed text-muted-foreground">Füllwörter reduzieren. Der Vergleich wird direkter, ohne die Aussage zu verstärken.</p><p className="mt-3 text-sm text-primary">→ deutlich schneller</p><Button className={btn} onClick={() => setDone(!done)}>{done ? "Änderung rückgängig" : "Vorschlag übernehmen"}</Button></div></>}
        {index === 1 && <><p className="mt-4 rounded border border-border bg-paper p-2 text-xs text-muted-foreground">marine sediment degradation</p><p className="mt-3 text-[10px] text-muted-foreground">OpenAlex · Crossref · Zotero</p><div className="mt-3 space-y-2">{sources.map((s,i) => <Button key={s} variant="outline" aria-pressed={choice===i} className={`h-auto w-full whitespace-normal rounded-md p-3 text-left text-xs ${choice===i ? "border-primary bg-accent" : ""}`} onClick={() => {setChoice(i);setDone(false);}}>{s}</Button>)}</div><Button className={btn} onClick={() => setDone(!done)}>{done ? "Zitat entfernen" : "Im Absatz zitieren"}</Button></>}
        {index === 2 && <><p className="mt-5 text-xs text-muted-foreground">Deutsch → Englisch</p><p className="mt-4 text-sm leading-relaxed">Formeln, Zitate und Querverweise bleiben erhalten.</p><Button className={btn} onClick={() => setDone(!done)}>{done ? "Deutsche Fassung zeigen" : "Englische Fassung anzeigen"}</Button>{done && <p className="mt-4 flex gap-2 text-xs text-primary"><Check className="h-4 w-4" />Formel unverändert</p>}</>}
        {index === 3 && <><label className="mt-4 block text-xs text-muted-foreground" htmlFor="demo-model">Dein Modell</label><select id="demo-model" value={model} onChange={e => setModel(e.target.value)} className="mt-2 w-full rounded border border-input bg-background p-2 text-xs">{["Claude", "OpenAI", "Gemini", "Ollama (lokal)"].map(m => <option key={m}>{m}</option>)}</select><Button className={btn} onClick={() => setDone(!done)}>{done ? "Beispiel zurücksetzen" : "Kommentar an KI senden"}</Button>{done && <div className="mt-4 rounded bg-paper p-3 text-xs leading-relaxed"><p className="font-medium">Beispielantwort · {model}</p><p className="mt-2">Erkläre den Einfluss der Sedimentstruktur, verknüpfe die Messwerte aus Tabelle 2 und benenne die Grenzen der Interpretation.</p></div>}<p className="mt-4 text-[11px] text-muted-foreground">Eigene API · 4writing-Kontingent · lokal mit Ollama</p></>}
        {index === 4 && <><p className="mt-4 text-xs font-medium">Gutachter 2 · Punkt 1</p><p className="mt-2 text-xs leading-relaxed">„Bitte unterscheiden Sie zwischen Sand und Schlick.“</p><label htmlFor="demo-review-answer" className="mt-4 block text-xs text-muted-foreground">Antwort an die Gutachter:innen</label><Textarea id="demo-review-answer" className="mt-2 min-h-[120px] text-xs" value={answer} onChange={e=>{setAnswer(e.target.value);setDone(false);}} /><Button className={btn} disabled={!answer.trim()} onClick={()=>setDone(!done)}>{done ? "In der Demo gespeichert · Zurücksetzen" : "Antwort übernehmen"}</Button></>}
        {index === 5 && <><p className="mt-4 text-xs text-muted-foreground">Vorlage wechseln</p><div className="mt-3 flex flex-wrap gap-2">{journals.map((j,i)=><Button key={j} size="sm" className="rounded-md px-2 text-xs" variant={choice===i?"default":"outline"} aria-pressed={choice===i} onClick={()=>setChoice(i)}>{j}</Button>)}</div><p className="mt-5 text-sm leading-relaxed">Originalpakete des Verlags einbinden. Text und PDF im selben Arbeitsbereich.</p><p className="mt-4 text-[11px] text-muted-foreground">Hier vereinfacht dargestellt. Kein echtes Verlags-PDF.</p></>}
        {index === 6 && <><p className="mt-4 text-xs text-muted-foreground">Research Article · Ersteinreichung</p><div className="mt-4 rounded border border-border p-3 text-xs"><p className="font-medium">{done ? "✓ Tabellenverweis ergänzt" : "Offen: Verweis auf Tabelle 2"}</p><p className="mt-2 leading-relaxed text-muted-foreground">Die Tabelle ist vorhanden. Im Ergebnisabsatz fehlt der verknüpfte Verweis.</p><Button className={btn} onClick={()=>setDone(!done)}>{done ? "Verweis zurücksetzen" : "Beispielverweis ergänzen"}</Button></div><p className="mt-4 text-[11px] text-muted-foreground">Illustrativer Befund, keine aktuelle Journal-Richtlinie.</p></>}
      </aside>
    </div><div className="flex flex-wrap justify-between gap-2 bg-primary px-4 py-2 text-[10px] text-primary-foreground"><span>Beispielprojekt · keine Live-Verbindung</span><span>48 Proben · Deutsch · {scene.tool}</span></div>
  </div>;
}

export default function Demos() {
  const reduced = useReducedMotion();
  const [ref, api] = useEmblaCarousel({ loop: true, duration: reduced ? 0 : 25 });
  const [active, setActive] = useState(0);
  useEffect(() => {
    if (!api) return;
    const select = () => setActive(api.selectedScrollSnap());
    select(); api.on("select", select);
    return () => { api.off("select", select); };
  }, [api]);
  return <section id="demos" className="scroll-mt-24 py-20 md:py-24" aria-label="Editor-Beispiele">
    <div className="mx-auto max-w-7xl px-6"><p className="text-sm text-primary">Nicht nur Funktionen. Fortschritt an deinem Paper.</p><div className="mt-3 flex flex-col justify-between gap-5 md:flex-row md:items-end"><h2 className="max-w-3xl font-serif text-4xl leading-tight md:text-5xl">Weniger Werkzeugwechsel.<br />Mehr fertiges Manuskript.</h2><p className="max-w-xs text-sm leading-relaxed text-muted-foreground">Sieben Aufgaben. Ein Arbeitsbereich. Erlebe die Funktionen im Look des Editors – direkt hier.</p></div>
      <div className="mt-8 flex flex-wrap gap-2" aria-label="Beispiel auswählen">{SCENES.map((s,i)=><Button key={s.label} size="sm" variant={active===i?"default":"outline"} aria-pressed={active===i} className="gap-2 text-xs" onClick={()=>api?.scrollTo(i)}><s.icon className="h-3 w-3" />{s.label}</Button>)}</div>
      <div ref={ref} className="mt-6 overflow-hidden" role="region" aria-roledescription="Karussell" aria-label="Interaktive Manuskript-Beispiele" onKeyDown={e=>{if(e.target!==e.currentTarget)return;if(e.key==="ArrowRight"){e.preventDefault();api?.scrollNext();}if(e.key==="ArrowLeft"){e.preventDefault();api?.scrollPrev();}}} tabIndex={0}>
        <div className="flex touch-pan-y">{SCENES.map((s,i)=><div key={s.label} className="min-w-0 flex-[0_0_100%] px-0.5" role="group" aria-roledescription="Beispiel" aria-label={`${i+1} von ${SCENES.length}: ${s.label}`} aria-hidden={active!==i} {...(active!==i ? {inert: ""} : {})}><div className="mb-5 grid gap-3 md:grid-cols-[1.1fr_1fr]"><h3 className="font-serif text-2xl md:text-3xl">{s.title}</h3><p className="text-sm leading-relaxed text-muted-foreground">{s.text}</p></div><EditorExample index={i}/><p className="mt-5 flex items-center gap-2 text-sm text-primary"><Check className="h-4 w-4 shrink-0" />{s.benefit}</p></div>)}</div>
      </div>
      <div className="mt-6 flex flex-wrap items-center justify-between gap-4"><p className="text-xs text-muted-foreground">Nach links oder rechts wischen · Beispiele anklicken und ausprobieren</p><div className="flex items-center gap-4"><span aria-live="polite" aria-atomic="true" className="text-xs tabular-nums text-muted-foreground">{String(active+1).padStart(2,"0")} / 07</span><Button variant="outline" size="icon" aria-label="Vorheriges Beispiel" onClick={()=>api?.scrollPrev()}><ArrowLeft /></Button><Button variant="outline" size="icon" aria-label="Nächstes Beispiel" onClick={()=>api?.scrollNext()}><ArrowRight /></Button></div></div>
      <p className="mt-4 text-[11px] text-muted-foreground">Fiktives Manuskript und illustrative Ergebnisse. Diese Beispiele ändern keine echten Dokumente und rufen keine KI auf.</p>
      <div className="mt-8">
        <Button asChild size="lg" className="rounded-full">
          <a href="/editor?from=start">Im Editor öffnen</a>
        </Button>
      </div>
    </div>
  </section>;
}
