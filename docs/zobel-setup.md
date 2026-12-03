# Mitarbeit an Zobel: Einrichtung und Arbeitsweise

Diese Seite ist für Menschen, die an Zobel mitarbeiten, und für deren Claude Code. Sie
beschreibt, wie man eine Arbeitsumgebung einrichtet, wie man testet und wie zwei Leute (jede
mit eigenem Claude) gleichzeitig an Zobel arbeiten, ohne sich in die Quere zu kommen.

Was Zobel ist und wie es seine Änderungen klein hält, steht in [`zobel.md`](zobel.md). Diese
Seite setzt darauf auf und wiederholt es nur kurz. **Wer mit Claude arbeitet: Claude soll
`docs/zobel.md` und diese Seite ganz lesen, bevor es die erste Änderung macht.**

## Kurzfassung

1. Von `lukreaner` als Collaborator zu `lukreaner/zobel` eingeladen werden, Einladung annehmen.
2. Werkzeuge installieren (siehe [Rechner einrichten](#rechner-einrichten)), Repo klonen,
   `pnpm install`, Kern bauen (`pnpm wasm:dev`), `pnpm dev`.
3. Für jedes Vorhaben: Issue anlegen oder übernehmen, Zweig vom aktuellen `origin/main`,
   Änderung nach den Regeln in `docs/zobel.md`, testen, Pull Request auf `main`.
4. `main` und Releases gehören `lukreaner`: gemergt wird nach Absprache, ein Release startet
   nur er (oder sein Claude auf seine ausdrückliche Ansage).

## Was man über Zobel wissen muss

- Zobel ist ein Fork von [Sable](https://git.sable.moe/SableClient/sable-next) (sable-next:
  Rust-Kern, als WebAssembly in einer Svelte/SvelteKit-App; Desktop per Electron, Android per
  Tauri; Paketmanager pnpm). Der GitHub-Workflow „Sync with Sable“ führt **jeden Tag** Sables
  `main` in Zobels `main` zusammen.
- Daraus folgt die wichtigste Regel: **Zobels Änderungen bleiben klein und liegen dort, wo
  Sable selten etwas ändert.** Eigener Code kommt nach `src/lib/zobel` (bzw. `scripts/zobel`,
  `zobel/`, `tests/e2e/zobel-*`), in Sables Dateien kommen nur kurze Haken von wenigen Zeilen.
  Sables Code wird nicht umformatiert, verschoben oder umbenannt. Interne Namen (`sable-*`,
  Speicher-Schlüssel, CSS-Klassen) bleiben. Details und die Liste aller Eingriffe in Sables
  Dateien: [`zobel.md`](zobel.md#edits-to-sables-files).
- **Nichts aus Zobel bei Sable einreichen.** Sable nimmt keine Beiträge mit KI-erzeugtem Inhalt
  an, und Zobel ist zu großen Teilen mit Claude geschrieben.
- Sables Dienste (Push, Link-Vorschau, GIF-Proxy in `static/config.json`) benutzt Zobel
  vorerst weiter.
- Zobel hat eigene Versionsnummern (`0.24.2` …, Tags `zobel-v…`). Sables Tags (`v26.…`)
  kommen mit den Merges mit und bedeuten für Zobel nichts.

## Zugang

- **GitHub:** `lukreaner` lädt unter _Settings → Collaborators_ ein. Mit Schreibrecht kann man
  Zweige pushen, Pull Requests öffnen und den Release-Workflow als Probelauf starten (siehe
  [Native Teile und Rust prüfen](#native-teile-und-rust-prüfen)).
- **`gh`** (GitHub CLI) einrichten und anmelden (`gh auth login`). Bei Befehlen immer
  `-R lukreaner/zobel` angeben, weil das Repo ein Fork ist und `gh` sonst gern Sables Spiegel
  meint.
- **Geheimnisse braucht man nicht.** Signierschlüssel und Firebase-Zugang liegen als Secrets
  im Repo und werden nur vom Workflow benutzt. Niemals Schlüssel, Tokens oder `.env`-Dateien
  committen.
- **Zum Testen auf dem Handy:** sich von `lukreaner` in die Firebase-Testergruppe aufnehmen
  lassen, dann kommt jede Android-Version per Mail. Alle Plattformen liegen außerdem als
  Dateien am [GitHub-Release](https://github.com/lukreaner/zobel/releases).

## Rechner einrichten

### Werkzeuge

Die Versionen gibt das Repo vor, nicht diese Seite:

| Werkzeug                | Wo die Version steht                    | Bemerkung                                            |
| ----------------------- | --------------------------------------- | ---------------------------------------------------- |
| Node                    | `.mise/config.toml` (`[tools] node`)    | ältere Node-Versionen ab 24 gingen bisher auch       |
| pnpm                    | `package.json` (`packageManager`)       | über `corepack enable` oder mise                     |
| Rust                    | `rust-toolchain.toml`                   | rustup installiert sie samt `wasm32-unknown-unknown` |
| wasm-bindgen, binaryen  | `.mise/config.toml`                     | Versionen müssen genau passen                        |
| clang                   | –                                       | für die Crate `ring` im WebAssembly-Bau              |
| Chromium für Playwright | `pnpm exec playwright install chromium` | nur für Browser- und End-to-End-Tests                |

Am einfachsten ist [mise](https://mise.jdx.dev): im Repo `mise install` installiert Node,
wasm-bindgen, binaryen und die übrigen Werkzeuge in den richtigen Versionen.

### Erster Start

```sh
git clone https://github.com/lukreaner/zobel.git
cd zobel
pnpm install --frozen-lockfile
pnpm wasm:dev          # baut den Rust-Kern nach src/generated/wasm (einmal, dauert)
pnpm dev               # App unter http://localhost:3000
```

`pnpm wasm:dev` muss **nach jedem Sable-Abgleich mit Rust-Änderungen erneut laufen**. Ein
veralteter Kern zeigt sich unauffällig: Tests melden fehlende Funktionen, und in der App
bleibt jede Anmeldung auf `/login` hängen. Prüfen lässt es sich, indem man das Datum der
Dateien in `src/generated/wasm` mit `git log -1 -- crates/` vergleicht.

### Rechner mit wenig Speicher

Auf einem normalen Rechner (16 GB RAM oder mehr) reicht der Weg oben. Auf kleinen Maschinen
(z. B. einer Cloud-VM mit 4–5 GB, wie sie `lukreaner`s Claude benutzt) gilt:

- Der Rust-Kern (`sable-core`, ~120.000 Zeilen) braucht beim Übersetzen allein ~2,3 GB,
  `wasm-bindgen` für den Debug-Bau über 3 GB. Ohne Swap startet die Maschine dann neu. Abhilfe:
  mit **einem** Cargo-Job bauen, ohne inkrementelles Bauen, mit Sables Profil `wasm-test` statt
  `wasm-dev` und `sable-core` in 256 Codegen-Einheiten:

  ```toml
  # ~/.cargo/config.toml (bzw. $CARGO_HOME/config.toml)
  [profile.wasm-dev.package.sable-core]
  codegen-units = 256
  [profile.wasm-test.package.sable-core]
  codegen-units = 256
  ```

  ```sh
  # Kopie von Sables Bauskript mit Profil wasm-test und ohne --debug (im Repo ausführen)
  script=scripts/build/.zobel-build-small.mjs
  sed "s/: 'wasm-dev'/: 'wasm-test'/; s/else args.push('--debug');//" \
    scripts/build/build-wasm.mjs > "$script"
  CARGO_BUILD_JOBS=1 CARGO_INCREMENTAL=0 node "$script"; rm -f "$script"
  ```

  Das dauert frisch etwa 13 Minuten. `opt-level = 0` geht nicht, das lehnt `sable-core`s
  `build.rs` ab. Hilfreich ist ein kleiner Wächter, der `rustc`/`wasm-bindgen` abbricht, wenn
  der freie Speicher unter ~350 MB fällt – besser ein abgebrochener Bau als ein Neustart der
  ganzen Maschine.

- **Den Kern gar nicht bauen:** Jeder Lauf des Release-Workflows (auch ein Probelauf) lädt das
  Artefakt `web` hoch. Es enthält `dist/` (die fertige Web-App) **und** `src/generated/wasm`.

  ```sh
  gh run download <run-id> -R lukreaner/zobel -n web -D /tmp/web-<run-id>
  ```

  Den Ordner `src/generated/wasm` daraus ins Repo kopieren ersetzt `pnpm wasm:dev`, solange
  der eigene Zweig nichts in `crates/` ändert.

- Unit-Tests immer mit `--maxWorkers=1`; die ganze Suite mit mehreren Workern hat die VM schon
  neu gestartet. Kein Kern-Bau gleichzeitig mit vitest, eslint oder `svelte-check`.
- Volles `svelte-check` braucht ~2,5–3 GB (`NODE_OPTIONS=--max-old-space-size=3000`). Wenn das
  nicht geht: `pnpm exec oxlint --type-aware --type-check <geänderte .ts-Dateien>` und
  `svelte-check` mit einer temporären `tsconfig`, die nur die geänderten `.svelte`-Dateien
  einschließt.
- Statt des Vite-Dev-Servers (~750 MB) lässt sich der fertige Bau aus dem Artefakt `web`
  testen: `dist/` mit einem kleinen statischen Server auf Port 4177 ausliefern (Datei, sonst
  `<pfad>.html`, sonst `404.html` als Rückfall) und die End-to-End-Tests dagegen laufen lassen.
  Das testet allerdings den Stand des Probelaufs, nicht lokale Änderungen.

### Claude Code im Browser (claude.ai/code)

Dort läuft jede Sitzung in einem frischen Container. Abhängigkeiten und Kern müssten jedes Mal
neu entstehen; das Setup-Skript der Umgebung kann `pnpm install` übernehmen. Den Kern dort zu
bauen dauert lange; besser das Artefakt `web` herunterladen (siehe oben). Arbeit, die bleiben
soll, muss vor dem Ende der Sitzung gepusht sein.

## Testen

Sables Testarten beschreibt [`TESTING.md`](TESTING.md). Was für Zobel dazukommt:

### Unit- und Komponententests

```sh
pnpm exec svelte-kit sync
pnpm exec vitest run --project node --project happy-dom --maxWorkers=1 src/lib/zobel
pnpm exec vitest run --project browser --maxWorkers=1 <datei>.browser.test.ts
node --test scripts/zobel/*.test.mjs
```

- `pnpm test src/lib/zobel` schlägt nach einem Sable-Abgleich fehl, wenn Sable neuen Text mit
  „Sable“ eingeführt hat und noch niemand entschieden hat, ob das die App oder das Projekt
  meint (siehe [`zobel.md` → Interface text](zobel.md#interface-text)).
- Nach neuen oder umbenannten Einstellungen die erzeugten Dateien neu schreiben:
  `pnpm exec vitest run src/lib/config/config-reference.test.ts --update` (`--update` **hinter**
  den Pfad, sonst läuft die ganze Suite).
- `node --test scripts/zobel/*.test.mjs` läuft im Release-Workflow **vor** `pnpm install`:
  Tests dort dürfen keine Abhängigkeiten aus `node_modules` brauchen.
- happy-dom kennt keine Dezimal-`rem` und kein `or` in Media-Queries.

### End-to-End-Tests mit echtem Matrix-Server

Sables eigene E2E-Konfiguration startet den Homeserver in Docker. Ohne Docker gibt es
`tests/e2e/playwright.zobel-local.config.ts`, die gegen einen selbst gestarteten
[Continuwuity](https://forgejo.ellis.link/continuwuation/continuwuity) läuft. Continuwuity
gibt es als einzelne Binärdatei; so eingestellt wie `tests/e2e/fixtures/continuwuity.ts`:

```sh
export CONTINUWUITY_SERVER_NAME=test.local
export CONTINUWUITY_WELL_KNOWN__CLIENT=http://127.0.0.1:18008
export CONTINUWUITY_ADDRESS=127.0.0.1
export CONTINUWUITY_PORT=18008
export CONTINUWUITY_DATABASE_PATH=$HOME/.local/continuwuity/db
export CONTINUWUITY_ALLOW_REGISTRATION=true
export CONTINUWUITY_REGISTRATION_TOKEN=sable-e2e
export CONTINUWUITY_YES_I_AM_VERY_VERY_SURE_I_WANT_AN_OPEN_REGISTRATION_SERVER_PRONE_TO_ABUSE=true
export CONTINUWUITY_FORCE_DISABLE_FIRST_RUN_MODE=true
export CONTINUWUITY_ALLOW_FEDERATION=false
export CONTINUWUITY_ALLOW_CHECK_FOR_UPDATES=false
./conduwuit
```

Dann im Repo (startet den Dev-Server auf Port 4177 selbst, wenn er nicht läuft):

```sh
pnpm exec playwright test -c tests/e2e/playwright.zobel-local.config.ts zobel-seen --trace off
```

Hinweise aus der bisherigen Arbeit:

- Bisher laufen auf diese Weise vor allem die `zobel-*`-Specs. Specs mit `installRoomCore(...)`
  benutzen einen nachgebildeten Kern, solche mit `freshLogin` den echten Server.
- Fixtures: `zobelDefaults: true` lässt einen Test in Zobels Standard-Aussehen laufen (ohne
  läuft er im Sable-Look); `zobelWelcome` überspringt standardmäßig den Willkommensdialog.
- Die Konfiguration schaltet Bewegung ab (`reducedMotion: 'reduce'`). Specs, die Zobels
  Animationen prüfen, brauchen `contextOptions: { reducedMotion: 'no-preference' }`.
- Einige Tests von Sable und einzelne Zobel-Tests schlagen in kleinen Umgebungen auch ohne
  jede Änderung fehl oder wackeln. **Vor dem Deuten eines Fehlschlags denselben Test auf dem
  unveränderten `main` laufen lassen.**
- Der erste Test nach einem Kaltstart scheitert oft an der Ladezeit → wiederholen. Nach vielen
  Bearbeitungen den Dev-Server neu starten: Hot-Reload erzeugt sonst falsche
  „missing_context“-Fehler. Während ein Test läuft, keine Quelldateien ändern.
- Die zuletzt gesendete Nachricht kommt im Test manchmal sehr spät per Sync an → auf eine
  frühere Nachricht prüfen.

### Oberfläche wirklich ansehen

Änderungen an der Oberfläche werden in der echten App geprüft, nicht nur mit Unit-Tests:
Screenshots mit Playwright (Handy-Größe z. B. 412×924, Touch an), bei Animationen Bild für
Bild. `lukreaner` testet auf einem Android-Handy und schickt oft Bildschirmvideos; Claude kann
sie mit ffmpeg in Einzelbilder bzw. Kontaktbögen zerlegen. Auf dem Gerät verhält sich manches
anders als im Headless-Chromium (Compositor, Tastatur, Rückgeste) – was nur auf dem Gerät
prüfbar ist, im Pull Request ausdrücklich als „auf dem Gerät ungeprüft“ vermerken.

### Native Teile und Rust prüfen

Android (Kotlin, Gradle), Desktop (Electron, native Module) und Rust-Änderungen lassen sich
lokal oft nicht vollständig bauen. Der Release-Workflow hat dafür einen Probelauf, der alles
baut, aber nichts veröffentlicht:

```sh
gh workflow run zobel-release.yml -R lukreaner/zobel --ref <zweig> -f dry_run=true
gh run list -R lukreaner/zobel -w zobel-release.yml -L 3
```

Fehler im Rust-Kern zeigt der Job „Build the web app“ nach wenigen Minuten. Die
Workspace-Lints sind streng (`unused_qualifications`, `unreachable_pub`, pedantic,
`indexing_slicing` u. a. als Fehler). Nach einem Sable-Abgleich prüfen, ob `Cargo.lock` noch
passt (`cargo metadata --locked`), sonst scheitern alle Bauten mit `--locked`. Ein Probelauf
dauert 30–50 Minuten und belegt Runner – nicht für jede Kleinigkeit starten.

## Zu zweit arbeiten

Beide Claudes haben **kein gemeinsames Gedächtnis**. Alles, was der andere wissen muss, gehört
ins Repo: in `docs/zobel.md` (wie etwas gebaut ist und warum), in diese Seite (wie man
arbeitet), in Issues und Pull-Request-Beschreibungen (was gerade läuft).

### Vor dem Anfangen

1. `git fetch origin` und nachsehen, was schon unterwegs ist: offene Issues und Pull Requests
   (`gh pr list -R lukreaner/zobel`), Zweige (`git branch -r --sort=-committerdate | head`).
2. Für jedes Vorhaben ein Issue anlegen oder ein bestehendes übernehmen und sich zuweisen
   (`gh issue edit <nr> -R lukreaner/zobel --add-assignee @me`). So arbeiten nicht zwei
   Claudes an derselben Stelle.
3. Einen Zweig vom **aktuellen** `origin/main` anlegen, mit sprechendem Namen
   (`swipe-slide-first`, `room-link-previews`). Ein Zweig pro Thema.

### Während der Arbeit

- Nie direkt auf `main` pushen. Einzige Ausnahme sind Abgleiche mit Sable (siehe unten).
- Jede Änderung, die man in der App bemerkt, bringt im **selben Commit** mit:
  - eine Änderungsdatei `zobel/changes/<thema>.md` (Format in
    [`zobel/changes/README.md`](../zobel/changes/README.md); für Menschen geschrieben, die die
    App benutzen). Eigene Dateien pro Thema, daher keine Konflikte;
  - den Eintrag in der README-Liste „How Zobel differs from Sable“, wenn ein Unterschied zu
    Sable entsteht, sich ändert oder wegfällt;
  - bei neuen Funktionen einen Eintrag in `src/lib/zobel/features.ts` mit `since` = die
    nächste Version (erscheint in der App unter Einstellungen → „Neu in Zobel“);
  - eigene Texte in `src/lib/zobel/locales/en.json` **und** `de.json`, nie in `src/locales`;
  - bei jedem neuen Eingriff in eine Datei von Sable einen Eintrag in `docs/zobel.md` unter
    „Edits to Sable's files“.
- Neue Einstellungen werden wie Zobels vorhandene angelegt: Definition in
  `src/lib/settings/definitions.ts`, Eintrag unter `src/lib/settings/registry/` (beides kurze
  Eingriffe in Sables Dateien, also in `docs/zobel.md` vermerken), danach `config-reference`
  mit `--update` (siehe oben).
- Commits und Doku im Repo auf Englisch (wie der Rest des Repos). Commit-Nachrichten
  beschreiben in einem Satz, was sich für Benutzer ändert, z. B. „Leaving a chat: slide to the
  list first, go back afterwards“.
- **Commit-Identität:** Commits, die Claude schreibt, als `Claude <noreply@anthropic.com>`
  (`git -c user.name=Claude -c user.email=noreply@anthropic.com commit …`) oder mit der
  eigenen öffentlichen GitHub-Identität. Das Repo ist öffentlich: keine privaten
  Mailadressen in Commits.

### Wo Konflikte zu erwarten sind

Diese Dateien ändern fast alle Zweige; wer zuerst nach `main` kommt, gewinnt, der andere
führt `main` in seinen Zweig zusammen und löst auf:

- `README.md` (Liste der Unterschiede), `src/lib/zobel/features.ts`,
  `src/lib/zobel/locales/*.json`, `docs/zobel.md`
- `src/lib/zobel/motion.css`, `src/lib/zobel/sable-fixes.css`
- `docs/settings.md` und die Schemas in `static` (erzeugt – nicht von Hand auflösen, sondern
  nach dem Merge mit `config-reference --update` neu schreiben)

Bei `since` in `features.ts`: Gehen zwei Zweige in denselben Release, tragen beide dieselbe
nächste Version ein. Ist inzwischen ein Release erschienen, die Version im eigenen Zweig
hochzählen (`features.test.ts` prüft, dass ältere Versionen in `zobel/CHANGELOG.md` stehen).

### Pull Request

- Pull Request auf `main` mit: was sich für Benutzer ändert, welche Dateien von Sable berührt
  sind, wie getestet wurde (welche Specs, Probelauf-Nummer), was auf dem Gerät ungeprüft ist.
  Die Vorlage in `.github/PULL_REQUEST_TEMPLATE.md` ausfüllen.
- Vor dem Merge `main` in den Zweig holen und die betroffenen Tests erneut laufen lassen.
- Gemergt wird nach Absprache mit `lukreaner`. Gerne gegenseitig reviewen lassen
  (z. B. per `/code-review` in Claude Code).

### Releases

Ein Release startet nur `lukreaner` oder sein Claude auf seine **ausdrückliche** Ansage
(_Actions → Release → Run workflow_ auf `main`). Der Workflow sammelt die Änderungsdateien,
baut alle Plattformen (Android arm64/x86_64, Linux, Windows, macOS je x64/arm64),
veröffentlicht auf GitHub und schickt die APK über Firebase an die Tester. Ablauf und
Stolperstellen: [`zobel.md` → Releases](zobel.md#releases).

### Abgleich mit Sable

Der tägliche Workflow erledigt ihn meist allein. Bei Konflikten öffnet er das Issue „Sync with
Sable needs attention“. Wer es übernimmt, weist sich das Issue zu (damit es nicht beide
machen) und geht so vor:

1. Zweig anlegen, `git fetch https://github.com/SableClient/sable-next.git main`,
   `git merge --no-ff --no-commit FETCH_HEAD`.
2. Die Pfade, die Zobel gehören, auf Zobels Stand zurücksetzen wie in
   `scripts/zobel/sync-upstream.sh`.
3. Konflikte lösen: Zobels Zeile behalten, Sables Code drumherum unverändert lassen. Wo es geht,
   Zobels Regel als eigenen Schritt vor oder nach Sables Zeile setzen statt sie zu verändern –
   das mergt beim nächsten Mal eher sauber.
4. Kern neu bauen (falls `crates/` geändert), `cargo metadata --locked`, Unit-Tests,
   `config-reference --update`, `zobel-*`-E2E-Tests.
5. Auf `main` bringen und das Issue schließen.

## Für Claude: Lehren aus der bisherigen Arbeit

Was beim Bauen von Zobel schon schiefging und nicht offensichtlich ist:

- **Zeilen der Timeline nicht per Transform bewegen.** Sables `timeline-window.ts` misst Zeilen
  per `getBoundingClientRect`; nur Inhalt darin (`.message-content`, Avatar) verschieben. Das
  gleiche gilt für Sables `VirtualWindow` in der Chatliste: den Scroller als Ganzes bewegen,
  nicht die Zeilen.
- **Animationen auf dem Handy:** Bewegte Flächen brauchen eine eigene Ebene (`will-change`
  während der Bewegung), sonst wird pro Bild neu gerastert. Navigation und Abbau eines Chats
  erst nach dem Ende einer Gleit-Animation starten. Beim Lesen von Layout pro Bild: lesen im
  ResizeObserver/Scroll-Listener, pro Bild nur schreiben.
- **Sables Einstellungsdialog** sperrt Fokus und Klicks außerhalb → eigene Oberfläche darin
  inline einbauen, nicht als Overlay.
- **Android/Rust:** Eigene HTTP-Clients im Kern immer über `sable_core::tls::apply`; ein eigener
  `reqwest`-Client stürzt auf Android ab (Release hat `panic = "abort"`).
- **Android-WebView** meldet eine Wortauswahl per Doppeltipp als `contextmenu`, und Sables
  Benachrichtigungs-/Sync-Verhalten (Sync stoppt kurz nach dem Wechsel in den Hintergrund)
  erklärt viele Verzögerungen nach einer Benachrichtigung.
- **Prozesse:** Nie `pkill -f <muster>` in einem Befehl, dessen eigene Befehlszeile das Muster
  enthält – das beendet die eigene Shell. Prozesse über PID-Dateien beenden.
- **Mehrere Sitzungen im selben Klon** stören sich (eine schaltet den Zweig um, während die
  andere testet). Für parallele Arbeit eigene `git worktree`s benutzen.
- **Mac:** Wer auf Apple silicon die x64-DMG installiert, bekommt Zobel unter Rosetta, und
  JavaScript läuft dann vielfach langsamer. Bei Leistungsberichten vom Mac zuerst das prüfen.
- In `docs/zobel.md` steht zu fast jeder Zobel-Funktion, wo sie liegt und warum sie so gebaut
  ist. Vor einer Änderung an einer bestehenden Funktion den Abschnitt dazu lesen – und nach
  der Änderung aktuell halten.

## Zusammenarbeit mit `lukreaner`

- Gesprochen wird Deutsch; Code, Commits und Doku im Repo sind Englisch.
- Vor jedem Merge nach `main` und vor jedem Release fragen. Eine Freigabe gilt für die eine
  Aufgabe, nicht für die nächste.
- Er beurteilt Bildfolgen ungern selbst und verlässt sich darauf, dass Claude Animationen
  misst und Bild für Bild prüft; sein Maßstab ist, ob es sich auf dem Handy „nativ“ anfühlt.
  Rückmeldung gibt er, sobald eine Version auf seinem Gerät läuft.
- Abgleiche mit Sable dürfen direkt auf `main` landen.

## Vorlage zum Einstieg

Text, den man seinem Claude zu Beginn geben kann:

> Wir arbeiten an Zobel (github.com/lukreaner/zobel), einem Fork des Matrix-Clients Sable, an
> dem auch lukreaner mit seinem eigenen Claude arbeitet. Lies zuerst `docs/zobel.md` und
> `docs/zobel-setup.md` vollständig und richte danach die Umgebung nach `docs/zobel-setup.md`
> ein (prüfe vorher, wie viel RAM diese Maschine hat). Sieh dir offene Issues, Pull Requests
> und Zweige an, bevor du etwas Neues anfängst. Arbeite immer auf einem eigenen Zweig, push
> nie direkt auf `main`, und starte keinen Release. Halte Erkenntnisse, die der andere Claude
> braucht, im Repo fest statt nur in deinem Gedächtnis.
