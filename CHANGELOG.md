# Changelog

## v0.1 – Phase 1: Grundlage
- Repo angelegt, `.gitignore` schließt `data/` und `reference/` aus (Referenz-HTML enthält alle Messdaten).
- `supabase/schema.sql` v2: Fremdschlüssel Zählerstände → Zähler; `created_at`/`updated_at` mit Trigger;
  Prüfregeln wie in der Referenz; ein Abschlag je Gruppe und Startdatum; `events.note` statt `events.text`;
  `anker_daily.smart_plug`; Policies mit `(select auth.uid())`; `anon` ohne Rechte.
- Login per E-Mail + Passwort statt Magic Link (wie M&M-Tracker; Magic Link landet auf dem iPhone in Safari
  statt in der installierten App). Registrierung in Supabase geschlossen.
- `view`/`ui` werden je Gerät im localStorage gehalten, nicht in `settings` (sonst springt die Ansicht
  auf allen Geräten um). `abschlag` und `version` aus dem Seed entfallen (Altbestand).
- `config.js` mit Supabase-URL und Publishable-Key.

## v0.1.1 – CLAUDE.md aufgeteilt
- Öffentliche `CLAUDE.md`: Arbeitsweise, Phasen, Mapping (auf Schema v2 aktualisiert), Rechenregeln.
- Referenzwerte, Tarife, Verträge, Zählerstände, Fahrzeugkonditionen und offene Punkte nach `data/REFERENZ.md`
  (nur lokal). Grund: öffentliches Repo, Mess- und Vertragsdaten gehören nicht hinein.

## v0.2 – Phase 2: Import
- Login-Seite (E-Mail + Passwort, „Passwort vergessen“) und Seite „Daten“ mit Datenstand je Tabelle.
- Startdaten-Import (`seed_state.json`): Vorschau mit Mengen und Kontrollsummen, Schreiben in fester Reihenfolge,
  Rückprüfung durch Zurücklesen. Tabellen ohne natürlichen Schlüssel nur in leere Tabellen oder mit
  „Vorhandene ersetzen“ (ersetzt nur Tabellen, für die der Seed Daten mitbringt; Tankbuch bleibt unberührt).
- Anker-CSV-Import: erkennt Spalten über normalisierte Namen (Anker nutzt U+2011 und U+202F in den Köpfen),
  Komma- und Semikolon-Format, zeigt neue / geänderte / ergänzte Tage vor dem Übernehmen. Leere Zellen
  überschreiben keine vorhandenen Werte.
- Zählabfragen brechen ab, wenn Supabase keine Anzahl liefert (sonst könnte ein zweiter Import doppeln).
- Summen exakt in Tausendsteln (Wh bzw. 0,1 ct).
- Tests: `node --test tests/*.test.mjs` (synthetisch im Repo; Referenztests lesen `data/`, sonst übersprungen).
- supabase-js 2.117.2 lokal unter `vendor/`.

## v0.3 – Phase 3: Rechenlogik
- `js/calc.js`: alle Kennzahlen der Referenz als reine Funktionen (Anker-Kennzahlen, Zeiträume und Vergleich,
  Zählerverteilung mit Zählertausch, Stromkosten nach Tagestarif mit Boni, PV-Ersparnis, Wert des Speichers,
  Amortisation mit Break-even, Abschlag-Check, Auto-Vergleich, Kilometer, Kosten & Ersparnisse je Jahr,
  Zählerabgleich, Wärmepumpe vorher/nachher). Nah am Original gehalten, damit Zeile für Zeile prüfbar.
- `stateFromDb`: Supabase-Zeilen → Rechenmodell; getestet, dass beide Wege identische Ergebnisse liefern.
- `sumRange` summiert exakt in Wh (Referenz: Fließkomma), Unterschied < 1e-9, trifft aber exakte ,x5-Werte.
- „Heute“ als Parameter statt `new Date()` (nur Fahrzeugbuch betroffen) – Tests bleiben stabil.
- `scripts/golden.mjs` + Differenztest über 35 Zeiträume gegen die Referenz-HTML, alle Referenzwerte getroffen.

## v0.4 – Phase 4a: Seiten (nur Anzeige)
- Alle Seiten der Referenz: Überblick, Kosten & Ersparnisse, PV-Anlage, Batterie, Zähler & Wärmepumpe, Stromkosten
  mit Abschlag-Check, Amortisation, Auto-Vergleich, Tanken & Laden, Daten. Zeitraum und Vergleich wie in der
  Referenz, Auswahl je Gerät gespeichert.
- `js/views.js`: Anzeige-Code der Referenz übernommen, Rechnung aus calc.js, Daten aus Supabase (`loadAll`).
- Eingaben vorerst gesperrt (Bearbeiten folgt in 4b); Import-Karten auf der Seite „Daten“.
- Private Details aus Seitentexten entfernt (Anbieter, feste Daten, Geräteaufbau, Laufleistung); das
  Smart-Meter-Datum kommt aus den Ereignissen.
- Layout-Korrektur: Hauptspalte wächst nicht mehr mit breiten Tabellen (Referenz scrollte am Handy seitlich).
- Chart.js 4.4.1 lokal (`vendor/`), Systemschrift statt Google Fonts (offline, keine Anfrage an Google).
- `scripts/compare.mjs`: Seitenvergleich Referenz ↔ App, 1.626 Textblöcke und 136 Diagramme identisch bis auf
  die gewollten Textänderungen.

## v0.4.1 – Fehlerbehebung Laden nach Update
- Problem: Nach dem Update auf v0.4 kombinierte der Browser die neue Seite mit zwischengespeicherten Dateien aus
  v0.2 (Styles, Skript). Ergebnis: keine Navigation, keine Kennzahlen, „Lade Daten …“ blieb stehen.
- Versionskennung `?v=` an allen Dateiverweisen und Modul-Imports (`scripts/set-version.mjs`), damit ein Update
  immer vollständig neue Dateien lädt.
- Lade- und Laufzeitfehler erscheinen als Hinweis am unteren Rand statt als halb leere Seite.
- Versionsanzeige in der Navigation.

## v0.5.0 – Phase 4b: Bearbeiten
- Erfassen, Ändern und Löschen wie in der Referenz: Zählerstände, Tarife, Abschläge, Investitionen, Tankvorgänge,
  Ladevorgänge, Fahrzeugbuch, Ereignisse. Jede Änderung schreibt genau einen Datensatz nach Supabase.
- Parameter (Batterie, PV-Offset, Amortisations-Regler, Autos) werden 0,7 s nach der letzten Änderung als
  Einstellungen gespeichert, damit beim Ziehen eines Reglers nicht jede Zwischenstellung geschrieben wird.
- Nach jeder Änderung rechnet die App neu; Speicherstatus in der Navigation („Speichert …“, „Gespeichert“).
- Scheitert ein Speichern (z. B. doppelter Abschlag am selben Tag), erscheint ein Hinweis und der Stand wird aus
  Supabase neu geladen – Anzeige und Datenbank laufen nicht auseinander.
- `scripts/edit-check.mjs`: 25 Prüfungen gegen ein simuliertes Supabase, alle grün. Nach Bearbeitungen stimmen
  die Kennzahlen weiter mit der Referenz überein (gleiche Änderungen dort gesetzt).
- Korrektur zu v0.4: Der Seitenvergleich zählte versteckte, leere Blöcke mit. Tatsächlich verglichen wurden
  210 sichtbare Textblöcke und 136 Diagramme; Ergebnis unverändert (nur gewollte Textabweichungen).
  `scripts/compare.mjs` berücksichtigt jetzt nur sichtbare Elemente.

## v0.6.0 – Phase 5: Handy-App und offline
- Installierbar („Zum Home-Bildschirm“): Manifest, Icons, Start auf der neuen Seite „Erfassen“.
- „Erfassen“: vier große Knöpfe für Zählerstand, Tanken, Laden und Fahrzeugbuch mit letztem Stand als Hilfe,
  Datum vorausgefüllt, Zahlentastatur, deutsche Zahlen („40,2“, „12.531,5“), Plausibilitätsprüfung (Stand oder
  Kilometerstand kleiner als zuvor → Rückfrage), €/l bzw. €/kWh und Verbrauch seit letztem Stand live.
- Offline: Service Worker hält die App vor, der letzte Datenstand liegt je Nutzer im Gerät. Ohne Netz erfasste
  Einträge werden vorgemerkt und bei Netz in Reihenfolge gesendet; Hinweise „Offline – Stand vom …“ und
  „n Einträge warten auf Senden“. Lehnt Supabase einen vorgemerkten Eintrag ab, wird er verworfen und gemeldet.
- Start zeigt sofort den lokalen Stand und aktualisiert dann aus Supabase (schneller Start am Handy).
- Abmelden fragt nach, wenn noch Einträge warten, und löscht den lokalen Stand.
- iOS: Eingabefelder mit 16 px Schrift (sonst zoomt Safari beim Antippen hinein).
- `scripts/offline-check.mjs`: 21 Prüfungen (Service Worker, Erfassen, offline vormerken, Neustart offline,
  Senden bei Netz, Serverfehler, Offline-Start ohne Sitzung) grün.

## v0.7.0 – Zahlungsbuch, Tarifrechner, Korrekturen
- **Zahlungsbuch** (Stromkosten und „Erfassen“): Abschläge, Erstattungen, Boni, Nachzahlungen; „Vorschlag übernehmen“
  legt die geplanten Abschläge aus dem Abschlagsplan an. Erfasste Abschläge ersetzen im Abschlag-Check die Annahme.
- **Abrechnung prüfen**: je Abrechnungsjahr Kosten laut Verbrauch × Tarif (abzüglich Boni) gegen den netto
  geflossenen Betrag; Erstattung/Nachzahlung gehört zum zuletzt beendeten Jahr.
- **Boni als Einzelposten** je Vertrag, optional mit Mengenbedingung (z. B. voller Neukundenbonus erst ab einer
  Jahresmenge); „In Posten aufteilen“ übernimmt die bisherige Notiz. Erhaltene Boni aus dem Zahlungsbuch.
  Braucht das Datenbank-Update `docs/UPDATE_V07.sql`.
- **Korrektur Abschlag-Check** (Abweichung von der Referenz): Offene Abschläge zählen mit dem Betrag, der an ihrem
  Fälligkeitstag gilt. Vorher wurde ein ab einem späteren Datum geänderter Abschlag ignoriert und das erwartete
  Ergebnis zu hoch ausgewiesen. Neue Zeilen „Nächster Abschlag“ und Quelle „laut Zahlungsbuch“/„angenommen“.
- **Break-even einheitlich**: Überblick und Kosten & Ersparnisse zeigen denselben Monat wie die Amortisation
  (vorher: Investition ÷ Jahresersparnis bzw. lineare Restlaufzeit – drei verschiedene Zahlen).
- **Gesamtbilanz Energie** (Kosten & Ersparnisse): PV-Ersparnis, Tarifwechsel gegenüber dem Vorvertrag und Boni
  getrennt – bewusst nicht in der Amortisation, weil Boni und Tarifwechsel auch ohne PV angefallen wären.
- **Tarifrechner** (neue Seite): Angebote mit dem Verbrauch der letzten 365 Tage (optional inkl. E-Auto), Jahr 1 mit
  Boni und ab Jahr 2; Wallbox nach §14a EnWG (ohne, Modul 1, Modul 2, Modul 1+3) und intelligentes Messsystem.
  Werte des Netzbetreibers als Eingabe, keine geschätzten Standardwerte.
- **Überblick**: Monatsgrafik ohne Vergleich über die volle Breite; gepunktete Linie „Netzbezug laut Zähler“ auch vor
  dem Smart Meter (Genauigkeit hängt an der Zahl der Ablesungen); Vergleichsgrafik mit kräftigeren Farben,
  Zeitraum in der Legende und beiden Zeiträumen im Tooltip.
- **Stromkosten**: Erklärung der monatlichen Kosten; Tooltip mit kWh, Arbeitspreis- und Grundpreisanteil.
- „Erfassen“: fünfter Knopf „Zahlung“ (Betrag aus dem Abschlagsplan vorausgefüllt).
- Tests: 39 Unit-Tests; `scripts/v07-check.mjs` 20 Prüfungen; Seitenvergleich zählt Diagramme jetzt als gleich,
  wenn alle Datenreihen der Referenz unverändert enthalten sind (zusätzliche Reihen erlaubt).

## v0.8.0 – Ausbau-Szenario „Weg B“
- **Neue Seite „Ausbau (Weg B)“**: grobe Amortisation für PV-Erweiterung, Zusatzspeicher und Wallbox gegenüber der
  heutigen Anlage, mit dem E-Auto ausdrücklich eingerechnet. Grund: Wallbox und PV-Erweiterung werden für das Auto
  angeschafft, eine Rechnung ohne Auto unterschätzt den Nutzen.
- Tagesmodell über die letzten 365 Tage (Anker + Netzbezug Allgemeinstrom laut Zähler), Reihenfolge Haus →
  Klimaanlage → Auto → Speicher → Einspeisung, optional abends Speicher → Auto. Kalibriert auf den gemessenen
  genutzten Solarstrom der heutigen Anlage (Faktor wird angezeigt).
- Ergebnis getrennt nach Paket, Anteil PV/Speicher und Anteil Wallbox; Auto-Anteile erst ab Übergabe des E-Autos
  (Startdatum aus dem Auto-Vergleich). Alternative ohne Wallbox umschaltbar: öffentlich laden oder Steckdose
  (deren Kosten mindern dann die Wallbox-Investition).
- **§14a EnWG an/aus**: eigener Betrag oder Modul 1, 2 bzw. 1+3 aus dem Tarifrechner (mit dem Netzladen des Szenarios).
- Kosten ohne Vorgabewerte (Angebotswerte gehören nicht ins öffentliche Repo); Hinweis, solange sie fehlen.
  Parameter in `settings.data.ausbau`, kein Schema-Update nötig.
- Bewusst unverändert: Der Auto-Vergleich bleibt wie in der Referenz. Die Seite weist darauf hin, dass der
  Wallbox-Vorteil nicht zusätzlich zum Auto-Vergleich gezählt werden darf.
- THG-Prämie nicht enthalten (gehört zum Auto, fällt mit jeder Lademöglichkeit an).
- Tests: 49 Unit-Tests (neu `tests/ausbau.test.mjs`), `scripts/v08-check.mjs` 24 Prüfungen; Seitenvergleich,
  Bearbeiten, Offline und v0.7 unverändert bestanden.

## v0.9.0 – Investition verfolgen (Wallbox, E-Auto zu Hause)
- **Schema v4** (`docs/UPDATE_V09.sql`, vor dem ersten Speichern einer Kategorie ausführen): `investments.category`
  (PV/Speicher, Wallbox, Sonstiges; leer = PV/Speicher). Ohne gesetzte Kategorie wird die Spalte nicht gesendet.
