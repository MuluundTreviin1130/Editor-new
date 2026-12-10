import { useState } from "react";
import { Link } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Logo } from "@/components/four/Header";

const Anmelden = () => {
  const { user, signOut, isLoading } = useAuth();
  const [mode, setMode] = useState<"login" | "signup">("signup");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true); setMsg(null);
    const { error } = mode === "signup"
      ? await supabase.auth.signUp({ email, password, options: { emailRedirectTo: `${window.location.origin}/anmelden` } })
      : await supabase.auth.signInWithPassword({ email, password });
    setBusy(false);
    if (error) setMsg(error.message);
    else if (mode === "signup") setMsg("Fast geschafft: Bitte bestätige deine E-Mail-Adresse über den Link in deinem Postfach.");
  };

  return (
    <div className="fourwriting grid min-h-dvh place-items-center bg-background px-6 font-sans text-foreground">
      <div className="w-full max-w-sm">
        <div className="mb-10 flex justify-center"><Logo /></div>
        <div className="rounded-2xl border border-border bg-card p-8">
          {isLoading ? null : user ? (
            <div className="text-center">
              <h1 className="font-serif text-2xl">Willkommen zurück</h1>
              <p className="mt-2 text-sm text-muted-foreground">Angemeldet als {user.email}</p>
              <Button asChild className="mt-6 w-full rounded-full"><a href="/editor?from=start">Zum Editor</a></Button>
              <button onClick={signOut} className="mt-4 text-sm text-muted-foreground hover:text-foreground">Abmelden</button>
            </div>
          ) : (
            <form onSubmit={submit} className="space-y-4">
              <h1 className="font-serif text-2xl">{mode === "signup" ? "Konto erstellen" : "Anmelden"}</h1>
              <div className="space-y-2">
                <Label htmlFor="email">E-Mail</Label>
                <Input id="email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="pw">Passwort</Label>
                <Input id="pw" type="password" required minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} />
              </div>
              {msg && <p className="text-sm text-muted-foreground">{msg}</p>}
              <Button type="submit" disabled={busy} className="w-full rounded-full">{mode === "signup" ? "Registrieren" : "Anmelden"}</Button>
              <button type="button" onClick={() => setMode(mode === "signup" ? "login" : "signup")} className="w-full text-center text-sm text-muted-foreground hover:text-foreground">
                {mode === "signup" ? "Schon ein Konto? Anmelden" : "Neu hier? Konto erstellen"}
              </button>
              <Button asChild variant="outline" className="w-full rounded-full">
                <a href="/editor?from=start">Ohne Konto im Editor weiter</a>
              </Button>
            </form>
          )}
        </div>
        <Link to="/" className="mt-6 block text-center text-sm text-muted-foreground hover:text-foreground">← Zur Startseite</Link>
      </div>
    </div>
  );
};
export default Anmelden;
