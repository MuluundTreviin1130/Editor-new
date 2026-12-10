import { useState } from "react";
const ITEMS = [
  ["Layout ohne LaTeX-Code", "Schreib ganz normal im Fließtext. 4writing setzt das PDF mit den Originalvorlagen von praktisch allen Verlagen und Konferenzen. Kein Compile-Timeout, egal wie groß das Dokument ist."],
  ["Zusammenarbeiten in Echtzeit", "Aufgaben verteilen, kommentieren, chatten und live sehen, wer woran arbeitet. Mit Slack und Todo-Apps verbunden, jede Version nachvollziehbar."],
  ["Literatur ohne Umwege", "Alle relevanten Fachdatenbanken durchsuchen, Literaturverwaltung verbinden, direkt zitieren und per KI passende Quellen zu einer Aussage finden."],
  ["Sprache auf Publikationsniveau", "Stil, Konsistenz und Klarheit prüfen, simultan in jede Sprache übersetzen, British und American English per Klick angleichen, Diktat und Thesaurus."],
  ["Deine KI, deine Wahl", "Argumente hinterfragen, Reviewer simulieren, Journal-Vorgaben, Fakten und Plagiate prüfen. Mit praktisch allen Modellen oder lokal über Ollama."],
  ["Fair abgerechnet", "Pay as you go in Echtzeit oder ein Abo mit Kontingent. Alles transparent, synchronisiert mit der Cloud deiner Wahl."],
];
const Usp = () => {
  const [a, setA] = useState(0);
  return (
    <section id="usp" className="scroll-mt-24 bg-primary py-24 text-primary-foreground">
      <div className="mx-auto max-w-7xl px-6">
        <p className="text-sm text-primary-foreground/70">Die Lösung</p>
        <h2 className="mt-3 max-w-3xl font-serif text-4xl leading-tight md:text-5xl">Ein Projekt. Der ganze Weg.</h2>
        <p className="mt-5 max-w-2xl leading-relaxed text-primary-foreground/80">Ob Masterarbeit, Paper oder Dissertation: Der gesamte Workflow des wissenschaftlichen Schreibens bleibt auf einer Oberfläche. Mehr Raum für Forschung, weniger Herumschieben.</p>
        <div className="mt-12 grid gap-3 md:grid-cols-3">
          {ITEMS.map(([t, d], k) => (
            <button key={t} type="button" onMouseEnter={() => setA(k)} onFocus={() => setA(k)} onClick={() => setA(k)} aria-expanded={a === k}
              className={`rounded-xl border p-6 text-left transition-all duration-300 ${a === k ? "border-primary-foreground bg-primary-foreground text-foreground md:-translate-y-1 shadow-lg" : "border-primary-foreground/25 hover:border-primary-foreground/60"}`}>
              <span className={`font-serif text-sm ${a === k ? "text-primary" : "text-primary-foreground/60"}`}>0{k + 1}</span>
              <h3 className="mt-2 font-serif text-xl leading-snug">{t}</h3>
              <p className={`mt-3 text-sm leading-relaxed ${a === k ? "text-muted-foreground" : "text-primary-foreground/75"}`}>{d}</p>
            </button>
          ))}
        </div>
      </div>
    </section>
  );
};
export default Usp;
