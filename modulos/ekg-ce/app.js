/* EKG · Consulta Externa — Servicio de Cardiología.
   Visor del historial de electrocardiogramas, agenda de citas, censo, estadísticas, control de cupos y administración.
   Los datos de pacientes se piden al servidor en cada sesión y viven solo en memoria: no se guardan en el
   dispositivo. Lo único que se recuerda es la sesión (12 horas).
   El mismo archivo sirve para la plataforma independiente (con su propio ingreso) y para SIC (carpeta modulos/ekg-ce):
   dentro de SIC existe window.SIC_MARCO, que entrega el acceso, y aquí no se pide usuario ni contraseña. */
(function () {
  'use strict';

  const CFG = window.APP_CONFIG || {};
  const MARCO = window.SIC_MARCO || null;
  const $app = document.getElementById('app');
  const $capas = document.getElementById('capas');
  const LLAVE_TOKEN = 'cardio_ekg_ce_sesion';
  const NOMBRE_SERVICIO = CFG.NOMBRE_SERVICIO || 'Servicio de Cardiología';
  const ROLES = [['agenda', 'Agenda'], ['consulta', 'Solo consulta'], ['admin', 'Administrador']];
  const NOMBRE_ROL = { admin: 'Administrador', agenda: 'Agenda', consulta: 'Solo consulta' };
  const ESTADOS = { 'AGENDADA': 'Agendada', 'ATENDIDA': 'Atendida', 'NO ASISTIÓ': 'No asistió', 'CANCELADA': 'Cancelada' };
  const GRUPOS_EDAD = [['Menos de 1 año', 0, 0], ['1 – 9', 1, 9], ['10 – 19', 10, 19], ['20 – 29', 20, 29], ['30 – 39', 30, 39], ['40 – 49', 40, 49],
    ['50 – 59', 50, 59], ['60 – 69', 60, 69], ['70 – 79', 70, 79], ['80 o más', 80, 200]];
  const LETRAS_DIA = ['L', 'M', 'X', 'J', 'V', 'S', 'D'];
  const NOMBRES_DIA = ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo'];
  const DIA_CORTO = ['lun', 'mar', 'mié', 'jue', 'vie', 'sáb', 'dom'];
  const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
  const MES_CORTO = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

  const S = {
    token: '', usuario: null, hoy: '', hora: '', config: null, resumen: null, cargando: false, errorCarga: '',
    visor: { q: '', fecha: '', resultados: null, buscando: false, paciente: null, actual: '', modo: 'pagina', factor: 1, error: '', pendiente: null },
    pdfs: new Map(), lienzo: null,
    agenda: { mes: '', dia: '', tab: 'agendar', datos: null, cargando: false, form: null, hecho: null },
    censo: { tipo: 'diario', fecha: '', datos: null, cargando: false },
    stats: { desde: '', hasta: '', datos: null, cargando: false },
    cupos: null, usuarios: null, alta: null, bitacora: null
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
  function cmp(a, b) { return a < b ? -1 : a > b ? 1 : 0; }
  function partes(iso) { const p = String(iso || '').slice(0, 10).split('-'); return [Number(p[0]), Number(p[1]), Number(p[2])]; }
  /** 1 = lunes … 7 = domingo */
  function diaSemana(iso) { const p = partes(iso); const d = new Date(Date.UTC(p[0], p[1] - 1, p[2])).getUTCDay(); return d === 0 ? 7 : d; }
  function fechaLarga(iso) { const p = partes(iso); return NOMBRES_DIA[diaSemana(iso) - 1] + ' ' + p[2] + ' de ' + MESES[p[1] - 1] + ' de ' + p[0]; }
  function fechaSinAnio(iso) { const p = partes(iso); return NOMBRES_DIA[diaSemana(iso) - 1] + ' ' + p[2] + ' de ' + MESES[p[1] - 1]; }
  function fechaCorta(iso) { const p = String(iso || '').slice(0, 10).split('-'); return p.length === 3 ? p[2] + '/' + p[1] + '/' + p[0] : ''; }
  function fechaMedia(iso) { const p = partes(iso); return iso ? DIA_CORTO[diaSemana(iso) - 1] + ' ' + String(p[2]).padStart(2, '0') + '/' + String(p[1]).padStart(2, '0') + '/' + p[0] : ''; }
  function mayuscula(t) { return t ? t.charAt(0).toUpperCase() + t.slice(1) : t; }
  function hora12(hhmm) {
    const p = String(hhmm || '').split(':');
    if (p.length < 2) return '';
    const n = Number(p[0]);
    return ((n % 12) || 12) + ':' + p[1] + (n < 12 ? ' a. m.' : ' p. m.');
  }
  function telefono(t) {
    const s = String(t || '');
    if (s.charAt(0) === '+') return s;
    const d = s.replace(/\D/g, '');
    return d.length === 8 ? d.slice(0, 4) + '-' + d.slice(4) : s;
  }
  function sumarDias(iso, n) { const p = partes(iso); return new Date(Date.UTC(p[0], p[1] - 1, p[2] + n)).toISOString().slice(0, 10); }
  function diasEntre(a, b) { const x = partes(a), y = partes(b); return Math.round((Date.UTC(y[0], y[1] - 1, y[2]) - Date.UTC(x[0], x[1] - 1, x[2])) / 86400000); }
  function sumarMeses(mes, n) { const p = mes.split('-').map(Number); return new Date(Date.UTC(p[0], p[1] - 1 + n, 1)).toISOString().slice(0, 7); }
  function finDeMes(mes) { const p = mes.split('-').map(Number); return mes + '-' + String(new Date(Date.UTC(p[0], p[1], 0)).getUTCDate()).padStart(2, '0'); }
  function lunesDe(iso) { return sumarDias(iso, 1 - diaSemana(iso)); }
  function nombreMes(mes) { return mayuscula(MESES[Number(mes.slice(5, 7)) - 1]) + ' de ' + mes.slice(0, 4); }
  function plural(n, uno, varios) { return n + ' ' + (n === 1 ? uno : varios); }
  function textoSexo(s) { return s === 'F' ? 'Femenino' : s === 'M' ? 'Masculino' : ''; }
  /** Igual que expNormal_ del servidor: mayúsculas, sin espacios; SIN-ID o vacío = sin expediente. */
  function expNormal(e) { const s = String(e || '').toUpperCase().replace(/\s+/g, ''); return !s || /^SIN-?ID$/.test(s) || /^0+$/.test(s) || s === '-' ? '' : s; }
  function guardarToken(t) { if (MARCO) return; try { if (t) localStorage.setItem(LLAVE_TOKEN, t); else localStorage.removeItem(LLAVE_TOKEN); } catch (e) { /* sin almacenamiento */ } }
  function leerToken() { if (MARCO) return MARCO.tokenActual() || 'sic'; try { return localStorage.getItem(LLAVE_TOKEN) || ''; } catch (e) { return ''; } }
  function esAdmin() { return !!S.usuario && S.usuario.rol === 'admin'; }
  function puedeAgendar() { return !!S.usuario && (S.usuario.rol === 'admin' || S.usuario.rol === 'agenda'); }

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
    let cerrado = false;
    const cerrar = function () {
      if (cerrado) return;
      cerrado = true;
      velo.remove(); document.removeEventListener('keydown', tecla); if (!modalesAbiertos()) document.body.style.overflow = ''; if (o.alCerrar) o.alCerrar();
    };
    const tecla = function (ev) { if (ev.key === 'Escape' && $capas.lastChild === velo) cerrar(); };
    velo.addEventListener('mousedown', function (ev) { if (ev.target === velo) cerrar(); });
    document.addEventListener('keydown', tecla);
    velo.appendChild(typeof contenido === 'function' ? contenido(cerrar) : contenido);
    $capas.appendChild(velo);
    document.body.style.overflow = 'hidden';
    const foco = velo.querySelector('[data-foco]') || velo.querySelector('input, select, button');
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
          h('div', { class: 'modal-cuerpo' }, (Array.isArray(texto) ? texto : [texto]).map(function (x) { return h('p', { style: 'margin:0 0 10px' }, x); }),
            h('div', { style: 'display:grid;gap:10px;margin-top:16px' },
              h('button', { class: 'btn ' + (claseSi || 'primario'), onclick: function () { fin(true, cerrar); } }, siTexto),
              h('button', { class: 'btn', 'data-foco': true, onclick: function () { fin(false, cerrar); } }, noTexto))));
      }, { alCerrar: function () { if (!respondido) { respondido = true; resolver(false); } } });
    });
  }
  function cajaError() { return h('div', { role: 'alert' }); }
  function mostrarError(caja, e) { caja.textContent = ''; caja.appendChild(h('div', { class: 'aviso error' }, e.message || String(e))); }
  async function conBoton(btn, fn) {
    const texto = btn.textContent;
    btn.disabled = true;
    btn.textContent = 'Un momento…';
    try { return await fn(); } finally { btn.disabled = false; btn.textContent = texto; }
  }
  function cargando(texto) { return h('div', { class: 'vacio' }, h('div', { class: 'giro' }), h('p', { style: 'margin:12px 0 0' }, texto || 'Cargando…')); }

  /* ============================== sesión ============================== */
  function cerrarSesion(mensaje) {
    S.token = '';
    S.usuario = null;
    S.config = S.resumen = S.cupos = S.usuarios = S.alta = S.bitacora = null;
    S.visor = { q: '', fecha: '', resultados: null, buscando: false, paciente: null, actual: '', modo: 'pagina', factor: 1, error: '', pendiente: null };
    S.agenda = { mes: '', dia: '', tab: 'agendar', datos: null, cargando: false, form: null, hecho: null };
    S.censo.datos = null; S.stats.datos = null;
    S.pdfs = new Map(); S.lienzo = null;
    guardarToken('');
    $capas.textContent = '';
    document.body.style.overflow = '';
    pintarAcceso(mensaje);
  }

  /** Dentro de SIC no hay pantalla de ingreso: si algo impide abrir el módulo, se explica y se ofrece reintentar o volver. */
  function pintarAvisoSIC(mensaje) {
    $app.appendChild(h('div', { class: 'acceso' }, h('div', { class: 'caja' },
      h('img', { src: 'icons/icon-192.png', alt: '' }), h('h1', null, 'EKG · Consulta Externa'),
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
        if (r.inicio) { aplicarInicio(r.inicio); pintar(); } else await iniciar();
      } catch (e) { mostrarError(err, e); }
    } },
      h('img', { src: 'icons/icon-192.png', alt: '' }),
      h('h1', null, 'EKG · Consulta Externa'),
      h('p', { class: 'sub' }, 'Electrocardiogramas · ' + NOMBRE_SERVICIO),
      mensaje ? h('div', { class: 'aviso alerta' }, mensaje) : null,
      h('div', { class: 'campo' }, h('label', { for: 'in-usuario' }, 'Usuario'), usuario),
      h('div', { class: 'campo' }, h('label', { for: 'in-clave' }, 'Contraseña'), clave),
      err, btn,
      h('p', { class: 'nota-acceso' }, 'Acceso exclusivo del personal autorizado. Toda acción queda registrada.'))));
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
      obligado ? h('div', { class: 'aviso info' }, 'Por seguridad, debe crear su propia contraseña antes de continuar. Si entra también desde SIC, use la misma contraseña que allá.') : null,
      h('div', { class: 'campo' }, h('label', { for: 'cl-actual' }, obligado ? 'Contraseña temporal' : 'Contraseña actual'), actual),
      h('div', { class: 'campo' }, h('label', { for: 'cl-nueva' }, 'Contraseña nueva (mínimo 8 caracteres)'), nueva),
      h('div', { class: 'campo' }, h('label', { for: 'cl-repite' }, 'Repita la contraseña nueva'), repite),
      err, btn);
  }

  function menuCuenta() {
    modalChico(S.usuario.nombre, function (cerrar) {
      const quien = h('p', { style: 'margin:0 0 14px;color:#51606f' }, 'Usuario: ' + S.usuario.usuario + ' · ' + NOMBRE_ROL[S.usuario.rol]);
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

  /* ============================== datos generales ============================== */
  function aplicarInicio(r) {
    S.usuario = r.usuario;
    S.hoy = r.fecha;
    S.hora = r.hora;
    S.config = r.config;
    S.resumen = r.resumen;
    S.errorCarga = '';
  }
  async function iniciar() {
    try {
      aplicarInicio(await api('inicio'));
    } catch (e) {
      if (e.code === 'CAMBIAR_CLAVE' || (S.usuario && S.usuario.debe_cambiar)) { pintar(); return; }
      if (e.code !== 'SESION') pintarAcceso(e.message);
      return;
    }
    pintar();
  }
  async function refrescarInicio() {
    if (S.cargando || !S.token) return;
    S.cargando = true;
    try { aplicarInicio(await api('inicio')); } catch (e) { if (e.code !== 'SESION') S.errorCarga = e.message; }
    S.cargando = false;
    if (S.token && !modalesAbiertos() && !escribiendo()) pintar();
  }
  function escribiendo() {
    const a = document.activeElement;
    return a && /^(INPUT|SELECT|TEXTAREA)$/.test(a.tagName) && $app.contains(a);
  }

  /* ============================== marco general ============================== */
  function barra(titulo, sub, conVolver) {
    return h('header', { class: 'barra' }, h('div', { class: 'barra-int' },
      conVolver ? h('a', { class: 'btn-barra', href: '#/' }, '‹ Inicio') : h('img', { class: 'logo', src: 'icons/icon-192.png', alt: '' }),
      h('h1', null, titulo, sub ? h('small', null, sub) : null),
      h('button', { class: 'btn-barra no-imprimir', title: 'Actualizar datos', onclick: actualizarVista }, '↻', h('span', { class: 'txt' }, ' Actualizar')),
      h('button', { class: 'btn-barra no-imprimir', onclick: menuCuenta, 'aria-label': 'Mi cuenta' }, S.usuario ? S.usuario.usuario : '')));
  }
  function ruta() { return location.hash.replace(/^#\/?/, '').split('/'); }
  /** Botón ↻: vuelve a pedir al servidor lo que muestra la pantalla actual. */
  function actualizarVista() {
    const r = ruta()[0];
    if (r === 'visor') { if (S.visor.paciente) abrirPaciente(S.visor.paciente.paciente.p, { k: S.visor.actual, recargar: true }); else buscarVisor(); return; }
    if (r === 'agenda') { cargarMes(S.agenda.mes, true); return; }
    if (r === 'censo') { S.censo.datos = null; pintar(); return; }
    if (r === 'estadisticas') { S.stats.datos = null; pintar(); return; }
    if (r === 'cupos') { S.cupos = null; pintar(); return; }
    if (r === 'admin') { S.usuarios = S.alta = S.bitacora = null; pintar(); return; }
    refrescarInicio();
  }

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
    if (!S.config) { $app.appendChild(h('p', { class: 'cargando-inicial' }, 'Cargando…')); iniciar(); return; }
    const r = ruta();
    const main = h('main', { class: 'contenido' });
    let titulo = 'EKG · Consulta Externa', sub = S.hoy ? fechaLarga(S.hoy) : '', volver = true;
    if (S.errorCarga) main.appendChild(h('div', { class: 'aviso error', role: 'alert' }, S.errorCarga));
    if (r[0] === 'visor') { titulo = 'Visor de EKG'; sub = 'Historial de electrocardiogramas'; vistaVisor(main); }
    else if (r[0] === 'agenda') { titulo = 'Agenda de EKG'; sub = 'Citas y cupos por día'; vistaAgenda(main); }
    else if (r[0] === 'censo') { titulo = 'Censo'; sub = 'Diario, semanal y mensual'; vistaCenso(main); }
    else if (r[0] === 'estadisticas') { titulo = 'Estadísticas'; sub = 'Producción y perfil epidemiológico'; vistaEstadisticas(main); }
    else if (r[0] === 'cupos') { titulo = 'Control de cupos'; sub = 'Cupos por día y días sin servicio'; vistaCupos(main); }
    else if (r[0] === 'admin' && esAdmin()) { titulo = 'Administración'; sub = 'Usuarios, servicios y PDF de alta calidad'; vistaAdmin(main); }
    else { volver = false; vistaInicio(main); }
    document.body.classList.toggle('en-visor', r[0] === 'visor');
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
    const r = S.resumen || {};
    const tarjeta = function (href, clase, nombre, cifra, cifraNota, nota) {
      return h('a', { class: 'modulo ' + clase, href: href }, h('div', { class: 'nombre' }, nombre),
        cifra !== null ? h('div', { class: 'cifra' }, cifra, h('small', null, cifraNota)) : null,
        nota ? h('div', { class: 'nota' }, nota) : null);
    };
    const q = h('input', { type: 'search', id: 'in-buscar-inicio', placeholder: 'Nombre o número de expediente', autocomplete: 'off', 'aria-label': 'Buscar paciente' });
    const porAtender = Math.max(0, (r.citas_hoy || 0) - (r.atendidas_hoy || 0));
    agregar(main, [
      h('div', { class: 'saludo' }, h('h2', null, 'Hola, ' + S.usuario.nombre),
        h('span', null, plural(r.ekg_hoy || 0, 'EKG tomado', 'EKG tomados') + ' hoy · actualizado a las ' + hora12(S.hora))),
      h('form', { class: 'buscador-inicio', role: 'search', onsubmit: function (ev) {
        ev.preventDefault();
        S.visor.q = q.value.trim(); S.visor.fecha = ''; S.visor.paciente = null; S.visor.resultados = null;
        location.hash = '#/visor';
      } }, h('span', { class: 'lupa', 'aria-hidden': 'true' }, '⌕'), q, h('button', { class: 'btn primario', type: 'submit' }, 'Buscar EKG')),
      h('div', { class: 'modulos' },
        tarjeta('#/visor', 'principal', 'Visor de EKG', r.ekg_hoy || 0, (r.ekg_hoy === 1 ? 'EKG hoy' : 'EKG hoy'),
          plural(r.pacientes_hoy || 0, 'paciente', 'pacientes') + (r.preliminares_hoy ? ' · ' + plural(r.preliminares_hoy, 'en versión preliminar', 'en versión preliminar') : '')),
        tarjeta('#/agenda', '', 'Agenda', (r.citas_hoy || 0) + ' / ' + (r.cupos_hoy || 0), 'citas hoy',
          r.citas_hoy ? (r.atendidas_hoy || 0) + ' con EKG · ' + porAtender + ' por atender' : (r.cupos_hoy ? 'Sin citas para hoy' : 'Hoy no hay cupos'))),
      h('h3', { class: 'seccion-t' }, 'Gestión'),
      h('div', { class: 'modulos' },
        tarjeta('#/censo', 'util', 'Censo', null, '', 'Diario, semanal o mensual, en Excel'),
        tarjeta('#/estadisticas', 'util', 'Estadísticas', null, '', 'Producción, sexo, edad, pacientes nuevos y asistencia'),
        tarjeta('#/cupos', 'util', 'Control de cupos', null, '', 'Cupos por día de la semana y días sin servicio'),
        esAdmin() ? tarjeta('#/admin', 'util', 'Administración', null, '', 'Usuarios, servicios, PDF de alta calidad y bitácora') : null)
    ]);
  }

  /* ============================== visor ============================== */
  function claveVisor() { return S.visor.paciente ? S.visor.paciente.paciente.p : ''; }

  async function buscarVisor() {
    const v = S.visor;
    if (!v.q && !v.fecha) v.fecha = S.hoy;
    v.buscando = true; v.error = ''; v.paciente = null;
    pintar();
    try {
      v.resultados = await api('visor.buscar', { q: v.q, fecha: v.fecha });
      v.resultados.q = v.q; v.resultados.fecha = v.fecha;
    } catch (e) { v.error = e.message; v.resultados = null; }
    v.buscando = false;
    if (ruta()[0] === 'visor') pintar();
  }

  /** Abre el historial de un paciente: op.fecha abre el EKG de esa fecha; op.k, uno en particular. */
  async function abrirPaciente(p, op) {
    const o = op || {};
    const v = S.visor;
    v.cargandoPaciente = p; v.error = '';
    if (ruta()[0] === 'visor') pintar();
    try {
      const r = await api('visor.paciente', { p: p, fecha: o.fecha || '', k: o.k || '' });
      // Un EKG que pasó de preliminar a alta calidad se vuelve a pedir.
      r.estudios.forEach(function (e) { const c = S.pdfs.get(e.k); if (c && c.calidad !== e.calidad) S.pdfs.delete(e.k); });
      if (r.pdf) guardarPdf(r.pdf);
      v.paciente = r;
      v.actual = r.actual;
      v.errorPdf = r.error_pdf || '';
      if (o.recargar) S.lienzo = null;
      precargarSiguiente();
    } catch (e) { v.error = e.message; }
    v.cargandoPaciente = '';
    if (ruta()[0] === 'visor') { pintar(); window.scrollTo(0, 0); }
  }

  function guardarPdf(pdf) {
    const bin = atob(pdf.b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    S.pdfs.set(pdf.k, { bytes: bytes, nombre: pdf.nombre, calidad: pdf.calidad });
    if (S.lienzo && S.lienzo.k === pdf.k) S.lienzo = null;
    // Memoria acotada: solo los últimos 40 EKG abiertos
    if (S.pdfs.size > 40) S.pdfs.delete(S.pdfs.keys().next().value);
  }

  async function elegirEstudio(k) {
    const v = S.visor;
    v.actual = k; v.errorPdf = '';
    pintar();
    if (!S.pdfs.has(k)) {
      try { guardarPdf(await api('visor.pdf', { k: k })); } catch (e) { v.errorPdf = e.message; }
      if (v.actual === k && ruta()[0] === 'visor') pintar();
    }
    precargarSiguiente();
  }

  /** Trae en segundo plano el EKG anterior al que se está viendo, para compararlos sin esperar. */
  let precargando = false;
  function precargarSiguiente() {
    const v = S.visor;
    if (precargando || !v.paciente) return;
    const lista = v.paciente.estudios;
    const i = lista.findIndex(function (e) { return e.k === v.actual; });
    const sig = lista[i + 1];
    if (!sig || S.pdfs.has(sig.k)) return;
    precargando = true;
    api('visor.pdf', { k: sig.k }).then(guardarPdf).catch(function () { /* se pedirá al elegirlo */ }).then(function () { precargando = false; });
  }

  function chipCalidad(c) {
    return c === 'alta' ? h('span', { class: 'chip ok', title: 'PDF de alta calidad descargado del equipo' }, 'Alta calidad')
      : h('span', { class: 'chip alerta', title: 'PDF preliminar (enviado por DICOM). La versión de alta calidad se carga por la tarde.' }, 'Preliminar');
  }
  function textoPaciente(x) {
    return [x.exp ? 'Exp. ' + x.exp : 'Sin expediente', x.edad, textoSexo(x.sexo)].filter(function (t) { return t; }).join(' · ');
  }

  function vistaVisor(main) {
    const v = S.visor;
    // Las cargas se programan aparte: esta función se llama dentro de pintar() y no debe volver a llamarlo.
    if (v.pendiente) { const p = v.pendiente; v.pendiente = null; v.paciente = null; v.cargandoPaciente = p.p; setTimeout(function () { abrirPaciente(p.p, { fecha: p.fecha }); }, 0); }
    else if (!v.resultados && !v.buscando && !v.paciente && !v.cargandoPaciente && !v.error) { v.buscando = true; setTimeout(buscarVisor, 0); }
    if (v.cargandoPaciente && (!v.paciente || v.paciente.paciente.p !== v.cargandoPaciente)) { main.appendChild(cargando('Abriendo el historial…')); return; }
    if (v.paciente) {
      if (v.error) main.appendChild(h('div', { class: 'aviso error', role: 'alert' }, v.error));
      main.appendChild(vistaPacienteVisor());
      return;
    }
    const q = h('input', { type: 'search', id: 'vi-q', value: v.q, placeholder: 'Nombre o expediente', autocomplete: 'off', 'aria-label': 'Nombre o expediente' });
    const fecha = h('input', { type: 'date', id: 'vi-fecha', value: v.fecha, max: S.hoy, 'aria-label': 'Fecha del EKG' });
    const buscar = function () { v.q = q.value.trim(); v.fecha = fecha.value; v.resultados = null; buscarVisor(); };
    main.appendChild(h('form', { class: 'panel buscador no-imprimir', role: 'search', onsubmit: function (ev) { ev.preventDefault(); buscar(); } },
      h('div', { class: 'campo crece' }, h('label', { for: 'vi-q' }, 'Paciente'), q),
      h('div', { class: 'campo' }, h('label', { for: 'vi-fecha' }, 'Fecha del EKG'), fecha),
      h('div', { class: 'botones-busqueda' },
        h('button', { class: 'btn primario', type: 'submit' }, 'Buscar'),
        h('button', { class: 'btn', type: 'button', onclick: function () { q.value = ''; fecha.value = S.hoy; buscar(); } }, 'Hoy'),
        v.q || (v.fecha && v.fecha !== S.hoy) ? h('button', { class: 'btn', type: 'button', onclick: function () { q.value = ''; fecha.value = ''; v.q = ''; v.fecha = S.hoy; v.resultados = null; buscarVisor(); } }, 'Limpiar') : null)));
    if (v.error) main.appendChild(h('div', { class: 'aviso error', role: 'alert' }, v.error));
    if (v.buscando) { main.appendChild(cargando('Buscando…')); return; }
    if (v.resultados) main.appendChild(resultadosVisor(v.resultados));
  }

  function resultadosVisor(r) {
    const v = S.visor;
    const titulo = r.q && r.fecha ? 'Resultados para "' + r.q + '" el ' + fechaSinAnio(r.fecha)
      : r.q ? 'Resultados para "' + r.q + '"' : (r.fecha === S.hoy ? 'EKG de hoy' : 'EKG del ' + fechaLarga(r.fecha));
    const cab = h('div', { class: 'cab' }, h('h2', null, titulo), h('span', { class: 'estado-form' },
      plural(r.total, 'paciente', 'pacientes') + (r.total > r.pacientes.length ? ' (se muestran los primeros ' + r.pacientes.length + '; precise la búsqueda)' : '')));
    if (!r.pacientes.length) {
      const otra = !r.q && r.ultima_fecha && r.ultima_fecha !== r.fecha;
      return h('div', null, cab, h('div', { class: 'panel vacio' },
        h('p', { style: 'margin:0 0 10px' }, r.q ? 'No se encontró ningún paciente con esos datos' + (r.fecha ? ' en esa fecha' : '') + '.' : 'No hay EKG registrados ese día.'),
        r.q && r.fecha ? h('button', { class: 'btn', onclick: function () { v.fecha = ''; v.resultados = null; buscarVisor(); } }, 'Buscar en todas las fechas') : null,
        otra ? h('button', { class: 'btn', onclick: function () { v.fecha = r.ultima_fecha; v.resultados = null; buscarVisor(); } }, 'Ver el último día con EKG (' + fechaMedia(r.ultima_fecha) + ')') : null));
    }
    const conFecha = !!r.fecha;
    const filas = r.pacientes.map(function (x) {
      const abrir = function () { abrirPaciente(x.p, { fecha: r.fecha }); };
      return h('tr', { tabindex: '0', onclick: abrir, onkeydown: function (ev) { if (ev.key === 'Enter') abrir(); } },
        h('td', { class: 'c-pac' }, h('b', null, x.nombre || (x.exp ? 'Nombre no registrado' : 'Sin identificar')), h('span', { class: 'tenue' }, x.exp ? 'Exp. ' + x.exp : 'Sin expediente')),
        h('td', { 'data-e': 'Edad' }, [x.edad, textoSexo(x.sexo)].filter(Boolean).join(' · ') || '—'),
        conFecha ? h('td', { class: 'nowrap', 'data-e': 'Hora' }, hora12(x.hora_fecha)) : null,
        h('td', { class: 'nowrap', 'data-e': 'EKG' }, plural(x.n, 'EKG', 'EKG')),
        h('td', { class: 'nowrap', 'data-e': 'Último' }, fechaCorta(x.ultimo) + ' ' + hora12(x.ultimo.slice(11))),
        h('td', { class: 'c-ir no-imprimir' }, h('span', { class: 'btn chico' }, 'Ver ›')));
    });
    return h('div', null, cab, h('div', { class: 'tabla-caja' }, h('div', { class: 'tabla-scroll' }, h('table', { class: 'censo' },
      h('thead', null, h('tr', null, h('th', null, 'Paciente'), h('th', null, 'Edad y sexo'), conFecha ? h('th', null, 'Hora') : null, h('th', null, 'EKG'), h('th', null, 'Último EKG'), h('th', { class: 'no-imprimir' }, ''))),
      h('tbody', null, filas)))));
  }

  function vistaPacienteVisor() {
    const v = S.visor;
    const pa = v.paciente.paciente;
    const lista = v.paciente.estudios;
    const actual = lista.filter(function (e) { return e.k === v.actual; })[0] || lista[0];
    const volver = function () { v.paciente = null; v.error = ''; S.lienzo = null; if (!v.resultados) buscarVisor(); else pintar(); };
    const anios = {};
    lista.forEach(function (e) { (anios[e.fecha.slice(0, 4)] = anios[e.fecha.slice(0, 4)] || []).push(e); });
    const aside = h('aside', { class: 'lista-ekg no-imprimir', 'aria-label': 'EKG tomados' },
      h('h3', null, 'EKG tomados ', h('span', { class: 'n' }, lista.length)),
      Object.keys(anios).sort().reverse().map(function (a) {
        return h('div', { class: 'grupo-anio' }, Object.keys(anios).length > 1 ? h('div', { class: 'anio' }, a) : null,
          anios[a].map(function (e) {
            const sel = e.k === actual.k;
            return h('button', { type: 'button', class: 'item-ekg' + (sel ? ' elegido' : ''), 'aria-pressed': String(sel), onclick: function () { if (!sel) elegirEstudio(e.k); } },
              h('span', { class: 'f' }, fechaMedia(e.fecha)), h('span', { class: 'hr' }, hora12(e.hora)),
              h('span', { class: 'cal ' + (e.calidad === 'alta' ? 'alta' : 'pre'), title: e.calidad === 'alta' ? 'Alta calidad' : 'Preliminar' }, e.calidad === 'alta' ? 'Alta' : 'Prelim.'));
          }));
      }));
    const pdf = S.pdfs.get(actual.k);
    const ver = function (modo, factor) { v.modo = modo; v.factor = factor || 1; pintar(); };
    const escalar = function (x) {
      const actualF = v.modo === 'zoom' ? v.factor : v.modo === 'ancho' ? (S.factorAncho || 1) : 1;
      const f = Math.max(0.5, Math.min(6, actualF * x));
      if (Math.abs(f - 1) < 0.06) ver('pagina'); else ver('zoom', f);
    };
    const herramientas = h('div', { class: 'herramientas' },
      h('div', { class: 'quien' }, h('b', null, mayuscula(fechaLarga(actual.fecha)) + ' · ' + hora12(actual.hora)), chipCalidad(actual.calidad),
        actual.calidad !== 'alta' ? h('span', { class: 'tenue nota-prelim' }, 'La versión de alta calidad se carga por la tarde.') : null),
      h('div', { class: 'controles-ekg no-imprimir' },
        h('div', { class: 'segmentado chico', role: 'group', 'aria-label': 'Tamaño' },
          h('button', { type: 'button', 'aria-pressed': String(v.modo === 'pagina'), title: 'Todo el EKG en la pantalla', onclick: function () { ver('pagina'); } }, 'Página'),
          h('button', { type: 'button', 'aria-pressed': String(v.modo === 'ancho'), title: 'Al ancho de la pantalla', onclick: function () { ver('ancho'); } }, 'Ancho')),
        h('div', { class: 'zoom', role: 'group', 'aria-label': 'Zoom' },
          h('button', { class: 'btn chico', 'aria-label': 'Alejar', title: 'Alejar', onclick: function () { escalar(1 / 1.25); } }, '−'),
          h('button', { class: 'btn chico', 'aria-label': 'Acercar', title: 'Acercar', onclick: function () { escalar(1.25); } }, '+')),
        h('div', { class: 'acciones-pdf' },
          h('button', { class: 'btn chico', disabled: !pdf, title: 'Descargar el PDF', onclick: function () { descargarPdf(actual, pa); } }, 'Descargar'),
          h('button', { class: 'btn chico', disabled: !pdf, title: 'Abrir el PDF en otra pestaña para imprimirlo', onclick: function () { abrirPdf(actual); } }, 'Imprimir'),
          esAdmin() ? h('button', { class: 'btn chico', title: 'Corregir expediente, nombre, sexo o edad de este EKG', onclick: function () { corregirDatos(actual, pa); } }, 'Corregir') : null)));
    let lienzo;
    if (v.errorPdf) lienzo = h('div', { class: 'lienzo-ekg vacio-pdf' }, h('div', { class: 'aviso error' }, v.errorPdf));
    else if (!pdf) lienzo = h('div', { class: 'lienzo-ekg vacio-pdf' }, h('div', { class: 'giro' }), h('p', null, 'Cargando el EKG…'));
    else lienzo = lienzoPdf(actual.k, pdf);
    return h('div', { class: 'visor-paciente' },
      h('div', { class: 'cab-paciente' },
        h('button', { class: 'btn chico no-imprimir', onclick: volver, 'aria-label': 'Volver a la búsqueda' }, '‹ ' + (v.resultados ? 'Resultados' : 'Buscar')),
        h('div', { class: 'datos-paciente' }, h('h2', null, pa.nombre || (pa.exp ? 'Nombre no registrado' : 'EKG sin identificar')),
          h('span', null, textoPaciente(pa) + (pa.fnac ? ' · Nac. ' + fechaCorta(pa.fnac) : '')))),
      h('div', { class: 'visor-cuerpo' }, aside, h('div', { class: 'area-ekg' }, herramientas, lienzo,
        h('p', { class: 'pista-girar no-imprimir' }, 'Gire el teléfono para ver el EKG más grande, o use + para ampliarlo.'))));
  }

  /* ---------- PDF con pdf.js (copia local en vendor/pdfjs) ---------- */
  let promesaPdfjs = null;
  function cargarPdfjs() {
    if (!promesaPdfjs) {
      const base = new URL('vendor/pdfjs/', location.href).href;
      promesaPdfjs = import(base + 'pdf.min.mjs').then(function (m) {
        m.GlobalWorkerOptions.workerSrc = base + 'pdf.worker.min.mjs';
        return m;
      }).catch(function (e) { promesaPdfjs = null; throw e; });
    }
    return promesaPdfjs;
  }

  /**
   * Contenedor con las páginas del PDF dibujadas. Se conserva entre repintados (mismo EKG, tamaño y ventana)
   * para no volver a dibujarlo cada vez que cambia otra cosa de la pantalla.
   */
  function lienzoPdf(k, pdf) {
    const v = S.visor;
    const llave = [k, v.modo, v.modo === 'zoom' ? v.factor.toFixed(3) : '', Math.round(window.innerWidth / 40), Math.round(window.innerHeight / 40)].join('|');
    if (S.lienzo && S.lienzo.llave === llave) return S.lienzo.el;
    const el = h('div', { class: 'lienzo-ekg' }, h('div', { class: 'giro' }));
    arrastrable(el);
    S.lienzo = { k: k, llave: llave, el: el };
    requestAnimationFrame(function () { dibujarPdf(el, pdf, v.modo, v.factor); });
    return el;
  }

  /** Con el mouse, arrastrar el EKG ampliado lo desplaza (en el teléfono se desliza con el dedo). */
  function arrastrable(el) {
    let x0 = 0, y0 = 0, activo = false;
    el.addEventListener('pointerdown', function (ev) {
      if (ev.pointerType !== 'mouse' || ev.button !== 0 || !el.classList.contains('desborda')) return;
      activo = true; x0 = ev.clientX; y0 = ev.clientY; el.classList.add('arrastrando'); ev.preventDefault();
    });
    window.addEventListener('pointermove', function (ev) {
      if (!activo) return;
      el.scrollLeft -= ev.clientX - x0; window.scrollBy(0, -(ev.clientY - y0));
      x0 = ev.clientX; y0 = ev.clientY;
    });
    window.addEventListener('pointerup', function () { if (activo) { activo = false; el.classList.remove('arrastrando'); } });
  }

  async function dibujarPdf(el, pdf, modo, factor) {
    let lib, doc;
    try {
      lib = await cargarPdfjs();
      // Copia de los bytes: pdf.js se queda con el arreglo que recibe.
      doc = await lib.getDocument({ data: pdf.bytes.slice(), isEvalSupported: false }).promise;
    } catch (e) {
      el.textContent = '';
      const url = URL.createObjectURL(new Blob([pdf.bytes], { type: 'application/pdf' }));
      el.appendChild(h('div', { class: 'aviso alerta' }, 'Este navegador no pudo mostrar el EKG aquí. Ábralo con el botón "Imprimir" o descárguelo.'));
      el.appendChild(h('iframe', { src: url, title: 'EKG', class: 'pdf-respaldo' }));
      return;
    }
    const rect = el.getBoundingClientRect();
    const anchoDisp = Math.max(260, (el.clientWidth || 800) - 16);
    // Alto disponible: desde el EKG hasta el borde inferior de la ventana (con la página arriba del todo).
    const altoDisp = Math.max(300, window.innerHeight - (rect.top + window.scrollY) - 18);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    el.textContent = '';
    for (let n = 1; n <= doc.numPages; n++) {
      const pagina = await doc.getPage(n);
      const base = pagina.getViewport({ scale: 1 });
      const ajusteAncho = anchoDisp / base.width;
      const ajustePagina = Math.min(ajusteAncho, altoDisp / base.height);
      const escala = modo === 'ancho' ? ajusteAncho : modo === 'zoom' ? ajustePagina * factor : ajustePagina;
      if (n === 1) S.factorAncho = ajusteAncho / ajustePagina;
      // Tope de 16 megapíxeles por página (límite de los iPhone) para no agotar la memoria de teléfonos y equipos modestos.
      let resolucion = escala * dpr;
      const px = base.width * base.height * resolucion * resolucion;
      if (px > 1.6e7) resolucion = resolucion * Math.sqrt(1.6e7 / px);
      const vp = pagina.getViewport({ scale: resolucion });
      const canvas = h('canvas', { class: 'pagina-ekg', width: Math.floor(vp.width), height: Math.floor(vp.height), 'aria-label': 'Página ' + n + ' del EKG' });
      canvas.style.width = Math.floor(base.width * escala) + 'px';
      canvas.style.height = Math.floor(base.height * escala) + 'px';
      el.appendChild(canvas);
      await pagina.render({ canvasContext: canvas.getContext('2d'), viewport: vp }).promise;
    }
    if (doc.numPages > 1) el.appendChild(h('p', { class: 'tenue', style: 'text-align:center;margin:6px 0 0' }, doc.numPages + ' páginas'));
    el.classList.toggle('desborda', el.scrollWidth > el.clientWidth + 2 || el.getBoundingClientRect().bottom > window.innerHeight + 40);
    doc.destroy();
  }

  function nombreArchivo(e, pa) {
    return 'EKG_' + (pa.exp || 'SIN-ID').replace(/[^\w-]+/g, '') + '_' + e.fecha + '_' + e.hora.replace(':', 'h') + (e.calidad === 'alta' ? '' : '_preliminar') + '.pdf';
  }
  function descargarPdf(e, pa) {
    const pdf = S.pdfs.get(e.k);
    if (!pdf) return;
    const url = URL.createObjectURL(new Blob([pdf.bytes], { type: 'application/pdf' }));
    const a = h('a', { href: url, download: nombreArchivo(e, pa) });
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 60000);
  }
  function abrirPdf(e) {
    const pdf = S.pdfs.get(e.k);
    if (!pdf) return;
    const url = URL.createObjectURL(new Blob([pdf.bytes], { type: 'application/pdf' }));
    const w = window.open(url, '_blank');
    if (!w) tostada('El navegador bloqueó la ventana nueva. Use "Descargar".', { error: true });
    setTimeout(function () { URL.revokeObjectURL(url); }, 120000);
  }

  function corregirDatos(e, pa) {
    modalChico('Corregir datos del EKG', function (cerrar) {
      const err = cajaError();
      const exp = h('input', { type: 'text', id: 'co-exp', value: e.exp || pa.exp || '', maxlength: 30, 'data-foco': true });
      const nombre = h('input', { type: 'text', id: 'co-nom', value: e.nombre || pa.nombre || '', maxlength: 120 });
      const sexo = selector([['', 'Sin dato'], ['F', 'Femenino'], ['M', 'Masculino']], e.sexo || pa.sexo || '', { id: 'co-sexo' });
      const edad = h('input', { type: 'text', id: 'co-edad', value: e.edad || '', maxlength: 20, placeholder: 'Ej. 45 años, 8 meses' });
      const btn = h('button', { class: 'btn primario ancho', type: 'submit' }, 'Guardar corrección');
      return h('form', { onsubmit: async function (ev) {
        ev.preventDefault();
        err.textContent = '';
        try {
          const r = await conBoton(btn, function () { return api('visor.corregir', { k: e.k, exp: exp.value, nombre: nombre.value, sexo: sexo.value, edad: edad.value }); });
          cerrar();
          tostada('Datos corregidos. Quedó registrado en la bitácora.');
          S.visor.resultados = null;
          abrirPaciente(r.p, { k: r.k });
        } catch (x) { mostrarError(err, x); }
      } },
        h('p', { class: 'tenue', style: 'margin:0 0 12px' }, 'Solo este EKG: ' + fechaLarga(e.fecha) + ', ' + hora12(e.hora) + '. Si el expediente no se conoce, escriba SIN-ID.'),
        h('div', { class: 'campo' }, h('label', { for: 'co-exp' }, 'Expediente'), exp),
        h('div', { class: 'campo' }, h('label', { for: 'co-nom' }, 'Nombre'), nombre),
        h('div', { class: 'fila-form' }, h('div', { class: 'campo' }, h('label', { for: 'co-sexo' }, 'Sexo'), sexo), h('div', { class: 'campo' }, h('label', { for: 'co-edad' }, 'Edad'), edad)),
        err, h('div', { style: 'margin-top:14px' }, btn));
    });
  }

  /* ============================== agenda ============================== */
  function cuposDia(fecha) {
    const c = S.config;
    const cierre = c.sin_servicio.filter(function (s) { return fecha >= s.desde && fecha <= s.hasta; })[0];
    if (cierre) return { cupos: 0, cerrado: true, motivo: cierre.motivo };
    return { cupos: Number(c.semana[diaSemana(fecha)] || 0), cerrado: false, motivo: '' };
  }
  function citasDe(fecha) { return (S.agenda.datos ? S.agenda.datos.citas : []).filter(function (c) { return c.fecha === fecha; }); }
  function activas(lista) { return lista.filter(function (c) { return c.estado !== 'CANCELADA'; }); }
  function resumenDia(fecha) {
    const k = cuposDia(fecha);
    const u = activas(citasDe(fecha)).length;
    return { usados: u, cupos: k.cupos, cerrado: k.cerrado, motivo: k.motivo, clase: k.cupos === 0 && u === 0 ? 'sin' : u < k.cupos ? 'libre' : 'lleno' };
  }

  async function cargarMes(mes, forzar) {
    const a = S.agenda;
    if (a.cargando) return;
    if (!forzar && a.datos && a.datos.mes === mes) return;
    a.cargando = true;
    if (ruta()[0] === 'agenda') pintar();
    try {
      const r = await api('agenda.mes', { mes: mes });
      a.datos = r; S.config = r.config; S.hoy = r.fecha;
    } catch (e) { tostada(e.message, { error: true }); }
    a.cargando = false;
    if (ruta()[0] === 'agenda' && !(forzar === 'silencioso' && (modalesAbiertos() || escribiendo()))) pintar();
  }
  /** Aplica la respuesta del servidor después de un cambio (trae el mes completo). */
  function aplicarMes(r) {
    if (r.mes === S.agenda.mes) S.agenda.datos = { mes: r.mes, fecha: r.fecha, config: r.config, citas: r.citas };
    S.config = r.config;
  }

  function vistaAgenda(main) {
    const a = S.agenda;
    if (!a.mes) { a.mes = S.hoy.slice(0, 7); a.dia = S.hoy; }
    if (!a.datos || a.datos.mes !== a.mes) {
      main.appendChild(calendario(true));
      main.appendChild(cargando('Cargando la agenda de ' + nombreMes(a.mes).toLowerCase() + '…'));
      if (!a.cargando) setTimeout(function () { cargarMes(a.mes); }, 0);
      return;
    }
    if (a.dia && a.dia.slice(0, 7) !== a.mes) a.dia = '';
    agregar(main, [calendario(false), a.dia ? seccionesDia() : h('p', { class: 'tenue', style: 'margin:4px 2px' }, 'Toque un día del calendario para agendar o ver sus citas.')]);
  }

  function calendario(sinDatos) {
    const a = S.agenda;
    const p = a.mes.split('-').map(Number);
    const primero = a.mes + '-01';
    const diasMes = new Date(Date.UTC(p[0], p[1], 0)).getUTCDate();
    const desfase = diaSemana(primero) - 1;
    const rejilla = h('div', { class: 'cal-rejilla', role: 'grid', 'aria-label': 'Calendario de citas' },
      LETRAS_DIA.map(function (l, i) { return h('div', { class: 'cal-dsem', title: NOMBRES_DIA[i] }, l); }));
    for (let i = 0; i < desfase; i++) rejilla.appendChild(h('div', { class: 'cal-dia vacio-mes' }));
    for (let d = 1; d <= diasMes; d++) {
      const fecha = a.mes + '-' + String(d).padStart(2, '0');
      const r = sinDatos ? { usados: 0, cupos: cuposDia(fecha).cupos, clase: 'cargando' } : resumenDia(fecha);
      const pasado = fecha < S.hoy;
      const libres = Math.max(0, r.cupos - r.usados);
      const clases = ['cal-dia', r.clase, pasado ? 'pasado' : '', fecha === S.hoy ? 'hoy' : '', a.dia === fecha ? 'elegido' : ''].join(' ');
      const etiqueta = fechaSinAnio(fecha) + ': ' + (r.cupos || r.usados ? r.usados + ' de ' + r.cupos + ' cupos ocupados' : 'sin servicio') + (r.motivo ? ' (' + r.motivo + ')' : '');
      rejilla.appendChild(h('button', { type: 'button', class: clases, 'aria-label': etiqueta, title: etiqueta, 'aria-pressed': String(a.dia === fecha), disabled: sinDatos,
        onclick: function () {
          a.dia = fecha; a.hecho = null; if (a.tab === 'agendar' && (pasado || !puedeAgendar())) a.tab = 'citas'; pintar();
          // Si la sección del día quedó fuera de la vista, se baja hasta ella.
          const sec = document.querySelector('.dia-agenda');
          if (sec && sec.getBoundingClientRect().top > window.innerHeight - 140) sec.scrollIntoView({ behavior: 'smooth', block: 'start' });
        } },
      h('span', { class: 'n' }, d),
      !sinDatos && (r.cupos || r.usados) ? h('span', { class: 'det' }, libres ? plural(libres, 'libre', 'libres') : (r.usados > r.cupos ? 'sobrecupo' : 'lleno')) : null,
      !sinDatos && r.motivo ? h('span', { class: 'det motivo' }, r.motivo) : null,
      h('span', { class: 'c' }, sinDatos ? '' : (r.cupos || r.usados ? r.usados + '/' + r.cupos : ''))));
    }
    const cambiarMes = function (delta) { a.mes = sumarMeses(a.mes, delta); a.dia = a.mes === S.hoy.slice(0, 7) ? S.hoy : ''; a.hecho = null; pintar(); };
    return h('section', { class: 'panel' },
      h('div', { class: 'cal-cab' },
        h('div', { class: 'cal-nav' },
          h('button', { class: 'btn', 'aria-label': 'Mes anterior', onclick: function () { cambiarMes(-1); } }, '‹'),
          h('h3', null, MESES[p[1] - 1] + ' ' + p[0]),
          h('button', { class: 'btn', 'aria-label': 'Mes siguiente', onclick: function () { cambiarMes(1); } }, '›')),
        a.mes !== S.hoy.slice(0, 7) ? h('button', { class: 'btn chico', onclick: function () { a.mes = S.hoy.slice(0, 7); a.dia = S.hoy; pintar(); } }, 'Ir a hoy') : null,
        h('div', { class: 'cal-ir' }, h('label', { for: 'ag-ir', class: 'tenue' }, 'Ir a la fecha'),
          h('input', { type: 'date', id: 'ag-ir', value: a.dia || '', onchange: function (ev) { const f = ev.target.value; if (!f) return; a.mes = f.slice(0, 7); a.dia = f; a.hecho = null; pintar(); } }))),
      rejilla,
      h('div', { class: 'cal-leyenda' }, h('span', null, h('i', { class: 'libre' }), 'Hay cupos'), h('span', null, h('i', { class: 'lleno' }), 'Cupos completos'),
        h('span', null, h('i', { class: 'sin' }), 'Sin servicio'), h('span', null, 'Cifra: citas / cupos del día.')));
  }

  function seccionesDia() {
    const a = S.agenda;
    const fecha = a.dia;
    const citas = citasDe(fecha);
    const act = activas(citas);
    const conEkg = act.filter(function (c) { return c.ekg || c.estado === 'ATENDIDA'; }).length;
    const r = resumenDia(fecha);
    const tabs = [['agendar', 'Agendar cita', null], ['citas', 'Citas del día', act.length]];
    return h('section', { class: 'panel dia-agenda' },
      h('div', { class: 'cab', style: 'margin-bottom:4px' }, h('h2', null, mayuscula(fechaLarga(fecha)), h('small', { class: 'sub-cab' },
        r.cupos || r.usados ? r.usados + ' de ' + r.cupos + ' cupos ocupados' + (act.length ? ' · ' + conEkg + ' con EKG' : '') : (r.cerrado ? 'Sin servicio' + (r.motivo ? ': ' + r.motivo : '') : 'Sin cupos este día')))),
      h('div', { class: 'pestanas no-imprimir', role: 'tablist' }, tabs.map(function (t) {
        return h('button', { class: 'pestana', role: 'tab', 'aria-selected': String(a.tab === t[0]), onclick: function () { a.tab = t[0]; a.hecho = null; pintar(); } },
          t[1], t[2] !== null ? h('span', { class: 'n' }, t[2]) : null);
      })),
      a.tab === 'agendar' ? panelAgendar(fecha, r) : panelCitas(fecha, citas));
  }

  /* ---------- agendar ---------- */
  function formVacio() { return { exp: '', nombre: '', sexo: '', edad: '', telefono: '', servicio: '', servicioOtro: '', medico: '', obs: '', info: null }; }

  function panelAgendar(fecha, r) {
    const a = S.agenda;
    if (!puedeAgendar()) return h('div', { class: 'aviso info' }, 'Su usuario es de solo consulta: puede ver la agenda, pero no agendar citas.');
    if (fecha < S.hoy) return h('div', { class: 'aviso info' }, 'Esta fecha ya pasó. Elija hoy o un día posterior para agendar.');
    if (r.cupos === 0) return h('div', { class: 'aviso alerta' }, r.cerrado ? 'Este día no hay servicio' + (r.motivo ? ' (' + r.motivo + ')' : '') + '. Elija otra fecha.' : 'Este día no se agendan EKG (0 cupos). Elija otra fecha.');
    if (!a.form) a.form = formVacio();
    const f = a.form;
    const err = cajaError();
    const lleno = r.usados >= r.cupos;
    const exp = h('input', { type: 'text', id: 'ag-exp', value: f.exp, maxlength: 30, autocomplete: 'off', placeholder: 'Ej. 16718-26', required: true,
      oninput: function (ev) { f.exp = ev.target.value; }, onchange: function () { buscarDatos(); } });
    const nombre = h('input', { type: 'text', id: 'ag-nombre', value: f.nombre, maxlength: 120, autocomplete: 'off', required: true, oninput: function (ev) { f.nombre = ev.target.value; } });
    const sexo = selector([['', '—'], ['F', 'Femenino'], ['M', 'Masculino']], f.sexo, { id: 'ag-sexo', onchange: function (ev) { f.sexo = ev.target.value; } });
    const edad = h('input', { type: 'text', id: 'ag-edad', value: f.edad, maxlength: 20, placeholder: 'Años', oninput: function (ev) { f.edad = ev.target.value; } });
    const tel = h('input', { type: 'tel', id: 'ag-tel', value: f.telefono, maxlength: 16, placeholder: '0000-0000', oninput: function (ev) { f.telefono = ev.target.value; } });
    const servicios = S.config.servicios || [];
    const servicio = selector([['', 'Seleccione…']].concat(servicios.map(function (s) { return [s, s]; })).concat([['__otro', 'Otro…']]),
      f.servicio && servicios.indexOf(f.servicio) < 0 && f.servicio !== '__otro' ? '__otro' : f.servicio, { id: 'ag-serv', onchange: function (ev) { f.servicio = ev.target.value; pintar(); } });
    const otro = f.servicio === '__otro' ? h('input', { type: 'text', id: 'ag-serv-otro', value: f.servicioOtro, maxlength: 80, placeholder: 'Escriba el servicio', oninput: function (ev) { f.servicioOtro = ev.target.value; } }) : null;
    const medico = h('input', { type: 'text', id: 'ag-med', value: f.medico, maxlength: 80, placeholder: 'Opcional', oninput: function (ev) { f.medico = ev.target.value; } });
    const obs = h('textarea', { id: 'ag-obs', rows: '2', maxlength: '300', placeholder: 'Opcional', oninput: function (ev) { f.obs = ev.target.value; } });
    obs.value = f.obs;
    const btn = h('button', { class: 'btn primario', type: 'submit' }, lleno ? 'Agendar en sobrecupo' : 'Agendar cita');

    let consultaExp = '';
    async function buscarDatos() {
      const e = f.exp.trim();
      if (expNormal(e).length < 2 || e === consultaExp) return;
      consultaExp = e;
      try {
        const d = await api('paciente.datos', { exp: e });
        if (f.exp.trim() !== e || S.agenda.form !== f) return;
        f.info = d.encontrado ? d : { encontrado: false };
        if (d.encontrado) {
          if (!f.nombre) f.nombre = d.nombre || '';
          if (!f.sexo) f.sexo = d.sexo || '';
          if (!f.edad) f.edad = d.edad || '';
          if (!f.telefono) f.telefono = d.telefono || '';
        }
        if (ruta()[0] === 'agenda' && S.agenda.tab === 'agendar') pintar();
      } catch (x) { /* sin datos previos */ }
    }

    const enviar = async function (ev, sobrecupo) {
      if (ev) ev.preventDefault();
      err.textContent = '';
      const datos = { fecha: fecha, exp: f.exp, nombre: f.nombre, sexo: f.sexo, edad: f.edad, telefono: f.telefono,
        servicio: f.servicio === '__otro' ? f.servicioOtro : f.servicio, medico: f.medico, obs: f.obs, sobrecupo: !!sobrecupo || lleno };
      try {
        const res = await conBoton(btn, function () { return api('cita.agendar', datos); });
        aplicarMes(res);
        const c = res.citas.filter(function (x) { return x.id === res.id; })[0];
        a.hecho = c || { n: res.n, nombre: datos.nombre, fecha: fecha };
        a.form = formVacio();
        pintar();
        tostada('Cita agendada: N.° ' + res.n + (res.sobrecupo ? ' (sobrecupo)' : '') + '.');
      } catch (x) {
        if (x.code === 'SIN_CUPO') {
          const si = await preguntar('Día lleno', ['Los ' + x.datos.cupos + ' cupos de este día ya están ocupados.', '¿Desea agendar en sobrecupo o elegir otra fecha?'], 'Agendar en sobrecupo', 'Elegir otra fecha', 'alerta');
          if (si) enviar(null, true);
          return;
        }
        if (x.code === 'REPETIDA') { mostrarError(err, x); return; }
        mostrarError(err, x);
      }
    };

    const info = f.info && f.info.encontrado ? h('div', { class: 'aviso info compacto' }, 'Paciente conocido: ' + plural(f.info.ekg, 'EKG en el repositorio', 'EKG en el repositorio') +
      (f.info.ultimo_ekg ? ' · último el ' + fechaCorta(f.info.ultimo_ekg) : '') +
      (f.info.proximas && f.info.proximas.length ? ' · ya tiene cita el ' + f.info.proximas.map(fechaCorta).join(', ') : '')) : null;
    return h('div', null,
      a.hecho ? confirmacionCita(a.hecho) : null,
      h('div', { class: 'ocupacion ' + (lleno ? 'lleno' : 'libre') }, lleno ? 'Los ' + r.cupos + ' cupos ya están ocupados: la cita quedará en sobrecupo.'
        : 'Quedan ' + plural(r.cupos - r.usados, 'cupo', 'cupos') + ' de ' + r.cupos + '. El número de orden se asigna solo, por orden de llegada.'),
      h('form', { class: 'form-cita', onsubmit: enviar },
        h('div', { class: 'fila-form' },
          h('div', { class: 'campo', style: 'flex:1 1 150px' }, h('label', { for: 'ag-exp' }, 'Expediente *'), exp),
          h('div', { class: 'campo', style: 'flex:3 1 260px' }, h('label', { for: 'ag-nombre' }, 'Nombre del paciente *'), nombre)),
        info,
        h('div', { class: 'fila-form' },
          h('div', { class: 'campo', style: 'flex:1 1 130px' }, h('label', { for: 'ag-sexo' }, 'Sexo'), sexo),
          h('div', { class: 'campo', style: 'flex:1 1 110px' }, h('label', { for: 'ag-edad' }, 'Edad'), edad),
          h('div', { class: 'campo', style: 'flex:1 1 150px' }, h('label', { for: 'ag-tel' }, 'Teléfono'), tel)),
        h('div', { class: 'fila-form' },
          h('div', { class: 'campo', style: 'flex:2 1 220px' }, h('label', { for: 'ag-serv' }, 'Servicio que solicita'), servicio, otro),
          h('div', { class: 'campo', style: 'flex:2 1 220px' }, h('label', { for: 'ag-med' }, 'Médico que solicita'), medico)),
        h('div', { class: 'campo' }, h('label', { for: 'ag-obs' }, 'Observaciones'), obs),
        err,
        h('div', { class: 'botones' }, btn, h('button', { class: 'btn', type: 'button', onclick: function () { a.form = formVacio(); a.hecho = null; pintar(); } }, 'Limpiar'))));
  }

  function confirmacionCita(c) {
    return h('div', { class: 'confirmacion' },
      h('div', null, h('b', null, 'Cita agendada · N.° ' + c.n + (c.sobrecupo ? ' (sobrecupo)' : '')), h('span', null, c.nombre + (c.exp ? ' · Exp. ' + c.exp : '') + ' · ' + fechaLarga(c.fecha))),
      h('div', { class: 'botones' },
        c.tel ? botonWhatsApp(c, 'btn chico wa') : null,
        h('button', { class: 'btn chico', onclick: function () { S.agenda.tab = 'citas'; S.agenda.hecho = null; pintar(); } }, 'Ver citas del día'),
        h('button', { class: 'btn chico', 'aria-label': 'Cerrar aviso', onclick: function () { S.agenda.hecho = null; pintar(); } }, '✕')));
  }

  function mensajeCita(c) {
    return 'Buen día. Le recordamos la cita para electrocardiograma de ' + c.nombre + (c.exp ? ' (expediente ' + c.exp + ')' : '') + ' el ' +
      fechaLarga(c.fecha) + ', número de orden ' + c.n + '. ' + NOMBRE_SERVICIO + '.';
  }
  function enlaceWhatsApp(c) {
    const t = String(c.tel || '');
    const num = t.charAt(0) === '+' ? t.slice(1).replace(/\D/g, '') : '503' + t.replace(/\D/g, '');
    return 'https://wa.me/' + num + '?text=' + encodeURIComponent(mensajeCita(c));
  }
  function botonWhatsApp(c, clase) {
    return h('a', { class: clase || 'btn chico wa', href: enlaceWhatsApp(c), target: '_blank', rel: 'noopener' }, 'Recordar por WhatsApp');
  }

  /* ---------- citas del día ---------- */
  function chipCita(c, fecha) {
    if (c.estado === 'CANCELADA') return h('span', { class: 'chip gris' }, 'Cancelada');
    if (c.ekg) return h('span', { class: 'chip ok', title: 'EKG registrado ese día con el mismo expediente' }, '✓ EKG ' + hora12(c.ekg));
    if (c.estado === 'ATENDIDA') return h('span', { class: 'chip ok' }, 'Atendida');
    if (c.estado === 'NO ASISTIÓ') return h('span', { class: 'chip urg' }, 'No asistió');
    if (fecha < S.hoy) return h('span', { class: 'chip alerta', title: 'No hay EKG registrado con ese expediente ese día' }, 'Sin EKG');
    return h('span', { class: 'chip azul' }, fecha === S.hoy ? 'Por atender' : 'Agendada');
  }

  function panelCitas(fecha, citas) {
    const lista = citas.slice().sort(function (a, b) { return (a.estado === 'CANCELADA') - (b.estado === 'CANCELADA') || a.n - b.n; });
    const agenda = puedeAgendar();
    if (!lista.length) return h('p', { class: 'vacio' }, 'No hay citas para este día.');
    return h('div', null,
      h('div', { class: 'acciones-dia no-imprimir' }, h('button', { class: 'btn chico', onclick: function () { window.print(); } }, 'Imprimir lista'),
        h('span', { class: 'tenue' }, 'El EKG se marca solo cuando llega al repositorio con el mismo expediente y fecha.')),
      h('p', { class: 'solo-imprimir' }, 'Citas de EKG · ' + fechaLarga(fecha)),
      h('div', { class: 'tabla-caja' }, h('div', { class: 'tabla-scroll' }, h('table', { class: 'censo citas' },
        h('thead', null, h('tr', null, h('th', null, 'N.°'), h('th', null, 'Paciente'), h('th', null, 'Edad'), h('th', null, 'Servicio'), h('th', null, 'Teléfono'), h('th', null, 'Estado'), h('th', { class: 'no-imprimir' }, ''))),
        h('tbody', null, lista.map(function (c) {
          return h('tr', { class: c.estado === 'CANCELADA' ? 'cerrada cancelada' : '' },
            h('td', { class: 'c-n nowrap' }, h('b', null, c.n)),
            h('td', { class: 'c-pac' }, h('b', null, c.nombre), h('span', { class: 'tenue' }, 'Exp. ' + c.exp + (c.sobrecupo ? ' · sobrecupo' : '') + (c.obs ? ' · ' + c.obs : ''))),
            h('td', { 'data-e': 'Edad' }, [c.edad, textoSexo(c.sexo)].filter(Boolean).join(' · ') || '—'),
            h('td', { 'data-e': 'Servicio' }, c.servicio || '—', c.medico ? h('span', { class: 'tenue' }, c.medico) : null),
            h('td', { class: 'nowrap', 'data-e': 'Teléfono' }, c.tel ? h('a', { href: 'tel:' + c.tel.replace(/[^\d+]/g, '') }, telefono(c.tel)) : '—'),
            h('td', { class: 'c-estado' }, chipCita(c, fecha)),
            h('td', { class: 'c-acc no-imprimir' }, h('button', { class: 'btn chico', onclick: function () { menuCita(c); } }, agenda ? 'Opciones' : 'Ver')));
        }))))));
  }

  function menuCita(c) {
    const agenda = puedeAgendar();
    const pasada = c.fecha < S.hoy, futura = c.fecha > S.hoy;
    modalChico('N.° ' + c.n + ' · ' + c.nombre, function (cerrar) {
      const err = cajaError();
      const cambiarEstado = async function (estado, texto, sobrecupo) {
        err.textContent = '';
        try {
          aplicarMes(await api('cita.estado', { id: c.id, estado: estado, mes: S.agenda.mes, sobrecupo: !!sobrecupo }));
          cerrar(); pintar(); tostada(texto);
        } catch (x) {
          if (x.code === 'SIN_CUPO' && await preguntar('Día lleno', 'Los cupos de ese día ya están ocupados. ¿Reactivar la cita en sobrecupo?', 'Sí, en sobrecupo', 'No')) { cambiarEstado(estado, texto, true); return; }
          mostrarError(err, x);
        }
      };
      const verEkg = function () {
        cerrar();
        S.visor.pendiente = { p: 'E:' + expNormal(c.exp), fecha: c.fecha };
        S.visor.paciente = null;
        location.hash = '#/visor';
      };
      const botones = [];
      if (c.ekg) botones.push(h('button', { class: 'btn primario', onclick: verEkg }, 'Ver el EKG'));
      if (agenda && c.estado !== 'CANCELADA') {
        if (c.tel) botones.push(botonWhatsApp(c, 'btn wa'));
        botones.push(h('button', { class: 'btn', onclick: function () { cerrar(); reprogramar(c); } }, 'Reprogramar'));
        botones.push(h('button', { class: 'btn', onclick: function () { cerrar(); editarCita(c); } }, 'Editar datos'));
        if (!futura && !c.ekg && c.estado !== 'ATENDIDA') botones.push(h('button', { class: 'btn', onclick: function () { cambiarEstado('ATENDIDA', 'Marcada como atendida.'); } }, 'Marcar atendida (EKG sin registrar)'));
        if (!futura && c.estado !== 'NO ASISTIÓ' && !c.ekg) botones.push(h('button', { class: 'btn', onclick: function () { cambiarEstado('NO ASISTIÓ', 'Marcada: no asistió.'); } }, 'No asistió'));
        if (c.estado !== 'AGENDADA') botones.push(h('button', { class: 'btn', onclick: function () { cambiarEstado('AGENDADA', 'Marca quitada.'); } }, 'Quitar marca (' + ESTADOS[c.estado].toLowerCase() + ')'));
        if (!pasada) botones.push(h('button', { class: 'btn peligro', onclick: async function () {
          if (await preguntar('Cancelar cita', 'La cita N.° ' + c.n + ' de ' + c.nombre + ' se cancelará y el cupo quedará libre.', 'Cancelar la cita', 'No', 'peligro')) cambiarEstado('CANCELADA', 'Cita cancelada. El cupo quedó libre.');
        } }, 'Cancelar cita'));
      }
      if (agenda && c.estado === 'CANCELADA' && !pasada) botones.push(h('button', { class: 'btn', onclick: function () { cambiarEstado('AGENDADA', 'Cita reactivada.'); } }, 'Reactivar la cita'));
      return [
        h('dl', { class: 'datos' },
          dato('Fecha', fechaLarga(c.fecha)), dato('Expediente', c.exp), dato('Edad', c.edad), dato('Sexo', textoSexo(c.sexo)),
          dato('Teléfono', c.tel ? telefono(c.tel) : ''), dato('Servicio', c.servicio), dato('Médico', c.medico), dato('Estado', ESTADOS[c.estado] + (c.ekg ? ' · EKG ' + hora12(c.ekg) : '')),
          dato('Agendada por', c.por + (c.el ? ' · ' + fechaCorta(c.el) + ' ' + c.el.slice(11) : ''))),
        c.obs ? h('p', { class: 'texto-largo' }, h('b', null, 'Observaciones'), c.obs) : null,
        c.historial ? h('details', { class: 'historial' }, h('summary', null, 'Historial de cambios'), h('ul', null, c.historial.split(' | ').map(function (x) { return h('li', null, x); }))) : null,
        err,
        botones.length ? h('div', { style: 'display:grid;gap:8px;margin-top:14px' }, botones) : null];
    });
  }
  function dato(et, valor) { return h('div', null, h('dt', null, et), h('dd', null, valor || '—')); }

  function editarCita(c) {
    modalChico('Editar cita N.° ' + c.n, function (cerrar) {
      const err = cajaError();
      const campos = {
        exp: h('input', { type: 'text', id: 'ed-exp', value: c.exp, maxlength: 30 }), nombre: h('input', { type: 'text', id: 'ed-nom', value: c.nombre, maxlength: 120 }),
        sexo: selector([['', '—'], ['F', 'Femenino'], ['M', 'Masculino']], c.sexo, { id: 'ed-sexo' }), edad: h('input', { type: 'text', id: 'ed-edad', value: c.edad, maxlength: 20 }),
        telefono: h('input', { type: 'tel', id: 'ed-tel', value: c.tel, maxlength: 16 }), servicio: h('input', { type: 'text', id: 'ed-serv', value: c.servicio, maxlength: 80, list: 'lista-servicios' }),
        medico: h('input', { type: 'text', id: 'ed-med', value: c.medico, maxlength: 80 }), obs: h('textarea', { id: 'ed-obs', rows: '2', maxlength: '300' })
      };
      campos.obs.value = c.obs || '';
      const btn = h('button', { class: 'btn primario ancho', type: 'submit' }, 'Guardar cambios');
      const et = { exp: 'Expediente', nombre: 'Nombre', sexo: 'Sexo', edad: 'Edad', telefono: 'Teléfono', servicio: 'Servicio que solicita', medico: 'Médico que solicita', obs: 'Observaciones' };
      return h('form', { onsubmit: async function (ev) {
        ev.preventDefault();
        err.textContent = '';
        const datos = { id: c.id, mes: S.agenda.mes };
        Object.keys(campos).forEach(function (k) { datos[k] = campos[k].value; });
        try { aplicarMes(await conBoton(btn, function () { return api('cita.editar', datos); })); cerrar(); pintar(); tostada('Cita actualizada.'); } catch (x) { mostrarError(err, x); }
      } },
        h('datalist', { id: 'lista-servicios' }, (S.config.servicios || []).map(function (s) { return h('option', { value: s }); })),
        Object.keys(campos).map(function (k) { return h('div', { class: 'campo' }, h('label', { for: campos[k].id }, et[k]), campos[k]); }),
        err, btn);
    });
  }

  function reprogramar(c) {
    modalChico('Reprogramar N.° ' + c.n + ' · ' + c.nombre, function (cerrar) {
      const err = cajaError();
      const fecha = h('input', { type: 'date', id: 're-fecha', min: S.hoy, 'data-foco': true });
      // Próximos días con cupo (según el mes cargado; para otros meses el servidor revisa el cupo).
      const sugerencias = [];
      for (let i = 0; i < 45 && sugerencias.length < 6; i++) {
        const d = sumarDias(S.hoy, i);
        if (d === c.fecha) continue;
        const k = cuposDia(d);
        if (!k.cupos) continue;
        if (d.slice(0, 7) === S.agenda.mes) { const u = activas(citasDe(d)).length; if (u < k.cupos) sugerencias.push({ fecha: d, libres: k.cupos - u }); }
        else sugerencias.push({ fecha: d, libres: null });
      }
      const btn = h('button', { class: 'btn primario ancho', type: 'submit' }, 'Reprogramar');
      const enviar = async function (ev, sobrecupo) {
        if (ev) ev.preventDefault();
        err.textContent = '';
        if (!fecha.value) { mostrarError(err, new Error('Elija la nueva fecha.')); return; }
        try {
          const r = await conBoton(btn, function () { return api('cita.reprogramar', { id: c.id, fecha: fecha.value, mes: S.agenda.mes, sobrecupo: !!sobrecupo }); });
          aplicarMes(r);
          cerrar();
          tostada('Cita reprogramada al ' + fechaSinAnio(r.cita.fecha) + ', N.° ' + r.cita.n + '.', { accion: { texto: 'Ver ese día', fn: function () { S.agenda.mes = r.cita.fecha.slice(0, 7); S.agenda.dia = r.cita.fecha; S.agenda.tab = 'citas'; pintar(); } } });
          pintar();
        } catch (x) {
          if (x.code === 'SIN_CUPO' && await preguntar('Día lleno', 'Los ' + x.datos.cupos + ' cupos de ese día ya están ocupados. ¿Reprogramar en sobrecupo?', 'Sí, en sobrecupo', 'Elegir otra fecha', 'alerta')) { enviar(null, true); return; }
          mostrarError(err, x);
        }
      };
      return h('form', { onsubmit: enviar },
        h('p', { class: 'tenue', style: 'margin:0 0 10px' }, 'Cita actual: ' + fechaLarga(c.fecha) + '. Recibirá el siguiente número de orden del nuevo día.'),
        sugerencias.length ? h('div', { class: 'fechas-libres' }, sugerencias.map(function (s) {
          return h('button', { type: 'button', class: 'fecha-chip', onclick: function () { fecha.value = s.fecha; } }, fechaMedia(s.fecha).replace(/\/\d{4}$/, ''), h('small', null, s.libres === null ? 'ver cupo' : plural(s.libres, 'libre', 'libres')));
        })) : null,
        h('div', { class: 'campo', style: 'margin-top:12px' }, h('label', { for: 're-fecha' }, 'Nueva fecha'), fecha), err, btn);
    });
  }

  /* ============================== censo ============================== */
  function periodoCenso() {
    const c = S.censo;
    if (!c.fecha) c.fecha = S.hoy;
    if (c.tipo === 'diario') return { desde: c.fecha, hasta: c.fecha, texto: mayuscula(fechaLarga(c.fecha)), archivo: 'diario ' + c.fecha };
    if (c.tipo === 'semanal') {
      const l = lunesDe(c.fecha), d = sumarDias(l, 6);
      const pl = partes(l), pd = partes(d);
      return { desde: l, hasta: d, texto: 'Semana del lunes ' + pl[2] + (pl[1] !== pd[1] ? ' de ' + MESES[pl[1] - 1] : '') + ' al domingo ' + pd[2] + ' de ' + MESES[pd[1] - 1] + ' de ' + pd[0],
        archivo: 'semanal ' + l + ' al ' + d };
    }
    const mes = c.fecha.slice(0, 7);
    return { desde: mes + '-01', hasta: finDeMes(mes), texto: nombreMes(mes), archivo: 'mensual ' + mes };
  }

  function vistaCenso(main) {
    const c = S.censo;
    const per = periodoCenso();
    const mover = function (d) {
      c.fecha = c.tipo === 'diario' ? sumarDias(c.fecha, d) : c.tipo === 'semanal' ? sumarDias(c.fecha, 7 * d) : sumarMeses(c.fecha.slice(0, 7), d) + '-01';
      c.datos = null; pintar();
    };
    const control = c.tipo === 'mensual'
      ? h('input', { type: 'month', id: 'ce-mes', value: c.fecha.slice(0, 7), 'aria-label': 'Mes', onchange: function (ev) { if (ev.target.value) { c.fecha = ev.target.value + '-01'; c.datos = null; pintar(); } } })
      : h('input', { type: 'date', id: 'ce-fecha', value: c.fecha, 'aria-label': c.tipo === 'diario' ? 'Día' : 'Cualquier día de la semana', onchange: function (ev) { if (ev.target.value) { c.fecha = ev.target.value; c.datos = null; pintar(); } } });
    main.appendChild(h('section', { class: 'panel no-imprimir' },
      h('div', { class: 'segmentado', role: 'group', 'aria-label': 'Tipo de censo' }, [['diario', 'Diario'], ['semanal', 'Semanal'], ['mensual', 'Mensual']].map(function (x) {
        return h('button', { type: 'button', 'aria-pressed': String(c.tipo === x[0]), onclick: function () { if (c.tipo !== x[0]) { c.tipo = x[0]; c.datos = null; pintar(); } } }, x[1]);
      })),
      h('div', { class: 'nav-periodo' },
        h('button', { class: 'btn', 'aria-label': 'Periodo anterior', onclick: function () { mover(-1); } }, '‹'),
        control,
        h('button', { class: 'btn', 'aria-label': 'Periodo siguiente', onclick: function () { mover(1); } }, '›'))));
    const cab = h('div', { class: 'cab' }, h('h2', null, 'Censo de EKG · ' + per.texto));
    main.appendChild(cab);
    if (!c.datos || c.datos.desde !== per.desde || c.datos.hasta !== per.hasta) {
      if (!c.cargando) {
        c.cargando = true;
        api('censo', { desde: per.desde, hasta: per.hasta }).then(function (r) { c.datos = r; }).catch(function (e) { c.datos = { desde: per.desde, hasta: per.hasta, error: e.message, filas: [] }; })
          .then(function () { c.cargando = false; if (ruta()[0] === 'censo') pintar(); });
      }
      main.appendChild(cargando('Preparando el censo…'));
      return;
    }
    if (c.datos.error) { main.appendChild(h('div', { class: 'aviso error' }, c.datos.error)); return; }
    const filas = c.datos.filas;
    cab.appendChild(h('span', { class: 'estado-form' }, plural(filas.length, 'paciente', 'pacientes') + ' · ' + plural(c.datos.ekg, 'EKG', 'EKG')));
    cab.appendChild(h('div', { class: 'acciones-area no-imprimir' },
      h('button', { class: 'btn primario', disabled: !filas.length, onclick: function () { descargarCenso(per, filas); } }, 'Descargar Excel'),
      h('button', { class: 'btn', disabled: !filas.length, onclick: function () { window.print(); } }, 'Imprimir')));
    if (!filas.length) { main.appendChild(h('div', { class: 'panel vacio' }, 'No hay EKG en este periodo.')); return; }
    const varios = c.tipo !== 'diario';
    main.appendChild(h('div', { class: 'tabla-caja' }, h('div', { class: 'tabla-scroll' }, h('table', { class: 'censo lista-censo-ekg' },
      h('thead', null, h('tr', null, h('th', null, 'N.°'), h('th', null, 'Fecha'), h('th', null, 'Expediente'), h('th', null, 'Nombre'), h('th', null, 'Edad'), h('th', { class: 'no-imprimir' }, 'EKG'))),
      h('tbody', null, filas.map(function (f, i) {
        return h('tr', { class: 'sin-clic' + (varios && i > 0 && filas[i - 1].fecha !== f.fecha ? ' nuevo-dia' : '') },
          h('td', { class: 'nowrap' }, i + 1), h('td', { class: 'nowrap', 'data-e': 'Fecha' }, fechaCorta(f.fecha)), h('td', { class: 'nowrap', 'data-e': 'Exp.' }, f.exp || '—'),
          h('td', { class: 'c-pac' }, f.nombre || h('span', { class: 'tenue' }, 'Sin nombre en el registro')), h('td', { 'data-e': 'Edad' }, f.edad || '—'),
          h('td', { class: 'no-imprimir', 'data-e': 'EKG' }, f.ekg));
      }))))));
    main.appendChild(h('p', { class: 'tenue nota-pie' }, 'Una fila por paciente y día, aunque se le haya tomado más de un EKG. Los EKG que solo existen en alta calidad (por ejemplo, anteriores al registro automático) traen el expediente, pero pueden no tener nombre ni edad.'));
  }

  function descargarCenso(per, filas) {
    const blob = xlsx({
      hoja: 'Censo', titulo: 'Censo de EKG · Consulta Externa',
      subtitulo: NOMBRE_SERVICIO + ' · ' + per.texto + ' · ' + plural(filas.length, 'paciente', 'pacientes') + ' · generado el ' + fechaCorta(S.hoy) + ' por ' + S.usuario.usuario,
      columnas: [{ t: 'N.°', ancho: 6, tipo: 'num' }, { t: 'Fecha', ancho: 12, tipo: 'fecha' }, { t: 'Expediente', ancho: 14 }, { t: 'Nombre', ancho: 42 }, { t: 'Edad', ancho: 12 }],
      filas: filas.map(function (f, i) { return [i + 1, f.fecha, f.exp, f.nombre, f.edad]; })
    });
    const url = URL.createObjectURL(blob);
    const a = h('a', { href: url, download: 'Censo EKG ' + per.archivo + '.xlsx' });
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 60000);
  }

  /* ---------- Excel (.xlsx) sin bibliotecas: hoja simple dentro de un ZIP sin compresión ---------- */
  const TABLA_CRC = (function () {
    const t = new Uint32Array(256);
    for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; }
    return t;
  })();
  function crc32(b) { let c = 0xFFFFFFFF; for (let i = 0; i < b.length; i++) c = TABLA_CRC[(c ^ b[i]) & 0xFF] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }
  function zip(archivos, tipo) {
    const enc = new TextEncoder();
    const partesZip = [], central = [];
    let pos = 0;
    archivos.forEach(function (a) {
      const nombre = enc.encode(a.nombre), datos = enc.encode(a.datos), crc = crc32(datos);
      const loc = new DataView(new ArrayBuffer(30));
      [[0, 0x04034b50, 4], [4, 20, 2], [6, 0x0800, 2], [8, 0, 2], [10, 0, 2], [12, 0x21, 2], [14, crc, 4], [18, datos.length, 4], [22, datos.length, 4], [26, nombre.length, 2], [28, 0, 2]]
        .forEach(function (x) { if (x[2] === 4) loc.setUint32(x[0], x[1], true); else loc.setUint16(x[0], x[1], true); });
      partesZip.push(new Uint8Array(loc.buffer), nombre, datos);
      const cen = new DataView(new ArrayBuffer(46));
      [[0, 0x02014b50, 4], [4, 20, 2], [6, 20, 2], [8, 0x0800, 2], [10, 0, 2], [12, 0, 2], [14, 0x21, 2], [16, crc, 4], [20, datos.length, 4], [24, datos.length, 4],
        [28, nombre.length, 2], [30, 0, 2], [32, 0, 2], [34, 0, 2], [36, 0, 2], [38, 0, 4], [42, pos, 4]]
        .forEach(function (x) { if (x[2] === 4) cen.setUint32(x[0], x[1], true); else cen.setUint16(x[0], x[1], true); });
      central.push(new Uint8Array(cen.buffer), nombre);
      pos += 30 + nombre.length + datos.length;
    });
    const tam = central.reduce(function (s, x) { return s + x.length; }, 0);
    const fin = new DataView(new ArrayBuffer(22));
    fin.setUint32(0, 0x06054b50, true); fin.setUint16(8, archivos.length, true); fin.setUint16(10, archivos.length, true); fin.setUint32(12, tam, true); fin.setUint32(16, pos, true);
    return new Blob(partesZip.concat(central, [new Uint8Array(fin.buffer)]), { type: tipo });
  }
  function xml(s) { return String(s === null || s === undefined ? '' : s).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function letraCol(i) { let s = ''; i++; while (i > 0) { const m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); } return s; }
  function serialExcel(iso) { const p = partes(iso); return Math.round((Date.UTC(p[0], p[1] - 1, p[2]) - Date.UTC(1899, 11, 30)) / 86400000); }
  /** Hoja con título (fila 1), subtítulo (2), encabezados (4) y datos (5…), con filtro y encabezado fijo. */
  function xlsx(op) {
    const nc = op.columnas.length, ultima = letraCol(nc - 1);
    const celdaTexto = function (ref, v, s) { return '<c r="' + ref + '" t="inlineStr" s="' + s + '"><is><t xml:space="preserve">' + xml(v) + '</t></is></c>'; };
    let filasXml = '<row r="1" ht="21" customHeight="1">' + celdaTexto('A1', op.titulo, 1) + '</row>' + '<row r="2">' + celdaTexto('A2', op.subtitulo, 6) + '</row>' +
      '<row r="4">' + op.columnas.map(function (c, j) { return celdaTexto(letraCol(j) + '4', c.t, 2); }).join('') + '</row>';
    op.filas.forEach(function (f, i) {
      const r = i + 5;
      filasXml += '<row r="' + r + '">' + f.map(function (v, j) {
        const ref = letraCol(j) + r, tipo = op.columnas[j].tipo;
        if (tipo === 'num' && v !== '' && v !== null && !isNaN(Number(v))) return '<c r="' + ref + '" s="5"><v>' + Number(v) + '</v></c>';
        if (tipo === 'fecha' && /^\d{4}-\d{2}-\d{2}$/.test(v)) return '<c r="' + ref + '" s="4"><v>' + serialExcel(v) + '</v></c>';
        return celdaTexto(ref, v, 3);
      }).join('') + '</row>';
    });
    const fin = op.filas.length + 4;
    const hoja = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
      '<dimension ref="A1:' + ultima + fin + '"/><sheetViews><sheetView workbookViewId="0"><pane ySplit="4" topLeftCell="A5" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>' +
      '<sheetFormatPr defaultRowHeight="15"/><cols>' + op.columnas.map(function (c, j) { return '<col min="' + (j + 1) + '" max="' + (j + 1) + '" width="' + c.ancho + '" customWidth="1"/>'; }).join('') + '</cols>' +
      '<sheetData>' + filasXml + '</sheetData><autoFilter ref="A4:' + ultima + fin + '"/><mergeCells count="2"><mergeCell ref="A1:' + ultima + '1"/><mergeCell ref="A2:' + ultima + '2"/></mergeCells>' +
      '<pageMargins left="0.5" right="0.5" top="0.6" bottom="0.6" header="0.3" footer="0.3"/><pageSetup orientation="portrait"/></worksheet>';
    const nombreHoja = xml(op.hoja);
    const libro = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
      '<sheets><sheet name="' + nombreHoja + '" sheetId="1" r:id="rId1"/></sheets><definedNames><definedName name="_xlnm._FilterDatabase" localSheetId="0" hidden="1">\'' + nombreHoja + '\'!$A$4:$' + ultima + '$' + fin + '</definedName>' +
      '<definedName name="_xlnm.Print_Titles" localSheetId="0">\'' + nombreHoja + '\'!$4:$4</definedName></definedNames></workbook>';
    const estilos = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
      '<numFmts count="1"><numFmt numFmtId="164" formatCode="dd/mm/yyyy"/></numFmts>' +
      '<fonts count="4"><font><sz val="11"/><name val="Calibri"/><family val="2"/></font><font><b/><sz val="11"/><name val="Calibri"/><family val="2"/></font><font><b/><sz val="14"/><name val="Calibri"/><family val="2"/></font><font><i/><sz val="10"/><color rgb="FF555555"/><name val="Calibri"/><family val="2"/></font></fonts>' +
      '<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFE6E9EF"/><bgColor indexed="64"/></patternFill></fill></fills>' +
      '<borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border><left style="thin"><color rgb="FFBFC5CE"/></left><right style="thin"><color rgb="FFBFC5CE"/></right><top style="thin"><color rgb="FFBFC5CE"/></top><bottom style="thin"><color rgb="FFBFC5CE"/></bottom><diagonal/></border></borders>' +
      '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
      '<cellXfs count="7"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"/>' +
      '<xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1"/><xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1"/>' +
      '<xf numFmtId="164" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1"/><xf numFmtId="1" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1"/>' +
      '<xf numFmtId="0" fontId="3" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs>' +
      '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';
    const tipos = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
      '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>' +
      '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
      '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>' +
      '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>';
    const rels = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>';
    const relsLibro = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>' +
      '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>';
    return zip([{ nombre: '[Content_Types].xml', datos: tipos }, { nombre: '_rels/.rels', datos: rels }, { nombre: 'xl/workbook.xml', datos: libro },
      { nombre: 'xl/_rels/workbook.xml.rels', datos: relsLibro }, { nombre: 'xl/styles.xml', datos: estilos }, { nombre: 'xl/worksheets/sheet1.xml', datos: hoja }],
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  }

  /* ============================== estadísticas ============================== */
  function contar(lista, fn, orden) {
    const m = {};
    lista.forEach(function (f) { const k = fn(f) || 'Sin dato'; m[k] = (m[k] || 0) + 1; });
    let pares = Object.keys(m).map(function (k) { return [k, m[k]]; });
    if (orden) pares = orden.map(function (k) { return [k, m[k] || 0]; }).concat(pares.filter(function (p) { return orden.indexOf(p[0]) < 0; }).sort(function (a, b) { return b[1] - a[1]; }));
    else pares.sort(function (a, b) { return b[1] - a[1]; });
    return pares;
  }
  function grupoEdad(n) {
    if (n === '' || n === null || n === undefined) return 'Sin dato';
    const g = GRUPOS_EDAD.filter(function (x) { return n >= x[1] && n <= x[2]; })[0];
    return g ? g[0] : 'Sin dato';
  }
  function barras(pares, vacio) {
    const total = pares.reduce(function (s, p) { return s + p[1]; }, 0);
    const max = Math.max.apply(null, pares.map(function (p) { return p[1]; }).concat([1]));
    if (!total) return h('p', { class: 'tenue', style: 'margin:0' }, vacio || 'Sin datos en este periodo.');
    return h('div', { class: 'barras' }, pares.map(function (p) {
      return h('div', { class: 'barra-f' }, h('span', { class: 'et', title: p[0] }, p[0]),
        h('span', { class: 'pista' }, p[1] ? h('span', { class: 'relleno', style: 'display:block;width:' + (p[1] / max * 100).toFixed(1) + '%' }) : null),
        h('span', { class: 'val' }, p[1], h('small', null, Math.round(p[1] / total * 100) + '%')));
    }));
  }
  /** Columnas verticales (producción por día, semana o mes). */
  function columnas(pares, nota) {
    const max = Math.max.apply(null, pares.map(function (p) { return p[1]; }).concat([1]));
    return h('div', null, h('div', { class: 'columnas', style: '--n:' + pares.length }, pares.map(function (p) {
      return h('div', { class: 'col', title: p[2] + ': ' + p[1] }, h('span', { class: 'v' }, p[1] || ''), h('span', { class: 'b', style: 'height:' + (p[1] / max * 100).toFixed(1) + '%' }), h('span', { class: 'e' }, p[0]));
    })), nota ? h('p', { class: 'tenue', style: 'margin:6px 0 0;font-size:12.5px' }, nota) : null);
  }
  /** Pirámide de edad por sexo (pacientes distintos). */
  function piramide(pacientes) {
    const grupos = GRUPOS_EDAD.map(function (g) { return g[0]; }).reverse();
    const c = {};
    pacientes.forEach(function (x) { if (x.edad === '' || !x.sexo) return; const k = grupoEdad(x.edad) + '|' + x.sexo; c[k] = (c[k] || 0) + 1; });
    const max = Math.max.apply(null, Object.keys(c).map(function (k) { return c[k]; }).concat([1]));
    const total = Object.keys(c).reduce(function (s, k) { return s + c[k]; }, 0);
    if (!total) return h('p', { class: 'tenue', style: 'margin:0' }, 'Sin datos de edad y sexo en este periodo.');
    return h('div', { class: 'piramide' }, h('div', { class: 'pir-cab' }, h('span', null, 'Masculino'), h('span'), h('span', null, 'Femenino')),
      grupos.map(function (g) {
        const m = c[g + '|M'] || 0, f = c[g + '|F'] || 0;
        return h('div', { class: 'pir-fila' },
          h('span', { class: 'lado m' }, h('span', { class: 'n' }, m || ''), h('span', { class: 'b', style: 'width:' + (m / max * 100).toFixed(1) + '%' })),
          h('span', { class: 'g' }, g),
          h('span', { class: 'lado f' }, h('span', { class: 'b', style: 'width:' + (f / max * 100).toFixed(1) + '%' }), h('span', { class: 'n' }, f || '')));
      }));
  }

  function vistaEstadisticas(main) {
    const st = S.stats;
    if (!st.desde) { st.desde = S.hoy.slice(0, 7) + '-01'; st.hasta = S.hoy; }
    const rango = function (d, hst) { st.desde = d; st.hasta = hst; st.datos = null; pintar(); };
    const mesActual = S.hoy.slice(0, 7), mesAnt = sumarMeses(mesActual, -1);
    const desde = h('input', { type: 'date', id: 'es-desde', value: st.desde, max: S.hoy, onchange: function (ev) { if (ev.target.value) rango(ev.target.value, st.hasta < ev.target.value ? ev.target.value : st.hasta); } });
    const hasta = h('input', { type: 'date', id: 'es-hasta', value: st.hasta, onchange: function (ev) { if (ev.target.value) rango(st.desde > ev.target.value ? ev.target.value : st.desde, ev.target.value); } });
    main.appendChild(h('section', { class: 'panel no-imprimir' },
      h('div', { class: 'fila-form' },
        h('div', { class: 'campo', style: 'flex:0 1 170px' }, h('label', { for: 'es-desde' }, 'Desde'), desde),
        h('div', { class: 'campo', style: 'flex:0 1 170px' }, h('label', { for: 'es-hasta' }, 'Hasta'), hasta),
        h('div', { class: 'rapidos' },
          h('button', { class: 'btn chico', onclick: function () { rango(mesActual + '-01', S.hoy); } }, 'Este mes'),
          h('button', { class: 'btn chico', onclick: function () { rango(mesAnt + '-01', finDeMes(mesAnt)); } }, 'Mes anterior'),
          h('button', { class: 'btn chico', onclick: function () { rango(sumarMeses(mesActual, -2) + '-01', S.hoy); } }, 'Últimos 3 meses'),
          h('button', { class: 'btn chico', onclick: function () { rango(S.hoy.slice(0, 4) + '-01-01', S.hoy); } }, 'Este año'),
          h('button', { class: 'btn chico', onclick: function () { window.print(); } }, 'Imprimir')))));
    const titulo = 'Estadísticas del ' + fechaCorta(st.desde) + ' al ' + fechaCorta(st.hasta);
    main.appendChild(h('div', { class: 'cab' }, h('h2', null, titulo)));
    if (!st.datos || st.datos.desde !== st.desde || st.datos.hasta !== st.hasta) {
      if (!st.cargando) {
        st.cargando = true;
        api('estadisticas', { desde: st.desde, hasta: st.hasta }).then(function (r) { st.datos = r; }).catch(function (e) { st.datos = { desde: st.desde, hasta: st.hasta, error: e.message }; })
          .then(function () { st.cargando = false; if (ruta()[0] === 'estadisticas') pintar(); });
      }
      main.appendChild(cargando('Calculando…'));
      return;
    }
    if (st.datos.error) { main.appendChild(h('div', { class: 'aviso error' }, st.datos.error)); return; }
    const r = st.datos;
    const ekg = r.filas.map(function (f) { const o = {}; r.columnas.forEach(function (c, i) { o[c] = f[i]; }); return o; });
    const citas = r.citas.map(function (f) { const o = {}; r.columnas_citas.forEach(function (c, i) { o[c] = f[i]; }); return o; });
    // Atenciones: paciente y día (un paciente con 2 EKG el mismo día es una atención)
    const at = {};
    ekg.forEach(function (e) { const k = e.fecha + '|' + e.paciente; if (!at[k]) at[k] = { fecha: e.fecha, paciente: e.paciente, sexo: e.sexo, edad: e.edad, primero: e.primero, ekg: 0, hora: e.hora }; at[k].ekg++; });
    const atenciones = Object.keys(at).map(function (k) { return at[k]; });
    // Pacientes distintos: sexo y edad de la primera atención del periodo que los tenga.
    const pac = {};
    atenciones.slice().sort(function (a, b) { return cmp(a.fecha, b.fecha); }).forEach(function (a) {
      const x = pac[a.paciente] || (pac[a.paciente] = { paciente: a.paciente, sexo: '', edad: '' });
      if (!x.sexo && a.sexo) x.sexo = a.sexo;
      if (x.edad === '' && a.edad !== '') x.edad = a.edad;
    });
    const pacientes = Object.keys(pac).map(function (k) { return pac[k]; });
    const dias = {};
    ekg.forEach(function (e) { dias[e.fecha] = (dias[e.fecha] || 0) + 1; });
    const nDias = Object.keys(dias).length;
    const nuevos = atenciones.filter(function (a) { return a.primero; }).length;
    const alta = ekg.filter(function (e) { return e.alta; }).length;
    // Citas que ya ocurrieron (sin canceladas): con EKG o atendidas = asistió
    const citasPasadas = citas.filter(function (c) { return c.fecha <= r.hoy && c.estado !== 'CANCELADA'; });
    const asistio = citasPasadas.filter(function (c) { return c.ekg || c.estado === 'ATENDIDA'; }).length;
    const kpi = function (clase, v, t) { return h('div', { class: 'kpi ' + clase }, h('div', { class: 'v' }, v), h('div', { class: 't' }, t)); };
    // Producción: por día (hasta 62 días), por semana (hasta ~6 meses) o por mes
    const span = diasEntre(st.desde, st.hasta) + 1;
    let prod, notaProd;
    if (span <= 62) {
      prod = [];
      for (let d = st.desde; d <= st.hasta; d = sumarDias(d, 1)) { const p = partes(d); if (diaSemana(d) <= 5 || dias[d]) prod.push([String(p[2]), dias[d] || 0, fechaMedia(d)]); }
      notaProd = 'EKG por día (se omiten sábados y domingos sin EKG).';
    } else if (span <= 190) {
      const sem = {};
      ekg.forEach(function (e) { const l = lunesDe(e.fecha); sem[l] = (sem[l] || 0) + 1; });
      prod = [];
      for (let l = lunesDe(st.desde); l <= st.hasta; l = sumarDias(l, 7)) prod.push([partes(l)[2] + '/' + partes(l)[1], sem[l] || 0, 'Semana del ' + fechaCorta(l)]);
      notaProd = 'EKG por semana (fecha del lunes).';
    } else {
      const mm = {};
      ekg.forEach(function (e) { mm[e.fecha.slice(0, 7)] = (mm[e.fecha.slice(0, 7)] || 0) + 1; });
      prod = [];
      for (let m = st.desde.slice(0, 7); m <= st.hasta.slice(0, 7); m = sumarMeses(m, 1)) prod.push([MES_CORTO[Number(m.slice(5)) - 1], mm[m] || 0, nombreMes(m)]);
      notaProd = 'EKG por mes.';
    }
    const porDiaSemana = NOMBRES_DIA.map(function (n, i) { return [mayuscula(n), ekg.filter(function (e) { return diaSemana(e.fecha) === i + 1; }).length]; }).filter(function (p, i) { return i < 5 || p[1]; });
    const franjas = [];
    for (let hr = 6; hr <= 18; hr++) franjas.push(hr);
    const porHora = franjas.map(function (hr) { return [hora12(String(hr).padStart(2, '0') + ':00').replace(':00', ''), ekg.filter(function (e) { return Number(e.hora.slice(0, 2)) === hr; }).length]; });
    const fuera = ekg.filter(function (e) { const x = Number(e.hora.slice(0, 2)); return x < 6 || x > 18; }).length;
    if (fuera) porHora.push(['Otra hora', fuera]);
    const sinDatosDemo = pacientes.filter(function (p) { return !p.sexo && p.edad === ''; }).length;
    const panel = function (tit, contenido, clase, sub) { return h('section', { class: 'panel ' + (clase || '') }, h('h3', null, tit), sub ? h('p', { class: 'sub' }, sub) : null, contenido); };
    const P = 'Pacientes distintos del periodo';
    agregar(main, [
      h('div', { class: 'kpis' },
        kpi('a', ekg.length, 'EKG tomados'),
        kpi('b', atenciones.length, 'Atenciones (paciente por día)'),
        kpi('b', pacientes.length, 'Pacientes distintos'),
        kpi('c', nuevos, 'Pacientes nuevos (primer EKG en el repositorio)'),
        kpi('d', nDias ? (ekg.length / nDias).toFixed(1) : '–', 'EKG por día con atención'),
        kpi('a', citasPasadas.length ? Math.round(asistio / citasPasadas.length * 100) + '%' : '–', 'Asistencia a citas (' + asistio + ' de ' + citasPasadas.length + ')')),
      h('div', { class: 'graficas' },
        panel('Producción', columnas(prod, notaProd), 'todo'),
        panel('Por día de la semana', barras(porDiaSemana), '', 'EKG tomados'),
        panel('Por hora del día', barras(porHora), '', 'EKG tomados, según la hora del equipo'),
        panel('Por sexo', barras(contar(pacientes, function (p) { return textoSexo(p.sexo); }, ['Femenino', 'Masculino'])), '', P),
        panel('Por grupo de edad', barras(contar(pacientes, function (p) { return grupoEdad(p.edad); }, GRUPOS_EDAD.map(function (g) { return g[0]; }))), '', P + ' (edad de su primera atención del periodo que la tiene)'),
        panel('Pirámide de edad y sexo', piramide(pacientes), 'todo', P),
        panel('Pacientes nuevos y subsecuentes', barras([['Nuevos (primer EKG en el repositorio)', nuevos], ['Subsecuentes', atenciones.length - nuevos]]), '', 'Atenciones del periodo'),
        panel('EKG por atención', barras(contar(atenciones, function (a) { return a.ekg >= 3 ? '3 o más' : a.ekg === 2 ? '2 EKG' : '1 EKG'; }, ['1 EKG', '2 EKG', '3 o más'])), '', 'Más de uno suele ser una toma repetida'),
        panel('Citas', barras([['Asistió (con EKG o marcada)', asistio], ['No asistió / sin EKG', citasPasadas.length - asistio],
          ['Canceladas', citas.filter(function (c) { return c.estado === 'CANCELADA'; }).length], ['Por venir', citas.filter(function (c) { return c.fecha > r.hoy && c.estado !== 'CANCELADA'; }).length],
          ['En sobrecupo', citas.filter(function (c) { return c.sobrecupo && c.estado !== 'CANCELADA'; }).length]], 'No hay citas en este periodo.'), '', 'Citas agendadas para fechas del periodo'),
        panel('Citas por servicio que solicita', barras(contar(citas.filter(function (c) { return c.estado !== 'CANCELADA'; }), function (c) { return c.servicio; }), 'No hay citas en este periodo.'), '', 'Sin canceladas'),
        panel('Calidad del PDF', barras([['Alta calidad', alta], ['Solo preliminar', ekg.length - alta]]), '', 'La versión de alta calidad se descarga del equipo una vez al día')),
      h('p', { class: 'tenue nota-pie' }, 'Los datos de sexo y edad vienen del registro de cada EKG. ' +
        (sinDatosDemo ? plural(sinDatosDemo, 'paciente del periodo no tiene', 'pacientes del periodo no tienen') + ' sexo ni edad: son EKG que solo existen en alta calidad (anteriores al registro automático o sin expediente). ' : '') +
        (r.primera_fecha ? 'El repositorio tiene EKG desde el ' + fechaCorta(r.primera_fecha) + ': "paciente nuevo" significa que no tenía EKG anteriores en él.' : ''))
    ]);
  }

  /* ============================== control de cupos ============================== */
  function vistaCupos(main) {
    if (!S.cupos) {
      main.appendChild(cargando('Cargando configuración…'));
      api('cupos.obtener').then(function (r) { S.cupos = r; S.config = r.config; if (ruta()[0] === 'cupos') pintar(); })
        .catch(function (e) { if (ruta()[0] === 'cupos') { main.textContent = ''; main.appendChild(h('div', { class: 'aviso error' }, e.message)); } });
      return;
    }
    const admin = esAdmin();
    const c = S.cupos.config;
    const b = S.cupos.borrador || (S.cupos.borrador = { semana: Object.assign({}, c.semana) });
    const err = cajaError();
    const total = h('b');
    const pintarTotal = function () { let t = 0; for (let d = 1; d <= 7; d++) t += Number(b.semana[d] || 0); total.textContent = t; };
    const tabla = h('table', { class: 'semana' },
      h('thead', null, h('tr', null, h('th', null, 'Día'), h('th', null, 'Cupos'))),
      h('tbody', null, NOMBRES_DIA.map(function (nombre, i) {
        const d = i + 1;
        return h('tr', { class: d >= 6 ? 'finde' : '' }, h('td', null, mayuscula(nombre)),
          h('td', null, admin ? h('input', { type: 'text', inputmode: 'numeric', maxlength: 3, value: String(b.semana[d]), id: 'cs-' + d, 'aria-label': 'Cupos del ' + nombre,
            oninput: function (ev) { ev.target.value = ev.target.value.replace(/\D/g, ''); b.semana[d] = ev.target.value === '' ? 0 : Number(ev.target.value); pintarTotal(); } }) : String(b.semana[d])));
      })),
      h('tfoot', null, h('tr', null, h('td', null, 'Total por semana'), h('td', { class: 'tot' }, total))));
    pintarTotal();
    const aplicar = function (r, mensaje) { S.cupos = r; S.config = r.config; S.agenda.datos = null; pintar(); if (mensaje) tostada(mensaje); };
    const desde = h('input', { type: 'date', id: 'ss-desde', min: S.hoy });
    const hasta = h('input', { type: 'date', id: 'ss-hasta', min: S.hoy });
    const motivo = h('input', { type: 'text', id: 'ss-motivo', maxlength: 80, placeholder: 'Ej. asueto, vacaciones, equipo en mantenimiento', list: 'motivos-sin' });
    const futuras = c.sin_servicio.filter(function (x) { return x.hasta >= S.hoy; });
    agregar(main, [
      !admin ? h('div', { class: 'aviso info' }, 'Solo un administrador puede cambiar esta configuración. Usted puede consultarla.') : null,
      h('div', { class: 'graficas' },
        h('section', { class: 'panel' }, h('h3', null, 'Cupos por día de la semana'),
          h('p', { class: 'sub' }, 'Cuántas citas de EKG se pueden agendar cada día. 0 = ese día no se agendan citas. Un día lleno solo admite citas en sobrecupo, con confirmación.'),
          tabla, err,
          admin ? h('div', { style: 'margin-top:12px;display:flex;gap:10px;flex-wrap:wrap' },
            h('button', { class: 'btn primario', onclick: async function (ev) {
              err.textContent = '';
              try { aplicar(await conBoton(ev.currentTarget, function () { return api('cupos.guardar', { semana: b.semana }); }), 'Cupos guardados.'); } catch (e) { mostrarError(err, e); }
            } }, 'Guardar cupos'),
            h('button', { class: 'btn', onclick: function () { S.cupos.borrador = null; pintar(); } }, 'Descartar')) : null),
        h('section', { class: 'panel' }, h('h3', null, 'Días sin servicio'),
          h('p', { class: 'sub' }, 'Periodos en que no se agendan citas aunque el día tenga cupos: asuetos, vacaciones, capacitaciones o equipo en reparación.'),
          admin ? h('form', { class: 'fila-form', onsubmit: async function (ev) {
            ev.preventDefault();
            if (!desde.value) { tostada('Elija la fecha inicial.', { error: true }); return; }
            try {
              const r = await api('sinservicio.agregar', { desde: desde.value, hasta: hasta.value || desde.value, motivo: motivo.value });
              aplicar(r, r.citas_afectadas ? null : 'Periodo sin servicio agregado.');
              if (r.citas_afectadas) {
                const f = r.fechas_afectadas[0];
                tostada('Atención: ' + plural(r.citas_afectadas, 'cita agendada queda', 'citas agendadas quedan') + ' en esos días. Reprográmelas.',
                  { accion: { texto: 'Ver', fn: function () { S.agenda.mes = f.slice(0, 7); S.agenda.dia = f; S.agenda.tab = 'citas'; location.hash = '#/agenda'; } } });
              }
            } catch (e) { tostada(e.message, { error: true }); }
          } },
            h('datalist', { id: 'motivos-sin' }, ['Asueto', 'Vacaciones', 'Equipo en mantenimiento', 'Capacitación'].map(function (m) { return h('option', { value: m }); })),
            h('div', { class: 'campo' }, h('label', { for: 'ss-desde' }, 'Desde'), desde),
            h('div', { class: 'campo' }, h('label', { for: 'ss-hasta' }, 'Hasta (opcional)'), hasta),
            h('div', { class: 'campo', style: 'flex:2 1 220px' }, h('label', { for: 'ss-motivo' }, 'Motivo'), motivo),
            h('button', { class: 'btn oscuro', type: 'submit' }, 'Agregar')) : null,
          futuras.length ? h('ul', { class: 'lista-simple', style: 'margin-top:10px' }, futuras.map(function (x) {
            return h('li', null, h('span', { class: 'crece' }, h('b', null, x.desde === x.hasta ? mayuscula(fechaLarga(x.desde)) : 'Del ' + fechaCorta(x.desde) + ' al ' + fechaCorta(x.hasta)), x.motivo ? ' — ' + x.motivo : ''),
              admin ? h('button', { class: 'btn chico peligro', onclick: async function () {
                try { aplicar(await api('sinservicio.eliminar', { desde: x.desde, hasta: x.hasta }), 'Periodo quitado: esos días vuelven a tener cupos.'); } catch (e) { tostada(e.message, { error: true }); }
              } }, 'Quitar') : null);
          })) : h('p', { class: 'tenue', style: 'margin:10px 0 0' }, 'No hay días sin servicio programados.')))
    ]);
  }

  /* ============================== administración ============================== */
  function vistaAdmin(main) {
    if (MARCO ? !S.alta : !S.usuarios) {
      main.appendChild(cargando());
      Promise.all([MARCO ? { usuarios: null } : api('usuarios.listar'), api('alta.estado')]).then(function (r) { S.usuarios = r[0].usuarios; S.alta = r[1]; if (ruta()[0] === 'admin') pintar(); })
        .catch(function (e) { if (ruta()[0] === 'admin') { main.textContent = ''; main.appendChild(h('div', { class: 'aviso error' }, e.message)); } });
      return;
    }
    agregar(main, [panelAlta(), panelUsuarios(), panelServicios(), panelBitacora()]);
  }

  /** Dentro de SIC, los usuarios y sus permisos se administran en un solo lugar. */
  function panelUsuariosSIC() {
    return h('section', { class: 'panel', id: 'panel-usuarios' }, h('h3', null, 'Usuarios'),
      h('p', { class: 'sub' }, 'Las personas y su rol en este módulo se administran en SIC › Administración › Usuarios.'),
      h('button', { class: 'btn', onclick: MARCO.irASIC }, 'Ir a SIC'));
  }

  function panelUsuarios() {
    if (MARCO) return panelUsuariosSIC();
    const actualizar = async function (cambio, mensaje) {
      try { const r = await api('usuarios.actualizar', cambio); S.usuarios = r.usuarios; pintar(); tostada(mensaje); } catch (e) { tostada(e.message, { error: true }); pintar(); }
    };
    const nu = { usuario: h('input', { type: 'text', id: 'nu-u', autocapitalize: 'none', autocomplete: 'off', placeholder: 'ej. jperez (el mismo de SIC)' }),
      nombre: h('input', { type: 'text', id: 'nu-n', autocomplete: 'off', placeholder: 'Nombre completo' }),
      rol: selector(ROLES, 'agenda', { id: 'nu-r' }),
      clave: h('input', { type: 'text', id: 'nu-c', autocomplete: 'off', placeholder: 'Mínimo 8 caracteres' }) };
    const errU = cajaError();
    return h('section', { class: 'panel' }, h('h3', null, 'Usuarios'),
      h('p', { class: 'sub' }, 'Agenda: agenda, reprograma y cancela citas. Solo consulta: ve el visor, la agenda, el censo y las estadísticas. Administrador: además cupos, usuarios y correcciones. ' +
        'Para entrar desde SIC, el usuario y la contraseña deben ser los mismos que en SIC.'),
      h('ul', { class: 'lista-simple' }, S.usuarios.map(function (x) {
        const propio = x.usuario === S.usuario.usuario;
        return h('li', null, h('span', { class: 'crece' }, h('b', null, x.nombre), ' · ' + x.usuario + (x.activo ? '' : ' (inactivo)') + (x.debe_cambiar ? ' · clave temporal' : '')),
          selector(ROLES, x.rol, { style: 'width:auto', disabled: propio, 'aria-label': 'Rol de ' + x.usuario, onchange: function (ev) { actualizar({ usuario: x.usuario, rol: ev.target.value }, 'Rol actualizado.'); } }),
          h('button', { class: 'btn chico', onclick: function () { restablecer(x); } }, 'Nueva contraseña'),
          propio ? null : h('button', { class: 'btn chico' + (x.activo ? ' peligro' : ''), onclick: function () { actualizar({ usuario: x.usuario, activo: !x.activo }, x.activo ? 'Usuario desactivado.' : 'Usuario activado.'); } }, x.activo ? 'Desactivar' : 'Activar'));
      })),
      h('h3', { style: 'margin-top:18px' }, 'Crear usuario'),
      h('form', { class: 'fila-form', onsubmit: async function (ev) {
        ev.preventDefault();
        errU.textContent = '';
        try {
          const r = await api('usuarios.crear', { usuario: nu.usuario.value, nombre: nu.nombre.value, rol: nu.rol.value, clave: nu.clave.value });
          S.usuarios = r.usuarios; pintar();
          tostada('Usuario creado. Entréguele su contraseña temporal en persona.');
        } catch (e) { mostrarError(errU, e); }
      } },
        h('div', { class: 'campo' }, h('label', { for: 'nu-u' }, 'Usuario'), nu.usuario),
        h('div', { class: 'campo' }, h('label', { for: 'nu-n' }, 'Nombre'), nu.nombre),
        h('div', { class: 'campo' }, h('label', { for: 'nu-r' }, 'Rol'), nu.rol),
        h('div', { class: 'campo' }, h('label', { for: 'nu-c' }, 'Contraseña temporal'), nu.clave),
        h('button', { class: 'btn oscuro', type: 'submit' }, 'Crear usuario')),
      errU);
  }
  function restablecer(x) {
    modalChico('Nueva contraseña para ' + x.usuario, function (cerrar) {
      const err = cajaError();
      const clave = h('input', { type: 'text', id: 're-clave', autocomplete: 'off', 'data-foco': true, placeholder: 'Mínimo 8 caracteres' });
      const btn = h('button', { class: 'btn primario ancho', type: 'submit' }, 'Asignar contraseña temporal');
      return h('form', { onsubmit: async function (ev) {
        ev.preventDefault();
        try { const r = await conBoton(btn, function () { return api('usuarios.restablecer', { usuario: x.usuario, clave: clave.value }); }); S.usuarios = r.usuarios; cerrar(); pintar(); tostada('Contraseña temporal asignada: se le pedirá cambiarla al entrar.'); } catch (e) { mostrarError(err, e); }
      } }, h('div', { class: 'campo' }, h('label', { for: 're-clave' }, 'Contraseña temporal'), clave), err, btn);
    });
  }

  function panelServicios() {
    const ta = h('textarea', { id: 'sv-lista', rows: '8' });
    ta.value = (S.config.servicios || []).join('\n');
    const err = cajaError();
    return h('section', { class: 'panel' }, h('h3', null, 'Servicios que solicitan EKG'),
      h('p', { class: 'sub' }, 'Lista para el campo "Servicio que solicita" al agendar. Uno por línea. Siempre se puede escribir otro.'),
      ta, err,
      h('div', { style: 'margin-top:10px' }, h('button', { class: 'btn primario', onclick: async function (ev) {
        err.textContent = '';
        try {
          const r = await conBoton(ev.currentTarget, function () { return api('servicios.guardar', { servicios: ta.value.split('\n') }); });
          S.config = r.config; pintar(); tostada('Lista de servicios guardada.');
        } catch (e) { mostrarError(err, e); }
      } }, 'Guardar lista')));
  }

  function panelAlta() {
    const a = S.alta;
    const sincronizar = async function (ev, completo) {
      try {
        const r = await conBoton(ev.currentTarget, function () { return api('alta.sincronizar', { completo: !!completo }); });
        S.alta = r; pintar();
        tostada(r.resultado.nuevos ? plural(r.resultado.nuevos, 'PDF nuevo', 'PDF nuevos') + ', ' + plural(r.resultado.vinculados, 'vinculado', 'vinculados') + ' a su registro.' : 'No había PDF nuevos.');
      } catch (e) { tostada(e.message, { error: true }); }
    };
    const esp = a.espacio ? Math.round(a.espacio.usado / a.espacio.limite * 100) : null;
    return h('section', { class: 'panel' }, h('h3', null, 'PDF de alta calidad'),
      h('p', { class: 'sub' }, 'Cada hora el sistema revisa la carpeta "servidor-web" (la que llena la descarga diaria del electrocardiógrafo) y cambia el PDF preliminar de cada EKG por el de alta calidad.'),
      !a.drive_api ? h('div', { class: 'aviso error' }, 'Falta activar el servicio "Drive API" en el proyecto de Apps Script (Servicios → + → Drive API → v3).') : null,
      !a.activador ? h('div', { class: 'aviso alerta' }, 'La revisión automática no está activada. En el editor de Apps Script ejecute "activarSincronizacion".') : null,
      a.error ? h('div', { class: 'aviso error' }, 'Último error: ' + a.error) : null,
      h('dl', { class: 'datos' },
        dato('Última revisión', a.ultima ? a.ultima.split(' · ')[0] : 'Nunca'),
        dato('PDF en la carpeta', String(a.alta.total)), dato('Vinculados a su registro', String(a.alta.vinculados)),
        dato('Sin registro', String(a.alta.sin_registro)), dato('Nombre no reconocido', String(a.alta.ilegibles)),
        dato('EKG del registro', String(a.registro.total)), dato('Ya en alta calidad', String(a.registro.alta)),
        dato('Aún preliminares', String(a.registro.preliminares) + (a.registro.atrasados ? ' (' + a.registro.atrasados + ' de hace más de 2 días)' : '')),
        esp !== null ? dato('Espacio en Drive', esp + '% usado') : null),
      a.registro.atrasados ? h('div', { class: 'aviso alerta compacto' }, plural(a.registro.atrasados, 'EKG lleva', 'EKG llevan') + ' más de 2 días sin su versión de alta calidad. Revise que la descarga diaria se esté haciendo con la memoria USB conectada al equipo.') : null,
      esp !== null && esp >= 80 ? h('div', { class: 'aviso alerta compacto' }, 'El Drive de la cuenta pasa del 80 %. Libere espacio para que sigan llegando los EKG.') : null,
      h('div', { style: 'display:flex;gap:10px;flex-wrap:wrap;margin-top:12px' },
        h('button', { class: 'btn primario', onclick: function (ev) { sincronizar(ev, false); } }, 'Revisar ahora'),
        h('button', { class: 'btn', onclick: function (ev) { sincronizar(ev, true); } }, 'Revisar toda la carpeta')),
      a.sin_registro.length ? h('details', { class: 'detalle-lista' }, h('summary', null, 'PDF de alta calidad sin registro (' + (a.alta.sin_registro + a.alta.ilegibles) + ')'),
        h('p', { class: 'tenue' }, 'Se ven en el visor por expediente y fecha. Los SIN-ID se corrigen desde el visor con "Corregir datos".'),
        h('ul', { class: 'lista-simple' }, a.sin_registro.map(function (x) {
          return h('li', null, h('span', { class: 'crece' }, h('b', null, x.exp || '—'), ' · ' + (x.fecha ? fechaCorta(x.fecha) + ' ' + x.hora : '') + ' · ', h('span', { class: 'tenue' }, x.archivo)),
            x.estado !== 'SIN REGISTRO' ? h('span', { class: 'chip alerta' }, 'Nombre no reconocido') : null);
        }))) : null,
      a.preliminares.length ? h('details', { class: 'detalle-lista' }, h('summary', null, 'EKG que aún están en versión preliminar (' + a.registro.preliminares + ')'),
        h('ul', { class: 'lista-simple' }, a.preliminares.map(function (x) {
          return h('li', null, h('span', { class: 'crece' }, h('b', null, x.nombre || x.exp), ' · Exp. ' + x.exp + ' · ' + fechaCorta(x.fecha) + ' ' + hora12(x.hora)));
        }))) : null);
  }

  function panelBitacora() {
    if (!S.bitacora) {
      return h('section', { class: 'panel' }, h('h3', null, 'Bitácora'), h('p', { class: 'sub' }, 'Registro de ingresos y cambios (los 200 más recientes).'),
        h('button', { class: 'btn', onclick: async function (ev) { try { S.bitacora = (await conBoton(ev.currentTarget, function () { return api('bitacora'); })).filas; pintar(); } catch (e) { tostada(e.message, { error: true }); } } }, 'Ver bitácora'));
    }
    return h('section', { class: 'panel' }, h('h3', null, 'Bitácora'),
      h('div', { class: 'tabla-scroll' }, h('table', { class: 'cruce bitacora' },
        h('thead', null, h('tr', null, h('th', null, 'Fecha y hora'), h('th', null, 'Usuario'), h('th', null, 'Acción'), h('th', null, 'Detalle'))),
        h('tbody', null, S.bitacora.map(function (f) { return h('tr', null, h('td', { class: 'nowrap' }, f[0]), h('td', null, f[1]), h('td', null, f[2]), h('td', null, f[3])); })))));
  }

  /* ============================== arranque ============================== */
  window.addEventListener('hashchange', function () {
    if (/^#pase=/.test(location.hash)) { location.reload(); return; } // entrada desde SIC en una pestaña ya abierta
    const r = ruta()[0];
    if (r !== 'cupos') S.cupos = null;
    if (r !== 'admin') { S.usuarios = S.alta = S.bitacora = null; }
    if (r === 'agenda' && S.agenda.datos) cargarMes(S.agenda.mes, 'silencioso');
    if (r === '' && S.token) refrescarInicio();
    window.scrollTo(0, 0);
    pintar();
    window.scrollTo(0, 0);
  });
  let temporizadorAncho = null, anchoPrevio = window.innerWidth;
  window.addEventListener('resize', function () {
    if (ruta()[0] !== 'visor' || Math.abs(window.innerWidth - anchoPrevio) < 40) return;
    clearTimeout(temporizadorAncho);
    temporizadorAncho = setTimeout(function () { anchoPrevio = window.innerWidth; if (S.visor.paciente && !modalesAbiertos()) pintar(); }, 300);
  });
  document.addEventListener('visibilitychange', function () {
    if (document.hidden || !S.token || !S.config) return;
    const r = ruta()[0];
    if (r === '') refrescarInicio();
    else if (r === 'agenda' && S.agenda.datos) cargarMes(S.agenda.mes, 'silencioso');
  });
  setInterval(function () {
    if (document.hidden || !S.token || !S.config || modalesAbiertos()) return;
    if (ruta()[0] === 'agenda' && S.agenda.datos && !escribiendo()) cargarMes(S.agenda.mes, 'silencioso');
  }, 180000);

  if (!MARCO && 'serviceWorker' in navigator && location.protocol !== 'file:') {
    window.addEventListener('load', function () { navigator.serviceWorker.register('sw.js').catch(function () { /* sin modo sin conexión */ }); });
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
