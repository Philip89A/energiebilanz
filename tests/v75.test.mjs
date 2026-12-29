// v0.75: E-Auto (Wallbox zu Hause) als eigener Posten im Allgemeinstrom – Anker-Wallbox je Tag, sonst Ladebuch.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createCalc, stateFromDb } from '../js/calc.js';

const near = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) < eps, `${a} ≠ ${b}`);
function calc({ wb = [null, null, null], charges = [] } = {}) {
  const days = ['2026-12-01', '2026-12-02', '2026-12-03'], rd = []; let a = 100;
  for (const d of [...days, '2026-12-04']) { rd.push({ meter_id: 'a', day: d, value: a }); a += 25; }
  return createCalc(stateFromDb({
    anker_daily: days.map((day, i) => ({ day, genutzt: 2, erzeugung: 2, netzimport: 25, einspeisung: 0, ...(wb[i] != null ? { wallbox: wb[i] } : {}) })),
    meters: [{ id: 'a', name: 'AS', grp: 'as', sort: 0 }], meter_readings: rd,
    tariffs: [{ id: 't', grp: 'as', name: 'AS', valid_from: '2025-01-01', valid_to: null, ap_ct: 30, gp_eur_year: 0, boni_eur: 0 }],
    device_daily: days.map(day => ({ device_id: 'g', day, kwh: 1, src: 'day' })),
    charge_log: charges.map(([day, kwh, location = 'zu Hause', guest = false], i) => ({ id: 'c' + i, day, kwh, amount: 0, location, guest })),
    settings: { data: { battery: {}, pv: {}, amort: {}, cars: { ice: {}, ev: {} }, devices: [{ id: 'g', name: 'Gefrierschrank', from: '' }] } } }));
}

test('evDay: Anker-Wallbox hat Vorrang, Ladebuch nur ohne Anker-Wert, öffentliche Ladungen zählen nicht', () => {
  const e = calc({ wb: [null, 18, 0], charges: [['2026-12-01', 10], ['2026-12-02', 17], ['2026-12-03', 5], ['2026-12-01', 30, 'öffentlich DC'], ['2026-12-01', 4, 'zu Hause', true]] }).evDay();
  near(e['2026-12-01'], 14); near(e['2026-12-02'], 18); assert.equal(e['2026-12-03'], undefined);
});
test('deviceStats: E-Auto eigener Posten, Rest = Haushalt − Geräte − E-Auto, Abdeckung mit Wallbox', () => {
  const st = calc({ wb: [20, null, null] }).deviceStats('2026-12-01', '2026-12-03');
  near(st.hhKwh, 81); near(st.devKwhOnHh, 3); near(st.evKwh, 20); assert.equal(st.evN, 1); near(st.evEur, 6);
  near(st.restKwh, 58); near(st.coverShare, 23 / 81); near(st.devShare, 3 / 81); near(st.evShare, 20 / 81);
});
test('deviceSeries: Geräte + E-Auto + Rest = Haushalt je Tag', () => {
  const s = calc({ wb: [20, null, null] }).deviceSeries('2026-12-01', '2026-12-03', 'day');
  for (const k of s.ks) near(s.val.g[k] + (s.ev[k] || 0) + s.rest[k], s.hh[k]);
  near(s.ev['2026-12-01'], 20);
});
test('ohne Ladungen bleibt alles wie bisher', () => {
  const st = calc().deviceStats('2026-12-01', '2026-12-03');
  assert.equal(st.evKwh, 0); near(st.coverShare, 3 / 81); near(st.restKwh, 78);
});
