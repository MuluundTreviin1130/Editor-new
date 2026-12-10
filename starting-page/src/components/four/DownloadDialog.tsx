import { useEffect, useState } from "react";
import { Download, Laptop, Smartphone, CheckCircle2, ExternalLink, Loader2 } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { DESKTOP_RELEASE_HREF, EDITOR_HREF } from "@/lib/editorLinks";

type DesktopItem = {
  id: string;
  name: string;
  arch: string;
  packageLabel: string;
  downloadUrl: string;
  starterZipUrl: string;
  directInstaller: boolean;
  filename: string;
  requirements: string;
};

type MobileItem = {
  id: string;
  name: string;
  mode: string;
  packageLabel: string;
  downloadUrl?: string;
  actionUrl: string;
  filename?: string;
  steps: string[];
};

type Catalog = {
  version: string;
  releaseUrl: string;
  desktop: DesktopItem[];
  mobile: MobileItem[];
};

const FALLBACK_CATALOG: Catalog = {
  version: "v1.0.0",
  releaseUrl: DESKTOP_RELEASE_HREF,
  desktop: [
    {
      id: "macos",
      name: "macOS",
      arch: "Apple Silicon (M1–M4) & Intel",
      packageLabel: "Desktop-Paket (.zip · 1-Klick-Start)",
      downloadUrl: "/api/downloads/package/macos",
      starterZipUrl: "/api/downloads/package/macos",
      directInstaller: false,
      filename: "4writing-desktop-macos.zip",
      requirements: "ZIP entpacken und „Start-4writing.command“ doppelklicken (Node.js 20+ erforderlich).",
    },
    {
      id: "windows",
      name: "Windows",
      arch: "Windows 10 / 11 (64-Bit)",
      packageLabel: "Desktop-Paket (.zip · 1-Klick-Start)",
      downloadUrl: "/api/downloads/package/windows",
      starterZipUrl: "/api/downloads/package/windows",
      directInstaller: false,
      filename: "4writing-desktop-windows.zip",
      requirements: "ZIP entpacken und „Start-4writing.bat“ doppelklicken (Node.js 20+ erforderlich).",
    },
    {
      id: "linux",
      name: "Linux",
      arch: "Ubuntu, Debian, Fedora, Arch",
      packageLabel: "Desktop-Paket (.zip · Startskript)",
      downloadUrl: "/api/downloads/package/linux",
      starterZipUrl: "/api/downloads/package/linux",
      directInstaller: false,
      filename: "4writing-desktop-linux.zip",
      requirements: "ZIP entpacken und „./start-4writing.sh“ ausführen (Node.js 20+ erforderlich).",
    },
  ],
  mobile: [
    {
      id: "ios",
      name: "iOS (iPhone & iPad)",
      mode: "pwa",
      packageLabel: "Web-App installieren (PWA)",
      actionUrl: EDITOR_HREF,
      steps: [
        "Öffne 4writing in Safari auf iPhone oder iPad.",
        "Tippe auf das Teilen-Symbol und wähle „Zum Home-Bildschirm“.",
        "Nutze 4writing im Vollbildmodus mit Touch-Leiste und Offline-Speicher.",
      ],
    },
    {
      id: "android",
      name: "Android",
      mode: "pwa+kit",
      packageLabel: "PWA installieren oder Android-Paket (.zip)",
      downloadUrl: "/api/downloads/package/android",
      actionUrl: EDITOR_HREF,
      filename: "4writing-android-kit.zip",
      steps: [
        "Schnellster Weg: Editor in Chrome öffnen → „App installieren“ (sofort offline-fähig).",
        "Alternativ das Android-Capacitor-Paket (.zip) herunterladen, um eine eigene APK zu bauen.",
      ],
    },
  ],
};

