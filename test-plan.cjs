'use strict';
// Pruebas de plan.js: coordenadas, puntos, posiciones de inserción, historial, guardado verificado, rutas, waypoints y respaldo.
const assert = require('assert');
const P = require('./plan.js');
const fs = require('fs');
let n = 0;
const t = (name, fn) => { try { fn(); n++; } catch (e) { console.error('FALLA:', name, '\n  ', e.message); process.exitCode = 1; } };
const near = (a, b, e = 1e-4) => assert.ok(Math.abs(a - b) <= e, `${a} ≉ ${b}`);
const ll = (txt, lat, lon, e = 1e-4) => { const r = P.parseCoords(txt); assert.ok(r.ok, `«${txt}» → ${r.err}`); near(r.lat, lat, e); near(r.lon, lon, e); };
const err = (txt, re) => { const r = P.parseCoords(txt); assert.strictEqual(r.ok, false, `«${txt}» debería fallar`); if (re) assert.match(r.err, re, `«${txt}» → ${r.err}`); };

// ---------- lectura de coordenadas ----------
t('decimal con signo', () => { ll('-33.4569 -70.5472', -33.4569, -70.5472); ll('-33.4569, -70.5472', -33.4569, -70.5472); ll('-33,4569 -70,5472', -33.4569, -70.5472); ll('-33,4569; -70,5472', -33.4569, -70.5472); ll('  -33.45694   -70.54722 ', -33.45694, -70.54722); ll('−33.4569 −70.5472', -33.4569, -70.5472); });
t('decimal con hemisferio', () => { ll('33.4569S 70.5472W', -33.4569, -70.5472); ll('S33.4569 W70.5472', -33.4569, -70.5472); ll('33.4569 S, 70.5472 O', -33.4569, -70.5472); ll('33.4569N 70.5472E', 33.4569, 70.5472); });
t('grados y minutos decimales', () => { ll('33°27.4′S 070°32.8′W', -(33 + 27.4 / 60), -(70 + 32.8 / 60)); ll("33°27.4'S 70°32.8'W", -(33 + 27.4 / 60), -(70 + 32.8 / 60)); ll('33 27.4 S 70 32.8 W', -(33 + 27.4 / 60), -(70 + 32.8 / 60)); ll('33°27,4′S 070°32,8′W', -(33 + 27.4 / 60), -(70 + 32.8 / 60)); });
t('grados, minutos y segundos', () => { const lat = -(33 + 27 / 60 + 25 / 3600), lon = -(70 + 32 / 60 + 50 / 3600); ll('33°27′25″S 070°32′50″W', lat, lon); ll('33°27\'25"S 70°32\'50"W', lat, lon); ll("33°27'25''S 70°32'50''W", lat, lon); ll('33 27 25 S 070 32 50 W', lat, lon); });
t('formato compacto del AIP', () => { const lat = -(33 + 27 / 60 + 25 / 3600), lon = -(70 + 32 / 60 + 50 / 3600); ll('332725S 0703250W', lat, lon); ll('332725S0703250W', lat, lon); ll('3327S 07032W', -(33 + 27 / 60), -(70 + 32 / 60)); ll('33S 070W', -33, -70); ll('332725N 0703250E', -lat, -lon); });
t('el AIP: ARP de Peldehue', () => ll('33°07′03″S 070°41′02″W', -33.11750, -70.68389, 1e-4));
t('hemisferios en cualquier orden', () => { ll('70.5472W 33.4569S', -33.4569, -70.5472); ll('W 70.5472 S 33.4569', -33.4569, -70.5472); });
t('errores claros', () => {
  err('', /Escribe/);
  err('hola', /hemisferio|No reconozco|Falta/);
  err('-33.4569', /Falta una coordenada/);
  err('-33.4569 -70.5472 12', /demasiados|No reconozco/);
  err('-100 -70', /latitud/i);
  err('-33.4569 -200', /longitud/i);
  err('33°75′S 70°10′W', /minutos/);
  err('33°10′75″S 70°10′10″W', /segundos/);
  err('95°10′S 70°10′W', /latitud/i);
  err('33.4569S 70.5472', /hemisferio/);
  err('33.4569N 70.5472S', /Falta una coordenada/);
  err('-33.4569S 70.5472W', /signo menos/);
  err('33.5°10′S 70°10′W', /decimales/);
  err('x'.repeat(100), /largo/);
  err('-33,4569, -70,5472', /coma decimal|punto/);
});
t('latitud y longitud invertidas se detectan', () => { const r = P.parseCoords('-150.2 -33.4'); assert.strictEqual(r.ok, false); assert.match(r.err, /Invertiste|latitud/); });
t('ida y vuelta de formatos', () => {
  const pts = [{ lat: -33.45694, lon: -70.54722 }, { lat: 0, lon: 0 }, { lat: 10.00001, lon: 179.99999 }, { lat: -89.99999, lon: -179.99999 }, { lat: -33.5999, lon: -70.0001 }];
  for (const p of pts) for (const f of ['dec', 'dm', 'dms']) { const r = P.parseCoords(P.fmtCoords(p, f)); assert.ok(r.ok, `${f} ${P.fmtCoords(p, f)} → ${r.err}`); near(r.lat, p.lat, f === 'dec' ? 1e-5 : f === 'dm' ? 2 / 600 : 1 / 3600 + 1e-6); near(r.lon, p.lon, f === 'dec' ? 1e-5 : f === 'dm' ? 2 / 600 : 1 / 3600 + 1e-6); }
});
t('formato con acarreo de minutos', () => { assert.strictEqual(P.fmtCoords({ lat: -33.99999, lon: -70.99999 }, 'dm'), '34°00,0′S 071°00,0′W'); assert.strictEqual(P.fmtCoords({ lat: -33.99999, lon: -70.99999 }, 'dms'), '34°00′00″S 071°00′00″W'); });

