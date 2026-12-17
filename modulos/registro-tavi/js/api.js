/* =====================================================================
 * Registro TAVI · Comunicación con el backend (Apps Script)
 * POST con text/plain para evitar la verificación previa CORS.
 * Dentro de SIC (window.SIC_MARCO) el acceso lo entrega y lo renueva SIC: no se pide usuario ni contraseña.
 * ===================================================================== */
(function () {
  'use strict';
  const CFG = window.TAVI_CONFIG || {};
  const DEMO = !CFG.API_URL;
  const MARCO = window.SIC_MARCO || null;

  const API = {
    demo: DEMO,
    token: MARCO ? MARCO.tokenActual() || 'sic' : sessionStorage.getItem('tavi_token') || '',
    onSesionExpirada: null,

    setToken(t) {
      this.token = t || '';
      if (MARCO) return;
      if (t) sessionStorage.setItem('tavi_token', t); else sessionStorage.removeItem('tavi_token');
    },

    async call(action, params, reintento) {
      if (MARCO && !DEMO) {
        try { this.token = await MARCO.token(!!reintento); } catch (e) {
          if (e.code === 'SESION' && this.onSesionExpirada) this.onSesionExpirada(e.message);
          throw e;
        }
      }
      const body = Object.assign({ action, token: this.token }, params || {});
      let j;
      if (DEMO) {
        j = await window.TAVI_DEMO.call(body);
      } else {
        let res;
        try {
          res = await fetch(CFG.API_URL, { method: 'POST', body: JSON.stringify(body), redirect: 'follow' });
        } catch (e) {
          const err = new Error('Sin conexión con el servidor. Revise su conexión a internet e intente de nuevo.');
          err.code = 'NETWORK';
          throw err;
        }
        try { j = await res.json(); } catch (e) {
          const err = new Error('Respuesta inválida del servidor (¿la URL de Apps Script es correcta y la implementación permite acceso a "Cualquier usuario"?).');
          err.code = 'BAD_RESPONSE';
          throw err;
        }
      }
      if (!j.ok) {
        const sinSesion = j.code === 'NO_SESSION' || j.code === 'SESION';
        if (MARCO && sinSesion && !reintento) return this.call(action, params, true);   // acceso vencido: se renueva y se repite
        const err = new Error(j.error || 'Error desconocido');
        err.code = j.code;
        if (sinSesion && action !== 'login' && this.onSesionExpirada) this.onSesionExpirada(err.message);
        throw err;
      }
      return j.data;
    }
  };
  window.TAVI_API = API;
})();
