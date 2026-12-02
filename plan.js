'use strict';
// Planificación de rutas: funciones puras, sin DOM ni mapa (se prueban en Node con test-plan.cjs y se usan en mapa.js).
// Puntos de la ruta, lectura y escritura de coordenadas, posiciones de inserción, historial para deshacer,
// guardado verificado en el dispositivo, rutas guardadas, biblioteca de waypoints y respaldo en JSON.
(function (root) {
  const NAME_MAX = 40, AD_NAME_MAX = 80, ROUTE_PTS_MAX = 200, ROUTES_MAX = 200, WPTS_MAX = 2000, FILE_MAX = 2 * 1024 * 1024;
  const R_NM = 3440.065, D2R = Math.PI / 180;
  const KEYS = { draft: 'c172smart.ruta', meta: 'c172smart.ruta.meta', saved: 'c172smart.rutas', lib: 'c172smart.puntos' };

  // ---------- texto y números ----------
  const CTRL = new RegExp('[\\u0000-\\u001f\\u007f\\u200b-\\u200f\\u2028\\u2029]', 'g');
  const clean = (s, max = NAME_MAX) => String(s == null ? '' : s).replace(CTRL, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
  const num = v => typeof v === 'number' ? v : (typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN);
  const round5 = v => Math.round(v * 1e5) / 1e5;
  const okLat = v => Number.isFinite(v) && v >= -90 && v <= 90;
  const okLon = v => Number.isFinite(v) && v >= -180 && v <= 180;
  function uid(prefix = 'x') { return prefix + Date.now().toString(36).slice(-5) + Math.random().toString(36).slice(2, 7); }
  const idOk = s => typeof s === 'string' && /^[A-Za-z0-9_-]{1,40}$/.test(s);
  function distNm(a, b) {
    const f1 = a.lat * D2R, f2 = b.lat * D2R, dl = (b.lon - a.lon) * D2R;
    const h = Math.sin((f2 - f1) / 2) ** 2 + Math.cos(f1) * Math.cos(f2) * Math.sin(dl / 2) ** 2;
    return 2 * R_NM * Math.asin(Math.min(1, Math.sqrt(h)));
  }

  // ---------- puntos de la ruta ----------
  // {lat, lon} y, según el tipo: i + n (aeródromo del AIP), w (punto publicado en el AIP; c = posición calculada),
  // nm (nombre del punto propio), id (waypoint de la biblioteca del que viene).
  // ---------- salida: pista y altitud de viraje ----------
  // El origen puede llevar dep = { rwy: '19', alt: 3000 }: sale por el rumbo de la pista hasta alcanzar alt (ft) y desde ahí va directo al primer punto.
  const RWY_RE = /^(0[1-9]|[12]\d|3[0-6])[LRC]?$/;
  const ALT_MAX = 20000;
  function depClean(d) {
    if (!d || typeof d !== 'object') return null;
    const rwy = String(d.rwy == null ? '' : d.rwy).toUpperCase().trim();
    const alt = num(typeof d.alt === 'string' ? d.alt.trim().replace(/^(\d{1,2})\.(\d{3})$/, '$1$2') : d.alt);     // «2.600» es dos mil seiscientos (punto de miles)
    const out = {};
    if (RWY_RE.test(rwy)) out.rwy = rwy;
    if (Number.isFinite(alt) && alt > 0 && alt <= ALT_MAX) out.alt = Math.round(alt);
    return out.rwy || out.alt ? out : null;
  }
  const depReady = d => !!(d && d.rwy && d.alt > 0);
  // Rumbo magnético de la pista: su número por diez (pista 19 → 190°; 36 → 360°)
  const rwyMag = rwy => RWY_RE.test(String(rwy)) ? (parseInt(String(rwy), 10) * 10) % 360 || 360 : null;
  function point(p) {
    if (!p || typeof p !== 'object') return null;
    const lat = num(p.lat), lon = num(p.lon);
    if (!okLat(lat) || !okLon(lon)) return null;
    const out = { lat, lon };
    if (p.i && /^[A-Za-z0-9]{2,6}$/.test(String(p.i))) { out.i = String(p.i).toUpperCase(); out.n = clean(p.n, AD_NAME_MAX); const dp = depClean(p.dep); if (dp) out.dep = dp; }
    else if (p.w && clean(p.w, AD_NAME_MAX)) { out.w = clean(p.w, AD_NAME_MAX); if (p.c) out.c = true; }
    else if (p.nm && clean(p.nm)) out.nm = clean(p.nm);
    if (idOk(p.id) && !out.i && !out.w) out.id = p.id;
    return out;
  }
  function normalize(list, max = ROUTE_PTS_MAX) {
    const out = [];
    for (const p of Array.isArray(list) ? list : []) { const q = point(p); if (q) out.push(q); if (out.length >= max) break; }
    return out;
  }
  const clone = v => JSON.parse(JSON.stringify(v));
  const kind = p => p.i ? 'ad' : p.w ? (p.c ? 'calc' : 'pub') : 'user';
  const official = p => kind(p) !== 'user';            // sus coordenadas no se editan; se puede crear una copia propia
  const label = (p, i) => p.i || p.w || p.nm || ('P' + ((i == null ? 0 : i) + 1));
  const role = (n, i) => n <= 1 || i === 0 ? 'origen' : i === n - 1 ? 'destino' : 'intermedio';
  const ROLE_TXT = { origen: 'Origen', intermedio: 'Intermedio', destino: 'Destino' };
  const roleText = (n, i) => ROLE_TXT[role(n, i)];

  // Posiciones donde puede quedar un punto nuevo. Nunca cambia el destino sin que se pida de forma explícita.
  // sel = índice del punto seleccionado en la lista (o null). Devuelve [{id, idx, text}], la primera es la recomendada.
  function slots(route, sel) {
    const n = route.length, out = [], add = (id, idx, text) => { if (!out.some(o => o.idx === idx)) out.push({ id, idx, text }); };
    const L = i => label(route[i], i);
    if (n === 0) return [{ id: 'origin', idx: 0, text: 'Origen de la ruta' }];
    if (n === 1) { add('dest', 1, 'Destino de la ruta'); add('origin', 0, `Antes de ${L(0)}: nuevo origen`); return out; }
    add('before-dest', n - 1, `Antes del destino (${L(n - 1)})`);
    if (sel != null && sel >= 0 && sel < n - 1) add('after-sel', sel + 1, `Después del punto ${sel + 1} (${L(sel)})`);
    if (sel != null && sel === n - 1) add('new-dest', n, `Después de ${L(n - 1)}: pasa a ser el nuevo destino`);
    if (!out.some(o => o.id === 'new-dest')) add('new-dest', n, `Al final: pasa a ser el nuevo destino (hoy es ${L(n - 1)})`);
    if (!out.some(o => o.idx === 0)) add('new-origin', 0, `Al inicio: pasa a ser el nuevo origen (hoy es ${L(0)})`);
    return out;
  }
  // Cómo queda el punto al insertarlo en idx: «Punto 3 de 5 · Intermedio»
  const placeText = (route, idx) => `Punto ${idx + 1} de ${route.length + 1} · ${roleText(route.length + 1, idx)}`;

  // Operaciones: devuelven una ruta nueva; si no hacen nada devuelven la misma ruta recibida.
  const insertAt = (route, p, idx) => { const q = point(p); if (!q || route.length >= ROUTE_PTS_MAX) return route; const r = route.slice(); r.splice(Math.max(0, Math.min(route.length, idx == null ? route.length : idx)), 0, q); return r; };
  const removeAt = (route, i) => { if (i < 0 || i >= route.length) return route; const r = route.slice(); r.splice(i, 1); return r; };
  const moveTo = (route, from, to) => {
    if (from < 0 || from >= route.length || to < 0 || to >= route.length || from === to) return route;
    const r = route.slice(); const [p] = r.splice(from, 1); r.splice(to, 0, p); return r;
  };
  const reverse = route => route.slice().reverse().map(p => { if (!p.dep) return p; const { dep, ...q } = p; return q; });   // la salida es del origen: al invertir se pierde
  const renameAt = (route, i, name) => {
    const p = route[i], nm = clean(name);
    if (!p || official(p) || !nm) return route;
    const r = route.slice(); r[i] = { ...p, nm }; return r;
  };
  const setCoordsAt = (route, i, lat, lon) => {
    const p = route[i];
    if (!p || official(p) || !okLat(lat) || !okLon(lon)) return route;
    const r = route.slice(); r[i] = { ...p, lat: round5(lat), lon: round5(lon) }; return r;
  };
  // Copia propia de un punto oficial: pierde el vínculo con el AIP y sus coordenadas pasan a ser editables
  const personalCopyAt = (route, i) => {
    const p = route[i]; if (!p || !official(p)) return route;
    const r = route.slice(); r[i] = { lat: p.lat, lon: p.lon, nm: clean(label(p, i) + ' (copia)') }; return r;
  };
  const sameRoute = (a, b) => a.length === b.length && a.every((p, i) => JSON.stringify(p) === JSON.stringify(b[i]));

  // ---------- coordenadas ----------
  const FORMATS = 'Formatos válidos: -33.4569 -70.5472 · 33°27.4′S 070°32.8′W · 33°27′25″S 070°32′50″W · 332725S 0703250W';
  const bad = err => ({ ok: false, err });
  function dmsToDeg(nums, axis) {
    if (nums.length < 1 || nums.length > 3) return { err: 'Usa grados, minutos y segundos (como máximo tres números por coordenada).' };
    for (let k = 0; k < nums.length - 1; k++) if (!Number.isInteger(nums[k])) return { err: 'Solo el último número de cada coordenada puede llevar decimales.' };
    const [d, m = 0, s = 0] = nums;
    if (m >= 60) return { err: 'Los minutos deben ser menores de 60.' };
    if (s >= 60) return { err: 'Los segundos deben ser menores de 60.' };
    const v = d + m / 60 + s / 3600, max = axis === 'lat' ? 90 : 180;
    if (v > max) return { err: `${axis === 'lat' ? 'La latitud' : 'La longitud'} va de 0° a ${max}°.` };
    return { v };
  }
  function parseCoords(input) {
    if (typeof input !== 'string' || !input.trim()) return bad('Escribe la latitud y la longitud.');
    if (input.length > 80) return bad('El texto es demasiado largo.');
    const s = input.trim().toUpperCase().replace(/[º˚°]/g, '°').replace(/[’′‘´`]/g, "'").replace(/[”″“]/g, '"').replace(/'{2}/g, '"').replace(/[−–—]/g, '-').replace(/ /g, ' ');
    // compacto, como en el AIP y los planes de vuelo: 332725S0703250W, 3327S07032W, 33S070W
    let m = /^(\d{2}|\d{4}|\d{6}(?:\.\d+)?)\s*([NS])[\s,;\/]*(\d{3}|\d{5}|\d{7}(?:\.\d+)?)\s*([EWO])$/.exec(s);
    if (m) {
      const part = (str, dl) => { const n = [+str.slice(0, dl)]; if (str.length > dl) n.push(+str.slice(dl, dl + 2)); if (str.length > dl + 2) n.push(+str.slice(dl + 2)); return n; };
      const a = dmsToDeg(part(m[1], 2), 'lat'), b = dmsToDeg(part(m[3], 3), 'lon');
      if (a.err || b.err) return bad(a.err || b.err);
      return { ok: true, lat: round5(m[2] === 'S' ? -a.v : a.v), lon: round5(m[4] === 'E' ? b.v : -b.v), fmt: 'compacto' };
    }
    const letters = [...s.matchAll(/[NSEWO]/g)];
    if (letters.length) {
      if (letters.length !== 2) return bad('Indica un hemisferio por coordenada: N o S para la latitud, E u O (W) para la longitud.');
      if (/[^0-9.,°'"\sNSEWO;\/]/.test(s)) return bad(s.includes('-') ? 'Si indicas el hemisferio (N, S, E, O) no uses el signo menos.' : 'Hay caracteres que no corresponden a una coordenada.');
      const [l1, l2] = letters, head = s.slice(0, l1.index);
      let c1, c2;
      if (/\d/.test(head)) { c1 = head; c2 = s.slice(l1.index + 1, l2.index); if (s.slice(l2.index + 1).replace(/[\s,;\/]/g, '')) return bad('Sobra texto después de la longitud.'); }
      else { c1 = s.slice(l1.index + 1, l2.index); c2 = s.slice(l2.index + 1); }
      const axisOf = h => (h === 'N' || h === 'S') ? 'lat' : 'lon', a1 = axisOf(l1[0]), a2 = axisOf(l2[0]);
      if (a1 === a2) return bad('Falta una coordenada: indica una latitud (N o S) y una longitud (E u O).');
      const val = (c, h) => {
        const nums = (c.match(/\d+(?:[.,]\d+)?/g) || []).map(x => Number(x.replace(',', '.')));
        if (c.replace(/\d+(?:[.,]\d+)?/g, '').replace(/[°'"\s,;\/]/g, '')) return { err: 'Hay caracteres que no corresponden a una coordenada.' };
        if (!nums.length) return { err: 'Falta un número en una de las coordenadas.' };
        const r = dmsToDeg(nums, axisOf(h)); if (r.err) return r;
        return { v: (h === 'S' || h === 'W' || h === 'O') ? -r.v : r.v };
      };
      const v1 = val(c1, l1[0]), v2 = val(c2, l2[0]);
      if (v1.err || v2.err) return bad(v1.err || v2.err);
      const lat = a1 === 'lat' ? v1.v : v2.v, lon = a1 === 'lat' ? v2.v : v1.v;
      return { ok: true, lat: round5(lat), lon: round5(lon), fmt: /['"]/.test(s) ? 'gms' : /°\s*\d/.test(s) || /\d\s+\d+[.,]?\d*\s*[NSEWO]/.test(s) ? 'gm' : 'dec' };
    }
    // decimal con signo: «-33.4569 -70.5472», «-33.4569, -70.5472», «-33,4569 -70,5472»
    let parts;
    if (s.includes(';')) parts = s.split(';');
    else if (/^-?\d+[.,]\d+°?\s+-?\d+[.,]\d+°?$/.test(s)) parts = s.split(/\s+/);
    else if (s.includes(',')) parts = s.split(',');
    else parts = s.split(/[\s\/]+/);
    parts = parts.map(x => x.trim()).filter(Boolean);
    if (parts.length === 4 && s.includes(',') && !s.includes(';')) return bad('Con coma decimal separa las dos coordenadas con un espacio o un punto y coma. Mejor usa punto decimal: -33.4569, -70.5472.');
    if (parts.length !== 2) return bad(parts.length < 2 ? 'Falta una coordenada. Escribe latitud y longitud.' : 'Hay demasiados números. Para grados, minutos y segundos indica el hemisferio (N, S, E, O).');
    if (parts.some(x => !/^-?\d+(?:[.,]\d+)?°?$/.test(x))) return bad('No reconozco ese formato. ' + FORMATS);
    const lat = Number(parts[0].replace(',', '.').replace('°', '')), lon = Number(parts[1].replace(',', '.').replace('°', ''));
    if (!okLat(lat)) return bad(okLat(lon) && Math.abs(lat) <= 180 ? 'La latitud va primero y está entre −90° y 90°. ¿Invertiste el orden?' : 'La latitud debe estar entre −90° y 90°.');
    if (!okLon(lon)) return bad('La longitud debe estar entre −180° y 180°.');
    return { ok: true, lat: round5(lat), lon: round5(lon), fmt: 'dec' };
  }
  // Texto de una posición: 'dec' (-33.45694, -70.54722) · 'dm' (33°27,4′S 070°32,8′W) · 'dms' (33°27′25″S 070°32′50″W)
  function fmtCoords(p, style = 'dm') {
    if (style === 'dec') return `${p.lat.toFixed(5)}, ${p.lon.toFixed(5)}`;
    const one = (v, pos, neg, dw) => {
      const a = Math.abs(v), hem = v < 0 ? neg : pos;
      if (style === 'dms') {
        const t = Math.round(a * 3600), d = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), s = t % 60;
        return `${String(d).padStart(dw, '0')}°${String(m).padStart(2, '0')}′${String(s).padStart(2, '0')}″${hem}`;
      }
      const t = Math.round(a * 600), d = Math.floor(t / 600), m = (t - d * 600) / 10;
      return `${String(d).padStart(dw, '0')}°${m.toFixed(1).replace('.', ',').padStart(4, '0')}′${hem}`;
    };
    return one(p.lat, 'N', 'S', 2) + ' ' + one(p.lon, 'E', 'W', 3);
  }

  // ---------- historial para deshacer ----------
  function createHistory(max = 40) {
    const st = [];
    return {
      push(route, text, extra) { st.push({ text, pts: clone(route), extra: extra == null ? null : clone(extra) }); if (st.length > max) st.shift(); },
      undo() { return st.pop() || null; },
      peek() { return st.length ? st[st.length - 1] : null; },
      get size() { return st.length; },
      clear() { st.length = 0; },
    };
  }

  // ---------- guardado verificado en el dispositivo ----------
  // set() devuelve true solo si el dato quedó escrito y se lee igual: así «Guardado» nunca es una suposición.
  function createStore(ls) {
    return {
      get(k, d) { try { const v = ls.getItem(k); if (v == null) return d; const j = JSON.parse(v); return j == null ? d : j; } catch (e) { return d; } },
      set(k, v) { try { const s = JSON.stringify(v); ls.setItem(k, s); return ls.getItem(k) === s; } catch (e) { return false; } },
      remove(k) { try { ls.removeItem(k); return true; } catch (e) { return false; } },
    };
  }

  // ---------- rutas guardadas ----------
  function routeItem(r) {
    if (!r || typeof r !== 'object') return null;
    const pts = normalize(r.pts), nm = clean(r.nm);
    if (!nm || !pts.length) return null;
    return { id: idOk(r.id) ? r.id : uid('r'), nm, pts, mod: typeof r.mod === 'string' ? r.mod.slice(0, 30) : '' };
  }
  function savedList(raw) {
    const items = Array.isArray(raw) ? raw : raw && Array.isArray(raw.items) ? raw.items : [];
    const out = [], seen = new Set();
    for (const r of items) { const q = routeItem(r); if (q && !seen.has(q.id)) { seen.add(q.id); out.push(q); } if (out.length >= ROUTES_MAX) break; }
    return out;
  }
  const uniqueName = (list, base, key = 'nm') => {
    const b = clean(base) || 'Ruta'; const has = n => list.some(x => x[key].toLowerCase() === n.toLowerCase());
    if (!has(b)) return b;
    for (let k = 2; k < 1000; k++) { const n = clean(`${b} ${k}`); if (!has(n)) return n; }
    return b;
  };
  // Guarda la ruta actual: con id actualiza esa ruta; sin id (o con un id que ya no existe) crea una nueva.
  function saveRoute(list, { id, nm, pts }, now = new Date().toISOString()) {
    const name = clean(nm);
    if (!name) return { list, item: null, err: 'Ponle un nombre a la ruta.' };
    if (pts.length < 1) return { list, item: null, err: 'La ruta no tiene puntos.' };
    const dup = list.find(r => r.nm.toLowerCase() === name.toLowerCase() && r.id !== id);
    if (dup) return { list, item: null, err: `Ya tienes una ruta llamada «${dup.nm}».`, dupId: dup.id };
    const at = id ? list.findIndex(r => r.id === id) : -1;
    const item = { id: at >= 0 ? id : uid('r'), nm: name, pts: normalize(pts), mod: now };
    const next = list.slice(); if (at >= 0) next[at] = item; else next.unshift(item);
    return { list: next, item };
  }
  const deleteRoute = (list, id) => list.filter(r => r.id !== id);
  const renameRoute = (list, id, nm) => {
    const name = clean(nm), r = list.find(x => x.id === id);
    if (!r || !name) return { list, err: 'Escribe un nombre.' };
    if (list.some(x => x.id !== id && x.nm.toLowerCase() === name.toLowerCase())) return { list, err: `Ya tienes una ruta llamada «${name}».` };
    return { list: list.map(x => x.id === id ? { ...x, nm: name } : x) };
  };
  function duplicateRoute(list, id, now = new Date().toISOString()) {
    const r = list.find(x => x.id === id); if (!r) return { list, item: null };
    const item = { id: uid('r'), nm: uniqueName(list, r.nm + ' (copia)'), pts: clone(r.pts), mod: now };
    return { list: [item, ...list], item };
  }

  // ---------- biblioteca de waypoints propios ----------
  function wptItem(w) {
    if (!w || typeof w !== 'object') return null;
    const lat = num(w.lat), lon = num(w.lon), nm = clean(w.nm);
    if (!nm || !okLat(lat) || !okLon(lon)) return null;
    return { id: idOk(w.id) ? w.id : uid('w'), nm, lat, lon };
  }
  function wptList(raw) {
    const items = Array.isArray(raw) ? raw : raw && Array.isArray(raw.items) ? raw.items : [];
    const out = [], seen = new Set();
    for (const w of items) { const q = wptItem(w); if (q && !seen.has(q.id)) { seen.add(q.id); out.push(q); } if (out.length >= WPTS_MAX) break; }
    return out;
  }
  // Waypoint ya guardado en el mismo lugar (por defecto a menos de 0,02 NM, unos 37 m)
  const findNear = (list, lat, lon, nm = 0.02) => list.find(w => distNm(w, { lat, lon }) <= nm) || null;
  function addWpt(list, { nm, lat, lon }) {
    const name = clean(nm);
    if (!name) return { list, item: null, err: 'Ponle un nombre al waypoint.' };
    if (!okLat(lat) || !okLon(lon)) return { list, item: null, err: 'Coordenadas no válidas.' };
    if (list.length >= WPTS_MAX) return { list, item: null, err: 'Llegaste al máximo de waypoints guardados.' };
    const dup = list.find(w => w.nm.toLowerCase() === name.toLowerCase());
    if (dup) return { list, item: null, err: `Ya tienes un waypoint llamado «${dup.nm}».`, dupId: dup.id };
    const item = { id: uid('w'), nm: name, lat: round5(lat), lon: round5(lon) };
    return { list: [item, ...list], item };
  }
  function editWpt(list, id, ch) {
    const w = list.find(x => x.id === id); if (!w) return { list, err: 'No existe ese waypoint.' };
    const nm = ch.nm != null ? clean(ch.nm) : w.nm, lat = ch.lat != null ? ch.lat : w.lat, lon = ch.lon != null ? ch.lon : w.lon;
    if (!nm) return { list, err: 'Escribe un nombre.' };
    if (!okLat(lat) || !okLon(lon)) return { list, err: 'Coordenadas no válidas.' };
    if (list.some(x => x.id !== id && x.nm.toLowerCase() === nm.toLowerCase())) return { list, err: `Ya tienes un waypoint llamado «${nm}».` };
    return { list: list.map(x => x.id === id ? { ...x, nm, lat: round5(lat), lon: round5(lon) } : x) };
  }
  const removeWpt = (list, id) => list.filter(w => w.id !== id);
  // Punto de ruta a partir de un waypoint de la biblioteca (queda vinculado por id; si se renombra en la ruta, solo cambia ahí)
  const wptToPoint = w => ({ lat: w.lat, lon: w.lon, nm: w.nm, id: w.id });

  // ---------- inicio de la ruta: origen, destino y alternos ----------
  // Pone el origen y el destino sin tocar los puntos intermedios. Ruta vacía: crea [origen, destino]. Un solo punto: ese punto es el origen.
  // Un extremo en null/undefined se deja como está. Si nada cambia devuelve la misma ruta.
  function setEnds(route, orig, dest) {
    const o = orig ? point(orig) : null, d = dest ? point(dest) : null;
    if ((orig && !o) || (dest && !d)) return route;
    if (o && route[0] && route[0].dep && o.i && o.i === route[0].i && !o.dep) o.dep = route[0].dep;     // mismo origen: conserva su salida
    const n = route.length;
    let r;
    if (n < 2) r = [o || route[0], d].filter(Boolean);
    else r = [o || route[0], ...route.slice(1, -1), d || route[n - 1]];
    return sameRoute(r, route) ? route : r;
  }
  // Pone (o quita, con null) la salida del origen. Solo un aeródromo puede tenerla. Si nada cambia devuelve la misma ruta.
  function setDepAt(route, dep) {
    const p = route[0], d = depClean(dep);
    if (!p || !p.i) return route;
    if (JSON.stringify(d) === JSON.stringify(p.dep || null)) return route;
    const q = { ...p }; if (d) q.dep = d; else delete q.dep;
    return [q, ...route.slice(1)];
  }
  // Ruta con el ascenso inicial calculado en el origen: dep.hdg = rumbo verdadero de la pista, dep.dc = NM recorridas hasta la altitud de viraje.
  // climbNm(origen, dep) → NM (o null si no se puede calcular); vari = declinación en ° (E positivo). Sin salida completa devuelve la misma ruta.
  function withClimbOut(route, climbNm, vari) {
    const p = route[0];
    if (route.length < 2 || !p || !depReady(p.dep) || typeof climbNm !== 'function') return route;
    const dc = climbNm(p, p.dep), mag = rwyMag(p.dep.rwy);
    if (!(dc > 0.05) || mag == null) return route;
    const hdg = (((mag + (vari || 0)) % 360) + 360) % 360;
    return [{ ...p, dep: { ...p.dep, dc, hdg } }, ...route.slice(1)];
  }
  // Alterno más exigente: el que queda más lejos del destino (para ese se calcula el combustible). list = [{lat, lon, …}]
  function farthest(dest, list) {
    let best = null, bd = -1;
    for (const a of list || []) { if (!a || !okLat(a.lat) || !okLon(a.lon)) continue; const d = distNm(dest, a); if (d > bd) { bd = d; best = a; } }
    return best;
  }
  // Aeródromos elegidos hace poco: el más reciente primero, sin repetir
  const RECENT_MAX = 6, codeOk = c => /^[A-Z0-9]{2,6}$/.test(c);
  const cleanRecent = raw => [...new Set((Array.isArray(raw) ? raw : []).map(x => String(x).toUpperCase()).filter(codeOk))].slice(0, RECENT_MAX);
  const pushRecent = (list, code) => { const c = String(code == null ? '' : code).toUpperCase(); return codeOk(c) ? [c, ...cleanRecent(list).filter(x => x !== c)].slice(0, RECENT_MAX) : cleanRecent(list); };
  // Puntos propios de la ruta (sin aeródromo ni punto del AIP) que todavía no están en la biblioteca de waypoints: [índices]
  const unsavedIdx = (route, lib) => route.map((p, i) => ({ p, i })).filter(({ p }) => kind(p) === 'user' && !(p.id && (lib || []).some(w => w.id === p.id))).map(x => x.i);

  // ---------- respaldo en JSON ----------
  function exportData({ draft, saved, lib, now = new Date().toISOString() }) {
    return { app: 'c172-smart', tipo: 'respaldo', version: 1, generado: now, ruta: normalize(draft), rutas: savedList(saved), waypoints: wptList(lib) };
  }
  // Valida un archivo de respaldo antes de tocar nada. Devuelve {ok, data, resumen} o {ok:false, err}.
  function parseImport(text) {
    if (typeof text !== 'string' || !text.trim()) return { ok: false, err: 'El archivo está vacío.' };
    if (text.length > FILE_MAX) return { ok: false, err: 'El archivo es demasiado grande para ser un respaldo de la app.' };
    let j; try { j = JSON.parse(text); } catch (e) { return { ok: false, err: 'El archivo no es un JSON válido.' }; }
    if (!j || typeof j !== 'object' || Array.isArray(j) || j.app !== 'c172-smart' || j.tipo !== 'respaldo') return { ok: false, err: 'Este archivo no es un respaldo de C172 Smart.' };
    if (j.version !== 1) return { ok: false, err: 'La versión del respaldo no es compatible con esta app.' };
    const rawR = Array.isArray(j.rutas) ? j.rutas : [], rawW = Array.isArray(j.waypoints) ? j.waypoints : [], rawD = Array.isArray(j.ruta) ? j.ruta : [];
    const data = { ruta: normalize(rawD), rutas: savedList(rawR), waypoints: wptList(rawW) };
    const skipped = (rawR.length - data.rutas.length) + (rawW.length - data.waypoints.length) + (rawD.length - data.ruta.length);
    if (!data.ruta.length && !data.rutas.length && !data.waypoints.length) return { ok: false, err: 'El respaldo no contiene rutas ni waypoints válidos.' };
    return { ok: true, data, resumen: { ruta: data.ruta.length, rutas: data.rutas.length, waypoints: data.waypoints.length, omitidos: Math.max(0, skipped) } };
  }
  // Suma lo importado a lo que ya hay, sin pisar nada: si un nombre ya existe con otro contenido, el importado lleva «(importada)».
  function mergeImport(cur, data) {
    let rutas = cur.rutas.slice(), wpts = cur.waypoints.slice(), aR = 0, aW = 0, renamed = 0;
    for (const r of data.rutas) {
      const same = rutas.find(x => x.id === r.id);
      if (same && sameRoute(same.pts, r.pts) && same.nm === r.nm) continue;
      const item = { ...r, id: same || rutas.some(x => x.id === r.id) ? uid('r') : r.id };
      if (rutas.some(x => x.nm.toLowerCase() === item.nm.toLowerCase())) { item.nm = uniqueName(rutas, item.nm + ' (importada)'); renamed++; }
      rutas.unshift(item); aR++;
    }
    for (const w of data.waypoints) {
      if (wpts.some(x => x.id === w.id && x.lat === w.lat && x.lon === w.lon && x.nm === w.nm)) continue;
      const item = { ...w, id: wpts.some(x => x.id === w.id) ? uid('w') : w.id };
      if (wpts.some(x => x.nm.toLowerCase() === item.nm.toLowerCase())) { item.nm = uniqueName(wpts, item.nm + ' (importado)'); renamed++; }
      if (wpts.length >= WPTS_MAX) break;
      wpts.unshift(item); aW++;
    }
    return { rutas: rutas.slice(0, ROUTES_MAX), waypoints: wpts, agregadas: aR, agregados: aW, renombrados: renamed };
  }

  const api = {
    KEYS, NAME_MAX, ROUTE_PTS_MAX, FORMATS, clean, uid, distNm,
    point, normalize, kind, official, label, role, roleText, slots, placeText,
    insertAt, removeAt, moveTo, reverse, renameAt, setCoordsAt, personalCopyAt, sameRoute,
    depClean, depReady, rwyMag, setDepAt, withClimbOut, RWY_RE,
    setEnds, farthest, cleanRecent, pushRecent, unsavedIdx, RECENT_MAX, RECENT_KEY: 'c172smart.recientes',
    parseCoords, fmtCoords, createHistory, createStore,
    routeItem, savedList, uniqueName, saveRoute, deleteRoute, renameRoute, duplicateRoute,
    wptList, findNear, addWpt, editWpt, removeWpt, wptToPoint,
    exportData, parseImport, mergeImport,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.PLAN = api;
})(typeof window !== 'undefined' ? window : globalThis);
