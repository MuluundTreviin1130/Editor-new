import { useEffect, useState } from "react";
import { ArrowDown, BookOpen, MessageSquare, Sparkles, ClipboardCheck, Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EDITOR_HREF } from "@/lib/editorLinks";
import { MS, useReducedMotion } from "./shared";
import { DownloadDialog } from "./DownloadDialog";

const SCENES = [
  { label: "Zitat", icon: BookOpen },
  { label: "Kommentar", icon: MessageSquare },
  { label: "KI-Rückfrage", icon: Sparkles },
  { label: "Gutachten", icon: ClipboardCheck },
];

const Hero = () => {
  const reduced = useReducedMotion();
  const [i, setI] = useState(0);
  const [auto, setAuto] = useState(true);
  const [downloadOpen, setDownloadOpen] = useState(false);
  useEffect(() => {
    if (reduced || !auto) return;
    const t = setInterval(() => setI((v) => (v + 1) % 4), 4200);
    return () => clearInterval(t);
  }, [reduced, auto]);

  return (
    <section className="relative pt-32 pb-24">
      <div className="mx-auto grid max-w-7xl items-center gap-16 px-6 lg:grid-cols-[1.05fr_1fr]">
        <div>
          <p className="text-sm tracking-wide text-primary">Für Journals, Konferenzen, Master- und Doktorarbeiten</p>
          <h1 className="mt-5 font-serif text-5xl leading-[1.04] md:text-7xl">
            Du denkst.<br /><em className="text-primary">Dein Paper</em> entsteht.
          </h1>
          <p className="mt-7 max-w-xl text-lg leading-relaxed text-muted-foreground">
            Von der ersten Idee bis zur Wiedereinreichung bleibt dein gesamter wissenschaftlicher Workflow in einem Projekt. KI hilft dir, Argumente zu hinterfragen, Gedanken zu formulieren und dein Manuskript zu überarbeiten.
          </p>
          <div className="mt-9 flex flex-wrap gap-3">
            <Button asChild size="lg" className="rounded-full">
              <a href={EDITOR_HREF}>Editor öffnen</a>
            </Button>
            <Button asChild size="lg" variant="outline" className="rounded-full">
              <a href="#demos">Manuskript-Demo ansehen <ArrowDown className="ml-1 h-4 w-4" /></a>
            </Button>
            <Button size="lg" variant="outline" className="rounded-full" onClick={() => setDownloadOpen(true)}>
              <Download className="mr-1.5 h-4 w-4" />
              Download
            </Button>
          </div>
          <DownloadDialog open={downloadOpen} onOpenChange={setDownloadOpen} />
        </div>

        <div className={reduced ? "" : "animate-mw-float"}>
          <div className="rounded-lg border border-border bg-card shadow-paper">
            <div className="flex items-center justify-between border-b border-border px-5 py-3 text-xs text-muted-foreground">
              <span>manuskript · Entwurf 3</span>
              <span>Berger et al.</span>
            </div>
            <div className="grid grid-rows-[auto_140px] gap-5 p-5 sm:grid-cols-[1fr_150px] sm:grid-rows-1 sm:min-h-[430px] xl:grid-cols-[1fr_190px]">
              <article className="text-[14px] leading-relaxed">
                <h3 className="font-serif text-lg leading-snug">{MS.title}</h3>
                <p className="mt-1 text-xs text-muted-foreground">{MS.authors}</p>
                <p className="mt-4">
                  Die Abbaurate folgt einer Kinetik erster Ordnung
                  {i === 0 && <span key="c" className="animate-fade-in text-primary"> [Wang et al., 2023]</span>}.
                </p>
                <p className={`my-3 rounded px-2 py-2 text-center font-serif italic ${i === 1 ? "bg-accent ring-1 ring-primary/40" : "bg-paper"}`}>
                  k = ln 2 / t<sub>½</sub>
                </p>
                <p>
                  Bei 48 Proben ergab sich eine mittlere Halbwertszeit von 3,2 Jahren.{" "}
                  <span className={i === 2 ? "bg-accent underline decoration-primary underline-offset-4" : ""}>
                    {i === 3 ? "Der Abbau verläuft in sandigen Sedimenten signifikant schneller (p < 0,01)." : "Damit ist der Abbau in allen Sedimenttypen gleich."}
                  </span>
                </p>
              </article>
              <aside key={i} className="animate-fade-in self-start rounded-lg border border-border bg-paper p-3 text-xs leading-relaxed">
                {i === 0 && (<><p className="font-medium">Quelle eingefügt</p><p className="mt-1 text-muted-foreground">Wang, Y. et al. (2023). Marine Pollution Bulletin, 189.</p></>)}
                {i === 1 && (<><p className="font-medium">A. Okafor</p><p className="mt-1 text-muted-foreground">Sollten wir t½ hier für Sand und Schlick getrennt angeben?</p></>)}
                {i === 2 && (<><p className="font-medium text-primary">KI</p><p className="mt-1">Welche Ergebnisse stützen diese Schlussfolgerung?</p></>)}
                {i === 3 && (<><p className="font-medium">Gutachter 2, Punkt 3</p><p className="mt-1 text-muted-foreground">„Sedimenttypen werden nicht unterschieden.“</p><p className="mt-2 border-t border-border pt-2">Antwort: Wir berichten nun getrennte Raten (Tab. 2).</p></>)}
              </aside>
            </div>
            <div className="flex gap-1 border-t border-border p-2" role="tablist" aria-label="Szenen">
              {SCENES.map((s, k) => (
                <Button variant="ghost" key={s.label} role="tab" aria-selected={i === k} onClick={() => { setI(k); setAuto(false); }}
                  className={`h-9 min-w-0 flex-1 flex-col gap-0.5 rounded-md px-1 py-1 text-[10px] sm:flex-row sm:gap-1.5 sm:text-xs ${i === k ? "bg-accent text-accent-foreground" : "text-muted-foreground hover:bg-muted"}`}>
                  <s.icon className="h-3.5 w-3.5" />{s.label}
                </Button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
export default Hero;
