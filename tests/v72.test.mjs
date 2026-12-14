// v0.72: Außentemperatur der Wärmepumpe gegen Open-Meteo, Kennlinie Arbeitszahl je Außentemperatur, Ladeverlust-Temperatur zu Hause.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createCalc, stateFromDb } from '../js/calc.js';

const near = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) < eps, `${a} ≠ ${b}`);
const addD = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);
// n Tage ab 2026-11-01: Open-Meteo t, Wärmepumpe t + off (24 Stundenwerte), Heizung 1 kWh Strom / 3 kWh Wärme je Stunde
const build = (n, wx, off, extra = {}) => {
  const hp = [], weather = [];
  for (let i = 0; i < n; i++) { const d = addD('2026-11-01', i), t = wx(i); weather.push({ day: d, temp_mean: t, rad_kwh: 0 });
    for (let h = 0; h < 24; h++) hp.push({ grain: 'hour', ts: `${d}T${String(h).padStart(2, '0')}:00`, t_out: t + off(i), el_heat: 1, heat_heat: 3, el_dhw: 0, heat_dhw: 0 }); }
  return createCalc(stateFromDb({ anker_daily: [{ day: '2026-01-01', genutzt: 1, erzeugung: 1, netzimport: 0, einspeisung: 0 }], hp_energy: hp, weather_daily: weather,
    settings: { data: { cars: { ice: {}, ev: { kwh100: 18, loss: 10, capNet: 77 } } } }, ...extra }));
};

test('Abstand Wärmepumpe − Open-Meteo, Kälte/Wärme, Gleichlauf', () => {
  const C = build(40, i => i < 20 ? 2 : 16, i => i < 20 ? 1 : 2), O = C.outTempCompare();
  assert.equal(O.all.n, 40); near(O.all.bias, 1.5); near(O.cold.bias, 1); near(O.warm.bias, 2); assert.equal(O.alert, null);
  const R = build(40, i => i % 10, () => 1.6).outTempCompare(); near(R.all.r, 1, 1e-9);
});
test('Ausreißer der letzten 7 Tage wird gemeldet', () => {
  const O = build(40, i => 5, i => i >= 33 ? 4 : 1.5).outTempCompare();
  near(O.recent.bias, 4); near(O.ref.bias, 1.5); near(O.alert, 2.5);
});
test('Kennlinie: 2-K-Bänder nach gemessener Außentemperatur, Zeitraum', () => {
  const C = build(10, i => i, () => 0), K = C.hpCurve();
  assert.deepEqual(K.map(b => b.lo), [0, 2, 4, 6, 8]); near(K[0].copH, 3); assert.equal(K[0].hours, 48); assert.equal(K[0].hH, 48);
  assert.equal(C.hpCurve('2026-11-01', '2026-11-02').length, 1);
});
test('Ladeverlust zu Hause nutzt die Temperatur der Wärmepumpe', () => {
  const C = build(3, () => 2, () => 1.5, { charge_log: [{ id: 'c', day: '2026-11-02', odometer: 100, kwh: 40, amount: 0, location: 'zu Hause', soc_from: 30, soc_to: 80 },
    { id: 'd', day: '2026-11-03', odometer: 200, kwh: 20, amount: 0, location: 'öffentlich DC', soc_from: 50, soc_to: 70 }] });
  const L = C.evConsumption().losses; near(L[0].t, 3.5); assert.equal(L[0].tSrc, 'WP'); near(L[1].t, 2); assert.equal(L[1].tSrc, 'Wetter');
});
