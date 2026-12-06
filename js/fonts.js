'use strict';

/** Fonts are shipped inside the game (assets/fonts) and loaded through the FontFace API before the first
 *  frame is drawn, so every device renders the same glyph shapes: nothing depends on what's installed.
 *
 *  Two roles: 'card' (everything printed on the score card) and 'main' (everything else). */
const Fonts = (() => {
  const ROLES = {
    card: { name: 'Caveat Brush', file: 'CaveatBrush-Regular.ttf' },
    main: { name: 'Bevan',        file: 'Bevan-Regular.ttf' },
  };

  const REFERENCE_TEXT = 'Score to Count Down: 4500';   // the widest text on screen
  /** Fonts differ a lot in width, so each one is scaled until REFERENCE_TEXT is this wide (px at a 100px font
   *  size), which keeps the layout's text sizes valid whichever font is used. 1357.3 is what the font the
   *  layout was originally tuned with (Permanent Marker) measured. */
  const REFERENCE_WIDTH_100PX = 1357.3;
  const LAST_RESORT = 'sans-serif';

  const family = role => `Knoedel_${role}`;

  async function load() {
    const g = document.createElement('canvas').getContext('2d');
    await Promise.all(Object.entries(ROLES).map(async ([role, f]) => {
      try {
        const face = new FontFace(family(role), `url(assets/fonts/${f.file})`);
        document.fonts.add(await face.load());
        g.font = `100px "${family(role)}", ${LAST_RESORT}`;
        f.scale = REFERENCE_WIDTH_100PX / g.measureText(REFERENCE_TEXT).width;
      } catch (e) { console.warn('font failed to load:', f.name, e); f.scale = 1; }
    }));
  }

  /** CSS font string for a size in px (before the per-font width normalisation, which is applied here). */
  const css = (px, role = 'main') => `${px * (ROLES[role].scale || 1)}px "${family(role)}", ${LAST_RESORT}`;

  return { load, css };
})();
