/* marco.js — une cada módulo con SIC. Se carga antes que el app.js de cada módulo (carpeta modulos/…).
   · Pone la barra de SIC arriba (volver al inicio, cambiar de módulo, salir).
   · Entrega al módulo su acceso firmado y lo renueva solo, antes de que venza: el módulo nunca pide iniciar sesión.
   · Si la sesión de SIC termina mientras se trabaja, pide solo la contraseña y sigue donde estaba, sin perder lo escrito.
   No maneja datos de pacientes. */
(function () {
  'use strict';

  const RAIZ = new URL('../', document.currentScript.src).href;             // …/SIC/
  const API = (window.APP_CONFIG || {}).API_URL || '';                      // config.js de SIC (se carga antes)
  const CARPETA = new URL('.', location.href.split(/[?#]/)[0]).href.slice(RAIZ.length);   // modulos/agenda-holter/
  const L = { sesion: 'sic_sesion', accesos: 'sic_accesos', inicio: 'sic_inicio' };
  const RENOVAR_MS = 5 * 60000;     // se renueva cuando faltan 5 minutos
  const VENCIDO_MS = 20000;

  function leer(k) { try { return localStorage.getItem(k) || ''; } catch (e) { return ''; } }
  function guardar(k, v) { try { if (v) localStorage.setItem(k, v); else localStorage.removeItem(k); } catch (e) { /* sin almacenamiento */ } }
  function json(k) { try { return JSON.parse(leer(k) || 'null'); } catch (e) { return null; } }
  function fallo(mensaje, code) { const e = new Error(mensaje); e.code = code; return e; }

  function inicio() { return json(L.inicio) || { usuario: null, modulos: [], llaves: [] }; }
  function acceso() {
    const a = json(L.accesos) || {};
    const id = Object.keys(a).filter(function (k) { return a[k].c === CARPETA; })[0];
    return id ? Object.assign({ id: id }, a[id]) : null;
  }
  function guardarAccesos(nuevos) {
    const out = {};
    Object.keys(nuevos || {}).forEach(function (k) { out[k] = { t: nuevos[k].t, c: nuevos[k].c, hasta: Date.now() + nuevos[k].seg * 1000 }; });
    guardar(L.accesos, JSON.stringify(out));
  }

  async function llamar(action, datos) {
    let j;
    try {
      const res = await fetch(API, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify(Object.assign({ action: action, token: leer(L.sesion) }, datos || {})) });
      j = await res.json();
    } catch (e) { throw fallo('No hay conexión con el servidor. Revise su internet e intente de nuevo.', 'RED'); }
    if (!j.ok) throw fallo(j.error || 'Ocurrió un error.', j.code);
    return j.data;
  }

  /* ============================== acceso al módulo ============================== */
  let renovando = null;
  function renovar() {
    if (!renovando) renovando = pedirAccesos().finally(function () { renovando = null; });
    return renovando;
  }
  async function pedirAccesos() {
    if (!leer(L.sesion)) await pedirClave('');
    else {
      try { guardarAccesos((await llamar('accesos')).accesos); } catch (e) {
        if (e.code === 'SESION') await pedirClave(e.message);
        else if (e.code === 'CAMBIAR_CLAVE') { irASIC(); throw fallo(e.message, 'SESION'); }
        else throw e;
      }
    }
    if (!acceso()) throw fallo('Su usuario no tiene acceso a este módulo. Si lo necesita, solicítelo al administrador de SIC.', 'SESION');
  }

  /** Acceso vigente para hablar con el servidor del módulo. forzar = el módulo rechazó el actual. */
  async function token(forzar) {
    const a = acceso();
    const queda = a ? a.hasta - Date.now() : 0;
    if (!forzar && queda > RENOVAR_MS && leer(L.sesion)) return a.t;
    if (!forzar && queda > VENCIDO_MS && leer(L.sesion)) { renovar().catch(function () { /* se vuelve a intentar en la siguiente llamada */ }); return a.t; }
    await renovar();
    return acceso().t;
  }

  function irASIC() {
    try { sessionStorage.setItem('sic_volver', CARPETA + location.hash); } catch (e) { /* vuelve al inicio */ }
    location.href = RAIZ;
  }

  function h(tag, attrs) {
    const el = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) {
      const v = attrs[k];
      if (v === null || v === undefined || v === false) return;
      if (k.slice(0, 2) === 'on') el.addEventListener(k.slice(2), v); else el.setAttribute(k, v === true ? '' : v);
    });
    for (let i = 2; i < arguments.length; i++) if (arguments[i] !== null && arguments[i] !== undefined) el.append(arguments[i]);
    return el;
  }

  /** La sesión de SIC terminó con el módulo abierto: se escribe solo la contraseña y todo sigue donde estaba. */
  function pedirClave(mensaje) {
    const u = inicio().usuario;
    if (!u) { irASIC(); return new Promise(function () { /* la página se va a SIC */ }); }
    return new Promise(function (listo) {
      const err = h('div', { role: 'alert' });
      const clave = h('input', { id: 'sic-clave', type: 'password', autocomplete: 'current-password' });
      const btn = h('button', { class: 'sic-btn', type: 'submit' }, 'Continuar');
      const velo = h('div', { class: 'sic-velo', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'sic-tit' },
        h('form', { class: 'sic-caja', onsubmit: async function (ev) {
          ev.preventDefault();
          err.textContent = '';
          btn.disabled = true;
          btn.textContent = 'Un momento…';
          try {
            const r = await llamar('login', { usuario: u.usuario, clave: clave.value });
            guardar(L.sesion, r.token);
            if (r.usuario.debe_cambiar) { irASIC(); return; }
            guardarAccesos(r.inicio.accesos);
            guardar(L.inicio, JSON.stringify({ usuario: r.inicio.usuario, modulos: r.inicio.modulos, llaves: r.inicio.llaves }));
            velo.remove();
            listo();
          } catch (e) {
            btn.disabled = false;
            btn.textContent = 'Continuar';
            err.textContent = e.message;
            clave.select();
          }
        } },
          h('h2', { id: 'sic-tit' }, 'Su sesión de SIC terminó'),
          h('p', null, (mensaje ? 'Por seguridad, escriba' : 'Escriba') + ' su contraseña para continuar donde estaba.'),
          h('label', { for: 'sic-clave' }, 'Contraseña de ' + u.usuario), clave, err, btn,
          h('button', { class: 'sic-btn claro', type: 'button', onclick: function () { limpiar(); location.href = RAIZ; } }, 'Ingresar con otro usuario')));
      document.body.appendChild(velo);
      clave.focus();
    });
  }

  function limpiar() {
    (inicio().llaves || []).forEach(function (k) { guardar(k, ''); });
    guardar(L.sesion, ''); guardar(L.accesos, ''); guardar(L.inicio, '');
  }
  function salir() {
    const t = leer(L.sesion);
    limpiar();
    if (t) fetch(API, { method: 'POST', keepalive: true, headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ action: 'salir', token: t, global: true }) }).catch(function () { /* se cierra igual */ });
    location.href = RAIZ;
  }

  /* ============================== barra de SIC ============================== */
  function barra() {
    const i = inicio();
    const integrados = (i.modulos || []).filter(function (m) { return m.estado === 'integrado' && m.carpeta; });
    const actual = integrados.filter(function (m) { return m.carpeta === CARPETA; })[0];
    const cambiar = integrados.length > 1 ? h('select', { class: 'sic-cambiar', 'aria-label': 'Cambiar de módulo', onchange: function (ev) { location.href = RAIZ + ev.target.value; } }) : null;
    if (cambiar) integrados.forEach(function (m) { cambiar.append(h('option', { value: m.carpeta, selected: m.carpeta === CARPETA }, m.nombre)); });
    document.body.insertBefore(h('nav', { class: 'sic-marco', 'aria-label': 'SIC' },
      h('a', { class: 'sic-inicio', href: RAIZ, title: 'Volver al inicio de SIC' }, h('img', { src: RAIZ + 'icons/icon-192.png', alt: '' }), h('span', null, '‹ SIC')),
      cambiar || h('span', { class: 'sic-modulo' }, actual ? actual.nombre : ''),
      h('span', { class: 'sic-quien' }, i.usuario ? i.usuario.nombre : ''),
      h('button', { class: 'sic-salir', type: 'button', onclick: salir }, 'Salir')), document.body.firstChild);
    document.body.classList.add('con-sic');
  }

  // Si se cierra la sesión de SIC en otra pestaña, esta también sale (equipos compartidos).
  window.addEventListener('storage', function (ev) { if (ev.key === L.sesion && !ev.newValue) location.href = RAIZ; });

  /** Quién es y qué rol tiene en este módulo, según el acceso firmado. Solo para mostrarlo: el servidor lo comprueba siempre. */
  function persona() {
    const a = acceso();
    if (!a) return null;
    const b = atob(a.t.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'));
    const c = JSON.parse(decodeURIComponent(Array.from(b).map(function (x) { return '%' + ('0' + x.charCodeAt(0).toString(16)).slice(-2); }).join('')));
    return { usuario: c.u, nombre: c.n, rol: c.r, medico: c.m || '', debe_cambiar: false };
  }

  window.SIC_MARCO = { token: token, tokenActual: function () { const a = acceso(); return a ? a.t : ''; }, persona: persona, irASIC: function () { location.href = RAIZ; }, salir: salir, carpeta: CARPETA };
  barra();
})();
