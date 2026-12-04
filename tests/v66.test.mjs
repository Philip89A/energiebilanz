// v0.66: Auto-Wechsel Leon → Tavascan in der Amortisation (Schalter amort.carSwitch).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createCalc, stateFromDb } from '../js/calc.js';

const anker = []; for (let t = Date.parse('2026-10-01'); t <= Date.parse('2027-01-31'); t += 864e5) { const day = new Date(t).toISOString().slice(0, 10);
  anker.push({ day, eigenverbrauch: 8, genutzt: 2, erzeugung: 2, netzimport: 6, einspeisung: 0, wallbox: day >= '2026-12-04' ? 5 : null }); }
const base = on => ({ anker_daily: anker, tariffs: [{ id: 't', grp: 'as', name: 'x', valid_from: '2025-01-01', ap_ct: 30, gp_eur_year: 100 }],
  investments: [{ id: 'i', day: '2026-10-01', name: 'Anlage', cost: 3000 }, { id: 'w', day: '2026-10-03', name: 'Wallbox', cost: 400, category: 'wallbox' }],
  car_log: [{ id: 'u', day: '2026-11-30', car: 'tavascan', category: 'Überführung', amount: 1200 }, { id: 'v', day: '2026-12-04', car: 'tavascan', category: 'Versicherung', amount: 600 },
    { id: 'k', day: '2026-12-04', car: 'tavascan', category: 'Kilometerstand', odometer: 14, amount: 0 }],
  charge_log: [{ id: 'g', day: '2026-12-10', kwh: 10, amount: 4, location: 'zu Hause', guest: true }, { id: 'p', day: '2026-12-20', kwh: 20, amount: 11, location: 'öffentlich AC' }],
  settings: { data: { amort: { years: 6, priceInc: 0, degr: 0, feedin: 0, carSwitch: on },
    cars: { ice: { km: 10000, l100: 7, price: 1.8, rate: 370, months: 36, ins: 0, tax: 0, other: 0 }, ev: { start: '2026-12-04', months: 36, rate: 410, km: 10000, kwh100: 18, loss: 10, shHome: 85, shPV: 15, ins: 600, tax: 0, pricePublic: 0.49, thg: 0 } } } } });

test('aus: keine Auto-Differenz; an: 36 Monate ab Übergabe, Wallbox-Ersparnis entfällt bis auf Fremdladungen', () => {
  const off = createCalc(stateFromDb(base(false))).amortTimeline(), on = createCalc(stateFromDb(base(true))).amortTimeline();
  assert.equal(off.car, null);
  assert.ok(on.car); assert.equal(on.car.startK, '2026-12'); assert.equal(on.car.endK, '2029-12'); assert.equal(on.car.months, 36);
  assert.equal(on.car.measured, 1, 'Dezember gemessen, Januar ist der letzte (hochgerechnete) Monat');
  // Gegenrechnung Leon: 370 + 10000/100*7*1,8/12 = 475
  assert.ok(Math.abs(on.car.iceM - 475) < 1e-9);
  // Modell Tavascan: 410 + (1683 kWh × 0,30 + 297 kWh × 0,49)/12 + 600/12
  const kwhY = 10000 / 100 * 18 * 1.1, home = kwhY * 0.85, pub = kwhY - home;
  assert.ok(Math.abs(on.car.evModelM - (410 + (home * 0.3 + pub * 0.49) / 12 + 50)) < 1e-9);
  const m = (tl, k) => { const x = tl.labels.indexOf(k); return tl.cumS[x] - tl.cumS[x - 1]; };
  // Dezember gemessen: Wallbox 28 Tage × 5 kWh = 140 kWh − 10 kWh Fremdladung = 130 kWh × 0,30; öffentlich 11 €; Versicherung 50; Überführung 1200 (vor Übergabe gebucht)
  const evDec = 410 + 130 * 0.3 + 11 + 50 + 1200, decDelta = m(on, '2026-12') - m(off, '2026-12');
  const wbSavingDec = (475 - evDec) - decDelta;                       // was ohne Schalter zusätzlich als Wallbox-Ersparnis zählt
  assert.ok(wbSavingDec > 0, 'ohne Schalter steckt die Wallbox-Ersparnis drin, mit Schalter nicht');
  // Projektion innerhalb der Laufzeit: Differenz = Leon − Tavascan-Modell − Wallbox-Projektion
  const inWin = m(on, '2027-06') - m(off, '2027-06');
  assert.ok(inWin < 475 - on.car.evModelM + 1e-9);
  // nach 36 Monaten: kein Unterschied mehr zwischen an und aus
  assert.ok(Math.abs(m(on, '2030-01') - m(off, '2030-01')) < 1e-9, 'nach der Laufzeit wieder Normalmodell');
  assert.ok(decDelta < 0, 'Überführung macht den ersten Monat teuer');
});

test('Versicherung aus dem Fahrzeugbuch zählt nicht doppelt (nur Jahreswert ÷ 12), Kilometerstand ohne Betrag', () => {
  const on = createCalc(stateFromDb(base(true))).amortTimeline();
  const sum = on.car.sum, perMonth = 475 - on.car.evModelM;
  // Summe = 35 Modellmonate + Dezember gemessen − Überführung; die 600 € Versicherung aus dem Fahrzeugbuch tauchen nicht zusätzlich auf
  const decEv = 410 + 130 * 0.3 + 11 + 50;
  assert.ok(Math.abs(sum - (35 * perMonth + (475 - decEv) - 1200)) < 1e-6);
});

test('Überführung: Feld vor Fahrzeugbuch; Leon als Nachfolger-Gegenrechnung im Auto-Vergleich und im Auto-Wechsel', () => {
  const db = base(true); db.car_log.push({ id: 'lu', day: '2023-10-19', car: 'leon', category: 'Überführung', amount: 999.02 });
  const C = createCalc(stateFromDb(db));
  assert.equal(C.transferOf('leon'), 999.02); assert.equal(C.transferOf('tavascan'), 1200);
  const r = C.carCalc('2027-01-31');
  assert.equal(r.blocks.ice['Überführung'], 999.02); assert.equal(r.blocks.ev['Überführung'], 1200);
  assert.equal(r.iceCum[0], 999.02); assert.equal(r.evCum[0], 1200);
  const on = C.amortTimeline(), off = createCalc(stateFromDb(base(true))).amortTimeline();
  assert.ok(Math.abs(on.car.sum - off.car.sum - 999.02) < 1e-6);
  db.settings.data.cars.ice.transfer = 800; assert.equal(createCalc(stateFromDb(db)).transferOf('leon'), 800);
});
