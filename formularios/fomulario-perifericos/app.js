/* App de formulario — Solicitud de estudios cardiológicos para hospitales periféricos.
   Esta app solo ENVÍA solicitudes. No tiene forma de leer datos de pacientes. */
(function () {
  'use strict';

  const CFG = window.APP_CONFIG || {};
  const $app = document.getElementById('app');
  const MAX_BYTES = 8 * 1024 * 1024;
  const MAX_TOTAL = 30 * 1024 * 1024; // todos los archivos de una solicitud juntos (igual que en la API)
  // Hoja de seguridad de Radiología en blanco, para imprimir y llenar (resonancia magnética).
  const HOJA_SEGURIDAD = 'documentos/hoja-seguridad-resonancia.pdf';
  const LLAVE_SOLICITANTE = 'cardio_perif_solicitante';

  /* ---- Listas del formulario. Deben coincidir con backend/formulario-api/Code.gs ---- */
  const TRASPLANTE = 'Evaluación preoperatoria para trasplante renal';
  const ECO = 'Ecocardiograma';   // pide la presión arterial (debe coincidir con la API)
  const ESTUDIOS = ['Ecocardiograma', 'Ecocardiograma transesofágico', 'Monitoreo Holter', 'Prueba de esfuerzo', 'Resonancia magnética cardiaca', TRASPLANTE];
  const RM = 'Resonancia magnética cardiaca'; // sin Rx de tórax; pide teléfono del paciente y los documentos de Radiología
  // La evaluación preoperatoria para trasplante renal solo se ofrece a este hospital (debe ser igual al de la lista HOSPITALES).
  const HOSPITAL_TRASPLANTE = 'H.N. "Dr. Juan Jose Fernandez", Zacamil';
  // Estudios que el Staff de Cardiología debe aceptar antes: al elegirlos aparece esta advertencia.
  const ESTUDIOS_CON_STAFF = ['Ecocardiograma transesofágico', RM];
  const ADVERTENCIA_STAFF = 'El estudio solicitado debe ser previamente presentado y aceptado por el Staff de Cardiología; de lo contrario, el estudio será rechazado.';
  const PRIORIDADES = ['Urgencia', 'A demanda'];
  const SEXOS = ['Femenino', 'Masculino'];
  const HOSPITALES = [
    'H.N. "Dr. Juan Jose Fernandez", Zacamil',
    'H.N. "Dr. Luis Edmundo Vasquez", Chalatenango',
    'H.N. Neumologico "Dr. Jose Saldaña"',
    'H.N. Psiquiatrico "Dr. Jose Molina", Soyapango',
    'H.N. "Enf. Angelica Vidal", Ilopango',
    'H.N. "Nuestra Sra de Fatima", Cojutepeque',
    'H.N. "Dr. Francisco Menéndez", Ahuachapan',
    'H.N. "Dr. Jorge Mazzini Villacorta", Sonsonate',
    'H.N. "San Juan de Dios", Santa Ana',
    'H.N. "Dr. Arturo Morales", Metapán, Santa Ana',
    'H.N. De Chalchuapa, Santa Ana',
    'H.N. "San Rafael", Santa Tecla, La Libertad',
    'H.N. Nueva Concepcion, Chalatenango',
    'H.N. De Niños "Benjamin Bloom"',
    'H.N. De La Mujer "Dra. Maria Isabel Rodriguez"',
    'H.N. De Suchitoto, Cuscatlan',
    'H.N. "Santa Gertrudis", San Vicente',
    'H.N. "Santa Teresa", Zacatecoluca, La Paz',
    'H.N. "San Jerónimo Emiliani" De Sensuntepeque, Cabañas',
    'H.N. "Dr. José Luís Saca", Ilobasco, Cabañas',
    'H.N. "San Pedro", Usulután',
    'H.N. De Jiquilisco, Usulutan',
    'H.N. "Dr. Jorge Arturo Mena", Santiago de María, Usulután',
    'H.N. "San Juan de Dios", San Miguel',
    'H.N. Nueva Guadalupe, San Miguel',
    'H.N. "Monseñor Oscar Arnulfo Romero y Galdámez", Ciudad Barrios, San Miguel',
    'H.N. "Dr. Héctor Antonio Hernández Flores", San Francisco Gotera, Morazán',
    'H.N. De La Union',
    'H.N. Santa Rosa De Lima, La Union',
    'H.N. Rosales'
  ];
  const ESPECIALIDADES = ['Medicina Interna', 'Cirugía', 'Ginecología', 'Oncología', 'Nefrología', 'Hematología', 'Reumatología',
    'Neurología', 'Psiquiatría', 'Geriatría', 'Cardiología', 'Otro'];

  /* ---- Textos que se muestran después de enviar (se pueden editar aquí) ---- */
  const AVISOS = [
    'Todo paciente hospitalizado debe acudir acompañado de médico y personal de enfermería.',
    'Si el paciente es dado de alta pero aún requiere el estudio, podrá acudir de manera ambulatoria. Por lo tanto, deberá entregar al paciente la boleta para el estudio, la placa de rayos X y el electrocardiograma impresos, para que pueda sacar cita en COOPEFA – Consulta externa de Cardiología.',
    'Si no podrá acudir con el paciente a la cita, favor de notificar con tiempo para que el cupo sea reasignado a otro paciente.'
  ];
  // Resonancia magnética: ya no se pide Rx de tórax, así que el segundo aviso cambia por este.
  const AVISO_ALTA_RM = 'Si el paciente es dado de alta pero aún requiere el estudio, podrá acudir de manera ambulatoria. Por lo tanto, deberá entregar al paciente la boleta para el estudio y el electrocardiograma impresos, para que pueda sacar cita en COOPEFA – Consulta externa de Cardiología.';
  const AVISO_CITA = 'La fecha y hora de la cita serán notificadas al número que proporcionó';

  const CAMPOS = [
    // El hospital va primero: de él depende qué estudios se pueden pedir (trasplante renal solo para Zacamil).
    { k: 'hospital', t: 'Hospital que solicita', tipo: 'hospital', ancho: true, ayuda: 'Escriba parte del nombre o del lugar, por ejemplo "Zacamil", "Bloom" o "San Miguel".' },
    { k: 'estudio', t: 'Estudio que solicita', tipo: 'lista', op: ESTUDIOS },
    { k: 'prioridad', t: 'Prioridad', tipo: 'radio', op: PRIORIDADES },
    { k: 'especialidad', t: 'Especialidad que solicita el estudio', tipo: 'especialidad', ancho: true },
    { k: 'nombre', t: 'Nombre del paciente', tipo: 'texto', max: 120, ancho: true },
    { k: 'expediente', t: 'Número de expediente del hospital de procedencia', tipo: 'texto', max: 30, ancho: true, mayus: true },
    { k: 'fecha_nacimiento', t: 'Fecha de nacimiento', tipo: 'fecha', ayuda: 'Día / mes / año. La edad se calcula sola.' },
    { k: 'sexo', t: 'Sexo', tipo: 'radio', op: SEXOS },
    { k: 'diagnostico', t: 'Diagnósticos', tipo: 'area', ancho: true },
    { k: 'motivo', t: 'Motivo por el cual solicita el estudio', tipo: 'area', ancho: true },
    { k: 'datos_clinicos', t: 'Datos clínicos relevantes', tipo: 'area', ancho: true },
    // "si": solo se muestra y se exige con ese estudio. "no": se muestra con todos los estudios menos ese.
    { k: 'ekg', t: 'Electrocardiograma', tipo: 'archivo' },
    { k: 'rx', t: 'Rayos X de tórax', tipo: 'archivo', no: RM },
    // Solo para la evaluación preoperatoria para trasplante renal.
    { k: 'laboratorio', t: 'Exámenes de laboratorio', tipo: 'archivo', soloPdf: true, si: TRASPLANTE, ayuda: 'Un archivo PDF con los resultados.' },
    { k: 'otros', t: 'Otros estudios que se consideren pertinentes', tipo: 'archivo', opcional: true, si: TRASPLANTE, ayuda: 'Opcional. Foto o PDF.' },
    // Solo para resonancia magnética cardiaca.
    { k: 'rm_eco', t: 'Reporte de ecocardiograma', tipo: 'archivo', opcional: true, si: RM, ayuda: 'Opcional. Foto o PDF.' },
    { k: 'rm_tac', t: 'Reporte de TAC u otro estudio pertinente', tipo: 'archivo', opcional: true, si: RM, ayuda: 'Opcional. Foto o PDF.' },
    { k: 'rm_examenes', t: 'Exámenes de creatinina y hemograma', tipo: 'archivo', si: RM, ayuda: 'Resultados recientes: una foto o un PDF con los dos exámenes.' },
    { k: 'peso', t: 'Peso del paciente', tipo: 'decimal', enteros: 3, decimales: 2, sufijo: 'kg' },
    { k: 'talla', t: 'Talla del paciente', tipo: 'decimal', enteros: 3, decimales: 2, sufijo: 'cm', ayuda: 'En centímetros, por ejemplo 158' },
    { k: 'presion', t: 'Presión arterial del paciente', tipo: 'presion', si: ECO, ayuda: 'Sistólica / diastólica, en mmHg. Por ejemplo 120 / 80.' },
    // Con resonancia, el médico ocupa toda la fila para que los dos teléfonos queden juntos.
    { k: 'medico', t: 'Médico que solicita', tipo: 'texto', max: 120, anchoSi: RM },
    { k: 'contacto', t: 'Número de contacto', tipo: 'telefono', ayuda: 'A este número se notificará el día de la cita. Si no es de El Salvador, escríbalo con el código de país, por ejemplo +504…' },
    { k: 'telefono_paciente', t: 'Número de teléfono del paciente', tipo: 'telefono', si: RM, ayuda: 'Del paciente o de un familiar responsable.' },
    // Sección "Requisitos para Radiología" (solo resonancia).
    { k: 'sec_radiologia', t: 'Requisitos para Radiología', tipo: 'seccion', si: RM, ancho: true,
      texto: 'Documentos que pide Radiología para la resonancia. Cargue una foto o un PDF de cada uno.' },
    { k: 'rm_identificacion', t: 'Hoja de identificación', tipo: 'archivo', si: RM },
    { k: 'rm_consentimiento', t: 'Consentimiento informado para administración de contraste', tipo: 'archivo', si: RM },
    { k: 'rm_orden', t: 'Orden de resonancia', tipo: 'archivo', si: RM },
    { k: 'rm_seguridad', t: 'Hoja de seguridad', tipo: 'archivo', si: RM, descarga: 'Descargar la hoja en blanco (PDF)',
      ayuda: 'Descargue la hoja, imprímala, llénela con el paciente y cargue una foto o PDF de la hoja llena.' }
  ];
  const RECORDADOS = ['hospital', 'especialidad', 'especialidad_otra', 'medico', 'contacto'];

  const E = { estado: null, errorEstado: '', cargando: false, form: null, instalar: null };
  let focoProgramado = false;

  /* ---------- utilidades ---------- */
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
  function norm(s) { return String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, ''); }
  function tamano(bytes) { return bytes < 1048576 ? Math.max(1, Math.round(bytes / 1024)) + ' KB' : (bytes / 1048576).toFixed(1) + ' MB'; }
  function telefono(t) {
    const s = String(t || '');
    if (s.charAt(0) === '+') { const d = s.slice(1); return d.length === 11 ? '+' + d.slice(0, 3) + ' ' + d.slice(3, 7) + '-' + d.slice(7) : s; }
    const d = s.replace(/\D/g, '');
    return d.length === 8 ? d.slice(0, 4) + '-' + d.slice(4) : d;
  }
  /** "7123-4567" para El Salvador; "+504 9873-7544" (o el número con +) para otros países. */
  function formatoTelefono(valor) {
    const internacional = /^\s*\+/.test(valor);
    let d = valor.replace(/\D/g, '');
    if (internacional && !(d.slice(0, 3) === '503' && d.length === 11)) return '+' + d.slice(0, 15);
    if (d.length > 8 && d.slice(0, 3) === '503') d = d.slice(3); // pegado con código de país
    d = d.slice(0, 8);
    return d.length > 4 ? d.slice(0, 4) + '-' + d.slice(4) : d;
  }
  function uuid() {
    if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
    return 'c-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 12);
  }
  function leerRecordados() {
    try { return JSON.parse(localStorage.getItem(LLAVE_SOLICITANTE) || '{}') || {}; } catch (e) { return {}; }
  }
  function guardarRecordados(v) {
    try { if (v) localStorage.setItem(LLAVE_SOLICITANTE, JSON.stringify(v)); else localStorage.removeItem(LLAVE_SOLICITANTE); } catch (e) { /* sin almacenamiento */ }
  }

  async function api(action, datos) {
    if (!CFG.API_URL || /PEGAR_AQUI/.test(CFG.API_URL)) {
      const e0 = new Error('La app aún no está conectada. Falta pegar la dirección de la API en el archivo config.js.');
      e0.code = 'CONFIG';
      throw e0;
    }
    let res;
    try {
      res = await fetch(CFG.API_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify(Object.assign({ action: action }, datos || {})) });
    } catch (e) {
      const e1 = new Error('No hay conexión con el servidor. Revise su internet e intente de nuevo.');
      e1.code = 'RED';
      throw e1;
    }
    let j;
    try { j = await res.json(); } catch (e) {
      const e2 = new Error('El servidor respondió de forma inesperada. Intente de nuevo en un momento.');
      e2.code = 'RED';
      throw e2;
    }
    if (!j.ok) { const e3 = new Error(j.error || 'Ocurrió un error.'); e3.code = j.code; throw e3; }
    return j.data;
  }

  /** Edad a partir de DD/MM/AAAA: {anios, meses, dias} o null si la fecha no es válida o es futura. */
  function edadDe(s) {
    const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(String(s || ''));
    if (!m) return null;
    const d = Number(m[1]), mes = Number(m[2]), a = Number(m[3]);
    if (a < 1900 || mes < 1 || mes > 12 || d < 1 || d > new Date(a, mes, 0).getDate()) return null;
    const nac = new Date(a, mes - 1, d), hoy = new Date();
    hoy.setHours(0, 0, 0, 0);
    if (nac > hoy) return null;
    let meses = (hoy.getFullYear() - a) * 12 + (hoy.getMonth() - (mes - 1));
    if (hoy.getDate() < d) meses--;
    return { anios: Math.floor(meses / 12), meses: meses, dias: Math.round((hoy - nac) / 86400000) };
  }
  function textoEdad(e) {
    if (!e) return '';
    if (e.anios >= 2) return e.anios + ' años';
    if (e.anios === 1) return '1 año (' + e.meses + ' meses)';
    if (e.meses >= 1) return e.meses === 1 ? '1 mes' : e.meses + ' meses';
    return e.dias === 1 ? '1 día' : e.dias + ' días';
  }

  /* ---------- estado del formulario ---------- */
  async function cargarEstado(silencioso) {
    if (E.cargando) return;
    E.cargando = true;
    try {
      E.estado = await api('estado');
      E.errorEstado = '';
    } catch (e) {
      E.errorEstado = e.message;
    }
    E.cargando = false;
    // No se repinta mientras la persona escribe: solo cambia algo si el formulario se cerró o pide código.
    if (!silencioso || !E.form || (!E.form.sucio && !E.form.enviado)) pintar();
  }

  /* ---------- pantallas ---------- */
  function barra() {
    return h('header', { class: 'barra' }, h('div', { class: 'barra-int' },
      h('img', { class: 'logo', src: 'icons/icon-192.png', alt: '' }),
      h('h1', null, 'Cardiología · Hospitales periféricos', h('small', null, 'Solicitud de estudio cardiológico')),
      E.instalar ? h('button', { class: 'btn-barra', onclick: instalarApp }, 'Instalar') : null));
  }

  function pintar() {
    $app.textContent = '';
    $app.appendChild(barra());
    const main = h('main', { class: 'contenido' });
    $app.appendChild(main);
    if (E.form && E.form.enviado) { pintarExito(main); return; }
    if (E.estado && !E.estado.activo) { pintarCerrado(main); return; }
    if (!E.form) nuevoFormulario();
    main.appendChild(h('section', { class: 'leyenda' },
      h('h2', null, 'SOLICITUD DE ESTUDIO CARDIOLÓGICO'),
      h('p', null, 'Para hospitales de la red que no cuentan con servicio de Cardiología. Todas las preguntas son obligatorias, salvo las marcadas como opcionales.'),
      E.form.recordados ? h('div', { class: 'recordados' }, h('span', null, 'Hospital, especialidad, médico y teléfono se llenaron con su última solicitud en este dispositivo.'),
        h('button', { type: 'button', onclick: olvidarRecordados }, 'Borrarlos')) : null));
    if (E.errorEstado) {
      main.appendChild(h('div', { class: 'aviso alerta', role: 'status' }, h('strong', null, 'Sin conexión con el servidor por ahora'),
        'Puede ir llenando la solicitud; se enviará cuando haya conexión.'));
    }
    main.appendChild(construirFormulario());
  }

  function pintarCerrado(main) {
    main.appendChild(h('div', { class: 'tarjeta' },
      h('div', { class: 'encabezado-form' }, h('h2', null, 'Solicitud de estudio cardiológico'), h('span', { class: 'pastilla cerrado' }, 'Cerrado')),
      h('div', { class: 'aviso alerta' }, h('strong', null, 'El formulario no está recibiendo solicitudes en este momento.'), E.estado.mensaje || ''),
      h('p', { class: 'nota-oblig' }, 'Si el caso no puede esperar, comuníquese directamente con el Servicio de Cardiología.'),
      h('div', { class: 'acciones' }, h('button', { class: 'btn primario', onclick: function () { cargarEstado(); } }, E.cargando ? 'Actualizando…' : 'Volver a consultar'))));
  }

  function nuevoFormulario() {
    const previos = leerRecordados();
    const valores = {};
    RECORDADOS.forEach(function (k) { if (previos[k]) valores[k] = previos[k]; });
    if (valores.hospital && HOSPITALES.indexOf(valores.hospital) < 0) delete valores.hospital;
    if (valores.especialidad && ESPECIALIDADES.indexOf(valores.especialidad) < 0) delete valores.especialidad;
    E.form = { valores: valores, archivos: {}, errores: {}, sucio: false, idCliente: uuid(), codigo: previos.codigo || '', enviado: null,
      recordados: Object.keys(valores).length > 0 };
  }

  function olvidarRecordados() {
    guardarRecordados(null);
    RECORDADOS.forEach(function (k) { delete E.form.valores[k]; });
    E.form.recordados = false;
    pintar();
  }

  /* ---------- formulario ---------- */
  function construirFormulario() {
    const F = E.form;
    const rejilla = h('div', { class: 'rejilla' });
    const cajaError = h('div');
    if (E.estado && E.estado.requiere_codigo) {
      rejilla.appendChild(h('div', { class: 'campo ancho', id: 'campo-codigo' },
        h('label', { for: 'in-codigo' }, 'Código de acceso'),
        h('input', { id: 'in-codigo', type: 'text', autocomplete: 'off', maxlength: 20, value: F.codigo,
          oninput: function (ev) { F.codigo = ev.target.value.trim(); limpiarError('codigo'); } }),
        h('div', { class: 'ayuda' }, 'Lo proporciona el Servicio de Cardiología.'),
        h('div', { class: 'msg', id: 'msg-codigo', role: 'alert' }, F.errores.codigo || '')));
      if (F.errores.codigo) rejilla.lastChild.classList.add('mal');
    }
    CAMPOS.forEach(function (c, i) { rejilla.appendChild(construirCampo(c, i + 1)); });
    aplicarCondiciones(rejilla);
    const btn = h('button', { class: 'btn primario grande', type: 'submit' }, 'Enviar solicitud');
    return h('form', { novalidate: true, autocomplete: 'off', onsubmit: function (ev) { ev.preventDefault(); enviar(cajaError, btn); } },
      h('div', { class: 'tarjeta' }, rejilla), cajaError, btn);
  }

  function aplica(c) {
    const estudio = E.form.valores.estudio;
    return (!c.si || estudio === c.si) && (!c.no || estudio !== c.no);
  }
  /** Estudios que puede pedir el hospital elegido. */
  function estudiosDelHospital(hospital) {
    return ESTUDIOS.filter(function (e) { return e !== TRASPLANTE || hospital === HOSPITAL_TRASPLANTE; });
  }
  /** Al cambiar el hospital: rehace la lista de estudios; si el elegido ya no aplica, lo quita y lo avisa. */
  function actualizarEstudios() {
    const F = E.form, sel = document.getElementById('in-estudio');
    if (!sel) return;
    const op = estudiosDelHospital(F.valores.hospital);
    let quitado = false;
    if (F.valores.estudio && op.indexOf(F.valores.estudio) < 0) {
      // Mientras escribe el hospital (aún vacío) se conserva; si elige otro hospital, se quita.
      if (!F.valores.hospital) op.push(F.valores.estudio); else { quitado = true; F.valores.estudio = ''; }
    }
    sel.textContent = '';
    agregar(sel, [h('option', { value: '' }, 'Seleccione…')].concat(op.map(function (s) { return h('option', { value: s, selected: F.valores.estudio === s }, s); })));
    if (quitado) ponerError('estudio', 'La evaluación preoperatoria para trasplante renal solo se ofrece al Hospital Nacional Zacamil. Elija otro estudio.');
    aplicarCondiciones();
  }
  /** Muestra u oculta los campos que dependen del estudio y numera de nuevo las preguntas visibles. */
  function aplicarCondiciones(raiz) {
    let n = 0;
    CAMPOS.forEach(function (c) {
      const caja = (raiz || document).querySelector('#campo-' + c.k);
      if (!caja) return;
      const ver = aplica(c);
      caja.hidden = !ver;
      if (c.anchoSi) caja.classList.toggle('ancho', E.form.valores.estudio === c.anchoSi);
      if (ver && c.tipo !== 'seccion') caja.querySelector('.num').textContent = (++n) + '.';
    });
    const adv = (raiz || document).querySelector('#advertencia-estudio');
    if (adv) adv.hidden = ESTUDIOS_CON_STAFF.indexOf(E.form.valores.estudio) < 0;
  }

  function marcarSucio() { if (E.form) E.form.sucio = true; }
  function soloDigitos(el, max) {
    const v = el.value.replace(/\D/g, '').slice(0, max);
    if (v !== el.value) el.value = v;
    return v;
  }

  function construirCampo(c, n) {
    const F = E.form;
    const id = 'in-' + c.k;
    if (c.tipo === 'seccion') {
      return h('div', { class: 'campo ancho seccion-form', id: 'campo-' + c.k }, h('h3', null, c.t), c.texto ? h('p', null, c.texto) : null);
    }
    const etiqueta = [h('span', { class: 'num' }, n + '.'), c.t, c.opcional ? h('span', { class: 'opcional' }, ' (opcional)') : null];
    const msg = h('div', { class: 'msg', id: 'msg-' + c.k, role: 'alert' });
    const caja = h('div', { class: 'campo' + (c.ancho ? ' ancho' : ''), id: 'campo-' + c.k });
    const poner = function (v) { F.valores[c.k] = v; marcarSucio(); limpiarError(c.k); };
    let control;

    if (c.tipo === 'radio') {
      control = h('div', { class: 'opciones dos', role: 'radiogroup', 'aria-labelledby': 'etq-' + c.k },
        c.op.map(function (o, i) {
          return h('label', { class: 'opcion' + (c.k === 'prioridad' ? ' p' + (i + 1) : '') },
            h('input', { type: 'radio', name: c.k, value: o, checked: F.valores[c.k] === o, onchange: function () { poner(o); } }), o);
        }));
      agregar(caja, [h('div', { class: 'etq', id: 'etq-' + c.k }, etiqueta), control]);
    } else if (c.tipo === 'lista') {
      control = h('select', { id: id, onchange: function (ev) { poner(ev.target.value); if (c.k === 'estudio') aplicarCondiciones(); } },
        h('option', { value: '' }, 'Seleccione…'),
        (c.k === 'estudio' ? estudiosDelHospital(F.valores.hospital) : c.op).map(function (s) { return h('option', { value: s, selected: F.valores[c.k] === s }, s); }));
      agregar(caja, [h('label', { for: id }, etiqueta), control,
        c.k === 'estudio' ? h('div', { class: 'aviso alerta advertencia', id: 'advertencia-estudio', role: 'note', hidden: true },
          h('strong', null, 'Importante'), ADVERTENCIA_STAFF) : null]);
    } else if (c.tipo === 'hospital') {
      agregar(caja, [h('label', { for: id, id: 'etq-' + c.k }, etiqueta), buscadorHospital(id, function (v) { poner(v); actualizarEstudios(); })]);
    } else if (c.tipo === 'especialidad') {
      const otra = h('input', { id: 'in-especialidad_otra', type: 'text', maxlength: 60, placeholder: 'Escriba la especialidad', value: F.valores.especialidad_otra || '',
        'aria-label': 'Otra especialidad', autocapitalize: 'words',
        oninput: function (ev) { F.valores.especialidad_otra = ev.target.value; marcarSucio(); limpiarError(c.k); } });
      const cajaOtra = h('div', { style: 'margin-top:8px' + (F.valores.especialidad === 'Otro' ? '' : ';display:none') }, otra);
      control = h('select', { id: id, onchange: function (ev) {
        poner(ev.target.value);
        const es = ev.target.value === 'Otro';
        cajaOtra.style.display = es ? '' : 'none';
        if (es) otra.focus();
      } }, h('option', { value: '' }, 'Seleccione…'),
      ESPECIALIDADES.map(function (s) { return h('option', { value: s, selected: F.valores[c.k] === s }, s); }));
      agregar(caja, [h('label', { for: id }, etiqueta), control, cajaOtra]);
    } else if (c.tipo === 'area') {
      control = h('textarea', { id: id, maxlength: 2000, rows: 3, oninput: function (ev) { poner(ev.target.value); } }, F.valores[c.k] || '');
      agregar(caja, [h('label', { for: id }, etiqueta), control]);
    } else if (c.tipo === 'texto') {
      control = h('input', { id: id, type: 'text', maxlength: c.max, value: F.valores[c.k] || '', autocapitalize: c.mayus ? 'characters' : 'words',
        spellcheck: c.mayus ? 'false' : null, oninput: function (ev) { poner(ev.target.value); } });
      agregar(caja, [h('label', { for: id }, etiqueta), control]);
    } else if (c.tipo === 'decimal' || c.tipo === 'telefono') {
      // Sin "maxlength": el filtro de abajo recorta, y así se puede pegar un número con espacios o guiones.
      control = h('input', { id: id, type: 'text', inputmode: c.tipo === 'decimal' ? 'decimal' : 'tel', value: F.valores[c.k] || '',
        placeholder: c.tipo === 'telefono' ? '0000-0000' : '', autocomplete: c.k === 'contacto' ? 'tel-national' : 'off',
        oninput: function (ev) {
          const el = ev.target;
          let v;
          if (c.tipo === 'decimal') {
            v = el.value.replace(',', '.').replace(/[^\d.]/g, '');
            const p = v.split('.');
            v = p[0].slice(0, c.enteros) + (p.length > 1 ? '.' + p.slice(1).join('').slice(0, c.decimales) : '');
          } else {
            v = formatoTelefono(el.value);
          }
          if (v !== el.value) el.value = v;
          poner(v);
        } });
      agregar(caja, [h('label', { for: id }, etiqueta),
        c.sufijo ? h('div', { class: 'con-sufijo' }, control, h('span', null, c.sufijo)) : control]);
    } else if (c.tipo === 'presion') {
      // Dos casillas: sistólica / diastólica. Pasa sola a la segunda al escribir 3 cifras, o con "/".
      const previo = String(F.valores[c.k] || '').split('/');
      const entradas = [];
      const actualizar = function () {
        const partes = entradas.map(function (x) { return x.value; });
        poner(partes.some(Boolean) ? partes.join('/') : '');
      };
      ['Sistólica', 'Diastólica'].forEach(function (nombre, i) {
        const inp = h('input', { type: 'text', inputmode: 'numeric', maxlength: 3, class: 'seg-3', placeholder: i ? 'Diast.' : 'Sist.',
          'aria-label': 'Presión ' + nombre.toLowerCase() + ' (mmHg)', id: i === 0 ? id : null, value: previo[i] || '',
          oninput: function (ev) {
            const v = soloDigitos(ev.target, 3);
            actualizar();
            if (v.length === 3 && entradas[i + 1]) entradas[i + 1].focus();
          },
          onkeydown: function (ev) {
            if ((ev.key === '/' || ev.key === '-' || ev.key === ' ' || ev.key === '.') && entradas[i + 1]) { ev.preventDefault(); if (ev.target.value) entradas[i + 1].focus(); }
            if (ev.key === 'Backspace' && !ev.target.value && entradas[i - 1]) entradas[i - 1].focus();
          } });
        entradas.push(inp);
      });
      const grupo = h('div', { class: 'segmentos', role: 'group', 'aria-labelledby': 'etq-' + c.k },
        entradas[0], h('span', { class: 'sep', 'aria-hidden': 'true' }, '/'), entradas[1], h('span', { class: 'sufijo-pa' }, 'mmHg'));
      agregar(caja, [h('div', { class: 'etq', id: 'etq-' + c.k }, etiqueta), grupo]);
    } else if (c.tipo === 'fecha') {
      const largos = [2, 2, 4], ph = ['DD', 'MM', 'AAAA'], aria = ['Día de nacimiento', 'Mes de nacimiento', 'Año de nacimiento'];
      const previo = String(F.valores[c.k] || '').split('/');
      const entradas = [];
      const calculo = h('div', { class: 'calculo', 'aria-live': 'polite' });
      const mostrarEdad = function () {
        calculo.textContent = '';
        const e = edadDe(F.valores[c.k]);
        if (e) agregar(calculo, ['Edad: ', h('b', null, textoEdad(e))]);
      };
      const actualizar = function () {
        const partes = entradas.map(function (x) { return x.value; });
        poner(partes.some(Boolean) ? partes.join('/') : '');
        mostrarEdad();
      };
      largos.forEach(function (largo, i) {
        const inp = h('input', { type: 'text', inputmode: 'numeric', maxlength: largo, class: 'seg-' + largo, placeholder: ph[i],
          'aria-label': aria[i], id: i === 0 ? id : null, value: previo[i] || '',
          oninput: function (ev) {
            const v = soloDigitos(ev.target, largo);
            actualizar();
            if (v.length === largo && entradas[i + 1]) entradas[i + 1].focus();
          },
          onblur: function (ev) { if (i < 2 && ev.target.value.length === 1) { ev.target.value = '0' + ev.target.value; actualizar(); } },
          onkeydown: function (ev) {
            if ((ev.key === '/' || ev.key === '-' || ev.key === ' ' || ev.key === '.') && entradas[i + 1]) { ev.preventDefault(); if (ev.target.value) entradas[i + 1].focus(); }
            if (ev.key === 'Backspace' && !ev.target.value && entradas[i - 1]) entradas[i - 1].focus();
          } });
        entradas.push(inp);
      });
      const grupo = h('div', { class: 'segmentos', role: 'group', 'aria-labelledby': 'etq-' + c.k });
      entradas.forEach(function (inp, i) { if (i) grupo.appendChild(h('span', { class: 'sep', 'aria-hidden': 'true' }, '/')); grupo.appendChild(inp); });
      mostrarEdad();
      agregar(caja, [h('div', { class: 'etq', id: 'etq-' + c.k }, etiqueta), grupo, calculo]);
    } else if (c.tipo === 'archivo') {
      const zona = h('div', { class: 'zona' });
      const pintarZona = function () {
        zona.textContent = '';
        const arch = F.archivos[c.k];
        const entrada = h('input', { type: 'file', id: id, accept: c.soloPdf ? '.pdf,application/pdf' : '.jpg,.jpeg,.png,.pdf,image/jpeg,image/png,application/pdf',
          onchange: async function (ev) {
            const f = ev.target.files && ev.target.files[0];
            if (!f) return;
            limpiarError(c.k);
            zona.textContent = 'Preparando archivo…';
            try { F.archivos[c.k] = await prepararArchivo(f, c.soloPdf); marcarSucio(); } catch (e) { delete F.archivos[c.k]; ponerError(c.k, e.message); }
            pintarZona();
          } });
        if (arch) {
          const editar = arch.vista ? h('button', { type: 'button', class: 'btn', onclick: async function () {
            const r = await abrirEditor(arch, c.t);
            if (!r) return;
            Object.assign(arch, r);
            marcarSucio();
            pintarZona();
          } }, 'Editar') : null;
          agregar(zona, [
            arch.vista ? h('img', { class: 'mini', src: arch.vista, alt: 'Vista previa' }) : h('div', { class: 'mini' }, 'PDF'),
            h('div', { class: 'info' }, h('b', null, arch.nombre), h('span', null, tamano(arch.blob.size) + (arch.editada ? ' · editada' : ''))),
            h('div', { class: 'botones-archivo' }, editar, h('label', { class: 'btn', for: id }, 'Cambiar'),
              c.opcional ? h('button', { type: 'button', class: 'btn', onclick: function () { delete F.archivos[c.k]; marcarSucio(); pintarZona(); } }, 'Quitar') : null), entrada]);
        } else {
          agregar(zona, [h('div', { class: 'info' }, h('b', null, 'Ningún archivo seleccionado'), h('span', null, c.soloPdf ? 'Solo PDF · máximo 8 MB' : 'Foto o PDF · JPG, PNG o PDF · máximo 8 MB')),
            h('label', { class: 'btn', for: id }, 'Cargar archivo'), entrada]);
        }
      };
      pintarZona();
      agregar(caja, [h('div', { class: 'etq' }, etiqueta),
        c.descarga ? h('a', { class: 'btn descarga', href: HOJA_SEGURIDAD, download: 'Hoja de seguridad - resonancia magnetica.pdf', target: '_blank', rel: 'noopener' },
          h('span', { 'aria-hidden': 'true' }, '⬇'), c.descarga) : null,
        zona]);
    }
    if (c.ayuda) caja.appendChild(h('div', { class: 'ayuda' }, c.ayuda));
    caja.appendChild(msg);
    if (F.errores[c.k]) { caja.classList.add('mal'); msg.textContent = F.errores[c.k]; }
    return caja;
  }

  /* ---------- buscador de hospital (lista desplegable con búsqueda) ---------- */
  function buscadorHospital(id, poner) {
    const F = E.form;
    const idLista = 'lista-hospital';
    const input = h('input', { id: id, type: 'text', role: 'combobox', 'aria-expanded': 'false', 'aria-controls': idLista, 'aria-autocomplete': 'list',
      autocomplete: 'off', spellcheck: 'false', placeholder: 'Escriba para buscar…', value: F.valores.hospital || '' });
    const lista = h('ul', { id: idLista, role: 'listbox', class: 'combo-lista', hidden: true, 'aria-label': 'Hospitales' });
    const btn = h('button', { type: 'button', class: 'combo-btn', tabindex: '-1', 'aria-label': 'Mostrar todos los hospitales' }, '▾');
    let visibles = [], activo = -1;

    const resaltar = function (texto, palabras) {
      if (!palabras.length) return texto;
      const n = norm(texto);
      const marcas = new Array(texto.length).fill(false);
      palabras.forEach(function (p) { let i = n.indexOf(p); while (i >= 0) { for (let j = i; j < i + p.length; j++) marcas[j] = true; i = n.indexOf(p, i + p.length); } });
      const partes = [];
      let i = 0;
      while (i < texto.length) {
        let j = i;
        while (j < texto.length && marcas[j] === marcas[i]) j++;
        partes.push(marcas[i] ? h('mark', null, texto.slice(i, j)) : texto.slice(i, j));
        i = j;
      }
      return partes;
    };
    const abrir = function (todos) {
      const q = todos ? '' : norm(input.value).replace(/["“”.,]/g, ' ').trim();
      const palabras = q ? q.split(/\s+/).filter(function (p) { return p && p !== 'h' && p !== 'n'; }) : [];
      visibles = HOSPITALES.filter(function (x) { const n = norm(x); return palabras.every(function (p) { return n.indexOf(p) >= 0; }); });
      lista.textContent = '';
      activo = visibles.indexOf(F.valores.hospital);
      if (!visibles.length) lista.appendChild(h('li', { class: 'nada', role: 'option', 'aria-disabled': 'true' }, 'No se encontró ningún hospital con ese texto.'));
      visibles.forEach(function (x, i) {
        lista.appendChild(h('li', { id: 'hosp-' + i, role: 'option', class: x === F.valores.hospital ? 'elegido' : '', 'aria-selected': String(i === activo),
          onpointerdown: function (ev) { ev.preventDefault(); elegir(x); } }, resaltar(x, palabras)));
      });
      lista.hidden = false;
      input.setAttribute('aria-expanded', 'true');
      marcarActivo();
    };
    const cerrar = function () { lista.hidden = true; input.setAttribute('aria-expanded', 'false'); input.removeAttribute('aria-activedescendant'); };
    const marcarActivo = function () {
      Array.prototype.forEach.call(lista.children, function (li, i) { li.setAttribute('aria-selected', String(i === activo)); });
      if (activo >= 0 && lista.children[activo]) {
        input.setAttribute('aria-activedescendant', 'hosp-' + activo);
        lista.children[activo].scrollIntoView({ block: 'nearest' });
      } else input.removeAttribute('aria-activedescendant');
    };
    const elegir = function (x) { input.value = x; poner(x); cerrar(); };

    input.addEventListener('focus', function () {
      if (focoProgramado) return;
      if (window.matchMedia('(max-width: 640px)').matches) setTimeout(function () { input.scrollIntoView({ block: 'start', behavior: 'smooth' }); }, 250);
      abrir(input.value === F.valores.hospital);
    });
    input.addEventListener('click', function () { if (lista.hidden) abrir(input.value === F.valores.hospital); });
    input.addEventListener('input', function () {
      if (input.value !== F.valores.hospital) poner('');
      abrir(false);
    });
    input.addEventListener('keydown', function (ev) {
      if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') {
        ev.preventDefault();
        if (lista.hidden) { abrir(false); return; }
        if (!visibles.length) return;
        activo = ev.key === 'ArrowDown' ? Math.min(visibles.length - 1, activo + 1) : Math.max(0, activo - 1);
        marcarActivo();
      } else if (ev.key === 'Enter') {
        if (!lista.hidden && visibles.length) { ev.preventDefault(); elegir(visibles[activo >= 0 ? activo : 0]); }
      } else if (ev.key === 'Escape') { cerrar(); }
    });
    input.addEventListener('blur', function () {
      cerrar();
      if (!F.valores.hospital) {
        const exacto = HOSPITALES.filter(function (x) { return norm(x) === norm(input.value.trim()); })[0];
        if (exacto) elegir(exacto);
      }
    });
    btn.addEventListener('pointerdown', function (ev) { ev.preventDefault(); });
    btn.addEventListener('click', function () { if (lista.hidden) { input.focus(); abrir(true); } else cerrar(); });
    return h('div', { class: 'combo' }, input, btn, lista);
  }

  function ponerError(k, texto) {
    if (E.form) E.form.errores[k] = texto;
    const caja = document.getElementById('campo-' + k), msg = document.getElementById('msg-' + k);
    if (caja) caja.classList.add('mal');
    if (msg) msg.textContent = texto;
  }
  function limpiarError(k) {
    if (E.form) delete E.form.errores[k];
    const caja = document.getElementById('campo-' + k), msg = document.getElementById('msg-' + k);
    if (caja) caja.classList.remove('mal');
    if (msg) msg.textContent = '';
    actualizarResumen();
  }
  /** Mantiene al día el aviso "Faltan N preguntas" mientras la persona corrige. */
  function actualizarResumen() {
    const resumen = document.getElementById('resumen-errores');
    if (!resumen || !E.form) return;
    const n = Object.keys(E.form.errores).length;
    if (!n) { resumen.remove(); return; }
    resumen.firstChild.textContent = n === 1 ? 'Falta 1 pregunta por corregir' : 'Faltan ' + n + ' preguntas por corregir';
  }

  /* ---------- archivos ---------- */
  function leerDataUrl(blob) {
    return new Promise(function (ok, mal) {
      const r = new FileReader();
      r.onload = function () { ok(String(r.result)); };
      r.onerror = function () { mal(new Error('No se pudo leer el archivo.')); };
      r.readAsDataURL(blob);
    });
  }
  function cargarImagen(url) {
    return new Promise(function (ok, mal) {
      const img = new Image();
      img.onload = function () { ok(img); };
      img.onerror = function () { mal(new Error('No se pudo abrir la imagen. Pruebe con otra foto.')); };
      img.src = url;
    });
  }
  /** Valida el tipo y reduce las fotos grandes para que el envío sea rápido con mala conexión. */
  async function prepararArchivo(file, soloPdf) {
    const nombre = file.name || 'archivo';
    const ext = (nombre.split('.').pop() || '').toLowerCase();
    const esPdf = file.type === 'application/pdf' || ext === 'pdf';
    const esImg = /^image\/(jpeg|png)$/.test(file.type) || ['jpg', 'jpeg', 'png'].indexOf(ext) >= 0;
    if (soloPdf && !esPdf) throw new Error('Este archivo debe ser PDF.');
    if (!esPdf && !esImg) throw new Error('Formato no permitido. Use JPG, JPEG, PNG o PDF.');
    if (esPdf) {
      if (file.size > MAX_BYTES) throw new Error('El PDF pesa ' + tamano(file.size) + '. El máximo es 8 MB.');
      return { blob: file, nombre: nombre, vista: '' };
    }
    const url = URL.createObjectURL(file);
    let blob = file;
    try {
      const img = await cargarImagen(url);
      const LADO = 2200;
      const escala = Math.min(1, LADO / Math.max(img.naturalWidth, img.naturalHeight));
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
    } finally {
      URL.revokeObjectURL(url);
    }
    if (blob.size > MAX_BYTES) throw new Error('La imagen pesa ' + tamano(blob.size) + '. El máximo es 8 MB.');
    // "original" se conserva para que cada edición parta de la foto sin pérdidas acumuladas.
    return { blob: blob, nombre: nombre, vista: await leerDataUrl(blob), original: blob, edicion: { giro: 0, recorte: null }, editada: false };
  }

  /* ---------- editor de imagen: girar y recortar ---------- */
  const RECORTE_COMPLETO = { x: 0, y: 0, w: 1, h: 1 };
  const RECORTE_MIN = 0.08; // el recorte no puede ser menor que el 8 % del lado

  /** Gira el rectángulo de recorte (coordenadas de 0 a 1) junto con la imagen. */
  function girarRecorte(r, sentido) {
    return sentido > 0 ? { x: 1 - (r.y + r.h), y: r.x, w: r.h, h: r.w } : { x: r.y, y: 1 - (r.x + r.w), w: r.h, h: r.w };
  }

  /** Dibuja la imagen girada "giro" cuartos de vuelta (horario) en un lienzo de ancho x alto. */
  function dibujarGirada(g, img, giro, ancho, alto) {
    g.save();
    g.fillStyle = '#fff';
    g.fillRect(0, 0, ancho, alto);
    g.translate(ancho / 2, alto / 2);
    g.rotate(giro * Math.PI / 2);
    const impar = giro % 2 === 1;
    const w = impar ? alto : ancho, hh = impar ? ancho : alto;
    g.drawImage(img, -w / 2, -hh / 2, w, hh);
    g.restore();
  }

  /** Abre el editor. Devuelve una promesa con {blob, vista, edicion, editada} o null si se cancela. */
  function abrirEditor(arch, titulo) {
    return new Promise(async function (resolver) {
      const url = URL.createObjectURL(arch.original || arch.blob);
      let img;
      try { img = await cargarImagen(url); } catch (e) { URL.revokeObjectURL(url); alert(e.message); resolver(null); return; }
      let giro = arch.edicion ? arch.edicion.giro : 0;
      let rec = Object.assign({}, (arch.edicion && arch.edicion.recorte) || RECORTE_COMPLETO);

      const lienzo = h('canvas', { class: 'ed-lienzo', 'aria-label': 'Imagen a editar' });
      const caja = h('div', { class: 'ed-recorte', 'data-modo': 'mover', 'aria-label': 'Área de recorte. Arrástrela para moverla.' },
        ['n', 's', 'e', 'w', 'nw', 'ne', 'sw', 'se'].map(function (m) { return h('span', { class: 'ed-asa ed-' + m, 'data-modo': m }); }));
      const marco = h('div', { class: 'ed-marco' }, lienzo, caja);
      const escenario = h('div', { class: 'ed-escenario' }, marco);
      const capa = h('div', { class: 'capa editor', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Editar ' + titulo });

      const cerrar = function (valor) {
        window.removeEventListener('resize', dibujar);
        document.removeEventListener('keydown', tecla);
        URL.revokeObjectURL(url);
        capa.remove();
        document.body.style.overflow = '';
        resolver(valor);
      };
      const tecla = function (ev) { if (ev.key === 'Escape') cerrar(null); };

      function dibujar() {
        const impar = giro % 2 === 1;
        const rw = impar ? img.naturalHeight : img.naturalWidth, rh = impar ? img.naturalWidth : img.naturalHeight;
        const dispW = Math.max(120, escenario.clientWidth - 24), dispH = Math.max(120, escenario.clientHeight - 24);
        const k = Math.min(dispW / rw, dispH / rh);
        const w = Math.round(rw * k), hh = Math.round(rh * k);
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        lienzo.width = Math.round(w * dpr);
        lienzo.height = Math.round(hh * dpr);
        marco.style.width = w + 'px';
        marco.style.height = hh + 'px';
        dibujarGirada(lienzo.getContext('2d'), img, giro, lienzo.width, lienzo.height);
        pintarRecorte();
      }
      function pintarRecorte() {
        caja.style.left = (rec.x * 100) + '%';
        caja.style.top = (rec.y * 100) + '%';
        caja.style.width = (rec.w * 100) + '%';
        caja.style.height = (rec.h * 100) + '%';
      }

      // Arrastre con dedo o ratón: mover el recuadro o estirarlo desde sus bordes y esquinas.
      let arrastre = null;
      caja.addEventListener('pointerdown', function (ev) {
        ev.preventDefault();
        caja.setPointerCapture(ev.pointerId);
        arrastre = { modo: ev.target.getAttribute('data-modo') || 'mover', x0: ev.clientX, y0: ev.clientY, r0: Object.assign({}, rec),
          W: marco.clientWidth, H: marco.clientHeight };
      });
      caja.addEventListener('pointermove', function (ev) {
        if (!arrastre) return;
        const a = arrastre, dx = (ev.clientX - a.x0) / a.W, dy = (ev.clientY - a.y0) / a.H, r = a.r0;
        const lim = function (v, mn, mx) { return Math.max(mn, Math.min(mx, v)); };
        const n = Object.assign({}, r);
        if (a.modo === 'mover') {
          n.x = lim(r.x + dx, 0, 1 - r.w);
          n.y = lim(r.y + dy, 0, 1 - r.h);
        } else {
          if (a.modo.indexOf('w') >= 0) { n.x = lim(r.x + dx, 0, r.x + r.w - RECORTE_MIN); n.w = r.x + r.w - n.x; }
          if (a.modo.indexOf('e') >= 0) { n.w = lim(r.w + dx, RECORTE_MIN, 1 - r.x); }
          if (a.modo.indexOf('n') >= 0) { n.y = lim(r.y + dy, 0, r.y + r.h - RECORTE_MIN); n.h = r.y + r.h - n.y; }
          if (a.modo.indexOf('s') >= 0) { n.h = lim(r.h + dy, RECORTE_MIN, 1 - r.y); }
        }
        rec = n;
        pintarRecorte();
      });
      const soltar = function () { arrastre = null; };
      caja.addEventListener('pointerup', soltar);
      caja.addEventListener('pointercancel', soltar);

      const girar = function (sentido) {
        giro = (giro + sentido + 4) % 4;
        rec = girarRecorte(rec, sentido);
        dibujar();
      };

      async function aplicar(btn) {
        const completo = rec.x <= 0.001 && rec.y <= 0.001 && rec.w >= 0.999 && rec.h >= 0.999;
        if (giro === 0 && completo) {
          const b0 = arch.original || arch.blob;
          cerrar({ blob: b0, vista: await leerDataUrl(b0), edicion: { giro: 0, recorte: null }, editada: false });
          return;
        }
        btn.disabled = true;
        btn.textContent = 'Guardando…';
        const impar = giro % 2 === 1;
        const rw = impar ? img.naturalHeight : img.naturalWidth, rh = impar ? img.naturalWidth : img.naturalHeight;
        const girada = document.createElement('canvas');
        girada.width = rw;
        girada.height = rh;
        dibujarGirada(girada.getContext('2d'), img, giro, rw, rh);
        const px = Math.round(rec.x * rw), py = Math.round(rec.y * rh);
        const pw = Math.max(1, Math.round(rec.w * rw)), ph = Math.max(1, Math.round(rec.h * rh));
        const salida = document.createElement('canvas');
        salida.width = pw;
        salida.height = ph;
        salida.getContext('2d').drawImage(girada, px, py, pw, ph, 0, 0, pw, ph);
        const blob = await new Promise(function (ok) { salida.toBlob(ok, 'image/jpeg', 0.9); });
        if (!blob) { btn.disabled = false; btn.textContent = 'Aplicar'; alert('No se pudo guardar la imagen editada.'); return; }
        cerrar({ blob: blob, vista: await leerDataUrl(blob), edicion: { giro: giro, recorte: completo ? null : rec }, editada: true });
      }

      const btnAplicar = h('button', { type: 'button', class: 'btn primario', onclick: function (ev) { aplicar(ev.currentTarget); } }, 'Aplicar');
      agregar(capa, h('div', { class: 'ed-caja' },
        h('div', { class: 'ed-cab' }, h('strong', null, 'Editar ' + titulo),
          h('span', null, 'Arrastre el recuadro o sus bordes para recortar.')),
        escenario,
        h('div', { class: 'ed-barra' },
          h('div', { class: 'ed-grupo' },
            h('button', { type: 'button', class: 'btn', onclick: function () { girar(-1); }, 'aria-label': 'Girar a la izquierda' }, '⟲ Girar'),
            h('button', { type: 'button', class: 'btn', onclick: function () { girar(1); }, 'aria-label': 'Girar a la derecha' }, 'Girar ⟳'),
            h('button', { type: 'button', class: 'btn', onclick: function () { giro = 0; rec = Object.assign({}, RECORTE_COMPLETO); dibujar(); } }, 'Restablecer')),
          h('div', { class: 'ed-grupo' },
            h('button', { type: 'button', class: 'btn', onclick: function () { cerrar(null); } }, 'Cancelar'),
            btnAplicar))));
      document.body.appendChild(capa);
      document.body.style.overflow = 'hidden';
      window.addEventListener('resize', dibujar);
      document.addEventListener('keydown', tecla);
      dibujar();
      btnAplicar.focus();
    });
  }

  /* ---------- validación y envío ---------- */
  function validar() {
    const F = E.form, v = F.valores, err = {};
    CAMPOS.forEach(function (c) {
      if (!aplica(c) || c.tipo === 'seccion') return;
      const valor = c.tipo === 'archivo' ? F.archivos[c.k] : String(v[c.k] || '').trim();
      if (!valor && c.opcional) return;
      if (!valor) {
        err[c.k] = c.tipo === 'archivo' ? 'Cargue el archivo.' : c.tipo === 'hospital' && String((document.getElementById('in-hospital') || {}).value || '').trim()
          ? 'Elija un hospital de la lista.' : 'Esta pregunta es obligatoria.';
        return;
      }
      if (c.k === 'especialidad' && valor === 'Otro' && String(v.especialidad_otra || '').trim().length < 3) err[c.k] = 'Escriba cuál es la especialidad.';
      if (c.k === 'nombre' && valor.length < 3) err[c.k] = 'Escriba el nombre completo.';
      if (c.k === 'estudio' && estudiosDelHospital(v.hospital).indexOf(valor) < 0) err[c.k] = 'Este estudio solo se ofrece al Hospital Nacional Zacamil.';
      if (c.k === 'medico' && valor.length < 3) err[c.k] = 'Escriba el nombre del médico.';
      if (c.k === 'expediente' && !/^[A-Za-z0-9][A-Za-z0-9 .\/-]*$/.test(valor)) err[c.k] = 'Use solo números, letras, guion o diagonal.';
      if (c.k === 'fecha_nacimiento') {
        const e = edadDe(valor);
        if (!e) err[c.k] = 'Escriba una fecha real y no futura (DD/MM/AAAA).';
        else if (e.anios > 120) err[c.k] = 'Revise el año de nacimiento.';
      }
      if (c.k === 'peso' && !(Number(valor) >= 0.3 && Number(valor) <= 400)) err[c.k] = 'Escriba el peso en kilogramos (0.3 a 400).';
      if (c.k === 'presion') {
        const m = /^(\d*)\/(\d*)$/.exec(valor) || [];
        const sis = Number(m[1]), dia = Number(m[2]);
        if (!m[1] || !m[2]) err[c.k] = 'Complete la sistólica y la diastólica.';
        else if (m[1].length < 2 || m[2].length < 2 || !(sis >= 50 && sis <= 300) || !(dia >= 20 && dia <= 200)) err[c.k] = 'Revise los valores: sistólica de 50 a 300 y diastólica de 20 a 200 mmHg.';
        else if (dia >= sis) err[c.k] = 'La diastólica debe ser menor que la sistólica.';
      }
      if (c.k === 'talla') {
        if (Number(valor) > 0 && Number(valor) < 3) err[c.k] = 'Escriba la talla en centímetros: ' + valor + ' m = ' + Math.round(Number(valor) * 100) + ' cm.';
        else if (!(Number(valor) >= 20 && Number(valor) <= 250)) err[c.k] = 'Escriba la talla en centímetros (20 a 250).';
      }
      if (c.tipo === 'telefono') {
        const n = valor.replace(/\D/g, '').length;
        if (valor.charAt(0) === '+' ? n < 9 || n > 15 : n !== 8) err[c.k] = valor.charAt(0) === '+' ? 'Revise el número: código de país y número completo.' : 'El número debe tener 8 dígitos.';
      }
    });
    return err;
  }

  async function enviar(cajaError, btn) {
    const F = E.form;
    cajaError.textContent = '';
    CAMPOS.forEach(function (c) { limpiarError(c.k); });
    const err = validar();
    const claves = Object.keys(err);
    if (claves.length) {
      claves.forEach(function (k) { ponerError(k, err[k]); });
      cajaError.appendChild(h('div', { class: 'aviso error', role: 'alert', id: 'resumen-errores' },
        h('strong', null, claves.length === 1 ? 'Falta 1 pregunta por corregir' : 'Faltan ' + claves.length + ' preguntas por corregir'),
        'Están marcadas en rojo.'));
      const primero = document.getElementById('campo-' + claves[0]);
      if (primero) {
        primero.scrollIntoView({ behavior: 'smooth', block: 'center' });
        const foco = primero.querySelector('input,select,textarea');
        // Foco puesto por la validación: el buscador de hospital no abre su lista (taparía las preguntas siguientes).
        if (foco) { focoProgramado = true; foco.focus({ preventScroll: true }); focoProgramado = false; }
      }
      return;
    }
    // Todos los archivos juntos no pueden pasar de 30 MB (límite del servidor).
    const total = CAMPOS.reduce(function (s, c) { return s + (c.tipo === 'archivo' && aplica(c) && F.archivos[c.k] ? F.archivos[c.k].blob.size : 0); }, 0);
    if (total > MAX_TOTAL) {
      cajaError.appendChild(h('div', { class: 'aviso error', role: 'alert' }, h('strong', null, 'Los archivos pesan demasiado'),
        'Entre todos suman ' + tamano(total) + ' y el máximo por solicitud es 30 MB. Cambie los PDF escaneados más pesados por fotos, o redúzcalos.'));
      cajaError.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }
    const capa = h('div', { class: 'capa', role: 'status' }, h('div', { class: 'caja' }, h('div', { class: 'giro' }),
      h('strong', null, 'Enviando solicitud…'), h('p', { style: 'margin:6px 0 0;color:#51606f;font-size:14px' }, 'No cierre esta pantalla.')));
    document.body.appendChild(capa);
    btn.disabled = true;
    try {
      const datos = {};
      CAMPOS.forEach(function (c) { if (c.tipo !== 'archivo' && c.tipo !== 'seccion') datos[c.k] = aplica(c) ? String(F.valores[c.k] || '').trim() : ''; });
      datos.especialidad_otra = datos.especialidad === 'Otro' ? String(F.valores.especialidad_otra || '').trim() : '';
      const cuerpo = { datos: datos, id_cliente: F.idCliente, codigo: F.codigo || '' };
      for (const c of CAMPOS) {
        if (c.tipo !== 'archivo' || !aplica(c) || !F.archivos[c.k]) continue;
        cuerpo[c.k] = { nombre: F.archivos[c.k].nombre, b64: (await leerDataUrl(F.archivos[c.k].blob)).split(',')[1] };
      }
      const r = await api('enviar', cuerpo);
      const recordar = { codigo: F.codigo || '' };
      RECORDADOS.forEach(function (k) { recordar[k] = String(F.valores[k] || '').trim(); });
      guardarRecordados(recordar);
      F.enviado = { id: r.id, id_eco: r.id_eco || '', estudio: datos.estudio, prioridad: datos.prioridad, nombre: datos.nombre, hospital: datos.hospital, contacto: datos.contacto };
      F.sucio = false;
      capa.remove();
      pintar();
      window.scrollTo(0, 0);
    } catch (e) {
      capa.remove();
      btn.disabled = false;
      const cerrado = e.code === 'CERRADO';
      cajaError.appendChild(h('div', { class: 'aviso error', role: 'alert' },
        h('strong', null, cerrado ? 'El formulario se cerró' : 'No se pudo enviar la solicitud'), e.message,
        e.code === 'RED' ? ' Sus datos siguen en pantalla: puede volver a intentar sin escribir de nuevo.' : ''));
      cajaError.scrollIntoView({ behavior: 'smooth', block: 'center' });
      if (cerrado || e.code === 'CODIGO') {
        // El administrador cambió la configuración: se vuelve a consultar y se repinta (los datos escritos se conservan).
        await cargarEstado(true);
        if (e.code === 'CODIGO') F.errores.codigo = e.message;
        pintar();
        const c = document.getElementById('in-codigo');
        if (c) { c.focus(); c.scrollIntoView({ block: 'center' }); }
        if (cerrado || !c) document.querySelector('.contenido').appendChild(h('div', { class: 'aviso error', role: 'alert' }, h('strong', null, 'No se pudo enviar la solicitud'), e.message));
      }
    }
  }

  function pintarExito(main) {
    const x = E.form.enviado;
    main.appendChild(h('div', { class: 'tarjeta exito' },
      h('div', { class: 'check', 'aria-hidden': 'true' }, '✓'),
      h('h2', null, 'Solicitud enviada correctamente'),
      h('p', { style: 'margin:0;color:#51606f' }, 'El Servicio de Cardiología ya la tiene en su censo.'),
      h('div', { class: 'folio' }, x.id),
      h('div', { style: 'color:#51606f;font-size:14px' }, 'Número de solicitud'),
      x.id_eco ? h('div', { class: 'aviso info eco-vinculado' }, 'La evaluación requiere un ecocardiograma previo: se registró también la solicitud de ',
        h('b', null, 'Ecocardiograma'), ' con los mismos datos, número ', h('b', null, x.id_eco), '.') : null,
      h('dl', null, h('dt', null, 'Paciente'), h('dd', null, x.nombre), h('dt', null, 'Estudio'), h('dd', null, x.estudio),
        h('dt', null, 'Prioridad'), h('dd', null, x.prioridad), h('dt', null, 'Hospital'), h('dd', null, x.hospital)),
      h('ul', { class: 'avisos' },
        (x.estudio === RM ? [AVISOS[0], AVISO_ALTA_RM].concat(AVISOS.slice(2)) : AVISOS).map(function (t) { return h('li', null, h('span', { class: 'ico', 'aria-hidden': 'true' }, '!'), h('span', null, t)); }),
        h('li', { class: 'cita' }, h('span', { class: 'ico', 'aria-hidden': 'true' }, '☏'),
          h('span', null, AVISO_CITA + ': ', h('b', null, telefono(x.contacto)), '.'))),
      h('div', { class: 'acciones' },
        h('button', { class: 'btn primario', onclick: function () { E.form = null; pintar(); window.scrollTo(0, 0); } }, 'Nueva solicitud'))));
  }

  /* ---------- instalación como app ---------- */
  function instalarApp() {
    if (!E.instalar) return;
    E.instalar.prompt();
    E.instalar = null;
    if (!E.form || !E.form.sucio) pintar();
  }
  window.addEventListener('beforeinstallprompt', function (ev) { ev.preventDefault(); E.instalar = ev; if (!E.form || !E.form.sucio) pintar(); });
  window.addEventListener('beforeunload', function (ev) { if (E.form && E.form.sucio) { ev.preventDefault(); ev.returnValue = ''; } });
  document.addEventListener('visibilitychange', function () { if (!document.hidden) cargarEstado(true); });

  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    window.addEventListener('load', function () { navigator.serviceWorker.register('sw.js').catch(function () { /* sin modo offline */ }); });
  }

  pintar();
  cargarEstado(true);
})();