- **Amortisation**: Kategorie je Investition. Ab der ersten Wallbox-Investition zählt Laden zu Hause (Ladebuch, Ort
  „zu Hause“) als Ersparnis gegenüber öffentlichem Laden: kWh × (öffentlicher Preis − Arbeitspreis). Prognose
  ab Übergabe des E-Autos aus dem Auto-Vergleich (kWh zu Hause pro Jahr). Solarstrom im Auto steckt schon in der
  PV-Ersparnis (Anker „genutzt“) und wird nicht doppelt gezählt. Grund: Die Wallbox ist mehr als die Hälfte des
  Nutzens des Ausbaus; ohne sie sähe die Amortisation nach dem Einbau deutlich zu schlecht aus.
  Ohne Wallbox-Investition bleibt alles wie in der Referenz (Break-even in Überblick und Kosten & Ersparnisse
  rechnet mit, weil alle drei dieselbe Zeitleiste nutzen).
- **Stromkosten**: Block „E-Auto zu Hause“ (geladen zu Hause, geschätzter Netzanteil, Allgemeinstrom ohne E-Auto,
  Ersparnis gegenüber öffentlich) und Hinweis zum Abschlag ab Übergabe des E-Autos (erwartete kWh und € pro Monat),
  weil die Hochrechnung aus Zählerständen den neuen Verbrauch erst nach einigen Wochen kennt.
- **Tarifrechner**: Der Netzanteil des Ladens zu Hause wird aus dem Allgemeinstrom herausgerechnet, damit
  „inkl. E-Auto“ nicht doppelt zählt.
- **Ausbau (Weg B)**: Hinweis auf Doppelzählung mit dem Auto-Vergleich entfernt (der Auto-Vergleich ist ein
  allgemeiner Vergleich E-Auto gegen Verbrenner), stattdessen Verweis auf die Amortisation.
- Beispielwerte in Kommentaren (Boni-Posten) durch neutrale Zahlen ersetzt.
- Tests: 55 Unit-Tests (neu `tests/v09.test.mjs`), `scripts/v09-check.mjs` 13 Prüfungen; Seitenvergleich,
  Bearbeiten, Offline, v0.7 und v0.8 unverändert bestanden.

## v0.10.0 – Wetter
- **Schema v5** (`docs/UPDATE_V10.sql`): Tabelle `weather_daily` (Tagesmitteltemperatur, Globalstrahlung kWh/m²,
  Sonnenstunden) mit RLS wie alle Tabellen. Fehlt sie, läuft die App ohne Wetter weiter und zeigt einen Hinweis.
- **Datenquelle Open-Meteo** (`js/weather.js`, frei, ohne Schlüssel): Archiv bis etwa 6 Tage vor heute, die letzten
  Tage aus der Vorhersage-API. Ortssuche über Open-Meteo, Koordinaten auf 0,01° gerundet und nur in
  `settings.data.wx` gespeichert. Fehlende Tage werden beim Öffnen ergänzt, die letzten 10 Tage immer neu geholt.
- **Wärmepumpe wetterbereinigt** (Zähler & Wärmepumpe): Gradtage nach VDI 3807 (Raum 20 °C, Heizgrenze 15 °C,
  einstellbar) je Ableseintervall; Modell „Grundlast je Tag + Heizarbeit je Gradtag“ (kleinste Quadrate), getrennt
  vor und nach dem Gerätetausch; Jahresverbrauch auf das Wetter der letzten 365 Tage umgerechnet. Grund: Der
  bisherige Vergleich alt/neu hängt stark davon ab, wie kalt der jeweilige Winter war.
- **PV und Wetter** (PV-Anlage): Erzeugung gegen Einstrahlung je Monat, Ertragsfaktor (kWh je kWp und kWh/m²),
  Jahresvergleich getrennt nach Sonne und Anlage, auffällige Sonnentage (Hinweis auf Abregelung bei vollem Speicher).
- **Überblick**: Satz zur Sonne im laufenden Monat gegenüber dem Vorjahreszeitraum.
- Service Worker cacht `js/weather.js`; Open-Meteo geht wie Supabase immer direkt ins Netz.
- Anleitung für Updates: `docs/ANLEITUNG_UPDATES.md`.
- Tests: 62 Unit-Tests (neu `tests/v10.test.mjs`), `scripts/v10-check.mjs` 22 Prüfungen mit simuliertem Open-Meteo;
  alle bisherigen Prüfungen unverändert bestanden. Der echte Abruf ließ sich in der Entwicklungsumgebung nicht
  testen (Netzsperre), er läuft erstmals im Browser.

## v0.11.0 – Wärmepumpe laut Gerät, Wetter je Tag
- **Schema v6** (`docs/UPDATE_V11.sql`): Tabelle `hp_energy` (Auflösung Stunde/Tag/Monat, Strom nach Heizung,
  Warmwasser, Kühlung und Zuheizer, erzeugte Wärme, Außen-, Vorlauf- und Warmwassertemperatur) mit RLS.
- **Import des App-Exports der Wärmepumpe** (Daten → „Wärmepumpe: App-Export importieren“, `js/hp.js`): Vorschau,
  dann Speichern; vorhandene Zeitpunkte werden überschrieben, nichts gelöscht. Erzeugte Wärme = Strom-Anteil +
  Umgebungs-Anteil laut Export. Abgleich mit dem Zähler: Gerät und Zähler liegen über elf Monate auf etwa 1 %.
- **Zähler & Wärmepumpe → „Wärmepumpe laut Gerät“**: Strom, Wärme, Arbeitszahl (ohne Kühlung), Anteil
  Warmwasser für die letzten 12 Monate; Monatsgrafik (Heizung, Warmwasser, Kühlung, Zähler, Arbeitszahl),
  Tagesgrafik der letzten 90 Tage mit Außentemperatur, Monatstabelle mit Gradtagen und Heizstrom je Gradtag
  (nur Monate ab 100 Gradtagen).
- **PV und Wetter je Tag** bei Zeiträumen bis 62 Tage (wie die übrigen Grafiken), sonst je Monat.
- **Wetter im Tooltip** der Tagesgrafiken (Überblick Tagesbilanz, PV: Autarkie, Ertrag, Verwendung).
- Bewusst unverändert: Die Verteilung des Wärmepumpen-Zählers auf Tage bleibt gleichmäßig (Referenz). Eine
  Verteilung nach dem Geräteprofil wäre genauer und ist als eigener Schritt vorgeschlagen.
- Tests: 66 Unit-Tests (neu `tests/v11.test.mjs`, synthetische `tests/fixture_hp.csv`), `scripts/v11-check.mjs`
  17 Prüfungen; alle bisherigen Prüfungen unverändert bestanden.

## v0.12.0 – Wärmepumpen-Zähler nach Geräteprofil verteilt
- Zwischen zwei Ablesungen verteilt die App den Verbrauch der Wärmepumpe jetzt nach dem Profil aus der
  Wärmepumpen-App: Tageswerte, sonst Monatswert (abzüglich vorhandener Tageswerte) gleichmäßig auf die übrigen
  Tage des Monats. Nur wenn jeder Tag des Intervalls einen Wert hat; die Zählersumme je Intervall bleibt exakt.
  Grund: Die gleichmäßige Verteilung verschob Verbrauch zwischen Monaten (z. B. Februar/März und April um
  40–60 kWh); mit Profil liegen die Monate auf wenige kWh am Gerät. Abgestimmte Abweichung von der Referenz,
  wirkt nur mit importierten Gerätedaten (Seed und Seitenvergleich unverändert).
- Gerätedaten gelten erst ab dem Tauschtag (Ereignis Wärmepumpe/Gerät); im Tauschmonat wird der Monatswert nur
  auf die Tage ab dem Tausch verteilt, Intervalle der alten Wärmepumpe bleiben gleichmäßig.
- Wirkt überall, wo Tageswerte der Wärmepumpe genutzt werden (Monatsverbrauch, Jahresvergleich, Kosten je Monat,
  Zeiträume); Abschlag-Check und Intervallwerte ändern sich nicht (Summen je Ablesung bleiben gleich).
- Tests: 68 Unit-Tests (2 neue in `tests/v11.test.mjs`); alle Browser-Prüfungen und der Seitenvergleich bestanden.

## v0.13.0 – Zeitraum auf „Zähler & Wärmepumpe“
- Die Zeitraumleiste (gesamter Zeitraum, 12 Monate, Jahr, Quartal, Monat, frei, mit Vergleich) erscheint jetzt auch auf
  „Zähler & Wärmepumpe“; die Auswahl gilt wie bisher für alle Seiten gemeinsam.
- **Wärmepumpe laut Gerät**: Kennzahlen (Strom, Wärme, Arbeitszahl, Warmwasser-Strom pro Tag) für den Zeitraum, mit
  Vergleichswert und Abweichung; Monatsgrafik und Tabelle nur mit den Monaten im Zeitraum; Tagesgrafik für den
  ganzen Zeitraum bis 92 Tage, sonst die letzten 90 Tage. Fehlende Tageswerte werden aus dem Monatswert gleichmäßig
  verteilt (`hpDayRows`, ab dem Tauschtag) und hell dargestellt; der Hinweis nennt die Abdeckung.
  Grund: Vergleiche wie „Oktober 2026 gegen Oktober 2025“ für die neuen Warmwasser-Zeitfenster.
- **Verbrauch pro Monat** (Zähler) folgt dem Zeitraum, bis 62 Tage je Tag. Abgestimmte Abweichung von der Referenz
  (Diagramm mt-month, „Gesamter Zeitraum“ unverändert), im Kopf von `scripts/compare.mjs` vermerkt.
- **Wärmepumpe wetterbereinigt**: Grafik und Tabelle zeigen die Ableseintervalle im Zeitraum; das Modell rechnet
  weiterhin mit allen Daten.
- Unverändert: Zählerstände, Abgleich Hauptzähler, alt gegen neu, Monate im Jahresvergleich.
- Tests: 69 Unit-Tests, `scripts/v13-check.mjs` 15 Prüfungen; `v11-check` an die Tauschtag-Regel angepasst.

## v0.14.0 – Gastzugang (nur lesen)
- **Schema v7** (`docs/UPDATE_V14.sql`): Tabelle `shares` (Besitzer gibt Gast frei, nur per SQL Editor änderbar),
  Funktionen `eb_can_read`/`eb_can_write` und je Tabelle getrennte Regeln: Lesen eigene oder freigegebene Zeilen,
  Schreiben/Ändern/Löschen nur eigene und nur, wenn man nirgends Gast ist. Ersetzt die Regel `own_rows`.
  Grund: „nur lesen“ muss die Datenbank durchsetzen, weil der Schlüssel der App öffentlich ist.
  Lokal mit PostgreSQL 16 geprüft (Schema v2 bis v7, zweimal ausgeführt): Gast liest alles, Einfügen, Ändern,
  Löschen und neue Freigaben scheitern; Fremde sehen nichts; Besitzer schreibt wie bisher; anon hat keinen Zugriff.
- **App**: erkennt den Gast über `shares` und schaltet in den Nur-Lese-Modus (`body.ro`): Hinweis oben, Eingaben,
  Erfassen, Importe und Bearbeiten gesperrt, kein Wetter-Abruf, keine Schreibanfragen; Zeitraum und Ansicht bleiben
  wählbar (nur auf dem Gerät gespeichert).
- Tests: `scripts/v14-check.mjs` 15 Prüfungen; alle bisherigen Prüfungen und Seitenvergleich unverändert.

## v0.15.0 – Stundenexporte der Wärmepumpe, Summen über den Balken
- **Wärmepumpe:** Exporte, die nur Stundenwerte enthalten, werden jetzt ausgewertet. Vollständige Tage (mindestens
  23 Stunden) werden aus den Stunden gebildet, Monate ohne Monatszeile aus den Tagen (in der Tabelle mit „bis …“
  als unvollständig markiert). Echte Tages- und Monatszeilen haben Vorrang; abgeleitete Monate werden nicht auf
  fehlende Tage verteilt. Grund: Ein Export vom 04.10. enthielt nur Stunden, die Anzeige endete deshalb am 01.10.
- **Summen über den Balken** in allen Balkendiagrammen (gestapelt: Gesamtwert über dem Stapel), sobald die Balken
  breit genug sind (mindestens 14 px – am Handy bei vielen Tagen daher ausgeblendet). Abschaltbar je Diagramm.
- Tests: 70 Unit-Tests; `v13-check` prüft die Summen; `v08-check` wartet nach dem Verkleinern auf die Diagramme.

## v0.16.0 – Zeitraum für das ganze Tool (außer Amortisation und Auto-Vergleich)
- Die Zeitraumleiste erscheint zusätzlich auf **Tanken & Laden**, **Tarifrechner** und **Ausbau (Weg B)**; sie gilt
  weiterhin gemeinsam für alle Seiten. Ohne Leiste: Amortisation (ganze Laufzeit), Auto-Vergleich (Prognose),
  Erfassen und Daten.
- **Tanken & Laden:** Kennzahlen (Verbrauch, Spritpreis, Tankkosten, Ladepreis), Fahrzeug-Kennzahlen (km, Kosten,
  ct/km), Grafiken und Listen im Zeitraum, mit Vergleichswert und Abweichung. „Gesamter Zeitraum“ zeigt alles wie
  bisher (Fahrzeug-Kennzahlen dann weiter für die letzten 12 Monate).
- **Tarifrechner:** bei Jahr, Quartal, Monat oder frei der Verbrauch des Zeitraums aufs Jahr hochgerechnet, mit
  Hinweis unter 300 Tagen (Winter/Sommer verzerren); bei „Gesamt“ und „12 Monate“ wie bisher die letzten 365 Tage.
- **Ausbau (Weg B):** bei „Jahr“ das gewählte Kalenderjahr als Basisjahr, wenn es vollständig in den Anker-Daten
  liegt; sonst die letzten 365 Tage mit Hinweis.
- **Stromkosten:** Zahlungsbuch-Liste im Zeitraum; **Zähler:** Liste der Ablesungen im Zeitraum (inklusive des Stands
  am Tag nach dem Ende). Abschlag-Check, Abrechnung prüfen und Boni bleiben vertragsbezogen und sagen das jetzt dazu.
- Seitenvergleich: neue, gewollte Abweichungen nur bei gewähltem Zeitraum (im Kopf von `compare.mjs` vermerkt).
- Tests: `scripts/v16-check.mjs` 14 Prüfungen; `v08-check` wartet bis zu 4 s auf stabile Handybreite.

## v0.17.0 – Auto-Vergleich: Räder, Überführung, THG-Prämie getrennt
- Neue Fahrzeugbuch-Kategorien **„Räder/Reifen“** und **„Überführung“**. Die beiden bisher unter „Sonstiges“
  gebuchten Einträge (Überführungskosten, Winterräder) wurden auf Wunsch in Supabase umgebucht.
