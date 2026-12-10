import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/useAuth";

export const MuluLogo = () => (
  <Link to="/" className="flex items-center gap-2 font-serif text-xl text-foreground">
    <span className="grid h-8 w-8 place-items-center rounded-lg bg-primary text-primary-foreground font-semibold">M</span>
    MuluWrites
  </Link>
);

const MuluHeader = () => {
  const { user } = useAuth();
  return (
    <header className="fixed inset-x-0 top-0 z-50 border-b border-border/60 bg-background/70 backdrop-blur-xl">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-6">
        <MuluLogo />
        <nav className="hidden items-center gap-8 text-sm text-muted-foreground md:flex">
          <a href="#neu" className="hover:text-foreground">Neu</a>
          <a href="#funktionen" className="hover:text-foreground">Funktionen</a>
          <a href="#workflow" className="hover:text-foreground">Workflow</a>
          <a href="#fragen" className="hover:text-foreground">Fragen</a>
        </nav>
        <Button asChild size="sm" className="rounded-full">
          <Link to="/anmelden">{user ? "Zum Editor" : "Anmelden"}</Link>
        </Button>
      </div>
    </header>
  );
};
export default MuluHeader;
