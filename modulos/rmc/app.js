/* Resonancia Magnética Cardiaca — módulo de SIC.
   Reúne las resonancias de hospitales periféricos, de hospitalización y de consulta externa: citas, agenda de la semana, censo y solicitud manual.
   La cita y el reporte se guardan en la base de cada procedencia, así que se ven también en Periféricos y en Hospitalizados.
   Los datos de pacientes viven solo en memoria: no se guardan en el dispositivo.
   Dos roles: administrador (todo) y médico (solo el formulario de solicitud manual). */
(function () {
  'use strict';

  const CFG = window.APP_CONFIG || {};
  const MARCO = window.SIC_MARCO || null;
  const DOCW = window.DOCUMENTOS_RMC;
  const $app = document.getElementById('app');
  const $capas = document.getElementById('capas');
  const NOMBRE_SERVICIO = CFG.NOMBRE_SERVICIO || 'Servicio de Cardiología';

  const BASES = { perif: 'Hospitales periféricos', hosp: 'Hospitalización', ce: 'Consulta externa', amb: 'Ambulatorio' };
  const BASES_CITA = ['perif', 'hosp', 'ce'];   // las que se agendan aquí; las de Ambulatorio solo aparecen en el censo
  const BASE_CORTA = { perif: 'Periféricos', hosp: 'Hospitalización', ce: 'Consulta externa', amb: 'Ambulatorio' };
  const NOMBRE_AREA = { hospitalizacion: 'Hospitalización', intensivos: 'Cuidados intensivos', intermedios: 'Cuidados intermedios', cardio_cxcv: 'Cardiología y cirugía cardiovascular',
    cirugia: 'Cirugía', hemato_onco: 'Hematología / Oncología', emergencia: 'Emergencia' };
  const PRIORIDADES = ['Emergencia', 'Urgencia', 'A demanda'];
  const NO_ACUDIRA = 'No podrá acudir';
  const NO_ACUDIO = 'Paciente no acudió';
  const NO_PROCEDE = 'No procede';
  const LETRAS_DIA = ['L', 'M', 'X', 'J', 'V', 'S', 'D'];
  const NOMBRES_DIA = ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo'];
  const DIA_CORTO = ['lun', 'mar', 'mié', 'jue', 'vie', 'sáb', 'dom'];
  const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
  const MES_CORTO = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

  const S = {
    token: '', usuario: null, medicos: [], motivos: [], config: null, hoy: '', filas: new Map(), errores: [], sincronizado: '', cargando: false, errorCarga: '',
    ui: {}, archivos: new Map(), panel: null, detalleAbierto: null,
    ecos: {}, ecosEstado: '', ecosErrores: [],          // ecocardiogramas de cada paciente: '' | cargando | listo | error
    manual: null, pendientesDoc: null, doc: null        // solicitud manual que se escribe, las que esperan documentos y la que está abierta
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
  function esAdmin() { return !!S.usuario && S.usuario.rol === 'admin'; }

  async function api(action, datos, reintento) {
    if (!CFG.API_URL || /PEGAR_AQUI/.test(CFG.API_URL)) {
      const e0 = new Error('El módulo aún no está conectado. Falta pegar la dirección de su Apps Script en modulos/rmc/config.js.');
      e0.code = 'CONFIG';
      throw e0;
    }
    try { S.token = await MARCO.token(!!reintento); } catch (e) { if (e.code === 'SESION') cerrarSesion(e.message); throw e; }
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
      if (j.code === 'SESION' && !reintento) return api(action, datos, true);   // acceso vencido: se renueva y se repite
      const e2 = new Error(j.error || 'Ocurrió un error.');
      e2.code = j.code;
      e2.datos = j.datos;
      if (j.code === 'SESION') cerrarSesion(j.error);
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

  /* ============================== sesión y arranque ============================== */
  function cerrarSesion(mensaje) {
    S.usuario = null;
    S.filas = new Map();
    S.archivos.forEach(soltarArchivo);
    S.archivos = new Map();
    S.panel = S.manual = S.doc = S.pendientesDoc = null;
    S.ecos = {};
    S.ecosEstado = '';
    $capas.textContent = '';
    document.body.style.overflow = '';
    pintarAviso(mensaje);
  }
  /** Aquí no hay pantalla de ingreso: si algo impide abrir el módulo, se explica y se ofrece reintentar o volver a SIC. */
  function pintarAviso(mensaje) {
    $app.textContent = '';
    $app.appendChild(h('div', { class: 'acceso' }, h('div', { class: 'caja' },
      h('img', { src: 'icons/icon-192.png', alt: '' }), h('h1', null, 'Resonancia Magnética Cardiaca'),
      h('div', { class: 'aviso alerta', role: 'alert' }, mensaje || 'No se pudo abrir el módulo.'),
      h('button', { class: 'btn primario ancho', onclick: arrancar }, 'Reintentar'),
      h('button', { class: 'btn ancho', style: 'margin-top:10px', onclick: function () { if (MARCO) MARCO.irASIC(); else location.href = '../../'; } }, 'Volver a SIC'),
      h('p', { class: 'tenue', style: 'font-size:13px;margin:14px 0 0' }, 'Si continúa, el administrador puede ver la causa en SIC › Administración › Módulos › Revisar módulos.'))));
  }
  async function arrancar() {
    if (!MARCO) { pintarAviso('Este módulo se abre desde SIC.'); return; }
    $app.textContent = '';
    $app.appendChild(h('p', { class: 'cargando-inicial' }, 'Cargando…'));
    // Los datos se piden a la vez que el inicio. Si es médico, el servidor niega la lista: no la necesita.
    const quien = MARCO.persona();
    const lista = quien && quien.rol === 'admin' ? api('solicitudes.listar') : null;
    if (lista) lista.catch(function () { /* el error lo muestra sincronizar() */ });
    try { aplicarInicio(await api('inicio')); } catch (e) { if (e.code !== 'SESION') pintarAviso(e.message); return; }
    if (!esAdmin()) { location.replace('#/manual'); pintar(); cargarPendientesDoc(); return; }
    pintar();
    cargarPendientesDoc();
    await sincronizar(false, lista);
  }
  function aplicarInicio(r) {
    S.usuario = r.usuario;
    S.hoy = r.fecha;
    S.medicos = r.medicos || [];
    S.motivos = r.motivos_no || [];
    S.config = r.config || null;
  }
  function menuCuenta() {
    modalChico(S.usuario.nombre, function () {
      return [h('p', { style: 'margin:0 0 14px;color:#51606f' }, 'Usuario: ' + S.usuario.usuario + ' · ' + (esAdmin() ? 'Administrador' : 'Médico')),
        h('p', { style: 'margin:0 0 14px' }, 'Su contraseña y sus permisos se administran en SIC.'),
        h('div', { style: 'display:grid;gap:10px' }, h('button', { class: 'btn', onclick: MARCO.irASIC }, 'Volver a SIC'),
          h('button', { class: 'btn peligro', onclick: MARCO.salir }, 'Cerrar sesión de SIC'))];
    });
  }

  /* ============================== datos ============================== */
  function preparar(o) {
    o.prioridad = String(o.prioridad || '').replace(/^I+\.\s*/, '');       // Hospitalizados las guarda como "II. Urgencia"
    o.pN = PRIORIDADES.indexOf(o.prioridad) + 1 || 9;
    o.edadN = o.edad === '' ? -1 : Number(o.edad);
    o.origenTexto = o.base === 'perif' ? hospCorto(o.hospital) : o.base === 'hosp' ? o.servicio : o.base === 'amb' ? (o.hospital === 'Ambulatorio' ? '' : o.hospital) : 'Consulta externa';
    o.fechaCenso = o.cita_fecha || o.fecha_estudio || '';
    o.origenDetalle = o.base === 'perif' ? o.especialidad : o.base === 'hosp' ? (NOMBRE_AREA[o.area] || o.area) + (o.cama ? ' · cama ' + o.cama : '') : o.base === 'amb' ? '' : o.medico;
    o.busca = norm([BASES[o.base], o.nombre, o.expediente, o.origenTexto, o.origenDetalle, o.folio].join(' '));
    return o;
  }
  function aplicarFila(r) { const o = preparar(r.solicitud); S.filas.set(o.id, o); return o; }
  async function sincronizar(silencioso, previa) {
    if (S.cargando || !S.usuario || !esAdmin()) return;
    S.cargando = true;
    if (!silencioso) pintar();
    try {
      const r = previa ? await previa : (await Promise.all([api('solicitudes.listar'), api('inicio').then(aplicarInicio)]))[0];
      S.filas = new Map();
      r.solicitudes.forEach(function (o) { preparar(o); S.filas.set(o.id, o); });
      S.hoy = r.fecha;
      S.errores = r.errores || [];
      S.sincronizado = r.hora;
      S.errorCarga = '';
    } catch (e) { if (e.code !== 'SESION') S.errorCarga = e.message; }
    S.cargando = false;
    if (S.usuario) { pintar(); cargarEcos(false); }
  }
  function filasArr() { return Array.from(S.filas.values()); }
  function repintarSiSePuede() { if (!modalesAbiertos() && !escribiendo()) pintar(); }
  function escribiendo() {
    const a = document.activeElement;
    return a && /^(INPUT|SELECT|TEXTAREA)$/.test(a.tagName) && $app.contains(a);
  }

  /** Busca los ecocardiogramas de los pacientes (tarda unos segundos: se hace aparte, sin detener la pantalla). */
  async function cargarEcos(fresco) {
    if (S.ecosEstado === 'cargando' || !S.filas.size) return;
    S.ecosEstado = 'cargando';
    try {
      const r = await api('ecos', { fresco: !!fresco, ids: Array.from(S.filas.keys()) });
      S.ecos = r.ecos || {};
      S.ecosErrores = r.errores || [];
      S.ecosEstado = 'listo';
    } catch (e) { S.ecosEstado = 'error'; S.ecosErrores = [e.message]; }
    if (S.detalleAbierto) S.detalleAbierto.ecos();
    repintarSiSePuede();
  }

  /* ============================== cupos ============================== */
  function cuposDia(fecha) {
    if (!S.config) return { cupos: 0, motivo: '', propio: false };
    const x = S.config.fechas.filter(function (f) { return f.fecha === fecha; })[0];
    return x ? { cupos: x.cupos, motivo: x.motivo, propio: true } : { cupos: S.config.semana[diaSemana(fecha)].cupos, motivo: '', propio: false };
  }
  function horaHabitual(fecha) {
    if (!S.config) return '07:00';
    if (fecha) return S.config.semana[diaSemana(fecha)].hora;
    const d = [4, 6, 1, 2, 3, 5, 7].filter(function (x) { return S.config.semana[x].cupos > 0; })[0] || 4;
    return S.config.semana[d].hora;
  }
  /** Una cita ocupa cupo mientras está pendiente, si se realizó o si el paciente no se presentó. */
  function ocupa(f) { return !!f.cita_fecha && (f.estado === 'PENDIENTE' || f.estado === 'REALIZADO' || (f.estado === 'NO REALIZADO' && f.motivo_no === NO_ACUDIO)); }
  function usados(fecha, excluirId) { return filasArr().filter(function (f) { return f.cita_fecha === fecha && f.id !== excluirId && ocupa(f); }).length; }
  function citasDe(fecha) {
    return filasArr().filter(function (f) { return f.cita_fecha === fecha; })
      .sort(function (a, b) { return (a.motivo_no === NO_ACUDIRA) - (b.motivo_no === NO_ACUDIRA) || cmp(a.cita_hora, b.cita_hora) || a.pN - b.pN || a.nombre.localeCompare(b.nombre, 'es'); });
  }
  function resumenDia(fecha) {
    const k = cuposDia(fecha), n = usados(fecha);
    return { usados: n, cupos: k.cupos, motivo: k.motivo, propio: k.propio, clase: k.cupos === 0 && n === 0 ? 'sin' : n < k.cupos ? 'libre' : 'lleno' };
  }
  function proximasLibres(desde, cuantas) {
    const out = [];
    for (let i = 0; i < 120 && out.length < cuantas; i++) {
      const d = sumarDias(desde, i), r = resumenDia(d);
      if (r.cupos > r.usados) out.push({ fecha: d, libres: r.cupos - r.usados });
    }
    return out;
  }

  /* ============================== marco general ============================== */
  function barra(titulo, sub, conVolver) {
    return h('header', { class: 'barra' }, h('div', { class: 'barra-int' },
      conVolver ? h('a', { class: 'btn-barra', href: conVolver }, conVolver === '#/' ? '‹ Inicio' : '‹ Volver') : h('img', { class: 'logo', src: 'icons/icon-192.png', alt: '' }),
      h('h1', null, titulo, sub ? h('small', null, sub) : null),
      esAdmin() ? h('button', { class: 'btn-barra no-imprimir', title: 'Actualizar datos', onclick: function () { S.ecosEstado = ''; sincronizar().then(function () { cargarEcos(true); }); cargarPendientesDoc(); } },
        '↻', h('span', { class: 'txt' }, S.cargando ? ' Actualizando…' : ' Actualizar')) : null,
      h('button', { class: 'btn-barra no-imprimir', onclick: menuCuenta, 'aria-label': 'Mi cuenta' }, S.usuario ? S.usuario.usuario : '')));
  }
  function ruta() { return location.hash.replace(/^#\/?/, '').split('/'); }

  function pintar() {
    if (!S.usuario) return;
    const y = window.scrollY;
    const activo = document.activeElement && $app.contains(document.activeElement) ? document.activeElement : null;
    const foco = activo && activo.id ? { id: activo.id, pos: activo.tagName === 'INPUT' && /^(text|search)$/.test(activo.type) ? activo.selectionStart : null } : null;
    let r = ruta();
    if (!esAdmin() && r[0] !== 'documentos') r = ['manual'];   // el médico solo registra solicitudes
    $app.textContent = '';
    const main = h('main', { class: 'contenido' });
    let titulo = 'Resonancia Magnética Cardiaca', sub = S.hoy ? fechaLarga(S.hoy) : '', volver = '#/';
    if (S.errorCarga) main.appendChild(h('div', { class: 'aviso error', role: 'alert' }, S.errorCarga));
    if (S.errores.length) main.appendChild(h('div', { class: 'aviso alerta', role: 'alert' }, h('b', null, 'Lista incompleta. '), 'No se pudo leer: ' + S.errores.join(' ')));
    if (r[0] === 'pendientes') { titulo = 'Solicitudes pendientes'; vistaCitas(main); }
    else if (r[0] === 'semana') { titulo = 'Agenda de la semana'; vistaSemana(main, /^\d{4}-\d{2}-\d{2}$/.test(r[1] || '') ? r[1] : S.hoy); }
    else if (r[0] === 'censo') { titulo = 'Censo'; sub = 'Todas las resonancias'; vistaCenso(main); }
    else if (r[0] === 'manual') { titulo = 'Solicitud manual'; sub = 'Resonancia magnética cardiaca · Consulta externa'; if (!esAdmin()) volver = ''; vistaManual(main); }
    else if (r[0] === 'documentos') { titulo = 'Documentos de la solicitud'; sub = r[1] || ''; volver = '#/manual'; vistaDocumentos(main, r[1] || ''); }
    else { volver = ''; vistaInicio(main); }
    $app.appendChild(barra(titulo, sub, volver));
    $app.appendChild(main);
    window.scrollTo(0, y);
    if (foco) {
      const el = document.getElementById(foco.id);
      if (el) { el.focus({ preventScroll: true }); if (foco.pos !== null) { try { el.setSelectionRange(foco.pos, foco.pos); } catch (e) { /* no aplica */ } } }
    }
  }

  /* ============================== inicio ============================== */
  function lunesDe(iso) { return sumarDias(iso, 1 - diaSemana(iso)); }
  function vistaInicio(main) {
    const pend = filasArr().filter(function (f) { return f.estado === 'PENDIENTE'; });
    const sinCita = pend.filter(function (f) { return !f.cita_fecha; });
    const vencidas = pend.filter(function (f) { return f.cita_fecha && f.cita_fecha < S.hoy; }).length;
    const lunes = lunesDe(S.hoy), domingo = sumarDias(lunes, 6);
    const semana = filasArr().filter(function (f) { return f.cita_fecha >= lunes && f.cita_fecha <= domingo && f.motivo_no !== NO_ACUDIRA; });
    const enDoc = S.pendientesDoc ? S.pendientesDoc.length : 0;
    const cuenta = function (b) { return sinCita.filter(function (f) { return f.base === b; }).length; };
    const sinDatos = !S.sincronizado;
    const tarjeta = function (href, clase, nombre, cifra, cifraNota, nota) {
      return h('a', { class: 'modulo ' + clase, href: href }, h('div', { class: 'nombre' }, nombre),
        cifra !== null ? h('div', { class: 'cifra' }, sinDatos ? '–' : cifra, h('small', null, cifraNota)) : null,
        nota ? h('div', { class: 'nota' }, sinDatos && cifra !== null ? '' : nota) : null);
    };
    agregar(main, [
      h('div', { class: 'saludo' }, h('h2', null, 'Hola, ' + S.usuario.nombre), h('span', null, S.sincronizado ? 'Actualizado a las ' + S.sincronizado : 'Cargando solicitudes…')),
      vencidas ? h('a', { class: 'aviso alerta aviso-enlace', href: '#/pendientes', onclick: function () { const u = uiCitas(); u.tab = 'con'; u.orden = 'cita'; u.dir = 1; } },
        h('b', null, plural(vencidas, 'cita pasada sin marcar', 'citas pasadas sin marcar') + '. '), 'Marque si se realizaron.') : null,
      h('div', { class: 'modulos cuatro' },
        tarjeta('#/pendientes', 'principal', 'Solicitudes pendientes', sinCita.length, 'por agendar',
          BASES_CITA.map(function (b) { return cuenta(b) + ' ' + BASE_CORTA[b].toLowerCase(); }).join(' · ')),
        tarjeta('#/semana', '', 'Agenda de la semana', semana.length, 'esta semana', 'Del ' + fechaMedia(lunes) + ' al ' + fechaMedia(domingo)),
        tarjeta('#/censo', '', 'Censo', S.filas.size, S.filas.size === 1 ? 'resonancia' : 'resonancias', 'Solicitud, reporte y ecocardiogramas del paciente'),
        tarjeta('#/manual', '', 'Solicitud manual', enDoc, enDoc === 1 ? 'espera documentos' : 'esperan documentos', 'Formulario de consulta externa con sus tres documentos'))
    ]);
  }

  /* ============================== tablas ============================== */
  const ORDENES = {
    fecha: ['Fecha de solicitud', function (a, b) { return cmp(a.fecha_hora, b.fecha_hora); }],
    prioridad: ['Prioridad', function (a, b) { return a.pN - b.pN || cmp(a.fecha_hora, b.fecha_hora); }],
    cita: ['Fecha de cita', function (a, b) { return cmp(a.fechaCenso || '9999', b.fechaCenso || '9999') || cmp(a.cita_hora, b.cita_hora) || cmp(a.fecha_hora, b.fecha_hora); }],
    nombre: ['Nombre', function (a, b) { return a.nombre.localeCompare(b.nombre, 'es', { sensitivity: 'base' }); }],
    edad: ['Edad', function (a, b) { return a.edadN - b.edadN || cmp(a.fecha_hora, b.fecha_hora); }],
    origen: ['Procedencia', function (a, b) { return cmp(a.base, b.base) || a.origenTexto.localeCompare(b.origenTexto, 'es') || cmp(a.fecha_hora, b.fecha_hora); }]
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
  function controles(u, ordenes, extra) {
    const buscar = h('input', { type: 'search', id: 'buscar', placeholder: 'Nombre, expediente, hospital o servicio', value: u.q,
      oninput: function (ev) { u.q = ev.target.value; u.limite = 150; clearTimeout(buscar._t); buscar._t = setTimeout(function () { pintar(); }, 180); } });
    return h('div', { class: 'filtros no-imprimir' },
      h('div', { class: 'campo buscar' }, h('label', { for: 'buscar' }, 'Buscar'), buscar),
      extra || null,
      h('div', { class: 'campo chico' }, h('label', { for: 'orden' }, 'Ordenar por'),
        selector(ordenes.map(function (k) { return [k, ORDENES[k][0]]; }), u.orden, { id: 'orden', onchange: function (ev) { u.orden = ev.target.value; pintar(); } })),
      h('div', { class: 'campo', style: 'flex:0 0 auto' }, h('label', null, ' '),
        h('button', { class: 'btn', title: 'Invertir el orden', onclick: function () { u.dir = -u.dir; pintar(); } }, u.dir > 0 ? '↑ Ascendente' : '↓ Descendente')));
  }
  function filtroOrigen(u, id, bases) {
    return filtroSelect(id, 'Procedencia', [['', 'Todas']].concat(bases.map(function (b) { return [b, BASES[b]]; })), u.base, function (v) { u.base = v; });
  }
  function chipPrioridad(f) { return h('span', { class: 'chip ' + (/^(Urgencia|Emergencia)$/.test(f.prioridad) ? 'urg' : f.prioridad ? 'dem' : 'gris') }, f.prioridad || '—'); }
  function chipBase(f) { return h('span', { class: 'chip base-' + f.base }, BASE_CORTA[f.base]); }
  function chipAlertas(f) { return f.alertas ? h('span', { class: 'chip alerta', title: f.alertas }, '⚠ ' + (f.alertas.indexOf(' · ') > 0 ? f.alertas.split(' · ').length + ' alertas de seguridad' : f.alertas)) : null; }
  function ecosDe(f) { return S.ecos[f.id] || { reportes: [], estudios: [] }; }
  function chipEco(f) {
    const e = ecosDe(f);
    if (!e.reportes.length && !e.estudios.length) return null;
    return h('span', { class: 'chip azul', title: 'Ecocardiogramas de este paciente' }, 'Eco: ' + [e.reportes.length ? plural(e.reportes.length, 'reporte', 'reportes') : '', e.estudios.length ? plural(e.estudios.length, 'estudio', 'estudios') : ''].filter(Boolean).join(' · '));
  }

  function celdaCita(f) {
    if (f.estado !== 'PENDIENTE') return [chipEstado(f), f.cita_fecha ? h('div', { class: 'tenue', style: 'margin-top:3px' }, 'Cita: ' + textoCita(f)) : null];
    const abierta = S.panel && S.panel.id === f.id;
    const alternar = function (ev) { ev.stopPropagation(); alternarPanel(f); };
    if (!f.cita_fecha) return h('button', { class: 'btn suave btn-cita', 'aria-expanded': String(abierta), onclick: alternar }, 'Asignar cita', h('span', { class: 'fl' }, abierta ? ' ▲' : ' ▼'));
    const pasada = f.cita_fecha < S.hoy;
    return [h('button', { class: 'btn btn-cita', 'aria-expanded': String(abierta), onclick: alternar, style: pasada ? 'border-color:#e3b5b0' : '' }, textoCita(f), h('span', { class: 'fl' }, abierta ? ' ▲' : ' ▼')),
      h('div', { class: 'chips' }, pasada ? h('span', { class: 'chip urg' }, 'Cita pasada sin marcar') : null, f.sobrecupo === 'SI' ? h('span', { class: 'chip alerta' }, 'Sobrecupo') : null,
        f.notificado ? h('span', { class: 'chip ok', title: 'Notificado: ' + f.notificado }, 'Notificado ✓') : h('span', { class: 'chip gris' }, 'Sin notificar'))];
  }
  function nuevoEstadoPanel(f) { return { id: f.id, modo: f.cita_fecha ? 'opciones' : 'asignar', fecha: '', hora: horaHabitual(''), medico: '' }; }
  /** En Ambulatorio, un reporte vinculado desde su censo (o por revisar) se cambia allá. */
  function reporteFijo(f) { return f.base === 'amb' && !!f.reporte_estado && f.reporte_estado !== 'CARGADO'; }
  function botonReporte(f) {
    if (f.reporte) return h('button', { type: 'button', class: 'btn chico btn-rep con no-imprimir', onclick: function (ev) { ev.stopPropagation(); abrirDetalle(S.filas.get(f.id) || f, { ir: 'reporte' }); } }, 'Ver reporte ✓');
    if (f.estado === 'NO REALIZADO' || reporteFijo(f)) return null;
    return h('button', { type: 'button', class: 'btn chico btn-rep sin no-imprimir', title: 'Subir una foto o un PDF del reporte de la resonancia',
      onclick: function (ev) { ev.stopPropagation(); elegirArchivoReporte(f, ev.currentTarget); } }, '+ Subir reporte');
  }

  const COLS = {
    cita: { t: 'Cita', clase: 'c-cita', celda: celdaCita },
    marcar: { t: 'Realizado por · reporte', clase: 'c-marcar', celda: function (f) { return h('div', { class: 'marcar-caja' },
      f.base === 'amb' ? h('div', { class: 'hecho-amb' }, chipEstado(f), f.realizado_por ? h('span', { class: 'tenue' }, f.realizado_por) : null) : selectorMarcado(f), botonReporte(f)); } },
    solicitud: { t: 'Solicitud', orden: 'fecha', clase: 'nowrap', e: 'Solicitud', celda: function (f) {
      if (f.base === 'amb') return h('span', { class: 'tenue' }, 'Sin solicitud');
      return [fechaHora(f.fecha_hora), f.estado === 'PENDIENTE' ? h('div', { class: 'tenue' }, textoEspera(f)) : null];
    } },
    hora: { t: 'Hora', clase: 'nowrap', e: 'Hora', celda: function (f) { return h('b', null, hora12(f.cita_hora)); } },
    prioridad: { t: 'Prioridad', orden: 'prioridad', celda: chipPrioridad },
    paciente: { t: 'Paciente', orden: 'nombre', clase: 'c-pac pac', celda: function (f) {
      return [h('b', null, f.nombre || 'Sin nombre'), h('span', { class: 'tenue' }, 'Exp. ' + (f.expediente || 's/d') + ' · ' + f.folio), h('div', { class: 'chips-pac' }, chipAlertas(f))];
    } },
    edad: { t: 'Edad · sexo', orden: 'edad', clase: 'nowrap', e: 'Edad', celda: function (f) { return edadCorta(f) + (f.sexo ? ' · ' + f.sexo.charAt(0) : ''); } },
    origen: { t: 'Procedencia', orden: 'origen', clase: 'c-hosp', celda: function (f) {
      return [chipBase(f), f.base === 'ce' || !f.origenTexto ? null : h('div', null, f.origenTexto), h('span', { class: 'tenue' }, f.origenDetalle)];
    } },
    citaTexto: { t: 'Cita', orden: 'cita', clase: 'nowrap', e: 'Cita', celda: function (f) {
      if (f.base === 'amb') return [fechaCorta(f.fecha_estudio), h('div', { class: 'tenue' }, 'fecha del estudio')];
      if (!f.cita_fecha) return h('span', { class: 'tenue' }, 'Sin cita');
      return [textoCita(f), f.cita_medico ? h('div', { class: 'tenue' }, f.cita_medico) : null, f.motivo_no === NO_ACUDIRA ? h('div', { class: 'tenue' }, 'cancelada') : null];
    } },
    medicoCita: { t: 'Médico', e: 'Médico', celda: function (f) { return f.cita_medico || '—'; } },
    eco: { t: 'Ecocardiograma', e: 'Ecocardiograma', celda: function (f) {
      return chipEco(f) || h('span', { class: 'tenue' }, S.ecosEstado === 'cargando' ? 'Buscando…' : S.ecosEstado === 'listo' ? 'No se encontró' : '—');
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
      const tocar = function () { if (plegable) alternarPanel(f); else abrirDetalle(f); };
      cuerpo.appendChild(h('tr', { class: (f.estado === 'PENDIENTE' ? '' : 'cerrada') + (abierta ? ' abierta' : ''), tabindex: '0', onclick: tocar,
        onkeydown: function (ev) { if (ev.key === 'Enter' && ev.target.tagName === 'TR') tocar(); } },
      o.columnas.map(function (k) { const c = COLS[k]; return h('td', { class: c.clase || null, 'data-e': c.e || null }, c.celda(f)); })));
      if (abierta) {
        cuerpo.appendChild(h('tr', { class: 'plegable' }, h('td', { colspan: String(o.columnas.length) },
          panelCita(f, S.panel, function (cerrar) { if (cerrar) S.panel = null; pintar(); }))));
      }
    });
    const col = function (k) {
      const c = COLS[k], ord = c.orden && o.ordenes.indexOf(c.orden) >= 0 ? c.orden : null;
      return h('th', null, ord ? h('button', { title: 'Ordenar por ' + c.t.toLowerCase(), onclick: function () { if (u.orden === ord) u.dir = -u.dir; else { u.orden = ord; u.dir = 1; } pintar(); } },
        c.t + (u.orden === ord ? (u.dir > 0 ? ' ↑' : ' ↓') : '')) : c.t);
    };
    return h('div', { class: 'tabla-caja' },
      h('div', { class: 'tabla-scroll' }, h('table', { class: 'censo' }, h('thead', null, h('tr', null, o.columnas.map(col))), cuerpo)),
      o.sinPie ? null : h('div', { class: 'pie-tabla' }, h('span', null, 'Mostrando ' + visibles.length + ' de ' + plural(filas.length, 'solicitud', 'solicitudes')),
        filas.length > visibles.length ? h('button', { class: 'btn chico', onclick: function () { u.limite += 150; pintar(); } }, 'Mostrar más') : null));
  }

  /* ============================== avisos por WhatsApp ============================== */
  function numeroWhatsApp(f) {
    // Números de El Salvador: 8 dígitos (se antepone 503). De otros países: guardados con "+código".
    const s = String(f.contacto || '').replace(/[\s-]/g, '');
    return s.charAt(0) === '+' ? s.slice(1).replace(/\D/g, '') : /^\d{8}$/.test(s) ? '503' + s : '';
  }
  function mensajeAviso(f) {
    const quien = ['Paciente: ' + f.nombre + ' (exp. ' + f.expediente + ')', f.base === 'perif' ? 'Hospital: ' + f.hospital : f.base === 'hosp' ? 'Servicio: ' + f.servicio : null, 'Estudio: Resonancia magnética cardiaca'];
    if (f.estado === 'NO REALIZADO' && f.motivo_no === NO_PROCEDE) {
      return [NOMBRE_SERVICIO + ' – solicitud de resonancia magnética cardiaca'].concat(quien, ['', 'La solicitud fue revisada por el servicio de Cardiología y el estudio no procede.', 'Solicitud ' + f.folio]);
    }
    return [NOMBRE_SERVICIO + ' – cita para resonancia magnética cardiaca'].concat(quien, ['Fecha: ' + fechaLarga(f.cita_fecha), 'Hora: ' + hora12(f.cita_hora) + (f.cita_medico ? ' · ' + f.cita_medico : ''), '',
      f.base === 'ce' ? 'Si no podrá acudir, favor de avisar con tiempo para reasignar el cupo.'
        : 'Todo paciente hospitalizado debe acudir acompañado de médico y personal de enfermería. Si no podrá acudir con el paciente, favor de avisar con tiempo para reasignar el cupo.',
      'Solicitud ' + f.folio]);
  }
  function enlaceWhatsApp(f) {
    const num = numeroWhatsApp(f), hay = f.cita_fecha || f.motivo_no === NO_PROCEDE;
    return num && hay ? 'https://wa.me/' + num + '?text=' + encodeURIComponent(mensajeAviso(f).filter(function (x) { return x !== null; }).join('\n')) : '';
  }
  async function marcarNotificado(f, valor, silencioso) {
    try {
      aplicarFila(await api('cita.notificado', { id: f.id, valor: valor }));
      if (!silencioso) tostada(valor ? 'Marcada como notificada.' : 'Se quitó la marca de notificada.');
    } catch (e) { tostada(e.message, { error: true }); }
    refrescarDetalle(f.id);
    if (!modalesAbiertos() || !silencioso) pintar();
  }
  function botonWhatsApp(f) {
    const url = enlaceWhatsApp(f);
    return url ? h('a', { class: 'btn wa', href: url, target: '_blank', rel: 'noopener', onclick: function (ev) { ev.stopPropagation(); if (!f.notificado) marcarNotificado(f, true, true); } }, 'Notificar por WhatsApp') : null;
  }
  function aQuien(f) { return f.base === 'ce' ? 'al paciente' : 'al médico solicitante'; }
  function filaNotificar(f) {
    return [h('div', { class: 'linea' }, f.notificado ? ['Notificado: ', h('b', null, f.notificado)] : ['Aún no se ha notificado ' + aQuien(f) + ' (', h('b', null, telefono(f.contacto) || 'sin número'), ').']),
      h('div', { class: 'botones' }, botonWhatsApp(f),
        f.contacto ? h('a', { class: 'btn', href: 'tel:' + f.contacto, onclick: function (ev) { ev.stopPropagation(); } }, 'Llamar') : null,
        h('button', { class: 'btn', onclick: function (ev) { conBoton(ev.currentTarget, function () { return marcarNotificado(f, !f.notificado); }); } }, f.notificado ? 'Quitar marca de notificado' : 'Marcar como notificado'))];
  }

  /* ============================== panel de cita (mismo formato que Periféricos) ============================== */
  function panelCita(f, st, alCambiar) {
    const caja = h('div', { class: 'panel-cita', onclick: function (ev) { ev.stopPropagation(); } });
    if (f.estado !== 'PENDIENTE') {
      agregar(caja, [h('div', { class: 'linea' }, 'La solicitud está cerrada (', chipEstado(f), '). Para agendarla de nuevo, primero devuélvala a pendientes.'),
        f.cita_fecha ? h('div', { class: 'linea' }, 'Última cita: ', h('b', null, fechaLarga(f.cita_fecha) + ' · ' + hora12(f.cita_hora))) : null,
        f.motivo_no === NO_PROCEDE ? filaNotificar(f) : null]);
      return caja;
    }
    if (st.modo === 'opciones' && !f.cita_fecha) {
      agregar(caja, [h('div', { class: 'linea' }, 'Esta solicitud aún no tiene cita asignada (' + textoEspera(f) + ').'),
        h('div', { class: 'botones' }, h('button', { class: 'btn primario', onclick: function () { st.modo = 'asignar'; alCambiar(false); } }, 'Asignar cita'), botonNoProcede(f, alCambiar))]);
      return caja;
    }
    if (st.modo === 'opciones') {
      const pasada = f.cita_fecha < S.hoy;
      agregar(caja, [
        h('h4', null, 'Cita: ' + fechaLarga(f.cita_fecha) + ' · ' + hora12(f.cita_hora), f.sobrecupo === 'SI' ? h('span', { class: 'chip alerta' }, 'Sobrecupo') : null,
          pasada ? h('span', { class: 'chip urg' }, 'Ya pasó: marque el resultado') : null),
        h('div', { class: 'linea' }, (f.cita_medico ? f.cita_medico + ' · ' : '') + f.origenTexto),
        filaNotificar(f),
        h('div', { class: 'botones' },
          h('button', { class: 'btn primario', onclick: function () { st.modo = 'asignar'; st.fecha = ''; st.hora = f.cita_hora; st.medico = f.cita_medico; alCambiar(false); } }, 'Reprogramar'),
          h('button', { class: 'btn peligro', onclick: function (ev) { noPodraAcudir(f, ev.currentTarget, alCambiar); } }, 'Paciente no podrá acudir'),
          S.detalleAbierto ? null : h('button', { class: 'btn', onclick: function () { abrirDetalle(f); } }, 'Ver solicitud completa'))]);
      return caja;
    }
    // Modo asignar / reprogramar
    const err = cajaError();
    const libres = proximasLibres(S.hoy, 6);
    const ocupacion = h('div', { class: 'ocupacion', 'aria-live': 'polite' });
    const elegir = function (v) { st.fecha = v; if (v && !st.horaTocada && !f.cita_fecha) { st.hora = horaHabitual(v); hora.value = st.hora; } actualizar(); };
    const fecha = h('input', { type: 'date', id: 'pc-fecha', min: S.hoy, value: st.fecha, onchange: function (ev) { elegir(ev.target.value); } });
    const hora = h('input', { type: 'time', id: 'pc-hora', value: st.hora, step: 300, onchange: function (ev) { st.hora = ev.target.value; st.horaTocada = true; } });
    const medicos = S.medicos.filter(function (m) { return m.activo || m.nombre === st.medico; }).map(function (m) { return [m.nombre, m.nombre]; });
    const medico = selector([['', 'Sin asignar']].concat(medicos), st.medico, { id: 'pc-medico', onchange: function (ev) { st.medico = ev.target.value; } });
    const chips = h('div', { class: 'fechas-libres' });
    const pintarChips = function () {
      chips.textContent = '';
      if (!libres.length) { chips.appendChild(h('span', { class: 'linea' }, 'No hay días con cupo libre en los próximos 4 meses. Abra cupos en el calendario o elija una fecha y asigne en sobrecupo.')); return; }
      libres.forEach(function (x) {
        const p = partes(x.fecha);
        chips.appendChild(h('button', { type: 'button', class: 'fecha-chip', 'aria-pressed': String(st.fecha === x.fecha), onclick: function () { fecha.value = x.fecha; elegir(x.fecha); } },
          (x.fecha === S.hoy ? 'Hoy ' : DIA_CORTO[diaSemana(x.fecha) - 1] + ' ') + p[2] + ' ' + MES_CORTO[p[1] - 1], h('small', null, plural(x.libres, 'libre', 'libres'))));
      });
    };
    const actualizar = function () {
      pintarChips();
      ocupacion.textContent = '';
      ocupacion.className = 'ocupacion';
      if (!st.fecha) { ocupacion.appendChild(document.createTextNode('Elija un día de la lista o escriba la fecha.')); return; }
      const k = cuposDia(st.fecha), n = usados(st.fecha, f.id);
      const horas = citasDe(st.fecha).filter(function (x) { return x.id !== f.id && ocupa(x); }).map(function (x) { return hora12(x.cita_hora); });
      ocupacion.classList.add(k.cupos === 0 && n === 0 ? 'sin' : n >= k.cupos ? 'lleno' : 'libre');
      agregar(ocupacion, [h('b', null, fechaSinAnio(st.fecha) + ': '),
        k.cupos === 0 ? 'sin cupos ese día' + (k.motivo ? ' (' + k.motivo + ')' : '') + (n ? ' · ' + plural(n, 'cita en sobrecupo', 'citas en sobrecupo') : '') : n + ' de ' + k.cupos + ' cupos ocupados' + (n >= k.cupos ? ' — cupos completos' : ''),
        horas.length ? h('span', { class: 'horas' }, 'Horas ya agendadas: ' + horas.join(', ')) : null]);
    };
    const btn = h('button', { class: 'btn primario', onclick: function (ev) { guardarCita(f, st, ev.currentTarget, err, fecha, alCambiar); } }, f.cita_fecha ? 'Guardar nueva fecha' : 'Asignar cita');
    agregar(caja, [
      h('h4', null, f.cita_fecha ? 'Reprogramar cita' : 'Asignar cita', chipPrioridad(f), chipAlertas(f), chipEco(f)),
      f.alertas ? h('div', { class: 'linea' }, 'Hoja de seguridad: ', h('b', null, f.alertas)) : null,
      f.cita_fecha ? h('div', { class: 'linea' }, 'Cita actual: ', h('b', null, fechaLarga(f.cita_fecha) + ' · ' + hora12(f.cita_hora)), '. Al guardar, ese cupo queda libre.') : null,
      h('div', null, h('div', { class: 'linea', style: 'margin-bottom:6px' }, 'Próximos días con cupo:'), chips),
      h('div', { class: 'fila' },
        h('div', { class: 'campo corto' }, h('label', { for: 'pc-fecha' }, 'Fecha'), fecha),
        h('div', { class: 'campo corto' }, h('label', { for: 'pc-hora' }, 'Hora'), hora),
        h('div', { class: 'campo' }, h('label', { for: 'pc-medico' }, 'Médico (opcional)'), medico)),
      ocupacion, err,
      h('div', { class: 'botones' }, btn, h('button', { class: 'btn', onclick: function () { st.modo = 'opciones'; alCambiar(!f.cita_fecha); } }, 'Cancelar'),
        S.detalleAbierto ? null : h('button', { class: 'btn', onclick: function () { abrirDetalle(f); } }, 'Ver solicitud completa'), f.cita_fecha ? null : botonNoProcede(f, alCambiar))]);
    actualizar();
    return caja;
  }
  function botonNoProcede(f, alCambiar) {
    return h('button', { class: 'btn peligro', onclick: async function (ev) {
      const btn = ev.currentTarget;
      if (!(await preguntar('El estudio no procede', '¿Cerrar la solicitud de ' + f.nombre + ' como "No procede"? Después podrá notificarlo.', 'Sí, no procede', 'Volver', 'peligro'))) return;
      try {
        const x = aplicarFila(await conBoton(btn, function () { return api('solicitudes.marcar', { id: f.id, tipo: 'NO_REALIZADO', valor: NO_PROCEDE }); }));
        if (S.panel && S.panel.id === f.id) S.panel = null;
        const url = enlaceWhatsApp(x);
        tostada(x.nombre + ': no procede.', url ? { accion: { texto: 'Notificar por WhatsApp', fn: function () { window.open(url, '_blank', 'noopener'); marcarNotificado(x, true, true); } } } : null);
        refrescarDetalle(f.id);
        alCambiar(true);
      } catch (e) { tostada(e.message, { error: true }); }
    } }, 'No procede');
  }

  async function guardarCita(f, st, btn, err, inputFecha, alCambiar, sobrecupo) {
    err.textContent = '';
    if (!st.fecha) { mostrarError(err, new Error('Elija la fecha de la cita.')); inputFecha.focus(); return; }
    if (!/^\d{2}:\d{2}$/.test(st.hora || '')) { mostrarError(err, new Error('Escriba la hora de la cita.')); return; }
    if (st.fecha < S.hoy) { mostrarError(err, new Error('La fecha ya pasó.')); return; }
    if (!sobrecupo) {
      const k = cuposDia(st.fecha), n = usados(st.fecha, f.id);
      if (n >= k.cupos && !(await confirmarSobrecupo(st.fecha, n, k))) { inputFecha.focus(); return; }
      sobrecupo = n >= k.cupos;
    }
    try {
      const reprogramada = !!f.cita_fecha;
      f = aplicarFila(await conBoton(btn, function () { return api('cita.asignar', { id: f.id, fecha: st.fecha, hora: st.hora, medico: st.medico, sobrecupo: !!sobrecupo }); }));
      st.modo = 'opciones';
      const url = enlaceWhatsApp(f);
      tostada((reprogramada ? 'Cita reprogramada: ' : 'Cita asignada: ') + f.nombre + ', ' + textoCita(f) + (f.sobrecupo === 'SI' ? ' (sobrecupo)' : ''),
        url ? { accion: { texto: 'Notificar por WhatsApp', fn: function () { window.open(url, '_blank', 'noopener'); marcarNotificado(f, true, true); } } } : null);
      refrescarDetalle(f.id);
      alCambiar(false);
    } catch (e) {
      if (e.code === 'SIN_CUPO' && e.datos) {   // otra persona ocupó el último cupo mientras tanto
        if (await confirmarSobrecupo(st.fecha, e.datos.usados, { cupos: e.datos.cupos, motivo: e.datos.motivo })) guardarCita(f, st, btn, err, inputFecha, alCambiar, true);
        return;
      }
      mostrarError(err, e);
    }
  }
  function confirmarSobrecupo(fecha, n, k) {
    const texto = k.cupos === 0 ? 'El ' + fechaLarga(fecha) + ' no tiene cupos de resonancia' + (k.motivo ? ' (' + k.motivo + ')' : '') + (n ? ' y ya hay ' + plural(n, 'cita', 'citas') + ' en sobrecupo' : '') + '.'
      : 'El ' + fechaLarga(fecha) + ' ya tiene ' + n + ' de ' + k.cupos + ' cupos ocupados.';
    return preguntar('Se alcanzó el límite de cupos', [texto, '¿Desea asignar otra fecha o asignar en sobrecupo?'], 'Asignar en sobrecupo', 'Elegir otra fecha', 'alerta');
  }
  async function noPodraAcudir(f, btn, alCambiar) {
    const ok = await preguntar('Paciente no podrá acudir', ['¿Confirma que ' + f.nombre + ' no podrá acudir a su cita del ' + fechaLarga(f.cita_fecha) + '?',
      'La solicitud se cerrará como "No podrá acudir" y el cupo de ese día quedará libre para otro paciente.'], 'Sí, no podrá acudir', 'Volver', 'peligro');
    if (!ok) return;
    try {
      f = aplicarFila(await conBoton(btn, function () { return api('cita.no_acudira', { id: f.id }); }));
      if (S.panel && S.panel.id === f.id) S.panel = null;
      tostada(f.nombre + ': no podrá acudir. Cupo liberado.', { accion: { texto: 'Deshacer', fn: function () { marcar(f, 'P|', 'N|' + NO_ACUDIRA, null, true); } } });
      refrescarDetalle(f.id);
      alCambiar(true);
    } catch (e) { tostada(e.message, { error: true }); }
  }

  /* ============================== solicitudes pendientes: calendario y lista ============================== */
  function uiCitas() { return ui('citas', { mes: S.hoy.slice(0, 7), dia: '', tab: 'sin', orden: 'prioridad', dir: 1, base: '' }); }

  function calendario(u) {
    const p = u.mes.split('-').map(Number);
    const diasMes = new Date(Date.UTC(p[0], p[1], 0)).getUTCDate();
    const rejilla = h('div', { class: 'cal-rejilla', role: 'group', 'aria-label': 'Calendario de citas' },
      LETRAS_DIA.map(function (l, i) { return h('div', { class: 'cal-dsem', title: NOMBRES_DIA[i] }, l); }));
    for (let i = 1; i < diaSemana(u.mes + '-01'); i++) rejilla.appendChild(h('div', { class: 'cal-dia vacio-mes' }));
    for (let d = 1; d <= diasMes; d++) {
      const fecha = u.mes + '-' + String(d).padStart(2, '0'), r = resumenDia(fecha), libres = Math.max(0, r.cupos - r.usados);
      const etiqueta = fechaSinAnio(fecha) + ': ' + (r.cupos || r.usados ? r.usados + ' de ' + r.cupos + ' cupos ocupados' : 'sin cupos') + (r.motivo ? ' (' + r.motivo + ')' : '');
      rejilla.appendChild(h('button', { type: 'button', class: ['cal-dia', r.clase, fecha < S.hoy ? 'pasado' : '', fecha === S.hoy ? 'hoy' : '', u.dia === fecha ? 'elegido' : ''].join(' '),
        'aria-label': etiqueta, title: etiqueta, 'aria-pressed': String(u.dia === fecha), onclick: function () { u.dia = u.dia === fecha ? '' : fecha; pintar(); } },
      h('span', { class: 'n' }, d), r.cupos || r.usados ? h('div', { class: 'det' }, fecha < S.hoy ? '' : libres ? plural(libres, 'libre', 'libres') : 'completo') : null,
      h('span', { class: 'c' }, r.cupos || r.usados ? r.usados + '/' + r.cupos : '')));
    }
    const cambiarMes = function (delta) { u.mes = new Date(Date.UTC(p[0], p[1] - 1 + delta, 1)).toISOString().slice(0, 7); u.dia = ''; pintar(); };
    return h('section', { class: 'panel' },
      h('div', { class: 'cal-cab' },
        h('div', { class: 'cal-nav' }, h('button', { class: 'btn', 'aria-label': 'Mes anterior', onclick: function () { cambiarMes(-1); } }, '‹'), h('h3', null, MESES[p[1] - 1] + ' ' + p[0]),
          h('button', { class: 'btn', 'aria-label': 'Mes siguiente', onclick: function () { cambiarMes(1); } }, '›')),
        u.mes !== S.hoy.slice(0, 7) ? h('button', { class: 'btn chico', onclick: function () { u.mes = S.hoy.slice(0, 7); u.dia = ''; pintar(); } }, 'Ir a hoy') : null,
        h('button', { class: 'btn chico', style: 'margin-left:auto', id: 'btn-cupos', onclick: cuposHabituales }, 'Cupos habituales')),
      rejilla,
      h('div', { class: 'cal-leyenda' }, h('span', null, h('i', { class: 'libre' }), 'Hay cupos'), h('span', null, h('i', { class: 'lleno' }), 'Cupos completos'), h('span', null, h('i', { class: 'sin' }), 'Sin cupos'),
        h('span', null, 'Cifra: citas / cupos. Toque un día para ver quién viene o cambiar sus cupos.')));
  }

  function cuposHabituales() {
    modalChico('Cupos habituales', function (cerrar) {
      const err = cajaError();
      const b = {};
      const filas = NOMBRES_DIA.map(function (n, i) {
        const x = S.config.semana[i + 1];
        b[i + 1] = { cupos: x.cupos, hora: x.hora };
        return h('tr', null, h('td', null, n.charAt(0).toUpperCase() + n.slice(1)),
          h('td', null, h('input', { type: 'text', inputmode: 'numeric', maxlength: 2, value: String(x.cupos), id: 'ch-' + (i + 1), 'aria-label': 'Cupos el ' + n,
            oninput: function (ev) { ev.target.value = ev.target.value.replace(/\D/g, ''); b[i + 1].cupos = Number(ev.target.value || 0); } })),
          h('td', null, h('input', { type: 'time', value: x.hora, 'aria-label': 'Hora habitual el ' + n, onchange: function (ev) { b[i + 1].hora = ev.target.value; } })));
      });
      return [h('p', { style: 'margin:0 0 12px;color:#51606f;font-size:14px' }, 'Cuántas resonancias se pueden agendar cada día de la semana. Para abrir un sábado o cerrar un jueves en particular, toque ese día en el calendario.'),
        h('table', { class: 'semana' }, h('thead', null, h('tr', null, h('th', null, 'Día'), h('th', null, 'Cupos'), h('th', null, 'Hora habitual'))), h('tbody', null, filas)),
        err,
        h('button', { class: 'btn primario ancho', style: 'margin-top:14px', id: 'btn-guardar-cupos', onclick: async function (ev) {
          try {
            S.config = (await conBoton(ev.currentTarget, function () { return api('cupos.guardar', { semana: b }); })).config;
            cerrar(); pintar(); tostada('Cupos guardados.');
          } catch (e) { mostrarError(err, e); }
        } }, 'Guardar')];
    });
  }

  function listaCitas(citas) {
    return h('ul', { class: 'lista-citas' }, citas.map(function (f) {
      return h('li', { class: f.motivo_no === NO_ACUDIRA ? 'cancelada' : '', tabindex: '0', onclick: function () { abrirDetalle(f); }, onkeydown: function (ev) { if (ev.key === 'Enter') abrirDetalle(f); } },
        h('span', { class: 'hr' }, hora12(f.cita_hora)),
        h('span', null, h('b', null, f.nombre || 'Sin nombre'), h('span', { class: 'tenue' }, BASE_CORTA[f.base] + (f.base === 'ce' ? '' : ' · ' + f.origenTexto) + (f.cita_medico ? ' · ' + f.cita_medico : ''))),
        f.estado === 'PENDIENTE' ? chipPrioridad(f) : chipEstado(f));
    }));
  }
  function detalleDia(u) {
    const fecha = u.dia, r = resumenDia(fecha), citas = citasDe(fecha), err = cajaError();
    const cupos = h('input', { type: 'text', inputmode: 'numeric', maxlength: 2, id: 'cd-cupos', value: String(r.cupos), oninput: function (ev) { ev.target.value = ev.target.value.replace(/\D/g, ''); } });
    const motivo = h('input', { type: 'text', maxlength: 80, id: 'cd-motivo', value: r.motivo, placeholder: 'Ej. asueto, jornada de sábado' });
    const guardar = async function (btn, valor) {
      err.textContent = '';
      if (valor === '' && !r.propio) return;
      try {
        S.config = (await conBoton(btn, function () { return api('cupos.fecha', { fecha: fecha, cupos: valor, motivo: motivo.value }); })).config;
        pintar();
        tostada(valor === '' ? 'Ese día vuelve a sus cupos habituales.' : 'Cupos del ' + fechaSinAnio(fecha) + ': ' + valor + '.' + (r.usados > Number(valor) ? ' Ya hay ' + plural(r.usados, 'cita', 'citas') + ' ese día.' : ''));
      } catch (e) { mostrarError(err, e); }
    };
    return h('section', { class: 'panel dia-detalle' },
      h('div', { class: 'cab', style: 'margin-bottom:8px' }, h('h3', { style: 'margin:0;flex:1' }, 'Citas del ' + fechaLarga(fecha)),
        h('span', { class: 'chip ' + (r.clase === 'sin' ? 'gris' : r.clase === 'lleno' ? 'urg' : 'dem') }, r.usados + ' de ' + r.cupos + ' cupos' + (r.motivo ? ' · ' + r.motivo : '')),
        h('a', { class: 'btn chico', href: '#/semana/' + fecha }, 'Ver esa semana'),
        h('button', { class: 'btn chico', 'aria-label': 'Cerrar', onclick: function () { u.dia = ''; pintar(); } }, '✕')),
      citas.length ? listaCitas(citas) : h('p', { style: 'margin:0;color:#51606f' }, 'No hay citas para este día.'),
      fecha >= S.hoy ? h('div', { class: 'cupos-dia' },
        h('div', { class: 'campo corto' }, h('label', { for: 'cd-cupos' }, 'Cupos de este día'), cupos),
        h('div', { class: 'campo' }, h('label', { for: 'cd-motivo' }, 'Motivo (opcional)'), motivo),
        h('button', { class: 'btn oscuro', id: 'cd-guardar', onclick: function (ev) { guardar(ev.currentTarget, cupos.value === '' ? '0' : cupos.value); } }, 'Guardar'),
        r.propio ? h('button', { class: 'btn', onclick: function (ev) { guardar(ev.currentTarget, ''); } }, 'Usar los habituales') : null) : null, err);
  }

  function vistaCitas(main) {
    const u = uiCitas();
    const pend = filasArr().filter(function (f) { return f.estado === 'PENDIENTE'; });
    // La fila que se está editando sigue visible aunque ya no corresponda a la pestaña (recién agendada), para notificar en seguida.
    const abierta = function (f) { return S.panel && S.panel.id === f.id; };
    const grupos = { sin: pend.filter(function (f) { return !f.cita_fecha || abierta(f); }), con: pend.filter(function (f) { return f.cita_fecha || abierta(f); }), todas: filasArr().filter(function (f) { return f.base !== 'amb'; }) };
    const titulos = { sin: 'Por agendar', con: 'Agendadas', todas: 'Todas' };
    const cambiar = function (t) {
      u.tab = t; S.panel = null; u.limite = 150;
      u.orden = t === 'sin' ? 'prioridad' : t === 'con' ? 'cita' : 'fecha';
      u.dir = t === 'todas' ? -1 : 1;
      pintar();
    };
    const base = grupos[u.tab].filter(function (f) { return !u.base || f.base === u.base; });
    const ordenes = ['prioridad', 'fecha', 'cita', 'nombre', 'origen'];
    agregar(main, [
      S.config ? calendario(u) : null,
      u.dia ? detalleDia(u) : null,
      h('div', { class: 'cab', style: 'margin-top:18px' }, h('h2', null, 'Solicitudes'), h('span', { class: 'estado-form' }, 'Toque una solicitud para asignar la cita, reprogramarla o indicar que no procede.')),
      h('div', { class: 'pestanas', role: 'tablist' }, Object.keys(titulos).map(function (t) {
        return h('button', { class: 'pestana', role: 'tab', 'aria-selected': String(u.tab === t), onclick: function () { cambiar(t); } }, titulos[t], h('span', { class: 'n' }, grupos[t].length));
      })),
      controles(u, ordenes, [filtroOrigen(u, 'ci-base', BASES_CITA)]),
      tabla(aplicar(base, u), u, { plegable: true, ordenes: ordenes, columnas: ['cita', 'solicitud', 'prioridad', 'paciente', 'edad', 'origen', 'eco'],
        vacio: u.tab === 'sin' ? 'No hay solicitudes por agendar.' : u.tab === 'con' ? 'No hay solicitudes agendadas en espera.' : 'Aún no hay solicitudes de resonancia.' })
    ]);
  }

  /* ============================== agenda de la semana ============================== */
  function vistaSemana(main, fecha) {
    const lunes = lunesDe(fecha), domingo = sumarDias(lunes, 6), actual = lunesDe(S.hoy);
    const ir = function (d) { location.hash = '#/semana/' + d; };
    const dias = [0, 1, 2, 3, 4, 5, 6].map(function (i) { return sumarDias(lunes, i); });
    const conAlgo = dias.filter(function (d) { return citasDe(d).length || cuposDia(d).cupos; });
    const activas = dias.reduce(function (l, d) { return l.concat(citasDe(d).filter(function (f) { return f.motivo_no !== NO_ACUDIRA; })); }, []);
    const siguiente = filasArr().filter(function (f) { return f.cita_fecha > domingo && f.estado === 'PENDIENTE'; }).map(function (f) { return f.cita_fecha; }).sort()[0];
    const a = partes(lunes), b = partes(domingo);
    agregar(main, [
      h('div', { class: 'cab' },
        h('h2', null, lunes === actual ? 'Esta semana' : lunes === sumarDias(actual, 7) ? 'Próxima semana' : 'Semana', h('small', { style: 'display:block;font-size:14px;font-weight:500;color:#51606f;margin-top:4px' },
          'Del ' + a[2] + (a[1] !== b[1] ? ' de ' + MESES[a[1] - 1] : '') + ' al ' + b[2] + ' de ' + MESES[b[1] - 1] + ' de ' + b[0] + ' · ' + plural(activas.length, 'resonancia', 'resonancias'))),
        h('div', { class: 'nav-dia no-imprimir' },
          h('button', { class: 'btn', onclick: function () { ir(sumarDias(lunes, -7)); } }, '‹ Anterior'),
          lunes !== actual ? h('button', { class: 'btn', onclick: function () { ir(S.hoy); } }, 'Esta semana') : null,
          h('button', { class: 'btn', onclick: function () { ir(sumarDias(lunes, 7)); } }, 'Siguiente ›'),
          h('input', { type: 'date', 'aria-label': 'Ir a la semana de esta fecha', value: fecha, onchange: function (ev) { if (ev.target.value) ir(ev.target.value); } }),
          h('button', { class: 'btn', onclick: function () { window.print(); } }, 'Imprimir'))),
      conAlgo.map(function (d) {
        const r = resumenDia(d), filas = citasDe(d);
        return h('section', { class: 'dia-semana' + (d === S.hoy ? ' hoy' : '') },
          h('div', { class: 'dia-cab' }, h('h3', null, fechaSinAnio(d) + (d === S.hoy ? ' · hoy' : '')),
            h('span', { class: 'chip ' + (r.clase === 'lleno' ? 'urg' : r.clase === 'libre' ? 'dem' : 'gris') }, r.usados + ' de ' + r.cupos + ' cupos' + (r.motivo ? ' · ' + r.motivo : ''))),
          tabla(filas, { limite: 200, orden: 'cita', dir: 1 }, { sinPie: true, ordenes: [], columnas: ['hora', 'marcar', 'paciente', 'edad', 'origen', 'medicoCita', 'eco'], vacio: 'Sin resonancias agendadas.' }));
      }),
      !conAlgo.length ? h('div', { class: 'tabla-caja' }, h('div', { class: 'vacio' }, S.sincronizado ? 'No hay resonancias agendadas ni cupos esta semana.' : 'Cargando…')) : null,
      siguiente ? h('p', { class: 'no-imprimir', style: 'margin-top:14px' }, 'Siguiente cita: ', h('a', { href: '#/semana/' + siguiente }, fechaLarga(siguiente)), '.') : null
    ]);
  }

  /* ============================== archivos ============================== */
  const GIROS = new Map();
  const MAX_PIXELES = 16000000;   // límite de los teléfonos para dibujar una imagen
  const MAX_REPORTE = 8 * 1024 * 1024;
  let promesaPdfLib = null;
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
  function obtenerArchivo(id, cual, n) {
    if (cual.indexOf('eco|') === 0) return descargarArchivo(id + '|' + cual, function () { return api('eco.archivo', { id: id, archivo: cual.slice(4) }); });
    if (id.indexOf('doc:') === 0) return descargarArchivo(id + '|' + cual + '|' + n, function () { return api('manual.archivo', { folio: id.slice(4).split('@')[0], cual: cual, n: n || 0 }); });
    return descargarArchivo(id + '|' + cual + '|' + (n || 0), function () { return api('archivo', { id: id, cual: cual, n: n || 0 }); });
  }
  function olvidarArchivo(llave) {
    Array.from(S.archivos.keys()).forEach(function (k) { if (k.indexOf(llave) === 0) { soltarArchivo(S.archivos.get(k)); S.archivos.delete(k); GIROS.delete(k); } });
  }
  /** Paneles de un documento que puede tener varias fotos. */
  function panelesDe(f, cual, titulo) {
    const n = Number(f[cual] || 0);
    return Array.from({ length: n }, function (x, i) { return panelArchivo(f, cual, titulo + (n > 1 ? ' (' + (i + 1) + ' de ' + n + ')' : ''), i, true); });
  }

  const DOCS_RM = { ekg: 'Electrocardiograma', rx: 'Rayos X de tórax', rm_examenes: 'Exámenes de creatinina y hemograma', rm_eco: 'Reporte de ecocardiograma', rm_tac: 'Reporte de TAC u otro estudio pertinente',
    rm_identificacion: 'Hoja de identificación', rm_consentimiento: 'Consentimiento informado', rm_seguridad: 'Hoja de seguridad', rm_orden: 'Orden de resonancia', otros: 'Otros documentos' };
  const ORDEN_RM = ['rm_identificacion', 'rm_examenes', 'rm_consentimiento', 'rm_seguridad', 'rm_orden'];   // lo que lleva el PDF para Radiología
  const ORDEN_CE = ['rm_orden', 'rm_consentimiento', 'rm_seguridad', 'otros'];

  function seccionDocumentos(f) {
    const clinicos = ['ekg', 'rx', 'rm_examenes', 'rm_eco', 'rm_tac'].filter(function (k) { return f[k]; });
    const requisitos = (f.base === 'ce' ? ORDEN_CE : ['rm_identificacion', 'rm_consentimiento', 'rm_orden', 'rm_seguridad']).filter(function (k) { return f[k]; });
    const bloque = function (titulo, claves) {
      return claves.length ? h('section', { class: 'ficha todo' }, h('h3', null, titulo), h('div', { class: 'archivos' }, claves.map(function (k) { return panelesDe(f, k, DOCS_RM[k]); }))) : null;
    };
    const lista = (f.base === 'ce' ? ORDEN_CE : ORDEN_RM), hay = lista.filter(function (k) { return f[k]; });
    const err = cajaError();
    const btn = h('button', { class: 'btn primario', id: 'btn-orden-rm', onclick: function () { descargarOrden(f, hay, btn, err); } }, 'Descargar orden');
    return [bloque('Archivos clínicos', clinicos), bloque(f.base === 'ce' ? 'Documentos firmados' : 'Requisitos para Radiología', requisitos),
      !clinicos.length && !requisitos.length ? h('section', { class: 'ficha todo' }, h('h3', null, 'Archivos'), h('p', { style: 'margin:0;color:#51606f' }, 'Esta solicitud no tiene archivos.')) : null,
      hay.length ? h('section', { class: 'ficha todo no-imprimir' }, h('h3', null, 'Orden para Radiología'),
        h('p', { class: 'tenue', style: 'margin:0 0 10px' }, 'Un solo PDF listo para imprimir con: ' + hay.map(function (k) { return DOCS_RM[k].charAt(0).toLowerCase() + DOCS_RM[k].slice(1); }).join(', ') + '.'), btn, err) : null];
  }
  /** Une los documentos en un PDF: cada foto en una hoja A4; los PDF, con todas sus páginas. */
  async function descargarOrden(f, docs, btn, err) {
    err.textContent = '';
    const texto = btn.textContent;
    btn.disabled = true;
    try {
      btn.textContent = 'Preparando…';
      const L = await cargarPdfLib(), pdf = await L.PDFDocument.create();
      const partesDoc = docs.reduce(function (l, k) { for (let i = 0; i < Number(f[k]); i++) l.push([k, i]); return l; }, []);
      for (let i = 0; i < partesDoc.length; i++) {
        const k = partesDoc[i][0];
        btn.textContent = 'Uniendo ' + (i + 1) + ' de ' + partesDoc.length + '…';
        const a = await obtenerArchivo(f.id, k, partesDoc[i][1]), bytes = await bytesDe(a.blob);
        try {
          if (a.tipo === 'application/pdf') {
            const origen = await L.PDFDocument.load(bytes, { ignoreEncryption: true });
            (await pdf.copyPages(origen, origen.getPageIndices())).forEach(function (pag) { pdf.addPage(pag); });
          } else {
            const img = a.tipo === 'image/png' ? await pdf.embedPng(bytes) : await pdf.embedJpg(bytes);
            const pag = pdf.addPage(img.width > img.height ? [841.89, 595.28] : [595.28, 841.89]);
            const esc = Math.min((pag.getWidth() - 48) / img.width, (pag.getHeight() - 48) / img.height), w = img.width * esc, alto = img.height * esc;
            pag.drawImage(img, { x: (pag.getWidth() - w) / 2, y: (pag.getHeight() - alto) / 2, width: w, height: alto });
          }
        } catch (e) { throw new Error('No se pudo agregar "' + DOCS_RM[k] + '" al PDF. Ábralo en su panel y revise que no esté dañado o protegido con contraseña.'); }
      }
      pdf.setTitle('Orden de resonancia magnética cardiaca · ' + f.nombre + ' · ' + f.folio);
      const nombre = f.nombre.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9 .,_-]+/g, ' ').replace(/\s+/g, ' ').trim();
      guardarBlob(new Blob([await pdf.save()], { type: 'application/pdf' }), 'Orden RMC - ' + nombre + ' - ' + f.folio + '.pdf');
      tostada('Orden descargada (' + plural(pdf.getPageCount(), 'página', 'páginas') + ').');
    } catch (e) { mostrarError(err, e); } finally { btn.disabled = false; btn.textContent = texto; }
  }
  function guardarBlob(blob, nombre) {
    const url = URL.createObjectURL(blob), a = h('a', { href: url, download: nombre });
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 60000);
  }

  /* ============================== reporte de la resonancia ============================== */
  function elegirArchivoReporte(f, btn) { elegirArchivo('image/*,application/pdf,.pdf', function (a) { subirReporte(f, a, btn); }); }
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
  function pintarReporte(caja, f) {
    caja.textContent = '';
    if (reporteFijo(f)) {
      const v = f.reporte ? panelArchivo(f, 'reporte', 'Reporte de la resonancia') : null;
      if (v) v.classList.add('reporte');
      agregar(caja, v ? [f.reporte_info ? h('p', { class: 'tenue', style: 'margin:0 0 10px' }, f.reporte_info) : null, v]
        : [h('p', { class: 'tenue', style: 'margin:0' }, (f.reporte_info ? f.reporte_info + ' ' : 'Sin reporte. ') + 'Este reporte se cambia en el módulo Ambulatorio.')]);
      return;
    }
    const subir = botonChico(f.reporte ? 'Reemplazar (subir foto o PDF)' : 'Subir foto o PDF', f.reporte ? '' : 'oscuro', function (b) { elegirArchivoReporte(f, b); });
    if (!f.reporte) {
      agregar(caja, [h('p', { class: 'tenue', style: 'margin:0 0 10px' }, 'Sin reporte.' + (f.reporte_info ? ' ' + f.reporte_info : '')), h('div', { class: 'acciones-rep' }, subir)]);
      return;
    }
    const vista = panelArchivo(f, 'reporte', 'Reporte de la resonancia');
    vista.classList.add('reporte');
    agregar(caja, [h('div', { class: 'linea-rep' }, h('span', { class: 'chip ok' }, 'Con reporte'), f.reporte_info ? h('span', { class: 'tenue' }, f.reporte_info) : null),
      h('div', { class: 'acciones-rep' }, subir, botonChico('Quitar reporte', 'peligro', async function (b) {
        if (!(await preguntar('¿Quitar el reporte?', 'La solicitud quedará sin reporte.', 'Sí, quitar', 'Cancelar', 'peligro'))) return;
        try {
          aplicarFila(await conBoton(b, function () { return api('reporte.quitar', { id: f.id }); }));
          olvidarArchivo(f.id + '|reporte|');
          tostada('Reporte quitado.');
        } catch (e) { tostada(e.message, { error: true }); }
        refrescarDetalle(f.id);
        pintar();
      })),
      h('div', { style: 'margin-top:12px' }, vista)]);
  }

  /* ============================== ecocardiogramas del paciente ============================== */
  function pintarEcos(caja, f) {
    caja.textContent = '';
    if (S.ecosEstado === 'cargando' || S.ecosEstado === '') { caja.appendChild(h('p', { class: 'tenue', style: 'margin:0' }, 'Buscando ecocardiogramas de este paciente…')); return; }
    const e = ecosDe(f);
    if (S.ecosErrores.length) caja.appendChild(h('div', { class: 'aviso alerta', style: 'margin:0 0 10px' }, 'La búsqueda quedó incompleta. No se pudo leer: ' + S.ecosErrores.join(', ') + '.'));
    if (!e.reportes.length && !e.estudios.length) {
      caja.appendChild(h('p', { class: 'tenue', style: 'margin:0' }, 'No se encontró ningún ecocardiograma con este expediente y nombre.'));
      return;
    }
    // Un bloque por fecha: el reporte y las imágenes del mismo día quedan juntos.
    const fechas = Array.from(new Set(e.reportes.concat(e.estudios).map(function (x) { return x.fecha; }))).sort().reverse();
    agregar(caja, fechas.map(function (d) {
      const reps = e.reportes.filter(function (x) { return x.fecha === d; }), ests = e.estudios.filter(function (x) { return x.fecha === d; });
      return h('div', { class: 'eco-dia' },
        h('h4', null, 'Ecocardiograma del ' + (d ? fechaLarga(d) : 'fecha desconocida'), d ? h('span', { class: 'tenue' }, haceCuanto(d)) : null),
        reps.map(function (r) { return filaReporteEco(f, r); }),
        ests.map(filaEstudioEco),
        !reps.length ? h('p', { class: 'tenue', style: 'margin:6px 0 0' }, 'Sin reporte de esa fecha.') : !ests.length ? h('p', { class: 'tenue', style: 'margin:6px 0 0' }, 'Sin imágenes en el servidor para esa fecha.') : null);
    }));
  }
  function haceCuanto(d) {
    const n = diasEntre(d, S.hoy);
    return ' · ' + (n < 0 ? 'próximo' : n === 0 ? 'hoy' : n < 60 ? 'hace ' + plural(n, 'día', 'días') : n < 730 ? 'hace ' + Math.floor(n / 30.44) + ' meses' : 'hace ' + Math.floor(n / 365.25) + ' años');
  }
  function filaReporteEco(f, r) {
    const hueco = h('div', { hidden: true, style: 'margin-top:10px' });
    const btn = h('button', { type: 'button', class: 'btn chico oscuro', onclick: function () {
      if (!hueco.hidden) { hueco.hidden = true; hueco.textContent = ''; btn.textContent = 'Ver reporte'; return; }
      const falso = { id: f.id };
      falso['eco|' + r.archivo] = 1;
      const p = panelArchivo(falso, 'eco|' + r.archivo, 'Reporte de ecocardiograma');
      p.classList.add('reporte');
      hueco.appendChild(p);
      hueco.hidden = false;
      btn.textContent = 'Ocultar reporte';
    } }, 'Ver reporte');
    return h('div', { class: 'eco-item' }, h('div', { class: 'eco-fila' }, h('span', null, h('b', null, 'Reporte'), h('span', { class: 'tenue' }, [r.hora ? hora12(r.hora) : '', r.paciente, r.id_paciente ? 'ID ' + r.id_paciente : ''].filter(Boolean).join(' · '))), btn), hueco);
  }
  function filaEstudioEco(e) {
    const enlace = function (url, texto, clase) { return url ? h('a', { class: 'btn chico ' + (clase || ''), href: url, target: '_blank', rel: 'noopener noreferrer' }, texto) : null; };
    return h('div', { class: 'eco-item' }, h('div', { class: 'eco-fila' },
      h('span', null, h('b', null, 'Estudio (imágenes y videos)'), h('span', { class: 'tenue' }, [e.hora ? hora12(e.hora) : '', e.equipo, e.imagenes ? e.imagenes + ' archivos' : '', e.paciente, 'solo abre en la red del hospital'].filter(Boolean).join(' · '))),
      h('span', { class: 'eco-acc' }, enlace(e.ver, 'Ver estudio', 'oscuro'), enlace(e.ohif, 'Ver en OHIF'))));
  }

  /* ============================== ficha de la solicitud ============================== */
  function seccionComentario(f0) {
    let guardado = f0.comentario || '', por = f0.comentario_por || '';
    const txt = h('textarea', { id: 'comentario-txt', rows: '4', maxlength: '5000', placeholder: 'Comentario sobre la solicitud o el estudio…', 'aria-label': 'Comentario' });
    txt.value = guardado;
    const info = h('span', { class: 'tenue' });
    const pintarInfo = function () { const c = txt.value !== guardado; info.textContent = c ? 'Sin guardar' : por ? 'Guardado por ' + por : ''; info.classList.toggle('sin-guardar', c); };
    txt.addEventListener('input', pintarInfo);
    pintarInfo();
    return { sinGuardar: function () { return txt.value !== guardado; },
      seccion: h('section', { class: 'ficha todo comentario' }, h('h3', null, 'Comentario'), txt, h('div', { class: 'barra-com' }, info, h('div', { class: 'acciones-rep' },
        h('button', { type: 'button', class: 'btn primario', onclick: async function (ev) {
          try {
            const x = aplicarFila(await conBoton(ev.currentTarget, function () { return api('comentario.guardar', { id: f0.id, texto: txt.value }); }));
            txt.value = guardado = x.comentario || '';
            por = x.comentario_por;
            pintarInfo();
            tostada(guardado ? 'Comentario guardado.' : 'Comentario borrado.');
          } catch (e) { tostada(e.message, { error: true }); }
        } }, 'Guardar comentario')))) };
  }
  function dato(et, valor) { return h('div', null, h('dt', null, et), h('dd', null, valor || '—')); }
  function refrescarDetalle(id) { if (S.detalleAbierto && S.detalleAbierto.id === id) S.detalleAbierto.fn(S.filas.get(id)); }

  /** Ficha de una resonancia censada en Ambulatorio: aquí solo se le puede subir el reporte. */
  function abrirDetalleAmb(f, op) {
    const cajaReporte = h('div'), cajaEcos = h('div');
    const seccionReporte = h('section', { class: 'ficha todo', id: 'seccion-reporte' }, h('h3', null, 'Reporte de la resonancia'), cajaReporte);
    S.detalleAbierto = { id: f.id, fn: function (x) { if (x) f = x; pintarReporte(cajaReporte, f); }, ecos: function () { pintarEcos(cajaEcos, f); } };
    pintarReporte(cajaReporte, f);
    pintarEcos(cajaEcos, f);
    const clinica = [['Diagnósticos previos', f.diagnostico], ['Hallazgos', f.hallazgos], ['Observaciones', f.notas], ['Comentario', f.comentario]].filter(function (x) { return x[1]; });
    abrirModal(function (cerrar) {
      return h('div', { class: 'modal' },
        h('div', { class: 'modal-cab' },
          h('div', { style: 'min-width:0' }, h('h2', null, f.nombre || 'Sin nombre'), h('div', { class: 'meta' }, chipBase(f), h('span', null, 'Registro ' + f.folio))),
          h('button', { class: 'btn chico x', onclick: cerrar, 'aria-label': 'Cerrar' }, '✕ Cerrar')),
        h('div', { class: 'modal-cuerpo' },
          h('div', { class: 'aviso info todo', style: 'margin:0' }, 'Censada en Ambulatorio. Aquí puede subir su reporte; los demás datos se corrigen en ', h('a', { href: '../censo-ambulatorio/#/censo' }, 'el módulo Ambulatorio'), '.'),
          h('section', { class: 'ficha' }, h('h3', null, 'Paciente'), h('dl', { class: 'datos' }, dato('Expediente', f.expediente), dato('Fecha de nacimiento', f.fecha_nacimiento),
            dato('Edad', f.edad === '' ? '' : f.edad + ' años'), dato('Sexo', f.sexo), f.peso ? dato('Peso', f.peso + ' kg') : null, f.talla ? dato('Talla', f.talla + ' cm') : null,
            f.presion ? dato('Presión arterial', f.presion + ' mmHg') : null)),
          h('section', { class: 'ficha' }, h('h3', null, 'Estudio'), h('dl', { class: 'datos' }, dato('Fecha del estudio', f.fecha_estudio ? fechaLarga(f.fecha_estudio) : ''), dato('Estado', chipEstado(f)),
            dato('Realizado por', f.realizado_por), dato('Proviene de', f.hospital))),
          clinica.length ? h('section', { class: 'ficha todo' }, h('h3', null, 'Información clínica'), clinica.map(function (x) { return h('p', { class: 'texto-largo' }, h('b', null, x[0]), x[1]); })) : null,
          h('section', { class: 'ficha todo', id: 'seccion-ecos' }, h('h3', null, 'Ecocardiogramas del paciente'), cajaEcos),
          seccionReporte));
    }, { alCerrar: function () { S.detalleAbierto = null; } });
    if (op && op.ir === 'reporte') seccionReporte.scrollIntoView({ block: 'start' });
  }

  function abrirDetalle(f0, op) {
    if (f0.base === 'amb') { abrirDetalleAmb(f0, op); return; }
    let f = f0;
    const peso = Number(f.peso), talla = Number(f.talla);
    const seccionCita = h('div'), resultado = h('div'), cajaReporte = h('div'), cajaEcos = h('div');
    const st = Object.assign(nuevoEstadoPanel(f), { modo: 'opciones' });
    const pintarCita = function () {
      seccionCita.textContent = '';
      if (f.citas_previas) seccionCita.appendChild(h('p', { class: 'texto-largo', style: 'margin:0 0 10px' }, h('b', null, 'Citas anteriores'), f.citas_previas.split(' | ').join('\n')));
      seccionCita.appendChild(panelCita(f, st, function () { f = S.filas.get(f.id) || f; pintarCita(); pintar(); }));
    };
    const pintarResultado = function () {
      resultado.textContent = '';
      agregar(resultado, [h('div', { style: 'margin-bottom:10px' }, selectorMarcado(f)), h('dl', { class: 'datos' }, dato('Estado', chipEstado(f)),
        f.estado !== 'PENDIENTE' ? dato('Fecha de cierre', fechaHora(f.fecha_cierre)) : null, f.marcado_por ? dato('Marcado por', f.marcado_por) : null)]);
    };
    const seccionReporte = h('section', { class: 'ficha todo', id: 'seccion-reporte' }, h('h3', null, 'Reporte de la resonancia'), cajaReporte);
    const comentario = seccionComentario(f);
    S.detalleAbierto = { id: f.id, fn: function (x) { if (x) f = x; pintarCita(); pintarResultado(); pintarReporte(cajaReporte, f); }, ecos: function () { pintarEcos(cajaEcos, f); } };
    pintarCita();
    pintarResultado();
    pintarReporte(cajaReporte, f);
    pintarEcos(cajaEcos, f);
    const tel = function (t) { return t ? [h('a', { href: 'tel:' + t }, telefono(t))] : ''; };
    abrirModal(function (cerrar) {
      return h('div', { class: 'modal' },
        h('div', { class: 'modal-cab' },
          h('div', { style: 'min-width:0' }, h('h2', null, f.nombre || 'Sin nombre'), h('div', { class: 'meta' }, chipPrioridad(f), chipBase(f), h('span', null, 'Solicitud ' + f.folio), h('span', null, '·'), h('span', null, fechaHora(f.fecha_hora)))),
          h('button', { class: 'btn chico x', onclick: cerrar, 'aria-label': 'Cerrar' }, '✕ Cerrar')),
        h('div', { class: 'modal-cuerpo' },
          f.alertas ? h('div', { class: 'aviso alerta todo', style: 'margin:0' }, h('b', null, 'Hoja de seguridad: '), f.alertas + '.') : null,
          h('section', { class: 'ficha' }, h('h3', null, 'Paciente'), h('dl', { class: 'datos' },
            dato('Expediente', f.expediente), dato('Fecha de nacimiento', f.fecha_nacimiento), dato('Edad', f.edad === '' ? '' : f.edad === '0' ? edadCorta(f).replace(' m', ' meses') : f.edad + ' años'), dato('Sexo', f.sexo),
            dato('Peso', f.peso ? f.peso + ' kg' : ''), dato('Talla', f.talla ? f.talla + ' cm' : ''), peso > 0 && talla > 0 ? dato('IMC', (peso / Math.pow(talla / 100, 2)).toFixed(1)) : null,
            peso > 0 && talla > 0 ? dato('Superficie corporal', Math.sqrt(peso * talla / 3600).toFixed(2) + ' m²') : null, f.creatinina ? dato('Creatinina', f.creatinina + (/[a-z]/i.test(f.creatinina) ? '' : ' mg/dL')) : null,
            f.presion ? dato('Presión arterial', f.presion + ' mmHg') : null)),
          h('section', { class: 'ficha' }, h('h3', null, 'Procedencia'), h('dl', { class: 'datos' },
            f.base === 'perif' ? [h('div', { style: 'grid-column:1/-1' }, h('dt', null, 'Hospital'), h('dd', null, f.hospital || '—')), dato('Especialidad', f.especialidad)]
              : f.base === 'hosp' ? [dato('Área', NOMBRE_AREA[f.area] || f.area), dato('Servicio', f.servicio), dato('# de cama', f.cama)] : dato('Servicio', f.servicio || 'Consulta externa'),
            dato('Médico que solicita', f.medico), dato(f.base === 'ce' ? 'Teléfono del paciente' : 'Contacto', tel(f.contacto)), f.telefono_paciente ? dato('Teléfono del paciente', tel(f.telefono_paciente)) : null)),
          h('section', { class: 'ficha todo' }, h('h3', null, 'Información clínica'),
            h('p', { class: 'texto-largo' }, h('b', null, 'Diagnósticos'), f.diagnostico || '—'),
            f.motivo ? h('p', { class: 'texto-largo' }, h('b', null, 'Motivo por el cual solicita el estudio'), f.motivo) : null,
            h('p', { class: 'texto-largo' }, h('b', null, 'Datos clínicos relevantes'), f.datos_clinicos || '—'), f.notas ? h('p', { class: 'texto-largo' }, h('b', null, 'Notas'), f.notas) : null),
          h('section', { class: 'ficha todo' }, h('h3', null, 'Cita'), seccionCita),
          h('section', { class: 'ficha todo', id: 'seccion-ecos' }, h('h3', null, 'Ecocardiogramas del paciente'), cajaEcos),
          seccionDocumentos(f),
          h('section', { class: 'ficha todo' }, h('h3', null, 'Resultado'), resultado),
          seccionReporte,
          comentario.seccion));
    }, { alCerrar: function () { S.detalleAbierto = null; },
      antesDeCerrar: function () { return !comentario.sinGuardar() || preguntar('Comentario sin guardar', 'Escribió un comentario que todavía no se ha guardado.', 'Cerrar sin guardar', 'Seguir editando', 'peligro'); } });
    if (op && op.ir === 'reporte') seccionReporte.scrollIntoView({ block: 'start' });
  }

  /* ============================== censo ============================== */
  function vistaCenso(main) {
    const u = ui('censo', { orden: 'fecha', dir: -1, base: '', estado: '', reporte: '', eco: '', desde: '', hasta: '' });
    const ordenes = ['fecha', 'cita', 'prioridad', 'nombre', 'edad', 'origen'];
    const filas = filasArr().filter(function (f) {
      const e = ecosDe(f), hayEco = e.reportes.length + e.estudios.length > 0;
      return (!u.desde || f.fecha >= u.desde) && (!u.hasta || f.fecha <= u.hasta) && (!u.base || f.base === u.base) && (!u.estado || f.estado === u.estado) &&
        (!u.reporte || (u.reporte === 'con') === !!f.reporte) && (!u.eco || (u.eco === 'con') === hayEco);
    });
    const visibles = aplicar(filas, u);
    const fechaFiltro = function (id, et, k) {
      return h('div', { class: 'campo chico' }, h('label', { for: id }, et), h('input', { type: 'date', id: id, value: u[k], max: S.hoy, onchange: function (ev) { u[k] = ev.target.value; pintar(); } }));
    };
    agregar(main, [
      h('div', { class: 'cab' }, h('h2', null, 'Censo de resonancias'), h('button', { class: 'btn oscuro no-imprimir', onclick: function () { exportarCsv(visibles); } }, 'Descargar (CSV)')),
      controles(u, ordenes, [fechaFiltro('f-desde', 'Desde', 'desde'), fechaFiltro('f-hasta', 'Hasta', 'hasta'), filtroOrigen(u, 'f-base', Object.keys(BASES)),
        filtroSelect('f-estado', 'Estado', [['', 'Todos'], ['PENDIENTE', 'Pendiente'], ['REALIZADO', 'Realizado'], ['NO REALIZADO', 'No realizado']], u.estado, function (v) { u.estado = v; }),
        filtroSelect('f-reporte', 'Reporte', [['', 'Todos'], ['con', 'Con reporte'], ['sin', 'Sin reporte']], u.reporte, function (v) { u.reporte = v; }),
        filtroSelect('f-eco', 'Ecocardiograma', [['', 'Todos'], ['con', 'Con eco'], ['sin', 'Sin eco']], u.eco, function (v) { u.eco = v; })]),
      tabla(visibles, u, { ordenes: ordenes, columnas: ['marcar', 'solicitud', 'prioridad', 'paciente', 'edad', 'origen', 'citaTexto', 'eco'], vacio: 'No hay resonancias con estos filtros.' })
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
    const cols = [['folio', 'Solicitud'], ['fecha_hora', 'Fecha y hora'], ['base', 'Procedencia'], ['origenTexto', 'Hospital o servicio'], ['origenDetalle', 'Especialidad o área'], ['prioridad', 'Prioridad'],
      ['nombre', 'Paciente'], ['expediente', 'Expediente'], ['fecha_nacimiento', 'Fecha de nacimiento'], ['edad', 'Edad'], ['sexo', 'Sexo'], ['peso', 'Peso (kg)'], ['talla', 'Talla (cm)'], ['creatinina', 'Creatinina (mg/dL)'],
      ['diagnostico', 'Diagnósticos'], ['motivo', 'Motivo del estudio'], ['datos_clinicos', 'Datos clínicos relevantes'], ['alertas', 'Alertas de seguridad'], ['medico', 'Médico solicitante'], ['contacto', 'Contacto'],
      ['cita_fecha', 'Fecha de cita'], ['cita_hora', 'Hora de cita'], ['cita_medico', 'Médico de la cita'], ['fecha_estudio', 'Fecha del estudio (Ambulatorio)'], ['sobrecupo', 'Sobrecupo'], ['notificado', 'Notificado'], ['estado', 'Estado'], ['realizado_por', 'Realizado por'],
      ['motivo_no', 'Motivo de no realización'], ['fecha_cierre', 'Fecha de cierre'], ['reporte', 'Con reporte'], ['ecos', 'Ecocardiogramas (fechas)'], ['comentario', 'Comentario']];
    const valor = function (f, k) {
      if (k === 'fecha_hora' && f.base === 'amb') return '';
      if (k === 'base') return BASES[f.base];
      if (k === 'reporte') return f.reporte ? 'Sí' : 'No';
      if (k === 'ecos') { const e = ecosDe(f); return Array.from(new Set(e.reportes.concat(e.estudios).map(function (x) { return x.fecha; }))).sort().join(', '); }
      return f[k];
    };
    descargar('censo_resonancia_cardiaca_' + S.hoy + '.csv', [cols.map(function (c) { return celdaCsv(c[1]); }).join(',')].concat(filas.map(function (f) {
      return cols.map(function (c) { return celdaCsv(valor(f, c[0])); }).join(',');
    })).join('\r\n'));
  }

  /* ============================== solicitud manual · fase 1: datos ============================== */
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
  /** Pone las diagonales solas: 05061980 → 05/06/1980. */
  function formatoFecha(v) {
    const d = String(v || '').replace(/\D/g, '').slice(0, 8);
    return d.length > 4 ? d.slice(0, 2) + '/' + d.slice(2, 4) + '/' + d.slice(4) : d.length > 2 ? d.slice(0, 2) + '/' + d.slice(2) : d;
  }
  function nuevoEnvio() {
    try { if (window.crypto && crypto.randomUUID) return crypto.randomUUID().replace(/-/g, ''); } catch (e) { /* sin crypto */ }
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 12);
  }
  // Preguntas SÍ/NO de la hoja de seguridad, en el orden del formato.
  const PADECE = [['espacios', 'Miedo a los espacios cerrados o estrechos'], ['cardiaca', 'Enfermedades cardiacas'], ['temperatura', 'Problemas para la regulación de la temperatura'], ['alergia_med', 'Alergias a medicamentos o medio de contraste']];
  const CUENTA_CON = [['marcapaso', 'Marcapaso'], ['valvulas', 'Prótesis valvulares cardiacas'], ['clips', 'Clips de aneurismas'], ['oculares', 'Prótesis oculares'], ['frenos', 'Frenos dentales'],
    ['auditivas', 'Prótesis auditivas, prótesis de cadera o rodilla'], ['placas', 'Placas o clavos metálicos en algún hueso del cuerpo'], ['delineador', 'Delineador permanente'], ['tatuajes', 'Tatuajes'],
    ['esquirlas', 'Esquirlas de balas'], ['columna', 'Dispositivos implantados en columna']];
  const RIESGOS = 'Administración de medio de contraste endovenoso (gadolinio quelado) durante la resonancia magnética. Puede presentar algún grado de reacciones adversas, principalmente rash.';

  function manualVacio() {
    const ahora = new Date();
    return { envio: nuevoEnvio(), folio: '', datos: {
      // Lo que casi siempre va igual, ya completado (todo se puede cambiar).
      fecha: S.hoy, hora: String(ahora.getHours()).padStart(2, '0') + ':' + String(ahora.getMinutes()).padStart(2, '0'), servicio: 'CE Cardiología', cama: 'N/A', region: 'CORAZÓN', prioridad: 'A demanda',
      tipo_ingreso: false, tipo_procedimiento: true, tipo_intervencion: false, decision: 'CONSIENTE', alta_voluntaria: false, autoriza_contraste: 'SI', riesgos: RIESGOS, marcas: [] } };
  }
  async function cargarPendientesDoc() {
    try { S.pendientesDoc = (await api('manual.listar')).pendientes; } catch (e) { if (e.code !== 'SESION') S.pendientesDoc = S.pendientesDoc || []; return; }
    if (ruta()[0] === 'manual' && document.getElementById('lista-doc')) pintarPendientesDoc(document.getElementById('lista-doc'));
    else if (!ruta()[0]) repintarSiSePuede();
  }
  function pintarPendientesDoc(caja) {
    caja.textContent = '';
    if (!S.pendientesDoc || !S.pendientesDoc.length) return;
    agregar(caja, h('section', { class: 'panel' }, h('h3', null, 'Esperan los documentos firmados'),
      h('p', { class: 'sub' }, 'Suba las fotos para que la solicitud pase a la asignación de citas.'),
      h('ul', { class: 'lista-simple' }, S.pendientesDoc.map(function (x) {
        const n = ['rm_orden', 'rm_consentimiento', 'rm_seguridad'].filter(function (k) { return x.docs[k]; }).length;
        return h('li', null, h('span', { class: 'crece' }, h('b', null, x.nombre || 'Sin nombre'), h('span', { class: 'tenue', style: 'display:block;font-size:13px' },
          'Exp. ' + (x.expediente || 's/d') + ' · ' + fechaHora(x.fecha_hora) + (esAdmin() ? ' · ' + x.medico : ''))),
        h('span', { class: 'chip ' + (n === 3 ? 'ok' : 'alerta') }, n + ' de 3 documentos'), h('a', { class: 'btn chico primario', href: '#/documentos/' + x.folio }, 'Continuar'));
      }))));
  }

  function vistaManual(main) {
    if (!S.manual) S.manual = manualVacio();
    const m = S.manual, d = m.datos, err = cajaError();
    const campo = function (k, etiqueta, control, clase, extra) { control.id = 'ma-' + k; return h('div', { class: 'campo' + (clase ? ' ' + clase : '') }, h('label', { for: 'ma-' + k }, etiqueta), control, extra || null); };
    const texto = function (k, etiqueta, clase, attrs, extra) {
      return campo(k, etiqueta, h('input', Object.assign({ type: 'text', value: d[k] || '', autocomplete: 'off', maxlength: 120, oninput: function (ev) { d[k] = ev.target.value; } }, attrs || {})), clase, extra);
    };
    const area = function (k, etiqueta, max, filas, nota, ph) {
      const cuenta = h('span', { class: 'cuenta' });
      const t = h('textarea', { rows: String(filas), maxlength: String(max), placeholder: ph || null, oninput: function (ev) { d[k] = ev.target.value; contar(); } });
      t.value = d[k] || '';
      const contar = function () { cuenta.textContent = t.value.length > max * 0.7 ? t.value.length + ' de ' + max : ''; };
      contar();
      return campo(k, etiqueta, t, 'ancho', h('div', { class: 'ayuda-campo' }, nota || '', cuenta));
    };
    const casilla = function (k, etiqueta) { return h('label', { class: 'casilla' }, h('input', { type: 'checkbox', id: 'ma-' + k, checked: !!d[k], onchange: function (ev) { d[k] = ev.target.checked; } }), h('span', null, etiqueta)); };
    /** Casillas excluyentes (SÍ / NO…). Tocar la marcada la deja en blanco. */
    const opciones = function (k, ops) {
      const caja = h('span', { class: 'sino', role: 'group' });
      ops.forEach(function (o) {
        caja.appendChild(h('label', { class: 'casilla' }, h('input', { type: 'checkbox', 'data-k': k, value: o[0], checked: d[k] === o[0], onchange: function (ev) {
          d[k] = ev.target.checked ? o[0] : '';
          caja.querySelectorAll('input').forEach(function (i) { i.checked = i.value === d[k]; });
          if (k === 'esquirlas') figura.hidden = d.esquirlas !== 'SI';
        } }), h('span', null, o[1])));
      });
      return caja;
    };
    const SINO = [['SI', 'SÍ'], ['NO', 'NO']];
    const pregunta = function (x) { return h('div', { class: 'pregunta' }, h('span', null, x[1]), opciones(x[0], SINO)); };
    const seccion = function (titulo, nota, contenido) { return h('section', { class: 'panel' }, h('h3', null, titulo), nota ? h('p', { class: 'sub' }, nota) : null, contenido); };
    const plegable = function (titulo, nota, claves, contenido) {
      return h('details', { class: 'panel plegable-form', open: claves.some(function (k) { return d[k]; }) }, h('summary', null, titulo, h('small', null, nota)), contenido);
    };
    const rejilla = function () { return h.apply(null, ['div', { class: 'rejilla-manual' }].concat(Array.from(arguments))); };

    const edad = h('div', { class: 'calculo', 'aria-live': 'polite' });
    const mostrarEdad = function () {
      const e = edadDeNacimiento(d.fecha_nacimiento);
      d.edad = e && e.anios <= 120 ? String(e.anios) : '';
      edad.textContent = d.edad ? 'Edad: ' + d.edad + ' años' : (d.fecha_nacimiento || '').length === 10 ? 'Revise la fecha.' : '';
    };
    const nacimiento = { inputmode: 'numeric', maxlength: 10, placeholder: 'DD/MM/AAAA', oninput: function (ev) {
      const v = formatoFecha(ev.target.value);
      if (v !== ev.target.value) ev.target.value = v;
      d.fecha_nacimiento = v;
      mostrarEdad();
    } };
    mostrarEdad();
    const decimal = { inputmode: 'decimal', maxlength: 6, oninput: null };
    const numero = function (k, ph) { return Object.assign({}, decimal, { placeholder: ph, oninput: function (ev) { ev.target.value = ev.target.value.replace(',', '.').replace(/[^\d.]/g, ''); d[k] = ev.target.value; } }); };

    /* Figura del cuerpo: se toca para poner o quitar una X */
    const lamina = h('div', { class: 'figura' }, h('img', { src: DOCW.figura, alt: 'Figura del cuerpo: frente, lado y espalda', draggable: 'false' }));
    const pintarMarcas = function () {
      lamina.querySelectorAll('.equis').forEach(function (x) { x.remove(); });
      d.marcas.forEach(function (p, i) {
        lamina.appendChild(h('button', { type: 'button', class: 'equis', 'aria-label': 'Quitar esta marca', style: 'left:' + p[0] * 100 + '%;top:' + p[1] * 100 + '%', onclick: function (ev) { ev.stopPropagation(); d.marcas.splice(i, 1); pintarMarcas(); } }, '✕'));
      });
    };
    lamina.addEventListener('click', function (ev) {
      const r = lamina.getBoundingClientRect();
      if (d.marcas.length < 40) d.marcas.push([Math.round((ev.clientX - r.left) / r.width * 1000) / 1000, Math.round((ev.clientY - r.top) / r.height * 1000) / 1000]);
      pintarMarcas();
    });
    d.marcas = d.marcas || [];
    pintarMarcas();
    const figura = h('div', { hidden: d.esquirlas !== 'SI' }, h('p', { class: 'sub', style: 'margin:12px 0 6px' }, 'Toque el lugar de la esquirla para marcarlo con una X. Toque una X para quitarla.'), lamina);

    const btn = h('button', { type: 'submit', class: 'btn primario', id: 'btn-guardar-manual' }, m.folio ? 'Guardar cambios y ver documentos' : 'Guardar y preparar documentos');
    const guardar = async function (ev) {
      ev.preventDefault();
      err.textContent = '';
      if (!Object.keys(d).some(function (k) { return ['nombre', 'expediente', 'diagnostico', 'fecha_nacimiento'].indexOf(k) >= 0 && String(d[k]).trim(); }) &&
        !(await preguntar('Solicitud sin datos', 'No escribió nombre, expediente, fecha de nacimiento ni diagnóstico. ¿Guardarla así?', 'Guardar así', 'Volver'))) return;
      try {
        const r = await conBoton(btn, function () { return api('manual.guardar', { folio: m.folio, id_cliente: m.envio, datos: d }); });
        S.doc = { solicitud: r.solicitud, datos: JSON.parse(JSON.stringify(d)) };
        S.manual = null;
        cargarPendientesDoc();
        location.hash = '#/documentos/' + r.solicitud.folio;
        window.scrollTo(0, 0);
      } catch (e) { mostrarError(err, e); err.scrollIntoView({ block: 'center' }); }
    };
    const lista = h('div', { id: 'lista-doc' });
    pintarPendientesDoc(lista);

    agregar(main, [
      m.folio ? h('div', { class: 'aviso info' }, h('b', null, 'Está corrigiendo la solicitud ' + m.folio + '. '), 'Después de guardar, vuelva a descargar e imprimir los documentos que cambiaron.') : lista,
      h('form', { class: 'form-manual form-rmc', novalidate: true, onsubmit: guardar },
        h('p', { class: 'intro' }, 'Llene lo que tenga: ningún campo es obligatorio. Con estos datos se completan la solicitud de estudio, el consentimiento informado y la hoja de seguridad.'),
        seccion('Paciente', '', rejilla(
          texto('nombre', 'Nombre del paciente', 'doble', { autocapitalize: 'words' }), texto('expediente', 'Expediente (registro)', '', { maxlength: 30, placeholder: 'Ej. 1234-26' }),
          texto('afiliacion', 'DUI, afiliación o carné de minoridad', '', { maxlength: 30 }), texto('fecha_nacimiento', 'Fecha de nacimiento', '', nacimiento, edad),
          h('div', { class: 'campo' }, h('span', { class: 'etq' }, 'Sexo'), opciones('sexo', [['Femenino', 'Femenino'], ['Masculino', 'Masculino']])),
          texto('peso', 'Peso (kg)', '', numero('peso', 'Ej. 68.5')), texto('talla', 'Talla (cm)', '', numero('talla', 'Ej. 162')), texto('creatinina', 'Creatinina (mg/dL)', '', numero('creatinina', 'Ej. 0.9')),
          texto('telefono', 'Teléfono del paciente', '', { type: 'tel', inputmode: 'tel', maxlength: 20, placeholder: '0000-0000' }, h('div', { class: 'calculo' }, 'A este número se notificará la cita.')),
          h('div', { class: 'campo' }, h('span', { class: 'etq' }, '¿Está embarazada?'), opciones('embarazada', SINO.concat([['NO_APLICA', 'No aplica']]))))),
        seccion('Solicitud', '', rejilla(
          campo('fecha', 'Fecha', h('input', { type: 'date', value: d.fecha, onchange: function (ev) { d.fecha = ev.target.value; } })), campo('hora', 'Hora', h('input', { type: 'time', value: d.hora, onchange: function (ev) { d.hora = ev.target.value; } })),
          texto('servicio', 'Servicio', '', { maxlength: 40 }), texto('cama', 'Cama', '', { maxlength: 12 }),
          campo('prioridad', 'Prioridad', selector([['A demanda', 'A demanda'], ['Urgencia', 'Urgencia']], d.prioridad, { onchange: function (ev) { d.prioridad = ev.target.value; } })), texto('region', 'Región de estudio', '', { maxlength: 40 }),
          area('diagnostico', 'Diagnóstico', 280, 2), area('datos_clinicos', 'Datos clínicos', 280, 3), texto('sintomas', 'Síntomas principales', 'ancho', { maxlength: 60 }))),
        seccion('Hoja de seguridad', 'Marque la respuesta del paciente. Lo que quede sin marcar saldrá en blanco en la hoja.', [
          h('h4', null, 'Padece usted de'), h('div', { class: 'preguntas' }, PADECE.map(pregunta)),
          h('h4', null, 'Cuenta con'), h('div', { class: 'preguntas' }, CUENTA_CON.map(pregunta)), figura,
          h('h4', null, 'Cirugías'), h('div', { class: 'preguntas' }, pregunta(['cirugia', 'Se ha sometido a cirugía']), pregunta(['bombas', 'Bombas de infusión implantadas'])),
          rejilla(area('cirugia_otra', 'Otro tipo de cirugía', 220, 2)),
          h('h4', null, 'Enfermedades y alergias'), h('div', { class: 'preguntas' }, pregunta(['renal', 'Enfermedad renal']), pregunta(['alergia_contraste', 'Alérgico a medicamento o medio de contraste'])),
          rejilla(texto('enf_otras', 'Otras enfermedades', 'doble', { maxlength: 110 }), texto('alergia_otros', 'Otras alergias: ¿cuáles?', 'doble', { maxlength: 70 })),
          h('div', { class: 'preguntas' }, pregunta(['autoriza_contraste', 'Autoriza la administración de medio de contraste endovenoso']))]),
        seccion('Consentimiento informado', '', [
          h('div', { class: 'grupo-casillas' }, h('span', { class: 'etq' }, 'Consentimiento para'), casilla('tipo_ingreso', 'Ingreso'), casilla('tipo_procedimiento', 'Procedimiento'), casilla('tipo_intervencion', 'Intervención quirúrgica')),
          h('div', { class: 'grupo-casillas' }, h('span', { class: 'etq' }, 'Decisión'), opciones('decision', [['CONSIENTE', 'Consentimiento'], ['DENIEGA', 'Denegatoria']]), casilla('alta_voluntaria', 'Alta voluntaria')),
          h('div', { class: 'grupo-casillas' }, h('span', { class: 'etq' }, 'Autoriza autopsia en caso de fallecimiento'), opciones('autopsia', SINO)),
          rejilla(area('resumen', '1) Diagnóstico, estado de salud y/o tratamiento explicado', 480, 3, 'Si lo deja vacío, se escribe el diagnóstico.', d.diagnostico || ''), area('riesgos', '2) Riesgos explicados', 330, 3))]),
        plegable('Responsable o representante legal', 'Solo si el paciente está imposibilitado para autorizar o es menor de edad', ['rep_nombre', 'rep_dui', 'rep_domicilio', 'rep_telefono'], rejilla(
          texto('rep_nombre', 'Nombre', 'doble', { autocapitalize: 'words' }), texto('rep_dui', 'DUI', '', { maxlength: 20 }), texto('rep_edad', 'Edad', '', { maxlength: 3, inputmode: 'numeric' }), texto('rep_profesion', 'Profesión', '', { maxlength: 40 }),
          texto('rep_telefono', 'Teléfono', '', { maxlength: 20, inputmode: 'tel' }), texto('rep_domicilio', 'Domicilio', 'ancho'), texto('rep_acredita', 'Documento que acredita al apoderado legal', 'ancho', { maxlength: 60 }))),
        plegable('Testigo', 'Opcional', ['tes_nombre', 'tes_dui', 'tes_domicilio'], rejilla(
          texto('tes_nombre', 'Nombre', 'doble', { autocapitalize: 'words' }), texto('tes_dui', 'DUI', '', { maxlength: 20 }), texto('tes_edad', 'Edad', '', { maxlength: 3, inputmode: 'numeric' }), texto('tes_profesion', 'Profesión', '', { maxlength: 30 }), texto('tes_domicilio', 'Domicilio', 'ancho', { maxlength: 80 }))),
        h('p', { class: 'medico-doc' }, 'Médico en los documentos: ', h('b', null, S.usuario.nombre)),
        err,
        h('div', { class: 'botones-manual' }, btn, h('button', { type: 'button', class: 'btn', onclick: async function () {
          if (!(await preguntar(m.folio ? '¿Descartar los cambios?' : '¿Limpiar el formulario?', 'Se perderá lo que escribió.', m.folio ? 'Descartar' : 'Limpiar', 'Seguir escribiendo', 'peligro'))) return;
          S.manual = null;
          if (m.folio) location.hash = '#/documentos/' + m.folio; else { pintar(); window.scrollTo(0, 0); }
        } }, m.folio ? 'Descartar cambios' : 'Limpiar')))
    ]);
  }

  /* ============================== solicitud manual · fase 2: documentos firmados ============================== */
  const DOCS_FIRMADOS = [
    { k: 'rm_orden', word: 'solicitud', t: 'Solicitud de estudio', nota: 'Con firma y sello del médico.' },
    { k: 'rm_consentimiento', word: 'consentimiento', t: 'Consentimiento informado', nota: 'Las dos páginas, con las firmas del paciente y del médico.' },
    { k: 'rm_seguridad', word: 'seguridad', t: 'Hoja de seguridad', nota: 'Con el sello del servicio.' },
    { k: 'otros', t: 'Otros documentos', nota: 'Opcional: exámenes, EKG, hoja de identificación…' }
  ];
  async function cargarDoc(folio) {
    try { S.doc = await api('manual.obtener', { folio: folio }); } catch (e) { S.doc = { error: e.message, solicitud: { folio: folio } }; }
    if (ruta()[0] === 'documentos') pintar();
  }
  function vistaDocumentos(main, folio) {
    if (!S.doc || S.doc.solicitud.folio !== folio) { main.appendChild(h('div', { class: 'vacio' }, 'Cargando la solicitud…')); cargarDoc(folio); return; }
    if (S.doc.error) { main.appendChild(h('div', { class: 'aviso error' }, S.doc.error)); return; }
    const x = S.doc.solicitud, err = cajaError();
    if (x.estado !== 'DOCUMENTOS') {
      main.appendChild(h('section', { class: 'panel enviada' }, h('div', { class: 'check', 'aria-hidden': 'true' }, '✓'), h('h2', null, 'Solicitud enviada'),
        h('p', null, 'La solicitud ' + x.folio + ' de ' + (x.nombre || 'el paciente') + ' ya está con las demás, para asignarle la fecha de la cita.'),
        h('div', { class: 'botones-manual', style: 'justify-content:center' }, h('a', { class: 'btn primario', href: '#/manual', onclick: function () { S.manual = null; } }, 'Nueva solicitud'),
          esAdmin() ? h('a', { class: 'btn', href: '#/pendientes' }, 'Ir a solicitudes pendientes') : null)));
      return;
    }
    const aplicarDoc = function (r) { S.doc.solicitud = r.solicitud; if (S.pendientesDoc) S.pendientesDoc = S.pendientesDoc.map(function (p) { return p.folio === folio ? r.solicitud : p; }); pintar(); };
    const bajar = async function (cual, btn) {
      const g = await conBoton(btn, function () { return DOCW.generar(cual, S.doc.datos, x.medico); });
      guardarBlob(g.blob, g.nombre);
      if (g.cortados.length) tostada('Un texto no cupo completo en el formato (termina en "…"). Acórtelo o complételo a mano.', { error: true });
    };
    const botonBajar = function (d) {
      return h('button', { type: 'button', class: 'btn', id: 'bajar-' + d.word, onclick: async function (ev) { err.textContent = ''; try { await bajar(d.word, ev.currentTarget); } catch (e) { mostrarError(err, e); } } }, '⬇ ' + d.t);
    };
    const faltan = DOCS_FIRMADOS.filter(function (d) { return d.word && !x.docs[d.k]; });
    const subir = function (d, archivos, btn) {
      return conBoton(btn, async function () {
        for (let i = 0; i < archivos.length; i++) {
          const blob = await prepararReporte(archivos[i]);
          S.doc.solicitud = (await api('manual.subir', { folio: folio, cual: d.k, archivo: { b64: await aBase64(blob) } })).solicitud;
        }
      });
    };
    const tarjetaDoc = function (d) {
      const n = Number(x.docs[d.k] || 0), falla = cajaError();
      const btn = h('button', { type: 'button', class: 'btn ' + (n || !d.word ? '' : 'primario'), id: 'subir-' + d.k, onclick: function () { input.click(); } }, n ? '+ Agregar otra foto' : 'Subir foto o PDF');
      const input = h('input', { type: 'file', id: 'arch-' + d.k, multiple: true, accept: 'image/*,application/pdf,.pdf', style: 'display:none', onchange: async function (ev) {
        const archivos = Array.from(ev.target.files || []);
        ev.target.value = '';
        if (!archivos.length) return;
        falla.textContent = '';
        try { await subir(d, archivos, btn); aplicarDoc(S.doc); tostada(d.t + ': ' + plural(archivos.length, 'archivo cargado', 'archivos cargados') + '.'); }
        catch (e) { aplicarDoc(S.doc); tostada(d.t + ': ' + e.message, { error: true }); }
      } });
      // La marca de versión evita mostrar una foto anterior después de quitar una.
      const id = 'doc:' + folio + '@' + (S.doc.version || 0);
      const falso = { id: id };
      falso[d.k] = n;
      return h('section', { class: 'panel doc-firmado' + (n ? ' listo' : '') }, h('div', { class: 'doc-cab' }, h('h3', null, d.t), n ? h('span', { class: 'chip ok' }, '✓ ' + plural(n, 'archivo', 'archivos')) : h('span', { class: 'chip ' + (d.word ? 'alerta' : 'gris') }, d.word ? 'Falta' : 'Opcional')),
        h('p', { class: 'sub' }, d.nota),
        n ? h('div', { class: 'archivos' }, Array.from({ length: n }, function (y, i) {
          const p = panelArchivo(falso, d.k, n > 1 ? 'Archivo ' + (i + 1) : 'Archivo', i, true);
          p.querySelector('.tit').appendChild(botonChico('Quitar', 'peligro', async function (b) {
            try { const r = await conBoton(b, function () { return api('manual.quitar', { folio: folio, cual: d.k, n: i }); }); S.doc.version = (S.doc.version || 0) + 1; aplicarDoc(r); } catch (e) { tostada(e.message, { error: true }); }
          }));
          return p;
        })) : null, falla, h('div', { class: 'botones-manual' }, btn, input));
    };
    const enviar = h('button', { class: 'btn primario', id: 'btn-enviar-manual', disabled: faltan.length > 0, onclick: async function (ev) {
      err.textContent = '';
      try {
        const r = await conBoton(ev.currentTarget, function () { return api('manual.completar', { folio: folio }); });
        S.doc.solicitud = r.solicitud;
        S.pendientesDoc = (S.pendientesDoc || []).filter(function (p) { return p.folio !== folio; });
        pintar();
        window.scrollTo(0, 0);
        if (esAdmin()) sincronizar(true);
      } catch (e) { mostrarError(err, e); }
    } }, 'Enviar solicitud');
    agregar(main, [
      h('div', { class: 'cab' }, h('h2', null, x.nombre || 'Sin nombre', h('small', { style: 'display:block;font-size:14px;font-weight:500;color:#51606f;margin-top:4px' }, 'Exp. ' + (x.expediente || 's/d') + ' · solicitud ' + x.folio)),
        h('button', { class: 'btn', onclick: function () { S.manual = { folio: folio, envio: '', datos: JSON.parse(JSON.stringify(S.doc.datos)) }; location.hash = '#/manual'; window.scrollTo(0, 0); } }, 'Corregir datos'),
        h('button', { class: 'btn peligro', onclick: async function (ev) {
          const b = ev.currentTarget;
          if (!(await preguntar('¿Eliminar la solicitud?', 'La solicitud de ' + (x.nombre || 'este paciente') + ' no se enviará y saldrá de la lista.', 'Sí, eliminar', 'Volver', 'peligro'))) return;
          try { await conBoton(b, function () { return api('manual.anular', { folio: folio }); }); S.pendientesDoc = (S.pendientesDoc || []).filter(function (p) { return p.folio !== folio; }); S.doc = null; location.hash = '#/manual'; tostada('Solicitud eliminada.'); }
          catch (e) { tostada(e.message, { error: true }); }
        } }, 'Eliminar')),
      h('section', { class: 'panel paso' }, h('h3', null, h('span', { class: 'num-paso' }, '1'), 'Descargue, imprima y firme'),
        h('p', { class: 'sub' }, 'Los tres documentos ya llevan los datos, en su formato original de Word. Imprímalos para la firma del paciente y del médico, y para los sellos.'),
        h('div', { class: 'botones-manual' }, h('button', { type: 'button', class: 'btn primario', id: 'bajar-todos', onclick: async function (ev) {
          const b = ev.currentTarget;
          err.textContent = '';
          try { for (const d of DOCS_FIRMADOS.filter(function (y) { return y.word; })) { await bajar(d.word, b); await new Promise(function (ok) { setTimeout(ok, 500); }); } } catch (e) { mostrarError(err, e); }
        } }, '⬇ Descargar los tres'), DOCS_FIRMADOS.filter(function (d) { return d.word; }).map(botonBajar))),
      h('div', { class: 'panel paso' }, h('h3', null, h('span', { class: 'num-paso' }, '2'), 'Suba la foto de cada documento firmado y sellado'),
        h('p', { class: 'sub', style: 'margin-bottom:0' }, 'Puede hacerlo ahora o más tarde, también desde el teléfono: la solicitud queda guardada en "Esperan los documentos firmados".')),
      h('div', { class: 'docs-firmados' }, DOCS_FIRMADOS.map(tarjetaDoc)),
      err,
      h('div', { class: 'panel paso' }, h('h3', null, h('span', { class: 'num-paso' }, '3'), 'Envíe la solicitud'),
        h('p', { class: 'sub' }, faltan.length ? 'Falta subir: ' + faltan.map(function (d) { return d.t.toLowerCase(); }).join(', ') + '.' : 'Todo listo: al enviarla, pasa con las demás para asignarle la fecha de la cita.'), enviar)
    ]);
  }

  /* ============================== arranque ============================== */
  window.addEventListener('hashchange', function () { if (!modalesAbiertos()) { pintar(); if (ruta()[0] !== 'manual') window.scrollTo(0, 0); } else { $capas.textContent = ''; S.detalleAbierto = null; document.body.style.overflow = ''; pintar(); } });
  window.addEventListener('beforeunload', function (ev) {
    const d = S.manual && S.manual.datos;
    if (d && (d.nombre || d.diagnostico || d.expediente)) { ev.preventDefault(); ev.returnValue = ''; }
  });
  document.addEventListener('visibilitychange', function () { if (!document.hidden && S.usuario && esAdmin() && S.sincronizado && !modalesAbiertos() && !escribiendo() && ruta()[0] !== 'manual' && ruta()[0] !== 'documentos' && !S.panel) sincronizar(true); });
  arrancar();
})();
