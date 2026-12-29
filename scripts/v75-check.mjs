// v0.75-Test: E-Auto (Wallbox) als eigener Posten im Allgemeinstrom – Geräteliste, Verbrauch pro Tag, Jahresvergleich.
// Eigenständig mit synthetischen Daten (kein data/ nötig).
// Aufruf: python3 -m http.server 8000 &  dann  npx -y -p playwright node scripts/v73-check.mjs
import { chromium } from 'playwright';
const uid = '11111111-1111-4111-8111-111111111111';
const days = []; for (let t = Date.parse('2026-09-01'); t <= Date.parse('2026-11-21'); t += 864e5) days.push(new Date(t).toISOString().slice(0, 10));
const DB = {
  anker_daily: days.map(day => ({ user_id: uid, day, genutzt: 1.5, speicher_zu_haus: 0.4, speicher_entladung: 0.4, speicher_ladung: 0.3, solar_zu_speicher: 0.3, solar_zu_haus: 1.1, erzeugung: 1.4, netzimport: 6, netz_zu_haus: 6, einspeisung: 0, eigenverbrauch: 7.5, pv1: 0.4, pv2: 0.4, pv3: 0.3, pv4: 0.3, ...(day === '2026-11-06' ? { wallbox: 40, netzimport: 46 } : {}) })),
  meters: [{ user_id: uid, id: 'as_neu', name: 'Allgemeinstrom', grp: 'as', sort: 0 }], meter_readings: Array.from({ length: 82 }, (_, j) => ({ user_id: uid, meter_id: 'as_neu', day: new Date(Date.parse('2026-09-01') + j * 864e5).toISOString().slice(0, 10), value: 1000 + j * 6 + (j > 66 ? 40 : 0) })), grid_co2: [], hp_energy: Array.from({ length: 30 * 24 }, (_, k) => { const j = Math.floor(k / 24), h = k % 24; return { user_id: uid, grain: 'hour', ts: `2026-11-${String(j + 1).padStart(2, '0')}T${String(h).padStart(2, '0')}:00`, t_out: 4 + j / 10 + 1.5, el_heat: 0.8, heat_heat: 2.6, el_dhw: h === 6 ? 1 : 0, heat_dhw: h === 6 ? 2.4 : 0 }; }), weather_daily: Array.from({ length: 30 }, (_, j) => ({ user_id: uid, day: `2026-11-${String(j + 1).padStart(2, '0')}`, temp_mean: 4 + j / 10, rad_kwh: 0.5, sun_h: 1 })), room_climate: [], charge_log: [{ user_id: uid, id: 'c1', day: '2026-11-06', odometer: 204, kwh: 53.176, amount: 17.56, location: 'zu Hause', note: null, guest: false, soc_from: 38, soc_to: 100, duration_min: 337, solar_kwh: 0.085 }, { user_id: uid, id: 'c2', day: '2026-11-11', odometer: 319, kwh: 34.508, amount: 11.41, location: 'zu Hause', note: null, guest: false, soc_from: 59, soc_to: 100, duration_min: null, solar_kwh: null }, { user_id: uid, id: 'c3', day: '2026-11-15', odometer: 420, kwh: 25, amount: 8, location: 'öffentlich DC', note: null, guest: false, soc_from: null, soc_to: null }], car_log: [{ user_id: uid, id: 'lu', day: '2023-10-19', car: 'leon', category: 'Überführung', amount: 999.02, soc: null }, { user_id: uid, id: 'tu', day: '2026-10-10', car: 'tavascan', category: 'Überführung', amount: 1190, soc: null }, { user_id: uid, id: 'k1', day: '2026-11-08', car: 'tavascan', category: 'Kilometerstand', odometer: 260, amount: 0, soc: 80 }],
  settings: [{ user_id: uid, data: { battery: { reserve: 10, capGross: 12.5 }, pv: { kwp: 2.8 }, amort: { years: 15, priceInc: 0, degr: 0 }, cars: { ice: { km: 10000, l100: 7, price: 1.8, rate: 370, months: 36, ins: 0, tax: 0, other: 0 }, ev: { km: 10000, kwh100: 18, loss: 10, shHome: 85, shPV: 15, start: '2026-10-15', months: 36, kmYear: 10000, rate: 410, ins: 600, tax: 0, pricePublic: 0.49, thg: 0 } }, devices: [{ id: 'g', name: 'Gefrierschrank', from: '' }] } }],
  device_daily: days.filter(d => d >= '2026-11-01').map(day => ({ user_id: uid, device_id: 'g', day, kwh: 1, src: 'day' })), device_hourly: ['2026-11-10', '2026-11-15', '2026-11-20'].map(day => ({ user_id: uid, device_id: '_haus', day, hours: [0.15,0.15,0.15,0.15,0.15,0.2,0.3,0.4,0.3,0.25,0.25,0.3,0.4,0.3,0.25,0.25,0.3,0.6,0.7,0.8,0.6,0.4,0.25,0.2] })),  payments: [], events: [], tariffs: [{ user_id: uid, id: 't1', grp: 'as', name: 'Test', valid_from: '2026-01-01', ap_ct: 30, gp_eur_year: 100 }], installments: [], investments: [{ user_id: uid, id: 'i1', day: '2026-09-01', name: 'Großes Paket', cost: 3000, grp: null }, { user_id: uid, id: 'p1', day: '2026-09-02', name: 'Plug 4x', cost: 69, grp: 'Smart Plugs' },
    { user_id: uid, id: 's1', day: '2026-10-01', name: 'Plug Verkauf', cost: -50, grp: 'Smart Plugs' }, { user_id: uid, id: 'c1', day: '2026-10-02', name: 'CEE 16A', cost: 41.93, grp: 'CEE' },
    { user_id: uid, id: 'c2', day: '2026-11-10', name: 'Erstattung CEE', cost: 49.9, category: 'refund', grp: 'CEE' }, { user_id: uid, id: 'c3', day: '2026-11-10', name: 'Rückversand', cost: 6.19, grp: 'CEE' }], tariffs: [{ user_id: uid, id: 't1', grp: 'as', name: 'ENTEGA', valid_from: '2026-04-02', ap_ct: 33.08, gp_eur_year: 169.22, boni_eur: 0 }] };