- **Auto-Vergleich:** Balken „Kosten über 36 Monate“ zeigt Räder (Räderwechsel + Räder/Reifen aus dem Fahrzeugbuch),
  Überführung und **THG-Prämie (als Gutschrift, negativ)** getrennt statt in „Sonstiges“. Die Summen ändern sich
  nicht. Die Überführung des Leon ist bereits bezahlt und zählt für die 36 Monate nicht mit.

## v0.18.0 – Erstattungen und Gutschriften in der Amortisation
- **Schema** (`docs/UPDATE_V18.sql`): Investitions-Kategorie `refund` erlaubt.
- Neue Kategorie **„Erstattung/Gutschrift“**: Betrag positiv mit Datum des Geldeingangs (§14a-Gutschrift, Förderung,
  THG-Prämie). Zählt als **Ersparnis** im Monat des Eingangs, nicht als Investition; Kennzahlen nennen den Anteil,
  die Investitionstabelle zeigt die Summe getrennt. Abschlags-Erstattungen aus dem Zahlungsbuch zählen weiterhin nicht
  (eigenes Geld zurück).
- **Prognose:** §14a-Gutschrift (Wert der Ausbau-Seite, nur mit Wallbox-Investition, ab Übergabe des E-Autos) und
  THG-Prämie (Auto-Vergleich, ab Übergabe), jeweils als Jahresbetrag. Gebuchte Gutschriften mit „14a“ bzw. „THG“ im
  Namen ersetzen die Prognose für die folgenden 12 Monate. Beide unter „Annahmen“ abschaltbar.
- Die THG-Prämie ist auf Wunsch enthalten (Standard: an), wird aber ausdrücklich als „nicht durch die Investition
  verursacht“ gekennzeichnet: Sie fällt für jedes E-Auto an und verschiebt den Break-even spürbar nach vorn.
- Tests: 73 Unit-Tests (neu `tests/v18.test.mjs`), `scripts/v18-check.mjs` 10 Prüfungen; alles Übrige unverändert.

## v0.19.0 – Tagesprofil Wärmepumpe
- Neuer Abschnitt **„Tagesprofil (Stundenwerte)“** unter „Wärmepumpe laut Gerät“ (Seite Zähler & Wärmepumpe):
  ein Tag je Stunde als gestapelte Balken Heizung/Warmwasser/Zuheizer, dazu Linien Warmwasser-, Außen- und
  Vorlauftemperatur (Vorlauf ausgeblendet, per Legende zuschaltbar). Keine Summen über den Stundenbalken.
- **Vergleichstag:** zweiter Tag als eigener, halbtransparenter Stapel, Temperaturlinien gestrichelt; Tabelle mit
  beiden Tagen nebeneinander. Auswahl wird je Gerät gespeichert.
- Auswertung je Tag: Strom gesamt / Heizung / Warmwasser, Zuheizer, erzeugte Wärme, Arbeitszahl,
  **Warmwasser-Ladungen** mit Uhrzeit und kWh (zusammenhängende Stunden), höchste Warmwassertemperatur mit Uhrzeit
  und Kennzeichnung ab 58 °C (Desinfektion/Hochtemperatur), Laufstunden, Außentemperatur, Stunden im Export.
- Unabhängig von der Zeitraumleiste (es gibt nur wenige Tage mit Stundenwerten); Tage mit weniger als 24 Stunden
  werden markiert. Ohne Stundenwerte erscheint ein Hinweis auf den Export „letzte 3 Tage“.
- Kein Datenbank-Update nötig (Stundenwerte liegen seit v0.11 in `hp_energy`).
- Tests: 74 Unit-Tests, neu `scripts/v19-check.mjs` 23 Prüfungen; alles Übrige unverändert.

## v0.20.0 – Angebote mit Positionen
- **Amortisation → Angebote:** Handwerker-Angebote mit Nummer, Datum, Firma und Positionen (Menge, Artikel,
  Einzelpreis, Summe). Jede Position wird **PV/Speicher**, **Wallbox** oder **gemeinsam** zugeordnet; gemeinsame
  Positionen werden nach einem einstellbaren PV-Anteil aufgeteilt (Vorgabe 75 %). Fälligkeit je Position
  „nach Montage“ oder „nach Anmeldung“.
- **Buchen:** „Als bezahlt buchen“ legt je Fälligkeit Investitionen für PV/Speicher und Wallbox mit dem
  Zahlungsdatum an; „Buchung zurücknehmen“ löscht sie wieder. Bis dahin zählt ein Angebot nicht als Investition,
  die Kennzahl nennt den offenen Betrag. Ändern sich Positionen nach dem Buchen, erscheint ein Hinweis.
- **Ausbau-Seite:** Kosten wahlweise aus Quellen statt von Hand: Handwerker aus Angeboten mit „Für die
  Ausbau-Seite verwenden“, Hardware aus gebuchten Investitionen ab einem Datum (ohne Erstattungen und ohne
  Buchungen aus Angeboten, damit nichts doppelt zählt; Wallbox-Anteil = Kategorie Wallbox).
- Angebote liegen in `settings.data.offers`: **kein Datenbank-Update nötig.** Keine Angebotswerte im Repo.
- Rundung auf Cent kaufmännisch ohne Gleitkomma-Fehler.
- Tests: 79 Unit-Tests (neu `tests/v20.test.mjs`), neu `scripts/v20-check.mjs` 26 Prüfungen; alles Übrige unverändert.

## v0.21.0 – Zeitraum für „Verbrauch pro Tag zwischen den Ablesungen“
- Die Grafik auf „Zähler & Wärmepumpe“ folgt jetzt der Zeitraumleiste: Achse nur im gewählten Zeitraum, Intervalle
  am Rand abgeschnitten (der Wert bleibt der Tagesdurchschnitt des ganzen Ableseintervalls).
- Mit Vergleichszeitraum: zusätzliche gestrichelte Linien, auf die Tage des Zeitraums verschoben; der Tooltip nennt
  das Originaldatum.
- Hinweis unter der Grafik: Ablesungen im Zeitraum je Zählpunkt und Intervalle, die über den Rand reichen.
- „Gesamter Zeitraum“ unverändert. Kein Datenbank-Update nötig.
- Tests: 79 Unit-Tests, neu `scripts/v21-check.mjs` 12 Prüfungen; Seitenvergleich: mt-rate als gewollte Abweichung.

## v0.22.0 – Trendlinien und Spritpreis je Tankvorgang
- **Tanken & Laden → „Verbrauch und Spritpreis“:** €/l für **jeden** Tankvorgang auf seinem Datum (Teilbetankungen
  als hohler Punkt), gestrichelte Linie mit dem Ø-Preis im Zeitraum (nach Litern gewichtet). Verbrauch l/100 km
  weiterhin je Volltank-Intervall. Datumsachse für beide Reihen; Zeitraum oben gilt.
- **Trendlinien** (gepunktet, lineare Ausgleichsgerade) für Spritpreis und Verbrauch sowie in „Verbrauch pro Tag
  zwischen den Ablesungen“ je Zählpunkt (nach Tagen gewichtet). Steigung je Monat im Hinweis unter der Grafik; bei
  Zeiträumen über mehrere Jahreszeiten der Hinweis, dass der Trend vor allem die Jahreszeit zeigt.
- Rechenkern: `linTrend` (reine Funktion). Kein Datenbank-Update nötig.
- Tests: 82 Unit-Tests (neu `tests/v22.test.mjs`), neu `scripts/v22-check.mjs` 16 Prüfungen; alles Übrige unverändert.

## v0.23.0 – Gleitender Durchschnitt statt Trendgerade beim Strom
- „Verbrauch pro Tag zwischen den Ablesungen“: Die Trendgerade aus v0.22 lief bei Daten über mehrere Jahreszeiten
  rechnerisch gegen 0. Ersetzt durch den **gleitenden Durchschnitt der letzten 30 Tage** je Zählpunkt (gepunktet,
  Tageswerte wie in „Verbrauch pro Monat“, mindestens 15 Tage mit Wert). Das Fenster reicht vor den Zeitraumbeginn,
  damit die Linie am Anfang nicht fehlt. Hinweis: Ø der letzten 30 Tage gegenüber den 30 Tagen davor.
- **Wärmepumpe wetterbereinigt:** Heizung in kWh je Gradtag für die letzten 30 Tage (Grundlast laut Wetter-Modell
  abgezogen, passende Seite des Gerätetauschs), Vergleich mit den 30 Tagen davor. Unter 20 Gradtagen (Sommer) kein
  Wert, sondern ein Hinweis. Ohne Wetterdaten entfällt die Zeile.
- Tanken: Trendgeraden für Spritpreis und Verbrauch bleiben (keine Jahreszeit-Abhängigkeit wie beim Strom).
- Rechenkern: `movingAvg` (reine Funktion), `wpDegreeDay` in createCalc. Kein Datenbank-Update nötig.
- Tests: 83 Unit-Tests, neu `scripts/v23-check.mjs` 12 Prüfungen; alles Übrige unverändert.

## v0.24.0 – Gleitender Durchschnitt auch beim Tanken
- „Verbrauch und Spritpreis“: Die Trendgeraden aus v0.22 entfallen (Spritpreise verlaufen nicht linear). Stattdessen
  gepunktet der **gleitende Ø über die letzten 5 Tankvorgänge** (€/l, nach Litern gewichtet = Kosten ÷ Liter,
  Teilbetankungen eingeschlossen, ab 3 Tankvorgängen) und über die **letzten 3 Volltank-Intervalle** (l/100 km, nach
  km gewichtet = Liter ÷ km, ab 2 Intervallen). Gerechnet über das ganze Tankbuch, damit das Fenster am Zeitraumbeginn
  nicht leer ist. Die gestrichelte Ø-Linie des Zeitraums bleibt.
- Hinweis: aktueller gleitender Wert gegenüber dem Wert 5 Tankvorgänge bzw. 3 Intervalle davor.
- Rechenkern: `movingAvgN` (reine Funktion) ersetzt `linTrend`. Kein Datenbank-Update nötig.
- Tests: 81 Unit-Tests (`tests/v24.test.mjs` ersetzt `tests/v22.test.mjs`), `scripts/v22-check.mjs` angepasst
  (18 Prüfungen); alles Übrige unverändert.

## v0.25.0 – Wasser
- **Schema** (`docs/UPDATE_V25.sql`): Zählergruppe `water` erlaubt (Stände in m³). **Vor dem Merge ausführen.**
- **Zähler & Wärmepumpe → Wasser:** „Wasserzähler anlegen“, danach Stände in m³ wie beim Strom (Erfassen → Zählerstand
  oder Zählerseite). Kennzahlen im gewählten Zeitraum mit Vergleich: m³, Liter pro Tag, Liter pro Person und Tag
  (bundesweit üblich etwa 125 l), Kosten geschätzt aus Wasser- und Abwasserpreis je m³ plus optionaler Grundgebühr.
  Grafik: Liter pro Tag je Ableseintervall mit gleitendem 30-Tage-Durchschnitt. Hinweis bei auffälligem Verbrauch
  (Intervall über 150 % des Medians, ab 4 Intervallen): WC-Spülung und Hähne prüfen.
- Einstellungen (Personen, Preise) in `settings.data.water`; Kosten & Ersparnisse zeigt eine Zeile „Wasser (in den
  Nebenkosten)“, sobald ein Wasserzähler mit Preisen existiert.
- Erfassen und Ablesetabelle zeigen die Einheit je Zähler (kWh bzw. m³), Hinweis beim Erfassen in Litern.
- Fehlerbehebung: Die Zählerauswahl auf der Zählerseite sprang beim Neuzeichnen auf den ersten Zähler zurück; ein Stand
  konnte so beim falschen Zähler landen.
- Tests: 85 Unit-Tests (neu `tests/v25.test.mjs`), neu `scripts/v25-check.mjs` 19 Prüfungen; Seitenvergleich: #rd-tbl
  mit Einheit je Zähler als gewollte Abweichung.

## v0.26.0 – Durchschnitt im Tagesprofil Wärmepumpe
- **Referenz:** Ø der letzten 7 vollständigen Tage (24 Stunden) vor dem gewählten Tag, gleitend; Tage mit Desinfektion
  (Warmwasser ≥ 65 °C oder Zuheizer) und unvollständige Tage zählen nicht. Grau gestrichelt in der Grafik: Ø Strom je
  Stunde und Ø Warmwassertemperatur – immer, mit oder ohne Vergleichstag.
- **Tabelle:** zusätzliche Spalte „Ø n Tage“. Bei einem unvollständigen Tag (z. B. heute bis 10 Uhr) rechnet sie nur die
  gleichen Stunden, damit kein halber Tag gegen ganze Tage steht. Hinweis darunter nennt die Tage und Ausschlüsse.
- **Start:** Beim Öffnen der App steht „Tag“ immer auf dem neuesten Tag mit Stundenwerten, der Vergleich ist leer. Die
  Auswahl gilt nur bis zum nächsten Start (bisher gespeichert).
- Rechenkern: `hpDayAverage` in createCalc. Kein Datenbank-Update nötig.
- Tests: 86 Unit-Tests (neu `tests/v26.test.mjs`), neu `scripts/v26-check.mjs` 12 Prüfungen, `v19-check` an den neuen
  Start angepasst; alles Übrige unverändert.

## v0.27.0 – PV-Prognose
- **Schema** (`docs/UPDATE_V27.sql`): Tabelle `pv_forecast` (Prognosetag, Erstellungstag, kWh, Band, Einstrahlung,
  Faktor) mit Row Level Security wie die übrigen Tabellen.
- **PV → Prognose:** Vorhersage der Einstrahlung für 14 Tage (Open-Meteo) mal Ertragsfaktor der Anlage. Faktor je
  Kalendermonat aus allen gemessenen Jahren (Summe ÷ Summe), für die nächsten Tage gemischt mit den letzten 30 Tagen;
  Bandbreite aus der gemessenen Streuung des Monats. Kennzahlen heute, morgen, nächste 7 Tage.
- **Nachjustieren:** Jede Prognose wird beim Öffnen (einmal je Tag) gespeichert und später mit der Messung verglichen:
  Grafik „Prognose gegen Messung“ (letzte 30 Tage) und Trefferquote (Ø Abweichung, Tage ab 0,5 kWh, Gesamtabweichung).
- **Ausblick 12 Monate:** gemessen bis gestern + Vorhersage + übrige Tage mit typischer Einstrahlung (Ø der eigenen
  Wetterjahre) × Monatsfaktor, mit Vorjahreswert.
- Gastzugang ruft weiterhin kein Wetter ab; Gäste sehen die zuletzt gespeicherte Vorhersage. Ohne Tabelle läuft die
  Anzeige, nur ohne Speichern (Hinweis).
