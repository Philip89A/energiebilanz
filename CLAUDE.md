# Energiebilanz – Projektanweisung für Claude Code

Private Web-App (PWA) zur Auswertung von Balkon-PV mit Speicher, Stromkosten, Amortisation und Autokosten.
Nutzer: Philip. Antworten auf Deutsch, UI auf Deutsch.

**Diese Datei ist öffentlich.** Konkrete Werte (Referenzkennzahlen, Tarife, Verträge, Zählerstände,
Fahrzeugkonditionen, offene Punkte) stehen in `data/REFERENZ.md` – nur lokal, nie committen.
Liegt die Datei nicht vor, Philip danach fragen, bevor Kennzahlen als geprüft gelten.

## Ziel dieses Repos
Die Einzeldatei `reference/energiebilanz_v0.14.html` (lokal, nicht im Repo; speichert im Browser) wird zu einer
PWA mit externer Datenbank umgebaut, damit Einträge vom Handy (Zählerstände, Tanken, Laden, Fahrzeugbuch,
Abschläge, Anker-Import) auf allen Geräten verfügbar sind.

Stack wie beim Miles-&-More-Tracker: **Supabase** (Postgres + Auth per **E-Mail + Passwort**) und
**GitHub Pages** (`https://philip89a.github.io/energiebilanz/`), Vanilla JS (ES-Module) + Chart.js (UMD)
+ optional SheetJS. Kein Build-Zwang. Bibliotheken lokal unter `vendor/` (Offline-Cache).

## Arbeitsweise (verbindlich)
- Erst abstimmen, dann bauen: Konzept zeigen, Rückfrage, dann EINE Version. Untersuchen ist frei, Bauen braucht Freigabe.
- Jede Kennzahl gegen die Referenzwerte in `data/REFERENZ.md` prüfen, bevor ein Schritt als fertig gilt. Die
  Referenz-HTML ist die fachliche Wahrheit, bis eine Abweichung begründet und mit Philip abgestimmt ist.
- Keine persönlichen Daten im Repo oder im ausgelieferten Code: keine Adresse, Zählernummern, Vertrags- oder
  Kundennummern, IBAN, Geburtsdatum, keine Mess-, Tarif- oder Vertragswerte. Diese liegen nur in Supabase
  bzw. lokal in `data/`. `data/` und `reference/` sind per `.gitignore` ausgeschlossen.
- **Row Level Security zuerst.** Ab v0.14 Regeln eb_read/eb_insert/eb_update/eb_delete (Gäste nur lesen). Vor dem ersten echten Datensatz muss `supabase/schema.sql` laufen und die
  Prüfungen aus `docs/ANLEITUNG_PHASE1.md` Teil C bestehen. Der Publishable-Key liegt im Frontend
  (`config.js`), deshalb ist RLS Pflicht. Registrierung in Supabase ist geschlossen, der einzige Nutzer
  wurde im Dashboard angelegt.
- Tests: `node --test tests/*.test.mjs`. Synthetische Fixtures im Repo; Tests gegen echte Werte lesen `data/`
  (seed_state.json, anker_energiedetails.csv, expected.json, golden.json) und werden übersprungen, wenn sie fehlen.
  Keine echten Zahlen in Testdateien, Doku oder Commit-Texten.
- Zählerstand eines Tages gilt als Stand am Tagesanfang (Verbrauch des Ablesetags gehört zum Folgeintervall).
- Versionen mit Changelog (`CHANGELOG.md`, vX.Y), jede Änderung kurz begründet.
- Vor jedem Release `node scripts/set-version.mjs X.Y.Z` ausführen: setzt `?v=` in index.html und allen Imports,
  sonst mischen Browser nach einem Update alte und neue Dateien (GitHub Pages cacht bis zu 10 Minuten).

## Phasen
1. ✅ Supabase-Projekt, `schema.sql` v2, RLS, Login per E-Mail + Passwort (v0.1).
2. ✅ Import (v0.2).
3. ✅ Rechenlogik in `js/calc.js` (v0.3): `createCalc(state)` mit den Funktionen der Referenz (gleiche Namen,
   gleiche Rechenschritte), `stateFromDb(db)` wandelt Supabase-Zeilen um. `sumRange` summiert exakt in Wh.
   Prüfung: `scripts/golden.mjs` führt die Referenz-HTML mit dem Seed im Browser aus und schreibt alle Kennzahlen
   für 35 Zeiträume nach `data/golden.json`; `tests/calc.reference.test.mjs` vergleicht calc.js damit
   (Toleranz 1e-9) und mit den von Hand übertragenen Referenzwerten in `data/expected.json` → `kennzahlen`.
   „Heute“ ist Parameter (`today`) für Fahrzeugbuch-Auswertungen; der Abschlag-Check rechnet bis letzter
   Zählerstand − 1 Tag, nicht bis zum Kalenderdatum.
4. Seiten portieren: Überblick, Kosten & Ersparnisse, PV-Anlage, Batterie, Zähler & Wärmepumpe (ab v0.32 getrennt), Stromkosten
   (inkl. Abschlag-Check), Amortisation, Auto-Vergleich, Tanken & Laden (inkl. Fahrzeugbuch), Daten.
   - ✅ 4a Anzeige (v0.4): `js/views.js` enthält die render*-Funktionen der Referenz, verbunden mit calc.js;
     Eingaben gesperrt (`body.ro`, `.edit-only`). `scripts/compare.mjs` vergleicht Referenz und App (Texte und
     Diagrammdaten, 9 Seiten × 6 Ansichten); gewollte Abweichungen stehen im Kopf des Skripts.
   - ✅ 4b Bearbeiten (v0.5): Handler der Referenz; jede Änderung schreibt genau einen Datensatz (`toDb` in
     calc.js, `saveRow`/`deleteRow` in db.js), Parameter (battery, pv, amort, cars) verzögert als `settings`.
     Danach neues Rechenmodell (`refreshCalc`). Bei Fehlern Hinweis und Neuladen aus Supabase.
     Prüfung: `scripts/edit-check.mjs` (25 Prüfungen) und `scripts/compare.mjs`.
   - Texte ohne private Details (Anbieter, Daten, Geräteaufbau): aus den Daten füllen (`data-sm` = Smart-Meter-
     Datum aus `events`) oder neutral formulieren.
