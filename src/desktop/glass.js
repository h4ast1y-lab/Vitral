// Tipo de vidro dos cartões da área de trabalho.

// Com "Efeitos de transparência" desligado o Windows não desfoca: usamos só uma película colorida.
const glassMode = (transparencyOn) => (transparencyOn ? 'acrylic' : 'tint');

module.exports = { glassMode };