- Noch nicht enthalten (folgt mit dem Ausbau): Abregelung bei vollem Speicher, Anlagenänderung.
- Tests: 89 Unit-Tests (neu `tests/v27.test.mjs`), neu `scripts/v27-check.mjs` 18 Prüfungen; alles Übrige unverändert.

## v0.28.0 – Prognose: Rückblick mit gemessenem Wetter
- „Prognose gegen Messung“ zeigt sofort die letzten 30 Tage: Messung (Balken), **Modell mit dem gemessenen Wetter**
  (gestrichelt; Ertragsfaktor je Tag nur aus den Tagen davor, also ohne Vorschau auf die Messung) und die gespeicherten
  **echten Prognosen** als Punkte, sobald es Tage mit Messung gibt. Abstand Modell – Prognose = Fehler der
  Wettervorhersage.
- Kennzahl Trefferquote: Prognose, solange noch keine verglichen ist das Modell; beide im Untertitel.
- Hinweis „Erster echter Vergleich: Tag (Prognose vom …: x kWh), sobald die Anker-Daten dieses Tages importiert sind“.
- Rechenkern: `pvBacktest` (reine Funktion). Kein Datenbank-Update nötig.
- Tests: 90 Unit-Tests, `scripts/v27-check.mjs` um Rückblick und Hinweis erweitert (23 Prüfungen); alles Übrige unverändert.

## v0.29.0 – Schutz vor unausgefüllten Abschlägen und Tarifen
- Abschläge mit 0 € **ohne Notiz** zählen nicht (z. B. frisch mit „Abschlag hinzufügen“ angelegt). Die Zeile ist gelb
  markiert, ein Hinweis nennt sie. Ist 0 € gewollt (keine Zahlung mehr), genügt eine Notiz.
- Tarife ohne Arbeitspreis zählen nicht und sind markiert; „Tarif hinzufügen“ legt den neuen Tarif ohne Platzhalterpreise
  (bisher 30 ct/kWh, 150 €/Jahr) an, damit nichts unbemerkt mit erfundenen Preisen rechnet.
- Anlass: Eine leere Abschlagszeile vom 11.10. ließ den Abschlag-Check mit 0 € rechnen („reicht nicht“).
- Rechenkern: `abschlagEmpty`, `tariffEmpty`. Kein Datenbank-Update nötig.
- Tests: 92 Unit-Tests (neu `tests/v29.test.mjs`), neu `scripts/v29-check.mjs` 9 Prüfungen; alles Übrige unverändert.

## v0.30.0 – Anlagenstufen
- **PV-Anlage → Anlagenstufen:** jede Änderung an der Anlage als Stufe mit Datum, Name, Status (geplant/live),
  PV-Leistung kWp, Speicher kWh brutto, max. Ausgang W und Notiz. „Bestand anlegen“ übernimmt die bisherigen Werte ab dem
  ersten Anker-Tag; „Live ab heute“ schaltet eine geplante Stufe mit heutigem Datum live. Gespeichert in
  `settings.data.stages`.
- **Rechnung je Zeitraum:** kWp und Speicher gelten ab dem Datum der Stufe (nicht rückwirkend): spezifischer Ertrag,
  Ertragsfaktor im Wetter-Abschnitt, Vollzyklen, Ausbau-Basis. Ohne Stufen alles wie bisher; mit Stufen zeigt die
  Batterie-Seite Kapazität und kWp nicht mehr als Eingabe, sondern verweist auf die Stufen.
- **Prognose:** rechnet je kWp und mit der kWp der aktuellen Stufe; die letzten 30 Tage zählen nur innerhalb der aktuellen
  Stufe, bis dahin gilt der Monatsfaktor je kWp × neue kWp.
- **Wirkung der Stufen:** je Stufe Tage, kWh/Tag, Ertrag je kWp und kWh/m² (wetterbereinigt), Netzbezug/Tag,
  Eigenverbrauch, Tage mit vollem Speicher; Veränderung zur Vorstufe ab 14 Tagen mit Wetterdaten.
- Kein Datenbank-Update nötig.
- Tests: 96 Unit-Tests (neu `tests/v30.test.mjs`), neu `scripts/v30-check.mjs` 11 Prüfungen; alles Übrige unverändert.

## v0.31.0 – Zwei Anker-Systeme, Netzladung des Speichers
- **Neues Exportformat:** Der Export des neuen Heimsystems hat keine Spalte „Genutzte Solarenergie“. Sie wird wie im alten
  Export als Eigenverbrauch − Netzimport berechnet, damit alte und neue Tage vergleichbar bleiben. Anlass: Import brach
  mit „Spalte fehlt: genutzt“ ab.
- **Mehrere Dateien in einem Import:** Tage, die in mehreren Dateien stehen (Umbautag, später zwei Systeme), werden vor
  dem Schreiben addiert. Derselbe Import zweimal ergibt dasselbe Ergebnis; dieselbe Datei doppelt gewählt zählt einmal.
  Werden Erzeugung oder Eigenverbrauch eines Tages kleiner als bisher (z. B. nur eine von zwei Dateien), warnt die
  Vorschau und fragt vor dem Übernehmen nach. Leistung je Eingang (PV1–PV4) wird dabei ebenfalls addiert und ist an
  solchen Tagen nicht je Modul auswertbar.
- **Netzladung des Speichers** (`anker_daily.netz_zu_speicher`, `docs/UPDATE_V31.sql`): aus „Netzstrom zu Speicher“,
  im alten Format aus Netzimport − Netzstrom zu Haushalt. Hinweis im Import ab 0,1 kWh/Tag; Batterie-Seite trennt
  „Geladen aus Solar“ und „aus dem Netz“, der Wert des Speichers zieht die Netzladung ab. Grundlage für einen späteren
  dynamischen Tarif.
- „Speicher-Einspeisung“ wird nicht zur Einspeisung addiert: die Rechnung schätzt den Rest aus dem Speicher schon über
  Entladung − Speicher zu Haus, sonst zählte er doppelt.
- Tests: 101 Unit-Tests (neu `tests/v31.test.mjs`), neu `scripts/v31-check.mjs` 11 Prüfungen; alles Übrige unverändert.

## v0.31.1 – Batterie: aktuelle Kapazität
- Kachel „Nutzbare Kapazität“ zeigt die Kapazität der Anlagenstufe am Ende des Zeitraums (bei laufenden Zeiträumen
  heute) samt Brutto-Wert der Stufe. Bisher stand dort der Ø über den Zeitraum und im Untertext der alte Einstellwert,
  nach dem Speichertausch also noch die alte Kapazität. Der Ø bleibt als Hinweis („für Vollzyklen“), wenn er abweicht.
- Rechnung unverändert. Kein Datenbank-Update nötig.
- Tests: `scripts/v30-check.mjs` um 2 Prüfungen erweitert (13); alles Übrige unverändert.

## v0.32.0 – Geräte, eigene Seite „Wärmepumpe“
- **Seiten getrennt:** „Zähler & Wärmepumpe“ heißt jetzt **„Zähler & Verbrauch“** (Verbrauch zwischen den Ablesungen, je Monat,
  Jahresvergleich, Geräte, Wasser, Zählerstände, Abgleich). Neue Seite **„Wärmepumpe“** mit alt gegen neu, Werten laut Gerät,
  Tagesprofil und Wetterbereinigung. Beide mit Zeitraumleiste. Anlass: Seite war zu lang.
- **Geräte** (Tabelle `device_daily`, `docs/UPDATE_V32.sql`; Liste in `settings.data.devices` mit „gemessen ab“):
  - Import unter „Daten → Geräte“: Tapo-CSV „Power Monitor Day Data“ (Gerät aus dem Dateinamen, Nullen vor Messbeginn und ein
    angebrochener erster Tag fallen weg) und Meross-Excel (Tageswerte aus „Monat“, Monate ohne Tageswerte aus „Jahr“
    gleichmäßig verteilt und markiert, unvollständiger Exporttag weg). Mehrere Dateien auf einmal, Vorschau neu/geändert.
  - Monatswerte von Hand (z. B. Waschmaschinen-App): kWh, Liter, Programme, gleichmäßig auf die Tage verteilt.
  - Anzeige auf „Zähler & Verbrauch“: je Gerät kWh, kWh/Tag, Anteil am Allgemeinstrom (Netzbezug laut Zähler + genutzter
    Solarstrom, gleiche Tage), Kosten zum Arbeitspreis, Vorjahr (ab 80 % Abdeckung), Wasser, Programme; nicht gemessener Rest;
    Grafik je Gerät mit Außentemperatur; Hinweis bei +15 % gegenüber dem Vorjahr über 4 Wochen.
  - Wasser: „davon Waschmaschine“ im Hinweis unter der Wassergrafik.
- Excel-Leser: SheetJS 0.18.5 (`vendor/xlsx.core.min.js`, Apache-2.0) wird erst beim Import einer Excel-Datei geladen. Bekannte
  Schwachstellen dieser Version betreffen das Einlesen fremder Dateien; hier werden nur eigene Exporte gelesen.
- Rechenkern: `deviceSum`, `deviceStats`, `deviceAlerts`, `deviceSeries`; Import: `parseTapoCsv`, `tapoDeviceName`,
  `parseMerossSheets`, `monthRows`, `diffDevice`.
- Tests: 105 Unit-Tests (neu `tests/v32.test.mjs`), neu `scripts/v32-check.mjs` (21 Prüfungen); Checks v10, v11, v13, v19, v26
  öffnen die Seite „Wärmepumpe“, v14 zusätzlich; `compare.mjs` liest für „meter“ beide Seiten.

## v0.33.0 – Raumklima
- **Import Govee-Thermometer** unter „Daten → Raumklima“: CSV alle 15 min, Raum aus dem Dateinamen („Schlafzimmer_export_…“),
  mehrere Dateien auf einmal. Gespeichert je Raum und Tag (Tabelle `room_climate`, `docs/UPDATE_V33.sql`): Tagesmittel,
  Min/Max der Feuchte, Stunden unter 40 % und ab 60 %, 24 Stundenmittel. Räume in `settings.data.rooms` (umbenennbar, Notiz).
- **Abschnitt „Raumklima“ auf der Seite „Wärmepumpe“**: je Raum Temperatur (gesamt/nachts), Feuchte (gesamt, nachts 0–6 Uhr,
  tagsüber 10–18 Uhr), Min/Max, Anteil unter 40 % und ab 60 %; Grafik je Raum (Feuchte mit Linien bei 40/60 % oder
  Temperatur mit Außentemperatur), Tagesverlauf je Stunde für einen Raum (Standard: Schlafzimmer). Hinweise bei
  „feucht“ (≥ 30 % der Zeit ab 60 % oder nachts ≥ 60 % und 5 Punkte über tagsüber) und „trocken“ (≥ 50 % unter 40 %).
  Tage mit weniger als 12 Stunden Werten zählen nicht.
- Anlass: Schlafzimmer im Oktober 2026 nachts 64–70 % bei abgeschalteter Lüftung, im März 2025 dauerhaft ~32 %.
- Rechenkern: `climateStats`, `climateSeries`, `climateProfile`; Import: `parseGoveeCsv`, `goveeRoomName`.
- Tests: 107 Unit-Tests (neu `tests/v33.test.mjs`), neu `scripts/v33-check.mjs` (12 Prüfungen); alles Übrige unverändert.

## v0.34.0 – Zusammenhänge
- **Neue Seite „Zusammenhänge“** (mit Zeitraumleiste): acht Karten zu gegenseitigen Einflüssen, je Karte Frage, Streudiagramm
  der Tageswerte (Farben nach Jahreszeit, Phase oder Gruppe), Gerade mit Steigung, R² und Anzahl Tage, Bewertung
  „belastbar“ (≥ 30 Tage, R² ≥ 0,3), „Hinweis“ (≥ 10 Tage, R² ≥ 0,1) oder „zu wenig Daten“, und was fehlt:
  1. Gefrierschrank gegen Standort-Raum (sonst Außentemperatur), Wäschetage (Feuchtesprung ≥ 12 Punkte) gesondert.
  2. Lüftung (kWh/Tag als Laufzeit) gegen Schlafzimmerfeuchte nachts minus Tagesmittel.
  3. Heizstrom gegen Gradtage je Phase, dazu Raumtemperaturen.
  4. Warmwasser-Strom gegen Wasser je Tag, Achsenabschnitt = Bereitschaft (Speicher, Zirkulation).
  5. Lüftung gegen Heizstrom je Gradtag (Wärmerückgewinnung).
  6. Waschmaschine gegen Wasser je Monat (Anteil).
  7. Grundlast ohne gemessene Geräte je Wochentag.
  8. PV-Erzeugung gegen Netzbezug, Tage mit vollem Speicher getrennt.
- **Phasen** aus Ereignissen vom Typ „einstellung“ (Daten → Ereignisse).
- **Geräteliste:** Standort-Raum je Gerät (`settings.data.devices[].room`).
- Rechenkern: `relations`, `fitLine`. Kein Datenbank-Update nötig.
- Tests: 109 Unit-Tests (neu `tests/v34.test.mjs`), neu `scripts/v34-check.mjs` (10 Prüfungen); alles Übrige unverändert.

## v0.35 – Wasser: Kachel „davon Waschmaschine“
- **Wasser-Kacheln** (Zähler & Verbrauch → Wasser): je Gerät mit Wasserwerten eine Kachel mit Litern und Anteil am Zähler,
  Waschgängen und Litern je Waschgang sowie dem übrigen Verbrauch je Tag und je Person. Der Anteil wird nur über die Tage
  gerechnet, an denen Gerätewerte und Zählerwerte vorliegen (vorher: Gerätesumme gegen den ganzen Zeitraum).
- Hinweistext unter der Grafik ersetzt: Anteil gilt nur für Tage mit Gerätewerten, monatliches Ablesen macht ihn genauer.
- Rechenkern: `deviceWater`. Kein Datenbank-Update nötig.
- Tests: 111 Unit-Tests (neu `tests/v35.test.mjs`), neu `scripts/v35-check.mjs` (8 Prüfungen); v32-, v34- und v26-Check unverändert grün.

## v0.36 – Waschprogramme je Monat
- **Neue Tabelle `device_programs`** (`docs/UPDATE_V36.sql`): je Gerät und Monat Programm, Temperatur, Drehzahl, Zusatz
  (z. B. Miniload), Anzahl, kWh und Liter je Gang – so wie die Monatsanalyse der Waschmaschinen-App sie zeigt.
- **Zähler & Verbrauch → Waschprogramme:** Kacheln „Wäschen“ (ohne Auffrischen/smartFinish, Schleudern, Spülen), Strom und
  Wasser je Wäsche, Anteil 60 °C an Wäschen und Strom; Monatsbalken nach Temperaturklasse (Strom, Anzahl oder Wasser) mit
  Linie je Wäsche; Tabelle je Programm mit Anteilen. Hinweis, wenn die Programme mehr als 5 % von der Monatssumme abweichen.