5. ✅ PWA (v0.6): `manifest.webmanifest` (Start `./#quick`), `sw.js` (Seite netzwerk-zuerst, versionierte Dateien
   cache-zuerst, Supabase nie aus dem Cache), Seite „Erfassen“ mit vier großen Knöpfen (Zählerstand, Tanken,
   Laden, Fahrzeugbuch; deutsche Zahlen per `parseNum`, Plausibilitätsprüfung gegen letzten Stand).
   Offline (`js/queue.js`): letzter Datenstand und Warteschlange je Nutzer im localStorage; Schreiben ohne Netz
   wird vorgemerkt und bei Netz in Reihenfolge gesendet; Serverfehler beim Nachsenden → verwerfen und melden.
   Prüfung: `scripts/offline-check.mjs` (21 Prüfungen). Icons: `icons/icon.svg` → `scripts/icons.mjs`.
6. Erweiterungen
   - ✅ v0.7: Zahlungsbuch (`payments`, Vorschlag aus Abschlagsplan, Abrechnung prüfen), Boni als Einzelposten
     (`tariffs.boni_items`, schema v3 / `docs/UPDATE_V07.sql`), Gesamtbilanz Energie, Tarifrechner Stufe A
     (Angebote, Wallbox §14a Modul 1/2/1+3, iMSys; Werte des Netzbetreibers als Eingabe, `settings.data.tarif`),
     einheitlicher Break-even, Zähler-Linie im Überblick. Prüfung: `scripts/v07-check.mjs` (20 Prüfungen).
   - Offen: Tarifrechner Stufe B (dynamischer Tarif, nur als Schätzung über Lastprofil – es gibt nur Tageswerte),
          weitere Ausbau-Szenarien.
   - ✅ v0.8: Seite „Ausbau (Weg B)“ (`ausbauRechner` in calc.js, `settings.data.ausbau`): Tagesmodell über 365 Tage,
     kalibriert auf den gemessenen genutzten Solarstrom; E-Auto ab Übergabe; Alternative öffentlich/Steckdose;
     §14a an/aus (eigener Betrag oder Modul aus dem Tarifrechner). Kosten ohne Vorgabewerte.
     Prüfung: `tests/ausbau.test.mjs`, `scripts/v08-check.mjs` (24 Prüfungen).
   - ✅ v0.9: Investitionen mit Kategorie (`investments.category`, schema v4 / `docs/UPDATE_V09.sql`); Amortisation
     mit Wallbox-Ersparnis aus dem Ladebuch (Ort „zu Hause“) ab erster Wallbox-Investition, Prognose ab Übergabe;
     E-Auto zu Hause in Stromkosten, Abschlag-Hinweis ab Übergabe, Tarifbasis ohne Doppelzählung.
     Prüfung: `tests/v09.test.mjs`, `scripts/v09-check.mjs` (13 Prüfungen).
     Offen: Import der Wallbox-Daten aus dem Anker-Export, sobald ein Beispiel vorliegt.
   - ✅ v0.10: Wetter (`js/weather.js`, Open-Meteo, Tabelle `weather_daily` schema v5 / `docs/UPDATE_V10.sql`,
     Standort in `settings.data.wx`): Wärmepumpe wetterbereinigt (Gradtage VDI 3807, Modell Grundlast + kWh/Gradtag
     vor/nach Tausch), PV gegen Einstrahlung (Ertragsfaktor, auffällige Sonnentage), Satz im Überblick.
     Prüfung: `tests/v10.test.mjs`, `scripts/v10-check.mjs` (22 Prüfungen, Open-Meteo simuliert).
   - ✅ v0.11: Wärmepumpen-App-Export (`js/hp.js`, Tabelle `hp_energy` schema v6 / `docs/UPDATE_V11.sql`, Upload unter
     „Daten“), Auswertung „Wärmepumpe laut Gerät“ (Arbeitszahl, Warmwasser-Anteil, Abgleich Zähler); PV und Wetter
     je Tag bis 62 Tage, Wetter im Tooltip der Tagesgrafiken. Prüfung: `tests/v11.test.mjs`, `scripts/v11-check.mjs`.
   - ✅ v0.12: Wärmepumpen-Zähler nach Geräteprofil auf Tage verteilt (`hpWeight` in `groupSeries`, erst ab Tauschtag;
     mit Philip abgestimmte Abweichung von der Referenz, wirkt nur mit Gerätedaten).
   - ✅ v0.13: Zeitraumleiste auch auf „Zähler & Wärmepumpe“ (gemeinsam mit allen Seiten); Gerätewerte, Tages- und
     Monatsgrafik, wetterbereinigte Intervalle und mt-month folgen dem Zeitraum (`hpDayRows`, `hpPeriod`).
     Prüfung: `scripts/v13-check.mjs`.
   - ✅ v0.14: Gastzugang nur lesen (`shares`, `eb_can_read`/`eb_can_write`, Regeln eb_* statt own_rows, schema v7 /
     `docs/UPDATE_V14.sql`; App `body.ro` bei Eintrag als viewer). Prüfung: `scripts/v14-check.mjs`, SQL lokal.
   - ✅ v0.15: Wärmepumpen-Tage aus Stundenwerten, Monate aus Tagen (`HP` in createCalc); Summen über Balken (`ebTotals`).
   - ✅ v0.16: Zeitraumleiste überall außer Amortisation, Auto-Vergleich, Erfassen, Daten (`periodSel` in views.js);
     Tarifrechner hochgerechnet, Ausbau mit Basisjahr, Tanken & Laden mit Vergleich. Prüfung: `scripts/v16-check.mjs`.
   - ✅ v0.17: Fahrzeugbuch-Kategorien Räder/Reifen und Überführung; Auto-Vergleich mit Räder, Überführung, THG-Prämie getrennt.
   - ✅ v0.18: Investitions-Kategorie `refund` (schema / `docs/UPDATE_V18.sql`) als Ersparnis; Prognose §14a (Ausbau-Seite)
     und THG-Prämie (Auto-Vergleich) in amortTimeline, abschaltbar (`amort.s14aFc`, `amort.thg`). Prüfung: `v18-check`.
   - ✅ v0.19: Tagesprofil Wärmepumpe aus Stundenwerten (`hpHourDays`, `hpDayProfile` in createCalc; `renderHpDay`),
     Vergleichstag, Ladungen/Desinfektion; unabhängig vom Zeitraum. Prüfung: `scripts/v19-check.mjs`.
   - ✅ v0.20: Angebote mit Positionen (`settings.data.offers`; `offerSums`, `offerBookingRows`, `ausbauCosts` in calc.js),
     Buchen als Investition je Fälligkeit, Ausbau-Kosten aus Angeboten/Investitionen (`ausbau.craftSrc`, `hwSrc`, `hwFrom`). Prüfung: `v20-check`.
   - ✅ v0.21: „Verbrauch pro Tag zwischen den Ablesungen“ (mt-rate) folgt dem Zeitraum, Vergleich gestrichelt. Prüfung: `v21-check`.
   - ✅ v0.22: Trendlinien (`linTrend`, ab v0.23/v0.24 ersetzt) in mt-rate und lg-fuel; lg-fuel mit €/l je Tankvorgang inkl. Teilbetankungen und Ø-Linie. Prüfung: `v22-check`.
   - ✅ v0.23: mt-rate mit gleitendem 30-Tage-Durchschnitt (`movingAvg`) statt Trendgerade; Wärmepumpe je Gradtag (`wpDegreeDay`). Prüfung: `v23-check`.
   - ✅ v0.24: lg-fuel mit gleitendem Ø (`movingAvgN`: 5 Tankvorgänge €/l, 3 Volltank-Intervalle l/100 km) statt Trendgeraden. Prüfung: `v22-check`.
   - ✅ v0.25: Wasser (Zählergruppe `water` in m³, schema / `docs/UPDATE_V25.sql`; `waterStats`, `settings.data.water`, `toDb.meter`). Prüfung: `v25-check`.
   - ✅ v0.26: Tagesprofil mit Ø der letzten 7 vollständigen Tage ohne Desinfektionstage (`hpDayAverage`), Start auf dem neuesten Tag. Prüfung: `v26-check`.
   - ✅ v0.27: PV-Prognose (Tabelle `pv_forecast`, `docs/UPDATE_V27.sql`; `pvFactors`, `pvForecastDays`, `pvAccuracy`, `pvForecast`; `fetchForecast`). Gast ohne Wetter-Abruf. Prüfung: `v27-check`.
   - ✅ v0.28: Prognose-Rückblick mit gemessenem Wetter (`pvBacktest`), getrennte Trefferquote Modell/Prognose, Hinweis erster Vergleich. Prüfung: `v27-check`.
   - ✅ v0.29: unausgefüllte Abschläge (0 € ohne Notiz) und Tarife (ohne Arbeitspreis) zählen nicht, markiert (`abschlagEmpty`, `tariffEmpty`). Prüfung: `v29-check`.
   - ✅ v0.30: Anlagenstufen (`settings.data.stages`; `stageAt`, `kwpIn`, `usableIn`, `stageEffects`), Prognose je kWp. Prüfung: `v30-check`.
   - ✅ v0.31: Anker-Import mehrerer Dateien (gleiche Tage addiert, `mergeAnkerParsed`), neues Exportformat ohne „Genutzte
     Solarenergie“, Netzladung `anker_daily.netz_zu_speicher` (`docs/UPDATE_V31.sql`, Kürzel `n2b`). Prüfung: `tests/v31.test.mjs`, `scripts/v31-check.mjs`.
   - ✅ v0.31.1: Batterie-Kachel mit Kapazität der Stufe am Zeitraumende, Ø nur als Hinweis. Prüfung: `v30-check`.
   - ✅ v0.32: Seite „Wärmepumpe“ (`p-hp`) von „Zähler & Verbrauch“ getrennt; Geräte (`device_daily`, `docs/UPDATE_V32.sql`,
     `settings.data.devices`; Tapo-CSV, Meross-Excel über `vendor/xlsx.core.min.js`, Monatswerte von Hand). Prüfung: `v32-check`.
   - ✅ v0.33: Raumklima (Govee-CSV, `room_climate` je Raum und Tag mit Stundenmitteln, `docs/UPDATE_V33.sql`, `settings.data.rooms`),
     Abschnitt auf der Seite „Wärmepumpe“. Prüfung: `v33-check`.
   - ✅ v0.34: Seite „Zusammenhänge“ (`p-rel`, `relations`/`fitLine`): 8 Karten mit Regression und Bewertung, Phasen aus
     Ereignissen Typ „einstellung“, Standort-Raum je Gerät. Prüfung: `v34-check`.
   - ✅ v0.35: Wasser-Kachel „davon <Gerät>“ (`deviceWater`): Anteil am Wasserzähler nur über Tage mit Gerätewerten,
     Liter je Waschgang, übriger Verbrauch je Tag und Person. Prüfung: `v35-check`.
   - ✅ v0.36: Waschprogramme je Monat (`device_programs`, `docs/UPDATE_V36.sql`; `programMonths`/`programSummary`/`isWash`):
     echte Wäschen ohne smartFinish/Schleudern/Spülen und < 10 l, Temperaturklassen, Abgleich mit der Monatssumme (> 5 %),
     Eingabeformular ersetzt den Monat und übernimmt die Summe in `device_daily` (nur ohne Steckdosen-Tageswerte). Prüfung: `v36-check`.
   - ✅ v0.37: Ereignisse unter „Daten → Ereignisse“ erfassen, ändern, löschen (Bereich `grp` as/wp/pv/car oder leer, Art
     einstellung/geraet/zaehler/daten/sonstig); Rückfrage bei rechnungsrelevanten (daten+pv, geraet+wp, zaehler). Prüfung: `v37-check`.
   - ✅ v0.38: Zusammenhänge mit Deutung (`js/explain.js`, rein): je Karte Ergebnis, Wie sicher, Was es ausmacht (kWh/€ im Jahr),
     Was tun, Lesehilfe; oben die 3 belastbaren Karten mit größter €-Wirkung. Phasenvergleich Heizung (kWh/Gradtag) und
     Warmwasser (kWh/Tag, ohne Wasserzähler). Prüfung: `v38-check`.
   - ✅ v0.39: Prognose mit Trend (`trendModel`/`trendRest`/`trendBacktest`/`trendMonths`/`bestMethod`): WP wetterbereinigt
     (Grundlast aus ≥ 14 heizfreien Tagen, sonst Sommer; k Vorjahr × Veränderung gleicher Wochen, Gewicht = Anteil der
     Vorjahres-Heizenergie in den Vergleichswochen ÷ 0,4; milder/kälter ±15 % Gradtage). Allgemeinstrom: Methode
     (8 Wochen, gleiche Jahreszeit über Spiegelmonate, wie Vorjahr) nach Rückblick gewählt. Abschlag-Check mit Trend-Zeilen,
     Abschnitt auf „Stromkosten“ mit Monatsgrafik und Rückblick; Warnung ab 25 % Abweichung. Prüfung: `v39-check`.
   - ✅ v0.40: Seite „CO₂“ (`p-co2`; `co2Range`/`co2Grey`/`co2Levers`/`mixAt`, `CO2_DEFAULTS`, `settings.data.co2`): Strommix
     (UBA 2023 379, 2024 353, 2025 344 g/kWh) als Hauptwert, Vertrag (Ökostrom 0 g) daneben; Vergleich „ohne Technik“
     (Haushaltsstrom ohne PV, Wärme mit Durchschnittsheizung 280 g/kWh Wärme, E-Auto-km mit Leon); Einspeisung als Gutschrift;
     graue Emissionen (800 kg/kWp, 80 kg/kWh) und Rückzahlzeit; Hebel; Faktoren änderbar; Hinweis im Überblick. Prüfung: `v40-check`.
   - ✅ v0.41: Netz-CO₂ je Stunde (`js/gridco2.js`, Energy-Charts `co2eq?country=de`, tolerant gelesen; `grid_co2` je Tag mit
     24 Stundenmitteln in Ortszeit, `docs/UPDATE_V41.sql`): Bilanz mit Tagesfaktor, Wärmepumpe nach ihren Stunden gewichtet
     (`settings.data.co2.hourly=false` schaltet ab); Profil saubere/schmutzige Stunden (`gridProfile`). Abruf wie Wetter
     (nur Eigentümer, automatisch beim Start ab Anker-Beginn). Format gegen die echte Schnittstelle ungeprüft. Prüfung: `v41-check`.
   - ✅ v0.42: PV-Seite: Kalender je Jahr untereinander (Zeilen Monate, Spalten Tage 1–31, nur Zeitraum, Farbe relativ zum
     besten Tag), kumulierte Erzeugung ab Zeitraumbeginn mit Vergleichszeitraum Tag für Tag. Prüfung: `v42-check`.
   - ✅ v0.43: Netzwerte über Supabase Edge Function `grid-co2` (`supabase/functions/grid-co2/index.ts`, verify_jwt, nur
     GET start/end ≤ 40 Tage, feste Zieladresse) – Energy-Charts sendet keine CORS-Freigabe. Format geprüft: `unix_seconds`,
     `co2eq`, `co2eq_forecast`, `deprecated`; start/end = Ortstage einschließlich, 15-Minuten-Werte. Hebel: PV mit eigener
     Eigenverbrauchsquote, E-Auto mit € (Energie). Prüfung: `v41-check`, `tests/v43.test.mjs`.
   - ✅ v0.44: CO₂ je Gerät (`co2Devices`): Geräte-kWh × Netzanteil des Tages (AS-Netzbezug ÷ Hausverbrauch) × Netzwert
     des Tages; € = Netzstrom × Arbeitspreis + Solaranteil × Einspeisevergütung. Bewusst Tagesbasis (kein stündlicher
     Netzbezug). Prüfung: `v44-check`.
   - ✅ v0.45: Geräte – Rest Allgemeinstrom (Haushalt = AS-Netzbezug + selbst genutzter Solarstrom, ohne WP) als heller Block
     über den Gerätebalken (`deviceSeries.rest`), Tabelle unten: gesamt / gemessene Geräte / Rest mit kWh, kWh/Tag, Anteil, €
     (`deviceStats.hhKwh/devKwhOnHh/restKwh/coverShare`). Prüfung: `v45-check`.
   - ✅ v0.46: Ablesezeit (`meter_readings.read_at`, `docs/UPDATE_V46.sql` mit Nachtrag aus `updated_at` am selben Tag):
     Uhrzeit in Erfassen und Schnellerfassung (vorbelegt „jetzt“), Anzeige in der Ablesungen-Liste; `groupSeries` verteilt
     stundengenau (`readFrac`, Ortszeit Europe/Berlin; ohne Uhrzeit oder anderer Tag = 00:00 wie bisher). Ohne Spalte
     (`S.readAtOk`) wird die Uhrzeit ausgeblendet und nicht gesendet. Prüfung: `v46-check`.
   - ✅ v0.47: CO₂ – Solarstrom direkt / aus dem Speicher (`co2Range` T.pvDirect/pvBatt/…Kg, `b2h` ≤ `use`): Speicher mit
     Netzwerten 17–7 Uhr (`BATT_HOURS`), Direktverbrauch und Einspeisung nach Sonnenkurve 6–20 Uhr (`PV_HOURS`), ohne
     Stundenwerte Tagesfaktor; Block „Was bringt der Speicher?“ (`co2BattNote`). Prüfung: `v47-check` (synthetische Daten).
   - ✅ v0.48: Navigation oben (`NAV` in views.js: direkte Links + Gruppen als `<details class="dd">`, ⚙ mit Daten/Abmelden,
     Handy `details.mnav` mit Liste); Details je Seite eingeklappt (`MORE_FROM`: ab diesem Kind-Index in `details.more`,
     Zustand `eb_more_<seite>` im localStorage, `?unfold` öffnet alles – Prüfskripte nutzen das). Prüfung: `v48-check`.
   - ✅ v0.49: Raumklima-Import auch für Tapo-Sensoren (`parseClimateCsv`: Format an der Kopfzeile erkannt, „Abnormal“-Werte
     übersprungen); vorhandener Tag nur durch einen mit ≥ gleich vielen Werten ersetzt. Prüfung: `v49-check`.
   - ✅ v0.50: Ladevorgänge Ort „Sonstiges“ + Kommentar (`charge_log.note`, `docs/UPDATE_V50.sql`; `toDb.charge` sendet note
     nur wenn gesetzt; bei „Sonstiges“ Pflicht). Prüfung: `v50-check`.
   - ✅ v0.51: Leasing-Kilometer Tavascan (`leaseKm(today)` in calc.js: Budget = kmYear × months ÷ 12 gleichmäßig über die
     Tage, Prognose = Tempo × Laufzeit, Mehr-/Minderkilometer jenseits der Freigrenze; `S.cars.ev` start, months, kmYear,
     kmStart, kmFree, ctMore, ctLess). Abschnitt `lk-*` auf „Tanken & Laden“, Schnellerfassung „Kilometerstand“ (Fahrzeugbuch).
     Prüfung: `v51-check`.
   - ✅ v0.52: Geräte-Schätzwert (`dv.est` kWh/Tag ab `dv.estFrom`, im `DEV`-Aufbau für Tage ohne Messung bis zum letzten
     Anker-Tag, `src: 'est'`; `deviceSum.est` = Anzahl geschätzter Tage). Felder in der Geräteliste. Prüfung: `v52-check`.
   - ✅ v0.53: Sperre `dv.to` („gemessen bis“): `saveDevRows`/`devLocked` in views.js lassen ab diesem Tag nichts mehr speichern
     (Import, Monatswerte), `DEV` ignoriert Zeilen nach `to`. Prüfung: `v53-check`.
   - ✅ v0.54: Geräte-Anteil im Zeitraum (`deviceStats`: `share` = Gerät ÷ Allgemeinstrom aller Haushaltstage im Zeitraum,
     `shareMeas` = nur Messtage, `measN`/`hhN` für den Hinweis „gemessen an n von m Tagen“). Prüfung: `v54-check`.
   - ✅ v0.55: gesperrte Zeiträume je Gerät (`dv.lock` = [[von, bis]], in `devLocked` neben `dv.to`). Prüfung: `v55-check`.
   - ✅ v0.56: Stundenwerte der Messsteckdosen (`device_hourly` je Gerät/Tag mit `hours[24]`, `docs/UPDATE_V56.sql`; `parseMerossSheets`
     liest Blatt „Tag“ → `hourly`), Tagesprofil Strom (`powerDays`/`powerDayProfile`/`powerDayAverage`, Abschnitt `tp-*`).
     Prüfung: `v56-check`.
   - ✅ v0.57: Solarbank 2 als PV5–PV8 ab 14.11.2026 (`SB2_PV_FROM`, `docs/UPDATE_V57.sql`), Netzbezug bei zwei Smart Metern am
     Hausanschluss nur einmal (`mergeAnkerParsed` → `gridOnce`/`gridDiff`), Strang 5–8 im Diagramm. Prüfung: `v57-check`.
   - ✅ v0.58: Vergleich öffentliches Laden (`cars.ev.pubTariffs` mit „gültig ab“, `pubChoice` auto/Name/manual; `pubTariff`,
     `pubYearCost`, `pubEff`; `homeCharging` mit Grundgebühr, ohne Blockiergebühr), „Was wäre, wenn“ (`amortTimeline({pub})`,
     `S.ui.pubAlt`), Fremdladung (`charge_log.guest`, `docs/UPDATE_V58.sql`). Prüfung: `v58-check`.
   - ✅ v0.59: Export „Home Gesamt“ (Power Dock) ohne PV-Eingänge, Spalte `wallbox` (`docs/UPDATE_V59.sql`, Reihe `wb`), Netzwerte
     nur aus dem Hauptsystem (`mergeAnkerParsed` → `sideGrid`, Nebensystem = `parsed.sb2`). Prüfung: `v59-check`.
   - ✅ v0.60: Simulation dynamischer Tarif (`grid_price`, `docs/UPDATE_V60.sql`; Edge Function grid-co2 `&kind=price`; `js/gridprice.js`,
     `js/dyn.js` mit `hourPrices`/`evHours`/`simDay`/`dynSim`; `C.dynTariff()`; Seite `p-dyn`; `settings.data.dyn`, `loadProfile`). Prüfung: `v60-check`.
   - ✅ v0.60.1: Börsenpreise blockweise speichern, Pause und eine Wiederholung je Block (`fetchGridPrice(…, onChunk)`).
   - ✅ v0.60.2: Speichersteuerung stufenlos mit Preisschwellen über 48 h (statt diskreter DP), `dyn.fixCt`/`fixGp` als Vergleichstarif.
   - ✅ v0.61: „Stromverbrauch über den Tag“ (Zähler & Verbrauch): Haushalt je Stunde, gemessene Tage aus `device_hourly` mit `device_id = '_haus'` (`HAUS_ID`, kein Gerät in `settings.devices`), sonst Anker-Eigenverbrauch ohne Wallbox × Lastprofil; `C.houseProfile()` leitet das Profil aus den Messtagen ab (fehlende Gruppen aus `settings.loadProfile`) und speist auch `dynTariff` (Messtage mit echter Tagesform `shape`). Zeitraum/Vergleich aus der Zeitraumleiste. Prüfung: `v61-check`.
   - ✅ v0.62: Amortisation „Was ist schon abbezahlt?“: `C.amortPayoff(order, {tl})` verteilt kumulierte Ersparnis (inkl. Erstattungen) plus Verkaufserlöse monatlich auf die Käufe (`date` ältester / `cheap` günstigster zuerst; Abbezahltes bleibt, Rest wird jeden Monat neu verteilt, kein Geld vor dem Kaufmonat); Zustände paid/current/next/later, Prognose aus `amortTimeline`. Umschalter `S.ui.payOrder` (je Gerät). Prüfung: `v62-check`.
   - ✅ v0.63: Amortisationsprognose mit neuem Arbeitspreis: `amort.apNext` (ct/kWh) ab `amort.apNextFrom`; ein eingetragener Tarif `as` mit Beginn nach dem letzten Messtag geht vor (`apNext(d)`). Ersparnis ab Wechsel × neuer/heutiger Preis, Preissteigerung ab dann; Wallbox mit neuem Preis. Heutiger Preis = Tarif am letzten Messtag (nicht mehr der späteste). Prüfung: `v63-check`.
   - ✅ v0.64: Spalte `investments.grp` (`docs/UPDATE_V64.sql`): Einträge gleicher Gruppe (Kauf, Verkauf, Erstattung, Rücksendekosten) verrechnet `amortPayoff` miteinander – netto ≤ 0 `settled` (↩ erledigt), netto > 0 ein Restposten `grp:<Name>`; gruppierte Erstattungen werden aus dem Guthaben-Topf genommen (stecken in `cumS`). `toDb.investment` sendet `grp` nur, wenn die Spalte geladen wurde; Tabellenspalte erst danach sichtbar. Prüfung: `v64-check`.
   - ✅ v0.65: Tank-, Lade- und Fahrzeugbuch je Zeile bearbeitbar (✎ → Bearbeitungszeile, `saveLogEdit` mit Kilometer-Plausibilität gegen `odoPoints`; Ladebuch-Notiz leerbar über `nClr`). Erfassen: `C.activeMeters()` blendet abgelöste Zähler aus (anderer Zähler derselben Gruppe beginnt nach deren letztem Stand), `C.activeCars(today)` den Leon ab `cars.ev.start`; Kachel „Tanken“ entfällt dann. Prüfung: `v65-check`.
   - ✅ v0.65.1: THG-Prognose in der Amortisation startet ab Januar des Folgejahres, wenn die Übergabe nach dem 15.11. liegt (UBA-Frist, `thgFirstK`).
   - ✅ v0.65.2: `activeMeters` – Tauschtag zählt (neuer Zähler beginnt am oder nach dem letzten Stand des alten und hat danach weitere Stände).
   - ✅ v0.65.3: `thgInAmort()`/`thgCar()` – THG-Prämie zählt genau einmal: bei `amort.thg` an nur in der Amortisation, sonst im Auto-Vergleich (`carCalc`, Mobilitätskosten).
   - ✅ v0.66: Amortisation, Schalter `amort.carSwitch` (Standard aus): `carSwitch(lastD)` – je Monat der Leasinglaufzeit ab `cars.ev.start` Leon-Gegenrechnung (`carCalc().iceCum[1]`) minus Tavascan (Rate + Laden zum Arbeitspreis/öffentlich + (ins+tax)/12 + einmalige Fahrzeugbuch-Ausgaben ohne Versicherung/Steuer/Kilometerstand, auch bis 92 Tage vor Übergabe). Gemessen vor dem letzten Anker-Monat (Wallbox-kWh ohne Fremdladungen × Arbeitspreis, öffentlich aus dem Ladebuch), sonst Modell. Im Zeitraum entfällt die Wallbox-Ersparnis (nur Fremdladungs-Marge), danach wieder Normalmodell. Grafik mit Linie „ohne Auto-Wechsel“, Break-even mit Vergleich. `transferOf(car)`: Feld `transfer` oder letzte „Überführung“ im Fahrzeugbuch; Leon = Nachfolger-Gegenrechnung (in `carCalc` iceCum[0] und im Startmonat von `carSwitch`). Prüfung: `v66-check`.
   - ✅ v0.67: Leasing-Kilometer folgt dem globalen Zeitraum: `leaseKmIn(L, from, to)` – Start = Stand Ende Vortag (max. Übernahme), Ende = min(Zeitraumende, Vertragsende, letzter Stand; `partial`), Ränder linear zwischen Kilometerständen (`est` → „≈“), Budget = km/Tag × Tage. `renderLeaseWin`: 4 Kennzahlen mit Vergleich, Grafik-Ausschnitt ab 0, Zeile Gesamtstand + Prognose; `none: 'out'|'nodata'` → Hinweis. „Gesamter Zeitraum“ unverändert. Prüfung: `v67-check`.
   - ✅ v0.68: `charge_log.soc_from/soc_to` (UPDATE_V68.sql; `sf/st`, `sk` = Spalten vorhanden, toDb nur wenn gesetzt oder sk). `evConsumption()` (memoisiert): Abschnitte zwischen Ladungen mit km, verbraucht = st(A) − st(B) + Σ in den Akku (soc-Differenz × `ev.capNet`||77, sonst kWh/(1+loss) → est); `out` außerhalb 5–60; Monate tageweise verteilt, Normaltemperatur je Kalendermonat aus `S.weather`; Kurve c = a + b·max(0,15−T) km-gewichtet ab 4 Abschnitten und 10 K; `val` = Messung ab 150 km sonst Kurve; `year100` nur mit 12 Werten; `model` = {kwh100, loss (ab 3 Ladungen)}. `evWall100(def)` ersetzt alle `kwh100*(1+loss)`-Stellen, mit `ev.useMeasured` und Modell aus Messung. Panel `ec-*` (`renderEvCons`). Prüfung: `v68-check`.
   - ✅ v0.69: „Tanken & Laden“ neu geordnet: `lg-kpis` = Tavascan (`renderLogKpis(PS)`: km aus kmDaily, Ladungen ohne Gast, Ø Verbrauch aus `evConsumption().segs` mit `to` im Zeitraum), lk-panel, ec-panel, Ladevorgänge; `details.fold[data-fold]` („log-ana“: Auswertung + Fahrzeugbuch Tavascan, „log-leon“: `lg-leon-kpis`, Sprit, Tankvorgänge, `cl-tbl-leon`), Zustand `eb_fold_<key>`, `buildFolds()`; MORE_FROM ohne p-log; `ui.logCar` einmalig auf tavascan (`ui.log69`). Prüfung: `v69-check`.
   - ✅ v0.70: `car_log.soc` (UPDATE_V70.sql; `soc`, `sk`; `odoSocIn` nur Tavascan mit km). `evConsumption`: Ereignisse = Kilometerstände mit soc + Ladungen (gleicher Tag/km: Lesung ≤ sf vor der Ladung), `obs()` sammelt % (acc) bis MIN_PCT 10 und MIN_KM 20, auch über Ladungen; Ladung ohne km addiert cur.soc − sf; Akku steigt ohne Ladung → Neustart. Genaue Abschnitte (`pct`, `kmPct`, `src`) ersetzen Ladung→Ladung-Abschnitte; geschätzte nur ohne km-Überlappung. `kmPct` {all,last30,winter,summer}, `months[].range100`. Prüfung: `v70-check`.
   - ✅ v0.71: `charge_log.duration_min` (UPDATE_V71.sql; `du`, `duk`; `durIn` h:mm oder Minuten). `evConsumption().losses[]` mit sf/st, du, kw, t (Wetter am Ladetag), unc = 0,01 × cap ÷ kWh; `lossHi`/`lossLo` (über/bis 7 kW, kWh-gewichtet). Tabelle `ec-loss`, Grafik `ec-loss-chart`, Hinweis `ec-loss-note`. Prüfung: `v71-check`.
   - ✅ v0.72: `outTempCompare(from,to)` (WP-Tagesmittel aus ≥ 20 Stundenwerten gegen `W`, bias/sd/r, cold < 5, warm ≥ 15, recent 7 Tage gegen 60 davor, alert > 1,5 K) und `hpCurve(from,to)` (2-K-Bänder, hpSum, copH/copD ab 0,5 kWh). Panel `ot-*` (`renderOutTemp`) auf p-hp. Ladeverlust `t`/`tSrc`: zu Hause WP-Tagesmittel (≥ 12 Stunden), sonst Wetter. CSS `.grid>*{min-width:0}`. Gradtage usw. bleiben bei Open-Meteo. Prüfung: `v72-check`.
   - ✅ v0.72.1: `currentTariff(group, at)` = Tarif mit from ≤ at (Standard heute), sonst der älteste; `abschlagCore` nimmt den Tarif zum Rechenstand. `trendModel('wp')`: Grundlast (`baseFrom`, `summer`) nur ab Gerätetausch-Ereignis Wärmepumpe.
   - ✅ v0.73: `charge_log.solar_kwh` (UPDATE_V73.sql; `sol`, `solk`; `solIn` ≤ kWh). `homeCharging().sol` {kwh, sol, n, estKwh, estN} für Wallbox (zu Hause + Gast); `tariffBase().homeGrid` = gemessen (kWh − Solar) + geschätzt (kWh × (1 − shPV)), `homeSol`; `evSolarShare()` für den Auto-Vergleich. Trend: `renderTrend(g)` schreibt in `trw-*` (p-hp) bzw. `tra-*` (p-meter); `tr-panel`/`tr-g` auf p-cost entfernt, Abschlagstabelle mit Link „Herleitung“. Prüfung: `v73-check`.
   - ✅ v0.74: Reichweite mit Ladeziel: `socTarget(e)` (50–100, Standard 100) und `socReserve(e)` (0–40, Standard 10, < Ziel) in views.js; Felder `ec-tgt`/`ec-res` in `ec-cfg`, gespeichert in `cars.ev.socTarget`/`socReserve`. Kennzahl `Reichweite Z → R %` = kmPct × (Z − R). Prüfung: `v74-check`.
   - ✅ v0.75: `evDay()` (Anker `wb` je Tag, sonst Ladebuch zu Hause + Gast). `deviceStats` liefert `evKwh`, `evEur`, `evN`, `devShare`, `evShare`; `restKwh`/`coverShare` mit E-Auto. `deviceSeries().ev`. views: `evColor()`, `mt-month` gestapelt (stack je Zählpunkt), `mt-yoy` beim Allgemeinstrom je Jahr gestapelt; `ebTotals` summiert je `dataset.stack`. Prüfung: `v75-check`.
   - ✅ v0.76: `PRE_SM` (use, evq, sav, battVal, pvShare, asTotal, house), `preSmInfo()`/`preSmText()` in views.js; `kpiC` hängt den Hinweis an, `compareTable` markiert mit *. Prüfung: `v76-check`.

