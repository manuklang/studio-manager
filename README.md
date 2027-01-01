# Studio Manager

Mac-App, die Plug-ins, MIDI-Verbindungen und SysEx-Dumps an einem Ort verwaltet. Ohne Konto; ins Netz geht sie nur, wenn du den Katalog lädst oder Updates suchst.

## Funktionen

| Bereich | Was er kann |
|---|---|
| Plug-ins | AU, VST2, VST3, CLAP und AAX finden; doppelte, kaputte, reine Intel-Dateien und abweichende Versionen melden; Tags und Favoriten; deaktivieren ohne Löschen; AU mit `auval` prüfen; CSV-Export |
| Verlauf | Jede Änderung der Sammlung festhalten, Stände vergleichen, Stände anderer Macs importieren |
| Projekte | Ableton-Live-Sets (`.als`) und REAPER-Projekte (`.rpp`) auf fehlende Plug-ins prüfen |
| Entdecken | Freie Plug-ins aus dem Register [Open Audio Stack](https://github.com/open-audio-stack/open-audio-stack-registry); dient auch dem Update-Check |
| Lizenzen | Seriennummern verschlüsselt ablegen, Schlüssel im macOS-Schlüsselbund |
| MIDI | Geräte verbinden mit Kanal, Transposition, Clock- und SysEx-Filter; Szenen, Monitor, Panic, Schutz vor Rückkopplung |
| SysEx | Dumps aufnehmen, importieren, vergleichen und senden; Geräte abfragen |

## Starten

```sh
npm ci
npm start
```

`npm run dist` baut auf einem Mac die DMGs für Apple-Chips und Intel. Die App ist nicht von Apple beglaubigt: Beim ersten Start musst du sie unter Systemeinstellungen > Datenschutz & Sicherheit freigeben.

## Tests

```sh
npm test          # Logik
npm run test:e2e  # echte App mit nachgebauten Plug-in-Ordnern und MIDI-Geräten
```

## Grenzen

- Der Update-Check kennt nur freie Plug-ins aus dem Register. Für kommerzielle Hersteller gibt es keine offene Quelle.
- Plug-ins werden nicht heruntergeladen oder installiert; die App öffnet die Website des Herstellers.
- Die Projektprüfung vergleicht Namen. Umbenannte Plug-ins können fälschlich als fehlend erscheinen.
- Eigene virtuelle MIDI-Anschlüsse kann die App nicht anlegen. Dafür gibt es den IAC-Treiber im Audio-MIDI-Setup.
- Plug-ins in eine DAW-Spur laden kann sie nicht.
