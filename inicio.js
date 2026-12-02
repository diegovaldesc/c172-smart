'use strict';
// Pantalla de inicio: elegir el vuelo completo o solo el peso y balance, y la carpeta de calculadoras sueltas.
(() => {
  const $ = id => document.getElementById(id);
  const APP = () => window.APP;

  // Calculadoras: cada una es { id, nombre, detalle, montar(caja) } y se agrega con INICIO.registrar(). Viven en una carpeta del inicio; con la lista vacía la carpeta no se muestra.
  const CALCULADORAS = [];

  // «Planificar un vuelo» pasa a «Continuar vuelo» cuando ya hay una ruta guardada
  function renderVuelo() {
    const r = window.MAPA && window.MAPA.route ? window.MAPA.route() : [];
    const t = $('home_trip_t'), s = $('home_trip_s');
    const sigue = r.length >= 2;
    t.textContent = sigue ? 'Continuar vuelo' : 'Planificar un vuelo';
    s.textContent = sigue ? $('chip').textContent : s.dataset.def;
  }

  // La pantalla #calc muestra la carpeta (la lista) o una calculadora; «atrás» sube de la calculadora a la carpeta y de la carpeta al inicio
  let enCalc = false;
  function pantalla(titulo, atras) { $('calc_title').textContent = titulo; $('calc_back_t').textContent = atras; const caja = $('calc_body'); caja.replaceChildren(); return caja; }

  function abrirCarpeta() {
    const caja = pantalla('Calculadoras', 'Inicio'), lista = document.createElement('div'); lista.className = 'home-grid';
    enCalc = false;
    CALCULADORAS.forEach(c => {
      const b = document.createElement('button'); b.type = 'button'; b.className = 'home-card';
      const tx = document.createElement('span'); tx.className = 'hc-tx';
      const n = document.createElement('b'); n.textContent = c.nombre; tx.append(n);
      if (c.detalle) { const d = document.createElement('small'); d.textContent = c.detalle; tx.append(d); }
      b.append(tx);
      b.addEventListener('click', () => abrir(c));
      lista.append(b);
    });
    caja.append(lista);
    APP().go('calc');
  }

  function abrir(c) {
    const caja = pantalla(c.nombre, 'Calculadoras');
    enCalc = true;
    c.montar(caja);
    APP().go('calc');
  }

  function renderCalculadoras() {
    const n = CALCULADORAS.length;
    $('home_calcs').hidden = !n;
    $('home_calcs_s').textContent = n === 1 ? '1 calculadora' : n + ' calculadoras';
  }

  window.INICIO = { registrar(c) { CALCULADORAS.push(c); renderCalculadoras(); } };
  $('home_calcs').addEventListener('click', abrirCarpeta);
  $('calc_back').addEventListener('click', () => { if (enCalc) abrirCarpeta(); else APP().go('inicio'); });

  document.addEventListener('c172:calc', renderVuelo);
  document.addEventListener('c172:tab', e => { if (e.detail === 'inicio') renderVuelo(); });
  renderCalculadoras();
  renderVuelo();
})();
