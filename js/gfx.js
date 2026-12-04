'use strict';

/** Tiny Scratch-flavoured drawing layer: everything is positioned in stage coordinates. */
const Gfx = (() => {
  let ctx;
  const tint = document.createElement('canvas');
  const tintCtx = tint.getContext('2d');

  const sx = x => CFG.STAGE_W / 2 + x;
  const sy = y => CFG.STAGE_H / 2 - y;

  function init(canvas) { ctx = canvas.getContext('2d'); return ctx; }

  /** Draws a costume like a Scratch sprite.
   *  size: % scale, dir: Scratch direction (90 = upright), ghost: 0-100, brightness: 0-100 */
  function sprite(name, x, y, { size = 100, dir = 90, ghost = 0, brightness = 0 } = {}) {
    const m = Assets.meta(name);
    let src = m.img;
    if (brightness > 0) {                       // additive-ish lighten without reading pixels (works from file://)
      tint.width = m.w; tint.height = m.h;
      tintCtx.globalCompositeOperation = 'source-over';
      tintCtx.clearRect(0, 0, m.w, m.h);
      tintCtx.drawImage(m.img, 0, 0, m.w, m.h);
      tintCtx.globalCompositeOperation = 'source-atop';
      tintCtx.fillStyle = `rgba(255,255,255,${Math.min(1, brightness / 100 * 1.2)})`;
      tintCtx.fillRect(0, 0, m.w, m.h);
      src = tint;
    }
    const k = size / 100 / m.res;
    ctx.save();
    ctx.globalAlpha = 1 - ghost / 100;
    ctx.translate(sx(x), sy(y));
    ctx.rotate((dir - 90) * Math.PI / 180);
    ctx.scale(k, k);
    ctx.drawImage(src, -m.cx, -m.cy, m.w, m.h);
    ctx.restore();
  }

  /** Draws a rectangle cut out of a costume. (sx, sy, sw, sh) are image pixels; (x, y) is the top-left
   *  corner on stage, w/h the stage size to draw at. */
  function slice(name, sxp, syp, sw, sh, x, y, w, h, alpha = 1) {
    const m = Assets.meta(name);
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.drawImage(m.img, sxp, syp, sw, sh, sx(x), sy(y), w, h);
    ctx.restore();
  }

  /** Marker text like the TurboWarp text sprites: centred on (x, y). */
  function text(str, x, y, sizePct, color, { rot = 0, alpha = 1, outline = null } = {}) {
    ctx.save();
    ctx.font = `${CFG.FONT_BASE_PX * sizePct / 100}px ${CFG.FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.globalAlpha = alpha;
    ctx.translate(sx(x), sy(y));
    ctx.rotate(rot);
    if (outline) {
      ctx.lineJoin = 'round'; ctx.lineWidth = outline.width; ctx.strokeStyle = outline.color;
      ctx.strokeText(String(str), 0, 0);
    }
    ctx.fillStyle = color;
    ctx.fillText(String(str), 0, 0);
    ctx.restore();
  }

  /** Draws a pre-rendered canvas (particles) centred on (x, y). */
  function canvas(c, x, y, { scale = 1, rot = 0, alpha = 1 } = {}) {
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(sx(x), sy(y));
    ctx.rotate(rot);
    ctx.scale(scale, scale);
    ctx.drawImage(c, -c.width / 2, -c.height / 2);
    ctx.restore();
  }

  function rect(x, y, w, h, color, alpha = 1) {
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = color;
    ctx.fillRect(sx(x) - w / 2, sy(y) - h / 2, w, h);
    ctx.restore();
  }

  function overlay(alpha) { rect(0, 0, CFG.STAGE_W, CFG.STAGE_H, '#1c100c', alpha); }

  return { init, sprite, slice, text, canvas, rect, overlay };
})();
