import { useState } from "react";
import { Link } from "react-router-dom";
import { Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EDITOR_HREF } from "@/lib/editorLinks";
import { DownloadDialog } from "./DownloadDialog";

export const Logo = () => (
  <Link to="/" className="flex items-center gap-2 font-serif text-xl text-foreground">
    <span className="grid h-8 w-8 place-items-center rounded-md bg-primary font-serif text-base text-primary-foreground">4</span>
    4writing
  </Link>
);

const Header = () => {
  const [downloadOpen, setDownloadOpen] = useState(false);
  return (
    <header className="fixed inset-x-0 top-0 z-50 border-b border-border bg-background/85 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-6">
        <Logo />
        <nav className="hidden items-center gap-8 text-sm text-muted-foreground md:flex">
          <a href="#demos" className="hover:text-foreground">Ausprobieren</a>
          <a href="#funktionen" className="hover:text-foreground">Funktionen</a>
          <a href="#anbindungen" className="hover:text-foreground">Anbindungen</a>
          <a href="#ablauf" className="hover:text-foreground">Ablauf</a>
          <a href="#fragen" className="hover:text-foreground">Fragen</a>
        </nav>
        <div className="flex items-center gap-2">
          <Button size="sm" variant="outline" className="rounded-full" onClick={() => setDownloadOpen(true)}>
            <Download className="mr-1.5 h-3.5 w-3.5" />
            Download
          </Button>
          <Button asChild size="sm" className="rounded-full">
            <a href={EDITOR_HREF}>Editor öffnen</a>
          </Button>
        </div>
      </div>
      <DownloadDialog open={downloadOpen} onOpenChange={setDownloadOpen} />
    </header>
  );
};
export default Header;