## Mapping seed_state.json → Tabellen
- `anker` {start, n, c:{ev, imp, n2h, s2h, s2b, bch, bdis, b2h, use, gen, feed, pv1..pv4}} → `anker_daily`
  (Tag i = start + i; ev→eigenverbrauch, imp→netzimport, n2h→netz_zu_haus, s2h→solar_zu_haus, s2b→solar_zu_speicher,
  bch→speicher_ladung, bdis→speicher_entladung, b2h→speicher_zu_haus, use→genutzt, gen→erzeugung, feed→einspeisung).
  Rohwerte unverändert speichern (Nullen vor dem Smart Meter bleiben 0).
- `meters` (id, name, group, order) → `meters` (id, name, grp, sort); `readings` (m, d, v, src) → `meter_readings`
- `events` (d, group, type, text) → `events` (day, grp, type, note)
- `tariffs` (group, name, from, to, ap, gp, boni, boniNote, est) → `tariffs`; leeres `to` → NULL; alte IDs entfallen
- `abschlaege` → `installments`; `invest` (name, date, cost) → `investments`
- `fuel` (d, km, l, e, s, full) → `fuel_log`; `charges` (d, km, k, e, o) → `charge_log`;
  `carlog` (d, car, cat, km, e, note) → `car_log`
- `battery`, `pv`, `amort`, `cars` → `settings.data` (+ `schema_version`)
- `view`, `ui` → **nicht** in Supabase, je Gerät im localStorage
- `abschlag`, `version` → entfallen (Altbestand, durch `abschlaege` ersetzt)

