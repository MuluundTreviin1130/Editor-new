import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { DESKTOP_RELEASE_HREF, EDITOR_HREF } from "@/lib/editorLinks";

export const Logo = () => (
  <Link to="/" className="flex items-center gap-2 font-serif text-xl text-foreground">
    <span className="grid h-8 w-8 place-items-center rounded-md bg-primary font-serif text-base text-primary-foreground">4</span>
    4writing
  </Link>
);

const Header = () => {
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
          <Button asChild size="sm" variant="outline" className="hidden rounded-full sm:inline-flex">
            <a href={DESKTOP_RELEASE_HREF}>Desktop-App</a>
          </Button>
          <Button asChild size="sm" variant="outline" className="hidden rounded-full md:inline-flex">
            <a href={EDITOR_HREF}>Smartphone-App</a>
          </Button>
          <Button asChild size="sm" className="rounded-full">
            <a href={EDITOR_HREF}>Editor öffnen</a>
          </Button>
        </div>
      </div>
    </header>
  );
};
export default Header;
