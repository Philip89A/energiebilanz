// v0.67: Leasing-Kilometer im gewählten Zeitraum (leaseKmIn) – Ränder linear interpoliert, Budget anteilig.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createCalc, stateFromDb } from '../js/calc.js';

const calc = (ev, log = []) => createCalc(stateFromDb({
  anker_daily: [{ day: '2026-01-01', genutzt: 1, erzeugung: 1, netzimport: 0, einspeisung: 0 }],
  car_log: log.map(([day, km]) => ({ day, car: 'tavascan', category: 'Kilometerstand', odometer: km, amount: 0 })),
  settings: { data: { cars: { ice: {}, ev } } } }));
const ev = { start: '2027-01-01', months: 36, kmYear: 10950, kmStart: 50 };   // 10 km/Tag bei 365-Tage-Jahr annähernd

test('Zeitraum zwischen zwei Kilometerständen: lineare Ränder, Budget anteilig', () => {
  const C = calc(ev, [['2027-01-31', 350], ['2027-03-02', 1250]]);
  const L = C.leaseKm('2027-03-10'), W = C.leaseKmIn(L, '2027-02-01', '2027-02-28');
  // Start = Stand Ende 31.01. (300, exakt); 02.03.: 1200 → 30 km/Tag; 28.02. = 1140 (geschätzt)
  assert.equal(W.days, 28); assert.equal(W.kmA, 300); assert.ok(Math.abs(W.kmB - 1140) < 1e-9);
  assert.ok(Math.abs(W.driven - 840) < 1e-9); assert.ok(Math.abs(W.budget - L.total / L.termDays * 28) < 1e-9);
  assert.ok(W.est); assert.equal(W.partial, false); assert.ok(W.diff > 0);
});
test('laufender Zeitraum endet beim letzten Kilometerstand, exakte Ränder ohne ≈', () => {
  const C = calc(ev, [['2027-01-31', 350], ['2027-03-02', 1250]]);
  const L = C.leaseKm('2027-03-10'), W = C.leaseKmIn(L, '2027-01-01', '2027-12-31');
  assert.equal(W.from, '2027-01-01'); assert.equal(W.to, '2027-03-02'); assert.equal(W.toFull, '2027-12-31');
  assert.ok(W.partial); assert.equal(W.est, false); assert.equal(W.driven, 1200); assert.equal(W.pts.length, 1);
});
test('Zeitraum vor der Übernahme wird auf den Start gekürzt', () => {
  const C = calc(ev, [['2027-01-31', 350]]);
  const W = C.leaseKmIn(C.leaseKm('2027-02-05'), '2026-12-01', '2027-01-31');
  assert.equal(W.from, '2027-01-01'); assert.equal(W.driven, 300); assert.equal(W.est, false);
});
test('außerhalb der Laufzeit oder ohne Daten: none', () => {
  const C = calc(ev, [['2027-01-31', 350]]), L = C.leaseKm('2027-02-05');
  assert.equal(C.leaseKmIn(L, '2026-01-01', '2026-12-31').none, 'out');
  assert.equal(C.leaseKmIn(L, '2027-02-02', '2027-02-28').none, 'nodata');
  const M = calc(ev, [['2027-01-31', 350], ['2027-02-28', 630]]); const F = M.leaseKmIn(M.leaseKm('2027-03-01'), '2027-02-01', '2027-02-28');
  assert.equal(F.days, 28); assert.equal(F.driven, 280); assert.equal(F.est, false);   // voller Monat mit Ständen am Monatsende: exakt
  assert.equal(C.leaseKmIn(null, '2027-01-01', '2027-02-01'), null);
});