// ---------- puntos y migración ----------
t('un punto de la versión anterior se conserva igual', () => {
  const old = [{ lat: -33.45694, lon: -70.54722, i: 'SCTB', n: 'Eulogio Sánchez' }, { lat: -33.52, lon: -70.70389, w: 'VESPUCIO' }, { lat: -33.4, lon: -70.6 }, { lat: -33.38072, lon: -70.58225, i: 'SCLC', n: 'Municipal de Vitacura' }];
  const m = P.normalize(old);
  assert.deepStrictEqual(JSON.parse(JSON.stringify(m)), old);
  assert.deepStrictEqual(m.map((p, i) => P.label(p, i)), ['SCTB', 'VESPUCIO', 'P3', 'SCLC']);
});
t('puntos no válidos se descartan y los nombres se limpian', () => {
  const m = P.normalize([null, 5, {}, { lat: 'x', lon: 1 }, { lat: 91, lon: 0 }, { lat: 0, lon: 181 }, { lat: '-33.1', lon: '-70.2', nm: '  Cerro \n  Tres\tOrejas  ' }, { lat: 1, lon: 2, nm: 'x'.repeat(100) }]);
  assert.strictEqual(m.length, 2); assert.strictEqual(m[0].nm, 'Cerro Tres Orejas'); assert.strictEqual(m[0].lat, -33.1); assert.strictEqual(m[1].nm.length, P.NAME_MAX);
});
t('tipos y oficiales', () => {
  assert.strictEqual(P.kind({ i: 'SCTB' }), 'ad'); assert.strictEqual(P.kind({ w: 'X' }), 'pub'); assert.strictEqual(P.kind({ w: 'X', c: true }), 'calc'); assert.strictEqual(P.kind({ nm: 'a' }), 'user');
  assert.ok(P.official({ i: 'SCTB' }) && P.official({ w: 'A' }) && !P.official({ lat: 1, lon: 2 }));
  assert.strictEqual(P.point({ lat: 1, lon: 2, i: 'SCTB', nm: 'x', w: 'y' }).nm, undefined);
  assert.strictEqual(P.point({ lat: 1, lon: 2, i: '<b>' }).i, undefined);
});
t('funciones del punto', () => { assert.deepStrictEqual([0, 1, 2, 3].map(i => P.roleText(4, i)), ['Origen', 'Intermedio', 'Intermedio', 'Destino']); assert.strictEqual(P.roleText(1, 0), 'Origen'); });

// ---------- posiciones de inserción ----------
const A = { lat: -33.45, lon: -70.54, i: 'SCTB', n: 'Eulogio Sánchez' }, B = { lat: -33.3, lon: -70.6, nm: 'Uno' }, C = { lat: -33.2, lon: -70.7, nm: 'Dos' }, D = { lat: -33.0, lon: -70.8, i: 'SCVH', n: 'La Victoria' };
t('posiciones: ruta vacía, un punto y destino existente', () => {
  assert.deepStrictEqual(P.slots([], null).map(s => [s.id, s.idx]), [['origin', 0]]);
  assert.deepStrictEqual(P.slots([A], null).map(s => [s.id, s.idx]), [['dest', 1], ['origin', 0]]);
  const s = P.slots([A, B, C, D], null);
  assert.strictEqual(s[0].id, 'before-dest'); assert.strictEqual(s[0].idx, 3); assert.match(s[0].text, /Antes del destino \(SCVH\)/);
  assert.ok(s.some(x => x.id === 'new-dest' && x.idx === 4 && /nuevo destino/.test(x.text)));
  assert.ok(!s.some(x => x.idx === 0 && x.id !== 'new-origin'));
});
t('posiciones: después del punto seleccionado', () => {
  const s = P.slots([A, B, C, D], 1); assert.deepStrictEqual(s.slice(0, 2).map(x => [x.id, x.idx]), [['before-dest', 3], ['after-sel', 2]]);
  assert.match(s[1].text, /Después del punto 2 \(Uno\)/);
  const s2 = P.slots([A, B, C, D], 2); assert.strictEqual(s2.filter(x => x.idx === 3).length, 1);     // sin duplicar la posición antes del destino
  const s3 = P.slots([A, B, C, D], 3); assert.ok(s3.some(x => x.id === 'new-dest' && /Después de SCVH/.test(x.text)));
});
t('ninguna posición recomendada cambia el destino', () => {
  for (const sel of [null, 0, 1, 2, 3]) { const r = [A, B, C, D], s = P.slots(r, sel); assert.ok(s[0].idx < r.length, 'la primera opción no es "al final"'); }
  const r = [A, B, C, D]; const out = P.insertAt(r, { lat: -33.1, lon: -70.75 }, P.slots(r, null)[0].idx);
  assert.strictEqual(out[out.length - 1].i, 'SCVH'); assert.strictEqual(out.length, 5); assert.strictEqual(r.length, 4);
});
t('texto de la posición', () => { assert.strictEqual(P.placeText([A, B, C, D], 3), 'Punto 4 de 5 · Intermedio'); assert.strictEqual(P.placeText([A], 1), 'Punto 2 de 2 · Destino'); assert.strictEqual(P.placeText([], 0), 'Punto 1 de 1 · Origen'); });