## Datenquellen und Besonderheiten
- **Anker-CSV „Energiedetails“**: erste Zeile Titel, zweite Zeile Kopf, Datum `dd/mm/yyyy`, Spaltennamen mit
  geschütztem Bindestrich (U+2011). Tageswerte in kWh. PV1–PV4 = vier Stränge. Spalte „Verbrauch über Smart
  Plug“ → `smart_plug`.
- **Smart-Meter-Start**: Datum aus `events` (grp `pv`, type `daten`). Netzimport und Einspeisung sind davor
  immer 0 (nicht gemessen, nicht „kein Bezug“). Autarkie, Einspeisung und „Speicher voll“ nur auswerten, wenn
  mindestens die Hälfte des Zeitraums danach liegt.
- Vor dem Smart Meter lief die Solarbank mit fester Ausgangsleistung; ungemessene Einspeisung steckt in „genutzt“.
  Eigenverbrauch davor ist dadurch leicht geschönt.
- **Allgemeinstrom**: Zählertausch mit Folgezähler (Endstand alt = Startstand neu am selben Tag). Zähler misst
  nur Netzbezug; ein Einspeisezähler (Gruppe `feed`) existiert.
- **Wärmepumpe**: eigener Zähler, eigener WP-Tarif, nicht am PV-Kreis.
- Anlagen- und Fahrzeugparameter stehen in `settings.data` (Werte siehe `data/REFERENZ.md`).

