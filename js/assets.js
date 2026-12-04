'use strict';

/** Loads images and sounds (sound effects via Web Audio, music via <audio>). Works
 *  when index.html is opened straight from disk (no server needed). */
const Assets = (() => {
  const IMAGES = [
    'background', 'background_line', 'score_card', 'card_wash', 'drop_zone', 'shop_sign', 'congratulations', 'youlose',
    'dice_bg_standard', 'dice_bg_mult', 'dice_bg_add', 'dice_bg_gold', 'dice_bg_echo', 'dice_shadow',
    'dice_face_1', 'dice_face_2', 'dice_face_3', 'dice_face_4', 'dice_face_5', 'dice_face_6',
    'button_roll0', 'button_roll1', 'button_roll2', 'button_roll3', 'button_next_round',
    'button_score', 'button_cancel', 'button_reroll',
    'brush_a', 'brush_m', 'brush_g', 'brush_e', 'brush_l',
    'score_add', 'score_again', ...[1, 2, 3, 4, 5, 6].flatMap(n => ['s', 'm', 'g'].map(t => `score_${t}${n}`)),
  ];
  const MUSIC = { theme: 'knoedel_theme.mp3', shop: 'knoedel_shop_theme.mp3' };

  // Rotation centres in image pixels where they are not simply the image centre.
  const CENTERS = { score_card: [1826, 988], button_roll0: [385, 136], button_roll1: [385, 136],
                    button_roll2: [385, 136], button_roll3: [385, 136] };
  // Images supplied at 1x instead of the usual 2x (drawn at the same on-screen size).
  const ONE_X = new Set(['dice_bg_echo', 'brush_e', 'brush_l', 'score_again']);
  const SVG_SIZE = { drop_zone: [168.58, 305.65] };   // stage px at 100%

  const images = {}, buffers = {}, music = {};
  const audioCtx = new (window.AudioContext || window.webkitAudioContext)();

  const loadImage = name => new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('missing image ' + name));
    img.src = `assets/img/${name}.${name === 'drop_zone' ? 'svg' : 'png'}`;
    images[name] = img;
  });

  async function load() {
    await Promise.all(IMAGES.map(loadImage));
    await document.fonts.load(`24px "Permanent Marker"`).catch(() => {});
    await Promise.all(Object.entries(SFX_DATA).map(async ([key, uri]) => {
      try { buffers[key] = await decode(uri); } catch (e) { console.warn('could not decode sound', key, e); }
    }));
    for (const [key, file] of Object.entries(MUSIC)) {
      music[key] = new Audio(`assets/sfx/${file}`);
      music[key].loop = true;
      music[key].volume = 0;
    }
  }

  function decode(dataUri) {
    const bin = atob(dataUri.split(',')[1]);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new Promise((resolve, reject) => audioCtx.decodeAudioData(bytes.buffer, resolve, reject));
  }

  /** Plays a sound effect. Every call gets its own source node, so rapid repeats never cut each other off.
   *  pitch uses the Scratch scale: 120 units per octave; delay is in seconds; maxSeconds (optional) fades the sound out and stops it. */
  function play(name, pitch = 0, volume = 1, delay = 0, maxSeconds = 0) {
    const buf = buffers[name];
    if (!buf) return;
    if (audioCtx.state === 'suspended') audioCtx.resume();
    const src = audioCtx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = Math.pow(2, pitch / 120);
    const gain = audioCtx.createGain();
    gain.gain.value = volume;
    src.connect(gain).connect(audioCtx.destination);
    const t0 = audioCtx.currentTime + delay;
    src.start(t0);
    if (maxSeconds > 0) {                               // cut long (pitched-down) sounds short with a fade
      gain.gain.setValueAtTime(volume, t0 + Math.max(0, maxSeconds - 0.3));
      gain.gain.linearRampToValueAtTime(0, t0 + maxSeconds);
      src.stop(t0 + maxSeconds);
    }
  }

  function startMusic() { audioCtx.resume(); Object.values(music).forEach(a => a.play().catch(() => {})); }
  function setMusicVolume(key, v) { music[key].volume = Math.max(0, Math.min(1, v)); }

  function meta(name) {
    const img = images[name];
    const svg = SVG_SIZE[name];
    if (svg) return { img, w: svg[0], h: svg[1], cx: svg[0] / 2, cy: svg[1] / 2, res: 1 };
    const c = CENTERS[name] || [img.naturalWidth / 2, img.naturalHeight / 2];
    return { img, w: img.naturalWidth, h: img.naturalHeight, cx: c[0], cy: c[1], res: ONE_X.has(name) ? 1 : 2 };
  }

  return { load, play, startMusic, setMusicVolume, meta };
})();
