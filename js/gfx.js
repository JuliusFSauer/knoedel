'use strict';

/** Tiny Scratch-flavoured drawing layer: everything is positioned in stage coordinates. */
const Gfx = (() => {
  let ctx;
  const tint = document.createElement('canvas');
  const tintCtx = tint.getContext('2d');
  const huedFor = new Map();                            // name -> scratch canvas of the hue / shade filter
  const masked = document.createElement('canvas');     // scratch canvas for maskBy
  const maskedCtx = masked.getContext('2d');

  const sx = x => CFG.STAGE_W / 2 + x;
  const sy = y => CFG.STAGE_H / 2 - y;

  function init(canvas) { ctx = canvas.getContext('2d'); return ctx; }

  /** Draws a costume like a Scratch sprite.
   *  size: % scale, dir: Scratch direction (90 = upright), ghost: 0-100, brightness: 0-100,
   *  cropRight: 0-1, the fraction of the image (from the left) that is drawn,
   *  tint: a CSS colour that replaces the picture's colour, hue: degrees the picture's colours are turned around the colour wheel, shade: brightness factor (1 = as is), maskBy: name of another costume whose opaque pixels are the only place this one shows, clip: [x0, x1] image px, only that horizontal band is visible (fixed in place), shiftX: image px the picture is slid sideways inside that clip */
  function sprite(name, x, y, { size = 100, dir = 90, ghost = 0, brightness = 0, cropRight = 1, clip = null, shiftX = 0, maskBy = null, tint: tintColor = null, hue = 0, shade = 1 } = {}) {
    const m = Assets.meta(name);
    let src = m.img;
    if ((hue || shade !== 1) && 'filter' in ctx) {               // rotate every colour of the picture around the colour wheel by `hue` degrees (browsers without canvas filters just show it as it is)
      const filter = `hue-rotate(${hue}deg) brightness(${shade})`;
      let c = huedFor.get(name);                                           // one scratch canvas per picture, redrawn only when its setting changes (the big background must not be filtered every frame)
      if (!c) { c = document.createElement('canvas'); c.width = m.w; c.height = m.h; huedFor.set(name, c); }
      if (c.filterKey !== filter) {
        const g = c.getContext('2d');
        g.clearRect(0, 0, m.w, m.h); g.filter = filter; g.drawImage(src, 0, 0, m.w, m.h);
        c.filterKey = filter;
      }
      src = c;
    }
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
    if (tintColor) {                            // recolour: every visible pixel takes this colour (alpha kept)
      masked.width = m.w; masked.height = m.h;
      maskedCtx.globalCompositeOperation = 'source-over';
      maskedCtx.clearRect(0, 0, m.w, m.h);
      maskedCtx.drawImage(src, 0, 0, m.w, m.h);
      maskedCtx.globalCompositeOperation = 'source-atop';
      maskedCtx.fillStyle = tintColor;
      maskedCtx.fillRect(0, 0, m.w, m.h);
      src = masked;
    }
    if (maskBy) {                               // only the part of the picture that lies over the opaque pixels of another costume (same size and position)
      const mm = Assets.meta(maskBy);
      masked.width = m.w; masked.height = m.h;
      maskedCtx.globalCompositeOperation = 'source-over';
      maskedCtx.clearRect(0, 0, m.w, m.h);
      maskedCtx.save();
      if (clip) { maskedCtx.beginPath(); maskedCtx.rect(clip[0], 0, clip[1] - clip[0], m.h); maskedCtx.clip(); }
      maskedCtx.drawImage(src, shiftX, 0, m.w, m.h);
      maskedCtx.restore();
      maskedCtx.globalCompositeOperation = 'destination-in';
      maskedCtx.drawImage(mm.img, 0, 0, m.w, m.h);
      src = masked; clip = null; shiftX = 0;
    }
    const k = size / 100 / m.res;
    ctx.save();
    ctx.globalAlpha = 1 - ghost / 100;
    ctx.translate(sx(x), sy(y));
    ctx.rotate((dir - 90) * Math.PI / 180);
    ctx.scale(k, k);
    if (cropRight < 1) { ctx.beginPath(); ctx.rect(-m.cx, -m.cy, m.w * Math.max(0, cropRight), m.h); ctx.clip(); }   // keep the left part only
    if (clip) { ctx.beginPath(); ctx.rect(-m.cx + clip[0], -m.cy, clip[1] - clip[0], m.h); ctx.clip(); }
    ctx.drawImage(src, -m.cx + shiftX, -m.cy, m.w, m.h);
    ctx.restore();
  }

  /** Text centred on (x, y): horizontally, and vertically on the height of capital letters so every font lines up.
   *  maxWidth (stage px, optional) shrinks the text to fit; scale (optional) is applied on top of that. */
  function text(str, x, y, sizePct, color, { rot = 0, alpha = 1, outline = null, maxWidth = 0, font = 'main', scale = 1, align = 'center', xScale = 1 } = {}) {
    ctx.save();
    let px = CFG.FONT_BASE_PX * sizePct / 100;
    ctx.font = Fonts.css(px, font);
    str = String(str);
    if (maxWidth) {
      const w = ctx.measureText(str).width * xScale;
      if (w > maxWidth) { px *= maxWidth / w; ctx.font = Fonts.css(px, font); }
    }
    if (scale !== 1) { px *= scale; ctx.font = Fonts.css(px, font); }      // applied after the fit, so a too-big size spills out instead of being squeezed back
    const capAscent = ctx.measureText('H').actualBoundingBoxAscent || px * 0.7;
    ctx.textAlign = align;                                // 'center' (x = middle) or 'left' (x = where the text starts)
    ctx.textBaseline = 'alphabetic';
    ctx.globalAlpha = alpha;
    ctx.translate(sx(x), sy(y));
    ctx.rotate(rot);
    if (xScale !== 1) ctx.scale(xScale, 1);               // squeezes (<1) or stretches the letters sideways only; x stays where align puts it
    if (outline) {
      ctx.lineJoin = 'round'; ctx.lineWidth = outline.width; ctx.strokeStyle = outline.color;
      ctx.strokeText(str, 0, capAscent / 2);
    }
    ctx.fillStyle = color;
    ctx.fillText(str, 0, capAscent / 2);
    ctx.restore();
  }

  /** Where the ink of a text lands, for text() with the same arguments (size %, maxWidth, scale, font, align, xScale): offsets in stage px from the
   *  (x, y) that is passed to text(), y pointing up like everywhere else. left/right are measured from x, top/bottom from y. */
  function textInk(str, sizePct, { maxWidth = 0, font = 'main', scale = 1, align = 'center', xScale = 1 } = {}) {
    ctx.save();
    let px = CFG.FONT_BASE_PX * sizePct / 100;
    ctx.font = Fonts.css(px, font);
    str = String(str);
    if (maxWidth) {
      const w = ctx.measureText(str).width * xScale;
      if (w > maxWidth) { px *= maxWidth / w; ctx.font = Fonts.css(px, font); }
    }
    if (scale !== 1) { px *= scale; ctx.font = Fonts.css(px, font); }
    const capAscent = ctx.measureText('H').actualBoundingBoxAscent || px * 0.7;
    ctx.textAlign = align; ctx.textBaseline = 'alphabetic';
    const m = ctx.measureText(str);
    ctx.restore();
    const base = -capAscent / 2;                                       // baseline, relative to y (text() puts it capAscent/2 below y)
    return { width: m.width * xScale, left: -m.actualBoundingBoxLeft * xScale, right: m.actualBoundingBoxRight * xScale, top: base + m.actualBoundingBoxAscent, bottom: base - m.actualBoundingBoxDescent };
  }

  /** Mixes a #rrggbb colour toward white (amount 0-1), used for the hover glow on text. */
  function lighten(hex, amount) {
    const n = parseInt(hex.slice(1), 16), mix = c => Math.round(c + (255 - c) * Math.min(1, amount));
    return `rgb(${mix(n >> 16)},${mix((n >> 8) & 255)},${mix(n & 255)})`;
  }

  /** Splits "Count All <r>1</r>s\nline two" into lines of {t, accent, small} pieces. */
  function parseRich(str) {
    return String(str).split('\n').map(line => {
      const segs = []; let accent = false, small = false;
      for (const part of line.split(/(<\/?[rs]>)/)) {
        if (part === '<r>') accent = true; else if (part === '</r>') accent = false;
        else if (part === '<s>') small = true; else if (part === '</s>') small = false;
        else if (part) segs.push({ t: part, accent, small });
      }
      return segs;
    });
  }

  /** Multi-line text with light markup, centred on (x, y). The whole block shrinks to fit maxWidth.
   *  Only used on the score card, hence the card font by default. */
  function richText(str, x, y, sizePct, color, { accent = color, alpha = 1, maxWidth = 0, lineHeight = 1.12, smallScale = 0.62, font = 'card', scale = 1, measure = false } = {}) {
    const lines = parseRich(str);
    let px = CFG.FONT_BASE_PX * sizePct / 100;
    const scaleOf = seg => seg.small ? smallScale : 1;
    const widthOf = (segs, p) => segs.reduce((w, sg) => { ctx.font = Fonts.css(p * scaleOf(sg), font); return w + ctx.measureText(sg.t).width; }, 0);
    ctx.save();
    if (maxWidth) {
      const widest = Math.max(...lines.map(l => widthOf(l, px)));
      if (widest > maxWidth) px *= maxWidth / widest;
    }
    px *= scale;                                                   // after the fit, like in text()
    const linePx = l => px * Math.max(...l.map(scaleOf));          // a line is as big as its biggest piece
    const centres = [0];                                           // line centres, downwards, from the first line
    for (let i = 1; i < lines.length; i++) centres.push(centres[i - 1] + lineHeight * (linePx(lines[i - 1]) + linePx(lines[i])) / 2);
    const shift = centres[centres.length - 1] / 2;
    ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic'; ctx.globalAlpha = alpha;
    let top = -Infinity, bottom = Infinity;                        // measure: the ink's top and bottom, in stage px relative to y (y points up)
    lines.forEach((segs, i) => {
      ctx.font = Fonts.css(linePx(segs), font);
      const cap = ctx.measureText('H').actualBoundingBoxAscent || linePx(segs) * 0.7;
      let cx = sx(x) - widthOf(segs, px) / 2;
      const base = sy(y) + centres[i] - shift + cap / 2;
      for (const sg of segs) {
        ctx.font = Fonts.css(px * scaleOf(sg), font);
        ctx.fillStyle = sg.accent ? accent : color;
        if (measure) { const m = ctx.measureText(sg.t); top = Math.max(top, sy(y) - (base - m.actualBoundingBoxAscent)); bottom = Math.min(bottom, sy(y) - (base + m.actualBoundingBoxDescent)); }
        else ctx.fillText(sg.t, cx, base);
        cx += ctx.measureText(sg.t).width;
      }
    });
    ctx.restore();
    if (measure) return { top, bottom };
  }

  /** Small plain system-font label for debug/temporary UI (left-aligned at x, y). */
  function label(str, x, y, color = '#42261f', px = 22) {
    ctx.save();
    ctx.font = `${px}px sans-serif`;
    ctx.fillStyle = color;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(str, sx(x), sy(y));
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

  return { init, sprite, text, textInk, richText, lighten, label, canvas, rect, overlay };
})();