## Rechenregeln (fachlich verbindlich)
- **Zählerverbrauch**: Wärmepumpe zwischen zwei Ablesungen gleichmäßig je Tag. Allgemeinstrom: Delta zwischen zwei
  Ablesungen nach dem täglichen Anker-Netzbezug verteilt (Tage ab Smart Meter), Rest gleichmäßig auf Tage davor.
  Zählertausch: Folgezähler mit Offset verketten (Endstand alt = Startstand neu am selben Tag).
- **Stromkosten**: Tagesverbrauch × Arbeitspreis des an dem Tag gültigen Tarifs + Grundpreis/365 je Tag mit Zählerdaten.
  Tage ohne Tarif als „ohne Tarif“ ausweisen. Boni tagesanteilig über das erste Vertragsjahr.
  Boni-Posten mit Mengenbedingung (`minKwh`, `amountBelow`): maßgeblich ist die Menge im ersten Vertragsjahr, im
  laufenden Jahr die Prognose des Abschlag-Checks (v0.7; ohne Posten gilt die Summe wie in der Referenz).
  Erstattungen zu viel gezahlter Abschläge sind KEINE Kostensenkung (sonst Doppelzählung).
- **Grundpreis**: enthalten in allen Stromkosten; NICHT in vermiedenen Netzkosten, Wert des Speichers, Amortisation,
  Ladekosten zu Hause (Grenzkosten = Arbeitspreis).
