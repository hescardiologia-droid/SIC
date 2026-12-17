/* SIC · Sistema Integrado Cardiológico — puerta de entrada única. Versión 2.1
   Aquí se inicia sesión una sola vez, se crean los usuarios y se decide a qué módulos entra cada persona y con qué rol.
   Los módulos viven en la carpeta modulos/ de este mismo repositorio y se abren sin volver a pedir contraseña; los formularios
   públicos, en formularios/. Cada uno conserva su hoja y su Apps Script. SIC no maneja datos de pacientes ni compara
   las contraseñas anteriores de los módulos: cada persona solo necesita su usuario de SIC.
   En el dispositivo se recuerdan la sesión (12 horas como máximo), los accesos (30 minutos) y la lista de módulos. */
(function () {
  'use strict';

  const CFG = window.APP_CONFIG || {};
  const $app = document.getElementById('app');
  const $capas = document.getElementById('capas');
  const LLAVE_TOKEN = 'sic_sesion';
  const LLAVE_ULTIMO = 'sic_ultimo_usuario';
  const LLAVE_ABRIR = 'sic_abrir_en';
  const LLAVE_ACCESOS = 'sic_accesos';   // los usa compartido/marco.js dentro de cada módulo
  const LLAVE_INICIO = 'sic_inicio';     // último inicio: SIC lo muestra de inmediato mientras se actualiza
  const TIPOS = [['plataforma', 'Plataforma (con usuarios)'], ['formulario', 'Formulario (público)'], ['enlace', 'Enlace (sin usuario)']];
  const TIPO_CORTO = { plataforma: 'Plataforma', formulario: 'Formulario', enlace: 'Enlace' };

  const S = { token: '', usuario: null, modulos: [], llaves: [], cargando: false, error: '', ultimaCarga: 0, admin: null, bitacora: null, filtro: '' };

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
  function leer(k) { try { return localStorage.getItem(k) || ''; } catch (e) { return ''; } }
  function guardar(k, v) { try { if (v) localStorage.setItem(k, v); else localStorage.removeItem(k); } catch (e) { /* sin almacenamiento */ } }
  function esAdmin() { return S.usuario && S.usuario.es_admin; }
  function fechaHora(fh) { const p = String(fh || '').split(' '); const f = (p[0] || '').split('-'); return f.length === 3 ? f[2] + '/' + f[1] + '/' + f[0] + (p[1] ? ' ' + p[1].slice(0, 5) : '') : String(fh || ''); }
  /** "Dra. Jessica Mercedes" → "Dra. Jessica"; "Katy Gil" → "Katy". */
  function nombreCorto(n) {
    const p = String(n || '').trim().split(/\s+/);
    return p.length > 1 && /^(dr|dra|lic|licda|licdo|ing|enf)\.?$/i.test(p[0]) ? p[0] + ' ' + p[1] : p[0];
  }
  function nombreRol(clave) { const r = ((S.admin && S.admin.roles) || []).filter(function (x) { return x.clave === clave; })[0]; return r ? r.nombre : clave; }

  async function api(action, datos) {
    if (!CFG.API_URL || /PEGAR_AQUI/.test(CFG.API_URL)) {
      const e0 = new Error('SIC aún no está conectado. Falta pegar la dirección de la API en el archivo config.js.');
      e0.code = 'CONFIG';
      throw e0;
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
      const e2 = new Error(j.error || 'Ocurrió un error.');
      e2.code = j.code;
      if (j.code === 'SESION' && S.token) cerrarSesion(j.error, false);
      if (j.code === 'CAMBIAR_CLAVE' && S.usuario && !S.usuario.debe_cambiar) { S.usuario.debe_cambiar = true; pintar(); }
      throw e2;
    }
    return j.data;
  }

  /* ============================== avisos y modales ============================== */
  let tostadaActual = null;
  function tostada(texto, opciones) {
    const o = opciones || {};
    if (tostadaActual) tostadaActual.remove();
    const t = h('div', { class: 'tostada' + (o.error ? ' error' : ''), role: 'status' }, h('span', null, texto));
    document.body.appendChild(t);
    tostadaActual = t;
    setTimeout(function () { t.remove(); }, o.largo ? 8000 : 4500);
  }
  function modalesAbiertos() { return $capas.children.length > 0; }
  function abrirModal(contenido, opciones) {
    const o = opciones || {};
    const velo = h('div', { class: 'velo', role: 'dialog', 'aria-modal': 'true' });
    let cerrado = false;
    const cerrar = function () {
      if (cerrado) return;
      cerrado = true;
      velo.remove(); document.removeEventListener('keydown', tecla);
      if (!modalesAbiertos()) document.body.style.overflow = '';
      if (o.alCerrar) o.alCerrar();
    };
    const tecla = function (ev) { if (ev.key === 'Escape' && $capas.lastChild === velo) cerrar(); };
    velo.addEventListener('mousedown', function (ev) { if (ev.target === velo) cerrar(); });
    document.addEventListener('keydown', tecla);
    velo.appendChild(typeof contenido === 'function' ? contenido(cerrar) : contenido);
    $capas.appendChild(velo);
    document.body.style.overflow = 'hidden';
    const foco = velo.querySelector('[data-foco]') || velo.querySelector('input, select, button');
    if (foco) foco.focus({ preventScroll: true });
    return cerrar;
  }
  function modal(titulo, cuerpo, ancho) {
    return abrirModal(function (cerrar) {
      return h('div', { class: 'modal' + (ancho ? ' mediano' : ' chico') },
        h('div', { class: 'modal-cab' }, h('h2', null, titulo), h('button', { class: 'btn chico x', onclick: cerrar, 'aria-label': 'Cerrar' }, '✕')),
        h('div', { class: 'modal-cuerpo' }, cuerpo(cerrar)));
    });
  }
  function preguntar(titulo, texto, siTexto, claseSi) {
    return new Promise(function (resolver) {
      let respondido = false;
      abrirModal(function (cerrar) {
        const fin = function (v) { if (respondido) return; respondido = true; cerrar(); resolver(v); };
        return h('div', { class: 'modal chico' },
          h('div', { class: 'modal-cab' }, h('h2', null, titulo)),
          h('div', { class: 'modal-cuerpo' }, (Array.isArray(texto) ? texto : [texto]).map(function (x) { return h('p', { class: 'parrafo' }, x); }),
            h('div', { class: 'botones-col' },
              h('button', { class: 'btn ' + (claseSi || 'primario'), onclick: function () { fin(true); } }, siTexto),
              h('button', { class: 'btn', 'data-foco': true, onclick: function () { fin(false); } }, 'Cancelar'))));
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

  /** Copia al portapapeles; si el navegador no lo permite, muestra el texto para copiarlo a mano. */
  async function copiar(texto, etiqueta) {
    let ok = false;
    try { await navigator.clipboard.writeText(texto); ok = true; } catch (e) {
      const t = h('textarea', { style: 'position:fixed;top:-200px;opacity:0', readonly: true });
      t.value = texto;
      document.body.appendChild(t);
      t.select();
      try { ok = document.execCommand('copy'); } catch (e2) { ok = false; }
      t.remove();
    }
    if (ok) { tostada((etiqueta || 'Enlace') + ' copiado.'); return; }
    modal('Copiar', function () {
      const area = h('textarea', { class: 'copiar-manual', readonly: true, 'data-foco': true });
      area.value = texto;
      setTimeout(function () { area.select(); }, 30);
      return [h('p', { class: 'parrafo' }, 'Su navegador no permitió copiar automáticamente. Seleccione el texto y cópielo:'), area];
    });
  }

  /* ============================== sesión ============================== */
  /** Borra en este dispositivo las sesiones guardadas de las plataformas (todas comparten el mismo dominio). */
  function cerrarPlataformasDelDispositivo() { (S.llaves || []).forEach(function (k) { guardar(k, ''); }); }

  function cerrarSesion(mensaje, global) {
    if (global) cerrarPlataformasDelDispositivo();
    S.token = ''; S.usuario = null; S.modulos = []; S.admin = null; S.bitacora = null; S.error = '';
    guardar(LLAVE_TOKEN, ''); guardar(LLAVE_ACCESOS, ''); guardar(LLAVE_INICIO, '');
    $capas.textContent = '';
    document.body.style.overflow = '';
    pintarAcceso(mensaje);
  }

  function pintarAcceso(mensaje) {
    $app.textContent = '';
    const err = cajaError();
    const usuario = h('input', { id: 'in-usuario', type: 'text', autocomplete: 'username', autocapitalize: 'none', spellcheck: 'false' });
    const clave = h('input', { id: 'in-clave', type: 'password', autocomplete: 'current-password' });
    const btn = h('button', { class: 'btn primario ancho', type: 'submit' }, 'Ingresar');
    $app.appendChild(h('div', { class: 'acceso' }, h('form', { class: 'caja', onsubmit: async function (ev) {
      ev.preventDefault();
      err.textContent = '';
      try {
        btn.disabled = true;
        btn.textContent = 'Entrando…';
        const r = await api('login', { usuario: usuario.value, clave: clave.value });
        entrar(r);
      } catch (e) {
        btn.disabled = false;
        btn.textContent = 'Ingresar';
        mostrarError(err, e);
      }
    } },
      h('img', { src: 'icons/icon-192.png', alt: '' }),
      h('h1', null, 'SIC'),
      h('p', { class: 'sub' }, 'Sistema Integrado Cardiológico'),
      mensaje ? h('div', { class: 'aviso alerta' }, mensaje) : null,
      h('div', { class: 'campo' }, h('label', { for: 'in-usuario' }, 'Usuario'), usuario),
      h('div', { class: 'campo' }, h('label', { for: 'in-clave' }, 'Contraseña'), clave),
      err, btn,
      h('p', { class: 'pie-acceso' }, 'Un solo ingreso para los módulos del Servicio de Cardiología. Acceso exclusivo del personal autorizado; toda acción queda registrada.'))));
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
        const r = await conBoton(btn, function () { return api('clave.cambiar', { actual: actual.value, nueva: nueva.value }); });
        S.usuario.debe_cambiar = false;
        if (r.inicio) aplicarInicio(r.inicio);
        tostada('Contraseña actualizada.');
        alTerminar();
      } catch (e) { mostrarError(err, e); }
    } },
      obligado ? h('div', { class: 'aviso info' }, 'Por seguridad, cree su propia contraseña antes de continuar.') : null,
      h('div', { class: 'campo' }, h('label', { for: 'cl-actual' }, obligado ? 'Contraseña temporal' : 'Contraseña actual'), actual),
      h('div', { class: 'campo' }, h('label', { for: 'cl-nueva' }, 'Contraseña nueva (mínimo 8 caracteres)'), nueva),
      h('div', { class: 'campo' }, h('label', { for: 'cl-repite' }, 'Repita la contraseña nueva'), repite),
      err, btn);
  }

  function menuCuenta() {
    modal(S.usuario.nombre, function (cerrar) {
      const global = h('input', { type: 'checkbox', id: 'mc-global', checked: true });
      const abrirEn = selector([['nueva', 'Una pestaña nueva'], ['misma', 'Esta misma pestaña']], leer(LLAVE_ABRIR) || 'nueva',
        { id: 'mc-abrir', onchange: function () { guardar(LLAVE_ABRIR, abrirEn.value); } });
      return [h('p', { class: 'parrafo tenue' }, 'Usuario: ' + S.usuario.usuario + ' · ' + S.usuario.rol_nombre),
        h('div', { class: 'botones-col' },
          h('button', { class: 'btn', onclick: function () { cerrar(); modal('Cambiar contraseña', function (c2) { return formularioClave(function () { c2(); pintar(); }, false); }); } }, 'Cambiar contraseña')),
        h('div', { class: 'campo', style: 'margin-top:16px' }, h('label', { for: 'mc-abrir' }, 'Abrir los formularios y enlaces en'), abrirEn),
        h('hr'),
        h('label', { class: 'casilla' }, global, h('span', null, 'Cerrar también las plataformas con ingreso propio abiertas en este dispositivo')),
        h('button', { class: 'btn peligro ancho', onclick: function () {
          const g = global.checked;
          api('salir', { global: g }).catch(function () { /* se cierra igual */ });
          cerrarSesion('Sesión cerrada.', g);
        } }, 'Cerrar sesión')];
    });
  }

  /* ============================== datos ============================== */
  function leerJSON(k) { try { return JSON.parse(leer(k) || 'null'); } catch (e) { return null; } }

  /** Guarda lo que manda el servidor: usuario, módulos y accesos firmados (los usan los módulos). */
  function aplicarInicio(r) {
    S.usuario = r.usuario;
    S.modulos = r.modulos || [];
    S.llaves = r.llaves || [];
    S.error = '';
    S.ultimaCarga = Date.now();
    if (r.accesos) {
      const a = {};
      Object.keys(r.accesos).forEach(function (k) { const x = r.accesos[k]; a[k] = { t: x.t, c: x.c, hasta: Date.now() + x.seg * 1000 }; });
      guardar(LLAVE_ACCESOS, JSON.stringify(a));
    }
    guardar(LLAVE_INICIO, JSON.stringify({ usuario: S.usuario, modulos: S.modulos, llaves: S.llaves }));
  }

  async function cargar(silencioso) {
    if (S.cargando || !S.token) return;
    S.cargando = true;
    if (!silencioso) pintar();
    try { aplicarInicio(await api('inicio')); } catch (e) { if (e.code !== 'SESION') S.error = e.message; }
    S.cargando = false;
    if (S.token && !(silencioso && (modalesAbiertos() || ruta()[0] === 'admin'))) pintar();
  }

  /** Después de escribir la contraseña: el servidor ya mandó todo, no hace falta otra llamada para mostrar el inicio. */
  function entrar(r) {
    S.token = r.token;
    S.usuario = r.usuario;
    guardar(LLAVE_TOKEN, r.token);
    // En una computadora compartida: si entra otra persona, se cierran las sesiones de plataformas del usuario anterior.
    const otra = leer(LLAVE_ULTIMO) && leer(LLAVE_ULTIMO) !== r.usuario.usuario;
    guardar(LLAVE_ULTIMO, r.usuario.usuario);
    if (!r.inicio) { cargar(); return; }          // servidor de la versión 1
    aplicarInicio(r.inicio);
    if (otra) cerrarPlataformasDelDispositivo();
    if (!S.usuario.debe_cambiar && volverAlModulo()) return;
    pintar();
  }

  /** Si la sesión terminó dentro de un módulo, al ingresar se regresa a él (solo a módulos propios que la persona tiene). */
  function volverAlModulo() {
    let destino = '';
    try { destino = sessionStorage.getItem('sic_volver') || ''; sessionStorage.removeItem('sic_volver'); } catch (e) { /* sin almacenamiento */ }
    const m = S.modulos.filter(function (x) { return x.estado === 'integrado' && x.carpeta && (destino === x.carpeta || destino.indexOf(x.carpeta + '#') === 0); })[0];
    if (!m) return false;
    location.assign(new URL(destino, raiz()).href);
    return true;
  }

  /** Al abrir SIC con la sesión vigente: muestra lo último que se vio y actualiza por detrás. */
  function iniciar() {
    const previo = leerJSON(LLAVE_INICIO);
    if (previo && previo.usuario) { S.usuario = previo.usuario; S.modulos = previo.modulos || []; S.llaves = previo.llaves || []; pintar(); }
    return cargar(!!S.usuario);
  }

  /* ============================== abrir módulos ============================== */
  function abrirEnNuevaPestana() { return (leer(LLAVE_ABRIR) || 'nueva') === 'nueva'; }

  function ir(url) {
    url = conBarra(url);
    if (abrirEnNuevaPestana()) {
      const w = window.open(url, '_blank');
      if (w) { try { w.opener = null; } catch (e) { /* nada */ } return; }
    }
    location.assign(url);   // pestañas emergentes bloqueadas o preferencia "esta misma pestaña"
  }

  function raiz() { return new URL('./', location.href.split(/[?#]/)[0]).href; }
  /** Dentro de SIC si tiene carpeta; si no, su dirección de siempre. */
  function direccionDe(m) { return m.carpeta && (m.tipo !== 'plataforma' || m.estado === 'integrado') ? new URL(m.carpeta, raiz()).href : m.url; }

  /** Deja constancia de la entrada en la bitácora, sin hacer esperar a la persona. */
  function anotarEntrada(m) {
    fetch(CFG.API_URL, { method: 'POST', keepalive: true, headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ action: 'modulo.abrir', token: S.token, modulo: m.id }) }).catch(function () { /* no impide entrar */ });
  }

  /* ============================== marco general ============================== */
  function ruta() { return location.hash.replace(/^#\/?/, '').split('/'); }

  function barra(titulo, sub, conVolver) {
    return h('header', { class: 'barra' }, h('div', { class: 'barra-int' },
      conVolver ? h('a', { class: 'btn-barra', href: '#/' }, '‹ Inicio') : h('img', { class: 'logo', src: 'icons/icon-192.png', alt: '' }),
      h('h1', null, titulo, sub ? h('small', null, sub) : null),
      h('button', { class: 'btn-barra', title: 'Actualizar', onclick: function () { S.admin = S.bitacora = null; S.adminError = ''; cargar(); } }, '↻', h('span', { class: 'txt' }, S.cargando ? ' Actualizando…' : ' Actualizar')),
      h('button', { class: 'btn-barra', onclick: menuCuenta, 'aria-label': 'Mi cuenta' }, S.usuario ? S.usuario.usuario : '')));
  }

  function pintar() {
    if (!S.usuario) {
      if (!S.token) { pintarAcceso(); return; }
      $app.textContent = '';
      if (S.cargando || !S.error) { $app.appendChild(h('p', { class: 'cargando-inicial' }, 'Cargando…')); return; }
      $app.appendChild(h('div', { class: 'acceso' }, h('div', { class: 'caja' },
        h('img', { src: 'icons/icon-192.png', alt: '' }), h('h1', null, 'SIC'),
        h('div', { class: 'aviso error' }, S.error),
        h('button', { class: 'btn primario ancho', onclick: function () { iniciar(); } }, 'Reintentar'),
        h('button', { class: 'btn ancho', style: 'margin-top:10px', onclick: function () { cerrarSesion('', false); } }, 'Ingresar con otro usuario'))));
      return;
    }
    const y = window.scrollY;
    $app.textContent = '';
    if (S.usuario.debe_cambiar) {
      $app.appendChild(h('div', { class: 'acceso' }, h('div', { class: 'caja' },
        h('img', { src: 'icons/icon-192.png', alt: '' }), h('h1', null, 'Cree su contraseña'),
        h('p', { class: 'sub' }, S.usuario.nombre),
        formularioClave(function () { pintar(); }, true),
        h('button', { class: 'btn ancho', style: 'margin-top:10px', onclick: function () { cerrarSesion('Sesión cerrada.', false); } }, 'Salir'))));
      return;
    }
    const r = ruta();
    if (r[0] === 'formularios') vistaFormularios();
    else if (r[0] === 'admin' && esAdmin()) vistaAdmin(r[1] || 'usuarios');
    else vistaInicio();
    window.scrollTo(0, y);
  }

  /* ============================== íconos de cada plataforma ==============================
     Se toman directamente de la app de cada módulo: primero de su manifest.webmanifest (el ícono que la
     propia app declara) y, si no tiene, de las rutas de costumbre. Si no hay ícono, la tarjeta queda con letras. */
  const RUTAS_ICONO = ['icons/icon-512.png', 'icon-512.png', 'img/icon-512.png', 'icons/icon-192.png'];
  const LLAVE_ICONOS = 'sic_iconos';
  const iconos = {};

  /** Carpeta de la app: ".../ekg-ce" y ".../ekg-ce/#/x" → ".../ekg-ce/"; ".../app/index.html" → ".../app/". */
  function baseDe(url) {
    const u = String(url || '').split('#')[0].split('?')[0];
    const ultimo = u.slice(u.lastIndexOf('/') + 1);
    if (!ultimo) return u;
    if (u.split('/').length <= 3) return u + '/';   // solo el dominio
    return ultimo.indexOf('.') >= 0 ? u.slice(0, u.lastIndexOf('/') + 1) : u + '/';
  }

  /** Dirección con la barra final que espera GitHub Pages (".../ekg-ce#x" → ".../ekg-ce/#x"). */
  function conBarra(url) {
    const m = /^(https?:\/\/[^?#]*?)([?#].*)?$/.exec(String(url || ''));
    if (!m) return url;
    const ultimo = m[1].slice(m[1].lastIndexOf('/') + 1);
    return ultimo && ultimo.indexOf('.') < 0 && m[1].split('/').length > 3 ? m[1] + '/' + (m[2] || '') : url;
  }

  function cargaImagen(ruta) {
    return new Promise(function (ok, no) { const img = new Image(); img.onload = function () { ok(ruta); }; img.onerror = no; img.src = ruta; });
  }

  /** El ícono "any" más cercano a 512 px que declara el manifest de la app. */
  function iconoDelManifest(base) {
    return fetch(base + 'manifest.webmanifest', { cache: 'no-cache' }).then(function (r) {
      if (!r.ok) throw new Error('sin manifest');
      return r.json();
    }).then(function (m) {
      const lista = (m.icons || []).filter(function (i) { return i.src && !/maskable|monochrome/.test(i.purpose || '') || /any/.test(i.purpose || ''); });
      const tam = function (i) { return Math.max.apply(null, String(i.sizes || '0').split(/\s+/).map(function (x) { return parseInt(x, 10) || 0; })); };
      lista.sort(function (a, b) { return Math.abs(tam(a) - 512) - Math.abs(tam(b) - 512); });
      if (!lista.length) throw new Error('sin íconos');
      return new URL(lista[0].src, base + 'manifest.webmanifest').href;
    });
  }

  function recordados() { try { return JSON.parse(leer(LLAVE_ICONOS) || '{}'); } catch (e) { return {}; } }
  function recordar(base, ruta) {
    const r = recordados();
    r[base] = { r: ruta, t: Date.now() };
    guardar(LLAVE_ICONOS, JSON.stringify(r));
  }

  /** Ícono que el administrador sube a SIC (carpeta iconos/, con el ID del módulo), para módulos sin ícono propio. */
  function iconoPropio(id) { return id ? new URL('iconos/' + encodeURIComponent(id) + '.png', location.href).href : ''; }

  /**
   * m: { url, id }. Busca el ícono de la propia app y, si no tiene, iconos/<id>.png en SIC. Solo se busca dentro de
   * apps del mismo sitio que SIC: a un servidor de la red del hospital (p. ej. Orthanc) no se le piden imágenes.
   */
  function buscarIcono(m) {
    const base = baseDe(m.url);
    const clave = base + '|' + (m.id || '');
    if (iconos[clave]) return iconos[clave];
    const mismoSitio = base.indexOf(location.origin + '/') === 0;
    const buscar = function () {
      let i = 0;
      const probar = function () {
        if (!mismoSitio || i >= RUTAS_ICONO.length) return Promise.reject();
        return cargaImagen(base + RUTAS_ICONO[i++]).catch(probar);
      };
      const propio = iconoPropio(m.id);
      const deSIC = base.indexOf(raiz() + 'modulos/') === 0;   // sin manifest propio: sus íconos están en las rutas de costumbre
      return (mismoSitio && !deSIC ? iconoDelManifest(base).then(cargaImagen) : Promise.reject())
        .catch(probar)
        .catch(function () { return propio ? cargaImagen(propio) : ''; })
        .catch(function () { return ''; })
        .then(function (ruta) { recordar(clave, ruta); return ruta; });
    };
    const previo = recordados()[clave];
    // Lo encontrado se recuerda un día en este equipo (si no encontró nada, una hora), para no buscarlo en cada visita.
    const vigente = previo && Date.now() - previo.t < (previo.r ? 86400000 : 3600000);
    iconos[clave] = vigente ? (previo.r ? cargaImagen(previo.r).catch(buscar) : Promise.resolve('')) : buscar();
    return iconos[clave];
  }
  function fondoCss(rutas) { return rutas.map(function (r) { return 'url("' + r.replace(/["\\]/g, encodeURIComponent) + '")'; }).join(', '); }

  /** Color de fondo del ícono (lo leen los bordes), para que la mitad de la tarjeta quede del color de la plataforma. */
  const colores = {};
  function colorDe(ruta) {
    if (!colores[ruta]) {
      colores[ruta] = new Promise(function (resolver) {
        const img = new Image();
        img.onload = function () {
          try {
            const lienzo = document.createElement('canvas');
            lienzo.width = lienzo.height = 32;
            const ctx = lienzo.getContext('2d');
            ctx.drawImage(img, 0, 0, 32, 32);
            const muestras = [[16, 2], [2, 16], [29, 16]].map(function (p) { return ctx.getImageData(p[0], p[1], 1, 1).data; })
              .filter(function (v) { return v[3] > 220; });
            const parecido = function (a, b) { return Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]) < 40; };
            const c = muestras.filter(function (a) { return muestras.filter(function (b) { return parecido(a, b); }).length >= 2; })[0];
            resolver(c ? 'rgb(' + c[0] + ',' + c[1] + ',' + c[2] + ')' : '');
          } catch (e) { resolver(''); }   // ícono de otro dominio: sin color de fondo
        };
        img.onerror = function () { resolver(''); };
        img.src = ruta;
      });
    }
    return colores[ruta];
  }

  /** Mitad de la tarjeta, cortada en diagonal, con el logo de la plataforma desvaneciéndose hacia el centro. */
  function arte(mods) {
    const img = h('span', { class: 'arte-img' });
    const capa = h('span', { class: 'arte', 'aria-hidden': 'true' }, img);
    capa.insertAdjacentHTML('beforeend', '<svg class="arte-linea" viewBox="0 0 100 100" preserveAspectRatio="none"><line x1="34" y1="-2" x2="0" y2="102"/></svg>');
    Promise.all(mods.map(buscarIcono)).then(function (rutas) {
      rutas = rutas.filter(String);
      if (!rutas.length) return;
      img.style.backgroundImage = fondoCss(rutas);
      const mostrar = function () {
        capa.classList.add('lista', 'n' + Math.min(rutas.length, 3));
        if (capa.parentNode) capa.parentNode.classList.add('con-arte');
      };
      if (rutas.length > 1) { mostrar(); return; }
      colorDe(rutas[0]).then(function (color) {
        if (color) { img.style.backgroundColor = color; capa.classList.add('relleno'); }
        mostrar();
      });
    });
    return capa;
  }

  /** Cambia las letras de un .ico por el ícono real de la plataforma, si existe. */
  function icoReal(el, m) {
    buscarIcono(m).then(function (ruta) {
      if (!ruta) return;
      el.style.backgroundImage = fondoCss([ruta]);
      el.classList.add('con-img');
    });
    return el;
  }

  /* ============================== inicio ============================== */
  function tarjetaModulo(m) {
    const integrado = m.estado === 'integrado';
    const chip = m.tipo !== 'plataforma' ? h('span', { class: 'chip gris' }, 'Acceso libre')
      : integrado ? h('span', { class: 'chip ok' }, m.rol_nombre || 'Abrir')
        : h('span', { class: 'chip alerta' }, 'Con su propio ingreso');
    const contenido = [arte([{ url: direccionDe(m), id: m.id }]),
      h('div', { class: 'fila-mod' }, h('span', { class: 'ico t-' + m.tipo }, m.icono || m.nombre.slice(0, 2))),
      h('span', { class: 'nombre' }, m.nombre),
      m.descripcion ? h('span', { class: 'nota' }, m.descripcion) : null,
      h('span', { class: 'pie-mod' }, chip)];
    // Dentro de SIC: es un enlace normal a su carpeta, se abre en la misma pestaña y sin espera.
    if (integrado) return h('a', { class: 'modulo', href: direccionDe(m), onclick: function () { anotarEntrada(m); } }, contenido);
    return h('button', { class: 'modulo', onclick: function () { ir(direccionDe(m)); },
      title: m.tipo === 'plataforma' ? 'Todavía no está dentro de SIC: se abre aparte' : 'Se abre sin usuario' }, contenido);
  }

  function vistaInicio() {
    const plataformas = S.modulos.filter(function (m) { return m.tipo !== 'formulario'; });
    const formularios = S.modulos.filter(function (m) { return m.tipo === 'formulario'; });
    const pendientes = S.modulos.filter(function (m) { return m.tipo === 'plataforma' && m.estado !== 'integrado'; });
    const c = h('main', { class: 'contenido' },
      h('div', { class: 'saludo' }, h('h2', null, 'Hola, ' + nombreCorto(S.usuario.nombre || S.usuario.usuario)),
        h('span', null, S.usuario.rol_nombre)),
      S.error ? h('div', { class: 'aviso error' }, S.error) : null,
      S.cargando && !S.modulos.length ? h('div', { class: 'cargando-inicial' }, h('div', { class: 'giro' }), 'Cargando sus módulos…') : null);
    if (pendientes.length && esAdmin() && !S.cargando) {
      c.appendChild(h('div', { class: 'aviso info con-boton' },
        h('span', null, 'Falta conectar con SIC: ' + pendientes.map(function (m) { return m.nombre; }).join(', ') + '. ', h('span', { class: 'tenue' }, 'Solo usted ve este aviso.')),
        h('a', { class: 'btn chico', href: '#/admin/modulos' }, 'Conectar')));
    }
    if (!S.cargando && !S.modulos.length && !S.error) {
      c.appendChild(h('div', { class: 'aviso alerta' }, 'Aún no tiene módulos asignados. Solicite acceso al administrador.'));
    }
    const rejilla = h('div', { class: 'modulos' });
    plataformas.forEach(function (m) { rejilla.appendChild(tarjetaModulo(m)); });
    if (formularios.length) {
      rejilla.appendChild(h('a', { class: 'modulo', href: '#/formularios' },
        arte(formularios.slice(0, 3).map(function (f) { return { url: direccionDe(f), id: f.id }; })),
        h('div', { class: 'fila-mod' }, h('span', { class: 'ico t-formulario' }, 'FO')),
        h('span', { class: 'nombre' }, 'Formularios'),
        h('span', { class: 'nota' }, 'Solicitudes de estudio: abrir o copiar el enlace para compartir'),
        h('span', { class: 'pie-mod' }, h('span', { class: 'chip azul' }, formularios.length + (formularios.length === 1 ? ' formulario' : ' formularios')))));
    }
    if (esAdmin()) {
      rejilla.appendChild(h('a', { class: 'modulo oscuro', href: '#/admin' },
        arte([{ url: location.href, id: '' }]),
        h('div', { class: 'fila-mod' }, h('span', { class: 'ico' }, 'AD')),
        h('span', { class: 'nombre' }, 'Administración'),
        h('span', { class: 'nota' }, 'Usuarios, contraseñas, módulos y permisos de SIC'),
        h('span', { class: 'pie-mod' }, h('span', { class: 'chip claro' }, 'Solo administrador'))));
    }
    if (rejilla.children.length) c.appendChild(rejilla);
    $app.appendChild(barra('SIC', 'Sistema Integrado Cardiológico'));
    $app.appendChild(c);
  }

  /* ============================== formularios ============================== */
  function vistaFormularios() {
    const forms = S.modulos.filter(function (m) { return m.tipo === 'formulario'; });
    const puedeCompartir = typeof navigator.share === 'function';
    const c = h('main', { class: 'contenido angosto' },
      h('div', { class: 'cab' }, h('h2', null, 'Formularios'),
        forms.length > 1 ? h('button', { class: 'btn', onclick: function () {
          copiar(forms.map(function (f) { return f.nombre + ':\n' + direccionDe(f); }).join('\n\n'), 'Enlaces');
        } }, 'Copiar todos los enlaces') : null),
      h('p', { class: 'sub-vista' }, 'Comparta el enlace con quien necesite solicitar un estudio: los formularios no piden usuario ni contraseña.'));
    if (!forms.length) c.appendChild(h('div', { class: 'aviso alerta' }, 'No tiene formularios asignados.'));
    forms.forEach(function (f) {
      const url = direccionDe(f);
      c.appendChild(h('section', { class: 'form-tarjeta' },
        icoReal(h('span', { class: 'ico t-formulario' }, f.icono || f.nombre.slice(0, 2)), { url: url, id: f.id }),
        h('div', { class: 'form-info' }, h('h3', null, f.nombre), f.descripcion ? h('p', null, f.descripcion) : null,
          h('code', { class: 'enlace' }, url)),
        h('div', { class: 'acciones-ficha' },
          h('button', { class: 'btn primario', onclick: function () { copiar(url); } }, 'Copiar enlace'),
          puedeCompartir ? h('button', { class: 'btn', onclick: function () {
            navigator.share({ title: f.nombre, text: f.nombre, url: url }).catch(function () { /* cancelado */ });
          } }, 'Compartir') : null,
          h('a', { class: 'btn', href: url, target: '_blank', rel: 'noopener' }, 'Abrir'))));
    });
    $app.appendChild(barra('Formularios', 'SIC', true));
    $app.appendChild(c);
  }

  /* ============================== administración ============================== */
  async function cargarAdmin(forzar) {
    if (S.admin && !forzar) return;
    try { S.admin = await api('admin.datos'); S.adminError = ''; } catch (e) { S.adminError = e.message; }
    pintar();
  }

  function vistaAdmin(pestana) {
    const pestanas = [['usuarios', 'Usuarios'], ['modulos', 'Módulos'], ['permisos', 'Permisos por rol'], ['bitacora', 'Bitácora']];
    const c = h('main', { class: 'contenido' },
      h('div', { class: 'cab' }, h('h2', null, 'Administración')),
      h('nav', { class: 'rapidos', 'aria-label': 'Secciones' }, pestanas.map(function (p) {
        return h('a', { class: 'rapido', href: '#/admin/' + p[0], 'aria-pressed': String(p[0] === pestana) }, p[1]);
      })));
    $app.appendChild(barra('Administración', 'SIC', true));
    $app.appendChild(c);
    if (S.adminError) { c.appendChild(h('div', { class: 'aviso error' }, S.adminError)); return; }
    if (!S.admin) { c.appendChild(h('div', { class: 'cargando-inicial' }, h('div', { class: 'giro' }), 'Cargando…')); cargarAdmin(); return; }
    if (pestana === 'modulos') adminModulos(c);
    else if (pestana === 'permisos') adminPermisos(c);
    else if (pestana === 'bitacora') adminBitacora(c);
    else adminUsuarios(c);
  }

  function rolesNoAdmin() { return S.admin.roles.filter(function (r) { return r.clave !== 'admin'; }); }

  /** Accesos que le tocan a un rol de SIC: { idModulo: { rol } } */
  function accesosSegunRol(rol) {
    const out = {};
    S.admin.modulos.forEach(function (m) {
      if (!m.activo) return;
      const r = rol === 'admin' ? m.roles_modulo[0].clave : m.defecto[rol];
      if (r) out[m.id] = { rol: r, medico: '' };
    });
    return out;
  }

  function textoModulos(u) {
    if (u.rol === 'admin') return 'Todos';
    const n = Object.keys(u.accesos).length;
    return (u.personalizado ? 'Propios · ' : 'Según rol · ') + n;
  }

  /* ----- Usuarios ----- */
  function adminUsuarios(c) {
    const busca = h('input', { type: 'search', placeholder: 'Buscar por nombre o usuario', value: S.filtro, oninput: function () { S.filtro = busca.value; pintarTabla(); } });
    const cuerpo = h('tbody');
    c.appendChild(h('div', { class: 'filtros' },
      h('div', { class: 'campo buscar' }, busca),
      h('button', { class: 'btn primario', onclick: function () { editarUsuario(null); } }, '+ Nuevo usuario'),
      h('button', { class: 'btn suave', onclick: importarUsuarios }, 'Traer usuarios de las plataformas')));
    c.appendChild(h('div', { class: 'tabla-caja' }, h('div', { class: 'tabla-scroll' }, h('table', { class: 'censo' },
      h('thead', null, h('tr', null, ['Usuario', 'Nombre', 'Rol', 'Módulos', 'Estado', 'Último ingreso'].map(function (t) { return h('th', null, t); }))),
      cuerpo))));
    function pintarTabla() {
      cuerpo.textContent = '';
      const f = norm(S.filtro);
      S.admin.usuarios.filter(function (u) { return !f || norm(u.usuario + ' ' + u.nombre).indexOf(f) >= 0; }).forEach(function (u) {
        cuerpo.appendChild(h('tr', { class: u.activo ? '' : 'anulada', onclick: function () { editarUsuario(u); } },
          h('td', { 'data-e': 'Usuario' }, h('b', null, u.usuario)),
          h('td', { 'data-e': 'Nombre' }, u.nombre),
          h('td', { 'data-e': 'Rol' }, nombreRol(u.rol)),
          h('td', { 'data-e': 'Módulos' }, textoModulos(u)),
          h('td', { 'data-e': 'Estado' }, !u.activo ? h('span', { class: 'chip gris' }, 'Desactivado') : u.debe ? h('span', { class: 'chip alerta' }, 'Clave temporal') : h('span', { class: 'chip ok' }, 'Activo')),
          h('td', { 'data-e': 'Último ingreso', class: 'nowrap' }, fechaHora(u.ultimo) || '—')));
      });
      if (!cuerpo.children.length) cuerpo.appendChild(h('tr', null, h('td', { colspan: 6, class: 'tenue' }, 'Sin resultados.')));
    }
    pintarTabla();
  }

  function mostrarTemporal(usuario, temporal, titulo) {
    modal(titulo, function () {
      return [h('p', { class: 'parrafo' }, 'Entregue estos datos a la persona. Se le pedirá crear su propia contraseña al ingresar. Esta contraseña no se volverá a mostrar.'),
        h('div', { class: 'credencial' }, h('div', null, h('small', null, 'Usuario'), h('b', null, usuario)), h('div', null, h('small', null, 'Contraseña temporal'), h('b', null, temporal))),
        h('div', { class: 'botones-col' },
          h('button', { class: 'btn primario', 'data-foco': true, onclick: function () {
            copiar('SIC · ' + location.origin + location.pathname + '\nUsuario: ' + usuario + '\nContraseña temporal: ' + temporal, 'Acceso');
          } }, 'Copiar acceso para enviar'))];
    });
  }

  /** Lista de módulos con el rol de la persona en cada uno. valor() → { idModulo: { rol, medico } } */
  function selectorAccesos(accesos, deshabilitado) {
    const caja = h('div', { class: 'lista-accesos' });
    const filas = [];
    [['plataforma', 'Módulos'], ['enlace', 'Enlaces'], ['formulario', 'Formularios']].forEach(function (g) {
      const mods = S.admin.modulos.filter(function (m) { return m.tipo === g[0]; });
      if (!mods.length) return;
      caja.appendChild(h('b', { class: 'grupo-accesos' }, g[1]));
      mods.forEach(function (m) {
        const sel = selector([['', 'Sin acceso']].concat(m.roles_modulo.map(function (r) { return [r.clave, r.nombre]; })), '', { 'aria-label': 'Rol en ' + m.nombre, 'data-mod': m.id });
        const medico = m.pide_medico ? h('input', { type: 'text', list: 'medicos-agenda', placeholder: 'Médico de la agenda (obligatorio para ver sus citas)', 'aria-label': 'Médico vinculado en ' + m.nombre, onfocus: function () { cargarMedicos(m); } }) : null;
        const f = h('div', { class: 'fila-acceso' }, h('span', null, m.nombre + (m.activo ? '' : ' (inactivo)')), sel, medico);
        const ver = function () { f.classList.toggle('con', !!sel.value); if (medico) medico.style.display = sel.value === 'medico' ? '' : 'none'; };
        sel.addEventListener('change', ver);
        filas.push({ m: m, sel: sel, medico: medico, ver: ver });
        caja.appendChild(f);
      });
    });
    caja.marcar = function (a, desh) {
      filas.forEach(function (x) {
        const v = a[x.m.id];
        x.sel.value = v ? v.rol : '';
        x.sel.disabled = desh;
        if (x.medico) { x.medico.value = v ? v.medico || '' : ''; x.medico.disabled = desh; }
        x.ver();
      });
    };
    caja.habilitar = function () { filas.forEach(function (x) { x.sel.disabled = false; if (x.medico) x.medico.disabled = false; }); };
    caja.valor = function () {
      const out = {};
      filas.forEach(function (x) { if (x.sel.value) out[x.m.id] = { rol: x.sel.value, medico: x.medico && x.sel.value === 'medico' ? x.medico.value : '' }; });
      return out;
    };
    caja.marcar(accesos, deshabilitado);
    return caja;
  }

  /** Lista de médicos de la agenda de Jornadas: se pide una vez, al escribir el médico de una persona. */
  function cargarMedicos(m) {
    if (document.getElementById('medicos-agenda')) return;
    const lista = h('datalist', { id: 'medicos-agenda' });
    document.body.appendChild(lista);
    api('modulo.medicos', { id: m.id }).then(function (r) { r.medicos.forEach(function (x) { lista.appendChild(h('option', { value: x })); }); })
      .catch(function () { lista.remove(); /* se escribe a mano */ });
  }

  function editarUsuario(u) {
    const nuevo = !u;
    modal(nuevo ? 'Nuevo usuario' : u.nombre, function (cerrar) {
      const err = cajaError();
      const usuario = h('input', { id: 'eu-usuario', type: 'text', value: nuevo ? '' : u.usuario, disabled: !nuevo, autocapitalize: 'none', spellcheck: 'false', 'data-foco': nuevo });
      const nombre = h('input', { id: 'eu-nombre', type: 'text', value: nuevo ? '' : u.nombre });
      const rol = selector(S.admin.roles.map(function (r) { return [r.clave, r.nombre]; }), nuevo ? 'cardiologo' : u.rol, { id: 'eu-rol' });
      const activo = h('input', { type: 'checkbox', id: 'eu-activo', checked: nuevo || u.activo });
      const personal = !nuevo && u.personalizado;
      const modo = selector([['rol', 'Según su rol en SIC'], ['elegir', 'Elegir para esta persona']], personal ? 'elegir' : 'rol', { id: 'eu-modo' });
      const lista = selectorAccesos(personal ? u.accesos : accesosSegunRol(nuevo ? 'cardiologo' : u.rol), !personal);
      const notaAdmin = h('div', { class: 'aviso info' }, 'El administrador de SIC entra a todos los módulos como administrador.');
      const actualizar = function () {
        const esAdm = rol.value === 'admin';
        notaAdmin.style.display = esAdm ? '' : 'none';
        modo.parentNode.style.display = lista.style.display = esAdm ? 'none' : '';
        if (modo.value === 'rol') lista.marcar(accesosSegunRol(rol.value), true); else lista.habilitar();
      };
      rol.addEventListener('change', actualizar);
      modo.addEventListener('change', actualizar);
      const btn = h('button', { class: 'btn primario ancho', type: 'submit' }, nuevo ? 'Crear usuario' : 'Guardar cambios');
      const form = h('form', { onsubmit: async function (ev) {
        ev.preventDefault();
        err.textContent = '';
        const datos = { nuevo: nuevo, usuario: usuario.value, nombre: nombre.value, rol: rol.value, activo: activo.checked,
          accesos: rol.value === 'admin' || modo.value === 'rol' ? null : lista.valor() };
        try {
          const r = await conBoton(btn, function () { return api('usuario.guardar', datos); });
          cerrar();
          const baja = !nuevo && u.activo && !activo.checked;
          await cargarAdmin(true);
          if (r.temporal) mostrarTemporal(datos.usuario.trim().toLowerCase(), r.temporal, 'Usuario creado');
          else if (baja) bajaEnPlataformas(u);
          else tostada('Cambios guardados.');
        } catch (e) { mostrarError(err, e); }
      } },
        h('div', { class: 'rejilla' },
          h('div', { class: 'campo' }, h('label', { for: 'eu-usuario' }, 'Usuario'), usuario,
            nuevo ? h('small', { class: 'ayuda' }, 'Entra con este usuario a todos sus módulos. Si ya usaba uno en algún módulo, escriba el mismo: así su historial queda a un solo nombre.') : null),
          h('div', { class: 'campo' }, h('label', { for: 'eu-nombre' }, 'Nombre'), nombre),
          h('div', { class: 'campo' }, h('label', { for: 'eu-rol' }, 'Rol en SIC'), rol),
          !nuevo ? h('div', { class: 'campo' }, h('span', { class: 'etq' }, 'Estado'), h('label', { class: 'casilla' }, activo, h('span', null, 'Activo'))) : null),
        notaAdmin,
        h('div', { class: 'campo' }, h('label', { for: 'eu-modo' }, 'Módulos a los que entra y rol en cada uno'), modo),
        lista, err, btn,
        !nuevo && u.usuario !== S.usuario.usuario ? h('button', { class: 'btn ancho', type: 'button', style: 'margin-top:10px', onclick: async function (ev) {
          const b = ev.currentTarget;
          if (!await preguntar('Restablecer contraseña', 'Se creará una contraseña temporal para ' + u.nombre + ' y su contraseña actual de SIC dejará de funcionar.', 'Restablecer', 'primario')) return;
          try {
            const r = await conBoton(b, function () { return api('usuario.clave', { usuario: u.usuario }); });
            cerrar();
            await cargarAdmin(true);
            mostrarTemporal(u.usuario, r.temporal, 'Contraseña restablecida');
          } catch (e) { mostrarError(err, e); }
        } }, 'Restablecer contraseña') : null);
      setTimeout(actualizar, 0);
      return form;
    }, true);
  }

  /** Algunos módulos conservan además su propio ingreso: al dar de baja en SIC, se ofrece hacerlo también allí. */
  async function bajaEnPlataformas(u) {
    let r;
    try { r = await api('usuario.plataformas', { usuario: u.usuario }); } catch (e) { tostada('Desactivado en SIC. No se pudo revisar las plataformas: ' + e.message, { error: true, largo: true }); return; }
    const activas = r.plataformas.filter(function (p) { return p.activo; });
    if (!activas.length) { tostada('Desactivado en SIC. No tiene usuario activo en ninguna plataforma.'); return; }
    modal('También entra por otro lado', function (cerrar) {
      const err = cajaError();
      const casillas = activas.map(function (p) { return h('input', { type: 'checkbox', value: p.id, checked: true }); });
      const btn = h('button', { class: 'btn primario ancho', type: 'submit' }, 'Desactivar también ahí');
      return h('form', { onsubmit: async function (ev) {
        ev.preventDefault();
        err.textContent = '';
        const fallos = [];
        await conBoton(btn, async function () {
          for (const c of casillas) {
            if (!c.checked || c.disabled) continue;
            try { await api('usuario.plataforma_estado', { usuario: u.usuario, modulo: c.value, activo: false }); c.disabled = true; } catch (e) { fallos.push(e.message); }
          }
        });
        if (fallos.length) { mostrarError(err, new Error(fallos.join(' '))); return; }
        cerrar();
        tostada('Desactivado en SIC y en las plataformas elegidas.');
      } },
        h('p', { class: 'parrafo' }, u.nombre + ' ya no entra a SIC. Su usuario anterior sigue activo en estos módulos, por si todavía se usa su ingreso propio:'),
        activas.map(function (p, i) { return h('label', { class: 'casilla' }, casillas[i], h('span', null, p.nombre)); }),
        err, btn, h('button', { class: 'btn ancho', type: 'button', style: 'margin-top:10px', onclick: cerrar }, 'Dejarlo activo ahí'));
    });
  }

  /** El administrador decide quién pasa a SIC, qué contraseña conserva y si mantiene los accesos que ya tiene. Nadie ve las contraseñas. */
  function importarUsuarios() {
    modal('Traer usuarios de las plataformas', function () {
      const cuerpo = h('div', null, h('div', { class: 'cargando-inicial' }, h('div', { class: 'giro' }), 'Revisando las plataformas…'));
      api('usuario.candidatos').then(function (r) {
        const lista = h('div');
        const busca = h('input', { type: 'search', placeholder: 'Buscar por nombre o usuario', 'aria-label': 'Buscar' });
        const todos = h('input', { type: 'checkbox', id: 'imp-todos' });
        const faltan = r.candidatos.filter(function (c) { return !c.en_sic; }).length;
        const pintarLista = function () {
          lista.textContent = '';
          const f = norm(busca.value);
          const ver = r.candidatos.filter(function (c) { return (todos.checked || !c.en_sic) && (!f || norm(c.usuario + ' ' + c.nombre).indexOf(f) >= 0); });
          if (!ver.length) lista.appendChild(h('div', { class: 'aviso ok' }, f ? 'Sin resultados.' : 'Todas las personas de las plataformas ya están en SIC.'));
          ver.forEach(function (c) { lista.appendChild(fichaCandidato(c)); });
        };
        busca.addEventListener('input', pintarLista);
        todos.addEventListener('change', pintarLista);
        cuerpo.textContent = '';
        agregar(cuerpo, [
          h('p', { class: 'parrafo' }, 'Elija quién pasa a SIC y qué contraseña conserva. SIC la copia cifrada: no hace falta escribirla ni saberla. Faltan ' + faltan + ' de ' + r.candidatos.length + ' personas.'),
          r.errores.map(function (x) { return h('div', { class: 'aviso alerta' }, 'No se pudo revisar ' + x); }),
          h('div', { class: 'filtros' }, h('div', { class: 'campo buscar' }, busca), h('label', { class: 'casilla' }, todos, h('span', null, 'Mostrar también a quienes ya están en SIC'))),
          lista]);
        pintarLista();
      }).catch(function (e) { cuerpo.textContent = ''; mostrarError(cuerpo, e); });
      return cuerpo;
    }, true);
  }

  function fichaCandidato(cd) {
    const copiables = cd.plataformas.filter(function (p) { return p.copiable; }).sort(function (a, b) { return (b.activo ? 1 : 0) - (a.activo ? 1 : 0); });
    const esAdm = cd.plataformas.some(function (p) { return p.rol === 'admin' && p.activo; });
    const rol = selector(S.admin.roles.map(function (x) { return [x.clave, x.nombre]; }), cd.rol_sic || 'cardiologo');
    const desde = selector(copiables.map(function (p) { return [p.id, 'La de ' + p.nombre + (p.activo ? '' : ' (inactivo)')]; }).concat([['', 'Ninguna: crear una temporal']]), copiables.length ? copiables[0].id : '');
    const nombre = h('input', { type: 'text', value: cd.nombre || cd.usuario, 'aria-label': 'Nombre' });
    const cambio = h('input', { type: 'checkbox', checked: true });
    const copiar = h('input', { type: 'checkbox', checked: true });
    const casCambio = h('label', { class: 'casilla' }, cambio, h('span', null, 'Pedirle una contraseña nueva la primera vez que entre'));
    const casCopiar = h('label', { class: 'casilla' }, copiar, h('span', null, 'Conservar los módulos y roles que ya tiene'));
    const ver = function () { casCambio.style.display = desde.value ? '' : 'none'; casCopiar.style.display = rol.value === 'admin' ? 'none' : ''; };
    desde.addEventListener('change', ver);
    rol.addEventListener('change', ver);
    ver();
    const err = cajaError();
    const propio = cd.usuario === S.usuario.usuario;
    const fila = h('div', { class: 'candidato' },
      h('div', null, h('b', null, cd.nombre || cd.usuario), h('span', { class: 'tenue' }, ' · ' + cd.usuario), cd.en_sic ? h('span', { class: 'chip ok', style: 'margin-left:6px' }, 'Ya está en SIC') : null,
        h('div', { class: 'chips' }, cd.plataformas.map(function (p) { return h('span', { class: 'chip ' + (p.activo ? 'azul' : 'gris') }, p.nombre + ' · ' + (p.rol_nombre || 'sin rol') + (p.activo ? '' : ' · inactivo')); }))),
      cd.nombres.length > 1 ? h('div', { class: 'aviso alerta' }, 'Este usuario aparece con nombres distintos (' + cd.nombres.join(' / ') + '). Confirme que es la misma persona.') : null,
      esAdm && !cd.en_sic ? h('p', { class: 'tenue', style: 'margin:0' }, 'Es administrador en alguna plataforma. Con otro rol en SIC lo seguirá siendo solo en esos módulos.') : null,
      propio ? h('p', { class: 'tenue', style: 'margin:0' }, 'Es su propio usuario: su contraseña se cambia en "Mi cuenta".') : [
        h('div', { class: 'candidato-acciones' },
          h('label', null, h('small', null, 'Nombre'), nombre),
          h('label', null, h('small', null, 'Rol en SIC'), rol),
          h('label', null, h('small', null, 'Contraseña que conserva'), desde)),
        h('div', null, casCopiar, casCambio),
        h('button', { class: 'btn ' + (cd.en_sic ? '' : 'primario'), onclick: async function (ev) {
          const b = ev.currentTarget;
          if (cd.en_sic && !await preguntar('Reemplazar sus datos en SIC', [cd.nombre + ' ya está en SIC. Su contraseña de SIC se reemplazará por la elegida' +
            (copiar.checked && rol.value !== 'admin' ? ', y sus módulos por los que tiene en las plataformas.' : '.')], 'Reemplazar', 'primario')) return;
          err.textContent = '';
          try {
            const r = await conBoton(b, function () { return api('usuario.importar', { usuario: cd.usuario, nombre: nombre.value, rol: rol.value, desde: desde.value,
              pedir_cambio: cambio.checked, copiar_accesos: copiar.checked, actualizar: cd.en_sic }); });
            cd.en_sic = true; cd.rol_sic = rol.value; cd.nombre = nombre.value;
            fila.replaceWith(h('div', { class: 'aviso ok' }, h('b', null, cd.nombre), ' entra a SIC como ' + nombreRol(rol.value) + ' con el usuario ', h('b', null, cd.usuario),
              r.temporal ? [' y la contraseña temporal ', h('b', { class: 'clave-temporal' }, r.temporal), '. Anótela: no se volverá a mostrar.'] : ' y la contraseña que ya usa.'));
            api('admin.datos').then(function (x) { S.admin = x; }).catch(function () { /* se actualiza al recargar */ });
          } catch (e) { mostrarError(err, e); }
        } }, cd.en_sic ? 'Reemplazar en SIC' : 'Pasar a SIC'), err]);
    return fila;
  }

  /* ----- Módulos ----- */
  function adminModulos(c) {
    c.appendChild(h('div', { class: 'filtros' },
      h('p', { class: 'sub-vista', style: 'flex:1 1 300px;margin:0' }, 'Índice de módulos de SIC. Para agregar una AWP nueva: "+ Nuevo módulo". El orden es el de la pantalla de inicio.'),
      h('button', { class: 'btn primario', onclick: function () { editarModulo(null); } }, '+ Nuevo módulo'),
      h('button', { class: 'btn suave', id: 'btn-revisar', onclick: revisarModulos }, 'Revisar módulos')));
    const cuerpo = h('tbody');
    c.appendChild(h('div', { class: 'tabla-caja' }, h('div', { class: 'tabla-scroll' }, h('table', { class: 'censo' },
      h('thead', null, h('tr', null, ['Orden', 'Módulo', 'Tipo', 'Quién entra', 'Conexión', 'Enlaces'].map(function (t) { return h('th', null, t); }))),
      cuerpo))));
    const total = S.admin.modulos.length;
    S.admin.modulos.forEach(function (m, i) {
      const mover = function (dir) {
        return function (ev) {
          ev.stopPropagation();
          conBoton(ev.currentTarget, function () { return api('modulo.mover', { id: m.id, dir: dir }); }).then(function () { return cargarAdmin(true); })
            .catch(function (e) { tostada(e.message, { error: true }); });
        };
      };
      cuerpo.appendChild(h('tr', { class: m.activo ? '' : 'anulada', onclick: function () { editarModulo(m); } },
        h('td', { class: 'nowrap', 'data-e': 'Orden' },
          h('button', { class: 'btn chico', disabled: i === 0, title: 'Subir', onclick: mover(-1) }, '↑'), ' ',
          h('button', { class: 'btn chico', disabled: i === total - 1, title: 'Bajar', onclick: mover(1) }, '↓')),
        h('td', { class: 'c-pac' }, h('div', { class: 'mod-celda' }, icoReal(h('span', { class: 'ico chico t-' + m.tipo }, m.icono), { url: direccionAdmin(m), id: m.id }),
          h('div', null, h('b', null, m.nombre), h('span', { class: 'tenue' }, m.id + (m.activo ? '' : ' · inactivo'))))),
        h('td', { 'data-e': 'Tipo' }, h('span', { class: 'chip gris' }, TIPO_CORTO[m.tipo] || m.tipo)),
        h('td', { 'data-e': 'Quién entra' }, m.roles.length ? m.roles.map(nombreRol).join(', ') : h('span', { class: 'tenue' }, 'Solo administrador')),
        h('td', { 'data-e': 'Conexión' }, m.carpeta && (m.secreto || m.tipo !== 'plataforma') ? h('span', { class: 'chip ok' }, 'Dentro de SIC')
          : m.tipo !== 'plataforma' ? h('span', { class: 'chip gris' }, 'Enlace externo')
            : h('span', { class: 'chip alerta' }, m.secreto ? 'Se abre aparte' : 'Falta su secreto')),
        h('td', { class: 'nowrap', 'data-e': 'Enlaces', onclick: function (ev) { ev.stopPropagation(); } },
          h('a', { class: 'btn chico', href: direccionAdmin(m), target: '_blank', rel: 'noopener' }, 'App'), ' ',
          m.hoja ? h('a', { class: 'btn chico', href: 'https://docs.google.com/spreadsheets/d/' + m.hoja + '/edit', target: '_blank', rel: 'noopener' }, 'BD') : null)));
    });
  }

  function direccionAdmin(m) { return m.carpeta && (m.tipo !== 'plataforma' || m.secreto) ? new URL(m.carpeta, raiz()).href : m.url; }

  /* Revisar módulos: desde el navegador del administrador, le pregunta a cada Apps Script si acepta el acceso de SIC.
     Sirve para comprobar la instalación sin abrir los módulos uno por uno. No lee datos de pacientes. */
  async function direccionAPI(carpeta) {
    for (const f of ['config.js', 'js/config.js']) {
      const res = await fetch(new URL(carpeta + f, raiz()).href, { cache: 'no-cache' });
      const m = res.ok && /API_URL:\s*['"](https?:[^'"]+)['"]/.exec(await res.text());
      if (m) return m[1];
    }
    throw new Error('No se encontró su carpeta en SIC (' + carpeta + '). Súbala al repositorio.');
  }
  async function revisarModulo(m, acceso) {
    if (!m.secreto) return ['alerta', 'Falta generar su secreto y pegarlo en su Apps Script.'];
    if (!m.carpeta) return ['alerta', 'No tiene carpeta dentro de SIC: se abre en su dirección anterior.'];
    if (!acceso) return ['alerta', 'SIC no entregó acceso. Pulse ↻ y vuelva a intentar.'];
    try {
      const url = await direccionAPI(m.carpeta);
      const llamar = async function (action) {
        const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ action: action, token: acceso.t }) });
        return res.json();
      };
      let j = await llamar('sic.probar');
      if (j.ok) return ['ok', 'Conectado' + (j.data.solo_sic ? ' · solo se entra por SIC' : ' · conserva además su ingreso propio')];
      if (j.code === 'ACCION' || j.code === 'BAD_ACTION' || /no reconocida|desconocida/i.test(j.error || '')) {   // su Apps Script no tiene la versión 2 de SIC_ACCESO
        j = await llamar('inicio');
        if (j.ok) return ['ok', 'Conectado'];
        return ['urg', 'Falta pegar SIC_ACCESO en su Apps Script y publicar una versión nueva.'];
      }
      return ['urg', j.error || 'No aceptó el acceso de SIC.'];
    } catch (e) { return ['urg', /fetch|JSON|network/i.test(e.message) ? 'Su Apps Script no respondió. Revise que esté publicado para "Cualquier usuario".' : e.message]; }
  }
  function revisarModulos() {
    modal('Revisar módulos', function () {
      const mods = S.admin.modulos.filter(function (m) { return m.tipo === 'plataforma' && m.activo; });
      const resumen = h('p', { class: 'parrafo' }, 'Preguntando a cada módulo si acepta el acceso de SIC…');
      const filas = mods.map(function (m) {
        const estado = h('span', { class: 'chip gris' }, 'Revisando…');
        const nota = h('div', { class: 'tenue' });
        return { m: m, el: h('div', { class: 'fila-revision', 'data-mod': m.id }, h('div', null, h('b', null, m.nombre), nota), estado), estado: estado, nota: nota };
      });
      (async function () {
        let listos = 0;
        await cargar(true);                                  // accesos recién firmados
        const accesos = leerJSON(LLAVE_ACCESOS) || {};
        await Promise.all(filas.map(async function (f) {
          const r = await revisarModulo(f.m, accesos[f.m.id]);
          if (r[0] === 'ok') listos++;
          f.estado.className = 'chip ' + r[0];
          f.estado.textContent = r[0] === 'ok' ? '✓ Listo' : 'Falta';
          f.nota.textContent = r[1];
        }));
        resumen.textContent = listos === mods.length ? 'Los ' + mods.length + ' módulos aceptan el acceso de SIC.' : listos + ' de ' + mods.length + ' módulos listos.';
      })();
      return [resumen].concat(filas.map(function (f) { return f.el; }));
    }, true);
  }

  function slug(t) { return norm(t).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40); }

  function editarModulo(m) {
    const nuevo = !m;
    const v = m || { id: '', nombre: '', descripcion: '', tipo: 'plataforma', url: 'https://hescardiologia-droid.github.io/', hoja: '', llave: '', roles: ['cardiologo'], icono: '', activo: true, carpeta: '', roles_texto: '' };
    modal(nuevo ? 'Nuevo módulo' : v.nombre, function (cerrar) {
      const err = cajaError();
      const nombre = h('input', { id: 'em-nombre', type: 'text', value: v.nombre, 'data-foco': true });
      const id = h('input', { id: 'em-id', type: 'text', value: v.id, disabled: !nuevo, autocapitalize: 'none', spellcheck: 'false' });
      let idTocado = !nuevo;
      id.addEventListener('input', function () { idTocado = true; });
      nombre.addEventListener('input', function () { if (!idTocado) id.value = slug(nombre.value); });
      const descripcion = h('input', { id: 'em-desc', type: 'text', value: v.descripcion });
      const tipo = selector(TIPOS, v.tipo, { id: 'em-tipo' });
      const url = h('input', { id: 'em-url', type: 'text', value: v.url, spellcheck: 'false' });
      const hoja = h('input', { id: 'em-hoja', type: 'text', value: v.hoja, spellcheck: 'false', placeholder: 'Pegue la dirección o el ID de la hoja de Google' });
      const llave = h('input', { id: 'em-llave', type: 'text', value: v.llave, spellcheck: 'false' });
      const icono = h('input', { id: 'em-ico', type: 'text', value: v.icono, maxlength: 3 });
      const carpeta = h('input', { id: 'em-carpeta', type: 'text', value: v.carpeta || '', spellcheck: 'false', autocapitalize: 'none', placeholder: v.carpeta_conocida || 'modulos/nombre-de-la-carpeta/' });
      const rolesTexto = h('input', { id: 'em-rolesmod', type: 'text', value: v.roles_texto || '', spellcheck: 'false',
        placeholder: (v.roles_modulo || [{ clave: 'admin', nombre: 'Administrador' }, { clave: 'consulta', nombre: 'Solo consulta' }]).map(function (r) { return r.clave + ':' + r.nombre; }).join(', ') });
      const activo = h('input', { type: 'checkbox', checked: v.activo });
      const roles = h('div', { class: 'casillas-linea' }, rolesNoAdmin().map(function (r) {
        return h('label', { class: 'casilla' }, h('input', { type: 'checkbox', value: r.clave, checked: v.roles.indexOf(r.clave) >= 0 }), h('span', null, r.nombre));
      }));
      const soloPlataforma = h('div', null,
        h('div', { class: 'campo' }, h('label', { for: 'em-hoja' }, 'Hoja BD'), hoja),
        h('div', { class: 'campo' }, h('label', { for: 'em-llave' }, 'Llave de sesión de su ingreso propio (opcional)'), llave,
          h('small', { class: 'ayuda' }, 'El nombre con que la app guarda su sesión (LLAVE_TOKEN en su app.js). Permite cerrarla al salir de SIC.')),
        h('div', { class: 'campo' }, h('label', { for: 'em-rolesmod' }, 'Roles del módulo (solo para módulos nuevos)'), rolesTexto,
          h('small', { class: 'ayuda' }, 'Los que usa su Apps Script, como clave:Nombre, separados por comas; primero el administrador y al final el de menos permisos.')));
      const cajaCarpeta = h('div', { class: 'campo' }, h('label', { for: 'em-carpeta' }, 'Carpeta dentro de SIC'), carpeta,
        h('small', { class: 'ayuda' }, 'Con una carpeta, se abre dentro de SIC. Déjela vacía para que se abra en la dirección de arriba.'));
      const hojaOtros = h('div', { class: 'campo' }, h('label', { for: 'em-hoja' }, 'Hoja BD (solo referencia, opcional)'));
      const actualizar = function () {
        const esPlat = tipo.value === 'plataforma';
        soloPlataforma.style.display = esPlat ? '' : 'none';
        hojaOtros.style.display = esPlat ? 'none' : '';
        (esPlat ? soloPlataforma.querySelector('.campo') : hojaOtros).appendChild(hoja);
      };
      tipo.addEventListener('change', actualizar);
      const btn = h('button', { class: 'btn primario ancho', type: 'submit' }, nuevo ? 'Crear módulo' : 'Guardar cambios');
      const sec = h('div');
      if (!nuevo && v.tipo === 'plataforma') {
        sec.appendChild(h('div', { class: 'seccion-sso' },
          h('h3', null, 'Secreto compartido con su Apps Script'),
          h('p', { class: 'tenue' }, v.secreto ? 'Secreto generado. Si lo vuelve a generar, debe pegar el nuevo en la plataforma.' : 'Falta generar el secreto con que SIC firma los accesos a este módulo.'),
          h('div', { class: 'acciones-ficha' },
            h('button', { class: 'btn', type: 'button', onclick: async function (ev) {
              if (v.secreto && !await preguntar('Generar secreto nuevo', 'El secreto anterior dejará de funcionar: nadie podrá abrir este módulo desde SIC hasta que pegue el nuevo en su Apps Script.', 'Generar nuevo', 'peligro')) return;
              try {
                const r = await conBoton(ev.target, function () { return api('modulo.secreto', { id: v.id }); });
                cerrar();
                await cargarAdmin(true);
                mostrarSecreto(r.modulo, r.secreto);
              } catch (e) { mostrarError(err, e); }
            } }, v.secreto ? 'Generar secreto nuevo' : 'Generar secreto'))));
      }
      const form = h('form', { onsubmit: async function (ev) {
        ev.preventDefault();
        err.textContent = '';
        const datos = { nuevo: nuevo, id: id.value, nombre: nombre.value, descripcion: descripcion.value, tipo: tipo.value, url: url.value,
          hoja: hoja.value, llave: llave.value, icono: icono.value, activo: activo.checked, carpeta: carpeta.value, roles_texto: rolesTexto.value,
          roles: Array.from(roles.querySelectorAll('input:checked')).map(function (x) { return x.value; }) };
        try {
          await conBoton(btn, function () { return api('modulo.guardar', datos); });
          cerrar();
          await cargarAdmin(true);
          cargar(true);
          tostada(nuevo ? 'Módulo creado.' : 'Cambios guardados.');
        } catch (e) { mostrarError(err, e); }
      } },
        h('div', { class: 'rejilla' },
          h('div', { class: 'campo' }, h('label', { for: 'em-nombre' }, 'Nombre'), nombre),
          h('div', { class: 'campo' }, h('label', { for: 'em-id' }, 'ID (no cambia después)'), id),
          h('div', { class: 'campo ancho' }, h('label', { for: 'em-desc' }, 'Descripción corta'), descripcion),
          h('div', { class: 'campo' }, h('label', { for: 'em-tipo' }, 'Tipo'), tipo),
          h('div', { class: 'campo' }, h('label', { for: 'em-ico' }, 'Ícono (2 o 3 letras)'), icono),
          h('div', { class: 'campo ancho' }, h('label', { for: 'em-url' }, 'Dirección de la app (fuera de SIC)'), url)),
        cajaCarpeta, soloPlataforma, hojaOtros,
        h('div', { class: 'campo' }, h('span', { class: 'etq' }, 'Roles que lo ven (el administrador ve todo)'), roles),
        h('label', { class: 'casilla' }, activo, h('span', null, 'Módulo activo')),
        sec, err, btn);
      setTimeout(actualizar, 0);
      return form;
    }, true);
  }

  function mostrarSecreto(modulo, secreto) {
    modal('Secreto del módulo', function () {
      return [h('p', { class: 'parrafo' }, 'Se muestra una sola vez. Agregue estas dos propiedades en el Apps Script del módulo: Configuración del proyecto › Propiedades del script.'),
        h('div', { class: 'credencial' },
          h('div', null, h('small', null, 'Propiedad'), h('b', null, 'SSO_MODULO')), h('div', null, h('small', null, 'Valor'), h('code', null, modulo)),
          h('div', null, h('small', null, 'Propiedad'), h('b', null, 'SSO_SECRETO')), h('div', null, h('small', null, 'Valor'), h('code', { class: 'secreto' }, secreto))),
        h('div', { class: 'botones-col' },
          h('button', { class: 'btn primario', 'data-foco': true, onclick: function () { copiar(secreto, 'Secreto'); } }, 'Copiar secreto'),
          h('button', { class: 'btn', onclick: function () { copiar(modulo, 'ID'); } }, 'Copiar ID del módulo')),
        h('div', { class: 'aviso alerta' }, 'No lo envíe por chat ni lo guarde en la hoja.')];
    });
  }

  /* ----- Permisos por rol ----- */
  function adminPermisos(c) {
    const roles = rolesNoAdmin();
    const cuerpo = h('tbody');
    c.appendChild(h('p', { class: 'sub-vista' }, 'A qué módulos entra cada rol de SIC y con qué rol dentro del módulo. El administrador entra a todos. Las personas con módulos propios no siguen esta tabla: se cambian en Usuarios.'));
    c.appendChild(h('div', { class: 'tabla-caja' }, h('div', { class: 'tabla-scroll' }, h('table', { class: 'censo matriz' },
      h('thead', null, h('tr', null, h('th', null, 'Módulo'), roles.map(function (r) { return h('th', null, r.nombre); }))),
      cuerpo))));
    S.admin.modulos.forEach(function (m) {
      cuerpo.appendChild(h('tr', { class: m.activo ? '' : 'anulada' },
        h('td', null, h('div', { class: 'mod-celda' }, icoReal(h('span', { class: 'ico chico t-' + m.tipo }, m.icono), { url: direccionAdmin(m), id: m.id }), h('b', null, m.nombre))),
        roles.map(function (r) {
          const sel = selector([['', 'Sin acceso']].concat(m.roles_modulo.map(function (x) { return [x.clave, x.nombre]; })), m.defecto[r.clave] || '',
            { 'data-mod': m.id, 'data-rol': r.clave, 'aria-label': m.nombre + ' · ' + r.nombre, class: 'sel-permiso' + (m.defecto[r.clave] ? ' con' : '') });
          sel.addEventListener('change', function () { sel.classList.toggle('con', !!sel.value); });
          return h('td', { 'data-e': r.nombre }, sel);
        })));
    });
    const btn = h('button', { class: 'btn primario', onclick: async function () {
      const matriz = {};
      S.admin.modulos.forEach(function (m) { matriz[m.id] = {}; });
      cuerpo.querySelectorAll('select').forEach(function (x) { if (x.value) matriz[x.getAttribute('data-mod')][x.getAttribute('data-rol')] = x.value; });
      try {
        await conBoton(btn, function () { return api('permisos.guardar', { matriz: matriz }); });
        await cargarAdmin(true);
        cargar(true);
        tostada('Permisos guardados.');
      } catch (e) { tostada(e.message, { error: true }); }
    } }, 'Guardar permisos');
    c.appendChild(h('div', { class: 'barra-guardar' }, btn));
  }

  /* ----- Bitácora ----- */
  function adminBitacora(c) {
    if (!S.bitacora) {
      c.appendChild(h('div', { class: 'cargando-inicial' }, h('div', { class: 'giro' }), 'Cargando…'));
      api('bitacora', { cuantos: 400 }).then(function (r) { S.bitacora = r; pintar(); }).catch(function (e) { S.bitacora = []; tostada(e.message, { error: true }); });
      return;
    }
    const busca = h('input', { type: 'search', placeholder: 'Filtrar por usuario, acción o detalle' });
    const cuerpo = h('tbody');
    const pintarFilas = function () {
      cuerpo.textContent = '';
      const f = norm(busca.value);
      S.bitacora.filter(function (r) { return !f || norm(r.join(' ')).indexOf(f) >= 0; }).forEach(function (r) {
        cuerpo.appendChild(h('tr', { class: /FALLIDO|BLOQUE/.test(r[2]) ? 'alerta-fila' : '' },
          h('td', { class: 'nowrap', 'data-e': 'Fecha' }, fechaHora(r[0])), h('td', { 'data-e': 'Usuario' }, r[1]),
          h('td', { 'data-e': 'Acción' }, h('b', null, r[2])), h('td', { 'data-e': 'Detalle' }, r[3])));
      });
    };
    busca.addEventListener('input', pintarFilas);
    c.appendChild(h('div', { class: 'filtros' }, h('div', { class: 'campo buscar' }, busca),
      h('button', { class: 'btn', onclick: function () { S.bitacora = null; pintar(); } }, '↻ Actualizar')));
    c.appendChild(h('div', { class: 'tabla-caja' }, h('div', { class: 'tabla-scroll' }, h('table', { class: 'censo' },
      h('thead', null, h('tr', null, ['Fecha y hora', 'Usuario', 'Acción', 'Detalle'].map(function (t) { return h('th', null, t); }))), cuerpo))));
    pintarFilas();
  }

  /* ============================== arranque ============================== */
  window.addEventListener('hashchange', function () {
    $capas.textContent = '';
    document.body.style.overflow = '';
    if (ruta()[0] !== 'admin') S.bitacora = null;
    window.scrollTo(0, 0);
    pintar();
    window.scrollTo(0, 0);
  });
  // Al volver de una plataforma, actualizar los estados (como máximo una vez por minuto).
  document.addEventListener('visibilitychange', function () {
    if (!document.hidden && S.token && S.usuario && !S.usuario.debe_cambiar && Date.now() - S.ultimaCarga > 60000) cargar(true);
  });

  // Si se cierra la sesión en otra pestaña (o dentro de un módulo), esta también sale: equipos compartidos.
  window.addEventListener('storage', function (ev) { if (ev.key === LLAVE_TOKEN && !ev.newValue && S.token) cerrarSesion('Sesión cerrada.', false); });
  // Al volver con el botón "atrás" desde un módulo, el navegador puede mostrar una copia vieja de la página: se revisa la sesión.
  window.addEventListener('pageshow', function (ev) { if (ev.persisted) { if (!leer(LLAVE_TOKEN)) cerrarSesion('Sesión cerrada.', false); else cargar(true); } });

  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    window.addEventListener('load', function () { navigator.serviceWorker.register('sw.js').catch(function () { /* sin modo offline */ }); });
  }

  S.token = leer(LLAVE_TOKEN);
  if (S.token) { $app.textContent = ''; $app.appendChild(h('p', { class: 'cargando-inicial' }, 'Cargando…')); iniciar(); } else pintarAcceso();
})();
