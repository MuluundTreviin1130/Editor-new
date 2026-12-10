import { Link } from "react-router-dom";
import { ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { MuluLogo } from "./MuluHeader";

const STEPS = [
  ["Recherchieren", "Literatur aus fünf Datenbanken und dem Web, direkt in deine .bib."],
  ["Schreiben", "Fließtext mit Formeln, Abbildungen und Querverweisen. KI hilft, wenn du willst."],
  ["Prüfen", "Schreibprüfung, Stil, Thesaurus, KI-Detektor und Quellen-Check."],
  ["Abstimmen", "Kommentare, Track Changes und Aufgaben mit deinem Team."],
  ["Einreichen", "Verlagsvorlage wählen, PDF kompilieren, exportieren."],
];

export const Workflow = () => (
  <section id="workflow" className="border-y border-border bg-card/40">
    <div className="mx-auto max-w-7xl px-6 py-28">
      <p className="text-sm uppercase tracking-widest text-primary">Workflow</p>
      <h2 className="mt-3 font-serif text-4xl md:text-5xl">Fünf Schritte. Ein Werkzeug.</h2>
      <ol className="mt-14 grid gap-6 md:grid-cols-5">
        {STEPS.map(([t, d], i) => (
          <li key={t} className="relative">
            <div className="flex items-center gap-3">
              <span className="grid h-9 w-9 place-items-center rounded-full border border-primary/50 font-serif text-primary">{i + 1}</span>
              {i < STEPS.length - 1 && <span className="hidden h-px flex-1 bg-gradient-to-r from-primary/50 to-transparent md:block" />}
            </div>
            <h3 className="mt-4 text-lg">{t}</h3>
            <p className="mt-2 text-sm text-muted-foreground">{d}</p>
          </li>
        ))}
      </ol>
    </div>
  </section>
);

const FAQ = [
  ["Brauche ich LaTeX-Kenntnisse?", "Nein. Du schreibst im Fließtext wie in Word. MuluWrites speichert im Hintergrund sauberes LaTeX, das du jederzeit ansehen kannst."],
  ["Kann ich meine bestehenden Word-Dateien nutzen?", "Ja. Öffne .docx-Dateien und konvertiere sie. Exportieren kannst du wieder als Word, LaTeX, PDF oder Projekt-ZIP."],
  ["Was passiert mit meinen Daten?", "API-Schlüssel bleiben serverseitig. Wer maximale Vertraulichkeit braucht, nutzt ein lokales Modell über Ollama. Dann verlässt kein Text deinen Rechner."],
  ["Funktioniert das mit der Vorlage meines Journals?", "Über 20 Verlagsvorlagen sind eingebaut. Zusätzlich kannst du das Original-Paket deines Verlags als .zip, .tex oder .cls hochladen."],
  ["Kann ich mit meinem Team arbeiten?", "Ja. Lade dein Team ein, kommentiere an Textstellen, verfolge Änderungen und synchronisiere Aufgaben mit Todoist oder Benachrichtigungen mit Slack."],
];

export const Faq = () => (
  <section id="fragen" className="mx-auto max-w-3xl px-6 py-28">
    <h2 className="font-serif text-4xl md:text-5xl">Häufige Fragen</h2>
    <Accordion type="single" collapsible className="mt-10">
      {FAQ.map(([q, a]) => (
        <AccordionItem key={q} value={q} className="border-border">
          <AccordionTrigger className="text-left text-lg hover:no-underline">{q}</AccordionTrigger>
          <AccordionContent className="text-muted-foreground">{a}</AccordionContent>
        </AccordionItem>
      ))}
    </Accordion>
  </section>
);

export const FinalCta = () => (
  <section className="px-6 pb-28">
    <div className="relative mx-auto max-w-5xl overflow-hidden rounded-3xl border border-border bg-card px-8 py-20 text-center">
      <div aria-hidden className="pointer-events-none absolute inset-x-0 -top-40 mx-auto h-80 w-[600px] rounded-full bg-glow-soft/60 blur-[120px]" />
      <h2 className="relative font-serif text-4xl md:text-6xl">Dein nächstes Paper<br />beginnt hier.</h2>
      <Button asChild size="lg" className="relative mt-10 rounded-full">
        <Link to="/anmelden">Kostenlos anmelden <ArrowRight className="ml-1 h-4 w-4" /></Link>
      </Button>
    </div>
  </section>
);

export const MuluFooter = () => (
  <footer className="border-t border-border">
    <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-4 px-6 py-10 text-sm text-muted-foreground md:flex-row">
      <MuluLogo />
      <p>© {new Date().getFullYear()} MuluWrites</p>
    </div>
  </footer>
);
