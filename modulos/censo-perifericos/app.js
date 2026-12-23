/* App de censos — Estudios cardiológicos para hospitales periféricos.
   Los datos de pacientes se piden al servidor en cada sesión y viven solo en memoria:
   no se guardan en el dispositivo. Lo único que se recuerda es la sesión (12 horas).
   El mismo archivo sirve para la plataforma independiente (con su propio ingreso) y para SIC (carpeta modulos/censo-perifericos):
   dentro de SIC existe window.SIC_MARCO, que entrega el acceso, y aquí no se pide usuario ni contraseña. */
(function () {
  'use strict';

  const CFG = window.APP_CONFIG || {};
  const MARCO = window.SIC_MARCO || null;
  const $app = document.getElementById('app');
  const $capas = document.getElementById('capas');
  const LLAVE_TOKEN = 'cardio_perif_censos_sesion';
  const DIAS_INICIALES = 60;
  const NOMBRE_SERVICIO = CFG.NOMBRE_SERVICIO || 'Servicio de Cardiología';

  // Deben coincidir con la API (sirven para ordenar listas y filtros).
  const TRASPLANTE = 'Evaluación preoperatoria para trasplante renal';
  const ESTUDIOS = ['Ecocardiograma', 'Ecocardiograma transesofágico', 'Monitoreo Holter', 'Prueba de esfuerzo', 'Resonancia magnética cardiaca', TRASPLANTE];
  const RM = 'Resonancia magnética cardiaca';
  // La resonancia se agenda en su propio módulo (con sus propios cupos): aquí se ve su cita, pero no se asigna.
  const ESTUDIOS_CITA = ESTUDIOS.filter(function (e) { return e !== RM; });
  const CORTO = { 'Ecocardiograma': 'Eco', 'Ecocardiograma transesofágico': 'ETE', 'Monitoreo Holter': 'Holter', 'Prueba de esfuerzo': 'P. esfuerzo',
    'Resonancia magnética cardiaca': 'RM', 'Evaluación preoperatoria para trasplante renal': 'Pretrasplante' };
  const HOLTER = 'Monitoreo Holter';
  const DIAS_PAPELERA = 15; // el estudio Holter va a la papelera de Drive 15 días después de notificar (lo hace el servidor)
  const PRIORIDADES = ['Urgencia', 'A demanda'];
  const HOSPITALES = [
    'H.N. "Dr. Juan Jose Fernandez", Zacamil', 'H.N. "Dr. Luis Edmundo Vasquez", Chalatenango', 'H.N. Neumologico "Dr. Jose Saldaña"',
    'H.N. Psiquiatrico "Dr. Jose Molina", Soyapango', 'H.N. "Enf. Angelica Vidal", Ilopango', 'H.N. "Nuestra Sra de Fatima", Cojutepeque',
    'H.N. "Dr. Francisco Menéndez", Ahuachapan', 'H.N. "Dr. Jorge Mazzini Villacorta", Sonsonate', 'H.N. "San Juan de Dios", Santa Ana',
    'H.N. "Dr. Arturo Morales", Metapán, Santa Ana', 'H.N. De Chalchuapa, Santa Ana', 'H.N. "San Rafael", Santa Tecla, La Libertad',
    'H.N. Nueva Concepcion, Chalatenango', 'H.N. De Niños "Benjamin Bloom"', 'H.N. De La Mujer "Dra. Maria Isabel Rodriguez"',
    'H.N. De Suchitoto, Cuscatlan', 'H.N. "Santa Gertrudis", San Vicente', 'H.N. "Santa Teresa", Zacatecoluca, La Paz',
    'H.N. "San Jerónimo Emiliani" De Sensuntepeque, Cabañas', 'H.N. "Dr. José Luís Saca", Ilobasco, Cabañas', 'H.N. "San Pedro", Usulután',
    'H.N. De Jiquilisco, Usulutan', 'H.N. "Dr. Jorge Arturo Mena", Santiago de María, Usulután', 'H.N. "San Juan de Dios", San Miguel',
    'H.N. Nueva Guadalupe, San Miguel', 'H.N. "Monseñor Oscar Arnulfo Romero y Galdámez", Ciudad Barrios, San Miguel',
    'H.N. "Dr. Héctor Antonio Hernández Flores", San Francisco Gotera, Morazán', 'H.N. De La Union', 'H.N. Santa Rosa De Lima, La Union', 'H.N. Rosales'];
  const ESPECIALIDADES = ['Medicina Interna', 'Cirugía', 'Ginecología', 'Oncología', 'Nefrología', 'Hematología', 'Reumatología',
    'Neurología', 'Psiquiatría', 'Geriatría', 'Cardiología', 'Otro'];
  const NO_ACUDIRA = 'No podrá acudir';
  const NO_ACUDIO = 'Paciente no acudió';
  const GRUPOS_EDAD = [['Menos de 1 año', 0, 0], ['1 – 9', 1, 9], ['10 – 19', 10, 19], ['20 – 29', 20, 29], ['30 – 39', 30, 39], ['40 – 49', 40, 49],
    ['50 – 59', 50, 59], ['60 – 69', 60, 69], ['70 – 79', 70, 79], ['80 o más', 80, 200]];
  const LETRAS_DIA = ['L', 'M', 'X', 'J', 'V', 'S', 'D'];
  const NOMBRES_DIA = ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo'];
  const DIA_CORTO = ['lun', 'mar', 'mié', 'jue', 'vie', 'sáb', 'dom'];
  const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
  const MES_CORTO = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

  const S = {
    token: '', usuario: null, medicos: [], motivos: [], config: null, hoy: '', filas: new Map(), repetidas: new Set(),
    desde: '', sincronizado: '', cargando: false, errorCarga: '', ui: {}, archivos: new Map(), cupos: null, stats: null, usuarios: null,
    panel: null, detalleAbierto: null, plantillas: [], estudiosConReporte: [], estadoReportes: null, holterDesde: '',
    manual: null   // lo que se lleva escrito en la solicitud manual (se conserva si la pantalla se vuelve a dibujar)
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
  /** <select> con opciones [valor, texto] o grupos {grupo, opciones}. */
  function selector(opciones, valor, attrs) {
    const s = h('select', attrs);
    const op = function (o) { return h('option', { value: o[0], selected: String(o[0]) === String(valor) }, o[1]); };
    opciones.forEach(function (o) {
      if (o.grupo) s.appendChild(h('optgroup', { label: o.grupo }, o.opciones.map(op))); else s.appendChild(op(o));
    });
    return s;
  }
  function norm(s) { return String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, ''); }
  function cmp(a, b) { return a < b ? -1 : a > b ? 1 : 0; }
  function partes(iso) { const p = String(iso || '').slice(0, 10).split('-'); return [Number(p[0]), Number(p[1]), Number(p[2])]; }
  /** 1 = lunes … 7 = domingo */
  function diaSemana(iso) { const p = partes(iso); const d = new Date(Date.UTC(p[0], p[1] - 1, p[2])).getUTCDay(); return d === 0 ? 7 : d; }
  function fechaLarga(iso) { const p = partes(iso); return NOMBRES_DIA[diaSemana(iso) - 1] + ' ' + p[2] + ' de ' + MESES[p[1] - 1] + ' de ' + p[0]; }
  function fechaSinAnio(iso) { const p = partes(iso); return NOMBRES_DIA[diaSemana(iso) - 1] + ' ' + p[2] + ' de ' + MESES[p[1] - 1]; }
  function fechaCorta(iso) { const p = String(iso || '').slice(0, 10).split('-'); return p.length === 3 ? p[2] + '/' + p[1] + '/' + p[0] : ''; }
  function fechaMedia(iso) { const p = partes(iso); return iso ? DIA_CORTO[diaSemana(iso) - 1] + ' ' + String(p[2]).padStart(2, '0') + '/' + String(p[1]).padStart(2, '0') : ''; }
  function horaDe(fh) { return String(fh || '').slice(11, 16); }
  function fechaHora(fh) { return fh ? fechaCorta(fh) + ' ' + horaDe(fh) : ''; }
  function hora12(hhmm) {
    const p = String(hhmm || '').split(':');
    if (p.length < 2) return '';
    const n = Number(p[0]);
    return ((n % 12) || 12) + ':' + p[1] + (n < 12 ? ' a. m.' : ' p. m.');
  }
  function telefono(t) {
    const s = String(t || '');
    if (s.charAt(0) === '+') { const d = s.slice(1); return d.length === 11 ? '+' + d.slice(0, 3) + ' ' + d.slice(3, 7) + '-' + d.slice(7) : s; }
    const d = s.replace(/\D/g, '');
    return d.length === 8 ? d.slice(0, 4) + '-' + d.slice(4) : d;
  }
  function sumarDias(iso, n) { const p = partes(iso); return new Date(Date.UTC(p[0], p[1] - 1, p[2] + n)).toISOString().slice(0, 10); }
  function diasEntre(a, b) { const x = partes(a), y = partes(b); return Math.round((Date.UTC(y[0], y[1] - 1, y[2]) - Date.UTC(x[0], x[1] - 1, x[2])) / 86400000); }
  function plural(n, uno, varios) { return n + ' ' + (n === 1 ? uno : varios); }
  function hospCorto(x) { return String(x || '').replace(/^H\.N\.\s*/, '').replace(/"/g, ''); }
  function guardarToken(t) { if (MARCO) return; try { if (t) localStorage.setItem(LLAVE_TOKEN, t); else localStorage.removeItem(LLAVE_TOKEN); } catch (e) { /* sin almacenamiento */ } }
  function leerToken() { if (MARCO) return MARCO.tokenActual() || 'sic'; try { return localStorage.getItem(LLAVE_TOKEN) || ''; } catch (e) { return ''; } }
  function esAdmin() { return S.usuario && S.usuario.rol === 'admin'; }

  async function api(action, datos, reintento) {
    if (!CFG.API_URL || /PEGAR_AQUI/.test(CFG.API_URL)) {
      const e0 = new Error('La app aún no está conectada. Falta pegar la dirección de la API en el archivo config.js.');
      e0.code = 'CONFIG';
      throw e0;
    }
    if (MARCO) {   // SIC entrega el acceso vigente (y lo renueva solo)
      try { S.token = await MARCO.token(!!reintento); } catch (e) { if (e.code === 'SESION') cerrarSesion(e.message); throw e; }
    }
    let res, j;
    try {
      res = await fetch(CFG.API_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' },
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
      if (j.code === 'SESION' && S.token) { cerrarSesion(j.error); }
      if (j.code === 'CAMBIAR_CLAVE' && S.usuario) { S.usuario.debe_cambiar = true; pintar(); }
      throw e2;
    }
    return j.data;
  }

  /* ============================== avisos y modales ============================== */
  let tostadaActual = null;
  function tostada(texto, opciones) {
    const o = opciones || {};
    if (tostadaActual) tostadaActual.remove();
    const t = h('div', { class: 'tostada' + (o.error ? ' error' : ''), role: 'status' }, h('span', null, texto),
      o.accion ? h('button', { onclick: function () { t.remove(); o.accion.fn(); } }, o.accion.texto) : null);
    document.body.appendChild(t);
    tostadaActual = t;
    setTimeout(function () { t.remove(); }, o.accion ? 9000 : 4500);
  }
  function modalesAbiertos() { return $capas.children.length > 0; }
  function abrirModal(contenido, opciones) {
    const o = opciones || {};
    const velo = h('div', { class: 'velo', role: 'dialog', 'aria-modal': 'true' });
    let cerrado = false, preguntando = false;
    const cerrarYa = function () {
      if (cerrado) return;
      cerrado = true;
      velo.remove(); document.removeEventListener('keydown', tecla); if (!modalesAbiertos()) document.body.style.overflow = ''; if (o.alCerrar) o.alCerrar();
    };
    // o.antesDeCerrar() puede devolver false (o una promesa) para que el modal siga abierto, p. ej. con un comentario sin guardar.
    const cerrar = function () {
      if (!o.antesDeCerrar) { cerrarYa(); return; }
      if (preguntando || cerrado) return;
      preguntando = true;
      Promise.resolve(o.antesDeCerrar()).then(function (ok) { preguntando = false; if (ok) cerrarYa(); });
    };
    const tecla = function (ev) { if (ev.key === 'Escape' && $capas.lastChild === velo && !document.querySelector('.visor')) cerrar(); };
    velo.addEventListener('mousedown', function (ev) { if (ev.target === velo) cerrar(); });
    document.addEventListener('keydown', tecla);
    velo.appendChild(typeof contenido === 'function' ? contenido(cerrar) : contenido);
    $capas.appendChild(velo);
    document.body.style.overflow = 'hidden';
    const foco = velo.querySelector('[data-foco]') || velo.querySelector('button, input, select');
    if (foco) foco.focus();
    return cerrar;
  }
  function modalChico(titulo, cuerpo) {
    return abrirModal(function (cerrar) {
      return h('div', { class: 'modal chico' },
        h('div', { class: 'modal-cab' }, h('h2', { style: 'margin:0' }, titulo), h('button', { class: 'btn chico x', onclick: cerrar, 'aria-label': 'Cerrar' }, '✕')),
        h('div', { class: 'modal-cuerpo' }, cuerpo(cerrar)));
    });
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
    const texto = btn.textContent;
    btn.disabled = true;
    btn.textContent = 'Un momento…';
    try { return await fn(); } finally { btn.disabled = false; btn.textContent = texto; }
  }

  /* ============================== sesión ============================== */
  function cerrarSesion(mensaje) {
    S.token = '';
    S.usuario = null;
    S.filas = new Map();
    S.archivos.forEach(function (a) { URL.revokeObjectURL(a.url); });
    S.archivos = new Map();
    S.cupos = S.stats = S.usuarios = S.panel = S.estadoReportes = null;
    S.plantillas = [];
    S.sincronizado = '';
    S.desde = '';
    guardarToken('');
    $capas.textContent = '';
    document.body.style.overflow = '';
    pintarAcceso(mensaje);
  }

  /** Dentro de SIC no hay pantalla de ingreso: si algo impide abrir el módulo, se explica y se ofrece reintentar o volver. */
  function pintarAvisoSIC(mensaje) {
    $app.appendChild(h('div', { class: 'acceso' }, h('div', { class: 'caja' },
      h('img', { src: 'icons/icon-192.png', alt: '' }), h('h1', null, 'Censos · Hospitales periféricos'),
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
      h('h1', null, 'Censos · Hospitales periféricos'),
      h('p', { class: 'sub' }, 'Estudios cardiológicos solicitados por la red'),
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
      const quien = h('p', { style: 'margin:0 0 14px;color:#51606f' }, 'Usuario: ' + S.usuario.usuario + ' · ' + (esAdmin() ? 'Administrador' : 'Médico'));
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
  function aObjeto(cols, arr) {
    const o = {};
    cols.forEach(function (c, i) { o[c] = arr[i] === undefined ? '' : arr[i]; });
    o.pN = PRIORIDADES.indexOf(o.prioridad) + 1 || 9;
    o.edadN = o.edad === '' ? -1 : Number(o.edad);
    o.busca = norm(o.nombre + ' ' + o.expediente + ' ' + o.hospital + ' ' + o.id);
    return o;
  }
  function integrarFila(cols, arr) { const o = aObjeto(cols, arr); S.filas.set(o.id, o); return o; }
  /** Marca como "posible repetida" el mismo paciente (hospital + expediente) con el mismo estudio en menos de 15 días. */
  function recalcularRepetidas() {
    const grupos = {};
    S.filas.forEach(function (f) {
      if (!f.expediente) return;
      const k = norm(f.hospital) + '|' + norm(f.expediente).replace(/\s/g, '') + '|' + f.estudio;
      (grupos[k] = grupos[k] || []).push(f);
    });
    S.repetidas = new Set();
    Object.keys(grupos).forEach(function (k) {
      const g = grupos[k];
      if (g.length < 2) return;
      g.sort(function (a, b) { return cmp(a.fecha, b.fecha); });
      for (let i = 1; i < g.length; i++) {
        if (diasEntre(g[i - 1].fecha, g[i].fecha) <= 14) { S.repetidas.add(g[i - 1].id); S.repetidas.add(g[i].id); }
      }
    });
  }
  function integrar(r) {
    r.filas.forEach(function (arr) { integrarFila(r.columnas, arr); });
    S.hoy = r.fecha;
    recalcularRepetidas();
  }
  /** Aplica la fila que devuelve el servidor después de un cambio. */
  function aplicarFila(r) {
    const o = integrarFila(r.columnas, r.fila);
    recalcularRepetidas();
    return o;
  }
  async function aplicarInicio() {
    const r = await api('inicio');
    S.usuario = r.usuario;
    S.medicos = r.medicos;
    S.motivos = r.motivos_no;
    S.config = r.config;
    S.hoy = r.fecha;
    S.plantillas = r.plantillas || [];
    S.estudiosConReporte = r.estudios_con_reporte || [];
    S.holterDesde = r.holter_desde || '';
    return r;
  }
  /** Trae del servidor los últimos días y todos los pendientes. Lo más antiguo ya cargado se conserva. */
  async function sincronizar(silencioso) {
    if (S.cargando || !S.token) return;
    S.cargando = true;
    if (!silencioso) pintar();
    try {
      const ventana = sumarDias(S.hoy || new Date().toISOString().slice(0, 10), -DIAS_INICIALES);
      const previa = S.adelanto && S.adelanto.desde <= ventana ? S.adelanto.lista : null;   // ya se pidió al abrir desde SIC
      S.adelanto = null;
      const r = await Promise.all(previa ? [null, previa] : [aplicarInicio(), api('solicitudes.listar', { desde: ventana, hasta: '9999-12-31', pendientes: true })]);
      const recibidos = new Set(r[1].filas.map(function (arr) { return arr[0]; }));
      const antiguas = new Map();
      let cambioAntiguo = false;
      S.filas.forEach(function (f, id) {
        if (f.fecha >= ventana) return;
        // Un pendiente antiguo que ya no llega fue cerrado desde otro dispositivo: hay que releerlo.
        if (f.estado === 'PENDIENTE' && !recibidos.has(id)) cambioAntiguo = true;
        antiguas.set(id, f);
      });
      S.filas = antiguas;
      integrar(r[1]);
      if (cambioAntiguo && S.desde) integrar(await api('solicitudes.listar', { desde: S.desde, hasta: sumarDias(ventana, -1) }));
      if (!S.desde || ventana < S.desde) S.desde = ventana;
      S.sincronizado = r[1].hora;
      S.errorCarga = '';
    } catch (e) {
      if (e.code !== 'SESION') S.errorCarga = e.message;
    }
    S.cargando = false;
    if (S.token && !(silencioso && (modalesAbiertos() || escribiendo()))) pintar();
  }
  function escribiendo() {
    const a = document.activeElement;
    return a && /^(INPUT|SELECT|TEXTAREA)$/.test(a.tagName) && $app.contains(a);
  }
  async function cargarAntiguos(desde) {
    if (S.desde && desde >= S.desde) return;
    const r = await api('solicitudes.listar', { desde: desde, hasta: S.desde ? sumarDias(S.desde, -1) : '9999-12-31' });
    integrar(r);
    S.desde = desde;
  }
  async function iniciar() {
    if (MARCO) {   // SIC ya entregó el acceso: los datos se piden a la vez que el inicio
      const desde = sumarDias(S.hoy || new Date().toISOString().slice(0, 10), -DIAS_INICIALES - 1);
      S.adelanto = { desde: desde, lista: api('solicitudes.listar', { desde: desde, hasta: '9999-12-31', pendientes: true }) };
      S.adelanto.lista.catch(function () { /* el error lo muestra sincronizar() */ });
    }
    try {
      await aplicarInicio();
    } catch (e) {
      if (e.code !== 'SESION') pintarAcceso(e.message);
      return;
    }
    if (S.usuario.debe_cambiar) { pintar(); return; }
    pintar();
    await sincronizar();
  }
  function filasArr() { return Array.from(S.filas.values()); }

  /* ============================== cupos ============================== */
  /** Cupos de un estudio en una fecha: los del día de la semana, salvo que esa fecha esté marcada sin cupos. */
  function cuposDia(fecha, estudio) {
    const c = S.config;
    if (!c) return { cupos: 0, cerrado: false, motivo: '' };
    const cierre = c.sin_cupo.filter(function (s) { return s.fecha === fecha && (s.estudio === 'TODOS' || s.estudio === estudio); })[0];
    if (cierre) return { cupos: 0, cerrado: true, motivo: cierre.motivo };
    return { cupos: Number((c.semana[diaSemana(fecha)] || {})[estudio] || 0), cerrado: false, motivo: '' };
  }
  /** Una cita ocupa cupo mientras está pendiente, si se realizó o si el paciente no se presentó. */
  function ocupa(f) {
    return !!f.cita_fecha && (f.estado === 'PENDIENTE' || f.estado === 'REALIZADO' || (f.estado === 'NO REALIZADO' && f.motivo_no === NO_ACUDIO));
  }
  function citasDe(fecha) { return filasArr().filter(function (f) { return f.cita_fecha === fecha; }); }
  function usados(fecha, estudio, excluirId) {
    let n = 0;
    S.filas.forEach(function (f) { if (f.cita_fecha === fecha && f.estudio === estudio && f.id !== excluirId && ocupa(f)) n++; });
    return n;
  }
  /** Resumen de un día: para un estudio o para todos. clase: libre | lleno | sin */
  function resumenDia(fecha, estudio) {
    const lista = estudio ? [estudio] : ESTUDIOS_CITA;
    let u = 0, c = 0, alguno = false;
    const det = lista.map(function (e) {
      const k = cuposDia(fecha, e), n = usados(fecha, e);
      u += n; c += k.cupos;
      if (n < k.cupos) alguno = true;
      return { estudio: e, usados: n, cupos: k.cupos, cerrado: k.cerrado, motivo: k.motivo };
    });
    const clase = c === 0 && u === 0 ? 'sin' : alguno ? 'libre' : 'lleno';
    return { usados: u, cupos: c, clase: clase, det: det };
  }
  function proximasLibres(estudio, desde, cuantas) {
    const out = [];
    for (let i = 0; i < 60 && out.length < cuantas; i++) {
      const d = sumarDias(desde, i);
      const k = cuposDia(d, estudio), n = usados(d, estudio);
      if (k.cupos > n) out.push({ fecha: d, libres: k.cupos - n });
    }
    return out;
  }

  /* ============================== marco general ============================== */
  function barra(titulo, sub, conVolver) {
    return h('header', { class: 'barra' }, h('div', { class: 'barra-int' },
      conVolver ? h('a', { class: 'btn-barra', href: '#/' }, '‹ Inicio') : h('img', { class: 'logo', src: 'icons/icon-192.png', alt: '' }),
      h('h1', null, titulo, sub ? h('small', null, sub) : null),
      h('button', { class: 'btn-barra no-imprimir', title: 'Actualizar datos', onclick: function () { S.cupos = S.stats = S.usuarios = S.estadoReportes = null; sincronizar(); } }, '↻', h('span', { class: 'txt' }, S.cargando ? ' Actualizando…' : ' Actualizar')),
      h('button', { class: 'btn-barra no-imprimir', onclick: menuCuenta, 'aria-label': 'Mi cuenta' }, S.usuario ? S.usuario.usuario : '')));
  }
  function ruta() { return location.hash.replace(/^#\/?/, '').split('/'); }

  function pintar() {
    if (!S.token || !S.usuario) { pintarAcceso(); return; }
    const y = window.scrollY;
    const activo = document.activeElement && $app.contains(document.activeElement) ? document.activeElement : null;
    const foco = activo && activo.id ? { id: activo.id, pos: activo.tagName === 'INPUT' && /^(text|search)$/.test(activo.type) ? activo.selectionStart : null } : null;
    $app.textContent = '';
    if (S.usuario.debe_cambiar) {
      $app.appendChild(h('div', { class: 'acceso' }, h('div', { class: 'caja' }, h('h1', { style: 'margin-bottom:14px' }, 'Cree su contraseña'),
        formularioClave(function () { iniciar(); }, true))));
      return;
    }
    const r = ruta();
    const main = h('main', { class: 'contenido' });
    let titulo = 'Censos · Hospitales periféricos', sub = S.hoy ? fechaLarga(S.hoy) : '', volver = true;
    if (S.errorCarga) main.appendChild(h('div', { class: 'aviso error', role: 'alert' }, S.errorCarga));
    if (r[0] === 'citas') { titulo = 'Asignación de citas'; vistaCitas(main); }
    else if (r[0] === 'agenda') { titulo = 'Agenda'; vistaAgenda(main, /^\d{4}-\d{2}-\d{2}$/.test(r[1] || '') ? r[1] : S.hoy); }
    else if (r[0] === 'pendientes') { titulo = 'Solicitudes pendientes'; vistaPendientes(main); }
    else if (r[0] === 'censo') { titulo = 'Censo'; sub = 'Todas las solicitudes'; vistaCenso(main); }
    else if (r[0] === 'manual') { titulo = 'Solicitud manual'; sub = 'Emergencias aceptadas en sobrecupo'; vistaManual(main); }
    else if (r[0] === 'holter') { titulo = 'Holter'; sub = 'Estudio, reporte y notificación'; vistaHolter(main); }
    else if (r[0] === 'estadisticas') { titulo = 'Estadísticas'; sub = ''; vistaEstadisticas(main); }
    else if (r[0] === 'cupos') { titulo = 'Control de cupos'; vistaCupos(main); }
    else if (r[0] === 'admin' && esAdmin()) { titulo = MARCO ? 'Médicos y ajustes' : 'Usuarios y médicos'; sub = ''; vistaAdmin(main); }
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
    const todas = filasArr();
    const pend = todas.filter(function (f) { return f.estado === 'PENDIENTE'; });
    const sinCita = pend.filter(function (f) { return !f.cita_fecha && f.estudio !== RM; });   // las resonancias se agendan en su módulo
    const conCita = pend.filter(function (f) { return f.cita_fecha && f.estudio !== RM; });
    const deHoy = todas.filter(function (f) { return f.cita_fecha === S.hoy && f.motivo_no !== NO_ACUDIRA; });
    const atendidas = deHoy.filter(function (f) { return f.estado !== 'PENDIENTE'; }).length;
    const recibidasHoy = todas.filter(function (f) { return f.fecha === S.hoy; }).length;
    const urg = pend.filter(function (f) { return f.prioridad === 'Urgencia'; }).length;
    const porRevisar = todas.filter(function (f) { return f.reporte_estado === 'POR REVISAR' || f.holter_estado === 'POR REVISAR'; }).length;
    const hg = gruposHolter();
    const holterAbiertos = new Set(hg.estudio.concat(hg.reporte, hg.notificar).map(function (f) { return f.id; })).size;
    const sinDatos = !S.sincronizado;
    const tarjeta = function (href, clase, nombre, cifra, cifraNota, nota) {
      return h('a', { class: 'modulo ' + clase, href: href }, h('div', { class: 'nombre' }, nombre),
        cifra !== null ? h('div', { class: 'cifra' }, sinDatos ? '–' : cifra, h('small', null, cifraNota)) : null,
        nota ? h('div', { class: 'nota' }, sinDatos ? '' : nota) : null);
    };
    agregar(main, [
      h('div', { class: 'saludo' }, h('h2', null, 'Hola, ' + S.usuario.nombre),
        h('span', null, S.sincronizado ? plural(recibidasHoy, 'solicitud recibida', 'solicitudes recibidas') + ' hoy · actualizado a las ' + S.sincronizado : 'Cargando solicitudes…')),
      porRevisar ? h('a', { class: 'aviso alerta aviso-enlace', href: '#/censo', onclick: function () {
        const u = uiCenso();
        Object.assign(u, { reporte: 'revisar', q: '', estudio: '', hosp: '', estado: '', prio: '', desde: S.desde || u.desde, hasta: S.hoy });
      } }, h('b', null, plural(porRevisar, 'reporte o estudio por revisar', 'reportes o estudios por revisar') + '.'),
        ' Se encontraron archivos que podrían corresponder a estas solicitudes, pero no coinciden todos los datos. Toque aquí para revisarlos.') : null,
      h('div', { class: 'modulos' },
        tarjeta('#/citas', 'principal', 'Asignación de citas', sinCita.length, sinCita.length === 1 ? 'por agendar' : 'por agendar',
          plural(conCita.length, 'solicitud agendada', 'solicitudes agendadas') + ' en espera'),
        tarjeta('#/agenda', '', 'Agenda de hoy', deHoy.length, deHoy.length === 1 ? 'cita hoy' : 'citas hoy',
          atendidas + ' marcadas · ' + (deHoy.length - atendidas) + ' por marcar'),
        tarjeta('#/pendientes', '', 'Solicitudes pendientes', pend.length, 'sin completar', plural(urg, 'urgencia', 'urgencias') + ' · ' + sinCita.length + ' sin cita'),
        tarjeta('#/holter', '', 'Holter', holterAbiertos, 'en seguimiento',
          hg.estudio.length + ' sin estudio · ' + hg.reporte.length + ' sin reporte · ' + hg.notificar.length + ' por notificar'),
        tarjeta('#/manual', 'manual', 'Solicitud manual', null, '', S.config && S.config.formulario && !S.config.formulario.activo
          ? 'El formulario está cerrado: ingrese aquí las emergencias que se aceptan en sobrecupo.'
          : 'Para emergencias en sobrecupo: escriba usted la solicitud.')),
      h('h3', { class: 'seccion-t' }, 'Gestión'),
      h('div', { class: 'modulos' },
        tarjeta('#/censo', 'util', 'Censo', null, '', 'Todas las solicitudes, con filtros y descarga'),
        tarjeta('#/estadisticas', 'util', 'Estadísticas', null, '', 'Por estudio, médico, edad, sexo, hospital, especialidad y prioridad'),
        tarjeta('#/cupos', 'util', 'Control de cupos', null, '', 'Cupos por día y estudio, fechas sin cupos y formulario'),
        esAdmin() ? tarjeta('#/admin', 'util', MARCO ? 'Médicos y ajustes' : 'Usuarios y médicos', null, '', (MARCO ? 'M' : 'Cuentas de acceso, m') + 'édicos, plantillas de comentario y censo de reportes') : null)
    ]);
  }

  /* ============================== tablas ============================== */
  const ORDENES = {
    fecha: ['Fecha de solicitud', function (a, b) { return cmp(a.fecha_hora, b.fecha_hora); }],
    prioridad: ['Prioridad', function (a, b) { return a.pN - b.pN || cmp(a.fecha_hora, b.fecha_hora); }],
    cita: ['Fecha de cita', function (a, b) { return cmp(a.cita_fecha || '9999', b.cita_fecha || '9999') || cmp(a.cita_hora, b.cita_hora) || a.pN - b.pN; }],
    hora: ['Hora', function (a, b) { return cmp(a.cita_hora, b.cita_hora) || a.pN - b.pN || a.nombre.localeCompare(b.nombre, 'es'); }],
    nombre: ['Nombre', function (a, b) { return a.nombre.localeCompare(b.nombre, 'es', { sensitivity: 'base' }); }],
    edad: ['Edad', function (a, b) { return a.edadN - b.edadN || cmp(a.fecha_hora, b.fecha_hora); }],
    hospital: ['Hospital', function (a, b) { return hospCorto(a.hospital).localeCompare(hospCorto(b.hospital), 'es') || cmp(a.fecha_hora, b.fecha_hora); }],
    estudio: ['Estudio', function (a, b) { return ESTUDIOS.indexOf(a.estudio) - ESTUDIOS.indexOf(b.estudio) || cmp(a.fecha_hora, b.fecha_hora); }]
  };
  function ui(llave, base) { if (!S.ui[llave]) S.ui[llave] = Object.assign({ q: '', limite: 150 }, base); return S.ui[llave]; }

  function controles(u, ordenes, extra) {
    const buscar = h('input', { type: 'search', id: 'buscar', placeholder: 'Nombre, expediente u hospital', value: u.q,
      oninput: function (ev) { u.q = ev.target.value; u.limite = 150; clearTimeout(buscar._t); buscar._t = setTimeout(function () { pintar(); }, 180); } });
    return h('div', { class: 'filtros no-imprimir' },
      h('div', { class: 'campo buscar' }, h('label', { for: 'buscar' }, 'Buscar'), buscar),
      extra || null,
      h('div', { class: 'campo chico' }, h('label', { for: 'orden' }, 'Ordenar por'),
        selector(ordenes.map(function (k) { return [k, ORDENES[k][0]]; }), u.orden, { id: 'orden', onchange: function (ev) { u.orden = ev.target.value; pintar(); } })),
      h('div', { class: 'campo', style: 'flex:0 0 auto' }, h('label', null, ' '),
        h('button', { class: 'btn', title: 'Invertir el orden', onclick: function () { u.dir = -u.dir; pintar(); } }, u.dir > 0 ? '↑ Ascendente' : '↓ Descendente')));
  }
  function filtroSelect(id, etiqueta, opciones, valor, alCambiar) {
    return h('div', { class: 'campo chico' }, h('label', { for: id }, etiqueta),
      selector(opciones, valor, { id: id, onchange: function (ev) { alCambiar(ev.target.value); pintar(); } }));
  }
  function opcionesHospital(filas) {
    const vistos = {};
    filas.forEach(function (f) { if (f.hospital) vistos[f.hospital] = true; });
    const lista = HOSPITALES.filter(function (x) { return vistos[x]; }).concat(Object.keys(vistos).filter(function (x) { return HOSPITALES.indexOf(x) < 0; }).sort());
    return [['', 'Todos']].concat(lista.map(function (x) { return [x, hospCorto(x)]; }));
  }
  function aplicar(filas, u) {
    const q = norm(u.q.trim());
    const palabras = q ? q.split(/\s+/) : [];
    let r = palabras.length ? filas.filter(function (f) { return palabras.every(function (p) { return f.busca.indexOf(p) >= 0; }); }) : filas.slice();
    r.sort(ORDENES[u.orden][1]);
    if (u.dir < 0) r.reverse();
    return r;
  }

  function selectorMarcado(f) {
    const actual = f.estado === 'REALIZADO' ? 'R|' + f.realizado_por : f.estado === 'NO REALIZADO' ? 'N|' + f.motivo_no : 'P|';
    const medicos = S.medicos.filter(function (m) { return m.activo || m.nombre === f.realizado_por; }).map(function (m) { return ['R|' + m.nombre, m.nombre]; });
    if (f.estado === 'REALIZADO' && !medicos.some(function (m) { return m[0] === actual; })) medicos.push([actual, f.realizado_por]);
    const motivos = S.motivos.map(function (m) { return ['N|' + m, m]; });
    if (f.estado === 'NO REALIZADO' && !motivos.some(function (m) { return m[0] === actual; })) motivos.push([actual, f.motivo_no]);
    return selector([['P|', 'Pendiente'], { grupo: 'Realizado por', opciones: medicos }, { grupo: 'No se realizó', opciones: motivos }], actual,
      { class: 'marcar ' + (f.estado === 'REALIZADO' ? 'hecho' : f.estado === 'NO REALIZADO' ? 'no' : 'pend'),
        'aria-label': 'Resultado de la solicitud de ' + f.nombre,
        onclick: function (ev) { ev.stopPropagation(); },
        onchange: function (ev) { marcar(f, ev.target.value, actual, ev.target); } });
  }

  async function marcar(f, valor, anterior, control, esDeshacer) {
    const tipo = { R: 'REALIZADO', N: 'NO_REALIZADO', P: 'PENDIENTE' }[valor.charAt(0)];
    if (control) control.disabled = true;
    try {
      const r = await api('solicitudes.marcar', { id: f.id, tipo: tipo, valor: valor.slice(2) });
      f = aplicarFila(r);
      const texto = tipo === 'REALIZADO' ? 'Realizado por ' + f.realizado_por : tipo === 'NO_REALIZADO' ? 'Cerrada: ' + f.motivo_no : 'Devuelta a pendientes';
      tostada(f.nombre + ' — ' + texto, esDeshacer ? null : { accion: { texto: 'Deshacer', fn: function () { marcar(f, anterior, valor, null, true); } } });
    } catch (e) {
      tostada(e.message, { error: true });
    }
    refrescarDetalle(f.id);
    pintar();
  }

  function chipPrioridad(f) { return h('span', { class: 'chip ' + (f.prioridad === 'Urgencia' ? 'urg' : f.prioridad ? 'dem' : 'gris') }, f.prioridad || '—'); }
  function chipEstado(f) {
    if (f.estado === 'REALIZADO') return h('span', { class: 'chip ok' }, 'Realizado');
    if (f.estado === 'NO REALIZADO') return h('span', { class: 'chip gris' }, f.motivo_no || 'No realizado');
    return h('span', { class: 'chip azul' }, 'Pendiente');
  }
  function edadCorta(f) {
    if (f.edad === '') return '—';
    if (f.edad === '0') {
      const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(f.fecha_nacimiento || '');
      if (m) { const meses = diasEntre(m[3] + '-' + m[2] + '-' + m[1], f.fecha) / 30.44; return Math.max(0, Math.floor(meses)) + ' m'; }
      return '< 1 a';
    }
    return f.edad + ' a';
  }
  function textoEspera(f) {
    const d = diasEntre(f.fecha, S.hoy);
    return d <= 0 ? 'recibida hoy' : d === 1 ? 'hace 1 día' : 'hace ' + d + ' días';
  }
  function textoCita(f) { return f.cita_fecha ? fechaMedia(f.cita_fecha) + ' · ' + hora12(f.cita_hora) : ''; }

  function celdaCita(f) {
    if (f.estado !== 'PENDIENTE') {
      return [chipEstado(f), f.cita_fecha ? h('div', { class: 'tenue', style: 'margin-top:3px' }, 'Cita: ' + textoCita(f)) : null];
    }
    const abierta = S.panel && S.panel.id === f.id;
    const alternar = function (ev) { ev.stopPropagation(); alternarPanel(f); };
    if (!f.cita_fecha) {
      return h('button', { class: 'btn suave btn-cita', 'aria-expanded': String(abierta), onclick: alternar }, 'Asignar cita', h('span', { class: 'fl' }, abierta ? ' ▲' : ' ▼'));
    }
    const pasada = f.cita_fecha < S.hoy;
    return [h('button', { class: 'btn btn-cita', 'aria-expanded': String(abierta), onclick: alternar, style: pasada ? 'border-color:#e3b5b0' : '' },
      textoCita(f), h('span', { class: 'fl' }, abierta ? ' ▲' : ' ▼')),
    h('div', { class: 'chips' },
      pasada ? h('span', { class: 'chip urg' }, 'Cita pasada sin marcar') : null,
      f.sobrecupo === 'SI' ? h('span', { class: 'chip alerta' }, 'Sobrecupo') : null,
      f.notificado ? h('span', { class: 'chip ok', title: 'Notificado: ' + f.notificado }, 'Notificado ✓') : h('span', { class: 'chip gris' }, 'Sin notificar'))];
  }
  function alternarPanel(f) {
    if (S.panel && S.panel.id === f.id) S.panel = null;
    else S.panel = nuevoEstadoPanel(f);
    pintar();
  }
  function nuevoEstadoPanel(f) {
    return { id: f.id, modo: f.cita_fecha ? 'opciones' : 'asignar', fecha: '', hora: (S.config && S.config.horas[f.estudio]) || '06:00', medico: '' };
  }

  const COLS = {
    cita: { t: 'Cita', clase: 'c-cita', celda: celdaCita },
    marcar: { t: 'Realizado por · reporte', clase: 'c-marcar', celda: celdaMarcar },
    solicitud: { t: 'Solicitud', orden: 'fecha', clase: 'nowrap', e: 'Solicitud', celda: function (f) {
      return [fechaHora(f.fecha_hora), f.estado === 'PENDIENTE' ? h('div', { class: 'tenue' }, textoEspera(f)) : null];
    } },
    hora: { t: 'Hora', orden: 'hora', clase: 'nowrap', e: 'Hora', celda: function (f) { return h('b', null, hora12(f.cita_hora)); } },
    prioridad: { t: 'Prioridad', orden: 'prioridad', celda: chipPrioridad },
    paciente: { t: 'Paciente', orden: 'nombre', clase: 'c-pac pac', celda: function (f) {
      return [h('b', null, f.nombre), h('span', { class: 'tenue' }, 'Exp. ' + (f.expediente || 's/d') + ' · ' + f.id),
        S.repetidas.has(f.id) ? h('span', { class: 'chip rep', style: 'margin-left:6px', title: 'Mismo paciente, hospital y estudio solicitados con menos de 15 días de diferencia' }, 'Posible repetida') : null,
        f.origen === ORIGEN_MANUAL ? h('span', { class: 'chip manual', style: 'margin-left:6px', title: f.notas || 'Ingresada a mano en la app' }, 'Manual') : null,
        chipVinculada(f)];
    } },
    edad: { t: 'Edad · sexo', orden: 'edad', clase: 'nowrap', e: 'Edad', celda: function (f) { return edadCorta(f) + (f.sexo ? ' · ' + f.sexo.charAt(0) : ''); } },
    hospital: { t: 'Hospital · especialidad', orden: 'hospital', clase: 'c-hosp', celda: function (f) {
      return [h('div', null, hospCorto(f.hospital)), h('span', { class: 'tenue' }, f.especialidad)];
    } },
    estudio: { t: 'Estudio', orden: 'estudio', e: 'Estudio', celda: function (f) { return f.estudio; } },
    citaTexto: { t: 'Cita', orden: 'cita', clase: 'nowrap', e: 'Cita', celda: function (f) {
      if (!f.cita_fecha) return h('span', { class: 'tenue' }, 'Sin cita');
      return [textoCita(f), f.cita_medico ? h('div', { class: 'tenue' }, f.cita_medico) : null,
        f.motivo_no === NO_ACUDIRA ? h('div', { class: 'tenue' }, 'cancelada') : null];
    } },
    medicoCita: { t: 'Médico', e: 'Médico', celda: function (f) { return f.cita_medico || '—'; } },
    seguimiento: { t: 'Seguimiento', clase: 'c-seg', e: 'Seguimiento', celda: celdaSeguimiento },
    notificar: { t: 'Enviar reporte', clase: 'c-marcar', celda: function (f) {
      return h('div', { class: 'marcar-caja' },
        h('button', { type: 'button', class: 'btn chico wa no-imprimir', onclick: function (ev) { ev.stopPropagation(); enviarReporte(f); } }, 'Enviar por WhatsApp'),
        h('button', { type: 'button', class: 'btn chico no-imprimir', onclick: function (ev) { ev.stopPropagation(); abrirDetalle(S.filas.get(f.id) || f, { ir: 'reporte' }); } }, 'Ver reporte'));
    } }
  };

  function tabla(filas, u, op) {
    const o = op || {};
    if (!filas.length) return h('div', { class: 'tabla-caja' }, h('div', { class: 'vacio' }, S.sincronizado ? (o.vacio || 'No hay solicitudes en este apartado.') : 'Cargando solicitudes…'));
    const visibles = filas.slice(0, u.limite);
    const cuerpo = h('tbody');
    visibles.forEach(function (f) {
      const plegable = o.plegable && f.estado === 'PENDIENTE';
      const abierta = plegable && S.panel && S.panel.id === f.id;
      cuerpo.appendChild(h('tr', { class: (f.estado === 'PENDIENTE' ? '' : 'cerrada') + (abierta ? ' abierta' : ''), tabindex: '0',
        onclick: function () { if (plegable) alternarPanel(f); else abrirDetalle(f); },
        onkeydown: function (ev) { if (ev.key === 'Enter' && ev.target.tagName === 'TR') { if (plegable) alternarPanel(f); else abrirDetalle(f); } } },
      o.columnas.map(function (k) { const c = COLS[k]; return h('td', { class: c.clase || null, 'data-e': c.e || null }, c.celda(f)); })));
      if (abierta) {
        cuerpo.appendChild(h('tr', { class: 'plegable' }, h('td', { colspan: String(o.columnas.length) },
          panelCita(f, S.panel, function (cerrar) { if (cerrar) S.panel = null; pintar(); }))));
      }
    });
    const col = function (k) {
      const c = COLS[k];
      const ord = c.orden && o.ordenes.indexOf(c.orden) >= 0 ? c.orden : null;
      return h('th', null, ord ? h('button', { title: 'Ordenar por ' + c.t.toLowerCase(), onclick: function () { if (u.orden === ord) u.dir = -u.dir; else { u.orden = ord; u.dir = 1; } pintar(); } },
        c.t + (u.orden === ord ? (u.dir > 0 ? ' ↑' : ' ↓') : '')) : c.t);
    };
    return h('div', { class: 'tabla-caja' },
      h('div', { class: 'tabla-scroll' }, h('table', { class: 'censo' }, h('thead', null, h('tr', null, o.columnas.map(col))), cuerpo)),
      h('div', { class: 'pie-tabla' }, h('span', null, 'Mostrando ' + visibles.length + ' de ' + plural(filas.length, 'solicitud', 'solicitudes')),
        filas.length > visibles.length ? h('button', { class: 'btn chico', onclick: function () { u.limite += 150; pintar(); } }, 'Mostrar más') : null));
  }

  /* ============================== panel de cita (plegable) ============================== */
  function mensajeCita(f) {
    return [NOMBRE_SERVICIO + ' – cita para estudio cardiológico',
      'Paciente: ' + f.nombre + ' (exp. ' + f.expediente + ')',
      'Hospital: ' + f.hospital,
      'Estudio: ' + f.estudio,
      'Fecha: ' + fechaLarga(f.cita_fecha),
      'Hora: ' + hora12(f.cita_hora) + (f.cita_medico ? ' · ' + f.cita_medico : ''),
      '',
      'Todo paciente hospitalizado debe acudir acompañado de médico y personal de enfermería. Si no podrá acudir con el paciente, favor de avisar con tiempo para reasignar el cupo.',
      'Solicitud ' + f.id].join('\n');
  }
  function enlaceWhatsApp(f) {
    // Números de El Salvador: 8 dígitos (se antepone 503). De otros países: guardados con "+código".
    const s = String(f.contacto || '');
    const num = s.charAt(0) === '+' ? s.slice(1).replace(/\D/g, '') : /^\d{8}$/.test(s) ? '503' + s : '';
    return num && f.cita_fecha ? 'https://wa.me/' + num + '?text=' + encodeURIComponent(mensajeCita(f)) : '';
  }
  async function marcarNotificado(f, valor, silencioso) {
    try {
      const r = await api('cita.notificado', { id: f.id, valor: valor });
      aplicarFila(r);
      if (!silencioso) tostada(valor ? 'Marcada como notificada.' : 'Se quitó la marca de notificada.');
    } catch (e) { tostada(e.message, { error: true }); }
    refrescarDetalle(f.id);
    if (!modalesAbiertos() || !silencioso) pintar();
  }
  function botonWhatsApp(f, clase) {
    const url = enlaceWhatsApp(f);
    if (!url) return null;
    return h('a', { class: 'btn wa ' + (clase || ''), href: url, target: '_blank', rel: 'noopener',
      onclick: function (ev) { ev.stopPropagation(); if (!f.notificado) marcarNotificado(f, true, true); } }, 'Notificar por WhatsApp');
  }

  /**
   * Panel para asignar, reprogramar o cancelar la cita. "st" guarda lo que se está editando
   * ({modo, fecha, hora, medico}) para que sobreviva a los repintados. alCambiar(cerrar) se llama al terminar.
   */
  function panelCita(f, st, alCambiar) {
    const caja = h('div', { class: 'panel-cita', onclick: function (ev) { ev.stopPropagation(); } });
    if (f.estudio === RM) {
      agregar(caja, [
        f.cita_fecha ? h('h4', null, 'Cita: ' + fechaLarga(f.cita_fecha) + ' · ' + hora12(f.cita_hora), f.sobrecupo === 'SI' ? h('span', { class: 'chip alerta' }, 'Sobrecupo') : null)
          : h('h4', null, f.estado === 'PENDIENTE' ? 'En revisión, sin cita' : 'No tuvo cita asignada'),
        f.cita_medico ? h('div', { class: 'linea' }, f.cita_medico) : null,
        f.cita_fecha ? h('div', { class: 'linea' }, f.notificado ? ['Notificado: ', h('b', null, f.notificado)] : 'Aún no se ha notificado al médico solicitante.') : null,
        h('div', { class: 'linea' }, 'Las resonancias se agendan en SIC, en el módulo Resonancia Magnética Cardiaca.'),
        MARCO ? h('div', { class: 'botones' }, h('a', { class: 'btn', href: '../rmc/#/pendientes' }, 'Abrir ese módulo')) : null]);
      return caja;
    }
    if (f.estado !== 'PENDIENTE') {
      agregar(caja, [h('div', { class: 'linea' }, 'La solicitud está cerrada (', chipEstado(f), '). Para agendarla de nuevo, primero devuélvala a pendientes.'),
        f.cita_fecha ? h('div', { class: 'linea' }, 'Última cita: ', h('b', null, fechaLarga(f.cita_fecha) + ' · ' + hora12(f.cita_hora))) : null]);
      return caja;
    }
    if (st.modo === 'opciones' && !f.cita_fecha) {
      agregar(caja, [h('div', { class: 'linea' }, 'Esta solicitud aún no tiene cita asignada (' + textoEspera(f) + ').'),
        h('div', { class: 'botones' }, h('button', { class: 'btn primario', onclick: function () { st.modo = 'asignar'; alCambiar(false); } }, 'Asignar cita'))]);
      return caja;
    }
    if (st.modo === 'opciones') {
      const pasada = f.cita_fecha < S.hoy;
      agregar(caja, [
        h('h4', null, 'Cita: ' + fechaLarga(f.cita_fecha) + ' · ' + hora12(f.cita_hora),
          f.sobrecupo === 'SI' ? h('span', { class: 'chip alerta' }, 'Sobrecupo') : null, pasada ? h('span', { class: 'chip urg' }, 'Ya pasó: marque el resultado') : null),
        h('div', { class: 'linea' }, f.estudio + (f.cita_medico ? ' · ' + f.cita_medico : '') + ' · ' + hospCorto(f.hospital)),
        h('div', { class: 'linea' }, f.notificado ? ['Notificado: ', h('b', null, f.notificado)]
          : ['Aún no se ha notificado al médico solicitante (', h('b', null, telefono(f.contacto) || 'sin número'), ').']),
        h('div', { class: 'botones' },
          botonWhatsApp(f),
          f.contacto ? h('a', { class: 'btn', href: 'tel:' + f.contacto, onclick: function (ev) { ev.stopPropagation(); } }, 'Llamar') : null,
          h('button', { class: 'btn', onclick: function (ev) { conBoton(ev.currentTarget, function () { return marcarNotificado(f, !f.notificado); }); } },
            f.notificado ? 'Quitar marca de notificado' : 'Marcar como notificado')),
        h('div', { class: 'botones' },
          h('button', { class: 'btn primario', onclick: function () { st.modo = 'asignar'; st.fecha = ''; st.hora = f.cita_hora; st.medico = f.cita_medico; alCambiar(false); } }, 'Reprogramar'),
          h('button', { class: 'btn peligro', onclick: function (ev) { noPodraAcudir(f, ev.currentTarget, alCambiar); } }, 'Paciente no podrá acudir'),
          h('button', { class: 'btn', onclick: function () { abrirDetalle(f); } }, 'Ver solicitud completa'))
      ]);
      return caja;
    }
    // Modo asignar / reprogramar
    const err = cajaError();
    const libres = proximasLibres(f.estudio, S.hoy, 6);
    const ocupacion = h('div', { class: 'ocupacion', 'aria-live': 'polite' });
    const fecha = h('input', { type: 'date', id: 'pc-fecha-' + f.id, min: S.hoy, value: st.fecha, onchange: function (ev) { st.fecha = ev.target.value; actualizar(); } });
    const hora = h('input', { type: 'time', id: 'pc-hora-' + f.id, value: st.hora, step: 300, onchange: function (ev) { st.hora = ev.target.value; } });
    const medicos = S.medicos.filter(function (m) { return m.activo || m.nombre === st.medico; }).map(function (m) { return [m.nombre, m.nombre]; });
    const medico = selector([['', 'Sin asignar']].concat(medicos), st.medico, { id: 'pc-medico-' + f.id, onchange: function (ev) { st.medico = ev.target.value; } });
    const chips = h('div', { class: 'fechas-libres' });
    const pintarChips = function () {
      chips.textContent = '';
      if (!libres.length) { chips.appendChild(h('span', { class: 'linea' }, 'No hay días con cupo libre en los próximos 60 días. Elija una fecha y asigne en sobrecupo.')); return; }
      libres.forEach(function (x) {
        const p = partes(x.fecha);
        chips.appendChild(h('button', { type: 'button', class: 'fecha-chip', 'aria-pressed': String(st.fecha === x.fecha),
          onclick: function () { st.fecha = x.fecha; fecha.value = x.fecha; actualizar(); } },
        (x.fecha === S.hoy ? 'Hoy ' : DIA_CORTO[diaSemana(x.fecha) - 1] + ' ') + p[2] + ' ' + MES_CORTO[p[1] - 1], h('small', null, plural(x.libres, 'libre', 'libres'))));
      });
    };
    const actualizar = function () {
      pintarChips();
      ocupacion.textContent = '';
      ocupacion.className = 'ocupacion';
      if (!st.fecha) { ocupacion.appendChild(document.createTextNode('Elija un día de la lista o escriba la fecha.')); return; }
      const k = cuposDia(st.fecha, f.estudio), n = usados(st.fecha, f.estudio, f.id);
      const horas = {};
      filasArr().forEach(function (x) { if (x.id !== f.id && x.cita_fecha === st.fecha && x.estudio === f.estudio && ocupa(x)) horas[x.cita_hora] = (horas[x.cita_hora] || 0) + 1; });
      const lista = Object.keys(horas).sort().map(function (x) { return hora12(x) + (horas[x] > 1 ? ' (' + horas[x] + ')' : ''); });
      ocupacion.classList.add(k.cupos === 0 && n === 0 ? 'sin' : n >= k.cupos ? 'lleno' : 'libre');
      agregar(ocupacion, [h('b', null, f.estudio + ', ' + fechaSinAnio(st.fecha) + ': '),
        k.cupos === 0 ? 'sin cupos ese día' + (k.motivo ? ' (' + k.motivo + ')' : '') + (n ? ' · ' + plural(n, 'cita en sobrecupo', 'citas en sobrecupo') : '')
          : n + ' de ' + k.cupos + ' cupos ocupados' + (n >= k.cupos ? ' — cupos completos' : ''),
        lista.length ? h('span', { class: 'horas' }, 'Horas ya agendadas: ' + lista.join(', ')) : null]);
    };
    const btn = h('button', { class: 'btn primario', onclick: function (ev) { guardarCita(f, st, ev.currentTarget, err, fecha, alCambiar); } }, f.cita_fecha ? 'Guardar nueva fecha' : 'Asignar cita');
    agregar(caja, [
      h('h4', null, (f.cita_fecha ? 'Reprogramar cita · ' : 'Asignar cita · ') + f.estudio, chipPrioridad(f)),
      f.cita_fecha ? h('div', { class: 'linea' }, 'Cita actual: ', h('b', null, fechaLarga(f.cita_fecha) + ' · ' + hora12(f.cita_hora)), '. Al guardar, ese cupo queda libre.') : null,
      h('div', null, h('div', { class: 'linea', style: 'margin-bottom:6px' }, 'Próximos días con cupo para ' + f.estudio + ':'), chips),
      h('div', { class: 'fila' },
        h('div', { class: 'campo corto' }, h('label', { for: 'pc-fecha-' + f.id }, 'Fecha'), fecha),
        h('div', { class: 'campo corto' }, h('label', { for: 'pc-hora-' + f.id }, 'Hora'), hora),
        h('div', { class: 'campo' }, h('label', { for: 'pc-medico-' + f.id }, 'Médico (opcional)'), medico)),
      ocupacion, err,
      h('div', { class: 'botones' }, btn,
        h('button', { class: 'btn', onclick: function () { st.modo = 'opciones'; alCambiar(!f.cita_fecha); } }, 'Cancelar'))
    ]);
    actualizar();
    return caja;
  }

  async function guardarCita(f, st, btn, err, inputFecha, alCambiar, sobrecupo) {
    err.textContent = '';
    if (!st.fecha) { mostrarError(err, new Error('Elija la fecha de la cita.')); inputFecha.focus(); return; }
    if (!/^\d{2}:\d{2}$/.test(st.hora || '')) { mostrarError(err, new Error('Escriba la hora de la cita.')); return; }
    if (st.fecha < S.hoy) { mostrarError(err, new Error('La fecha ya pasó.')); return; }
    if (!sobrecupo) {
      const k = cuposDia(st.fecha, f.estudio), n = usados(st.fecha, f.estudio, f.id);
      if (n >= k.cupos && !(await confirmarSobrecupo(f, st.fecha, n, k))) { inputFecha.focus(); return; }
      sobrecupo = n >= k.cupos;
    }
    try {
      const r = await conBoton(btn, function () { return api('cita.asignar', { id: f.id, fecha: st.fecha, hora: st.hora, medico: st.medico, sobrecupo: !!sobrecupo }); });
      const reprogramada = !!f.cita_fecha;
      f = aplicarFila(r);
      st.modo = 'opciones';
      tostada((reprogramada ? 'Cita reprogramada: ' : 'Cita asignada: ') + f.nombre + ', ' + textoCita(f) + (f.sobrecupo === 'SI' ? ' (sobrecupo)' : ''),
        enlaceWhatsApp(f) ? { accion: { texto: 'Notificar por WhatsApp', fn: function () { window.open(enlaceWhatsApp(f), '_blank', 'noopener'); marcarNotificado(f, true, true); } } } : null);
      refrescarDetalle(f.id);
      alCambiar(false);
    } catch (e) {
      if (e.code === 'SIN_CUPO' && e.datos) {
        // Otra persona ocupó el último cupo mientras tanto.
        if (await confirmarSobrecupo(f, st.fecha, e.datos.usados, { cupos: e.datos.cupos, motivo: e.datos.motivo })) guardarCita(f, st, btn, err, inputFecha, alCambiar, true);
        return;
      }
      mostrarError(err, e);
    }
  }
  function confirmarSobrecupo(f, fecha, n, k) {
    const texto = k.cupos === 0
      ? 'El ' + fechaLarga(fecha) + ' no tiene cupos de ' + f.estudio + (k.motivo ? ' (' + k.motivo + ')' : '') + (n ? ' y ya hay ' + plural(n, 'cita', 'citas') + ' en sobrecupo' : '') + '.'
      : 'El ' + fechaLarga(fecha) + ' ya tiene ' + n + ' de ' + k.cupos + ' cupos de ' + f.estudio + ' ocupados.';
    return preguntar('Se alcanzó el límite de cupos', [texto, '¿Desea asignar otra fecha o asignar en sobrecupo?'], 'Asignar en sobrecupo', 'Elegir otra fecha', 'alerta');
  }
  async function noPodraAcudir(f, btn, alCambiar) {
    const ok = await preguntar('Paciente no podrá acudir', ['¿Confirma que ' + f.nombre + ' no podrá acudir a su cita del ' + fechaLarga(f.cita_fecha) + '?',
      'La solicitud se cerrará como "No podrá acudir" y el cupo de ese día quedará libre para otro paciente.'], 'Sí, no podrá acudir', 'Volver', 'peligro');
    if (!ok) return;
    try {
      const r = await conBoton(btn, function () { return api('cita.no_acudira', { id: f.id }); });
      f = aplicarFila(r);
      if (S.panel && S.panel.id === f.id) S.panel = null;
      tostada(f.nombre + ': no podrá acudir. Cupo liberado.', { accion: { texto: 'Deshacer', fn: function () { marcar(f, 'P|', 'N|' + NO_ACUDIRA, null, true); } } });
      refrescarDetalle(f.id);
      alCambiar(true);
    } catch (e) { tostada(e.message, { error: true }); }
  }

  /* ============================== asignación de citas ============================== */
  function calendario(u) {
    const p = u.mes.split('-').map(Number);
    const primero = u.mes + '-01';
    const diasMes = new Date(Date.UTC(p[0], p[1], 0)).getUTCDate();
    const desfase = diaSemana(primero) - 1;
    const rejilla = h('div', { class: 'cal-rejilla', role: 'grid', 'aria-label': 'Calendario de citas' },
      LETRAS_DIA.map(function (l, i) { return h('div', { class: 'cal-dsem', title: NOMBRES_DIA[i] }, l); }));
    for (let i = 0; i < desfase; i++) rejilla.appendChild(h('div', { class: 'cal-dia vacio-mes' }));
    for (let d = 1; d <= diasMes; d++) {
      const fecha = u.mes + '-' + String(d).padStart(2, '0');
      const r = resumenDia(fecha, u.estudio);
      const pasado = fecha < S.hoy;
      const clases = ['cal-dia', r.clase, pasado ? 'pasado' : '', fecha === S.hoy ? 'hoy' : '', u.dia === fecha ? 'elegido' : '', !u.estudio ? 'con-det' : ''].join(' ');
      const det = !u.estudio ? h('div', { class: 'det' }, r.det.filter(function (x) { return x.cupos || x.usados; }).map(function (x) {
        return h('span', { class: x.usados >= x.cupos ? 'full' : '' }, CORTO[x.estudio] + ' ' + x.usados + '/' + x.cupos);
      })) : null;
      const etiqueta = fechaSinAnio(fecha) + ': ' + (r.cupos || r.usados ? r.usados + ' de ' + r.cupos + ' cupos ocupados' : 'sin cupos') +
        (u.estudio ? ' de ' + u.estudio : '') + (r.det.some(function (x) { return x.cerrado && x.motivo; }) ? ' (' + r.det.filter(function (x) { return x.motivo; })[0].motivo + ')' : '');
      rejilla.appendChild(h('button', { type: 'button', class: clases, 'aria-label': etiqueta, title: etiqueta, 'aria-pressed': String(u.dia === fecha),
        onclick: function () { u.dia = u.dia === fecha ? '' : fecha; pintar(); } },
      h('span', { class: 'n' }, d), det, h('span', { class: 'c' }, r.cupos || r.usados ? r.usados + '/' + r.cupos : '')));
    }
    const cambiarMes = async function (delta) {
      const n = new Date(Date.UTC(p[0], p[1] - 1 + delta, 1)).toISOString().slice(0, 7);
      u.mes = n;
      u.dia = '';
      const inicio = sumarDias(n + '-01', -7);
      if (S.desde && inicio < S.desde) {
        try { await cargarAntiguos(inicio); } catch (e) { tostada(e.message, { error: true }); }
      }
      pintar();
    };
    const filtros = h('div', { class: 'cal-filtros', role: 'group', 'aria-label': 'Estudio' },
      [['', 'Todos']].concat(ESTUDIOS_CITA.map(function (e) { return [e, CORTO[e]]; })).map(function (x) {
        return h('button', { type: 'button', class: 'cal-filtro', 'aria-pressed': String(u.estudio === x[0]), title: x[0] || 'Todos los estudios',
          onclick: function () { u.estudio = x[0]; pintar(); } }, x[1]);
      }));
    return h('section', { class: 'panel' },
      h('div', { class: 'cal-cab' },
        h('div', { class: 'cal-nav' },
          h('button', { class: 'btn', 'aria-label': 'Mes anterior', onclick: function () { cambiarMes(-1); } }, '‹'),
          h('h3', null, MESES[p[1] - 1] + ' ' + p[0]),
          h('button', { class: 'btn', 'aria-label': 'Mes siguiente', onclick: function () { cambiarMes(1); } }, '›')),
        u.mes !== S.hoy.slice(0, 7) ? h('button', { class: 'btn chico', onclick: function () { u.mes = S.hoy.slice(0, 7); u.dia = ''; pintar(); } }, 'Ir a hoy') : null,
        filtros),
      rejilla,
      h('div', { class: 'cal-leyenda' }, h('span', null, h('i', { class: 'libre' }), 'Hay cupos'), h('span', null, h('i', { class: 'lleno' }), 'Cupos completos'),
        h('span', null, h('i', { class: 'sin' }), 'Sin cupos'), h('span', null, 'Cifra: citas / cupos' + (u.estudio ? ' de ' + u.estudio : ' (todos los estudios)') + '. Toque un día para ver quién viene.')));
  }

  function detalleDia(u) {
    const fecha = u.dia;
    const r = resumenDia(fecha, '');
    const citas = citasDe(fecha).filter(function (f) { return !u.estudio || f.estudio === u.estudio; })
      .sort(function (a, b) { return (a.motivo_no === NO_ACUDIRA) - (b.motivo_no === NO_ACUDIRA) || ORDENES.hora[1](a, b); });
    return h('section', { class: 'panel dia-detalle' },
      h('div', { class: 'cab', style: 'margin-bottom:8px' }, h('h3', { style: 'margin:0;flex:1' }, 'Citas del ' + fechaLarga(fecha)),
        h('a', { class: 'btn chico', href: '#/agenda/' + fecha }, 'Abrir agenda de ese día'),
        h('button', { class: 'btn chico', 'aria-label': 'Cerrar', onclick: function () { u.dia = ''; pintar(); } }, '✕')),
      h('div', { class: 'resumen' }, r.det.map(function (x) {
        return h('span', { class: 'chip ' + (x.cupos === 0 && x.usados === 0 ? 'gris' : x.usados >= x.cupos ? 'urg' : 'dem') },
          x.estudio + ' ' + x.usados + '/' + x.cupos + (x.cerrado ? ' · ' + (x.motivo || 'sin cupos') : ''));
      })),
      citas.length ? h('ul', { class: 'lista-citas' }, citas.map(function (f) {
        return h('li', { class: f.motivo_no === NO_ACUDIRA ? 'cancelada' : '', tabindex: '0', onclick: function () { abrirDetalle(f); },
          onkeydown: function (ev) { if (ev.key === 'Enter') abrirDetalle(f); } },
        h('span', { class: 'hr' }, hora12(f.cita_hora)),
        h('span', null, h('b', null, f.nombre), h('span', { class: 'tenue' }, f.estudio + ' · ' + hospCorto(f.hospital) + (f.cita_medico ? ' · ' + f.cita_medico : ''))),
        f.estado === 'PENDIENTE' ? chipPrioridad(f) : chipEstado(f));
      })) : h('p', { style: 'margin:0;color:#51606f' }, 'No hay citas ' + (u.estudio ? 'de ' + u.estudio + ' ' : '') + 'para este día.'));
  }

  function vistaCitas(main) {
    const u = ui('citas', { mes: S.hoy.slice(0, 7), estudio: '', dia: '', tab: 'sin', orden: 'prioridad', dir: 1, fEstudio: '', fHosp: '' });
    const pend = filasArr().filter(function (f) { return f.estado === 'PENDIENTE' && f.estudio !== RM; });
    const rmSinCita = filasArr().filter(function (f) { return f.estado === 'PENDIENTE' && f.estudio === RM && !f.cita_fecha; }).length;
    // La fila que se está editando sigue visible aunque ya no corresponda a la pestaña (p. ej. recién agendada),
    // para que se pueda notificar en seguida. Sale de la lista al cerrar su panel.
    const abierta = function (f) { return S.panel && S.panel.id === f.id; };
    const grupos = {
      sin: pend.filter(function (f) { return !f.cita_fecha || abierta(f); }),
      con: pend.filter(function (f) { return f.cita_fecha || abierta(f); }),
      todas: filasArr().filter(function (f) { return f.estudio !== RM; })
    };
    const titulos = { sin: 'Por agendar', con: 'Agendadas', todas: 'Todas' };
    const cambiar = function (t) {
      u.tab = t;
      S.panel = null;
      u.limite = 150;
      if (t === 'sin') { u.orden = 'prioridad'; u.dir = 1; } else if (t === 'con') { u.orden = 'cita'; u.dir = 1; } else { u.orden = 'fecha'; u.dir = -1; }
      pintar();
    };
    const base = grupos[u.tab].filter(function (f) { return (!u.fEstudio || f.estudio === u.fEstudio) && (!u.fHosp || f.hospital === u.fHosp); });
    const ordenes = ['prioridad', 'fecha', 'cita', 'nombre', 'hospital', 'estudio'];
    agregar(main, [
      calendario(u),
      u.dia ? detalleDia(u) : null,
      h('div', { class: 'cab', style: 'margin-top:18px' }, h('h2', null, 'Solicitudes'),
        h('span', { class: 'estado-form' }, 'Toque la primera columna para asignar la cita, reprogramarla o avisar que el paciente no podrá acudir.')),
      rmSinCita ? h('div', { class: 'aviso info' }, plural(rmSinCita, 'resonancia magnética sin cita', 'resonancias magnéticas sin cita') + '. Se agendan en el módulo Resonancia Magnética Cardiaca. ',
        MARCO ? h('a', { href: '../rmc/#/pendientes' }, 'Abrir ese módulo') : null) : null,
      h('div', { class: 'pestanas', role: 'tablist' }, Object.keys(titulos).map(function (t) {
        return h('button', { class: 'pestana', role: 'tab', 'aria-selected': String(u.tab === t), onclick: function () { cambiar(t); } }, titulos[t], h('span', { class: 'n' }, grupos[t].length));
      })),
      controles(u, ordenes, [
        filtroSelect('ci-estudio', 'Estudio', [['', 'Todos']].concat(ESTUDIOS_CITA.map(function (e) { return [e, e]; })), u.fEstudio, function (v) { u.fEstudio = v; }),
        filtroSelect('ci-hosp', 'Hospital', opcionesHospital(grupos[u.tab]), u.fHosp, function (v) { u.fHosp = v; })]),
      tabla(aplicar(base, u), u, { plegable: true, ordenes: ordenes, columnas: ['cita', 'solicitud', 'prioridad', 'paciente', 'edad', 'hospital', 'estudio'],
        vacio: u.tab === 'sin' ? 'No hay solicitudes por agendar.' : u.tab === 'con' ? 'No hay solicitudes agendadas en espera.' : 'No hay solicitudes en el periodo cargado.' })
    ]);
  }

  /* ============================== agenda del día ============================== */
  function vistaAgenda(main, fecha) {
    const u = ui('agenda', { estudio: '' });
    if (S.desde && fecha < S.desde) {
      main.appendChild(h('div', { class: 'vacio' }, 'Cargando citas de ese día…'));
      cargarAntiguos(sumarDias(fecha, -7)).then(pintar).catch(function (e) { tostada(e.message, { error: true }); });
      return;
    }
    const r = resumenDia(fecha, '');
    const delDia = citasDe(fecha);
    const filas = delDia.filter(function (f) { return !u.estudio || f.estudio === u.estudio; })
      .sort(function (a, b) { return (a.motivo_no === NO_ACUDIRA) - (b.motivo_no === NO_ACUDIRA) || ORDENES.hora[1](a, b); });
    const activas = delDia.filter(function (f) { return f.motivo_no !== NO_ACUDIRA; });
    const pend = activas.filter(function (f) { return f.estado === 'PENDIENTE'; }).length;
    const ir = function (d) { location.hash = '#/agenda/' + d; };
    const esHoy = fecha === S.hoy;
    agregar(main, [
      h('div', { class: 'cab' },
        h('h2', null, esHoy ? 'Agenda de hoy' : 'Agenda del ' + fechaSinAnio(fecha), h('small', { style: 'display:block;font-size:14px;font-weight:500;color:#51606f;margin-top:4px' },
          fechaLarga(fecha) + ' · ' + plural(activas.length, 'cita', 'citas') + ' · ' + pend + ' por marcar')),
        h('div', { class: 'nav-dia no-imprimir' },
          h('button', { class: 'btn', 'aria-label': 'Día anterior', onclick: function () { ir(sumarDias(fecha, -1)); } }, '‹'),
          !esHoy ? h('button', { class: 'btn', onclick: function () { ir(S.hoy); } }, 'Hoy') : null,
          h('input', { type: 'date', 'aria-label': 'Ir a la fecha', value: fecha, onchange: function (ev) { if (ev.target.value) ir(ev.target.value); } }),
          h('button', { class: 'btn', 'aria-label': 'Día siguiente', onclick: function () { ir(sumarDias(fecha, 1)); } }, '›'),
          h('button', { class: 'btn', onclick: function () { window.print(); } }, 'Imprimir'))),
      // Una pestaña por estudio: citas del día / cupos (en rojo si hay sobrecupo).
      h('div', { class: 'pestanas pestanas-estudio no-imprimir', role: 'tablist' },
        h('button', { class: 'pestana', role: 'tab', 'aria-selected': String(!u.estudio), onclick: function () { u.estudio = ''; pintar(); } }, 'Todos', h('span', { class: 'n' }, activas.length)),
        r.det.map(function (x) {
          return h('button', { class: 'pestana', role: 'tab', 'aria-selected': String(u.estudio === x.estudio),
            title: x.estudio + ': ' + x.usados + ' citas de ' + x.cupos + ' cupos' + (x.cerrado ? ' · ' + (x.motivo || 'sin cupos') : ''),
            onclick: function () { u.estudio = x.estudio; pintar(); } },
          CORTO[x.estudio], h('span', { class: 'n' + (x.usados > x.cupos ? ' sobre' : '') }, x.usados + '/' + x.cupos));
        }),
        usados(fecha, RM) || u.estudio === RM ? h('button', { class: 'pestana', role: 'tab', 'aria-selected': String(u.estudio === RM), title: 'Resonancias de hospitales periféricos agendadas para este día',
          onclick: function () { u.estudio = RM; pintar(); } }, CORTO[RM], h('span', { class: 'n' }, usados(fecha, RM))) : null),
      u.estudio ? h('p', { class: 'solo-imprimir' }, 'Solo ' + u.estudio) : null,
      tabla(filas, { limite: 500, orden: 'hora', dir: 1 }, { ordenes: [], columnas: ['marcar', 'hora', 'prioridad', 'paciente', 'edad', 'hospital', 'estudio', 'medicoCita'],
        vacio: 'No hay citas ' + (u.estudio ? 'de ' + u.estudio + ' ' : '') + 'para este día.' }),
      h('p', { class: 'no-imprimir', style: 'color:#51606f;font-size:13.5px' }, 'Toque un paciente para ver la solicitud completa, con el EKG y la radiografía. Las citas canceladas ("No podrá acudir") aparecen al final, en gris.')
    ]);
  }

  /* ============================== pendientes ============================== */
  function vistaPendientes(main) {
    const u = ui('pendientes', { orden: 'fecha', dir: 1, cita: '', fEstudio: '', fHosp: '', fPrio: '' });
    const todas = filasArr().filter(function (f) { return f.estado === 'PENDIENTE'; });
    const base = todas.filter(function (f) {
      return (!u.cita || (u.cita === 'con') === !!f.cita_fecha) && (!u.fEstudio || f.estudio === u.fEstudio) && (!u.fHosp || f.hospital === u.fHosp) && (!u.fPrio || f.prioridad === u.fPrio);
    });
    const sinCita = todas.filter(function (f) { return !f.cita_fecha; }).length;
    const vencidas = todas.filter(function (f) { return f.cita_fecha && f.cita_fecha < S.hoy; }).length;
    const ordenes = ['fecha', 'prioridad', 'cita', 'nombre', 'edad', 'hospital', 'estudio'];
    agregar(main, [
      h('div', { class: 'cab' }, h('h2', null, plural(todas.length, 'solicitud pendiente', 'solicitudes pendientes')),
        h('span', { class: 'estado-form' }, sinCita + ' sin cita · ' + (todas.length - sinCita) + ' con cita' + (vencidas ? ' · ' + plural(vencidas, 'cita pasada sin marcar', 'citas pasadas sin marcar') : ''))),
      vencidas ? h('div', { class: 'aviso alerta' }, 'Hay ' + plural(vencidas, 'cita cuya fecha ya pasó', 'citas cuya fecha ya pasó') + ' y siguen pendientes. Márquelas como realizadas o "Paciente no acudió".') : null,
      controles(u, ordenes, [
        filtroSelect('pe-cita', 'Cita', [['', 'Todas'], ['sin', 'Sin cita'], ['con', 'Con cita']], u.cita, function (v) { u.cita = v; }),
        filtroSelect('pe-estudio', 'Estudio', [['', 'Todos']].concat(ESTUDIOS.map(function (e) { return [e, e]; })), u.fEstudio, function (v) { u.fEstudio = v; }),
        filtroSelect('pe-prio', 'Prioridad', [['', 'Todas']].concat(PRIORIDADES.map(function (e) { return [e, e]; })), u.fPrio, function (v) { u.fPrio = v; }),
        filtroSelect('pe-hosp', 'Hospital', opcionesHospital(todas), u.fHosp, function (v) { u.fHosp = v; })]),
      tabla(aplicar(base, u), u, { ordenes: ordenes, columnas: ['marcar', 'solicitud', 'prioridad', 'paciente', 'edad', 'hospital', 'estudio', 'citaTexto'],
        vacio: 'No hay solicitudes pendientes con estos filtros.' })
    ]);
  }

  /* ============================== Holter ============================== */
  // Seguimiento desde la actualización (HOLTER_DESDE del servidor); los anteriores solo aparecen en "Todas".
  function enSeguimiento(f) { const d = S.holterDesde || S.hoy; return f.fecha >= d || (!!f.cita_fecha && f.cita_fecha >= d); }
  function gruposHolter() {
    const todos = filasArr().filter(esHolter);
    const activos = todos.filter(function (f) { return f.estado !== 'NO REALIZADO' && enSeguimiento(f); });
    // El estudio se toma el día de la cita: cuenta como colocado si ya se marcó o si la cita es de hoy o antes.
    const colocado = function (f) { return f.estado === 'REALIZADO' || (f.estado === 'PENDIENTE' && !!f.cita_fecha && f.cita_fecha <= S.hoy); };
    return {
      estudio: activos.filter(function (f) { return colocado(f) && !estudioListo(f) && !f.reporte_notificado; }),
      reporte: activos.filter(function (f) { return colocado(f) && estudioListo(f) && !reporteListo(f); }),
      notificar: todos.filter(function (f) { return f.estado !== 'NO REALIZADO' && reporteListo(f) && !f.reporte_notificado; }),
      todas: todos
    };
  }
  function celdaSeguimiento(f) {
    const ch = function (clase, texto) { return h('span', { class: 'chip ' + clase }, texto); };
    const e = f.holter_estado;
    const est = !esHolter(f) ? null : !f.holter_estudio ? ch('gris', 'Sin estudio') : e === 'POR REVISAR' ? ch('alerta', 'Estudio por revisar')
      : e === 'EN PAPELERA' ? ch('gris', 'Estudio en papelera') : ch('ok', 'Estudio ✓' + (f.holter_equipo ? ' ' + f.holter_equipo : ''));
    const rep = !f.reporte ? ch('gris', 'Sin reporte') : f.reporte_estado === 'POR REVISAR' ? ch('alerta', 'Reporte por revisar') : ch('ok', 'Reporte ✓');
    const not = f.reporte_notificado ? ch('ok', 'Notificado ' + fechaCorta(f.reporte_notificado).slice(0, 5)) : null;
    let dias = null;
    if (f.cita_fecha && f.cita_fecha <= S.hoy && !f.reporte_notificado && f.estado !== 'NO REALIZADO') {
      const n = diasEntre(f.cita_fecha, S.hoy);
      dias = h('div', { class: 'tenue' + (n > 4 ? ' atraso' : ''), title: 'Toma de 24 h y lectura de hasta 72 h: más de 4 días es un atraso' },
        n === 0 ? 'Cita hoy' : 'Hace ' + plural(n, 'día', 'días') + ' de la cita');
    }
    return [h('div', { class: 'chips' }, est, rep, not), dias];
  }
  function vistaHolter(main) {
    const u = ui('holter', { tab: 'estudio', orden: 'cita', dir: 1, fHosp: '', fEstado: '' });
    const g = gruposHolter();
    const titulos = { estudio: 'Pendientes de cargar estudio', reporte: 'Pendientes de cargar reporte', notificar: 'Pendientes de notificar', todas: 'Todas las solicitudes' };
    const cortos = { estudio: 'Sin estudio', reporte: 'Sin reporte', notificar: 'Por notificar', todas: 'Todas' };
    const ayudas = {
      estudio: 'Holter colocados (marcados como realizados o con cita hasta hoy) que aún no tienen el estudio (.zip de Norav o .cmszip de BTL). Se buscan solos cada hora en la carpeta de Drive; si no aparece, use "+ Subir estudio" o búsquelo en el censo desde la solicitud.',
      reporte: 'Con el estudio cargado, falta el reporte en PDF. Los reportes de BTL y Norav se buscan solos cada hora en su carpeta; también se pueden subir.',
      notificar: 'Con el reporte listo: envíelo por WhatsApp al médico que solicitó el estudio y márquelo como notificado. ' + DIAS_PAPELERA + ' días después de notificar, el estudio se envía a la papelera de Drive (la copia queda en la PC).',
      todas: 'Todas las solicitudes de Holter cargadas en la app, con su seguimiento.'
    };
    const cambiar = function (t) {
      u.tab = t; u.limite = 150;
      if (t === 'todas') { u.orden = 'fecha'; u.dir = -1; } else { u.orden = 'cita'; u.dir = 1; }
      pintar();
    };
    const base = g[u.tab].filter(function (f) {
      if (u.fHosp && f.hospital !== u.fHosp) return false;
      if (u.tab !== 'todas' || !u.fEstado) return true;
      return u.fEstado === 'notificado' ? !!f.reporte_notificado : u.fEstado === 'papelera' ? f.holter_estado === 'EN PAPELERA' : f.estado === u.fEstado;
    });
    const atrasados = g.estudio.concat(g.reporte).filter(function (f) { return f.cita_fecha && diasEntre(f.cita_fecha, S.hoy) > 4; }).length;
    const ordenes = ['cita', 'fecha', 'nombre', 'hospital'];
    agregar(main, [
      h('div', { class: 'cab' }, h('h2', null, 'Seguimiento de Holter'),
        h('span', { class: 'estado-form' }, 'Toma de 24 h y lectura de hasta 72 h' + (S.holterDesde ? ' · seguimiento desde el ' + fechaCorta(S.holterDesde) : '') + '.')),
      atrasados ? h('div', { class: 'aviso alerta' }, plural(atrasados, 'Holter lleva', 'Holter llevan') + ' más de 4 días desde la cita sin estudio o sin reporte.') : null,
      h('div', { class: 'pestanas', role: 'tablist' }, Object.keys(titulos).map(function (t) {
        return h('button', { class: 'pestana', role: 'tab', 'aria-selected': String(u.tab === t), 'aria-label': titulos[t], onclick: function () { cambiar(t); } },
          h('span', { class: 'largo' }, titulos[t]), h('span', { class: 'corto' }, cortos[t]), h('span', { class: 'n' }, g[t].length));
      })),
      h('p', { class: 'ayuda-tab' }, ayudas[u.tab]),
      controles(u, ordenes, [
        filtroSelect('ho-hosp', 'Hospital', opcionesHospital(g[u.tab]), u.fHosp, function (v) { u.fHosp = v; }),
        u.tab === 'todas' ? filtroSelect('ho-estado', 'Estado', [['', 'Todos'], ['PENDIENTE', 'Pendiente'], ['REALIZADO', 'Realizado'], ['NO REALIZADO', 'No realizado'],
          ['notificado', 'Reporte notificado'], ['papelera', 'Estudio en papelera']], u.fEstado, function (v) { u.fEstado = v; }) : null].filter(Boolean)),
      tabla(aplicar(base, u), u, { ordenes: ordenes, columnas: [u.tab === 'notificar' ? 'notificar' : 'marcar', 'citaTexto', 'paciente', 'hospital', 'seguimiento'],
        vacio: { estudio: 'No hay Holter esperando el estudio.', reporte: 'No hay Holter esperando el reporte.', notificar: 'No hay reportes por notificar.', todas: 'No hay solicitudes de Holter en el periodo cargado.' }[u.tab] })
    ]);
  }

  /* ============================== detalle ============================== */
  async function obtenerArchivo(id, cual, n) {
    return descargarArchivo(id + '|' + cual + '|' + (n || 0), function () { return api('archivo', { id: id, cual: cual, n: n || 0 }); });
  }
  async function descargarArchivo(llave, pedir) {
    if (S.archivos.has(llave)) return S.archivos.get(llave);
    const d = await pedir();
    const bin = atob(d.b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const blob = new Blob([bytes], { type: d.tipo });
    const a = { url: URL.createObjectURL(blob), blob: blob, tipo: d.tipo, nombre: d.nombre };
    S.archivos.set(llave, a);
    if (S.archivos.size > 24) { const vieja = S.archivos.keys().next().value; soltarArchivo(S.archivos.get(vieja)); S.archivos.delete(vieja); }
    return a;
  }
  /* ---------- girar imágenes y PDF (los EKG que llegan de lado) ---------- */
  // El giro solo cambia cómo se ve en la app: el archivo guardado en Drive no se modifica.
  // Se recuerda mientras la página siga abierta, también al volver a abrir la misma solicitud.
  const GIROS = new Map();
  const MAX_PIXELES = 16000000;   // límite de los teléfonos para dibujar una imagen
  function soltarArchivo(a) {
    URL.revokeObjectURL(a.url);
    Object.keys(a.girados || {}).forEach(function (g) { a.girados[g].then(function (u) { URL.revokeObjectURL(u); }, function () { /* nada */ }); });
  }
  function urlGirada(a, grados) {
    if (!grados) return Promise.resolve(a.url);
    a.girados = a.girados || {};
    if (!a.girados[grados]) {
      a.girados[grados] = (a.tipo === 'application/pdf' ? pdfGirado(a, grados) : imagenGirada(a, grados))
        .catch(function (e) { delete a.girados[grados]; throw e; });
    }
    return a.girados[grados];
  }
  function imagenGirada(a, grados) {
    return new Promise(function (ok, mal) {
      const img = new Image();
      img.onload = function () {
        const w = img.naturalWidth, alto = img.naturalHeight;
        const esc = Math.min(1, Math.sqrt(MAX_PIXELES / (w * alto)));
        const ew = Math.round(w * esc), eh = Math.round(alto * esc);
        const lado = grados % 180 !== 0;
        const lienzo = document.createElement('canvas');
        lienzo.width = lado ? eh : ew;
        lienzo.height = lado ? ew : eh;
        const ctx = lienzo.getContext('2d');
        ctx.translate(lienzo.width / 2, lienzo.height / 2);
        ctx.rotate(grados * Math.PI / 180);
        ctx.drawImage(img, -ew / 2, -eh / 2, ew, eh);
        lienzo.toBlob(function (b) { if (b) ok(URL.createObjectURL(b)); else mal(new Error('No se pudo girar la imagen.')); },
          a.tipo === 'image/png' ? 'image/png' : 'image/jpeg', 0.92);
      };
      img.onerror = function () { mal(new Error('No se pudo girar la imagen.')); };
      img.src = a.url;
    });
  }
  async function pdfGirado(a, grados) {
    const L = await cargarPdfLib();
    let doc;
    try { doc = await L.PDFDocument.load(await bytesDe(a.blob), { ignoreEncryption: true }); } catch (e) { throw new Error('No se pudo girar este PDF: puede estar dañado o protegido.'); }
    doc.getPages().forEach(function (p) { p.setRotation(L.degrees((p.getRotation().angle + grados) % 360)); });
    return URL.createObjectURL(new Blob([await doc.save()], { type: 'application/pdf' }));
  }
  /** Botones ⟲ ⟳. Cada giro llama a aplicar(url, grados) con la versión girada del archivo. */
  function botonesGiro(llave, a, aplicar) {
    const aviso = h('span', { class: 'giro-aviso', 'aria-live': 'polite' });
    let turno = 0;
    const girar = function (delta) {
      const g = ((GIROS.get(llave) || 0) + delta + 360) % 360;
      if (g) GIROS.set(llave, g); else GIROS.delete(llave);
      const yo = ++turno;
      aviso.textContent = 'Girando…';
      urlGirada(a, g).then(function (url) { if (yo !== turno) return; aviso.textContent = ''; aplicar(url, g); })
        .catch(function (e) { if (yo !== turno) return; aviso.textContent = ''; tostada(e.message, { error: true }); });
    };
    const boton = function (texto, titulo, delta) {
      return h('button', { type: 'button', class: 'btn chico girar', title: titulo, 'aria-label': titulo,
        onclick: function (ev) { ev.stopPropagation(); girar(delta); } }, texto);
    };
    return h('span', { class: 'giro-btns' }, boton('⟲', 'Girar a la izquierda', -90), boton('⟳', 'Girar a la derecha', 90), aviso);
  }
  /** Imagen a pantalla completa. Con "giro", muestra también los botones para girarla. */
  function visor(url, giro) {
    const img = h('img', { src: url, class: 'ajustar', alt: 'Imagen ampliada' });
    const cerrarBtn = h('button', { type: 'button', class: 'btn cerrar' }, '✕ Cerrar');
    const barra = h('div', { class: 'visor-barra', onclick: function (ev) { if (ev.target !== cerrarBtn) ev.stopPropagation(); } },
      giro ? botonesGiro(giro.llave, giro.a, function (u, g) { img.src = u; giro.alGirar(u, g); }) : null, cerrarBtn);
    const v = h('div', { class: 'visor' }, barra, img);
    const cerrar = function () { v.remove(); document.removeEventListener('keydown', tecla, true); };
    const tecla = function (ev) { if (ev.key === 'Escape') { ev.stopPropagation(); cerrar(); } };
    img.addEventListener('click', function (ev) { ev.stopPropagation(); img.classList.toggle('ajustar'); v.style.cursor = img.classList.contains('ajustar') ? 'zoom-out' : 'zoom-in'; });
    v.addEventListener('click', cerrar);
    document.addEventListener('keydown', tecla, true);
    document.body.appendChild(v);
  }
  /** Muestra un archivo de la solicitud. Con "diferido", lo pide al servidor solo cuando el panel llega a la pantalla. */
  function panelArchivo(f, cual, titulo, n, diferido) {
    const lienzo = h('div', { class: 'lienzo' });
    const acciones = h('span', { class: 'acc' });
    if (!f[cual]) {
      lienzo.textContent = 'No se cargó este archivo.';
    } else if (diferido && 'IntersectionObserver' in window) {
      lienzo.textContent = 'Se carga al llegar aquí…';
      const vigia = new IntersectionObserver(function (vistos) {
        if (!vistos.some(function (x) { return x.isIntersecting; })) return;
        vigia.disconnect();
        cargarEnPanel(f, cual, titulo, n, lienzo, acciones);
      });
      vigia.observe(lienzo);
    } else {
      cargarEnPanel(f, cual, titulo, n, lienzo, acciones);
    }
    return h('div', { class: 'archivo' }, h('div', { class: 'tit' }, titulo, acciones), lienzo);
  }
  function cargarEnPanel(f, cual, titulo, n, lienzo, acciones) {
    lienzo.textContent = '';
    lienzo.appendChild(h('div', null, h('div', { class: 'giro' }), h('div', { style: 'margin-top:8px' }, 'Cargando…')));
    obtenerArchivo(f.id, cual, n).then(function (a) {
      lienzo.textContent = '';
      acciones.textContent = '';
      const llave = f.id + '|' + cual + '|' + (n || 0);
      const abrir = h('a', { class: 'btn chico', href: a.url, target: '_blank', rel: 'noopener' }, 'Abrir en otra pestaña');
      let actual = a.url, cuerpo = null;
      // Muestra la versión girada y hace que "Abrir en otra pestaña" la abra igual.
      const mostrar = function (url) { actual = url; abrir.href = url; if (cuerpo) cuerpo.src = url; };
      if (a.tipo === 'application/pdf') {
        if (navigator.pdfViewerEnabled) cuerpo = h('iframe', { src: a.url, title: titulo });
        else lienzo.textContent = 'Documento PDF. Use "Abrir en otra pestaña" para verlo.';
      } else {
        cuerpo = h('img', { src: a.url, alt: titulo, title: 'Clic para ampliar', onclick: function () { visor(actual, { llave: llave, a: a, alGirar: mostrar }); } });
      }
      if (cuerpo) lienzo.appendChild(cuerpo);
      agregar(acciones, [botonesGiro(llave, a, mostrar), abrir]);
      if (GIROS.get(llave)) urlGirada(a, GIROS.get(llave)).then(mostrar).catch(function () { GIROS.delete(llave); });
    }).catch(function (e) { lienzo.textContent = 'No se pudo cargar: ' + e.message; });
  }

  /* ---------- resonancia magnética cardiaca: documentos y orden para Radiología (versión 1.4) ---------- */
  const DOCS_RM = { rm_eco: 'Reporte de ecocardiograma', rm_tac: 'Reporte de TAC u otro estudio pertinente', rm_examenes: 'Exámenes de creatinina y hemograma',
    rm_identificacion: 'Hoja de identificación', rm_consentimiento: 'Consentimiento informado para administración de contraste',
    rm_orden: 'Orden de resonancia', rm_seguridad: 'Hoja de seguridad' };
  const REQUISITOS_RM = ['rm_identificacion', 'rm_consentimiento', 'rm_orden', 'rm_seguridad'];
  // Lo que lleva el PDF de "Descargar orden", en este orden.
  const ORDEN_RM = ['rm_identificacion', 'rm_examenes', 'rm_consentimiento', 'rm_seguridad', 'rm_orden'];
  /** Solicitud de resonancia hecha con el formulario 1.4 o posterior (las anteriores traían Rx y valores escritos). */
  function rmNueva(f) { return f.estudio === RM && ORDEN_RM.some(function (k) { return f[k]; }); }
  function minuscula(t) { return t.charAt(0).toLowerCase() + t.slice(1); }

  function archivosRM(f) {
    const paneles = [panelArchivo(f, 'ekg', 'Electrocardiograma')];
    if (f.rx || !rmNueva(f)) paneles.push(panelArchivo(f, 'rx', 'Rayos X de tórax'));
    ['rm_examenes', 'rm_eco', 'rm_tac'].forEach(function (k) { if (f[k]) paneles.push(panelArchivo(f, k, DOCS_RM[k], 0, true)); });
    const sinEnviar = rmNueva(f) ? ['rm_eco', 'rm_tac'].filter(function (k) { return !f[k]; }) : [];
    return [h('section', { class: 'todo archivos' }, paneles),
      sinEnviar.length ? h('p', { class: 'todo tenue nota-rm' }, (sinEnviar.length === 1 ? 'No se envió (es opcional): ' : 'No se enviaron (son opcionales): ') +
        sinEnviar.map(function (k) { return minuscula(DOCS_RM[k]); }).join(' y ') + '.') : null];
  }
  function requisitosRM(f) {
    if (!rmNueva(f)) return null;
    return h('section', { class: 'ficha todo' }, h('h3', null, 'Requisitos para Radiología'),
      h('div', { class: 'archivos' }, REQUISITOS_RM.map(function (k) { return panelArchivo(f, k, DOCS_RM[k], 0, true); })));
  }
  function seccionOrdenRM(f) {
    const hay = ORDEN_RM.filter(function (k) { return f[k]; });
    const faltan = ORDEN_RM.filter(function (k) { return !f[k]; });
    const err = cajaError();
    const btn = h('button', { class: 'btn primario', id: 'btn-orden-rm', disabled: !hay.length,
      onclick: function () { descargarOrdenRM(f, btn, err); } }, 'Descargar orden');
    return h('section', { class: 'ficha todo no-imprimir', id: 'seccion-orden-rm' }, h('h3', null, 'Orden para Radiología'),
      h('p', { class: 'tenue', style: 'margin:0 0 10px' }, 'Un solo PDF con la hoja de identificación, los exámenes, el consentimiento informado, la hoja de seguridad y la orden de resonancia, listo para imprimir.'),
      faltan.length ? h('div', { class: 'aviso alerta' }, 'Esta solicitud no tiene: ' + faltan.map(function (k) { return minuscula(DOCS_RM[k]); }).join(', ') + '.' +
        (hay.length ? ' El PDF llevará solo lo que hay.' : ' Se pidió con una versión anterior del formulario.')) : null,
      btn, err);
  }

  /** pdf-lib (licencia MIT) se carga solo la primera vez que se usa "Descargar orden". */
  let promesaPdfLib = null;
  function cargarPdfLib() {
    if (window.PDFLib) return Promise.resolve(window.PDFLib);
    if (!promesaPdfLib) {
      promesaPdfLib = new Promise(function (ok, mal) {
        const s = document.createElement('script');
        s.src = 'vendor/pdf-lib.min.js';
        s.onload = function () { if (window.PDFLib) ok(window.PDFLib); else mal(new Error('No se pudo preparar la herramienta para unir los documentos.')); };
        s.onerror = function () { promesaPdfLib = null; s.remove(); mal(new Error('No se pudo cargar la herramienta para unir los documentos. Revise su conexión e intente de nuevo.')); };
        document.head.appendChild(s);
      });
    }
    return promesaPdfLib;
  }
  function bytesDe(blob) {
    if (blob.arrayBuffer) return blob.arrayBuffer().then(function (b) { return new Uint8Array(b); });
    return new Promise(function (ok, mal) {
      const r = new FileReader();
      r.onload = function () { ok(new Uint8Array(r.result)); };
      r.onerror = function () { mal(new Error('No se pudo leer el archivo.')); };
      r.readAsArrayBuffer(blob);
    });
  }
  /** Une los documentos de la resonancia en un PDF: las fotos van en una hoja tamaño carta/A4 cada una; los PDF, con todas sus páginas. */
  async function descargarOrdenRM(f, btn, err) {
    err.textContent = '';
    const texto = btn.textContent;
    const docs = ORDEN_RM.filter(function (k) { return f[k]; });
    btn.disabled = true;
    try {
      btn.textContent = 'Preparando…';
      const L = await cargarPdfLib();
      const pdf = await L.PDFDocument.create();
      for (let i = 0; i < docs.length; i++) {
        const k = docs[i];
        btn.textContent = 'Uniendo ' + (i + 1) + ' de ' + docs.length + '…';
        const a = await obtenerArchivo(f.id, k);
        const bytes = await bytesDe(a.blob);
        try {
          if (a.tipo === 'application/pdf') {
            const origen = await L.PDFDocument.load(bytes, { ignoreEncryption: true });
            (await pdf.copyPages(origen, origen.getPageIndices())).forEach(function (pag) { pdf.addPage(pag); });
          } else {
            const img = a.tipo === 'image/png' ? await pdf.embedPng(bytes) : await pdf.embedJpg(bytes);
            const horizontal = img.width > img.height;
            const pag = pdf.addPage(horizontal ? [841.89, 595.28] : [595.28, 841.89]); // A4
            const margen = 24, ancho = pag.getWidth() - 2 * margen, alto = pag.getHeight() - 2 * margen;
            const esc = Math.min(ancho / img.width, alto / img.height);
            const w = img.width * esc, hh = img.height * esc;
            pag.drawImage(img, { x: (pag.getWidth() - w) / 2, y: (pag.getHeight() - hh) / 2, width: w, height: hh });
          }
        } catch (e) {
          throw new Error('No se pudo agregar "' + DOCS_RM[k] + '" al PDF. Ábralo en su panel y revise que no esté dañado o protegido con contraseña.');
        }
      }
      pdf.setTitle('Orden de resonancia magnética cardiaca · ' + f.nombre + ' · ' + f.id);
      pdf.setCreator('Censos · Hospitales periféricos · Cardiología');
      const salida = new Blob([await pdf.save()], { type: 'application/pdf' });
      const url = URL.createObjectURL(salida);
      // Sin tildes ni eñes en el nombre del archivo: algunos equipos no los aceptan al descargar.
      const nombre = f.nombre.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9 .,_-]+/g, ' ').replace(/\s+/g, ' ').trim();
      const enlace = h('a', { href: url, download: 'Orden RM - ' + nombre + ' - ' + f.id + '.pdf' });
      document.body.appendChild(enlace);
      enlace.click();
      enlace.remove();
      setTimeout(function () { URL.revokeObjectURL(url); }, 60000);
      tostada('Orden descargada (' + plural(pdf.getPageCount(), 'página', 'páginas') + ').');
    } catch (e) {
      mostrarError(err, e);
    } finally {
      btn.disabled = false;
      btn.textContent = texto;
    }
  }
  /* ---------- evaluación para trasplante renal y su ecocardiograma ---------- */
  /** En la evaluación: cómo va el eco previo. En el eco: para qué es. */
  function chipVinculada(f) {
    if (!f.vinculada) return null;
    if (f.estudio === TRASPLANTE) {
      const e = S.filas.get(f.vinculada);
      const como = !e ? f.vinculada : e.estado === 'REALIZADO' ? 'realizado' : e.estado === 'NO REALIZADO' ? 'no realizado' : e.cita_fecha ? 'cita ' + fechaCorta(e.cita_fecha).slice(0, 5) : 'sin cita';
      return h('span', { class: 'chip ' + (e && e.estado === 'REALIZADO' ? 'ok' : 'azul'), style: 'margin-left:6px', title: 'Ecocardiograma previo: solicitud ' + f.vinculada }, 'Eco previo: ' + como);
    }
    return h('span', { class: 'chip azul', style: 'margin-left:6px', title: 'Generada con la evaluación para trasplante renal ' + f.vinculada }, 'Para pretrasplante');
  }
  function enlaceVinculada(f, cerrar) {
    if (!f.vinculada) return null;
    const otra = S.filas.get(f.vinculada);
    const texto = f.estudio === TRASPLANTE ? 'Eco previo: ' + f.vinculada : 'Eco para la evaluación de trasplante renal ' + f.vinculada;
    if (!otra) return h('span', { class: 'chip azul' }, texto);
    return h('button', { type: 'button', class: 'chip azul enlace', title: 'Abrir la solicitud vinculada',
      onclick: function () { cerrar(); setTimeout(function () { abrirDetalle(S.filas.get(otra.id) || otra); }, 0); } }, texto + ' ›');
  }
  function botonesOtros(f) {
    const n = Number(f.otros || 0);
    if (!n) return null;
    return h('section', { class: 'ficha todo' }, h('h3', null, 'Otros estudios y reportes (hoja anterior)'),
      h('div', { style: 'display:flex;gap:8px;flex-wrap:wrap' }, Array.from({ length: n }, function (x, i) {
        return h('button', { class: 'btn chico', onclick: async function (ev) {
          try {
            const a = await conBoton(ev.currentTarget, function () { return obtenerArchivo(f.id, 'otros', i); });
            const llave = f.id + '|otros|' + i;
            if (/^image\//.test(a.tipo)) visor(await urlGirada(a, GIROS.get(llave) || 0).catch(function () { return a.url; }), { llave: llave, a: a, alGirar: function () { /* solo en pantalla completa */ } });
            else window.open(a.url, '_blank', 'noopener');
          } catch (e) { tostada(e.message, { error: true }); }
        } }, 'Archivo ' + (i + 1));
      })));
  }
  /* ============================== reporte y estudio Holter ============================== */
  const MAX_REPORTE = 8 * 1024 * 1024;
  const MAX_ESTUDIO = 1024 * 1024 * 1024;
  const TEXTO_ARCHIVO = { 'AUTOMÁTICO': 'Vinculado automáticamente', 'CONFIRMADO': 'Confirmado', 'CARGADO': 'Cargado a mano', 'POR REVISAR': 'Por revisar',
    'EN PAPELERA': 'En la papelera de Drive' };
  // Lo que cambia entre el reporte (PDF o foto) y el estudio Holter (.zip / .cmszip).
  const TIPOS = {
    reporte: { url: 'reporte', estado: 'reporte_estado', info: 'reporte_info', nombre: 'reporte', Nombre: 'Reporte', seccion: 'seccion-reporte' },
    estudio: { url: 'holter_estudio', estado: 'holter_estado', info: 'holter_info', nombre: 'estudio', Nombre: 'Estudio', seccion: 'seccion-estudio' }
  };
  function conCensoReportes(f) { return S.estudiosConReporte.indexOf(f.estudio) >= 0; }
  function esHolter(f) { return f.estudio === HOLTER; }
  function reporteListo(f) { return !!f.reporte && f.reporte_estado !== 'POR REVISAR'; }
  function estudioListo(f) { return !!f.holter_estudio && f.holter_estado !== 'POR REVISAR'; }
  function textoEquipo(e) { return e === 'BTL' ? 'BTL (.cmszip)' : e === 'Norav' ? 'Norav (.zip)' : ''; }
  /** Quita de la memoria el archivo descargado (el reporte cambió). */
  function olvidarArchivo(llave) {
    Array.from(S.archivos.keys()).forEach(function (k) {
      if (k.indexOf(llave) === 0) { URL.revokeObjectURL(S.archivos.get(k).url); S.archivos.delete(k); }
    });
  }
  function chipArchivo(f, tipo) {
    const T = TIPOS[tipo || 'reporte'];
    if (!f[T.url]) return null;
    const e = f[T.estado];
    return h('span', { class: 'chip ' + (e === 'POR REVISAR' ? 'alerta' : e === 'EN PAPELERA' ? 'gris' : 'ok') },
      (tipo === 'estudio' && e !== 'EN PAPELERA' ? 'Estudio ' : '') + (TEXTO_ARCHIVO[e] || 'Con ' + T.nombre).replace(/^Confirmado$/, tipo === 'estudio' ? 'confirmado' : 'Reporte confirmado'));
  }
  /** Botón junto a "Realizado por": subir el reporte, verlo o revisarlo. */
  function botonReporte(f) {
    if (f.reporte) {
      const revisar = f.reporte_estado === 'POR REVISAR';
      return h('button', { type: 'button', class: 'btn chico btn-rep no-imprimir ' + (revisar ? 'revisar' : 'con'),
        title: revisar ? 'Se encontró un reporte que podría ser de este paciente. Revíselo y confírmelo.' : TEXTO_ARCHIVO[f.reporte_estado] || 'Ver el reporte',
        onclick: function (ev) { ev.stopPropagation(); abrirDetalle(S.filas.get(f.id) || f, { ir: 'reporte' }); } }, revisar ? 'Revisar reporte' : 'Ver reporte ✓');
    }
    if (f.estado === 'NO REALIZADO') return null;
    return h('button', { type: 'button', class: 'btn chico btn-rep sin no-imprimir',
      title: 'Subir una foto o un PDF del reporte' + (conCensoReportes(f) ? '. El reporte también se busca solo cada hora en la carpeta de Drive.' : ''),
      onclick: function (ev) { ev.stopPropagation(); elegirArchivoReporte(f, ev.currentTarget); } }, '+ Subir reporte');
  }
  /** En los Holter, además: subir el estudio (.zip de Norav o .cmszip de BTL), verlo o revisarlo. */
  function botonEstudio(f) {
    if (!esHolter(f)) return null;
    if (f.holter_estudio) {
      const e = f.holter_estado;
      return h('button', { type: 'button', class: 'btn chico btn-rep no-imprimir ' + (e === 'POR REVISAR' ? 'revisar' : e === 'EN PAPELERA' ? 'papelera' : 'con'),
        title: e === 'POR REVISAR' ? 'Se encontró un estudio que podría ser de este paciente. Revíselo y confírmelo.' : f.holter_info || '',
        onclick: function (ev) { ev.stopPropagation(); abrirDetalle(S.filas.get(f.id) || f, { ir: 'estudio' }); } },
      e === 'POR REVISAR' ? 'Revisar estudio' : e === 'EN PAPELERA' ? 'Estudio en papelera' : 'Estudio ✓' + (f.holter_equipo ? ' ' + f.holter_equipo : ''));
    }
    if (f.estado === 'NO REALIZADO') return null;
    return h('button', { type: 'button', class: 'btn chico btn-rep sin no-imprimir', title: 'Subir el estudio (.zip de Norav o .cmszip de BTL). También se busca solo cada hora en la carpeta de Drive.',
      onclick: function (ev) { ev.stopPropagation(); elegirArchivoEstudio(f); } }, '+ Subir estudio');
  }
  function celdaMarcar(f) { return h('div', { class: 'marcar-caja' }, selectorMarcado(f), botonReporte(f), botonEstudio(f)); }

  function elegirArchivo(accept, fn) {
    const input = h('input', { type: 'file', accept: accept, style: 'display:none' });
    input.addEventListener('change', function () {
      const archivo = input.files && input.files[0];
      input.remove();
      if (archivo) fn(archivo);
    });
    document.body.appendChild(input);
    input.click();
  }
  function elegirArchivoReporte(f, btn) { elegirArchivo('image/*,application/pdf,.pdf', function (a) { subirReporte(f, a, btn); }); }
  function elegirArchivoEstudio(f) { elegirArchivo('.zip,.cmszip', function (a) { subirEstudio(f, a); }); }

  /** PDF tal cual; las fotos se reducen (máx. 2400 px, JPG) para que suban rápido con mala conexión. */
  async function prepararReporte(archivo) {
    const ext = (String(archivo.name || '').split('.').pop() || '').toLowerCase();
    if (archivo.type === 'application/pdf' || ext === 'pdf') {
      if (archivo.size > MAX_REPORTE) throw new Error('El PDF pesa más de 8 MB.');
      return archivo;
    }
    if (!/^image\//.test(archivo.type) && ['jpg', 'jpeg', 'png'].indexOf(ext) < 0) throw new Error('Use una foto (JPG o PNG) o un PDF.');
    const url = URL.createObjectURL(archivo);
    try {
      const img = await new Promise(function (ok, mal) {
        const i = new Image();
        i.onload = function () { ok(i); };
        i.onerror = function () { mal(new Error('No se pudo abrir la imagen. Pruebe con otra foto o con un PDF.')); };
        i.src = url;
      });
      const escala = Math.min(1, 2400 / Math.max(img.naturalWidth, img.naturalHeight));
      if (/^image\/(jpeg|png)$/.test(archivo.type) && escala === 1 && archivo.size <= 900 * 1024) return archivo;
      const c = document.createElement('canvas');
      c.width = Math.round(img.naturalWidth * escala);
      c.height = Math.round(img.naturalHeight * escala);
      const g = c.getContext('2d');
      g.fillStyle = '#fff';
      g.fillRect(0, 0, c.width, c.height);
      g.drawImage(img, 0, 0, c.width, c.height);
      const b = await new Promise(function (ok) { c.toBlob(ok, 'image/jpeg', 0.88); });
      if (!b) throw new Error('No se pudo preparar la imagen.');
      if (b.size > MAX_REPORTE) throw new Error('La imagen pesa más de 8 MB.');
      return b;
    } finally { URL.revokeObjectURL(url); }
  }
  function aBase64(blob) {
    return new Promise(function (ok, mal) {
      const r = new FileReader();
      r.onload = function () { ok(String(r.result).split(',')[1] || ''); };
      r.onerror = function () { mal(new Error('No se pudo leer el archivo.')); };
      r.readAsDataURL(blob);
    });
  }
  async function subirReporte(f, archivo, btn) {
    if (f.reporte && !(await preguntar('¿Reemplazar el reporte?', 'Esta solicitud ya tiene un reporte. El archivo nuevo lo reemplazará.', 'Sí, reemplazar', 'Cancelar'))) return;
    const trabajo = async function () {
      const blob = await prepararReporte(archivo);
      const r = await api('reporte.subir', { id: f.id, archivo: { b64: await aBase64(blob) } });
      olvidarArchivo(f.id + '|reporte|');
      return aplicarFila(r);
    };
    try {
      const x = btn && btn.isConnected ? await conBoton(btn, trabajo) : await trabajo();
      tostada('Reporte cargado · ' + x.nombre);
    } catch (e) { tostada(e.message, { error: true }); }
    refrescarDetalle(f.id);
    pintar();
  }

  /** Sube el estudio Holter por partes de 8 MB directo a Drive, con barra de avance; reintenta una parte si se corta la red. */
  async function subirEstudio(f, archivo) {
    if (!/\.(zip|cmszip)$/i.test(archivo.name || '')) { tostada('El estudio debe ser un archivo .zip (Norav) o .cmszip (BTL).', { error: true }); return; }
    if (archivo.size > MAX_ESTUDIO) { tostada('El estudio pesa más de 1 GB.', { error: true }); return; }
    if (!archivo.size) { tostada('El archivo está vacío.', { error: true }); return; }
    if (f.holter_estudio && f.holter_estado !== 'EN PAPELERA' && !(await preguntar('¿Reemplazar el estudio?', 'Esta solicitud ya tiene un estudio. El archivo nuevo lo reemplazará.', 'Sí, reemplazar', 'Cancelar'))) return;
    let cancelado = false, terminado = false;
    const barra = h('div', { class: 'progreso-barra' }, h('span'));
    const texto = h('div', { class: 'tenue', style: 'margin-top:8px' }, 'Preparando…');
    const err = cajaError();
    const mb = function (n) { return (n / 1048576).toFixed(1).replace('.', ',') + ' MB'; };
    const avance = function (n) {
      barra.firstChild.style.width = Math.round(100 * n / archivo.size) + '%';
      texto.textContent = mb(n) + ' de ' + mb(archivo.size) + ' (' + Math.round(100 * n / archivo.size) + ' %)';
    };
    const salir = function (e) { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', salir);
    let cerrarModal;
    abrirModal(function (cerrar) {
      cerrarModal = cerrar;
      return h('div', { class: 'modal chico' }, h('div', { class: 'modal-cab' }, h('h2', null, 'Subiendo estudio Holter')),
        h('div', { class: 'modal-cuerpo' }, h('div', { class: 'todo' },
          h('p', { style: 'margin:0 0 10px' }, h('b', null, archivo.name), h('br'), f.nombre + ' · ' + textoEquipo(/\.cmszip$/i.test(archivo.name) ? 'BTL' : 'Norav')),
          barra, texto, err,
          h('p', { class: 'tenue', style: 'font-size:13px' }, 'No cierre esta ventana hasta que termine. Con una conexión lenta puede tardar varios minutos.'),
          h('button', { type: 'button', class: 'btn', onclick: function () { cancelado = true; cerrar(); } }, 'Cancelar'))));
    }, { antesDeCerrar: function () { return terminado || cancelado || preguntar('¿Cancelar la subida?', 'El estudio quedará sin subir.', 'Sí, cancelar', 'Seguir subiendo', 'peligro').then(function (ok) { if (ok) cancelado = true; return ok; }); } });
    try {
      const ini = await api('estudio.subir.iniciar', { id: f.id, nombre: archivo.name, tamano: archivo.size });
      let inicio = 0, final = null;
      avance(0);
      while (!final) {
        if (cancelado) throw Object.assign(new Error('Subida cancelada.'), { code: 'CANCELADA' });
        const b64 = await aBase64(archivo.slice(inicio, inicio + ini.parte));
        let r, intentos = 0;
        for (;;) {
          try { r = await api('estudio.subir.parte', { subida: ini.subida, inicio: inicio, b64: b64 }); break; } catch (e) {
            if ((e.code === 'RED' || e.code === 'OCUPADO') && ++intentos <= 4 && !cancelado) {
              texto.textContent = 'Se cortó la conexión; reintentando (' + intentos + ' de 4)…';
              await new Promise(function (ok) { setTimeout(ok, 3000 * intentos); });
              continue;
            }
            throw e;
          }
        }
        if (r.completo) final = r; else { inicio = r.recibido; avance(inicio); }
      }
      terminado = true;
      const x = aplicarFila(final);
      cerrarModal();
      tostada('Estudio cargado · ' + x.nombre);
    } catch (e) {
      terminado = true;
      if (e.code !== 'CANCELADA') { mostrarError(err, e); texto.textContent = 'La subida no se completó.'; } else if (cerrarModal) cerrarModal();
    } finally {
      window.removeEventListener('beforeunload', salir);
    }
    refrescarDetalle(f.id);
    pintar();
  }

  async function accionArchivo(f, accion, btn, mensaje, tipo, datos) {
    try {
      const r = await conBoton(btn, function () { return api(accion, Object.assign({ id: f.id, tipo: tipo || 'reporte' }, datos || {})); });
      if (accion !== 'reporte.confirmar' && accion !== 'reporte.notificar') olvidarArchivo(f.id + '|reporte|');
      aplicarFila(r);
      tostada(mensaje);
    } catch (e) { tostada(e.message, { error: true }); }
    refrescarDetalle(f.id);
    pintar();
  }
  function botonChico(texto, clase, fn) { return h('button', { type: 'button', class: 'btn chico ' + (clase || ''), onclick: function (ev) { fn(ev.currentTarget); } }, texto); }

  /** Contenido de la sección "Reporte del estudio" en el detalle. */
  function pintarReporte(caja, f) {
    caja.textContent = '';
    const censo = conCensoReportes(f);
    const subir = botonChico(f.reporte ? 'Reemplazar (subir foto o PDF)' : 'Subir foto o PDF', f.reporte ? '' : 'oscuro', function (b) { elegirArchivoReporte(f, b); });
    const buscar = censo ? botonChico(f.reporte ? 'Elegir otro del censo' : 'Buscar en el censo de reportes', '', function () { elegirDelCenso(f, 'reporte'); }) : null;
    if (!f.reporte) {
      agregar(caja, [
        h('p', { class: 'tenue', style: 'margin:0 0 6px' }, 'Sin reporte.' + (censo ? ' El reporte se busca automáticamente cada hora (7:00 a. m. a 3:59 p. m.) en la carpeta de Drive. También puede buscarlo en el censo o subir una foto o un PDF.' : '')),
        f.reporte_info ? h('p', { class: 'tenue', style: 'margin:0 0 10px' }, f.reporte_info) : null,
        h('div', { class: 'acciones-rep' }, subir, buscar)]);
      return;
    }
    const revisar = f.reporte_estado === 'POR REVISAR';
    const vistaRep = panelArchivo(f, 'reporte', 'Reporte');
    vistaRep.classList.add('reporte');
    agregar(caja, [
      h('div', { class: 'linea-rep' }, chipArchivo(f, 'reporte'), f.reporte_info ? h('span', { class: 'tenue' }, f.reporte_info) : null),
      revisar ? h('div', { class: 'aviso alerta', style: 'margin-top:0' }, h('b', null, '¿Este reporte es de ' + f.nombre + '?'),
        ' Exp. ' + (f.expediente || 's/d') + ' · nacimiento ' + (f.fecha_nacimiento || 's/d') + '. Compare los datos del reporte antes de confirmar.') : null,
      h('div', { class: 'acciones-rep' },
        revisar ? botonChico('Sí, corresponde', 'primario', function (b) { accionArchivo(f, 'reporte.confirmar', b, 'Reporte confirmado.'); }) : null,
        revisar ? botonChico('No corresponde', 'peligro', function (b) { accionArchivo(f, 'reporte.descartar', b, 'Se quitó el reporte propuesto; no se volverá a proponer.'); }) : null,
        buscar, subir,
        revisar ? null : botonChico('Quitar reporte', 'peligro', async function (b) {
          if (await preguntar('¿Quitar el reporte?', 'La solicitud quedará sin reporte.' + (censo ? ' Ese archivo no se le volverá a proponer automáticamente.' : ''), 'Sí, quitar', 'Cancelar', 'peligro')) {
            accionArchivo(f, 'reporte.descartar', b, 'Reporte quitado.');
          }
        })),
      !revisar ? lineaNotificacion(f) : null,
      h('div', { style: 'margin-top:12px' }, vistaRep)]);
  }

  /** "Notificado el … por …" o el botón para enviar el reporte por WhatsApp al médico solicitante. */
  function lineaNotificacion(f) {
    if (f.reporte_notificado) {
      return h('div', { class: 'linea-rep notif' }, h('span', { class: 'chip ok' }, 'Reporte notificado'),
        h('span', { class: 'tenue' }, fechaHora(f.reporte_notificado) + (f.reporte_notificado_por ? ' · ' + f.reporte_notificado_por : '')),
        f.holter_estado === 'EN PAPELERA' ? null : botonChico('Deshacer', '', function (b) { accionArchivo(f, 'reporte.notificar', b, 'Notificación deshecha.', 'reporte', { deshacer: true }); }));
    }
    return h('div', { class: 'acciones-rep notif' },
      botonChico('Enviar reporte por WhatsApp', 'wa', function () { enviarReporte(f); }),
      botonChico('Marcar como notificado', '', function (b) { accionArchivo(f, 'reporte.notificar', b, 'Reporte marcado como notificado.'); }));
  }

  /** Sección "Estudio Holter" en el detalle. */
  function pintarEstudio(caja, f) {
    caja.textContent = '';
    const subir = botonChico(f.holter_estudio && f.holter_estado !== 'EN PAPELERA' ? 'Reemplazar (subir .zip o .cmszip)' : 'Subir estudio (.zip o .cmszip)',
      f.holter_estudio ? '' : 'oscuro', function () { elegirArchivoEstudio(f); });
    const buscar = botonChico(f.holter_estudio ? 'Elegir otro del censo' : 'Buscar en el censo de estudios', '', function () { elegirDelCenso(f, 'estudio'); });
    if (!f.holter_estudio) {
      agregar(caja, [
        h('p', { class: 'tenue', style: 'margin:0 0 6px' }, 'Sin estudio. Los estudios (.zip de Norav o .cmszip de BTL) se buscan automáticamente cada hora en la carpeta de Drive, por expediente y nombre. También puede buscarlo en el censo o subirlo.'),
        f.holter_info ? h('p', { class: 'tenue', style: 'margin:0 0 10px' }, f.holter_info) : null,
        h('div', { class: 'acciones-rep' }, subir, buscar)]);
      return;
    }
    const e = f.holter_estado, revisar = e === 'POR REVISAR', papelera = e === 'EN PAPELERA';
    agregar(caja, [
      h('div', { class: 'linea-rep' }, chipArchivo(f, 'estudio'), f.holter_equipo ? h('span', { class: 'chip azul' }, 'Equipo ' + textoEquipo(f.holter_equipo)) : null,
        f.holter_info ? h('span', { class: 'tenue' }, f.holter_info) : null),
      revisar ? h('div', { class: 'aviso alerta', style: 'margin-top:0' }, h('b', null, '¿Este estudio es de ' + f.nombre + '?'),
        ' Exp. ' + (f.expediente || 's/d') + '. Revise el nombre del archivo en Drive antes de confirmar.') : null,
      h('div', { class: 'acciones-rep' },
        revisar ? botonChico('Sí, corresponde', 'primario', function (b) { accionArchivo(f, 'reporte.confirmar', b, 'Estudio confirmado.', 'estudio'); }) : null,
        revisar ? botonChico('No corresponde', 'peligro', function (b) { accionArchivo(f, 'reporte.descartar', b, 'Se quitó el estudio propuesto; no se volverá a proponer.', 'estudio'); }) : null,
        papelera ? null : h('a', { class: 'btn chico', href: f.holter_estudio, target: '_blank', rel: 'noopener', title: 'Se abre con la cuenta de Google que tiene acceso a la carpeta' }, 'Abrir en Drive'),
        buscar, subir,
        revisar || papelera ? null : botonChico('Quitar estudio', 'peligro', async function (b) {
          if (await preguntar('¿Quitar el estudio?', 'La solicitud quedará sin estudio. Ese archivo no se le volverá a proponer automáticamente. El archivo no se borra de Drive.', 'Sí, quitar', 'Cancelar', 'peligro')) {
            accionArchivo(f, 'reporte.descartar', b, 'Estudio quitado.', 'estudio');
          }
        }))]);
  }

  /** Busca en el censo (reportes o estudios Holter; los más parecidos al paciente primero) y permite elegir el correcto. */
  function elegirDelCenso(f, tipo) {
    tipo = tipo || 'reporte';
    const T = TIPOS[tipo];
    abrirModal(function (cerrar) {
      const lista = h('div', { class: 'lista-censo' }, h('div', { class: 'vacio' }, 'Buscando en el censo…'));
      const vista = h('div', { class: 'vista-censo' });
      const err = cajaError();
      const q = h('input', { type: 'search', id: 'censo-q', placeholder: 'Nombre o ' + (tipo === 'estudio' ? 'expediente' : 'ID del paciente'), autocomplete: 'off', 'data-foco': true });
      let pedido = 0;
      const marca = function (ok, texto) { return h('span', { class: 'chip ' + (ok ? 'ok' : 'gris') }, (ok ? '✓ ' : '✕ ') + texto); };
      const buscar = async function () {
        const n = ++pedido;
        err.textContent = '';
        try {
          const r = await api('reportes.buscar', { id: f.id, q: q.value.trim(), tipo: tipo });
          if (n === pedido) pintarLista(r);
        } catch (e) { if (n === pedido) { lista.textContent = ''; mostrarError(err, e); } }
      };
      q.addEventListener('input', function () { clearTimeout(q._t); q._t = setTimeout(buscar, 350); });
      const ver = async function (x, btn) {
        try {
          const a = await conBoton(btn, function () { return descargarArchivo('censo|' + x.archivo, function () { return api('reporte.archivo', { archivo: x.archivo }); }); });
          vista.textContent = '';
          vista.appendChild(h('div', { class: 'archivo reporte', style: 'margin-bottom:12px' },
            h('div', { class: 'tit' }, h('span', null, (x.paciente || x.nombre_archivo) + ' · ' + fechaHora(x.fecha_hora)),
              h('span', { class: 'acciones-rep' }, h('a', { class: 'btn chico', href: a.url, target: '_blank', rel: 'noopener' }, 'Abrir en otra pestaña'),
                h('button', { type: 'button', class: 'btn chico', onclick: function () { vista.textContent = ''; } }, 'Ocultar'))),
            h('div', { class: 'lienzo' }, navigator.pdfViewerEnabled ? h('iframe', { src: a.url, title: 'Reporte del censo' }) : 'Documento PDF. Use "Abrir en otra pestaña" para verlo.')));
          vista.scrollIntoView({ block: 'start' });
        } catch (e) { mostrarError(err, e); }
      };
      const elegir = async function (x, btn) {
        let mover = false, otra = null;
        for (;;) {
          try {
            const r = await conBoton(btn, function () { return api('reporte.vincular', { id: f.id, archivo: x.archivo, mover: mover, tipo: tipo }); });
            if (tipo === 'reporte') olvidarArchivo(f.id + '|reporte|');
            aplicarFila(r);
            break;
          } catch (e) {
            if (e.code === 'VINCULADO_A_OTRA' && !mover) {
              const idOtra = e.datos && e.datos.solicitud;
              otra = S.filas.get(idOtra) || null;
              const quien = otra ? ' (' + otra.nombre + ', ' + otra.estudio + ' del ' + fechaCorta(otra.fecha) + ')' : '';
              if (!(await preguntar('Ese ' + T.nombre + ' está en otra solicitud', 'Está vinculado a la solicitud ' + idOtra + quien + '. ¿Moverlo a esta solicitud? La otra quedará sin ' + T.nombre + '.', 'Sí, moverlo aquí', 'Cancelar'))) return;
              mover = true;
              continue;
            }
            mostrarError(err, e);
            return;
          }
        }
        if (otra) { // la otra solicitud quedó sin el archivo
          otra[T.url] = ''; otra[T.estado] = ''; otra[T.info] = 'El ' + T.nombre + ' se movió a la solicitud ' + f.id + '.';
          if (tipo === 'estudio') otra.holter_equipo = ''; else olvidarArchivo(otra.id + '|reporte|');
        }
        cerrar();
        tostada(T.Nombre + ' vinculado a ' + f.nombre + '.');
        refrescarDetalle(f.id);
        pintar();
      };
      const pintarLista = function (r) {
        lista.textContent = '';
        if (!r.reportes.length) {
          lista.appendChild(h('div', { class: 'vacio' }, q.value.trim() ? 'Nada del censo coincide con la búsqueda.' :
            'Nada del censo coincide con el expediente o el nombre' + (tipo === 'reporte' ? ' o la fecha de nacimiento' : '') + '. Busque por nombre o ' + (tipo === 'estudio' ? 'expediente.' : 'ID.')));
        }
        r.reportes.forEach(function (x) {
          const actual = x.solicitud === f.id;
          const detalle = tipo === 'estudio'
            ? x.nombre_archivo + ' · ' + (x.equipo ? textoEquipo(x.equipo) + ' · ' : '') + (x.tamano ? String(x.tamano).replace('.', ',') + ' MB · ' : '') + 'subido el ' + fechaHora(x.fecha_hora)
            : 'ID: ' + (x.id_paciente || '—') + ' · nacimiento: ' + (x.fnac || '—') + ' · estudio: ' + (fechaHora(x.fecha_hora) || '—');
          lista.appendChild(h('div', { class: 'item-censo' + (actual ? ' actual' : '') },
            h('div', { class: 'crece' }, h('b', null, x.paciente || x.nombre_archivo), h('div', { class: 'tenue' }, detalle),
              h('div', { class: 'chips' }, marca(x.coincide.expediente, 'Expediente'), marca(x.coincide.nombre, 'Nombre'),
                tipo === 'reporte' ? marca(x.coincide.fnac, 'Nacimiento') : null,
                x.papelera ? h('span', { class: 'chip gris' }, 'En la papelera') : null,
                x.solicitud ? h('span', { class: 'chip ' + (actual ? 'azul' : 'alerta') }, actual ? 'Es el ' + T.nombre + ' actual' : 'En la solicitud ' + x.solicitud) : null)),
            h('div', { class: 'acciones-rep' },
              tipo === 'reporte' ? h('button', { type: 'button', class: 'btn chico', onclick: function (ev) { ver(x, ev.currentTarget); } }, 'Ver')
                : h('a', { class: 'btn chico', href: 'https://drive.google.com/file/d/' + x.archivo + '/view', target: '_blank', rel: 'noopener' }, 'Abrir en Drive'),
              actual || x.papelera ? null : h('button', { type: 'button', class: 'btn chico primario', onclick: function (ev) { elegir(x, ev.currentTarget); } }, 'Elegir este'))));
        });
        lista.appendChild(h('p', { class: 'tenue', style: 'margin:10px 0 0;font-size:13px' }, r.fuente + ' en el censo: ' + r.total_censo + '. Se muestran hasta 40, primero los que más coinciden y los más cercanos a la fecha de la cita.'));
      };
      buscar();
      return h('div', { class: 'modal' },
        h('div', { class: 'modal-cab' },
          h('div', { style: 'min-width:0' }, h('h2', null, tipo === 'estudio' ? 'Elegir estudio Holter del censo' : 'Elegir reporte del censo'),
            h('div', { class: 'meta' }, h('span', null, f.nombre), h('span', null, '· Exp. ' + (f.expediente || 's/d')), h('span', null, '· Nac. ' + (f.fecha_nacimiento || 's/d')),
              h('span', null, '· Solicitud ' + fechaCorta(f.fecha) + (f.cita_fecha ? ' · cita ' + fechaCorta(f.cita_fecha) : '')))),
          h('button', { class: 'btn chico x', onclick: cerrar, 'aria-label': 'Cerrar' }, '✕ Cerrar')),
        h('div', { class: 'modal-cuerpo' }, h('div', { class: 'todo' }, vista,
          h('div', { class: 'campo' }, h('label', { for: 'censo-q' }, 'Buscar (vacío = los que coinciden con el paciente)'), q), err, lista)));
    });
  }

  /* ============================== enviar el reporte por WhatsApp ============================== */
  function numeroWhatsApp(f) {
    // Números de El Salvador: 8 dígitos (se antepone 503). De otros países: guardados con "+código".
    const s = String(f.contacto || '');
    return s.charAt(0) === '+' ? s.slice(1).replace(/\D/g, '') : /^\d{8}$/.test(s) ? '503' + s : '';
  }
  function mensajeReporte(f) {
    return [NOMBRE_SERVICIO + ' – reporte de ' + f.estudio,
      'Paciente: ' + f.nombre + ' (exp. ' + f.expediente + ')',
      'Hospital: ' + f.hospital,
      f.cita_fecha ? 'Estudio realizado el ' + fechaLarga(f.cita_fecha) : null,
      '',
      'Le enviamos el reporte en PDF.',
      'Solicitud ' + f.id].filter(function (x) { return x !== null; }).join('\n');
  }
  function nombreArchivoReporte(f, tipo) {
    const ext = /png/.test(tipo) ? 'png' : /jpe?g/.test(tipo) ? 'jpg' : 'pdf';
    return 'Reporte ' + (esHolter(f) ? 'Holter' : f.estudio) + ' - ' + f.nombre.replace(/[\\/:*?"<>|]+/g, ' ') + ' - ' + f.id + '.' + ext;
  }
  /**
   * WhatsApp no deja adjuntar un archivo desde un enlace: se descarga el PDF y se abre el chat del médico con el mensaje escrito;
   * la persona adjunta el PDF y pulsa Enviar. En teléfonos se ofrece además "Compartir el PDF".
   */
  function enviarReporte(f0) {
    const f = S.filas.get(f0.id) || f0;
    const num = numeroWhatsApp(f);
    abrirModal(function (cerrar) {
      const pasos = h('div', null, h('div', { class: 'vacio' }, 'Cargando el reporte…'));
      const err = cajaError();
      obtenerArchivo(f.id, 'reporte').then(function (a) {
        const nombre = nombreArchivoReporte(f, a.tipo);
        const archivo = typeof File === 'function' ? new File([fetchBlob(a)], nombre, { type: a.tipo }) : null;
        const compartir = archivo && navigator.canShare && navigator.canShare({ files: [archivo] }) && matchMedia('(pointer: coarse)').matches;
        pasos.textContent = '';
        agregar(pasos, [
          h('ol', { class: 'pasos-wa' },
            h('li', null, h('a', { class: 'btn', href: a.url, download: nombre }, 'Descargar el PDF'), h('div', { class: 'tenue' }, nombre)),
            h('li', null, num ? h('a', { class: 'btn wa', href: 'https://wa.me/' + num + '?text=' + encodeURIComponent(mensajeReporte(f)), target: '_blank', rel: 'noopener' },
              'Abrir el chat de ' + (f.medico || 'el médico')) : h('span', { class: 'aviso error' }, 'La solicitud no tiene un número de WhatsApp válido.'),
            h('div', { class: 'tenue' }, (num ? telefono(f.contacto) + ' · ' : '') + 'en el chat, adjunte el PDF descargado (📎 → Documento) y pulse Enviar.')),
            h('li', null, h('button', { type: 'button', class: 'btn primario', onclick: async function (ev) {
              try {
                const r = await conBoton(ev.currentTarget, function () { return api('reporte.notificar', { id: f.id }); });
                aplicarFila(r);
                cerrar();
                tostada('Reporte marcado como notificado.');
                refrescarDetalle(f.id);
                pintar();
              } catch (e) { mostrarError(err, e); }
            } }, 'Ya lo envié: marcar como notificado'))),
          compartir ? h('p', { class: 'tenue', style: 'margin:4px 0 0' }, 'En este teléfono también puede ',
            h('button', { type: 'button', class: 'btn chico', onclick: function () { navigator.share({ files: [archivo], text: mensajeReporte(f) }).catch(function () { /* cancelado */ }); } }, 'compartir el PDF'),
            ' y elegir WhatsApp (solo si el médico está en sus contactos).') : null]);
      }).catch(function (e) { pasos.textContent = ''; mostrarError(err, e); });
      return h('div', { class: 'modal chico' },
        h('div', { class: 'modal-cab' }, h('div', { style: 'min-width:0' }, h('h2', null, 'Enviar reporte por WhatsApp'),
          h('div', { class: 'meta' }, h('span', null, f.nombre + ' · ' + f.estudio))),
          h('button', { class: 'btn chico x', onclick: cerrar, 'aria-label': 'Cerrar' }, '✕')),
        h('div', { class: 'modal-cuerpo' }, h('div', { class: 'todo' }, pasos, err)));
    });
  }
  /** El archivo descargado ya está en memoria como URL "blob:"; aquí se recupera el Blob para compartirlo. */
  function fetchBlob(a) { return a.blob || new Blob([]); }

  /* ============================== comentario ============================== */
  function seccionComentario(f0) {
    let f = f0;
    let guardado = f.comentario || '';
    const txt = h('textarea', { id: 'comentario-txt', rows: '5', maxlength: '5000', placeholder: 'Comentario sobre la solicitud o el estudio…', 'aria-label': 'Comentario' });
    txt.value = guardado;
    const info = h('span', { class: 'tenue' });
    const pintarInfo = function () {
      const cambios = txt.value !== guardado;
      info.textContent = (cambios ? 'Sin guardar · ' : f.comentario_por ? 'Guardado por ' + f.comentario_por + ' · ' : '') + txt.value.length + '/5000';
      info.classList.toggle('sin-guardar', cambios);
    };
    txt.addEventListener('input', pintarInfo);
    const plantillas = S.plantillas.filter(function (p) { return !p.estudio || p.estudio === f.estudio; });
    // Al elegir una plantilla se inserta donde está el cursor (o reemplaza el cuadro si está vacío).
    const sel = plantillas.length ? selector([['', 'Insertar plantilla…']].concat(plantillas.map(function (p, i) { return [String(i), p.nombre]; })), '',
      { id: 'plantilla-sel', 'aria-label': 'Insertar plantilla', onchange: function () {
        if (sel.value === '') return;
        const p = plantillas[Number(sel.value)];
        sel.value = '';
        const v = txt.value;
        if (!v.trim()) txt.value = p.texto;
        else {
          const ini = typeof txt.selectionStart === 'number' ? txt.selectionStart : v.length, fin = typeof txt.selectionEnd === 'number' ? txt.selectionEnd : v.length;
          const antes = v.slice(0, ini), despues = v.slice(fin);
          txt.value = antes + (antes && !/\n$/.test(antes) ? '\n' : '') + p.texto + (despues && !/^\n/.test(despues) ? '\n' : '') + despues;
        }
        txt.focus();
        pintarInfo();
      } }) : null;
    const guardar = h('button', { type: 'button', class: 'btn primario', onclick: async function (ev) {
      try {
        const r = await conBoton(ev.currentTarget, function () { return api('comentario.guardar', { id: f.id, texto: txt.value }); });
        f = aplicarFila(r);
        txt.value = guardado = f.comentario || '';
        pintarInfo();
        tostada(guardado ? 'Comentario guardado.' : 'Comentario borrado.');
      } catch (e) { tostada(e.message, { error: true }); }
    } }, 'Guardar comentario');
    pintarInfo();
    return {
      sinGuardar: function () { return txt.value !== guardado; },
      seccion: h('section', { class: 'ficha todo comentario' }, h('h3', null, 'Comentario'), txt,
        h('div', { class: 'barra-com' }, info, h('div', { class: 'acciones-rep' }, sel ||
          (esAdmin() ? h('span', { class: 'tenue', style: 'font-size:13px' }, 'Puede crear plantillas en "' + (MARCO ? 'Médicos y ajustes' : 'Usuarios y médicos') + '".') : null), guardar)))
    };
  }

  function dato(et, valor) { return h('div', null, h('dt', null, et), h('dd', null, valor || '—')); }
  function refrescarDetalle(id) { if (S.detalleAbierto && S.detalleAbierto.id === id) S.detalleAbierto.fn(S.filas.get(id)); }

  function abrirDetalle(f0, op) {
    let f = f0;
    const peso = Number(f.peso), talla = Number(f.talla);
    const imc = peso > 0 && talla > 0 ? (peso / Math.pow(talla / 100, 2)).toFixed(1) : '';
    const sc = peso > 0 && talla > 0 ? Math.sqrt(peso * talla / 3600).toFixed(2) + ' m²' : '';
    const seccionCita = h('div');
    const resultado = h('div');
    const st = Object.assign(nuevoEstadoPanel(f), { modo: 'opciones' });
    const pintarCita = function () {
      seccionCita.textContent = '';
      if (f.citas_previas) seccionCita.appendChild(h('p', { class: 'texto-largo', style: 'margin:0 0 10px' }, h('b', null, 'Citas anteriores'), f.citas_previas.split(' | ').join('\n')));
      if (f.estado !== 'PENDIENTE' && !f.cita_fecha) { seccionCita.appendChild(h('p', { style: 'margin:0;color:#51606f' }, 'No tuvo cita asignada.')); return; }
      seccionCita.appendChild(panelCita(f, st, function () { f = S.filas.get(f.id) || f; pintarCita(); pintar(); }));
    };
    const pintarResultado = function () {
      resultado.textContent = '';
      agregar(resultado, [h('div', { style: 'margin-bottom:10px' }, selectorMarcado(f)),
        h('dl', { class: 'datos' }, dato('Estado', chipEstado(f)), f.estado !== 'PENDIENTE' ? dato('Fecha de cierre', fechaHora(f.fecha_cierre)) : null,
          f.marcado_por ? dato('Marcado por', f.marcado_por) : null)]);
    };
    const seccionReporte = h('section', { class: 'ficha todo', id: 'seccion-reporte' }, h('h3', null, 'Reporte del estudio'));
    const cajaReporte = h('div');
    seccionReporte.appendChild(cajaReporte);
    const seccionEstudio = esHolter(f) ? h('section', { class: 'ficha todo', id: 'seccion-estudio' }, h('h3', null, 'Estudio Holter')) : null;
    const cajaEstudio = h('div');
    if (seccionEstudio) seccionEstudio.appendChild(cajaEstudio);
    const comentario = seccionComentario(f);
    pintarCita();
    pintarResultado();
    pintarReporte(cajaReporte, f);
    if (seccionEstudio) pintarEstudio(cajaEstudio, f);
    S.detalleAbierto = { id: f.id, fn: function (x) { if (x) f = x; pintarCita(); pintarResultado(); pintarReporte(cajaReporte, f); if (seccionEstudio) pintarEstudio(cajaEstudio, f); } };
    const contacto = f.contacto ? [h('a', { href: 'tel:' + f.contacto }, telefono(f.contacto))] : '';
    const telPaciente = f.telefono_paciente ? [h('a', { href: 'tel:' + f.telefono_paciente }, telefono(f.telefono_paciente))] : '';
    const esRM = f.estudio === RM;
    abrirModal(function (cerrar) {
      return h('div', { class: 'modal' },
        h('div', { class: 'modal-cab' },
          h('div', { style: 'min-width:0' }, h('h2', null, f.nombre),
            h('div', { class: 'meta' }, chipPrioridad(f), h('span', null, f.estudio), h('span', null, '·'), h('span', null, 'Solicitud ' + f.id),
              h('span', null, '·'), h('span', null, fechaHora(f.fecha_hora)),
              f.origen === 'HISTÓRICO' ? h('span', { class: 'chip gris' }, 'Hoja anterior') : null,
              f.origen === ORIGEN_MANUAL ? h('span', { class: 'chip manual', title: f.notas || '' }, 'Ingreso manual') : null,
              S.repetidas.has(f.id) ? h('span', { class: 'chip rep' }, 'Posible repetida') : null,
              enlaceVinculada(f, cerrar))),
          h('button', { class: 'btn chico x', onclick: cerrar, 'aria-label': 'Cerrar' }, '✕ Cerrar')),
        h('div', { class: 'modal-cuerpo' },
          h('section', { class: 'ficha' }, h('h3', null, 'Paciente'), h('dl', { class: 'datos' },
            dato('Expediente', f.expediente), dato('Fecha de nacimiento', f.fecha_nacimiento), dato('Edad', f.edad === '' ? '' : f.edad === '0' ? edadCorta(f).replace(' m', ' meses') : f.edad + ' años'),
            dato('Sexo', f.sexo), dato('Peso', f.peso ? f.peso + ' kg' : ''), dato('Talla', f.talla ? f.talla + ' cm' : ''), dato('Presión arterial', f.presion ? f.presion + ' mmHg' : ''),
            dato('IMC', imc), dato('Superficie corporal', sc),
            f.creatinina ? dato('Creatinina', f.creatinina + ' mg/dL') : null, f.hematocrito ? dato('Hematocrito', f.hematocrito + ' %') : null)),
          h('section', { class: 'ficha' }, h('h3', null, 'Procedencia'), h('dl', { class: 'datos' },
            h('div', { style: 'grid-column:1/-1' }, h('dt', null, 'Hospital'), h('dd', null, f.hospital || '—')),
            dato('Especialidad', f.especialidad), dato('Médico que solicita', f.medico), dato(f.telefono_paciente ? 'Contacto del médico' : 'Contacto', contacto),
            f.telefono_paciente ? dato('Teléfono del paciente', telPaciente) : null)),
          h('section', { class: 'ficha todo' }, h('h3', null, 'Información clínica'),
            h('p', { class: 'texto-largo' }, h('b', null, 'Diagnósticos'), f.diagnostico || '—'),
            h('p', { class: 'texto-largo' }, h('b', null, 'Motivo por el cual solicita el estudio'), f.motivo || '—'),
            h('p', { class: 'texto-largo' }, h('b', null, 'Datos clínicos relevantes'), f.datos_clinicos || '—'),
            f.notas ? h('p', { class: 'texto-largo' }, h('b', null, f.origen === ORIGEN_MANUAL ? 'Ingreso manual' : 'Otros datos (hoja anterior)'), f.notas) : null),
          esRM ? archivosRM(f) : h('section', { class: 'todo archivos' }, panelArchivo(f, 'ekg', 'Electrocardiograma'), panelArchivo(f, 'rx', 'Rayos X de tórax')),
          // Trasplante renal (y su eco): exámenes de laboratorio y, si se enviaron, otros estudios pertinentes.
          f.laboratorio ? h('section', { class: 'todo archivos' }, panelArchivo(f, 'laboratorio', 'Exámenes de laboratorio'),
            f.otros ? panelArchivo(f, 'otros', 'Otros estudios pertinentes', 0) : null) : botonesOtros(f),
          esRM ? requisitosRM(f) : null,
          h('section', { class: 'ficha todo' }, h('h3', null, 'Cita'), seccionCita),
          h('section', { class: 'ficha todo' }, h('h3', null, 'Resultado'), resultado),
          seccionEstudio,
          seccionReporte,
          comentario.seccion,
          esRM ? seccionOrdenRM(f) : null));
    }, { alCerrar: function () { S.detalleAbierto = null; },
      antesDeCerrar: function () {
        return !comentario.sinGuardar() || preguntar('Comentario sin guardar', 'Escribió un comentario que todavía no se ha guardado.', 'Cerrar sin guardar', 'Seguir editando', 'peligro');
      } });
    if (op && op.ir === 'reporte') seccionReporte.scrollIntoView({ block: 'start' });
    if (op && op.ir === 'estudio' && seccionEstudio) seccionEstudio.scrollIntoView({ block: 'start' });
  }

  /* ============================== solicitud manual ============================== */
  // Emergencias que se aceptan en sobrecupo cuando el formulario está cerrado (p. ej., en vacaciones).
  // Queda como una solicitud más (folio M…), marcada "Ingreso manual"; después se le da cita como a cualquier otra.
  const ORIGEN_MANUAL = 'MANUAL';
  const ESTUDIOS_MANUAL = ESTUDIOS.filter(function (e) { return e !== TRASPLANTE; });
  function nuevoEnvio() {
    try { if (window.crypto && crypto.randomUUID) return crypto.randomUUID().replace(/-/g, ''); } catch (e) { /* sin crypto */ }
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 12);
  }
  function manualVacio() {
    return { estudio: '', prioridad: 'Urgencia', hospital: '', expediente: '', nombre: '', fecha_nacimiento: '', sexo: '', peso: '', talla: '', envio: nuevoEnvio() };
  }
  /** Edad cumplida a partir de DD/MM/AAAA, o null si la fecha no es válida o es futura. */
  function edadDeNacimiento(s) {
    const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(String(s || ''));
    if (!m) return null;
    const d = Number(m[1]), mes = Number(m[2]), a = Number(m[3]);
    if (a < 1900 || mes < 1 || mes > 12 || d < 1 || d > new Date(Date.UTC(a, mes, 0)).getUTCDate()) return null;
    const hoy = S.hoy || new Date().toISOString().slice(0, 10);
    if (m[3] + '-' + m[2] + '-' + m[1] > hoy) return null;
    const p = partes(hoy);
    let edad = p[0] - a;
    if (p[1] < mes || (p[1] === mes && p[2] < d)) edad--;
    let meses = (p[0] - a) * 12 + (p[1] - mes);
    if (p[2] < d) meses--;
    return { anios: edad, meses: meses };
  }
  function textoEdadManual(e) { return !e ? '' : e.anios >= 2 ? e.anios + ' años' : e.meses >= 1 ? plural(e.meses, 'mes', 'meses') : 'menos de 1 mes'; }
  /** Pone las diagonales solas: 05061980 → 05/06/1980. */
  function formatoFecha(v) {
    const d = String(v || '').replace(/\D/g, '').slice(0, 8);
    return d.length > 4 ? d.slice(0, 2) + '/' + d.slice(2, 4) + '/' + d.slice(4) : d.length > 2 ? d.slice(0, 2) + '/' + d.slice(2) : d;
  }
  function erroresManual(m) {
    const e = {};
    const peso = m.peso.replace(',', '.'), talla = m.talla.replace(',', '.');
    if (!m.estudio) e.estudio = 'Elija el estudio.';
    if (!m.hospital) e.hospital = 'Elija el hospital.';
    if (!m.expediente.trim()) e.expediente = 'Escriba el expediente.';
    else if (m.expediente.trim().length > 30 || !/^[A-Za-z0-9][A-Za-z0-9 .\/-]*$/.test(m.expediente.trim())) e.expediente = 'Use solo números, letras, guion o diagonal (máximo 30).';
    if (m.nombre.trim().length < 3) e.nombre = 'Escriba el nombre completo del paciente.';
    const edad = edadDeNacimiento(m.fecha_nacimiento);
    if (!m.fecha_nacimiento) e.fecha_nacimiento = 'Escriba la fecha de nacimiento.';
    else if (!edad) e.fecha_nacimiento = 'Escriba una fecha real y no futura (DD/MM/AAAA).';
    else if (edad.anios > 120) e.fecha_nacimiento = 'Revise el año: la edad sería mayor de 120 años.';
    if (!m.sexo) e.sexo = 'Elija el sexo.';
    if (!/^\d{1,3}(\.\d{1,2})?$/.test(peso) || Number(peso) < 0.3 || Number(peso) > 400) e.peso = 'Peso en kg (0.3 a 400).';
    if (!/^\d{1,3}(\.\d{1,2})?$/.test(talla) || Number(talla) < 20 || Number(talla) > 250) e.talla = 'Talla en centímetros (20 a 250).';
    return e;
  }
  /** Solicitudes del mismo paciente (hospital + expediente) y estudio, pendientes o de los últimos 15 días. */
  function parecidasManual(m) {
    const exp = norm(m.expediente).replace(/\s/g, '');
    if (!exp || !m.hospital || !m.estudio) return [];
    const desde = sumarDias(S.hoy, -14);
    return filasArr().filter(function (f) {
      return f.estudio === m.estudio && norm(f.hospital) === norm(m.hospital) && norm(f.expediente).replace(/\s/g, '') === exp &&
        (f.estado === 'PENDIENTE' || f.fecha >= desde);
    });
  }
  function vistaManual(main) {
    if (!S.manual) S.manual = manualVacio();
    const m = S.manual;
    const err = {};
    const errorDe = function (k) { return (err[k] = h('div', { class: 'error-campo', id: 'err-man-' + k, role: 'alert' })); };
    const poner = function (k) { return function (ev) { m[k] = ev.target.value; if (err[k]) err[k].textContent = ''; }; };
    const campo = function (k, etiqueta, control, clase, extra) {
      control.id = 'man-' + k;
      control.setAttribute('aria-describedby', 'err-man-' + k);
      return h('div', { class: 'campo' + (clase ? ' ' + clase : '') }, h('label', { for: 'man-' + k }, etiqueta), control, extra || null, errorDe(k));
    };
    const lista = function (k, opciones, vacio) {
      return selector([['', vacio]].concat(opciones.map(function (x) { return [x, x]; })), m[k], { onchange: poner(k) });
    };
    const texto = function (k, attrs) {
      return h('input', Object.assign({ type: 'text', value: m[k], autocomplete: 'off', oninput: poner(k) }, attrs || {}));
    };
    const edad = h('div', { class: 'calculo', 'aria-live': 'polite' });
    const mostrarEdad = function () { const e = edadDeNacimiento(m.fecha_nacimiento); edad.textContent = e && e.anios <= 120 ? 'Edad: ' + textoEdadManual(e) : ''; };
    const nacimiento = texto('fecha_nacimiento', { inputmode: 'numeric', maxlength: 10, placeholder: 'DD/MM/AAAA',
      oninput: function (ev) {
        const v = formatoFecha(ev.target.value);
        if (v !== ev.target.value) ev.target.value = v;
        m.fecha_nacimiento = v;
        err.fecha_nacimiento.textContent = '';
        mostrarEdad();
      } });
    mostrarEdad();
    const general = cajaError();
    const guardar = h('button', { type: 'submit', class: 'btn primario' }, 'Guardar solicitud');
    const enviar = async function (ev) {
      ev.preventDefault();
      general.textContent = '';
      const e = erroresManual(m);
      Object.keys(err).forEach(function (k) { err[k].textContent = e[k] || ''; });
      const primero = Object.keys(e)[0];
      if (primero) { const el = document.getElementById('man-' + primero); if (el) el.focus(); return; }
      const parecidas = parecidasManual(m);
      if (parecidas.length && !(await preguntar('¿Solicitud repetida?',
        ['Este paciente ya tiene ' + (parecidas.length === 1 ? 'una solicitud' : parecidas.length + ' solicitudes') + ' de ' + m.estudio + ' de este hospital:',
          h('ul', { style: 'margin:0 0 12px;padding-left:20px' }, parecidas.map(function (f) {
            return h('li', null, f.id + ' · ' + fechaCorta(f.fecha) + ' · ' + (f.estado === 'PENDIENTE' ? (f.cita_fecha ? 'cita ' + fechaCorta(f.cita_fecha) : 'pendiente, sin cita') : f.estado.toLowerCase()));
          })),
          'Si es la misma, puede darle cita a esa en lugar de crear otra.'], 'Crear de todos modos', 'Volver', 'primario'))) return;
      guardar.disabled = true;
      guardar.textContent = 'Guardando…';
      try {
        const r = await api('solicitud.manual', { id_cliente: m.envio, datos: {
          estudio: m.estudio, prioridad: m.prioridad, hospital: m.hospital, expediente: m.expediente, nombre: m.nombre,
          fecha_nacimiento: m.fecha_nacimiento, sexo: m.sexo, peso: m.peso, talla: m.talla } });
        const f = aplicarFila(r);
        S.manual = null;
        pintar();
        tostada('Solicitud ' + f.id + ' guardada. Ahora puede darle cita.');
        abrirDetalle(f);
      } catch (e2) {
        guardar.disabled = false;
        guardar.textContent = 'Guardar solicitud';
        mostrarError(general, e2);
      }
    };
    agregar(main, [
      S.config && S.config.formulario && !S.config.formulario.activo
        ? h('div', { class: 'aviso info' }, h('b', null, 'El formulario está cerrado. '), 'Las solicitudes que escriba aquí sí entran, y se agendan aunque el día esté lleno (sobrecupo).') : null,
      h('form', { class: 'panel form-manual', novalidate: true, onsubmit: enviar },
        h('h3', null, 'Datos de la solicitud'),
        h('p', { class: 'sub' }, 'Para la emergencia que se aceptó por teléfono o mensaje. Queda marcada como "Ingreso manual", con su nombre de usuario. ' +
          'Después de guardarla se abre para que le asigne la cita.'),
        h('div', { class: 'rejilla-manual' },
          campo('estudio', 'Estudio', lista('estudio', ESTUDIOS_MANUAL, 'Elija el estudio…')),
          campo('prioridad', 'Prioridad', selector(PRIORIDADES.map(function (x) { return [x, x]; }), m.prioridad, { onchange: poner('prioridad') })),
          campo('hospital', 'Hospital que solicita', lista('hospital', HOSPITALES, 'Elija el hospital…'), 'ancho'),
          campo('expediente', 'Número de expediente', texto('expediente', { maxlength: 30, autocapitalize: 'characters' })),
          campo('nombre', 'Nombre del paciente', texto('nombre', { maxlength: 120, autocapitalize: 'words' }), 'doble'),
          campo('fecha_nacimiento', 'Fecha de nacimiento', nacimiento, '', edad),
          campo('sexo', 'Sexo', lista('sexo', ['Femenino', 'Masculino'], 'Elija…')),
          campo('peso', 'Peso (kg)', texto('peso', { inputmode: 'decimal', maxlength: 6, placeholder: 'Ej. 68.5' })),
          campo('talla', 'Talla (cm)', texto('talla', { inputmode: 'decimal', maxlength: 6, placeholder: 'Ej. 162' }))),
        general,
        h('div', { class: 'botones-manual' }, guardar,
          h('button', { type: 'button', class: 'btn', onclick: function () { S.manual = null; pintar(); } }, 'Limpiar')))
    ]);
  }

  /* ============================== censo general ============================== */
  function uiCenso() {
    return ui('censo', { orden: 'fecha', dir: -1, estudio: '', hosp: '', estado: '', prio: '', reporte: '', desde: sumarDias(S.hoy || new Date().toISOString().slice(0, 10), -30), hasta: S.hoy || '' });
  }
  function vistaCenso(main) {
    const u = uiCenso();
    const ordenes = ['fecha', 'prioridad', 'cita', 'nombre', 'edad', 'hospital', 'estudio'];
    const enRango = filasArr().filter(function (f) { return (!u.desde || f.fecha >= u.desde) && (!u.hasta || f.fecha <= u.hasta); });
    const filas = enRango.filter(function (f) {
      return (!u.estudio || f.estudio === u.estudio) && (!u.hosp || f.hospital === u.hosp) && (!u.prio || f.prioridad === u.prio) &&
        (!u.estado || (u.estado === 'NO_ACUDIO' ? f.motivo_no === NO_ACUDIO : f.estado === u.estado)) &&
        (!u.reporte || (u.reporte === 'revisar' ? f.reporte_estado === 'POR REVISAR' || f.holter_estado === 'POR REVISAR' : u.reporte === 'sin' ? !f.reporte : reporteListo(f)));
    });
    const visibles = aplicar(filas, u);
    const err = cajaError();
    const pedir = async function (desde, btn) {
      try {
        await conBoton(btn, function () { return cargarAntiguos(desde); });
        u.desde = desde === '0000-01-01' ? '' : desde;
        pintar();
      } catch (e) { mostrarError(err, e); }
    };
    const estudios = ESTUDIOS.concat(Array.from(new Set(enRango.map(function (f) { return f.estudio; }))).filter(function (e) { return e && ESTUDIOS.indexOf(e) < 0; }));
    const filtro = function (id, etiqueta, control) { return h('div', { class: 'campo chico' }, h('label', { for: id }, etiqueta), control); };
    const extra = [
      filtro('f-desde', 'Desde', h('input', { type: 'date', id: 'f-desde', value: u.desde, max: S.hoy, onchange: function (ev) {
        const v = ev.target.value;
        if (v && S.desde && v < S.desde) pedir(v, ev.target); else { u.desde = v; pintar(); }
      } })),
      filtro('f-hasta', 'Hasta', h('input', { type: 'date', id: 'f-hasta', value: u.hasta, max: S.hoy, onchange: function (ev) { u.hasta = ev.target.value; pintar(); } })),
      filtroSelect('f-estudio', 'Estudio', [['', 'Todos']].concat(estudios.map(function (x) { return [x, x]; })), u.estudio, function (v) { u.estudio = v; }),
      filtroSelect('f-hosp', 'Hospital', opcionesHospital(enRango), u.hosp, function (v) { u.hosp = v; }),
      filtroSelect('f-prio', 'Prioridad', [['', 'Todas']].concat(PRIORIDADES.map(function (x) { return [x, x]; })), u.prio, function (v) { u.prio = v; }),
      filtroSelect('f-estado', 'Estado', [['', 'Todos'], ['PENDIENTE', 'Pendiente'], ['REALIZADO', 'Realizado'], ['NO REALIZADO', 'No realizado'], ['NO_ACUDIO', 'Paciente no acudió']], u.estado, function (v) { u.estado = v; }),
      filtroSelect('f-reporte', 'Reporte', [['', 'Todos'], ['con', 'Con reporte'], ['sin', 'Sin reporte'], ['revisar', 'Por revisar']], u.reporte, function (v) { u.reporte = v; })
    ];
    agregar(main, [
      h('div', { class: 'cab' }, h('h2', null, 'Censo de solicitudes'),
        h('button', { class: 'btn no-imprimir', onclick: function (ev) { pedir('0000-01-01', ev.currentTarget); } }, 'Cargar todo el historial'),
        h('button', { class: 'btn oscuro no-imprimir', onclick: function () { exportarCsv(visibles); } }, 'Descargar (CSV)')),
      err,
      controles(u, ordenes, extra),
      tabla(visibles, u, { ordenes: ordenes, columnas: ['marcar', 'solicitud', 'prioridad', 'paciente', 'edad', 'hospital', 'estudio', 'citaTexto'], vacio: 'No hay solicitudes con estos filtros.' }),
      h('p', { class: 'no-imprimir', style: 'color:#51606f;font-size:13.5px' }, S.desde > '0000-01-01' ? 'Datos cargados desde el ' + fechaCorta(S.desde) + '. Para ver fechas anteriores, cambie "Desde" o use "Cargar todo el historial".' : 'Historial completo cargado.')
    ]);
  }

  function descargar(nombre, texto) {
    const url = URL.createObjectURL(new Blob(['﻿' + texto], { type: 'text/csv;charset=utf-8' }));
    const a = h('a', { href: url, download: nombre });
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
  }
  function celdaCsv(v) {
    let s = String(v === undefined || v === null ? '' : v);
    if (/^[=+\-@\t]/.test(s)) s = "'" + s; // evita que Excel lo interprete como fórmula
    return '"' + s.replace(/"/g, '""') + '"';
  }
  function exportarCsv(filas) {
    if (!filas.length) { tostada('No hay filas para descargar.'); return; }
    if (!confirm('El archivo contendrá datos de ' + plural(filas.length, 'paciente', 'pacientes') + '. Guárdelo solo en un equipo institucional. ¿Descargar?')) return;
    const cols = [['id', 'Solicitud'], ['fecha_hora', 'Fecha y hora'], ['estudio', 'Estudio'], ['prioridad', 'Prioridad'], ['hospital', 'Hospital'], ['especialidad', 'Especialidad'],
      ['nombre', 'Paciente'], ['expediente', 'Expediente'], ['fecha_nacimiento', 'Fecha de nacimiento'], ['edad', 'Edad'], ['sexo', 'Sexo'], ['peso', 'Peso (kg)'], ['talla', 'Talla (cm)'], ['presion', 'Presión arterial (mmHg)'],
      ['diagnostico', 'Diagnósticos'], ['motivo', 'Motivo del estudio'], ['datos_clinicos', 'Datos clínicos relevantes'], ['medico', 'Médico solicitante'], ['contacto', 'Contacto'],
      ['telefono_paciente', 'Teléfono del paciente'],
      ['cita_fecha', 'Fecha de cita'], ['cita_hora', 'Hora de cita'], ['cita_medico', 'Médico de la cita'], ['sobrecupo', 'Sobrecupo'], ['notificado', 'Notificado'],
      ['estado', 'Estado'], ['realizado_por', 'Realizado por'], ['motivo_no', 'Motivo de no realización'], ['fecha_cierre', 'Fecha de cierre'],
      ['creatinina', 'Creatinina (mg/dL)'], ['hematocrito', 'Hematocrito (%)'],
      ['reporte_estado', 'Reporte'], ['reporte_notificado', 'Reporte notificado'], ['holter_estado', 'Estudio Holter'], ['holter_equipo', 'Equipo Holter'],
      ['comentario', 'Comentario'], ['comentario_por', 'Comentario guardado por'], ['vinculada', 'Solicitud vinculada'], ['origen', 'Origen']];
    const lineas = [cols.map(function (c) { return celdaCsv(c[1]); }).join(',')];
    filas.forEach(function (f) { lineas.push(cols.map(function (c) { return celdaCsv(f[c[0]]); }).join(',')); });
    descargar('censo_perifericos_' + S.hoy + '.csv', lineas.join('\r\n'));
  }

  /* ============================== control de cupos ============================== */
  function vistaCupos(main) {
    if (!S.cupos) {
      main.appendChild(h('div', { class: 'vacio' }, 'Cargando configuración…'));
      api('cupos.obtener').then(function (r) { S.cupos = r; S.config = r.config; if (ruta()[0] === 'cupos') pintar(); })
        .catch(function (e) { if (ruta()[0] === 'cupos') { main.textContent = ''; main.appendChild(h('div', { class: 'aviso error' }, e.message)); } });
      return;
    }
    const admin = esAdmin();
    const c = S.cupos.config;
    const b = S.cupos.borrador || (S.cupos.borrador = {
      semana: JSON.parse(JSON.stringify(c.semana)), horas: Object.assign({}, c.horas),
      formulario: { activo: c.formulario.activo, mensaje: c.formulario.mensaje || '', codigo: c.formulario.codigo || '' }
    });
    const err = cajaError();
    const totales = {};
    const pintarTotal = function (d) {
      if (totales[d]) totales[d].textContent = ESTUDIOS_CITA.reduce(function (s, e) { return s + Number(b.semana[d][e] || 0); }, 0);
    };
    const tablaSemana = h('table', { class: 'semana' },
      h('thead', null, h('tr', null, h('th', null, 'Día'), ESTUDIOS_CITA.map(function (e) { return h('th', { title: e }, h('span', { class: 'largo' }, e), h('span', { class: 'corto' }, CORTO[e])); }), h('th', null, 'Total'))),
      h('tbody', null, NOMBRES_DIA.map(function (nombre, i) {
        const d = i + 1;
        totales[d] = h('td', { class: 'tot' });
        const fila = h('tr', { class: d >= 6 ? 'finde' : '' }, h('td', null, h('span', { class: 'largo' }, nombre.charAt(0).toUpperCase() + nombre.slice(1)),
          h('span', { class: 'corto' }, nombre.charAt(0).toUpperCase() + nombre.slice(1, 3))),
          ESTUDIOS_CITA.map(function (e) {
            return h('td', null, admin ? h('input', { type: 'text', inputmode: 'numeric', maxlength: 2, value: String(b.semana[d][e]), 'aria-label': 'Cupos de ' + e + ' el ' + nombre, id: 'cs-' + d + '-' + ESTUDIOS.indexOf(e),
              oninput: function (ev) { ev.target.value = ev.target.value.replace(/\D/g, ''); b.semana[d][e] = ev.target.value === '' ? 0 : Number(ev.target.value); pintarTotal(d); } })
              : String(b.semana[d][e]));
          }), totales[d]);
        pintarTotal(d);
        return fila;
      })));
    const horasHabituales = h('div', { class: 'fila-form', style: 'margin-top:14px' }, ESTUDIOS_CITA.map(function (e, i) {
      return h('div', { class: 'campo', style: 'flex:1 1 140px' }, h('label', { for: 'ch-' + i }, 'Hora habitual · ' + CORTO[e]),
        admin ? h('input', { type: 'time', id: 'ch-' + i, value: b.horas[e], onchange: function (ev) { b.horas[e] = ev.target.value; } }) : h('div', null, hora12(b.horas[e])));
    }));

    const aplicarRespuesta = function (r, mensaje) { S.cupos = r; S.config = r.config; pintar(); if (mensaje) tostada(mensaje); };
    const fecha = h('input', { type: 'date', id: 'sc-fecha', min: S.hoy });
    const estudio = selector([['TODOS', 'Todos los estudios']].concat(ESTUDIOS_CITA.map(function (e) { return [e, e]; })), 'TODOS', { id: 'sc-estudio' });
    const motivo = h('input', { type: 'text', id: 'sc-motivo', maxlength: 80, placeholder: 'Ej. asueto, congreso, equipo en mantenimiento' });
    const futuras = c.sin_cupo.filter(function (x) { return x.fecha >= S.hoy; });
    const guardar = async function (ev) {
      err.textContent = '';
      for (let d = 1; d <= 7; d++) ESTUDIOS.forEach(function (e) { if (!(b.semana[d][e] >= 0)) b.semana[d][e] = 0; });
      try {
        const r = await conBoton(ev.currentTarget, function () { return api('cupos.guardar', { semana: b.semana, horas: b.horas, formulario: b.formulario }); });
        aplicarRespuesta(r, 'Configuración guardada.');
      } catch (e) { mostrarError(err, e); }
    };
    agregar(main, [
      h('div', { class: 'cab' }, h('h2', null, 'Control de cupos')),
      !admin ? h('div', { class: 'aviso info' }, 'Solo un administrador puede cambiar esta configuración. Usted puede consultarla.') : null,
      h('section', { class: 'panel' }, h('h3', null, 'Cupos por día de la semana'),
        h('p', { class: 'sub' }, 'Cuántas citas de cada estudio se pueden agendar cada día. 0 = ese día no se agenda ese estudio. La hora habitual es la que aparece al asignar una cita (se puede cambiar en cada una). Los cupos de resonancia se manejan en el módulo Resonancia Magnética Cardiaca.'),
        h('div', { class: 'tabla-scroll' }, tablaSemana), horasHabituales),
      h('section', { class: 'panel' }, h('h3', null, 'Formulario de solicitud'),
        h('p', { class: 'sub' }, 'El formulario de los hospitales está abierto siempre, salvo que lo desactive aquí (por ejemplo, en vacaciones del servicio).'),
        h('div', { class: 'fila-form' },
          h('label', { class: 'interruptor', style: 'flex:0 0 auto;min-height:42px' }, h('input', { type: 'checkbox', checked: b.formulario.activo, disabled: !admin, onchange: function (ev) { b.formulario.activo = ev.target.checked; } }), 'Recibir solicitudes'),
          h('div', { class: 'campo', style: 'flex:3 1 260px' }, h('label', { for: 'fo-msg' }, 'Mensaje cuando está desactivado'),
            h('input', { type: 'text', id: 'fo-msg', maxlength: 200, value: b.formulario.mensaje, disabled: !admin, placeholder: 'Ej. Se reanuda el lunes 5 de enero.', oninput: function (ev) { b.formulario.mensaje = ev.target.value; } })),
          admin ? h('div', { class: 'campo', style: 'flex:1 1 160px' }, h('label', { for: 'fo-cod' }, 'Código de acceso (opcional)'),
            h('input', { type: 'text', id: 'fo-cod', maxlength: 20, value: b.formulario.codigo, autocomplete: 'off', placeholder: 'Sin código', oninput: function (ev) { b.formulario.codigo = ev.target.value; } })) : null)),
      err,
      admin ? h('div', { style: 'margin:-4px 0 18px;display:flex;gap:10px;flex-wrap:wrap' },
        h('button', { class: 'btn primario', onclick: guardar }, 'Guardar cambios'),
        h('button', { class: 'btn', onclick: function () { S.cupos.borrador = null; pintar(); } }, 'Descartar')) : null,
      h('section', { class: 'panel' }, h('h3', null, 'Fechas sin cupos'),
        h('p', { class: 'sub' }, 'Días en que no se agendará un estudio (o ninguno), aunque normalmente tenga cupos: asuetos, congresos, equipo en reparación…'),
        admin ? h('form', { class: 'fila-form', onsubmit: async function (ev) {
          ev.preventDefault();
          if (!fecha.value) { tostada('Elija una fecha.', { error: true }); return; }
          try {
            const r = await api('sincupo.agregar', { fecha: fecha.value, estudio: estudio.value, motivo: motivo.value });
            const f = fecha.value;
            aplicarRespuesta(r, r.citas_afectadas ? null : 'Fecha sin cupos agregada.');
            if (r.citas_afectadas) {
              tostada('Atención: el ' + fechaSinAnio(f) + ' ya tenía ' + plural(r.citas_afectadas, 'cita', 'citas') + '. Reprográmelas.',
                { accion: { texto: 'Ver ese día', fn: function () { location.hash = '#/agenda/' + f; } } });
            }
          } catch (e) { tostada(e.message, { error: true }); }
        } },
          h('div', { class: 'campo' }, h('label', { for: 'sc-fecha' }, 'Fecha'), fecha),
          h('div', { class: 'campo' }, h('label', { for: 'sc-estudio' }, 'Estudio'), estudio),
          h('div', { class: 'campo', style: 'flex:2 1 220px' }, h('label', { for: 'sc-motivo' }, 'Motivo (opcional)'), motivo),
          h('button', { class: 'btn oscuro', type: 'submit' }, 'Quitar cupos ese día')) : null,
        futuras.length ? h('ul', { class: 'lista-simple', style: 'margin-top:10px' }, futuras.map(function (x) {
          return h('li', null, h('span', { class: 'crece' }, h('b', null, fechaLarga(x.fecha)), ' — ' + (x.estudio === 'TODOS' ? 'Todos los estudios' : x.estudio) + (x.motivo ? ' · ' + x.motivo : '')),
            admin ? h('button', { class: 'btn chico peligro', onclick: async function () {
              try { aplicarRespuesta(await api('sincupo.eliminar', { fecha: x.fecha, estudio: x.estudio }), 'Cupos restablecidos ese día.'); } catch (e) { tostada(e.message, { error: true }); }
            } }, 'Quitar') : null);
        })) : h('p', { style: 'color:#51606f;margin:10px 0 0' }, 'No hay fechas sin cupos programadas.'))
    ]);
  }

  /* ============================== estadísticas ============================== */
  function contar(filas, fn, orden) {
    const m = {};
    filas.forEach(function (f) { const k = fn(f) || 'Sin dato'; m[k] = (m[k] || 0) + 1; });
    let pares = Object.keys(m).map(function (k) { return [k, m[k]]; });
    if (orden) pares = orden.map(function (k) { return [k, m[k] || 0]; }).concat(pares.filter(function (p) { return orden.indexOf(p[0]) < 0; }).sort(function (a, b) { return b[1] - a[1]; }));
    else pares.sort(function (a, b) { return b[1] - a[1]; });
    return pares;
  }
  function grupoEdad(f) {
    if (f.edad === '') return 'Sin dato';
    const n = Number(f.edad);
    const g = GRUPOS_EDAD.filter(function (x) { return n >= x[1] && n <= x[2]; })[0];
    return g ? g[0] : 'Sin dato';
  }
  function especialidadBase(f) { return /^Otro/.test(f.especialidad) ? 'Otro' : f.especialidad; }
  function barras(pares, nombres) {
    const total = pares.reduce(function (s, p) { return s + p[1]; }, 0);
    const max = Math.max.apply(null, pares.map(function (p) { return p[1]; }).concat([1]));
    if (!total) return h('p', { style: 'color:#51606f;margin:0' }, 'Sin datos en este mes.');
    return h('div', { class: 'barras' }, pares.map(function (p) {
      const et = nombres ? nombres(p[0]) : p[0];
      return h('div', { class: 'barra-f' }, h('span', { class: 'et', title: p[0] }, et),
        h('span', { class: 'pista' }, p[1] ? h('span', { class: 'relleno', style: 'display:block;width:' + (p[1] / max * 100).toFixed(1) + '%' }) : null),
        h('span', { class: 'val' }, p[1], h('small', null, Math.round(p[1] / total * 100) + '%')));
    }));
  }
  function vistaEstadisticas(main) {
    const u = ui('stats', { mes: (S.hoy || new Date().toISOString().slice(0, 10)).slice(0, 7) });
    const cab = h('div', { class: 'cab' }, h('h2', null, 'Estadísticas de ' + MESES[Number(u.mes.slice(5)) - 1] + ' de ' + u.mes.slice(0, 4)),
      h('div', { class: 'campo no-imprimir', style: 'margin:0;flex:0 0 170px' }, h('label', { for: 'mes' }, 'Mes'),
        h('input', { type: 'month', id: 'mes', value: u.mes, max: (S.hoy || '').slice(0, 7), onchange: function (ev) { if (ev.target.value) { u.mes = ev.target.value; S.stats = null; pintar(); } } })),
      h('button', { class: 'btn no-imprimir', onclick: function () { window.print(); } }, 'Imprimir'));
    main.appendChild(cab);
    if (!S.stats || S.stats.mes !== u.mes) {
      main.appendChild(h('div', { class: 'vacio' }, 'Calculando…'));
      api('estadisticas', { mes: u.mes }).then(function (r) {
        S.stats = { mes: r.mes, filas: r.filas.map(function (arr) { const o = {}; r.columnas.forEach(function (c, i) { o[c] = arr[i]; }); return o; }) };
        if (ruta()[0] === 'estadisticas') pintar();
      }).catch(function (e) { if (ruta()[0] === 'estadisticas') { main.lastChild.textContent = e.message; } });
      return;
    }
    const mes = u.mes;
    const filas = S.stats.filas;
    const recibidas = filas.filter(function (f) { return f.fecha.slice(0, 7) === mes; });
    const realizados = filas.filter(function (f) { return f.estado === 'REALIZADO' && f.fecha_cierre.slice(0, 7) === mes; });
    const noReal = filas.filter(function (f) { return f.estado === 'NO REALIZADO' && f.fecha_cierre.slice(0, 7) === mes; });
    const pendientes = recibidas.filter(function (f) { return f.estado === 'PENDIENTE'; });
    const citasMes = filas.filter(function (f) { return f.cita_fecha.slice(0, 7) === mes; });
    // Para la inasistencia solo cuentan las citas que ya ocurrieron y tienen resultado.
    const citasCumplidas = citasMes.filter(function (f) { return f.cita_fecha <= S.hoy && (f.estado === 'REALIZADO' || f.motivo_no === NO_ACUDIO); });
    const noAcudio = citasCumplidas.filter(function (f) { return f.motivo_no === NO_ACUDIO; });
    const avisaron = citasMes.filter(function (f) { return f.motivo_no === NO_ACUDIRA; });
    const sobrecupos = citasMes.filter(function (f) { return f.sobrecupo === 'SI'; });
    const conEspera = citasMes.filter(function (f) { return f.cita_fecha && f.fecha && f.origen !== 'HISTÓRICO'; });
    const espera = function (lista) {
      if (!lista.length) return null;
      const d = lista.map(function (f) { return Math.max(0, diasEntre(f.fecha, f.cita_fecha)); }).sort(function (a, b) { return a - b; });
      return { n: d.length, prom: d.reduce(function (s, x) { return s + x; }, 0) / d.length, mediana: d[Math.floor((d.length - 1) / 2)], max: d[d.length - 1] };
    };
    const eTodas = espera(conEspera);
    const kpi = function (clase, v, t) { return h('div', { class: 'kpi ' + clase }, h('div', { class: 'v' }, v), h('div', { class: 't' }, t)); };
    const porMedico = contar(realizados, function (f) { return f.realizado_por; });
    const estudiosUsados = ESTUDIOS.concat(realizados.map(function (f) { return f.estudio; })).filter(function (e, i, a) { return a.indexOf(e) === i && realizados.some(function (f) { return f.estudio === e; }); });
    const cruce = h('table', { class: 'cruce' },
      h('thead', null, h('tr', null, h('th', null, 'Médico'), estudiosUsados.map(function (e) { return h('th', null, e); }), h('th', { class: 'tot' }, 'Total'))),
      h('tbody', null, porMedico.map(function (p) {
        return h('tr', null, h('td', null, p[0]), estudiosUsados.map(function (e) {
          return h('td', null, realizados.filter(function (f) { return f.realizado_por === p[0] && f.estudio === e; }).length || '·');
        }), h('td', { class: 'tot' }, p[1]));
      })),
      h('tfoot', null, h('tr', null, h('td', null, 'Total'), estudiosUsados.map(function (e) { return h('td', null, realizados.filter(function (f) { return f.estudio === e; }).length); }), h('td', null, realizados.length))));
    // Inasistencia por hospital
    const hosp = {};
    citasMes.forEach(function (f) {
      const x = hosp[f.hospital] = hosp[f.hospital] || { citas: 0, real: 0, no: 0, aviso: 0 };
      if (f.motivo_no === NO_ACUDIRA) x.aviso++;
      else if (f.cita_fecha <= S.hoy && (f.estado === 'REALIZADO' || f.motivo_no === NO_ACUDIO)) { x.citas++; if (f.motivo_no === NO_ACUDIO) x.no++; else x.real++; }
    });
    const filasHosp = Object.keys(hosp).filter(function (k) { return hosp[k].citas || hosp[k].aviso; }).sort(function (a, b) { return hosp[b].no - hosp[a].no || hosp[b].citas - hosp[a].citas; });
    const tablaInasistencia = h('table', { class: 'cruce' },
      h('thead', null, h('tr', null, h('th', null, 'Hospital'), h('th', null, 'Citas'), h('th', null, 'Realizados'), h('th', null, 'No acudió'), h('th', null, '% inasistencia'), h('th', null, 'Avisó que no vendría'))),
      h('tbody', null, filasHosp.map(function (k) {
        const x = hosp[k], pct = x.citas ? Math.round(x.no / x.citas * 100) : 0;
        return h('tr', null, h('td', null, hospCorto(k)), h('td', null, x.citas), h('td', null, x.real), h('td', null, x.no || '·'), h('td', { class: pct >= 25 ? 'rojo' : '' }, x.citas ? pct + '%' : '–'), h('td', null, x.aviso || '·'));
      })),
      h('tfoot', null, h('tr', null, h('td', null, 'Total'), h('td', null, citasCumplidas.length), h('td', null, citasCumplidas.length - noAcudio.length), h('td', null, noAcudio.length),
        h('td', null, citasCumplidas.length ? Math.round(noAcudio.length / citasCumplidas.length * 100) + '%' : '–'), h('td', null, avisaron.length))));
    const tablaEspera = h('table', { class: 'cruce' },
      h('thead', null, h('tr', null, h('th', null, 'Prioridad'), h('th', null, 'Citas'), h('th', null, 'Promedio'), h('th', null, 'Mediana'), h('th', null, 'Máximo'))),
      h('tbody', null, PRIORIDADES.map(function (p) {
        const e = espera(conEspera.filter(function (f) { return f.prioridad === p; }));
        return h('tr', null, h('td', null, p), h('td', null, e ? e.n : 0), h('td', null, e ? e.prom.toFixed(1) + ' d' : '–'), h('td', null, e ? e.mediana + ' d' : '–'), h('td', null, e ? e.max + ' d' : '–'));
      })));
    const panel = function (titulo, contenido, clase, sub) { return h('section', { class: 'panel ' + (clase || '') }, h('h3', null, titulo), sub ? h('p', { class: 'sub' }, sub) : null, contenido); };
    const R = 'Estudios realizados';
    agregar(main, [
      h('div', { class: 'kpis' }, kpi('a', realizados.length, 'Estudios realizados'), kpi('b', recibidas.length, 'Solicitudes recibidas'),
        kpi('c', noAcudio.length, 'Pacientes que no acudieron'), kpi('d', pendientes.length, 'Recibidas en el mes y aún pendientes'),
        kpi('b', eTodas ? eTodas.prom.toFixed(1) + ' d' : '–', 'Espera promedio de solicitud a cita')),
      h('div', { class: 'graficas' },
        panel('Estudios realizados por tipo', barras(contar(realizados, function (f) { return f.estudio; }, ESTUDIOS))),
        panel('Estudios realizados por médico', barras(porMedico)),
        realizados.length ? panel('Médico por tipo de estudio', h('div', { class: 'tabla-scroll' }, cruce), 'todo') : null,
        panel('Por grupo de edad', barras(contar(realizados, grupoEdad, GRUPOS_EDAD.map(function (g) { return g[0]; }))), '', R),
        panel('Por sexo', barras(contar(realizados, function (f) { return f.sexo; }, ['Femenino', 'Masculino'])), '', R),
        panel('Por hospital que solicita', barras(contar(realizados, function (f) { return f.hospital; }), hospCorto), '', R),
        panel('Por especialidad que solicita', barras(contar(realizados, especialidadBase, ESPECIALIDADES.filter(function (e) { return realizados.some(function (f) { return especialidadBase(f) === e; }); }))), '', R),
        panel('Por prioridad', barras(contar(realizados, function (f) { return f.prioridad; }, PRIORIDADES)), '', R),
        panel('Solicitudes cerradas sin realizar', barras(contar(noReal, function (f) { return f.motivo_no; }, S.motivos.filter(function (m) { return noReal.some(function (f) { return f.motivo_no === m; }); }))), '', 'Por motivo'),
        panel('Solicitudes recibidas por hospital', barras(contar(recibidas, function (f) { return f.hospital; }), hospCorto), '', 'Todas las recibidas en el mes, se hayan realizado o no'),
        panel('Solicitudes recibidas por estudio', barras(contar(recibidas, function (f) { return f.estudio; }, ESTUDIOS)), '', 'Todas las recibidas en el mes'),
        filasHosp.length ? panel('Inasistencia por hospital', h('div', { class: 'tabla-scroll' }, tablaInasistencia), 'todo',
          'Citas del mes que ya ocurrieron y tienen resultado. "Avisó que no vendría" son las canceladas con tiempo (liberaron el cupo).') : null,
        conEspera.length ? panel('Días de espera de solicitud a cita', h('div', { class: 'tabla-scroll' }, tablaEspera), '',
          'Citas del mes. ' + plural(sobrecupos.length, 'cita se dio', 'citas se dieron') + ' en sobrecupo.') : null),
      h('p', { style: 'color:#51606f;font-size:13px' }, 'Los estudios realizados se cuentan en el mes en que se marcaron como realizados; las solicitudes recibidas, en el mes en que se enviaron; las citas, en el mes de la cita. En los registros de la hoja anterior, la fecha de cierre es la fecha de la solicitud.')
    ]);
  }

  /* ============================== usuarios y médicos ============================== */
  /** Dentro de SIC, los usuarios y sus permisos se administran en un solo lugar. */
  function panelUsuariosSIC() {
    return h('section', { class: 'panel', id: 'panel-usuarios' }, h('h3', null, 'Usuarios'),
      h('p', { class: 'sub' }, 'Las personas y su rol en este módulo se administran en SIC › Administración › Usuarios.'),
      h('button', { class: 'btn', onclick: MARCO.irASIC }, 'Ir a SIC'));
  }

  function vistaAdmin(main) {
    if (!MARCO && !S.usuarios) {
      main.appendChild(h('div', { class: 'vacio' }, 'Cargando…'));
      api('usuarios.listar').then(function (r) { S.usuarios = r.usuarios; if (ruta()[0] === 'admin') pintar(); })
        .catch(function (e) { if (ruta()[0] === 'admin') { main.textContent = ''; main.appendChild(h('div', { class: 'aviso error' }, e.message)); } });
      return;
    }
    const guardarMedicos = async function (lista, mensaje) {
      try { const r = await api('medicos.guardar', { medicos: lista }); S.medicos = r.medicos; pintar(); tostada(mensaje); } catch (e) { tostada(e.message, { error: true }); }
    };
    const nuevoMedico = h('input', { type: 'text', id: 'nm', maxlength: 60, placeholder: 'Ej. Dra. Apellido' });
    const actualizar = async function (cambio, mensaje) {
      try { const r = await api('usuarios.actualizar', cambio); S.usuarios = r.usuarios; pintar(); tostada(mensaje); } catch (e) { tostada(e.message, { error: true }); pintar(); }
    };
    const nu = { usuario: h('input', { type: 'text', id: 'nu-u', autocapitalize: 'none', autocomplete: 'off', placeholder: 'ej. chernandez' }),
      nombre: h('input', { type: 'text', id: 'nu-n', autocomplete: 'off', placeholder: 'Nombre completo' }),
      rol: selector([['medico', 'Médico'], ['admin', 'Administrador']], 'medico', { id: 'nu-r' }),
      clave: h('input', { type: 'text', id: 'nu-c', autocomplete: 'off', placeholder: 'Mínimo 8 caracteres' }) };
    const errU = cajaError();
    agregar(main, [
      h('section', { class: 'panel' }, h('h3', null, 'Médicos que realizan estudios'),
        h('p', { class: 'sub' }, 'Esta lista aparece al asignar citas y al marcar quién realizó cada estudio. Si un médico ya no está, desactívelo: sus estudios anteriores se conservan.'),
        h('ul', { class: 'lista-simple' }, S.medicos.map(function (m, i) {
          return h('li', null, h('span', { class: 'crece' }, h('b', null, m.nombre), m.activo ? '' : ' (inactivo)'),
            h('button', { class: 'btn chico', onclick: function () {
              guardarMedicos(S.medicos.map(function (x, j) { return { nombre: x.nombre, activo: j === i ? !x.activo : x.activo }; }), m.activo ? 'Médico desactivado.' : 'Médico activado.');
            } }, m.activo ? 'Desactivar' : 'Activar'));
        })),
        h('form', { class: 'fila-form', style: 'margin-top:10px', onsubmit: function (ev) {
          ev.preventDefault();
          if (nuevoMedico.value.trim().length < 3) { tostada('Escriba el nombre del médico.', { error: true }); return; }
          guardarMedicos(S.medicos.concat([{ nombre: nuevoMedico.value, activo: true }]), 'Médico agregado.');
        } }, h('div', { class: 'campo' }, h('label', { for: 'nm' }, 'Agregar médico'), nuevoMedico), h('button', { class: 'btn oscuro', type: 'submit' }, 'Agregar'))),
      MARCO ? panelUsuariosSIC() : h('section', { class: 'panel' }, h('h3', null, 'Usuarios de la app de censos'),
        h('p', { class: 'sub' }, 'Cada persona debe tener su propio usuario. Los administradores pueden cambiar cupos, usuarios y médicos; los médicos ven los censos, agendan citas y marcan estudios.'),
        h('ul', { class: 'lista-simple' }, S.usuarios.map(function (x) {
          const propio = x.usuario === S.usuario.usuario;
          return h('li', null, h('span', { class: 'crece' }, h('b', null, x.nombre), ' · ' + x.usuario + (x.activo ? '' : ' (inactivo)') + (x.debe_cambiar ? ' · clave temporal' : '')),
            selector([['medico', 'Médico'], ['admin', 'Administrador']], x.rol, { style: 'width:auto', disabled: propio, 'aria-label': 'Rol de ' + x.usuario,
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
        errU),
      panelPlantillas(),
      panelReportes()
    ]);
  }
  /* ---------- plantillas de comentario ---------- */
  function panelPlantillas() {
    const guardar = async function (lista, mensaje) {
      const r = await api('plantillas.guardar', { plantillas: lista });
      S.plantillas = r.plantillas;
      pintar();
      tostada(mensaje);
    };
    const editar = function (i) {
      const p = i >= 0 ? S.plantillas[i] : { nombre: '', estudio: '', texto: '' };
      modalChico(i >= 0 ? 'Editar plantilla' : 'Nueva plantilla', function (cerrar) {
        const err = cajaError();
        const nombre = h('input', { type: 'text', id: 'pl-n', maxlength: '60', value: p.nombre, 'data-foco': true, placeholder: 'Ej. Ecocardiograma normal' });
        const estudio = selector([['', 'Todos los estudios']].concat(ESTUDIOS.map(function (e) { return [e, e]; })), p.estudio, { id: 'pl-e' });
        const texto = h('textarea', { id: 'pl-t', rows: '9', maxlength: '5000' });
        texto.value = p.texto;
        const btn = h('button', { class: 'btn primario ancho', type: 'submit' }, 'Guardar plantilla');
        return h('form', { onsubmit: async function (ev) {
          ev.preventDefault();
          const lista = S.plantillas.slice();
          const nueva = { nombre: nombre.value, estudio: estudio.value, texto: texto.value };
          if (i >= 0) lista[i] = nueva; else lista.push(nueva);
          try { await conBoton(btn, function () { return guardar(lista, i >= 0 ? 'Plantilla actualizada.' : 'Plantilla agregada.'); }); cerrar(); } catch (e) { mostrarError(err, e); }
        } },
        h('div', { class: 'campo' }, h('label', { for: 'pl-n' }, 'Nombre'), nombre),
        h('div', { class: 'campo' }, h('label', { for: 'pl-e' }, 'Aparece en'), estudio),
        h('div', { class: 'campo' }, h('label', { for: 'pl-t' }, 'Texto'), texto), err, btn);
      });
    };
    return h('section', { class: 'panel' }, h('h3', null, 'Plantillas de comentario'),
      h('p', { class: 'sub' }, 'Textos prehechos que se pueden insertar en el comentario de cada solicitud. Si elige un estudio, la plantilla solo aparece en las solicitudes de ese estudio.'),
      S.plantillas.length ? h('ul', { class: 'lista-simple' }, S.plantillas.map(function (p, i) {
        return h('li', null, h('span', { class: 'crece' }, h('b', null, p.nombre), ' · ' + (p.estudio || 'Todos los estudios'), h('div', { class: 'tenue recorte' }, p.texto)),
          h('button', { class: 'btn chico', onclick: function () { editar(i); } }, 'Editar'),
          h('button', { class: 'btn chico peligro', onclick: async function () {
            if (!(await preguntar('¿Eliminar la plantilla?', '"' + p.nombre + '" dejará de aparecer. Los comentarios ya guardados no cambian.', 'Sí, eliminar', 'Cancelar', 'peligro'))) return;
            try { await guardar(S.plantillas.filter(function (x, j) { return j !== i; }), 'Plantilla eliminada.'); } catch (e) { tostada(e.message, { error: true }); }
          } }, 'Eliminar'));
      })) : h('p', { class: 'tenue', style: 'margin:0' }, 'Aún no hay plantillas.'),
      h('button', { class: 'btn oscuro', style: 'margin-top:12px', onclick: function () { editar(-1); } }, 'Nueva plantilla'));
  }

  /** Espacio usado en la cuenta de Google del sistema (los estudios Holter pesan 100 a 200 MB cada uno). */
  function espacioDrive(x) {
    if (!x || !(x.limite > 0)) return null;
    const gb = function (n) { return (n / 1073741824).toFixed(1).replace('.', ',') + ' GB'; };
    const pct = Math.round(100 * x.usado / x.limite);
    return h('div', { class: pct >= 80 ? 'aviso alerta' : 'tenue', style: 'margin-top:10px' },
      'Espacio de Google usado por la cuenta del sistema: ' + gb(x.usado) + ' de ' + gb(x.limite) + ' (' + pct + ' %).',
      pct >= 80 ? ' Vacíe la papelera de Drive o cambie BORRADO_DEFINITIVO a true en el servidor (guía, sección 13).' : '',
      h('div', { class: 'progreso-barra', style: 'margin-top:6px;max-width:420px' }, h('span', { style: 'width:' + Math.min(100, pct) + '%' })));
  }

  /* ---------- censo automático de reportes y estudios ---------- */
  function panelReportes() {
    const titulo = h('h3', null, 'Censo automático de reportes y estudios');
    const e = S.estadoReportes;
    if (!e || e.cargando) {
      if (!e) {
        S.estadoReportes = { cargando: true };
        api('reportes.estado').then(function (r) { S.estadoReportes = r; }).catch(function (x) { S.estadoReportes = { error: x.message }; })
          .then(function () { if (ruta()[0] === 'admin' && !modalesAbiertos()) pintar(); });
      }
      return h('section', { class: 'panel' }, titulo, h('div', { class: 'vacio' }, 'Cargando…'));
    }
    if (e.error) return h('section', { class: 'panel' }, titulo, h('div', { class: 'aviso error' }, e.error));
    const ejecutar = async function (btn, completo) {
      if (completo && !(await preguntar('¿Revisar todas las carpetas?', 'Se revisan todos los archivos de las tres carpetas, no solo los nuevos. Los que ya están en el censo no se duplican. Puede tardar unos minutos.', 'Sí, revisar todo', 'Cancelar'))) return;
      try {
        const r = await conBoton(btn, function () { return api('reportes.ejecutar', { completo: !!completo }); });
        S.estadoReportes = r;
        const x = r.resultado;
        tostada(plural(x.nuevos, 'archivo nuevo', 'archivos nuevos') + ' en el censo · ' + plural(x.automaticos, 'vinculado', 'vinculados') + ' · ' + x.revisar + ' por revisar' +
          (x.papelera ? ' · ' + x.papelera + ' a la papelera' : '') + (x.errores && x.errores.length ? ' · ' + plural(x.errores.length, 'carpeta con error', 'carpetas con error') : ''), { error: !!(x.errores && x.errores.length) });
        await sincronizar(true);
      } catch (err) { tostada(err.message, { error: true }); }
      pintar();
    };
    const fuentes = e.fuentes || [];
    return h('section', { class: 'panel' }, titulo,
      h('p', { class: 'sub' }, 'Cada hora, de ' + e.horario + ', se censan tres carpetas de Drive: reportes de ecocardiograma, reportes de Holter (BTL y Norav) y estudios Holter (.zip y .cmszip). Quince minutos después se vinculan con las solicitudes que no los tienen. Reportes: si coinciden expediente, nombre y fecha de nacimiento se vinculan solos; con dos datos (siempre el nombre) quedan "por revisar". Estudios: expediente y nombre se vinculan solos; solo uno de los dos queda "por revisar".'),
      !e.drive_api ? h('div', { class: 'aviso error' }, 'Falta activar el servicio "Drive API" en el editor de Apps Script. Vea la guía de instalación, sección 12.') : null,
      e.drive_api && !e.activo ? h('div', { class: 'aviso alerta' }, 'La revisión automática no está activada. En el editor de Apps Script ejecute una vez la función "activarReportes" (guía de instalación, sección 12).') : null,
      h('dl', { class: 'datos' }, dato('Revisión automática', e.activo ? 'Activa' : 'Inactiva'),
        dato('Ecocardiogramas desde', fechaCorta(e.desde)), dato('Holter desde', fechaCorta(e.holter_desde)), dato('Última vinculación', e.ultima_vinculacion)),
      h('div', { class: 'tabla-scroll', style: 'margin-top:12px' }, h('table', { class: 'cruce fuentes' },
        h('thead', null, h('tr', null, ['Carpeta', 'En el censo', 'Vinculados', 'Por revisar', 'Último censo'].map(function (t) { return h('th', null, t); }))),
        h('tbody', null, fuentes.map(function (f) {
          return h('tr', null, h('td', null, h('a', { href: 'https://drive.google.com/drive/folders/' + f.carpeta, target: '_blank', rel: 'noopener' }, f.titulo),
            f.error ? h('div', { class: 'error-fuente' }, f.error) : null),
          h('td', null, String(f.censados)), h('td', null, String(f.vinculados)), h('td', null, String(f.por_revisar)), h('td', null, f.ultimo_censo || '—'));
        })))),
      e.papelera ? h('p', { class: 'tenue', style: 'margin:10px 0 0' }, 'Estudios Holter ' + (e.papelera.definitivo ? 'se borran de Drive ' : 'van a la papelera de Drive ') +
        e.papelera.dias + ' días después de notificar el reporte. ' +
        plural(e.papelera.en_espera, 'estudio notificado en espera', 'estudios notificados en espera') + '. Última revisión: ' + (e.papelera.ultima || 'aún no') + '.') : null,
      espacioDrive(e.espacio),
      h('div', { class: 'acciones-rep', style: 'margin-top:14px' },
        h('button', { class: 'btn oscuro', disabled: !e.drive_api, onclick: function (ev) { ejecutar(ev.currentTarget, false); } }, 'Censar y vincular ahora'),
        h('button', { class: 'btn', disabled: !e.drive_api, onclick: function (ev) { ejecutar(ev.currentTarget, true); } }, 'Revisar todas las carpetas')));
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
    if (ruta()[0] !== 'admin') S.usuarios = S.estadoReportes = null;
    S.panel = null;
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
