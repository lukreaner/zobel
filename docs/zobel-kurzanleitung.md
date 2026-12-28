# Zobel im Alltag

## Eine Sammlung auf Handy und Rechner nutzen

1. Melde dich auf beiden Geräten mit demselben Matrix-Konto an. Aktiviere unter **Einstellungen → Konto** die Option **Einstellungen über Geräte hinweg synchronisieren**. Entsperre auf beiden Geräten die Synchronisierungsverschlüsselung.
2. Halte eine Nachricht gedrückt oder öffne ihr Menü. Wähle **Privat ablegen …**, gib deiner Sammlung einen Namen und tippe auf **Zur Sammlung hinzufügen**.
3. Öffne auf dem anderen Gerät **Posteingang → Sammlungen**. Du kannst nach Absender, Chat, Text oder Dateiname suchen. Ein Klick auf den Chatnamen führt zur Originalnachricht.
4. Wähle **Anhänge offline speichern**, wenn du etwa Tickets auch ohne Netz brauchst. Lade sie vor der Reise auf jedem benötigten Gerät herunter. Die Datei muss dafür noch im Chat verfügbar sein.

Sammlungen sind nur für dich sichtbar. Im Kalender kannst du einen Termin privat mit einer Sammlung verbinden. Andere Teilnehmende sehen die Verknüpfung nicht.

**Was bleibt gespeichert?** Die Sammlung enthält den Nachrichtenverweis, einen Auszug von bis zu 2.000 Zeichen und gegebenenfalls Dateinamen. Auszüge und bereits heruntergeladene Kopien können nach dem Löschen der Originalnachricht erhalten bleiben. Entferne den Eintrag auch aus der Sammlung, wenn du diese Kopien löschen möchtest. Eine separat exportierte Datei verwaltest du selbst.

**Falls ein Eintrag fehlt**, prüfe die Statuszeile in der Sammlung und den Synchronisierungsstatus unter **Konto**. Ohne entsperrten Schlüssel bleiben Änderungen lokal. Bei einem Speicherfehler lass Zobel geöffnet, schaffe Platz und speichere erneut.

## Den Überblick behalten

- **Personen zusammenführen** geht über das Menü eines direkten Chats und **Private Notiz und Chats zusammenlegen …**. Wähle die weiteren Unterhaltungen derselben Person aus. Die gemeinsame Suche und Medienansicht berücksichtigen die verbundenen Chats. Du kannst ein bevorzugtes Netz festlegen, doppelte Eingänge ausblenden und beim Schreiben das Netz wechseln.
- **Was habe ich verpasst?** findest du am Desktop im Chatmenü **⋮**, auf dem Handy über den Chatnamen und **⋮**. Wähle zwischen den beim Öffnen ungelesenen Nachrichten und den letzten 50. Zobel wählt lokal bis zu sechs wichtige Auszüge aus, gruppiert sie nach Thema und verlinkt die Quelle. Bei einer passenden lokalen Systemstimme kannst du sie vorlesen lassen.
- **Posteingang → Offene Punkte** zeigt Fragen, Antworten, Zusagen und Gesprächsnotizen. Nutze das Nachrichtenmenü **Privat ablegen … → Merken** oder starte **Vorschläge suchen**. Zobel prüft lokal die letzten sieben Tage auf Deutsch und Englisch. Du entscheidest, welche Vorschläge du übernimmst. Eine Notiz für **Beim nächsten Gespräch** erscheint privat über dem Eingabefeld.
- **Posteingang → Zobel Wrapped** wertet die ausgewählten Chats für einen Monat oder ein Jahr aus. Die Zahlen hängen vom Suchindex des Geräts ab. Sprachdauer und Bildreaktionen berücksichtigen die Nachrichten, die seit der Auswahl in der laufenden Sitzung geladen wurden.

## Bilder, Dateien und Nachrichten finden