- **Vermiedene Netzkosten (PV-Ersparnis)**: Σ Tag „genutzt“ × Arbeitspreis Allgemeinstrom des Tages
  + Einspeisung × Vergütung (nur ab `amort.feedinFrom`).
- **Wert des Speichers**: Σ Tag „Speicher zu Haushalt“ × Arbeitspreis. Bruttowert, Anschaffung nicht abgezogen.
- **Speicherwirkungsgrad**: Entladung ÷ Ladung im Zeitraum; nur Monats- oder längere Ansicht.
- **Verlust im Speicher**: Ladung − Entladung (Umwandlung inkl. Wechselrichter, Eigenverbrauch, Messdifferenz).
- **Speicher voll**: Tag mit Einspeisung ≥ Schwelle (`battery.fullThresh`), nur ab Smart Meter. Tagesladung ist
  kein Füllstand.
- **Eigenverbrauchsquote**: genutzt ÷ Erzeugung. Die Anker-App rechnet (Erzeugung − Einspeisung) ÷ Erzeugung und
  zählt damit Speicherverluste als genutzt → im Dashboard nur als Vergleich zeigen.
- **Autarkie (Anker-Messkreis)**: genutzt ÷ (genutzt + Netzimport), nur Zeitraum ab Smart Meter. Die App rechnet über
  alle Tage und wird durch die Nullen vor dem Smart Meter zu hoch (App-Wert muss trotzdem reproduzierbar sein).
