/* App "Marcapasos y DAI" — registro y seguimiento de pacientes con marcapasos (MCP) o desfibrilador (DAI).
   Los datos de pacientes se piden al servidor en cada sesión y viven solo en memoria:
   no se guardan en el dispositivo. Lo único que se recuerda es la sesión (12 horas).
   El mismo archivo sirve para la plataforma independiente (con su propio ingreso) y para SIC (carpeta modulos/mcp-dai):
   dentro de SIC existe window.SIC_MARCO, que entrega el acceso, y aquí no se pide usuario ni contraseña. */
(function () {
  'use strict';

  const CFG = window.APP_CONFIG || {};
  const MARCO = window.SIC_MARCO || null;
  const $app = document.getElementById('app');
  const $capas = document.getElementById('capas');
  const LLAVE_TOKEN = 'marcapasos_dai_sesion';
  const DIAS_INICIALES = 60;
  const NOMBRE_SERVICIO = CFG.NOMBRE_SERVICIO || 'Electrofisiología';
  const MAX_ARCHIVO = 8 * 1024 * 1024;

  // Deben coincidir con backend/Code.gs.
  const MARCAS = ['St. Jude', 'Medtronic', 'Biotronik', 'Boston Scientific'];
  const CORTO = { 'St. Jude': 'St. Jude', 'Medtronic': 'Medtronic', 'Biotronik': 'Biotronik', 'Boston Scientific': 'Boston' };
  const DISPOSITIVOS = ['MCP', 'DAI'];
  const NOMBRE_DISP = { MCP: 'Marcapasos', DAI: 'Desfibrilador automático implantable' };
  const SEXOS = ['Femenino', 'Masculino'];
  const PENDIENTE = 'PENDIENTE', REALIZADO = 'REALIZADO', NO_DESEA = 'NO DESEA', ANULADO = 'ANULADO';
  const PROGRAMADA = 'PROGRAMADA', ASISTIO = 'ASISTIO', NO_ASISTIO = 'NO ASISTIO', CANCELADA = 'CANCELADA';
  const TEXTO_ESTADO = { 'PENDIENTE': 'Pendiente', 'REALIZADO': 'Procedimiento realizado', 'NO DESEA': 'Paciente no desea', 'ANULADO': 'Anulado',
    'PROGRAMADA': 'Programada', 'ASISTIO': 'Asistió', 'NO ASISTIO': 'No asistió', 'CANCELADA': 'Cancelada' };
  // Intervalos rápidos para la próxima revisión (en meses).
  const INTERVALOS = [['En 1 mes', 1], ['En 3 meses', 3], ['En 6 meses', 6], ['En 1 año', 12]];
  // Sugerencias para "Establecimiento que refiere" (se puede escribir cualquier otro).
  const ESTABLECIMIENTOS = [
    'H.N. Rosales', 'H.N. "Dr. Juan Jose Fernandez", Zacamil', 'H.N. "San Rafael", Santa Tecla, La Libertad', 'H.N. "San Juan de Dios", Santa Ana',
    'H.N. "San Juan de Dios", San Miguel', 'H.N. "Dr. Luis Edmundo Vasquez", Chalatenango', 'H.N. Neumologico "Dr. Jose Saldaña"',
    'H.N. Psiquiatrico "Dr. Jose Molina", Soyapango', 'H.N. "Enf. Angelica Vidal", Ilopango', 'H.N. "Nuestra Sra de Fatima", Cojutepeque',
    'H.N. "Dr. Francisco Menéndez", Ahuachapan', 'H.N. "Dr. Jorge Mazzini Villacorta", Sonsonate', 'H.N. "Dr. Arturo Morales", Metapán, Santa Ana',
    'H.N. De Chalchuapa, Santa Ana', 'H.N. Nueva Concepcion, Chalatenango', 'H.N. De Niños "Benjamin Bloom"', 'H.N. De La Mujer "Dra. Maria Isabel Rodriguez"',
    'H.N. De Suchitoto, Cuscatlan', 'H.N. "Santa Gertrudis", San Vicente', 'H.N. "Santa Teresa", Zacatecoluca, La Paz',
    'H.N. "San Jerónimo Emiliani" De Sensuntepeque, Cabañas', 'H.N. "Dr. José Luís Saca", Ilobasco, Cabañas', 'H.N. "San Pedro", Usulután',
    'H.N. De Jiquilisco, Usulutan', 'H.N. "Dr. Jorge Arturo Mena", Santiago de María, Usulután', 'H.N. Nueva Guadalupe, San Miguel',
    'H.N. "Monseñor Oscar Arnulfo Romero y Galdámez", Ciudad Barrios, San Miguel', 'H.N. "Dr. Héctor Antonio Hernández Flores", San Francisco Gotera, Morazán',
    'H.N. De La Union', 'H.N. Santa Rosa De Lima, La Union', 'Consulta externa de este hospital', 'Emergencia de este hospital', 'Hospitalización de este hospital'];
  const LETRAS_DIA = ['L', 'M', 'X', 'J', 'V', 'S', 'D'];
  const NOMBRES_DIA = ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo'];
  const DIA_CORTO = ['lun', 'mar', 'mié', 'jue', 'vie', 'sáb', 'dom'];
  const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

  const S = {
    token: '', usuario: null, config: null, columnas: null, hoy: '', citas: new Map(), coloc: new Map(), gen: new Map(), idx: null,
    desde: '', sincronizado: '', cargando: false, errorCarga: '', ui: {}, archivos: new Map(), cupos: null, usuarios: null,
    panel: null, detalle: null, form: {}
  };

  /* ============================== utilidades ============================== */
  function h(tag, attrs) {
    const el = document.createElement(tag);
    const a = attrs || {};
    Object.keys(a).forEach(function (k) {
      const v = a[k];
      if (v === null || v === undefined || v === false) return;
      if (k === 'class') el.className = v;
      else if (k.slice(0, 2) === 'on') el.addEventListener(k.slice(2), v);
      else if (v === true) el.setAttribute(k, '');
      else el.setAttribute(k, v);
    });
    for (let i = 2; i < arguments.length; i++) agregar(el, arguments[i]);
    return el;
  }
  function agregar(el, hijo) {
    if (hijo === null || hijo === undefined || hijo === false) return;
    if (Array.isArray(hijo)) hijo.forEach(function (x) { agregar(el, x); });
    else el.appendChild(hijo.nodeType ? hijo : document.createTextNode(String(hijo)));
  }
  function selector(opciones, valor, attrs) {
    const s = h('select', attrs);
    opciones.forEach(function (o) { s.appendChild(h('option', { value: o[0], selected: String(o[0]) === String(valor) }, o[1])); });
    return s;
  }
  function norm(s) { return String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, ''); }
  function expNormal(e) { return String(e || '').toUpperCase().trim().replace(/[\s.\/-]+/g, '-'); }
  function cmp(a, b) { return a < b ? -1 : a > b ? 1 : 0; }
  function partes(iso) { const p = String(iso || '').slice(0, 10).split('-'); return [Number(p[0]), Number(p[1]), Number(p[2])]; }
  /** 1 = lunes … 7 = domingo */
  function diaSemana(iso) { const p = partes(iso); const d = new Date(Date.UTC(p[0], p[1] - 1, p[2])).getUTCDay(); return d === 0 ? 7 : d; }
  function fechaLarga(iso) { const p = partes(iso); return NOMBRES_DIA[diaSemana(iso) - 1] + ' ' + p[2] + ' de ' + MESES[p[1] - 1] + ' de ' + p[0]; }
  function fechaSinAnio(iso) { const p = partes(iso); return NOMBRES_DIA[diaSemana(iso) - 1] + ' ' + p[2] + ' de ' + MESES[p[1] - 1]; }
  function fechaCorta(iso) { const p = String(iso || '').slice(0, 10).split('-'); return p.length === 3 ? p[2] + '/' + p[1] + '/' + p[0] : ''; }
  function fechaMedia(iso) { const p = partes(iso); return iso ? DIA_CORTO[diaSemana(iso) - 1] + ' ' + String(p[2]).padStart(2, '0') + '/' + String(p[1]).padStart(2, '0') + '/' + p[0] : ''; }
  function fechaChip(iso) { const p = partes(iso); return DIA_CORTO[diaSemana(iso) - 1] + ' ' + String(p[2]).padStart(2, '0') + '/' + String(p[1]).padStart(2, '0') + (p[0] !== partes(S.hoy)[0] ? '/' + String(p[0]).slice(2) : ''); }
  function fechaHora(fh) { return fh ? fechaCorta(fh) + ' ' + String(fh).slice(11, 16) : ''; }
  function telefono(t) {
    const s = String(t || '');
    if (s.charAt(0) === '+') return s;
    const d = s.replace(/\D/g, '');
    return d.length === 8 ? d.slice(0, 4) + '-' + d.slice(4) : d;
  }
  function formatoTelefono(v) {
    const s = String(v || '');
    if (s.trim().charAt(0) === '+') return '+' + s.replace(/\D/g, '').slice(0, 15);
    const d = s.replace(/\D/g, '').slice(0, 8);
    return d.length > 4 ? d.slice(0, 4) + '-' + d.slice(4) : d;
  }
  function telValido(t) {
    const s = String(t || '').trim();
    const d = s.replace(/\D/g, '');
    return s.charAt(0) === '+' ? d.length >= 9 && d.length <= 15 : d.length === 8;
  }
  function sumarDias(iso, n) { const p = partes(iso); return new Date(Date.UTC(p[0], p[1] - 1, p[2] + n)).toISOString().slice(0, 10); }
  function sumarMeses(iso, n) {
    const p = partes(iso);
    const ultimo = new Date(Date.UTC(p[0], p[1] - 1 + n + 1, 0)).getUTCDate();
    return new Date(Date.UTC(p[0], p[1] - 1 + n, Math.min(p[2], ultimo))).toISOString().slice(0, 10);
  }
  function diasEntre(a, b) { const x = partes(a), y = partes(b); return Math.round((Date.UTC(y[0], y[1] - 1, y[2]) - Date.UTC(x[0], x[1] - 1, x[2])) / 86400000); }
  function plural(n, uno, varios) { return n + ' ' + (n === 1 ? uno : varios); }
  function uuid() { return (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(16).slice(2)); }
  function guardarToken(t) { if (MARCO) return; try { if (t) localStorage.setItem(LLAVE_TOKEN, t); else localStorage.removeItem(LLAVE_TOKEN); } catch (e) { /* sin almacenamiento */ } }
  function leerToken() { if (MARCO) return MARCO.tokenActual() || 'sic'; try { return localStorage.getItem(LLAVE_TOKEN) || ''; } catch (e) { return ''; } }
  function esAdmin() { return S.usuario && S.usuario.rol === 'admin'; }
  /** Edad de hoy: la registrada más los años que han pasado desde que se registró. */
  function edadActual(o) {
    if (o.edad === '' || o.edad === undefined) return '';
    const ref = o.edad_fecha || String(o.fecha_hora || o.fecha || '').slice(0, 10);
    const n = Number(o.edad);
    if (!ref || !S.hoy || ref > S.hoy) return n;
    return n + Math.floor(diasEntre(ref, S.hoy) / 365.25);
  }
  function edadSexo(o) { const e = edadActual(o); return (e === '' ? '—' : e + ' a') + (o.sexo ? ' · ' + o.sexo.charAt(0) : ''); }

  async function api(action, datos, reintento) {
    if (!CFG.API_URL || /PEGAR_AQUI/.test(CFG.API_URL)) {
      const e0 = new Error('La app aún no está conectada. Falta pegar la dirección de la API en el archivo config.js.');
      e0.code = 'CONFIG';
      throw e0;
    }
    if (MARCO) {   // SIC entrega el acceso vigente (y lo renueva solo)
      try { S.token = await MARCO.token(!!reintento); } catch (e) { if (e.code === 'SESION') cerrarSesion(e.message); throw e; }
    }
    let j;
    try {
      const res = await fetch(CFG.API_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify(Object.assign({ action: action, token: S.token }, datos || {})) });
      j = await res.json();
    } catch (e) {
      const e1 = new Error('No hay conexión con el servidor. Revise su internet e intente de nuevo.');
      e1.code = 'RED';
      throw e1;
    }
    if (!j.ok) {
      if (MARCO && j.code === 'SESION' && !reintento) return api(action, datos, true);   // acceso vencido: se renueva y se repite
      const e2 = new Error(j.error || 'Ocurrió un error.');
      e2.code = j.code;
      e2.datos = j.datos;
      if (j.code === 'SESION' && S.token) cerrarSesion(j.error);
      if (j.code === 'CAMBIAR_CLAVE' && S.usuario) { S.usuario.debe_cambiar = true; pintar(); }
      throw e2;
    }
    return j.data;
  }

  /* ============================== avisos y modales ============================== */
  let tostadaActual = null;
  /** Aviso flotante. opciones.acciones: [{texto, fn}] (por ejemplo "Deshacer"). */
  function tostada(texto, opciones) {
    const o = opciones || {};
    const acciones = o.acciones || (o.accion ? [o.accion] : []);
    if (tostadaActual) tostadaActual.remove();
    const t = h('div', { class: 'tostada' + (o.error ? ' error' : ''), role: 'status' }, h('span', null, texto),
      acciones.map(function (a) { return h('button', { onclick: function () { t.remove(); a.fn(); } }, a.texto); }));
    document.body.appendChild(t);
    tostadaActual = t;
    setTimeout(function () { t.remove(); }, acciones.length ? 9000 : 4500);
  }
  const abiertos = [];
  function modalesAbiertos() { return $capas.children.length > 0; }
  /** Cierra todos los modales abiertos (por ejemplo, al cambiar de pantalla). */
  function cerrarModales() { abiertos.slice().reverse().forEach(function (c) { c(); }); }
  function abrirModal(contenido, opciones) {
    const o = opciones || {};
    const velo = h('div', { class: 'velo', role: 'dialog', 'aria-modal': 'true' });
    let cerrado = false;
    const cerrar = function () {
      if (cerrado) return;
      cerrado = true;
      const i = abiertos.indexOf(cerrar);
      if (i >= 0) abiertos.splice(i, 1);
      velo.remove(); document.removeEventListener('keydown', tecla); if (!modalesAbiertos()) document.body.style.overflow = ''; if (o.alCerrar) o.alCerrar();
    };
    const tecla = function (ev) { if (ev.key === 'Escape' && $capas.lastChild === velo && !document.querySelector('.visor')) cerrar(); };
    velo.addEventListener('mousedown', function (ev) { if (ev.target === velo) cerrar(); });
    document.addEventListener('keydown', tecla);
    velo.appendChild(typeof contenido === 'function' ? contenido(cerrar) : contenido);
    $capas.appendChild(velo);
    abiertos.push(cerrar);
    document.body.style.overflow = 'hidden';
    const foco = velo.querySelector('[data-foco]') || velo.querySelector('button, input, select');
    if (foco) foco.focus();
    return cerrar;
  }
  function modalChico(titulo, cuerpo, opciones) {
    return abrirModal(function (cerrar) {
      return h('div', { class: 'modal chico' },
        h('div', { class: 'modal-cab' }, h('h2', { style: 'margin:0' }, titulo), h('button', { class: 'btn chico x', onclick: cerrar, 'aria-label': 'Cerrar' }, '✕')),
        h('div', { class: 'modal-cuerpo' }, cuerpo(cerrar)));
    }, opciones);
  }
  /** Pregunta con dos botones. Devuelve una promesa con true (confirmar) o false. */
  function preguntar(titulo, texto, siTexto, noTexto, claseSi) {
    return new Promise(function (resolver) {
      let respondido = false;
      const fin = function (v, cerrar) { if (respondido) return; respondido = true; cerrar(); resolver(v); };
      abrirModal(function (cerrar) {
        return h('div', { class: 'modal chico' },
          h('div', { class: 'modal-cab' }, h('h2', { style: 'margin:0' }, titulo)),
          h('div', { class: 'modal-cuerpo' }, agregarTexto(texto),
            h('div', { style: 'display:grid;gap:10px;margin-top:16px' },
              h('button', { class: 'btn ' + (claseSi || 'primario'), onclick: function () { fin(true, cerrar); } }, siTexto),
              h('button', { class: 'btn', 'data-foco': true, onclick: function () { fin(false, cerrar); } }, noTexto))));
      }, { alCerrar: function () { if (!respondido) { respondido = true; resolver(false); } } });
    });
  }
  function agregarTexto(t) { return (Array.isArray(t) ? t : [t]).map(function (x) { return typeof x === 'string' ? h('p', { style: 'margin:0 0 10px' }, x) : x; }); }
  function cajaError() { return h('div', { role: 'alert' }); }
  function mostrarError(caja, e) { caja.textContent = ''; caja.appendChild(h('div', { class: 'aviso error' }, e.message || String(e))); }
  async function conBoton(btn, fn) {
    if (!btn) return fn();
    const texto = btn.textContent;
    btn.disabled = true;
    btn.textContent = 'Un momento…';
    try { return await fn(); } finally { btn.disabled = false; btn.textContent = texto; }
  }

  /* ============================== sesión ============================== */
  function cerrarSesion(mensaje) {
    S.token = '';
    S.usuario = null;
    S.citas = new Map(); S.coloc = new Map(); S.gen = new Map(); S.idx = null;
    S.archivos.forEach(function (a) { URL.revokeObjectURL(a.url); });
    S.archivos = new Map();
    S.cupos = S.usuarios = S.panel = S.detalle = null;
    S.form = {};
    S.ui = {};
    S.sincronizado = '';
    S.desde = '';
    guardarToken('');
    cerrarModales();
    $capas.textContent = '';
    document.body.style.overflow = '';
    pintarAcceso(mensaje);
  }

  /** Dentro de SIC no hay pantalla de ingreso: si algo impide abrir el módulo, se explica y se ofrece reintentar o volver. */
  function pintarAvisoSIC(mensaje) {
    $app.appendChild(h('div', { class: 'acceso' }, h('div', { class: 'caja' },
      h('img', { src: 'icons/icon-192.png', alt: '' }), h('h1', null, 'Marcapasos y DAI'),
      h('div', { class: 'aviso alerta', role: 'alert' }, mensaje || 'No se pudo abrir el módulo.'),
      h('button', { class: 'btn primario ancho', onclick: function () { arrancar(); } }, 'Reintentar'),
      h('button', { class: 'btn ancho', style: 'margin-top:10px', onclick: MARCO.irASIC }, 'Volver a SIC'),
      h('p', { class: 'tenue', style: 'font-size:13px;margin:14px 0 0' }, 'Si continúa, el administrador puede ver la causa en SIC › Administración › Módulos › Revisar módulos.'))));
  }

  function pintarAcceso(mensaje) {
    $app.textContent = '';
    if (MARCO) { pintarAvisoSIC(mensaje); return; }
    const err = cajaError();
    const usuario = h('input', { id: 'in-usuario', type: 'text', autocomplete: 'username', autocapitalize: 'none', spellcheck: 'false' });
    const clave = h('input', { id: 'in-clave', type: 'password', autocomplete: 'current-password' });
    const btn = h('button', { class: 'btn primario ancho', type: 'submit' }, 'Ingresar');
    $app.appendChild(h('div', { class: 'acceso' }, h('form', { class: 'caja', onsubmit: async function (ev) {
      ev.preventDefault();
      err.textContent = '';
      try {
        const r = await conBoton(btn, function () { return api('login', { usuario: usuario.value, clave: clave.value }); });
        S.token = r.token;
        S.usuario = r.usuario;
        guardarToken(r.token);
        await iniciar();
      } catch (e) { mostrarError(err, e); }
    } },
      h('img', { src: 'icons/icon-192.png', alt: '' }),
      h('h1', null, 'Marcapasos y DAI'),
      h('p', { class: 'sub' }, NOMBRE_SERVICIO + ' · registro, revisiones y procedimientos'),
      mensaje ? h('div', { class: 'aviso alerta' }, mensaje) : null,
      h('div', { class: 'campo' }, h('label', { for: 'in-usuario' }, 'Usuario'), usuario),
      h('div', { class: 'campo' }, h('label', { for: 'in-clave' }, 'Contraseña'), clave),
      err, btn,
      h('p', { style: 'color:#51606f;font-size:12.5px;text-align:center;margin:14px 0 0' }, 'Acceso exclusivo del personal autorizado. Toda acción queda registrada.'))));
    usuario.focus();
  }

  function formularioClave(alTerminar, obligado) {
    const err = cajaError();
    const actual = h('input', { id: 'cl-actual', type: 'password', autocomplete: 'current-password' });
    const nueva = h('input', { id: 'cl-nueva', type: 'password', autocomplete: 'new-password' });
    const repite = h('input', { id: 'cl-repite', type: 'password', autocomplete: 'new-password' });
    const btn = h('button', { class: 'btn primario ancho', type: 'submit' }, 'Guardar contraseña');
    return h('form', { onsubmit: async function (ev) {
      ev.preventDefault();
      err.textContent = '';
      if (nueva.value !== repite.value) { mostrarError(err, new Error('Las contraseñas nuevas no coinciden.')); return; }
      try {
        await conBoton(btn, function () { return api('clave.cambiar', { actual: actual.value, nueva: nueva.value }); });
        S.usuario.debe_cambiar = false;
        tostada('Contraseña actualizada.');
        alTerminar();
      } catch (e) { mostrarError(err, e); }
    } },
      obligado ? h('div', { class: 'aviso info' }, 'Por seguridad, debe crear su propia contraseña antes de continuar.') : null,
      h('div', { class: 'campo' }, h('label', { for: 'cl-actual' }, obligado ? 'Contraseña temporal' : 'Contraseña actual'), actual),
      h('div', { class: 'campo' }, h('label', { for: 'cl-nueva' }, 'Contraseña nueva (mínimo 8 caracteres)'), nueva),
      h('div', { class: 'campo' }, h('label', { for: 'cl-repite' }, 'Repita la contraseña nueva'), repite),
      err, btn);
  }

  function menuCuenta() {
    modalChico(S.usuario.nombre, function (cerrar) {
      const quien = h('p', { style: 'margin:0 0 14px;color:#51606f' }, 'Usuario: ' + S.usuario.usuario + ' · ' + (esAdmin() ? 'Administrador' : 'Usuario'));
      if (MARCO) {
        return [quien, h('p', { style: 'margin:0 0 14px' }, 'Su contraseña y sus permisos se administran en SIC.'),
          h('div', { style: 'display:grid;gap:10px' }, h('button', { class: 'btn', onclick: MARCO.irASIC }, 'Volver a SIC'),
            h('button', { class: 'btn peligro', id: 'btn-salir', onclick: MARCO.salir }, 'Cerrar sesión de SIC'))];
      }
      return [quien,
        h('div', { style: 'display:grid;gap:10px' },
          h('button', { class: 'btn', onclick: function () { cerrar(); modalChico('Cambiar contraseña', function (c2) { return formularioClave(c2, false); }); } }, 'Cambiar contraseña'),
          h('button', { class: 'btn peligro', onclick: function () { cerrarSesion('Sesión cerrada.'); } }, 'Cerrar sesión'))];
    });
  }

  /* ============================== datos ============================== */
  const MAPAS = { citas: 'citas', colocaciones: 'coloc', generadores: 'gen' };
  const TIPO = { citas: 'cita', colocaciones: 'coloc', generadores: 'gen' };
  function aObjeto(tabla, arr) {
    const o = { tabla: tabla, tipo: TIPO[tabla] };
    S.columnas[tabla].forEach(function (c, i) { o[c] = arr[i] === undefined || arr[i] === null ? '' : String(arr[i]); });
    o.busca = norm(o.nombre + ' ' + o.expediente);
    o.expN = expNormal(o.expediente);
    return o;
  }
  function integrarFilas(tabla, filas) {
    const m = S[MAPAS[tabla]];
    const salida = filas.map(function (arr) { const o = aObjeto(tabla, arr); m.set(o.id, o); return o; });
    if (tabla === 'citas') S.idx = null;
    return salida;
  }
  /** Aplica lo que devuelve el servidor después de un cambio: {citas:[filas], colocaciones:[…], generadores:[…]}. */
  function aplicarRespuesta(r) {
    const out = {};
    Object.keys(MAPAS).forEach(function (t) { if (Array.isArray(r[t])) out[t] = integrarFilas(t, r[t]); });
    return out;
  }
  function citasArr() { return Array.from(S.citas.values()); }
  function colocArr() { return Array.from(S.coloc.values()); }
  function genArr() { return Array.from(S.gen.values()); }
  function registro(tipo, id) { return (tipo === 'cita' ? S.citas : tipo === 'coloc' ? S.coloc : S.gen).get(id); }

  async function aplicarInicio() {
    const r = await api('inicio');
    S.usuario = r.usuario;
    S.config = r.config;
    S.columnas = r.columnas;
    S.hoy = r.fecha;
    return r;
  }
  /** Trae del servidor las citas de los últimos días (y todas las futuras y sin marcar) y todos los procedimientos. */
  async function sincronizar(silencioso) {
    if (S.cargando || !S.token) return;
    S.cargando = true;
    if (!silencioso) pintar();
    try {
      // Una sola solicitud: trae también el usuario, los cupos y la fecha del servidor.
      const previa = S.adelanto;
      S.adelanto = null;
      const r = await (previa || api('datos.listar', { desde: sumarDias(S.hoy, -DIAS_INICIALES) }));
      S.usuario = r.usuario;
      S.config = r.config;
      S.columnas = r.columnas;
      S.hoy = r.fecha;
      const ventana = r.desde;
      const recibidas = new Set(r.citas.filas.map(function (f) { return f[0]; }));
      const antiguas = new Map();
      let cambioAntiguo = false;
      S.citas.forEach(function (c, id) {
        if (c.cita_fecha >= ventana || recibidas.has(id)) return;
        // Una cita antigua sin marcar que ya no llega se marcó desde otro dispositivo: hay que releerla.
        if (c.estado === PROGRAMADA) cambioAntiguo = true;
        antiguas.set(id, c);
      });
      S.citas = antiguas;
      S.coloc = new Map();
      S.gen = new Map();
      integrarFilas('citas', r.citas.filas);
      integrarFilas('colocaciones', r.colocaciones.filas);
      integrarFilas('generadores', r.generadores.filas);
      if (cambioAntiguo && S.desde && S.desde < ventana) {
        integrarFilas('citas', (await api('citas.listar', { desde: S.desde, hasta: sumarDias(ventana, -1) })).citas.filas);
      }
      if (!S.desde || ventana < S.desde) S.desde = ventana;
      S.sincronizado = r.hora;
      S.errorCarga = '';
    } catch (e) {
      if (e.code !== 'SESION') S.errorCarga = e.message;
    }
    S.cargando = false;
    if (S.token && !(silencioso && (modalesAbiertos() || escribiendo()))) pintar();
    if (S.detalle) S.detalle.fn();
  }
  function escribiendo() {
    const a = document.activeElement;
    return a && /^(INPUT|SELECT|TEXTAREA)$/.test(a.tagName) && $app.contains(a);
  }
  async function cargarAntiguos(desde) {
    if (S.desde && desde >= S.desde) return;
    const r = await api('citas.listar', { desde: desde, hasta: S.desde ? sumarDias(S.desde, -1) : '9999-12-31' });
    integrarFilas('citas', r.citas.filas);
    S.desde = desde;
  }
  async function iniciar() {
    if (MARCO) {   // SIC ya entregó el acceso: los datos se piden a la vez que el inicio
      S.adelanto = api('datos.listar', { desde: sumarDias(new Date().toISOString().slice(0, 10), -DIAS_INICIALES - 1) });
      S.adelanto.catch(function () { /* el error se muestra al usarlo */ });
    }
    try {
      await aplicarInicio();
    } catch (e) {
      if (e.code !== 'SESION') pintarAcceso(e.message);
      return;
    }
    pintar();
    if (!S.usuario.debe_cambiar) await sincronizar();
  }

  /* ============================== cupos ============================== */
  /** Cupos de una marca en una fecha: los del día de la semana, salvo que esa fecha esté marcada sin cupos. */
  function capacidad(fecha, marca) {
    const c = S.config;
    if (!c) return { cupos: 0, cerrado: false, motivo: '' };
    const cierre = c.sin_cupo.filter(function (s) { return s.fecha === fecha && (s.marca === 'TODAS' || s.marca === marca); })[0];
    if (cierre) return { cupos: 0, cerrado: true, motivo: cierre.motivo };
    return { cupos: Number((c.semana[diaSemana(fecha)] || {})[marca] || 0), cerrado: false, motivo: '' };
  }
  /** Una cita ocupa cupo si está programada o ya marcada (asistió o no asistió). Las canceladas no. */
  function ocupa(c) { return c.estado === PROGRAMADA || c.estado === ASISTIO || c.estado === NO_ASISTIO; }
  /** Índice fecha → marca → citas que ocupan cupo. Se rehace cuando cambian las citas. */
  function indice() {
    if (S.idx) return S.idx;
    const idx = {};
    S.citas.forEach(function (c) {
      if (!ocupa(c)) return;
      const d = idx[c.cita_fecha] || (idx[c.cita_fecha] = {});
      d[c.marca] = (d[c.marca] || 0) + 1;
    });
    S.idx = idx;
    return idx;
  }
  function usados(fecha, marca, excluir) {
    const n = (indice()[fecha] || {})[marca] || 0;
    return excluir && ocupa(excluir) && excluir.cita_fecha === fecha && excluir.marca === marca ? n - 1 : n;
  }
  function citasDe(fecha) { return citasArr().filter(function (c) { return c.cita_fecha === fecha; }); }
  /** Resumen de un día: para una marca o todas. clase: libre | lleno | sin */
  function resumenDia(fecha, marca) {
    const lista = marca ? [marca] : MARCAS;
    let u = 0, c = 0, alguno = false;
    const det = lista.map(function (m) {
      const k = capacidad(fecha, m), n = usados(fecha, m);
      u += n; c += k.cupos;
      if (n < k.cupos) alguno = true;
      return { marca: m, usados: n, cupos: k.cupos, cerrado: k.cerrado, motivo: k.motivo };
    });
    return { usados: u, cupos: c, clase: c === 0 && u === 0 ? 'sin' : alguno ? 'libre' : 'lleno', det: det };
  }
  function primeraLibre(marca, desde, excluir) {
    for (let i = 0; i < 400; i++) {
      const d = sumarDias(desde, i);
      if (capacidad(d, marca).cupos > usados(d, marca, excluir)) return d;
    }
    return '';
  }
  function confirmarSobrecupo(marca, fecha, n, k) {
    const texto = k.cupos === 0
      ? 'El ' + fechaLarga(fecha) + ' no hay cupos de ' + marca + (k.motivo ? ' (' + k.motivo + ')' : '') + (n ? ' y ya hay ' + plural(n, 'cita', 'citas') + ' en sobrecupo' : '') + '.'
      : 'El ' + fechaLarga(fecha) + ' ya tiene ' + n + ' de ' + k.cupos + ' cupos de ' + marca + ' ocupados.';
    return preguntar('Se alcanzó el límite de cupos', [texto, '¿Desea elegir otra fecha o agendar en sobrecupo?'], 'Agendar en sobrecupo', 'Elegir otra fecha', 'alerta');
  }

  /* ============================== marco general ============================== */
  function barra(titulo, sub, conVolver) {
    return h('header', { class: 'barra' }, h('div', { class: 'barra-int' },
      conVolver ? h('a', { class: 'btn-barra', href: '#/' }, '‹ Inicio') : h('img', { class: 'logo', src: 'icons/icon-192.png', alt: '' }),
      h('h1', null, titulo, sub ? h('small', null, sub) : null),
      h('button', { class: 'btn-barra no-imprimir', title: 'Actualizar datos', onclick: function () { S.cupos = S.usuarios = null; sincronizar(); } }, '↻', h('span', { class: 'txt' }, S.cargando ? ' Actualizando…' : ' Actualizar')),
      h('button', { class: 'btn-barra no-imprimir', onclick: menuCuenta, 'aria-label': 'Mi cuenta' }, S.usuario ? S.usuario.usuario : '')));
  }
  function ruta() { return location.hash.replace(/^#\/?/, '').split('/'); }

  function pintar() {
    if (!S.token || !S.usuario) { pintarAcceso(); return; }
    const y = window.scrollY;
    const activo = document.activeElement && $app.contains(document.activeElement) ? document.activeElement : null;
    const foco = activo && activo.id ? { id: activo.id, pos: activo.tagName === 'INPUT' && /^(text|search|tel)$/.test(activo.type) ? activo.selectionStart : null } : null;
    $app.textContent = '';
    if (S.usuario.debe_cambiar) {
      $app.appendChild(h('div', { class: 'acceso' }, h('div', { class: 'caja' }, h('h1', { style: 'margin-bottom:14px' }, 'Cree su contraseña'),
        formularioClave(function () { iniciar(); }, true))));
      return;
    }
    const r = ruta();
    const main = h('main', { class: 'contenido' });
    let titulo = 'Marcapasos y DAI', sub = S.hoy ? fechaLarga(S.hoy) : '', volver = true;
    if (S.errorCarga) main.appendChild(h('div', { class: 'aviso error', role: 'alert' }, S.errorCarga));
    if (r[0] === 'registro') { titulo = 'Registro de pacientes'; vistaRegistro(main, FORMULARIOS[r[1]] ? r[1] : ''); }
    else if (r[0] === 'agenda') { titulo = 'Agenda de revisiones'; sub = 'Revisión de MCP/DAI'; vistaAgenda(main, /^\d{4}-\d{2}-\d{2}$/.test(r[1] || '') ? r[1] : S.hoy); }
    else if (r[0] === 'pendientes') { titulo = 'Procedimientos pendientes'; sub = 'Electrofisiología'; vistaPendientes(main); }
    else if (r[0] === 'cupos') { titulo = 'Control de cupos'; sub = 'Revisiones por compañía'; vistaCupos(main); }
    else if (r[0] === 'usuarios' && esAdmin() && !MARCO) { titulo = 'Usuarios'; sub = ''; vistaUsuarios(main); }
    else { volver = false; vistaInicio(main); }
    $app.appendChild(barra(titulo, sub, volver));
    $app.appendChild(main);
    window.scrollTo(0, y);
    if (foco) {
      const el = document.getElementById(foco.id);
      if (el) { el.focus({ preventScroll: true }); if (foco.pos !== null) { try { el.setSelectionRange(foco.pos, foco.pos); } catch (e) { /* no aplica */ } } }
    }
  }

  /* ============================== inicio ============================== */
  function vistaInicio(main) {
    const deHoy = citasDe(S.hoy).filter(ocupa);
    const porMarcar = deHoy.filter(function (c) { return c.estado === PROGRAMADA; }).length;
    const cuposHoy = MARCAS.reduce(function (s, m) { return s + capacidad(S.hoy, m).cupos; }, 0);
    const pc = colocArr().filter(function (f) { return f.estado === PENDIENTE; });
    const pg = genArr().filter(function (f) { return f.estado === PENDIENTE; });
    const mcp = pc.filter(function (f) { return f.dispositivo === 'MCP'; }).length;
    const sinMarcar = citasArr().filter(function (c) { return c.estado === PROGRAMADA && c.cita_fecha < S.hoy; })
      .sort(function (a, b) { return cmp(a.cita_fecha, b.cita_fecha); });
    const sinDatos = !S.sincronizado;
    const tarjeta = function (href, clase, nombre, cifra, cifraNota, nota) {
      return h('a', { class: 'modulo ' + clase, href: href }, h('div', { class: 'nombre' }, nombre),
        cifra !== null ? h('div', { class: 'cifra' }, sinDatos ? '–' : cifra, h('small', null, cifraNota)) : null,
        nota ? h('div', { class: 'nota' }, sinDatos ? '' : nota) : null);
    };
    agregar(main, [
      h('div', { class: 'saludo' }, h('h2', null, 'Hola, ' + S.usuario.nombre),
        h('span', null, S.sincronizado ? 'Datos actualizados a las ' + S.sincronizado : 'Cargando datos…')),
      sinMarcar.length ? h('a', { class: 'aviso alerta aviso-enlace', href: '#/agenda/' + sinMarcar[0].cita_fecha },
        h('b', null, plural(sinMarcar.length, 'cita de días anteriores sigue', 'citas de días anteriores siguen') + ' sin marcar asistencia.'),
        ' La más antigua es del ' + fechaLarga(sinMarcar[0].cita_fecha) + '. Toque aquí para revisarla.') : null,
      h('div', { class: 'modulos' },
        tarjeta('#/registro', 'principal', 'Registro de pacientes', null, '', 'Colocación de MCP/DAI · cita de revisión · cambio de generador'),
        tarjeta('#/agenda', '', 'Agenda de revisiones', deHoy.length, deHoy.length === 1 ? 'cita hoy' : 'citas hoy',
          porMarcar + ' por marcar · ' + deHoy.length + ' de ' + cuposHoy + ' cupos'),
        tarjeta('#/pendientes', '', 'Procedimientos pendientes', pc.length + pg.length, 'pendientes',
          plural(pc.length, 'colocación', 'colocaciones') + ' (' + mcp + ' MCP · ' + (pc.length - mcp) + ' DAI) · ' + plural(pg.length, 'cambio', 'cambios') + ' de generador')),
      h('h3', { class: 'seccion-t' }, 'Gestión'),
      h('div', { class: 'modulos' },
        tarjeta('#/cupos', 'util', 'Control de cupos', null, '', 'Cupos por día y compañía, fechas sin cupos'),
        esAdmin() && !MARCO ? tarjeta('#/usuarios', 'util', 'Usuarios', null, '', 'Cuentas de acceso y contraseñas') : null)
    ]);
  }

  /* ============================== piezas comunes ============================== */
  function chipDisp(d) { return d ? h('span', { class: 'disp ' + (d === 'DAI' ? 'dai' : 'mcp'), title: NOMBRE_DISP[d] || d }, d) : h('span', { class: 'tenue' }, '—'); }
  function chipEstado(f) {
    const e = f.estado;
    const clase = e === REALIZADO || e === ASISTIO ? 'ok' : e === NO_ASISTIO ? 'urg' : e === PENDIENTE || e === PROGRAMADA ? 'azul' : 'gris';
    return h('span', { class: 'chip ' + clase }, TEXTO_ESTADO[e] || e);
  }
  function contactos(f, enLinea) {
    const nums = [f.contacto1, f.contacto2].filter(Boolean);
    if (!nums.length) return h('span', { class: 'tenue' }, 'Sin número');
    return h('span', { class: 'tels' + (enLinea ? ' en-linea' : '') }, nums.map(function (n) {
      return h('a', { href: 'tel:' + n, onclick: function (ev) { ev.stopPropagation(); } }, telefono(n));
    }));
  }
  function paciente(f) {
    return [h('b', null, f.nombre), h('span', { class: 'tenue' }, 'Exp. ' + (f.expediente || 's/d'))];
  }
  function botonChico(texto, clase, fn, attrs) {
    return h('button', Object.assign({ type: 'button', class: 'btn chico ' + (clase || ''), onclick: function (ev) { ev.stopPropagation(); fn(ev.currentTarget); } }, attrs || {}), texto);
  }
  function textoEspera(fecha) {
    const d = diasEntre(fecha, S.hoy);
    return d <= 0 ? 'hoy' : d === 1 ? 'hace 1 día' : 'hace ' + d + ' días';
  }

  /** Tabla con columnas {t, clase, e (etiqueta en teléfono), celda(f)}. op: {vacio, alTocar(f), despues(f) → fila extra, clase(f)} */
  function tabla(filas, cols, op) {
    const o = op || {};
    if (!filas.length) return h('div', { class: 'tabla-caja' }, h('div', { class: 'vacio' }, S.sincronizado ? (o.vacio || 'No hay registros.') : 'Cargando…'));
    const cuerpo = h('tbody');
    filas.forEach(function (f) {
      cuerpo.appendChild(h('tr', { class: o.clase ? o.clase(f) : '', id: o.idFila ? o.idFila(f) : null, tabindex: '0',
        onclick: function () { if (o.alTocar) o.alTocar(f); },
        onkeydown: function (ev) { if (ev.key === 'Enter' && ev.target.tagName === 'TR' && o.alTocar) o.alTocar(f); } },
      cols.map(function (c) { return h('td', { class: c.clase || null, 'data-e': c.e || null }, c.celda(f)); })));
      const extra = o.despues ? o.despues(f) : null;
      if (extra) cuerpo.appendChild(h('tr', { class: 'plegable' }, h('td', { colspan: String(cols.length) }, extra)));
    });
    return h('div', { class: 'tabla-caja' }, h('div', { class: 'tabla-scroll' },
      h('table', { class: 'censo' }, h('thead', null, h('tr', null, cols.map(function (c) { return h('th', null, c.t); }))), cuerpo)));
  }

  /* ---------- selector de fecha con los cupos de una marca ---------- */
  /**
   * Calendario del mes con los cupos libres de una marca. st = {fecha, mes} guarda lo elegido (sobrevive a los repintados).
   * op: {minimo (primera fecha permitida), base (desde dónde cuentan "En 1 mes"…), excluir (cita que se mueve), intervalos, alCambiar()}
   */
  function selectorFecha(st, marca, op) {
    const caja = h('div', { class: 'selector-fecha' });
    const minimo = op.minimo || S.hoy;
    const pintarSel = function () {
      caja.textContent = '';
      if (!marca) { caja.appendChild(h('div', { class: 'ocupacion sin' }, 'Elija primero la marca: cada compañía tiene sus propios cupos.')); return; }
      if (!st.mes) st.mes = (st.fecha && st.fecha >= minimo ? st.fecha : primeraLibre(marca, minimo, op.excluir) || minimo).slice(0, 7);
      const elegir = function (d) { st.fecha = d; st.mes = d.slice(0, 7); pintarSel(); if (op.alCambiar) op.alCambiar(); };
      const atajo = function (texto, desde) {
        const d = primeraLibre(marca, desde < minimo ? minimo : desde, op.excluir);
        return h('button', { type: 'button', class: 'fecha-chip', disabled: !d, 'aria-pressed': String(!!d && st.fecha === d),
          title: d ? 'Primer día con cupo de ' + marca + ' a partir del ' + fechaCorta(desde < minimo ? minimo : desde) : 'Sin cupos libres',
          onclick: function () { if (d) elegir(d); } }, texto, h('small', null, d ? fechaChip(d) : 'sin cupo'));
      };
      const base = op.base || S.hoy;
      const atajos = h('div', { class: 'fechas-libres' }, atajo('Primer día libre', minimo),
        (op.intervalos === false ? [] : INTERVALOS).map(function (x) { return atajo(x[0], sumarMeses(base, x[1])); }));
      const p = st.mes.split('-').map(Number);
      const diasMes = new Date(Date.UTC(p[0], p[1], 0)).getUTCDate();
      const desfase = diaSemana(st.mes + '-01') - 1;
      const rejilla = h('div', { class: 'cal-rejilla mini', role: 'grid', 'aria-label': 'Cupos de ' + marca },
        LETRAS_DIA.map(function (l, i) { return h('div', { class: 'cal-dsem', title: NOMBRES_DIA[i] }, l); }));
      for (let i = 0; i < desfase; i++) rejilla.appendChild(h('div', { class: 'cal-dia vacio-mes' }));
      for (let d = 1; d <= diasMes; d++) {
        const fecha = st.mes + '-' + String(d).padStart(2, '0');
        const k = capacidad(fecha, marca), n = usados(fecha, marca, op.excluir);
        const libres = k.cupos - n;
        const clase = k.cupos === 0 && n === 0 ? 'sin' : n >= k.cupos ? 'lleno' : 'libre';
        const antes = fecha < minimo;
        // En el teléfono solo se ve la cifra (cupos libres); el texto pequeño se oculta.
        const texto = k.cupos ? (libres > 0 ? [String(libres), h('small', null, libres === 1 ? ' libre' : ' libres')] : 'lleno')
          : n ? ['+' + n, h('small', null, ' sobrecupo')] : '';
        const etiqueta = fechaSinAnio(fecha) + ': ' + (k.cupos ? n + ' de ' + k.cupos + ' cupos de ' + marca + ' ocupados' : 'sin cupos de ' + marca) + (k.motivo ? ' (' + k.motivo + ')' : '');
        rejilla.appendChild(h('button', { type: 'button', class: ['cal-dia', clase, antes ? 'pasado' : '', fecha === S.hoy ? 'hoy' : '', st.fecha === fecha ? 'elegido' : ''].join(' '),
          disabled: antes, 'aria-pressed': String(st.fecha === fecha), 'aria-label': etiqueta, title: etiqueta, 'data-fecha': fecha,
          onclick: function () { elegir(fecha); } }, h('span', { class: 'n' }, d), h('span', { class: 'c' }, texto)));
      }
      const mesAnt = new Date(Date.UTC(p[0], p[1] - 2, 1)).toISOString().slice(0, 7);
      const mesSig = new Date(Date.UTC(p[0], p[1], 1)).toISOString().slice(0, 7);
      const ocupacion = h('div', { class: 'ocupacion', 'aria-live': 'polite' });
      if (!st.fecha) ocupacion.appendChild(document.createTextNode('Toque un día del calendario o uno de los botones de arriba.'));
      else {
        const k = capacidad(st.fecha, marca), n = usados(st.fecha, marca, op.excluir);
        ocupacion.classList.add(k.cupos === 0 && n === 0 ? 'sin' : n >= k.cupos ? 'lleno' : 'libre');
        agregar(ocupacion, [h('b', null, 'Fecha elegida: ' + fechaLarga(st.fecha) + '. '), marca + ': ',
          k.cupos === 0 ? 'sin cupos ese día' + (k.motivo ? ' (' + k.motivo + ')' : '') + (n ? ' · ' + plural(n, 'cita en sobrecupo', 'citas en sobrecupo') : '') + ' — se agendaría en sobrecupo.'
            : n + ' de ' + k.cupos + ' cupos ocupados' + (n >= k.cupos ? ' — cupos completos: se agendaría en sobrecupo.' : '.')]);
      }
      agregar(caja, [atajos,
        h('div', { class: 'cal-cab' }, h('div', { class: 'cal-nav' },
          h('button', { type: 'button', class: 'btn', 'aria-label': 'Mes anterior', disabled: mesAnt < minimo.slice(0, 7), onclick: function () { st.mes = mesAnt; pintarSel(); } }, '‹'),
          h('h3', null, MESES[p[1] - 1] + ' ' + p[0]),
          h('button', { type: 'button', class: 'btn', 'aria-label': 'Mes siguiente', onclick: function () { st.mes = mesSig; pintarSel(); } }, '›')),
        h('span', { class: 'tenue' }, 'Cupos libres de ' + marca + ' por día')),
        rejilla, ocupacion]);
    };
    pintarSel();
    return caja;
  }

  /* ============================== formularios ============================== */
  const CAMPOS = {
    establecimiento: { t: 'Establecimiento que refiere', tipo: 'establecimiento', ancho: true, ayuda: 'Escriba parte del nombre para ver sugerencias, o escriba otro.' },
    expediente: { t: 'Expediente', tipo: 'expediente' },
    nombre: { t: 'Nombre del paciente', tipo: 'texto', max: 120, ancho: true },
    edad: { t: 'Edad', tipo: 'edad' },
    sexo: { t: 'Sexo', tipo: 'opciones', op: SEXOS.map(function (s) { return [s, s]; }) },
    diagnostico: { t: 'Diagnóstico', tipo: 'area', ancho: true },
    dispositivo: { t: 'Dispositivo', tipo: 'dispositivo' },
    marca: { t: 'Marca del MCP o DAI', tipo: 'marca', ancho: true, ayuda: 'Es la compañía que realiza la revisión.' },
    reportes: { t: 'Reporte de estudio', tipo: 'reportes', ancho: true, ayuda: 'Hasta 2 archivos: PDF o foto (JPG, PNG), de hasta 8 MB cada uno. Opcional; también se pueden cargar después desde la ficha del paciente.' },
    contacto1: { t: 'Número de contacto 1', tipo: 'telefono' },
    contacto2: { t: 'Número de contacto 2', tipo: 'telefono' },
    medico: { t: 'Médico que envía', tipo: 'texto', max: 120, ancho: true },
    fecha: { t: 'Fecha de la cita', tipo: 'fecha', ancho: true }
  };
  const FORMULARIOS = {
    colocacion: { tabla: 'colocaciones', accion: 'colocacion.registrar', titulo: 'Registrar paciente que requiere colocación de MCP/DAI',
      corto: 'Requiere colocación de MCP/DAI', desc: 'Pasa al censo de procedimientos pendientes de electrofisiología.',
      campos: ['establecimiento', 'expediente', 'nombre', 'edad', 'sexo', 'diagnostico', 'dispositivo', 'reportes', 'contacto1', 'contacto2', 'medico'],
      etiquetas: { dispositivo: 'Dispositivo que requiere', contacto1: 'Número de contacto del paciente', contacto2: 'Número de contacto de un familiar' } },
    revision: { tabla: 'citas', accion: 'cita.registrar', titulo: 'Agendar cita para revisión de MCP/DAI',
      corto: 'Agendar cita de revisión', desc: 'Elige el día en la agenda de la compañía, con sus cupos.',
      campos: ['expediente', 'nombre', 'edad', 'sexo', 'dispositivo', 'marca', 'contacto1', 'contacto2', 'fecha'], etiquetas: {} },
    generador: { tabla: 'generadores', accion: 'generador.registrar', titulo: 'Registrar paciente que requiere cambio de generador',
      corto: 'Requiere cambio de generador', desc: 'Pasa al censo de cambios de generador pendientes.',
      campos: ['expediente', 'nombre', 'edad', 'sexo', 'dispositivo', 'marca', 'contacto1', 'contacto2'], etiquetas: {} }
  };
  /** Campos que se pueden corregir desde la ficha (en las citas la marca no: decide los cupos). */
  const EDITABLES = {
    colocaciones: ['establecimiento', 'expediente', 'nombre', 'edad', 'sexo', 'diagnostico', 'dispositivo', 'contacto1', 'contacto2', 'medico'],
    generadores: ['expediente', 'nombre', 'edad', 'sexo', 'dispositivo', 'marca', 'contacto1', 'contacto2'],
    citas: ['expediente', 'nombre', 'edad', 'sexo', 'dispositivo', 'contacto1', 'contacto2']
  };

  function nuevoForm(tipo, valores) {
    return { tipo: tipo, valores: Object.assign({}, valores || {}), archivos: [], errores: {}, id_cliente: uuid(), fecha: { fecha: '', mes: '' }, resultado: null, error: '' };
  }
  function formDe(tipo) { return S.form[tipo] || (S.form[tipo] = nuevoForm(tipo)); }

  function validarCampos(campos, v, fechaSel) {
    const e = {};
    const t = function (k) { return String(v[k] || '').trim(); };
    campos.forEach(function (k) {
      const x = t(k);
      if (k === 'establecimiento' && x.length < 3) e[k] = 'Escriba el establecimiento que refiere.';
      else if (k === 'expediente' && !x) e[k] = 'Escriba el número de expediente.';
      else if (k === 'expediente' && (x.length > 30 || !/^[A-Za-z0-9][A-Za-z0-9 .\/-]*$/.test(x))) e[k] = 'Use solo números, letras, guion o diagonal (máximo 30).';
      else if (k === 'nombre' && x.length < 3) e[k] = 'Escriba el nombre completo del paciente.';
      else if (k === 'edad' && (!/^\d{1,3}$/.test(x) || Number(x) > 120)) e[k] = 'Escriba la edad en años (0 a 120).';
      else if ((k === 'sexo' || k === 'dispositivo' || k === 'marca') && !x) e[k] = 'Elija una opción.';
      else if (k === 'diagnostico' && !x) e[k] = 'Escriba el diagnóstico.';
      else if (k === 'medico' && x.length < 3) e[k] = 'Escriba el nombre del médico que envía.';
      else if ((k === 'contacto1' || k === 'contacto2') && x && !telValido(x)) e[k] = 'Escriba 8 dígitos, o el código de país con + (por ejemplo +504…).';
      else if (k === 'fecha' && !fechaSel) e[k] = 'Elija la fecha de la cita en el calendario.';
      else if (k === 'fecha' && fechaSel < S.hoy) e[k] = 'La fecha ya pasó.';
    });
    if (campos.indexOf('contacto1') >= 0 && !t('contacto1') && !t('contacto2')) e.contacto1 = 'Escriba al menos un número de contacto.';
    return e;
  }

  /** Registros anteriores del mismo expediente (de cualquier módulo), del más reciente al más antiguo. */
  function delExpediente(exp, excluirId) {
    const n = expNormal(exp);
    if (!n) return [];
    return citasArr().concat(colocArr(), genArr()).filter(function (o) { return o.expN === n && o.id !== excluirId; })
      .sort(function (a, b) { return cmp(b.fecha_hora, a.fecha_hora); });
  }
  /** Aviso si el paciente ya está registrado en el mismo módulo (posible registro repetido). */
  function avisoRepetido(tipo, exp) {
    const regs = delExpediente(exp);
    if (tipo === 'colocacion') {
      const p = regs.filter(function (o) { return o.tipo === 'coloc' && o.estado === PENDIENTE; })[0];
      if (p) return 'Este expediente ya está en pendientes de colocación de ' + p.dispositivo + ' desde el ' + fechaCorta(p.fecha) + ' (' + p.nombre + ').';
    } else if (tipo === 'generador') {
      const p = regs.filter(function (o) { return o.tipo === 'gen' && o.estado === PENDIENTE; })[0];
      if (p) return 'Este expediente ya está en pendientes de cambio de generador desde el ' + fechaCorta(p.fecha) + ' (' + p.nombre + ').';
    } else if (tipo === 'revision') {
      const p = regs.filter(function (o) { return o.tipo === 'cita' && o.estado === PROGRAMADA && o.cita_fecha >= S.hoy; })
        .sort(function (a, b) { return cmp(a.cita_fecha, b.cita_fecha); })[0];
      if (p) return 'Este expediente ya tiene cita de revisión el ' + fechaLarga(p.cita_fecha) + ' con ' + p.marca + ' (' + p.nombre + ').';
    }
    return '';
  }

  function vistaRegistro(main, tipo) {
    agregar(main, [
      h('div', { class: 'cab' }, h('h2', null, 'Registro de pacientes'),
        !tipo ? h('span', { class: 'estado-form' }, 'Elija una opción para desplegar su formulario.') : null),
      h('div', { class: 'opciones-registro', role: 'tablist' }, Object.keys(FORMULARIOS).map(function (k, i) {
        const d = FORMULARIOS[k];
        return h('a', { class: 'op-registro' + (tipo === k ? ' activa' : ''), href: '#/registro/' + k, role: 'tab', 'aria-selected': String(tipo === k) },
          h('span', { class: 'num' }, String(i + 1)), h('span', null, h('b', null, d.corto), h('small', null, d.desc)));
      }))
    ]);
    if (!tipo) return;
    const F = formDe(tipo);
    main.appendChild(F.resultado ? tarjetaResultado(tipo, F) : formulario(tipo, F));
  }

  function tarjetaResultado(tipo, F) {
    const r = F.resultado;
    const o = registro(tipo === 'colocacion' ? 'coloc' : tipo === 'generador' ? 'gen' : 'cita', r.id) || {};
    const otro = function () { S.form[tipo] = nuevoForm(tipo); pintar(); window.scrollTo(0, 0); };
    const lineas = tipo === 'revision'
      ? [['Paciente', o.nombre + ' · exp. ' + o.expediente], ['Cita de revisión', o.cita_fecha ? fechaLarga(o.cita_fecha) : ''], ['Compañía', o.marca + ' · ' + o.dispositivo + (o.sobrecupo === 'SI' ? ' · en sobrecupo' : '')]]
      : [['Paciente', o.nombre + ' · exp. ' + o.expediente], ['Dispositivo', o.dispositivo + (o.marca ? ' · ' + o.marca : '')],
        ['Pasa a', tipo === 'colocacion' ? 'Procedimientos pendientes → colocación de MCP/DAI' : 'Procedimientos pendientes → cambio de generador']];
    return h('section', { class: 'tarjeta exito' },
      h('div', { class: 'exito-cab' }, h('span', { class: 'palomita', 'aria-hidden': 'true' }, '✓'),
        h('div', null, h('h3', null, tipo === 'revision' ? 'Cita agendada' : 'Paciente registrado'), h('div', { class: 'folio' }, 'Folio ' + r.id + (r.repetido ? ' (ya se había guardado)' : '')))),
      h('dl', { class: 'datos' }, lineas.map(function (x) { return h('div', null, h('dt', null, x[0]), h('dd', null, x[1] || '—')); })),
      h('div', { class: 'botones', style: 'margin-top:16px' },
        h('button', { class: 'btn primario', onclick: otro }, 'Registrar otro paciente'),
        tipo === 'revision' ? h('a', { class: 'btn', href: '#/agenda/' + (o.cita_fecha || S.hoy) }, 'Ver ese día en la agenda')
          : h('a', { class: 'btn', href: '#/pendientes' }, 'Ver procedimientos pendientes')));
  }

  function formulario(tipo, F) {
    const def = FORMULARIOS[tipo];
    const err = cajaError();
    if (F.error) err.appendChild(h('div', { class: 'aviso error' }, F.error));
    const btn = h('button', { class: 'btn primario', type: 'submit', id: 'f-enviar' }, tipo === 'revision' ? 'Agendar cita' : 'Registrar paciente');
    const rejilla = h('div', { class: 'rejilla' });
    def.campos.forEach(function (k) { rejilla.appendChild(campoForm(F, k, { etiqueta: def.etiquetas[k], prefijo: 'f-' + tipo + '-', tipoForm: tipo })); });
    return h('form', { class: 'tarjeta', novalidate: true, autocomplete: 'off', onsubmit: function (ev) { ev.preventDefault(); enviarFormulario(tipo, btn, err); } },
      h('div', { class: 'encabezado-form' }, h('h2', null, def.titulo),
        Object.keys(F.valores).some(function (k) { return F.valores[k]; }) || F.archivos.length
          ? h('button', { type: 'button', class: 'btn chico', onclick: async function () {
            if (await preguntar('Limpiar el formulario', 'Se borrarán los datos escritos en este formulario.', 'Sí, limpiar', 'Volver', 'peligro')) { S.form[tipo] = nuevoForm(tipo); pintar(); }
          } }, 'Limpiar') : null),
      h('p', { class: 'nota-oblig' }, 'Todos los datos son obligatorios, salvo los que dicen "opcional".'),
      rejilla, err,
      h('div', { class: 'botones', style: 'margin-top:18px' }, btn));
  }

  /** Construye un campo. F = {valores, archivos, errores, fecha}; op = {etiqueta, prefijo, tipoForm, excluirId} */
  function campoForm(F, k, op) {
    const c = CAMPOS[k];
    const id = op.prefijo + k;
    const msg = h('div', { class: 'msg', id: 'msg-' + id, 'aria-live': 'polite' });
    const caja = h('div', { class: 'campo' + (c.ancho ? ' ancho' : ''), id: 'campo-' + id });
    const limpiar = function () { if (F.errores[k]) { delete F.errores[k]; caja.classList.remove('mal'); msg.textContent = ''; } };
    const poner = function (v) { F.valores[k] = v; limpiar(); };
    const titulo = op.etiqueta || c.t;
    const opcional = k === 'reportes';
    const etiqueta = [titulo, opcional ? h('span', { class: 'opc' }, ' (opcional)') : null];
    if (c.tipo === 'texto' || c.tipo === 'expediente') {
      let pintarSugerencia = function () {};
      const input = h('input', { type: 'text', id: id, maxlength: c.tipo === 'expediente' ? 30 : c.max, value: F.valores[k] || '',
        autocapitalize: c.tipo === 'expediente' ? 'characters' : 'words', spellcheck: 'false', class: c.tipo === 'expediente' ? 'mayus' : null,
        oninput: function (ev) { poner(ev.target.value); if (c.tipo === 'expediente' && op.tipoForm) pintarSugerencia(); } });
      agregar(caja, [h('label', { for: id }, etiqueta), input]);
      if (c.tipo === 'expediente' && op.tipoForm) {
        // Si el expediente ya está registrado, ofrece usar sus datos y avisa si podría ser un registro repetido.
        const sug = h('div', { class: 'sugerencia', 'aria-live': 'polite' });
        pintarSugerencia = function () {
          sug.textContent = '';
          const v = String(F.valores.expediente || '').trim();
          if (v.length < 2) return;
          const previo = delExpediente(v, op.excluirId)[0];
          const aviso = avisoRepetido(op.tipoForm, v);
          if (aviso) sug.appendChild(h('div', { class: 'aviso alerta' }, aviso));
          if (!previo) return;
          sug.appendChild(h('div', { class: 'aviso info' }, h('span', null, 'Expediente registrado: ', h('b', null, previo.nombre), ' · ' + edadSexo(previo) + ' · ' + previo.dispositivo + (previo.marca ? ' ' + previo.marca : '') + '.'),
            h('button', { type: 'button', class: 'btn chico', onclick: function () { usarDatos(F, previo, op.tipoForm); } }, 'Usar estos datos')));
        };
        caja.appendChild(sug);
        pintarSugerencia();
      }
    } else if (c.tipo === 'edad') {
      const input = h('input', { type: 'text', id: id, inputmode: 'numeric', maxlength: 3, value: F.valores[k] || '', class: 'corto',
        oninput: function (ev) { ev.target.value = ev.target.value.replace(/\D/g, ''); poner(ev.target.value); } });
      agregar(caja, [h('label', { for: id }, etiqueta), h('div', { class: 'con-sufijo' }, input, h('span', null, 'años'))]);
    } else if (c.tipo === 'telefono') {
      const input = h('input', { type: 'tel', id: id, inputmode: 'tel', maxlength: 16, value: formatoTelefono(F.valores[k] || ''), placeholder: '0000-0000', class: 'corto-tel',
        oninput: function (ev) { const f = formatoTelefono(ev.target.value); if (f !== ev.target.value) ev.target.value = f; poner(f); } });
      agregar(caja, [h('label', { for: id }, etiqueta), input]);
      if (k === 'contacto1') caja.appendChild(h('div', { class: 'ayuda' }, 'Al menos uno de los dos números es obligatorio. Si no es de El Salvador, escríbalo con el código de país (+504…).'));
    } else if (c.tipo === 'area') {
      agregar(caja, [h('label', { for: id }, etiqueta), h('textarea', { id: id, maxlength: 2000, rows: 3, oninput: function (ev) { poner(ev.target.value); } }, F.valores[k] || '')]);
    } else if (c.tipo === 'opciones' || c.tipo === 'dispositivo' || c.tipo === 'marca') {
      const ops = c.tipo === 'dispositivo' ? DISPOSITIVOS.map(function (d) { return [d, h('span', null, h('b', { class: 'disp ' + d.toLowerCase() }, d), ' · ' + (d === 'MCP' ? 'marcapasos' : 'desfibrilador'))]; })
        : c.tipo === 'marca' ? MARCAS.map(function (m) { return [m, m]; }) : c.op;
      const grupo = h('div', { class: 'opciones ' + (ops.length === 4 ? 'cuatro' : 'dos'), role: 'radiogroup', 'aria-labelledby': 'etq-' + id, id: id },
        ops.map(function (o, i) {
          return h('label', { class: 'opcion' + (c.tipo === 'dispositivo' ? ' op-' + o[0].toLowerCase() : '') },
            h('input', { type: 'radio', name: id, value: o[0], id: i === 0 ? id + '-0' : null, checked: F.valores[k] === o[0],
              onchange: function () { poner(o[0]); if (k === 'marca' && F.alCambiarMarca) F.alCambiarMarca(); } }), o[1]);
        }));
      agregar(caja, [h('div', { class: 'etq', id: 'etq-' + id }, etiqueta), grupo]);
    } else if (c.tipo === 'establecimiento') {
      agregar(caja, [h('label', { for: id }, etiqueta), comboEstablecimiento(id, F, poner)]);
    } else if (c.tipo === 'reportes') {
      const zonas = h('div', { class: 'zonas' });
      const pintarZonas = function () {
        zonas.textContent = '';
        for (let i = 0; i < 2; i++) zonas.appendChild(zonaArchivo(F, i, id, function () { limpiar(); pintarZonas(); }));
      };
      pintarZonas();
      agregar(caja, [h('div', { class: 'etq' }, etiqueta), zonas]);
    } else if (c.tipo === 'fecha') {
      const cont = h('div', { id: id });
      const pintarFecha = function () {
        cont.textContent = '';
        cont.appendChild(selectorFecha(F.fecha, F.valores.marca, { minimo: S.hoy, base: S.hoy, alCambiar: limpiar }));
      };
      F.alCambiarMarca = pintarFecha;
      pintarFecha();
      agregar(caja, [h('div', { class: 'etq' }, etiqueta), cont]);
    }
    if (c.ayuda) caja.appendChild(h('div', { class: 'ayuda' }, c.ayuda));
    caja.appendChild(msg);
    if (F.errores[k]) { caja.classList.add('mal'); msg.textContent = F.errores[k]; }
    return caja;
  }

  function usarDatos(F, o, tipoForm) {
    const campos = FORMULARIOS[tipoForm].campos;
    ['nombre', 'sexo', 'dispositivo', 'contacto1', 'contacto2', 'marca'].forEach(function (k) {
      if (campos.indexOf(k) >= 0 && o[k]) F.valores[k] = k === 'contacto1' || k === 'contacto2' ? formatoTelefono(o[k]) : o[k];
    });
    if (campos.indexOf('contacto2') >= 0) F.valores.contacto2 = formatoTelefono(o.contacto2 || '');
    if (o.edad !== '') F.valores.edad = String(edadActual(o));
    F.valores.expediente = o.expediente;
    F.errores = {};
    tostada('Se copiaron los datos de ' + o.nombre + '. Revíselos antes de guardar.');
    pintar();
  }

  /** Lista de sugerencias para el establecimiento: la lista fija más los que ya se han escrito. Acepta cualquier texto. */
  function comboEstablecimiento(id, F, poner) {
    const idLista = id + '-lista';
    const input = h('input', { id: id, type: 'text', role: 'combobox', 'aria-expanded': 'false', 'aria-controls': idLista, 'aria-autocomplete': 'list',
      autocomplete: 'off', spellcheck: 'false', maxlength: 150, placeholder: 'Escriba para buscar…', value: F.valores.establecimiento || '' });
    const lista = h('ul', { id: idLista, role: 'listbox', class: 'combo-lista', hidden: true, 'aria-label': 'Establecimientos' });
    let visibles = [], activo = -1;
    const todos = function () {
      const vistos = {};
      const out = [];
      colocArr().map(function (f) { return f.establecimiento; }).concat(ESTABLECIMIENTOS).forEach(function (x) {
        const n = norm(x).trim();
        if (x && !vistos[n]) { vistos[n] = true; out.push(x); }
      });
      return out;
    };
    const abrir = function () {
      const q = norm(input.value).replace(/["“”.,]/g, ' ').trim();
      const palabras = q ? q.split(/\s+/).filter(function (p) { return p && p !== 'h' && p !== 'n'; }) : [];
      visibles = todos().filter(function (x) { const n = norm(x); return palabras.every(function (p) { return n.indexOf(p) >= 0; }); }).slice(0, 40);
      lista.textContent = '';
      activo = -1;
      if (!visibles.length) { cerrar(); return; }
      visibles.forEach(function (x, i) {
        lista.appendChild(h('li', { id: idLista + '-' + i, role: 'option', 'aria-selected': 'false',
          onpointerdown: function (ev) { ev.preventDefault(); elegir(x); } }, x));
      });
      lista.hidden = false;
      input.setAttribute('aria-expanded', 'true');
    };
    const cerrar = function () { lista.hidden = true; input.setAttribute('aria-expanded', 'false'); input.removeAttribute('aria-activedescendant'); };
    const marcarActivo = function () {
      Array.prototype.forEach.call(lista.children, function (li, i) { li.setAttribute('aria-selected', String(i === activo)); });
      if (activo >= 0 && lista.children[activo]) { input.setAttribute('aria-activedescendant', idLista + '-' + activo); lista.children[activo].scrollIntoView({ block: 'nearest' }); }
    };
    const elegir = function (x) { input.value = x; poner(x); cerrar(); };
    input.addEventListener('input', function () { poner(input.value); abrir(); });
    input.addEventListener('focus', function () { if (!input.value) abrir(); });
    input.addEventListener('keydown', function (ev) {
      if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') {
        ev.preventDefault();
        if (lista.hidden) { abrir(); return; }
        activo = ev.key === 'ArrowDown' ? Math.min(visibles.length - 1, activo + 1) : Math.max(0, activo - 1);
        marcarActivo();
      } else if (ev.key === 'Enter' && !lista.hidden && activo >= 0) { ev.preventDefault(); elegir(visibles[activo]); }
      else if (ev.key === 'Escape') cerrar();
    });
    input.addEventListener('blur', function () { cerrar(); });
    return h('div', { class: 'combo' }, input, lista);
  }

  /* ---------- archivos (reportes de estudio) ---------- */
  function tamano(bytes) { return bytes < 1048576 ? Math.max(1, Math.round(bytes / 1024)) + ' KB' : (bytes / 1048576).toFixed(1) + ' MB'; }
  function cargarImagen(url) {
    return new Promise(function (ok, mal) {
      const i = new Image();
      i.onload = function () { ok(i); };
      i.onerror = function () { mal(new Error('No se pudo abrir la imagen. Pruebe con otra foto o con un PDF.')); };
      i.src = url;
    });
  }
  /** PDF tal cual; las fotos se reducen (máx. 2200 px, JPG) para que suban rápido con mala conexión. */
  async function prepararArchivo(file) {
    const nombre = file.name || 'archivo';
    const ext = (nombre.split('.').pop() || '').toLowerCase();
    const esPdf = file.type === 'application/pdf' || ext === 'pdf';
    const esImg = /^image\/(jpeg|png)$/.test(file.type) || ['jpg', 'jpeg', 'png'].indexOf(ext) >= 0;
    if (!esPdf && !esImg) throw new Error('Formato no permitido. Use PDF, JPG o PNG.');
    if (esPdf) {
      if (file.size > MAX_ARCHIVO) throw new Error('El PDF pesa ' + tamano(file.size) + '. El máximo es 8 MB.');
      return { blob: file, nombre: nombre, vista: '' };
    }
    const url = URL.createObjectURL(file);
    let blob = file;
    try {
      const img = await cargarImagen(url);
      const escala = Math.min(1, 2200 / Math.max(img.naturalWidth, img.naturalHeight));
      if (escala < 1 || file.size > 700 * 1024) {
        const lienzo = document.createElement('canvas');
        lienzo.width = Math.round(img.naturalWidth * escala);
        lienzo.height = Math.round(img.naturalHeight * escala);
        const g = lienzo.getContext('2d');
        g.fillStyle = '#fff';
        g.fillRect(0, 0, lienzo.width, lienzo.height);
        g.drawImage(img, 0, 0, lienzo.width, lienzo.height);
        const reducido = await new Promise(function (ok) { lienzo.toBlob(ok, 'image/jpeg', 0.85); });
        if (reducido && reducido.size < file.size) blob = reducido;
      }
    } finally { URL.revokeObjectURL(url); }
    if (blob.size > MAX_ARCHIVO) throw new Error('La imagen pesa ' + tamano(blob.size) + '. El máximo es 8 MB.');
    return { blob: blob, nombre: nombre, vista: URL.createObjectURL(blob) };
  }
  function aBase64(blob) {
    return new Promise(function (ok, mal) {
      const r = new FileReader();
      r.onload = function () { ok(String(r.result).split(',')[1] || ''); };
      r.onerror = function () { mal(new Error('No se pudo leer el archivo.')); };
      r.readAsDataURL(blob);
    });
  }
  function zonaArchivo(F, i, idBase, alCambiar) {
    const id = idBase + '-' + i;
    const zona = h('div', { class: 'zona' });
    const arch = F.archivos[i];
    if (i > 0 && !F.archivos[0]) { zona.classList.add('oculta'); return zona; }
    const entrada = h('input', { type: 'file', id: id, accept: '.pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png', onchange: async function (ev) {
      const f = ev.target.files && ev.target.files[0];
      if (!f) return;
      zona.textContent = 'Preparando archivo…';
      try { F.archivos[i] = await prepararArchivo(f); } catch (e) { tostada(e.message, { error: true }); }
      alCambiar();
    } });
    if (arch) {
      agregar(zona, [arch.vista ? h('img', { class: 'mini', src: arch.vista, alt: 'Vista previa' }) : h('div', { class: 'mini' }, 'PDF'),
        h('div', { class: 'info' }, h('b', null, arch.nombre), h('span', null, 'Reporte ' + (i + 1) + ' · ' + tamano(arch.blob.size))),
        h('div', { class: 'botones-archivo' }, h('label', { class: 'btn chico', for: id }, 'Cambiar'),
          h('button', { type: 'button', class: 'btn chico', onclick: function () { F.archivos.splice(i, 1); alCambiar(); } }, 'Quitar')), entrada]);
    } else {
      agregar(zona, [h('div', { class: 'info' }, h('b', null, i === 0 ? 'Ningún reporte cargado' : 'Segundo reporte (opcional)'), h('span', null, 'PDF o foto · máximo 8 MB')),
        h('label', { class: 'btn chico', for: id }, i === 0 ? 'Cargar reporte' : 'Cargar otro'), entrada]);
    }
    return zona;
  }

  async function enviarFormulario(tipo, btn, err, sobrecupo) {
    const F = S.form[tipo];
    const def = FORMULARIOS[tipo];
    err.textContent = '';
    F.error = '';
    const errores = validarCampos(def.campos, F.valores, F.fecha.fecha);
    if (Object.keys(errores).length) {
      F.errores = errores;
      pintar();
      const primero = def.campos.filter(function (k) { return errores[k]; })[0];
      const caja = document.getElementById('campo-f-' + tipo + '-' + primero);
      if (caja) { caja.scrollIntoView({ block: 'center' }); const ctl = caja.querySelector('input, textarea'); if (ctl) ctl.focus({ preventScroll: true }); }
      tostada('Revise los datos marcados en rojo.', { error: true });
      return;
    }
    if (!sobrecupo) {
      const aviso = avisoRepetido(tipo, F.valores.expediente);
      if (aviso && !(await preguntar('¿Registro repetido?', [aviso, '¿Desea registrarlo de todos modos?'], 'Sí, registrar', 'Revisar', 'alerta'))) return;
    }
    const datos = {};
    def.campos.forEach(function (k) { if (k !== 'reportes' && k !== 'fecha') datos[k] = String(F.valores[k] || '').trim(); });
    const pedido = { datos: datos, id_cliente: F.id_cliente };
    if (tipo === 'revision') {
      pedido.fecha = F.fecha.fecha;
      if (!sobrecupo) {
        const k = capacidad(pedido.fecha, datos.marca), n = usados(pedido.fecha, datos.marca);
        if (n >= k.cupos) { if (!(await confirmarSobrecupo(datos.marca, pedido.fecha, n, k))) return; sobrecupo = true; }
      }
      pedido.sobrecupo = !!sobrecupo;
    }
    try {
      const r = await conBoton(btn, async function () {
        if (tipo === 'colocacion') {
          pedido.reportes = [];
          for (let i = 0; i < F.archivos.length; i++) pedido.reportes.push({ b64: await aBase64(F.archivos[i].blob) });
        }
        return api(def.accion, pedido);
      });
      aplicarRespuesta(r);
      F.archivos.forEach(function (a) { if (a.vista) URL.revokeObjectURL(a.vista); });
      F.resultado = { id: r.id, repetido: !!r.repetido };
      pintar();
      window.scrollTo(0, 0);
    } catch (e) {
      if (e.code === 'SIN_CUPO' && e.datos) {
        // Otra persona ocupó el último cupo mientras tanto.
        if (await confirmarSobrecupo(e.datos.marca, e.datos.fecha, e.datos.usados, { cupos: e.datos.cupos, motivo: e.datos.motivo })) enviarFormulario(tipo, btn, err, true);
        return;
      }
      if (e.datos && e.datos.campo && def.campos.indexOf(e.datos.campo) >= 0) { F.errores[e.datos.campo] = e.message; pintar(); tostada(e.message, { error: true }); return; }
      F.error = e.message;
      mostrarError(err, e);
    }
  }

  /* ============================== agenda de revisiones ============================== */
  function calendarioAgenda(u, fechaSel) {
    const p = u.mes.split('-').map(Number);
    const diasMes = new Date(Date.UTC(p[0], p[1], 0)).getUTCDate();
    const desfase = diaSemana(u.mes + '-01') - 1;
    const rejilla = h('div', { class: 'cal-rejilla', role: 'grid', 'aria-label': 'Calendario de revisiones' },
      LETRAS_DIA.map(function (l, i) { return h('div', { class: 'cal-dsem', title: NOMBRES_DIA[i] }, l); }));
    for (let i = 0; i < desfase; i++) rejilla.appendChild(h('div', { class: 'cal-dia vacio-mes' }));
    for (let d = 1; d <= diasMes; d++) {
      const fecha = u.mes + '-' + String(d).padStart(2, '0');
      const r = resumenDia(fecha, u.marca);
      const clases = ['cal-dia', r.clase, fecha < S.hoy ? 'pasado' : '', fecha === S.hoy ? 'hoy' : '', fechaSel === fecha ? 'elegido' : '', !u.marca ? 'con-det' : ''].join(' ');
      const det = !u.marca ? h('div', { class: 'det' }, r.det.filter(function (x) { return x.cupos || x.usados; }).map(function (x) {
        return h('span', { class: x.usados >= x.cupos ? 'full' : '' }, CORTO[x.marca] + ' ' + x.usados + '/' + x.cupos);
      })) : null;
      const motivo = r.det.filter(function (x) { return x.cerrado && x.motivo; })[0];
      const etiqueta = fechaSinAnio(fecha) + ': ' + (r.cupos || r.usados ? r.usados + ' de ' + r.cupos + ' cupos ocupados' : 'sin cupos') +
        (u.marca ? ' de ' + u.marca : '') + (motivo ? ' (' + motivo.motivo + ')' : '');
      rejilla.appendChild(h('button', { type: 'button', class: clases, 'aria-label': etiqueta, title: etiqueta, 'aria-pressed': String(fechaSel === fecha), 'data-fecha': fecha,
        onclick: function () { location.hash = '#/agenda/' + fecha; } },
      h('span', { class: 'n' }, d), det, h('span', { class: 'c' }, r.cupos || r.usados ? [String(r.usados), h('small', null, '/' + r.cupos)] : '')));
    }
    const cambiarMes = async function (delta) {
      // Se parte del mes actual (no del que se pintó), por si tocan varias veces antes de que termine de cargar.
      const q = u.mes.split('-').map(Number);
      const n = new Date(Date.UTC(q[0], q[1] - 1 + delta, 1)).toISOString().slice(0, 7);
      u.mes = n;
      const inicio = sumarDias(n + '-01', -7);
      if (S.desde && inicio < S.desde) {
        try { await cargarAntiguos(inicio); } catch (e) { tostada(e.message, { error: true }); }
      }
      pintar();
    };
    const filtros = h('div', { class: 'cal-filtros', role: 'group', 'aria-label': 'Compañía' },
      [['', 'Todas']].concat(MARCAS.map(function (m) { return [m, CORTO[m]]; })).map(function (x) {
        return h('button', { type: 'button', class: 'cal-filtro', 'aria-pressed': String(u.marca === x[0]), title: x[0] || 'Todas las compañías',
          onclick: function () { u.marca = x[0]; pintar(); } }, x[1]);
      }));
    return h('section', { class: 'panel no-imprimir' },
      h('div', { class: 'cal-cab' },
        h('div', { class: 'cal-nav' },
          h('button', { class: 'btn', 'aria-label': 'Mes anterior', onclick: function () { cambiarMes(-1); } }, '‹'),
          h('h3', null, MESES[p[1] - 1] + ' ' + p[0]),
          h('button', { class: 'btn', 'aria-label': 'Mes siguiente', onclick: function () { cambiarMes(1); } }, '›')),
        u.mes !== S.hoy.slice(0, 7) ? h('button', { class: 'btn chico', onclick: function () { u.mes = S.hoy.slice(0, 7); location.hash = '#/agenda/' + S.hoy; pintar(); } }, 'Ir a hoy') : null,
        filtros),
      rejilla,
      h('div', { class: 'cal-leyenda' }, h('span', null, h('i', { class: 'libre' }), 'Hay cupos'), h('span', null, h('i', { class: 'lleno' }), 'Cupos completos'),
        h('span', null, h('i', { class: 'sin' }), 'Sin cupos'), h('span', null, 'Cifra: citas / cupos' + (u.marca ? ' de ' + u.marca : ' (todas las compañías)') + '. Toque un día para ver su censo.')));
  }

  function buscadorAgenda(u) {
    const input = h('input', { type: 'search', id: 'buscar-agenda', placeholder: 'Nombre o expediente del paciente', value: u.q, autocomplete: 'off',
      oninput: function (ev) { u.q = ev.target.value; u.servidor = ''; u.limite = 20; clearTimeout(input._t); input._t = setTimeout(pintar, 200); } });
    const caja = h('section', { class: 'buscador no-imprimir' },
      h('div', { class: 'campo', style: 'margin:0' }, h('label', { for: 'buscar-agenda' }, 'Buscar paciente en la agenda'), input));
    const q = norm(u.q.trim());
    if (q.length < 2) return caja;
    const palabras = q.split(/\s+/);
    const exp = expNormal(u.q);
    const halladas = citasArr().filter(function (c) { return c.expN === exp || palabras.every(function (x) { return c.busca.indexOf(x) >= 0; }); });
    const futuras = halladas.filter(function (c) { return c.cita_fecha >= S.hoy; }).sort(function (a, b) { return cmp(a.cita_fecha, b.cita_fecha) || a.nombre.localeCompare(b.nombre, 'es'); });
    const pasadas = halladas.filter(function (c) { return c.cita_fecha < S.hoy; }).sort(function (a, b) { return cmp(b.cita_fecha, a.cita_fecha); });
    const lista = futuras.concat(pasadas);
    const visibles = lista.slice(0, u.limite || 20);
    const buscarTodo = async function (btn) {
      try {
        const r = await conBoton(btn, function () { return api('citas.buscar', { q: u.q }); });
        integrarFilas('citas', r.citas.filas);
        u.servidor = u.q;
        pintar();
        tostada(r.total ? plural(r.total, 'cita encontrada', 'citas encontradas') + ' en todo el historial.' : 'No se encontraron citas con ese nombre o expediente.');
      } catch (e) { tostada(e.message, { error: true }); }
    };
    caja.appendChild(h('div', { class: 'resultados' },
      h('div', { class: 'res-cab' }, h('b', null, lista.length ? plural(lista.length, 'cita encontrada', 'citas encontradas') : 'Sin resultados en las citas cargadas'),
        h('span', { class: 'tenue' }, u.servidor === u.q ? ' · incluye todo el historial' : ' · desde ' + fechaCorta(S.desde) + ' y todas las futuras'),
        u.servidor !== u.q ? botonChico('Buscar en todo el historial', '', buscarTodo) : null,
        botonChico('Limpiar', '', function () { u.q = ''; u.servidor = ''; pintar(); })),
      visibles.length ? h('ul', { class: 'lista-citas' }, visibles.map(function (c) {
        return h('li', { tabindex: '0', class: c.estado === CANCELADA ? 'cancelada' : '', onclick: function () { irACita(c); }, onkeydown: function (ev) { if (ev.key === 'Enter') irACita(c); } },
          h('span', { class: 'hr' }, c.cita_fecha === S.hoy ? 'Hoy' : fechaChip(c.cita_fecha)),
          h('span', null, h('b', null, c.nombre), h('span', { class: 'tenue' }, 'Exp. ' + c.expediente + ' · ' + c.marca + ' · ' + c.dispositivo)),
          chipEstado(c));
      })) : null,
      lista.length > visibles.length ? h('button', { class: 'btn chico', style: 'margin-top:8px', onclick: function () { u.limite = (u.limite || 20) + 30; pintar(); } }, 'Mostrar más') : null));
    return caja;
  }
  function irACita(c) {
    const u = uiAgenda();
    u.resaltar = c.id;
    u.marca = '';
    u.mes = c.cita_fecha.slice(0, 7);
    if (ruta()[1] === c.cita_fecha) pintar(); else location.hash = '#/agenda/' + c.cita_fecha;
  }
  function uiAgenda() {
    if (!S.ui.agenda) S.ui.agenda = { mes: S.hoy.slice(0, 7), marca: '', q: '', servidor: '', limite: 20, resaltar: '' };
    return S.ui.agenda;
  }

  function vistaAgenda(main, fecha) {
    const u = uiAgenda();
    if (u.fecha !== fecha) { u.fecha = fecha; u.mes = fecha.slice(0, 7); }
    if (S.desde && fecha < S.desde) {
      main.appendChild(h('div', { class: 'vacio' }, 'Cargando citas de ese día…'));
      cargarAntiguos(sumarDias(fecha.slice(0, 7) + '-01', -7)).then(pintar).catch(function (e) { tostada(e.message, { error: true }); });
      return;
    }
    const ir = function (d) { location.hash = '#/agenda/' + d; };
    const delDia = citasDe(fecha);
    const activas = delDia.filter(ocupa);
    const porMarcar = activas.filter(function (c) { return c.estado === PROGRAMADA; }).length;
    const esHoy = fecha === S.hoy;
    const marcas = (u.marca ? [u.marca] : MARCAS).filter(function (m) { return capacidad(fecha, m).cupos > 0 || delDia.some(function (c) { return c.marca === m; }); });
    agregar(main, [
      calendarioAgenda(u, fecha),
      buscadorAgenda(u),
      h('div', { class: 'cab cab-censo' },
        h('h2', null, (esHoy ? 'Censo de hoy' : 'Censo del ' + fechaSinAnio(fecha)), h('small', null,
          fechaLarga(fecha) + ' · ' + plural(activas.length, 'cita', 'citas') + (fecha <= S.hoy ? ' · ' + porMarcar + ' por marcar' : ''))),
        h('div', { class: 'nav-dia no-imprimir' },
          h('button', { class: 'btn', 'aria-label': 'Día anterior', onclick: function () { ir(sumarDias(fecha, -1)); } }, '‹'),
          !esHoy ? h('button', { class: 'btn', onclick: function () { ir(S.hoy); } }, 'Hoy') : null,
          h('input', { type: 'date', 'aria-label': 'Ir a la fecha', value: fecha, onchange: function (ev) { if (ev.target.value) ir(ev.target.value); } }),
          h('button', { class: 'btn', 'aria-label': 'Día siguiente', onclick: function () { ir(sumarDias(fecha, 1)); } }, '›'),
          h('button', { class: 'btn', onclick: function () { window.print(); } }, 'Imprimir'))),
      fecha < S.hoy && porMarcar ? h('div', { class: 'aviso alerta' }, plural(porMarcar, 'paciente sigue', 'pacientes siguen') + ' sin marcar asistencia este día.') : null,
      u.marca ? h('p', { class: 'solo-imprimir' }, 'Solo ' + u.marca) : null,
      marcas.length ? marcas.map(function (m) { return seccionMarca(fecha, m, delDia.filter(function (c) { return c.marca === m; })); })
        : h('div', { class: 'tabla-caja' }, h('div', { class: 'vacio' }, 'No hay cupos ni citas ' + (u.marca ? 'de ' + u.marca + ' ' : '') + 'este día.')),
      h('p', { class: 'no-imprimir', style: 'color:#51606f;font-size:13.5px' }, 'Toque un paciente para ver su ficha, corregir sus datos, reprogramar o cancelar la cita.')
    ]);
    if (u.resaltar) {
      // La vista todavía no está en la página: se busca la fila cuando termine de pintarse.
      const idFila = 'cita-' + u.resaltar;
      u.resaltar = '';
      setTimeout(function () { const fila = document.getElementById(idFila); if (fila) { fila.scrollIntoView({ block: 'center' }); fila.classList.add('destello'); } }, 30);
    }
  }

  const COLS_CITA = [
    { t: 'Asistencia', clase: 'c-marcar', celda: celdaAsistencia },
    { t: 'Paciente', clase: 'c-pac pac', celda: function (c) {
      return [paciente(c), h('span', { class: 'chips' },
        c.sobrecupo === 'SI' ? h('span', { class: 'chip alerta' }, 'Sobrecupo') : null,
        c.origen_motivo === 'INASISTENCIA' ? h('span', { class: 'chip gris', title: 'No asistió a su cita anterior' }, 'Reprogramada por inasistencia') : null,
        c.citas_previas ? h('span', { class: 'chip gris', title: c.citas_previas }, 'Reprogramada') : null)];
    } },
    { t: 'Disp.', clase: 'c-disp', e: 'Dispositivo', celda: function (c) { return chipDisp(c.dispositivo); } },
    { t: 'Edad · sexo', clase: 'nowrap', e: 'Edad', celda: edadSexo },
    { t: 'Contactos', clase: 'c-tel', e: 'Contactos', celda: function (c) { return contactos(c); } },
    { t: 'Próxima revisión', clase: 'c-accion', celda: celdaProxima },
    { t: 'Cambio de MCP/DAI', clase: 'c-accion', celda: celdaCambio }
  ];

  function seccionMarca(fecha, marca, citas) {
    const k = capacidad(fecha, marca);
    const activas = citas.filter(ocupa);
    const filas = citas.slice().sort(function (a, b) { return (a.estado === CANCELADA) - (b.estado === CANCELADA) || a.nombre.localeCompare(b.nombre, 'es', { sensitivity: 'base' }); });
    return h('section', { class: 'seccion-marca' },
      h('div', { class: 'cab-marca' }, h('h3', null, marca),
        h('span', { class: 'chip ' + (activas.length > k.cupos ? 'urg' : activas.length === k.cupos && k.cupos ? 'alerta' : 'dem') },
          activas.length + ' de ' + k.cupos + ' cupos' + (k.cerrado ? ' · ' + (k.motivo || 'sin cupos') : '')),
        h('span', { class: 'tenue' }, plural(activas.filter(function (c) { return c.estado === ASISTIO; }).length, 'asistió', 'asistieron') + ' · ' +
          activas.filter(function (c) { return c.estado === NO_ASISTIO; }).length + ' no asistieron')),
      tabla(filas, COLS_CITA, {
        vacio: 'No hay pacientes de ' + marca + ' este día.',
        idFila: function (c) { return 'cita-' + c.id; },
        clase: function (c) { return (c.estado === CANCELADA ? 'cerrada' : '') + (S.panel && S.panel.id === c.id && !S.panel.enFicha ? ' abierta' : ''); },
        alTocar: function (c) { abrirFicha('cita', c.id); },
        despues: function (c) { return S.panel && S.panel.id === c.id && !S.panel.enFicha ? panelFecha(c) : null; }
      }));
  }

  function celdaAsistencia(c) {
    if (c.estado === CANCELADA) return chipEstado(c);
    if (c.cita_fecha > S.hoy) return h('span', { class: 'chip azul', title: 'La asistencia se marca el día de la cita' }, 'Programada');
    const sel = selector([[PROGRAMADA, 'Sin marcar'], [ASISTIO, 'Asistió'], [NO_ASISTIO, 'No asistió']], c.estado,
      { class: 'marcar ' + (c.estado === ASISTIO ? 'hecho' : c.estado === NO_ASISTIO ? 'no' : 'pend'), 'aria-label': 'Asistencia de ' + c.nombre,
        onclick: function (ev) { ev.stopPropagation(); },
        onchange: function (ev) { marcarCita(c, ev.target.value, c.estado, ev.target); } });
    return sel;
  }

  async function marcarCita(c, estado, anterior, control, esDeshacer) {
    if (control) control.disabled = true;
    try {
      const r = await api('cita.marcar', { id: c.id, estado: estado });
      c = aplicarRespuesta(r).citas[0];
      tostada(c.nombre + ' — ' + TEXTO_ESTADO[estado], esDeshacer ? null : { accion: { texto: 'Deshacer', fn: function () { marcarCita(c, anterior, estado, null, true); } } });
      if (estado === NO_ASISTIO && !esDeshacer && !c.proxima) {
        pintar();
        if (await preguntar('No asistió', ['Se marcó que ' + c.nombre + ' no asistió a su revisión del ' + fechaLarga(c.cita_fecha) + '.', '¿Desea reprogramarle la cita ahora?'], 'Reprogramar cita', 'Ahora no')) {
          if (S.detalle && S.detalle.tipo === 'cita' && S.detalle.id === c.id) {
            S.panel = { id: c.id, modo: 'inasistencia', st: { fecha: '', mes: '' }, enFicha: true };
            refrescarFicha();
            pintar();
          } else abrirPanel(c, 'inasistencia');
          return;
        }
      }
    } catch (e) {
      tostada(e.message, { error: true });
    }
    refrescarFicha();
    pintar();
  }

  function celdaProxima(c) {
    if (c.proxima) {
      const p = S.citas.get(c.proxima);
      if (p && p.estado !== CANCELADA) {
        return h('button', { type: 'button', class: 'btn chico ok-suave', title: 'Ir al día de la próxima cita',
          onclick: function (ev) { ev.stopPropagation(); irACita(p); } }, (c.estado === NO_ASISTIO ? 'Nueva cita: ' : 'Próxima: ') + fechaCorta(p.cita_fecha), ' ›');
      }
    }
    if (c.estado === CANCELADA) return null;
    if (c.estado === NO_ASISTIO) return botonChico('Reprogramar', 'suave', function () { abrirPanel(c, 'inasistencia'); }, { 'aria-expanded': String(panelDe(c, 'inasistencia')) });
    if (c.cita_fecha > S.hoy) return botonChico('Cambiar fecha', '', function () { abrirPanel(c, 'reprogramar'); }, { 'aria-expanded': String(panelDe(c, 'reprogramar')) });
    return botonChico('Agendar próxima', 'suave', function () { abrirPanel(c, 'proxima'); }, { 'aria-expanded': String(panelDe(c, 'proxima')) });
  }
  function celdaCambio(c) {
    if (c.generador) {
      const g = S.gen.get(c.generador);
      return h('button', { type: 'button', class: 'btn chico ok-suave', title: 'Ver en procedimientos pendientes',
        onclick: function (ev) { ev.stopPropagation(); abrirFicha('gen', c.generador); } }, 'Cambio solicitado ✓', g && g.estado !== PENDIENTE ? h('small', null, ' · ' + TEXTO_ESTADO[g.estado]) : null);
    }
    if (c.estado === CANCELADA || c.estado === NO_ASISTIO) return null;
    return botonChico('Requiere cambio', 'cambio', function (btn) { requiereCambio(c, btn); });
  }
  function panelDe(c, modo) { return !!(S.panel && S.panel.id === c.id && S.panel.modo === modo); }
  function abrirPanel(c, modo) {
    if (panelDe(c, modo)) S.panel = null;
    else S.panel = { id: c.id, modo: modo, st: { fecha: '', mes: '' } };
    pintar();
    const fila = document.getElementById('cita-' + c.id);
    if (fila && S.panel) setTimeout(function () { fila.scrollIntoView({ block: 'start', behavior: 'smooth' }); }, 30);
  }

  /** Panel plegable bajo la fila: próxima revisión, nueva cita tras inasistencia o cambio de fecha. */
  function panelFecha(c, alTerminar) {
    const st = S.panel.st;
    const modo = S.panel.modo;
    const err = cajaError();
    const caja = h('div', { class: 'panel-cita', onclick: function (ev) { ev.stopPropagation(); } });
    const titulos = { proxima: 'Próxima revisión', inasistencia: 'Nueva cita (no asistió el ' + fechaCorta(c.cita_fecha) + ')', reprogramar: 'Cambiar la fecha de la cita' };
    const minimo = modo === 'reprogramar' ? S.hoy : [S.hoy, sumarDias(c.cita_fecha, 1)].sort().pop();
    const cerrar = function () { S.panel = null; if (alTerminar) alTerminar(); else pintar(); };
    const btn = h('button', { class: 'btn primario', onclick: function (ev) { guardarFecha(c, modo, st, ev.currentTarget, err, false, cerrar); } },
      modo === 'reprogramar' ? 'Guardar nueva fecha' : 'Agendar cita');
    agregar(caja, [
      h('h4', null, titulos[modo] + ' · ' + c.marca, chipDisp(c.dispositivo)),
      h('div', { class: 'linea' }, h('b', null, c.nombre), ' · exp. ' + c.expediente + ' · ',
        modo === 'proxima' ? (c.estado === PROGRAMADA ? 'Al guardar, la cita de este día queda marcada como "Asistió".' : 'Revisión del ' + fechaCorta(c.cita_fecha) + '.')
          : modo === 'reprogramar' ? 'Cita actual: ' + fechaLarga(c.cita_fecha) + '. Al guardar, ese cupo queda libre.' : 'La inasistencia queda registrada en su día.'),
      selectorFecha(st, c.marca, { minimo: minimo, base: modo === 'proxima' ? c.cita_fecha : S.hoy, excluir: modo === 'reprogramar' ? c : null, intervalos: modo === 'proxima' }),
      err,
      h('div', { class: 'botones' }, btn, h('button', { class: 'btn', onclick: cerrar }, 'Cancelar'))
    ]);
    return caja;
  }

  async function guardarFecha(c, modo, st, btn, err, sobrecupo, alTerminar) {
    err.textContent = '';
    if (!st.fecha) { mostrarError(err, new Error('Elija la fecha en el calendario.')); return; }
    if (!sobrecupo) {
      const k = capacidad(st.fecha, c.marca), n = usados(st.fecha, c.marca, modo === 'reprogramar' ? c : null);
      if (n >= k.cupos) { if (!(await confirmarSobrecupo(c.marca, st.fecha, n, k))) return; sobrecupo = true; }
    }
    try {
      const r = await conBoton(btn, function () {
        return modo === 'reprogramar' ? api('cita.reprogramar', { id: c.id, fecha: st.fecha, sobrecupo: !!sobrecupo })
          : api('cita.siguiente', { id: c.id, fecha: st.fecha, sobrecupo: !!sobrecupo, motivo: modo === 'proxima' ? 'PROXIMA' : 'INASISTENCIA' });
      });
      const out = aplicarRespuesta(r);
      const nueva = out.citas[out.citas.length - 1];
      tostada((modo === 'reprogramar' ? 'Cita movida al ' : modo === 'proxima' ? 'Próxima revisión: ' : 'Nueva cita: ') + fechaLarga(nueva.cita_fecha) + ' · ' + c.marca + (nueva.sobrecupo === 'SI' ? ' (sobrecupo)' : ''),
        modo === 'reprogramar' ? null : { accion: { texto: 'Ver ese día', fn: function () { irACita(nueva); } } });
      refrescarFicha();
      alTerminar();
    } catch (e) {
      if (e.code === 'SIN_CUPO' && e.datos) {
        if (await confirmarSobrecupo(c.marca, e.datos.fecha, e.datos.usados, { cupos: e.datos.cupos, motivo: e.datos.motivo })) guardarFecha(c, modo, st, btn, err, true, alTerminar);
        return;
      }
      if (e.code === 'YA_TIENE' && e.datos) {
        tostada(e.message, { error: true, accion: { texto: 'Ver esa cita', fn: function () { const p = S.citas.get(e.datos.id); if (p) irACita(p); } } });
        return;
      }
      mostrarError(err, e);
    }
  }

  /** "Requiere cambio de MCP/DAI": pregunta si se actualizan los números de contacto y pasa el paciente a pendientes. */
  function requiereCambio(c) {
    modalChico('Requiere cambio de MCP/DAI', function (cerrar) {
      const cuerpo = h('div');
      const err = cajaError();
      const enviar = async function (btn, actualizar, c1, c2) {
        err.textContent = '';
        try {
          const r = await conBoton(btn, function () { return api('cita.cambio_generador', { id: c.id, actualizar: actualizar, contacto1: c1, contacto2: c2 }); });
          const out = aplicarRespuesta(r);
          cerrar();
          const g = out.generadores[0];
          tostada(r.existente ? c.nombre + ' ya estaba en pendientes de cambio de generador (desde el ' + fechaCorta(g.fecha) + ').' + (actualizar ? ' Números actualizados.' : '')
            : c.nombre + ' pasó a procedimientos pendientes (cambio de generador).' + (actualizar ? ' Números actualizados.' : ''),
          { accion: { texto: 'Ver pendientes', fn: function () { location.hash = '#/pendientes'; } } });
          refrescarFicha();
          pintar();
        } catch (e) { mostrarError(err, e); }
      };
      const pregunta = function () {
        cuerpo.textContent = '';
        agregar(cuerpo, [
          h('p', { style: 'margin-top:0' }, h('b', null, c.nombre), ' (exp. ' + c.expediente + ', ' + c.dispositivo + ' ' + c.marca + ') pasará al censo de procedimientos pendientes: cambio de generador.'),
          h('p', null, 'Números actuales: ', contactos(c, true)),
          h('p', { style: 'font-weight:650' }, '¿Desea actualizar los números de contacto del paciente?'),
          err,
          h('div', { style: 'display:grid;gap:10px' },
            h('button', { class: 'btn primario', 'data-foco': true, onclick: editar }, 'Sí, actualizar los números'),
            h('button', { class: 'btn', onclick: function (ev) { enviar(ev.currentTarget, false); } }, 'No, mantener los actuales'),
            h('button', { class: 'btn sin-borde', onclick: cerrar }, 'Cancelar'))]);
      };
      const editar = function () {
        cuerpo.textContent = '';
        const F = { valores: { contacto1: formatoTelefono(c.contacto1), contacto2: formatoTelefono(c.contacto2) }, errores: {} };
        let campos = h('div', { class: 'rejilla una' },
          campoForm(F, 'contacto1', { prefijo: 'rc-' }), campoForm(F, 'contacto2', { prefijo: 'rc-' }));
        agregar(cuerpo, [h('p', { style: 'margin-top:0' }, 'Números de contacto de ', h('b', null, c.nombre), '. También se actualizan en sus otras citas programadas.'),
          campos, err,
          h('div', { style: 'display:grid;gap:10px;margin-top:14px' },
            h('button', { class: 'btn primario', onclick: function (ev) {
              const e = validarCampos(['contacto1', 'contacto2'], F.valores);
              if (Object.keys(e).length) { F.errores = e; const nuevo = h('div', { class: 'rejilla una' }, campoForm(F, 'contacto1', { prefijo: 'rc-' }), campoForm(F, 'contacto2', { prefijo: 'rc-' })); campos.replaceWith(nuevo); campos = nuevo; return; }
              enviar(ev.currentTarget, true, F.valores.contacto1, F.valores.contacto2);
            } }, 'Guardar números y pasar a pendientes'),
            h('button', { class: 'btn', onclick: pregunta }, 'Volver'))]);
        const primero = cuerpo.querySelector('input');
        if (primero) primero.focus();
      };
      pregunta();
      return cuerpo;
    });
  }

  /* ============================== procedimientos pendientes ============================== */
  function vistaPendientes(main) {
    const u = S.ui.pendientes || (S.ui.pendientes = { q: '', mostrar: PENDIENTE, disp: '' });
    const q = norm(u.q.trim());
    const palabras = q ? q.split(/\s+/) : [];
    const filtrar = function (lista) {
      return lista.filter(function (f) {
        return (u.mostrar === 'TODOS' || f.estado === u.mostrar) && (!u.disp || f.dispositivo === u.disp) &&
          palabras.every(function (p) { return f.busca.indexOf(p) >= 0 || norm(f.establecimiento || '').indexOf(p) >= 0; });
      }).sort(function (a, b) { return u.mostrar === PENDIENTE ? cmp(a.fecha_hora, b.fecha_hora) : cmp(b.fecha_cierre || b.fecha_hora, a.fecha_cierre || a.fecha_hora); });
    };
    const coloc = filtrar(colocArr()), gen = filtrar(genArr());
    const pc = colocArr().filter(function (f) { return f.estado === PENDIENTE; });
    const pg = genArr().filter(function (f) { return f.estado === PENDIENTE; });
    const cuenta = function (l) { const m = l.filter(function (f) { return f.dispositivo === 'MCP'; }).length; return m + ' MCP · ' + (l.length - m) + ' DAI'; };
    const buscar = h('input', { type: 'search', id: 'buscar-pend', placeholder: 'Nombre, expediente o establecimiento', value: u.q,
      oninput: function (ev) { u.q = ev.target.value; clearTimeout(buscar._t); buscar._t = setTimeout(pintar, 180); } });
    const filtro = function (id, etiqueta, opciones, valor, fn) {
      return h('div', { class: 'campo chico' }, h('label', { for: id }, etiqueta), selector(opciones, valor, { id: id, onchange: function (ev) { fn(ev.target.value); pintar(); } }));
    };
    const titulo = { PENDIENTE: 'pendientes', REALIZADO: 'realizados', 'NO DESEA': '"paciente no desea"', ANULADO: 'anulados', TODOS: 'en total' }[u.mostrar];
    agregar(main, [
      h('div', { class: 'cab' }, h('h2', null, 'Procedimientos pendientes de electrofisiología'),
        h('button', { class: 'btn no-imprimir', onclick: function () { window.print(); } }, 'Imprimir')),
      h('div', { class: 'filtros no-imprimir' },
        h('div', { class: 'campo buscar' }, h('label', { for: 'buscar-pend' }, 'Buscar'), buscar),
        filtro('pe-mostrar', 'Mostrar', [[PENDIENTE, 'Pendientes'], [REALIZADO, 'Procedimiento realizado'], [NO_DESEA, 'Paciente no desea'], [ANULADO, 'Anulados'], ['TODOS', 'Todos']], u.mostrar, function (v) { u.mostrar = v; }),
        filtro('pe-disp', 'Dispositivo', [['', 'MCP y DAI'], ['MCP', 'Solo MCP'], ['DAI', 'Solo DAI']], u.disp, function (v) { u.disp = v; })),
      h('section', { class: 'seccion-pend' },
        h('div', { class: 'cab-marca' }, h('h3', null, 'Pendientes de colocación de marcapasos (MCP/DAI)'),
          h('span', { class: 'chip azul' }, plural(pc.length, 'pendiente', 'pendientes')), h('span', { class: 'tenue' }, cuenta(pc)),
          u.mostrar !== PENDIENTE || u.q || u.disp ? h('span', { class: 'tenue' }, '· mostrando ' + coloc.length + ' ' + titulo) : null),
        tabla(coloc, COLS_COLOC, { vacio: u.mostrar === PENDIENTE && !u.q && !u.disp ? 'No hay pacientes pendientes de colocación.' : 'No hay registros con estos filtros.',
          clase: function (f) { return f.estado !== PENDIENTE ? 'cerrada' : ''; }, alTocar: function (f) { abrirFicha('coloc', f.id); } })),
      h('section', { class: 'seccion-pend' },
        h('div', { class: 'cab-marca' }, h('h3', null, 'Pendientes de cambio de generador'),
          h('span', { class: 'chip azul' }, plural(pg.length, 'pendiente', 'pendientes')), h('span', { class: 'tenue' }, cuenta(pg)),
          u.mostrar !== PENDIENTE || u.q || u.disp ? h('span', { class: 'tenue' }, '· mostrando ' + gen.length + ' ' + titulo) : null),
        tabla(gen, COLS_GEN, { vacio: u.mostrar === PENDIENTE && !u.q && !u.disp ? 'No hay pacientes pendientes de cambio de generador.' : 'No hay registros con estos filtros.',
          clase: function (f) { return f.estado !== PENDIENTE ? 'cerrada' : ''; }, alTocar: function (f) { abrirFicha('gen', f.id); } }))
    ]);
  }

  function celdaEspera(f) {
    if (f.estado !== PENDIENTE) return [h('div', null, fechaCorta(f.fecha)), h('div', { class: 'tenue' }, 'cerrado ' + fechaCorta(f.fecha_cierre))];
    const d = diasEntre(f.fecha, S.hoy);
    return [h('div', null, fechaCorta(f.fecha)), h('div', { class: 'tenue' + (d > 30 ? ' atraso' : '') }, textoEspera(f.fecha))];
  }
  function celdaAccionesProc(tabla) {
    return function (f) {
      if (f.estado === PENDIENTE) {
        return h('div', { class: 'acciones-proc' },
          botonChico('Procedimiento realizado', 'realizado', function (b) { marcarProcedimiento(tabla, f, REALIZADO, b); }),
          botonChico('Paciente no desea', 'no-desea', function (b) { marcarProcedimiento(tabla, f, NO_DESEA, b); }));
      }
      return h('div', { class: 'acciones-proc' }, chipEstado(f),
        botonChico('Devolver a pendientes', 'sin-borde no-imprimir', function (b) { marcarProcedimiento(tabla, f, PENDIENTE, b); }));
    };
  }
  const COLS_COLOC = [
    { t: 'Disp.', clase: 'c-disp', e: 'Requiere', celda: function (f) { return chipDisp(f.dispositivo); } },
    { t: 'Paciente', clase: 'c-pac pac', celda: paciente },
    { t: 'Edad · sexo', clase: 'nowrap', e: 'Edad', celda: edadSexo },
    { t: 'Diagnóstico', clase: 'c-diag', e: 'Diagnóstico', celda: function (f) { return h('span', { class: 'recorte-2', title: f.diagnostico }, f.diagnostico); } },
    { t: 'Refiere', clase: 'c-hosp', e: 'Refiere', celda: function (f) { return [h('div', null, f.establecimiento), h('span', { class: 'tenue' }, f.medico)]; } },
    { t: 'Contactos', clase: 'c-tel', e: 'Contactos', celda: function (f) { return contactos(f); } },
    { t: 'Reporte', clase: 'nowrap', e: 'Reporte', celda: function (f) {
      return f.reportes ? botonChico(f.reportes === '1' ? 'Ver reporte' : 'Ver 2 reportes', 'ok-suave', function () { abrirFicha('coloc', f.id, 'reportes'); })
        : h('span', { class: 'tenue' }, 'Sin reporte');
    } },
    { t: 'Registro', clase: 'nowrap', e: 'Registro', celda: celdaEspera },
    { t: 'Acción', clase: 'c-marcar', celda: celdaAccionesProc('colocaciones') }
  ];
  const COLS_GEN = [
    { t: 'Disp.', clase: 'c-disp', e: 'Dispositivo', celda: function (f) { return chipDisp(f.dispositivo); } },
    { t: 'Paciente', clase: 'c-pac pac', celda: paciente },
    { t: 'Edad · sexo', clase: 'nowrap', e: 'Edad', celda: edadSexo },
    { t: 'Marca', e: 'Marca', celda: function (f) { return f.marca; } },
    { t: 'Contactos', clase: 'c-tel', e: 'Contactos', celda: function (f) { return contactos(f); } },
    { t: 'Origen', e: 'Origen', celda: function (f) {
      if (!f.origen) return h('span', { class: 'tenue' }, 'Registro directo');
      const c = S.citas.get(f.origen);
      return botonChico('Revisión ' + (c ? fechaCorta(c.cita_fecha) : f.origen), 'sin-borde', function () { abrirFicha('cita', f.origen); });
    } },
    { t: 'Registro', clase: 'nowrap', e: 'Registro', celda: celdaEspera },
    { t: 'Acción', clase: 'c-marcar', celda: celdaAccionesProc('generadores') }
  ];

  async function marcarProcedimiento(tabla, f, estado, btn, esDeshacer) {
    const anterior = f.estado;
    try {
      const r = await conBoton(btn, function () { return api('procedimiento.marcar', { tabla: tabla, id: f.id, estado: estado }); });
      f = aplicarRespuesta(r)[tabla][0];
      const acciones = esDeshacer ? [] : [{ texto: 'Deshacer', fn: function () { marcarProcedimiento(tabla, f, anterior, null, true); } }];
      if (estado === REALIZADO && !esDeshacer) acciones.push({ texto: 'Agendar revisión', fn: function () { agendarRevisionDe(f); } });
      tostada(f.nombre + ' — ' + TEXTO_ESTADO[estado], { acciones: acciones });
    } catch (e) { tostada(e.message, { error: true }); }
    refrescarFicha();
    pintar();
  }
  /** Abre el formulario de cita de revisión con los datos del paciente. */
  function agendarRevisionDe(f) {
    const v = { expediente: f.expediente, nombre: f.nombre, edad: String(edadActual(f)), sexo: f.sexo, dispositivo: f.dispositivo,
      contacto1: formatoTelefono(f.contacto1), contacto2: formatoTelefono(f.contacto2) };
    if (f.marca) v.marca = f.marca;
    S.form.revision = nuevoForm('revision', v);
    cerrarModales();
    if (location.hash === '#/registro/revision') pintar(); else location.hash = '#/registro/revision';
    tostada('Datos copiados. ' + (f.marca ? 'Revise la marca y elija' : 'Elija la marca y') + ' la fecha de la revisión.');
  }

  /* ============================== ficha del paciente ============================== */
  async function obtenerArchivo(id, n) {
    const llave = id + '|' + n;
    if (S.archivos.has(llave)) return S.archivos.get(llave);
    const d = await api('archivo', { id: id, n: n });
    const bin = atob(d.b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const blob = new Blob([bytes], { type: d.tipo });
    const a = { url: URL.createObjectURL(blob), tipo: d.tipo, nombre: d.nombre };
    S.archivos.set(llave, a);
    return a;
  }
  function olvidarArchivos(id) {
    Array.from(S.archivos.keys()).forEach(function (k) { if (k.indexOf(id + '|') === 0) { URL.revokeObjectURL(S.archivos.get(k).url); S.archivos.delete(k); } });
  }
  function visor(url) {
    const img = h('img', { src: url, class: 'ajustar', alt: 'Imagen ampliada' });
    const v = h('div', { class: 'visor' }, h('button', { class: 'btn cerrar' }, '✕ Cerrar'), img);
    const cerrar = function () { v.remove(); document.removeEventListener('keydown', tecla, true); };
    const tecla = function (ev) { if (ev.key === 'Escape') { ev.stopPropagation(); cerrar(); } };
    img.addEventListener('click', function (ev) { ev.stopPropagation(); img.classList.toggle('ajustar'); });
    v.addEventListener('click', cerrar);
    document.addEventListener('keydown', tecla, true);
    document.body.appendChild(v);
  }
  function panelReporte(f, n) {
    const lienzo = h('div', { class: 'lienzo' }, h('div', null, h('div', { class: 'giro' }), h('div', { style: 'margin-top:8px' }, 'Cargando…')));
    const acciones = h('span', { class: 'acciones-rep' });
    obtenerArchivo(f.id, n).then(function (a) {
      lienzo.textContent = '';
      acciones.prepend(h('a', { class: 'btn chico', href: a.url, target: '_blank', rel: 'noopener' }, 'Abrir'));
      if (a.tipo === 'application/pdf') {
        if (navigator.pdfViewerEnabled) lienzo.appendChild(h('iframe', { src: a.url, title: 'Reporte ' + (n + 1) }));
        else lienzo.textContent = 'Documento PDF. Use "Abrir" para verlo.';
      } else lienzo.appendChild(h('img', { src: a.url, alt: 'Reporte ' + (n + 1), title: 'Clic para ampliar', onclick: function () { visor(a.url); } }));
    }).catch(function (e) { lienzo.textContent = 'No se pudo cargar: ' + e.message; });
    acciones.appendChild(botonChico('Quitar', 'peligro', async function (b) {
      if (!(await preguntar('Quitar reporte', 'El reporte ' + (n + 1) + ' se quitará del registro y el archivo irá a la papelera de Drive (se puede recuperar durante 30 días).', 'Quitar reporte', 'Cancelar', 'peligro'))) return;
      try { const r = await conBoton(b, function () { return api('reporte.quitar', { id: f.id, n: n }); }); olvidarArchivos(f.id); aplicarRespuesta(r); tostada('Reporte quitado.'); refrescarFicha(); pintar(); } catch (e) { tostada(e.message, { error: true }); }
    }));
    return h('div', { class: 'archivo' }, h('div', { class: 'tit' }, 'Reporte ' + (n + 1), acciones), lienzo);
  }
  function seccionReportes(f) {
    const n = Number(f.reportes || 0);
    const agregarRep = function (btn) {
      const input = h('input', { type: 'file', accept: '.pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png', style: 'display:none' });
      input.addEventListener('change', async function () {
        const archivo = input.files && input.files[0];
        input.remove();
        if (!archivo) return;
        try {
          const r = await conBoton(btn, async function () { const p = await prepararArchivo(archivo); return api('reporte.agregar', { id: f.id, archivo: { b64: await aBase64(p.blob) } }); });
          olvidarArchivos(f.id);
          aplicarRespuesta(r);
          tostada('Reporte cargado.');
          refrescarFicha();
          pintar();
        } catch (e) { tostada(e.message, { error: true }); }
      });
      document.body.appendChild(input);
      input.click();
    };
    return h('section', { class: 'ficha todo', id: 'ficha-reportes' }, h('h3', null, 'Reportes de estudio'),
      n ? h('div', { class: 'archivos' }, Array.from({ length: n }, function (x, i) { return panelReporte(f, i); })) : h('p', { class: 'tenue', style: 'margin:0 0 10px' }, 'No se ha cargado ningún reporte.'),
      n < 2 ? h('div', { style: 'margin-top:10px' }, botonChico(n ? '+ Cargar otro reporte' : '+ Cargar reporte', 'suave', agregarRep)) : null);
  }
  function dato(et, valor, ancho) { return h('div', { style: ancho ? 'grid-column:1/-1' : null }, h('dt', null, et), h('dd', null, valor || '—')); }
  function refrescarFicha() { if (S.detalle) S.detalle.fn(); }

  function abrirFicha(tipo, id, ir) {
    const cuerpo = h('div', { class: 'modal-cuerpo' });
    const cab = h('div', { style: 'min-width:0;flex:1' });
    const pintarFicha = function () {
      const f = registro(tipo, id);
      cab.textContent = '';
      cuerpo.textContent = '';
      if (!f) { cuerpo.appendChild(h('div', { class: 'vacio todo' }, 'Este registro ya no está cargado. Actualice los datos.')); return; }
      agregar(cab, [h('h2', null, f.nombre), h('div', { class: 'meta' }, chipDisp(f.dispositivo), chipEstado(f),
        h('span', null, { cita: 'Cita de revisión', coloc: 'Requiere colocación', gen: 'Requiere cambio de generador' }[tipo] + ' · ' + f.id),
        h('span', null, '· Registrado ' + fechaHora(f.fecha_hora) + ' por ' + (f.registrado_por || '—')))]);
      const historia = delExpediente(f.expediente, f.id);
      agregar(cuerpo, [
        h('section', { class: 'ficha' }, h('h3', null, 'Paciente'), h('dl', { class: 'datos' },
          dato('Expediente', f.expediente), dato('Edad', edadActual(f) === '' ? '' : edadActual(f) + ' años'), dato('Sexo', f.sexo),
          dato('Dispositivo', f.dispositivo ? f.dispositivo + ' · ' + NOMBRE_DISP[f.dispositivo] : ''), f.marca ? dato('Marca', f.marca) : null,
          dato(tipo === 'coloc' ? 'Contacto del paciente' : 'Contacto 1', f.contacto1 ? h('a', { href: 'tel:' + f.contacto1 }, telefono(f.contacto1)) : ''),
          dato(tipo === 'coloc' ? 'Contacto de familiar' : 'Contacto 2', f.contacto2 ? h('a', { href: 'tel:' + f.contacto2 }, telefono(f.contacto2)) : ''))),
        tipo === 'coloc' ? h('section', { class: 'ficha' }, h('h3', null, 'Referencia'), h('dl', { class: 'datos' },
          dato('Establecimiento que refiere', f.establecimiento, true), dato('Médico que envía', f.medico, true))) : null,
        tipo === 'coloc' ? h('section', { class: 'ficha todo' }, h('h3', null, 'Diagnóstico'), h('p', { class: 'texto-largo' }, f.diagnostico || '—')) : null,
        tipo === 'coloc' ? seccionReportes(f) : null,
        tipo === 'cita' ? seccionCitaFicha(f, pintarFicha) : seccionProcFicha(tipo, f),
        historia.length ? h('section', { class: 'ficha todo' }, h('h3', null, 'Otros registros del mismo expediente'),
          h('ul', { class: 'lista-citas historia' }, historia.slice(0, 30).map(function (o) {
            const texto = o.tipo === 'cita' ? 'Revisión ' + fechaMedia(o.cita_fecha) + ' · ' + o.marca : o.tipo === 'coloc' ? 'Colocación de ' + o.dispositivo + ' · registrado ' + fechaCorta(o.fecha) : 'Cambio de generador · registrado ' + fechaCorta(o.fecha);
            return h('li', { tabindex: '0', onclick: function () { cambiarFicha(o.tipo, o.id); } },
              h('span', { class: 'hr' }, o.tipo === 'cita' ? 'Revisión' : 'Proced.'), h('span', null, h('b', null, texto), h('span', { class: 'tenue' }, o.nombre + ' · ' + o.id)), chipEstado(o));
          }))) : null,
        h('section', { class: 'ficha todo' }, h('h3', null, 'Datos del registro'),
          h('div', { class: 'botones' },
            botonChico('Corregir datos del paciente', '', function () { corregirDatos(tipo, f); }),
            tipo !== 'cita' && f.estado === REALIZADO ? botonChico('Agendar revisión', 'suave', function () { agendarRevisionDe(f); }) : null),
          h('p', { class: 'tenue', style: 'margin:10px 0 0;font-size:13px' }, 'Folio ' + f.id + (f.fecha_cierre ? ' · cerrado ' + fechaHora(f.fecha_cierre) + ' por ' + f.cerrado_por : '') +
            (f.fecha_marcado ? ' · marcado ' + fechaHora(f.fecha_marcado) + ' por ' + f.marcado_por : '')))
      ]);
    };
    S.detalle = { tipo: tipo, id: id, fn: pintarFicha };
    pintarFicha();
    abrirModal(function (cerrar) {
      return h('div', { class: 'modal' },
        h('div', { class: 'modal-cab' }, cab, h('button', { class: 'btn chico x', onclick: cerrar, 'aria-label': 'Cerrar' }, '✕ Cerrar')), cuerpo);
    }, { alCerrar: function () { if (S.detalle && S.detalle.fn === pintarFicha) S.detalle = null; if (S.panel && S.panel.enFicha) S.panel = null; } });
    if (ir === 'reportes') { const s = document.getElementById('ficha-reportes'); if (s) s.scrollIntoView({ block: 'start' }); }
  }

  function seccionProcFicha(tipo, f) {
    const tabla = tipo === 'coloc' ? 'colocaciones' : 'generadores';
    const origen = tipo === 'gen' && f.origen ? S.citas.get(f.origen) : null;
    return h('section', { class: 'ficha' + (tipo === 'gen' ? '' : ' todo') }, h('h3', null, 'Procedimiento'),
      h('dl', { class: 'datos' }, dato('Estado', chipEstado(f)), dato('En espera desde', fechaCorta(f.fecha) + (f.estado === PENDIENTE ? ' (' + textoEspera(f.fecha) + ')' : '')),
        tipo === 'gen' ? dato('Origen', f.origen ? h('button', { type: 'button', class: 'chip azul enlace', onclick: function () { cambiarFicha('cita', f.origen); } },
          'Revisión ' + (origen ? fechaCorta(origen.cita_fecha) : f.origen) + ' ›') : 'Registro directo') : null),
      h('div', { class: 'botones', style: 'margin-top:12px' },
        f.estado === PENDIENTE ? [
          botonChico('Procedimiento realizado', 'realizado', function (b) { marcarProcedimiento(tabla, f, REALIZADO, b); }),
          botonChico('Paciente no desea', 'no-desea', function (b) { marcarProcedimiento(tabla, f, NO_DESEA, b); }),
          botonChico('Anular registro', 'peligro', async function (b) {
            if (await preguntar('Anular registro', 'Use esta opción solo si el registro está repetido o tiene un error. Queda en la hoja como "Anulado".', 'Anular', 'Volver', 'peligro')) marcarProcedimiento(tabla, f, ANULADO, b);
          })]
          : botonChico('Devolver a pendientes', '', function (b) { marcarProcedimiento(tabla, f, PENDIENTE, b); })));
  }

  function seccionCitaFicha(c, repintar) {
    const proxima = c.proxima ? S.citas.get(c.proxima) : null;
    const origen = c.origen ? S.citas.get(c.origen) : null;
    const enlace = function (o, texto) {
      return o ? h('button', { type: 'button', class: 'chip azul enlace', onclick: function () { cerrarTodo(); irACita(o); } }, texto + ' ›') : texto;
    };
    const caja = h('section', { class: 'ficha todo' }, h('h3', null, 'Cita de revisión'),
      h('dl', { class: 'datos' }, dato('Fecha', fechaLarga(c.cita_fecha)), dato('Compañía', c.marca), dato('Estado', chipEstado(c)),
        c.sobrecupo === 'SI' ? dato('Cupo', 'Sobrecupo') : null,
        c.citas_previas ? dato('Fechas anteriores', c.citas_previas.split(' | ').join('\n'), true) : null,
        c.origen ? dato(c.origen_motivo === 'INASISTENCIA' ? 'Reprogramada tras inasistencia del' : 'Agendada en la revisión del', enlace(origen, origen ? fechaCorta(origen.cita_fecha) : c.origen)) : null,
        c.proxima ? dato(c.estado === NO_ASISTIO ? 'Nueva cita' : 'Próxima revisión', enlace(proxima, proxima ? fechaCorta(proxima.cita_fecha) + (proxima.estado === CANCELADA ? ' (cancelada)' : '') : c.proxima)) : null,
        c.generador ? dato('Cambio de generador', h('button', { type: 'button', class: 'chip azul enlace', onclick: function () { cambiarFicha('gen', c.generador); } }, c.generador + ' ›')) : null));
    const botones = h('div', { class: 'botones', style: 'margin-top:12px' });
    if (c.estado === PROGRAMADA && c.cita_fecha <= S.hoy) botones.appendChild(h('label', { class: 'etq-linea' }, 'Asistencia: ', celdaAsistencia(c)));
    if (c.estado === ASISTIO || c.estado === NO_ASISTIO) botones.appendChild(h('label', { class: 'etq-linea' }, 'Asistencia: ', celdaAsistencia(c)));
    if (c.estado === PROGRAMADA) {
      botones.appendChild(botonChico('Cambiar fecha', '', function () { S.panel = { id: c.id, modo: 'reprogramar', st: { fecha: '', mes: '' }, enFicha: true }; repintar(); }));
      botones.appendChild(botonChico('Cancelar cita', 'peligro', async function (b) {
        if (await preguntar('Cancelar cita', ['¿Cancelar la cita de ' + c.nombre + ' del ' + fechaLarga(c.cita_fecha) + '?', 'El cupo queda libre. Se puede restaurar después.'], 'Sí, cancelar la cita', 'Volver', 'peligro')) marcarCita(c, CANCELADA, c.estado, b);
      }));
    }
    if (c.estado === CANCELADA) botones.appendChild(botonChico('Restaurar cita', '', function (b) { marcarCita(c, PROGRAMADA, CANCELADA, b); }));
    if ((c.estado === PROGRAMADA || c.estado === ASISTIO) && c.cita_fecha <= S.hoy && !(proxima && proxima.estado !== CANCELADA)) {
      botones.appendChild(botonChico('Agendar próxima revisión', 'suave', function () { S.panel = { id: c.id, modo: 'proxima', st: { fecha: '', mes: '' }, enFicha: true }; repintar(); }));
    }
    if (c.estado === NO_ASISTIO && !(proxima && proxima.estado !== CANCELADA)) {
      botones.appendChild(botonChico('Reprogramar', 'suave', function () { S.panel = { id: c.id, modo: 'inasistencia', st: { fecha: '', mes: '' }, enFicha: true }; repintar(); }));
    }
    if (!c.generador && (c.estado === PROGRAMADA || c.estado === ASISTIO)) botones.appendChild(botonChico('Requiere cambio de MCP/DAI', 'cambio', function () { requiereCambio(c); }));
    caja.appendChild(botones);
    if (S.panel && S.panel.id === c.id && S.panel.enFicha) caja.appendChild(h('div', { style: 'margin-top:12px' }, panelFecha(c, function () { repintar(); pintar(); })));
    return caja;
  }
  function cerrarTodo() { cerrarModales(); S.detalle = null; S.panel = null; }
  /** Abre otra ficha en lugar de la actual (no las apila). */
  function cambiarFicha(tipo, id) { cerrarModales(); abrirFicha(tipo, id); }

  function corregirDatos(tipo, f) {
    const tabla = { cita: 'citas', coloc: 'colocaciones', gen: 'generadores' }[tipo];
    const campos = EDITABLES[tabla];
    const v = {};
    campos.forEach(function (k) { v[k] = k === 'contacto1' || k === 'contacto2' ? formatoTelefono(f[k]) : k === 'edad' ? String(edadActual(f)) : f[k]; });
    const F = { valores: v, errores: {}, archivos: [] };
    const etiquetas = tipo === 'coloc' ? FORMULARIOS.colocacion.etiquetas : {};
    modalChico('Corregir datos del paciente', function (cerrar) {
      const err = cajaError();
      const rejilla = h('div', { class: 'rejilla una' });
      const pintarCampos = function () { rejilla.textContent = ''; campos.forEach(function (k) { rejilla.appendChild(campoForm(F, k, { etiqueta: etiquetas[k], prefijo: 'ed-' })); }); };
      pintarCampos();
      const btn = h('button', { class: 'btn primario ancho', type: 'submit' }, 'Guardar cambios');
      return h('form', { novalidate: true, autocomplete: 'off', onsubmit: async function (ev) {
        ev.preventDefault();
        err.textContent = '';
        const e = validarCampos(campos, F.valores);
        if (Object.keys(e).length) { F.errores = e; pintarCampos(); return; }
        const datos = {};
        campos.forEach(function (k) { datos[k] = String(F.valores[k] || '').trim(); });
        if (tipo === 'cita') datos.marca = f.marca;
        try {
          const r = await conBoton(btn, function () { return api('paciente.editar', { tabla: tabla, id: f.id, datos: datos }); });
          const out = aplicarRespuesta(r);
          cerrar();
          const otras = tipo === 'cita' ? (out.citas || []).length - 1 : 0;
          tostada(r.sin_cambios ? 'No hubo cambios.' : 'Datos corregidos.' + (otras > 0 ? ' Los números se actualizaron también en ' + plural(otras, 'otra cita', 'otras citas') + '.' : ''));
          refrescarFicha();
          pintar();
        } catch (x) {
          if (x.datos && x.datos.campo) { F.errores[x.datos.campo] = x.message; pintarCampos(); }
          mostrarError(err, x);
        }
      } },
        tipo === 'cita' ? h('p', { class: 'tenue', style: 'margin-top:0' }, 'La compañía (' + f.marca + ') no se cambia aquí: decide los cupos. Si está equivocada, cancele la cita y agéndela de nuevo. Los números de contacto se actualizan también en sus otras citas programadas.') : null,
        rejilla, err, btn);
    });
  }

  /* ============================== control de cupos ============================== */
  function vistaCupos(main) {
    if (!S.cupos) {
      main.appendChild(h('div', { class: 'vacio' }, 'Cargando configuración…'));
      api('cupos.obtener').then(function (r) { S.cupos = r; S.config = r.config; S.idx = null; if (ruta()[0] === 'cupos') pintar(); })
        .catch(function (e) { if (ruta()[0] === 'cupos') { main.textContent = ''; main.appendChild(h('div', { class: 'aviso error' }, e.message)); } });
      return;
    }
    const admin = esAdmin();
    const c = S.cupos.config;
    const b = S.cupos.borrador || (S.cupos.borrador = { semana: JSON.parse(JSON.stringify(c.semana)) });
    const err = cajaError();
    const totales = {};
    const pintarTotal = function (d) { if (totales[d]) totales[d].textContent = MARCAS.reduce(function (s, m) { return s + Number(b.semana[d][m] || 0); }, 0); };
    const tablaSemana = h('table', { class: 'semana' },
      h('thead', null, h('tr', null, h('th', null, 'Día'), MARCAS.map(function (m) { return h('th', { title: m }, h('span', { class: 'largo' }, m), h('span', { class: 'corto' }, CORTO[m])); }), h('th', null, 'Total'))),
      h('tbody', null, NOMBRES_DIA.map(function (nombre, i) {
        const d = i + 1;
        totales[d] = h('td', { class: 'tot' });
        const fila = h('tr', { class: d >= 6 ? 'finde' : '' }, h('td', null, h('span', { class: 'largo' }, nombre.charAt(0).toUpperCase() + nombre.slice(1)),
          h('span', { class: 'corto' }, nombre.charAt(0).toUpperCase() + nombre.slice(1, 3))),
          MARCAS.map(function (m, j) {
            return h('td', null, admin ? h('input', { type: 'text', inputmode: 'numeric', maxlength: 3, value: String(b.semana[d][m]), 'aria-label': 'Cupos de ' + m + ' el ' + nombre, id: 'cs-' + d + '-' + j,
              oninput: function (ev) { ev.target.value = ev.target.value.replace(/\D/g, ''); b.semana[d][m] = ev.target.value === '' ? 0 : Number(ev.target.value); pintarTotal(d); } })
              : String(b.semana[d][m]));
          }), totales[d]);
        pintarTotal(d);
        return fila;
      })));
    const aplicarCupos = function (r, mensaje) { S.cupos = r; S.config = r.config; S.idx = null; pintar(); if (mensaje) tostada(mensaje); };
    const fecha = h('input', { type: 'date', id: 'sc-fecha', min: S.hoy });
    const marca = selector([['TODAS', 'Todas las compañías']].concat(MARCAS.map(function (m) { return [m, m]; })), 'TODAS', { id: 'sc-marca' });
    const motivo = h('input', { type: 'text', id: 'sc-motivo', maxlength: 80, placeholder: 'Ej. asueto, la compañía no vendrá' });
    const futuras = c.sin_cupo.filter(function (x) { return x.fecha >= S.hoy; });
    agregar(main, [
      h('div', { class: 'cab' }, h('h2', null, 'Control de cupos')),
      !admin ? h('div', { class: 'aviso info' }, 'Solo un administrador puede cambiar esta configuración. Usted puede consultarla.') : null,
      h('section', { class: 'panel' }, h('h3', null, 'Cupos de revisión por día de la semana'),
        h('p', { class: 'sub' }, 'Cuántos pacientes de cada compañía se pueden agendar cada día. 0 = esa compañía no revisa ese día.'),
        h('div', { class: 'tabla-scroll' }, tablaSemana),
        err,
        admin ? h('div', { style: 'margin-top:14px;display:flex;gap:10px;flex-wrap:wrap' },
          h('button', { class: 'btn primario', onclick: async function (ev) {
            err.textContent = '';
            try { aplicarCupos(await conBoton(ev.currentTarget, function () { return api('cupos.guardar', { semana: b.semana }); }), 'Cupos guardados.'); } catch (e) { mostrarError(err, e); }
          } }, 'Guardar cupos'),
          h('button', { class: 'btn', onclick: function () { S.cupos.borrador = null; pintar(); } }, 'Descartar cambios')) : null),
      h('section', { class: 'panel' }, h('h3', null, 'Fechas sin cupos'),
        h('p', { class: 'sub' }, 'Días en que no se agendará una compañía (o ninguna), aunque normalmente tenga cupos: asuetos, vacaciones, la compañía avisó que no vendrá…'),
        admin ? h('form', { class: 'fila-form', onsubmit: async function (ev) {
          ev.preventDefault();
          if (!fecha.value) { tostada('Elija una fecha.', { error: true }); return; }
          try {
            const f = fecha.value;
            const r = await api('sincupo.agregar', { fecha: f, marca: marca.value, motivo: motivo.value });
            aplicarCupos(r, r.citas_afectadas ? null : 'Fecha sin cupos agregada.');
            if (r.citas_afectadas) {
              tostada('Atención: el ' + fechaSinAnio(f) + ' ya tenía ' + plural(r.citas_afectadas, 'cita', 'citas') + '. Reprográmelas.',
                { accion: { texto: 'Ver ese día', fn: function () { location.hash = '#/agenda/' + f; } } });
            }
          } catch (e) { tostada(e.message, { error: true }); }
        } },
          h('div', { class: 'campo' }, h('label', { for: 'sc-fecha' }, 'Fecha'), fecha),
          h('div', { class: 'campo' }, h('label', { for: 'sc-marca' }, 'Compañía'), marca),
          h('div', { class: 'campo', style: 'flex:2 1 220px' }, h('label', { for: 'sc-motivo' }, 'Motivo (opcional)'), motivo),
          h('button', { class: 'btn oscuro', type: 'submit' }, 'Quitar cupos ese día')) : null,
        futuras.length ? h('ul', { class: 'lista-simple', style: 'margin-top:10px' }, futuras.map(function (x) {
          return h('li', null, h('span', { class: 'crece' }, h('b', null, fechaLarga(x.fecha)), ' — ' + (x.marca === 'TODAS' ? 'Todas las compañías' : x.marca) + (x.motivo ? ' · ' + x.motivo : '')),
            admin ? h('button', { class: 'btn chico peligro', onclick: async function () {
              try { aplicarCupos(await api('sincupo.eliminar', { fecha: x.fecha, marca: x.marca }), 'Cupos restablecidos ese día.'); } catch (e) { tostada(e.message, { error: true }); }
            } }, 'Quitar') : null);
        })) : h('p', { style: 'color:#51606f;margin:10px 0 0' }, 'No hay fechas sin cupos programadas.'))
    ]);
  }

  /* ============================== usuarios ============================== */
  function vistaUsuarios(main) {
    if (!S.usuarios) {
      main.appendChild(h('div', { class: 'vacio' }, 'Cargando…'));
      api('usuarios.listar').then(function (r) { S.usuarios = r.usuarios; if (ruta()[0] === 'usuarios') pintar(); })
        .catch(function (e) { if (ruta()[0] === 'usuarios') { main.textContent = ''; main.appendChild(h('div', { class: 'aviso error' }, e.message)); } });
      return;
    }
    const actualizar = async function (cambio, mensaje) {
      try { const r = await api('usuarios.actualizar', cambio); S.usuarios = r.usuarios; pintar(); tostada(mensaje); } catch (e) { tostada(e.message, { error: true }); pintar(); }
    };
    const nu = { usuario: h('input', { type: 'text', id: 'nu-u', autocapitalize: 'none', autocomplete: 'off', placeholder: 'ej. mlopez' }),
      nombre: h('input', { type: 'text', id: 'nu-n', autocomplete: 'off', placeholder: 'Nombre completo' }),
      rol: selector([['usuario', 'Usuario'], ['admin', 'Administrador']], 'usuario', { id: 'nu-r' }),
      clave: h('input', { type: 'text', id: 'nu-c', autocomplete: 'off', placeholder: 'Mínimo 8 caracteres' }) };
    const errU = cajaError();
    agregar(main, [
      h('section', { class: 'panel' }, h('h3', null, 'Usuarios de la app'),
        h('p', { class: 'sub' }, 'Cada persona debe tener su propio usuario. Los administradores además cambian cupos y usuarios; los demás registran pacientes, agendan y marcan.'),
        h('ul', { class: 'lista-simple' }, S.usuarios.map(function (x) {
          const propio = x.usuario === S.usuario.usuario;
          return h('li', null, h('span', { class: 'crece' }, h('b', null, x.nombre), ' · ' + x.usuario + (x.activo ? '' : ' (inactivo)') + (x.debe_cambiar ? ' · clave temporal' : '')),
            selector([['usuario', 'Usuario'], ['admin', 'Administrador']], x.rol, { style: 'width:auto', disabled: propio, 'aria-label': 'Rol de ' + x.usuario,
              onchange: function (ev) { actualizar({ usuario: x.usuario, rol: ev.target.value }, 'Rol actualizado.'); } }),
            h('button', { class: 'btn chico', onclick: function () { restablecer(x); } }, 'Nueva contraseña'),
            propio ? null : h('button', { class: 'btn chico' + (x.activo ? ' peligro' : ''), onclick: function () { actualizar({ usuario: x.usuario, activo: !x.activo }, x.activo ? 'Usuario desactivado.' : 'Usuario activado.'); } }, x.activo ? 'Desactivar' : 'Activar'));
        })),
        h('h3', { style: 'margin-top:18px' }, 'Crear usuario'),
        h('form', { class: 'fila-form', onsubmit: async function (ev) {
          ev.preventDefault();
          errU.textContent = '';
          try {
            const r = await api('usuarios.crear', { usuario: nu.usuario.value, nombre: nu.nombre.value, rol: nu.rol.value, clave: nu.clave.value });
            S.usuarios = r.usuarios;
            pintar();
            tostada('Usuario creado. Entréguele su contraseña temporal en persona.');
          } catch (e) { mostrarError(errU, e); }
        } },
          h('div', { class: 'campo' }, h('label', { for: 'nu-u' }, 'Usuario'), nu.usuario),
          h('div', { class: 'campo' }, h('label', { for: 'nu-n' }, 'Nombre'), nu.nombre),
          h('div', { class: 'campo' }, h('label', { for: 'nu-r' }, 'Rol'), nu.rol),
          h('div', { class: 'campo' }, h('label', { for: 'nu-c' }, 'Contraseña temporal'), nu.clave),
          h('button', { class: 'btn oscuro', type: 'submit' }, 'Crear usuario')),
        errU)
    ]);
  }
  function restablecer(x) {
    modalChico('Nueva contraseña para ' + x.usuario, function (cerrar) {
      const err = cajaError();
      const clave = h('input', { type: 'text', id: 'rs-c', autocomplete: 'off', 'data-foco': true });
      return h('form', { onsubmit: async function (ev) {
        ev.preventDefault();
        try { const r = await api('usuarios.restablecer', { usuario: x.usuario, clave: clave.value }); S.usuarios = r.usuarios; cerrar(); pintar(); tostada('Contraseña temporal asignada.'); } catch (e) { mostrarError(err, e); }
      } }, h('p', { style: 'margin-top:0' }, 'Se le pedirá cambiarla la próxima vez que ingrese.'),
        h('div', { class: 'campo' }, h('label', { for: 'rs-c' }, 'Contraseña temporal (mínimo 8 caracteres)'), clave), err,
        h('button', { class: 'btn primario ancho', type: 'submit' }, 'Asignar'));
    });
  }

  /* ============================== arranque ============================== */
  window.addEventListener('hashchange', function () {
    if (ruta()[0] !== 'cupos') S.cupos = null;
    if (ruta()[0] !== 'usuarios') S.usuarios = null;
    S.panel = null;
    cerrarModales();
    window.scrollTo(0, 0);
    pintar();
    window.scrollTo(0, 0);
  });
  document.addEventListener('visibilitychange', function () { if (!document.hidden && S.token && S.sincronizado) sincronizar(true); });
  setInterval(function () { if (!document.hidden && S.token && S.sincronizado && !modalesAbiertos()) sincronizar(true); }, 120000);

  if (!MARCO && 'serviceWorker' in navigator && location.protocol !== 'file:') {
    window.addEventListener('load', function () { navigator.serviceWorker.register('sw.js').catch(function () { /* sin modo offline */ }); });
  }

  /* ---- Entrada directa desde SIC (inicio de sesión único) ----
     SIC abre esta app con #pase=…: el pase se borra de la dirección al instante y se canjea por una sesión normal.
     La plataforma decide con su propia hoja si la persona está activa y qué rol tiene. */
  const paseSIC = MARCO ? '' : (function () {
    const m = /^#pase=([A-Za-z0-9_\-.]+)/.exec(location.hash);
    if (!m) return '';
    try { history.replaceState(null, '', location.pathname + location.search + '#/'); } catch (e) { /* navegador antiguo */ }
    return m[1];
  })();
  if (paseSIC) {
    $app.textContent = '';
    $app.appendChild(h('p', { class: 'cargando-inicial' }, 'Entrando desde SIC…'));
    guardarToken('');
    api('sso.canjear', { pase: paseSIC }).then(function (r) {
      S.token = r.token;
      S.usuario = r.usuario;
      guardarToken(r.token);
      return Promise.resolve(iniciar()).catch(function (e) {
        if (e.code === 'SESION') return;
        if (e.code === 'RED') pintarAcceso(e.message); else cerrarSesion(e.message);
      });
    }, function (e) {
      S.token = '';
      S.usuario = null;
      pintarAcceso('No se pudo entrar directamente desde SIC: ' + e.message + ' Ingrese con su usuario y contraseña de esta plataforma.');
    });
  } else arrancar();

  function arrancar() {
    S.token = leerToken();
    if (S.token) { $app.textContent = ''; $app.appendChild(h('p', { class: 'cargando-inicial' }, 'Cargando…')); iniciar(); } else pintarAcceso();
  }
})();
