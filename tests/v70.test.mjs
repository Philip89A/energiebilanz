// v0.70: Akku % beim Kilometerstand – genaue Abschnitte aus allen Akku-Messpunkten, km je % Akku, Reichweite.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createCalc, stateFromDb, toDb } from '../js/calc.js';

const near = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) < eps, `${a} ≠ ${b}`);
const calc = (charges, readings = [], ev = {}) => createCalc(stateFromDb({
  anker_daily: [{ day: '2026-01-01', genutzt: 1, erzeugung: 1, netzimport: 0, einspeisung: 0 }],
  charge_log: charges.map(([day, odometer, kwh, soc_from, soc_to]) => ({ id: 'c' + day + odometer, day, odometer, kwh, amount: 0, location: 'zu Hause', soc_from, soc_to })),
  car_log: readings.map(([day, odometer, soc, car = 'tavascan']) => ({ id: 'r' + day + odometer, day, car, category: 'Kilometerstand', odometer, amount: 0, soc })),
  settings: { data: { cars: { ice: {}, ev: { kwh100: 18, loss: 10, ...ev } } } } }));

test('Kilometerstand mit Akku % teilt den Abschnitt zwischen zwei Ladungen', () => {
  const M = calc([['2026-12-06', 204, 53.176, 38, 100], ['2026-12-11', 319, 34.508, 59, 100]], [['2026-12-08', 260, 80]]).evConsumption();
  assert.equal(M.segs.length, 2); const [a, b] = M.segs;
  assert.deepEqual([a.from, a.to, a.km, a.pct, a.src], ['2026-12-06', '2026-12-08', 56, 20, 'Ladung → Kilometerstand']);
  assert.deepEqual([b.km, b.pct, b.src], [59, 21, 'Kilometerstand → Ladung']); near(b.kmPct, 59 / 21);
  near(M.kmPct.all.v, 115 / 41); near(M.kmPct.last30.v, 115 / 41);
});
test('unter 10 % oder 20 km: mit dem nächsten Messpunkt zusammengefasst', () => {
  const M = calc([['2027-01-01', 1000, 30, 50, 100]], [['2027-01-02', 1010, 97], ['2027-01-03', 1030, 93], ['2027-01-05', 1060, 85]]).evConsumption();
  assert.equal(M.segs.length, 1); assert.deepEqual([M.segs[0].km, M.segs[0].pct, M.segs[0].to], [60, 15, '2027-01-05']);
});
test('Akku steigt ohne erfasste Ladung: Kette beginnt neu', () => {
  const M = calc([['2027-01-01', 1000, 30, 50, 100]], [['2027-01-03', 1100, 60], ['2027-01-05', 1150, 90], ['2027-01-08', 1300, 50]]).evConsumption();
  assert.deepEqual(M.segs.map(g => [g.fromKm, g.toKm, g.pct]), [[1000, 1100, 40], [1150, 1300, 40]]);
});
test('Ladung ohne Kilometerstand: Verbrauch davor zählt, Strecke über den nächsten Stand', () => {
  const M = calc([['2027-01-01', 1000, 30, 50, 100], ['2027-01-04', null, 30, 40, 90]], [['2027-01-06', 1300, 50]]).evConsumption();
  assert.equal(M.segs.length, 1); near(M.segs[0].pct, 60 + 40); near(M.segs[0].km, 300);
});
test('Lesung am Ladetag vor bzw. nach der Ladung einsortiert', () => {
  const M = calc([['2027-01-01', 1000, 30, 50, 100], ['2027-01-05', 1200, 30, 40, 100]], [['2027-01-05', 1200, 40], ['2027-01-05', 1200, 100], ['2027-01-07', 1300, 70]]).evConsumption();
  assert.deepEqual(M.segs.map(g => [g.fromKm, g.toKm, g.pct]), [[1000, 1200, 60], [1200, 1300, 30]]);
});
test('Leon-Kilometerstände und Stände ohne Akku zählen nicht; toDb soc nur wenn gesetzt', () => {
  const M = calc([['2027-01-01', 1000, 30, 50, 100], ['2027-01-05', 1200, 30, 40, 100]], [['2027-01-03', 1100, 60, 'leon'], ['2027-01-03', 1100, null]]).evConsumption();
  assert.equal(M.segs.length, 1);
  assert.ok(!('soc' in toDb.carlog({ id: 'a', d: '2027-01-01', car: 'tavascan', cat: 'Kilometerstand', km: 5 })));
  assert.equal(toDb.carlog({ id: 'a', d: '2027-01-01', car: 'tavascan', cat: 'Kilometerstand', km: 5, soc: 77 }).soc, 77);
});