- **Eingabe:** Gerät und Monat wählen, Zeilen eintragen; Speichern ersetzt den Monat. Die Summe wird als Gerätewerte
  (Strom, Wasser, Gänge) übernommen, außer es gibt für den Monat Tageswerte einer Messsteckdose.
- **Wasser-Kachel:** zählt Wäschen statt App-Gänge, sobald Programme die ganzen Monate abdecken.
- Ohne SQL-Update bleibt alles nutzbar; der Abschnitt nennt dann `docs/UPDATE_V36.sql`.
- Tests: 115 Unit-Tests (neu `tests/v36.test.mjs`), neu `scripts/v36-check.mjs` (18 Prüfungen); v26-, v32-, v34-, v35-Check grün.

## v0.37 – Ereignisse erfassen
- **Daten → Ereignisse:** Formular mit Datum, Bereich (Wärmepumpe, Allgemeinstrom, PV und Batterie, Auto, ohne), Art
  (Einstellung geändert, Gerätetausch, Zählertausch, Datenbeginn, Sonstiges) und Text. Die Liste ist neueste zuerst,
  jede Zeile änderbar und löschbar. Bisher ließen sich Ereignisse nur ansehen; Änderungen in der Liste wurden nicht gespeichert.
- Ereignisse, die die Rechnung steuern (Datenbeginn PV, Gerätetausch Wärmepumpe, Zählertausch), sind gekennzeichnet;
  Anlegen, Ändern und Löschen fragen nach.
- Kein Datenbank-Update nötig.
- Tests: 115 Unit-Tests unverändert, neu `scripts/v37-check.mjs` (14 Prüfungen); v13-, v14-, v34-, v36- und Bearbeiten-Check grün.

## v0.38 – Zusammenhänge mit Deutung
- **„Was heißt das?“** unter jeder Karte: vier Zeilen in Alltagssprache, aus den Zahlen nach festen Regeln gebildet –
  **Ergebnis** (Steigung als Satz), **Wie sicher** (R² und Anzahl Tage in Worten), **Was es ausmacht** (kWh und € im Jahr
  zum aktuellen Arbeitspreis) und **Was tun** (Handlung, oder was fehlt und wie viele Tage noch).
- **„Wie lese ich die Grafik?“** zum Aufklappen je Karte.
- **Die wichtigsten Erkenntnisse** oben: bis zu drei belastbare Karten mit der größten Wirkung in Euro.
- Neu im Rechenkern: Phasenvergleich Heizung (kWh je Gradtag je Phase, hochgerechnet auf die Gradtage der letzten
  365 Tage) und Warmwasser (kWh je Tag je Phase, auch ohne Wasserzähler – zeigt z. B. den Zirkulationstest);
  Feuchte nachts absolut (Lüftung), Liter je Wäsche (Waschmaschine), Anteil voller Speichertage und Netzbezug an
  sonnigen Tagen (PV).
- Neues Modul `js/explain.js` (rein, testbar). Kein Datenbank-Update nötig.
- Tests: 123 Unit-Tests (neu `tests/v38.test.mjs`), neu `scripts/v38-check.mjs` (12 Prüfungen); v34-Check grün.

## v0.39 – Prognose mit Trend: dieses Jahr gegen Vorjahr
- **Abschlag-Check:** neue Zeilen „Prognose mit Trend“ (mit Spanne milder/kälter), Jahreskosten mit Trend und
  „Passender Abschlag mit Trend“. Die bisherige Prognose „wie Vorjahr“ bleibt daneben stehen.
- **Neuer Abschnitt auf „Stromkosten“:** je Zählpunkt Kacheln, Monatsgrafik (Vorjahr, dieses Jahr gemessen,
  Prognose) und Rückblick (zu jedem Monatsersten die nächsten 30 Tage vorhergesagt und mit der Messung verglichen).
- **Wärmepumpe wetterbereinigt:** Verbrauch = Warmwasser/Bereitschaft je Tag + Heizung je Gradtag. Grundlast aus
  mindestens 14 heizfreien Tagen der letzten 60 Tage, sonst aus dem Sommer. Heizung: kWh je Gradtag des letzten Winters
  mal Veränderung in denselben Wochen dieser Saison; diese Veränderung zählt erst, wenn die Vergleichswochen einen
  nennenswerten Teil der Vorjahres-Heizenergie enthalten (volles Gewicht ab 40 %, typischerweise ab Mitte Dezember).
  Übergangswochen mit Gradtagen, aber kaum Heizung, verfälschen die Prognose so nicht.
- **Allgemeinstrom:** drei Methoden – Trend der letzten 8 Wochen, gleiche Jahreszeit (Monate mit gleichem Sonnenstand,
  z. B. Dezember ↔ Januar) und „wie Vorjahr“; gewählt wird die treffsicherste im Rückblick.
- Warnung, wenn auch die beste Methode im Rückblick mehr als 25 % daneben lag (z. B. Vorjahr mit anderer Anlage).
- Kein Datenbank-Update nötig.
- Tests: 130 Unit-Tests (neu `tests/v39.test.mjs`), neu `scripts/v39-check.mjs` (8 Prüfungen); v13- und v26-Check grün.

## v0.40 – CO₂-Bilanz
- **Neue Seite „CO₂“** (mit Zeitraumleiste): Ausstoß nach Strommix (Hauptwert) und laut Vertrag (Ökostrom), Einsparung
  gegenüber einem Haushalt ohne PV, Wärmepumpe und E-Auto, pro Person und Jahr, Einspeisung als zusätzliche Gutschrift.
- **„Was heißt das?“** mit Ergebnis, Wirkung, Sicherheit und nächstem Schritt; aufklappbar „Wie wird gerechnet?“.
- **Monatsgrafik:** Ausstoß (Wärmepumpe, Allgemeinstrom, Auto) nach oben, vermiedene Emissionen (selbst genutzter
  Solarstrom, Einspeisung) nach unten, Linie „ohne Technik“.
- **Vergleichstabelle** Heizen, Haushaltsstrom, Auto mit Annahmen. Wärme aus den Wärmepumpen-Exporten, sonst Strom ×
  mittlere Arbeitszahl.
- **Graue Emissionen** der aktuellen Anlagenstufe (PV je kWp, Speicher je kWh) und CO₂-Rückzahlzeit.
- **Hebel** (kg CO₂ und € im Jahr): 1 °C weniger, geplanter PV-Ausbau, E-Auto statt Leon, 10 % weniger Allgemeinstrom,
  Verschieben in die Sonnenstunden (nur soweit eingespeist wird).
- **Faktoren** änderbar (Strommix je Jahr, Vertrag je Zählpunkt, Durchschnittsheizung, Benzin, graue Emissionen, Personen),
  gespeichert in `settings.data.co2`. Quellen: Umweltbundesamt (Strommix), GEG Anlage 9 (Brennstoffe).
- **Überblick:** ein Satz zur CO₂-Bilanz mit Link.
- Kein Datenbank-Update nötig.
- Tests: 134 Unit-Tests (neu `tests/v40.test.mjs`), neu `scripts/v40-check.mjs` (13 Prüfungen); v13-, v14-, v38-, v39-Check grün.

## v0.41 – Netz-CO₂ je Stunde
- **Neue Tabelle `grid_co2`** (`docs/UPDATE_V41.sql`): CO₂-Intensität des deutschen Stromnetzes je Tag mit 24 Stundenmitteln
  (Ortszeit, auch an Tagen der Zeitumstellung), Quelle Energy-Charts (Fraunhofer ISE). Abruf wie beim Wetter: nur der
  Eigentümer, automatisch beim Start (fehlende Tage ab Beginn der Anker-Daten, die letzten 3 Tage neu), in Stücken von 31 Tagen;
  Knopf „Netzwerte aktualisieren“. Gäste lösen keinen Abruf aus.
- **CO₂-Bilanz mit Netzwerten:** je Tag der echte Netzwert statt des Jahresfaktors; die Wärmepumpe nach ihren Stunden
  gewichtet (Heizen nachts zählt mit dem Nachtwert). Vergleich mit dem Jahresfaktor in der Kachel; abschaltbar.
- **„Stromnetz: wann ist Netzstrom sauber?“:** Stundenprofil im Zeitraum (grün sauber, rot schmutzig), sauberste und
  schmutzigste Stunden, Unterschied je kWh.
- Unbekanntes Antwortformat oder Fehler: Hinweis, die Seite rechnet mit dem Jahresfaktor weiter.
- Hinweis: Das Format der Schnittstelle ist gegen eine simulierte Antwort getestet (aus der Entwicklungsumgebung nicht erreichbar).
- Tests: 139 Unit-Tests (neu `tests/v41.test.mjs`), neu `scripts/v41-check.mjs` (16 Prüfungen); v14- und v40-Check grün.

## v0.42 – PV: Kalender und Kumuliert nach Zeitraum
- **Tageserträge im Kalender:** je Jahr ein Block, die Jahre untereinander (neuestes oben); Zeilen = Monate, Spalten =
  Tage 1–31 – passt ohne seitliches Scrollen aufs Handy. Nur Tage des gewählten Zeitraums, Farbstufen relativ zum besten Tag
  im Zeitraum; Tage ohne Daten umrandet. Darunter Ø, beste und schwächste Tage im Zeitraum.
- **Erzeugung kumuliert:** beginnt am Anfang des gewählten Zeitraums bei 0 (Erzeugung, selbst genutzt, eingespeist); mit
  Vergleichszeitraum dessen Erzeugung gestrichelt, Tag für Tag ausgerichtet, Unterschied im Hinweis. Gesamt seit Beginn
  bleibt als Satz.
- Hinweis: `scripts/compare.mjs` (Referenz ↔ App) weicht bei `#pv-top` und `#pv-cum-note` jetzt bewusst ab.
- Tests: 139 Unit-Tests unverändert, neu `scripts/v42-check.mjs` (14 Prüfungen); v13-, v30-, v40-Check grün.

## v0.43 – Netzwerte über Supabase, Hebel genauer
- **Netz-CO₂ funktioniert jetzt:** Energy-Charts erlaubt keinen Abruf direkt aus dem Browser („Failed to fetch“). Neue
  Supabase **Edge Function `grid-co2`** (Quelltext `supabase/functions/grid-co2/index.ts`) holt die Werte serverseitig und
  reicht sie an die App weiter – nur für angemeldete Nutzer, feste Zieladresse, höchstens 40 Tage je Abruf, schreibt nichts.
  Format am 21.10.2026 gegen die echte Schnittstelle geprüft (`unix_seconds`, `co2eq`; Ortstage einschließlich).
- Fehlermeldungen der Funktion (z. B. „Energy-Charts: HTTP 500“) erscheinen unter „Netzwerte aktualisieren“.
- **Hebel PV-Ausbau:** Euro mit der eigenen Eigenverbrauchsquote der letzten 365 Tage statt pauschal 60 % (als Obergrenze
  gekennzeichnet). **Hebel E-Auto:** Euro für die Energie (Benzin gegen Strom) aus dem Auto-Vergleich.
- Kein Datenbank-Update nötig (die Edge Function ist bereits eingerichtet).
- Tests: 141 Unit-Tests (neu `tests/v43.test.mjs`), `scripts/v41-check.mjs` auf die Edge Function umgestellt (17 Prüfungen);
  v14-, v40-, v42-Check grün.

## v0.44 – CO₂ je Gerät
- **CO₂-Seite, neuer Abschnitt „CO₂ je Gerät“:** je Gerät mit Messsteckdose oder Monatswerten kWh, Netzanteil, kg CO₂,
  g je kWh, € und Tage im Zeitraum, dazu eine Summe und der Anteil am Allgemeinstrom.
- Gezählt wird nur der Netzstrom: Netzanteil des Tages = Netzbezug Allgemeinstrom ÷ Hausverbrauch (Netzbezug + selbst
  genutzter Solarstrom), mal Netzwert des Tages (Energy-Charts, sonst Strommix des Jahres). Kosten: Netzstrom × Arbeitspreis
  plus Solaranteil × Einspeisevergütung.
- Bewusst auf Tagesbasis: Für eine Bewertung je Stunde fehlt der stündliche Netzbezug (Anker liefert nur Tageswerte).
- Tests: 143 Unit-Tests (neu `tests/v44.test.mjs`), neu `scripts/v44-check.mjs` (8 Prüfungen); v40-, v41-Check grün.

## v0.45 – Geräte: Rest des Allgemeinstroms
- **Grafik „Geräte“:** über den gestapelten Gerätebalken ein heller Block „Rest Allgemeinstrom (nicht gemessen)“ – jeder
  Balken ist so hoch wie der gesamte Allgemeinstrom (Netzbezug + selbst genutzter Solarstrom, ohne Wärmepumpe).
- **Tabelle unten:** Allgemeinstrom gesamt, davon gemessene Geräte, davon nicht gemessen – je kWh im Zeitraum, kWh pro Tag,
  Anteil und Kosten (Arbeitspreis). Gerechnet nur über Tage mit Haushaltswert.
- Hinweis mit der Abdeckung („x % des Allgemeinstroms sind erfasst, y kWh am Tag offen“).
- Kein Datenbank-Update nötig.
- Tests: 145 Unit-Tests (neu `tests/v45.test.mjs`), neu `scripts/v45-check.mjs` (8 Prüfungen); v32-, v44-Check grün.

## v0.46 – Ablesezeit bei Zählerständen
- **Neues Feld `read_at`** (`docs/UPDATE_V46.sql`): Datum und Uhrzeit der Ablesung. Bisherige Werte, die am selben Tag
  eingetragen wurden, bekommen die Uhrzeit ihrer letzten Änderung; ältere bleiben leer (= 00:00 wie bisher).
- **Erfassen und Schnellerfassung:** Feld „Uhrzeit“, vorbelegt mit der aktuellen Zeit, änderbar. Die Ablesungen-Liste
  zeigt die Uhrzeit.
- **Rechnung stundengenau:** Zwischen zwei Ablesungen zählt jeder Tag mit seinem Anteil (Ablesung um 21 Uhr → 21/24 des
  Tages davor). Gilt für Wasser, Allgemeinstrom, Wärmepumpe und Einspeisung. Ohne Uhrzeit rechnet alles wie bisher.
- Ohne SQL-Update bleibt die Uhrzeit ausgeblendet und wird nicht gesendet.
- Tests: 149 Unit-Tests (neu `tests/v46.test.mjs`), neu `scripts/v46-check.mjs` (10 Prüfungen); offline-, v13-, v16-, v25-,
  v35-Check grün (v35: Wartezeit nach dem Wechsel auf Handy-Breite verlängert).

