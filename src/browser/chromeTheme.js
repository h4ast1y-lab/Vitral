// Tema do Chrome (serve para Brave, Helium e Ungoogled Chromium) gerado a partir de um tema do Vitral.
const { mix, themePalette } = require('../color');

function chromeTheme(theme) {
  // As mesmas cores do LibreWolf (src/color.js): o vidro vira uma cor sólida sobre o fundo dos cartões.
  const { card, cardText, accent, frame } = themePalette(theme);
  const name = String(theme?.name || 'Vitral').slice(0, 40);
  return {
    manifest_version: 3,
    name: `Vitral - ${name}`,
    version: '1.0',
    description: `Cores do tema "${name}" do Vitral.`,
    theme: {
      colors: {
        frame,
        frame_inactive: mix(frame, card, 0.5),
        frame_incognito: mix(frame, [0, 0, 0], 0.35),
        frame_incognito_inactive: mix(frame, [0, 0, 0], 0.5),
        toolbar: card,
        toolbar_text: cardText,
        toolbar_button_icon: cardText,
        tab_text: cardText,
        tab_background_text: mix(cardText, frame, 0.3),
        bookmark_text: cardText,
        omnibox_background: mix(card, [0, 0, 0], 0.25),
        omnibox_text: cardText,
        button_background: accent,
        ntp_background: frame,
        ntp_text: cardText,
        ntp_link: accent,
      },
      properties: { ntp_background_alignment: 'bottom' },
    },
  };
}

// Nome de pasta seguro para o Windows.
const folderName = (theme) =>
  `Vitral - ${String(theme?.name || 'tema').replace(/[\\/:*?"<>|\x00-\x1f]/g, '').trim() || 'tema'}`;

module.exports = { chromeTheme, folderName };
