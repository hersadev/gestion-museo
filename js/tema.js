// Pone el tema guardado en Ajustes antes de pintar nada, para que la página no salga un instante con el otro.
// Es un script normal (no un módulo) para que se ejecute ya en el <head>. Ver aplicarTema en js/config.js.
// colorBarra pone el color de la barra del sistema del teléfono (theme-color, el de la cabecera) a juego con el
// tema: con uno elegido a mano, ese; en Automático, el de cada <meta> según el del sistema.
window.mudemColorBarra = (tema) => {
  const color = { claro: '#ffffff', oscuro: '#211e1b' }[tema];
  for (const m of document.querySelectorAll('meta[name="theme-color"]')) {
    m.dataset.media ??= m.media;
    m.media = color ? '' : m.dataset.media;
    m.content = color || (m.dataset.media.includes('dark') ? '#211e1b' : '#ffffff');
  }
};
try {
  const tema = JSON.parse(localStorage.getItem('mudem.config') || '{}').tema;
  if (tema === 'claro' || tema === 'oscuro') { document.documentElement.dataset.tema = tema; window.mudemColorBarra(tema); }
} catch { /* sin almacenamiento: el del sistema */ }
