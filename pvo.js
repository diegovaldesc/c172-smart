'use strict';
// Paso 4 «Resumen» (PVO): bitácora de navegación de la ruta cargada, con el viento de cada tramo, para imprimir (A4 horizontal) o llevar en el celular.
// Todo sale de los mismos cálculos de la app (ruta, viento, combustible, peso y balance, pista). Los textos del AIP se insertan con textContent.
(function () {
  const $ = id => document.getElementById(id);
  const APP = () => window.APP;
  const mk = (tag, text, cls) => { const e = document.createElement(tag); if (text != null) e.textContent = text; if (cls) e.className = cls; return e; };
  const nf = (n, d = 0) => n.toLocaleString('es', { maximumFractionDigits: d, minimumFractionDigits: d });
  const pad3 = n => String(Math.round(n) % 360 || (n > 0.5 ? 360 : 0)).padStart(3, '0');
  const clock = ms => new Date(ms).toLocaleTimeString('es', { hour: '2-digit', minute: '2-digit', hour12: false });
  const dateTxt = ms => new Date(ms).toLocaleDateString('es', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });

  // ---------- revisión previa: qué está confirmado y qué falta ----------
  // st: 'ok' | 'warn' (falta confirmar: el resultado es provisorio) | 'bad' (no se puede dar por bueno) | 'info' (recordatorio)
  function review() {
    const A = APP(), T = A.trip(), V = window.VIAJE, M = A.model(), SUM = A.sum();
    const pts = (window.MAPA && window.MAPA.route) ? window.MAPA.route() : [];
    const items = [], add = (k, st, txt, go) => items.push({ k, st, txt, go });
    if (pts.length < 2) add('Ruta', 'bad', 'Falta crear la ruta con origen y destino.', 'ruta');
    else add('Ruta', 'ok', pts.map((p, i) => A.ptLabel(p, i)).join(' → ') + (T && T.pl ? ` · ${nf(T.pl.nm)} NM` : ''), 'ruta');
    const ex = A.emptyIsExample();
    add('Avión', ex ? 'info' : 'ok', ex ? `${M.nombre}, con el peso vacío y el brazo del ejemplo del POH. Si tienes los de tu matrícula, ingrésalos en «Tu avión».` : `${M.nombre}, con el peso vacío que ingresaste.`, 'plane');
    const wb = SUM.wb;
    add('Peso y balance', !wb ? 'bad' : wb.ok ? 'ok' : 'bad', !wb ? (A.missing().length ? 'Falta ingresar ' + A.missing().join(' y ') + '.' : 'Hay datos incompletos o fuera de rango.') : wb.ok ? `Dentro de límites, ${A.dW(wb.margin)} bajo el MTOW.` : 'Fuera de límites: revísalo.', 'carga');
    if (!T || T.none) add('Combustible', 'bad', 'Sin ruta no hay cálculo.', 'ruta');
    else if (T.err) add('Combustible', 'bad', 'No se puede calcular: ' + T.err, 'carga');
    else if (T.over) add('Combustible', 'bad', 'No llegas sin escala con los tanques llenos.', 'carga');
    else if (!T.entered) add('Combustible', 'bad', 'Falta ingresar el combustible cargado.', 'carga');
    else if (T.short) add('Combustible', 'bad', `No alcanza: faltan ${A.dF(T.total - T.have)}.`, 'carga');
    else add('Combustible', T.wind === 'ok' ? 'ok' : 'warn', `Alcanza: aterrizas con ${A.dF(Math.max(0, T.landGal))}${T.wind === 'ok' ? '' : ' (provisorio: el viento no está definido)'}.`, 'carga');
    if (T && T.wind) add('Viento en la ruta', T.wind === 'ok' ? 'ok' : 'warn',
      T.wind === 'ok' ? V.provenance() : { none: 'Sin viento definido: se supuso aire en calma.', partial: 'Falta el viento de algún tramo: ahí se supuso calma.', stale: 'El viento está desactualizado.' }[T.wind], 'viento');
    else add('Viento en la ruta', 'warn', 'Sin viento definido: se supondría aire en calma.', 'viento');
    [['dep', 'salida'], ['arr', 'llegada']].forEach(([w, name]) => {
      const c = A.cond(w);
      add(`Condiciones de pista (${name})`, c.pending.length ? 'warn' : 'ok', c.pending.length ? `Sin confirmar: ${c.pending.join(', ')}.` : c.src === 'forecast' ? `Pronóstico de modelo${c.edited ? ' (editado a mano)' : ''}.` : 'Escritas por ti.', 'pista');
    });
    add('Meteorología oficial', 'info', 'METAR, TAF y NOTAM: revísalos tú antes de salir; la app no los consulta.');
    return { items, pending: items.filter(i => i.st === 'warn' || i.st === 'bad') };
  }
  const ICON = { ok: '✔', warn: '⚠', bad: '✖', info: 'ⓘ' };
  function paintReview() {
    const box = $('pvo_review'), R = review(), n = R.pending.length, bad = R.items.some(i => i.st === 'bad');
    box.replaceChildren();
    box.append(mk('h2', 'Revisión antes de generar el PVO'));
    box.append(mk('p', n ? `${n} punto${n > 1 ? 's' : ''} por revisar: el PVO saldrá marcado como BORRADOR.` : 'Todo revisado: el PVO saldrá sin marca de borrador.', 'rv-sum ' + (bad ? 'bad' : n ? 'warn' : 'ok')));
    const ul = mk('ul', null, 'rv-list');
    R.items.forEach(i => {
      const li = mk('li', null, 'rv-' + i.st), t = mk('div', null, 'rv-t');
      t.append(mk('b', i.k), mk('span', i.txt));
      li.append(mk('i', ICON[i.st], 'rv-ic'), t);
      if ((i.st === 'warn' || i.st === 'bad') && i.go) { const b = mk('button', 'Revisar', 'mini'); b.type = 'button'; b.dataset.go = i.go; li.append(b); }
      ul.append(li);
    });
    box.append(ul);
  }

  // La hoja se arma una vez como datos y se pinta en pantalla y como texto copiable. Sigue el formulario «Plan de vuelo operacional»:
  // encabezado, tabla de navegación con dos líneas por tramo (arriba lo planificado, abajo lo que se anota en vuelo), aeródromos y notas.
  const mod360 = n => ((n % 360) + 360) % 360;
  const isa = ft => 15 - 1.98 * ft / 1000;                          // temperatura estándar (°C), la misma que usa la app

  function build() {
    const A = APP(), T = A.trip();
    if (!T || T.none || T.err || !T.pl || A.missing().length) return null;
    const { pl, prm, pts } = T, AD = window.AD, V = window.VIAJE, etd = V.etdMs(), M = A.model();
    const fm = g => A.dF(g), hm = mins => A.hm(mins / 60);
    const reg = ($('pl_reg').value || '').trim().toUpperCase(), pilot = ($('pl_pilot').value || '').trim();
    const vari = A.variation(), o = pts[0];
    const varTxt = `${nf(Math.abs(vari), 1)}° ${vari >= 0 ? 'E' : 'W'}`;
    const dist = n => nf(n, n < 10 ? 1 : 0);
    const freqOf = a => (AD && a && AD.freqShort) ? AD.freqShort(a, ['TWR', 'AFIS']) : '';
    const adOf = p => (AD && p && p.i) ? AD.get(p.i) : null;
    const wcaTxt = w => Math.abs(w) >= 0.5 ? (w > 0 ? '+' : '−') + nf(Math.abs(w), 0) + '°' : '0°';
    const wind = (dir, spd) => spd > 0 ? { d: pad3(dir) + '°', v: nf(spd) + ' kt' } : { d: 'calma', v: '' };
    const temp = t => t == null ? { t: '', da: '' } : { t: nf(t) + ' °C', da: nf(prm.alt + 120 * (t - isa(prm.alt))) + ' ft' };
    // los campos de la parte izquierda de un tramo (curso, viento, rumbo) son los mismos para un tramo de la ruta y para el alterno
    const planif = (l, tmp) => { const w = wind(l.wdir, l.wspd), tp = temp(tmp); return { cv: pad3(l.tc) + '°', vm: varTxt, cm: pad3(mod360(l.tc - vari)) + '°', alt: nf(prm.alt), wdir: w.d, wspd: w.v, tmp: tp.t, da: tp.da, tas: nf(prm.tas), gs: nf(l.gs), wca: wcaTxt(l.wca), rm: pad3(l.mh) + '°', crm: pad3(l.mh) + '°', altp: nf(prm.alt), gsp: nf(l.gs) }; };

    // filas: la salida, un tramo por cada punto siguiente y los alternos; cada una ocupa dos líneas en la hoja
    const rows = [];
    let left = T.have - prm.taxi, cum = 0;
    rows.push({ kind: 'sal', name: A.ptLabel(o, 0), sub: 'Rodaje y despegue', freq: freqOf(adOf(o)), eta: clock(etd), comb: fm(prm.taxi), arr: fm(left) });
    pl.legs.forEach((l, i) => {
      left = T.have - prm.taxi - l.galCum; cum += l.nm;
      const q = pts[i + 1], w = T.winds && T.winds[i];
      rows.push({ kind: 'tramo', n: i + 1, from: A.ptLabel(pts[i], i), name: A.ptLabel(q, i + 1), ...planif(l, w ? w.tmp : null), freq: freqOf(adOf(q)),
        dist: dist(l.nm), rem: dist(Math.max(0, pl.nm - cum)), ete: A.mm(l.min), eta: clock(etd + l.minCum * 60000), comb: fm(l.gal), arr: (left < 0 ? '−' : '') + fm(Math.abs(left)) });
    });
    const lw = T.winds && T.winds[T.winds.length - 1];
    const altRow = (x, name) => ({ kind: 'alt', name, sub: 'desde el destino', ...planif(x.leg, lw ? lw.tmp : null), freq: freqOf(x.ad), dist: dist(x.nm), ete: A.mm(x.min), eta: clock(etd + (pl.min + x.min) * 60000), comb: fm(x.gal) });
    if (T.alt) rows.push(altRow(T.alt, 'Alterno ' + T.alt.ad.i));
    const other = T.alts && T.alts.length > 1 ? T.alts.find(a => a !== T.alt) : null;     // segundo alterno: se anota, el combustible cubre el más lejano
    if (other) rows.push(altRow(other, '2.º alterno ' + other.ad.i));

    // encabezado (los tiempos reales quedan en blanco para anotarlos en vuelo)
    const hdr = { reg, pilot, fecha: dateTxt(etd), despegue: clock(etd), tipo: M.nombre, dist: nf(pl.nm) + ' NM', ete: hm(pl.min), comb: fm(T.total), cargado: fm(T.have) };

    // aeródromos de la ruta y alternos, uno por columna
    const aer = [], seen = new Set();
    const addAd = (code, rol) => {
      if (!code || seen.has(code)) return; seen.add(code);
      const a = AD && AD.get(code);
      if (!a) { aer.push({ rol, id: code, nom: '', orient: [], dim: [], elev: '', freq: [] }); return; }
      const f = freqOf(a);
      aer.push({ rol, id: a.i, nom: a.n || '', orient: (a.rw || []).map(r => r.a + (r.b ? '/' + r.b : '')).filter(Boolean),
        dim: (a.rw || []).map(r => r.l ? `${nf(r.l)} × ${r.w || '?'} m` : 'sin dato'), elev: a.el != null ? nf(a.el) + ' ft' : '', freq: f ? f.split(' · ') : [] });
    };
    pts.forEach((p, i) => addAd(p.i, i === 0 ? 'Salida' : i === pts.length - 1 ? 'Destino' : 'En ruta'));
    (T.alts || []).forEach(x => addAd(x.ad.i, 'Alterno'));

    // cajas de resumen
    const boxes = [];
    boxes.push(['Datos del cálculo', [
      ['Avión', M.nombre], ['Ruta', pts.map((p, i) => A.ptLabel(p, i)).join(' → ')],
      ['Altitud de crucero', `${nf(prm.alt)} ft (altitud presión)`],
      ['Crucero', prm.poh ? `${nf(prm.rpm)} RPM · ${nf(prm.bhp)} % · TAS ${nf(prm.tas)} kt · ${nf(prm.gph / A.ff(), 1)} ${A.uf()}/h${prm.extra ? ` (con +${nf(prm.extra)} % sobre el POH)` : ''}` : `TAS ${nf(prm.tas)} kt · ${nf(prm.gph / A.ff(), 1)} ${A.uf()}/h (valores propios)`],
      ['Declinación magnética', varTxt], ['Viento', V.provenance() || 'sin dato (calma)'],
    ]]);
    const landFuel = Math.max(0, T.landGal);
    boxes.push(['Combustible', [
      ['Cargado', fm(T.have)], ['Rodaje + despegue', fm(prm.taxi)], ['Ruta (ascenso + crucero)', fm(pl.galEnroute)],
      ...(T.alt ? [['Alterno ' + T.alt.ad.i, fm(T.alt.gal)]] : []), [`Reserva ${nf(prm.resMin)} min`, fm(pl.galReserve)],
      ['Necesario total', fm(T.total) + (T.over || T.short ? '  ⚠ NO ALCANZA' : '  ✔ alcanza')],
      ['Aterrizas con', `${fm(landFuel)} (${hm(T.landMin)} de vuelo)`],
      ['Autonomía hasta la reserva', (() => { const m = Math.max(0, (T.have - prm.taxi - pl.galReserve) / prm.gph * 60); return `${hm(m)} · hasta las ${clock(etd + m * 60000)}`; })()],
    ]]);
    const WB = A.wb();
    if (WB) {
      const lf = A.wbState(Math.max(0, T.landGal)), ok = w => (A.inEnvelope(w.w, w.cg) ? '✔ dentro' : '⚠ FUERA');
      boxes.push(['Peso y balance', [
        ['Rampa', `${A.dW(WB.ramp.w)} · CG ${nf(WB.ramp.cg, 2)} in · ${ok(WB.ramp)}`],
        ['Despegue', `${A.dW(WB.toff.w)} · CG ${nf(WB.toff.cg, 2)} in · ${ok(WB.toff)}`],
        ['Aterrizaje', `${A.dW(lf.w)} · CG ${nf(lf.cg, 2)} in · ${ok(lf)}`],
        ['Límite de despegue', `${A.dW(M.w.mtow)} (MTOW)`],
      ]]);
    }
    const S = A.sum(), perf = (s, ap, rw, wd, ws, tmp, qnh, len, prov) => !ap ? null : [`${ap.i} · pista ${rw || '—'}`, s ? (s.out ? s.out : `${s.ok === 'ok' ? '✔' : s.ok === 'warn' ? '⚠' : '⚠ NO CABE'} pide ${nf(s.need)} ft${s.mp > 0 ? ` (con +${nf(s.mp)} %)` : ''} de ${nf(len)} ft · viento ${wd || '—'}°/${nf(ws)} kt mag. · ${nf(tmp)} °C · QNH ${nf(qnh)}${prov.length ? ` · ⚠ PROVISORIO: sin confirmar ${prov.join(', ')} (se usaron valores por defecto)` : ''}`) : 'sin cálculo'];
    const g = id => $(id).value, apO = AD ? AD.get(g('fl_from')) : null, apD = AD ? AD.get(g('fl_to')) : null;
    const pr = [];
    const a1 = perf(S.to, apO, g('rwy'), g('wdir'), +g('wspd') || 0, +g('oat') || 0, +g('qnh') || 0, +g('to_len') || 0, A.cond('dep').pending); if (a1) pr.push(['Despegue ' + a1[0], a1[1]]);
    const a2 = perf(S.ld, apD, g('a_rwy'), g('a_wdir'), +g('a_wspd') || 0, +g('a_oat') || 0, +g('a_qnh') || 0, +g('ld_len') || 0, A.cond('arr').pending); if (a2) pr.push(['Aterrizaje ' + a2[0], a2[1]]);
    if (pr.length) boxes.push(['Pista', pr]);

    // espacios aéreos
    const air = window.MAPA && window.MAPA.air ? window.MAPA.air() : null;
    if (air) {
      const lines = [];
      lines.push(['Zonas P/R/D', air.critU.length ? air.critU.map(e => e.nm).join('; ') : 'ninguna a tu altitud (según los límites publicados)']);
      if (air.ctl.length) lines.push(['Espacios controlados', air.ctl.map(e => `${e.nm}${e.lim ? ' (' + e.lim + ')' : ''}`).join('; ')]);
      boxes.push(['Espacios aéreos en la ruta', lines]);
    }

    const notes = [...T.notes];
    if (A.emptyIsExample()) notes.push('Peso y balance con el peso vacío y el brazo del ejemplo del POH, no los de la matrícula.');
    notes.push('Horas locales. Viento: dirección verdadera de donde sopla; WCA positivo = corrección a la derecha. Rumbo compás y los tiempos y combustibles reales se anotan en vuelo.');
    notes.push('Hoja de apoyo a la planificación: no sustituye al POH/AFM, al AIP, al NOTAM ni a la información meteorológica oficial (METAR/TAF/DMC). El piloto al mando decide.');
    if (/Open-Meteo/.test(V.provenance())) notes.push('Datos de viento: Open-Meteo.com (CC BY 4.0), pronóstico de modelo numérico, referencial.');
    // marca de borrador: lo pendiente queda a la vista en la hoja (y en lo que se imprime)
    const R = review(), stamp = R.pending.length ? { bad: R.items.some(i => i.st === 'bad'), text: 'BORRADOR · pendiente: ' + R.pending.map(i => i.k).join('; ') } : null;
    if (stamp) notes.unshift('Supuestos de esta hoja: ' + R.pending.map(i => `${i.k} (${i.txt.replace(/\.$/, '')})`).join(' · ') + '.');
    return { hdr, rows, aer, boxes, notes, stamp, made: Date.now() };
  }

  // ---------- pantalla ----------
  const MIN_FILAS = 9;                                              // la hoja impresa deja filas en blanco hasta completar este número (caben en una página carta o A4)
  function paint(S) {
    const sheet = $('pvo_sheet'); sheet.replaceChildren();
    if (S.stamp) sheet.append(mk('div', S.stamp.text, 'pv-stamp' + (S.stamp.bad ? ' bad' : '')));
    const H = S.hdr;
    const cell = (tag, txt, cls, c, r) => { const e = mk(tag, txt, cls); if (c > 1) e.setAttribute('colspan', c); if (r > 1) e.setAttribute('rowspan', r); return e; };
    const stack = (cls, label, value, sub, c, r) => { const e = cell('td', null, cls, c, r); e.append(mk('span', label), mk('b', value || ' ')); if (sub) e.append(mk('small', sub)); return e; };
    const cols = (tb, ws) => { const cg = mk('colgroup'); ws.forEach(w => { const c = mk('col'); c.setAttribute('width', w + '%'); cg.append(c); }); tb.append(cg); };

    // encabezado: título, matrícula, horas del vuelo, tipo de aeronave, distancia, ETE y combustible
    const top = mk('table', null, 'pv-top'); cols(top, Array(14).fill(100 / 14));
    const title = cell('td', null, 'pv-title', 6, 3); title.append(mk('b', 'PLAN DE VUELO OPERACIONAL'), mk('small', 'C172 Smart · ' + H.fecha));
    const mat = stack('pv-mat', 'Matrícula de la aeronave', H.reg, H.pilot ? 'Piloto: ' + H.pilot : '', 2, 3);
    const tiempo = (a, b, c, d) => [cell('td', a, 'pv-lab', 2), cell('td', b, 'pv-val'), cell('td', c, 'pv-lab', 2), cell('td', d, 'pv-val')];
    const t1 = mk('tr'); t1.append(title, mat, ...tiempo('Hora de puesta en marcha', '', 'Hora de cancelación de FPL', ''));
    const t2 = mk('tr'); t2.append(...tiempo('Hora de despegue', H.despegue, 'Hora de aterrizaje', ''));
    const t3 = mk('tr'); t3.append(...tiempo('Hora de activación de FPL', '', 'Hora de corte de motor', ''));
    const t4 = mk('tr'); t4.append(cell('td', 'DATOS DE LA PLANIFICACIÓN DE LA NAVEGACIÓN', 'pv-band', 6), stack('pv-tot', 'Tipo aeronave', H.tipo, '', 2), stack('pv-tot', 'Distancia total', H.dist, '', 2), stack('pv-tot', 'ETE total', H.ete, '', 2), stack('pv-tot', 'Combustible planificado', H.comb, 'cargado ' + H.cargado, 2));
    top.append(t1, t2, t3, t4);

    // tabla de navegación: 19 columnas; en cada tramo, arriba lo planificado y abajo lo que se anota en vuelo
    const nav = mk('table', null, 'pv-nav'); cols(nav, [5.5, 4.5, 4.5, 5, 5, 3.8, 3.8, 3.5, 4.5, 4.5, 11.9, 4.5, 5.5, 5, 5.5, 5.5, 5.5, 6, 6]);
    const th = (txt, unit, c, r) => { const e = cell('th', txt, '', c, r); if (unit) e.append(mk('small', unit)); return e; };
    const h1 = mk('tr'), h2 = mk('tr'), h3 = mk('tr');
    h1.append(th('PLANIFICACIÓN', '', 3), th('INFORMACIÓN DEL GAMET', '', 2), th('TAS', 'kt', 1, 3), th('GS', 'kt', 1, 3), th('WCA', '', 1, 3), th('RUMBO MAGNÉTICO', '', 1, 3), th('RUMBO COMPÁS', '', 1, 3),
      th('PUNTOS DE CHEQUEO', '', 1, 3), th('CURSO O RUMBO MAGNÉTICO', '', 1, 3),
      th('ALTITUD', 'ft'), th('DISTANCIA DEL TRAMO', 'NM'), th('GS PLANIFICADA', 'kt'), th('TIEMPO ESTIMADO DEL TRAMO (ETE)'), th('HORA ESTIMADA DE ARRIBO (ETA)'), th('COMBUSTIBLE CALCULADO EN EL TRAMO'), th('COMBUSTIBLE ESTIMADO DE ARRIBO'));
    h2.append(th('CURSO VERDADERO'), th('CURSO MAGNÉTICO', '', 1, 2), th('ALTITUD', 'ft', 1, 2), th('DIRECCIÓN VIENTO'), th('TEMPERATURA'),
      th('FRECUENCIA', 'MHz', 1, 2), th('DISTANCIA REMANENTE', 'NM', 1, 2), th('GS ACTUAL', 'kt', 1, 2), th('TIEMPO ACTUAL DEL TRAMO (ATE)', '', 1, 2), th('HORA ACTUAL DE ARRIBO (ATA)', '', 1, 2), th('COMBUSTIBLE USADO EN EL TRAMO', '', 1, 2), th('COMBUSTIBLE ACTUAL DE ARRIBO', '', 1, 2));
    h3.append(th('VARIACIÓN MAGNÉTICA'), th('VELOCIDAD VIENTO'), th('ALTITUD DE DENSIDAD'));
    const hd = mk('thead'); hd.append(h1, h2, h3); nav.append(hd);
    const grp = rs => { const tb = mk('tbody', null, 'pv-grp'); tb.append(...rs); nav.append(tb); };       // cada tramo (sus dos líneas) en su propio grupo: no se parte entre páginas
    const td = (v, cls, r) => { const e = mk('td', v == null ? '' : v, cls || ''); if (r > 1) e.setAttribute('rowspan', r); return e; };
    const tdName = r => { const e = td(r.name, 'l', 2); if (r.sub) e.append(mk('small', r.sub)); return e; };
    const pair = r => {
      const cls = r.kind === 'alt' ? ' pv-alt' : '';
      const a = mk('tr', null, 't1' + cls), b = mk('tr', null, 't2' + cls);
      a.append(td(r.cv), td(r.cm, '', 2), td(r.alt, '', 2), td(r.wdir), td(r.tmp), td(r.tas, '', 2), td(r.gs, '', 2), td(r.wca, '', 2), td(r.rm, '', 2), td(r.rc, '', 2), tdName(r), td(r.crm, '', 2),
        td(r.altp), td(r.dist), td(r.gsp), td(r.ete), td(r.eta), td(r.comb), td(r.arr));
      b.append(td(r.vm), td(r.wspd), td(r.da), td(r.freq), td(r.rem), td(''), td(''), td(''), td(''), td(''));
      return [a, b];
    };
    S.rows.forEach(r => grp(pair(r)));
    for (let i = S.rows.length; i < MIN_FILAS; i++) { const [a, b] = pair({ kind: 'pad' }); a.className += ' pv-pad'; b.className += ' pv-pad'; grp([a, b]); }
    const p1 = mk('div', null, 'pv-page'); p1.append(top, nav);
    const scroll = mk('div', null, 'pv-scroll'); scroll.append(p1);
    sheet.append(scroll);

    // segunda página: información de aeródromos y notas, y el resumen del cálculo
    const p2 = mk('div', null, 'pv-p2'), fila = mk('div', null, 'pv-aerrow');
    const n = Math.max(4, S.aer.length), at = mk('table', null, 'pv-aer');
    const w0 = 12, wn = (100 - w0) / n;
    cols(at, [w0, ...Array(n).fill(wn)]);
    const ah = mk('tr'); ah.append(cell('th', 'INFORMACIÓN DE AERÓDROMOS', '', n + 1)); const ahd = mk('thead'); ahd.append(ah); at.append(ahd);
    const abd = mk('tbody');
    const lines = (e, arr) => { (arr.length ? arr : ['']).forEach(x => e.append(mk('div', x || ' '))); return e; };
    const ar = (k, f) => { const tr = mk('tr'); tr.append(mk('td', k, 'k')); for (let i = 0; i < n; i++) tr.append(S.aer[i] ? f(S.aer[i]) : mk('td', '')); abd.append(tr); };
    ar('Identificación', a => { const e = mk('td'); e.append(mk('div', a.rol, 'r'), mk('div', a.id, 'i')); if (a.nom) e.append(mk('div', a.nom)); return e; });
    ar('Orientación', a => lines(mk('td'), a.orient));
    ar('Dimensiones', a => lines(mk('td'), a.dim));
    ar('Elevación', a => lines(mk('td'), a.elev ? [a.elev] : []));
    ar('Frecuencia', a => lines(mk('td'), a.freq));
    at.append(abd);
    const nt = mk('div', null, 'pv-notas'); nt.append(mk('h3', 'Notas'));
    S.notes.forEach(x => nt.append(mk('p', x)));
    nt.append(mk('p', 'Hoja generada el ' + new Date(S.made).toLocaleString('es') + '.'));
    fila.append(at, nt); p2.append(fila);
    const bx = mk('div', null, 'pv-boxes');
    S.boxes.forEach(([title, lns]) => {
      const b = mk('section', null, 'pv-box'); b.append(mk('h3', title));
      lns.forEach(([k, v]) => { const l = mk('div', null, 'pv-line' + (String(v).length > 70 ? ' long' : '')); l.append(mk('span', k), mk('b', v)); b.append(l); });
      bx.append(b);
    });
    p2.append(bx);
    sheet.append(p2);
  }
  function asText(S) {
    const H = S.hdr;
    const t = ['PLAN DE VUELO OPERACIONAL · BITÁCORA DE NAVEGACIÓN (C172 Smart)', ...(S.stamp ? [S.stamp.text] : []), ''];
    t.push(`Fecha: ${H.fecha}`, `Matrícula: ${H.reg || '________'}${H.pilot ? ' · Piloto: ' + H.pilot : ''}`, `Aeronave: ${H.tipo}`, `Hora de despegue: ${H.despegue} (hora local)`,
      `Distancia total: ${H.dist} · ETE total: ${H.ete} · Combustible planificado: ${H.comb} (cargado ${H.cargado})`);
    t.push('', 'TRAMOS  [curso verd. · viento · rumbo mag. · dist · GS · ETE · ETA · comb. · queda]');
    S.rows.forEach(r => {
      const nombre = r.kind === 'sal' ? `Salida ${r.name}` : r.kind === 'alt' ? r.name : `${r.n}. ${r.from} → ${r.name}`;
      const v = r.wdir ? (r.wspd ? `${r.wdir}/${r.wspd.replace(' kt', '')}` : r.wdir) : '';
      t.push(`${nombre}  |  ${[r.cv && 'CV ' + r.cv, v && 'viento ' + v, r.rm && 'RM ' + r.rm, r.dist && r.dist + ' NM', r.gs && 'GS ' + r.gs, r.ete, r.eta && 'ETA ' + r.eta, r.comb, r.arr && 'queda ' + r.arr].filter(Boolean).join(' · ')}`);
    });
    S.boxes.forEach(([title, lines]) => { t.push('', title.toUpperCase()); lines.forEach(([k, v]) => t.push(`${k}: ${v}`)); });
    t.push('', ...S.notes);
    return t.join('\n');
  }


  let lastText = '';
  function render() {
    if (document.body.dataset.view !== 'pvo') return;              // solo se arma cuando se mira
    paintReview();
    const S = build(), none = !S;
    $('pvo_none').hidden = !none; $('pvo_body').hidden = none;
    if (none) { const T = APP().trip(), mi = APP().missing(); $('pvo_none').textContent = T && T.err ? 'No se puede generar la bitácora: ' + T.err : T && T.pl && mi.length ? 'Ingresa ' + mi.join(' y ') + ' en Avión y carga para generar la bitácora.' : 'Crea una ruta con al menos dos puntos (paso 1) y revisa que los datos estén completos para generar la bitácora.'; lastText = ''; return; }
    paint(S); lastText = asText(S);
  }
  document.addEventListener('c172:calc', render);
  document.addEventListener('c172:tab', e => { if (e.detail === 'pvo') APP().recalc(); });
  ['pl_reg', 'pl_pilot'].forEach(id => $(id).addEventListener('input', render));
  // PDF armado por la propia app: sirve en cualquier dispositivo (en el celular se comparte o se guarda; en el computador se descarga)
  const fileName = S => {
    const nm = r => String(r.name || '').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '');
    const legs = S.rows.filter(r => r.kind === 'tramo'), d = new Date(S.made), p2 = n => String(n).padStart(2, '0');
    const ruta = [S.rows[0] && nm(S.rows[0]), ...legs.map(nm)].filter(Boolean).join('-').slice(0, 40);
    return `PVO${ruta ? '_' + ruta : ''}_${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}.pdf`;
  };
  async function savePdf() {
    const st = $('pvo_status'), S = build();
    if (!S) { st.textContent = 'Todavía no hay hoja para guardar: completa los datos que faltan.'; return; }
    let bytes, name;
    try { bytes = window.PVOPDF.make(S); name = fileName(S); }
    catch (e) { st.textContent = 'No se pudo armar el PDF. Usa «Imprimir» o «Copiar como texto».'; return; }
    const blob = new Blob([bytes], { type: 'application/pdf' });
    const touch = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
    try {
      const file = new File([blob], name, { type: 'application/pdf' });
      if (touch && navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], title: 'Plan de vuelo operacional' });
        st.textContent = 'PDF listo: ' + name; return;
      }
    } catch (e) { if (e && e.name === 'AbortError') return; }      // el usuario cerró la hoja de compartir
    const url = URL.createObjectURL(blob), a = document.createElement('a');
    a.href = url; a.download = name; a.rel = 'noopener'; document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
    st.textContent = 'PDF descargado: ' + name + (S.stamp ? ' (marcado como borrador).' : '.');
  }
  $('pvo_pdf').addEventListener('click', savePdf);
  $('pvo_print').addEventListener('click', () => {
    render();
    try { window.print(); } catch (e) { $('pvo_status').textContent = 'Este navegador no permite imprimir desde aquí. Usa «Guardar PDF».'; }
  });
  $('pvo_copy').addEventListener('click', async () => {
    const st = $('pvo_status');
    try { await navigator.clipboard.writeText(lastText); st.textContent = 'Copiado. Puedes pegarlo en un mensaje o un documento.'; }
    catch (e) { st.textContent = 'No se pudo copiar automáticamente. Usa «Guardar PDF».'; }
  });
  window.PVO = { build, asText, render, review, fileName };
})();
