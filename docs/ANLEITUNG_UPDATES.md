# Updates einspielen (v0.9 und v0.10)

Reihenfolge einhalten: erst Datenbank, dann App. Sonst schlägt das Speichern einer Investitions-Kategorie fehl
(v0.9) bzw. die App läuft ohne Wetter (v0.10, nur Hinweis, kein Fehler).

## 1. Datenbank (Supabase)
1. Supabase öffnen → Projekt → links **SQL Editor** → **New query**.
2. Inhalt von `docs/UPDATE_V09.sql` einfügen → **Run**. Kontrolle: Ergebnis zeigt `category | text`.
3. Neue Abfrage, Inhalt von `docs/UPDATE_V10.sql` einfügen → **Run**. Kontrolle: `weather_daily | true`.

Beide Skripte kann man gefahrlos mehrfach ausführen.

## 2. App (GitHub)
1. Pull Request öffnen → **Merge pull request** → **Confirm merge**.
2. 2–10 Minuten warten (GitHub Pages), dann die App neu laden. Am iPhone: App schließen und neu öffnen;
   in der Seitenleiste muss die neue Versionsnummer stehen.

## 3. Wetter einrichten (einmalig)
1. In der App **Daten → Wetter**: Ort eingeben → **Ort suchen** → Treffer wählen.
2. Die App lädt die Wetterdaten automatisch (einige Sekunden). Danach erscheinen die Auswertungen unter
   „Zähler & Wärmepumpe“ und „PV-Anlage“.
3. Klappt der Abruf nicht: Screenshot der Meldung unter „Wetter“ an Claude.

# Update v0.11 (Wärmepumpe laut Gerät)
1. Supabase SQL Editor → New query → Inhalt von `docs/UPDATE_V11.sql` einfügen → **Run**.
   Die Warnung „destructive operations“ bestätigen: Sie betrifft nur Regel und Trigger der neuen Tabelle.
   Kontrolle: `hp_energy | true`.
2. Pull Request mergen, App neu laden (Version v0.11.0 in der Seitenleiste).
3. Daten → „Wärmepumpe: App-Export importieren“ → CSV aus der Wärmepumpen-App wählen → Zeilen speichern.
   Regelmäßig (z. B. monatlich) wiederholen: Die App exportiert Stunden nur für wenige Tage und Tage nur für
   wenige Monate.

# Update v0.14 (Gastzugang, nur lesen)
1. Gast-Account anlegen: Supabase → Authentication → Users → Add user → Create new user (E-Mail, Passwort,
   „Auto Confirm User“).
2. SQL Editor → New query → Inhalt von `docs/UPDATE_V14.sql` einfügen. Unten im Abschnitt 4 die Zeile für den Gast
   einkommentieren und beide E-Mail-Adressen eintragen → **Run**. Die Warnung „destructive operations“ bestätigen
   (betrifft nur die Zugriffsregeln, keine Daten). Kontrolle: je Tabelle `eb_delete, eb_insert, eb_read, eb_update`.
3. Pull Request mergen, App neu laden (v0.14.0). Der Gast meldet sich mit seinen Zugangsdaten an und sieht oben
   „Gastzugang – nur lesen“.
4. Gast entfernen: `delete from shares where viewer_id = (select id from auth.users where email = 'GAST@…');`
   und den Account unter Authentication → Users löschen.

# Update v0.18 (Erstattungen/Gutschriften)
1. SQL Editor → New query → Inhalt von `docs/UPDATE_V18.sql` → **Run** (Warnung bestätigen, betrifft nur die
   Prüfregel). Kontrolle: Ausgabe enthält `'refund'`.
2. Pull Request mergen, App neu laden (v0.18.0).
3. Erstattungen unter **Amortisation → Investition** mit Kategorie „Erstattung/Gutschrift“, positivem Betrag und Datum
   des Geldeingangs eintragen; für §14a und THG das Kürzel „14a“ bzw. „THG“ in den Namen schreiben.

