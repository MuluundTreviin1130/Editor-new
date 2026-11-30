# Privater Start von MuluWrites

Die Startseite und der Kontozugang laufen vor dem unveränderten Gemini-Editor aus `Editor-new`. Der Editor selbst lauscht ausschließlich am Loopback-Port. Das Gateway liefert die Startseite aus, prüft die bestätigte Besitzeradresse und leitet eingeloggte Anfragen an den Editor weiter. Der Standard-Word-Modus und vorhandene Dokument-Links funktionieren über dieselbe Website.

Die Startseite zeigt ein klickbares Beispiel mit Manuskript- und LaTeX-Ansicht. „Tour ansehen“ öffnet nach der Anmeldung einen geführten Rundgang durch die echten Bedienelemente. Die Tour hat 28 Stationen mit einem Kapitelmenü. Das Gateway lädt die Führung nur beim direkten Tour-Einstieg.

## Vor dem Hosting

1. `Editor-new` in einen separaten Ordner laden und dort die Abhängigkeiten installieren. Den Ordner per `GEMINI_EDITOR_DIR` angeben.
2. Ein Firebase-Projekt für MuluWrites verwenden. Unter Authentication die Methode E-Mail/Passwort aktivieren. Die tatsächliche Hostadresse als autorisierte Domain eintragen und den Web-API-Schlüssel als `FIREBASE_WEB_API_KEY` in der Serverumgebung setzen.
3. Die einzige zugelassene E-Mail als `MULU_OWNER_EMAIL` setzen. `PUBLIC_ORIGIN` ist die endgültige HTTPS-Adresse. Den Web-Port des Gateways per `PORT` und bei Bedarf `BIND_HOST` konfigurieren. Den internen Editor-Port nicht ins Internet weiterleiten.
4. `node launch/start.mjs` ausführen. Per „Konto einrichten“ das eigene Passwort setzen, die E-Mail bestätigen und anmelden. Das Manuskript erst dann über den Editor hochladen.

Lokal startet das Gateway standardmäßig unter `http://127.0.0.1:18764`. Ohne Firebase-Konfiguration verwendet es den lokalen Kontozugang aus dem Windows-Benutzerprofil. „Konto einrichten“ speichert das Passwort einmalig als Hash auf dem Gerät. Die lokale Anmeldung erfordert keine Bestätigungsmail. Sie funktioniert ausschließlich am Loopback-Port. Die hochgeladenen Manuskripte speichert der Gemini-Server in seinem Projektverzeichnis. Beim Hosting braucht dieses Verzeichnis einen persistenten Datenträger.

Der Docker-Build verwendet das Stammverzeichnis von `Editor-new` als Kontext und `launch/Dockerfile` als Dockerfile. Das Image enthält einen leeren Startentwurf. Projektordner, Review-Daten und Manuskripte aus der Entwicklung werden nicht ins Image kopiert. Den persistenten Datenträger unter `/app/manuscript_projects` einbinden und `/account/status` für den Healthcheck verwenden.