- **Amortisation**: monatlich ab erster Investition; Investitionslinie stufig zu den Kaufdaten (Verkäufe negativ);
  gemessene Ersparnis bis zum letzten Datenmonat (angefangener Monat hochgerechnet), danach Prognose aus den letzten
  12 Monaten je Kalendermonat mit Strompreissteigerung und Leistungsverlust. Kein Kalkulationszins.
  Break-even überall (Überblick, Kosten & Ersparnisse, Amortisation) aus dieser Rechnung (v0.7).
  Boni und Tarifwechsel gehören NICHT in die Amortisation (hätte es auch ohne PV gegeben) – nur in die
  getrennte „Gesamtbilanz Energie“ (Tarifwechsel = Preise des Vorvertrags derselben Gruppe fortgeschrieben).
- **Abschlag-Check** je laufendem Vertrag: gezahlt (12 Abschläge/Jahr, erster 1 Monat nach Lieferbeginn, Beträge aus
  `installments` nach Gültigkeit) vs. verbraucht bis heute; Rest des Abrechnungsjahres aus denselben Kalendertagen
  des Vorjahres; beim Allgemeinstrom E-Auto-Laden ab Übergabedatum (`cars.ev.start`) addieren; Ergebnis ohne und
  mit Boni; „passender Abschlag ab jetzt“ = (Jahreskosten − gezahlt) ÷ verbleibende Abschläge.
  Abweichungen von der Referenz (v0.7, mit Philip abgestimmt): offene Abschläge mit dem Betrag, der an ihrem
  Fälligkeitstag gilt (Referenz: Betrag vom Rechenstand, künftige Änderungen wurden ignoriert); „aktueller Abschlag“
  zum Kalendertag; sind im Abrechnungsjahr Abschläge im Zahlungsbuch erfasst, zählen diese statt der Annahme.
- **Auto-Vergleich**: Laufzeit je Fahrzeug, Leasing + Energie + Versicherung + Steuer + Sonstiges (optional aus
  Fahrzeugbuch der letzten 12 Monate) − THG-Prämie + Überführung. Spritpreis wählbar: manuell, Ø alle, Ø letzte N
  Tankvorgänge, jeweils nach Litern gewichtet. Verbrauch optional aus Volltank-Intervallen.
- **Kilometer**: aus allen Kilometerständen (Tanken, Laden, Fahrzeugbuch), zwischen zwei Ständen gleichmäßig je Tag.
- **Zeiträume**: Gesamter Zeitraum (Standard), rollierende 12 Monate, Jahr, Quartal, Monat, frei; Vergleich mit
  Vorperiode, Vorjahr oder frei. Bis 62 Tage Tageswerte, sonst Monatswerte. Nicht gemessene Werte als „–“, nie als 0.
