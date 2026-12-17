/* CÓDIGO INFARTO · CONSULTA — casos anteriores, mensajes, estadísticas y administración.
   Requiere usuario y contraseña. El formulario de registro (../) sigue abierto y no depende de este módulo.
   Los datos de pacientes se piden al servidor en cada sesión y viven solo en memoria:
   no se guardan en el dispositivo. Lo único que se recuerda es la sesión (12 horas).
   El mismo archivo sirve para la plataforma independiente (con su propio ingreso) y para SIC (carpeta modulos/casos-codigo-infarto):
   dentro de SIC existe window.SIC_MARCO, que entrega el acceso, y aquí no se pide usuario ni contraseña. */
(function () {
  'use strict';

  const CFG = window.APP_CONFIG || {};
  const MARCO = window.SIC_MARCO || null;
  const $app = document.getElementById('app');
  const $capas = document.getElementById('capas');
  const LLAVE_TOKEN = 'codigo_infarto_consulta_sesion';
  const FORMULARIO = MARCO ? '../../formularios/codigo-infarto/' : '../';
  const METAS = Object.assign({ PCM_EKG: 10, PCM_TROMBOLISIS: 30 }, CFG.METAS || {});
  const ROLES = { admin: 'Administrador', editor: 'Edición', consulta: 'Consulta' };
  const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
  const MES_CORTO = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

  /* Mensajes del censo (columnas de la pestaña Registro) */
  const MENSAJES = {
    medico: { columna: 'Mensaje para médico', titulo: 'Para el médico que presentó el caso' },
    chat: { columna: 'Mensaje para chat', titulo: 'Para el chat de Código Infarto' }
  };

  /* Cómo se agrupan los datos en la ficha del caso. Lo que no esté aquí aparece en "Otros datos". */
  const GRUPOS = [
    ['Referencia', ['Fecha/hora llamada', 'Hospital que presenta', 'Médico que presenta', 'Teléfono médico que presenta']],
    ['Paciente', ['Edad', 'Sexo', 'Peso', 'Talla', 'Antecedentes', 'Signos y síntomas']],
    ['Diagnóstico y tiempos', ['Diagnóstico', 'Inicio del dolor', 'Llegada a centro asistencial (PCM)', 'Hora EKG', 'Hora trombólisis',
      'Min dolor → PCM', 'Min PCM → EKG', 'Min dolor → trombólisis', 'Min PCM → trombólisis', 'Min dolor → llamada']],
    ['Manejo', ['Estrategia', 'Trombolítico', 'Trombólisis exitosa', 'Dosis de carga']],
    ['Estado clínico', ['Killip-Kimball', 'Estabilidad hemodinámica', 'FC', 'FR', 'PA', 'SpO2']],
    ['Laboratorios', ['Troponina', 'CKMB', 'Hemoglobina', 'Creatinina']],
    ['Resolución y traslado', ['Resolución', 'Destino', 'Necesita transporte', 'Transporte', 'Médico que atiende', 'Hora programada cateterismo']]
  ];
  const NO_MOSTRAR = ['ID caso', 'Paciente', 'Fecha de envío', 'Enlace Word', 'Mensaje para médico', 'Mensaje para chat'];

  /* Tiempos de calidad: columnas en minutos que guarda el formulario */
  const TIEMPOS = [
    { k: 'Min dolor → PCM', nombre: 'Inicio del dolor → primer contacto médico', corto: 'Dolor → PCM', bandas: [120, 360, 720, 1440] },
    { k: 'Min PCM → EKG', nombre: 'Primer contacto médico → EKG', corto: 'PCM → EKG', meta: METAS.PCM_EKG, bandas: [METAS.PCM_EKG, 30, 60] },
    { k: 'Min PCM → trombólisis', nombre: 'Primer contacto médico → trombólisis (puerta-aguja)', corto: 'PCM → trombólisis', meta: METAS.PCM_TROMBOLISIS, bandas: [METAS.PCM_TROMBOLISIS, 60, 120] },
    { k: 'Min dolor → trombólisis', nombre: 'Inicio del dolor → trombólisis', corto: 'Dolor → trombólisis', bandas: [180, 360, 720] },
    { k: 'Min dolor → llamada', nombre: 'Inicio del dolor → llamada a Código Infarto', corto: 'Dolor → llamada', bandas: [180, 360, 720, 1440] }
  ];
  const MAX_MIN_VALIDO = 7 * 24 * 60;   // más de 7 días se considera un error de captura

  /* Topografía: cada diagnóstico del formulario pertenece a un territorio */
  const TERRITORIOS = ['Anterior', 'Inferior', 'Lateral', 'Posterior', 'Ventrículo derecho', 'IAM sin elevación del ST'];
  function territorioDe(dx) {
    const d = String(dx).toUpperCase();
    if (/SIN E/.test(d)) return 'IAM sin elevación del ST';
    if (/DERECHO/.test(d)) return 'Ventrículo derecho';
    if (/ANTER|SEPTAL/.test(d)) return 'Anterior';
    if (/INFERI/.test(d)) return 'Inferior';
    if (/POSTERI/.test(d)) return 'Posterior';
    if (/LATERAL/.test(d)) return 'Lateral';
    return 'Otro';
  }

  const S = {
    token: '', usuario: null, datos: null, cargando: false, errorCarga: '', whatsapp: { instalado: false },
    f: { texto: '', periodo: 'todo', desde: '', hasta: '', hospital: '', territorio: '' },
    fe: { periodo: 'todo', desde: '', hasta: '', soloCest: false },
    limite: 100, usuarios: null, bitacora: null, waEstado: null, detalle: {}, editando: {}
  };

  /* ============================== utilidades ============================== */
  function h(tag, attrs) {
    const el = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        const val = attrs[k];
        if (val === null || val === undefined || val === false) return;
        if (k === 'class') el.className = val;
        else if (k.slice(0, 2) === 'on' && typeof val === 'function') el.addEventListener(k.slice(2), val);
        else if (k === 'value') el.value = val;
        else if (k === 'checked') el.checked = !!val;
        else if (k === 'style' && typeof val === 'object') Object.assign(el.style, val);
        else el.setAttribute(k, val === true ? '' : val);
      });
    }
    for (let i = 2; i < arguments.length; i++) agregar(el, arguments[i]);
    return el;
  }
  function agregar(el, x) {
    if (x === null || x === undefined || x === false) return;
    if (Array.isArray(x)) { x.forEach(function (y) { agregar(el, y); }); return; }
    el.appendChild(x instanceof Node ? x : document.createTextNode(String(x)));
  }
  function v(c, k) { const x = c && c[k]; return x === undefined || x === null ? '' : String(x).trim(); }
  function num(c, k) {
    const x = c && c[k];
    if (x === '' || x === null || x === undefined) return null;
    const n = Number(String(x).replace(',', '.'));
    return isFinite(n) ? n : null;
  }
  function fechaCaso(c) { return v(c, 'Fecha/hora llamada') || v(c, 'Fecha de envío'); }
  function diaDe(fh) { return /^\d{4}-\d{2}-\d{2}/.test(fh) ? fh.slice(0, 10) : ''; }
  function fechaCorta(fh) {
    const m = /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2}))?/.exec(String(fh || ''));
    return m ? m[3] + '/' + m[2] + '/' + m[1] + (m[4] ? ' ' + m[4] + ':' + m[5] : '') : String(fh || '');
  }
  function fechaLarga(dia) { const p = dia.split('-'); return Number(p[2]) + ' de ' + MESES[Number(p[1]) - 1] + ' de ' + p[0]; }
  function hoyLocal() { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  function duracion(min) {
    if (min === null || min === undefined || min === '') return '';
    const m = Math.round(Number(min));
    if (!isFinite(m)) return String(min);
    if (Math.abs(m) < 60) return m + ' min';
    const hrs = Math.floor(m / 60), r = m % 60;
    if (hrs < 48) return hrs + ' h' + (r ? ' ' + String(r).padStart(2, '0') + ' min' : '');
    return Math.floor(hrs / 24) + ' d ' + (hrs % 24) + ' h';
  }
  function etiquetaMin(m) { return m < 60 ? m + ' min' : (m % 60 ? duracion(m) : (m / 60) + ' h'); }
  function pct(n, d) { return d ? Math.round(1000 * n / d) / 10 : 0; }
  function pctTxt(n, d) { return d ? pct(n, d).toLocaleString('es-SV') + ' %' : '—'; }
  function hospCorto(x) { return String(x || '').replace(/^H\.N\.\s*/, '').replace(/"/g, ''); }
  function diagnosticos(c) { return v(c, 'Diagnóstico').split(/\s*,\s*/).filter(String); }
  function esAdmin() { return S.usuario && S.usuario.rol === 'admin'; }
  function puedeEditar() { return S.usuario && (S.usuario.rol === 'admin' || S.usuario.rol === 'editor'); }
  function guardarToken(t) { if (MARCO) return; try { if (t) localStorage.setItem(LLAVE_TOKEN, t); else localStorage.removeItem(LLAVE_TOKEN); } catch (e) { /* sin almacenamiento */ } }
  function leerToken() { if (MARCO) return MARCO.tokenActual() || 'sic'; try { return localStorage.getItem(LLAVE_TOKEN) || ''; } catch (e) { return ''; } }
  function numeroWa(t) {
    const s = String(t || '').trim();
    const d = s.replace(/\D/g, '');
    if (s.charAt(0) === '+') return d;
    if (d.length === 8) return '503' + d;
    if (d.length === 11 && d.slice(0, 3) === '503') return d;
    return '';
  }
  function enlaceWa(numero, texto) { return 'https://wa.me/' + (numero || '') + '?text=' + encodeURIComponent(texto); }

  /* ---- estadística ---- */
  function ordenar(a) { return a.slice().sort(function (x, y) { return x - y; }); }
  function percentil(orden, p) {
    if (!orden.length) return null;
    const i = (orden.length - 1) * p, b = Math.floor(i);
    return orden[b] + (orden[Math.min(b + 1, orden.length - 1)] - orden[b]) * (i - b);
  }
  function media(a) { return a.length ? a.reduce(function (s, x) { return s + x; }, 0) / a.length : null; }
  function de(a) {
    if (a.length < 2) return null;
    const m = media(a);
    return Math.sqrt(a.reduce(function (s, x) { return s + (x - m) * (x - m); }, 0) / (a.length - 1));
  }
  function contar(lista, clave) {
    const m = new Map();
    lista.forEach(function (c) {
      const k = clave(c);
      (Array.isArray(k) ? k : [k]).forEach(function (x) { if (x) m.set(x, (m.get(x) || 0) + 1); });
    });
    return Array.from(m.entries()).map(function (e) { return { etiqueta: e[0], n: e[1] }; }).sort(function (a, b) { return b.n - a.n; });
  }

  /* ============================== servidor ============================== */
  async function api(action, datos, reintento) {
    if (!CFG.API_URL || /PEGAR_AQUI/.test(CFG.API_URL)) {
      const e0 = new Error('El módulo aún no está conectado. Falta pegar la dirección del Apps Script de consulta en config.js.');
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
      if (j.code === 'SESION' && S.token) cerrarSesion(j.error);
      if (j.code === 'CAMBIAR_CLAVE' && S.usuario) { S.usuario.debe_cambiar = true; pintar(); }
      throw e2;
    }
    return j.data;
  }

  async function sincronizar(silencioso) {
    if (S.cargando || !S.token) return;
    S.cargando = true;
    if (!silencioso) pintar();
    try {
      const previa = S.adelanto;
      S.adelanto = null;
      S.datos = await (previa || api('casos.listar'));
      S.errorCarga = '';
    } catch (e) {
      if (e.code !== 'SESION') S.errorCarga = e.message;
    }
    S.cargando = false;
    if (S.token && !(silencioso && (modalesAbiertos() || escribiendo()))) pintar();
  }
  function escribiendo() {
    const a = document.activeElement;
    return a && /^(INPUT|SELECT|TEXTAREA)$/.test(a.tagName) && $app.contains(a) && a.type !== 'search';
  }
  async function iniciar() {
    if (MARCO) {   // SIC ya entregó el acceso: los datos se piden a la vez que el inicio
      S.adelanto = api('casos.listar');
      S.adelanto.catch(function () { /* el error se muestra al usarlo */ });
    }
    try {
      const r = await api('inicio');
      S.usuario = r.usuario;
      S.whatsapp = r.whatsapp || { instalado: false };
    } catch (e) {
      if (e.code !== 'SESION') pintarAcceso(e.message);
      return;
    }
    pintar();
    if (!S.usuario.debe_cambiar) await sincronizar();
  }
  function cerrarSesion(mensaje) {
    S.token = ''; S.usuario = null; S.datos = null; S.usuarios = null; S.bitacora = null; S.waEstado = null; S.detalle = {};
    guardarToken('');
    cerrarModales();
    pintarAcceso(mensaje);
  }
  async function salir() {
    if (MARCO) { MARCO.salir(); return; }
    try { await api('salir'); } catch (e) { /* igual se cierra */ }
    cerrarSesion();
  }

  /* ============================== avisos y modales ============================== */
  let tostadaActual = null;
  function tostada(texto, opciones) {
    const o = opciones || {};
    if (tostadaActual) tostadaActual.remove();
    const t = h('div', { class: 'tostada' + (o.error ? ' error' : ''), role: 'status' }, h('span', null, texto));
    document.body.appendChild(t);
    tostadaActual = t;
    setTimeout(function () { t.remove(); }, o.error ? 7000 : 4000);
  }
  function modalesAbiertos() { return $capas.children.length > 0; }
  function cerrarModales() { $capas.textContent = ''; document.body.style.overflow = ''; }
  function abrirModal(contenido, opciones) {
    const o = opciones || {};
    const velo = h('div', { class: 'velo', role: 'dialog', 'aria-modal': 'true' });
    const cerrar = function () {
      velo.remove(); document.removeEventListener('keydown', tecla);
      if (!modalesAbiertos()) document.body.style.overflow = '';
    };
    const tecla = function (ev) { if (ev.key === 'Escape' && !o.fijo) cerrar(); };
    velo.addEventListener('mousedown', function (ev) { if (ev.target === velo && !o.fijo) cerrar(); });
    document.addEventListener('keydown', tecla);
    velo.appendChild(h('div', { class: 'modal' + (o.chico ? ' chico' : '') }, typeof contenido === 'function' ? contenido(cerrar) : contenido));
    $capas.appendChild(velo);
    document.body.style.overflow = 'hidden';
    const primero = velo.querySelector('input, select, textarea');
    if (primero) setTimeout(function () { primero.focus(); }, 30);
    return cerrar;
  }
  function confirmar(titulo, texto, boton) {
    return new Promise(function (resolver) {
      abrirModal(function (cerrar) {
        return [h('div', { class: 'modal-cab' }, h('h2', null, titulo)),
          h('div', { class: 'modal-cuerpo' }, h('p', null, texto),
            h('div', { class: 'acciones-ficha derecha' },
              h('button', { class: 'btn', onclick: function () { cerrar(); resolver(false); } }, 'Cancelar'),
              h('button', { class: 'btn primario', onclick: function () { cerrar(); resolver(true); } }, boton || 'Aceptar')))];
      }, { chico: true });
    });
  }
  async function copiar(texto, etiqueta) {
    try { await navigator.clipboard.writeText(texto); tostada((etiqueta || 'Texto') + ' copiado.'); return; } catch (e) { /* respaldo */ }
    const ta = h('textarea', { style: { position: 'fixed', opacity: '0' } });
    ta.value = texto; document.body.appendChild(ta); ta.select();
    try { document.execCommand('copy'); tostada((etiqueta || 'Texto') + ' copiado.'); } catch (e) { tostada('No se pudo copiar.', { error: true }); }
    ta.remove();
  }
  function espera(texto) {
    const capa = h('div', { class: 'espera' }, h('div', { class: 'caja' }, h('div', { class: 'giro' }), h('div', null, texto)));
    document.body.appendChild(capa);
    return function () { capa.remove(); };
  }

  /* ============================== acceso ============================== */
  /** Dentro de SIC no hay pantalla de ingreso: si algo impide abrir el módulo, se explica y se ofrece reintentar o volver. */
  function pintarAvisoSIC(mensaje) {
    $app.appendChild(h('div', { class: 'acceso' }, h('div', { class: 'caja' },
      h('img', { src: 'icons/icon-192.png', alt: '' }), h('h1', null, 'Código Infarto · Casos'),
      h('div', { class: 'aviso alerta', role: 'alert' }, mensaje || 'No se pudo abrir el módulo.'),
      h('button', { class: 'btn primario ancho', onclick: function () { arrancar(); } }, 'Reintentar'),
      h('button', { class: 'btn ancho', style: { marginTop: '10px' }, onclick: MARCO.irASIC }, 'Volver a SIC'),
      h('p', { class: 'tenue', style: { fontSize: '13px', margin: '14px 0 0' } }, 'Si continúa, el administrador puede ver la causa en SIC › Administración › Módulos › Revisar módulos.'))));
  }

  function pintarAcceso(mensaje) {
    $app.textContent = '';
    if (MARCO) { pintarAvisoSIC(mensaje); return; }
    const usuario = h('input', { type: 'text', id: 'ac-usuario', autocomplete: 'username', autocapitalize: 'none', spellcheck: 'false', required: true });
    const clave = h('input', { type: 'password', id: 'ac-clave', autocomplete: 'current-password', required: true });
    const aviso = h('div', { class: 'aviso error', style: { display: mensaje ? 'block' : 'none' } }, mensaje || '');
    const boton = h('button', { class: 'btn primario ancho grande', type: 'submit' }, 'Ingresar');
    const form = h('form', {
      onsubmit: async function (ev) {
        ev.preventDefault();
        boton.disabled = true; boton.textContent = 'Verificando…'; aviso.style.display = 'none';
        try {
          const r = await api('login', { usuario: usuario.value.trim(), clave: clave.value });
          S.token = r.token; S.usuario = r.usuario; guardarToken(r.token);
          $app.textContent = ''; $app.appendChild(h('p', { class: 'cargando-inicial' }, 'Cargando…'));
          await iniciar();
        } catch (e) {
          aviso.textContent = e.message; aviso.style.display = 'block';
          boton.disabled = false; boton.textContent = 'Ingresar';
        }
      }
    },
    h('div', { class: 'campo' }, h('label', { for: 'ac-usuario' }, 'Usuario'), usuario),
    h('div', { class: 'campo' }, h('label', { for: 'ac-clave' }, 'Contraseña'), clave),
    aviso, boton);
    $app.appendChild(h('div', { class: 'acceso' }, h('div', { class: 'caja' },
      h('img', { src: 'icons/icon-192.png', alt: '' }),
      h('h1', null, 'Código Infarto'),
      h('p', { class: 'sub' }, 'Consulta de casos y estadísticas'),
      form,
      h('p', { class: 'nota-acceso' }, 'El formulario de registro sigue abierto, sin contraseña: ', h('a', { href: FORMULARIO }, 'abrir formulario'), '.'))));
    setTimeout(function () { usuario.focus(); }, 50);
  }

  function pintarCambioClave(obligatorio) {
    const actual = h('input', { type: 'password', id: 'cc-actual', autocomplete: 'current-password' });
    const nueva = h('input', { type: 'password', id: 'cc-nueva', autocomplete: 'new-password' });
    const repetir = h('input', { type: 'password', id: 'cc-repetir', autocomplete: 'new-password' });
    const aviso = h('div', { class: 'aviso error', style: { display: 'none' } });
    const boton = h('button', { class: 'btn primario ancho', type: 'submit' }, 'Guardar contraseña');
    const contenido = function (cerrar) {
      return h('form', {
        class: 'form-clave',
        onsubmit: async function (ev) {
          ev.preventDefault();
          aviso.style.display = 'none';
          if (nueva.value !== repetir.value) { aviso.textContent = 'Las contraseñas nuevas no coinciden.'; aviso.style.display = 'block'; return; }
          boton.disabled = true;
          try {
            const r = await api('clave.cambiar', { actual: actual.value, nueva: nueva.value });
            S.token = r.token; S.usuario = r.usuario; guardarToken(r.token);
            tostada('Contraseña actualizada.');
            if (cerrar) cerrar();
            pintar();
            if (!S.datos) sincronizar();
          } catch (e) { aviso.textContent = e.message; aviso.style.display = 'block'; boton.disabled = false; }
        }
      },
      h('div', { class: 'campo' }, h('label', { for: 'cc-actual' }, obligatorio ? 'Contraseña temporal' : 'Contraseña actual'), actual),
      h('div', { class: 'campo' }, h('label', { for: 'cc-nueva' }, 'Contraseña nueva'), nueva,
        h('div', { class: 'ayuda' }, 'Al menos 8 caracteres, con letras y números.')),
      h('div', { class: 'campo' }, h('label', { for: 'cc-repetir' }, 'Repita la contraseña nueva'), repetir),
      aviso, boton,
      cerrar ? h('button', { class: 'btn ancho', type: 'button', style: { marginTop: '8px' }, onclick: cerrar }, 'Cancelar') : null);
    };
    if (obligatorio) {
      $app.textContent = '';
      $app.appendChild(h('div', { class: 'acceso' }, h('div', { class: 'caja' },
        h('h1', null, 'Cree su contraseña'),
        h('p', { class: 'sub' }, 'Hola, ' + (S.usuario.nombre || S.usuario.usuario) + '. Antes de continuar, cambie la contraseña temporal por una propia.'),
        contenido(null),
        h('button', { class: 'btn ancho', style: { marginTop: '8px' }, onclick: salir }, 'Cerrar sesión'))));
      return;
    }
    abrirModal(function (cerrar) {
      return [h('div', { class: 'modal-cab' }, h('h2', null, 'Cambiar contraseña')), h('div', { class: 'modal-cuerpo' }, contenido(cerrar))];
    }, { chico: true });
  }

  function menuCuenta() {
    abrirModal(function (cerrar) {
      return [h('div', { class: 'modal-cab' }, h('div', null, h('h2', null, S.usuario.nombre || S.usuario.usuario),
        h('div', { class: 'meta' }, S.usuario.usuario + ' · ' + (ROLES[S.usuario.rol] || S.usuario.rol)))),
      h('div', { class: 'modal-cuerpo menu' },
        h('a', { class: 'btn ancho', href: FORMULARIO, target: '_blank', rel: 'noopener' }, 'Abrir el formulario de registro'),
        MARCO ? h('button', { class: 'btn ancho', onclick: MARCO.irASIC }, 'Volver a SIC')
          : h('button', { class: 'btn ancho', onclick: function () { cerrar(); pintarCambioClave(false); } }, 'Cambiar mi contraseña'),
        h('button', { class: 'btn ancho peligro', id: 'btn-salir', onclick: function () { cerrar(); salir(); } }, MARCO ? 'Cerrar sesión de SIC' : 'Cerrar sesión'))];
    }, { chico: true });
  }

  /* ============================== marco general ============================== */
  function ruta() { return location.hash.replace(/^#\/?/, '').split('/').map(decodeURIComponent); }
  function barra() {
    const r = ruta()[0] || 'casos';
    const pest = function (id, texto) { return h('a', { class: 'pest' + (r === id || (id === 'casos' && r === 'caso') ? ' activa' : ''), href: '#/' + id }, texto); };
    return h('header', { class: 'barra' }, h('div', { class: 'barra-int' },
      h('img', { class: 'logo', src: 'icons/icon-192.png', alt: '' }),
      h('h1', null, 'Código Infarto', h('small', null, 'Consulta de casos')),
      h('button', { class: 'btn-barra no-imprimir', title: 'Actualizar datos', onclick: function () { sincronizar(); } }, '↻', h('span', { class: 'txt' }, S.cargando ? ' Actualizando…' : ' Actualizar')),
      h('button', { class: 'btn-barra no-imprimir', onclick: menuCuenta, 'aria-label': 'Mi cuenta' }, S.usuario ? S.usuario.usuario : '')),
    h('nav', { class: 'pestanas no-imprimir' }, pest('casos', 'Casos'), pest('estadisticas', 'Estadísticas'), esAdmin() ? pest('admin', 'Administración') : null));
  }

  function pintar() {
    if (!S.token || !S.usuario) return;
    if (S.usuario.debe_cambiar) { pintarCambioClave(true); return; }
    const scroll = window.scrollY;
    const r = ruta();
    $app.textContent = '';
    $app.appendChild(barra());
    const cont = h('main', { class: 'contenido' });
    $app.appendChild(cont);
    if (S.errorCarga) cont.appendChild(h('div', { class: 'aviso error' }, h('strong', null, 'No se pudieron cargar los casos'), S.errorCarga));
    if (!S.datos) {
      cont.appendChild(h('div', { class: 'vacio' }, S.cargando ? [h('div', { class: 'giro' }), h('p', null, 'Cargando casos…')] : 'Sin datos.'));
      return;
    }
    if (r[0] === 'caso' && r[1]) vistaCaso(cont, r[1]);
    else if (r[0] === 'estadisticas') vistaEstadisticas(cont);
    else if (r[0] === 'admin' && esAdmin()) vistaAdmin(cont, r[1] || (MARCO ? 'bitacora' : 'usuarios'));
    else { vistaCasos(cont); window.scrollTo(0, scroll); return; }
  }

  /* ============================== filtros de periodo ============================== */
  function rangoPeriodo(f) {
    const hoy = hoyLocal(), y = Number(hoy.slice(0, 4)), m = Number(hoy.slice(5, 7));
    const ini = function (yy, mm) { const d = new Date(Date.UTC(yy, mm - 1, 1)); return d.toISOString().slice(0, 10); };
    switch (f.periodo) {
      case 'mes': return [ini(y, m), hoy];
      case 'anterior': { const a = ini(y, m - 1); return [a, new Date(Date.UTC(y, m - 1, 0)).toISOString().slice(0, 10)]; }
      case 'tres': return [ini(y, m - 2), hoy];
      case 'seis': return [ini(y, m - 5), hoy];
      case 'anio': return [y + '-01-01', hoy];
      case 'rango': return [f.desde || '0000-00-00', f.hasta || '9999-12-31'];
      default: return ['0000-00-00', '9999-12-31'];
    }
  }
  function enPeriodo(c, f) {
    const r = rangoPeriodo(f), d = diaDe(fechaCaso(c));
    if (!d) return f.periodo === 'todo';
    return d >= r[0] && d <= r[1];
  }
  function controlPeriodo(f, alCambiar) {
    const sel = h('select', { id: 'periodo-' + (f === S.f ? 'casos' : 'est'), onchange: function () { f.periodo = sel.value; alCambiar(true); } },
      [['todo', 'Todos'], ['mes', 'Este mes'], ['anterior', 'Mes anterior'], ['tres', 'Últimos 3 meses'], ['seis', 'Últimos 6 meses'], ['anio', 'Este año'], ['rango', 'Elegir fechas…']]
        .map(function (o) { return h('option', { value: o[0], selected: f.periodo === o[0] }, o[1]); }));
    const caja = [h('div', { class: 'campo chico' }, h('label', { for: sel.id }, 'Periodo (fecha de la llamada)'), sel)];
    if (f.periodo === 'rango') {
      const d = h('input', { type: 'date', value: f.desde, onchange: function () { f.desde = d.value; alCambiar(false); } });
      const a = h('input', { type: 'date', value: f.hasta, onchange: function () { f.hasta = a.value; alCambiar(false); } });
      caja.push(h('div', { class: 'campo chico' }, h('label', null, 'Desde'), d), h('div', { class: 'campo chico' }, h('label', null, 'Hasta'), a));
    }
    return caja;
  }

  /* ============================== casos ============================== */
  function casosOrdenados() {
    return S.datos.casos.slice().sort(function (a, b) { return fechaCaso(b).localeCompare(fechaCaso(a)) || b._fila - a._fila; });
  }
  function filtrarCasos() {
    const f = S.f;
    const q = f.texto.trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
    return casosOrdenados().filter(function (c) {
      if (!enPeriodo(c, f)) return false;
      if (f.hospital && v(c, 'Hospital que presenta') !== f.hospital) return false;
      if (f.territorio && diagnosticos(c).map(territorioDe).indexOf(f.territorio) < 0) return false;
      if (!q) return true;
      const texto = [c._id, v(c, 'Paciente'), v(c, 'Hospital que presenta'), v(c, 'Diagnóstico'), v(c, 'Médico que presenta'), v(c, 'Médico que atiende'), v(c, 'Estrategia'), v(c, 'Resolución')]
        .join(' ').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
      return q.split(/\s+/).every(function (p) { return texto.indexOf(p) >= 0; });
    });
  }
  function chipsCaso(c) {
    const rev = S.datos.revisiones[c._id];
    const wa = S.datos.whatsapp && S.datos.whatsapp[c._id];
    const chips = [];
    if (rev) chips.push(h('span', { class: 'chip azul' }, 'Mensaje revisado'));
    if (!v(c, 'Enlace Word')) chips.push(h('span', { class: 'chip gris' }, 'Sin Word'));
    if (wa) {
      const t = { enviado: ['ok', 'WhatsApp enviado'], pendiente: ['alerta', 'WhatsApp pendiente'], error: ['alerta', 'WhatsApp reintentando'], fallido: ['urg', 'WhatsApp falló'] }[wa.estado];
      if (t) chips.push(h('span', { class: 'chip ' + t[0] }, t[1]));
    }
    return chips;
  }
  function vistaCasos(cont) {
    const hospitales = Array.from(new Set(S.datos.casos.map(function (c) { return v(c, 'Hospital que presenta'); }).filter(String))).sort();
    const resultados = h('div', null);
    const repintar = function (todo) { if (todo) { pintar(); return; } S.limite = 100; pintarResultados(resultados); };
    const buscar = h('input', { type: 'search', id: 'buscar', placeholder: 'Nombre, ID, hospital, diagnóstico, médico…', value: S.f.texto,
      oninput: function () { S.f.texto = buscar.value; repintar(false); } });
    const hosp = h('select', { id: 'f-hosp', onchange: function () { S.f.hospital = hosp.value; repintar(false); } },
      h('option', { value: '' }, 'Todos'), hospitales.map(function (x) { return h('option', { value: x, selected: S.f.hospital === x }, hospCorto(x)); }));
    const terr = h('select', { id: 'f-terr', onchange: function () { S.f.territorio = terr.value; repintar(false); } },
      h('option', { value: '' }, 'Todas'), TERRITORIOS.map(function (x) { return h('option', { value: x, selected: S.f.territorio === x }, x); }));
    cont.appendChild(h('div', { class: 'cab' }, h('h2', null, 'Casos registrados'),
      h('span', { class: 'estado-form' }, S.datos.casos.length + ' en total · actualizado ' + fechaCorta(S.datos.hora))));
    cont.appendChild(h('div', { class: 'filtros' },
      h('div', { class: 'campo buscar' }, h('label', { for: 'buscar' }, 'Buscar'), buscar),
      controlPeriodo(S.f, repintar),
      h('div', { class: 'campo' }, h('label', { for: 'f-hosp' }, 'Hospital que presenta'), hosp),
      h('div', { class: 'campo chico' }, h('label', { for: 'f-terr' }, 'Topografía'), terr)));
    cont.appendChild(resultados);
    pintarResultados(resultados);
  }
  function pintarResultados(caja) {
    caja.textContent = '';
    const lista = filtrarCasos();
    const visibles = lista.slice(0, S.limite);
    const pie = h('div', { class: 'pie-tabla' },
      h('span', null, lista.length === S.datos.casos.length ? lista.length + ' casos' : lista.length + ' de ' + S.datos.casos.length + ' casos'),
      h('span', { class: 'acciones-ficha' },
        lista.length > S.limite ? h('button', { class: 'btn chico', onclick: function () { S.limite += 100; pintarResultados(caja); } }, 'Mostrar más') : null,
        lista.length ? h('button', { class: 'btn chico', onclick: function () { descargarCSV(lista); } }, 'Descargar Excel (CSV)') : null));
    if (!lista.length) {
      caja.appendChild(h('div', { class: 'tabla-caja' }, h('div', { class: 'vacio' }, 'No hay casos con estos filtros.'), pie));
      return;
    }
    const filas = visibles.map(function (c) {
      const edadSexo = [v(c, 'Edad') ? v(c, 'Edad') + ' a' : '', v(c, 'Sexo') ? v(c, 'Sexo').charAt(0) : ''].filter(String).join(' · ');
      return h('tr', { tabindex: '0', onclick: function () { location.hash = '#/caso/' + encodeURIComponent(c._id); },
        onkeydown: function (ev) { if (ev.key === 'Enter') location.hash = '#/caso/' + encodeURIComponent(c._id); } },
        h('td', { class: 'c-fecha nowrap', 'data-e': 'Llamada' }, fechaCorta(fechaCaso(c))),
        h('td', { class: 'c-pac pac' }, h('b', null, v(c, 'Paciente') || '(sin nombre)'), h('span', { class: 'tenue' }, [edadSexo, c._id].filter(String).join(' · ')),
          h('div', { class: 'chips' }, chipsCaso(c))),
        h('td', { class: 'c-proc', 'data-e': 'Desde' }, hospCorto(v(c, 'Hospital que presenta'))),
        h('td', { class: 'c-dx', 'data-e': 'Diagnóstico' }, diagnosticos(c).join(', ').replace(/IAMCEST /g, '') || h('span', { class: 'tenue' }, '—')),
        h('td', { class: 'c-est', 'data-e': 'Resolución' }, v(c, 'Resolución') || v(c, 'Estrategia') || h('span', { class: 'tenue' }, '—')));
    });
    caja.appendChild(h('div', { class: 'tabla-caja' }, h('div', { class: 'tabla-scroll' }, h('table', { class: 'censo' },
      h('thead', null, h('tr', null, ['Llamada', 'Paciente', 'Desde', 'Diagnóstico', 'Resolución'].map(function (t) { return h('th', null, t); }))),
      h('tbody', null, filas))), pie));
  }

  function descargarCSV(lista) {
    const cols = S.datos.columnas.slice();
    ['Mensaje para médico (vigente)', 'Mensaje para chat (vigente)', 'Mensajes revisados por'].forEach(function (x) { cols.push(x); });
    const esc = function (x) { const s = String(x === undefined || x === null ? '' : x); return /[;"\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
    const lineas = [cols.map(esc).join(';')];
    lista.forEach(function (c) {
      const m = mensajeDe(c, 'medico'), ch = mensajeDe(c, 'chat');
      const revisores = [m.rev, ch.rev].filter(Boolean).map(function (r) { return r.usuario + ' ' + r.fecha; }).join(' / ');
      lineas.push(S.datos.columnas.map(function (k) { return esc(c[k]); }).concat([esc(m.texto), esc(ch.texto), esc(revisores)]).join(';'));
    });
    const blob = new Blob(['﻿' + lineas.join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const a = h('a', { href: URL.createObjectURL(blob), download: 'codigo_infarto_casos_' + hoyLocal() + '.csv' });
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 5000);
  }

  /* ============================== mensajes ============================== */
  /* Copias de las plantillas del formulario (index.html → textoMensajePaciente y textoMensajeChat).
     Solo se usan para casos registrados antes de que el censo guardara los mensajes. */
  const DESTINO_CATE = 'Sala de Cateterismo HNES, por porton 1, sin pasar por Emergencias';
  const DESTINOS_EMERG = ['Unidad de Emergencia HNES y posterior ingreso a Servicio de Cardiologia',
    'Unidad de Emergencia HNES y posterior ingreso a Unidad de Cuidados Intensivos Coronarios'];
  function reconstruir(campo, c) {
    const destino = v(c, 'Destino'), resolucion = v(c, 'Resolución');
    if (campo === 'medico') {
      if (destino !== DESTINO_CATE && DESTINOS_EMERG.indexOf(destino) < 0) return '';
      let m = 'Su paciente ha sido aceptado para ' + resolucion + ', le comparto las indicaciones a seguir:\n\n' +
        '- Llenar el siguiente formulario con la información de su paciente:\nhttps://forms.gle/eRAWQZaQwkAWk5JV9\n' +
        '- Indicar al motorista de la ambulancia y al médico que acompañará a su paciente que se dirigen a ' + destino + '.\n' +
        '- El paciente debe venir acompañado por médico y personal de enfermería.\n' +
        '- Traer consentimiento informado impreso y firmado por el paciente o familiar responsable.\n' +
        '- Explicar adecuadamente al paciente el procedimiento al que será sometido.\n' +
        '- Un familiar responsable puede acompañar al paciente en la ambulancia si está disponible y es posible (no es obligatorio).\n' +
        '- Enviar RESUMEN MÉDICO por este medio.\n';
      m += destino === DESTINO_CATE
        ? '- No hacer referencia por el SIS. Hacerla solamente en físico y entregarla en sala de cateterismo.\n' +
          '- El paciente debe acudir rasurado de ambas ingles y ambas muñecas.\n' +
          '- Si el paciente tiene goteo de nitroglicerina, traer dos accesos venosos: uno N.º 18 y otro N.º 20.'
        : '- Hacer referencia en el SIS.\n- Si el paciente tiene goteo de nitroglicerina, traer dos accesos venosos: uno N.º 18 y otro N.º 20.';
      return m;
    }
    if (!v(c, 'Paciente') && !resolucion) return '';
    return 'Se ACEPTA paciente: ' + v(c, 'Paciente') + '\nPara: ' + resolucion + '\nDesde: ' + v(c, 'Hospital que presenta') + '\nA: ' + destino +
      '\n\nHora estimada de llegada: ' + v(c, 'Hora programada cateterismo') + '\n\nDiagnostico: ' + diagnosticos(c).join(', ') +
      '\n\nTransporte: ' + v(c, 'Transporte') + '\nMedico de contacto: ' + v(c, 'Médico que presenta') + ', Telefono de contacto: ' + v(c, 'Teléfono médico que presenta');
  }
  function mensajeDe(c, campo) {
    const rev = S.datos.revisiones[c._id] && S.datos.revisiones[c._id][campo];
    const original = v(c, MENSAJES[campo].columna);
    if (rev) return { texto: rev.texto, origen: 'revisado', rev: rev, original: original };
    if (original) return { texto: original, origen: 'formulario', original: original };
    const r = reconstruir(campo, c);
    return { texto: r, origen: r ? 'reconstruido' : 'vacio', original: '' };
  }

  function tarjetaMensaje(c, campo) {
    const m = mensajeDe(c, campo);
    const clave = c._id + '|' + campo;
    const caja = h('section', { class: 'mensaje' });
    const origen = {
      revisado: 'Revisado por ' + (m.rev && m.rev.usuario) + ' el ' + fechaCorta(m.rev && m.rev.fecha),
      formulario: 'Generado por el formulario',
      reconstruido: 'Reconstruido con los datos del censo (el caso es anterior al registro de mensajes; no incluye los comentarios extra)',
      vacio: 'Sin mensaje: el caso no tiene destino o resolución registrados.'
    }[m.origen];
    const numero = campo === 'medico' ? numeroWa(v(c, 'Teléfono médico que presenta')) : '';
    if (S.editando[clave] !== undefined) {
      const ta = h('textarea', { class: 'mensaje-edicion', rows: Math.min(22, Math.max(6, S.editando[clave].split('\n').length + 1)), value: S.editando[clave],
        oninput: function () { S.editando[clave] = ta.value; } });
      const guardar = h('button', { class: 'btn primario', onclick: async function () {
        guardar.disabled = true;
        try {
          const r = await api('mensaje.guardar', { id: c._id, campo: campo, texto: ta.value });
          (S.datos.revisiones[c._id] = S.datos.revisiones[c._id] || {})[campo] = r.revision;
          if (S.detalle[c._id]) S.detalle[c._id].historial.push(r.revision);
          delete S.editando[clave];
          tostada('Revisión guardada.');
          pintar();
        } catch (e) { tostada(e.message, { error: true }); guardar.disabled = false; }
      } }, 'Guardar revisión');
      caja.appendChild(h('div', { class: 'mensaje-cab' }, h('h3', null, MENSAJES[campo].titulo), h('span', { class: 'chip alerta' }, 'Editando')));
      caja.appendChild(ta);
      caja.appendChild(h('div', { class: 'acciones-ficha' }, guardar,
        h('button', { class: 'btn', onclick: function () { delete S.editando[clave]; pintar(); } }, 'Cancelar'),
        m.original && m.original !== ta.value ? h('button', { class: 'btn chico-link', onclick: function () { S.editando[clave] = m.original; pintar(); } }, 'Volver al texto del formulario') : null));
      caja.appendChild(h('p', { class: 'ayuda' }, 'El texto original del formulario no se borra: la revisión queda guardada aparte, con su nombre y la hora.'));
      return caja;
    }
    caja.appendChild(h('div', { class: 'mensaje-cab' }, h('h3', null, MENSAJES[campo].titulo),
      h('span', { class: 'chip ' + (m.origen === 'revisado' ? 'azul' : m.origen === 'formulario' ? 'gris' : 'alerta') },
        m.origen === 'revisado' ? 'Revisado' : m.origen === 'formulario' ? 'Original' : m.origen === 'reconstruido' ? 'Reconstruido' : 'Sin mensaje')));
    caja.appendChild(h('div', { class: 'mensaje-texto' }, m.texto || '—'));
    caja.appendChild(h('p', { class: 'mensaje-origen' }, origen));
    caja.appendChild(h('div', { class: 'acciones-ficha' },
      m.texto ? h('button', { class: 'btn', onclick: function () { copiar(m.texto, 'Mensaje'); } }, 'Copiar') : null,
      m.texto ? h('a', { class: 'btn wa', href: enlaceWa(numero, m.texto), target: '_blank', rel: 'noopener', title: numero ? 'Abre WhatsApp con el número del médico que presentó' : 'Abre WhatsApp para elegir el chat' },
        numero ? 'WhatsApp al médico' : 'Enviar por WhatsApp') : null,
      puedeEditar() ? h('button', { class: 'btn', onclick: function () { S.editando[clave] = m.texto || ''; pintar(); } }, m.texto ? 'Editar' : 'Escribir mensaje') : null));
    if (m.origen === 'revisado' && m.original) {
      caja.appendChild(h('details', { class: 'original' }, h('summary', null, 'Ver el texto original del formulario'), h('div', { class: 'mensaje-texto tenue' }, m.original)));
    }
    return caja;
  }

  /* ============================== ficha del caso ============================== */
  async function cargarDetalle(id) {
    try {
      S.detalle[id] = await api('caso.ver', { id: id });
      const r = ruta();
      if (r[0] === 'caso' && r[1] === id && !modalesAbiertos() && !escribiendo()) pintar();
    } catch (e) { if (e.code !== 'SESION') S.detalle[id] = { error: e.message, historial: [], whatsapp: [] }; }
  }
  async function descargarWord(c) {
    const listo = espera('Descargando el Word…');
    try {
      const r = await api('word.descargar', { id: c._id });
      const bytes = Uint8Array.from(atob(r.base64), function (ch) { return ch.charCodeAt(0); });
      const blob = new Blob([bytes], { type: r.tipo || 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' });
      // Nombre sin tildes ni signos: algunos navegadores de teléfono no respetan el nombre si los lleva
      const nombre = String(r.nombre || (c._id + '.docx')).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9 ._-]+/g, '').trim() || (c._id + '.docx');
      const a = h('a', { href: URL.createObjectURL(blob), download: nombre });
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(a.href); }, 10000);
      tostada('Word descargado.');
    } catch (e) { tostada(e.message, { error: true }); }
    listo();
  }
  function etiquetaCampo(k) {
    const t = TIEMPOS.filter(function (z) { return z.k === k; })[0];
    return t ? t.corto : k;
  }
  function valorFicha(c, k) {
    const x = v(c, k);
    if (!x) return '';
    if (/^Min /.test(k)) {
      const t = TIEMPOS.filter(function (z) { return z.k === k; })[0];
      const n = num(c, k);
      const fuera = n !== null && t && t.meta !== undefined && n > t.meta;
      return h('span', null, duracion(x), t && t.meta !== undefined && n !== null ? h('span', { class: 'meta-ind' + (fuera ? ' fuera' : ' dentro') }, fuera ? '▲ sobre la meta de ' + t.meta + ' min' : '✓ en meta') : null);
    }
    if (/^\d{4}-\d{2}-\d{2}/.test(x)) return fechaCorta(x);
    return x;
  }
  function vistaCaso(cont, id) {
    const c = S.datos.casos.filter(function (x) { return x._id === id; })[0];
    if (!c) {
      cont.appendChild(h('div', { class: 'aviso alerta' }, 'No se encontró el caso ', id, '. ', h('a', { href: '#/casos' }, 'Volver a los casos')));
      return;
    }
    if (!S.detalle[id]) cargarDetalle(id);
    const det = S.detalle[id];
    cont.classList.add('angosto');
    const enlace = v(c, 'Enlace Word');
    cont.appendChild(h('div', { class: 'volver no-imprimir' }, h('a', { href: '#/casos' }, '‹ Todos los casos')));
    cont.appendChild(h('div', { class: 'ficha-cab' },
      h('div', { class: 'crece' }, h('h2', null, v(c, 'Paciente') || '(sin nombre)'),
        h('div', { class: 'meta' },
          h('span', null, c._id), h('span', null, 'Llamada: ' + (fechaCorta(v(c, 'Fecha/hora llamada')) || '—')),
          h('span', null, 'Registrado: ' + (fechaCorta(v(c, 'Fecha de envío')) || '—'))),
        h('div', { class: 'chips' }, chipsCaso(c))),
      h('div', { class: 'acciones-ficha no-imprimir' },
        enlace ? h('button', { class: 'btn primario', onclick: function () { descargarWord(c); } }, 'Descargar Word') : h('span', { class: 'tenue' }, 'Este caso no tiene Word en Drive'),
        enlace ? h('a', { class: 'btn', href: enlace, target: '_blank', rel: 'noopener', title: 'Solo abre si su cuenta de Google tiene acceso a la carpeta' }, 'Abrir en Drive') : null,
        h('button', { class: 'btn', onclick: function () { window.print(); } }, 'Imprimir'))));

    cont.appendChild(h('h3', { class: 'seccion-t' }, 'Mensajes generados'));
    cont.appendChild(h('div', { class: 'mensajes' }, tarjetaMensaje(c, 'medico'), tarjetaMensaje(c, 'chat')));

    cont.appendChild(h('h3', { class: 'seccion-t' }, 'Datos del caso'));
    const usadas = new Set(NO_MOSTRAR);
    const fichas = GRUPOS.map(function (g) {
      const items = g[1].filter(function (k) { usadas.add(k); return v(c, k); });
      if (!items.length) return null;
      return h('section', { class: 'ficha' }, h('h3', null, g[0]), h('dl', { class: 'datos' },
        items.map(function (k) { return h('div', { class: /Antecedentes|Signos|Diagnóstico|Destino|Hospital|Transporte$/.test(k) ? 'ancho' : null }, h('dt', null, etiquetaCampo(k)), h('dd', null, valorFicha(c, k))); })));
    });
    const ant = S.datos.columnas.filter(function (k) { return /^Ant: /.test(k); });
    ant.forEach(function (k) { usadas.add(k); });
    const otros = S.datos.columnas.filter(function (k) { return !usadas.has(k) && v(c, k); });
    if (otros.length) {
      fichas.push(h('section', { class: 'ficha' }, h('h3', null, 'Otros datos'), h('dl', { class: 'datos' },
        otros.map(function (k) { return h('div', null, h('dt', null, k), h('dd', null, valorFicha(c, k))); }))));
    }
    cont.appendChild(h('div', { class: 'fichas' }, fichas));

    if (S.whatsapp.instalado) cont.appendChild(bloqueWhatsAppCaso(c, det));

    const hist = det && det.historial ? det.historial.slice().reverse() : null;
    cont.appendChild(h('section', { class: 'ficha historial' }, h('h3', null, 'Historial de revisiones de los mensajes'),
      !det ? h('p', { class: 'tenue' }, 'Cargando…') :
        det.error ? h('p', { class: 'tenue' }, det.error) :
          !hist.length ? h('p', { class: 'tenue' }, 'Los mensajes de este caso no se han modificado.') :
            h('ul', { class: 'lista-simple' }, hist.map(function (r) {
              return h('li', null, h('div', { class: 'crece' }, h('b', null, MENSAJES[r.campo] ? MENSAJES[r.campo].titulo : r.campo),
                h('div', { class: 'tenue' }, fechaCorta(r.fecha) + ' · ' + r.usuario),
                h('details', null, h('summary', null, 'Ver texto'), h('div', { class: 'mensaje-texto' }, r.texto))));
            }))));
  }
  function bloqueWhatsAppCaso(c, det) {
    const wa = S.datos.whatsapp && S.datos.whatsapp[c._id];
    const nombres = { enviado: 'Enviado', pendiente: 'Pendiente de envío', error: 'Con error, se reintentará', fallido: 'No se pudo enviar (3 intentos)' };
    return h('section', { class: 'ficha' }, h('h3', null, 'Envío automático por WhatsApp'),
      h('p', null, wa ? nombres[wa.estado] + (wa.fecha ? ' · ' + fechaCorta(wa.fecha) : '') + (wa.destino ? ' · ' + wa.destino : '') :
        S.whatsapp.activo ? 'Este caso es anterior a la activación del envío automático.' : 'El envío automático está desactivado.'),
      det && det.whatsapp && det.whatsapp.length ? h('ul', { class: 'lista-simple' }, det.whatsapp.slice().reverse().map(function (r) {
        return h('li', null, h('span', { class: 'crece' }, fechaCorta(r.fecha) + ' · ' + r.estado + (r.destino ? ' · ' + r.destino : '')), h('span', { class: 'tenue' }, r.detalle || r.usuario));
      })) : null,
      puedeEditar() && S.whatsapp.activo ? h('button', { class: 'btn', onclick: async function () {
        try {
          await api('wa.reenviar', { id: c._id });
          S.datos.whatsapp[c._id] = { estado: 'pendiente', fecha: '' };
          delete S.detalle[c._id];
          tostada('Quedó en cola para enviarse por WhatsApp.');
          pintar();
        } catch (e) { tostada(e.message, { error: true }); }
      } }, wa && wa.estado === 'enviado' ? 'Volver a enviar por WhatsApp' : 'Enviar por WhatsApp ahora') : null);
  }

  /* ============================== estadísticas ============================== */
  function barras(items, total, opciones) {
    const o = opciones || {};
    if (!items.length) return h('p', { class: 'tenue' }, 'Sin datos en el periodo.');
    const max = Math.max.apply(null, items.map(function (x) { return x.n; })) || 1;
    return h('div', { class: 'grafica' },
      h('div', { class: 'barras', role: 'img', 'aria-label': o.titulo || '' }, items.map(function (x) {
        const texto = x.etiqueta + ': ' + x.n + (total ? ' (' + pctTxt(x.n, total) + ')' : '');
        return h('div', { class: 'fila-barra', title: texto },
          h('span', { class: 'etq' }, x.etiqueta),
          h('span', { class: 'pista' }, h('span', { class: 'barra-dato', style: { width: (x.n ? Math.max(1.5, 100 * x.n / max) : 0) + '%' } })),
          h('span', { class: 'val' }, o.porcentaje ? pctTxt(x.n, total) : String(x.n)));
      })),
      h('details', { class: 'ver-tabla no-imprimir' }, h('summary', null, 'Ver tabla'),
        h('table', { class: 'tabla-datos' }, h('thead', null, h('tr', null, h('th', null, o.columna || 'Categoría'), h('th', null, 'n'), total ? h('th', null, '%') : null)),
          h('tbody', null, items.map(function (x) { return h('tr', null, h('td', null, x.etiqueta), h('td', null, String(x.n)), total ? h('td', null, pctTxt(x.n, total)) : null); })),
          total ? h('tfoot', null, h('tr', null, h('td', null, 'Base'), h('td', null, String(total)), h('td', null, ''))) : null)));
  }
  function columnas(items) {
    if (!items.length) return h('p', { class: 'tenue' }, 'Sin datos en el periodo.');
    const max = Math.max.apply(null, items.map(function (x) { return x.n; })) || 1;
    return h('div', { class: 'grafica' }, h('div', { class: 'columnas' }, items.map(function (x) {
      return h('div', { class: 'col', title: x.etiqueta + ': ' + x.n },
        h('span', { class: 'val' }, String(x.n)),
        h('span', { class: 'pista-v' }, h('span', { class: 'col-dato', style: { height: (x.n ? Math.max(2, 100 * x.n / max) : 0) + '%' } })),
        h('span', { class: 'etq' }, x.etiqueta));
    })),
    h('details', { class: 'ver-tabla no-imprimir' }, h('summary', null, 'Ver tabla'),
      h('table', { class: 'tabla-datos' }, h('tbody', null, items.map(function (x) { return h('tr', null, h('td', null, x.etiqueta), h('td', null, String(x.n))); })))));
  }
  function tarjeta(etiqueta, valor, nota) {
    return h('div', { class: 'cifra-tarjeta' }, h('span', { class: 'etq' }, etiqueta), h('span', { class: 'valor' }, valor), nota ? h('span', { class: 'nota' }, nota) : null);
  }
  function panel(titulo, sub, contenido, clase) {
    return h('section', { class: 'panel ' + (clase || '') }, h('h3', null, titulo), sub ? h('p', { class: 'sub' }, sub) : null, contenido);
  }
  function valoresTiempo(lista, k) {
    const vals = [];
    let fuera = 0;
    lista.forEach(function (c) {
      const n = num(c, k);
      if (n === null) return;
      if (n < 0 || n > MAX_MIN_VALIDO) { fuera++; return; }
      vals.push(n);
    });
    return { vals: ordenar(vals), fuera: fuera };
  }

  function vistaEstadisticas(cont) {
    const todos = S.datos.casos.filter(function (c) { return enPeriodo(c, S.fe); });
    const lista = S.fe.soloCest ? todos.filter(function (c) { return diagnosticos(c).some(function (d) { return territorioDe(d) !== 'IAM sin elevación del ST'; }); }) : todos;
    const n = lista.length;
    const r = rangoPeriodo(S.fe);
    const textoPeriodo = S.fe.periodo === 'todo' ? 'todos los casos registrados' : 'del ' + fechaLarga(r[0] === '0000-00-00' ? diaDe(fechaCaso(casosOrdenados().slice(-1)[0] || {})) || hoyLocal() : r[0]) + ' al ' + fechaLarga(r[1] === '9999-12-31' ? hoyLocal() : r[1]);
    const solo = h('label', { class: 'interruptor' }, h('input', { type: 'checkbox', checked: S.fe.soloCest, onchange: function (ev) { S.fe.soloCest = ev.target.checked; pintar(); } }), 'Solo casos con elevación del ST');

    cont.appendChild(h('div', { class: 'cab' }, h('h2', null, 'Estadísticas'),
      h('span', { class: 'acciones-ficha no-imprimir' }, h('button', { class: 'btn chico', onclick: function () { window.print(); } }, 'Imprimir'),
        n ? h('button', { class: 'btn chico', onclick: function () { descargarCSV(lista); } }, 'Descargar casos (CSV)') : null)));
    cont.appendChild(h('div', { class: 'filtros no-imprimir' }, controlPeriodo(S.fe, function () { pintar(); }), h('div', { class: 'campo' }, h('label', null, 'Filtro'), solo)));
    cont.appendChild(h('p', { class: 'periodo-texto' }, n + ' casos · ' + textoPeriodo + (S.fe.soloCest ? ' · solo IAMCEST' : '')));
    if (!n) { cont.appendChild(h('div', { class: 'vacio' }, 'No hay casos en este periodo.')); return; }

    /* --- resumen --- */
    const edades = ordenar(lista.map(function (c) { return num(c, 'Edad'); }).filter(function (x) { return x !== null && x > 0 && x < 120; }));
    const sexo = contar(lista, function (c) { return v(c, 'Sexo').toUpperCase(); });
    const hombres = (sexo.filter(function (x) { return x.etiqueta === 'MASCULINO'; })[0] || { n: 0 }).n;
    const conSexo = sexo.reduce(function (s, x) { return s + x.n; }, 0);
    const trombo = lista.filter(function (c) { const t = v(c, 'Trombolítico').toUpperCase(); return t && t !== 'NO SE TROMBOLIZO'; });
    const exito = trombo.filter(function (c) { return /^S/i.test(v(c, 'Trombólisis exitosa')); }).length;
    const exitoBase = trombo.filter(function (c) { return v(c, 'Trombólisis exitosa'); }).length;
    const ekg = valoresTiempo(lista, 'Min PCM → EKG').vals;
    cont.appendChild(h('div', { class: 'cifras' },
      tarjeta('Casos', String(n)),
      tarjeta('Edad (mediana)', edades.length ? Math.round(percentil(edades, 0.5)) + ' años' : '—', edades.length ? 'RIC ' + Math.round(percentil(edades, 0.25)) + '–' + Math.round(percentil(edades, 0.75)) : null),
      tarjeta('Hombres', pctTxt(hombres, conSexo), hombres + ' de ' + conSexo),
      tarjeta('Trombolizados', pctTxt(trombo.length, n), trombo.length + ' de ' + n),
      tarjeta('Trombólisis exitosa', pctTxt(exito, exitoBase), exitoBase ? exito + ' de ' + exitoBase : 'sin dato'),
      tarjeta('PCM → EKG (mediana)', ekg.length ? duracion(percentil(ekg, 0.5)) : '—', ekg.length ? 'meta ≤ ' + METAS.PCM_EKG + ' min' : null)));

    /* --- topografía --- */
    const conDx = lista.filter(function (c) { return diagnosticos(c).length; });
    const terr = contar(conDx, function (c) { return Array.from(new Set(diagnosticos(c).map(territorioDe))); });
    const dx = contar(conDx, function (c) { return diagnosticos(c); });
    cont.appendChild(h('h3', { class: 'seccion-t' }, 'Topografía del infarto'));
    cont.appendChild(h('div', { class: 'paneles' },
      panel('Por territorio', conDx.length + ' casos con diagnóstico. Un caso con varios territorios cuenta en cada uno; por eso los porcentajes pueden sumar más de 100 %.', barras(terr, conDx.length, { columna: 'Territorio', titulo: 'Casos por territorio' })),
      panel('Por diagnóstico registrado', 'Tal como se eligió en el formulario.', barras(dx.map(function (x) { return { etiqueta: x.etiqueta.replace(/^IAMCEST /, 'IAMCEST · '), n: x.n }; }), conDx.length, { columna: 'Diagnóstico' }))));

    /* --- epidemiología --- */
    const grupos = [['< 40', 0, 39], ['40–49', 40, 49], ['50–59', 50, 59], ['60–69', 60, 69], ['70–79', 70, 79], ['≥ 80', 80, 200]].map(function (g) {
      return { etiqueta: g[0], n: edades.filter(function (x) { return x >= g[1] && x <= g[2]; }).length };
    });
    const ant = S.datos.columnas.filter(function (k) { return /^Ant: /.test(k); }).map(function (k) {
      const base = lista.filter(function (c) { return v(c, k); });
      return { etiqueta: k.replace(/^Ant: /, ''), n: base.filter(function (c) { return /^S/i.test(v(c, k)); }).length, base: base.length };
    }).filter(function (x) { return x.base; }).sort(function (a, b) { return b.n - a.n; });
    const baseAnt = ant.length ? Math.max.apply(null, ant.map(function (x) { return x.base; })) : 0;
    const meses = contar(lista, function (c) { const d = diaDe(fechaCaso(c)); return d ? d.slice(0, 7) : ''; })
      .sort(function (a, b) { return a.etiqueta.localeCompare(b.etiqueta); })
      .map(function (x) { return { etiqueta: MES_CORTO[Number(x.etiqueta.slice(5, 7)) - 1] + ' ' + x.etiqueta.slice(2, 4), n: x.n }; });
    const horas = [['00:00–05:59', 0, 5], ['06:00–11:59', 6, 11], ['12:00–17:59', 12, 17], ['18:00–23:59', 18, 23]].map(function (g) {
      return { etiqueta: g[0], n: lista.filter(function (c) { const m = /\s(\d{2}):/.exec(v(c, 'Fecha/hora llamada')); return m && Number(m[1]) >= g[1] && Number(m[1]) <= g[2]; }).length };
    });
    const conHora = horas.reduce(function (s, x) { return s + x.n; }, 0);
    const hosp = contar(lista, function (c) { return hospCorto(v(c, 'Hospital que presenta')); });
    const killip = contar(lista, function (c) { return v(c, 'Killip-Kimball'); }).sort(function (a, b) { return a.etiqueta.localeCompare(b.etiqueta); });
    const conKillip = killip.reduce(function (s, x) { return s + x.n; }, 0);
    cont.appendChild(h('h3', { class: 'seccion-t' }, 'Epidemiología'));
    cont.appendChild(h('div', { class: 'paneles' },
      panel('Edad', edades.length ? 'Media ' + media(edades).toFixed(1) + (de(edades) !== null ? ' ± ' + de(edades).toFixed(1) : '') + ' años · rango ' + edades[0] + '–' + edades[edades.length - 1] + ' · ' + edades.length + ' con dato' : 'Sin datos de edad.',
        barras(grupos, edades.length, { columna: 'Grupo de edad' })),
      panel('Sexo', conSexo + ' casos con dato.', barras(sexo.map(function (x) { return { etiqueta: x.etiqueta.charAt(0) + x.etiqueta.slice(1).toLowerCase(), n: x.n }; }), conSexo, { columna: 'Sexo' })),
      panel('Antecedentes y factores de riesgo', ant.length ? 'Porcentaje de los casos que tienen registrados los antecedentes (' + baseAnt + ' casos).' : 'Los casos de este periodo no tienen antecedentes por separado.',
        barras(ant.map(function (x) { return { etiqueta: x.etiqueta, n: x.n }; }), baseAnt, { columna: 'Antecedente', porcentaje: true })),
      panel('Killip-Kimball al presentarse', conKillip + ' casos con dato.', barras(killip, conKillip, { columna: 'Clase' })),
      panel('Casos por mes', null, columnas(meses), 'ancho'),
      panel('Hora de la llamada', conHora + ' casos con hora registrada.', barras(horas, conHora, { columna: 'Franja horaria' })),
      panel('Hospital que presenta', hosp.length + ' hospitales.', barras(hosp, n, { columna: 'Hospital' }))));

    /* --- tiempos de calidad --- */
    cont.appendChild(h('h3', { class: 'seccion-t' }, 'Tiempos de calidad'));
    const filasT = TIEMPOS.map(function (t) {
      const r2 = valoresTiempo(lista, t.k), x = r2.vals;
      const enMeta = t.meta !== undefined ? x.filter(function (y) { return y <= t.meta; }).length : null;
      return h('tr', null, h('td', null, h('b', null, t.nombre)), h('td', null, String(x.length) + (r2.fuera ? ' (' + r2.fuera + ' fuera de rango)' : '')),
        h('td', { class: 'nowrap' }, x.length ? duracion(percentil(x, 0.5)) : '—'),
        h('td', { class: 'nowrap' }, x.length ? duracion(percentil(x, 0.25)) + ' – ' + duracion(percentil(x, 0.75)) : '—'),
        h('td', { class: 'nowrap' }, x.length ? duracion(x[0]) + ' – ' + duracion(x[x.length - 1]) : '—'),
        h('td', { class: 'nowrap' }, t.meta !== undefined ? '≤ ' + t.meta + ' min' : '—'),
        h('td', { class: 'nowrap' }, enMeta !== null && x.length ? pctTxt(enMeta, x.length) + ' (' + enMeta + ')' : '—'));
    });
    cont.appendChild(panel('Resumen', 'Mediana y rango intercuartílico (RIC). Se excluyen valores negativos o mayores de 7 días (errores de captura). Las metas se cambian en config.js.',
      h('div', { class: 'tabla-scroll' }, h('table', { class: 'tabla-datos ancha' },
        h('thead', null, h('tr', null, ['Intervalo', 'Casos con dato', 'Mediana', 'RIC', 'Mín – máx', 'Meta', 'En meta'].map(function (z) { return h('th', null, z); }))),
        h('tbody', null, filasT)))));
    cont.appendChild(h('div', { class: 'paneles' }, TIEMPOS.map(function (t) {
      const x = valoresTiempo(lista, t.k).vals;
      const cortes = t.bandas;
      const items = cortes.map(function (b, i) {
        const desde = i ? cortes[i - 1] : null;
        return { etiqueta: desde === null ? '≤ ' + etiquetaMin(b) + (t.meta === b ? ' (meta)' : '') : etiquetaMin(desde) + ' – ' + etiquetaMin(b), n: x.filter(function (y) { return (desde === null || y > desde) && y <= b; }).length };
      });
      items.push({ etiqueta: '> ' + etiquetaMin(cortes[cortes.length - 1]), n: x.filter(function (y) { return y > cortes[cortes.length - 1]; }).length });
      return panel(t.nombre, x.length + ' casos con dato.', barras(items, x.length, { columna: 'Tiempo' }));
    })));
    const porHosp = contar(lista, function (c) { return v(c, 'Hospital que presenta'); }).map(function (x) {
      const de_ = lista.filter(function (c) { return v(c, 'Hospital que presenta') === x.etiqueta; });
      const med = function (k) { const y = valoresTiempo(de_, k).vals; return y.length ? duracion(percentil(y, 0.5)) + ' (' + y.length + ')' : '—'; };
      const tr = de_.filter(function (c) { const t = v(c, 'Trombolítico').toUpperCase(); return t && t !== 'NO SE TROMBOLIZO'; }).length;
      return h('tr', null, h('td', null, hospCorto(x.etiqueta)), h('td', null, String(x.n)), h('td', { class: 'nowrap' }, med('Min dolor → PCM')),
        h('td', { class: 'nowrap' }, med('Min PCM → EKG')), h('td', { class: 'nowrap' }, med('Min PCM → trombólisis')), h('td', { class: 'nowrap' }, pctTxt(tr, x.n)));
    });
    cont.appendChild(panel('Tiempos por hospital que presenta', 'Mediana (número de casos con dato). Ayuda a ver dónde se concentran los retrasos.',
      h('div', { class: 'tabla-scroll' }, h('table', { class: 'tabla-datos ancha' },
        h('thead', null, h('tr', null, ['Hospital', 'Casos', 'Dolor → PCM', 'PCM → EKG', 'PCM → trombólisis', 'Trombolizados'].map(function (z) { return h('th', null, z); }))),
        h('tbody', null, porHosp)))));

    /* --- manejo --- */
    const est = contar(lista, function (c) { return v(c, 'Estrategia'); });
    const tro = contar(lista, function (c) { return v(c, 'Trombolítico'); });
    const exi = contar(trombo, function (c) { return v(c, 'Trombólisis exitosa'); });
    const res = contar(lista, function (c) { return v(c, 'Resolución'); });
    const des = contar(lista, function (c) { return v(c, 'Destino').replace(/ HNES.*$/i, '').replace(/, por porton 1.*$/i, ''); });
    const suma = function (a) { return a.reduce(function (s, x) { return s + x.n; }, 0); };
    cont.appendChild(h('h3', { class: 'seccion-t' }, 'Manejo y resolución'));
    cont.appendChild(h('div', { class: 'paneles' },
      panel('Estrategia', suma(est) + ' casos con dato.', barras(est, suma(est), { columna: 'Estrategia' })),
      panel('Trombolítico', suma(tro) + ' casos con dato.', barras(tro, suma(tro), { columna: 'Trombolítico' })),
      panel('Trombólisis exitosa', 'Entre los trombolizados con dato (' + suma(exi) + ').', barras(exi, suma(exi), { columna: 'Exitosa' })),
      panel('Resolución', suma(res) + ' casos con dato.', barras(res, suma(res), { columna: 'Resolución' })),
      panel('Destino', suma(des) + ' casos con dato.', barras(des, suma(des), { columna: 'Destino' }))));

    /* --- calidad del dato --- */
    const clave = ['Edad', 'Sexo', 'Diagnóstico', 'Inicio del dolor', 'Llegada a centro asistencial (PCM)', 'Hora EKG', 'Killip-Kimball', 'Estrategia', 'Resolución', 'Destino'];
    const comp = clave.filter(function (k) { return S.datos.columnas.indexOf(k) >= 0; }).map(function (k) {
      return { etiqueta: k, n: lista.filter(function (c) { return v(c, k); }).length };
    });
    cont.appendChild(h('h3', { class: 'seccion-t' }, 'Calidad del registro'));
    cont.appendChild(panel('Campos completos', 'Porcentaje de casos del periodo con el dato registrado.', barras(comp, n, { columna: 'Campo', porcentaje: true })));
  }

  /* ============================== administración ============================== */
  function vistaAdmin(cont, sub) {
    const pest = function (id, texto) { return h('a', { class: 'rapido', href: '#/admin/' + id, 'aria-pressed': String(sub === id) }, texto); };
    cont.appendChild(h('div', { class: 'cab' }, h('h2', null, 'Administración')));
    cont.appendChild(h('div', { class: 'rapidos' }, MARCO ? null : pest('usuarios', 'Usuarios'), pest('bitacora', 'Bitácora de accesos'), S.whatsapp.instalado ? pest('whatsapp', 'WhatsApp') : null));
    if (sub === 'bitacora') return vistaBitacora(cont);
    if (sub === 'whatsapp' && S.whatsapp.instalado) return vistaWhatsApp(cont);
    if (MARCO) return vistaBitacora(cont);   // los usuarios se administran en SIC
    vistaUsuarios(cont);
  }
  function vistaUsuarios(cont) {
    if (!S.usuarios) {
      cont.appendChild(h('div', { class: 'vacio' }, h('div', { class: 'giro' })));
      api('usuarios.listar').then(function (r) { S.usuarios = r; pintar(); }, function (e) { tostada(e.message, { error: true }); });
      return;
    }
    cont.appendChild(h('div', { class: 'acciones-ficha', style: { marginBottom: '12px' } }, h('button', { class: 'btn primario', onclick: function () { modalUsuario(null); } }, '+ Nuevo usuario')));
    cont.appendChild(h('div', { class: 'tabla-caja' }, h('div', { class: 'tabla-scroll' }, h('table', { class: 'censo' },
      h('thead', null, h('tr', null, ['Usuario', 'Nombre', 'Rol', 'Estado', 'Último ingreso'].map(function (t) { return h('th', null, t); }))),
      h('tbody', null, S.usuarios.map(function (u) {
        return h('tr', { onclick: function () { modalUsuario(u); } },
          h('td', { class: 'c-pac' }, h('b', null, u.usuario)), h('td', { 'data-e': 'Nombre' }, u.nombre), h('td', { 'data-e': 'Rol' }, ROLES[u.rol] || u.rol),
          h('td', { 'data-e': 'Estado' }, u.activo ? (u.debe_cambiar ? h('span', { class: 'chip alerta' }, 'Contraseña temporal') : h('span', { class: 'chip ok' }, 'Activo')) : h('span', { class: 'chip gris' }, 'Desactivado')),
          h('td', { class: 'nowrap', 'data-e': 'Último ingreso' }, fechaCorta(u.ultimo) || '—'));
      }))))));
    cont.appendChild(h('div', { class: 'aviso info' }, h('strong', null, 'Roles'),
      'Administrador: todo, incluidos usuarios y bitácora. Edición: consulta, revisa y corrige los mensajes, descarga los Word. Consulta: ve casos y estadísticas y descarga los Word, sin modificar.'));
  }
  function mostrarClaveTemporal(usuario, clave) {
    abrirModal(function (cerrar) {
      return [h('div', { class: 'modal-cab' }, h('h2', null, 'Contraseña temporal')),
        h('div', { class: 'modal-cuerpo' },
          h('p', null, 'Entregue estos datos a la persona. Al entrar, el sistema le pedirá crear su propia contraseña. Esta contraseña no se volverá a mostrar.'),
          h('div', { class: 'clave-temporal' }, h('div', null, 'Usuario: ', h('b', null, usuario)), h('div', null, 'Contraseña: ', h('b', null, clave))),
          h('div', { class: 'acciones-ficha derecha' },
            h('button', { class: 'btn', onclick: function () { copiar('Código Infarto · Consulta\n' + location.href.split('#')[0] + '\nUsuario: ' + usuario + '\nContraseña temporal: ' + clave, 'Datos de acceso'); } }, 'Copiar'),
            h('button', { class: 'btn primario', onclick: cerrar }, 'Listo')))];
    }, { chico: true, fijo: true });
  }
  function modalUsuario(u) {
    const nuevo = !u;
    const usuario = h('input', { type: 'text', id: 'mu-usuario', value: u ? u.usuario : '', disabled: !nuevo, autocapitalize: 'none', spellcheck: 'false', placeholder: 'ej. jperez' });
    const nombre = h('input', { type: 'text', id: 'mu-nombre', value: u ? u.nombre : '' });
    const rol = h('select', { id: 'mu-rol' }, Object.keys(ROLES).map(function (k) { return h('option', { value: k, selected: (u ? u.rol : 'consulta') === k }, ROLES[k]); }));
    const activo = h('input', { type: 'checkbox', checked: u ? u.activo : true });
    const aviso = h('div', { class: 'aviso error', style: { display: 'none' } });
    abrirModal(function (cerrar) {
      const guardar = h('button', { class: 'btn primario', onclick: async function () {
        guardar.disabled = true; aviso.style.display = 'none';
        try {
          const r = await api('usuario.guardar', { nuevo: nuevo, usuario: usuario.value.trim().toLowerCase(), nombre: nombre.value, rol: rol.value, activo: activo.checked });
          S.usuarios = null; cerrar(); pintar();
          if (r.clave_temporal) mostrarClaveTemporal(r.usuario, r.clave_temporal); else tostada('Usuario actualizado.');
        } catch (e) { aviso.textContent = e.message; aviso.style.display = 'block'; guardar.disabled = false; }
      } }, nuevo ? 'Crear usuario' : 'Guardar cambios');
      return [h('div', { class: 'modal-cab' }, h('h2', null, nuevo ? 'Nuevo usuario' : 'Usuario ' + u.usuario)),
        h('div', { class: 'modal-cuerpo' },
          h('div', { class: 'campo' }, h('label', { for: 'mu-usuario' }, 'Usuario'), usuario, nuevo ? h('div', { class: 'ayuda' }, 'Minúsculas, sin espacios ni tildes. Si la persona ya usa otras plataformas, use el mismo usuario.') : null),
          h('div', { class: 'campo' }, h('label', { for: 'mu-nombre' }, 'Nombre completo'), nombre),
          h('div', { class: 'campo' }, h('label', { for: 'mu-rol' }, 'Rol'), rol),
          h('label', { class: 'interruptor' }, activo, 'Usuario activo'),
          aviso,
          h('div', { class: 'acciones-ficha derecha', style: { marginTop: '14px' } },
            !nuevo ? h('button', { class: 'btn', onclick: async function () {
              if (!(await confirmar('Restablecer contraseña', 'Se creará una contraseña temporal para ' + u.usuario + '. Sus sesiones abiertas se cerrarán.', 'Restablecer'))) return;
              try { const r = await api('usuario.restablecer', { usuario: u.usuario }); cerrar(); S.usuarios = null; pintar(); mostrarClaveTemporal(r.usuario, r.clave_temporal); }
              catch (e) { tostada(e.message, { error: true }); }
            } }, 'Restablecer contraseña') : null,
            h('button', { class: 'btn', onclick: cerrar }, 'Cancelar'), guardar))];
    }, { chico: true });
  }
  function vistaBitacora(cont) {
    if (!S.bitacora) {
      cont.appendChild(h('div', { class: 'vacio' }, h('div', { class: 'giro' })));
      api('bitacora.listar', { limite: 1000 }).then(function (r) { S.bitacora = r; pintar(); }, function (e) { tostada(e.message, { error: true }); });
      return;
    }
    const caja = h('div', null);
    const filtro = h('input', { type: 'search', placeholder: 'Filtrar por usuario, acción o caso…', oninput: function () { dibujar(); } });
    const dibujar = function () {
      const q = filtro.value.trim().toLowerCase();
      const filas = S.bitacora.filter(function (b) { return !q || (b.usuario + ' ' + b.accion + ' ' + b.detalle).toLowerCase().indexOf(q) >= 0; }).slice(0, 400);
      caja.textContent = '';
      caja.appendChild(h('div', { class: 'tabla-caja' }, h('div', { class: 'tabla-scroll' }, h('table', { class: 'censo sin-clic' },
        h('thead', null, h('tr', null, ['Fecha', 'Usuario', 'Acción', 'Detalle'].map(function (t) { return h('th', null, t); }))),
        h('tbody', null, filas.map(function (b) {
          return h('tr', null, h('td', { class: 'nowrap', 'data-e': 'Fecha' }, fechaCorta(b.fecha) + b.fecha.slice(16)), h('td', { 'data-e': 'Usuario' }, b.usuario),
            h('td', { 'data-e': 'Acción' }, b.accion), h('td', { 'data-e': 'Detalle' }, b.detalle));
        })))), h('div', { class: 'pie-tabla' }, h('span', null, 'Últimos ' + S.bitacora.length + ' registros. La bitácora completa está en la pestaña "Bitácora" de la hoja.'))));
    };
    cont.appendChild(h('div', { class: 'filtros' }, h('div', { class: 'campo buscar' }, filtro),
      h('button', { class: 'btn', onclick: function () { S.bitacora = null; pintar(); } }, '↻ Actualizar')));
    cont.appendChild(caja);
    dibujar();
  }
  function hace(fh) {
    const m = /^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2})/.exec(fh || '');
    if (!m) return '';
    const min = Math.round((Date.now() - new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]).getTime()) / 60000);
    return min < 1 ? 'hace menos de un minuto' : min < 120 ? 'hace ' + min + ' min' : 'hace ' + duracion(min);
  }
  function vistaWhatsApp(cont) {
    if (!S.waEstado) {
      cont.appendChild(h('div', { class: 'vacio' }, h('div', { class: 'giro' })));
      api('wa.estado').then(function (r) { S.waEstado = r; pintar(); }, function (e) { tostada(e.message, { error: true }); });
      return;
    }
    const w = S.waEstado;
    const modo = { bot: ['Programa', 'en la computadora del servicio'], callmebot: ['CallMeBot', 'solo texto'] }[w.modo] || ['Desactivado', null];
    const prog = w.programa;
    let minutos = null;
    if (prog && prog.latido) { const m = /^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2})/.exec(prog.latido); if (m) minutos = (Date.now() - new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]).getTime()) / 60000; }
    cont.appendChild(h('div', { class: 'cifras' },
      tarjeta('Forma de envío', modo[0], modo[1]),
      tarjeta('Pendientes', String(w.pendientes)),
      tarjeta('Fallidos', String(w.fallidos), w.fallidos ? 'reenvíelos desde el caso' : null),
      prog ? tarjeta('Programa', minutos !== null && minutos < 10 ? 'Conectado' : 'Sin señal', prog.latido ? 'última señal ' + hace(prog.latido) + (prog.estado ? ' · ' + prog.estado : '') : 'nunca se ha conectado') : null));
    if (prog && (minutos === null || minutos >= 10)) cont.appendChild(h('div', { class: 'aviso alerta' }, h('strong', null, 'El programa de WhatsApp no está respondiendo'),
      'Revise que la computadora del servicio esté encendida, con internet y con el programa abierto. Los casos esperan en cola y se enviarán cuando vuelva.'));
    cont.appendChild(h('p', { class: 'tenue' }, (w.desde ? 'Se envían los casos registrados desde ' + fechaCorta(w.desde) + '. ' : '') +
      (w.con_nombre ? 'El mensaje incluye el nombre del paciente.' : 'El mensaje NO incluye el nombre del paciente (solo iniciales).') +
      (prog && prog.destino ? ' Destino: ' + prog.destino + '.' : '') + (w.callmebot ? ' Número: ' + w.callmebot.telefono + '.' : '')));
    cont.appendChild(h('div', { class: 'tabla-caja' }, h('div', { class: 'tabla-scroll' }, h('table', { class: 'censo' },
      h('thead', null, h('tr', null, ['Fecha', 'Caso', 'Estado', 'Destino', 'Detalle'].map(function (t) { return h('th', null, t); }))),
      h('tbody', null, w.registro.length ? w.registro.map(function (r) {
        return h('tr', { onclick: function () { location.hash = '#/caso/' + encodeURIComponent(r.id); } },
          h('td', { class: 'nowrap', 'data-e': 'Fecha' }, fechaCorta(r.fecha)), h('td', { class: 'c-pac' }, h('b', null, r.paciente || r.id), h('span', { class: 'tenue' }, r.id)),
          h('td', { 'data-e': 'Estado' }, r.estado), h('td', { 'data-e': 'Destino' }, r.destino), h('td', { 'data-e': 'Detalle' }, r.detalle || r.usuario));
      }) : h('tr', null, h('td', { colspan: '5', class: 'vacio' }, 'Todavía no se ha enviado nada.'))))),
    h('div', { class: 'pie-tabla' }, h('span', null, 'Últimos 60 movimientos.'), h('button', { class: 'btn chico', onclick: function () { S.waEstado = null; pintar(); } }, '↻ Actualizar'))));
  }

  /* ============================== arranque ============================== */
  window.addEventListener('hashchange', function () {
    cerrarModales();
    pintar();
    window.scrollTo(0, 0);
  });
  document.addEventListener('visibilitychange', function () { if (!document.hidden && S.token && S.datos) sincronizar(true); });
  if (!MARCO && 'serviceWorker' in navigator && location.protocol !== 'file:') {
    window.addEventListener('load', function () { navigator.serviceWorker.register('sw.js').catch(function () { /* sin modo sin conexión */ }); });
  }
  setInterval(function () { if (!document.hidden && S.token && S.datos && !modalesAbiertos()) sincronizar(true); }, 180000);

  /* ---- Entrada directa desde SIC (inicio de sesión único) ----
     SIC abre esta app con #pase=…: el pase se borra de la dirección al instante y se canjea por una sesión normal. */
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
      S.token = r.token; S.usuario = r.usuario; guardarToken(r.token);
      return iniciar();
    }, function (e) {
      S.token = ''; S.usuario = null;
      pintarAcceso('No se pudo entrar directamente desde SIC: ' + e.message + ' Ingrese con su usuario y contraseña de este módulo.');
    });
  } else arrancar();

  function arrancar() {
    S.token = leerToken();
    if (S.token) { $app.textContent = ''; $app.appendChild(h('p', { class: 'cargando-inicial' }, 'Cargando…')); iniciar(); } else pintarAcceso();
  }
})();