// ---------- operaciones ----------
t('insertar, quitar y reordenar sin tocar la ruta original', () => {
  const r = [A, B, C, D], i = P.insertAt(r, { lat: -33.1, lon: -70.7, nm: 'Nuevo' }, 2);
  assert.deepStrictEqual(i.map(p => P.label(p)), ['SCTB', 'Uno', 'Nuevo', 'Dos', 'SCVH']); assert.strictEqual(r.length, 4);
  assert.deepStrictEqual(P.removeAt(i, 2).map(p => P.label(p)), ['SCTB', 'Uno', 'Dos', 'SCVH']);
  assert.deepStrictEqual(P.moveTo(r, 1, 2).map(p => P.label(p)), ['SCTB', 'Dos', 'Uno', 'SCVH']);
  assert.deepStrictEqual(P.moveTo(r, 3, 0).map(p => P.label(p)), ['SCVH', 'SCTB', 'Uno', 'Dos']);
  assert.strictEqual(P.moveTo(r, 1, 1), r); assert.strictEqual(P.moveTo(r, 0, -1), r); assert.strictEqual(P.moveTo(r, 9, 0), r); assert.strictEqual(P.removeAt(r, 9), r);
  assert.strictEqual(P.insertAt(r, { lat: 99, lon: 0 }, 1), r);
  assert.deepStrictEqual(P.reverse(r).map(p => P.label(p)), ['SCVH', 'Dos', 'Uno', 'SCTB']);
});
t('solo los puntos propios se renombran y se mueven', () => {
  const r = [A, B, C, D];
  assert.strictEqual(P.renameAt(r, 0, 'Otro'), r); assert.strictEqual(P.setCoordsAt(r, 3, 1, 1), r);
  assert.strictEqual(P.renameAt(r, 1, 'Cerro Tres Orejas')[1].nm, 'Cerro Tres Orejas'); assert.strictEqual(P.renameAt(r, 1, '   '), r);
  const m = P.setCoordsAt(r, 2, -33.123456789, -70.987654321); assert.strictEqual(m[2].lat, -33.12346); assert.strictEqual(m[2].lon, -70.98765); assert.strictEqual(m[2].nm, 'Dos');
  assert.strictEqual(P.setCoordsAt(r, 2, 95, 0), r); assert.strictEqual(r[2].lat, -33.2);
});
t('copia propia de un punto oficial', () => {
  const r = [A, B, C, { lat: -33.0, lon: -70.8, w: 'POLPAICO' }], c = P.personalCopyAt(r, 0);
  assert.deepStrictEqual(c[0], { lat: -33.45, lon: -70.54, nm: 'SCTB (copia)' }); assert.ok(!P.official(c[0]));
  assert.strictEqual(P.personalCopyAt(c, 0), c); assert.strictEqual(P.personalCopyAt(r, 3)[3].nm, 'POLPAICO (copia)');
  assert.strictEqual(P.setCoordsAt(c, 0, -33.46, -70.55)[0].lat, -33.46);
});
t('límite de puntos', () => { let r = []; for (let k = 0; k < 205; k++) r = P.insertAt(r, { lat: -33, lon: -70 + k / 1000 }); assert.strictEqual(r.length, P.ROUTE_PTS_MAX); });

// ---------- historial ----------
t('deshacer devuelve el estado anterior, en orden', () => {
  const h = P.createHistory(3); let r = [A, B, C, D];
  h.push(r, 'Quitaste Uno'); r = P.removeAt(r, 1);
  h.push(r, 'Moviste Dos'); r = P.setCoordsAt(r, 1, -33.0, -70.0);
  assert.strictEqual(h.size, 2);
  let u = h.undo(); assert.strictEqual(u.text, 'Moviste Dos'); assert.strictEqual(u.pts[1].lat, -33.2);
  u = h.undo(); assert.strictEqual(u.text, 'Quitaste Uno'); assert.deepStrictEqual(u.pts.map(p => P.label(p)), ['SCTB', 'Uno', 'Dos', 'SCVH']);
  assert.strictEqual(h.undo(), null);
  for (let k = 0; k < 6; k++) h.push([A], 'x' + k); assert.strictEqual(h.size, 3);       // máximo
  r = [A]; h.clear(); assert.strictEqual(h.size, 0);
});
t('el historial guarda datos extra de la ruta', () => { const h = P.createHistory(); h.push([A], 'x', { id: 'r1', nm: 'Vuelta' }); const e = h.undo(); assert.deepStrictEqual(e.extra, { id: 'r1', nm: 'Vuelta' }); h.push([A], 'y'); assert.strictEqual(h.undo().extra, null); });
t('el historial guarda copias, no referencias', () => { const h = P.createHistory(); const r = [{ ...B }]; h.push(r, 'a'); r[0].lat = 1; assert.strictEqual(h.peek().pts[0].lat, B.lat); });