# Update v0.25 (Wasser)
1. **Zuerst** SQL Editor → New query → Inhalt von `docs/UPDATE_V25.sql` → **Run** (Warnung bestätigen, betrifft nur die
   Prüfregel). Kontrolle: Ausgabe enthält `'water'`.
2. Pull Request mergen, App neu laden (v0.25.0).
3. **Zähler & Verbrauch → Wasser** (bis v0.31 „Zähler & Wärmepumpe“): „Wasserzähler anlegen“, Personen und Preise (Wasser und Abwasser je m³, optional
   Grundgebühr pro Jahr) eintragen. Danach Stände in m³ wie beim Strom unter „Erfassen → Zählerstand“ eingeben.
   Ohne Schritt 1 schlägt das Anlegen fehl.

# Update v0.27 (PV-Prognose)
1. SQL Editor → New query → Inhalt von `docs/UPDATE_V27.sql` → **Run** (Warnung bestätigen, betrifft nur Regeln und
   Trigger der neuen Tabelle). Kontrolle: `pv_forecast | true | 4`.
2. Pull Request mergen, App neu laden (v0.27.0).
3. **PV → Prognose:** erscheint, sobald unter „Daten → Wetter“ ein Standort gewählt ist. Ohne Schritt 1 funktioniert
   die Anzeige, nur die Trefferquote fehlt (Prognosen werden dann nicht gespeichert).

# Update v0.31 (zwei Anker-Exporte, Netzladung)
1. **Zuerst** SQL Editor → New query → Inhalt von `docs/UPDATE_V31.sql` → **Run**. Kontrolle: Ausgabe `netz_zu_speicher`.
   Ohne diesen Schritt schlägt jeder Anker-Import fehl (auch alte Exporte), mit dem Hinweis auf diese Datei.
2. Pull Request mergen, App neu laden (v0.31.0).
3. **Daten → Anker-Export importieren:** bei zwei Systemen beide CSV-Dateien zusammen auswählen (in der Dateiauswahl
   mehrere markieren). Gleiche Tage werden addiert; die Vorschau nennt sie. Wird später nur eine der beiden Dateien
   erneut geladen, warnt die Vorschau vor kleineren Werten und fragt vor dem Übernehmen nach.

# Update v0.32 (Geräte, Seite Wärmepumpe)
1. SQL Editor → New query → Inhalt von `docs/UPDATE_V32.sql` → **Run** (Warnung bestätigen, betrifft nur Regeln und
   Trigger der neuen Tabelle). Kontrolle: `device_daily | true | 4`.
2. Pull Request mergen, App neu laden (v0.32.0).
3. **Daten → Geräte: Messsteckdosen importieren:** Tapo-CSV und Meross-Excel auswählen, jeder Datei ein Gerät zuordnen
   (Tapo erkennt den Namen aus dem Dateinamen), „Übernehmen“. Unter **Zähler & Verbrauch → Geräte → Geräteliste** bei Bedarf
   „gemessen ab“ setzen (ältere Tage zählen dann nicht). Waschmaschine: Gerät hinzufügen und Monatswerte von Hand eintragen.
   Ohne Schritt 1 schlägt das Speichern fehl.

# Update v0.33 (Raumklima)
1. SQL Editor → New query → Inhalt von `docs/UPDATE_V33.sql` → **Run** (Warnung bestätigen, betrifft nur Regeln und
   Trigger der neuen Tabelle). Kontrolle: `room_climate | true | 4`.
2. Pull Request mergen, App neu laden (v0.33.0).
3. **Daten → Raumklima: Govee-Export importieren:** alle CSV-Dateien auswählen, Räume prüfen (Umlaute im Dateinamen ggf. von
   Hand korrigieren), „Übernehmen“. Auswertung unter **Wärmepumpe → Raumklima**. Die Govee-App etwa alle zwei Wochen öffnen,
   damit die Thermometer ihre Werte abgeben, und monatlich exportieren.

