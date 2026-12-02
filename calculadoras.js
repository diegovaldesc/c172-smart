'use strict';
// Calculadoras sueltas de la pantalla de inicio: conversiones, descenso, planeo y tiempo/distancia con velocidad sobre el suelo.
(function (root) {
  // ---------- cálculo (sin pantalla) ----------
  const FT_M = 0.3048;                 // 1 ft = 0,3048 m (exacto)
  const NM_KM = 1.852;                 // 1 NM = 1,852 km (exacto)
  const MI_KM = 1.609344;              // 1 milla terrestre = 1,609344 km (exacto)
  const GAL_L = 3.785411784;           // 1 galón US = 3,785411784 L (exacto)
  const LB_KG = 0.45359237;            // 1 lb = 0,45359237 kg (exacto)
  const NM_FT = (NM_KM * 1000) / FT_M; // 1 NM = 6076,115 ft
  const FT_NM_GRADO = 106;             // regla práctica: cada grado de senda baja ≈ 106 ft por NM (3° → 318 ft/NM)
  const rad = g => g * Math.PI / 180;
  const pos = x => Number.isFinite(x) && x > 0;

  const C = {
    FT_M, NM_KM, MI_KM, GAL_L, LB_KG, NM_FT, FT_NM_GRADO,
    // Pendiente de una senda de «grados», en ft por NM recorrida (3° → ≈318 ft/NM)
    pendiente: grados => Math.tan(rad(grados)) * NM_FT,
    // Descenso: dónde empezarlo, con qué razón y cuánto dura. La razón y el tiempo necesitan la velocidad sobre el suelo.
    descenso({ desde, hasta, gs, grados }) {
      const dh = desde - hasta;
      if (!Number.isFinite(dh) || dh <= 0 || !(grados > 0 && grados < 90)) return null;
      const pend = C.pendiente(grados), nm = dh / pend, r = { dh, pend, nm };
      if (pos(gs)) { r.rod = gs * pend / 60; r.min = nm / gs * 60; }
      return r;
    },
    // VIP (punto de intercepción visual): distancia al umbral (NM) donde se corta la senda, desde la altitud de inicio de la aproximación.
    // (altitud de inicio − (altitud del umbral + TCH)) ÷ (ángulo × 106). El TCH habitual es 50 ft y el ángulo 3° (la app es VFR).
    vip({ umbral, inicio, tch, grados }) {
      if (![umbral, inicio, tch].every(Number.isFinite) || tch < 0 || !(grados > 0 && grados < 90)) return null;
      const dh = inicio - (umbral + tch);
      if (!(dh > 0)) return null;
      const pend = grados * FT_NM_GRADO;
      return { dh, pend, nm: dh / pend };
    },
    // Planeo: alcance (NM) con una altura y una razón; razón con una distancia y la altura perdida
    alcance: (alturaFt, razon) => pos(alturaFt) && pos(razon) ? alturaFt * razon / NM_FT : null,
    razon: (alturaFt, nm) => pos(alturaFt) && pos(nm) ? nm * NM_FT / alturaFt : null,
    // Tiempo (min) para una distancia (NM) a una velocidad (kt) y distancia (NM) en un tiempo (min)
    tiempo: (nm, gs) => pos(nm) && pos(gs) ? nm / gs * 60 : null,
    distancia: (gs, min) => pos(gs) && pos(min) ? gs * min / 60 : null,
    // Cuántas unidades de cada una hay en 1 galón US; las libras dependen de la densidad (lb/gal) del avión
    combustible: lbgal => ({ gal: 1, l: GAL_L, lb: lbgal, kg: lbgal * LB_KG }),
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = C; else root.CALCULOS = C;

  // ---------- pantalla ----------
  if (typeof document === 'undefined' || !root.INICIO) return;
  const APP = () => root.APP;

  const el = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };
  const fmt = (n, d = 0) => n.toLocaleString('es', { maximumFractionDigits: d });
  const campoTxt = (n, d) => n.toLocaleString('es', { maximumFractionDigits: d, useGrouping: false });

  // Número escrito con coma o con punto («1.234,5» y «1234.5» valen); vacío o inválido → NaN
  function leer(input) {
    let s = input.value.trim().replace(/\s/g, '');
    if (!s) return NaN;
    s = s.includes(',') ? s.replace(/\./g, '').replace(',', '.') : s;
    return /^[+-]?(\d+\.?\d*|\.\d+)$/.test(s) ? Number(s) : NaN;
  }

  function campo(etq, valor) {
    const l = el('label'); l.append(etq);
    const i = el('input'); i.type = 'text'; i.inputMode = 'decimal'; i.autocomplete = 'off'; i.value = valor == null ? '' : valor;
    i.setAttribute('enterkeyhint', 'done'); i.setAttribute('autocapitalize', 'off'); i.setAttribute('autocorrect', 'off'); i.spellcheck = false;
    l.append(i);
    return { etiqueta: l, input: i };
  }

  function duracion(min) {
    if (!Number.isFinite(min) || min < 0) return null;
    const s = Math.round(min * 60);
    if (s >= 3600) { const t = Math.round(min), h = Math.floor(t / 60); return `${h} h ${String(t % 60).padStart(2, '0')} min`; }
    const m = Math.floor(s / 60), r = s % 60;
    return m ? `${m} min ${String(r).padStart(2, '0')} s` : `${r} s`;
  }

  // Campos que se convierten entre sí: al escribir en uno se rellenan los demás. «f» = cuántas unidades base vale una de ese campo.
  function convertidor(caja, campos, nota) {
    const card = el('div', 'card'), form = el('div', 'form');
    const cs = campos.map(c => { const k = campo(c.etq); form.append(k.etiqueta); return { ...c, input: k.input }; });
    card.append(form);
    if (nota) card.append(el('p', 'hint', nota));
    cs.forEach(c => c.input.addEventListener('input', () => {
      const v = leer(c.input), base = v * c.f;
      cs.forEach(o => { if (o !== c) o.input.value = Number.isFinite(v) ? campoTxt(base / o.f, o.dec) : ''; });
    }));
    caja.append(card);
  }

  // Campos de entrada y resultados que se recalculan al escribir. calcular(v) → { id: texto, aviso: texto }
  function panel(caja, { campos, salidas, calcular }) {
    const card = el('div', 'card'), form = el('div', 'form'), kp = el('div', 'kpis'), aviso = el('p', 'hint warn');
    const ins = {}, outs = {};
    campos.forEach(c => { const k = campo(c.etq, c.valor); ins[c.id] = k.input; form.append(k.etiqueta); });
    salidas.forEach(s => { const k = el('div', 'kpi'), b = el('b', '', '—'); k.append(b, el('span', '', s.etq)); outs[s.id] = b; kp.append(k); });
    card.append(form, kp, aviso);
    const run = () => {
      const v = {}; for (const id in ins) v[id] = leer(ins[id]);
      const r = calcular(v) || {};
      for (const id in outs) outs[id].textContent = r[id] != null ? r[id] : '—';
      aviso.textContent = r.aviso || '';
    };
    card.addEventListener('input', run);
    caja.append(card); run();
  }

  const con = (x, f) => x == null ? null : f(x);

  // ---------- las calculadoras ----------
  const lista = [
    {
      id: 'pies', nombre: 'Pies ↔ metros', detalle: 'Altitudes y alturas',
      montar: caja => convertidor(caja, [
        { etq: 'Pies (ft)', f: FT_M, dec: 2 },
        { etq: 'Metros (m)', f: 1, dec: 2 },
      ]),
    },
    {
      id: 'millas', nombre: 'Millas ↔ km', detalle: 'Millas náuticas, kilómetros y millas terrestres',
      montar: caja => convertidor(caja, [
        { etq: 'Millas náuticas (NM)', f: NM_KM, dec: 3 },
        { etq: 'Kilómetros (km)', f: 1, dec: 3 },
        { etq: 'Millas terrestres (mi)', f: MI_KM, dec: 3 },
      ]),
    },
    {
      id: 'combustible', nombre: 'Combustible', detalle: 'Galones, litros, libras y kilos',
      montar: caja => {
        const m = APP() && APP().model ? APP().model() : null, lbgal = m && m.lbgal;
        if (!pos(lbgal)) return;
        const u = C.combustible(lbgal);
        convertidor(caja, [
          { etq: 'Galones US (gal)', f: 1, dec: 2 },
          { etq: 'Litros (L)', f: 1 / u.l, dec: 2 },
          { etq: 'Libras (lb)', f: 1 / u.lb, dec: 2 },
          { etq: 'Kilos (kg)', f: 1 / u.kg, dec: 2 },
        ], `Con ${fmt(lbgal, 2)} lb por galón.`);
      },
    },
    {
      id: 'descenso', nombre: 'Descenso', detalle: 'Senda de 3°: dónde empezar y con qué razón',
      montar: caja => panel(caja, {
        campos: [
          { id: 'desde', etq: 'Altitud actual (ft)' },
          { id: 'hasta', etq: 'Altitud final (ft)' },
          { id: 'gs', etq: 'Velocidad sobre el suelo (kt)' },
          { id: 'ang', etq: 'Ángulo de la senda (°)', valor: '3' },
        ],
        salidas: [
          { id: 'nm', etq: 'Empezar a bajar a' }, { id: 'rod', etq: 'Razón de descenso' },
          { id: 'min', etq: 'Duración del descenso' }, { id: 'pend', etq: 'Pendiente' },
        ],
        calcular: v => {
          const r = C.descenso({ desde: v.desde, hasta: v.hasta, gs: v.gs, grados: v.ang });
          if (!r) return Number.isFinite(v.desde) && Number.isFinite(v.hasta) && v.desde <= v.hasta ? { aviso: 'La altitud final tiene que ser menor que la actual.' } : null;
          return {
            nm: `${fmt(r.nm, 1)} NM`, pend: `${fmt(r.pend, 0)} ft/NM`,
            rod: con(r.rod, x => `${fmt(x, 0)} ft/min`), min: con(r.min, duracion),
          };
        },
      }),
    },
    {
      id: 'planeo', nombre: 'Razón de planeo', detalle: 'Alcance con una altura, o la razón de un planeo',
      montar: caja => {
        const seg = el('div', 'seg'), a = el('div'), b = el('div');
        const bt = [['Alcance', a], ['Razón', b]].map(([t, p], i) => {
          const x = el('button', i ? '' : 'on', t); x.type = 'button';
          x.addEventListener('click', () => { bt.forEach(y => y.classList.toggle('on', y === x)); a.hidden = p !== a; b.hidden = p !== b; });
          return x;
        });
        b.hidden = true; seg.append(...bt); caja.append(seg, a, b);
        panel(a, {
          campos: [{ id: 'h', etq: 'Altura sobre el terreno (ft)' }, { id: 'r', etq: 'Razón de planeo (x : 1)' }],
          salidas: [{ id: 'nm', etq: 'Alcance (NM)' }, { id: 'km', etq: 'Alcance (km)' }],
          calcular: v => { const nm = C.alcance(v.h, v.r); return nm == null ? null : { nm: fmt(nm, 1), km: fmt(nm * NM_KM, 1) }; },
        });
        panel(b, {
          campos: [{ id: 'h', etq: 'Altura perdida (ft)' }, { id: 'nm', etq: 'Distancia recorrida (NM)' }],
          salidas: [{ id: 'r', etq: 'Razón de planeo' }],
          calcular: v => { const r = C.razon(v.h, v.nm); return r == null ? null : { r: `${r.toLocaleString('es', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} : 1` }; },
        });
      },
    },
    {
      id: 'tiempo', nombre: 'Tiempo con GS', detalle: 'Cuánto demoras en una distancia',
      montar: caja => panel(caja, {
        campos: [{ id: 'nm', etq: 'Distancia (NM)' }, { id: 'gs', etq: 'Velocidad sobre el suelo (kt)' }],
        salidas: [{ id: 't', etq: 'Tiempo' }, { id: 'min', etq: 'Minutos' }],
        calcular: v => { const m = C.tiempo(v.nm, v.gs); return m == null ? null : { t: duracion(m), min: fmt(m, 1) }; },
      }),
    },
    {
      id: 'distancia', nombre: 'Distancia con GS', detalle: 'Cuánto recorres en un tiempo',
      montar: caja => panel(caja, {
        campos: [{ id: 'gs', etq: 'Velocidad sobre el suelo (kt)' }, { id: 'h', etq: 'Horas (h)' }, { id: 'm', etq: 'Minutos (min)' }],
        salidas: [{ id: 'nm', etq: 'Distancia (NM)' }, { id: 'km', etq: 'Distancia (km)' }],
        calcular: v => {
          const h = Number.isFinite(v.h) ? v.h : 0, m = Number.isFinite(v.m) ? v.m : 0;
          if (h < 0 || m < 0) return null;
          const nm = C.distancia(v.gs, h * 60 + m);
          return nm == null ? null : { nm: fmt(nm, 1), km: fmt(nm * NM_KM, 1) };
        },
      }),
    },
    {
      id: 'vip', nombre: 'VIP', detalle: 'Punto de intercepción visual de la senda',
      montar: caja => panel(caja, {
        campos: [
          { id: 'umbral', etq: 'Altitud del umbral (ft)' },
          { id: 'inicio', etq: 'Altitud de inicio de la aproximación (ft)' },
          { id: 'tch', etq: 'TCH (ft)', valor: '50' },
          { id: 'ang', etq: 'Ángulo de la senda (°)', valor: '3' },
        ],
        salidas: [
          { id: 'nm', etq: 'VIP a (NM del umbral)' }, { id: 'km', etq: 'VIP a (km del umbral)' },
          { id: 'dh', etq: 'Altura a perder' }, { id: 'pend', etq: 'Pendiente' },
        ],
        calcular: v => {
          const r = C.vip({ umbral: v.umbral, inicio: v.inicio, tch: v.tch, grados: v.ang });
          if (!r) return Number.isFinite(v.umbral) && Number.isFinite(v.inicio) && Number.isFinite(v.tch) && v.inicio <= v.umbral + v.tch ? { aviso: 'La altitud de inicio tiene que ser mayor que la del umbral más el TCH.' } : null;
          return { nm: fmt(r.nm, 1), km: fmt(r.nm * NM_KM, 1), dh: `${fmt(r.dh, 0)} ft`, pend: `${fmt(r.pend, 0)} ft/NM` };
        },
      }),
    },
  ];

  lista.forEach(c => root.INICIO.registrar(c));
})(typeof window !== 'undefined' ? window : globalThis);
