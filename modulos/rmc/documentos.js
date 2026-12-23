/* documentos.js — llena los tres formatos Word de la resonancia con los datos de la solicitud manual.
   Parte de los documentos originales del hospital (carpeta plantillas/): solo se cambian las marcas {{…}} por los datos.
   Todo ocurre en este equipo: los datos no salen a ningún otro sitio. */
(function () {
  'use strict';
  const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
  const XML = 'http://www.w3.org/XML/1998/namespace';
  const BASE = new URL('.', document.currentScript.src).href;
  const SPEC = /*SPEC*/{"solicitud":{"fecha":{"w":138,"pt":8.0,"f":"Arial"},"expediente":{"w":118,"pt":8.0,"f":"Arial"},"nombre":{"w":270,"pt":8.0,"f":"Arial"},"cama":{"w":95,"pt":8.0,"f":"Arial"},"servicio_sol":{"w":118,"pt":8.0,"f":"Arial"},"edad":{"w":145,"pt":8.0,"f":"Arial"},"nac_dia":{"guiones":4,"pt":8,"f":"Arial"},"nac_mes":{"guiones":4,"pt":8,"f":"Arial"},"nac_anio":{"guiones":4,"pt":8,"f":"Arial"},"peso":{"guiones":5,"pt":8,"f":"Arial"},"talla":{"guiones":5,"pt":8,"f":"Arial"},"creatinina":{"guiones":6,"pt":8,"f":"Arial"},"diagnostico":{"w":490,"pt":8,"min":5,"lineas":2,"f":"Arial"},"datos_clinicos":{"w":490,"pt":8,"min":5,"lineas":2,"f":"Arial"}},"consentimiento":{"fecha":{"w":70,"pt":9,"f":"Times New Roman"},"hora":{"w":90,"pt":9,"f":"Times New Roman"},"chk_ingreso":{"check":"▢"},"chk_procedimiento":{"check":"☐"},"chk_intervencion":{"check":"▢"},"nombre":{"w":212,"pt":10,"min":6,"f":"Times New Roman"},"afiliacion":{"w":210,"pt":10,"min":6,"f":"Times New Roman"},"expediente":{"w":85,"pt":9,"min":6,"f":"Times New Roman"},"cama":{"w":60,"pt":9,"f":"Times New Roman"},"servicio":{"w":115,"pt":9,"f":"Times New Roman"},"rep_nombre":{"w":430,"pt":10,"min":6,"f":"Times New Roman"},"rep_domicilio":{"w":212,"pt":9,"min":5,"f":"Times New Roman"},"rep_edad":{"w":45,"pt":9,"min":6,"f":"Times New Roman"},"rep_profesion":{"w":76,"pt":9,"min":5,"f":"Times New Roman"},"rep_telefono":{"w":70,"pt":9,"min":5,"f":"Times New Roman"},"rep_dui":{"w":212,"pt":9,"min":6,"f":"Times New Roman"},"rep_acredita":{"w":212,"pt":9,"min":5,"f":"Times New Roman"},"declarante":{"w":290,"pt":9,"f":"Times New Roman"},"resumen":{"w":400,"pt":9,"min":5.5,"lineas":6,"f":"Times New Roman"},"riesgos":{"w":400,"pt":9.5,"min":5.5,"lineas":4,"f":"Times New Roman"},"chk_consiente":{"check":"☐"},"chk_deniega":{"check":"☐"},"chk_consiente2":{"check":"☐"},"autopsia_si":{"guiones":2,"pt":9.5,"f":"Times New Roman"},"autopsia_no":{"guiones":2,"pt":9.5,"f":"Times New Roman"},"chk_deniega2":{"check":"☐"},"chk_alta":{"check":"☐"},"declarante_firma":{"guiones":47,"pt":9.5,"f":"Times New Roman"},"chk_consiente3":{"check":"\u007f"},"chk_deniega3":{"check":"\u007f"},"tes_nombre":{"guiones":37,"pt":10,"f":"Times New Roman"},"tes_edad":{"guiones":4,"pt":10,"f":"Times New Roman"},"tes_profesion":{"guiones":10,"pt":10,"f":"Times New Roman"},"tes_domicilio":{"guiones":36,"pt":10,"f":"Times New Roman"},"tes_dui":{"guiones":14,"pt":10,"f":"Times New Roman"},"medico":{"guiones":58,"pt":10,"f":"Times New Roman"},"hora_acto":{"guiones":13,"pt":10,"f":"Times New Roman"},"dia_acto":{"guiones":20,"pt":10,"f":"Times New Roman"},"mes_acto":{"guiones":26,"pt":10,"f":"Times New Roman"},"anio_acto":{"guiones":29,"pt":10,"f":"Times New Roman"}},"seguridad":{"fecha":{"w":200,"pt":10.0,"min":5.5,"f":"EB Garamond Medium"},"servicio":{"w":255,"pt":10.0,"min":5.5,"f":"EB Garamond Medium"},"cama":{"w":42,"pt":10.0,"min":5.5,"f":"EB Garamond Medium"},"expediente":{"w":95,"pt":10.0,"min":5.5,"f":"EB Garamond Medium"},"nombre":{"w":340,"pt":10.0,"min":5.5,"f":"EB Garamond Medium"},"edad":{"w":130,"pt":10.0,"min":5.5,"f":"EB Garamond Medium"},"nac_dia":{"w":14,"pt":10.0,"min":5.5,"f":"EB Garamond Medium"},"nac_mes":{"w":14,"pt":10.0,"min":5.5,"f":"EB Garamond Medium"},"nac_anio":{"w":21,"pt":10.0,"min":5.5,"f":"EB Garamond Medium"},"talla":{"w":62,"pt":10.0,"min":5.5,"f":"EB Garamond Medium"},"peso":{"w":85,"pt":10.0,"min":5.5,"f":"EB Garamond Medium"},"declarante":{"w":360,"pt":10.0,"min":5.5,"f":"EB Garamond Medium"},"region":{"w":190,"pt":10.0,"min":5.5,"f":"EB Garamond Medium"},"sintomas":{"w":140,"pt":10.0,"min":4.5,"f":"EB Garamond Medium"},"embarazada":{"w":200,"pt":10.0,"min":5.5,"f":"EB Garamond Medium"},"espacios_si":{"marca":"SI"},"espacios_no":{"marca":"NO"},"cardiaca_si":{"marca":"SI"},"cardiaca_no":{"marca":"NO"},"temperatura_si":{"marca":"SI"},"temperatura_no":{"marca":"NO"},"alergia_med_si":{"marca":"SI"},"alergia_med_no":{"marca":"NO"},"marcapaso_si":{"marca":"  X"},"marcapaso_no":{"marca":"  X"},"valvulas_si":{"marca":"  X"},"valvulas_no":{"marca":"  X"},"clips_si":{"marca":"  X"},"clips_no":{"marca":"  X"},"oculares_si":{"marca":"  X"},"oculares_no":{"marca":"  X"},"frenos_si":{"marca":"  X"},"frenos_no":{"marca":"  X"},"auditivas_si":{"marca":"  X"},"auditivas_no":{"marca":"  X"},"placas_si":{"marca":"  X"},"placas_no":{"marca":"  X"},"delineador_si":{"marca":"  X"},"delineador_no":{"marca":"  X"},"tatuajes_si":{"marca":"  X"},"tatuajes_no":{"marca":"  X"},"esquirlas_si":{"marca":"  X"},"esquirlas_no":{"marca":"  X"},"columna_si":{"marca":"  X"},"columna_no":{"marca":"  X"},"cirugia_si":{"marca":"  X"},"cirugia_no":{"marca":"  X"},"bombas_si":{"marca":"X"},"bombas_no":{"marca":"X"},"cirugia_otra":{"w":212,"pt":9.5,"min":7,"lineas":7,"f":"EB Garamond Medium"},"renal_si":{"marca":"  X"},"renal_no":{"marca":"  X"},"contraste_al_si":{"marca":"  X"},"contraste_al_no":{"marca":"  X"},"enf_otras":{"w":[215,280],"pt":9.5,"min":5.5,"lineas":2,"f":"EB Garamond Medium"},"alergia_otros":{"w":[125,215],"pt":9.5,"min":5.5,"lineas":2,"f":"EB Garamond Medium"},"autoriza_si":{"marca":"X"},"autoriza_no":{"marca":"X"}}};
  const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
  const DOCS = [
    { k: 'solicitud', archivo: 'solicitud.docx', nombre: 'Solicitud de estudio' },
    { k: 'consentimiento', archivo: 'consentimiento.docx', nombre: 'Consentimiento informado' },
    { k: 'seguridad', archivo: 'seguridad.docx', nombre: 'Hoja de seguridad' }
  ];
  const CUENTA_CON = ['marcapaso', 'valvulas', 'clips', 'oculares', 'frenos', 'auditivas', 'placas', 'delineador', 'tatuajes', 'esquirlas', 'columna'];

  /* ---------- medir texto ---------- */
  const lienzo = document.createElement('canvas').getContext('2d');
  function ancho(texto, fuente, pt) {   // en puntos
    lienzo.font = '100px ' + (fuente === 'Arial' ? 'Arial, "Liberation Sans", sans-serif' : '"Times New Roman", "Liberation Serif", serif');
    return lienzo.measureText(texto).width / 100 * pt;
  }
  /** Reparte el texto en renglones de los anchos indicados (el último se repite). */
  function repartir(texto, fuente, pt, anchos) {
    const out = [];
    let actual = '';
    const cupo = function () { return anchos[Math.min(out.length, anchos.length - 1)]; };
    String(texto).replace(/\s*\n\s*/g, ' ').split(' ').filter(Boolean).forEach(function (p) {
      const con = actual ? actual + ' ' + p : p;
      if (ancho(con, fuente, pt) <= cupo()) { actual = con; return; }
      if (actual) { out.push(actual); actual = ''; }
      while (ancho(p, fuente, pt) > cupo()) {   // una palabra más larga que el renglón
        let n = p.length - 1;
        while (n > 1 && ancho(p.slice(0, n), fuente, pt) > cupo()) n--;
        out.push(p.slice(0, n));
        p = p.slice(n);
      }
      actual = p;
    });
    if (actual) out.push(actual);
    return out;
  }
  function renglones(texto, s) {
    const anchos = Array.isArray(s.w) ? s.w : [s.w];
    for (let pt = s.pt; pt >= s.min; pt -= 0.5) {
      const r = repartir(texto, s.f, pt, anchos);
      if (r.length <= s.lineas) return { r: r, pt: pt, completo: true };
    }
    const r = repartir(texto, s.f, s.min, anchos).slice(0, s.lineas);
    r[s.lineas - 1] = r[s.lineas - 1].replace(/.{0,2}$/, '…');
    return { r: r, pt: s.min, completo: false };
  }

  /* ---------- cambiar las marcas ---------- */
  function hijo(el, nombre) { return Array.prototype.filter.call(el.childNodes, function (x) { return x.namespaceURI === W && x.localName === nombre; })[0] || null; }
  function propiedad(run, nombre, atributos) {
    let rpr = hijo(run, 'rPr');
    if (!rpr) { rpr = run.ownerDocument.createElementNS(W, 'w:rPr'); run.insertBefore(rpr, run.firstChild); }
    let p = hijo(rpr, nombre);
    if (!p) {
      // Orden que exige Word dentro de rPr
      const orden = ['rStyle', 'rFonts', 'b', 'bCs', 'i', 'iCs', 'color', 'spacing', 'w', 'kern', 'position', 'sz', 'szCs', 'highlight', 'u'];
      const despues = Array.prototype.filter.call(rpr.childNodes, function (x) { const i = orden.indexOf(x.localName); return i < 0 || i > orden.indexOf(nombre); })[0] || null;
      p = run.ownerDocument.createElementNS(W, 'w:' + nombre);
      rpr.insertBefore(p, despues);
    }
    Object.keys(atributos || {}).forEach(function (a) { p.setAttributeNS(W, 'w:' + a, atributos[a]); });
  }
  function tamano(run, pt) { const v = String(Math.max(2, Math.round(pt * 2))); propiedad(run, 'sz', { val: v }); propiedad(run, 'szCs', { val: v }); }
  function texto(t, v) { t.textContent = v; t.setAttributeNS(XML, 'xml:space', 'preserve'); }

  /** Devuelve la lista de campos que no cupieron completos. */
  function llenar(xml, spec, valores) {
    const doc = new DOMParser().parseFromString(xml, 'application/xml');
    if (doc.getElementsByTagName('parsererror').length) throw new Error('No se pudo leer el formato.');
    const cortados = [], partes = {};
    Array.prototype.slice.call(doc.getElementsByTagNameNS(W, 't')).forEach(function (t) {
      const m = /^(\s*)\{\{([a-z0-9_]+)(?:#(\d+))?\}\}$/.exec(t.textContent);
      if (!m) return;
      const run = t.parentNode, s = spec[m[2]] || {}, v = valores[m[2]] === undefined || valores[m[2]] === null ? '' : valores[m[2]], antes = m[1];
      if ('check' in s) {
        texto(t, v ? '☒' : s.check);
        if (v) propiedad(run, 'rFonts', { ascii: 'Segoe UI Symbol', hAnsi: 'Segoe UI Symbol', eastAsia: 'Segoe UI Symbol', cs: 'Segoe UI Symbol' });
        return;
      }
      if ('marca' in s) { texto(t, v ? s.marca : ''); return; }
      if ('guiones' in s) {   // renglón hecho con guiones bajos: el dato va subrayado y el resto se completa
        const total = ancho('_', s.f, s.pt) * s.guiones, dato = String(v).trim();
        if (!dato) { texto(t, '_'.repeat(s.guiones)); return; }
        const pt = Math.max(5.5, Math.min(s.pt, s.pt * total / ancho(' ' + dato + ' ', s.f, s.pt)));
        const resto = Math.max(0, Math.floor((total - ancho(' ' + dato + ' ', s.f, pt)) / ancho('_', s.f, s.pt)));
        if (resto) {
          const cola = run.cloneNode(true);
          texto(Array.prototype.filter.call(cola.childNodes, function (x) { return x.localName === 't'; })[0], '_'.repeat(resto));
          run.parentNode.insertBefore(cola, run.nextSibling);
        }
        texto(t, ' ' + dato + ' ');
        propiedad(run, 'u', { val: 'single' });
        if (pt < s.pt) tamano(run, pt);
        return;
      }
      if (m[3]) {   // texto de varios renglones
        if (!partes[m[2]]) { partes[m[2]] = renglones(v, s); if (!partes[m[2]].completo) cortados.push(m[2]); }
        const p = partes[m[2]], linea = p.r[Number(m[3]) - 1] || '';
        texto(t, linea ? antes + linea : '');
        if (linea && p.pt < s.pt) tamano(run, p.pt);
        return;
      }
      const dato = String(v).replace(/\s+/g, ' ').trim();
      texto(t, dato ? antes + dato : '');
      if (dato && s.w) {
        const pt = Math.min(s.pt, s.pt * s.w / ancho(dato, s.f, s.pt));
        if (pt < s.pt) tamano(run, Math.max(s.min || 5.5, Math.floor(pt * 2) / 2));
      }
    });
    const salida = new XMLSerializer().serializeToString(doc).replace(/^<\?xml[^>]*\?>\s*/, '');
    return { xml: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' + salida, cortados: cortados };
  }

  /* ---------- de los datos de la solicitud a cada formato ---------- */
  function hora12(h) { const p = String(h || '').split(':'); if (p.length < 2) return ''; const n = Number(p[0]); return ((n % 12) || 12) + ':' + p[1] + (n < 12 ? ' a. m.' : ' p. m.'); }
  function dma(iso) { const p = String(iso || '').split('-'); return p.length === 3 ? p[2] + '/' + p[1] + '/' + p[0] : ''; }
  function valores(d, medico) {
    const nac = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(d.fecha_nacimiento || '') || ['', '', '', ''];
    const f = /^(\d{4})-(\d{2})-(\d{2})$/.exec(d.fecha || '') || ['', '', '', ''];
    const si = function (k) { return d[k] === 'SI'; }, no = function (k) { return d[k] === 'NO'; };
    const declarante = d.rep_nombre || d.nombre || '';
    const consiente = d.decision === 'CONSIENTE', deniega = d.decision === 'DENIEGA';
    const comun = { fecha: dma(d.fecha), nombre: d.nombre, expediente: d.expediente, edad: d.edad ? d.edad + ' años' : '', cama: d.cama, servicio: d.servicio,
      nac_dia: nac[1], nac_mes: nac[2], nac_anio: nac[3], peso: d.peso ? d.peso + ' kg' : '', talla: d.talla ? d.talla + ' cm' : '', declarante: declarante };
    const seg = Object.assign({}, comun, { region: d.region, sintomas: d.sintomas, embarazada: d.embarazada === 'NO_APLICA' ? 'No aplica' : si('embarazada') ? 'Sí' : no('embarazada') ? 'No' : '',
      cirugia_otra: d.cirugia_otra, enf_otras: d.enf_otras, alergia_otros: d.alergia_otros, contraste_al_si: si('alergia_contraste'), contraste_al_no: no('alergia_contraste'),
      autoriza_si: si('autoriza_contraste'), autoriza_no: no('autoriza_contraste') });
    ['espacios', 'cardiaca', 'temperatura', 'alergia_med', 'cirugia', 'bombas', 'renal'].concat(CUENTA_CON).forEach(function (k) { seg[k + '_si'] = si(k); seg[k + '_no'] = no(k); });
    return {
      solicitud: Object.assign({}, comun, { servicio_sol: 'CONSULTA EXTERNA', peso: d.peso, talla: d.talla, creatinina: d.creatinina, diagnostico: d.diagnostico, datos_clinicos: d.datos_clinicos }),
      consentimiento: Object.assign({}, comun, { hora: hora12(d.hora), afiliacion: d.afiliacion, chk_ingreso: d.tipo_ingreso, chk_procedimiento: d.tipo_procedimiento, chk_intervencion: d.tipo_intervencion,
        rep_nombre: d.rep_nombre, rep_domicilio: d.rep_domicilio, rep_edad: d.rep_edad, rep_profesion: d.rep_profesion, rep_telefono: d.rep_telefono, rep_dui: d.rep_dui, rep_acredita: d.rep_acredita,
        resumen: d.resumen || d.diagnostico, riesgos: d.riesgos, chk_consiente: consiente, chk_consiente2: consiente, chk_consiente3: consiente, chk_deniega: deniega, chk_deniega2: deniega, chk_deniega3: deniega,
        chk_alta: d.alta_voluntaria, autopsia_si: si('autopsia') ? 'X' : '', autopsia_no: no('autopsia') ? 'X' : '', declarante_firma: declarante,
        tes_nombre: d.tes_nombre, tes_edad: d.tes_edad, tes_profesion: d.tes_profesion, tes_domicilio: d.tes_domicilio, tes_dui: d.tes_dui, medico: medico,
        hora_acto: hora12(d.hora), dia_acto: f[3] ? String(Number(f[3])) : '', mes_acto: f[2] ? MESES[Number(f[2]) - 1] : '', anio_acto: f[1] }),
      seguridad: seg
    };
  }

  /* ---------- figura del cuerpo con las X ---------- */
  function cargarImagen(url) { return new Promise(function (ok, mal) { const i = new Image(); i.onload = function () { ok(i); }; i.onerror = function () { mal(new Error('No se pudo preparar la figura del cuerpo.')); }; i.src = url; }); }
  async function figuraMarcada(bytes, marcas) {
    const url = URL.createObjectURL(new Blob([bytes], { type: 'image/png' }));
    try {
      const img = await cargarImagen(url), c = document.createElement('canvas');
      c.width = img.naturalWidth; c.height = img.naturalHeight;
      const g = c.getContext('2d'), r = c.height * 0.026;
      g.drawImage(img, 0, 0);
      g.strokeStyle = '#000'; g.lineWidth = c.height * 0.012; g.lineCap = 'round';
      marcas.forEach(function (m) {
        const x = m[0] * c.width, y = m[1] * c.height;
        g.beginPath(); g.moveTo(x - r, y - r); g.lineTo(x + r, y + r); g.moveTo(x + r, y - r); g.lineTo(x - r, y + r); g.stroke();
      });
      const b = await new Promise(function (ok) { c.toBlob(ok, 'image/png'); });
      return new Uint8Array(await b.arrayBuffer());
    } finally { URL.revokeObjectURL(url); }
  }

  /* ---------- generar ---------- */
  let promesaZip = null;
  function cargarZip() {
    if (window.fflate) return Promise.resolve(window.fflate);
    if (!promesaZip) {
      promesaZip = new Promise(function (ok, mal) {
        const s = document.createElement('script');
        s.src = BASE + 'vendor/fflate.min.js';
        s.onload = function () { if (window.fflate) ok(window.fflate); else mal(new Error('No se pudo preparar la herramienta para llenar los documentos.')); };
        s.onerror = function () { promesaZip = null; s.remove(); mal(new Error('No se pudo cargar la herramienta para llenar los documentos. Revise su conexión e intente de nuevo.')); };
        document.head.appendChild(s);
      });
    }
    return promesaZip;
  }
  const formatos = {};
  async function formato(d) {
    if (!formatos[d.k]) {
      const res = await fetch(BASE + 'plantillas/' + d.archivo).catch(function () { return null; });
      if (!res || !res.ok) throw new Error('No se pudo cargar el formato "' + d.nombre + '". Revise su conexión e intente de nuevo.');
      formatos[d.k] = new Uint8Array(await res.arrayBuffer());
    }
    return formatos[d.k];
  }
  /** Devuelve { nombre, blob, cortados } del documento pedido ("solicitud", "consentimiento" o "seguridad"). */
  async function generar(cual, datos, medico) {
    const d = DOCS.filter(function (x) { return x.k === cual; })[0];
    const Z = await cargarZip();
    const archivos = Z.unzipSync(await formato(d));
    const r = llenar(Z.strFromU8(archivos['word/document.xml']), SPEC[cual], valores(datos, medico)[cual]);
    archivos['word/document.xml'] = Z.strToU8(r.xml);
    if (cual === 'seguridad' && (datos.marcas || []).length) archivos['word/media/figura.png'] = await figuraMarcada(archivos['word/media/figura.png'], datos.marcas);
    const quien = String(datos.nombre || 'sin nombre').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9 .-]+/g, ' ').replace(/\s+/g, ' ').trim();
    return { nombre: d.nombre + ' RMC - ' + quien + '.docx', cortados: r.cortados,
      blob: new Blob([Z.zipSync(archivos, { level: 6 })], { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' }) };
  }
  window.DOCUMENTOS_RMC = { DOCS: DOCS, CUENTA_CON: CUENTA_CON, generar: generar, figura: BASE + 'plantillas/figura.png' };
})();