// ---------- guardado verificado ----------
const memLS = () => { const m = {}; return { getItem: k => k in m ? m[k] : null, setItem: (k, v) => { m[k] = String(v); }, removeItem: k => { delete m[k]; }, _m: m }; };
t('el guardado se verifica leyendo de vuelta', () => {
  const ls = memLS(), s = P.createStore(ls);
  assert.strictEqual(s.set('a', { x: 1 }), true); assert.deepStrictEqual(s.get('a', null), { x: 1 }); assert.strictEqual(s.get('zz', 7), 7);
  ls.setItem('rota', '{no es json'); assert.strictEqual(s.get('rota', 'por defecto'), 'por defecto');
});
t('no hay "guardado" si el almacenamiento falla o no retiene el dato', () => {
  const lleno = { getItem: () => null, setItem: () => { throw new Error('QuotaExceededError'); }, removeItem() {} };
  assert.strictEqual(P.createStore(lleno).set('a', [1]), false);
  const mudo = { getItem: () => null, setItem: () => {}, removeItem() {} };      // acepta la escritura pero no guarda (modo privado)
  assert.strictEqual(P.createStore(mudo).set('a', [1]), false);
  const bloqueado = { getItem: () => { throw new Error('SecurityError'); }, setItem: () => { throw new Error('SecurityError'); } };
  assert.strictEqual(P.createStore(bloqueado).set('a', [1]), false); assert.strictEqual(P.createStore(bloqueado).get('a', 'd'), 'd');
});
t('la ruta se recupera exacta tras guardar y recargar', () => {
  const ls = memLS(), r = [A, { lat: -33.123456, lon: -70.987654, nm: 'Cerro Tres Orejas' }, { lat: -33.05, lon: -70.71, w: 'Túnel Chacabuco', c: true }, D];
  P.createStore(ls).set(P.KEYS.draft, r);
  const back = P.normalize(P.createStore(memLS()).get('x', []).concat(P.createStore(ls).get(P.KEYS.draft, [])));
  assert.deepStrictEqual(JSON.parse(JSON.stringify(back)), r);
});

// ---------- rutas guardadas ----------
t('guardar, actualizar, nombrar y duplicar rutas', () => {
  let list = []; const r = [A, B, D];
  let s = P.saveRoute(list, { nm: '  ', pts: r }); assert.ok(s.err && !s.item);
  s = P.saveRoute(list, { nm: 'Cordillera', pts: [] }); assert.ok(s.err);
  s = P.saveRoute(list, { nm: 'Cordillera', pts: r }, '2026-11-27T12:00:00Z'); assert.ok(s.item); list = s.list;
  assert.strictEqual(list.length, 1); assert.strictEqual(list[0].pts.length, 3); assert.strictEqual(list[0].mod, '2026-11-27T12:00:00Z');
  const id = list[0].id;
  s = P.saveRoute(list, { id, nm: 'Cordillera', pts: [A, B, C, D] }); list = s.list; assert.strictEqual(list.length, 1); assert.strictEqual(list[0].pts.length, 4); assert.strictEqual(list[0].id, id);
  s = P.saveRoute(list, { nm: 'cordillera', pts: r }); assert.match(s.err, /Ya tienes/); assert.strictEqual(s.dupId, id);
  s = P.saveRoute(list, { nm: 'Costa', pts: r }); list = s.list; assert.deepStrictEqual(list.map(x => x.nm), ['Costa', 'Cordillera']);
  let d = P.duplicateRoute(list, id); list = d.list; assert.strictEqual(d.item.nm, 'Cordillera (copia)'); assert.strictEqual(list.length, 3);
  d = P.duplicateRoute(list, id); list = d.list; assert.strictEqual(d.item.nm, 'Cordillera (copia) 2');
  d.item.pts[0].lat = 0; assert.notStrictEqual(list.find(x => x.id === id).pts[0].lat, 0);
  let rn = P.renameRoute(list, id, 'Costa'); assert.match(rn.err, /Ya tienes/);
  rn = P.renameRoute(list, id, 'Los Andes'); assert.strictEqual(rn.list.find(x => x.id === id).nm, 'Los Andes');
  assert.strictEqual(P.deleteRoute(list, id).length, 3); assert.strictEqual(P.deleteRoute(list, 'no').length, 4);
});
t('lectura de rutas guardadas con datos dañados', () => {
  const l = P.savedList([{ id: 'a', nm: 'Ok', pts: [A, { lat: 'x' }] }, { id: 'a', nm: 'Repetida', pts: [] }, { nm: '', pts: [A] }, null, 'x', { id: '<mal>', nm: 'Id raro', pts: [A] }]);
  assert.deepStrictEqual(l.map(x => x.nm), ['Ok', 'Id raro']); assert.strictEqual(l[0].pts.length, 1); assert.ok(/^[A-Za-z0-9_-]+$/.test(l[1].id));
  assert.deepStrictEqual(P.savedList(null), []); assert.deepStrictEqual(P.savedList({ items: [{ id: 'q', nm: 'W', pts: [A] }] }).map(x => x.id), ['q']);
});

