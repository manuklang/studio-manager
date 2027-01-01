# Design

Studio Manager übernimmt die Gestaltung von DJBOX, Auto-Tagger und Swifty. Die Werte stehen in `src/ui/style.css` und
`site/style.css`.

| Rolle | Wert |
| --- | --- |
| Schale | `#272645` |
| Nacht, Brunnen | `#101032`, `#121130` |
| Akzent | `#3c3abe` |
| Magenta | `#c22e87` |
| Helle Karte | `#fcfcff`, Text `#2d2e37`, Text 2 `#66667a` |
| Eingang (Deck A) | `#8fa6ff` |
| Ausgang (Deck B) | `#ff7dbb` |

- Schrift: Rubik 400, 500, 600 (SIL OFL, `src/ui/fonts/OFL.txt`), tabellarische Ziffern. Nur Hexdaten sind Monospace.
- Listen liegen auf der hellen Karte, Bedienung und Details auf der dunklen Schale.
- Farbrollen (`--fg`, `--btn`, `--red` …) wechseln auf `.card`, damit jedes Bauteil auf beiden Flächen lesbar ist.
- Knöpfe sind Kapseln. Die Hauptaktion ist auf dunklem Grund weiß, auf hellem im Akzent.
- Blau kommt herein, Pink geht hinaus: in Marken, Kabeln und auf der Webseite.
- Icons: 20er-Raster, Strichstärke 1,5 (`src/ui/icons.js`).
- App-Symbol: `build/icon.svg` ohne Linien, `build/icon-kabel.svg` als Variante mit Patchkabel.
- Die Bilder stammen aus der echten App mit erfundenen Plug-ins (`npm run bilder`).