Gib zum Beispiel **Fotos von Max letzten Sommer** in die Suche ein und prüfe den Vorschlag über **Mit diesen Filtern suchen**. Die Filter kannst du bearbeiten. Für die Suche nach ähnlichen Bildern aktiviere die KI-Bildersuche und indexiere deine Bilder. Der Ortsfilter berücksichtigt neu indexierte Standortnachrichten.

Unter **Einstellungen → KI → Text in Bildern und Dokumenten** kannst du ein OCR-Modell auswählen. Für die lokale Erkennung lade eines der drei Modelle aus der Tabelle herunter und wähle **Jetzt indexieren**. Für Dokumente mit einer Textebene gibt es auch **Dokumente indexieren** ohne Modell.

| OCR-Modell          | Download | Einsatz                                           |
| ------------------- | -------: | ------------------------------------------------- |
| Tesseract Klassisch |    39 MB | Herkömmliche Mustererkennung                      |
| KI · LSTM Schnell   |   5,6 MB | Kleines neuronales Modell, auch fürs Handy        |
| KI · LSTM Präzise   |    24 MB | Größeres neuronales Modell für höhere Genauigkeit |

**Mistral OCR · Latest (Cloud)** nutzt das aktuelle OCR-Modell von Mistral. Gib deinen Mistral-API-Schlüssel ein oder verwende den bereits für Mistral hinterlegten Schlüssel. Er bleibt auf dem Gerät. Unter **Anhänge auswählen** kannst du nach Dateiname oder Chat filtern. Markiere einzelne Bilder oder PDFs und kontrolliere sie mit **Auswahl prüfen**. Bei der manuellen Auswahl überträgt **An Mistral senden** die ausgewählten Dateien vollständig entschlüsselt, einschließlich eingebetteter Metadaten. Bei PDFs fragt Zobel höchstens die ersten 30 Seiten ab. Pro Seite können Kosten anfallen.

Für die **Automatische OCR pro Chat** öffne **Chats auswählen**, suche den Chat und markiere **Bilder**, **PDFs** oder beides. Prüfe bei gleichnamigen Chats die Raum-ID. Bestätige mit **Für diesen Chat erlauben**. Ab diesem Zeitpunkt gehen neue gesendete und empfangene Anhänge der gewählten Typen ohne weitere Nachfrage vollständig entschlüsselt an Mistral. Die gleichen Kosten und Seitenlimits wie bei der manuellen Auswahl gelten auch hier. Was während deiner Abwesenheit ankommt, kann Zobel beim nächsten Start nachholen. Ältere Dateien und Entwürfe bleiben ausgenommen.

Entferne ein Häkchen, um die jeweilige Freigabe sofort zu entziehen. Wenn du OCR deaktivierst oder das Modell wechselst, löscht Zobel alle automatischen Freigaben dieses Kontos auf dem Gerät. Aktiviere die Automatik am besten auf **einem Gerät** und synchronisiere den erkannten Text. So vermeidest du mehrfache Kosten durch mehrere Geräte. Nach einem Übertragungsfehler kannst du die Warteschlange mit **Fortsetzen** weiterverarbeiten. Bereits versuchte Dateien kannst du bei Bedarf manuell erneut senden.

**Dokumente lokal lesen** verarbeitet vorhandenen Text auch bei ausgewähltem Mistral-Modell direkt auf dem Gerät. Zobel liest die ersten 30 PDF-Seiten sowie DOCX, ODT, TXT, MD, JSON und CSV. Mit einem lokalen OCR-Modell können auch Scans auf den ersten fünf PDF-Seiten erkannt werden. Der Index fasst bis zu 2.000 Anhänge mit jeweils höchstens 12 MB und 16.000 Zeichen.

## Schreiben, hören und weiterleiten

