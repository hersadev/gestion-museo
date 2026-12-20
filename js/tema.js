// Pone el tema guardado en Ajustes antes de pintar nada, para que la página no salga un instante con el otro.
// Es un script normal (no un módulo) para que se ejecute ya en el <head>. Ver aplicarTema en js/config.js.
try {
  const tema = JSON.parse(localStorage.getItem('mudem.config') || '{}').tema;
  if (tema === 'claro' || tema === 'oscuro') document.documentElement.dataset.tema = tema;
} catch { /* sin almacenamiento: el del sistema */ }
