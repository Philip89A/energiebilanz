// v0.65: Erfassen – abgelöste Zähler und den Leon ab Übergabe ausblenden; Ladebuch-Notiz lässt sich leeren.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createCalc, stateFromDb, toDb } from '../js/calc.js';

const db = {
  anker_daily: [{ day: '2026-11-01', eigenverbrauch: 5, genutzt: 1, erzeugung: 1, netzimport: 4, einspeisung: 0 }],
  meters: [{ id: 'as_alt', name: 'alt', grp: 'as' }, { id: 'as_neu', name: 'neu', grp: 'as' }, { id: 'wp', name: 'WP', grp: 'wp' }, { id: 'as_feed', name: 'Einspeisung', grp: 'feed' }],
  meter_readings: [{ meter_id: 'as_alt', day: '2025-01-01', value: 100 }, { meter_id: 'as_alt', day: '2025-03-01', value: 300 },
    { meter_id: 'as_neu', day: '2025-03-02', value: 0 }, { meter_id: 'as_neu', day: '2026-11-25', value: 1943 }, { meter_id: 'wp', day: '2026-11-25', value: 13023 }],
  settings: { data: { cars: { ice: {}, ev: { start: '2026-12-04' } } } },
};

test('Zähler: abgelöster Zähler derselben Gruppe fällt weg, Zähler ohne Stände bleiben', () => {
  const C = createCalc(stateFromDb(db));
  assert.deepEqual(C.activeMeters().map(m => m.id), ['as_neu', 'wp', 'as_feed']);
});

test('Fahrzeuge: Leon nur bis zur Übergabe des Tavascan', () => {
  const C = createCalc(stateFromDb(db));
  assert.deepEqual(C.activeCars('2026-12-03'), ['leon', 'tavascan']);
  assert.deepEqual(C.activeCars('2026-12-04'), ['tavascan']);
  const C2 = createCalc(stateFromDb({ ...db, settings: { data: { cars: { ice: {}, ev: {} } } } }));
  assert.deepEqual(C2.activeCars('2027-01-01'), ['leon', 'tavascan']);
});

test('Ladebuch: geleerte Notiz wird als null gespeichert, unberührte Einträge senden keine Notiz', () => {
  assert.equal(toDb.charge({ id: 'a', d: '2026-12-04', k: 10, e: 0, o: 'zu Hause', n: '', nClr: true }).note, null);
  assert.ok(!('note' in toDb.charge({ id: 'a', d: '2026-12-04', k: 10, e: 0, o: 'zu Hause', n: '' })));
});

test('v0.65.1: THG-Prämie in der Amortisation erst ab Januar, wenn die Übergabe nach dem 15.11. liegt', () => {
  const mk = start => createCalc(stateFromDb({ ...db, tariffs: [{ id: 't', grp: 'as', name: 'x', valid_from: '2025-01-01', ap_ct: 33, gp_eur_year: 100 }], investments: [{ id: 'i', day: '2026-01-01', name: 'x', cost: 1000 }],
    settings: { data: { amort: { years: 5 }, cars: { ice: {}, ev: { start, thg: 240 } } } } })).amortTimeline();
  const late = mk('2026-12-04'), early = mk('2026-06-10');
  assert.equal(late.thgK, '2027-01'); assert.equal(late.thgYear, 240);
  assert.equal(early.thgK, '2026-06');
});

test('v0.65.2: Zählertausch am selben Tag (Endstand alt = Anfangsstand neu) blendet den alten Zähler aus', () => {
  const d2 = { ...db, meter_readings: [{ meter_id: 'as_alt', day: '2025-01-17', value: 100 }, { meter_id: 'as_alt', day: '2025-09-25', value: 300 },
    { meter_id: 'as_neu', day: '2025-09-25', value: 0 }, { meter_id: 'as_neu', day: '2026-12-02', value: 1960 }, { meter_id: 'wp', day: '2025-01-17', value: 1 }, { meter_id: 'wp', day: '2026-12-02', value: 2 }] };
  assert.deepEqual(createCalc(stateFromDb(d2)).activeMeters().map(m => m.id), ['as_neu', 'wp', 'as_feed']);
});

test('v0.65.3: THG-Prämie zählt nur einmal – Amortisation an, dann nicht im Auto-Vergleich', () => {
  const mk = on => createCalc(stateFromDb({ ...db, tariffs: [{ id: 't', grp: 'as', name: 'x', valid_from: '2025-01-01', ap_ct: 33, gp_eur_year: 100 }],
    settings: { data: { amort: { years: 5, thg: on, feedin: 0 }, cars: { ice: { km: 10000, l100: 6.7, price: 1.75, rate: 371, months: 36 }, ev: { start: '2026-12-04', thg: 230, km: 10000, kwh100: 18, loss: 10, shHome: 85, shPV: 15, rate: 413, ins: 0, tax: 0, pricePublic: 0.49 } } } } }));
  const on = mk(true).carCalc('2026-12-04'), off = mk(false).carCalc('2026-12-04');
  assert.equal(on.blocks.ev['THG-Prämie'], 0); assert.equal(on.thgInAmort, true);
  assert.equal(off.blocks.ev['THG-Prämie'], -690); assert.equal(off.thgInAmort, false);
  assert.ok(Math.abs(on.evCum[36] - off.evCum[36] - 690) < 1e-9);
  assert.equal(mk(true).amortTimeline().thgYear, 230); assert.equal(mk(false).amortTimeline().thgYear, 0);
});
