const STATS = [
  ["5", "Literaturdatenbanken parallel"],
  ["20+", "Verlagsvorlagen"],
  ["1 Klick", "Zitat an der Cursorposition"],
  ["100 %", "lokal möglich mit Ollama"],
];
const StatStrip = () => (
  <section className="border-y border-border bg-card/40">
    <div className="mx-auto grid max-w-7xl grid-cols-2 gap-8 px-6 py-10 md:grid-cols-4">
      {STATS.map(([n, l]) => (
        <div key={l}>
          <p className="font-serif text-4xl text-foreground">{n}</p>
          <p className="mt-1 text-sm text-muted-foreground">{l}</p>
        </div>
      ))}
    </div>
  </section>
);
export default StatStrip;
