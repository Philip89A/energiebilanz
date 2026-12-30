# Energiebilanz

Private PWA für Balkon-PV mit Speicher, Stromkosten, Amortisation und Autokosten.
Hosting auf GitHub Pages, Daten in Supabase (Login per E-Mail + Passwort, Row Level Security).

- `supabase/schema.sql` – Tabellen, RLS, Rechte (im Supabase SQL Editor ausführen)
- `config.js` – Supabase-URL und Publishable-Key (öffentlich, Schutz über RLS)
- `docs/ANLEITUNG_PHASE1.md` – Einrichtung GitHub + Supabase
- `docs/ANLEITUNG_PHASE2.md` – GitHub Pages einschalten, Startdaten und Anker-CSV importieren
- `js/views.js` – Seiten (aus der Referenz übernommen), `js/calc.js` – Rechenlogik (reine Funktionen), `js/import.js` – Import-Logik (reine Funktionen), `js/db.js` – Supabase-Zugriff, `js/app.js` – Oberfläche
- `sw.js`, `manifest.webmanifest`, `icons/` – installierbare App mit Offline-Betrieb; `js/queue.js` – Offline-Warteschlange
- `docs/ANLEITUNG_IPHONE.md` – App auf dem iPhone installieren
- `docs/UPDATE_V07.sql` – einmaliges Datenbank-Update für v0.7 (Boni-Posten)
- `CHANGELOG.md` – Versionen

Tests: `node --test tests/*.test.mjs` (Vergleichswerte neu erzeugen: `npx -y -p playwright node scripts/golden.mjs`; Seitenvergleich Referenz ↔ App: `scripts/compare.mjs`; Bearbeiten: `scripts/edit-check.mjs`; Offline: `scripts/offline-check.mjs`; v0.7: `scripts/v07-check.mjs`; v0.8: `scripts/v08-check.mjs`; v0.9: `scripts/v09-check.mjs`; v0.10: `scripts/v10-check.mjs`; v0.11: `scripts/v11-check.mjs`; v0.13: `scripts/v13-check.mjs`; v0.14: `scripts/v14-check.mjs`; v0.16: `scripts/v16-check.mjs`; v0.18: `scripts/v18-check.mjs`; v0.19: `scripts/v19-check.mjs`; v0.20: `scripts/v20-check.mjs`; v0.21: `scripts/v21-check.mjs`; v0.22: `scripts/v22-check.mjs`; v0.23: `scripts/v23-check.mjs`; v0.25: `scripts/v25-check.mjs`; v0.26: `scripts/v26-check.mjs`; v0.27: `scripts/v27-check.mjs`; v0.29: `scripts/v29-check.mjs`; v0.30: `scripts/v30-check.mjs`; v0.31: `scripts/v31-check.mjs`; v0.32: `scripts/v32-check.mjs`; v0.33: `scripts/v33-check.mjs`; v0.34: `scripts/v34-check.mjs`; v0.35: `scripts/v35-check.mjs`; v0.36: `scripts/v36-check.mjs`; v0.37: `scripts/v37-check.mjs`; v0.38: `scripts/v38-check.mjs`; v0.39: `scripts/v39-check.mjs`; v0.40: `scripts/v40-check.mjs`; v0.41: `scripts/v41-check.mjs`; v0.42: `scripts/v42-check.mjs`; v0.44: `scripts/v44-check.mjs`; v0.45: `scripts/v45-check.mjs`; v0.46: `scripts/v46-check.mjs`; v0.47: `scripts/v47-check.mjs`; v0.48: `scripts/v48-check.mjs`; v0.49: `scripts/v49-check.mjs`; v0.50: `scripts/v50-check.mjs`; v0.51: `scripts/v51-check.mjs`; v0.52: `scripts/v52-check.mjs`; v0.53: `scripts/v53-check.mjs`; v0.54: `scripts/v54-check.mjs`; v0.55: `scripts/v55-check.mjs`; v0.56: `scripts/v56-check.mjs`; v0.57: `scripts/v57-check.mjs`; v0.58: `scripts/v58-check.mjs`; v0.59: `scripts/v59-check.mjs`; v0.60: `scripts/v60-check.mjs`; v0.61: `scripts/v61-check.mjs`; v0.62: `scripts/v62-check.mjs`; v0.63: `scripts/v63-check.mjs`; v0.64: `scripts/v64-check.mjs`; v0.65: `scripts/v65-check.mjs`; v0.66: `scripts/v66-check.mjs`; v0.67: `scripts/v67-check.mjs`; v0.68: `scripts/v68-check.mjs`; v0.69: `scripts/v69-check.mjs`; v0.70: `scripts/v70-check.mjs`; v0.71: `scripts/v71-check.mjs`; v0.72: `scripts/v72-check.mjs`; v0.73: `scripts/v73-check.mjs`; v0.74: `scripts/v74-check.mjs`; v0.75: `scripts/v75-check.mjs`; v0.76: `scripts/v76-check.mjs`; Version setzen: `node scripts/set-version.mjs X.Y.Z`). Lokal starten: `python3 -m http.server 8000`, dann http://localhost:8000

Nicht im Repo (siehe `.gitignore`): `data/` (Seed, Anker-Exporte) und `reference/` (Referenz-HTML mit
eingebetteten Messdaten). Beides liegt nur lokal.
