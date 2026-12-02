'use strict';
// Pantalla de inicio: elegir el vuelo completo o solo el peso y balance, y las calculadoras sueltas.
(() => {
  const $ = id => document.getElementById(id);
  const APP = () => window.APP;

  // Calculadoras: cada una es { id, nombre, detalle, montar(caja) } y se agrega con INICIO.registrar(). Con la lista vacía la sección no se muestra.
  const CALCULADORAS = [];

  // «Planificar un vuelo» pasa a «Continuar vuelo» cuando ya hay una ruta guardada
  function renderVuelo() {
    const r = window.MAPA && window.MAPA.route ? window.MAPA.route() : [];
    const t = $('home_trip_t'), s = $('home_trip_s');
    const sigue = r.length >= 2;
    t.textContent = sigue ? 'Continuar vuelo' : 'Planificar un vuelo';
    s.textContent = sigue ? $('chip').textContent : s.dataset.def;
  }

  function abrir(c) {
    $('calc_title').textContent = c.nombre;
    const caja = $('calc_body'); caja.replaceChildren();
    c.montar(caja);
    APP().go('calc');
  }

  function renderCalculadoras() {
    const lista = $('home_calc_list'); lista.replaceChildren();
    $('home_calcs').hidden = !CALCULADORAS.length;
    CALCULADORAS.forEach(c => {
      const b = document.createElement('button'); b.type = 'button'; b.className = 'home-card';
      const tx = document.createElement('span'); tx.className = 'hc-tx';
      const n = document.createElement('b'); n.textContent = c.nombre; tx.append(n);
      if (c.detalle) { const d = document.createElement('small'); d.textContent = c.detalle; tx.append(d); }
      b.append(tx);
      b.addEventListener('click', () => abrir(c));
      lista.append(b);
    });
  }

  window.INICIO = { registrar(c) { CALCULADORAS.push(c); renderCalculadoras(); } };

  document.addEventListener('c172:calc', renderVuelo);
  document.addEventListener('c172:tab', e => { if (e.detail === 'inicio') renderVuelo(); });
  renderCalculadoras();
  renderVuelo();
})();