## v0.47 – CO₂: Speicher getrennt
- **CO₂-Seite, neuer Block „Was bringt der Speicher?“:** selbst genutzter Solarstrom getrennt in „direkt genutzt“ und
  „aus dem Speicher“ (Anker „Speicher zu Haus“, höchstens der selbst genutzte Solarstrom), je mit kWh, kg CO₂ und g/kWh,
  dazu der Mehrwert gegenüber einer Rechnung mit dem Tagesmittel.
- **Bewertung nach Stunden:** Strom aus dem Speicher mit den Netzwerten von 17–7 Uhr, Direktverbrauch und Einspeisung nach
  einer Sonnenkurve 6–20 Uhr (Schwerpunkt mittags). Grund: Der Speicher liefert abends und nachts, wenn das Netz
  schmutziger ist – mit dem Tagesmittel war seine Wirkung unterschätzt. Ohne Netzwerte je Stunde gilt wie bisher der
  Tagesfaktor. Anker liefert nur Tageswerte, die Stundenfenster sind deshalb eine Annahme.
- Monatsgrafik mit zwei Solar-Balken (direkt / Speicher), Vergleichstabelle nennt beide Mengen; „ohne Technik“ rechnet
  mit denselben Faktoren (Netzbezug + Solarstrom).
- Kein Datenbank-Update nötig.
- Tests: 152 Unit-Tests (neu `tests/v47.test.mjs`), neu `scripts/v47-check.mjs` (10 Prüfungen, eigenständig mit
  synthetischen Daten).

## v0.48 – Navigation oben, Details eingeklappt
- **Navigation:** Statt 16 Einträgen links eine Leiste oben mit 6 Punkten: Erfassen, Überblick und die Aufklappmenüs
  Energie (PV-Anlage, Batterie, Wärmepumpe, Zähler & Verbrauch), Geld (Kosten & Ersparnisse, Stromkosten, Amortisation,
  darunter „Planung“: Tarifrechner, Ausbau), Auswertung (CO₂, Zusammenhänge), Auto (Tanken & Laden, Auto-Vergleich) und ⚙
  (Daten, Abmelden). Die aktive Gruppe ist markiert; Menüs schließen nach der Auswahl, beim Klick daneben und mit Escape.
  Die Seiten gewinnen dadurch die Breite der früheren Seitenleiste.
- **Handy:** ein Knopf „☰ Seitenname“ oben rechts öffnet die Liste aller Seiten nach Gruppen (statt der waagrecht
  scrollenden Leiste).
- **Details eingeklappt:** Je Seite bleiben Kennzahlen und Hauptgrafik oben; Tabellen, Rückblicke und weitere Abschnitte
  stehen unter „Mehr anzeigen (n Abschnitte)“ mit den Titeln. Offen/zu merkt sich die App je Seite und Gerät.
  Nicht eingeklappt: Erfassen, Zusammenhänge, Tarifrechner, Amortisation, Auto-Vergleich.
- Grafiken im eingeklappten Teil werden beim Aufklappen neu vermessen.
- Prüfskripte öffnen die App mit `?unfold` (alle Details offen); Menü-Prüfungen lesen den vollständigen Text.
- Kein Datenbank-Update nötig.
- Tests: 152 Unit-Tests, neu `scripts/v48-check.mjs` (25 Prüfungen); v47-Check grün.

## v0.49 – Raumklima: Tapo-Sensor
- **Import erkennt den Tapo-Export** (Temperatur-/Feuchtesensor) neben Govee: erste Zeile mit Zeitraum, Datum
  `2026/11/04 16:15:00`, Spalten Temperatur, Abnormal, Luftfeuchtigkeit, Abnormal (auch englische Spaltennamen).
  Werte mit Markierung in „Abnormal“ (z. B. der Startwert direkt nach dem Einschalten) fallen weg; die Vorschau zeigt
  Format und Anzahl übersprungener Werte. Der Raum wird beim ersten Import gewählt bzw. neu angelegt.
- **Kein Überschreiben vollständiger Tage:** Ein vorhandener Tag wird nur durch einen mit mindestens gleich vielen
  Messwerten ersetzt. Grund: Tapo exportiert frei gewählte Zeiträume, ein kürzerer Export hätte einen vollständigen Tag
  sonst mit wenigen Werten überschrieben. Gilt auch für Govee.
- `parseClimateCsv` ersetzt `parseGoveeCsv` (alter Name bleibt als Verweis). Kein Datenbank-Update nötig.
- Tests: 156 Unit-Tests (neu `tests/v49.test.mjs`), neu `scripts/v49-check.mjs` (8 Prüfungen); v48-Check grün.

## v0.50 – Ladevorgänge: Ort „Sonstiges“ und Kommentar
- **Neuer Ort „Sonstiges“** (z. B. Hotel, Freunde) und ein **Kommentarfeld** (bis 500 Zeichen) für jeden Ladevorgang,
  in „Tanken & Laden“ und in der Schnellerfassung. Bei „Sonstiges“ ist der Kommentar Pflicht, sonst optional.
- Die Tabelle der Ladevorgänge zeigt den Kommentar klein unter dem Ort.
- „Sonstiges“ zählt wie öffentliches Laden nicht als „zu Hause“ (Wallbox-Ersparnis, Allgemeinstrom).
- **SQL-Update nötig:** `docs/UPDATE_V50.sql` (Prüfregel für den Ort erweitert, Spalte `charge_log.note`). Ohne Kommentar
  sendet die App kein Feld `note`; ein Ladevorgang mit „Sonstiges“ braucht das Update.
- Tests: neu `tests/v50.test.mjs`, neu `scripts/v50-check.mjs` (10 Prüfungen); v48-, v49-Check grün.

## v0.51 – Leasing-Kilometer Tavascan
- **Neuer Abschnitt oben auf „Tanken & Laden“:** gefahrene Kilometer seit Übernahme gegen das Budget aus dem
  Leasingvertrag (km/Jahr × Laufzeit, gleichmäßig über die Tage verteilt). Kennzahlen: gefahren (Anteil am Gesamtbudget
  gegen Anteil der Laufzeit), Vorsprung/Rückstand in km und Tagen, Tempo pro Jahr, Prognose zur Rückgabe mit Mehr- bzw.
  Minderkilometern und Euro, Spielraum pro Monat bis zum Vertragsende.
- **Grafik über die ganze Laufzeit:** Budgetlinie, Freigrenze als Korridor, gefahrene Kilometer je Ablesung, gestrichelte
  Prognose (orange, wenn sie über der Freigrenze endet).
- **Vertragsdaten** im Abschnitt änderbar (Übernahme, Laufzeit, km/Jahr, Stand bei Übergabe, Freigrenze, Mehr-/Minder-
  kilometer ct/km); Übernahme und Laufzeit sind dieselben wie im Auto-Vergleich, km/Jahr ist ohne Eintrag die geplante
  Fahrleistung von dort. Gespeichert in `settings.data.cars.ev`.
- **Schnellerfassung „Kilometerstand“** (Datum, Auto, Stand; Tavascan vorgewählt) mit Hinweis gegen das Budget;
  gespeichert als Fahrzeugbuch-Eintrag „Kilometerstand“. Kilometerstände aus Ladevorgängen und Fahrzeugbuch zählen mit.
- Kein Datenbank-Update nötig.
- Tests: neu `tests/v51.test.mjs`, neu `scripts/v51-check.mjs` (17 Prüfungen); v48-, v50-Check grün.

## v0.52 – Geräte: Schätzwert für Tage ohne Messung
- **Neue Felder in der Geräteliste:** „Schätzung kWh/Tag“ und „geschätzt ab“. Für jeden Tag ab diesem Datum ohne Messwert
  setzt die App den Schätzwert ein, bis zum letzten Tag mit Anker-Daten. Gemessene Tage haben Vorrang. Anlass: Die
  Messsteckdose der Lüftung misst seit 08.11. die Steckerleiste am PC; die Lüftung läuft mit dem Schnitt der letzten vier
  gemessenen Wochen weiter, statt in den „Rest Allgemeinstrom“ zu fallen.
- Die Geräte-Tabelle markiert betroffene Geräte („n Tage geschätzt (x kWh/Tag)“); Grafik, Rest, CO₂ je Gerät rechnen mit.
- Schätzwerte stehen nicht in der Datenbank, sondern werden aus den Einstellungen berechnet – nichts muss nachgetragen werden.
- Kein Datenbank-Update nötig.
- Tests: neu `tests/v52.test.mjs`, neu `scripts/v52-check.mjs` (5 Prüfungen); v48-Check grün.

## v0.53 – Geräte: Sperre nach „gemessen bis“
- **Neues Feld „gemessen bis“** in der Geräteliste (letzter Messtag). Ab diesem Tag nimmt das Gerät keine Werte mehr an:
  Importe übernehmen nur Tage davor und melden die gesperrten Tage, Monatswerte von Hand und aus den Waschprogrammen werden
  für betroffene Monate abgelehnt. Gespeicherte Werte nach dem Messende zählen in der Rechnung nicht.
- Anlass: Die Messsteckdose der Zirkulationspumpe misst seit 08.11. (09:00) die Steckerleiste am PC; ein versehentlich der
  Zirkulation zugeordneter Export hätte sonst PC-Werte doppelt gezählt. Zusammen mit dem Schätzwert (v0.52) läuft die
  Zirkulation danach mit 0,09 kWh/Tag weiter.
- Kein Datenbank-Update nötig.
- Tests: neu `tests/v53.test.mjs`, neu `scripts/v53-check.mjs` (6 Prüfungen); v48-, v52-Check grün.

## v0.54 – Geräte: Anteil im gewählten Zeitraum
- **Spalte „Anteil im Zeitraum“** in der Geräte-Tabelle: kWh des Geräts ÷ Allgemeinstrom aller Tage des gewählten
  Zeitraums (mit Haushaltswert). Bisher galt der Anteil nur über die eigenen Messtage des Geräts – ein Gerät mit einem
  einzigen Messtag (Geschirrspüler im November) wirkte dadurch größer als eines mit viel mehr kWh (Waschmaschine).
- Geräte mit Lücken zeigen „gemessen an n von m Tagen“; ihr Anteil kann zu niedrig sein. Der frühere Wert (Anteil an den
  Messtagen) steht im Tooltip der Zelle.
- Kein Datenbank-Update nötig.
- Tests: neu `tests/v54.test.mjs`, neu `scripts/v54-check.mjs` (5 Prüfungen); v52-, v53-Check grün.

## v0.55 – Geräte: gesperrte Zeiträume
- Ein Gerät kann neben „gemessen bis“ auch **gesperrte Zeiträume** haben (`dv.lock = [[von, bis], …]` in den
  Einstellungen). Importe und Monatswerte übernehmen diese Tage nicht und melden sie; Tage davor und danach gehen normal.
- Anlass: Die Messsteckdosen von Zirkulationspumpe und PC-Leiste waren am 08./09.11. vertauscht. Die Werte sind korrigiert
  (Zirkulation geschätzt 0,12 kWh/Tag, Pumpe lief durchgehend); ohne Sperre hätte der nächste Export der Zirkulations-
  Steckdose diese beiden Tage mit PC-Werten überschrieben.
- Kein Datenbank-Update nötig.
- Tests: neu `scripts/v55-check.mjs` (3 Prüfungen); v53-, v54-Check grün.

## v0.56 – Stundenwerte der Messsteckdosen, Tagesprofil Strom
- **Neue Tabelle `device_hourly`** (`docs/UPDATE_V56.sql`): je Gerät und Tag 24 Stundenwerte in kWh. Der Excel-Import der
  Messsteckdosen liest jetzt zusätzlich das Blatt „Tag“ (Tapo/Meross: Stundenwerte der letzten ~7 Tage); nur vollständige
  Tage, der laufende Export-Tag fällt weg; „gemessen ab“ und Sperren gelten wie bei den Tageswerten. Die Vorschau zeigt,
  wie viele Tage Stundenwerte haben.
- **Neuer Abschnitt „Tagesprofil Strom“** auf „Zähler & Verbrauch“: gestapelte Stundenbalken für einen gewählten Tag
  (Wärmepumpe Heizen und Warmwasser aus dem Buderus-Export, jede Messsteckdose), gestrichelt der Ø der 7 Tage davor,
  Netz-CO₂ je Stunde als Linie. Kennzahlen: gemessene kWh, stärkste Stunde, Grundlast nachts (0–5 Uhr), CO₂ der
  gemessenen Verbräuche nach ihren Stunden; Tabelle je Quelle.
- Auf „Zähler & Verbrauch“ bleiben jetzt Geräte und Tagesprofil sichtbar; Waschprogramme, Wasser, Zählerstände und
  Abgleich stehen unter „Mehr anzeigen“.
- Der übrige Allgemeinstrom hat keine Stundenwerte (nur Zählerstände/Anker-Tageswerte) und fehlt im Profil bewusst.
- Tests: neu `tests/v56.test.mjs`, neu `scripts/v56-check.mjs` (13 Prüfungen); v53–v55-Check grün.

## v0.57 – Solarbank 2 als PV5–PV8, Netzbezug bei zwei Smart Metern nur einmal
- **SQL-Update `docs/UPDATE_V57.sql`**: Spalten `pv5`–`pv8` in `anker_daily`.
- Anker-Import erkennt den Export der Solarbank 2 („Solarbank 2 E1600 Pro – PV1‑Erzeugung“). Ab 14.11.2026 (Umbau
  Garage Ost/West) landen ihre Eingänge PV1–PV4 in PV5–PV8, die Eingänge der Solarbank 4 bleiben PV1–PV4. Davor bleibt
  alles wie bisher, damit die Historie vergleichbar bleibt.
- Zwei Smart Meter am Hausanschluss: Melden beide Dateien an einem Tag Netzstrom zu Haushalt, zählt er nur einmal (der
  größere Wert); Netzimport und Eigenverbrauch werden um den doppelten Teil verringert. „Genutzt“ und „Netz zu Speicher“
  bleiben Summen. Die Vorschau nennt die Tage; weichen die Zähler um mehr als 10 % ab, gibt es eine Warnung.
- PV5–PV8 werden nur mitgeschickt, wenn ein Wert dabei ist – ein Import nur der Solarbank 4 klappt auch ohne SQL-Update.
- „Erzeugung je Strang“: Strang 5–8 gestrichelt („SB2 PV1“ …), nur wenn im Zeitraum Ertrag da ist.
- Tests: neu `tests/v57.test.mjs`, neu `scripts/v57-check.mjs` (11 Prüfungen); v47/v52/v54/v56-Check grün.

## v0.58 – Vergleich öffentliches Laden, „Was wäre, wenn“, Fremdladung
- **SQL-Update `docs/UPDATE_V58.sql`**: Spalte `guest` im Ladebuch (`charge_log`).
- Wallbox-Ersparnis gegen echte Ladetarife statt eines festen Preises: Tarife mit „gültig ab“ (Preis je kWh, Grundgebühr
  je Monat). Voreinstellung EnBW S/M/L (Stand 11/2026).
