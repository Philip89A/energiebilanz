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