# Update v0.36 (Waschprogramme)
1. SQL Editor (https://supabase.com/dashboard/project/iweelkcxmqdycmotchxh/sql/new) → New query → Inhalt von
   `docs/UPDATE_V36.sql` (https://raw.githubusercontent.com/Philip89A/energiebilanz/main/docs/UPDATE_V36.sql) → **Run**
   (Warnung bestätigen, betrifft nur Regeln und Trigger der neuen Tabelle). Kontrolle: `device_programs | true | 4`.
2. Pull Request mergen, App neu laden (v0.36.0).
3. **Zähler & Verbrauch → Waschprogramme → Programme eines Monats eintragen:** Gerät „Waschmaschine“ und Monat wählen, je
   Zeile der Monatsanalyse Programm, °C, U/min, Zusatz, Anzahl, kWh und Liter je Gang eintragen, „Monat speichern“.
   Ein bereits gespeicherter Monat wird geladen und beim Speichern ersetzt.

# Update v0.41 (Netz-CO₂ je Stunde)
1. SQL Editor (https://supabase.com/dashboard/project/iweelkcxmqdycmotchxh/sql/new) → New query → Inhalt von
   `docs/UPDATE_V41.sql` (https://raw.githubusercontent.com/Philip89A/energiebilanz/main/docs/UPDATE_V41.sql) → **Run**
   (Warnung bestätigen, betrifft nur Regeln und Trigger der neuen Tabelle). Kontrolle: `grid_co2 | true | 4`.
2. Pull Request mergen, App neu laden (v0.41.0).
3. **CO₂** öffnen: Die Netzwerte werden beim Start automatisch geladen (beim ersten Mal ab Beginn der Anker-Daten, etwa
   20 Abrufe). Klappt der Abruf nicht, steht unter „Faktoren und Quellen“ der Grund; die Seite rechnet dann mit dem Jahresfaktor.

# Update v0.46 (Ablesezeit)
1. SQL Editor (https://supabase.com/dashboard/project/iweelkcxmqdycmotchxh/sql/new) → New query → Inhalt von
   `docs/UPDATE_V46.sql` (https://raw.githubusercontent.com/Philip89A/energiebilanz/main/docs/UPDATE_V46.sql) → **Run**.
   Kontrolle: Zahl der Ablesungen „mit_uhrzeit“ und „ohne“.
2. Pull Request mergen, App neu laden (v0.46.0).
3. **Erfassen → Zählerstand** und Schnellerfassung haben jetzt ein Feld „Uhrzeit“ (vorbelegt mit jetzt).

# Update v0.50 (Ladevorgänge: Sonstiges und Kommentar)
1. SQL Editor (https://supabase.com/dashboard/project/iweelkcxmqdycmotchxh/sql/new) → New query → Inhalt von
   `docs/UPDATE_V50.sql` (https://raw.githubusercontent.com/Philip89A/energiebilanz/main/docs/UPDATE_V50.sql) → **Run**.
   Kontrolle: Regel mit „Sonstiges“ und Spalte `note | text`.
2. Pull Request mergen, App neu laden (v0.50.0).
3. **Tanken & Laden** und **Erfassen → Laden**: Ort „Sonstiges“ und Feld „Kommentar“ (bei „Sonstiges“ Pflicht).

# Update v0.56 (Stundenwerte der Messsteckdosen, Tagesprofil Strom)
1. SQL Editor (https://supabase.com/dashboard/project/iweelkcxmqdycmotchxh/sql/new) → New query → Inhalt von
   `docs/UPDATE_V56.sql` (https://raw.githubusercontent.com/Philip89A/energiebilanz/main/docs/UPDATE_V56.sql) → **Run**
   (Warnung bestätigen, betrifft nur Regeln und Trigger der neuen Tabelle). Kontrolle: `device_hourly | true | 4`.
2. Pull Request mergen, App neu laden (v0.56.0).
3. Tapo-Steckdosen als **Excel** exportieren (nicht CSV) und unter **Daten → Geräte** importieren – die Stundenwerte
   (Blatt „Tag“, letzte ~7 Tage) werden mitgespeichert. Wöchentlich wiederholen, sonst entstehen Lücken.
4. **Zähler & Verbrauch → Tagesprofil Strom**: Tag wählen.

# Update v0.57 (Solarbank 2 als PV5–PV8, zwei Smart Meter)
1. SQL Editor (https://supabase.com/dashboard/project/iweelkcxmqdycmotchxh/sql/new) → New query → Inhalt von
   `docs/UPDATE_V57.sql` (https://raw.githubusercontent.com/Philip89A/energiebilanz/main/docs/UPDATE_V57.sql) → **Run**.
   Kontrolle: `pv5 | pv6 | pv7 | pv8`.
2. Pull Request mergen, App neu laden (v0.57.0).
3. **Daten → Anker-Import**: beide Exporte (Solarbank 4 „Home“ und Solarbank 2 „Zuhause“) zusammen wählen. Die Vorschau
   zeigt, an welchen Tagen der Netzbezug nur einmal gezählt wird.

# Update v0.58 (Vergleich öffentliches Laden, Fremdladung)
1. SQL Editor (https://supabase.com/dashboard/project/iweelkcxmqdycmotchxh/sql/new) → New query → Inhalt von
   `docs/UPDATE_V58.sql` (https://raw.githubusercontent.com/Philip89A/energiebilanz/main/docs/UPDATE_V58.sql) → **Run**.
   Kontrolle: `guest | boolean`.
2. Pull Request mergen, App neu laden (v0.58.0).
3. **Amortisation → Vergleich öffentliches Laden**: „Rechnen mit“ prüfen (Standard: automatisch günstigster), Tarife unter
   „Tarife bearbeiten“ anpassen; „Was wäre, wenn“ zeigt die Verschiebung des Break-even.
4. Fremdladung im Ladebuch oder unter **Erfassen → Laden** mit dem Haken „Fremdladung“ eintragen, Betrag = erhalten.

# Update v0.59 (Export „Home Gesamt“, Wallbox)
1. SQL Editor (https://supabase.com/dashboard/project/iweelkcxmqdycmotchxh/sql/new) → New query → Inhalt von
   `docs/UPDATE_V59.sql` (https://raw.githubusercontent.com/Philip89A/energiebilanz/main/docs/UPDATE_V59.sql) → **Run**.
   Kontrolle: `wallbox | numeric`.
2. Pull Request mergen, App neu laden (v0.59.0).
3. **Daten → Anker-Import**: Export „Home Gesamt“ wählen. Seit dem 21.11.2026 hängen alle Geräte in diesem einen System.

# Update v0.60 (Simulation „Dynamischer Tarif“)
1. SQL Editor (https://supabase.com/dashboard/project/iweelkcxmqdycmotchxh/sql/new) → New query → Inhalt von
   `docs/UPDATE_V60.sql` (https://raw.githubusercontent.com/Philip89A/energiebilanz/main/docs/UPDATE_V60.sql) → **Run**
   (Warnung bestätigen, betrifft nur Regeln und Trigger der neuen Tabelle). Kontrolle: `grid_price | true | 4`.
2. Edge Function „grid-co2“ ist bereits auf Version 2 (Börsenpreise mit `&kind=price`).
3. Pull Request mergen, App neu laden (v0.60.0). Beim Öffnen lädt die App die Börsenpreise der letzten 400 Tage (einmalig
   ~13 Abrufe, danach nur neue Tage).
4. **Geld → Dynamischer Tarif**: Annahmen prüfen (Netzentgelt und Grundpreis aus dem Preisblatt des Netzbetreibers).


# Update v0.64 (Gruppen für Retoure und Verkauf)
1. SQL Editor (https://supabase.com/dashboard/project/iweelkcxmqdycmotchxh/sql/new) → New query → Inhalt von
   `docs/UPDATE_V64.sql` (https://raw.githubusercontent.com/Philip89A/energiebilanz/main/docs/UPDATE_V64.sql) → **Run**.
   Kontrolle: `grp | text`.
2. Pull Request mergen, App neu laden (v0.64.0).
3. **Geld → Amortisation → Investition**: In der neuen Spalte „Gruppe“ Kauf und zugehörigen Verkauf, Erstattung und
   Rücksendekosten mit demselben Namen versehen (z. B. „Smart Plugs“). „Was ist schon abbezahlt?“ zeigt die Gruppe dann als
   erledigt (↩) oder als Restposten.

# Update v0.68 (Verbrauch Tavascan, Akkustand im Ladebuch)
1. SQL Editor (https://supabase.com/dashboard/project/iweelkcxmqdycmotchxh/sql/new) → New query → Inhalt von
   `docs/UPDATE_V68.sql` (https://raw.githubusercontent.com/Philip89A/energiebilanz/main/docs/UPDATE_V68.sql) → **Run**.
   Kontrolle: `soc_from | smallint` und `soc_to | smallint`.
2. Pull Request mergen, App neu laden (v0.68.0).
3. Ab jetzt bei jeder Ladung Kilometerstand und Akkustand vorher/nachher (Cupra-App) eintragen – im Ladebuch, in der
   Schnellerfassung oder nachträglich über ✎. **Tanken & Laden → Verbrauch Cupra Tavascan** zeigt Abschnitte,
   Kalendermonate, Temperaturkurve (ab 10 K Spanne) und Ladeverlust. „Modell aus Messung“ ist erst wählbar, wenn das
   Jahresmittel steht.

# Update v0.70 (Akku % beim Kilometerstand, km je % Akku)
1. SQL Editor (https://supabase.com/dashboard/project/iweelkcxmqdycmotchxh/sql/new) → New query → Inhalt von
   `docs/UPDATE_V70.sql` (https://raw.githubusercontent.com/Philip89A/energiebilanz/main/docs/UPDATE_V70.sql) → **Run**.
   Kontrolle: `soc | smallint`.
2. Pull Request mergen, App neu laden (v0.70.0).
3. Beim Kilometerstand des Tavascan (Schnellerfassung oder Fahrzeugbuch) optional „Akku %“ aus der Cupra-App eintragen.
   **Tanken & Laden → Verbrauch Cupra Tavascan** zeigt dann km je 1 % Akku, Reichweite 100 % und 80 → 10 %.

# Update v0.71 (Ladedauer, Ladeverlust nach Leistung)
1. SQL Editor (https://supabase.com/dashboard/project/iweelkcxmqdycmotchxh/sql/new) → New query → Inhalt von
   `docs/UPDATE_V71.sql` (https://raw.githubusercontent.com/Philip89A/energiebilanz/main/docs/UPDATE_V71.sql) → **Run**.
   Kontrolle: `duration_min | integer`.
2. Pull Request mergen, App neu laden (v0.71.0).
3. Beim Ladevorgang optional „Ladedauer“ eintragen (h:mm oder Minuten, aktive Ladezeit ohne Standzeit danach, z. B. aus der
   Cupra-App „Aktuelle Ladedauer“). **Verbrauch Cupra Tavascan → Abschnitte und Ladeverluste** zeigt je Ladung Ø Leistung,
   Außentemperatur und Unsicherheit sowie die Grafik Ladeverlust gegen Leistung.

# Update v0.73 (Solar je Ladung, Prognose auf den Verbrauchsseiten)
1. SQL Editor (https://supabase.com/dashboard/project/iweelkcxmqdycmotchxh/sql/new) → New query → Inhalt von
   `docs/UPDATE_V73.sql` (https://raw.githubusercontent.com/Philip89A/energiebilanz/main/docs/UPDATE_V73.sql) → **Run**.
   Kontrolle: `solar_kwh | numeric`.
2. Pull Request mergen, App neu laden (v0.73.0).
3. Beim Ladevorgang optional „davon Solar kWh“ eintragen (Anker-App, Sitzungsdetails „Erneuerbare Energie“).
   „Stromkosten → E-Auto zu Hause“ rechnet den Netzanteil dann gemessen. Die Prognose mit Trend steht jetzt unter
   „Wärmepumpe“ bzw. „Zähler & Verbrauch“; unter „Stromkosten“ bleibt das Ergebnis in Euro mit Link zur Herleitung.
