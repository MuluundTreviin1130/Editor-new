import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, Check, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";

const STEPS = [
  { before: "Die Ergebnisse zeigen, dass die Methode", old: "sehr stark", neu: "deutlich", after: "zur Genauigkeit beiträgt.", hint: "Stil: präziser formulieren" },
  { before: "Die", old: "Künstliche Intelligenz", neu: "KI", after: "verbessert die Klassifikation signifikant.", hint: "Abkürzung bereits definiert" },
  { before: "Wie in Abb.", old: "??", neu: "3", after: "gezeigt, sinkt der Fehler um 12 %.", hint: "Querverweis \\ref{fig:fehler}" },
];

const MuluHero = () => {
  const [i, setI] = useState(0);
  const [accepted, setAccepted] = useState(false);
  const [tex, setTex] = useState(false);

  useEffect(() => {
    const t1 = setTimeout(() => setAccepted(true), 2200);
    const t2 = setTimeout(() => { setAccepted(false); setI((v) => (v + 1) % STEPS.length); }, 4200);
    return () => { clearTimeout(t1); clearTimeout(t2); };
  }, [i]);

  const s = STEPS[i];
  return (
    <section className="relative overflow-hidden pt-36 pb-24">
      <div aria-hidden className="pointer-events-none absolute left-1/2 top-0 h-[600px] w-[900px] -translate-x-1/2 rounded-full bg-glow-soft/40 blur-[140px]" />
      <div className="relative mx-auto grid max-w-7xl items-center gap-16 px-6 lg:grid-cols-2">
        <div>
          <span className="inline-flex items-center gap-2 rounded-full border border-border bg-card/60 px-3 py-1 text-xs text-muted-foreground">
            <Sparkles className="h-3.5 w-3.5 text-primary" /> Neu: KI-Detektor & Kontext-Thesaurus
          </span>
          <h1 className="mt-6 font-serif text-5xl leading-[1.05] tracking-tight md:text-7xl">
            Du denkst.<br />
            <span className="text-primary">Dein Paper</span> entsteht.
          </h1>
          <p className="mt-6 max-w-xl text-lg text-muted-foreground">
            Recherche, Schreiben, Zitieren, Prüfen und Verlagssatz in einem Editor. Mit KI an deiner Seite, mit Quellen aus fünf Datenbanken und mit Vorlagen von über 20 Verlagen.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Button asChild size="lg" className="rounded-full">
              <Link to="/anmelden">Kostenlos starten <ArrowRight className="ml-1 h-4 w-4" /></Link>
            </Button>
            <Button asChild size="lg" variant="outline" className="rounded-full bg-transparent">
              <a href="#funktionen">Funktionen entdecken</a>
            </Button>
          </div>
        </div>

        <div className="animate-mw-float">
          <div className="rounded-2xl border border-border bg-card shadow-[0_40px_120px_-40px_hsl(var(--glow)/0.5)]">
            <div className="flex items-center justify-between border-b border-border px-4 py-3">
              <div className="flex gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-muted-foreground/30" />
                <span className="h-2.5 w-2.5 rounded-full bg-muted-foreground/30" />
                <span className="h-2.5 w-2.5 rounded-full bg-muted-foreground/30" />
              </div>
              <span className="text-xs text-muted-foreground">manuskript.tex</span>
              <button
                onClick={() => setTex((v) => !v)}
                className="rounded-md px-2 py-0.5 text-[11px] text-muted-foreground hover:bg-muted"
                aria-label="Ansicht wechseln"
              >
                {tex ? "Quelltext" : "Fließtext"} ⇄
              </button>
            </div>
            <div className="min-h-[220px] p-6 text-[15px] leading-relaxed">
              <p className="mb-3 text-xs uppercase tracking-widest text-muted-foreground">3 Ergebnisse</p>
              {tex ? (
                <p className="font-mono text-[13px] text-muted-foreground">
                  {s.before} {i === 2 ? <span className="text-primary">\ref{"{fig:fehler}"}</span> : accepted ? s.neu : s.old} {s.after}
                  {i === 0 && <span className="text-mint"> \cite{"{mueller2024}"}</span>}
                </p>
              ) : (
                <p>
                  {s.before}{" "}
                  {accepted ? (
                    <span className="rounded bg-mint/15 px-1 text-mint transition-all">{s.neu}</span>
                  ) : (
                    <span className="rounded bg-primary/15 px-1 underline decoration-primary decoration-wavy underline-offset-4">{s.old}</span>
                  )}{" "}
                  {s.after}
                  <span className="ml-0.5 inline-block h-4 w-px animate-mw-blink bg-foreground align-middle" />
                </p>
              )}
              <div className={`mt-6 flex items-center justify-between rounded-xl border border-border bg-background/60 p-3 text-sm transition-opacity duration-500 ${accepted ? "opacity-50" : "opacity-100"}`}>
                <div>
                  <p className="text-xs text-muted-foreground">{s.hint}</p>
                  <p><span className="line-through text-muted-foreground">{s.old}</span> → <span className="text-mint">{s.neu}</span></p>
                </div>
                <span className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs ${accepted ? "bg-mint/20 text-mint" : "bg-primary text-primary-foreground"}`}>
                  <Check className="h-3 w-3" /> {accepted ? "Übernommen" : "Übernehmen"}
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
export default MuluHero;
