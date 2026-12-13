'use strict';

// ---------------------------------------------------------------------------------------
//  Helpers
// ---------------------------------------------------------------------------------------
const rand = (a, b) => a + Math.floor(Math.random() * (b - a + 1));
const lerp = (from, to, k) => from + (to - from) * k;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const easeOutCubic = t => 1 - Math.pow(1 - t, 3);
const easeOutBack = t => { const c = 1.9; return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2); };
const pickFrom = list => list[Math.floor(Math.random() * list.length)];
const pitchJitter = () => rand(-15, 15);

function slotPos(slot, diceCount, shop = false) {
  if (shop && slot < CFG.HAND_SLOTS) return shopSlotPos(slot, diceCount);
  if (slot < CFG.HAND_SLOTS) return { x: (diceCount - 5) * -80 + CFG.SLOT_SPACING * slot, y: CFG.HAND_Y };
  return { x: CFG.SLOT_SPACING * (slot - CFG.HAND_SLOTS), y: CFG.SCORE_Y };
}

/** The shop shows all dice in the hand slots: one centred row for up to 5 dice, otherwise two centred rows where
 *  the top row (slots first) holds the extra die when the count is odd. */
function shopSlotPos(slot, diceCount) {
  const S = CFG.SHOP_DICE;
  const top = diceCount > 5 ? Math.ceil(diceCount / 2) : 0;
  const inTop = slot < top;
  const inRow = inTop ? top : diceCount - top;
  const i = inTop ? slot : slot - top;
  return { x: S.centerX + (i - (inRow - 1) / 2) * CFG.SLOT_SPACING, y: inTop ? S.topY : S.bottomY };
}
const cardValueY = i => i <= 6 ? 444 - 60 * (i - 1) : i <= 13 ? -36 - 60 * (i - 7) : ({ 14: 84, 15: 24, 16: -460 })[i];
const selectBarY = i => i <= 6 ? 450 - 60 * (i - 1) : -30 - 60 * (i - 7);

/** The logic runs in steps of CFG.STEP (1/120 s); the easing constants below were tuned for 1/60 s steps. FRAME = how many old frames one step is (0.5),
 *  perStep(k) turns an "approach k of the remaining distance per old frame" into the equivalent fraction per step, so every ease looks exactly as before. */
const FRAME = CFG.STEP * 60;
const perStep = k => 1 - Math.pow(1 - k, FRAME);
// Things that must look the same at every game speed (draggables growing/shrinking, the info box, the die shake, particles, the select blink) run in real time:
// real seconds per step = CFG.STEP / speed, so perReal(k) is the per-step fraction that gives the same ease per real 1/60 s whatever the speed.
const inRect = (m, x, y, hw, hh) => Math.abs(m.x - x) <= hw && Math.abs(m.y - y) <= hh;

// ---------------------------------------------------------------------------------------
//  Entities
// ---------------------------------------------------------------------------------------
class Die {
  constructor(index) {
    this.index = index;
    this.faces = [1, 2, 3, 4, 5, 6].map(n => 'S' + n);   // face codes, see scoring.js
    this.face = 0;                                      // currently showing face 1-6, 0 = not rolled yet
    this.slot = index;
    this.x = 0; this.y = 0; this.size = CFG.DIE_SIZE;
    this.rot = 0; this.oldX = 0;
    this.primed = 0;                                    // >0 while it was recently dragged away from home
    this.dragging = false; this.grab = { x: 0, y: 0 };
    this.pulse = Infinity;                              // seconds since it was last counted while scoring
    this.jokerAs = 0;                                   // a joker that is being scored: the number it turned into (0 = shows its jester again); jokerT = seconds since it started turning
  }
  get inScoringRow() { return this.slot >= CFG.HAND_SLOTS; }
  get code() { return this.faces[this.face - 1]; }
}

class ShopItem {
  constructor(pos) {
    this.home = pos; this.x = pos.x; this.y = pos.y;
    this.kind = 'brush';                                // 'brush' (paints the showing side) | 'bucket' (paints all six sides) | 'die' (an extra die) | 'potion' (heals the heart) | 'sticker' (+1 pip on the showing side)
    this.type = null;                                   // 'A' | 'M' | 'G' | 'E' | 'L' | 'D' (die) | null (sold / empty)
    this.price = 0;
    this.size = 100; this.dragging = false; this.grab = { x: 0, y: 0 };
    this.rot = 0; this.oldX = pos.x;                    // tilt with horizontal speed, like the dice and the heart
  }
}

// ---------------------------------------------------------------------------------------
//  Game
// ---------------------------------------------------------------------------------------
class Game {
  constructor(canvas) {
    this.canvas = canvas;
    Gfx.init(canvas);
    this.mouse = { x: 0, y: 0, down: false };
    this.started = false;
    this.speedLevel = Math.max(0, CFG.GAME_SPEEDS.indexOf(1));       // index into CFG.GAME_SPEEDS, starts at regular speed
    this.speedAlpha = CFG.GAME_SPEEDS.map((_, i) => i === this.speedLevel ? 1 : CFG.SPEED_BUTTONS.idleAlpha);   // the buttons' current opacities
    this.time = 0;
    this.realTime = 0;                                  // seconds of real time (game time / speed), for effects that ignore the game speed
    this.popups = [];
    this.shopMix = 0;                                   // 0 = main theme, 1 = shop theme
    this.items = CFG.SHOP_ITEMS.map(p => new ShopItem(p));
    this.bg = { hue: 0, shade: 1 };                     // DEBUG: tint of the game background (Arrow keys)
    this.rowTargets = Array.from({ length: 17 }, (_, i) => ({ row: i }));   // one stable object per score card row (the hover info compares targets by identity)
    this.hoverInfo = { target: null, scale: 0, want: null, wait: 0 };        // the info box being shown (heart | die | null) and its pop-in scale 0..1
    this.heart = { x: CFG.HUD.heart.x, y: CFG.HUD.heart.y, size: 100, rot: 0, oldX: CFG.HUD.heart.x, pulse: Infinity, wiggle: Infinity, hovered: false, dragging: false, grab: { x: 0, y: 0 } };   // the HUD heart: a toy, it can be dragged around and springs back home
    this.bindInput();
    this.newRun();
  }

  // ---- run / round / move lifecycle --------------------------------------------------

  newRun() {
    this.round = 0;
    this.lines = [...CFG.LINE_VALUES];                  // score values of the white lines (replaced by CFG.ROUND_LINES when a round starts)
    this.bar = { value: 0, from: 0, to: 0, t: 1 };      // the blue bar's displayed score and its current ease-out move
    this.bestRoll = 0;                                  // most points one move has scored this run (HUD: Highest Roll)
    this.gold = CFG.START_GOLD;
    this.potionUsed = false;                            // a used potion never shows up in the shop again this run
    this.hearts = 2;                                    // 2 = full heart, 1 = broken heart (a missed target costs one), 0 = run over
    this.diceCount = CFG.DICE_COUNT;
    this.dice = Array.from({ length: this.diceCount }, (_, i) => new Die(i));
    this.popups = [];
    this.notice = null;
    this.gray = Array(14).fill(0);                      // per-row gray-out amount 0..1 (index = scorecard row)
    Chalk.clear();
    this.endTimer = 0;
    this.startRound();
  }

  /** The three white lines of a round (see CFG.ROUND_LINES); past the table every round doubles the previous one. */
  linesFor(round) {
    const T = CFG.ROUND_LINES;
    if (round <= T.length) return [...T[round - 1]];
    const f = 2 ** (round - T.length);
    return T[T.length - 1].map(v => v * f);
  }

  /** The upper section's bonus (amount and the total it takes) grows with the round's first line: x (this first line / round 1's first line), rounded the usual way (.5 up). */
  get bonusRules() {
    const f = this.lines[0] / CFG.ROUND_LINES[0][0], up = v => Math.round(v * f + 1e-9);
    return { UPPER_BONUS_AT: up(CFG.UPPER_BONUS_AT), UPPER_BONUS: up(CFG.UPPER_BONUS) };
  }

  startRound() {
    this.round++;
    this.lines = this.linesFor(this.round);
    this.movesLeft = CFG.MOVES_PER_ROUND;
    this.card = Array(17).fill(null);                   // 1-based; 14/15/16 are derived rows
    this.startMove();
  }

  startMove() {
    this.phase = 'roll';                                // roll | select | score | scoreDone | shop | end
    this.rolls = CFG.ROLLS_PER_MOVE;
    this.resetDice();
  }

  resetDice() {
    this.slots = Array(CFG.SLOT_COUNT).fill(null);
    this.dice.forEach((d, i) => {
      d.face = 0; d.slot = i; this.slots[i] = d; d.dragging = false; d.primed = 0;
      const p = this.slotXY(i);
      d.x = d.oldX = p.x; d.y = p.y; d.rot = 0;
    });
  }

  /** Rolls every die that is still in the hand row and throws it in from the left. */
  rollDice() {
    for (const d of this.dice) {
      if (d.inScoringRow) continue;
      d.face = rand(1, 6);
      const p = this.slotXY(d.slot);
      d.x = p.x - 260; d.y = p.y + 50; d.size = 30;
    }
  }

  beginScoring(category) {
    this.selected = category;
    this.plan = Scoring.plan(this.scoringRowCodes(), category);
    for (const { slot, to } of this.plan.jokers) {                          // jokers turn into the number they score as before the counting starts
      const die = this.slots[CFG.HAND_SLOTS + slot];
      if (die) { die.jokerAs = to; die.jokerT = 0; }
    }
    this.jokerWait = this.plan.jokers.length ? CFG.JOKER.shrink + CFG.JOKER.grow : 0;
    this.stepIndex = 0;
    this.score = 0;
    this.evalTimer = 0;
    this.phase = 'score';
  }

  /** kind: 'mid' = halfway through a round (Next Round carries on with the same score card), 'end' = the round is complete. */
  setupShop(kind = 'end') {
    this.shopKind = kind;
    this.phase = 'shop';
    this.rolls = 0;
    this.resetDice();
    this.rollDice();                                    // every die shows a random face to paint
    this.rerollShop();
  }

