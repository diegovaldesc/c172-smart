'use strict';
// Pestaña «Ruta», interfaz: búsqueda, fichas inferiores, panel «Mi ruta» (puntos, rutas guardadas, waypoints y rutas visuales)
// y ajuste a la pantalla del teléfono (zonas seguras, teclado). Los textos del AIP se insertan siempre con textContent.
(function () {
  const M = window.MAPA, P = window.PLAN, R = window.RUTA;
  const $ = id => document.getElementById(id);
  if (!M || !P || !$('rt_plan')) return;
  const h = (tag, text, cls) => { const e = document.createElement(tag); if (text != null) e.textContent = text; if (cls) e.className = cls; return e; };
  const { nf, pad3, magOf, fmtLL } = M;
  const label = P.label;
  const plan = $('rt_plan');
  const SVG = 'http://www.w3.org/2000/svg';
  const icon = id => { const s = document.createElementNS(SVG, 'svg'), u = document.createElementNS(SVG, 'use'); s.setAttribute('class', 'ic'); s.setAttribute('aria-hidden', 'true'); u.setAttribute('href', '#i-' + id); s.append(u); return s; };
  // botón con icono y texto; fn se ejecuta al tocarlo
  const btn = (txt, cls, fn, ic) => { const b = h('button', null, cls); b.type = 'button'; if (ic) b.append(icon(ic)); b.append(h('span', txt)); if (fn) b.addEventListener('click', fn); return b; };
  const plural = (n, a, b) => `${nf(n)} ${n === 1 ? a : b}`;
  const norm = s => String(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  const when = d => { try { return new Date(d).toLocaleString('es', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }); } catch (e) { return ''; } };
  const hhmm = d => d ? d.toLocaleTimeString('es', { hour: '2-digit', minute: '2-digit' }) : '';
  const isMobile = () => window.matchMedia('(max-width: 899px)').matches;
  const routeNm = r => R.legsOf(r).reduce((s, l) => s + l.nm, 0);
  const field = (text, input, cls) => { const l = h('label', null, 'fld' + (cls ? ' ' + cls : '')); l.append(document.createTextNode(text), input); return l; };
  const input = (value, o = {}) => { const i = document.createElement('input'); i.type = o.type || 'text'; i.value = value || ''; i.dataset.nosave = '1'; i.autocomplete = 'off'; i.autocapitalize = o.cap || 'sentences'; i.spellcheck = false; if (o.max) i.maxLength = o.max; if (o.ph) i.placeholder = o.ph; if (o.mode) i.inputMode = o.mode; if (o.aria) i.setAttribute('aria-label', o.aria); i.setAttribute('autocorrect', 'off'); return i; };

  // ---------- pantalla: zonas seguras, teclado y altura disponible ----------
  let lastTop = 56, lastBottom = 66;
  function layout() {
    const root = document.documentElement.style, vv = window.visualViewport, ih = window.innerHeight;
    const onRuta = document.body.dataset.view === 'ruta', ae = document.activeElement;
    const typing = !!(ae && /^(INPUT|TEXTAREA|SELECT)$/.test(ae.tagName) && plan.contains(ae));
    const kb = onRuta && isMobile() && typing && !!vv && (ih - vv.height) > 120;
    if (!kb) { document.body.classList.remove('rt-kb'); const tb = $('topbar'), tabs = $('tabs'); lastTop = tb ? tb.offsetHeight : 56; lastBottom = tabs ? tabs.offsetHeight : 66; }
    root.setProperty('--rt-top', lastTop + 'px'); root.setProperty('--rt-bottom', lastBottom + 'px');
    const pn = $('rt_panel'); root.setProperty('--rt-ph', (isMobile() && pn && pn.offsetHeight ? pn.offsetHeight + 10 : 0) + 'px');   // alto del panel flotante: sube los avisos y el control de atribución
    if (kb) { root.setProperty('--rt-vh', vv.height + 'px'); root.setProperty('--rt-off', vv.offsetTop + 'px'); document.body.classList.add('rt-kb'); }
    M.invalidate();
  }
  let lyT = 0; const layoutSoon = () => { clearTimeout(lyT); lyT = setTimeout(layout, 40); };
  window.addEventListener('resize', layoutSoon); window.addEventListener('orientationchange', layoutSoon);
  if (window.visualViewport) { window.visualViewport.addEventListener('resize', layoutSoon); window.visualViewport.addEventListener('scroll', layoutSoon); }
  plan.addEventListener('focusin', layoutSoon); plan.addEventListener('focusout', layoutSoon);
  document.addEventListener('c172:tab', layoutSoon);
  if (window.ResizeObserver) { const ro = new ResizeObserver(layoutSoon); ['topbar', 'tabs', 'rt_panel'].forEach(id => { const e = $(id); if (e) ro.observe(e); }); }

  // ---------- aviso con «Deshacer» y barra de estado ----------
  let toastT = 0;
  function hideToast() { clearTimeout(toastT); $('rt_toast').hidden = true; }
  function toast(text, action) {
    const t = $('rt_toast'); t.replaceChildren(h('span', text));
    if (action) { const b = h('button', action.label); b.type = 'button'; b.addEventListener('click', () => { hideToast(); action.fn(); }); t.append(b); }
    t.hidden = false; clearTimeout(toastT); toastT = setTimeout(hideToast, action ? 9000 : 4500);
  }
  function renderBanner() {
    const b = $('rt_banner'), mv = M.moving(), f = M.focus();
    b.replaceChildren();
    if (mv != null) {
      const p = M.route()[mv];
      b.append(h('span', `Moviendo «${p ? label(p, mv) : ''}»: arrastra el punto en el mapa y toca Listo.`), btn('Listo', null, () => M.endMove()));
    } else if (f) {
      b.append(h('span', `En el mapa: ${f.title} · ${nf(f.total, 1)} NM`), btn('Quitar', null, () => M.clearFocus()));
    } else { b.hidden = true; return; }
    b.hidden = false;
  }

  // ---------- fichas inferiores ----------
  let sheetKind = null, lastFocus = null;
  const FREE = ['add', 'coords', 'layers', 'proc', 'rv'];       // fichas que un toque en el mapa puede reemplazar
  function closeSheet(silent) {
    if (!sheetKind) return;
    if (!silent && (sheetKind === 'add' || sheetKind === 'coords')) pend = null;
    sheetKind = null; plan.classList.remove('has-sheet'); $('rt_sheet').hidden = true; M.clearTmp();
    if (!silent && lastFocus && document.contains(lastFocus)) { try { lastFocus.focus({ preventScroll: true }); } catch (e) { /* sin foco */ } }
    layoutSoon();
  }
  function sheet(kind, title, body, foot, o = {}) {
    if (!sheetKind) lastFocus = document.activeElement;
    sheetKind = kind; plan.classList.add('has-sheet'); hideToast(); $('rt_sheet').classList.toggle('compact', kind === 'rv' || kind === 'proc');   // los trazados dejan ver el mapa: ficha baja
    $('rt_sheet_t').textContent = title;
    const b = $('rt_sheet_b'), f = $('rt_sheet_f'); b.replaceChildren(); f.replaceChildren();
    body(b); if (foot) foot(f);
    $('rt_sheet').hidden = false; b.scrollTop = 0;
    if (!o.noFocus) $('rt_sheet_t').focus({ preventScroll: true });
    M.invalidate();
    if (o.reveal) setTimeout(() => M.reveal(o.reveal[0], o.reveal[1]), 40);
  }
  $('rt_sheet_x').addEventListener('click', () => closeSheet());
  document.addEventListener('keydown', e => {
    if (e.key !== 'Escape') return;
    if (!$('rt_list').hidden) { closeList(); return; }
    if (sheetKind) closeSheet();
  });
  const errBox = () => h('p', null, 'err');
  const setErr = (el, msg) => { el.textContent = msg || ''; el.hidden = !msg; if (msg) el.setAttribute('role', 'alert'); };

  // ---------- candidatos para agregar ----------
  const cand = {
    ad: a => ({ kind: 'ad', title: `${a.i} · ${a.n}`, pt: { lat: a.lat, lon: a.lon, i: a.i, n: a.n }, ad: a }),
    pub: (k, p) => ({ kind: 'pub', title: p.n, pt: { lat: p.lat, lon: p.lon, w: p.n }, p, k }),
    fix: (id, f) => ({ kind: 'calc', title: f.n, pt: { lat: f.lat, lon: f.lon, w: f.corto || f.n, c: true }, f, id }),
    ref: (id, r) => ({ kind: 'ref', title: r.n, pt: { lat: r.lat, lon: r.lon, w: r.c, c: true }, r, id }),
    lib: w => ({ kind: 'lib', title: w.nm, pt: P.wptToPoint(w), w }),
    map: (lat, lon) => ({ kind: 'map', title: 'Punto del mapa', pt: { lat, lon } }),
    coords: (lat, lon) => ({ kind: 'coords', title: 'Punto por coordenadas', pt: { lat, lon } }),
  };
  const typeTag = k => ({ ad: 'Aeródromo del AIP', pub: 'Punto publicado en el AIP (ENR 7.7)', calc: 'Punto de notificación VFR · posición calculada', ref: 'Referencia de las cartas VRC · posición referencial', lib: 'Waypoint propio', map: 'Punto del mapa', coords: 'Punto por coordenadas' })[k];

  function adMeta(a) {
    const rw = (a.rw || []).map(r => r.a + (r.b ? '/' + r.b : '') + (r.l ? ' ' + nf(r.l) + ' m' : '')).join(' · ');
    return [a.c, a.el != null ? 'Elevación ' + nf(a.el) + ' ft' : '', a.uso === 'PVT' ? 'Privado' : a.uso === 'MIL' ? 'Militar' : a.uso === 'PUB' ? 'Público' : '', rw ? 'Pistas ' + rw : ''].filter(Boolean).join(' · ');
  }
  function details(title, fill) { const d = h('details'), s = h('summary', title), c = h('div'); fill(c); d.append(s, c); return d; }
  function adDetails(a) {
    return details('Datos del aeródromo', c => {
      const fq = M.A() && M.A().freqText ? M.A().freqText(a) : '';
      if (fq) c.append(h('p', fq, 'kv rt-fq'));
      if (a.sv) c.append(h('p', 'Servicios: ' + a.sv, 'kv'));
      if (a.hr) c.append(h('p', 'Horario: ' + a.hr, 'kv'));
      if (a.ob) c.append(h('p', 'Observaciones del AIP: ' + a.ob, 'kv'));
      if (a.loc) c.append(h('p', 'Ubicación: ' + a.loc, 'kv'));
      if (!c.childNodes.length) c.append(h('p', 'Sin más datos publicados.', 'kv'));
    });
  }
  function airDetails(lat, lon) {
    const ready = M.espReady(), sp = ready ? M.spans(lat, lon) : [], zi = M.zonesAt(lat, lon), n = sp.length + zi.length;
    return details(!ready ? 'Espacios aéreos en este punto (cargando…)' : n ? `Espacios aéreos en este punto (${n})` : 'Espacios aéreos en este punto (ninguno)', c => {
      if (!ready) c.append(h('p', 'Los espacios aéreos todavía se están cargando.', 'kv'));
      else if (!n) c.append(h('p', 'Sin espacios aéreos publicados en este punto.', 'kv'));
      sp.forEach(e => c.append(M.spaceLine(e)));
      zi.forEach(z => c.append(h('p', `${z.nm} (Peldehue y La Victoria) · ${z.inf} – ${z.sup}`, 'kv')));
    });
  }
  function fixDetails(c) {
    const f = c.f, d = f.desde, rosa = x => x.brg;
    return details('Cómo se calculó esta posición', box => {
      box.append(h('p', `El AIP publica este punto como rumbo y distancia desde cada aeródromo, sin coordenadas: ${d.SCPD.nm} NM al ${rosa(d.SCPD)} de Peldehue (SCPD) y ${d.SCVH.nm} NM al ${rosa(d.SCVH)} de La Victoria de Chacabuco (SCVH).`, 'kv'));
      box.append(h('p', f.cruzado ? 'La posición cumple con los dos aeródromos a la vez (distancias y rumbos).' : `Los dos aeródromos dan posiciones que difieren en ${nf(f.sep, 1)} NM; se usó el promedio.`, 'kv'));
      box.append(h('p', 'Es una posición calculada y referencial. Confirma el punto en el terreno y en el AIP (ENR 7.17 a 7.22).', 'kv'));
      if (f.espera) box.append(h('p', f.espera + '.', 'kv'));
    });
  }

  // ---------- ficha: agregar un punto ----------
  let pend = null;      // punto de la lista después del cual se quiere insertar (botón «Insertar»)
  function openAdd(c, o = {}) {
    if (needStart()) { startFrom(c); return; }                     // sin origen y destino no hay a dónde agregar un waypoint: primero el asistente
    const route = M.route(), editable = c.kind === 'map' || c.kind === 'coords';
    if (o.sel === undefined && pend != null && pend < route.length) { o.sel = pend; o.pref = pend === route.length - 1 ? 'new-dest' : 'after-sel'; }
    let nameI = null, chk = null, slotSel = null;
    const slots = P.slots(route, o.sel != null ? o.sel : M.selected());
    M.tmp(c.pt.lat, c.pt.lon);
    sheet('add', c.kind === 'map' || c.kind === 'coords' ? 'Agregar este punto' : c.title, body => {
      body.append(h('p', typeTag(c.kind), 'kv'));
      const co = h('div', null, 'coords'); co.append(document.createTextNode(fmtLL(c.pt)), h('small', P.fmtCoords(c.pt, 'dec')));
      body.append(co);
      if (c.kind === 'ad') body.append(h('p', adMeta(c.ad), 'kv'));
      if (c.kind === 'pub') body.append(h('p', [c.p.d, c.p.dms].filter(Boolean).join(' · '), 'kv'));
      if (c.kind === 'calc') body.append(h('p', c.f.n + (c.f.corto && c.f.corto !== c.f.n ? ` (en la ruta: ${c.f.corto})` : ''), 'kv'), h('p', 'Posición calculada a partir de datos del AIP; es referencial.', 'note warn'));
      if (c.kind === 'lib') body.append(h('p', 'Waypoint propio guardado en este dispositivo.', 'kv'));
      if (c.kind === 'ref') body.append(h('p', c.r.n + ' · ' + c.r.f, 'kv'), h('p', 'Posición tomada de la carta VRC (ENR 7.9 y 7.10): es referencial y puede diferir cerca de 1 km del lugar real.', 'note warn'));
      if (editable) {
        nameI = input('', { max: P.NAME_MAX, ph: 'Ej. Cancha de Colina', aria: 'Nombre del punto (opcional)' });
        body.append(field('Nombre (opcional)', nameI));
        const near = P.findNear(M.lib(), c.pt.lat, c.pt.lon);
        const l = h('label', null, 'chk'); chk = document.createElement('input'); chk.type = 'checkbox'; chk.dataset.nosave = '1';
        l.append(chk, h('span', near ? `Guardar en Mis waypoints (ya tienes «${near.nm}» en este lugar)` : 'Guardar en Mis waypoints'));
        body.append(l);
        let touched = false; chk.addEventListener('change', () => { touched = true; });
        nameI.addEventListener('input', () => { if (!touched && !near) chk.checked = !!P.clean(nameI.value); });
      }
      const place = h('p', null, 'place');
      if (slots.length > 1 || route.length > 0) {
        slotSel = document.createElement('select'); slotSel.dataset.nosave = '1'; slotSel.setAttribute('aria-label', 'Posición en la ruta');
        slots.forEach((s, k) => { const op = h('option', s.text); op.value = String(s.idx); op.dataset.id = s.id; slotSel.append(op); });
        const pref = o.pref ? slots.find(s => s.id === o.pref) : null; if (pref) slotSel.value = String(pref.idx);
        body.append(field('Posición en la ruta', slotSel));
      }
      const upd = () => { place.textContent = P.placeText(route, slotSel ? +slotSel.value : 0); };
      if (slotSel) slotSel.addEventListener('change', upd); upd(); body.append(place);
      const warn = h('p', null, 'note warn'); warn.hidden = true;
      const sel0 = () => slots.find(s => String(s.idx) === (slotSel ? slotSel.value : '0'));
      const chkDest = () => { const s0 = sel0(); warn.hidden = !(s0 && (s0.id === 'new-dest' || s0.id === 'new-origin' || (s0.id === 'origin' && route.length === 1))); if (!warn.hidden) warn.textContent = s0.id === 'new-dest' ? `Este punto pasará a ser el destino de la ruta (hoy lo es ${label(route[route.length - 1], route.length - 1)}).` : `Este punto pasará a ser el origen de la ruta (hoy lo es ${label(route[0], 0)}).`; };
      if (slotSel) slotSel.addEventListener('change', chkDest); chkDest(); body.append(warn);
      if (c.kind === 'ad') body.append(adDetails(c.ad));
      if (c.kind === 'calc') body.append(fixDetails(c));
      body.append(airDetails(c.pt.lat, c.pt.lon));
      c.err = errBox(); setErr(c.err, ''); body.append(c.err);
    }, foot => {
      foot.append(btn('Cancelar', 'sec', () => closeSheet()));
      if (c.kind === 'lib') foot.append(btn('Editar', 'sec', () => openWptForm(c.w)));
      const ok = btn('Agregar a la ruta', 'primary', () => {
        const pt = { ...c.pt }, nm = nameI ? P.clean(nameI.value) : '';
        if (editable && nm) pt.nm = nm;
        let savedWp = false;
        if (chk && chk.checked) {
          if (!nm) { setErr(c.err, 'Escribe un nombre para guardar el waypoint.'); nameI.focus(); return; }
          const res = M.libApi.add({ nm, lat: pt.lat, lon: pt.lon });
          if (!res.ok) { setErr(c.err, res.err); return; }
          pt.id = res.item.id; savedWp = true;
        }
        const idx = slotSel ? +slotSel.value : 0, at = M.ops.insert(pt, idx, `Agregaste «${label(pt, idx)}»`);
        if (at < 0) { setErr(c.err, 'No se pudo agregar el punto (la ruta admite hasta ' + P.ROUTE_PTS_MAX + ' puntos).'); return; }
        pend = null; closeSheet(true); M.clearTmp();
        if (savedWp) toast(`«${nm}» quedó en Mis waypoints y en la ruta. Deshacer solo la quita de la ruta.`, { label: 'Deshacer', fn: () => M.undo() });
        M.reveal(pt.lat, pt.lon);
      });
      foot.append(ok);
    }, { reveal: [c.pt.lat, c.pt.lon] });
  }

  // ---------- ficha: editar un punto de la ruta ----------
  function openEdit(i) {
    const r = M.route(), p = r[i]; if (!p) return;
    const off = P.official(p); let nameI = null, coordI = null, chk = null;
    sheet('edit', `Punto ${i + 1}: ${label(p, i)}`, body => {
      body.append(h('p', `${P.roleText(r.length, i)} · ${off ? (p.i ? 'Aeródromo del AIP' : p.c ? 'Punto calculado a partir del AIP' : 'Punto publicado en el AIP') : 'Punto propio'}`, 'kv'));
      if (off) {
        const co = h('div', null, 'coords'); co.append(document.createTextNode(fmtLL(p)), h('small', P.fmtCoords(p, 'dec'))); body.append(co);
        body.append(h('p', 'Las coordenadas oficiales no se pueden cambiar. Si necesitas otra posición, crea una copia propia: se mantiene en la misma ubicación y ya puedes editarla y moverla.', 'note'));
        const b = h('button', null, 'opt'); b.type = 'button'; b.append(icon('copy'));
        const t = h('span'); t.append(document.createTextNode('Crear una copia propia'), h('small', `«${label(p, i)} (copia)»: reemplaza a este punto en la ruta`)); b.append(t);
        b.addEventListener('click', () => { M.ops.personalCopy(i); openEdit(i); });
        body.append(b);
        return;
      }
      nameI = input(p.nm || '', { max: P.NAME_MAX, ph: 'Nombre del punto', aria: 'Nombre del punto' });
      coordI = input(P.fmtCoords(p, 'dec'), { cap: 'characters', mode: 'text', aria: 'Coordenadas' });
      body.append(field('Nombre', nameI), field('Coordenadas (latitud y longitud)', coordI));
      const fb = h('p', null, 'ok'); const er = errBox(); setErr(er, '');
      body.append(fb, er, h('p', P.FORMATS, 'fmts'));
      const check = () => { const q = P.parseCoords(coordI.value); if (q.ok) { fb.textContent = `Reconocido: ${fmtLL(q)}`; setErr(er, ''); M.tmp(q.lat, q.lon); } else { fb.textContent = ''; setErr(er, q.err); } return q; };
      coordI.addEventListener('input', check);
      const inLib = p.id && M.lib().some(w => w.id === p.id);
      const l = h('label', null, 'chk'); chk = document.createElement('input'); chk.type = 'checkbox'; chk.dataset.nosave = '1'; chk.checked = !!inLib; chk.disabled = !!inLib;
      l.append(chk, h('span', inLib ? 'Guardado en Mis waypoints' : 'Guardar en Mis waypoints')); body.append(l);
      body.append(h('p', 'Mover en el mapa: usa el botón «Mover» de la lista. El mapa nunca mueve un punto por sí solo.', 'kv'));
      body._check = check; body._err = er;
    }, foot => {
      foot.append(btn('Cancelar', 'sec', () => closeSheet()));
      if (off) { foot.append(btn('Listo', 'primary', () => closeSheet())); return; }
      foot.append(btn('Guardar cambios', 'primary', () => {
        const body = $('rt_sheet_b'), q = body._check();
        if (!q.ok) { coordI.focus(); return; }
        const nm = P.clean(nameI.value);
        let id = p.id;
        if (chk.checked && !chk.disabled) {
          if (!nm) { setErr(body._err, 'Escribe un nombre para guardar el waypoint.'); nameI.focus(); return; }
          const res = M.libApi.add({ nm, lat: q.lat, lon: q.lon }); if (!res.ok) { setErr(body._err, res.err); return; }
          id = res.item.id;
        }
        M.ops.edit(i, { nm, lat: q.lat, lon: q.lon, id });
        closeSheet(true); M.reveal(q.lat, q.lon);
      }));
    });
  }

  // ---------- ficha: capas ----------
  function openLayers() {
    const draw = body => {
      body.replaceChildren();
      const v = M.vista(), seg = h('div', null, 'seg'); seg.setAttribute('role', 'group'); seg.setAttribute('aria-label', 'Vista del mapa');
      [['simple', 'Simple'], ['detalle', 'Detalle']].forEach(([id, t]) => { const b = h('button', t); b.type = 'button'; b.className = v === id ? 'on' : ''; b.setAttribute('aria-pressed', String(v === id)); b.addEventListener('click', () => { M.setVista(id); draw($('rt_sheet_b')); }); seg.append(b); });
      body.append(seg, h('p', v === 'simple' ? 'Vista simple: aeródromos, tus waypoints, las zonas prohibidas, restringidas y peligrosas, y las rutas visuales de tu origen y destino.' : v === 'detalle' ? 'Vista de detalle: todas las capas. Puede haber líneas y etiquetas encimadas; acerca el mapa para separarlas.' : 'Vista personalizada: tú eliges qué capas se dibujan.', 'kv'));
      let sec = '';
      M.groups.forEach(g => {
        if (g.sec !== sec) { sec = g.sec; body.append(h('h3', sec)); }
        const row = h('label', null, 'rt-lrow'), cb = document.createElement('input'); cb.type = 'checkbox'; cb.dataset.nosave = '1'; cb.checked = M.groupOn(g.id);
        cb.addEventListener('change', () => { M.setGroup(g.id, cb.checked); draw($('rt_sheet_b')); });
        const sw = h('span', null, 'rt-sw'); g.sw.forEach(c => { const i = h('i'); i.style.background = c; sw.append(i); });
        const t = h('span', null, 't'); t.append(h('b', g.label), h('small', g.help));
        row.append(cb, sw, t); body.append(row);
        if (g.id === 'vrc') {
          const r2 = h('label', null, 'rt-lrow sub'), c2 = document.createElement('input'); c2.type = 'checkbox'; c2.dataset.nosave = '1'; c2.checked = M.vrcAll();
          c2.addEventListener('change', () => { M.setVrcAll(c2.checked); draw($('rt_sheet_b')); });
          const t2 = h('span', null, 't'); t2.append(h('b', 'Mostrar todas, no solo las de mi origen y destino'), h('small', 'Incluye también los procedimientos de Peldehue y La Victoria.'));
          r2.append(c2, h('span', null, 'rt-sw'), t2); body.append(r2);
        }
      });
      body.append(h('h3', 'Fondo'));
      [['osm', 'Calles (OpenStreetMap)'], ['topo', 'Relieve (OpenTopoMap)'], ['none', 'Sin fondo (solo espacios aéreos)']].forEach(([id, t]) => {
        const row = h('label', null, 'rt-lrow'), rb = document.createElement('input'); rb.type = 'radio'; rb.name = 'rt_base'; rb.dataset.nosave = '1'; rb.checked = M.base() === id;
        rb.addEventListener('change', () => { if (rb.checked) M.setBase(id); });
        row.append(rb, h('span', t, 't')); body.append(row);
      });
      body.append(h('h3', 'Ruta y puntos'));
      const lg = h('div', null, 'rt-legend');
      [['lg-o', 'Origen'], ['lg-m', 'Punto intermedio'], ['lg-d', 'Destino'], ['lg-s', 'Punto seleccionado'], ['lg-w', 'Waypoint propio'], ['lg-f', 'Punto calculado del AIP']].forEach(([c, t]) => { const s = h('span', null, 'lg'); s.append(h('i', null, c), document.createTextNode(t)); lg.append(s); });
      body.append(lg);
      body.append(h('p', 'Ocultar una capa solo la quita del dibujo. El análisis de espacios aéreos de tu ruta sigue activo y su resultado aparece en «Mi ruta». Que un espacio no se vea no significa que tu ruta esté libre de él.', 'note'));
    };
    sheet('layers', 'Capas del mapa', draw, foot => foot.append(btn('Listo', 'primary', () => closeSheet())));
  }

  // ---------- ficha: añadir punto (coordenadas, búsqueda, tocar el mapa) ----------
  function openCoords() {
    let ci = null, go = null, cur = null;
    sheet('coords', 'Añadir waypoint', body => {
      const o1 = h('button', null, 'opt'); o1.type = 'button'; o1.append(icon('search')); const t1 = h('span'); t1.append(document.createTextNode('Buscar aeródromo o punto'), h('small', 'Por código, nombre o waypoint guardado')); o1.append(t1);
      o1.addEventListener('click', () => { closeSheet(true); $('rt_q').focus(); });
      const o2 = h('button', null, 'opt'); o2.type = 'button'; o2.append(icon('pin')); const t2 = h('span'); t2.append(document.createTextNode('Tocar el mapa'), h('small', 'Toca el lugar donde quieres el punto')); o2.append(t2);
      o2.addEventListener('click', () => { closeSheet(true); toast('Toca el mapa donde quieres el punto.'); });
      body.append(o1, o2);
      ci = input('', { cap: 'characters', mode: 'text', ph: '-33.4569 -70.5472', aria: 'Coordenadas' });
      body.append(field('O escribe las coordenadas', ci));
      const fb = h('p', null, 'ok'), er = errBox(); setErr(er, '');
      body.append(fb, er, h('p', P.FORMATS, 'fmts'));
      const check = () => {
        if (!ci.value.trim()) { fb.textContent = ''; setErr(er, ''); cur = null; go.disabled = true; M.clearTmp(); return; }
        const q = P.parseCoords(ci.value);
        if (q.ok) { cur = q; fb.textContent = `Reconocido: ${fmtLL(q)}`; setErr(er, ''); go.disabled = false; M.tmp(q.lat, q.lon); M.reveal(q.lat, q.lon); }
        else { cur = null; fb.textContent = ''; setErr(er, q.err); go.disabled = true; M.clearTmp(); }
      };
      ci.addEventListener('input', check);
      ci.addEventListener('keydown', e => { if (e.key === 'Enter' && cur) { e.preventDefault(); openAdd(cand.coords(cur.lat, cur.lon)); } });
      body._check = check;
    }, foot => {
      foot.append(btn('Cerrar', 'sec', () => closeSheet()));
      go = btn('Continuar', 'primary', () => { if (cur) openAdd(cand.coords(cur.lat, cur.lon)); }); go.disabled = true; foot.append(go);
    }, { noFocus: true });
  }

  // ---------- ficha: nombres, waypoints, guardar ----------
  function openWptForm(w) {
    let ni, ci, er;
    sheet('wpt', w ? 'Editar waypoint' : 'Nuevo waypoint', body => {
      ni = input(w ? w.nm : '', { max: P.NAME_MAX, ph: 'Ej. Cerro Tres Orejas', aria: 'Nombre del waypoint' });
      ci = input(w ? P.fmtCoords(w, 'dec') : '', { cap: 'characters', mode: 'text', ph: '-33.4569 -70.5472', aria: 'Coordenadas' });
      body.append(field('Nombre', ni), field('Coordenadas', ci));
      if (!w && M.map()) {
        const c = M.map().getCenter();
        body.append(btn('Usar el centro del mapa', 'rt-act', () => { ci.value = P.fmtCoords({ lat: +c.lat.toFixed(5), lon: +c.lng.toFixed(5) }, 'dec'); ci.dispatchEvent(new Event('input')); }, 'pin'));
      }
      const fb = h('p', null, 'ok'); er = errBox(); setErr(er, '');
      body.append(fb, er, h('p', P.FORMATS, 'fmts'));
      ci.addEventListener('input', () => { const q = P.parseCoords(ci.value); if (q.ok) { fb.textContent = `Reconocido: ${fmtLL(q)}`; setErr(er, ''); M.tmp(q.lat, q.lon); } else { fb.textContent = ''; setErr(er, ci.value.trim() ? q.err : ''); } });
      body.append(h('p', 'Se guarda en este dispositivo y aparece en el mapa en la capa «Mis waypoints».', 'kv'));
    }, foot => {
      foot.append(btn('Cancelar', 'sec', () => closeSheet()));
      foot.append(btn('Guardar', 'primary', () => {
        const q = P.parseCoords(ci.value); if (!q.ok) { setErr(er, q.err); ci.focus(); return; }
        const res = w ? M.libApi.edit(w.id, { nm: ni.value, lat: q.lat, lon: q.lon }) : M.libApi.add({ nm: ni.value, lat: q.lat, lon: q.lon });
        if (!res.ok) { setErr(er, res.err); ni.focus(); return; }
        closeSheet(true); showPane('wpts');
        toast(`«${P.clean(ni.value)}» guardado en este dispositivo.`);
        if (!M.groupOn('wp')) M.setGroup('wp', true);
        M.flyTo(q.lat, q.lon);
      }));
    }, { noFocus: false });
  }
  function suggestName() {
    const r = M.route(); if (!r.length) return 'Mi ruta';
    return P.uniqueName(M.saved(), r.length === 1 ? label(r[0], 0) : `${label(r[0], 0)} → ${label(r[r.length - 1], r.length - 1)}`);
  }
  function openSave() {
    const r = M.route(); if (!r.length) { toast('Agrega puntos antes de guardar la ruta.'); return; }
    const m = M.meta(), canUpd = !!(m.id && M.saved().some(x => x.id === m.id));
    let ni, er;
    const done = res => {
      if (!res.ok) { setErr(er, res.err); ni.focus(); return; }
      closeSheet(true); showPane('routes'); setPanel('open');
      toast(`Ruta «${res.item.nm}» guardada en este dispositivo.`);
    };
    sheet('save', 'Guardar ruta', body => {
      ni = input(canUpd ? m.nm : suggestName(), { max: P.NAME_MAX, aria: 'Nombre de la ruta' });
      body.append(field('Nombre de la ruta', ni));
      er = errBox(); setErr(er, ''); body.append(er);
      body.append(h('p', `${plural(r.length, 'punto', 'puntos')} · ${nf(routeNm(r))} NM. Se guarda solo en este dispositivo: no se sincroniza con otros. Para llevarla a otro, exporta un respaldo.`, 'kv'));
      ni.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); done(M.saveApi.save(ni.value, !canUpd)); } });
    }, foot => {
      foot.append(btn('Cancelar', 'sec', () => closeSheet()));
      if (canUpd) foot.append(btn('Guardar como nueva', 'sec', () => done(M.saveApi.save(ni.value, true))));
      foot.append(btn(canUpd ? 'Actualizar' : 'Guardar', 'primary', () => done(M.saveApi.save(ni.value, !canUpd))));
    });
  }
  function openRename(id) {
    const rt = M.saved().find(x => x.id === id); if (!rt) return; let ni, er;
    sheet('rename', 'Renombrar ruta', body => { ni = input(rt.nm, { max: P.NAME_MAX, aria: 'Nombre de la ruta' }); er = errBox(); setErr(er, ''); body.append(field('Nombre', ni), er); },
      foot => { foot.append(btn('Cancelar', 'sec', () => closeSheet())); foot.append(btn('Guardar', 'primary', () => { const res = M.saveApi.rename(id, ni.value); if (!res.ok) { setErr(er, res.err); return; } closeSheet(true); toast('Nombre actualizado.'); })); });
  }
  function openDelete(kind, id) {
    const item = kind === 'route' ? M.saved().find(x => x.id === id) : M.lib().find(x => x.id === id); if (!item) return;
    sheet('delete', kind === 'route' ? 'Eliminar ruta guardada' : 'Eliminar waypoint', body => {
      body.append(h('p', kind === 'route' ? `¿Eliminar la ruta «${item.nm}»? La ruta que tienes abierta en el mapa no cambia.` : `¿Eliminar el waypoint «${item.nm}»? Los puntos que ya agregaste a una ruta se conservan.`, 'kv'));
    }, foot => {
      foot.append(btn('Cancelar', 'sec', () => closeSheet()));
      foot.append(btn('Eliminar', 'sec bad', () => {
        const gone = kind === 'route' ? M.saveApi.remove(id) : M.libApi.remove(id);
        closeSheet(true);
        if (!gone) { toast(M.STORE_ERR); return; }
        toast(kind === 'route' ? `Ruta «${gone.nm}» eliminada.` : `Waypoint «${gone.nm}» eliminado.`, { label: 'Deshacer', fn: () => { if (kind === 'route') M.saveApi.restore(gone); else M.libApi.restore(gone); } });
      }));
    });
  }

  // ---------- ficha: procedimientos y trazados visuales ----------
  function legsTable(info) {
    const box = h('div');
    info.legs.forEach(l => { const r = h('div', null, 'leg'); r.append(h('b', pad3(l.mc) + '°'), h('span', `${l.a} → ${l.b}`), h('em', nf(l.nm, 1) + ' NM')); box.append(r); });
    box.append(h('p', `Rumbos magnéticos (declinación ${nf(parseFloat($('ru_var').value) || 0, 1)}° E) y distancias entre puntos. Total ${nf(info.total, 1)} NM.`, 'kv'));
    return box;
  }
  function openProc(pr) {
    const PROC = M.data.proc(), use = M.procUse(pr), ad = PROC.ads[pr.ad];
    sheet('proc', `${pr.id} · ${pr.grupo}`, body => {
      body.append(h('p', `${pr.tp === 'S' ? 'Salida' : 'Llegada'} VFR · ${ad.n} (${pr.ad}) · ${ad.ref}`, 'kv'));
      const pts = M.procPts(pr);
      if (pts.length >= 2) body.append(legsTable(M.legsInfo(pts)));
      else body.append(h('p', 'Esta salida no tiene un trazo en el mapa: las referencias de terreno que usa no tienen posición publicada.', 'note warn'));
      if (pr.alt) body.append(h('p', 'Altitudes: ' + pr.alt, 'kv'));
      if (pr.nota) body.append(h('p', pr.nota, 'kv'));
      body.append(details('Texto del AIP', c => {
        c.append(h('p', pr.texto, 'kv'));
        if (pr.omite && pr.omite.length) c.append(h('p', 'Referencias de terreno sin posición publicada (no se dibujan): ' + pr.omite.join(', ') + '.', 'kv'));
        c.append(h('p', 'Comunicaciones: ' + ad.com + '.', 'kv'), h('p', 'Circuito de tránsito: ' + ad.circuito, 'kv'), h('p', pr.ref, 'kv'));
      }));
      body.append(h('p', 'Los puntos se calculan desde el rumbo y la distancia que publica el AIP; son referenciales. Prevalecen el AIP vigente y los NOTAM.', 'note'));
      if (!use.ok) body.append(h('p', use.why, 'kv'));
    }, foot => {
      foot.append(btn('Quitar del mapa', 'sec', () => { M.clearFocus(); closeSheet(); }));
      const b = btn('Usar en mi ruta', 'primary', () => { use.run(); closeSheet(true); M.clearFocus(); M.fit(); }); b.disabled = !use.ok; foot.append(b);
    });
    if (M.procPts(pr).length >= 2) M.showProc(pr);
  }
  function openRv(r) {
    const use = M.rvUse(r), pts = M.rvPts(r), tipo = r.tp === 'S' ? 'Salida' : r.tp === 'L' ? 'Llegada' : 'Cruce de la ciudad';
    sheet('rv', M.rvTitle(r), body => {
      body.append(h('p', `${tipo} visual · ${r.ads.join(' / ')} · AIP ${r.ref}`, 'kv'));
      if (pts.length >= 2) body.append(legsTable(M.legsInfo(pts)));
      else body.append(h('p', 'Esta ruta no tiene un trazo en el mapa: las referencias de terreno que usa no tienen posición.', 'note warn'));
      if (r.sin && r.sin.length) body.append(h('p', 'Sin posición publicada (no se dibuja): ' + r.sin.join(', ') + '.', 'kv'));
      body.append(details('Texto del AIP', c => {
        c.append(h('p', r.texto, 'kv'));
        if (r.com) c.append(h('p', 'Comunicaciones: ' + r.com, 'kv'));
        c.append(h('p', `AIP Vol. I, ${r.ref} · edición ${r.fecha}`, 'kv'));
      }));
      body.append(h('p', 'Las posiciones salen de los símbolos de las cartas VRC (ENR 7.9 y 7.10): son referenciales y pueden diferir cerca de 1 km del lugar real. Rumbos y distancias son entre esos símbolos. Prevalecen el AIP vigente y los NOTAM.', 'note'));
      if (!use.ok) body.append(h('p', use.why, 'kv'));
    }, foot => {
      foot.append(btn('Quitar del mapa', 'sec', () => { M.clearFocus(); closeSheet(); }));
      const b = btn('Usar en mi ruta', 'primary', () => { use.run(); closeSheet(true); M.clearFocus(); M.fit(); }); b.disabled = !use.ok; foot.append(b);
    });
    if (pts.length >= 2) M.showRv(r);
  }

  // ---------- asistente «Nueva ruta»: primero el origen y el destino, y si quieres un alterno ----------
  const recentGet = () => { try { return P.cleanRecent(JSON.parse(localStorage.getItem(P.RECENT_KEY) || '[]')); } catch (e) { return []; } };
  const recentPush = code => { try { localStorage.setItem(P.RECENT_KEY, JSON.stringify(P.pushRecent(recentGet(), code))); } catch (e) { /* sin almacenamiento: no se recuerda */ } };
  const adObj = code => (M.A() && M.A().get && code) ? M.A().get(code) : null;
  const ptText = p => !p ? '' : p.i ? `${p.i} · ${p.n || (adObj(p.i) || {}).n || ''}`.replace(/ · $/, '') : (p.nm || p.w || fmtLL(p));
  const needStart = () => M.route().length < 2;
  const altCodes = () => (M.A() && M.A().alternates ? M.A().alternates() : []);
  let st = null;       // estado del asistente: { o, d, a: [códigos], view: 'form' | 'o' | 'd' | 'a0' | 'a1', hasRoute }

  function openStart(o = {}) {
    const r = M.route();
    // Una ruta nueva parte sin alternos: los que quedaron guardados son de otro vuelo y no deben colarse al combustible sin que se vean.
    st = { o: r.length ? r[0] : null, d: r.length > 1 ? r[r.length - 1] : null, a: r.length > 1 ? altCodes().slice(0, 2) : [], view: 'form', hasRoute: r.length > 0 };
    const c = o.prefill;
    if (c && (c.kind === 'ad' || c.kind === 'lib')) {                         // un aeródromo o waypoint que se tocó antes de elegir el origen: pasa a ser el origen (o el destino, si ya hay origen)
      if (!st.o) st.o = c.pt; else if (!st.d && !(st.o.i && c.pt.i === st.o.i)) st.d = c.pt;
    }
    st.hint = o.hint || '';
    drawStart();
  }
  const pickTitle = v => v === 'o' ? 'Origen' : v === 'd' ? 'Destino' : v === 'a0' ? 'Aeródromo alterno' : 'Segundo alterno';
  function drawStart() {
    const form = st.view === 'form';
    sheet('start', form ? (st.hasRoute ? 'Origen, destino y alterno' : 'Nueva ruta') : pickTitle(st.view), body => form ? startForm(body) : startPick(body), foot => startFoot(foot), { noFocus: !form });
  }
  function startForm(body) {
    const s = st;
    if (s.hint) body.append(h('p', s.hint, 'note warn'));
    if (!s.hasRoute) body.append(h('p', 'Elige de dónde sales y a dónde vas. El alterno es opcional. Después agregas los waypoints del recorrido.', 'kv'));
    const row = (lab, pt, view, empty, req) => {
      const w = h('div', null, 'rt-srowwrap'), b = h('button', null, 'rt-srow' + (pt ? ' set' : '')); b.type = 'button';
      const t = h('span'); t.append(h('small', lab + (req ? '' : ' (opcional)')), h('b', pt ? ptText(pt) : empty)); b.append(t, icon('next'));
      b.addEventListener('click', () => { s.view = view; drawStart(); });
      w.append(b); return w;
    };
    body.append(row('Origen', s.o, 'o', 'Elige un aeródromo', true), row('Destino', s.d, 'd', 'Elige un aeródromo', true));
    const a0 = s.a[0] ? { i: s.a[0] } : null, a1 = s.a[1] ? { i: s.a[1] } : null;
    const w0 = row('Alterno', a0, 'a0', 'Sin alterno', false);
    if (a0) { const x = btn('', 'rt-srowx', () => { s.a.splice(0, 1); drawStart(); }, 'x'); x.setAttribute('aria-label', `Quitar el alterno ${s.a[0]}`); w0.append(x); }
    body.append(w0);
    if (a0) {
      const w1 = row('Segundo alterno', a1, 'a1', 'Sin segundo alterno', false);
      if (a1) { const x = btn('', 'rt-srowx', () => { s.a.splice(1, 1); drawStart(); }, 'x'); x.setAttribute('aria-label', `Quitar el segundo alterno ${s.a[1]}`); w1.append(x); }
      body.append(w1);
    }
    if (s.o && s.d) {
      const inv = R.inv(s.o, s.d);
      body.append(inv.nm < 0.1
        ? h('p', 'El origen y el destino son el mismo lugar: agrega waypoints para definir el recorrido.', 'note')
        : h('p', `Línea recta: ${nf(inv.nm, inv.nm < 10 ? 1 : 0)} NM · rumbo magnético ${pad3(magOf(inv.brg))}°. Los waypoints la ajustan.`, 'note'));
    }
    if (s.a.length > 1) body.append(h('p', 'Con dos alternos, el combustible se calcula para el más lejano.', 'kv'));
    body.append(h('p', 'Puedes cambiar el origen, el destino o los alternos cuando quieras desde «Mi ruta».', 'kv'));
  }
  function startFoot(foot) {
    const s = st;
    if (s.view !== 'form') { foot.append(btn('Volver', 'sec', () => { s.view = 'form'; drawStart(); })); return; }
    foot.append(btn('Cancelar', 'sec', () => { st = null; closeSheet(); }));
    const ok = btn(M.route().length >= 2 ? 'Actualizar ruta' : 'Crear ruta', 'primary', applyStart); ok.disabled = !(s.o && s.d); foot.append(ok);
  }
  function startPick(body) {
    const s = st, isAlt = s.view[0] === 'a', k = isAlt ? +s.view[1] : -1;
    const inp = input('', { cap: 'off', mode: 'search', aria: pickTitle(s.view), ph: isAlt ? 'Código o nombre (ej. SCEL)' : 'Código, nombre o coordenadas (ej. SCTB)' });
    inp.type = 'search';
    const box = h('div', null, 'adlist rt-pick'); box.setAttribute('role', 'listbox');
    body.append(field(pickTitle(s.view), inp), box);
    const choose = pt => {
      if (isAlt) { const code = pt.i; if (s.a[1 - k] === code) return; s.a[k] = code; s.a = s.a.filter(Boolean); }
      else if (s.view === 'o') s.o = pt; else s.d = pt;
      s.view = 'form'; drawStart();
    };
    const item = (code, name, sub, right, pt, why) => {
      const b = h('button'); b.type = 'button'; b.setAttribute('role', 'option');
      const t = h('div', null, 'adn'); t.append(h('em', name), h('small', why || sub || ''));
      b.append(h('b', code), t, h('span', right || ''));
      if (why) b.disabled = true; else b.addEventListener('click', () => choose(pt));
      box.append(b);
    };
    const adItem = a => {
      const why = isAlt ? (s.d && s.d.i === a.i ? 'Es tu destino' : s.a[1 - k] === a.i ? 'Ya es tu otro alterno' : '') : '';
      item(a.i, a.n, [a.c, a.t === 'AP' ? 'aeropuerto' : ''].filter(Boolean).join(' · '), a.el != null ? nf(a.el) + ' ft' : '', cand.ad(a).pt, why);
    };
    const fill = () => {
      box.replaceChildren();
      const AD = M.A(), t = inp.value.trim();
      if (!AD || !AD.search) { box.append(h('p', 'Cargando los aeródromos…', 'adnote')); return; }
      if (!t) {
        const rec = recentGet().map(adObj).filter(a => a && a.lat != null);
        if (rec.length) { box.append(h('div', 'Usados hace poco', 'adgroup')); rec.forEach(adItem); }
        else box.append(h('p', 'Escribe el código (SCTB), el nombre o la ciudad.', 'adnote'));
        return;
      }
      const ads = AD.search(t, 8).filter(a => a.lat != null);
      if (ads.length) { box.append(h('div', 'Aeródromos', 'adgroup')); ads.forEach(adItem); }
      if (!isAlt) {
        const nt = norm(t), w = M.lib().filter(x => norm(x.nm).includes(nt)).slice(0, 4);
        if (w.length) { box.append(h('div', 'Mis waypoints', 'adgroup')); w.forEach(x => item('◆', x.nm, fmtLL(x), '', P.wptToPoint(x))); }
        const pc = P.parseCoords(t);
        if (pc.ok) { box.append(h('div', 'Coordenadas', 'adgroup')); item('◎', fmtLL(pc), 'Usar este punto', '', { lat: pc.lat, lon: pc.lon }); }
      }
      if (!box.childNodes.length) box.append(h('p', 'Sin coincidencias. Prueba con el código (SCTB), parte del nombre o la ciudad.', 'adnote'));
    };
    inp.addEventListener('input', fill);
    inp.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); const f = box.querySelector('button:not(:disabled)'); if (f) f.click(); } });
    fill();
    setTimeout(() => { try { inp.focus({ preventScroll: true }); } catch (e) { /* sin foco */ } }, 80);
  }
  function applyStart() {
    const s = st; if (!(s.o && s.d)) return;
    const had = M.route().length >= 2, A = M.A();
    M.ops.setEnds(s.o, s.d, had ? 'Cambiaste el origen o el destino' : `Creaste la ruta ${ptText(s.o)} → ${ptText(s.d)}`);
    if (A && A.setAlternates) A.setAlternates(s.a);
    [s.o, s.d].forEach(p => p && p.i && recentPush(p.i)); s.a.forEach(recentPush);
    st = null; closeSheet(true);
    showPane('pts'); setPanel('open'); M.fit();
  }
  // Mientras no haya origen y destino, todo lo que se quiera agregar parte por el asistente
  function startFrom(c) {
    const hint = c && (c.kind === 'ad' || c.kind === 'lib') ? null : 'Primero elige el origen y el destino; después agregas los waypoints.';
    openStart({ prefill: c, hint });
  }
  let autoDone = false;
  function maybeAutoStart() {
    if (autoDone || document.body.dataset.view !== 'ruta' || M.route().length || sheetKind) return;
    const A = M.A(); if (!A || !A.whenReady) { setTimeout(maybeAutoStart, 300); return; }
    A.whenReady(() => { if (!autoDone && document.body.dataset.view === 'ruta' && !M.route().length && !sheetKind) { autoDone = true; openStart(); } });
  }

  // ---------- guardar un waypoint de la ruta con nombre ----------
  function openSaveWpt(i) {
    const p = M.route()[i]; if (!p || P.kind(p) !== 'user') return;
    const near = P.findNear(M.lib(), p.lat, p.lon, 0.05); let ni, er;
    const done = (nm, msg) => { closeSheet(true); if (!M.groupOn('wp')) M.setGroup('wp', true); toast(msg(nm)); };
    sheet('savewp', 'Guardar waypoint', body => {
      body.append(h('p', 'Queda guardado con su nombre y aparece siempre en el mapa, aunque borres la ruta.', 'kv'));
      const co = h('div', null, 'coords'); co.append(document.createTextNode(fmtLL(p)), h('small', P.fmtCoords(p, 'dec'))); body.append(co);
      ni = input(p.nm || '', { max: P.NAME_MAX, ph: 'Ej. Cancha de Colina', aria: 'Nombre del waypoint' });
      body.append(field('Nombre', ni));
      er = errBox(); setErr(er, ''); body.append(er);
      ni.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); save(); } });
      if (near) {
        body.append(h('p', `Ya tienes «${near.nm}» en este lugar. Puedes usarlo en vez de crear otro.`, 'note warn'));
        body.append(btn(`Usar «${near.nm}»`, 'rt-act', () => { M.ops.edit(i, { nm: near.nm, id: near.id }); done(near.nm, n => `«${n}» ya estaba guardado: quedó vinculado a este punto.`); }, 'check'));
      }
      body.append(h('p', 'Se guarda en este dispositivo. Para no perderlo si limpias el navegador, haz un respaldo en «Guardadas».', 'kv'));
    }, foot => {
      foot.append(btn('Cancelar', 'sec', () => closeSheet()));
      foot.append(btn('Guardar', 'primary', save));
    });
    function save() {
      const nm = P.clean(ni.value);
      if (!nm) { setErr(er, 'Escribe un nombre para guardar el waypoint.'); ni.focus(); return; }
      const res = M.libApi.add({ nm, lat: p.lat, lon: p.lon }); if (!res.ok) { setErr(er, res.err); ni.focus(); return; }
      M.ops.edit(i, { nm, id: res.item.id });
      done(nm, n => `«${n}» quedó guardado en este dispositivo y aparecerá siempre en el mapa.`);
    }
  }

  // ---------- panel «Mi ruta» ----------
  let panel = 'peek';
  function setPanel(v) {
    panel = v; plan.dataset.panel = v;
    const t = $('rt_ptoggle'); t.setAttribute('aria-expanded', String(v === 'open'));
    t.setAttribute('title', v === 'open' ? 'Cerrar Mi ruta y recuperar el mapa' : 'Abrir Mi ruta');
    setTimeout(() => { layout(); M.invalidate(); M.fitIfAuto(); const s = M.selected(), r = M.route(); if (s != null && r[s]) M.reveal(r[s].lat, r[s].lon); }, 60);
  }
  $('rt_ptoggle').addEventListener('click', e => { if (swiped) { swiped = false; return; } setPanel(panel === 'open' ? 'peek' : 'open'); });
  let swipeY = null, swiped = false;
  const grip = $('rt_ptoggle');
  grip.addEventListener('touchstart', e => { swipeY = e.touches[0].clientY; swiped = false; }, { passive: true });
  grip.addEventListener('touchend', e => { if (swipeY == null) return; const dy = e.changedTouches[0].clientY - swipeY; swipeY = null; if (Math.abs(dy) > 28) { swiped = true; setPanel(dy < 0 ? 'open' : 'peek'); setTimeout(() => { swiped = false; }, 350); } }, { passive: true });
  let pane = 'pts';
  function showPane(name) {
    pane = name;
    document.querySelectorAll('.rt-ptabs [role=tab]').forEach(b => { const on = b.dataset.pane === name; b.setAttribute('aria-selected', String(on)); b.tabIndex = on ? 0 : -1; });
    ['pts', 'routes', 'wpts', 'vis'].forEach(n => { $('rt_tab_' + n).hidden = n !== name; });
    renderPane(name);
  }
  document.querySelectorAll('.rt-ptabs [role=tab]').forEach(b => {
    b.addEventListener('click', () => { showPane(b.dataset.pane); if (panel !== 'open') setPanel('open'); });
    b.addEventListener('keydown', e => {
      const tabs = [...document.querySelectorAll('.rt-ptabs [role=tab]')], k = tabs.indexOf(b);
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { e.preventDefault(); const n = tabs[(k + (e.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length]; showPane(n.dataset.pane); n.focus(); }
    });
  });

  function renderHead() {
    const r = M.route(), n = r.length, m = M.meta();
    $('rt_ptitle').textContent = m.id ? `Mi ruta · ${m.nm}` : 'Mi ruta';
    let s;
    if (!n) s = 'Sin puntos todavía';
    else s = n === 1 ? `${label(r[0], 0)} · 1 punto` : `${label(r[0], 0)} → ${label(r[n - 1], n - 1)} · ${nf(routeNm(r))} NM`;
    $('rt_psum').textContent = s;
    $('rt_undo').disabled = !M.canUndo();
    $('rt_rev').disabled = n < 2; $('rt_clear').disabled = n === 0;
  }
  function pointTitle(p) {
    if (p.i) { const ad = M.A() ? M.A().get(p.i) : null; return `${p.i} · ${ad ? ad.n : (p.n || '')}`; }
    return label(p, 0) && (p.w || p.nm) ? (p.w || p.nm) : 'Punto sin nombre';
  }
  function renderPoints() {
    const ol = $('rt_pts'), r = M.route(), sel = M.selected(), mv = M.moving(); ol.replaceChildren();
    const unsaved = new Set(P.unsavedIdx(r, M.lib()));          // puntos propios que todavía no están en Mis waypoints
    r.forEach((p, i) => {
      const role = P.role(r.length, i), isSel = i === sel, li = h('li', null, 'rt-pt' + (isSel ? ' sel' : ''));
      li.dataset.i = i;
      const row = h('button', null, 'rt-prow'); row.type = 'button'; row.setAttribute('aria-pressed', String(isSel));
      row.setAttribute('aria-label', `Punto ${i + 1}, ${pointTitle(p)}, ${P.roleText(r.length, i).toLowerCase()}. ${isSel ? 'Seleccionado.' : 'Tócalo para seleccionarlo en el mapa.'}`);
      row.append(h('b', String(i + 1), 'rt-n' + (role === 'origen' ? ' o' : role === 'destino' ? ' d' : '')));
      const nm = h('span', null, 'rt-nm'), em = h('em', pointTitle(p));
      const tag = P.kind(p) === 'user' ? (unsaved.has(i) ? 'sin guardar' : 'guardado') : P.kind(p) === 'calc' ? 'calculado' : P.kind(p) === 'pub' ? 'AIP' : '';
      if (tag) em.append(h('span', tag, 'rt-tag' + (unsaved.has(i) ? ' warn' : '')));
      const leg = i > 0 ? R.inv(r[i - 1], p) : null;
      nm.append(em, h('small', `${P.roleText(r.length, i)}${leg ? ` · ${pad3(magOf(leg.brg))}°M · ${nf(leg.nm, leg.nm < 10 ? 1 : 0)} NM desde el ${i}` : ''}`, 'rt-role'));
      if (!p.i) nm.append(h('small', fmtLL(p)));
      row.append(nm);
      row.addEventListener('click', () => M.select(isSel ? null : i, { reveal: true }));
      if (unsaved.has(i)) {                                    // «Guardar» a la vista en cada waypoint propio que aún no está guardado
        const line = h('div', null, 'rt-pline'), sv = h('button', null, 'rt-save1'); sv.type = 'button';
        sv.append(icon('mark'), h('span', 'Guardar'));
        sv.setAttribute('aria-label', `Guardar «${pointTitle(p)}» con nombre en Mis waypoints`);
        sv.addEventListener('click', () => openSaveWpt(i));
        line.append(row, sv); li.append(line);
      } else li.append(row);
      if (isSel) {
        const nmx = label(p, i), act = h('div', null, 'rt-pact');
        const a = (txt, ic, fn, dis, cls, title) => { const b = btn(txt, cls, fn, ic); b.disabled = !!dis; b.setAttribute('aria-label', `${txt}: ${nmx}`); if (title) b.title = title; return b; };
        act.append(
          a('Subir', 'up', () => M.ops.moveBy(i, -1), i === 0),
          a('Bajar', 'down', () => M.ops.moveBy(i, 1), i === r.length - 1),
          a('Insertar', 'ins', () => { pend = i; openCoords(); toast(`Elige qué insertar después de «${nmx}»: busca, toca el mapa o escribe coordenadas.`); }, false, '', 'Insertar un punto después de este'),
          a('Editar', 'edit', () => openEdit(i)),
          a(mv === i ? 'Listo' : 'Mover', 'move', () => { if (mv === i) M.endMove(); else { if (M.startMove(i)) { if (isMobile()) setPanel('peek'); } } }, P.official(p), '', P.official(p) ? 'Los puntos oficiales no se mueven: crea una copia propia desde Editar.' : 'Mover arrastrando en el mapa'),
          a('Quitar', 'trash', () => M.ops.remove(i), false, 'bad'));
        li.append(act);
      }
      ol.append(li);
    });
    $('rt_empty').hidden = r.length > 0;
    const s = ol.querySelector('.rt-pt.sel'); if (s && s.scrollIntoView) s.scrollIntoView({ block: 'nearest' });
  }
  // Origen, destino y alternos a la vista; desde aquí se cambian
  function renderEnds() {
    const box = $('rt_ends'), r = M.route(); box.replaceChildren(); box.hidden = r.length < 1;
    if (!r.length) return;
    const alts = altCodes(), line = (lab, txt, cls) => { const d = h('div', null, 'rt-end'); d.append(h('span', lab), h('b', txt, cls)); return d; };
    box.append(line('Origen', ptText(r[0])));
    if (r.length > 1) box.append(line('Destino', ptText(r[r.length - 1])));
    box.append(line('Alterno', alts.length ? alts.map(c => ptText({ i: c })).join(' · ') : 'sin alterno (opcional)', alts.length ? '' : 'none'));
    box.append(btn(r.length > 1 ? 'Cambiar origen, destino o alterno' : 'Elegir el destino', 'rt-act', () => openStart(), 'edit'));
  }
  // Después del origen y el destino, el paso siguiente son los waypoints
  function renderTodo() {
    const box = $('rt_todo'), r = M.route(); box.replaceChildren(); box.hidden = r.length !== 2;
    if (box.hidden) return;
    box.append(h('b', 'Siguiente: waypoints (opcional)'), h('span', 'Agrega los puntos por donde vas a volar: busca un lugar, toca el mapa o escribe coordenadas.'), btn('Añadir waypoint', 'rt-act acc', openCoords, 'plus'));
  }
  // Rutas visuales publicadas: solo una recomendación, y solo si el vuelo sale o llega a una zona donde existen
  const used = pts => { const r = M.route(); const nm = pts.filter(q => !q.arp && q.name); return nm.length > 0 && nm.every(q => r.some(p => (p.w || '') === q.name)); };
  function recoItems() {
    const rec = M.recommend(), out = [];
    rec.rv.forEach(x => { const pts = M.rvPts(x); if (!used(pts)) out.push({ kind: 'rv', x, pts, use: M.rvUse(x), title: M.rvTitle(x), tp: x.tp }); });
    rec.proc.forEach(x => { const pts = M.procPts(x).filter(q => q.fix); if (!used(pts)) out.push({ kind: 'proc', x, pts: M.procPts(x), use: M.procUse(x), title: x.grupo, tp: x.tp }); });
    return out;
  }
  function renderReco() {
    const box = $('rt_reco'), r = M.route(); box.replaceChildren();
    const items = r.length >= 2 && M.data.rv() ? recoItems() : [];
    box.hidden = !items.length;
    if (!items.length) return;
    const o = r[0].i, d = r[r.length - 1].i, tps = new Set(items.map(i => i.tp));
    const what = tps.has('S') && tps.has('L') ? 'salidas y llegadas visuales' : tps.has('S') ? 'salidas visuales' : 'llegadas visuales';
    box.append(h('b', `Recomendación: ${what} publicadas`));
    const parts = [tps.has('S') && o ? `sale de ${o}` : '', tps.has('L') && d ? `llega a ${d}` : ''].filter(Boolean);
    box.append(h('p', `Tu vuelo ${parts.join(' y ')} y el AIP publica rutas visuales para esa zona (ENR 7). Si las vas a usar, cárgalas aquí; si no, ignora este aviso. Prevalecen el AIP vigente y las instrucciones de ATC.`, 'kv'));
    items.slice(0, 3).forEach(it => {
      const inf = it.pts.length > 1 ? M.legsInfo(it.pts) : null;
      const act = [btn(it.pts.length > 1 ? 'Ver en el mapa' : 'Ver texto', null, () => { (it.kind === 'rv' ? openRv : openProc)(it.x); if (isMobile()) setPanel('peek'); }, 'eye'), btn('Usar', 'acc', () => { it.use.run(); M.fit(); }, 'plus')];
      box.append(vItem(it.tp === 'L' ? '#e0222d' : '#0a9a3a', it.title, `${it.tp === 'L' ? 'Llegada' : 'Salida'}${inf ? ' · ' + nf(inf.total, 1) + ' NM' : ''}`, act));
    });
    if (items.length > 3) box.append(btn(`Ver las ${items.length} rutas`, 'rt-act', () => showPane('vis'), 'eye'));
  }
  // La pestaña «Visuales» solo aparece si hay rutas visuales para el origen o el destino (un vuelo en Puerto Montt no las necesita)
  function updateVisTab() {
    const r = M.route(), tab = $('rtt_vis'), show = r.length > 0 && !!M.data.rv() && !!(M.rvFor().length || M.procFor().length);
    tab.hidden = !show;
    if (!show && pane === 'vis') showPane('pts');
  }
  function renderSummary() {
    const sum = $('rt_sum'), box = $('rt_alerts'), r = M.route(), APP = window.APP;
    box.replaceChildren(); sum.replaceChildren(); sum.hidden = r.length < 2;
    if (r.length < 2) return;
    const nm = routeNm(r), T = APP && APP.trip && APP.trip();
    const item = (v, l) => { const d = h('div'); d.append(h('b', v), h('span', l)); return d; };
    sum.append(item(nf(nm) + ' NM', r.length === 2 ? '1 tramo' : (r.length - 1) + ' tramos'));
    if (T && T.pl) sum.append(item(APP.hm(T.flightMin / 60), 'de vuelo'), item(APP.dF(T.total), 'a cargar, con reserva'));
    if (!M.espReady()) { box.append(h('p', 'Cargando espacios aéreos…', 'hint')); return; }
    const a = M.airAnalysis(); if (!a) return;
    const m = h('div', M.critText(a) + ' ', M.critCls(a)), b = h('button', 'Ver el detalle', 'linkbtn'); b.type = 'button';
    b.addEventListener('click', () => { if (APP) APP.go('info', 'air'); });
    m.append(b); box.append(m);
    const hid = M.hiddenAir();
    if (hid.length) box.append(h('p', `Capas ocultas en el dibujo: ${hid.join('; ')}. El análisis de tu ruta las incluye igual.`, 'hint'));
  }
  function renderSave() {
    const s = M.saveState(), el = $('rt_save'), n = M.route().length;
    if (s.ok === false) { el.className = 'rt-save bad'; el.textContent = s.err; }
    else if (s.ok) { el.className = 'rt-save ok'; el.textContent = `Guardado en este dispositivo · ${hhmm(s.at)}. Se guarda solo aquí: no se sincroniza con otros dispositivos.`; }
    else { el.className = 'rt-save'; el.textContent = n ? 'Borrador recuperado de este dispositivo.' : ''; }
  }

  // --- rutas guardadas ---
  function download(name, text) {
    const a = document.createElement('a'), url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
    a.href = url; a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 4000);
  }
  function renderRoutes() {
    const box = $('rt_tab_routes'); box.replaceChildren();
    const r = M.route(), m = M.meta(), dirty = M.saveApi.dirty(), saved = M.saved();
    box.append(h('h3', 'Ruta actual'));
    const cur = h('div', null, 'rt-item cur');
    cur.append(h('b', m.id ? `«${m.nm}»` : 'Borrador'));
    cur.append(h('small', !r.length ? 'Aún no hay puntos.' : `${plural(r.length, 'punto', 'puntos')} · ${nf(routeNm(r))} NM · ${m.id ? (dirty ? 'tiene cambios que no están en la ruta guardada' : 'igual a la ruta guardada') : 'el borrador se guarda solo en este dispositivo, sin nombre'}`));
    const bs = h('div', null, 'rt-btns2'); bs.append(btn(m.id && dirty ? 'Guardar cambios…' : 'Guardar con nombre…', 'acc', openSave, 'save')); bs.lastChild.disabled = !r.length;
    cur.append(bs); box.append(cur);
    box.append(h('h3', `Rutas guardadas (${saved.length})`));
    if (!saved.length) box.append(h('p', 'Todavía no guardaste ninguna ruta. Guarda la ruta actual con un nombre para abrirla cuando quieras.', 'hint'));
    saved.forEach(rt => {
      const it = h('div', null, 'rt-item' + (rt.id === m.id ? ' cur' : ''));
      const first = rt.pts[0], last = rt.pts[rt.pts.length - 1];
      it.append(h('b', rt.nm + (rt.id === m.id ? ' · abierta' : '')), h('small', `${label(first, 0)}${rt.pts.length > 1 ? ' → ' + label(last, rt.pts.length - 1) : ''} · ${plural(rt.pts.length, 'punto', 'puntos')} · ${nf(routeNm(rt.pts))} NM${rt.mod ? ' · ' + when(rt.mod) : ''}`));
      const g = h('div', null, 'rt-btns2 c3');
      const ab = btn('Abrir', 'acc', () => { M.saveApi.open(rt.id); toast(`Abriste «${rt.nm}».`, { label: 'Deshacer', fn: () => M.undo() }); }, 'eye');
      g.append(ab, btn('Duplicar', null, () => { const d = M.saveApi.duplicate(rt.id); toast(d ? `Duplicada como «${d.nm}».` : M.STORE_ERR); }, 'copy'), btn('Renombrar', null, () => openRename(rt.id), 'edit'));
      it.append(g);
      const g2 = h('div', null, 'rt-btns2'); g2.append(btn('Eliminar', 'bad', () => openDelete('route', rt.id), 'trash')); it.append(g2);
      box.append(it);
    });
    box.append(h('h3', 'Respaldo'));
    box.append(h('p', 'Las rutas y los waypoints se guardan solo en este navegador y este dispositivo; no se sincronizan con otros. Para llevarlos a otro dispositivo o tener una copia de seguridad, exporta un respaldo y luego impórtalo allí.', 'hint'));
    const bk = h('div', null, 'rt-btns2 c3');
    bk.append(btn('Exportar', null, () => {
      const text = M.backup.json(), name = `c172-smart-respaldo-${new Date().toISOString().slice(0, 10)}.json`;
      try { download(name, text); toast(`Se generó «${name}»: revisa tus descargas.`); } catch (e) { toast('No se pudo generar el archivo. Prueba con «Copiar».'); }
    }, 'dl'),
    btn('Copiar', null, () => { const text = M.backup.json(); if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(() => toast('Respaldo copiado al portapapeles.'), () => toast('No se pudo copiar. Usa «Exportar».')); else toast('Tu navegador no permite copiar. Usa «Exportar».'); }, 'copy'),
    btn('Importar', null, () => $('rt_file').click(), 'ul'));
    box.append(bk);
  }
  $('rt_file').addEventListener('change', async e => {
    const f = e.target.files && e.target.files[0]; e.target.value = ''; if (!f) return;
    let text = ''; try { text = await f.text(); } catch (err) { text = ''; }
    const res = M.backup.preview(text); let useDraft = null;
    sheet('import', res.ok ? 'Importar respaldo' : 'No se puede importar', body => {
      if (!res.ok) { body.append(h('p', res.err, 'err')); body.lastChild.hidden = false; return; }
      const s = res.resumen;
      body.append(h('p', `El respaldo contiene ${plural(s.rutas, 'ruta guardada', 'rutas guardadas')} y ${plural(s.waypoints, 'waypoint', 'waypoints')}${s.ruta ? ` y un borrador de ${plural(s.ruta, 'punto', 'puntos')}` : ''}.`, 'kv'));
      if (s.omitidos) body.append(h('p', `${plural(s.omitidos, 'elemento no válido se omitirá', 'elementos no válidos se omitirán')}.`, 'note warn'));
      body.append(h('p', 'Se suma a lo que ya tienes: no se borra ni se reemplaza nada. Si un nombre ya existe, el importado lleva «(importada)» al final.', 'kv'));
      if (s.ruta) { const l = h('label', null, 'chk'); useDraft = document.createElement('input'); useDraft.type = 'checkbox'; useDraft.dataset.nosave = '1'; l.append(useDraft, h('span', 'Usar el borrador del respaldo como ruta actual (se puede deshacer)')); body.append(l); }
    }, foot => {
      foot.append(btn('Cancelar', 'sec', () => closeSheet()));
      if (res.ok) foot.append(btn('Importar', 'primary', () => {
        const out = M.backup.apply(res, !!(useDraft && useDraft.checked));
        if (!out.ok) { toast(out.err); return; }
        closeSheet(true); showPane('routes');
        toast(`Importado: ${plural(out.agregadas, 'ruta', 'rutas')} y ${plural(out.agregados, 'waypoint', 'waypoints')} en este dispositivo.`);
      }));
    });
  });

  // --- waypoints propios ---
  function renderWpts() {
    const box = $('rt_tab_wpts'); box.replaceChildren();
    const lib = M.lib();
    box.append(h('p', 'Tus puntos con nombre. Se dibujan en el mapa (capa «Mis waypoints») y se pueden agregar a cualquier ruta. Se guardan solo en este dispositivo.', 'hint'));
    const nb = btn('Nuevo waypoint', 'rt-act acc', () => openWptForm(null), 'plus'); nb.style.width = '100%'; box.append(nb);
    box.append(h('h3', `Mis waypoints (${lib.length})`));
    if (!lib.length) box.append(h('p', 'Aún no tienes waypoints. Toca el mapa, escribe un nombre y marca «Guardar en Mis waypoints», o crea uno con el botón de arriba.', 'hint'));
    lib.forEach(w => {
      const it = h('div', null, 'rt-item');
      it.append(h('b', w.nm), h('small', fmtLL(w)));
      const g = h('div', null, 'rt-btns2 c3');
      g.append(btn('Ver', null, () => { if (!M.groupOn('wp')) M.setGroup('wp', true); M.flyTo(w.lat, w.lon); if (isMobile()) setPanel('peek'); }, 'eye'),
        btn('Agregar', 'acc', () => openAdd(cand.lib(w)), 'plus'), btn('Editar', null, () => openWptForm(w), 'edit'));
      it.append(g);
      const g2 = h('div', null, 'rt-btns2'); g2.append(btn('Eliminar', 'bad', () => openDelete('wpt', w.id), 'trash')); it.append(g2);
      box.append(it);
    });
  }

  // --- rutas visuales ---
  function vItem(color, title, sub, actions) {
    const it = h('div', null, 'rt-vitem'), dot = h('i'); dot.style.background = color;
    const tx = h('div'); tx.append(h('b', title), h('small', sub));
    const g = h('div', null, 'rt-btns2'); actions.forEach(a => g.append(a));
    it.append(dot, tx, g); return it;
  }
  function renderVis() {
    const box = $('rt_tab_vis'); box.replaceChildren();
    const PROC = M.data.proc(), rv = M.data.rv(), r = M.route(), all = M.vrcAll();
    const procs = M.procFor();
    const o = r.length ? r[0].i : '', d = r.length > 1 ? r[r.length - 1].i : '';
    const traced = rv.rutas.filter(x => x.trz && x.ads), text = rv.rutas.filter(x => !x.trz && x.tp !== 'N');
    box.append(h('p', all ? 'En el mapa se dibujan todas las rutas visuales.' : 'En el mapa se dibujan solo las rutas de tu origen y tu destino. Cada una es una línea fina con sus puntos de referencia.', 'hint'));
    box.append(btn(all ? 'Mostrar solo las de mi ruta' : 'Mostrar todas en el mapa', 'rt-act', () => { M.setVrcAll(!all); if (!all && !M.groupOn('vrc')) M.setGroup('vrc', true); }, 'eye'));
    const vis = new Set(M.rvVisible().map(x => x.id));            // las que sirven al rumbo de tu ruta van primero y se marcan
    const row = x => {
      const pts = M.rvPts(x), inf = pts.length > 1 ? M.legsInfo(pts) : null, use = M.rvUse(x);
      const act = [btn('Ver en el mapa', null, () => { openRv(x); if (isMobile()) setPanel('peek'); }, 'eye'), btn('Usar', 'acc', () => { use.run(); M.fit(); }, 'plus')];
      act[1].disabled = !use.ok; if (!use.ok) act[1].title = use.why;
      const it = vItem(x.tp === 'L' ? '#e0222d' : x.tp === 'S' ? '#0a9a3a' : '#1f2937', M.rvTitle(x), `${vis.has(x.id) ? 'En el mapa · ' : ''}${inf ? nf(inf.total, 1) + ' NM · ' : ''}${pts.map(q => q.name).join(' → ')}`, act);
      if (!use.ok) it.append(h('small', use.why, 'kv'));
      return it;
    };
    const rel = x => (x.tp === 'S' && o && x.ads.includes(o)) || (x.tp === 'L' && d && x.ads.includes(d)) || (x.tp === 'X' && ((o && x.ads.includes(o)) || (d && x.ads.includes(d))));
    const groups = (parent, list, o2, d2) => {
      [['S', o2 ? `Salidas desde ${o2}` : 'Salidas'], ['L', d2 ? `Llegadas a ${d2}` : 'Llegadas'], ['X', 'Cruce de la ciudad']].forEach(([tp, t]) => {
        const l = list.filter(x => x.tp === tp).sort((a, b) => vis.has(b.id) - vis.has(a.id)); if (!l.length) return;
        parent.append(h('h3', t)); l.forEach(x => parent.append(row(x)));
      });
    };
    const mine = traced.filter(rel), others = traced.filter(x => !rel(x));
    if (mine.length) groups(box, mine, o, d);
    if (others.length) {
      const dt = h('details', null, 'rt-others'); dt.open = !mine.length;
      dt.append(h('summary', mine.length ? `Otras rutas visuales (${others.length})` : `Rutas visuales de Santiago (${others.length})`));
      ['SCTB', 'SCLC'].forEach(ad => {
        const l = others.filter(x => x.ads[0] === ad && x.ads.length === 1); if (!l.length) return;
        dt.append(h('h3', ad === 'SCTB' ? 'Eulogio Sánchez – Tobalaba (SCTB)' : 'Municipal de Vitacura (SCLC)'));
        groups(dt, l, ad, ad);
      });
      const common = others.filter(x => x.ads.length > 1);
      if (common.length) { dt.append(h('h3', 'Comunes a SCTB y SCLC')); common.forEach(x => dt.append(row(x))); }
      box.append(dt);
    }
    if (PROC) {
      box.append(h('h3', 'Peldehue (SCPD) y La Victoria de Chacabuco (SCVH)'));
      if (!procs.length) {
        box.append(h('p', 'Aquí aparecen las salidas de tu origen y las llegadas a tu destino cuando uno de los dos es SCPD o SCVH. Mientras tanto puedes verlos en el mapa.', 'hint'));
        box.append(btn('Mostrar sus procedimientos en el mapa', 'rt-act', () => {
          M.setVrcAll(true); ['proc', 'zi'].forEach(g => M.setGroup(g, true));
          const m = M.map(); if (m) { m.fitBounds(L.latLngBounds([[PROC.ads.SCPD.arp[0], PROC.ads.SCPD.arp[1]], [PROC.ads.SCVH.arp[0], PROC.ads.SCVH.arp[1]], ...Object.values(PROC.fijos).map(f => [f.lat, f.lon])]), { paddingTopLeft: [24, 120], paddingBottomRight: [24, 24] }); }
          if (isMobile()) setPanel('peek');
        }, 'eye'));
      } else {
        [['S', 'Salidas desde'], ['L', 'Llegadas a']].forEach(([tp, t]) => {
          const list = procs.filter(p => p.tp === tp); if (!list.length) return;
          box.append(h('h3', `${t} ${tp === 'S' ? o : d}`));
          list.forEach(pr => {
            const pts = M.procPts(pr), inf = pts.length > 1 ? M.legsInfo(pts) : null, use = M.procUse(pr);
            const act = [btn(pts.length > 1 ? 'Ver en el mapa' : 'Ver texto', null, () => { openProc(pr); if (isMobile()) setPanel('peek'); }, 'eye'), btn('Usar', 'acc', () => { use.run(); M.fit(); }, 'plus')];
            act[1].disabled = !use.ok; if (!use.ok) act[1].title = use.why;
            const it = vItem(tp === 'S' ? '#0a9a3a' : '#e0222d', pr.grupo, inf ? `${pr.id} · ${nf(inf.total, 1)} NM · ${pts.filter(q => q.fix).map(q => q.name).join(' → ') || 'solo texto'}` : `${pr.id} · solo texto: sin posiciones publicadas`, act);
            if (!use.ok) it.append(h('small', use.why, 'kv'));
            box.append(it);
          });
        });
      }
      box.append(h('p', 'Los puntos de notificación se calculan desde el rumbo y la distancia que publica el AIP (ENR 7.17 a 7.24); son referenciales.', 'hint'));
    }
    if (traced.length) box.append(h('p', 'Las posiciones de las rutas de Santiago salen de los símbolos de las cartas VRC (ENR 7.9 y 7.10): son referenciales y pueden diferir cerca de 1 km del lugar real. Los lugares sin símbolo (ríos, puentes, avenidas) no se dibujan: se avisan en cada ruta.', 'hint'));
    if (text.length) {
      box.append(h('p', `${plural(text.length, 'ruta más está descrita', 'rutas más están descritas')} solo con referencias de terreno sin posición: no se pueden dibujar. Léelas en el texto del AIP.`, 'hint'));
      box.append(btn('Abrir el texto del AIP', 'rt-act', () => { if (window.APP) window.APP.go('rt_rv'); }, 'eye'));
    }
    if (!PROC && !traced.length && !text.length) box.append(h('p', 'Agrega un aeródromo de origen o destino para ver sus rutas visuales.', 'hint'));
  }
  function renderPane(name) { if (name === 'pts') { renderEnds(); renderPoints(); renderTodo(); renderReco(); renderSummary(); renderSave(); } else if (name === 'routes') renderRoutes(); else if (name === 'wpts') renderWpts(); else renderVis(); }
  const renderAll = () => { updateVisTab(); renderHead(); renderPane(pane); if (pane !== 'pts') { renderSummary(); renderSave(); } };

  // ---------- búsqueda ----------
  const q = $('rt_q'), list = $('rt_list'), topBox = plan.querySelector('.rt-top'), qx = $('rt_q_x');
  function closeList() { plan.classList.remove('searching'); list.hidden = true; list.replaceChildren(); topBox.classList.remove('listing'); q.setAttribute('aria-expanded', 'false'); }
  function results(text) {
    const groups = [], t = norm(text.trim());
    const pc = P.parseCoords(text);
    if (pc.ok) groups.push({ title: 'Coordenadas', items: [{ code: '◎', name: fmtLL(pc), sub: 'Agregar un punto en estas coordenadas', cand: cand.coords(pc.lat, pc.lon) }] });
    else if (/\d/.test(text) && /^[\d\s.,;°'"′″NSEWOnsewo\-−/]+$/.test(text.trim()) && text.replace(/\D/g, '').length >= 4) groups.push({ title: 'Coordenadas', items: [{ code: '!', name: 'No es una coordenada válida', sub: pc.err, cand: null }] });
    const ad = M.A();
    if (ad && ad.search) { const items = ad.search(text, 6).filter(a => a.lat != null).map(a => ({ code: a.i, name: a.n, sub: [a.c, a.t === 'AP' ? 'aeropuerto' : '', ad.alias && ad.alias(a.i) ? 'también «' + ad.alias(a.i) + '»' : ''].filter(Boolean).join(' · '), right: a.el != null ? nf(a.el) + ' ft' : '', cand: cand.ad(a) })); if (items.length) groups.push({ title: 'Aeródromos', items }); }
    if (t) {
      const w = M.lib().filter(x => norm(x.nm).includes(t)).slice(0, 4).map(x => ({ code: '◆', name: x.nm, sub: fmtLL(x), cand: cand.lib(x) }));
      if (w.length) groups.push({ title: 'Mis waypoints', items: w });
      const pub = Object.entries(M.data.rv().puntos).filter(([k, p]) => norm(p.n + ' ' + p.d).includes(t)).slice(0, 3).map(([k, p]) => ({ code: '◇', name: p.n, sub: `${p.d} · punto publicado (ENR 7.7)`, cand: cand.pub(k, p) }));
      const PROC = M.data.proc(), fx = PROC ? Object.entries(PROC.fijos).filter(([k, f]) => norm(f.n).includes(t)).slice(0, 3).map(([k, f]) => ({ code: '◇', name: f.n, sub: 'Punto de notificación VFR · posición calculada', cand: cand.fix(k, f) })) : [];
      const rf = Object.entries(M.data.ref()).filter(([k, x]) => norm(x.n + ' ' + x.c).includes(t)).slice(0, 4).map(([k, x]) => ({ code: '▲', name: x.n, sub: 'Referencia de las cartas VRC · posición referencial', cand: cand.ref(k, x) }));
      if (pub.length || fx.length || rf.length) groups.push({ title: 'Referencias y puntos publicados', items: [...rf, ...pub, ...fx] });
    }
    return groups;
  }
  function showList() {
    const text = q.value; qx.hidden = !text;
    if (!text.trim()) { closeList(); return; }
    list.replaceChildren();
    const gs = results(text); let any = false;
    gs.forEach(g => {
      list.append(h('div', g.title, 'adgroup'));
      g.items.forEach(it => {
        any = true;
        const b = h('button'); b.type = 'button'; b.setAttribute('role', 'option');
        const t = h('div', null, 'adn'); t.append(h('em', it.name), h('small', it.sub || ''));
        b.append(h('b', it.code), t, h('span', it.right || ''));
        if (it.cand) b.addEventListener('click', () => { closeList(); q.value = ''; qx.hidden = true; q.blur(); openAdd(it.cand); });
        else b.disabled = true;
        list.append(b);
      });
    });
    if (!any) list.append(h('p', 'Sin coincidencias. Prueba con el código (SCTB), parte del nombre o coordenadas.', 'hint'));
    list.hidden = false; topBox.classList.add('listing'); plan.classList.add('searching'); q.setAttribute('aria-expanded', 'true');
  }
  let closing = 0;   // el cierre diferido del blur no debe cerrar una lista que se reabrió al volver a escribir
  q.addEventListener('input', () => { clearTimeout(closing); showList(); });
  q.addEventListener('focus', () => { clearTimeout(closing); plan.classList.add('searching'); if (isMobile() && panel === 'open') setPanel('peek'); if (q.value.trim()) showList(); });
  q.addEventListener('blur', () => { closing = setTimeout(closeList, 200); });
  q.addEventListener('keydown', e => {
    if (e.key === 'Enter') { e.preventDefault(); const f = list.querySelector('button:not(:disabled)'); if (f) f.click(); }
    else if (e.key === 'ArrowDown') { const f = list.querySelector('button:not(:disabled)'); if (f) { e.preventDefault(); clearTimeout(closing); f.focus(); } }
  });
  list.addEventListener('keydown', e => {
    const bs = [...list.querySelectorAll('button:not(:disabled)')], k = bs.indexOf(document.activeElement);
    if (e.key === 'ArrowDown' && k < bs.length - 1) { e.preventDefault(); bs[k + 1].focus(); } else if (e.key === 'ArrowUp') { e.preventDefault(); (k > 0 ? bs[k - 1] : q).focus(); }
  });
  list.addEventListener('focusin', () => clearTimeout(closing));
  list.addEventListener('focusout', () => { closing = setTimeout(() => { if (document.activeElement !== q && !list.contains(document.activeElement)) closeList(); }, 200); });
  qx.addEventListener('click', () => { q.value = ''; qx.hidden = true; closeList(); q.focus(); });

  // ---------- conexión con el mapa y botones ----------
  const onMap = (name, fn) => document.addEventListener('c172:' + name, e => { if (document.body.dataset.view === 'ruta') fn(e.detail); });
  onMap('maptap', d => { if (sheetKind === 'layers') { closeSheet(); return; } if (sheetKind && !FREE.includes(sheetKind)) return; closeList(); openAdd(cand.map(d.lat, d.lon)); });
  const guard = fn => d => { if (sheetKind && !FREE.includes(sheetKind)) return; closeList(); fn(d); };
  onMap('mapad', guard(d => openAdd(cand.ad(d.ad))));
  onMap('maplib', guard(d => openAdd(cand.lib(d.w))));
  onMap('mappub', guard(d => openAdd(cand.pub(d.k, d.p))));
  onMap('mapfix', guard(d => openAdd(cand.fix(d.id, d.fix))));
  onMap('mapproc', guard(d => openProc(d.proc)));
  onMap('maprv', guard(d => openRv(d.r)));
  onMap('mapref', guard(d => openAdd(cand.ref(d.id, d.ref))));
  document.addEventListener('c172:mapsel', e => { const i = e.detail.i; if (sheetKind && sheetKind !== 'layers') return; closeSheet(true); if (panel !== 'open' && isMobile()) { showPane('pts'); setPanel('open'); } else showPane('pts'); void i; });
  document.addEventListener('c172:select', e => { if (pend != null && e.detail && e.detail.sel !== pend) pend = null; if (pane === 'pts') renderPoints(); renderHead(); });
  document.addEventListener('c172:route', () => renderAll());
  ['saved', 'lib', 'data', 'layers', 'calc', 'save', 'focus', 'moving'].forEach(n => document.addEventListener('c172:' + n, () => { renderAll(); if (n === 'focus' || n === 'moving') renderBanner(); }));
  document.addEventListener('c172:undo', e => {
    renderHead();
    const t = e.detail && e.detail.text;
    if (t) toast(t, { label: 'Deshacer', fn: () => M.undo() }); else hideToast();
  });
  $('rt_undo').addEventListener('click', () => { const u = M.undo(); if (u) toast(`Deshiciste: ${u.text.charAt(0).toLowerCase() + u.text.slice(1)}`); });
  $('rt_rev').addEventListener('click', () => M.ops.reverse());
  $('rt_clear').addEventListener('click', () => M.ops.clear());
  $('rt_fit').addEventListener('click', () => { if (M.route().length) M.fit(); else if (M.map()) M.map().setView([-33.45, -70.65], 10); });
  $('rt_layers_btn').addEventListener('click', () => { if (sheetKind === 'layers') closeSheet(); else openLayers(); });
  $('rt_add').addEventListener('click', () => { if (needStart()) openStart(); else openCoords(); });
  $('rt_startbtn').addEventListener('click', () => openStart());
  document.addEventListener('c172:alt', () => { if (pane === 'pts') renderEnds(); });
  document.addEventListener('c172:tab', e => { if (e.detail === 'ruta') maybeAutoStart(); });

  // ---------- arranque ----------
  function init() {
    layout(); setPanel('peek'); showPane('pts'); renderBanner();
    if (document.body.dataset.view === 'ruta') M.shown();
    setTimeout(layout, 300);
    maybeAutoStart();
  }
  window.MAPA_UI = { openAdd, openEdit, openLayers, openCoords, openSave, openWptForm, openProc, openRv, openStart, openSaveWpt, closeSheet, showPane, setPanel, toast, layout, cand, sheetKind: () => sheetKind, panel: () => panel };
  init();
})();