let priceCalls = 0, failOnce = true;
const posted = []; let failNext = false; const log = [];
const b = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
let failures = 0;
let weatherMissing = false, hpMissing = false, meteoCalls = [], progMissing = false;
async function open(page) {
  const ctx = await b.newContext({ viewport: { width: 1300, height: 900 } });
  const now = Math.floor(Date.now() / 1000);
  const session = { access_token: 'x.eyJzdWIiOiIxIn0.y', refresh_token: 'r', token_type: 'bearer', expires_in: 3600, expires_at: now + 3600, user: { id: uid } };
  await ctx.addInitScript(s => localStorage.setItem('sb-iweelkcxmqdycmotchxh-auth-token', s), JSON.stringify(session));
  await ctx.route('**/rest/v1/**', async route => {
    const req = route.request(), u = new URL(req.url()), t = u.pathname.split('/').pop();
    if (t === 'device_programs' && progMissing) return route.fulfill({ status: 404, contentType: 'application/json', body: JSON.stringify({ message: 'relation "public.device_programs" does not exist', code: '42P01' }) });
    if (t === 'hp_energy' && hpMissing) return route.fulfill({ status: 404, contentType: 'application/json', body: JSON.stringify({ message: 'relation "public.hp_energy" does not exist', code: '42P01' }) });
    if (t === 'weather_daily' && weatherMissing) return route.fulfill({ status: 404, contentType: 'application/json', body: JSON.stringify({ message: 'relation "public.weather_daily" does not exist', code: '42P01' }) });
    DB[t] ??= [];
    const H = { 'access-control-expose-headers': 'Content-Range' };
    if (req.method() === 'POST') {
      if (failNext) { failNext = false; return route.fulfill({ status: 400, contentType: 'application/json', body: JSON.stringify({ message: 'simulierter Fehler', code: '23514' }) }); }
      const keys = (u.searchParams.get('on_conflict') || 'id').split(',');
      for (const r of JSON.parse(req.postData())) { const i = DB[t].findIndex(x => keys.every(k => x[k] === r[k])); if (i >= 0) DB[t][i] = { ...DB[t][i], ...r }; else DB[t].push(r); log.push(['upsert', t]); if (t === 'anker_daily') posted.push(r); }
      return route.fulfill({ status: 201, contentType: 'application/json', body: '[]', headers: H });
    }
    if (req.method() === 'DELETE') {
      const f = [...u.searchParams].filter(([k, v]) => v.startsWith('eq.')).map(([k, v]) => [k, v.slice(3)]);
      const before = DB[t].length; DB[t] = DB[t].filter(x => !f.every(([k, v]) => String(x[k]) === v)); log.push(['delete', t, before - DB[t].length]);
      return route.fulfill({ status: 204, headers: H });
    }
    let rows = [...DB[t]]; const o = u.searchParams.get('order'); if (o?.startsWith('day')) rows.sort((a, c) => a.day.localeCompare(c.day) * (o.includes('desc') ? -1 : 1));
    const lim = u.searchParams.get('limit'); if (lim) rows = rows.slice(0, +lim); const rg = req.headers()['range']; if (rg) { const [a, z] = rg.split('-').map(Number); rows = rows.slice(a, z + 1); }
    return route.fulfill({ status: 200, contentType: 'application/json', headers: { ...H, 'content-range': `0-0/${DB[t].length}` }, body: req.method() === 'HEAD' ? '' : JSON.stringify(rows) });
  });
  // Open-Meteo simuliert: Ortssuche und Tageswerte (synthetisch, Temperatur und Strahlung nach Jahreszeit)
  await ctx.route(/open-meteo\.com/, route => {
    const u = new URL(route.request().url()); meteoCalls.push(u.hostname + u.pathname);
    const H = { 'access-control-allow-origin': '*' };
    if (u.hostname.startsWith('geocoding')) return route.fulfill({ status: 200, contentType: 'application/json', headers: H, body: JSON.stringify({ results: [{ name: 'Teststadt', admin1: 'Land', country: 'X', latitude: 1.2345, longitude: 6.789 }] }) });
    let a = u.searchParams.get('start_date'), z = u.searchParams.get('end_date');
    if (!a) { const t = new Date(); z = t.toISOString().slice(0, 10); a = new Date(t - 10 * 864e5).toISOString().slice(0, 10); }
    const time = []; for (let d = a; d <= z; d = new Date(Date.parse(d) + 864e5).toISOString().slice(0, 10)) time.push(d);
    const doy = d => (Date.parse(d) - Date.parse(d.slice(0, 4) + '-01-01')) / 864e5, sea = d => Math.sin((doy(d) - 80) / 365 * 2 * Math.PI);
    return route.fulfill({ status: 200, contentType: 'application/json', headers: H, body: JSON.stringify({ daily: { time,
      temperature_2m_mean: time.map(d => 10 + 10 * sea(d) + ((doy(d) * 7) % 5 - 2)), shortwave_radiation_sum: time.map(d => 3.6 * (2.5 + 2.2 * sea(d))), sunshine_duration: time.map(d => 3600 * (5 + 4 * sea(d))) } }) });
  });
  await ctx.route('**/functions/v1/**', r => { const u = new URL(r.request().url());
    if (u.searchParams.get('kind') !== 'price') return r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ unix_seconds: [], co2eq: [] }) });
    priceCalls++; if (failOnce && priceCalls === 2) { failOnce = false; return r.fulfill({ status: 502, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ error: 'Energy-Charts: HTTP 429' }) }); }
    const a = Date.parse(u.searchParams.get('start') + 'T00:00:00+01:00') / 1000, z = Date.parse(u.searchParams.get('end') + 'T23:45:00+01:00') / 1000, ts = [], pr = [];
    for (let t = a; t <= z; t += 900) { ts.push(t); const h = new Date((t + 3600) * 1000).getUTCHours(); pr.push(h >= 17 && h < 21 ? 180 : h < 6 ? 50 : 90); }
    return r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ unix_seconds: ts, price: pr, unit: 'EUR / MWh' }) }); });
  await ctx.route('**/auth/v1/**', r => r.fulfill({ status: 200, contentType: 'application/json', body: '{}' }));
  const p = await ctx.newPage(); p.errs = []; p.on('pageerror', e => p.errs.push(e.message)); p.on('console', m => m.type() === 'error' && p.errs.push(m.text())); p.on('dialog', d => d.accept());
  await p.goto('http://localhost:8000/' + (page.includes('#') ? page : '#' + page)); await p.waitForSelector('#loading[hidden]', { state: 'attached' }); await p.waitForTimeout(200);
  return { p, ctx };
}
const check = (ok, msg) => { console.log((ok ? 'OK   ' : 'FEHLER ') + msg); if (!ok) failures++; };
{
  const { p, ctx } = await open('?unfold#meter');
  await p.selectOption('#pb-mode', 'month'); await p.waitForTimeout(300);
  const keys = await p.$$eval('#pb-key option', o => o.map(x => x.value));
  if (keys.includes('2026-11')) { await p.selectOption('#pb-key', '2026-11'); await p.waitForTimeout(400); }
  const t = await p.textContent('#dv-tbl');
  check(/davon E-Auto \(Wallbox zu Hause\)/.test(t) && /74,5 kWh/.test(t), 'Geräteliste mit E-Auto: ' + t.slice(0, 500));
  check(/und die Wallbox \(E-Auto/.test(await p.textContent('#dv-note')), 'Hinweis nennt Wallbox');
  const lab = id => p.evaluate(id => (Chart.getChart(document.getElementById(id))?.data.datasets || []).map(d => d.label), id);
  const dv = await lab('dv-chart'); check(dv.includes('E-Auto (Wallbox)'), 'Geräte-Grafik mit E-Auto: ' + dv.join(', '));
  const mm = await lab('mt-month'); check(mm.includes('davon E-Auto') && mm.includes('Allgemeinstrom ohne E-Auto'), 'Verbrauch pro Tag geteilt: ' + mm.join(', '));
  const ev = await p.evaluate(() => { const c = Chart.getChart(document.getElementById('mt-month')); const i = c.data.labels.findIndex(l => l.startsWith('06.11')); const d = c.data.datasets.find(x => x.label === 'davon E-Auto'); return i < 0 ? null : d.data[i]; });
  check(ev != null && Math.abs(ev - 40) < 0.01, 'E-Auto am 06.11.: ' + ev);
  await p.selectOption('#mt-yoy-g', 'as'); await p.waitForTimeout(400);
  const yy = await lab('mt-yoy'); check(yy.includes('2026 davon E-Auto') && yy.includes('2026 ohne E-Auto'), 'Jahresvergleich mit E-Auto: ' + yy.join(', '));
  const errs = p.errs.filter(e => !/502 \(Bad Gateway\)/.test(e)); check(!errs.length, 'keine Skriptfehler ' + errs.join(' | '));
  await ctx.close();
}
await b.close();
console.log(failures ? `\n${failures} FEHLER` : '\nAlles OK');
process.exit(failures ? 1 : 0);
