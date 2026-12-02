'use strict';
// Pruebas de calculadoras.js: conversiones, descenso, planeo, tiempo y distancia con GS.
const assert = require('assert');
const C = require('./calculadoras.js');
let n = 0;
const t = (name, fn) => { try { fn(); n++; } catch (e) { console.error('FALLA:', name, '\n  ', e.message); process.exitCode = 1; } };
const near = (a, b, e = 1e-6) => assert.ok(Math.abs(a - b) <= e, `${a} ≉ ${b}`);

t('constantes exactas', () => {
  near(C.FT_M, 0.3048); near(C.NM_KM, 1.852); near(C.MI_KM, 1.609344); near(C.GAL_L, 3.785411784); near(C.LB_KG, 0.45359237);
  near(C.NM_FT, 6076.11549, 1e-4);
});
t('pies a metros', () => { near(1000 * C.FT_M, 304.8); near(1 / C.FT_M, 3.280839895, 1e-8); });
t('millas a km', () => { near(10 * C.NM_KM, 18.52); near(10 * C.NM_KM / C.MI_KM, 11.5078, 1e-4); });
t('combustible: libras y kilos con la densidad del avión', () => {
  const u = C.combustible(6);
  near(u.l, 3.785411784); near(u.lb, 6); near(u.kg, 6 * 0.45359237);
  near(40 * u.l, 151.4164, 1e-4); near(40 * u.lb, 240); near(40 * u.kg, 108.862, 1e-3);
});
t('pendiente de 3°', () => { near(C.pendiente(3), 318.4, 0.1); near(C.pendiente(0), 0); });
t('descenso a 3°: 5000 ft → 1000 ft a 90 kt', () => {
  const r = C.descenso({ desde: 5000, hasta: 1000, gs: 90, grados: 3 });
  near(r.dh, 4000); near(r.nm, 4000 / C.pendiente(3)); near(r.nm, 12.56, 0.01);
  near(r.rod, 90 * C.pendiente(3) / 60); near(r.rod, 477.6, 0.1);
  near(r.min, r.nm / 90 * 60); near(r.min, 8.37, 0.01);
  near(r.min * r.rod, r.dh, 1e-6);          // tiempo × razón = altitud que se pierde
});
t('descenso sin velocidad: solo distancia y pendiente', () => {
  const r = C.descenso({ desde: 3000, hasta: 0, gs: NaN, grados: 3 });
  assert.ok(r.nm > 9 && r.nm < 10); assert.strictEqual(r.rod, undefined); assert.strictEqual(r.min, undefined);
});
t('descenso inválido', () => {
  assert.strictEqual(C.descenso({ desde: 1000, hasta: 1000, gs: 90, grados: 3 }), null);
  assert.strictEqual(C.descenso({ desde: 1000, hasta: 2000, gs: 90, grados: 3 }), null);
  assert.strictEqual(C.descenso({ desde: NaN, hasta: 0, gs: 90, grados: 3 }), null);
  assert.strictEqual(C.descenso({ desde: 5000, hasta: 0, gs: 90, grados: 0 }), null);
  assert.strictEqual(C.descenso({ desde: 5000, hasta: 0, gs: 90, grados: 90 }), null);
});
t('planeo: alcance y razón son inversas', () => {
  const nm = C.alcance(6000, 9); near(nm, 6000 * 9 / C.NM_FT); near(nm, 8.887, 0.001);
  near(C.razon(6000, nm), 9);
  assert.strictEqual(C.alcance(0, 9), null); assert.strictEqual(C.alcance(6000, NaN), null); assert.strictEqual(C.razon(6000, -1), null);
});
t('tiempo con GS', () => {
  near(C.tiempo(120, 100), 72); near(C.tiempo(1, 60), 1);
  assert.strictEqual(C.tiempo(0, 100), null); assert.strictEqual(C.tiempo(50, 0), null); assert.strictEqual(C.tiempo(NaN, 100), null);
});
t('distancia con GS', () => {
  near(C.distancia(100, 72), 120); near(C.distancia(90, 30), 45);
  assert.strictEqual(C.distancia(100, 0), null); assert.strictEqual(C.distancia(-5, 30), null);
});
t('VIP: (altitud de inicio − (umbral + TCH)) ÷ (ángulo × 106)', () => {
  const r = C.vip({ umbral: 1000, inicio: 3000, tch: 50, grados: 3 });
  near(r.dh, 1950); near(r.pend, 318); near(r.nm, 1950 / 318); near(r.nm, 6.132, 0.001);
  assert.strictEqual(C.vip({ umbral: 0, inicio: 50, tch: 50, grados: 3 }), null);              // a la altura del TCH no hay distancia
  near(C.vip({ umbral: 500, inicio: 2000, tch: 50, grados: 4 }).nm, 1450 / 424);
  near(C.vip({ umbral: 500, inicio: 2000, tch: 50, grados: 3 }).nm, C.descenso({ desde: 2000, hasta: 550, gs: NaN, grados: 3 }).nm, 0.02);   // coincide con la senda exacta de 3°
  assert.strictEqual(C.vip({ umbral: 1000, inicio: 1040, tch: 50, grados: 3 }), null);
  assert.strictEqual(C.vip({ umbral: 1000, inicio: 3000, tch: -1, grados: 3 }), null);
  assert.strictEqual(C.vip({ umbral: 1000, inicio: 3000, tch: 50, grados: 0 }), null);
  assert.strictEqual(C.vip({ umbral: NaN, inicio: 3000, tch: 50, grados: 3 }), null);
  assert.strictEqual(C.vip({ umbral: 1000, inicio: 3000, tch: NaN, grados: 3 }), null);
});
t('tiempo y distancia son inversas', () => { near(C.distancia(105, C.tiempo(77, 105)), 77); });

console.log(process.exitCode ? 'HAY FALLAS' : `OK: ${n} pruebas de calculadoras.`);
