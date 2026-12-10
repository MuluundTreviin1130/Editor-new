import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { useReducedMotion } from "./shared";

const TOOLS = [
  ["Word", 8, 14], ["Overleaf", 58, 6], ["Zotero", 30, 40], ["ChatGPT", 76, 34],
  ["DeepL", 12, 66], ["Plagiatscheck", 52, 70], ["E-Mail", 72, 82], ["Slack", 34, 86],
] as const;
const PAINS = [
  ["Kopieren, einfügen, wiederholen", "Text wandert zwischen Schreibprogramm, KI-Chat, Übersetzer und LaTeX-Editor hin und her."],
  ["Compile-Timeout kurz vor der Deadline", "Große Arbeiten sprengen Online-LaTeX-Editoren genau dann, wenn es zählt."],
  ["Wer hat was geändert?", "Versionen per Mail, Kommentare in drei Dateien, Aufgaben im Kopf."],
];

const Problem = () => {
  const reduced = useReducedMotion();
  const [together, setTogether] = useState(false);
  const [auto, setAuto] = useState(true);
  useEffect(() => {
    if (!auto || reduced) return;
    const t = setInterval(() => setTogether((v) => !v), 3800);
    return () => clearInterval(t);
  }, [auto, reduced]);
  const pick = (v: boolean) => { setAuto(false); setTogether(v); };

  return (
    <section id="problem" className="scroll-mt-24 bg-foreground py-24 text-background">
      <div className="mx-auto grid max-w-7xl gap-14 px-6 lg:grid-cols-[0.9fr_1fr] lg:items-center">
        <div>
          <p className="text-sm text-[hsl(var(--primary-soft))]">Das Problem</p>
          <h2 className="mt-3 font-serif text-4xl leading-tight md:text-5xl">Acht Werkzeuge.<br />Ein Manuskript.<br />Null Überblick.</h2>
          <p className="mt-5 max-w-md leading-relaxed text-background/70">
            Wissenschaftliches Schreiben ist heute vor allem Verwaltungsarbeit: Texte herumschieben, Formate reparieren, Versionen abgleichen. Zeit, die der Forschung fehlt.
          </p>
          <ul className="mt-8 space-y-5">
            {PAINS.map(([t, d]) => (
              <li key={t} className="border-l-2 border-[hsl(var(--primary-soft))] pl-4">
                <h3 className="font-medium">{t}</h3>
                <p className="mt-1 text-sm leading-relaxed text-background/60">{d}</p>
              </li>
            ))}
          </ul>
        </div>
        <div>
          <div role="group" aria-label="Vergleich" className="mb-4 inline-flex rounded-full border border-background/20 p-1">
            {[["Heute", false], ["Mit 4writing", true]].map(([l, v]) => (
              <Button key={String(l)} size="sm" variant="ghost" aria-pressed={together === v} onClick={() => pick(v as boolean)}
                className={`rounded-full ${together === v ? "bg-background text-foreground hover:bg-background" : "text-background/70 hover:bg-background/10 hover:text-background"}`}>
                {String(l)}
              </Button>
            ))}
          </div>
          <div className="relative aspect-[4/3] overflow-hidden rounded-xl border border-background/15 bg-background/5">
            <div className={`absolute left-1/2 top-1/2 w-[62%] -translate-x-1/2 -translate-y-1/2 rounded-lg bg-background p-4 text-foreground shadow-xl transition-all duration-700 ${together ? "scale-100 opacity-100" : "scale-90 opacity-0"}`}>
              <p className="text-xs text-muted-foreground">Ein Projekt · Doktorarbeit</p>
              <p className="mt-1 font-serif text-lg leading-snug">Alles an einem Ort</p>
              <div className="mt-3 h-24" />
            </div>
            {TOOLS.map(([name, x, y], i) => {
              const col = i % 4, row = Math.floor(i / 4);
              const left = together ? 23 + col * 14.5 : x;
              const top = together ? 52 + row * 11 : y;
              return (
                <span key={name}
                  style={{ left: `${left}%`, top: `${top}%`, transitionDelay: `${i * 40}ms`, animationDelay: `${i * 0.4}s` }}
                  className={`absolute whitespace-nowrap rounded-md border px-2.5 py-1 text-xs transition-all duration-700 ${together ? "border-primary/30 bg-accent text-accent-foreground" : "fw-drift border-background/25 bg-background/10 text-background"}`}>
                  {name}
                </span>
              );
            })}
            <p aria-live="polite" className="absolute bottom-3 left-4 text-xs text-background/60">
              {together ? "Schreiben, Literatur, KI, Layout und Team in einem Projekt." : "Durchschnittlicher Paper-Alltag: ständig zwischen Fenstern wechseln."}
            </p>
          </div>
        </div>
      </div>
    </section>
  );
};
export default Problem;
