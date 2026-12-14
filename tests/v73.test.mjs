// v0.73: „davon Solar kWh“ je Ladung – gemessener Netzanteil im Allgemeinstrom, gemessener PV-Anteil.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createCalc, stateFromDb, toDb } from '../js/calc.js';

const near = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) < eps, `${a} ≠ ${b}`);
const calc = charges => createCalc(stateFromDb({
  anker_daily: [{ day: '2026-12-01', genutzt: 1, erzeugung: 1, netzimport: 0, einspeisung: 0 }],
  charge_log: charges.map(([day, kwh, solar_kwh, location = 'zu Hause', guest = false], i) => ({ id: 'c' + i, day, kwh, amount: 0, location, guest, solar_kwh })),
  settings: { data: { cars: { ice: {}, ev: { shPV: 15, start: '2026-12-04' } } } } }));

test('homeCharging: gemessener Solaranteil getrennt von geschätzten Ladungen', () => {
  const h = calc([['2026-12-06', 53.176, 0.085], ['2026-12-11', 34.508, 0.006], ['2026-12-13', 45.908, null], ['2026-12-14', 20, 5, 'öffentlich DC']]).homeCharging('2026-12-01', '2026-12-31');
  assert.equal(h.sol.n, 2); near(h.sol.kwh, 87.684); near(h.sol.sol, 0.091); assert.equal(h.sol.estN, 1); near(h.sol.estKwh, 45.908);
});
test('evSolarShare über alle gemessenen Ladungen an der Wallbox', () => {
  const s = calc([['2026-12-06', 50, 0], ['2027-06-01', 50, 40], ['2027-06-02', 30, 30, 'öffentlich AC']]).evSolarShare();
  assert.equal(s.n, 2); near(s.share, 0.4); assert.equal(s.from, '2026-12-06'); assert.equal(s.to, '2027-06-01');
  assert.equal(calc([['2026-12-06', 50, null]]).evSolarShare(), null);
});
test('toDb: solar_kwh nur, wenn gesetzt oder Spalte bekannt', () => {
  assert.ok(!('solar_kwh' in toDb.charge({ id: 'a', d: '2027-01-01', k: 10 })));
  assert.equal(toDb.charge({ id: 'a', d: '2027-01-01', k: 10, sol: 0.085 }).solar_kwh, 0.085);
  assert.equal(toDb.charge({ id: 'a', d: '2027-01-01', k: 10, solk: true }).solar_kwh, null);
});