- Je Ladung zu Hause: kWh × Preis; je Monat ab Wallbox und Übergabe die Grundgebühr. Frühere Ladungen behalten den damals
  gültigen Preis. Bewusst ohne Blockiergebühr (zu Hause fällt keine an, öffentlich würde nach dem Laden umgeparkt).
- „Rechnen mit“: automatisch der günstigste Tarif für die erwartete Jahresmenge (Auto-Vergleich), ein bestimmter Tarif
  oder der feste Preis. Prognose mit dem effektiven Preis inkl. Grundgebühr.
- **„Was wäre, wenn“** auf der Amortisationsseite: anderer Tarif oder eigener Preis, zeigt Break-even, Wallbox-Ersparnis
  pro Jahr und Ersparnis nach der Betrachtungsdauer gegen den Standard; ändert keine Einstellung.
- **Fremdladung** (Gast lädt an der Wallbox, Betrag = erhaltene Erstattung): im Ladebuch und in der Schnellerfassung.
  Zählt nicht als eigenes Laden, nicht im Kilometerstand und nicht in den Ladekosten des Tavascan; in der Amortisation
  mit ihrer Marge (Erstattung − kWh × Arbeitspreis). Im Allgemeinstrom „ohne E-Auto“ wird sie mit herausgerechnet.
- Ausbau-Seite rechnet die Wallbox mit dem effektiven Vergleichspreis. „Öffentlich €/kWh“ im Auto-Vergleich heißt jetzt
  „Öffentlich unterwegs €/kWh“ (Laden unterwegs; zugleich der feste Preis bei „Rechnen mit: fester Preis“).
- Tests: neu `tests/v58.test.mjs`, neu `scripts/v58-check.mjs` (13 Prüfungen); v09-Tests rechnen ausdrücklich mit festem
  Preis; alle Browser-Checks ohne Seed-Daten grün.

## v0.59 – Export „Home Gesamt“ (Power Dock), Wallbox, Netzwerte nur aus dem Hauptsystem
- **SQL-Update `docs/UPDATE_V59.sql`**: Spalte `wallbox` in `anker_daily` („Ladesäulen-Verbrauch“).
- Anker-Import liest den Export „Home Gesamt“ (Power Dock, Solarbank 4, Solarbank 2, Wallbox): PV1/PV2 sind nicht mehr
  Pflicht, weil dieser Export keine Werte je PV-Eingang enthält; vorhandene PV-Werte im Bestand bleiben erhalten.
- Neue Regel bei mehreren Dateien (ersetzt die Max-Regel aus v0.57): Netzbezug, Netz zu Haus und Netz zu Speicher kommen
  nur aus dem Hauptsystem (Solarbank 4: „Home“, „Home Gesamt“); mehrere Hauptdateien am selben Tag (Umbautag) werden
  addiert. Vom Nebensystem (Solarbank 2) zählen Erzeugung, Solar, Speicher und PV5–PV8; Eigenverbrauch und genutzt
  bekommen dessen Solar und Speicher zu Haus dazu. Die Vorschau nennt die Tage.
- Vorschau zeigt die Wallbox-kWh; PV5–PV8 und Wallbox werden nur mitgeschickt, wenn ein Wert dabei ist.
- Rechenkern: Reihe `wb` (Wallbox). „E-Auto zu Hause“ zeigt „Wallbox laut Anker“ gegen das Ladebuch.
- „Erzeugung je Strang“: Hinweis, dass der Export seit dem Power Dock (19.11.2026) keine Werte je Eingang enthält.
- Tests: neu `tests/v59.test.mjs`, neu `scripts/v59-check.mjs` (6 Prüfungen); v57-Tests auf die neue Regel umgestellt;
  alle Browser-Checks ohne Seed-Daten grün.

## v0.60 – Simulation „Dynamischer Tarif“
- **SQL-Update `docs/UPDATE_V60.sql`**: Tabelle `grid_price` (Day-Ahead-Börsenpreise DE-LU je Tag, 24 Stundenmittel €/MWh,
  RLS wie die übrigen Tabellen).
- Edge Function „grid-co2“ (Version 2): `&kind=price` holt die Börsenpreise von Energy-Charts (Fraunhofer ISE); feste
  Zieladressen, nur angemeldete Nutzer. Die App lädt fehlende Tage der letzten 400 Tage beim Start nach (nicht als Gast).
- Neu `js/gridprice.js` (Viertelstunden → Stundenmittel in Ortszeit, negative Preise bleiben) und `js/dyn.js` (Simulation).
- Neue Seite „Dynamischer Tarif“ (Geld → Planung): letzte 365 Tage mit Anker-Daten und Börsenpreisen, Hausverbrauch je Tag
  nach Lastprofil (eigenes aus `settings.data.loadProfile`, sonst allgemeines Haushaltsprofil) über den Tag verteilt, PV als
  Sonnenkurve, heutiger Speicher (nutzbar), E-Auto in den günstigsten Stunden 18–7 Uhr (gemessen ab Übergabe, sonst
  erwartete Menge). Speicher preisgesteuert per dynamischer Programmierung: lädt mit PV und – wenn erlaubt – aus dem Netz,
  entlädt in teuren Stunden (höchstens Entladeleistung), nie ins Auto. Vergleich mit dem aktuellen Allgemeinstrom-Tarif.
- Kennzahlen fest / dynamisch / Ersparnis pro Jahr; Bausteine Hausverbrauch zu Börsenpreisen, E-Auto, Speicher, Grundgebühren;
  Monatsdiagramm und Tagesverlauf (Ø Endpreis gegen Ø Hausverbrauch).
- Annahmen einstellbar und gespeichert (`settings.data.dyn`): Netzentgelt, Steuern/Umlagen, Aufschlag, Grundgebühren,
  Speichergröße, Lade-/Entladeleistung, Wirkungsgrad, § 14a Modul 3 (Nieder-/Hochtarif), Netzladung und E-Auto an/aus.
- Tests: neu `tests/v60.test.mjs`, neu `scripts/v60-check.mjs` (9 Prüfungen); v48-Check kennt die neue Seite; alle
  Browser-Checks ohne Seed-Daten grün.

## v0.60.1 – Börsenpreise robust nachladen
- Fehler: Lehnte Energy-Charts einen der 13 Monatsabrufe ab (HTTP 502/429 bei schnellen Folgeabrufen), wurde gar nichts
  gespeichert – die Seite „Dynamischer Tarif“ blieb leer.
- Jetzt wird jeder Block (31 Tage) sofort gespeichert, zwischen den Abrufen 1,5 s gewartet und ein fehlgeschlagener Block
  nach 4 s einmal wiederholt. Bricht ein Block endgültig ab, bleiben die bisherigen Tage erhalten; „Börsenpreise laden“ bzw.
  der nächste Start lädt nur die fehlenden Tage. Die Seite zeigt den Fortschritt.
- Tests: `tests/v60.test.mjs` um Blockspeichern und Wiederholung ergänzt; `scripts/v60-check.mjs` simuliert einen Fehler.

## v0.60.2 – Speichersteuerung korrigiert, Vergleich mit anderem Festpreis
- Fehler: Die preisgesteuerte Speicherrechnung arbeitete mit Ladestufen von ~0,2 kWh. Kleine stündliche Defizite (0,1–0,2 kWh)
  konnte sie nicht aus dem Speicher decken und rechnete Netzstrom – „Speicher preisgesteuert“ wurde dadurch negativ
  (mit echten Daten −62 € statt +34 € pro Jahr).
- Jetzt stufenlose Regel mit Preisschwellen: entladen ab Preis θ, aus dem Netz laden bis Preis φ bis zum Ziel-Ladestand;
  θ, φ, Ziel je Tag gesucht und über 48 Stunden (heute + morgen) bewertet, ausgeführt werden 24. „Wie heute“ ist immer unter
  den Kandidaten, die Steuerung kann also nicht schlechter rechnen.
- Neu „Vergleich fest: Arbeitspreis/Grundpreis“: Vergleich mit einem anderen festen Tarif (z. B. Folgeangebot ab 04/2027)
  statt mit dem aktuellen Vertrag.
- Tests: `tests/v60.test.mjs` um kleine Defizite und den Vergleichstarif ergänzt.

## v0.61 – Stromverbrauch über den Tag
- Neuer Abschnitt „Stromverbrauch über den Tag“ unter Energie → Zähler & Verbrauch: Haushalt (Allgemeinstrom ohne Wallbox und
  Wärmepumpe) als Ø kWh je Stunde, getrennt nach Werktag und Wochenende, für den Zeitraum der Zeitraumleiste; mit Vergleich
  als gestrichelte Linie.
- Tage mit gemessenen Stundenwerten (Tabelle `device_hourly`, Gerät `_haus`, z. B. aus Anker-Screenshots) gehen exakt ein,
  alle anderen Tage als Tagesverbrauch laut Anker × Lastprofil. Hinweis, wie viele Tage gemessen und geschätzt sind.
- Kennzahlen: Ø pro Tag, Grundlast nachts 0–5 Uhr (nur aus Messtagen, sonst als Schätzung gekennzeichnet), Anteil 17–22 Uhr,
  stärkste Stunde. Zweite Grafik: Tagesverbrauch mit gleitendem Ø über 7 und 30 Tage, Messtage hervorgehoben.
- Lastprofil wird jetzt aus den Messtagen berechnet (Ø der normierten Tage je Jahreszeit × Werktag/Wochenende); neue
  Messtage verbessern es automatisch. Gruppen ohne Messtag kommen weiter aus dem gespeicherten Profil.
- Dynamischer Tarif: nutzt dieses Profil; an Messtagen die echte Tagesform.
- Keine Datenbankänderung (Tabelle `device_hourly` gibt es seit v0.56).
- Tests: `tests/v61.test.mjs`, `scripts/v61-check.mjs`.

## v0.62 – Was ist schon abbezahlt?
- Neuer Abschnitt auf der Seite Amortisation: Die kumulierte Ersparnis (mit Erstattungen) und Verkaufserlöse werden Monat für
  Monat auf die Käufe verteilt. Liste nach Datum der Abzahlung: ✅ abbezahlt (Monat), ◐ aktuell in Abzahlung (Fortschritt,
  Restbetrag), ○ voraussichtlich abbezahlt (Prognose aus der Amortisationsgrafik) oder nicht im Betrachtungszeitraum.
- Umschalter „Verrechnung“: ältester Kauf zuerst (Standard) oder günstigster Kauf zuerst. Abbezahlte Käufe bleiben
  abbezahlt, das übrige Guthaben wird jeden Monat neu nach der gewählten Reihenfolge verteilt; ein Kauf bekommt erst ab
  seinem Kaufmonat etwas ab. Die Wahl gilt je Gerät.
- Kennzahlen: Käufe abbezahlt, gedeckter Betrag, aktuell in Abzahlung, nächster abbezahlt.
- Keine Datenbankänderung. Tests: `tests/v62.test.mjs`, `scripts/v62-check.mjs`.

## v0.63 – Neuer Arbeitspreis in der Amortisationsprognose
- Unter Amortisation → Annahmen: „Neuer Arbeitspreis ab“ (Datum) und „Neuer Arbeitspreis ct/kWh“. Ab diesem Monat rechnet
  die Prognose die PV-Ersparnis mit dem neuen Preis (Verhältnis neu/heute) und die Wallbox-Ersparnis gegenüber öffentlichem
  Laden mit dem neuen Preis; die Strompreissteigerung läuft ab dem Wechsel von diesem Preis weiter. Leer = wie heute.
- Ist der Folgevertrag als Tarif (Allgemeinstrom) mit Beginn in der Zukunft eingetragen, gilt automatisch dieser.
- Hinweis über den Kennzahlen, solange ein neuer Preis die Prognose verändert. Break-even und „Was ist schon abbezahlt?“
  verschieben sich entsprechend.
- Korrektur: „heutiger Preis“ ist der Tarif am letzten Messtag, nicht ein bereits eingetragener künftiger Tarif.
- Keine Datenbankänderung. Tests: `tests/v63.test.mjs`, `scripts/v63-check.mjs`.

## v0.64 – Retoure und Verkauf mit dem Kauf verrechnen
- Neue Spalte „Gruppe“ in der Investitionstabelle (Datenbank: `docs/UPDATE_V64.sql`). Kauf, Verkauf, Erstattung und
  Rücksendekosten mit demselben Gruppennamen gehören zusammen.
- „Was ist schon abbezahlt?“: Eine Gruppe erscheint als eine Zeile. Netto ≤ 0 → ↩ erledigt (Monat der letzten Buchung, ggf.
  mit Plus); netto > 0 → Restposten über den Verlust, der wie ein Kauf abbezahlt wird. Gruppierte Rückflüsse gehen nicht mehr
  in das allgemeine Guthaben. Break-even und Summen bleiben unverändert.
- Tests: `tests/v64.test.mjs`, `scripts/v64-check.mjs`.

## v0.65 – Einträge bearbeiten, Erfassen ohne Leon und alten Zähler
- Tankvorgänge, Ladebuch und Fahrzeugbuch: Stift (✎) je Zeile öffnet eine Bearbeitungszeile (Datum, Kilometerstand, Menge,
  Betrag, Sorte/Ort/Kategorie, Notiz, Fremdladung). Speichern prüft Pflichtfelder und fragt nach, wenn der Kilometerstand
  nicht zu den übrigen Ständen des Fahrzeugs passt. Gäste sehen keine Stifte.
- Ladebuch: eine geleerte Notiz wird jetzt auch in der Datenbank geleert.
- Erfassen (Startseite): Zählerauswahl ohne abgelöste Zähler (z. B. alter Allgemeinstrom-Zähler nach Zählertausch); ab der
  Übergabe des Tavascan kein Leon mehr bei Kilometerstand und Fahrzeugbuch, die Kachel „Tanken“ entfällt.
- Keine Datenbankänderung. Tests: `tests/v65.test.mjs`, `scripts/v65-check.mjs`.

## v0.65.1 – THG-Prämie ab dem ersten möglichen Quotenjahr
- Die THG-Prämie in der Amortisationsprognose beginnt im Monat der Übergabe – liegt die Übergabe nach dem 15.11., erst im
  Januar des Folgejahres. Für das laufende Jahr ist dann kein Antrag mehr möglich (Frist beim Umweltbundesamt).
- Test in `tests/v65.test.mjs`.

## v0.65.2 – Zählertausch am selben Tag
- Erfassen: Der alte Zähler wird auch ausgeblendet, wenn sein Endstand und der Anfangsstand des neuen Zählers auf denselben
  Tag fallen (üblich beim Zählertausch). Bisher blieb er in der Auswahl.

