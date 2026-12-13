// v0.71: Ladedauer im Ladebuch – Ø Leistung, Temperatur und Ablese-Unsicherheit je Ladeverlust, Gruppen über/bis 7 kW.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createCalc, stateFromDb, toDb } from '../js/calc.js';

const near = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) < eps, `${a} ≠ ${b}`);
const calc = (charges, weather = []) => createCalc(stateFromDb({
  anker_daily: [{ day: '2026-01-01', genutzt: 1, erzeugung: 1, netzimport: 0, einspeisung: 0 }],
  charge_log: charges.map(([day, odometer, kwh, soc_from, soc_to, duration_min]) => ({ id: 'c' + day, day, odometer, kwh, amount: 0, location: 'zu Hause', soc_from, soc_to, duration_min })),
  weather_daily: weather.map(([day, t]) => ({ day, temp_mean: t, rad_kwh: 0 })),
  settings: { data: { cars: { ice: {}, ev: { kwh100: 18, loss: 10, capNet: 77 } } } } }));

test('Ladeverlust mit Ø Leistung, Temperatur und Unsicherheit', () => {
  const M = calc([['2026-12-13', 529, 45.908, 32, 85, 260]], [['2026-12-13', 2.5]]).evConsumption();
  const x = M.losses[0];
  near(x.loss, 1 - 0.53 * 77 / 45.908); near(x.kw, 45.908 / (260 / 60)); assert.equal(x.t, 2.5); near(x.unc, 0.77 / 45.908);
  assert.deepEqual([x.sf, x.st, x.du], [32, 85, 260]);
});
test('Gruppen über und bis 7 kW (kWh-gewichtet); ohne Dauer keine Leistung', () => {
  const M = calc([['2027-04-01', 100, 40, 30, 80, 400], ['2027-04-05', 200, 20, 50, 70, 480], ['2027-04-09', 300, 30, 40, 75, null]]).evConsumption();
  assert.equal(M.lossHi, null); assert.equal(M.lossLo.n, 2);
  near(M.lossLo.v, ((1 - 0.5 * 77 / 40) * 40 + (1 - 0.2 * 77 / 20) * 20) / 60);
  assert.equal(M.losses[2].kw, null);
});
test('toDb: Ladedauer nur, wenn gesetzt oder Spalte bekannt', () => {
  assert.ok(!('duration_min' in toDb.charge({ id: 'a', d: '2027-01-01', k: 10 })));
  assert.equal(toDb.charge({ id: 'a', d: '2027-01-01', k: 10, du: 196 }).duration_min, 196);
  assert.equal(toDb.charge({ id: 'a', d: '2027-01-01', k: 10, duk: true }).duration_min, null);
});
