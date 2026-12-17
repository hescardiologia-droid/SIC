// CONFIGURACIÓN DE LA APP DE GESTIÓN (Compras)
// API_URL:           dirección (URL) de la aplicación web "Cardio Compras · Gestión API". Debe terminar en /exec
// NOMBRE_SERVICIO:   cómo firma el mensaje de WhatsApp con que se notifica la cita.
// LUGAR_ESTUDIO:     dónde debe presentarse el paciente para el ecocardiograma (va en el mensaje de la cita).
// INDICACIONES_CITA: texto opcional que se agrega al mensaje de la cita (qué llevar…). Vacío = no se agrega nada.
window.APP_CONFIG = {
  API_URL: 'https://script.google.com/macros/s/AKfycbz2L17fxBNS9oWGulMhurTYZFveI4K20I2RHkbVZJk-LAtNyX7jp7jKhtXyLEmKlnC67Q/exec',
  NOMBRE_SERVICIO: 'Servicio de Cardiología',
  LUGAR_ESTUDIO: 'Hospital Nacional El Salvador, Sala de Rx Central',
  INDICACIONES_CITA: ''
};