- **Einstellungen → Nachrichteneingabe → Vor dem Senden prüfen** bietet drei unabhängige Warnungen für den Wechsel vom Einzelchat in eine Gruppe, mögliche Adressen und fehlende Anhänge. Für die Bildprüfung nutzt Zobel bei aktivierter OCR ausschließlich ein installiertes lokales Modell. Entwürfe werden dafür nie an Mistral gesendet. Die Regeln gelten für normale Nachrichten im Eingabefeld und können etwas übersehen.
- **Einstellungen → Benachrichtigungen → Ruhezeiten** bietet zeitgesteuerte und manuelle Profile. Wähle Ausnahmen für Chats, Netzwerke, Erwähnungen oder Anrufe. Die Zeiten richten sich nach der Ortszeit des Geräts.
- **Sprachnachrichten** kannst du vor dem Senden mit der Schere zuschneiden und probehören. Stelle beim Abspielen das Tempo ein und aktiviere bei Bedarf **Stille überspringen**. Die Warteschlange nutzt den chatübergreifenden Player und fasst bis zu 20 Einträge. Tippe im Transkript auf eine Zeitmarke oder übernimm einen Abschnitt als bearbeitbares Zitat. Ein **≈** kennzeichnet eine geschätzte Position.
- **Chat-Tabs** öffnest du über das Chatmenü und **Als Tab öffnen**. Ziehe eine einzelne Nachricht am Griff mit den sechs Punkten auf einen sichtbaren Chat oder Tab. Bei einer einzelnen ausgewählten Nachricht lässt sich auch die Weiterleiten-Schaltfläche ziehen. Bestätige das Ziel und das Netz, bevor die Nachricht weitergeleitet wird.
- **Schnellfenster** aktivierst du in den Desktop-Einstellungen der Electron-App. **⌘ + Umschalt + Leertaste** auf dem Mac oder **Strg + Umschalt + Leertaste** unter Windows und Linux schaltet das aktuelle Fenster zwischen schwebender und normaler Ansicht um.
- **Chat-Einstellungen → Dein Aussehen → Mein Chatdesign** bietet eine eigene Farbe, Sprechblasenform, Hintergrundmuster und einen Ton innerhalb der App. Die Farbe kannst du aus dem Chatbild übernehmen. Der Designcode zum Teilen lässt die persönliche Tonwahl aus.

## Welche Daten folgen dir?

| Bereich                | Geräteübergreifend                                                                                    | Auf dem jeweiligen Gerät                                                        |
| ---------------------- | ----------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| Private Sammlungen     | Ordner, Auszüge, Verweise, Dateinamen, Terminverknüpfungen und Löschungen                             | Verschlüsselte Offline-Kopien der Dateien                                       |
| Personen und Tabs      | Zuordnungen, bevorzugtes Netz, Notizen, Duplikatoption und Tab-Liste                                  | Aktuell geöffnetes Fenster und Tastenkürzel                                     |
| Organisation           | Gespeicherte offene Punkte, ausgeblendete Vorschläge, Warnregeln, Ruheprofile und manuelle Laufzeiten | Berechnung der Vorschläge, Systemberechtigungen und Anrufhistorie für Ausnahmen |
| Chatdesign und Wrapped | Design, Tonwahl und ausgewählte Chats                                                                 | Auswertung und Diagramme                                                        |
| Sprachnachrichten      | Tempo und Stille-Einstellung, optional Transkripte mit Zeitmarken                                     | Aufnahme, Wiedergabestand, Lautstärke und Warteschlange                         |
| Suche und OCR          | Optional erkannte Texte innerhalb des gewählten Größenlimits                                          | Modellwahl, Downloads, API-Schlüssel und Dateiauswahl                           |

Für **Erkannten Text synchronisieren** und **Transkripte synchronisieren** brauchst du jeweils die eigene Freigabe unter **KI** auf jedem beteiligten Gerät. Die Übertragung nutzt den entsperrten Kontoschlüssel. Bei begrenztem Platz haben neuere OCR-Texte und der Transkripttext vor den Zeitmarken Vorrang.

Die Verschlüsselung des Kontoabgleichs schützt die privaten Dokumente auf dem Server. Auf dem Gerät liegen die lokalen Sammlungs- und Notizdaten im Speicher des jeweiligen App- oder Browserprofils. Offline heruntergeladene Anhänge werden dort zusätzlich mit einem geräteeigenen Schlüssel verschlüsselt.