## v0.65.3 – THG-Prämie zählt nur einmal
- Ist die THG-Prämie in der Amortisation eingeschaltet (Gesamtentscheidung E-Auto + Speicher + Wallbox), zählt sie im
  Auto-Vergleich Tavascan gegen Leon und in den Mobilitätskosten nicht mehr. Ausgeschaltet zählt sie wie bisher im
  Auto-Vergleich. Hinweise auf beiden Seiten.

## v0.66 – Auto-Wechsel in der Amortisation
- Neuer Schalter unter Amortisation → Annahmen: „Auto-Wechsel Leon → Tavascan einrechnen“ (standardmäßig aus). Für die
  36 Monate Leasing ab Übergabe zählt je Monat die Differenz Kosten Leon (Gegenrechnung wie im Auto-Vergleich) minus Kosten
  Tavascan (Rate, Laden, Versicherung/Steuer, einmalige Ausgaben aus dem Fahrzeugbuch wie die Überführung).
- Laden gemessen, sobald ein Monat abgeschlossen ist: Wallbox-kWh laut Anker ohne Fremdladungen zum Arbeitspreis, öffentlich
  laut Ladebuch; sonst Modell. Solarstrom fürs Auto steckt bereits in der PV-Ersparnis.
- Im Zeitraum zählt die Wallbox-Ersparnis gegenüber öffentlichem Laden nicht extra (steckt in den Tavascan-Kosten),
  Fremdladungen weiter; nach den 36 Monaten wieder das bisherige Modell.
- Grafik: zusätzliche Linie „Ersparnis ohne Auto-Wechsel“; Break-even zeigt den Wert ohne Auto-Wechsel zum Vergleich.
- Überführung: Gegenrechnung ist ein Nachfolger-Verbrenner (das Leasing des Leon endete ohnehin) – mit Überführung, Standard
  aus dem Fahrzeugbuch (Leon 999,02 €), Feld „Überführung Nachfolger €“. Beim Tavascan zählt die Überführung aus dem
  Fahrzeugbuch, wenn das Feld leer ist. Gilt auch im Auto-Vergleich (dort zählten beide Überführungen bisher nicht bzw. nur
  das leere Feld).
- Enthält auch v0.65.3 (THG-Prämie zählt nur einmal), das im letzten Merge fehlte.
- Tests: `tests/v66.test.mjs`, `scripts/v66-check.mjs`.


## v0.67 – Leasing-Kilometer im gewählten Zeitraum
- „Tanken & Laden“ → Leasing-Kilometer folgt jetzt dem Zeitraum oben (Jahr, Quartal, Monat, rollierend, frei). Kennzahlen:
  gefahren im Zeitraum, Budget im Zeitraum (km pro Jahr anteilig), Abweichung in km und %, Tempo pro Jahr im Zeitraum;
  mit Vergleichszeitraum als Unterzeile.
- Der Zeitraum beginnt mit dem Kilometerstand am Ende des Vortags (ein Monat zählt volle Tage). Liegt am Rand kein Stand,
  wird zwischen den beiden nächsten linear geschätzt und mit „≈“ markiert. Laufende Zeiträume enden beim letzten Stand.
- Grafik als Ausschnitt mit y-Achse ab 0 am Zeitraumanfang. Gesamtstand seit Übernahme und Prognose zur Rückgabe bleiben
  als Zeile darunter, weil sie den ganzen Vertrag betreffen. „Gesamter Zeitraum“ zeigt alles wie bisher.
- Tests: `tests/v67.test.mjs`, `scripts/v67-check.mjs`.

## v0.68 – Verbrauch Cupra Tavascan mit Saisonalität
- Ladebuch, Schnellerfassung und Bearbeiten: Akkustand vorher und nachher in % (optional, neue Spalten
  `charge_log.soc_from/soc_to`, `docs/UPDATE_V68.sql`). Prüfung 0–100 und nachher > vorher.
- Neues Panel „Verbrauch Cupra Tavascan“ auf „Tanken & Laden“: Verbrauch je Abschnitt zwischen zwei Ladungen mit
  Kilometerstand (Akkustand-Differenz × Netto-Kapazität, ohne Akkustand geschätzt mit ≈), Ladungen ohne Kilometerstand
  fließen in den Abschnitt ein, unplausible Abschnitte (unter 5 oder über 60 kWh/100 km) zählen nicht.
- Saisonalität: Kalendermonate (km und kWh tageweise verteilt) und Temperaturkurve aus den Wetterdaten
  (Grundwert + Zuschlag je Grad unter 15 °C, erst ab 4 Abschnitten und 10 K Spanne). Monate ab 150 km zählen als Messung,
  sonst Kurve mit Monats-Normaltemperatur; Jahresmittel erst, wenn alle zwölf Monate einen Wert haben.
- Kennzahlen: letzte 30 Tage, Winter, Sommer, Jahresmittel, Ladeverlust (aus Ladungen mit Akkustand), je gegen das Modell.
- Schalter „Modell aus Messung verwenden“ (standardmäßig aus, erst mit Jahresmittel): Auto-Vergleich, Amortisation und
  Wallbox rechnen dann mit gemessenem Jahresverbrauch und (ab 3 Ladungen) gemessenem Ladeverlust. Feld Netto-Kapazität (77 kWh).
- Tests: `tests/v68.test.mjs`, `scripts/v68-check.mjs`.

## v0.69 – Tanken & Laden aufgeräumt
- Oben nur noch Cupra Tavascan: Hinweis zum Erfassen (Kilometerstand, Akku vorher/nachher), Kennzahlen gefahrene km,
  geladene kWh und Kosten, Ø Ladepreis, Ø Verbrauch je 100 km (aus den Abschnitten) – gesamt oder im Zeitraum mit Vergleich;
  dann Leasing-Kilometer, Verbrauch Cupra Tavascan, Ladevorgänge.
- Eingeklappt „Auswertung und Fahrzeugbuch“ (Kilometer und Kosten je Fahrzeug, Auswahl startet mit dem Tavascan;
  Fahrzeugbuch ohne Leon-Einträge) und abgesetzt „Cupra Leon (bis 04.12.2026)“ (Kennzahlen, Verbrauch und Spritpreis,
  Tankvorgänge, Fahrzeugbuch Leon). Offen/zu je Gerät gemerkt; der „Mehr“-Block entfällt auf dieser Seite.
- Handy: Grafiken im Verbrauchs-Panel erzeugen kein waagrechtes Scrollen mehr.
- Tests: `scripts/v69-check.mjs`.

## v0.70 – Akku % beim Kilometerstand, km je % Akku
- Schnellerfassung „Kilometerstand“, Fahrzeugbuch und Bearbeiten: optional „Akku %“ (nur Tavascan, nur mit Kilometerstand;
  neue Spalte `car_log.soc`, `docs/UPDATE_V70.sql`).
- Verbrauch Cupra Tavascan rechnet genaue Abschnitte jetzt aus allen Akku-Messpunkten (Kilometerstand mit Akku %, Ladung
  vorher/nachher), ab 10 % Unterschied und 20 km; kleinere werden mit dem nächsten Messpunkt zusammengefasst, auch über
  eine Ladung hinweg. Steigt der Akku ohne erfasste Ladung, beginnt die Kette neu. Zwischen zwei Ladungen ohne Akkustand
  weiter geschätzt (≈), sofern dort kein genauer Abschnitt liegt.
- Neue Kennzahlen „je 1 % Akku“ und „Reichweite 100 %“ (mit 80 → 10 %, Winter, Sommer) – unabhängig von der Akku-Kapazität;
  Abschnittsliste mit Messpunkten, % Akku und km je %; Monatstabelle mit Reichweite 100 %.
- Tests: `tests/v70.test.mjs`, `scripts/v70-check.mjs`.

## v0.71 – Ladedauer, Ladeverlust nach Leistung und Temperatur
- Ladebuch, Schnellerfassung und Bearbeiten: optional „Ladedauer“ (h:mm oder Minuten; neue Spalte
  `charge_log.duration_min`, `docs/UPDATE_V71.sql`). Ladebuch zeigt Dauer und Ø Leistung.
- „Ladeverlust je Ladung“: Akku-Bereich, Ø Leistung, Außentemperatur am Ladetag und Ablese-Unsicherheit (± aus ganzen
  Prozent der Akkuanzeige); Grafik Ladeverlust gegen Ø Leistung, Farbe nach Temperatur; Kennzahl getrennt über/bis 7 kW.
- Tests: `tests/v71.test.mjs`, `scripts/v71-check.mjs`.

## v0.72 – Außentemperatur der Wärmepumpe, Kennlinie
- Wärmepumpe → neues Panel „Außentemperatur und Kennlinie“: Tagesmittel der gemessenen Außentemperatur (Stundenwerte der
  Wärmepumpe) gegen Open-Meteo – Ø Abstand, bei Kälte und Wärme, Gleichlauf, letzte 7 Tage gegen davor mit Hinweis bei einer
  Änderung über 1,5 K (Fühler oder Wetterstandort prüfen). Gerechnet wird weiter mit Open-Meteo (gleiche Quelle über die Jahre).
- Kennlinie: Arbeitszahl Heizung und Warmwasser je 2-K-Band der gemessenen Außentemperatur, für den gewählten Zeitraum,
  mit Stunden, Heizstunden, Strom, Wärme und Zuheizer.
- Ladeverlust: zu Hause zählt die Außentemperatur der Wärmepumpe am Ladetag (gekennzeichnet „WP“), sonst Open-Meteo.
- Handy: Grafiken in Rastern (z. B. Wärmepumpe „Strom je Monat/Tag“, Raumklima) erzeugen kein waagrechtes Scrollen mehr.
- Tests: `tests/v72.test.mjs`, `scripts/v72-check.mjs`.

## v0.72.1 – Folgetarif und Trend-Prognose Wärmepumpe
- Ein schon eingetragener Folgetarif mit späterem Beginn (z. B. Wärmepumpe ab 07.02.2027) galt sofort als „aktueller“
  Tarif: Abschlagsprüfung und Prognose mit Trend fielen aus. „Aktuell“ ist jetzt der zum Stichtag gültige Tarif
  (Abschlagsprüfung: Rechenstand, sonst heute).
- Trend-Prognose Wärmepumpe: Die Grundlast (Warmwasser, Bereitschaft) zählt nur noch Tage nach dem Gerätetausch. Der
  Vorjahressommer enthielt Wochen der alten Anlage – die Heizung je Gradtag wirkte dadurch doppelt so hoch wie im Vorjahr.
- Tests: `tests/v72.test.mjs` (ergänzt).

## v0.73 – Solar je Ladung, Prognose auf den Verbrauchsseiten
- Ladebuch, Schnellerfassung und Bearbeiten: optional „davon Solar kWh“ (Anker „Erneuerbare Energie“; neue Spalte
  `charge_log.solar_kwh`, `docs/UPDATE_V73.sql`), höchstens die geladenen kWh. Ladebuch zeigt den Wert.
- „E-Auto zu Hause“: Netzanteil gemessen, wo Solar erfasst ist; nur Ladungen ohne Angabe mit dem PV-Anteil aus dem
  Auto-Vergleich geschätzt (Kennzahl „gemessen“ / „teils geschätzt“ / „geschätzt“). Wirkt auch auf „Allgemeinstrom ohne
  E-Auto“ und den Tarifrechner.
- Auto-Vergleich: gemessener PV-Anteil unter „davon aus PV %“; die Einstellung bleibt die Jahresannahme.
- Prognose mit Trend: Panel „Prognose bis Vertragsende“ jetzt unter „Wärmepumpe“ (nach „wetterbereinigt“) und unter
  „Zähler & Verbrauch“ (Allgemeinstrom), ohne Zählpunkt-Wähler. „Stromkosten“ behält die Euro-Zeilen in der Abschlagstabelle
  mit Link „Herleitung“. (Ältere Prüfskripte mit `#tr-*` setzen lokale Daten voraus und werden nicht mehr gepflegt.)
- Tests: `tests/v73.test.mjs`, `scripts/v73-check.mjs`.

## v0.74 – Reichweite mit einstellbarem Ladeziel
- „Verbrauch Cupra Tavascan“: Die Kennzahl „Reichweite 100 %“ mit Unterzeile „80 → 10 %“ wird zu „Reichweite Ladeziel → Reserve“
  (Standard 100 → 10 %); Unterzeile „100 → 0 %“ sowie Winter und Sommer mit Ladeziel und Reserve.
- Neue Felder unten im Panel: „Ladeziel %“ (50–100, Standard 100) und „Reserve vor dem Laden %“ (0–40, Standard 10;
  `cars.ev.socTarget`, `cars.ev.socReserve`). Ungültige Werte werden abgelehnt. Kein SQL.
- Monatstabelle zeigt weiter „Reichweite 100 %“ (Vergleichbarkeit über die Monate).
- Tests: `scripts/v74-check.mjs`, `scripts/v70-check.mjs` angepasst.

## v0.75 – E-Auto als eigener Posten im Allgemeinstrom
- Neu `evDay()`: Laden zu Hause je Tag aus der Anker-Spalte „Ladesäulen-Verbrauch“, ohne Anker-Wert aus dem Ladebuch
  (zu Hause und Gast; öffentliche Ladungen zählen nicht).
- Geräte-Panel: Zeile „davon E-Auto (Wallbox zu Hause)“ mit kWh, Anteil und Kosten; „nicht gemessen (Rest)“ ohne E-Auto;
  eigenes Segment „E-Auto (Wallbox)“ in der Grafik; Abdeckung nennt die Wallbox.
- „Verbrauch pro Tag/Monat“ (Zähler): Allgemeinstrom gestapelt als „ohne E-Auto“ + „davon E-Auto“.
- „Monate im Jahresvergleich“ beim Allgemeinstrom: je Jahr „ohne E-Auto“ + „davon E-Auto“ gestapelt.
- Summen über gestapelten Balken jetzt je Stapel (mehrere Stapel nebeneinander). Kein SQL.
- Tests: `tests/v75.test.mjs`, `scripts/v75-check.mjs`.

## v0.76 – Hinweis „vor dem Smart Meter“
- Bis zum Smart Meter (Smart-Meter-Start, `IMPORT_START`) war die Einspeisung nicht messbar; Anker zählte alles, was die
  Solarbank abgab, als im Haus genutzt. Kennzahlen „Selbst genutzter Solarstrom“, Eigenverbrauchsquote, Vermiedene
  Netzkosten, Wert des Speichers, PV-Anteil, Allgemeinstrom gesamt und Gesamtverbrauch zeigen einen Warnhinweis, wenn
  Zeitraum oder Vergleich davor beginnen; in der Vergleichstabelle sind sie mit * markiert. Kein SQL.
- Prüfung: `scripts/v76-check.mjs`.
