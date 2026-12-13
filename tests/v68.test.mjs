// v0.68: Verbrauch Tavascan aus dem Ladebuch (Akkustand, Abschnitte, Temperaturkurve, Kalendermonate, Modell aus Messung).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createCalc, stateFromDb, toDb } from '../js/calc.js';

const near = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) < eps, `${a} ≠ ${b}`);
const addD = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);
const calc = (charges, ev = {}, weather = []) => createCalc(stateFromDb({
  anker_daily: [{ day: '2026-01-01', genutzt: 1, erzeugung: 1, netzimport: 0, einspeisung: 0 }],
  charge_log: charges.map(([day, odometer, kwh, soc_from, soc_to, extra = {}]) => ({ id: day + odometer, day, odometer, kwh, amount: 0, location: 'zu Hause', soc_from, soc_to, ...extra })),
  weather_daily: weather.map(([day, t]) => ({ day, temp_mean: t, rad_kwh: 0 })),
  settings: { data: { cars: { ice: {}, ev: { kwh100: 18, loss: 10, ...ev } } } } }));

test('Abschnitt mit Akkustand: genau, Ladeverlust je Ladung', () => {
  const M = calc([['2026-12-06', 204, 53.176, 38, 100], ['2026-12-11', 319, 34.508, 59, 100]]).evConsumption();
  assert.equal(M.segs.length, 1); const g = M.segs[0];
  near(g.kwh, 0.41 * 77); near(g.c100, 0.41 * 77 / 115 * 100); assert.equal(g.est, false);
  assert.equal(M.lossN, 2); near(M.losses[1].loss, 1 - 0.41 * 77 / 34.508);
});
test('ohne Akkustand: kWh ÷ (1 + Verlust), geschätzt; Ladung ohne km fließt in den Abschnitt', () => {
  const M = calc([['2027-01-01', 1000, 30, null, null], ['2027-01-05', 1050, 11, null, null], ['2027-01-10', 1200, 22, null, null]]).evConsumption();
  assert.equal(M.segs.length, 2); assert.ok(M.segs.every(g => g.est)); near(M.segs[1].kwh, 22 / 1.1);
  const N = calc([['2027-01-01', 1000, 30, null, null], ['2027-01-05', null, 11, null, null], ['2027-01-10', 1200, 22, null, null]]).evConsumption();
  assert.equal(N.segs.length, 1); near(N.segs[0].kwh, 33 / 1.1); near(N.segs[0].km, 200);
});
test('unterschiedlicher Endstand wird über den Akkustand ausgeglichen', () => {
  // Ende 1. Ladung 80 %, 2. Ladung 40 → 100 %: verbraucht = 40 % + 60 % − 20 % = (80 − 40) %
  const M = calc([['2027-02-01', 500, 20, 50, 80], ['2027-02-04', 700, 50, 40, 100]], { capNet: 80 }).evConsumption();
  near(M.segs[0].kwh, 0.4 * 80); near(M.segs[0].c100, 16); assert.equal(M.segs[0].est, false);
});
test('kurzer Abschnitt wird über die Ladung hinweg zusammengefasst (v0.70), Winter', () => {
  const M = calc([['2027-01-01', 1000, 30, 50, 100], ['2027-01-03', 1010, 30, 60, 100], ['2027-01-10', 1210, 30, 50, 100]]).evConsumption();
  assert.equal(M.segs.length, 1); near(M.segs[0].pct, 90); near(M.segs[0].km, 210); assert.equal(M.segs[0].out, false);
  near(M.winter.c100, 0.9 * 77 / 210 * 100, 1e-9); assert.equal(M.summer, null);
});
test('Temperaturkurve erst ab 10 K Spanne; Jahresmittel aus Kurve und Monaten; Modell aus Messung', () => {
  // synthetisch: c = 16 + 0,5 · max(0, 15 − T); Abschnitte à 10 Tage, 100 km
  const temps = [0, 4, 8, 12, 18], charges = [], weather = []; let d = '2027-01-01', km = 1000;
  charges.push([d, km, 20, 50, 100]);
  for (const t of temps) { for (let j = 0; j < 10; j++) weather.push([addD(d, j), t]); d = addD(d, 10); km += 100; const c = 16 + 0.5 * Math.max(0, 15 - t); charges.push([d, km, 20, 100 - c / 77 * 100, 100]); }
  // Wetter für alle Monate (Normaltemperaturen)
  for (let m = 0; m < 12; m++) weather.push([`2026-${String(m + 1).padStart(2, '0')}-15`, 5 + m]);
  const C = calc(charges, {}, weather), M = C.evConsumption();
  assert.ok(M.fit, M.fitWhy); near(M.fit.a, 16, 1e-6); near(M.fit.b, 0.5, 1e-6);
  assert.ok(M.year100 > 16 && M.year100 < 22);
  const narrow = calc(charges.slice(0, 3), {}, weather).evConsumption(); assert.equal(narrow.fit, null); assert.match(narrow.fitWhy, /erst 2|Spanne/);
  near(C.evWall100(), 18 * 1.1);
  const U = calc(charges, { useMeasured: true }, weather), m = U.evConsumption().model;
  assert.ok(m && m.loss != null); near(U.evWall100(), m.kwh100 * (1 + m.loss / 100));
});
test('Modell aus Messung ohne Jahreswert bleibt bei der Einstellung', () => {
  const C = calc([['2026-12-06', 204, 53.176, 38, 100], ['2026-12-11', 319, 34.508, 59, 100]], { useMeasured: true });
  assert.equal(C.evConsumption().model, null); near(C.evWall100(), 19.8);
});
test('toDb: Akkustand nur, wenn gesetzt oder Spalte bekannt', () => {
  assert.ok(!('soc_from' in toDb.charge({ id: 'a', d: '2027-01-01', k: 10 })));
  assert.deepEqual([toDb.charge({ id: 'a', d: '2027-01-01', k: 10, sf: 20, st: 80 }).soc_from, toDb.charge({ id: 'a', d: '2027-01-01', k: 10, sk: true }).soc_to], [20, null]);
});
