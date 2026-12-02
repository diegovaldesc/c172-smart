'use strict';
// Pestaña «Ruta», núcleo: mapa (Leaflet), capas, ruta y sus puntos, deshacer, guardado en el dispositivo, rutas guardadas
// y waypoints propios. La interfaz (búsqueda, fichas, panel «Mi ruta») vive en mapa-ui.js y habla con este módulo
// por window.MAPA y por eventos «c172:…». Los textos del AIP (nombres, notas) se insertan siempre con textContent, nunca como HTML.
(function () {
  const $ = id => document.getElementById(id);
  const R = window.RUTA, P = window.PLAN;
  const LS_MAP = 'c172smart.mapa';
  const h = (tag, text, cls) => { const e = document.createElement(tag); if (text != null) e.textContent = text; if (cls) e.className = cls; return e; };
  const nf = (n, d = 0) => n.toLocaleString('es', { maximumFractionDigits: d, minimumFractionDigits: d });
  const num = id => { const e = $(id); return e ? (parseFloat(e.value) || 0) : 0; };
  const pad3 = n => String(Math.round(n) % 360 || (n > 0 ? 360 : 0)).padStart(3, '0');
  const emit = (name, detail) => document.dispatchEvent(new CustomEvent('c172:' + name, { detail }));
  const ls = (() => { try { return window.localStorage; } catch (e) { return { getItem() { return null; }, setItem() { throw e; }, removeItem() {} }; } })();
  const store = P.createStore(ls);
  const STORE_ERR = 'No se pudo guardar en este dispositivo: el almacenamiento del navegador está lleno o bloqueado.';
  const magOf = brg => R.mod360(brg - num('ru_var'));                 // rumbo magnético = verdadero − declinación (E +)

  // Tipos de espacio aéreo: color, grupo de capas y prioridad (los P/R/D van encima)
  const TYPES = {
    TMA: { name: 'TMA', color: '#6b7280', w: 1.4, fill: 0, dash: '8 7', group: 'tma', z: 0, label: 'TMA' },
    REC: { name: 'Parapente / ala delta / láser', color: '#0891b2', w: 1.6, fill: 0.14, group: 'rec', z: 1, label: 'ACT' },
    ATZ: { name: 'ATZ', color: '#0f8a5f', w: 1.6, fill: 0.07, group: 'ctl', z: 2, label: 'ATZ' },
    CTR: { name: 'CTR (clase D)', color: '#1d4ed8', w: 2, fill: 0.05, group: 'ctl', z: 3, label: 'CTR' },
    C: { name: 'Espacio aéreo clase C', color: '#d6006e', w: 2, fill: 0.04, group: 'ctl', z: 4, label: 'C' },
    D: { name: 'Zona peligrosa (D)', color: '#9333ea', w: 1.5, fill: 0.06, group: 'zon', z: 5, label: '' },
    R: { name: 'Zona restringida (R)', color: '#e8590c', w: 1.5, fill: 0.07, group: 'zon', z: 6, label: '' },
    P: { name: 'Zona prohibida (P)', color: '#c81e1e', w: 1.7, fill: 0.12, group: 'zon', z: 7, label: '' },
  };
  const SEV = ['P', 'R', 'D', 'C', 'CTR', 'ATZ', 'REC', 'TMA'];                      // orden de importancia en los avisos
  // Capas del mapa. «air» = espacio aéreo: ocultarlo solo lo quita del dibujo; el análisis de la ruta no depende de lo que se vea.
  const GROUPS = [
    { id: 'ad', sec: 'Mapa', label: 'Aeródromos', sw: ['#ffffff'] },
    { id: 'wp', sec: 'Mapa', label: 'Mis waypoints', sw: ['#6d28d9'] },
    { id: 'zon', sec: 'Espacio aéreo', air: 1, label: 'Prohibidas (P), restringidas (R) y peligrosas (D)', sw: ['#c81e1e', '#e8590c', '#9333ea'] },
    { id: 'ctl', sec: 'Espacio aéreo', air: 1, label: 'Clase C, CTR y ATZ', sw: ['#d6006e', '#1d4ed8', '#0f8a5f'] },
    { id: 'rec', sec: 'Espacio aéreo', air: 1, label: 'Parapente, ala delta y láser', sw: ['#0891b2'] },
    { id: 'tma', sec: 'Espacio aéreo', air: 1, label: 'TMA', sw: ['#6b7280'] },
    { id: 'vrc', sec: 'Rutas visuales', label: 'Rutas visuales de Santiago (ENR 7)', sw: ['#0a9a3a', '#e0222d', '#1f2937'] },
    { id: 'proc', sec: 'Rutas visuales', label: 'Procedimientos de Peldehue y La Victoria', sw: ['#0b7285'] },
    { id: 'zi', sec: 'Rutas visuales', label: 'Zonas de instrucción de Peldehue (A–G)', sw: ['#b45309'] },
    { id: 'carta', sec: 'Rutas visuales', label: 'Trazado original de las cartas VRC', sw: ['#9ca3af'] },
  ];
  const VISTAS = { simple: { ad: 1, wp: 1, zon: 1, vrc: 1, proc: 1 }, detalle: Object.fromEntries(GROUPS.filter(g => g.id !== 'carta').map(g => [g.id, 1])) };
  const VRC_COL = { S: '#0a9a3a', L: '#e0222d', X: '#1f2937' };            // verde = salida, rojo = llegada, negro = cruce, como en las cartas ENR 7.9 / 7.10
  const BASES = {
    osm: () => L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>' }),
    topo: () => L.tileLayer('https://tile.opentopomap.org/{z}/{x}/{y}.png', { maxZoom: 17, attribution: '© <a href="https://opentopomap.org" target="_blank" rel="noopener">OpenTopoMap</a> (CC-BY-SA) · © OpenStreetMap' }),
  };

  let CAN = { items: [], labels: [] }, RV = { puntos: {}, rutas: [] }, REF = {}, PROC = null, ESP = [];
  let map = null, route = [], sel = null, moving = null, meta = { id: null, nm: '' }, saved = [], lib = [];
  let saveState = { ok: null, at: null, err: '' };
  let cfg = store.get(LS_MAP, {});
  if (!cfg || typeof cfg !== 'object' || Array.isArray(cfg)) cfg = {};
  if (!cfg.layers || typeof cfg.layers !== 'object') cfg.layers = {};
  const hist = P.createHistory(40);
  let baseLayer = null, groupLayers = {}, adMarkers = [], adEls = {}, routeLine = null, routeHalo = null, ptMarkers = [], legMarkers = [], fitted = false, tmpMarker = null, focusGroup = null, focusInfo = null;
  const A = () => window.AD;
  const label = P.label;
  const ptOf = a => ({ lat: a.lat, lon: a.lon, i: a.i, n: a.n });
  const clone = v => JSON.parse(JSON.stringify(v));

  // ---------- coordenadas en pantalla ----------
  const fmtLL = p => P.fmtCoords(p, 'dm');

  // ---------- ruta guardada en el dispositivo ----------
  function loadAll() {
    const raw = store.get(P.KEYS.draft, []);
    route = P.normalize(raw);
    if (Array.isArray(raw) && raw.length !== route.length) store.set(P.KEYS.draft + '.copia', raw);       // lo que no se pudo leer no se pierde: queda aparte
    const m = store.get(P.KEYS.meta, {});
    meta = m && typeof m.id === 'string' && /^[A-Za-z0-9_-]{1,40}$/.test(m.id) ? { id: m.id, nm: P.clean(m.nm) } : { id: null, nm: '' };
    saved = P.savedList(store.get(P.KEYS.saved, []));
    lib = P.wptList(store.get(P.KEYS.lib, []));
    if (meta.id && !saved.some(r => r.id === meta.id)) meta = { id: null, nm: '' };
  }
  function persist() {
    const a = store.set(P.KEYS.draft, route), b = store.set(P.KEYS.meta, meta);
    saveState = a && b ? { ok: true, at: new Date(), err: '' } : { ok: false, at: saveState.at, err: STORE_ERR + ' Exporta un respaldo para no perder la ruta.' };
    emit('save', saveState);
  }
  // Cada cambio hecho por el usuario: guarda, repinta y recalcula todo (el origen y el destino de la ruta son los de Despegue y aterrizaje)
  function syncEnds() {
    const ad = A();
    if (!ad || !ad.setEnds) return;
    const f = route[0], t = route.length > 1 ? route[route.length - 1] : null;
    ad.setEnds(f && f.i ? f.i : '', t && t.i ? t.i : '');     // '' = ese extremo no es un aeródromo (se limpia el panel)
  }
  function edited() {
    persist();
    syncEnds();
    renderAll();
    if (window.APP) window.APP.recalc();
    emit('route', { sel });
  }
  // Todo cambio de la ruta pasa por aquí: guarda el estado anterior para «Deshacer»
  function commit(next, text, o = {}) {
    if (next === route && o.meta === undefined) return false;
    hist.push(route, text, meta);
    route = next;
    if (o.meta !== undefined) meta = o.meta;
    sel = o.sel !== undefined ? o.sel : (sel != null && sel < route.length ? sel : null);
    if (!o.keepMoving) moving = null;
    edited();
    emit('undo', { text });
    return true;
  }
  function undo() {
    const e = hist.undo();
    if (!e) return null;
    route = P.normalize(e.pts); if (e.extra) meta = e.extra;
    sel = null; moving = null;
    edited(); emit('undo', { text: null });
    return e;
  }

  // ---------- operaciones sobre la ruta ----------
  const ops = {
    insert(p, idx, text) {
      const at = Math.max(0, Math.min(route.length, idx == null ? route.length : idx)), n = P.insertAt(route, p, at);
      if (n === route) return -1;
      commit(n, text || `Agregaste «${label(n[at], at)}»`, { sel: at });
      setTimeout(ensureVisible, 80);              // después de que se cierre la ficha: así no cuenta como espacio tapado
      return at;
    },
    // dep = salida del origen (pista y altitud de viraje) que trae una ruta visual publicada
    insertMany(pts, idx, text, dep) {
      let n = route, at = Math.max(0, Math.min(route.length, idx == null ? route.length : idx));
      pts.forEach((p, k) => { n = P.insertAt(n, p, at + k); });
      if (n === route) return -1;
      if (dep) n = P.setDepAt(n, dep);
      commit(n, text, { sel: at + pts.length - 1 }); setTimeout(ensureVisible, 80); return at;
    },
    // Pista de salida y altitud de viraje del origen (null = sin salida definida: el primer tramo sale directo desde el aeródromo)
    setDep(dep) { const n = P.setDepAt(route, dep); if (n === route) return false; return commit(n, dep ? 'Cambiaste la salida' : 'Quitaste la salida', { sel }); },
    remove(i) { if (!route[i]) return false; return commit(P.removeAt(route, i), `Quitaste «${label(route[i], i)}»`, { sel: route.length > 1 ? Math.min(i, route.length - 2) : null }); },
    moveBy(i, d) { const j = i + d, n = P.moveTo(route, i, j); if (n === route) return false; return commit(n, `Moviste «${label(route[i], i)}» a la posición ${j + 1}`, { sel: j }); },
    rename(i, name) { const n = P.renameAt(route, i, name); if (n === route) return false; return commit(n, `Renombraste «${label(route[i], i)}»`, { sel: i }); },
    setCoords(i, lat, lon) { const n = P.setCoordsAt(route, i, lat, lon); if (n === route) return false; return commit(n, `Moviste «${label(route[i], i)}»`, { sel: i }); },
    edit(i, ch) {
      const p = route[i]; if (!p || P.official(p)) return false;
      const q = { ...p }; if (ch.lat != null) q.lat = ch.lat; if (ch.lon != null) q.lon = ch.lon;
      if (ch.nm !== undefined) { const nm = P.clean(ch.nm); if (nm) q.nm = nm; else delete q.nm; }
      if (ch.id !== undefined) q.id = ch.id;
      const np = P.point(q); if (!np || P.sameRoute([np], [p])) return false;
      const n = route.slice(); n[i] = np;
      return commit(n, `Editaste «${label(np, i)}»`, { sel: i });
    },
    personalCopy(i) { const n = P.personalCopyAt(route, i); if (n === route) return false; return commit(n, `Creaste una copia propia de «${label(route[i], i)}»`, { sel: i }); },
    reverse() { if (route.length < 2) return false; return commit(P.reverse(route), 'Invertiste la ruta', { sel: sel == null ? null : route.length - 1 - sel }); },
    clear() { if (!route.length) return false; return commit([], 'Borraste la ruta', { sel: null, meta: { id: null, nm: '' } }); },
    replace(pts, text, m) { return commit(P.normalize(pts), text, { sel: null, meta: m || { id: null, nm: '' } }); },
    // Origen y destino de la ruta (asistente «Nueva ruta»): conserva los puntos intermedios
    setEnds(orig, dest, text) { const n = P.setEnds(route, orig, dest); if (n === route) return false; return commit(n, text || 'Cambiaste el origen y el destino', { sel: null }); },
  };

  // ---------- rutas guardadas ----------
  function writeSaved(list) { if (!store.set(P.KEYS.saved, { v: 1, items: list })) return false; saved = list; emit('saved', {}); return true; }
  const saveApi = {
    // asNew = guardar como ruta nueva aunque el borrador venga de una guardada
    save(name, asNew) {
      const r = P.saveRoute(saved, { id: asNew ? null : meta.id, nm: name, pts: route });
      if (!r.item) return { ok: false, err: r.err, dupId: r.dupId };
      if (!writeSaved(r.list)) return { ok: false, err: STORE_ERR };
      meta = { id: r.item.id, nm: r.item.nm }; persist(); emit('saved', {});
      return { ok: true, item: r.item };
    },
    open(id) {
      const r = saved.find(x => x.id === id); if (!r) return false;
      commit(clone(r.pts), `Abriste «${r.nm}»`, { sel: null, meta: { id: r.id, nm: r.nm } });
      fitRoute(); return true;
    },
    duplicate(id) { const r = P.duplicateRoute(saved, id); if (!r.item) return null; return writeSaved(r.list) ? r.item : null; },
    rename(id, nm) { const r = P.renameRoute(saved, id, nm); if (r.err) return { ok: false, err: r.err }; if (!writeSaved(r.list)) return { ok: false, err: STORE_ERR }; if (meta.id === id) { meta = { id, nm: P.clean(nm) }; persist(); } return { ok: true }; },
    remove(id) {
      const item = saved.find(x => x.id === id); if (!item) return null;
      if (!writeSaved(P.deleteRoute(saved, id))) return null;
      if (meta.id === id) { meta = { id: null, nm: '' }; persist(); }
      return item;
    },
    restore(item) { if (saved.some(x => x.id === item.id)) return true; return writeSaved([item, ...saved]); },
    dirty() { const r = meta.id && saved.find(x => x.id === meta.id); return r ? !P.sameRoute(route, r.pts) : route.length > 0; },
  };

  // ---------- waypoints propios ----------
  function writeLib(list) { if (!store.set(P.KEYS.lib, { v: 1, items: list })) return false; lib = list; drawLib(); emit('lib', {}); return true; }
  const libApi = {
    add(w) { const r = P.addWpt(lib, w); if (!r.item) return { ok: false, err: r.err, dupId: r.dupId }; return writeLib(r.list) ? { ok: true, item: r.item } : { ok: false, err: STORE_ERR }; },
    edit(id, ch) { const r = P.editWpt(lib, id, ch); if (r.err) return { ok: false, err: r.err }; return writeLib(r.list) ? { ok: true } : { ok: false, err: STORE_ERR }; },
    remove(id) { const w = lib.find(x => x.id === id); if (!w) return null; return writeLib(P.removeWpt(lib, id)) ? w : null; },
    restore(w) { if (lib.some(x => x.id === w.id)) return true; return writeLib([w, ...lib]); },
  };

  // ---------- respaldo ----------
  const backup = {
    json() { return JSON.stringify(P.exportData({ draft: route, saved, lib }), null, 1); },
    preview(text) { return P.parseImport(text); },
    apply(parsed, useDraft) {
      const m = P.mergeImport({ rutas: saved, waypoints: lib }, parsed.data);
      if (!writeSaved(m.rutas)) return { ok: false, err: STORE_ERR };
      if (!writeLib(m.waypoints)) return { ok: false, err: STORE_ERR };
      if (useDraft && parsed.data.ruta.length) commit(parsed.data.ruta, 'Importaste una ruta', { sel: null, meta: { id: null, nm: '' } });
      return { ok: true, ...m };
    },
  };

  // ---------- mapa ----------
  const groupOn = g => (g in cfg.layers) ? !!cfg.layers[g] : !!VISTAS.simple[g];
  function vista() {
    for (const [k, set] of Object.entries(VISTAS)) if (GROUPS.every(g => (groupOn(g.id) ? 1 : 0) === (set[g.id] ? 1 : 0))) return k;
    return 'custom';
  }
  function saveCfg() { store.set(LS_MAP, cfg); }
  function applyGroup(g) {
    const lg = groupLayers[g]; if (!lg || !map) return;
    if (groupOn(g)) { if (!map.hasLayer(lg)) lg.addTo(map); } else if (map.hasLayer(lg)) map.removeLayer(lg);
  }
  function setGroup(g, on) { cfg.layers[g] = !!on; saveCfg(); applyGroup(g); scheduleDeclutter(); scheduleAim(); emit('layers', {}); }
  function setVista(v) {
    const set = VISTAS[v]; if (!set) return;
    GROUPS.forEach(g => { cfg.layers[g.id] = !!set[g.id]; });
    saveCfg(); GROUPS.forEach(g => applyGroup(g.id)); scheduleDeclutter(); scheduleAim(); emit('layers', {});
  }
  function setBase(id) {
    cfg.base = id; saveCfg();
    if (!map) return;
    if (baseLayer) { map.removeLayer(baseLayer); baseLayer = null; }
    if (BASES[id]) { baseLayer = BASES[id](); baseLayer.addTo(map); }
    map.getContainer().classList.toggle('rt-nobase', !BASES[id]);
  }
  const hiddenAir = () => GROUPS.filter(g => g.air && !groupOn(g.id)).map(g => g.label);

  // Zonas del mapa tapadas por controles flotantes: arriba el buscador; el panel «Mi ruta» abajo (móvil) o a la derecha (escritorio);
  // la ficha inferior; y la columna de controles redondos. Los encuadres y «dejar a la vista» las descuentan.
  const shownEl = e => { if (!e || e.hidden) return false; const cs = getComputedStyle(e); return cs.display !== 'none' && cs.visibility !== 'hidden'; };
  function pads(core) {                                          // core: sin los botones sueltos (para ubicar la mira)
    const o = { t: 0, b: 0, l: 0, r: 0 };
    if (!map) return o;
    const m = map.getContainer().getBoundingClientRect(), W = m.width, H = m.height, q = s => document.querySelector('#rt_plan ' + s);
    const top = q('.rt-top'); if (shownEl(top)) { const r = top.getBoundingClientRect(); o.t = Math.max(0, Math.min(r.bottom - m.top, H * 0.5)); }
    const side = (e, flat) => {                                   // panel o columna: pegado a la derecha, a la izquierda o abajo
      if (!shownEl(e)) return; const r = e.getBoundingClientRect();
      if (r.width < W * 0.6 && r.left > m.left + W * 0.5) o.r = Math.max(o.r, Math.min(m.right - r.left, W * 0.7));
      else if (r.width < W * 0.6 && r.right < m.left + W * 0.5 && flat) o.l = Math.max(o.l, Math.min(r.right - m.left, W * 0.7));
      else if (!flat) o.b = Math.max(o.b, Math.min(m.bottom - r.top, H * 0.7));
    };
    side($('rt_panel'), false); if (!core) side(q('.rt-tools'), true);
    const fab = q('.rt-addfab'); if (!core && shownEl(fab)) { const r = fab.getBoundingClientRect(); o.b = Math.max(o.b, Math.min(m.bottom - r.top + 6, H * 0.7)); }   // el botón «Añadir punto» también tapa
    const sh = $('rt_sheet');                                     // ficha: en el móvil ocupa el ancho y tapa abajo; en escritorio es una tarjeta a la izquierda y tapa ese costado
    if (shownEl(sh)) {
      const r = sh.getBoundingClientRect();
      if (r.width < W * 0.6) { if (r.left <= m.left + W * 0.5) o.l = Math.max(o.l, Math.min(r.right - m.left, W * 0.7)); }
      else if (r.left <= m.left + W * 0.6) o.b = Math.max(o.b, Math.min(m.bottom - r.top, H * 0.7));
    }
    return o;
  }
  const fitOpts = extra => { const p = pads(); return { paddingTopLeft: [Math.max(36, p.l + 12), p.t + 30], paddingBottomRight: [Math.max(40, p.r + 8), p.b + 34], maxZoom: 13, ...extra }; };
  // Encuadra toda la ruta. Solo se hace cuando la persona lo pide (botón «Ruta», crear o abrir una ruta, usar una ruta visual).
  // Durante un instante se repite si cambia el espacio libre (el panel termina de animarse); después el zoom ya no se toca solo.
  let autoFitT = 0;
  function fitRoute(extra) {
    if (!map || !route.length) return;
    autoFit = true; clearTimeout(autoFitT); autoFitT = setTimeout(() => { autoFit = false; }, 1400);
    if (route.length === 1) { map.setView([route[0].lat, route[0].lon], Math.max(map.getZoom(), 11), { animate: !(extra && extra.animate === false) }); return; }
    map.fitBounds(L.latLngBounds(route.map(p => [p.lat, p.lon])), fitOpts(extra));
  }
  // Tras agregar un punto: si quedó tapado por la ficha o los controles, el mapa solo se desplaza hasta dejarlo a la vista. El zoom no cambia.
  function ensureVisible() {
    if (!map || !route.length || sel == null || !route[sel]) return;
    reveal(route[sel].lat, route[sel].lon);
  }
  // Deja a la vista un punto aunque la ficha o los controles lo tapen
  function reveal(lat, lon) {
    if (!map) return;
    const p = pads();
    map.panInside([lat, lon], { paddingTopLeft: [Math.max(40, p.l + 12), p.t + 30], paddingBottomRight: [Math.max(70, p.r + 12), p.b + 30], animate: true });
  }

  // ---------- la mira ----------
  // Cruz fija en el centro del espacio libre del mapa (lo que no tapan el buscador, el panel ni las fichas). Se mueve el mapa, no la mira:
  // lo que queda bajo ella se señala y «Crear waypoint» crea el punto justo ahí.
  let picks = [], aimPick = null, aimRaf = 0;
  const AIM_R = 20;                                              // px: a esta distancia de la mira algo cuenta como «bajo la mira»
  const dropPicks = kind => { picks = picks.filter(p => p.kind !== kind); };
  function crossPt() { if (!map) return null; const p = pads(true), s = map.getSize(); return L.point((p.l + s.x - p.r) / 2, (p.t + s.y - p.b) / 2); }
  function crossLL() { const c = crossPt(); if (!c) return null; const ll = map.containerPointToLatLng(c); return { lat: +ll.lat.toFixed(5), lon: +ll.lng.toFixed(5) }; }
  function placeCross() {
    const col = map && map.getContainer().parentElement, c = crossPt(); if (!col || !c) return;
    col.style.setProperty('--cx', c.x.toFixed(1) + 'px'); col.style.setProperty('--cy', c.y.toFixed(1) + 'px');
    updateAim();
  }
  // lo más cercano a la mira; los puntos de la ruta ganan por unos píxeles
  function findAim() {
    const c = crossPt(); if (!c) return null;
    let best = null, bd = AIM_R;
    const test = (m, p, bonus) => { if (!map.hasLayer(m)) return; const d = map.latLngToContainerPoint(m.getLatLng()).distanceTo(c) - bonus; if (d < bd) { bd = d; best = p; } };
    picks.forEach(p => test(p.m, p, 0));
    ptMarkers.forEach((m, i) => test(m, { kind: 'route', m, title: `${i + 1} · ${label(route[i], i)}`, sub: 'Punto de tu ruta', go: () => { api.select(i, { reveal: false }); emit('mapsel', { i }); } }, 8));
    return best;
  }
  function updateAim() {
    aimRaf = 0; if (!map) return;
    const p = findAim();
    if (p === aimPick || (p && aimPick && p.m === aimPick.m)) return;
    aimPick = p; emit('aim', { pick: p ? { kind: p.kind, title: p.title, sub: p.sub } : null });
  }
  function scheduleAim() { if (!aimRaf) aimRaf = requestAnimationFrame(updateAim); }
  // lleva un punto hasta la mira
  function aimAt(ll) {
    if (!map) return;
    const off = map.latLngToContainerPoint(ll).subtract(crossPt());
    autoFit = false;
    if (Math.abs(off.x) < 1 && Math.abs(off.y) < 1) { updateAim(); return; }
    map.panBy(off, { animate: true, duration: 0.35 });
  }
  // un marcador se registra como seleccionable con la mira: un primer toque lo lleva a la mira, un segundo toque (ya bajo la mira) abre su ficha
  function addPick(m, kind, title, sub, go) {
    const p = { kind, m, title, sub, go };
    picks.push(p);
    m.on('click', () => { if (moving != null) return; if (aimPick && aimPick.m === m) go(); else aimAt(m.getLatLng()); });
  }

  let tapTimer = 0, autoFit = false, svgHit = {};
  // Zona de toque de una línea dibujada en el canvas: un trazo ancho e invisible (SVG) que sí recibe el dedo
  function hitLine(ll, pane, onClick) {
    const l = L.polyline(ll, { pane, renderer: svgHit[pane], weight: 26, opacity: 0, interactive: true, bubblingMouseEvents: false });
    l.on('click', onClick); return l;
  }
  function createMap() {
    map = L.map('rt_map', { center: [-33.45, -70.65], zoom: 10, zoomControl: false, preferCanvas: true, worldCopyJump: false });
    L.control.zoom({ position: 'topright', zoomInTitle: 'Acercar', zoomOutTitle: 'Alejar' }).addTo(map);
    map.attributionControl.setPosition('bottomleft');
    map.attributionControl.setPrefix('<a href="https://leafletjs.com" target="_blank" rel="noopener">Leaflet</a> · Espacios aéreos: AIP Chile (DGAC)');
    map.createPane('esp').style.zIndex = 380;
    map.createPane('vrc').style.zIndex = 420;
    map.createPane('procPane').style.zIndex = 430;
    map.createPane('adPane').style.zIndex = 435;                   // aeródromos y waypoints guardados: debajo de la ruta numerada
    map.createPane('focPane').style.zIndex = 440;
    svgHit = { vrc: L.svg({ pane: 'vrc', padding: 0.3 }), procPane: L.svg({ pane: 'procPane', padding: 0.3 }) };
    map.createPane('rutaPane').style.zIndex = 450;
    // un toque en el fondo ya no crea puntos (eso lo hace la mira); solo avisa para cerrar la ficha de capas. Si es el primer toque de un doble toque (zoom), no avisa
    map.on('click', e => {
      if (moving != null) return;
      clearTimeout(tapTimer);
      tapTimer = setTimeout(() => emit('maptap', { lat: +e.latlng.lat.toFixed(5), lon: +e.latlng.lng.toFixed(5) }), 240);
    });
    map.on('dblclick zoomstart movestart', () => clearTimeout(tapTimer));
    map.on('move zoom', scheduleAim); map.on('moveend zoomend', updateAim);
    const zoomCls = () => { const c = map.getContainer(), z = map.getZoom(); c.classList.toggle('rt-z0', z < 9); c.classList.toggle('rt-z1', z >= 9 && z < 11); c.classList.toggle('rt-z-vrc', z >= 11); };
    map.on('zoomend', () => { zoomCls(); scheduleDeclutter(); });
    map.on('moveend', scheduleDeclutter);
    zoomCls();
    autoFit = route.length > 0;                      // la ruta encuadrada se mantiene encuadrada si el espacio cambia (panel, diseño) hasta que la persona mueve el mapa
    ['pointerdown', 'wheel', 'keydown'].forEach(ev => map.getContainer().addEventListener(ev, () => { autoFit = false; }, { passive: true }));
    let roT = 0;
    if (window.ResizeObserver) new ResizeObserver(() => {
      if (!map) return;
      const kb = document.body.classList.contains('rt-kb');       // con el teclado abierto el mapa no se mueve
      map.invalidateSize({ pan: !kb && !autoFit }); placeCross();
      clearTimeout(roT);
      roT = setTimeout(() => { if (map && autoFit && !kb) fitRoute({ animate: false }); }, 150);   // encuadra con el tamaño final, no con los intermedios de la animación del panel
      scheduleDeclutter();
    }).observe($('rt_map'));
    if (window.ResizeObserver) { const ro2 = new ResizeObserver(placeCross); [$('rt_panel'), $('rt_sheet'), document.querySelector('#rt_plan .rt-top')].forEach(e => { if (e) ro2.observe(e); }); }   // la mira sigue el espacio libre
    setBase(cfg.base || 'osm');
    focusGroup = L.layerGroup().addTo(map);
    drawSpaces(); drawAerodromes(); drawCanales(); drawLib(); drawProc();
    Object.keys(groupLayers).forEach(applyGroup);
    renderRoute();
    if (route.length) fitRoute();
    fitted = true;
    placeCross(); emit('mapready', {});
  }
  function centroid(g) {
    if (g.c) return g.c;
    const n = g.r.length; return [g.r.reduce((s, p) => s + p[0], 0) / n, g.r.reduce((s, p) => s + p[1], 0) / n];
  }
  const shortLabel = e => TYPES[e.tp].label || e.id.replace(/^SC-/, '');
  function drawSpaces() {
    if (!map) return;
    ['tma', 'rec', 'ctl', 'zon'].forEach(g => { if (groupLayers[g]) groupLayers[g].clearLayers(); else groupLayers[g] = L.layerGroup(); });
    const sorted = ESP.slice().sort((a, b) => TYPES[a.tp].z - TYPES[b.tp].z);
    for (const e of sorted) {
      const t = TYPES[e.tp]; if (!t) continue;
      const st = { pane: 'esp', interactive: false, color: t.color, weight: t.w, fillColor: t.color, fillOpacity: t.fill, opacity: 0.7, dashArray: (e.ap ? '4 4' : t.dash) || null };
      const lyr = e.g.r ? L.polygon(e.g.r, st) : L.circle(e.g.c, { ...st, radius: e.g.nm * 1852 });
      groupLayers[t.group].addLayer(lyr);
      if (e.tp !== 'TMA' && e.tp !== 'ATZ') {
        const sp = h('span', shortLabel(e)); sp.style.color = t.color;
        groupLayers[t.group].addLayer(L.marker(centroid(e.g), { icon: L.divIcon({ className: 'rt-sl', html: sp, iconSize: [0, 0] }), interactive: false, keyboard: false, pane: 'esp' }));
      }
    }
  }
  function drawAerodromes() {
    if (!A() || !map) return;
    if (!groupLayers.ad) groupLayers.ad = L.layerGroup();
    groupLayers.ad.clearLayers(); adMarkers = []; adEls = {}; dropPicks('ad');
    for (const a of A().all()) {
      if (a.lat == null || a.lon == null) continue;
      const el = h('div', null, 'rt-ad t-' + (a.t || 'AD') + ' u-' + String(a.uso || 'PUB').replace('/', '-'));
      el.append(h('i'), h('span', a.i, 'rt-lbl'));
      adEls[a.i] = el;
      const m = L.marker([a.lat, a.lon], { icon: L.divIcon({ className: 'rt-adw', html: el, iconSize: [0, 0] }), pane: 'adPane', keyboard: true, title: a.i + ' ' + a.n, riseOnHover: true, bubblingMouseEvents: false });
      addPick(m, 'ad', `${a.i} · ${a.n}`, 'Aeródromo', () => emit('mapad', { ad: a }));
      groupLayers.ad.addLayer(m); adMarkers.push(m);
    }
    applyGroup('ad'); markInRoute(); scheduleAim();
  }
  function markInRoute() { const on = new Set(route.filter(p => p.i).map(p => p.i)); for (const [k, el] of Object.entries(adEls)) el.classList.toggle('inroute', on.has(k)); }

  // waypoints propios guardados
  function drawLib() {
    if (!map) return;
    if (!groupLayers.wp) groupLayers.wp = L.layerGroup(); else groupLayers.wp.clearLayers();
    dropPicks('lib');
    for (const w of lib) {
      const el = h('div', null, 'rt-lw'); el.append(h('i'), h('span', w.nm));
      const m = L.marker([w.lat, w.lon], { icon: L.divIcon({ className: 'rt-lww', html: el, iconSize: [0, 0] }), pane: 'adPane', keyboard: true, title: w.nm, bubblingMouseEvents: false });
      addPick(m, 'lib', w.nm, 'Waypoint propio', () => emit('maplib', { w }));
      groupLayers.wp.addLayer(m);
    }
    applyGroup('wp'); scheduleDeclutter(); scheduleAim();
  }

  // ---------- rutas visuales (trazado de las cartas VRC ENR 7.9 / 7.10) ----------
  let vrcLayers = {};
  const llo = q => ({ lat: q[0], lon: q[1] });
  const pathNm = pts => { let s = 0; for (let i = 1; i < pts.length; i++) s += R.inv(llo(pts[i - 1]), llo(pts[i])).nm; return s; };
  function vrcInfo(it) {
    const r = R.inv(llo(it.p[0]), llo(it.p[it.p.length - 1]));
    return { len: pathNm(it.p), brg: r.brg, chord: r.nm, mag: magOf(r.brg) };
  }
  const vrcName = it => `${it.t === 'S' ? 'Salida' : 'Llegada'} visual · carta VRC-${it.ch}`;
  const vrcEnds = it => it.desde && it.hasta && it.desde.i === it.hasta.i ? `vuelta junto a ${it.desde.i}` : `${it.desde ? it.desde.i : 'punto en el mapa'} → ${it.hasta ? it.hasta.i : 'punto en el mapa'}`;
  // Douglas-Peucker (plano local, en NM): deja pocos puntos de giro para volarlos y que el planificador dé rumbo por tramo
  function simplify(pts, tolNm, maxN) {
    const k = Math.cos(pts[0][0] * Math.PI / 180), Q = pts.map(q => [q[1] * k * 60, q[0] * 60]);
    const dist = (p, a, b) => { const dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy; let t = l2 ? ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2 : 0; t = Math.max(0, Math.min(1, t)); return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy); };
    let tol = tolNm, keep = new Set([0, Q.length - 1]);
    for (let g = 0; g < 14; g++) {
      keep = new Set([0, Q.length - 1]);
      const rec = (i, j) => { let m = -1, mi = -1; for (let q = i + 1; q < j; q++) { const d = dist(Q[q], Q[i], Q[j]); if (d > m) { m = d; mi = q; } } if (m > tol) { keep.add(mi); rec(i, mi); rec(mi, j); } };
      rec(0, Q.length - 1);
      if (keep.size <= maxN) break;
      tol *= 1.6;
    }
    return [...keep].sort((a, b) => a - b).map(i => pts[i]);
  }
  // Rutas visuales de ENR 7.1 a 7.8: líneas finas con los puntos de referencia que cita el AIP (cerros, estadio, parques…).
  // Las posiciones salen de los símbolos de las cartas VRC (referenciales, ~1 km). Por defecto solo se dibujan las del origen y el destino de la ruta.
  let vrcKey = '';
  const vrcKeyNow = () => {
    const n = route.length;
    return [n ? route[0].i : '', n > 1 ? route[n - 1].i : '', n > 1 ? Math.round(R.inv(route[0], route[1]).brg) : '', n > 1 ? Math.round(R.inv(route[n - 1], route[n - 2]).brg) : '', RV.rutas.length, Object.keys(REF).length, PROC ? 1 : 0].join('|');
  };
  const rvTitle = r => `${r.grupo}${r.titulo ? ' · ' + r.titulo : ''}`;
  function rvPts(r) {
    const out = [];
    for (const id of (r.trz || [])) {
      let q = null;
      if (/^SC[A-Z]{2}$/.test(id)) { const a = A() && A().get ? A().get(id) : null; if (a && a.lat != null) q = { lat: a.lat, lon: a.lon, name: a.i, full: a.n, arp: true, i: a.i }; }
      else if (REF[id]) q = { lat: REF[id].lat, lon: REF[id].lon, name: REF[id].c, full: REF[id].n, ref: id, kind: REF[id].t };
      else if (RV.puntos[id]) { const p = RV.puntos[id]; q = { lat: p.lat, lon: p.lon, name: p.n, full: p.d, pub: id }; }
      if (q) out.push(q);
    }
    // una salida que el AIP describe «desde» el aeródromo parte de TU origen; una llegada termina en TU destino (solo si el aeródromo la sirve)
    const adAt = code => { const a = A() && A().get ? A().get(code) : null; return a && a.lat != null ? { lat: a.lat, lon: a.lon, name: a.i, full: a.n, arp: true, i: a.i } : null; };
    const o = route.length ? route[0].i : null, d = route.length > 1 ? route[route.length - 1].i : null;
    if (r.tp === 'S' && out.length && !out[0].arp && o && (r.ads || []).includes(o)) { const q = adAt(o); if (q) out.unshift(q); }
    if (r.tp === 'L' && out.length && !out[out.length - 1].arp && d && (r.ads || []).includes(d)) { const q = adAt(d); if (q) out.push(q); }
    return out;
  }
  // Por defecto: las salidas del origen y las llegadas al destino que sirven al rumbo de tu ruta (cada ruta del AIP trae su rango de rumbos)
  const inRng = (b, r) => !r || (r[0] <= r[1] ? b >= r[0] && b <= r[1] : b >= r[0] || b <= r[1]);
  // ¿Sirve esta ruta del AIP al origen, al destino y al rumbo de la ruta que se está armando?
  function rvMatcher() {
    const n = route.length, o = n ? route[0].i : null, d = n > 1 ? route[n - 1].i : null;
    const outB = n > 1 ? R.inv(route[0], route[1]).brg : null, inB = n > 1 ? R.inv(route[n - 1], route[n - 2]).brg : null;
    return r => (r.tp === 'S' && o && r.ads.includes(o) && (outB == null || inRng(outB, r.rng)))
      || (r.tp === 'L' && d && r.ads.includes(d) && (inB == null || inRng(inB, r.rng)));
  }
  // Sin argumentos: todas las rutas con trazado (lo que muestra la capa). only = solo las que sirven a esta ruta (recomendación).
  function rvVisible(only) {
    const ok = rvMatcher();
    return RV.rutas.filter(r => r.trz && (!only || ok(r)));
  }
  // punta de flecha pequeña casi al final de la ruta: indica el sentido sin tapar el mapa
  function dirMark(a, b, col) {
    const r = R.inv(a, b), at = R.between(a, b, 0.78), el = h('div', null, 'rt-vd');
    el.style.setProperty('--c', col); el.style.transform = `rotate(${r.brg}deg)`;
    return L.marker([at.lat, at.lon], { pane: 'vrc', interactive: false, keyboard: false, icon: L.divIcon({ className: 'rt-vdw', html: el, iconSize: [0, 0] }) });
  }
  function drawVrc() {
    if (!map) return;
    const g = groupLayers.vrc || (groupLayers.vrc = L.layerGroup()); g.clearLayers(); dropPicks('pub'); dropPicks('ref');
    const mine = rvMatcher();
    for (const r of rvVisible()) {                    // todas las rutas publicadas; las de tu origen, destino y rumbo van más marcadas
      const pts = rvPts(r); if (pts.length < 2) continue;
      const hot = !!mine(r), ll = pts.map(q => [q.lat, q.lon]), col = VRC_COL[r.tp] || VRC_COL.X;
      g.addLayer(L.polyline(ll, { pane: 'vrc', color: '#ffffff', weight: hot ? 4.2 : 3.2, opacity: hot ? 0.8 : 0.55, interactive: false, lineJoin: 'round', lineCap: 'round' }));
      g.addLayer(L.polyline(ll, { pane: 'vrc', color: col, weight: hot ? 1.9 : 1.5, opacity: hot ? 0.95 : 0.7, interactive: false, lineJoin: 'round', lineCap: 'round' }));
      g.addLayer(hitLine(ll, 'vrc', () => { if (moving == null) emit('maprv', { r }); }));
      g.addLayer(dirMark(pts[pts.length - 2], pts[pts.length - 1], col));
    }
    // referencias con nombre (cerros, estadio, Centro de Justicia, Ex Cerrillos…): siempre a la vista como orientación, aunque la ruta del AIP no esté dibujada
    const marks = [];
    Object.entries(REF).forEach(([id, x]) => marks.push({ lat: x.lat, lon: x.lon, name: x.c, full: x.n, ref: id, kind: x.t }));
    Object.entries(RV.puntos || {}).forEach(([id, p]) => marks.push({ lat: p.lat, lon: p.lon, name: p.n, full: p.d, pub: id }));
    marks.forEach(q => {
      const el = h('div', null, 'rt-rf k-' + (q.pub ? 'pub' : q.kind || 'lugar')); el.append(h('i'), h('span', q.name));
      const m = L.marker([q.lat, q.lon], { pane: 'vrc', keyboard: true, title: (q.full || q.name) + (q.pub ? ' (punto publicado, ENR 7.7)' : ' (posición referencial)'), bubblingMouseEvents: false, icon: L.divIcon({ className: 'rt-rfw', html: el, iconSize: [0, 0] }) });
      addPick(m, q.pub ? 'pub' : 'ref', q.full || q.name, q.pub ? 'Punto publicado en el AIP' : 'Referencia de las cartas VRC', () => { if (q.pub) emit('mappub', { k: q.pub, p: RV.puntos[q.pub] }); else emit('mapref', { id: q.ref, ref: REF[q.ref] }); });
      g.addLayer(m);
    });
    vrcKey = vrcKeyNow();
    applyGroup('vrc'); scheduleDeclutter(); scheduleAim();
  }
  // Trazado original de las cartas (flechas y bandas), reducido a líneas finas punteadas y apagado por defecto
  function drawCarta() {
    if (!map) return;
    const g = groupLayers.carta || (groupLayers.carta = L.layerGroup()); g.clearLayers();
    for (const it of CAN.items) {
      if (it.k !== 'ruta' && it.k !== 'flecha' && it.k !== 'canal') continue;
      g.addLayer(L.polyline(it.p, { pane: 'vrc', interactive: false, color: VRC_COL[it.t], weight: 1.1, opacity: it.k === 'canal' ? 0.45 : 0.7, dashArray: '2 5', lineJoin: 'round' }));
    }
    applyGroup('carta');
  }
  function drawCanales() { drawVrc(); drawCarta(); }

  // ---------- procedimientos de Peldehue y La Victoria (ENR 7.17 a 7.24) ----------
  const PROC_COL = { S: '#0a9a3a', L: '#e0222d' };
  function procPts(pr) {
    if (!PROC) return [];
    return pr.pts.map(k => {
      if (k[0] === '@') { const ad = PROC.ads[k.slice(1)]; return { lat: ad.arp[0], lon: ad.arp[1], name: k.slice(1), arp: true }; }
      const f = PROC.fijos[k]; return { lat: f.lat, lon: f.lon, name: f.corto || f.n, full: f.n, fix: k, calc: true };
    });
  }
  // Ascenso inicial de la salida: el origen del trazado (un aeródromo) lleva pista y altitud de viraje (dep) y el primer tramo parte del punto donde se alcanza esa altitud
  function withDep(pts, dep) {
    const a = window.APP, p0 = pts[0];
    if (!dep || !a || !a.climbOut || pts.length < 2 || !p0 || !p0.arp || !p0.i) return pts;
    return P.withClimbOut([{ ...p0, dep }, ...pts.slice(1)], a.climbOut, num('ru_var'));
  }
  function legsInfo(pts, dep) {
    const X = withDep(pts, dep), out = []; let total = 0;
    R.legsOf(X).forEach(l => { const i = l.i; total += l.nm; out.push({ a: X[i - 1].name || label(X[i - 1], i - 1), b: X[i].name || label(X[i], i), nm: l.nm, tc: l.tc, mc: magOf(l.tc), co: l.co || null }); });
    return { legs: out, total };
  }
  function drawProc() {
    if (!map || !PROC) return;
    ['proc', 'zi'].forEach(g => { if (groupLayers[g]) groupLayers[g].clearLayers(); else groupLayers[g] = L.layerGroup(); });
    const gp = groupLayers.proc, seen = new Set(), used = new Set(); dropPicks('fix');
    const o = route.length ? route[0].i : null, d = route.length > 1 ? route[route.length - 1].i : null;
    const mine = pr => (pr.tp === 'S' && pr.ad === o) || (pr.tp === 'L' && pr.ad === d);   // los de tu origen y destino van más marcados
    for (const pr of PROC.procs) {
      const pts = procPts(pr); if (pts.length < 2) continue;
      const hot = mine(pr), ll = pts.map(q => [q.lat, q.lon]);
      pts.forEach(q => { if (q.fix) used.add(q.fix); });
      gp.addLayer(L.polyline(ll, { pane: 'procPane', color: '#ffffff', weight: hot ? 4 : 3.2, opacity: hot ? 0.7 : 0.5, interactive: false, lineJoin: 'round' }));
      gp.addLayer(L.polyline(ll, { pane: 'procPane', color: PROC_COL[pr.tp], weight: hot ? 1.9 : 1.5, opacity: hot ? 0.95 : 0.7, dashArray: '5 5', lineCap: 'butt', lineJoin: 'round', interactive: false }));
      gp.addLayer(hitLine(ll, 'procPane', () => { if (moving == null) emit('mapproc', { proc: pr }); }));
    }
    for (const [k, f] of Object.entries(PROC.fijos)) {
      if (seen.has(k) || !used.has(k)) continue; seen.add(k);
      const el = h('div', null, 'rt-fx'); el.append(h('i'), h('span', f.corto || f.n));
      const m = L.marker([f.lat, f.lon], { pane: 'procPane', icon: L.divIcon({ className: 'rt-fxw', html: el, iconSize: [0, 0] }), keyboard: true, title: f.n + ' (posición calculada)', bubblingMouseEvents: false });
      addPick(m, 'fix', f.n, 'Punto de notificación VFR', () => emit('mapfix', { id: k, fix: f }));
      gp.addLayer(m);
    }
    for (const z of PROC.zonas) {
      groupLayers.zi.addLayer(L.polygon(z.r, { pane: 'esp', interactive: false, color: '#b45309', weight: 1.6, fillColor: '#b45309', fillOpacity: 0.07, dashArray: '5 4' }));
      const sp = h('span', z.id.replace('ZI-', 'Instr. ')); sp.style.color = '#92400e';
      groupLayers.zi.addLayer(L.marker(centroid({ r: z.r }), { icon: L.divIcon({ className: 'rt-sl', html: sp, iconSize: [0, 0] }), interactive: false, keyboard: false, pane: 'esp' }));
    }
    applyGroup('proc'); applyGroup('zi'); scheduleDeclutter(); scheduleAim();
  }
  const zonesAt = (lat, lon) => PROC ? PROC.zonas.filter(z => R.inside({ r: z.r }, lat, lon)) : [];

  // Resalta un trazado con sus puntos con nombre y, en cada tramo, rumbo magnético y distancia (con independencia de las capas visibles)
  function showFocus(spec) {
    clearFocus();
    if (!map || !spec.pts || spec.pts.length < 2) return null;
    const info = legsInfo(spec.pts, spec.dep), co = info.legs[0] && info.legs[0].co;
    const col = spec.color || '#0b7285', ll = spec.pts.map(q => [q.lat, q.lon]), llv = co ? [ll[0], [co.lat, co.lon], ...ll.slice(1)] : ll;
    focusGroup.addLayer(L.polyline(llv, { pane: 'focPane', color: '#fff', weight: 6, opacity: 0.92, interactive: false, lineJoin: 'round', lineCap: 'round' }));
    focusGroup.addLayer(L.polyline(llv, { pane: 'focPane', color: col, weight: 3, opacity: 1, lineCap: 'round', lineJoin: 'round', interactive: false }));
    spec.pts.forEach((q, i) => {
      if (!q.name) return;
      const el = h('div', null, 'rt-fx' + (q.arp ? ' arp' : '')); el.append(h('i'), h('span', q.name + (q.calc ? ' (calc.)' : '')));
      focusGroup.addLayer(L.marker([q.lat, q.lon], { pane: 'focPane', interactive: false, keyboard: false, icon: L.divIcon({ className: 'rt-fxw', html: el, iconSize: [0, 0] }) }));
    });
    if (co) focusGroup.addLayer(coMarker(co, spec.dep.alt, 'focPane'));
    info.legs.forEach((lg, i) => {
      const mid = R.between(i === 0 && lg.co ? lg.co : spec.pts[i], spec.pts[i + 1], 0.5), el = h('div', `${pad3(lg.mc)}°M · ${nf(lg.nm, lg.nm < 10 ? 1 : 0)} NM`, 'rt-leg pr'); el.style.color = col;
      focusGroup.addLayer(L.marker([mid.lat, mid.lon], { pane: 'focPane', interactive: false, keyboard: false, icon: L.divIcon({ className: 'rt-legw', html: el, iconSize: [0, 0] }) }));
    });
    focusInfo = { id: spec.id, title: spec.title, ...info };
    map.getContainer().classList.add('rt-focusing');   // el resto de las rutas y referencias se atenúa para leer el trazado que se mira
    autoFit = false;                                  // se mira otro trazado: el encuadre de la ruta ya no se repite solo
    map.fitBounds(L.latLngBounds(ll), fitOpts({ maxZoom: 14 }));
    scheduleDeclutter(); emit('focus', focusInfo);
    return focusInfo;
  }
  function clearFocus() { if (map) map.getContainer().classList.remove('rt-focusing'); if (focusGroup) focusGroup.clearLayers(); const had = focusInfo; focusInfo = null; if (had) emit('focus', null); }
  const showProc = pr => showFocus({ id: pr.id, title: `${pr.id} · ${pr.grupo}`, color: PROC_COL[pr.tp], pts: procPts(pr) });
  function vrcPts(it) {
    const s = simplify(it.p, 0.12, 12), ends = [it.desde && it.desde.i, it.hasta && it.hasta.i];
    return s.map((q, i) => ({ lat: q[0], lon: q[1], name: i === 0 && ends[0] ? ends[0] : i === s.length - 1 && ends[1] ? ends[1] : '', arp: (i === 0 && ends[0]) || (i === s.length - 1 && ends[1]) ? true : undefined }));
  }
  const showVrc = it => showFocus({ id: it.id, title: `${vrcName(it)} · ${vrcEnds(it)}`, color: VRC_COL[it.t], pts: vrcPts(it) });
  const showRv = r => showFocus({ id: r.id, title: rvTitle(r), color: VRC_COL[r.tp] || VRC_COL.X, pts: rvPts(r), dep: r.tp === 'S' ? r.dep : null });

  // «Usar» un procedimiento: solo donde tiene sentido, sin cambiar el origen ni el destino sin avisar
  function procUse(pr) {
    const ad = pr.ad, arp = PROC && PROC.ads[ad]; if (!arp) return { ok: false, why: 'No hay datos.' };
    const fix = procPts(pr).filter(q => q.fix).map(q => ({ lat: q.lat, lon: q.lon, w: q.name, c: true }));
    const adPt = ptOf(A() && A().get(ad) ? A().get(ad) : { lat: arp.arp[0], lon: arp.arp[1], i: ad, n: arp.n });
    const first = route[0], last = route.length > 1 ? route[route.length - 1] : null;
    if (pr.tp === 'S') {
      if (!route.length) return { ok: true, run: () => ops.insertMany([adPt, ...fix], 0, `Usaste «${pr.id}»`) };
      if (first && first.i === ad) return { ok: true, run: () => ops.insertMany(fix, 1, `Usaste «${pr.id}»`) };
      return { ok: false, why: `Disponible cuando tu origen es ${ad}.` };
    }
    if (last && last.i === ad) return { ok: true, run: () => ops.insertMany(fix, route.length - 1, `Usaste «${pr.id}»`) };
    return { ok: false, why: `Disponible cuando tu destino es ${ad}.` };
  }
  // Pone el trazado de una carta VRC como puntos de giro de la ruta (el primero/último, si caen junto a un aeródromo, pasan a ser ese aeródromo)
  function useVrc(it) {
    const pts = simplify(it.p, 0.12, 12).map(q => ({ lat: +q[0].toFixed(5), lon: +q[1].toFixed(5) }));
    const a = A(), f = it.desde && a && a.get(it.desde.i), t = it.hasta && a && a.get(it.hasta.i);
    if (f && f.lat != null) pts[0] = ptOf(f);
    if (t && t.lat != null) pts[pts.length - 1] = ptOf(t);
    if (route.length && route[route.length - 1].i && pts[0].i === route[route.length - 1].i) pts.shift();
    ops.insertMany(pts, route.length, `Usaste «${vrcName(it)}»`);
    showRoute();
  }
  // «Usar» una ruta visual: sus puntos entran a la ruta (las salidas justo después del origen, las llegadas justo antes del destino); nunca cambia origen ni destino sin avisar
  function rvUse(r) {
    const all = rvPts(r), ads = r.ads || [], o = route.length ? route[0].i : null, d = route.length > 1 ? route[route.length - 1].i : null;
    if (!all.length) return { ok: false, why: 'Esta ruta no tiene puntos con posición.' };
    if (r.tp === 'S' && route.length && !(o && ads.includes(o))) return { ok: false, why: `Disponible cuando tu origen es ${ads.join(' o ')}.` };
    if (r.tp === 'L' && route.length && !(d && ads.includes(d))) return { ok: false, why: `Disponible cuando tu destino es ${ads.join(' o ')}.` };
    const pts = all.filter(q => !q.arp).map(q => ({ lat: +q.lat.toFixed(5), lon: +q.lon.toFixed(5), w: q.name, ...(q.pub ? {} : { c: true }) }));
    if (!pts.length) return { ok: false, why: 'Esta ruta solo une aeródromos: no hay puntos que agregar.' };
    const adPt = k => { const a = A() && A().get ? A().get(k) : null; return a && a.lat != null ? ptOf(a) : null; };
    const text = `Usaste «${rvTitle(r)}»`;
    return {
      ok: true,
      run: () => {
        if (!route.length) {
          const seq = [], f = r.trz[0], l = r.trz[r.trz.length - 1];
          if (/^SC[A-Z]{2}$/.test(f) && adPt(f)) seq.push(adPt(f));
          seq.push(...pts);
          if (/^SC[A-Z]{2}$/.test(l) && adPt(l)) seq.push(adPt(l));
          ops.insertMany(seq, 0, text, r.tp === 'S' ? r.dep : null);
        } else if (r.tp === 'S') ops.insertMany(pts, 1, text, r.dep);
        else if (route.length >= 2) ops.insertMany(pts, route.length - 1, text);
        else ops.insertMany(pts, route.length, text);
      },
    };
  }
  function useRv(r) { const u = rvUse(r); if (u.ok) { u.run(); showRoute(); } return u; }
  // Desde Información: lleva a la pestaña Ruta y encuadra la ruta nueva
  function showRoute() { if (window.APP) window.APP.go('ruta'); fitRoute(); }
  function vrcCands() {
    if (!CAN.items.length || !route.length) return [];
    const o = route[0].i, d = route.length > 1 ? route[route.length - 1].i : null;
    return CAN.items.filter(it => it.k === 'ruta' && ((o && it.desde && it.desde.i === o) || (d && it.hasta && it.hasta.i === d)));
  }
  // Rutas escritas en el AIP (ENR 7) que sirven a los aeródromos de la ruta
  const rvFor = () => {
    const o = route.length ? route[0].i : null, dst = route.length > 1 ? route[route.length - 1].i : null;
    return RV.rutas.filter(r => (r.tp === 'S' && o && r.ads.includes(o)) || (r.tp === 'L' && dst && r.ads.includes(dst)) || ((r.tp === 'X' || r.tp === 'N') && ((o && r.ads.includes(o)) || (dst && r.ads.includes(dst)))));
  };
  // Procedimientos de Peldehue / La Victoria de los aeródromos de la ruta: salidas del origen, llegadas al destino
  function procFor() {
    if (!PROC) return [];
    const o = route.length ? route[0].i : null, dst = route.length > 1 ? route[route.length - 1].i : null;
    return PROC.procs.filter(pr => (pr.tp === 'S' && pr.ad === o) || (pr.tp === 'L' && pr.ad === dst));
  }

  // ---------- Información: rutas visuales y textos del AIP ----------
  function renderVrc() {                    // los trazos de las cartas ya no se listan aquí: las rutas visuales son líneas finas del mapa (ver drawVrc)
    const box = $('rt_vrc'); if (box) { box.replaceChildren(); box.hidden = true; }
  }
  const inRange = (b, r) => r[0] <= r[1] ? b >= r[0] && b <= r[1] : b >= r[0] || b <= r[1];
  function rvItem(r, sug, to) {
    const d = h('details', null, 'rt-rvi' + (sug ? ' sug' : '')); d.open = !!sug;
    const s = h('summary'); s.append(h('b', r.grupo + (r.titulo ? ' · ' + r.titulo : '')));
    if (sug) s.append(h('em', 'según el rumbo de tu ruta'));
    d.append(s);
    d.append(h('p', r.texto, 'rt-rvt'));
    if (r.com) { const p = h('p', null, 'rt-rvc'); p.append(h('b', 'Comunicaciones: '), document.createTextNode(r.com)); d.append(p); }
    (r.notas || []).forEach(t => d.append(h('p', t, 'rt-rvn')));
    if (r.trz) {
      const p = h('p', null, 'rt-rvp'); p.append(h('b', 'Puntos en el mapa: '), document.createTextNode(rvPts(r).map(q => q.name).join(' → ')));
      d.append(p);
      if (r.sin && r.sin.length) d.append(h('small', 'Sin posición (no se dibuja): ' + r.sin.join(', ') + '.', 'rt-rvw'));
      const v = h('button', 'Ver en el mapa con rumbos y distancias', 'rt-pbtn'); v.type = 'button';
      v.addEventListener('click', () => { if (window.APP) window.APP.go('ruta'); setTimeout(() => showRv(r), 60); }); d.append(v);
      const u = rvUse(r), b = h('button', to === 'L' ? 'Agregar los puntos antes del destino' : to === 'S' ? 'Agregar los puntos después del origen' : 'Agregar los puntos a mi ruta', 'rt-pbtn'); b.type = 'button';
      b.disabled = !u.ok; if (!u.ok) b.title = u.why;
      b.addEventListener('click', () => useRv(r)); d.append(b);
      d.append(h('small', 'Posiciones de las cartas VRC (ENR 7.9 y 7.10): referenciales, pueden diferir cerca de 1 km.', 'rt-rvw'));
    }
    d.append(h('small', `AIP Vol. I, ${r.ref} · edición ${r.fecha}`, 'rt-rvf'));
    return d;
  }
  function renderRv() {
    const box = $('rt_rv'); if (!box) return;
    box.replaceChildren();
    const o = route.length ? route[0].i : null, dst = route.length > 1 ? route[route.length - 1].i : null, list = rvFor();
    box.hidden = !list.length; if (!list.length) return;
    const outB = route.length > 1 ? R.inv(route[0], route[1]).brg : null, inB = route.length > 1 ? R.inv(route[route.length - 1], route[route.length - 2]).brg : null;
    box.append(h('h3', 'Rutas visuales publicadas en el AIP (ENR 7)', 'subhead'));
    box.append(h('p', 'Texto del AIP (ENR 7). Prevalecen el AIP vigente y los NOTAM.', 'hint'));
    const group = (title, items, tp) => {
      if (!items.length) return;
      box.append(h('h4', title, 'rt-rvh'));
      const flag = r => !!(r.rng && (tp === 'S' ? outB : tp === 'L' ? inB : null) != null && inRange(tp === 'S' ? outB : inB, r.rng));
      items.slice().sort((a, b) => flag(b) - flag(a)).forEach(r => box.append(rvItem(r, flag(r), tp)));
    };
    group(`Salidas desde ${o}${outB != null ? ` · tu ruta sale hacia ${pad3(outB)}° verdadero` : ''}`, list.filter(r => r.tp === 'S'), 'S');
    group(`Llegadas a ${dst}${inB != null ? ` · tu ruta llega desde ${pad3(inB)}° verdadero` : ''}`, list.filter(r => r.tp === 'L'), 'L');
    group('Cruce de la ciudad y avisos', list.filter(r => r.tp === 'X' || r.tp === 'N'), 'X');
  }

  // ---------- la ruta en el mapa ----------
  function wpIcon(i, text, role, isSel, isMov) {
    const el = h('div', null, 'rt-wp ' + (role === 'origen' ? 'o' : role === 'destino' ? 'd' : '') + (isSel ? ' sel' : '') + (isMov ? ' mv' : ''));
    el.append(h('b', String(i + 1)), h('span', text));
    return L.divIcon({ className: 'rt-wpw', html: el, iconSize: [0, 0] });
  }
  // Ruta con el ascenso inicial del origen calculado (plan.js, withClimbOut): el primer tramo sale por la pista y vira al alcanzar la altitud de viraje
  const xr = r => { const a = window.APP; return a && a.climbOut ? P.withClimbOut(r, a.climbOut, num('ru_var')) : r; };
  const routeX = () => xr(route);
  const legsX = () => R.legsOf(routeX());
  // Punto donde termina el ascenso inicial y empieza el viraje hacia el primer waypoint
  function coMarker(co, alt, pane) {
    const el = h('div', null, 'rt-co'); el.append(h('i'), h('span', `${nf(alt)} ft`));
    return L.marker([co.lat, co.lon], { pane, interactive: false, keyboard: false, icon: L.divIcon({ className: 'rt-cow', html: el, iconSize: [0, 0] }) });
  }
  let legsKey = '';
  function renderRoute() {
    if (!map) return;
    ptMarkers.forEach(m => map.removeLayer(m)); ptMarkers = [];
    legMarkers.forEach(m => map.removeLayer(m)); legMarkers = [];
    const lx = legsX(), co = lx[0] && lx[0].co, dep = route[0] && route[0].dep;
    legsKey = lx.length ? [lx[0].tc.toFixed(1), lx[0].nm.toFixed(2)].join('|') : '';
    const ll0 = route.map(p => [p.lat, p.lon]), ll = co ? [ll0[0], [co.lat, co.lon], ...ll0.slice(1)] : ll0;
    if (!routeLine) {
      routeHalo = L.polyline(ll, { pane: 'rutaPane', color: '#ffffff', weight: 7.5, opacity: 0.92, interactive: false, lineJoin: 'round' }).addTo(map);
      routeLine = L.polyline(ll, { pane: 'rutaPane', color: '#c84b12', weight: 3.6, opacity: 1, interactive: false, lineJoin: 'round' }).addTo(map);
    } else { routeHalo.setLatLngs(ll); routeLine.setLatLngs(ll); }
    if (co && dep) legMarkers.push(coMarker(co, dep.alt, 'rutaPane').addTo(map));
    route.forEach((p, i) => {
      const role = P.role(route.length, i), isMov = moving === i;
      const m = L.marker([p.lat, p.lon], { icon: wpIcon(i, label(p, i), role, sel === i, isMov), draggable: isMov, pane: 'rutaPane', zIndexOffset: sel === i ? 2000 : 1000, keyboard: true, title: `${i + 1}. ${label(p, i)} (${P.roleText(route.length, i).toLowerCase()})`, bubblingMouseEvents: false });
      m.on('click', () => { if (moving != null && moving !== i) return; api.select(i, { reveal: false }); emit('mapsel', { i }); });
      if (isMov) {
        m.on('drag', ev => { const q = ev.target.getLatLng(), l2 = route.map((x, k) => k === i ? [q.lat, q.lng] : [x.lat, x.lon]); routeLine.setLatLngs(l2); routeHalo.setLatLngs(l2); });
        m.on('dragend', ev => {
          const q = ev.target.getLatLng(), n = P.setCoordsAt(route, i, q.lat, q.lng);
          if (n === route) { renderRoute(); return; }
          setTimeout(() => commit(n, `Moviste «${label(route[i], i)}»`, { sel: i, keepMoving: true }), 0);   // el marcador arrastrado se recrea al terminar de procesar el evento
        });
      }
      m.addTo(map); ptMarkers.push(m);
    });
    for (let i = 1; i < route.length; i++) {
      const lg = lx[i - 1], mid = R.between(lg.co || route[i - 1], route[i], 0.5);            // en el primer tramo con salida, la etiqueta va en el trozo desde el viraje
      const el = h('div', `${pad3(magOf(lg.tc))}°M · ${nf(lg.nm, lg.nm < 10 ? 1 : 0)} NM`, 'rt-leg');
      legMarkers.push(L.marker([mid.lat, mid.lon], { icon: L.divIcon({ className: 'rt-legw', html: el, iconSize: [0, 0] }), interactive: false, keyboard: false, pane: 'rutaPane' }).addTo(map));
    }
    markInRoute(); scheduleDeclutter(); scheduleAim();
  }

  // ---------- etiquetas sin superponerse ----------
  // La ruta, los puntos numerados, el seleccionado y el trazado que se está mirando siempre se ven; el resto cede según su importancia, sin achicar la letra.
  let dcTimer = 0, dcTimer2 = 0;
  // dos pasadas: la segunda espera a que terminen las animaciones de zoom (las etiquetas aún se mueven en la primera)
  function scheduleDeclutter() { clearTimeout(dcTimer); clearTimeout(dcTimer2); dcTimer = setTimeout(declutter, 90); dcTimer2 = setTimeout(declutter, 480); }
  function declutter() {
    if (!map) return;
    const root = map.getContainer(), order = ['.rt-wp span', '.leaflet-foc-pane .rt-fx span', '.leaflet-foc-pane .rt-leg', '.rt-leg:not(.pr)', '.rt-co span', '.rt-leg.pr', '.rt-lw span', '.rt-fx span', '.rt-rf span', '.rt-ad.inroute .rt-lbl', '.rt-ad.t-AP .rt-lbl', '.rt-ad.u-PUB .rt-lbl', '.rt-ad .rt-lbl', '.rt-pp', '.rt-vl'];
    root.querySelectorAll('.rt-hide').forEach(e => e.classList.remove('rt-hide'));
    const vr = root.getBoundingClientRect(), placed = [];
    const box = e => { const r = e.getBoundingClientRect(); return r.width ? { l: r.left - 2, t: r.top - 1, r: r.right + 2, b: r.bottom + 1 } : null; };
    const hit = (a, b) => a.l < b.r && a.r > b.l && a.t < b.b && a.b > b.t;
    root.querySelectorAll('.rt-wp b, .rt-ad i, .rt-lw i, .rt-fx i' + (root.classList.contains('rt-focusing') ? '' : ', .rt-rf i')).forEach(e => { const b = box(e); if (b) placed.push({ ...b, o: e.parentElement }); });   // el símbolo de un punto no tapa su propia etiqueta
    // los controles flotantes (buscador, botones, panel, zoom, atribución) también ocupan lugar: una etiqueta que quedaría debajo de ellos cede
    const pl = $('rt_plan');
    if (pl) pl.querySelectorAll('.rt-search, .rt-rb, .rt-addfab, .rt-panel, .leaflet-control-zoom, .leaflet-control-attribution').forEach(e => { if (!shownEl(e)) return; const r = e.getBoundingClientRect(); if (r.width) placed.push({ l: r.left, t: r.top, r: r.right, b: r.bottom, o: null }); });
    const hide = [], done = new Set();                // un selector más general repite etiquetas ya revisadas: cada una se evalúa una sola vez
    order.forEach((sel0, k) => {
      root.querySelectorAll(sel0).forEach(e => {
        if (done.has(e)) return; done.add(e);
        const b = box(e); if (!b || b.r < vr.left || b.l > vr.right || b.b < vr.top || b.t > vr.bottom) return;
        if (k > 2 && placed.some(p => p.o !== e.parentElement && hit(p, b))) hide.push(e);                    // la ruta numerada (orden 0) siempre se ve; el trazado que se mira (1 y 2) solo cede ante sí mismo: nombres primero, rumbos después
        else if (k === 1 && placed.some(p => p.f && hit(p, b))) hide.push(e);                                       // nombres del trazado: ceden solo ante otros del trazado
        else if (k === 2 && placed.some(p => p.o !== e.parentElement && hit(p, b))) hide.push(e);                  // rumbos del trazado: ceden ante cualquier símbolo, nombre o control
        else placed.push(k > 0 && k <= 2 ? { ...b, f: true } : b);
      });
    });
    hide.forEach(e => e.classList.add('rt-hide'));
  }

  // ---------- resumen y análisis de espacios aéreos ----------
  const limTxt = e => [e.inf, e.sup].filter(Boolean).join(' – ');
  const spans = (lat, lon) => ESP.filter(e => R.inside(e.g, lat, lon)).sort((x, y) => SEV.indexOf(x.tp) - SEV.indexOf(y.tp));
  function spaceLine(e) {
    const t = TYPES[e.tp], r = h('div', null, 'rt-sp'), dot = h('i'); dot.style.background = t.color;
    const txt = h('span'); txt.append(h('b', e.nm), h('small', [limTxt(e), e.cl ? 'clase ' + e.cl : '', e.ap ? 'trazo aproximado' : ''].filter(Boolean).join(' · ')));
    r.append(dot, txt);
    if (e.nt) r.append(h('small', e.nt, 'rt-spn'));
    return r;
  }
  // Espacios que cruza la ruta: es un cálculo pesado, así que se guarda mientras no cambien ruta, altitud ni datos.
  // No depende de las capas que se vean: ocultar una capa no la quita del análisis.
  let airCache = { key: '', val: null };
  function airAnalysis() {
    const alt = window.APP ? window.APP.altitude() : 0;
    const key = JSON.stringify(route) + '|' + alt + '|' + ESP.length;
    if (airCache.key === key) return airCache.val;
    let val = null;
    if (route.length >= 2 && ESP.length) {
      const cx = R.crossings(route, ESP), byId = new Map(ESP.map(e => [e.id, e])), rel = e => R.altRelation(e, alt), crit = [];
      cx.forEach(list => list.forEach(c => { const e = byId.get(c.id); if (['P', 'R', 'D'].includes(e.tp) && rel(e) !== 'below' && rel(e) !== 'above') crit.push(e); }));
      val = { cx, byId, rel, alt, critU: [...new Map(crit.map(e => [e.id, e])).values()] };
    }
    airCache = { key, val };
    return val;
  }
  const critText = a => a.critU.length
    ? `Tu ruta cruza ${a.critU.length === 1 ? 'una zona' : a.critU.length + ' zonas'} prohibida, restringida o peligrosa a tu altitud de crucero (${nf(a.alt)} ft) o con límites que debes revisar: ${a.critU.map(e => e.nm).join('; ')}.`
    : `Sin zonas prohibidas, restringidas ni peligrosas en el trazo a ${nf(a.alt)} ft (comparado con los límites publicados). Revisa igualmente NOTAM y el AIP vigente.`;
  const critCls = a => 'msg ' + (a.critU.some(e => e.tp === 'P') ? 'bad' : a.critU.length ? 'warn' : 'ok');

  // Detalle por tramo (Información adicional > Espacios aéreos)
  function renderAir() {
    const box = $('rt_air'); if (!box) return; box.replaceChildren();
    if (route.length < 2) { box.append(h('p', 'Agrega al menos dos puntos a la ruta.', 'hint')); return; }
    if (!ESP.length) { box.append(h('p', 'Cargando espacios aéreos…', 'hint')); return; }
    const a = airAnalysis(); if (!a) return;
    const { cx, byId, rel } = a;
    box.append(h('div', critText(a), critCls(a)));
    cx.forEach((list, i) => {
      const items = list.map(c => ({ c, e: byId.get(c.id) })).sort((x, y) => SEV.indexOf(x.e.tp) - SEV.indexOf(y.e.tp) || x.c.from - y.c.from);
      const sec = h('div', null, 'rt-air-leg');
      sec.append(h('h4', `Tramo ${i + 1}: ${label(route[i], i)} → ${label(route[i + 1], i + 1)}`));
      if (!items.length) sec.append(h('small', 'Sin espacios aéreos publicados.', 'rt-none'));
      items.forEach(({ c, e }) => {
        const r = rel(e), line = spaceLine(e); line.classList.add('r-' + r);
        const extra = e.tp === 'TMA' ? 'dentro de la TMA' : r === 'in' ? 'a tu altitud' : r === 'below' ? 'bajo el límite inferior' : r === 'above' ? 'sobre el límite superior' : 'revisa los límites (AGL o compuestos)';
        line.querySelector('span').append(h('small', `NM ${nf(c.from, 1)}–${nf(c.to, 1)} del tramo · ${extra}`, 'rt-rel'));
        sec.append(line);
      });
      box.append(sec);
    });
  }
  function renderAll() {
    renderRoute(); renderVrc(); renderRv(); renderAir();
    if (map && vrcKey !== vrcKeyNow()) { drawVrc(); drawProc(); }
    const e = $('rv_empty'); if (e) e.hidden = !$('rt_vrc').hidden || !$('rt_rv').hidden;
  }

  // ---------- selección y arrastre ----------
  const api = {
    select(i, o = {}) {
      sel = (i == null || i < 0 || i >= route.length) ? null : i;
      if (moving != null && moving !== sel) moving = null;
      renderRoute();
      if (sel != null && o.reveal !== false) reveal(route[sel].lat, route[sel].lon);
      emit('select', { sel });
    },
    startMove(i) { const p = route[i]; if (!p || P.official(p)) return false; sel = i; moving = i; renderRoute(); reveal(p.lat, p.lon); emit('moving', { moving }); return true; },
    endMove() { if (moving == null) return; moving = null; renderRoute(); emit('moving', { moving: null }); },
  };

  // ---------- carga de datos ----------
  const hint = msg => { const e = $('rt_hint'); if (e) { e.textContent = msg; e.hidden = false; } };
  async function loadEsp() {
    try {
      const d = window.ESP_DATA || await (await fetch('data/espacios.json')).json();
      ESP = d.esp || [];
      if (map) { drawSpaces(); Object.keys(groupLayers).forEach(applyGroup); }
      renderAir(); emit('route', { sel });
    } catch (e) { hint('No se pudieron cargar los espacios aéreos.'); }
  }
  async function loadCan() {
    try {
      const d = window.CAN_DATA || await (await fetch('data/canales.json')).json();
      CAN = { items: d.items || [], labels: d.labels || [] };
      if (map) { drawCanales(); Object.keys(groupLayers).forEach(applyGroup); }
      renderVrc(); emit('data', {});
    } catch (e) { /* sin la capa de rutas visuales; el resto del mapa sigue funcionando */ }
  }
  async function loadRv() {
    try {
      const d = window.RV_DATA || await (await fetch('data/rutas_visuales.json')).json();
      RV = { puntos: d.puntos || {}, rutas: d.rutas || [] };
      if (map) { drawVrc(); Object.keys(groupLayers).forEach(applyGroup); }
      renderRv(); emit('data', {});
    } catch (e) { /* sin los textos de ENR 7; el resto sigue funcionando */ }
  }
  async function loadRef() {
    try {
      const d = window.REF_DATA || await (await fetch('data/referencias.json')).json();
      REF = d.refs || {};
      if (map) { drawVrc(); Object.keys(groupLayers).forEach(applyGroup); }
      renderRv(); emit('data', {});
    } catch (e) { /* sin las referencias de las cartas: las rutas visuales de ENR 7 quedan solo como texto */ }
  }
  async function loadProc() {
    try {
      PROC = window.PROC_DATA || await (await fetch('data/procedimientos.json')).json();
      if (map) { drawProc(); Object.keys(groupLayers).forEach(applyGroup); }
      emit('data', {});
    } catch (e) { /* sin los procedimientos de Peldehue y La Victoria */ }
  }
  function init() {
    if (typeof L === 'undefined') { hint('No se pudo cargar el mapa.'); return; }
    loadAll();
    document.addEventListener('c172:calc', () => {                         // cada recálculo (combustible, altitud, declinación) actualiza los avisos
      renderAir();
      const lx = legsX();                                                  // y, si cambió el ascenso inicial (temperatura, altitud, declinación), el primer tramo
      if (map && (lx.length ? [lx[0].tc.toFixed(1), lx[0].nm.toFixed(2)].join('|') : '') !== legsKey) renderRoute();
    });
    const v = $('ru_var'); if (v) v.addEventListener('change', () => { renderRoute(); });
    loadEsp(); loadCan(); loadRv(); loadRef(); loadProc();
    if (A()) A().whenReady(() => {
      if (map) { drawAerodromes(); drawVrc(); }
      syncEnds();                                   // el origen y el destino de la ruta guardada son los de Despegue y aterrizaje
      renderAll();
      if (window.APP) window.APP.recalc();
      emit('data', {});
    });
    if (window.APP) window.APP.recalc();           // la ruta guardada ya está cargada: calcular aunque la base de aeródromos tarde o falle
    emit('loaded', {});
    if (document.body.dataset.view === 'ruta') window.MAPA.shown();   // la ruta es el primer paso: el mapa ya está a la vista al abrir la app
  }

  window.MAPA = {
    shown() { if (typeof L === 'undefined') return; if (!map) createMap(); else { map.invalidateSize({ pan: false }); if (!fitted) { fitRoute(); fitted = true; } scheduleDeclutter(); } },
    refresh() { emit('calc', {}); },
    route: () => route,
    labelOf: label,
    // Para la bitácora: zonas P/R/D a la altitud de crucero y espacios controlados que cruza la ruta
    air() {
      const a = airAnalysis(); if (!a) return null;
      const seen = new Map();
      a.cx.forEach(list => list.forEach(c => { const e = a.byId.get(c.id); if (['C', 'CTR', 'ATZ', 'TMA'].includes(e.tp) && !seen.has(e.id)) seen.set(e.id, { nm: e.nm, tp: e.tp, lim: limTxt(e) }); }));
      return { critU: a.critU, alt: a.alt, ctl: [...seen.values()].sort((x, y) => SEV.indexOf(x.tp) - SEV.indexOf(y.tp)) };
    },
    // --- para mapa-ui.js ---
    ...api,
    ops, undo, canUndo: () => hist.size > 0, lastUndo: () => hist.peek(),
    selected: () => sel, moving: () => moving, meta: () => meta,
    saved: () => saved, lib: () => lib, saveApi, libApi, backup, saveState: () => saveState,
    groups: GROUPS, groupOn, setGroup, vista, setVista, setBase, base: () => cfg.base || 'osm', hiddenAir,
    fit: fitRoute, reveal, flyTo(lat, lon, z) { if (map) autoFit = false; if (map) map.setView([lat, lon], z || Math.max(map.getZoom(), 13)); },
    map: () => map, A, types: TYPES, sev: SEV,
    espReady: () => ESP.length > 0, spans, spaceLine, zonesAt, limTxt, airAnalysis, critText, critCls,
    data: { can: () => CAN, rv: () => RV, proc: () => PROC, ref: () => REF },
    vrcInfo, vrcName, vrcEnds, vrcCands, rvFor, procFor, procPts, legsInfo, procUse, useVrc, useRv, rvUse, rvPts, rvTitle, rvVisible,
    showProc, showVrc, showRv, clearFocus, focus: () => focusInfo,
    tmp(lat, lon) { if (!map) return; if (tmpMarker) map.removeLayer(tmpMarker); const el = h('div', null, 'rt-tmp'); el.append(h('i')); tmpMarker = L.marker([lat, lon], { icon: L.divIcon({ className: 'rt-lww', html: el, iconSize: [0, 0] }), interactive: false, keyboard: false, pane: 'rutaPane' }).addTo(map); },
    clearTmp() { if (tmpMarker && map) { map.removeLayer(tmpMarker); tmpMarker = null; } },
    invalidate() { if (map) { map.invalidateSize({ pan: false }); placeCross(); scheduleDeclutter(); } },
    cross: crossLL, aim: () => aimPick, goAim() { if (aimPick) aimPick.go(); },
    fitIfAuto() { if (map && autoFit && route.length) fitRoute(); },       // si la ruta sigue encuadrada, se vuelve a encuadrar con el espacio libre nuevo (panel abierto o cerrado)
    // Recomendación de rutas visuales publicadas: solo las que sirven al origen/destino y al rumbo de esta ruta (nada para un vuelo fuera de esas zonas)
    routeX, xr, legs: legsX,
    recommend() { return { rv: rvVisible(true).filter(r => rvUse(r).ok), proc: procFor().filter(pr => procUse(pr).ok) }; },
    fmtLL, magOf, pad3, nf, STORE_ERR,
  };
  init();
})();