interface DownloadDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function DownloadDialog({ open, onOpenChange }: DownloadDialogProps) {
  const [tab, setTab] = useState<"desktop" | "mobile">("desktop");
  const [catalog, setCatalog] = useState<Catalog>(FALLBACK_CATALOG);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!open) return;
    let active = true;
    setLoading(true);
    fetch("/api/downloads/catalog")
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (active && data?.ok && Array.isArray(data.desktop)) {
          setCatalog(data);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [open]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl border-border bg-card text-foreground">
        <DialogHeader>
          <DialogTitle className="font-serif text-2xl">4writing herunterladen</DialogTitle>
          <DialogDescription>
            Wähle zwischen Desktop-App (macOS, Windows, Linux) und Mobile-App (iOS, Android) · {catalog.version}
          </DialogDescription>
        </DialogHeader>

        <div className="mt-2 grid grid-cols-2 gap-2 rounded-lg border border-border bg-muted/50 p-1">
          <button
            type="button"
            onClick={() => setTab("desktop")}
            className={`flex items-center justify-center gap-2 rounded-md px-3 py-2 text-sm font-medium transition ${
              tab === "desktop" ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <Laptop className="h-4 w-4" />
            Desktop-App
          </button>
          <button
            type="button"
            onClick={() => setTab("mobile")}
            className={`flex items-center justify-center gap-2 rounded-md px-3 py-2 text-sm font-medium transition ${
              tab === "mobile" ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <Smartphone className="h-4 w-4" />
            Mobile-App
          </button>
        </div>

        {loading && (
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
            Prüfe aktuelle Pakete …
          </div>
        )}

        {tab === "desktop" ? (
          <div className="mt-2 grid gap-3 sm:grid-cols-3">
            {catalog.desktop.map((item) => (
              <div key={item.id} className="flex flex-col justify-between rounded-lg border border-border bg-background p-4">
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="font-serif text-lg font-medium">{item.name}</h3>
                    <CheckCircle2 className="h-4 w-4 text-primary" />
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground">{item.arch}</p>
                  <p className="mt-2 text-xs font-medium text-foreground/90">{item.packageLabel}</p>
                  <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">{item.requirements}</p>
                </div>
                <div className="mt-4 flex flex-col gap-2">
                  <Button asChild size="sm" className="w-full rounded-full">
                    <a href={item.downloadUrl} download={item.filename}>
                      <Download className="mr-1.5 h-3.5 w-3.5" />
                      Herunterladen
                    </a>
                  </Button>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="mt-2 grid gap-3 sm:grid-cols-2">
            {catalog.mobile.map((item) => (
              <div key={item.id} className="flex flex-col justify-between rounded-lg border border-border bg-background p-4">
                <div>
                  <h3 className="font-serif text-lg font-medium">{item.name}</h3>
                  <p className="mt-1 text-xs font-medium text-primary">{item.packageLabel}</p>
                  <ol className="mt-2.5 list-decimal space-y-1.5 pl-4 text-xs leading-relaxed text-muted-foreground">
                    {item.steps.map((s, idx) => (
                      <li key={idx}>{s}</li>
                    ))}
                  </ol>
                </div>
                <div className="mt-4 flex flex-wrap gap-2">
                  <Button asChild size="sm" className="flex-1 rounded-full">
                    <a href={item.actionUrl}>Im Browser öffnen</a>
                  </Button>
                  {item.downloadUrl && (
                    <Button asChild size="sm" variant="outline" className="rounded-full">
                      <a href={item.downloadUrl} download={item.filename}>
                        <Download className="mr-1.5 h-3.5 w-3.5" />
                        Paket
                      </a>
                    </Button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}

        <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3 text-xs text-muted-foreground">
          <span>Alle Pakete laufen lokal ohne Cloud-Zwang und inkl. LaTeX-Vorlagen.</span>
          <a
            href={catalog.releaseUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-primary hover:underline"
          >
            Alle Releases auf GitHub
            <ExternalLink className="h-3 w-3" />
          </a>
        </div>
      </DialogContent>
    </Dialog>
  );
}