  rerollShop() {
    // every item is a brush or a bucket of one of the kinds in CFG.BRUSHES; buckets are pricier and much rarer
    const pool = Object.entries(CFG.BRUSHES).flatMap(([type, b]) => [
      { kind: 'brush',  type, price: b.price,                              weight: b.weight },
      { kind: 'bucket', type, price: Math.round(b.price * CFG.BUCKET_PRICE_FACTOR),    weight: b.weight * CFG.BUCKET_WEIGHT_FACTOR },
    ]);
    const dieOffered = this.diceCount < CFG.HAND_SLOTS;  // an extra die can show up (at most once) while there is room in the hand
    if (dieOffered) pool.push({ kind: 'die', type: 'D', price: this.dieItemPrice, weight: CFG.DIE_ITEM.weight });
    pool.push({ kind: 'sticker', type: 'B', price: CFG.STICKER.price, weight: CFG.STICKER.weight });
    if (!this.potionUsed) pool.push({ kind: 'potion', type: 'P', price: CFG.POTION.price, weight: CFG.POTION.weight });
    const taken = new Set();                             // the die and the potion show up at most once per shop
    for (const it of this.items) {
      const choices = pool.filter(p => !taken.has(p.kind));
      const total = choices.reduce((sum, p) => sum + p.weight, 0);
      let roll = Math.random() * total;
      const pick = choices.find(p => (roll -= p.weight) < 0) || choices[choices.length - 1];
      it.kind = pick.kind;
      it.type = pick.type;
      it.price = pick.kind === 'die' ? pick.price : pick.price + rand(-CFG.PRICE_VARIATION, CFG.PRICE_VARIATION);
      if (pick.kind === 'die' || pick.kind === 'potion') taken.add(pick.kind);
    }
    if (this.hoverInfo.target instanceof ShopItem) Object.assign(this.hoverInfo, { target: null, scale: 0, want: null, wait: 0 });   // the item under an open box was swapped: the box starts over
  }

  /** 40 for the first extra die, 10 more for each following one. */
  get dieItemPrice() { return CFG.DIE_ITEM.firstPrice + CFG.DIE_ITEM.priceStep * Math.max(0, this.diceCount - CFG.DICE_COUNT); }

  /** Hit half-extent of a shop item (a die icon is as big as a real die at its size). */
  itemHalf(it) { return (it.kind === 'die' ? CFG.DIE_HALF_EXTENT : 118) * it.size / 100; }
  /** Size (%) an item rests at / grows to when hovered. */
  itemRestSize(it) { return it.kind === 'die' ? CFG.DIE_SIZE * CFG.DIE_ITEM.scale : 100; }

  /** The die count changed while the shop is open (debug key): keep a die item's price right, drop it once the hand is full. */
  refreshDieItems() {
    for (const it of this.items) {
      if (it.kind !== 'die' || !it.type) continue;
      if (this.diceCount >= CFG.HAND_SLOTS) it.type = null; else it.price = this.dieItemPrice;
    }
  }

  /** Buys the extra die: it appears exactly where (and as big as) the dragged icon was, showing a 5, and glides to its slot. */
  buyDie(it) {
    const die = new Die(this.diceCount);
    this.dice.push(die);
    this.diceCount++;
    die.slot = this.diceCount - 1;                      // in the shop the hand slots are always filled from the left, so this one is free
    this.slots[die.slot] = die;
    die.face = CFG.DIE_ITEM.face;
    die.x = die.oldX = it.x; die.y = it.y;              // same position, no tilt, same size as the icon: the swap is invisible
    die.size = it.size; die.rot = it.rot;                 // (the tilt carries over too)
    this.gold -= it.price;
    it.type = null;
    this.refreshDieItems();                             // other die items (there are none) / price follow the new count
    Assets.play('buy');
  }

  endGame() { this.phase = 'end'; this.endTimer = 0; }   // the scene stays exactly as it is; drawing adds the overlay, updateMusic slows the music

  // ---- queries -----------------------------------------------------------------------

  get handRowEmpty()    { return this.slots.slice(0, CFG.HAND_SLOTS).every(d => !d); }
  get scoringRowEmpty() { return this.slots.slice(CFG.HAND_SLOTS).every(d => !d); }
  get diceDraggable()   { return (this.phase === 'roll' || this.phase === 'shop') && this.rolls !== CFG.ROLLS_PER_MOVE; }
  get canRoll()         { return this.phase === 'roll' && this.rolls > 0 && !this.handRowEmpty; }
  get gridVisible()     { return this.phase !== 'shop'; }
  get rollButtonVisible()  { return ['roll', 'select', 'shop'].includes(this.phase); }
  get scoreButtonVisible() { return this.phase === 'roll' || this.phase === 'select'; }

  dieVisible(d) { return d.face > 0; }
  dieHit(d, m) { return this.rolls !== CFG.ROLLS_PER_MOVE && inRect(m, d.x, d.y, CFG.DIE_HALF_EXTENT * d.size / 100, CFG.DIE_HALF_EXTENT * d.size / 100); }

  /** Buckets are drawn (and clicked) a bit higher than a brush at the same resting spot, see CFG.BUCKET_ART_DY. */
  artDY(it) { return it.kind === 'bucket' || it.kind === 'potion' || it.kind === 'sticker' ? CFG.BUCKET_ART_DY : 0; }

  /** Where a slot is right now: the shop lays the dice out differently from the game. */
  slotXY(slot) { return slotPos(slot, this.diceCount, this.phase === 'shop'); }

  /** Which drop zone (slot index) is under the pointer? */
  zoneAt(m) {
    let hit = -1;
    for (let s = 0; s < CFG.SLOT_COUNT; s++) {
      if (s < CFG.HAND_SLOTS ? s >= this.diceCount : this.phase === 'shop') continue;
      const p = this.slotXY(s);
      if (inRect(m, p.x, p.y, CFG.ZONE_HIT.w / 2, (this.phase === 'shop' ? CFG.SHOP_DICE.zoneH : CFG.ZONE_HIT.h) / 2)) hit = s;
    }
    return hit;
  }

  // ---- input -------------------------------------------------------------------------

