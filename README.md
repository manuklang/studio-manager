<p align="center"><img src="build/icon.png" width="128" alt="Studio-Manager-Symbol: weißer Origami-Vogel auf Magenta und Indigo"></p>

# Studio Manager

Studio Manager hält dein Studio auf dem Mac in Ordnung: Er zeigt alle Plug-ins und was mit ihnen nicht stimmt, prüft deine
Projekte auf fehlende Plug-ins, verbindet MIDI-Geräte und sichert SysEx-Dumps. Kein Konto; ins Netz geht die App nur, wenn
du den Katalog lädst oder Updates suchst.

[Webseite](https://manuklang.github.io/studio-manager/) | [Download](https://github.com/manuklang/studio-manager/releases/latest) | [Änderungen](CHANGELOG.md)

![Plug-in-Liste mit Formaten, Größen und Auffälligkeiten](site/assets/screens/plugins.webp)

## Installieren

1. Von den [Releases](https://github.com/manuklang/studio-manager/releases/latest) laden: `Studio-Manager-<Version>-arm64.dmg` für Apple-Chips,
   `Studio-Manager-<Version>-x64.dmg` für Intel. Studio Manager in den Programme-Ordner ziehen.
2. Die App ist nicht von Apple notarisiert. Einmal im Terminal freigeben:

   ```bash
   xattr -cr "/Applications/Studio Manager.app"
   ```

## Funktionen

| Bereich | Was er kann |
| --- | --- |
| Plug-ins | AU, VST2, VST3, CLAP und AAX finden; doppelte, beschädigte, reine Intel-Dateien und abweichende Versionen melden; filtern, sortieren, Tags und Favoriten; abschalten ohne Löschen; AU mit `auval` prüfen; CSV-Export |
| Verlauf | Jede Änderung der Sammlung festhalten, Stände vergleichen, Stände anderer Macs importieren |
| Projekte | Ableton-Live-Sets (`.als`) und REAPER-Projekte (`.rpp`) auf fehlende Plug-ins prüfen; zu jedem Plug-in zeigen, welche Projekte es benutzen |
| Entdecken | Freie Plug-ins aus dem Register [Open Audio Stack](https://github.com/open-audio-stack/open-audio-stack-registry); dient auch dem Update-Check |
| Lizenzen | Seriennummern verschlüsselt ablegen, bearbeiten, durchsuchen; der Schlüssel liegt im macOS-Schlüsselbund |
| MIDI | Geräte verbinden mit Kanal, Transposition, Tastenbereich, Clock- und SysEx-Filter; Szenen, Monitor, Panic, Schutz vor Rückkopplung |
| Sicherung | Tags, Favoriten, MIDI-Verbindungen, Szenen, SysEx-Dumps, Verlauf, Projektliste und Presets in eine Datei sichern, von Hand, täglich oder wöchentlich; Lizenzen auf Wunsch mit Passwort verschlüsselt; Zurückspielen ergänzt nur, was fehlt |
| SysEx | Dumps aufnehmen, importieren, vergleichen und senden; Geräte abfragen; Soundnamen aus DX7-Bänken lesen |

Projekte, Ordner und `.syx`- oder `.mid`-Dateien kannst du auch ins Fenster ziehen.

| Taste | Wirkung |
| --- | --- |
| `⌘1` bis `⌘8` | Bereich wechseln |
| `⌘F` | Suchen |
| `⌘R` / `⌘U` | Neu scannen / Updates suchen |
| `⌘O` / `⌘I` | Projekte prüfen / SysEx importieren |
| `⌘S` | Jetzt sichern |
| `⌘.` | Panic: alle Noten stoppen |

## Grenzen

- Der Update-Check kennt nur freie Plug-ins aus dem Register. Für kommerzielle Hersteller gibt es keine offene Quelle.
- Plug-ins werden nicht heruntergeladen oder installiert; die App öffnet die Website des Herstellers.
- Die Projektprüfung vergleicht Namen. Umbenannte Plug-ins können fälschlich als fehlend erscheinen.
- Eigene virtuelle MIDI-Anschlüsse kann die App nicht anlegen. Dafür gibt es den IAC-Treiber im Audio-MIDI-Setup.
- Die Sicherung enthält keine Plug-ins und keine Projektdateien, nur deren Listen. Presets kommen aus `~/Library/Audio/Presets`; was
  Hersteller woanders ablegen, ist nicht dabei. Automatisch gesichert wird nur, während die App läuft.
- Plug-ins in eine DAW-Spur laden kann sie nicht.

## Stand der Tests

Jede Änderung wird auf einem Mac bei GitHub gebaut, signiert (ad hoc) und getestet, mit nachgebauten Plug-in-Ordnern und
MIDI-Geräten. Noch nicht erprobt: große echte Sammlungen, echte MIDI-Geräte und das Verschieben mit Administratorrechten.

## Selbst bauen

```bash
npm ci
npm start          # App starten
npm test           # Logik
npm run test:e2e   # echte App mit nachgebauten Ordnern und Geräten
npm run dist       # DMGs, nur auf dem Mac
npm run bilder     # Bilder für README und Webseite, braucht ImageMagick
```

Die Webseite liegt in `site/`, die Gestaltung ist in [DESIGN.md](DESIGN.md) beschrieben.

## Lizenz

[MIT](LICENSE). Die Schrift Rubik steht unter der [SIL Open Font License](src/ui/fonts/OFL.txt).