// ---------- waypoints propios ----------
t('biblioteca de waypoints: crear, nombrar, editar, quitar', () => {
  let lib = [];
  let a = P.addWpt(lib, { nm: '', lat: -33, lon: -70 }); assert.match(a.err, /nombre/);
  a = P.addWpt(lib, { nm: 'Cerro Tres Orejas', lat: -33.0912345, lon: -70.6812345 }); lib = a.list; assert.strictEqual(a.item.lat, -33.09123);
  a = P.addWpt(lib, { nm: 'cerro tres orejas', lat: -33, lon: -70 }); assert.match(a.err, /Ya tienes/);
  a = P.addWpt(lib, { nm: 'Punto sin coordenadas', lat: 999, lon: 0 }); assert.ok(a.err);
  a = P.addWpt(lib, { nm: 'Cancha', lat: -33.2, lon: -70.7 }); lib = a.list; assert.deepStrictEqual(lib.map(w => w.nm), ['Cancha', 'Cerro Tres Orejas']);
  const id = lib[1].id;
  let e = P.editWpt(lib, id, { nm: 'Tres Orejas', lat: -33.1, lon: -70.69 }); assert.ok(!e.err); assert.strictEqual(e.list[1].nm, 'Tres Orejas'); assert.strictEqual(e.list[1].lat, -33.1);
  assert.match(P.editWpt(lib, id, { nm: 'Cancha' }).err, /Ya tienes/); assert.ok(P.editWpt(lib, id, { lat: 100 }).err); assert.ok(P.editWpt(lib, 'no', { nm: 'x' }).err);
  assert.strictEqual(P.findNear(lib, -33.0912, -70.6812).nm, 'Cerro Tres Orejas'); assert.strictEqual(P.findNear(lib, -33.2, -70.5), null);
  assert.deepStrictEqual(P.wptToPoint(lib[1]), { lat: -33.09123, lon: -70.68123, nm: 'Cerro Tres Orejas', id });
  assert.strictEqual(P.removeWpt(lib, id).length, 1);
  assert.strictEqual(P.point(P.wptToPoint(lib[1])).id, id);                // el vínculo con la biblioteca sobrevive a normalizar
});

// ---------- respaldo ----------
t('exportar e importar devuelve lo mismo', () => {
  const lib = P.addWpt([], { nm: 'Cancha Colina', lat: -33.2, lon: -70.7 }).list, saved = P.saveRoute([], { nm: 'Vuelta', pts: [A, B, D] }).list;
  const js = JSON.stringify(P.exportData({ draft: [A, C, D], saved, lib, now: '2026-11-27T10:00:00Z' }));
  const r = P.parseImport(js);
  assert.ok(r.ok, r.err); assert.deepStrictEqual(r.resumen, { ruta: 3, rutas: 1, waypoints: 1, omitidos: 0 });
  assert.deepStrictEqual(JSON.parse(JSON.stringify(r.data.waypoints)), lib); assert.deepStrictEqual(JSON.parse(JSON.stringify(r.data.rutas)), JSON.parse(JSON.stringify(saved)));
});
t('el respaldo se valida antes de usarlo', () => {
  const bad = (txt, re) => { const r = P.parseImport(txt); assert.strictEqual(r.ok, false); assert.match(r.err, re, r.err); };
  bad('', /vacío/); bad('{no', /JSON/); bad('[]', /respaldo/); bad('{"app":"otra"}', /respaldo/);
  bad(JSON.stringify({ app: 'c172-smart', tipo: 'respaldo', version: 9 }), /versión/);
  bad(JSON.stringify({ app: 'c172-smart', tipo: 'respaldo', version: 1, rutas: [{ nm: '', pts: [] }], waypoints: [{ lat: 'a' }] }), /ni waypoints válidos/);
  bad('x'.repeat(3 * 1024 * 1024), /grande/);
  const ok = P.parseImport(JSON.stringify({ app: 'c172-smart', tipo: 'respaldo', version: 1, rutas: [{ id: 'r1', nm: 'Buena', pts: [A, B] }, { nm: 'Mala' }], waypoints: [{ nm: 'W', lat: 1, lon: 2, extra: '<script>' }, { nm: 'Sin lat' }], ruta: [A, { lat: 500 }], hack: { __proto__: { polluted: 1 } } }));
  assert.ok(ok.ok); assert.deepStrictEqual(ok.resumen, { ruta: 1, rutas: 1, waypoints: 1, omitidos: 3 }); assert.strictEqual(ok.data.waypoints[0].extra, undefined); assert.strictEqual({}.polluted, undefined);
});
t('importar suma sin pisar lo que ya hay', () => {
  const cur = { rutas: P.saveRoute([], { nm: 'Vuelta', pts: [A, B] }).list, waypoints: P.addWpt([], { nm: 'Cancha', lat: -33.2, lon: -70.7 }).list };
  const data = { ruta: [], rutas: P.savedList([{ id: 'otra', nm: 'Vuelta', pts: [A, C, D] }, { id: cur.rutas[0].id, nm: 'Vuelta', pts: [A, B] }, { id: 'n3', nm: 'Nueva', pts: [A, D] }]), waypoints: P.wptList([{ id: 'w9', nm: 'Cancha', lat: -33.5, lon: -70.5 }, { id: 'w10', nm: 'Cerro', lat: -33.6, lon: -70.4 }]) };
  const m = P.mergeImport(cur, data);
  assert.strictEqual(m.agregadas, 2); assert.strictEqual(m.agregados, 2); assert.strictEqual(m.renombrados, 2);
  assert.deepStrictEqual(m.rutas.map(r => r.nm).sort(), ['Nueva', 'Vuelta', 'Vuelta (importada)']); assert.deepStrictEqual(m.waypoints.map(w => w.nm).sort(), ['Cancha', 'Cancha (importado)', 'Cerro']);
  assert.strictEqual(cur.rutas.length, 1); assert.strictEqual(P.mergeImport(m, data).agregadas + P.mergeImport(m, data).agregados >= 0, true);
});