  bindInput() {
    const c = this.canvas;
    const toStage = e => {
      const r = c.getBoundingClientRect();
      this.mouse.x = (e.clientX - r.left) / r.width * CFG.STAGE_W - CFG.STAGE_W / 2;
      this.mouse.y = CFG.STAGE_H / 2 - (e.clientY - r.top) / r.height * CFG.STAGE_H;
    };
    c.addEventListener('pointerdown', e => { toStage(e); this.mouse.down = true; c.setPointerCapture(e.pointerId); this.onDown(); });
    c.addEventListener('pointermove', e => toStage(e));
    const up = e => { toStage(e); if (this.mouse.down) { this.mouse.down = false; this.onUp(); } };
    c.addEventListener('pointerup', up);
    c.addEventListener('pointercancel', up);
    window.addEventListener('keydown', e => {
      if (CFG.DEBUG && !e.ctrlKey && !e.altKey && !e.metaKey && e.key.startsWith('Arrow')) {   // Left / Right: background hue, Up / Down: background brightness
        e.preventDefault(); this.debugBackground(e.key); return;
      }
      if (CFG.DEBUG && e.ctrlKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {   // Ctrl+Up / Ctrl+Down: game speed
        e.preventDefault(); this.debugChangeSpeed(e.key === 'ArrowUp' ? 1 : -1); return;
      }
      if (CFG.DEBUG && e.ctrlKey && (e.code === 'Quote' || e.key === 'ä' || e.key === 'Ä')) {   // Ctrl+Ä (the key right of ö)
        e.preventDefault(); this.debugLastMove(); return;
      }
      if (CFG.DEBUG && e.ctrlKey && (e.code === 'BracketLeft' || e.key === 'ü' || e.key === 'Ü')) {   // Ctrl+Ü (the key right of p): like Ctrl+Ä, and Chance = the third line
        e.preventDefault(); this.debugLastMove(true); return;
      }
      if (CFG.DEBUG && e.ctrlKey && (e.code === 'Semicolon' || e.key === 'ö' || e.key === 'Ö')) {   // Ctrl+Ö (the key left of Ä)
        e.preventDefault(); this.debugRandomFaces(); return;
      }
    });
  }

  onDown() {
    const m = this.mouse;
    if (!this.started) { this.started = true; Assets.startMusic(); return; }
    if (this.phase === 'end') { if (this.endTimer > CFG.GAME_OVER.seconds) this.newRun(); return; }
    const speedBtn = this.speedButtonAt(m);
    if (speedBtn >= 0) { this.speedLevel = speedBtn; return; }

    if (this.heartHit(m)) { const h = this.heart; h.dragging = true; h.grab = { x: m.x - h.x, y: m.y - h.y }; return; }
    // dice (topmost = highest index)
    if (this.diceDraggable) {
      for (let i = this.dice.length - 1; i >= 0; i--) {
        const d = this.dice[i];
        if (d.face > 0 && this.dieHit(d, m)) { d.dragging = true; d.grab = { x: m.x - d.x, y: m.y - d.y }; d.pressAt = { x: m.x, y: m.y }; return; }
      }
    }
    // shop
    if (this.phase === 'shop') {
      for (const it of this.items) {
        if (it.type && this.gold >= it.price && inRect(m, it.x, it.y + this.artDY(it), this.itemHalf(it), this.itemHalf(it))) {
          it.dragging = true; it.grab = { x: m.x - it.x, y: m.y - it.y }; return;
        }
      }
      const rr = CFG.REROLL_POS;
      if (inRect(m, rr.x, rr.y, CFG.BUTTON_HALF.w, CFG.BUTTON_HALF.h) && this.gold >= CFG.REROLL_PRICE) {
        this.gold -= CFG.REROLL_PRICE; this.rerollShop(); Assets.play('dice', pitchJitter()); Assets.play('buy'); return;
      }
      const dr = CFG.DICE_REROLL_POS;                    // re-roll the dice: new faces to paint
      if (inRect(m, dr.x, dr.y, CFG.BUTTON_HALF.w, CFG.BUTTON_HALF.h) && this.gold >= CFG.DICE_REROLL_PRICE) {
        this.gold -= CFG.DICE_REROLL_PRICE;
        this.dice.forEach(d => { d.dragging = false; });
        this.rollDice();
        Assets.play('dice', pitchJitter()); Assets.play('buy');
        return;
      }
    }
    // roll / next round button
    const rb = this.phase === 'shop' ? CFG.NEXT_ROUND_POS : CFG.ROLL_BUTTON;
    if (this.rollButtonVisible && inRect(m, rb.x, rb.y, CFG.BUTTON_HALF.w, CFG.BUTTON_HALF.h)) {
      if (this.phase === 'shop') { if (this.shopKind === 'mid') this.startMove(); else this.startRound(); }
      else if (this.canRoll) { this.rolls--; Assets.play('dice', pitchJitter()); this.rollDice(); }
      return;
    }
    // score / cancel button
    const sb = CFG.SCORE_BUTTON;
    if (this.scoreButtonVisible && !this.scoringRowEmpty && inRect(m, sb.x, sb.y, CFG.BUTTON_HALF.w, CFG.BUTTON_HALF.h)) {
      this.phase = this.phase === 'roll' ? 'select' : 'roll';
      return;
    }
    // scorecard row highlights
    if (this.phase === 'select') {
      for (let i = 1; i <= 13; i++) {
        if (this.card[i] === null && inRect(m, CFG.SELECT_BAR_X, selectBarY(i), 96, 23.8)) { this.beginScoring(i); return; }
      }
    }
  }

  onUp() {
    const m = this.mouse;
    this.heart.dragging = false;                        // it just drifts back home
    for (const d of this.dice) {
      if (!d.dragging) continue;
      d.dragging = false;
      const moved = Math.hypot(m.x - d.pressAt.x, m.y - d.pressAt.y);
      if (moved < CFG.CLICK_MAX_MOVE && this.phase === 'roll') { this.quickMove(d); continue; }
      if (d.primed < 1) continue;
      const zone = this.zoneAt(m);
      if (zone < 0) continue;
      const other = this.slots[zone];                    // swap places (other may be empty)
      this.slots[d.slot] = other;
      if (other) other.slot = d.slot;
      this.slots[zone] = d;
      d.slot = zone;
    }
    for (const it of this.items) {
      if (!it.dragging) continue;
      it.dragging = false;
      if (it.kind === 'die') {                                                    // an extra die: dropped on the dice area = bought
        const D = CFG.DIE_ITEM.drop;
        if (it.type && this.phase === 'shop' && this.gold >= it.price && this.diceCount < CFG.HAND_SLOTS && inRect(m, D.x, D.y, D.hw, D.hh)) this.buyDie(it);
        continue;
      }
      if (it.kind === 'potion') {                                                 // dropped on a broken heart: heals it (and is used up for the run); on a full heart nothing happens
        if (it.type && this.phase === 'shop' && this.gold >= it.price && this.hearts === 1 && this.heartHit(m)) {
          this.hearts = 2; this.potionUsed = true; this.gold -= it.price; it.type = null;
          this.heart.pulse = 0;                                                      // the heart shakes like a counted die
          Assets.play('buy');
        }
        continue;
      }
      const zone = this.zoneAt(m);
      const die = zone >= 0 ? this.slots[zone] : null;
      if (die && die.face > 0 && it.type && this.phase === 'shop' && this.gold >= it.price) {
        const bucket = it.kind === 'bucket';
        if (it.kind === 'sticker') {                                              // +1 pip on the showing side, 6 wraps around to 1
          die.faces[die.face - 1] = die.code[0] + (Number(die.code[1]) % 6 + 1);
          this.gold -= it.price;
          Assets.play('buy');
          die.pulse = 0;                                                         // same reaction as with a brush
          Chalk.burst(die.x, die.y, 'P', CFG.BURST_EFFECT, 1.25);                // (in the colour of the pips)
          it.type = null;
          continue;
        }
        const sides = bucket ? [0, 1, 2, 3, 4, 5] : [die.face - 1];               // a brush repaints the showing side, a bucket all six
        for (const i of sides) {
          const type = it.type === 'L' ? pickFrom(CFG.LUCKY_TYPES) : it.type;     // lucky = random enhanced face (per side for a bucket)
          die.faces[i] = type + die.faces[i][1];
        }
        this.gold -= it.price;
        Assets.play('buy');
        die.pulse = 0;                                                           // same reaction as when scored
        Chalk.burst(die.x, die.y, die.code[0], bucket ? CFG.BURST_BUCKET : CFG.BURST_EFFECT, bucket ? 1.6 : 1.25);
        it.type = null;
      }
    }
  }

  /** Game speed multiplier: CFG.GAME_SPEEDS[speedLevel] (set with the speed buttons, or Ctrl+Up/Down in debug mode). Applied to the time fed to the fixed step in the main loop. */
  perReal(k) { return 1 - Math.pow(1 - k, FRAME / this.speed); }
  get speed() { return CFG.GAME_SPEEDS[this.speedLevel]; }

  /** The speed buttons: each fades linearly (over SPEED_BUTTONS.fade seconds for a full change) to full opacity if selected, else to idleAlpha. `realDt` = real seconds. */
  updateSpeedButtons(realDt) {
    const B = CFG.SPEED_BUTTONS, step = (1 - B.idleAlpha) / B.fade * realDt;
    this.speedAlpha = this.speedAlpha.map((a, i) => { const to = i === this.speedLevel ? 1 : B.idleAlpha; return a < to ? Math.min(to, a + step) : Math.max(to, a - step); });
  }

  /** Index of the speed button under the pointer, or -1. */
  speedButtonAt(m) {
    const B = CFG.SPEED_BUTTONS;
    return B.boxes.findIndex(([l, r, t, b]) => inRect(m, (l + r) / 2 - 960 + B.dx, 540 - (t + b) / 2 + B.dy, (r - l) / 2 + B.pad, (b - t) / 2 + B.pad));
  }

  /** DEBUG (arrow keys): colour test for the game background only. Left / Right turn its hue by 5 degrees, Up / Down change its brightness by 5 %-points (shown for 3 s like the other debug notes). */
  debugBackground(key) {
    const B = this.bg;
    if (key === 'ArrowLeft') B.hue = (B.hue - 5 + 360) % 360;
    else if (key === 'ArrowRight') B.hue = (B.hue + 5) % 360;
    else if (key === 'ArrowUp') B.shade = Math.min(3, Math.round((B.shade + 0.05) * 100) / 100);
    else if (key === 'ArrowDown') B.shade = Math.max(0.1, Math.round((B.shade - 0.05) * 100) / 100);
    this.debugNote = { text: `DEBUG: background hue ${B.hue}°, brightness ${Math.round(B.shade * 100)}%`, t: 0 };
  }

  /** DEBUG (Ctrl+Up / Ctrl+Down): one speed level up or down (low 50% / regular 100% / high 300%). */
  debugChangeSpeed(dir) {
    this.speedLevel = clamp(this.speedLevel + dir, 0, CFG.GAME_SPEEDS.length - 1);
    this.debugNote = { text: `DEBUG: game speed ${Math.round(this.speed * 100)}%`, t: 0 };
  }

  /** DEBUG (Ctrl+Ä): the next move that gets scored is the last one of the round, so the shop is one move away. */
  debugLastMove(chance = false) {
    if (!['roll', 'select', 'score', 'scoreDone'].includes(this.phase)) return;
    this.movesLeft = 1;
    if (chance) {                                        // Ctrl+Ü: Chance (row 13) is filled with the value of the third line
      this.card[13] = this.lines[2];
      Scoring.updateTotals(this.card, this.bonusRules);
      this.debugNote = { text: `DEBUG: Chance = ${this.lines[2]}, the next scored move ends the round`, t: 0 };
    } else this.debugNote = { text: 'DEBUG: the next scored move ends the round', t: 0 };
  }

  /** DEBUG (Ctrl+Ö): every side of every die gets a random number and a random effect (plain / Add / Mult / Gold / Echo). */
  debugRandomFaces() {
    const types = ['S', 'A', 'M', 'G', 'E', 'J'];
    for (const d of this.dice) d.faces = d.faces.map(() => types[rand(0, types.length - 1)] + rand(1, 6));
    this.debugNote = { text: 'DEBUG: all faces of all dice randomised', t: 0 };
  }

  /** Clicking a die sends it to the first free slot (from the left) of the other row. */
  quickMove(d) {
    const range = d.inScoringRow ? [0, this.diceCount] : [CFG.HAND_SLOTS, CFG.SLOT_COUNT];
    for (let s = range[0]; s < range[1]; s++) {
      if (this.slots[s]) continue;
      this.slots[d.slot] = null;
      this.slots[s] = d;
      d.slot = s;
      return;
    }
  }

  // ---- update ------------------------------------------------------------------------

  update(dt) {
    this.time += dt;
    this.realTime += dt / this.speed;
    if (!this.started) return;
    Scoring.updateTotals(this.card, this.bonusRules);

    switch (this.phase) {
      case 'score': this.updateScoring(dt); break;
      case 'scoreDone': this.updateScoreDone(dt); break;
      case 'end': this.endTimer += dt / this.speed; break;   // the game over fade runs in real time whatever the game speed
    }

    this.updateBar(dt);
    this.dice.forEach(d => { if (d.jokerAs) d.jokerT += dt; this.updateDie(d); });
    this.updateHeart();
    this.updateSpeedButtons(dt / this.speed);
    this.updateHoverInfo(dt);
    this.items.forEach(it => this.updateItem(it, dt));
    this.updateGrayOut();
    if (this.debugNote && (this.debugNote.t += dt / this.speed) > 3) this.debugNote = null;
    this.updatePopups(dt);
    Chalk.update(dt / this.speed);                       // particles too
    if (this.notice && (this.notice.t += dt) > CFG.FAIL_TEXT_TIME) this.notice = null;
    this.updateMusic(dt);
  }

  updateScoring(dt) {
    if (this.jokerWait > 0) { this.jokerWait -= dt; return; }              // the jokers' turn into numbers comes first
    this.evalTimer += dt * CFG.EVAL_SPEED;
    if (this.evalTimer <= CFG.EVAL_STEP_SECONDS) return;
    this.evalTimer = 0;

    const step = this.plan.steps[this.stepIndex++];
    if (step) {
      this.score = step.score;
      this.gold += step.gold;
      this.popups.push({ slot: step.slot, image: 'score_' + step.popup.toLowerCase(), t: 0, tilt: rand(-15, 15) });
      if (step.sound === 'echo') {                       // the "Again" beat: mult sound x3, fading out
        CFG.ECHO_VOLUMES.forEach((v, i) => Assets.play('add', CFG.ECHO_PITCH, v, i * CFG.ECHO_SPACING));
      } else {
        Assets.play(step.sound, pitchJitter());
      }
      const die = this.slots[CFG.HAND_SLOTS + step.slot];
      if (die) {
        die.pulse = 0;
        const effect = step.popup === 'Again' || !step.popup.startsWith('S');
        Chalk.burst(die.x, die.y, die.code[0], effect ? CFG.BURST_EFFECT : CFG.BURST_NUMBER, effect ? 1.25 : 1);
      }
    } else {                                            // all dice done: apply bonus / validity
      this.score = this.plan.score;
      this.doneDelay = CFG.SCORE_DONE_SECONDS;
      if (!this.plan.valid) {                           // dice don't fit the row: nothing was counted
        this.notice = { text: this.plan.failText, t: 0 };
        this.doneDelay = CFG.FAIL_TEXT_TIME * CFG.EVAL_SPEED;
        Assets.play('fail', CFG.FAIL_SOUND_PITCH, CFG.FAIL_SOUND_VOLUME, 0, CFG.FAIL_SOUND_MAX_SECONDS);
      }
      this.phase = 'scoreDone';
    }
  }

  updateScoreDone(dt) {
    this.evalTimer += dt * CFG.EVAL_SPEED;
    if (this.evalTimer <= this.doneDelay) return;
    for (const d of this.dice) d.jokerAs = 0;                            // jokers show their jester again
    this.card[this.selected] = this.plan.value;
    this.bestRoll = Math.max(this.bestRoll, this.plan.value);
    Scoring.updateTotals(this.card, this.bonusRules);
    const left = --this.movesLeft;
    if (left > 0) {
      if (left === CFG.MOVES_PER_ROUND - CFG.MID_SHOP_AFTER_MOVES) {      // halfway through the round: first shop
        this.gold += CFG.GOLD_PER_SHOP;
        this.setupShop('mid');
      } else this.startMove();
      return;
    }

    // the round is complete: reaching the target score earns the bonus; missing it breaks the heart, and a second miss ends the run
    if (this.card[16] >= this.lines[0]) {
      this.gold += CFG.GOLD_PER_SHOP + this.lineBonus(this.card[16]);
      this.setupShop('end');
    } else if (--this.hearts > 0) {                      // missed the target: take damage (heart breaks), no bonus, the run goes on
      this.gold += CFG.GOLD_PER_SHOP;
      Assets.play('fail', CFG.FAIL_SOUND_PITCH, CFG.FAIL_SOUND_VOLUME, 0, CFG.FAIL_SOUND_MAX_SECONDS);
      this.setupShop('end');
    } else {
      this.endGame();
    }
  }

  /** Eases the bar's displayed score to the round's Grand Total (ease-out over CFG.HUD.barSeconds; a new score restarts the move from where the bar is). */
  updateBar(dt) {
    const b = this.bar, target = this.card[16] ?? 0;
    if (target !== b.to) { b.from = b.value; b.to = target; b.t = 0; }
    b.t = Math.min(b.t + dt, CFG.HUD.barSeconds);
    b.value = lerp(b.from, b.to, easeOutCubic(b.t / CFG.HUD.barSeconds));
  }

  updateDie(d) {
    const m = this.mouse;
    const home = this.slotXY(d.slot);
    if (d.dragging) {
      d.x = m.x - d.grab.x; d.y = m.y - d.grab.y;
    } else {
      d.x = Math.abs(home.x - d.x) < 1 ? home.x : d.x + (home.x - d.x) * perStep(CFG.DIE_SLOT_LERP);
      d.y = Math.abs(home.y - d.y) < 1 ? home.y : d.y + (home.y - d.y) * perStep(CFG.DIE_SLOT_LERP);
    }
    if (d.face > 0 && this.dieHit(d, m) && this.diceDraggable) {
      d.size = lerp(d.size, CFG.DIE_HOVER_SIZE, this.perReal(0.2));
      d.primed = d.dragging && Math.abs(home.x - d.x) + Math.abs(home.y - d.y) > CFG.DRAG_PRIME_DISTANCE ? Math.round(5 / FRAME) : d.primed - 1;   // 'recently' = 5 old frames
    } else {
      d.size = lerp(d.size, CFG.DIE_SIZE, this.perReal(0.2));
      d.primed--;
    }
    d.pulse += CFG.STEP / this.speed;                    // the shake of a counted die runs in real time
    this.tilt(d);
  }

  /** Tilt (degrees, o.rot) of a die, the heart or a shop item: eases toward its horizontal speed (px per old frame = degrees), at most CFG.TILT_MAX either way. Call once per step, after moving. */
  tilt(o) {
    o.rot = clamp(lerp(o.rot, (o.x - o.oldX) / FRAME, perStep(0.2)), -CFG.TILT_MAX, CFG.TILT_MAX);
    o.oldX = o.x;
  }

  /** A die that is being dragged or is still gliding to its slot (once it is within CFG.HOVER_INFO.nearHome px of its slot it counts as settled). */
  dieMoving(d) { const home = this.slotXY(d.slot); return d.dragging || Math.hypot(d.x - home.x, d.y - home.y) >= CFG.HOVER_INFO.nearHome; }

  /** Pops the info box in and out: it scales to 1 for the hovered thing and to 0 when that changes (same easing as a hovered die growing),
   *  then the next thing grows in once the pointer has rested on it for CFG.HOVER_INFO.delay seconds (not added to the old box's shrink time). */
  updateHoverInfo(dt) {
    const hi = this.hoverInfo, want = this.phase === 'end' ? null : this.hoverTarget();
    if (want !== hi.want) { hi.want = want; hi.wait = 0; }   // the delay counts from the moment the pointer settles on a new thing, so it runs
    else hi.wait += dt / this.speed;                                       // alongside the old box shrinking away instead of after it
    if (want && want === hi.target) hi.scale = lerp(hi.scale, 1, this.perReal(0.2));
    else {
      hi.scale = lerp(hi.scale, 0, this.perReal(CFG.HOVER_INFO.hideLerp));
      if (hi.scale < 0.01) { hi.scale = 0; if (!want || hi.wait >= CFG.HOVER_INFO.delay) hi.target = want; }
    }
  }

  /** Stage y of the middle of each score card row (1-13 the categories, 14 Total, 15 Bonus, 16 Grand Total). */
  cardRowY(i) { const C = CFG.CARD_TEXT; return i <= 13 ? selectBarY(i) + C.rowOffset : ({ 14: C.totalY, 15: C.bonusY, 16: C.grandY })[i]; }

  /** The score card row under the pointer (1-16), or 0. */
  cardRowAt(m) {
    const K = CFG.HOVER_INFO.card;
    if (!this.gridVisible || m.x < K.left || m.x > K.right) return 0;
    for (let i = 1; i <= 16; i++) if (Math.abs(m.y - this.cardRowY(i)) <= K.halfRow) return i;
    return 0;
  }

  /** Rows from top to bottom as they sit on the card. */
  static get ROW_ORDER() { return [1, 2, 3, 4, 5, 6, 14, 15, 7, 8, 9, 10, 11, 12, 13, 16]; }

  /** Ink of a row's printed name on the card: its top and bottom edge (stage y). */
  cardNameInk(i) {
    const C = CFG.CARD_TEXT, name = Text.t(i <= 13 ? 'cat' + i : ({ 14: 'cardTotal', 15: 'cardBonus', 16: 'cardGrand' })[i]), y = this.cardRowY(i);
    const ink = Gfx.richText(name, C.nameX, y, name.includes('\n') ? C.nameMulti : C.nameSingle, '#000', { scale: C.scale, maxWidth: C.nameMaxW, lineHeight: C.lineHeight, smallScale: C.smallScale, measure: true });
    return { top: y + ink.top, bottom: y + ink.bottom };
  }

  /** Where a row's info box sits (its centre, stage px) and whether it opens downwards. */
  rowBox(i) {
    const H = CFG.HOVER_INFO, K = H.card, mt = Assets.meta('hover_info'), w = mt.w / mt.res, h = mt.h / mt.res, O = Game.ROW_ORDER, at = O.indexOf(i);
    const down = at < O.indexOf(7);                                        // Aces .. Bonus open downwards, the rest upwards
    const gap = this.cardNameInk(1).bottom - (this.cardNameInk(2).top + K.cover);   // Aces' name ink to the box's top (the same for every row)
    const cx = K.edge + gap / 2 - K.ink.left + w / 2;
    const cy = down ? this.cardNameInk(O[at + 1]).top + K.cover - h / 2 + K.ink.top : this.cardNameInk(O[at - 1]).bottom - K.cover + h / 2 - (h - 1 - K.ink.bottom);
    return { cx, cy, w, h, down };
  }

  /** A row's name on one line, without markup ("Full\nHouse" -> "Full House", "Knoedel\n<s>(5 of a kind)</s>" -> "Knoedel"). */
  rowTitle(i) {
    const key = i <= 13 ? 'cat' + i : ({ 14: 'cardTotal', 15: 'cardBonus', 16: 'cardGrand' })[i];
    return Text.t(key).replace(/<s>.*?<\/s>/g, '').replace(/<\/?[a-z]+>/g, '').replace(/\n/g, ' ').trim();
  }

  /** A row's description as one line of plain text (the card's second column). */
  rowDescription(i) {
    let d;
    if (i <= Scoring.UPPER) d = Text.t('descUpper', { n: i });
    else if (i === 14) d = Text.t('cardTotalDesc');
    else if (i === 15) d = Text.t('cardBonusDesc', { bonus: this.bonusRules.UPPER_BONUS, at: this.bonusRules.UPPER_BONUS_AT });
    else d = Text.t('cardGrandDesc');
    return d.replace(/<\/?[a-qs-z]+>/g, '').replace(/\s*\n\s*/g, ' ');   // keeps <r> (red)
  }

  /** The five dice shown for a combo row: [number, part of the pattern?]. Rows without a pattern have none. */
  rowPattern(i) {
    return ({
      7: [[5, 1], [5, 1], [5, 1], [2, 0], [3, 0]],
      8: [[5, 1], [5, 1], [5, 1], [5, 1], [2, 0]],
      9: [[3, 1], [3, 1], [5, 1], [5, 1], [5, 1]],
      10: [[2, 1], [3, 1], [4, 1], [5, 1], [2, 0]],
      11: [[2, 1], [3, 1], [4, 1], [5, 1], [6, 1]],
      12: [[5, 1], [5, 1], [5, 1], [5, 1], [5, 1]],
    })[i] || null;
  }

  /** What the pointer is over that has an info box (nothing while something is being dragged or a die is moving; no dice while scoring): the heart or the topmost die. */
  hoverTarget() {
    const m = this.mouse;
    if (this.heart.dragging || this.dice.some(d => d.dragging) || this.items.some(it => it.dragging)) return null;
    if (this.heartHit(m)) return 'heart';
    if (this.phase === 'score' || this.phase === 'scoreDone') return null;   // no die or row info while scoring
    const row = this.cardRowAt(m);
    if (row) return this.rowTargets[row];
    if (this.phase === 'shop') for (const it of this.items) if (it.type && inRect(m, it.x, it.y + this.artDY(it), this.itemHalf(it), this.itemHalf(it))) return it;   // a shop item
    for (let i = this.dice.length - 1; i >= 0; i--) { const d = this.dice[i]; if (this.dieVisible(d) && d.face > 0 && this.dieHit(d, m)) return this.dieMoving(d) ? null : d; }
    return null;
  }

  /** What a shop item's info box shows: panel sprite, heading, the first segment's text (+ the colour of its <c> parts), and for paint the second segment (a die's tag and text) or null. */
  itemHover(it) {
    const H = CFG.HOVER_INFO, T = type => Text.t(type);
    if (it.kind === 'die') return { panel: 'hover_info_buy', title: T('itemDie'), body: T('bodyItemDie'), buy: T('buyDie'), second: null };
    if (it.kind === 'potion') return { panel: 'hover_info_buy', title: T('itemPotion'), body: T('bodyItemPotion'), buy: T('buyPotion'), accent: H.accentColors.P, second: null };
    if (it.kind === 'sticker') return { panel: 'hover_info_buy', title: T('itemSticker'), body: T('bodySticker'), buy: T('buyPaint'), second: null };
    const ty = it.type, bucket = it.kind === 'bucket';
    return {
      panel: 'hover_info_tall_buy', buy: T('buyPaint'), title: T((bucket ? 'bucket' : 'brush') + ty),
      accent: ty === 'L' ? null : H.accentColors[ty],                                  // the effect's name in the text is in the tag's colour
      body: bucket ? Text.t('bodyBucket', { face: T('paint' + ty) }) : Text.t('bodyBrush', { a: ty === 'A' || ty === 'E' ? 'an' : 'a', face: T('paint' + ty) }),
      second: ty === 'L' ? { tag: T('tagL'), sprite: 'hover_info_bar_lucky', hue: this.realTime / H.luckySeconds * 360 % 360, body: T('bodyL') }   // lucky: its own colourful tag texture, turning through all colours
        : { tag: T('tag' + ty), tint: H.tagColors['tag' + ty], body: T('body' + ty), accent: H.accentColors[ty] },   // the same as a die of that kind shows
    };
  }

  drawHoverInfo() {
    const t = this.hoverInfo.target, k = this.hoverInfo.scale;
    if (!t || k <= 0) return;
    const H = CFG.HOVER_INFO, item = t instanceof ShopItem ? this.itemHover(t) : null;
    const panel = item ? item.panel : t === 'heart' || t.row ? 'hover_info' : 'hover_info_die';   // dice: the panel whose line is shorter (room for the face picture)
    const mt = Assets.meta(panel);
    const w = mt.w / mt.res, h = mt.h / mt.res;               // stage px
    let cx, cy, ax, ay;                                       // full-size centre, and the point the box grows from
    if (t === 'heart') {                                      // the box's top right corner ends at H.heart and starts from the heart's tip
      cx = H.heart.x - w / 2; cy = H.heart.y - h / 2;
      ax = this.heart.x + H.heartTip.dx * this.heart.size / 100; ay = this.heart.y + H.heartTip.dy * this.heart.size / 100;
    }
    else if (t.row) {                                         // a score card row: left edge at the anchor, opening down (rows down to Bonus) or up (rows below Bonus)
      const b = this.rowBox(t.row);
      cx = b.cx; cy = b.cy; ax = CFG.CARD_TEXT.nameX; ay = this.cardRowY(t.row);   // grows out of the row's name
    }
    else if (item) {                                          // a shop item: top row opens downwards, bottom row upwards, centred on the item
      const iy = t.y + this.artDY(t), reach = this.itemHalf(t) + (t.kind === 'die' ? 0 : H.itemPad) + H.gap + h / 2, below = t.home.y > 0;
      cx = t.x; cy = below ? iy - reach : iy + reach;
      ax = cx; ay = below ? cy + h / 2 + H.dieInset : cy - h / 2 - H.dieInset;
    }
    else {
      const reach = CFG.DIE_HALF_EXTENT * t.size / 100 + H.gap + h / 2;   // from the die's centre to the box's centre
      cx = t.x; cy = t.inScoringRow ? t.y - reach : t.y + reach;          // hand row (bottom): above the die, scoring row (top): below it
      ax = cx; ay = t.inScoringRow ? cy + h / 2 + H.dieInset : cy - h / 2 - H.dieInset;   // grows from the edge facing the die (top / bottom centre), pulled into the die
    }
    cx = ax + (cx - ax) * k; cy = ay + (cy - ay) * k;
    const ghost = (1 - clamp((k - 0.15) / (0.48 - 0.15), 0, 1)) * 100;   // fades with its size: fully transparent up to 15%, fully opaque from 48%
    Gfx.sprite(panel, cx, cy, { size: 100 * k, ghost });
    const T = H.title, str = item ? item.title : t.row ? this.rowTitle(t.row) : Text.t(t === 'heart' ? 'hoverHeart' : 'hoverDie');   // heading above the line: HUD caption font and colour, scaled and faded with the box
    const free = T.line - T.top, fit = { maxWidth: T.maxWidth, align: 'left' };
    const ink100 = Gfx.textInk(str, 100, fit), size = 100 * T.scale * (free - 2 * T.gap) / (ink100.top - ink100.bottom);   // size at which the ink leaves T.gap above and below
    const ink = Gfx.textInk(str, size, fit);                                                                      // (after shrinking to maxWidth, if that was needed)
    const dx = -w / 2 + T.boxLeft + T.dx - ink.left + 1, dy = h / 2 - (T.top + T.line) / 2 - (ink.top + ink.bottom) / 2 - 2;   // from the box's centre at full size: puts the ink's left edge on the red bar's, and centres the ink between the panel's edge and the line
    Gfx.text(str, cx + dx * k, cy + dy * k, size * k, T.color, { maxWidth: T.maxWidth * k, alpha: 1 - ghost / 100, align: 'left' });
    if (t !== 'heart' && !t.row && !item) this.drawHoverFaces(t, cx, cy, k, ghost);
    const pattern = t.row && this.rowPattern(t.row);
    if (pattern) this.drawHoverPattern(pattern, cx, cy, k, ghost, w);
    const wide = t === 'heart' || t.row || item;                                   // the panels with the long line (more room for text)
    const bodyText = item ? item.body : t.row ? (t.row === 13 ? Text.t('bodyChance') : pattern ? '' : this.rowDescription(t.row))
      : Text.t('body' + (t === 'heart' ? (this.hearts < 2 ? 'Broken' : 'Full') : t.code[0]));
    const first = { tag: this.hoverTagText(t), tint: H.tagColors[t.row || item ? 'tagS' : this.hoverTagKey(t)], body: bodyText, accent: item ? item.accent : !t.row && t !== 'heart' ? H.accentColors[t.code[0]] : null };
    const box = { cx, cy, k, ghost, w, h, wide };
    this.drawHoverSegment(box, 0, first);
    if (item && item.second) this.drawHoverSegment(box, H.segment2, item.second);   // paint: a second line, below it the same arrangement again
    if (item) this.drawHoverSegment(box, 0, { body: item.buy, region: [h - H.buy.line + (H.body.lineBottom - H.title.line) / 2 - H.buy.up, h - H.buy.inside - H.buy.up], minLines: H.buy.lines });   // the last segment: how to buy it
  }

  /** One tag (red bar + text) with its body text under it. `shift` = how many sprite px below the first line this segment's line is (0 = the first segment).
   *  seg = { tag, tint (tag colour or none), body, accent (colour of <c> pieces) }; box = the panel's full-size centre etc. */
  drawHoverSegment({ cx, cy, k, ghost, w, h, wide }, shift, seg) {
    const H = CFG.HOVER_INFO, bar = Assets.meta('hover_info_bar'), barH = bar.h / bar.res;
    const G = H.tag;
    if (seg.tag) {                                                                // (a segment without a tag is just text)
      Gfx.sprite(seg.sprite || 'hover_info_bar', cx, cy + (h / 2 - barH / 2 - shift) * k, seg.tint ? { size: 100 * k, ghost, tint: seg.tint } : seg.hue ? { size: 100 * k, ghost, hue: seg.hue } : { size: 100 * k, ghost });
      const tfit = { maxWidth: G.right - G.left - 2 * G.pad };
      const tink = Gfx.textInk(seg.tag, G.size, tfit);                              // ink box at full size (shrunk to the tag if it is too wide)
      const tdx = (G.left + G.right) / 2 - w / 2 - (tink.left + tink.right) / 2;    // from the box's centre: the ink's centre on the tag's centre
      const tdy = h / 2 - (G.top + G.bottom) / 2 - (tink.top + tink.bottom) / 2 + G.dy - shift;
      Gfx.text(seg.tag, cx + tdx * k, cy + tdy * k, G.size * k, G.color, { maxWidth: tfit.maxWidth * k, alpha: 1 - ghost / 100 });
    }
    const T = H.title, B = H.body, left = T.boxLeft + T.dx + 1;                    // the heading's left ink edge, in sprite px
    const cap = Gfx.textInk('H', B.size, { align: 'left' }), capH = cap.top - cap.bottom;
    const lines = this.hoverBodyLines(seg.body, B.size, (wide ? B.right : B.rightDie) - left);
    const capTop = seg.region ? (seg.region[0] + seg.region[1]) / 2 - ((Math.max(lines.length, seg.minLines || 1) - 1) * B.pitch + 1) * capH / 2   // no tag: the block of lines is centred in `region` (sprite px from the top)
      : G.bottom + (G.top - B.lineBottom);                                          // sprite px from the top: first line's capitals start as far under the tag as the tag is under the line
    lines.forEach((line, i) => {
      const plain = line.replace(/<\/?[rc]>/g, ''), ink = Gfx.textInk(plain, B.size, { align: 'left', xScale: B.xScale });
      const bx = -w / 2 + left - ink.left, by = h / 2 - (capTop + capH / 2 + i * B.pitch * capH) - shift;   // cap box centre of this line, from the box's centre
      let pre = '';                                                                                  // pieces in red (<r>..</r>) are drawn one after the other
      line.split(/(<\/?[rc]>)/).reduce((red, part) => {
        if (part === '<r>' || part === '<c>') return part[1]; if (part === '</r>' || part === '</c>') return false;
        if (part) {
          const adv = pre ? Gfx.textInk(pre, B.size, { align: 'left', xScale: B.xScale }).width : 0;
          Gfx.text(part, cx + (bx + adv) * k, cy + by * k, B.size * k, red === 'r' ? CFG.COLORS.cardAccent : red === 'c' ? (seg.accent || B.color) : B.color, { alpha: 1 - ghost / 100, align: 'left', xScale: B.xScale });
          pre += part;
        }
        return red;
      }, false);
    });
  }

  /** Five dice in a row under the tag (a combo's pattern): the middle one in the middle of the area, the span from the first die's left to the last die's right edge is
   *  CFG.HOVER_INFO.pattern.span of the box width; dice that are not part of the pattern are see-through. `w` = box width (stage px). */
  drawHoverPattern(pattern, cx, cy, k, ghost, w) {
    const P = CFG.HOVER_INFO.pattern, F = CFG.HOVER_INFO.faces, pitch = (P.span * w - F.w) / 4;
    pattern.forEach(([n, on], j) => {
      const X = P.centreX + (j - 2) * pitch, x = cx + (X - P.faceCentre.x) * k, y = cy + (P.faceCentre.y - P.y) * k;
      const g = Math.min(100, ghost + (on ? 0 : CFG.HOVER_INFO.pattern.idleGhost * (1 - ghost / 100)));   // idle dice stay 60% transparent at full size, fading in with the box
      Gfx.sprite('hover_face_bg', x, y, { size: 100 * k, ghost: g });
      Gfx.sprite('hover_face_pips_' + n, x, y, { size: 100 * k, ghost: g });
    });
  }

  /** The die unwrapped, drawn into the info box (each side's picture is the sprite for the number painted on it; the sprites already sit at the lowest spot):
   *      5
   *    3 6 4        side 1 at the bottom, sides lie on top of each other so the shared outlines coincide (one line thickness everywhere)
   *      2          layers from the bottom: 1, 2, 6, 3 and 4, 5
   *      1                                                                           */
  drawHoverFaces(die, cx, cy, k, ghost) {
    const F = CFG.HOVER_INFO.faces, px = F.w - F.line, py = F.h - F.line;   // distance between neighbouring sides
    const place = { 1: [0, 0], 2: [0, 1], 6: [0, 2], 3: [-1, 2], 4: [1, 2], 5: [0, 3] };   // [columns right, rows up]
    const gapTop = F.top - 3 * py - F.inTop, gapBottom = F.inBottom - (F.top + F.h), lift = (gapTop - gapBottom) / 2;   // centres the picture between the panel's inside edges
    for (const side of [1, 2, 6, 3, 4, 5]) {                                        // each side: its background, then its dots
      const n = Number(die.faces[side - 1][1]), [c, r] = place[side], x = cx + c * px * k, y = cy + (r * py + lift) * k;
      const type = die.faces[side - 1][0];                                          // S (plain) | A | M | G | E: the effect colours the background
      Gfx.sprite(type === 'S' ? 'hover_face_bg' : 'hover_face_bg_' + type, x, y, { size: 100 * k, ghost });
      Gfx.sprite(type === 'J' ? 'hover_face_pips_J' : 'hover_face_pips_' + n, x, y, { size: 100 * k, ghost });   // (a joker shows its jester, not its remembered number)
    }
  }

  /** Text on the red tag: the heart's state, or the type of the face a die shows. */
  /** The hover info's body text broken into at most CFG.HOVER_INFO.body.lines lines of at most `width` stage px. */
  hoverBodyLines(str, size, width) {
    const lines = [], words = str.split(/[ \n\t]+/);   // only real spaces break a line; non-breaking ones (U+00A0) hold words together
    let cur = '';
    for (const word of words) {
      const test = cur ? cur + ' ' + word : word, ink = Gfx.textInk(test, size, { align: 'left', xScale: CFG.HOVER_INFO.body.xScale });
      if (ink.right - ink.left <= width || !cur) cur = test;
      else { lines.push(cur); cur = word; if (lines.length === CFG.HOVER_INFO.body.lines) break; }
    }
    if (lines.length < CFG.HOVER_INFO.body.lines && cur) lines.push(cur);
    let open = '';                                                              // a coloured piece that runs over a line break continues in the next line
    return lines.slice(0, CFG.HOVER_INFO.body.lines).map(l => {
      l = open + l;
      for (const [, tag] of l.matchAll(/<(\/?[rc])>/g)) open = tag[0] === '/' ? '' : '<' + tag + '>';
      return (open ? l + '</' + open[1] + '>' : l).replace(/\u00a0/g, ' ');
    });
  }

  hoverTagKey(t) { return t instanceof ShopItem ? 'tagItem' : t.row ? 'tagCategory' : t === 'heart' ? (this.hearts < 2 ? 'tagBroken' : 'tagFull') : 'tag' + t.code[0]; }
  hoverTagText(t) { return Text.t(this.hoverTagKey(t)); }

  heartHit(m) { return inRect(m, this.heart.x, this.heart.y, 67, 58.5); }

  updateHeart() {
    const h = this.heart, home = CFG.HUD.heart;
    if (h.dragging) { h.x = this.mouse.x - h.grab.x; h.y = this.mouse.y - h.grab.y; }
    else {
      h.x = Math.abs(home.x - h.x) < 1 ? home.x : h.x + (home.x - h.x) * perStep(CFG.DIE_SLOT_LERP);
      h.y = Math.abs(home.y - h.y) < 1 ? home.y : h.y + (home.y - h.y) * perStep(CFG.DIE_SLOT_LERP);
    }
    this.tilt(h);
    const over = this.heartHit(this.mouse);
    h.size = lerp(h.size, over ? CFG.HEART_HOVER_SIZE : 100, this.perReal(0.2));
    if (over && !h.hovered) h.wiggle = 0;               // the pointer just arrived: wiggle
    h.hovered = over;
    h.pulse += CFG.STEP / this.speed; h.wiggle += CFG.STEP / this.speed;   // both run in real time
  }

  /** Extra tilt (degrees) of the heart's hover wiggle: swings back and forth, dying down over CFG.HEART_WIGGLE.time seconds. */
  heartWiggle() {
    const W = CFG.HEART_WIGGLE, t = this.heart.wiggle / W.time;
    return t >= 1 ? 0 : Math.sin(t * W.swings * 2 * Math.PI) * W.angle * (1 - t);
  }

  updateItem(it, dt) {
    if (this.phase !== 'shop') return;
    const hover = it.type && inRect(this.mouse, it.x, it.y + this.artDY(it), this.itemHalf(it), this.itemHalf(it));
    it.size = lerp(it.size, this.itemRestSize(it) * (hover ? 1.2 : 1), this.perReal(0.2));
    if (it.dragging) { it.x = this.mouse.x - it.grab.x; it.y = this.mouse.y - it.grab.y; }
    else { it.x = lerp(it.x, it.home.x, perStep(1 / 9)); it.y = lerp(it.y, it.home.y, perStep(1 / 9)); }
    this.tilt(it);
  }

  /** While choosing a row, rows whose combo the scoring-row dice can't fill fade to gray (still clickable). */
  updateGrayOut() {
    const selecting = this.phase === 'select';
    const row = selecting ? this.scoringRowCodes() : null;
    for (let i = 1; i <= 13; i++) {
      const target = selecting && this.card[i] === null && !Scoring.fits(row, i) ? 1 : 0;
      this.gray[i] = lerp(this.gray[i], target, perStep(CFG.GRAYOUT_FADE));
      if (Math.abs(this.gray[i] - target) < 0.01) this.gray[i] = target;
    }
  }

  scoringRowCodes() {
    const row = [];
    for (let s = 0; s < 5; s++) { const d = this.slots[CFG.HAND_SLOTS + s]; row.push(d ? d.code : null); }
    return row;
  }

  updatePopups(dt) {
    for (const p of this.popups) p.t += dt;
    this.popups = this.popups.filter(p => p.t <= CFG.POPUP_LIFE);
  }

  updateMusic(dt) {
    this.shopMix = clamp(this.shopMix + (this.phase === 'shop' ? dt : -dt), 0, 1);
    Assets.setMusicVolume('theme', CFG.THEME_VOLUME * (1 - this.shopMix));
    Assets.setMusicVolume('shop', CFG.SHOP_THEME_VOLUME * this.shopMix);
    const O = CFG.GAME_OVER;                                                       // slows down (and drops in pitch) while the game over overlay fades in
    Assets.setMusicRate(this.phase === 'end' ? 1 + (O.musicRate - 1) * clamp(this.endTimer / O.seconds, 0, 1) : 1);
  }

  // ---- drawing -----------------------------------------------------------------------

  draw() {
    const m = this.mouse, shop = this.phase === 'shop';
    Gfx.sprite('background', 0, 0, { hue: this.bg.hue, shade: this.bg.shade });   // (DEBUG: arrow keys change both)
    if (!this.started) { this.drawStartScreen(); this.drawDebugNote(); return; }
    if (shop) this.drawShopPrices();                    // price tags sit on the very back layer, behind everything else

    this.dice.forEach(d => {
      if (!this.dieVisible(d)) return;
      const fx = this.dieFx(d);
      Gfx.sprite('dice_shadow', d.x + 15 + fx.dx, d.y - 20 + fx.dy, { size: d.size * fx.scale, dir: 90 + d.rot + fx.rot, ghost: 50 });
    });
    if (this.gridVisible) Gfx.sprite('background_line', 0, CFG.LINE_SHIFT_Y);
    this.drawHud();                                     // HUD (and the Grand Total copy) under the popups, which burst out above the big field
    this.drawHudTotal();
    this.popups.forEach(p => this.drawPopup(p));
    this.drawZones();
    if (this.gridVisible) {                             // card, its texts and the scored numbers form one block directly above the zones; everything else (chalk, dice) goes over it
      Gfx.sprite('score_card', 0, 0); this.drawCardText();
      for (let i = 1; i <= 16; i++) if (this.card[i] !== null) Gfx.text(this.card[i], CFG.CARD_VALUE_X, cardValueY(i) + CFG.CARD_VALUE_DY, 150, CFG.COLORS.card, { font: 'card', scale: CFG.CARD_TEXT.scale });
    }
    Chalk.draw(true);                                   // chalk that spawned behind the dice
    this.drawDice();
    Chalk.draw(false);

    // buttons
    if (this.rollButtonVisible) {
      if (shop) this.drawButton(Text.t('nextRound'), CFG.NEXT_ROUND_POS, { hover: 5 });
      else this.drawButton(Text.t('roll'), CFG.ROLL_BUTTON, { ghost: this.canRoll ? 0 : 50, hover: 5, pips: this.rolls });
    }
    if (this.scoreButtonVisible) {
      this.drawButton(Text.t(this.phase === 'roll' ? 'score' : 'cancel'), CFG.SCORE_BUTTON,
        { ghost: this.scoringRowEmpty ? 50 : 0, hover: 5 });
    }
    if (this.phase === 'select') this.drawSelectBars();

    // texts
    const I = CFG.COLORS.ink;
    if (this.phase === 'score' && this.plan.valid) Gfx.text(Math.round(this.score * 10) / 10, CFG.SCORE_TEXT.x, CFG.SCORE_TEXT.y, 300, I);

    if (this.notice) this.drawNotice(this.notice);
    if (shop) this.drawShop();
    if (this.started) {
      const fx = this.dieFx(this.heart);
      Gfx.sprite(this.hearts < 2 ? 'hud_heart_broken' : 'hud_heart', this.heart.x + fx.dx, this.heart.y + fx.dy, { size: this.heart.size * fx.scale, dir: 90 + this.heart.rot + fx.rot + this.heartWiggle() });
    }   // on top so it can be dragged over everything
    this.speedAlpha.forEach((a, i) => Gfx.sprite(['speed_slow', 'speed_normal', 'speed_fast'][i], CFG.SPEED_BUTTONS.dx, CFG.SPEED_BUTTONS.dy, { ghost: (1 - a) * 100 }));
    this.drawHoverInfo();
    if (this.phase === 'end') {                                                    // temporary game over screen: the frozen scene under a fading dark overlay
      const O = CFG.GAME_OVER, f = clamp(this.endTimer / O.seconds, 0, 1), ghost = (1 - f) * 100;
      Gfx.sprite('game_over_overlay', 0, 0, { ghost });
      Gfx.text(Text.t('gameOver'), 0, 120, 700, CFG.COLORS.ink, { alpha: f });          // same size, place and colours as KNOEDEL / click to start
      Gfx.text(Text.t('clickRestart'), 0, -80, 300, CFG.COLORS.card, { alpha: f });
    }
    this.drawDebugNote();
  }

  /** A text-less button texture plus its label. `hover` = brightness added while the pointer is over it,
   *  `pips` (roll button only) = number of "rolls left" dashes drawn under the label. */
  drawButton(label, pos, { ghost = 0, hover = 0, pips = -1 } = {}) {
    const B = CFG.BUTTON_TEXT, H = CFG.BUTTON_HALF;
    const over = hover && inRect(this.mouse, pos.x, pos.y, H.w, H.h);
    const alpha = 1 - ghost / 100;
    Gfx.sprite('button_blank', pos.x, pos.y, { ghost, brightness: over ? hover : 0 });
    const withPips = pips >= 0;
    const scale = label.length >= B.longFrom ? B.longScale : B.shortScale;      // long labels get a smaller size so they still fit
    const ink = over ? Gfx.lighten(CFG.COLORS.button, hover / 100 * 1.2) : CFG.COLORS.button;   // same glow as the texture
    Gfx.text(label, pos.x, pos.y + B.dy + (withPips ? CFG.ROLL_PIPS.dy : 0), B.size, ink, { alpha, maxWidth: B.maxWidth, scale });
    if (pips > 0) Gfx.sprite('roll_pips_' + pips, pos.x, pos.y, { ghost, brightness: over ? hover : 0 });   // same size as the button texture
  }

  /** Short debug message (bottom left), see debugLastMove. */
  drawDebugNote() {
    if (this.debugNote) Gfx.label(this.debugNote.text, -940, 515, 'rgba(255,255,255,0.95)');
  }

  drawStartScreen() {
    Gfx.overlay(0.35);
    Gfx.text('KNOEDEL', 0, 120, 700, CFG.COLORS.ink);
    Gfx.text('click to start', 0, -80, 300, CFG.COLORS.card);
  }

  /** Plain copy of the scorecard's Grand Total, above the left number fields. */
  drawHudTotal() {
    const T = CFG.TOTAL_TEXT;
    Gfx.text(this.card[16] ?? 0, T.x, T.y, T.size, T.color, { maxWidth: T.maxWidth });
    const G = CFG.TARGET_TEXT;                                            // each line's score above it, its end-of-round bonus below it
    this.lines.forEach((v, i) => {
      const x = G.x + this.lineShift(v), bonus = CFG.LINE_BONUSES[i] || 0;
      Gfx.text(v, x, G.y, G.size, G.color);
      if (bonus > 0) Gfx.text('+$' + bonus, x, G.below.y, G.below.size, G.below.color);
    });
    const F = CFG.HUD_FIELDS, n = CFG.HUD.numbers;
    const values = { balance: '$' + this.gold, round: String(this.round), nextShop: this.movesToNextShop, bestRoll: this.bestRoll };
    for (const f of F.fields) {
      if (this.phase === 'shop' && f.at[0] === 'left') continue;           // left fields (and their texts) are hidden in the shop
      const cx = n[f.at[0]], cy = n[f.at[1]];
      Gfx.text(Text.t(f.label), cx + F.caption.dx, cy + F.caption.dy, F.caption.size, F.caption.color, { maxWidth: F.caption.maxWidth, align: 'left' });
      Gfx.text(values[f.value], cx + F.value.dx, cy + F.value.dy, F.value.size, f.color, { maxWidth: F.value.maxWidth, align: 'left' });
    }
  }

  /** Moves still to play before the next shop opens (the move being played counts). */
  get movesToNextShop() {
    const toMid = CFG.MOVES_PER_ROUND - CFG.MID_SHOP_AFTER_MOVES;                // movesLeft at which the halfway shop opens
    if (this.phase === 'shop' && this.shopKind === 'end') return CFG.MID_SHOP_AFTER_MOVES;   // next round's halfway shop
    if (this.movesLeft > toMid) return this.movesLeft - toMid;
    return this.movesLeft;                                                       // the end-of-round shop
  }

  /** The top-right HUD, layer by layer (see CFG.HUD). The bar is brown back, blue fill (cropped to the progress), brown
   *  outline on top, then the tick and the small heart. No text on it yet. */
  /** Extra money for a round's total: the bonus of the highest line it reaches (they don't add up); 0 if it only reaches the first line. */
  lineBonus(total) {
    let bonus = 0;
    this.lines.forEach((v, i) => { if (total >= v && (CFG.LINE_BONUSES[i] || 0) > 0) bonus = CFG.LINE_BONUSES[i]; });
    return bonus;
  }

  /** The score at the right end of the bar: always BAR_OVERSHOOT x the highest line (110%). */
  get barRange() { return Math.max(...this.lines) * CFG.BAR_OVERSHOOT; }

  /** How far (stage px) a line with this score sits from the middle of the bar, where the tick image is drawn by default. */
  lineShift(value) { return (value / this.barRange - 0.5) * (CFG.HUD.fillEdges.to - CFG.HUD.fillEdges.from); }

  drawHud() {
    const H = CFG.HUD, bar = H.bar, mk = H.marker, n = H.numbers;
    const fillW = Assets.meta('hud_bar_fill').w;
    const fill = clamp(this.bar.value / this.barRange, 0, 1);                 // the (eased) round's Grand Total on the 0..barRange scale
    const keep = (H.fillEdges.from + fill * (H.fillEdges.to - H.fillEdges.from)) / fillW;
    Gfx.sprite('hud_bar_back', bar.x, bar.y);
    // the shadow of the blue bar's end: layered between back and fill, in its original spot at the halfway point and
    // slid with the end of the blue bar, kept inside the bar by masking it with the bar's back sprite (it fades in over the first 3% so an empty bar has none)
    const span = H.fillEdges.to - H.fillEdges.from;
    Gfx.sprite('hud_bar_shadow', bar.x, bar.y, { maskBy: 'hud_bar_back', clip: [H.fillEdges.from, H.fillEdges.to], shiftX: (fill - 0.5) * span, ghost: (1 - clamp(fill / 0.03, 0, 1)) * 100 });
    Gfx.sprite('hud_bar_fill', bar.x, bar.y, { cropRight: keep });
    Gfx.sprite('hud_bar_outline', bar.x, bar.y);
    for (const v of this.lines) {                                             // a line is white once the blue bar visibly reaches it (the eased bar, not the real score), orange before that
      const reached = this.bar.value >= v, o = CFG.HUD.tickOpenOffset;        // the orange picture's line sits a little off the white one's spot in its image
      Gfx.sprite(reached ? 'hud_bar_tick' : 'hud_bar_tick_open', bar.x + mk.dx + this.lineShift(v) + (reached ? 0 : o.dx), bar.y + mk.dy + (reached ? 0 : o.dy));
    }
    if (H.lineHeart) Gfx.sprite('hud_bar_heart', bar.x + mk.dx + this.lineShift(this.lines[0]), bar.y + mk.dy);
    for (const x of this.phase === 'shop' ? [n.right] : [n.left, n.right]) for (const y of [n.top, n.bottom]) Gfx.sprite('hud_number', x, y);   // the left pair is hidden in the shop
  }

  /** Row names (greyed out while the dice can't fill the row) and descriptions, printed on the text-free card. */
  drawCardText() {
    const C = CFG.CARD_TEXT, ink = CFG.COLORS.cardText, accent = CFG.COLORS.cardAccent;
    const bonusAt = { bonus: this.bonusRules.UPPER_BONUS, at: this.bonusRules.UPPER_BONUS_AT };
    const rows = [];
    for (let i = 1; i <= 13; i++) {
      const cat = Scoring.CATEGORIES[i];
      const desc = i <= Scoring.UPPER ? Text.t('descUpper', { n: i })
        : cat.mult ? Text.t('descAllBonus', { mult: cat.mult }) : Text.t('descAll');
      rows.push({ y: selectBarY(i) + C.rowOffset, name: Text.t('cat' + i), desc, gray: this.gray[i] });
    }
    rows.push({ y: C.totalY, name: Text.t('cardTotal'), desc: Text.t('cardTotalDesc') });
    rows.push({ y: C.bonusY, name: Text.t('cardBonus'), desc: Text.t('cardBonusDesc', bonusAt) });
    rows.push({ y: C.grandY, name: Text.t('cardGrand'), desc: Text.t('cardGrandDesc') });
    for (const r of rows) {
      const nameSize = r.name.includes('\n') ? C.nameMulti : C.nameSingle;
      const alpha = 1 - CFG.GRAYOUT_ALPHA * (r.gray || 0);
      Gfx.richText(r.name, C.nameX, r.y, nameSize, ink, { scale: C.scale, alpha, maxWidth: C.nameMaxW, lineHeight: C.lineHeight, smallScale: C.smallScale });
      Gfx.richText(r.desc, C.descX, r.y, C.desc, ink, { scale: C.scale, accent, maxWidth: C.descMaxW, lineHeight: C.lineHeight, smallScale: C.smallScale });
    }
  }

  drawZones() {
    for (let s = 0; s < CFG.SLOT_COUNT; s++) {
      if (s < CFG.HAND_SLOTS ? s >= this.diceCount : this.phase === 'shop') continue;
      const p = this.slotXY(s);
      Gfx.sprite('drop_zone', p.x, p.y, { size: 80, ghost: 60 });
    }
  }

  drawDice() {
    const BG = { S: 'dice_bg_standard', M: 'dice_bg_mult', A: 'dice_bg_add', G: 'dice_bg_gold', E: 'dice_bg_echo', J: 'dice_bg_joker' };
    const order = this.dice.filter(d => this.dieVisible(d));
    if (CFG.DRAGGED_DIE_ON_TOP) order.sort((a, b) => (a.dragging - b.dragging));
    for (const d of order) {
      const code = d.code, fx = this.dieFx(d);
      const opt = { size: d.size * fx.scale, dir: 90 + d.rot + fx.rot };
      Gfx.sprite(BG[code[0]], d.x + fx.dx, d.y + fx.dy, opt);
      let face = 'dice_face_' + code[1], grow = 1;
      if (code[0] === 'J') {                                                  // a joker shows its jester; while it is scored the jester shrinks away and the number it counts as grows in its place
        const J = CFG.JOKER, t = d.jokerAs ? d.jokerT : -1;
        if (t < 0) face = 'dice_face_joker';
        else if (t < J.shrink) { face = 'dice_face_joker'; grow = 1 - (t / J.shrink) ** 2; }                                    // ease-in
        else { face = 'dice_face_' + d.jokerAs; const u = Math.min(1, (t - J.shrink) / J.grow); grow = 1 - (1 - u) ** 2; }      // ease-out
      }
      if (grow > 0) Gfx.sprite(face, d.x + fx.dx, d.y + fx.dy, { ...opt, size: opt.size * grow, brightness: code[0] === 'M' || code[0] === 'E' ? 50 : 0 });
    }
  }

  /** Visual-only "counted" reaction: pushed into the distance (squash), then snaps back with a
   *  little overshoot, while shaking. Doesn't touch the die's real position. */
  dieFx(d) {                                              // d = a die, or the heart (anything with .pulse)
    const t = d.pulse / CFG.DIE_PULSE_TIME;
    if (t >= 1) return { scale: 1, dx: 0, dy: 0, rot: 0 };
    const dipEnd = 0.22;                                   // fraction of the time spent shrinking
    const scale = t < dipEnd
      ? lerp(1, CFG.DIE_PULSE_DIP, easeOutCubic(t / dipEnd))
      : lerp(CFG.DIE_PULSE_DIP, 1, easeOutBack((t - dipEnd) / (1 - dipEnd)));
    const decay = Math.pow(1 - t, 2), w = d.pulse * 70;
    return { scale, dx: Math.sin(w) * CFG.DIE_PULSE_SHAKE * decay, dy: Math.cos(w * 1.3) * CFG.DIE_PULSE_SHAKE * 0.6 * decay,
             rot: Math.sin(w * 0.9) * 6 * decay };
  }

  /** Popups burst out from behind the die: fast ease-out rise, back-eased pop in size, late fade. */
  drawPopup(p) {
    const rise = easeOutCubic(clamp(p.t / CFG.POPUP_RISE_TIME, 0, 1));
    const pop = easeOutBack(clamp(p.t / 0.25, 0, 1));
    const fade = clamp((p.t - (CFG.POPUP_LIFE - CFG.POPUP_FADE_TIME)) / CFG.POPUP_FADE_TIME, 0, 1);
    Gfx.sprite(p.image, p.slot * CFG.SLOT_SPACING, CFG.SCORE_Y + CFG.POPUP_RISE * rise,
      { size: lerp(55, 105, pop), dir: 90 + p.tilt * (1 - rise * 0.4), ghost: fade * 100 });
  }

  /** "Not a Full House!": pops in, shakes, fades out. */
  drawNotice(n) {
    const life = CFG.FAIL_TEXT_TIME, k = n.t / life, pop = easeOutBack(clamp(n.t / 0.2, 0, 1));
    const shake = 1 - 0.6 * k, w = n.t * 75;
    Gfx.text(n.text, CFG.FAIL_TEXT_POS.x + Math.sin(w) * 11 * shake, CFG.FAIL_TEXT_POS.y + Math.cos(w * 1.17) * 6 * shake,
      lerp(150, 330, pop), CFG.COLORS.outline,
      { rot: Math.sin(w * 0.8) * 0.045 * shake, alpha: clamp((life - n.t) / 0.25, 0, 1) });
  }

  drawSelectBars() {
    const flicker = Math.sin(this.realTime * 500 * Math.PI / 180) * 20;         // brightness -20..20
    const shade = Math.round(clamp(0x43 + flicker * 2.55, 0, 255)), g = Math.round(clamp(0x22 + flicker * 2.55, 0, 255)),
          b = Math.round(clamp(0x1d + flicker * 2.55, 0, 255));
    for (let i = 1; i <= 13; i++) {
      if (this.card[i] === null) Gfx.rect(CFG.SELECT_BAR_X, selectBarY(i), 192, 47.6, `rgb(${shade},${g},${b})`, 0.3);
    }
  }

  /** Price tags: drawn first (right after the background) so every other shop element covers them. */
  drawShopPrices() {
    for (const it of this.items) {
      if (!it.type) continue;
      const tag = it.kind === 'bucket' || it.kind === 'potion' || it.kind === 'sticker' ? CFG.BUCKET_PRICE_TEXT : it.kind === 'die' ? CFG.DIE_ITEM.priceText : CFG.PRICE_TEXT;
      const text = CFG.PRICE_TEXT.size;
      const affordable = this.gold >= it.price;
      Gfx.text('$' + it.price, it.home.x + tag.dx, it.home.y + tag.dy, text, CFG.COLORS.outline, { alpha: affordable ? 1 : 0.5 });   // stays put while the brush is dragged
    }
  }

  drawShop() {
    for (const it of this.items) {
      if (!it.type) continue;
      const affordable = this.gold >= it.price;
      if (it.kind === 'die') {                          // same two layers as a real standard die (see drawDice)
        const opt = { size: it.size, ghost: affordable ? 0 : 50, dir: 90 + it.rot };
        Gfx.sprite('dice_bg_standard', it.x, it.y, opt);
        Gfx.sprite('dice_face_' + CFG.DIE_ITEM.face, it.x, it.y, opt);
        continue;
      }
      const sprite = it.kind === 'potion' ? 'potion' : it.kind === 'sticker' ? 'sticker' : it.kind === 'bucket' ? CFG.BUCKET_SPRITES[it.type] : 'brush_' + it.type.toLowerCase();
      Gfx.sprite(sprite, it.x, it.y + this.artDY(it), { size: it.size, ghost: affordable ? 0 : 50, dir: 90 + it.rot });
    }
    for (const [pos, price] of [[CFG.REROLL_POS, CFG.REROLL_PRICE], [CFG.DICE_REROLL_POS, CFG.DICE_REROLL_PRICE]]) {
      const can = this.gold >= price;
      this.drawButton(Text.t('reroll', { price: '$' + price }), pos, { ghost: can ? 0 : 50, hover: can ? 10 : 0 });
    }
  }
}

// ---------------------------------------------------------------------------------------
//  Boot: fixed 120 Hz logic step (at 100% speed), rendering every animation frame
// ---------------------------------------------------------------------------------------
(async function main() {
  await Assets.load();
  const game = new Game(document.getElementById('game'));
  window.game = game;                                   // handy for debugging in the console
  let last = performance.now(), acc = 0;
  (function frame(now) {
    acc += Math.min((now - last) / 1000, 0.25) * game.speed; last = now;   // real time (capped after a stall) x game speed; the logic then always advances in exact CFG.STEP (1/120 s) steps
    while (acc >= CFG.STEP) { game.update(CFG.STEP); acc -= CFG.STEP; }
    game.draw();
    requestAnimationFrame(frame);
  })(last);
})();
