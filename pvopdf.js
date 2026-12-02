'use strict';
// PDF del PVO armado en el propio dispositivo, sin librerías: texto vectorial, carta horizontal (como el formulario) y fuentes estándar Helvetica.
// Parte de los mismos datos que la hoja de pantalla (PVO.build), así que lo que se guarda es lo mismo que se ve.
(function () {
  const PW = 792, PH = 612, MX = 24, MT = 22, MB = 20, FOOT = 16, CW = PW - 2 * MX;
  const INK = 0.13, GRIS = 0.945, LH = 1.15;

  // anchos de Helvetica y Helvetica-Bold (milésimas de em) para los caracteres 32 a 126; las letras con tilde miden lo mismo que su base
  const D = n => Array(10).fill(n);
  const REG = [278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278, ...D(556), 278, 278, 584, 584, 584, 556, 1015,
    667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611,
    278, 278, 278, 469, 556, 333,
    556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556, 556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500,
    334, 260, 334, 584];
  const BOLD = [278, 333, 474, 556, 556, 889, 722, 238, 333, 333, 389, 584, 278, 333, 278, 278, ...D(556), 333, 333, 584, 584, 584, 611, 975,
    722, 722, 722, 722, 667, 611, 778, 722, 278, 556, 722, 611, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611,
    333, 278, 333, 584, 556, 333,
    556, 611, 556, 611, 556, 333, 611, 611, 278, 278, 556, 278, 889, 611, 611, 611, 611, 389, 556, 333, 611, 556, 778, 556, 556, 500,
    389, 280, 389, 584];
  const EXTRA = { '°': 400, '×': 584, '·': 278, ' ': 278, '¿': 611, '¡': 333, 'ª': 370, 'º': 365 };
  const W1 = (c, bold) => {
    let k = c.charCodeAt(0);
    if (k < 32 || k > 126) {
      if (EXTRA[c] != null) return EXTRA[c];
      k = c.normalize('NFD').charCodeAt(0);
      if (k < 32 || k > 126) return 556;
    }
    return (bold ? BOLD : REG)[k - 32];
  };
  const tw = (s, size, bold) => { let n = 0; for (const c of s) n += W1(c, bold); return n * size / 1000; };

  // el PDF usa WinAnsi: lo que no existe ahí se reemplaza por algo equivalente
  const MAP = { '→': '>', '←': '<', '✔': 'OK', '✓': 'OK', '⚠': '(!)', '✖': 'X', 'ⓘ': 'i', '−': '-', '–': '-', '—': '-', '≥': '>=', '≤': '<=', '≈': '~',
    '′': "'", '″': '"', '“': '"', '”': '"', '‘': "'", '’': "'", '…': '...', '•': '·', ' ': ' ', ' ': ' ', '​': '', '−': '-' };
  const clean = s => String(s == null ? '' : s).replace(/[^\x20-\x7e\xa0-\xff]/g, ch => MAP[ch] != null ? MAP[ch] : ch === '\n' ? '\n' : ch.charCodeAt(0) < 32 ? ' ' : '?');
  const esc = s => s.replace(/[\\()]/g, '\\$&');
  const f2 = n => String(Math.round(n * 100) / 100);
  const rgb = c => Array.isArray(c) ? c.map(f2).join(' ') : `${f2(c)} ${f2(c)} ${f2(c)}`;

  function wrap(s, maxW, size, bold) {
    const out = []; out.broke = false;
    clean(s).split('\n').forEach(par => {
      let line = '';
      par.split(' ').forEach(word => {
        if (!word) return;
        const t = line ? line + ' ' + word : word;
        if (tw(t, size, bold) <= maxW) { line = t; return; }
        if (line) { out.push(line); line = ''; }
        while (tw(word, size, bold) > maxW && word.length > 1) {      // una palabra más ancha que la celda se parte
          let n = word.length - 1; while (n > 1 && tw(word.slice(0, n), size, bold) > maxW) n--;
          out.push(word.slice(0, n)); word = word.slice(n); out.broke = true;
        }
        line = word;
      });
      if (line) out.push(line);
    });
    return out;
  }
  // partes = [{t, size, bold, gray}]: cada una se ajusta al ancho; k reduce el tamaño de todas
  function flow(parts, maxW, k) {
    const out = []; let H = 0, broke = false;
    parts.forEach(p => {
      if (p.t == null || p.t === '') return;
      const s = p.size * k, ls = wrap(String(p.t), maxW, s, p.bold);
      if (ls.broke) broke = true;
      ls.forEach(t => { out.push({ t, s, b: p.bold, g: p.gray || 0 }); H += s * LH; });
    });
    return { out, H, broke };
  }

  function Page() { this.o = []; }
  Page.prototype.rect = function (x, y, w, h, o) {
    const r = `${f2(x)} ${f2(PH - y - h)} ${f2(w)} ${f2(h)} re`;
    if (o.fill != null) this.o.push(`${rgb(o.fill)} rg ${r} f`);
    if (o.stroke != null) this.o.push(`${rgb(o.stroke)} RG ${f2(o.lw || 0.6)} w ${r} S`);
  };
  Page.prototype.line = function (x1, y1, x2, y2, lw, col) { this.o.push(`${rgb(col == null ? INK : col)} RG ${f2(lw)} w ${f2(x1)} ${f2(PH - y1)} m ${f2(x2)} ${f2(PH - y2)} l S`); };
  Page.prototype.text = function (s, x, y, size, bold, col) { this.o.push(`BT /${bold ? 'F2' : 'F1'} ${f2(size)} Tf ${rgb(col == null ? 0 : col)} rg ${f2(x)} ${f2(PH - y)} Td (${esc(s)}) Tj ET`); };

  function make(S) {
    const pages = []; let pg;
    const newPage = () => { pg = new Page(); pages.push(pg); return pg; };

    // una celda con borde: el texto se centra y, si no cabe, se achica hasta que quepa
    function cell(x, y, w, h, parts, o) {
      o = o || {};
      const pad = o.pad == null ? 2 : o.pad;
      if (typeof parts === 'string') parts = [{ t: parts, size: o.size || 8, bold: o.bold, gray: o.gray }];
      pg.rect(x, y, w, h, { fill: o.fill, stroke: o.nob ? null : INK, lw: o.lw || 0.6 });
      const maxW = w - 2 * pad - (o.align === 'l' ? 3 : 0);
      let k = 1, L;
      for (;;) { L = flow(parts, maxW, k); if ((L.H <= h - 1 && !L.broke) || k <= 0.5) break; k -= 0.05; }
      let yy = o.top ? y + pad : y + (h - L.H) / 2;
      L.out.forEach(l => {
        const lw = tw(l.t, l.s, l.b);
        pg.text(l.t, o.align === 'l' ? x + pad + 3 : x + (w - lw) / 2, yy + l.s * 0.93, l.s, l.b, l.g);
        yy += l.s * LH;
      });
    }
    const stamp = y => {
      if (!S.stamp) return y;
      const bad = S.stamp.bad, size = 8, lines = wrap(S.stamp.text.toUpperCase(), CW - 14, size, true), h = lines.length * size * 1.2 + 8;
      pg.rect(MX, y, CW, h, { fill: bad ? [0.973, 0.871, 0.859] : [0.984, 0.941, 0.831], stroke: bad ? [0.72, 0.2, 0.15] : [0.725, 0.478, 0.047], lw: 1.2 });
      lines.forEach((t, i) => pg.text(t, MX + 7, y + 4 + size * 0.95 + i * size * 1.2, size, true, bad ? [0.37, 0.1, 0.07] : [0.37, 0.26, 0.03]));
      return y + h + 5;
    };

    // ---------- encabezado ----------
    const H = S.hdr, C14 = CW / 14;
    function top(y) {
      const lab = (c0, n, yy, hh, t) => cell(MX + c0 * C14, yy, n * C14, hh, [{ t: t.toUpperCase(), size: 7, bold: true }], { fill: GRIS });
      const val = (c0, yy, hh, t) => cell(MX + c0 * C14, yy, C14, hh, [{ t, size: 10.5, bold: true }]);
      const R = 22;
      cell(MX, y, 6 * C14, 3 * R, [{ t: 'PLAN DE VUELO OPERACIONAL', size: 17, bold: true }, { t: 'C172 Smart · ' + H.fecha, size: 8, gray: 0.33 }], { align: 'l', pad: 6 });
      cell(MX + 6 * C14, y, 2 * C14, 3 * R, [{ t: 'MATRÍCULA DE LA AERONAVE', size: 6.2, bold: true }, { t: H.reg, size: 14, bold: true }, { t: H.pilot ? 'Piloto: ' + H.pilot : '', size: 7.5, gray: 0.33 }]);
      lab(8, 2, y, R, 'Hora de puesta en marcha'); val(10, y, R, ''); lab(11, 2, y, R, 'Hora de cancelación de FPL'); val(13, y, R, '');
      lab(8, 2, y + R, R, 'Hora de despegue'); val(10, y + R, R, H.despegue); lab(11, 2, y + R, R, 'Hora de aterrizaje'); val(13, y + R, R, '');
      lab(8, 2, y + 2 * R, R, 'Hora de activación de FPL'); val(10, y + 2 * R, R, ''); lab(11, 2, y + 2 * R, R, 'Hora de corte de motor'); val(13, y + 2 * R, R, '');
      const y4 = y + 3 * R, h4 = 36;
      cell(MX, y4, 6 * C14, h4, [{ t: 'DATOS DE LA PLANIFICACIÓN DE LA NAVEGACIÓN', size: 8.5, bold: true }], { fill: GRIS });
      [['Tipo aeronave', H.tipo, ''], ['Distancia total', H.dist, ''], ['ETE total', H.ete, ''], ['Combustible planificado', H.comb, 'cargado ' + H.cargado]].forEach(([l, v, s], i) =>
        cell(MX + (6 + 2 * i) * C14, y4, 2 * C14, h4, [{ t: l.toUpperCase(), size: 6.2, bold: true }, { t: v, size: 12.5, bold: true }, { t: s, size: 7, gray: 0.33 }]));
      return 3 * R + h4;
    }

    // ---------- tabla de navegación: 19 columnas, dos líneas por tramo ----------
    const NW = [5.5, 4.5, 4.5, 5, 5, 3.8, 3.8, 3.5, 4.5, 4.5, 11.9, 4.5, 5.5, 5, 5.5, 5.5, 5.5, 6, 6];
    const cx = []; { let a = MX; NW.forEach(p => { cx.push(a); a += CW * p / 100; }); cx.push(a); }
    const nc = (a, b, y, h, parts, o) => cell(cx[a], y, cx[b + 1] - cx[a], h, parts, o);
    const HR = [28, 15, 15], RH0 = 17, RHMAX = 20;
    function navHead(y) {
      const y2 = y + HR[0], y3 = y2 + HR[1], hh = HR[0] + HR[1] + HR[2];
      const lab = (t, u) => u ? [{ t, size: 5.8, bold: true }, { t: u, size: 5.5, gray: 0.35 }] : [{ t, size: 5.8, bold: true }];
      const hc = (a, b, ya, h, t, u) => nc(a, b, ya, h, lab(t, u), { fill: GRIS, pad: 1.5 });
      hc(0, 2, y, HR[0], 'PLANIFICACIÓN'); hc(3, 4, y, HR[0], 'INFORMACIÓN DEL GAMET');
      [[5, 'TAS', 'kt'], [6, 'GS', 'kt'], [7, 'WCA'], [8, 'RUMBO MAGNÉTICO'], [9, 'RUMBO COMPÁS'], [10, 'PUNTOS DE CHEQUEO'], [11, 'CURSO O RUMBO MAGNÉTICO']].forEach(([c, t, u]) => hc(c, c, y, hh, t, u));
      [[12, 'ALTITUD', 'ft'], [13, 'DISTANCIA DEL TRAMO', 'NM'], [14, 'GS PLANIFICADA', 'kt'], [15, 'TIEMPO ESTIMADO DEL TRAMO (ETE)'], [16, 'HORA ESTIMADA DE ARRIBO (ETA)'],
        [17, 'COMBUSTIBLE CALCULADO EN EL TRAMO'], [18, 'COMBUSTIBLE ESTIMADO DE ARRIBO']].forEach(([c, t, u]) => hc(c, c, y, HR[0], t, u));
      hc(0, 0, y2, HR[1], 'CURSO VERDADERO'); hc(1, 1, y2, HR[1] + HR[2], 'CURSO MAGNÉTICO'); hc(2, 2, y2, HR[1] + HR[2], 'ALTITUD', 'ft');
      hc(3, 3, y2, HR[1], 'DIRECCIÓN VIENTO'); hc(4, 4, y2, HR[1], 'TEMPERATURA');
      hc(0, 0, y3, HR[2], 'VARIACIÓN MAGNÉTICA'); hc(3, 3, y3, HR[2], 'VELOCIDAD VIENTO'); hc(4, 4, y3, HR[2], 'ALTITUD DE DENSIDAD');
      [[12, 'FRECUENCIA', 'MHz'], [13, 'DISTANCIA REMANENTE', 'NM'], [14, 'GS ACTUAL', 'kt'], [15, 'TIEMPO ACTUAL DEL TRAMO (ATE)'], [16, 'HORA ACTUAL DE ARRIBO (ATA)'],
        [17, 'COMBUSTIBLE USADO EN EL TRAMO'], [18, 'COMBUSTIBLE ACTUAL DE ARRIBO']].forEach(([c, t, u]) => hc(c, c, y2, HR[1] + HR[2], t, u));
      return hh;
    }
    function pair(y, r, RH) {
      const fill = r.kind === 'alt' ? 0.965 : null;
      const c = (a, y0, rows, t, o) => nc(a, a, y0, RH * rows, t == null ? '' : t, Object.assign({ fill, size: 8 }, o || {}));
      c(0, y, 1, r.cv); c(0, y + RH, 1, r.vm);
      c(1, y, 2, r.cm); c(2, y, 2, r.alt);
      c(3, y, 1, r.wdir); c(3, y + RH, 1, r.wspd);
      c(4, y, 1, r.tmp); c(4, y + RH, 1, r.da);
      c(5, y, 2, r.tas); c(6, y, 2, r.gs); c(7, y, 2, r.wca); c(8, y, 2, r.rm); c(9, y, 2, r.rc);
      nc(10, 10, y, 2 * RH, [{ t: r.name, size: 8.5, bold: true }, { t: r.sub, size: 6.5, gray: 0.35 }], { fill, align: 'l' });
      c(11, y, 2, r.crm);
      c(12, y, 1, r.altp); c(12, y + RH, 1, r.freq, { size: 6.8 });
      c(13, y, 1, r.dist); c(13, y + RH, 1, r.rem);
      c(14, y, 1, r.gsp); c(14, y + RH, 1, '');
      c(15, y, 1, r.ete); c(15, y + RH, 1, ''); c(16, y, 1, r.eta); c(16, y + RH, 1, '');
      c(17, y, 1, r.comb); c(17, y + RH, 1, ''); c(18, y, 1, r.arr); c(18, y + RH, 1, '');
      pg.line(MX, y, cx[19], y, 1.2);
    }

    // páginas de navegación: la primera lleva el encabezado y se completa con filas en blanco; si sobran tramos, siguen en otra con la cabecera repetida
    const bottom = PH - MB - FOOT;
    let idx = 0, first = true;
    do {
      newPage(); let y = stamp(MT);
      if (first) y += top(y);
      y += navHead(y);
      const cap = Math.max(1, Math.floor((bottom - y) / (2 * RH0))), RH = Math.min(RHMAX, (bottom - y) / (2 * cap));
      const part = S.rows.slice(idx, idx + cap);
      const n = first ? cap : part.length;
      for (let i = 0; i < n; i++) pair(y + i * 2 * RH, part[i] || { kind: 'pad' }, RH);
      pg.line(MX, y + n * 2 * RH, cx[19], y + n * 2 * RH, 0.8);
      idx += cap; first = false;
    } while (idx < S.rows.length);

    // ---------- aeródromos, notas y cajas de resumen ----------
    newPage();
    let y = stamp(MT);
    const AW = 470, NX = MX + AW + 10, NWd = CW - AW - 10;
    const n = Math.max(4, S.aer.length), kw = 64, cw = (AW - kw) / n;
    cell(MX, y, AW, 14, [{ t: 'INFORMACIÓN DE AERÓDROMOS', size: 7.5, bold: true }], { fill: GRIS });
    let ay = y + 14;
    const arow = (label, minH, mk) => {
      const items = []; for (let i = 0; i < n; i++) items.push(S.aer[i] ? mk(S.aer[i]) : []);
      const hh = Math.max(minH, ...items.map(p => flow(p, cw - 4, 1).H + 6));
      cell(MX, ay, kw, hh, [{ t: label.toUpperCase(), size: 6.5, bold: true }], { fill: GRIS, align: 'l' });
      items.forEach((p, i) => cell(MX + kw + i * cw, ay, cw, hh, p, { top: true, pad: 3 }));
      ay += hh;
    };
    arow('Identificación', 36, a => [{ t: a.rol, size: 6, gray: 0.33 }, { t: a.id, size: 10.5, bold: true }, { t: a.nom, size: 6.5 }]);
    arow('Orientación', 22, a => a.orient.map(t => ({ t, size: 7.5 })));
    arow('Dimensiones', 22, a => a.dim.map(t => ({ t, size: 7.5 })));
    arow('Elevación', 16, a => a.elev ? [{ t: a.elev, size: 7.5 }] : []);
    arow('Frecuencia', 22, a => a.freq.map(t => ({ t, size: 7.5 })));

    const paras = [...S.notes, 'Hoja generada el ' + new Date(S.made).toLocaleString('es') + '.'];
    const NS = 7, NL = NS * 1.22, GAP = 3;
    const plines = paras.map(t => wrap(t, NWd - 14, NS, false));
    const nh = 14 + 6 + plines.reduce((s, l) => s + l.length * NL + GAP, 0);
    cell(NX, y, NWd, 14, [{ t: 'NOTAS', size: 7.5, bold: true }], { fill: GRIS });
    pg.rect(NX, y + 14, NWd, nh - 14, { stroke: INK });
    let ny = y + 14 + 4;
    plines.forEach(ls => { ls.forEach(t => { pg.text(t, NX + 7, ny + NS * 0.93, NS, false, 0.2); ny += NL; }); ny += GAP; });

    // cajas: tres columnas, cada una se pone en la más corta; si no entra, pasa a otra hoja
    const BW = (CW - 16) / 3, BS = 7.4, BL = BS * 1.2;
    let colY = [0, 0, 0], by0 = 0;
    const startCols = yy => { by0 = yy; colY = [yy, yy, yy]; };
    startCols(Math.max(ay, y + nh) + 10);
    S.boxes.forEach(([title, lns]) => {
      const items = lns.map(([k, v]) => {
        v = String(v); const long = v.length > 70;
        if (long) return { long, k: wrap(k, BW - 12, BS, true), v: wrap(v, BW - 12, BS, false) };
        return { long, k: wrap(k, (BW - 12) * 0.42, BS, false), v: wrap(v, (BW - 12) * 0.56, BS, true) };
      });
      const h = 14 + 4 + items.reduce((s, it) => s + (it.long ? it.k.length + it.v.length : Math.max(it.k.length, it.v.length)) * BL + 3, 0);
      let c = colY.indexOf(Math.min(...colY));
      if (colY[c] + h > bottom) { newPage(); startCols(stamp(MT)); c = 0; }
      const x = MX + c * (BW + 8); let yy = colY[c];
      cell(x, yy, BW, 14, [{ t: title.toUpperCase(), size: 7.5, bold: true }], { fill: 0.92 });
      pg.rect(x, yy + 14, BW, h - 14, { stroke: 0.55 });
      yy += 14 + 4;
      items.forEach((it, i) => {
        const top = yy;
        if (it.long) {
          it.k.forEach(t => { pg.text(t, x + 6, yy + BS * 0.93, BS, true, 0.15); yy += BL; });
          it.v.forEach(t => { pg.text(t, x + 6, yy + BS * 0.93, BS, false, 0.15); yy += BL; });
        } else {
          it.k.forEach((t, j) => pg.text(t, x + 6, top + j * BL + BS * 0.93, BS, false, 0.33));
          it.v.forEach((t, j) => pg.text(t, x + BW - 6 - tw(t, BS, true), top + j * BL + BS * 0.93, BS, true, 0.1));
          yy += Math.max(it.k.length, it.v.length) * BL;
        }
        yy += 3;
        if (i < items.length - 1) pg.line(x + 6, yy - 1.5, x + BW - 6, yy - 1.5, 0.3, 0.8);
      });
      colY[c] += h + 8;
    });

    // pie de cada hoja
    const made = new Date(S.made);
    pages.forEach((p, i) => {
      pg = p;
      pg.text(clean('C172 Smart · hoja de apoyo a la planificación · ' + made.toLocaleString('es')), MX, PH - 12, 6.5, false, 0.4);
      const t = `Página ${i + 1} de ${pages.length}`; pg.text(t, PW - MX - tw(t, 6.5, false), PH - 12, 6.5, false, 0.4);
    });

    // ---------- el archivo ----------
    const objs = [];
    const add = s => objs.push(s);
    add('<< /Type /Catalog /Pages 2 0 R >>');
    add(`<< /Type /Pages /Kids [${pages.map((_, i) => `${6 + 2 * i} 0 R`).join(' ')}] /Count ${pages.length} >>`);
    add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
    add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
    const d = made, p2 = x => String(x).padStart(2, '0');
    add(`<< /Title (Plan de vuelo operacional) /Producer (C172 Smart) /Creator (C172 Smart) /CreationDate (D:${d.getFullYear()}${p2(d.getMonth() + 1)}${p2(d.getDate())}${p2(d.getHours())}${p2(d.getMinutes())}${p2(d.getSeconds())}) >>`);
    pages.forEach((p, i) => {
      const body = p.o.join('\n');
      add(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PW} ${PH}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${7 + 2 * i} 0 R >>`);
      add(`<< /Length ${body.length} >>\nstream\n${body}\nendstream`);
    });
    let out = '%PDF-1.4\n%\xe2\xe3\xcf\xd3\n'; const offs = [];
    objs.forEach((o, i) => { offs.push(out.length); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
    const xr = out.length;
    out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` + offs.map(o => String(o).padStart(10, '0') + ' 00000 n \n').join('');
    out += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R /Info 5 0 R >>\nstartxref\n${xr}\n%%EOF\n`;
    const bytes = new Uint8Array(out.length);
    for (let i = 0; i < out.length; i++) bytes[i] = out.charCodeAt(i) & 255;
    return bytes;
  }

  window.PVOPDF = { make, _wrap: wrap, _tw: tw, _clean: clean };
})();