// ---------- datos de los procedimientos visuales ----------
t('procedimientos SCPD/SCVH: datos coherentes', () => {
  const d = JSON.parse(fs.readFileSync('./data/procedimientos.json', 'utf8'));
  assert.strictEqual(Object.keys(d.fijos).length, 8); assert.strictEqual(d.zonas.length, 7); assert.strictEqual(d.procs.length, 12);
  for (const [k, f] of Object.entries(d.fijos)) { assert.ok(f.calc === true, k + ' calculado'); assert.ok(f.lat < -32.9 && f.lat > -33.3 && f.lon < -70.5 && f.lon > -70.95, k + ' dentro del valle de Colina'); assert.ok(f.desde.SCPD && f.desde.SCVH); }
  for (const p of d.procs) for (const k of p.pts) assert.ok(k[0] === '@' ? d.ads[k.slice(1)] : d.fijos[k], p.id + ' ' + k);
  for (const z of d.zonas) { assert.ok(z.r.length >= 4); for (const q of z.r) { assert.ok(okLat(q[0]) && okLon(q[1])); } }
  function okLat(v) { return v < -32.9 && v > -33.2; } function okLon(v) { return v < -70.5 && v > -70.95; }
  const R = require('./ruta.js'), arp = d.ads.SCPD.arp;
  near(arp[0], -33.1174, 1e-3); near(arp[1], -70.6838, 1e-3);
  const z = d.zonas.find(x => x.id === 'ZI-A'); assert.deepStrictEqual(z.r[0], [-32.94417, -70.8075]);            // 32°56′39″S 70°48′27″W, punto 1 del AIP
  assert.ok(R.inv({ lat: arp[0], lon: arp[1] }, { lat: d.fijos['3OR'].lat, lon: d.fijos['3OR'].lon }).nm < 4);
});

// ---------- inicio de la ruta: origen, destino, alternos, recientes, waypoints sin guardar ----------
const AD1 = { lat: -33.45694, lon: -70.54722, i: 'SCTB', n: 'Eulogio Sánchez' }, AD2 = { lat: -33.3803, lon: -70.5436, i: 'SCLC', n: 'Municipal de Vitacura' }, AD3 = { lat: -41.4389, lon: -73.0940, i: 'SCTE', n: 'El Tepual' };
t('setEnds: ruta vacía crea origen y destino', () => {
  const r = P.setEnds([], AD1, AD2); assert.strictEqual(r.length, 2); assert.strictEqual(r[0].i, 'SCTB'); assert.strictEqual(r[1].i, 'SCLC');
  assert.deepStrictEqual(P.setEnds([], AD1, null).map(p => p.i), ['SCTB']);
});
t('setEnds: conserva los waypoints intermedios', () => {
  const w1 = { lat: -33.42, lon: -70.52, nm: 'Cerro A' }, w2 = { lat: -33.40, lon: -70.50, w: 'Punto B' };
  const base = P.normalize([AD1, w1, w2, AD2]), r = P.setEnds(base, null, AD3);
  assert.deepStrictEqual(r.map(p => p.i || p.nm || p.w), ['SCTB', 'Cerro A', 'Punto B', 'SCTE']);
  const r2 = P.setEnds(base, AD3, AD1); assert.deepStrictEqual(r2.map(p => p.i || p.nm || p.w), ['SCTE', 'Cerro A', 'Punto B', 'SCTB']);
  assert.strictEqual(base.length, 4, 'la ruta original no se modifica');
});
t('setEnds: un solo punto y sin cambios', () => {
  const one = P.normalize([AD1]); assert.deepStrictEqual(P.setEnds(one, null, AD2).map(p => p.i), ['SCTB', 'SCLC']);
  assert.deepStrictEqual(P.setEnds(one, AD3, AD2).map(p => p.i), ['SCTE', 'SCLC']);
  const two = P.normalize([AD1, AD2]); assert.strictEqual(P.setEnds(two, AD1, AD2), two, 'igual = la misma ruta');
  assert.strictEqual(P.setEnds(two, { lat: 999, lon: 0 }, null), two, 'un punto inválido no cambia nada');
});
t('farthest: el alterno más lejano del destino', () => {
  const alt1 = { lat: -33.39, lon: -70.79, i: 'SCEL' }, alt2 = { lat: -34.17, lon: -70.78, i: 'SCRG' };
  assert.strictEqual(P.farthest(AD2, [alt1, alt2]).i, 'SCRG'); assert.strictEqual(P.farthest(AD2, [alt1]).i, 'SCEL');
  assert.strictEqual(P.farthest(AD2, []), null); assert.strictEqual(P.farthest(AD2, [{ lat: 'x' }, alt1]).i, 'SCEL');
});
t('aeródromos recientes: orden, sin repetir, máximo y datos malos', () => {
  let l = []; ['SCTB', 'scel', 'SCSE', 'SCTB'].forEach(c => { l = P.pushRecent(l, c); });
  assert.deepStrictEqual(l, ['SCTB', 'SCSE', 'SCEL']);
  for (let k = 0; k < 10; k++) l = P.pushRecent(l, 'SC' + String.fromCharCode(65 + k) + 'A');
  assert.strictEqual(l.length, P.RECENT_MAX); assert.strictEqual(l[0], 'SCJA');
  assert.deepStrictEqual(P.pushRecent(['SCTB'], '<script>'), ['SCTB']); assert.deepStrictEqual(P.cleanRecent('x'), []); assert.deepStrictEqual(P.cleanRecent(['scl', 'scl', 7, '', 'SCTB']), ['SCL', 'SCTB']);
});
t('unsavedIdx: solo los puntos propios que no están en la biblioteca', () => {
  const lib = [{ id: 'wAAA', nm: 'Cancha de Colina', lat: -33.2, lon: -70.67 }];
  const r = P.normalize([AD1, { lat: -33.2, lon: -70.67, nm: 'Cancha de Colina', id: 'wAAA' }, { lat: -33.3, lon: -70.6 }, { lat: -33.31, lon: -70.61, nm: 'Sin guardar', id: 'wZZZ' }, { lat: -33.4, lon: -70.55, w: 'Punto B' }, AD2]);
  assert.deepStrictEqual(P.unsavedIdx(r, lib), [2, 3], 'sin id y con id que ya no existe en la biblioteca');
  assert.deepStrictEqual(P.unsavedIdx(r, []), [1, 2, 3]); assert.deepStrictEqual(P.unsavedIdx([], lib), []);
});

// ---------- salida: pista, altitud de viraje y primer tramo ----------
const RUTA = require('./ruta.js');
t('salida: validación de pista y altitud', () => {
  assert.deepStrictEqual(P.depClean({ rwy: '19', alt: 3000 }), { rwy: '19', alt: 3000 });
  assert.deepStrictEqual(P.depClean({ rwy: '17l', alt: '2.600' }), { rwy: '17L', alt: 2600 }, '«2.600» es dos mil seiscientos');
  assert.deepStrictEqual(P.depClean({ rwy: '17L', alt: 'abc' }), { rwy: '17L' }, 'una altitud ilegible se descarta y la pista queda');
  assert.deepStrictEqual(P.depClean({ rwy: '26', alt: '3200' }), { rwy: '26', alt: 3200 });
  assert.strictEqual(P.depClean({ rwy: '37', alt: -5 }), null); assert.strictEqual(P.depClean({ rwy: '00' }), null); assert.strictEqual(P.depClean({ alt: 99999 }), null);
  assert.strictEqual(P.depClean(null), null); assert.strictEqual(P.depClean('x'), null);
  assert.strictEqual(P.depReady({ rwy: '19', alt: 3000 }), true); assert.strictEqual(P.depReady({ rwy: '19' }), false); assert.strictEqual(P.depReady({ alt: 3000 }), false);
});
t('salida: rumbo magnético de la pista', () => {
  assert.strictEqual(P.rwyMag('19'), 190); assert.strictEqual(P.rwyMag('26'), 260); assert.strictEqual(P.rwyMag('01'), 10); assert.strictEqual(P.rwyMag('36'), 360); assert.strictEqual(P.rwyMag('17L'), 170); assert.strictEqual(P.rwyMag('xx'), null);
});
t('salida: solo un aeródromo la lleva y se conserva al guardar, cambiar el destino o el mismo origen', () => {
  const r = P.normalize([AD1, { lat: -33.4, lon: -70.6, nm: 'Estadio' }, AD2]);
  const d = P.setDepAt(r, { rwy: '19', alt: 3000 });
  assert.deepStrictEqual(d[0].dep, { rwy: '19', alt: 3000 }); assert.strictEqual(r[0].dep, undefined, 'la ruta original no cambia');
  assert.strictEqual(P.setDepAt(d, { rwy: '19', alt: 3000 }), d, 'igual = la misma ruta');
  assert.strictEqual(P.setDepAt(d, null)[0].dep, undefined); assert.strictEqual(P.setDepAt(r, null), r);
  const sinAd = P.normalize([{ lat: -33.4, lon: -70.6, nm: 'Cancha' }, AD2]); assert.strictEqual(P.setDepAt(sinAd, { rwy: '19', alt: 3000 }), sinAd, 'un waypoint propio no tiene pistas');
  assert.deepStrictEqual(P.normalize(JSON.parse(JSON.stringify(d)))[0].dep, { rwy: '19', alt: 3000 }, 'sobrevive al guardado');
  assert.strictEqual(P.normalize([{ ...AD1, dep: { rwy: 'zz', alt: 'x' } }])[0].dep, undefined, 'datos malos no pasan');
  assert.strictEqual(P.setEnds(d, AD1, AD3)[0].dep.rwy, '19', 'mismo origen: conserva la salida');
  assert.strictEqual(P.setEnds(d, AD3, null)[0].dep, undefined, 'otro origen: sin salida');
  assert.strictEqual(P.reverse(d)[2].dep, undefined, 'al invertir, el nuevo destino no arrastra la salida');
  assert.strictEqual(P.sameRoute(r, d), false, 'un cambio de salida es un cambio de la ruta (deshacer)');
});
t('salida: el primer tramo parte del punto donde termina el ascenso', () => {
  // SCTB, pista 19 (190°M), declinación 0,9° E, 1,2 NM de ascenso hasta la altitud de viraje
  const o = P.normalize([AD1])[0], w = { lat: -33.4647, lon: -70.6097, nm: 'Estadio Nacional' };
  const base = P.normalize([AD1, w, AD2]);
  const dep = P.setDepAt(base, { rwy: '19', alt: 2600 });
  const sin = RUTA.legsOf(dep);                                   // sin ascenso calculado: directo desde el aeródromo
  assert.strictEqual(sin[0].co, undefined); near(sin[0].tc, RUTA.inv(o, w).brg, 1e-9);
  assert.strictEqual(P.withClimbOut(dep, () => null, 0.9), dep, 'sin dato de ascenso no se cambia nada');
  assert.strictEqual(P.withClimbOut(base, () => 1.2, 0.9), base, 'sin salida definida no se cambia nada');
  const soloPista = P.setDepAt(base, { rwy: '19' }); assert.strictEqual(P.withClimbOut(soloPista, () => 1.2, 0.9), soloPista, 'falta la altitud: no se calcula');
  const x = P.withClimbOut(dep, (p, d) => { assert.strictEqual(p.i, 'SCTB'); assert.strictEqual(d.alt, 2600); return 1.2; }, 0.9);
  near(x[0].dep.hdg, 190.9, 1e-9); assert.strictEqual(x[0].dep.dc, 1.2); assert.strictEqual(dep[0].dep.dc, undefined, 'no modifica la ruta guardada');
  const L = RUTA.legsOf(x);
  assert.ok(L[0].co, 'hay punto de viraje'); near(RUTA.inv(o, L[0].co).nm, 1.2, 1e-6); near(RUTA.inv(o, L[0].co).brg, 190.9, 1e-4);
  near(L[0].tc, RUTA.inv(L[0].co, w).brg, 1e-9); near(L[0].nm, 1.2 + RUTA.inv(L[0].co, w).nm, 1e-9);
  assert.ok(Math.abs(L[0].tc - sin[0].tc) > 1, 'el rumbo cambia respecto del directo desde el aeródromo');
  assert.strictEqual(L.length, sin.length); near(L[1].tc, sin[1].tc, 1e-9);                 // el resto de los tramos no cambia
  const pl = RUTA.plan(x, { tas: 110, gph: 8, climb: { min: 5, gal: 0.6, nm: 6 }, taxi: 1, resMin: 30, wdir: 0, wspd: 0, vari: 0.9 });
  near(pl.legs[0].tc, L[0].tc, 1e-9); near(pl.legs[0].nm, L[0].nm, 1e-9); near(pl.nm, L[0].nm + L[1].nm, 1e-9);
});
t('salida: textos del AIP → pista y altitud de viraje (sin inventar)', () => {
  const { extraer } = require('./db/dep_rv.cjs');
  assert.deepStrictEqual(extraer('DEP RWY 19 ASC en RWY HDG hasta 3.000 FT AMSL, viraje derecha para cruzar por el Este del Estadio Nacional a 4.000 FT AMSL'), { rwy: '19', alt: 3000 });
  assert.deepStrictEqual(extraer('DEP RWY 26 ASC a 3500 FT AMSL DCT costado Norweste Cerro San Cristóbal, posterior ASC a 4.000 FT'), { rwy: '26', alt: 3500 });
  assert.deepStrictEqual(extraer('DEP RWY 26, ASC hasta 3200 FT AMSL, viraje izquierda ASC hasta 4000 FT QNH SCTB'), { rwy: '26', alt: 3200 });
  assert.deepStrictEqual(extraer('DEP RWY 19 hasta cuadra Weste Quebrada de Macul, en ASC 4.000 FT DCT ladera Este Cerro Las Cabras'), { rwy: '19' }, 'una altitud más adelante en la ruta no es la de viraje');
  assert.deepStrictEqual(extraer('DEP RWY 19 viraje izquierda ASC rumbo norte directo a Cerro Colocalán FL 105'), { rwy: '19' });
  assert.strictEqual(extraer('Utilizando canales de Salida al Norte hasta Cerro San Cristóbal a 4000 FT AMSL'), null);
  const rv = JSON.parse(fs.readFileSync('./data/rutas_visuales.json', 'utf8')).rutas; let con = 0;
  for (const r of rv) {
    assert.deepStrictEqual(r.dep || null, r.tp === 'S' ? extraer(r.texto) : null, r.id + ': la salida sale del texto publicado y de nada más');
    if (r.dep) { con++; assert.ok(r.texto.includes('DEP RWY ' + r.dep.rwy), r.id); if (r.dep.alt) assert.ok(/\d[.]?\d{3} ?FT/.test(r.texto) && r.texto.replace(/\./g, '').includes(r.dep.alt + ' FT'), r.id + ': la altitud está en el texto'); }
  }
  assert.ok(con >= 9, 'hay salidas con pista publicada');
  assert.deepStrictEqual(rv.find(r => r.id === 'RV05').dep, { rwy: '19', alt: 3000 }); assert.deepStrictEqual(rv.find(r => r.id === 'RV02').dep, { rwy: '19', alt: 2600 });
});

console.log(process.exitCode ? 'test-plan: HAY FALLAS' : `test-plan: ${n} pruebas OK`);
