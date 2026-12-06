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
  }
  get inScoringRow() { return this.slot >= CFG.HAND_SLOTS; }
  get code() { return this.faces[this.face - 1]; }
}

class ShopItem {
  constructor(pos) {
    this.home = pos; this.x = pos.x; this.y = pos.y;
    this.kind = 'brush';                                // 'brush' (paints the showing side) | 'bucket' (paints all six sides) | 'die' (an extra die)
    this.type = null;                                   // 'A' | 'M' | 'G' | 'E' | 'L' | 'D' (die) | null (sold / empty)
    this.price = 0;
    this.size = 100; this.dragging = false; this.grab = { x: 0, y: 0 };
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
    this.time = 0;
    this.popups = [];
    this.shopMix = 0;                                   // 0 = main theme, 1 = shop theme
    this.items = CFG.SHOP_ITEMS.map(p => new ShopItem(p));
    this.bindInput();
    this.newRun();
  }

  // ---- run / round / move lifecycle --------------------------------------------------

  newRun() {
    this.round = 0;
    this.gold = CFG.START_GOLD;
    this.countDown = CFG.TARGET_SCORE;
    this.diceCount = CFG.DICE_COUNT;
    this.dice = Array.from({ length: this.diceCount }, (_, i) => new Die(i));
    this.popups = [];
    this.notice = null;
    this.gray = Array(14).fill(0);                      // per-row gray-out amount 0..1 (index = scorecard row)
    Chalk.clear();
    this.endTimer = 0;
    this.startRound();
  }

  startRound() {
    this.round++;
    this.movesLeft = CFG.MOVES_PER_ROUND;
    this.card = Array(17).fill(null);                   // 1-based; 14/15/16 are derived rows
    this.startMove();
  }

  startMove() {
    this.phase = 'roll';                                // roll | select | score | scoreDone | finalScore | shop | end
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
    this.stepIndex = 0;
    this.score = 0;
    this.evalTimer = 0;
    this.phase = 'score';
  }

  setupShop() {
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
      { kind: 'bucket', type, price: b.price * CFG.BUCKET_PRICE_FACTOR,    weight: b.weight * CFG.BUCKET_WEIGHT_FACTOR },
    ]);
    const dieOffered = this.diceCount < CFG.HAND_SLOTS;  // an extra die can show up (at most once) while there is room in the hand
    if (dieOffered) pool.push({ kind: 'die', type: 'D', price: this.dieItemPrice, weight: CFG.DIE_ITEM.weight });
    let dieTaken = false;
    for (const it of this.items) {
      const choices = dieTaken ? pool.filter(p => p.kind !== 'die') : pool;
      const total = choices.reduce((sum, p) => sum + p.weight, 0);
      let roll = Math.random() * total;
      const pick = choices.find(p => (roll -= p.weight) < 0) || choices[choices.length - 1];
      it.kind = pick.kind;
      it.type = pick.type;
      it.price = pick.kind === 'die' ? pick.price : pick.price + rand(-CFG.PRICE_VARIATION, CFG.PRICE_VARIATION);
      if (pick.kind === 'die') dieTaken = true;
    }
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
    die.size = it.size;
    this.gold -= it.price;
    it.type = null;
    this.refreshDieItems();                             // other die items (there are none) / price follow the new count
    Assets.play('buy');
  }

  endGame() { this.phase = 'end'; this.endTimer = 0; }

  // ---- queries -----------------------------------------------------------------------

  get handRowEmpty()    { return this.slots.slice(0, CFG.HAND_SLOTS).every(d => !d); }
  get scoringRowEmpty() { return this.slots.slice(CFG.HAND_SLOTS).every(d => !d); }
  get diceDraggable()   { return (this.phase === 'roll' || this.phase === 'shop') && this.rolls !== CFG.ROLLS_PER_MOVE; }
  get canRoll()         { return this.phase === 'roll' && this.rolls > 0 && !this.handRowEmpty; }
  get gridVisible()     { return this.phase !== 'shop'; }
  get rollButtonVisible()  { return ['roll', 'select', 'shop'].includes(this.phase); }
  get scoreButtonVisible() { return this.phase === 'roll' || this.phase === 'select'; }

  dieVisible(d) { return d.face > 0 && this.phase !== 'finalScore' && this.phase !== 'end'; }
  dieHit(d, m) { return this.rolls !== CFG.ROLLS_PER_MOVE && inRect(m, d.x, d.y, CFG.DIE_HALF_EXTENT * d.size / 100, CFG.DIE_HALF_EXTENT * d.size / 100); }

  /** Buckets are drawn (and clicked) a bit higher than a brush at the same resting spot, see CFG.BUCKET_ART_DY. */
  artDY(it) { return it.kind === 'bucket' ? CFG.BUCKET_ART_DY : 0; }

  /** Where a slot is right now: the shop lays the dice out differently from the game. */
  slotXY(slot) { return slotPos(slot, this.diceCount, this.phase === 'shop'); }

  /** Which drop zone (slot index) is under the pointer? */
  zoneAt(m) {
    let hit = -1;
    for (let s = 0; s < CFG.SLOT_COUNT; s++) {
      if (s < CFG.HAND_SLOTS ? s >= this.diceCount : (this.phase === 'finalScore' || this.phase === 'shop')) continue;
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
      if (CFG.DEBUG && e.ctrlKey && (e.code === 'Quote' || e.key === 'ä' || e.key === 'Ä')) {   // Ctrl+Ä (the key right of ö)
        e.preventDefault(); this.debugLastMove(); return;
      }
      if (CFG.DEBUG && e.ctrlKey && (e.code === 'Semicolon' || e.key === 'ö' || e.key === 'Ö')) {   // Ctrl+Ö (the key left of Ä)
        e.preventDefault(); this.debugAddDie(); return;
      }
    });
  }

  onDown() {
    const m = this.mouse;
    if (!this.started) { this.started = true; Assets.startMusic(); return; }
    if (this.phase === 'end') { if (this.endTimer > 1.5) this.newRun(); return; }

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
      if (this.phase === 'shop') this.startRound();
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
      const zone = this.zoneAt(m);
      const die = zone >= 0 ? this.slots[zone] : null;
      if (die && die.face > 0 && it.type && this.phase === 'shop' && this.gold >= it.price) {
        const bucket = it.kind === 'bucket';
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

  /** DEBUG (Ctrl+Ä): the next move that gets scored is the last one of the round, so the shop is one move away. */
  debugLastMove() {
    if (!['roll', 'select', 'score', 'scoreDone'].includes(this.phase)) return;
    this.movesLeft = 1;
    this.debugNote = { text: 'DEBUG: the next scored move ends the round', t: 0 };
  }

  /** DEBUG (Ctrl+Ö): gives the player one more die for the rest of the run (a new run starts with CFG.DICE_COUNT again).
   *  The most the hand row can hold is CFG.HAND_SLOTS (9). The scoring row always has 5 slots, so extra dice
   *  are extra choices, not extra scored dice. */
  debugAddDie() {
    if (this.diceCount >= CFG.HAND_SLOTS) {
      this.debugNote = { text: `DEBUG: already at the maximum of ${CFG.HAND_SLOTS} dice`, t: 0 };
      return;
    }
    const die = new Die(this.diceCount);
    this.dice.push(die);
    this.diceCount++;
    die.slot = this.slots.findIndex((d, s) => s < this.diceCount && !d);    // first free hand slot (there is always one)
    this.slots[die.slot] = die;
    const p = this.slotXY(die.slot);
    if (this.dice.some(d => d !== die && d.face > 0)) {   // the other dice are showing: roll the new one in like the rest
      die.face = rand(1, 6); die.x = p.x - 260; die.y = p.y + 50; die.size = 30;
    } else {                                              // not rolled yet this move: it waits like the others
      die.x = die.oldX = p.x; die.y = p.y;
    }
    if (this.phase === 'shop') this.refreshDieItems();
    this.debugNote = { text: `DEBUG: added a die (${this.diceCount}/${CFG.HAND_SLOTS})`, t: 0 };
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
    if (!this.started) return;
    Scoring.updateTotals(this.card, CFG);

    switch (this.phase) {
      case 'score': this.updateScoring(dt); break;
      case 'scoreDone': this.updateScoreDone(dt); break;
      case 'finalScore': this.updateFinalScore(dt); break;
      case 'end': this.endTimer += dt; break;
    }

    this.dice.forEach(d => this.updateDie(d));
    this.items.forEach(it => this.updateItem(it, dt));
    this.updateGrayOut();
    if (this.debugNote && (this.debugNote.t += dt) > 3) this.debugNote = null;
    this.updatePopups(dt);
    Chalk.update(dt);
    if (this.notice && (this.notice.t += dt) > CFG.FAIL_TEXT_TIME) this.notice = null;
    this.updateMusic(dt);
  }

  updateScoring(dt) {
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
    this.card[this.selected] = this.plan.value;
    Scoring.updateTotals(this.card, CFG);
    if (--this.movesLeft > 0) { this.startMove(); return; }

    this.phase = 'finalScore';
    this.evalTimer = 0;
    this.grandTotal = this.card[16];
    this.countStep = Math.max(1, Math.ceil(this.grandTotal / (CFG.COUNT_MAX_SECONDS * 60)));
  }

  updateFinalScore(dt) {
    this.evalTimer += dt * CFG.EVAL_SPEED;
    if (this.evalTimer <= CFG.FINAL_COUNT_DELAY) return;
    if (this.grandTotal > 0) {                          // drain the grand total into the countdown
      const n = Math.min(this.countStep, this.grandTotal);
      this.grandTotal -= n; this.countDown -= n;
      Assets.play('zz');
    } else if (this.round < CFG.ROUNDS) {
      this.gold += CFG.GOLD_PER_ROUND;
      this.setupShop();
    } else {
      this.endGame();
    }
  }

  updateDie(d) {
    const m = this.mouse;
    const home = this.slotXY(d.slot);
    if (d.dragging) {
      d.x = m.x - d.grab.x; d.y = m.y - d.grab.y;
    } else {
      d.x = Math.abs(home.x - d.x) < 1 ? home.x : d.x + (home.x - d.x) * CFG.DIE_SLOT_LERP;
      d.y = Math.abs(home.y - d.y) < 1 ? home.y : d.y + (home.y - d.y) * CFG.DIE_SLOT_LERP;
    }
    if (d.face > 0 && this.dieHit(d, m) && this.diceDraggable) {
      d.size = lerp(d.size, CFG.DIE_HOVER_SIZE, 0.2);
      d.primed = d.dragging && Math.abs(home.x - d.x) + Math.abs(home.y - d.y) > CFG.DRAG_PRIME_DISTANCE ? 5 : d.primed - 1;
    } else {
      d.size = lerp(d.size, CFG.DIE_SIZE, 0.2);
      d.primed--;
    }
    d.pulse += CFG.STEP;
    d.rot = lerp(d.rot, d.x - d.oldX, 0.2);             // tilt with horizontal speed
    d.oldX = d.x;
  }

  updateItem(it, dt) {
    if (this.phase !== 'shop') return;
    const hover = it.type && inRect(this.mouse, it.x, it.y + this.artDY(it), this.itemHalf(it), this.itemHalf(it));
    it.size = lerp(it.size, this.itemRestSize(it) * (hover ? 1.2 : 1), 0.2);
    if (it.dragging) { it.x = this.mouse.x - it.grab.x; it.y = this.mouse.y - it.grab.y; }
    else { it.x = lerp(it.x, it.home.x, 1 / 9); it.y = lerp(it.y, it.home.y, 1 / 9); }
  }

  /** While choosing a row, rows whose combo the scoring-row dice can't fill fade to gray (still clickable). */
  updateGrayOut() {
    const selecting = this.phase === 'select';
    const row = selecting ? this.scoringRowCodes() : null;
    for (let i = 1; i <= 13; i++) {
      const target = selecting && this.card[i] === null && !Scoring.fits(row, i) ? 1 : 0;
      this.gray[i] = lerp(this.gray[i], target, CFG.GRAYOUT_FADE);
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
  }

  // ---- drawing -----------------------------------------------------------------------

  draw() {
    const m = this.mouse, shop = this.phase === 'shop';
    Gfx.sprite('background', 0, 0);
    if (!this.started) { this.drawStartScreen(); this.drawDebugNote(); return; }
    if (shop) this.drawShopPrices();                    // price tags sit on the very back layer, behind everything else

    this.dice.forEach(d => {
      if (!this.dieVisible(d)) return;
      const fx = this.dieFx(d);
      Gfx.sprite('dice_shadow', d.x + 15 + fx.dx, d.y - 20 + fx.dy, { size: d.size * fx.scale, dir: 90 + d.rot + fx.rot, ghost: 50 });
    });
    if (this.gridVisible) Gfx.sprite('background_line', 0, CFG.LINE_SHIFT_Y);
    this.popups.forEach(p => this.drawPopup(p));
    this.drawZones();
    if (this.gridVisible) { Gfx.sprite('score_card', 0, 0); this.drawCardText(); }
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
    if (this.phase === 'finalScore') Gfx.text('Grand Total: ' + this.grandTotal, CFG.GRAND_TOTAL_TEXT.x, CFG.GRAND_TOTAL_TEXT.y, 300, I);
    Gfx.text('Balance: $' + this.gold, CFG.GOLD_TEXT.x, CFG.GOLD_TEXT.y, 300, CFG.COLORS.gold);
    Gfx.text(`Round ${this.round}/${CFG.ROUNDS}`, CFG.ROUND_TEXT.x, CFG.ROUND_TEXT.y, 200, I);
    Gfx.text('Score to Count Down: ' + Math.max(0, this.countDown), CFG.COUNTDOWN_TEXT.x, CFG.COUNTDOWN_TEXT.y, 300, I);
    if (this.gridVisible) {
      for (let i = 1; i <= 16; i++) if (this.card[i] !== null) Gfx.text(this.card[i], CFG.CARD_VALUE_X, cardValueY(i) + CFG.CARD_VALUE_DY, 150, CFG.COLORS.card, { font: 'card', scale: CFG.CARD_TEXT.scale });
    }

    if (this.notice) this.drawNotice(this.notice);
    if (shop) this.drawShop();
    if (this.phase === 'end') Gfx.sprite(this.countDown < 1 ? 'congratulations' : 'youlose', 0, 0);
    if (this.phase === 'end' && this.endTimer > 1.5) Gfx.text('click to play again', 0, -480, 120, '#fff');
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

  /** Row names (greyed out while the dice can't fill the row) and descriptions, printed on the text-free card. */
  drawCardText() {
    const C = CFG.CARD_TEXT, ink = CFG.COLORS.cardText, accent = CFG.COLORS.cardAccent;
    const bonusAt = { bonus: CFG.UPPER_BONUS, at: CFG.UPPER_BONUS_AT };
    const rows = [];
    for (let i = 1; i <= 13; i++) {
      const cat = Scoring.CATEGORIES[i];
      const desc = i <= Scoring.UPPER ? Text.t('descUpper', { n: i })
        : cat.bonus ? Text.t('descAllBonus', { bonus: cat.bonus }) : Text.t('descAll');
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
      if (s < CFG.HAND_SLOTS ? s >= this.diceCount : (this.phase === 'finalScore' || this.phase === 'shop')) continue;
      const p = this.slotXY(s);
      Gfx.sprite('drop_zone', p.x, p.y, { size: 80, ghost: 60 });
    }
  }

  drawDice() {
    const BG = { S: 'dice_bg_standard', M: 'dice_bg_mult', A: 'dice_bg_add', G: 'dice_bg_gold', E: 'dice_bg_echo' };
    const order = this.dice.filter(d => this.dieVisible(d));
    if (CFG.DRAGGED_DIE_ON_TOP) order.sort((a, b) => (a.dragging - b.dragging));
    for (const d of order) {
      const code = d.code, fx = this.dieFx(d);
      const opt = { size: d.size * fx.scale, dir: 90 + d.rot + fx.rot };
      Gfx.sprite(BG[code[0]], d.x + fx.dx, d.y + fx.dy, opt);
      Gfx.sprite('dice_face_' + code[1], d.x + fx.dx, d.y + fx.dy, { ...opt, brightness: code[0] === 'M' || code[0] === 'E' ? 50 : 0 });
    }
  }

  /** Visual-only "counted" reaction: pushed into the distance (squash), then snaps back with a
   *  little overshoot, while shaking. Doesn't touch the die's real position. */
  dieFx(d) {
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
    const flicker = Math.sin(this.time * 500 * Math.PI / 180) * 20;         // brightness -20..20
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
      const tag = it.kind === 'bucket' ? CFG.BUCKET_PRICE_TEXT : it.kind === 'die' ? CFG.DIE_ITEM.priceText : CFG.PRICE_TEXT;
      const text = CFG.PRICE_TEXT.size;
      const affordable = this.gold >= it.price;
      Gfx.text('$' + it.price, it.home.x + tag.dx, it.home.y + tag.dy, text, CFG.COLORS.outline, { alpha: affordable ? 1 : 0.5 });   // stays put while the brush is dragged
    }
  }

  drawShop() {
    const sign = CFG.SHOP_SIGN;
    Gfx.sprite('shop_sign', sign.x, sign.y,
      { dir: 90 + Math.sin(this.time * 160 * Math.PI / 180) * 5, size: 100 + Math.sin(this.time * 100 * Math.PI / 180) * 5 });
    for (const it of this.items) {
      if (!it.type) continue;
      const affordable = this.gold >= it.price;
      if (it.kind === 'die') {                          // same two layers as a real standard die (see drawDice)
        const opt = { size: it.size, ghost: affordable ? 0 : 50 };
        Gfx.sprite('dice_bg_standard', it.x, it.y, opt);
        Gfx.sprite('dice_face_' + CFG.DIE_ITEM.face, it.x, it.y, opt);
        continue;
      }
      const sprite = it.kind === 'bucket' ? CFG.BUCKET_SPRITES[it.type] : 'brush_' + it.type.toLowerCase();
      Gfx.sprite(sprite, it.x, it.y + this.artDY(it), { size: it.size, ghost: affordable ? 0 : 50 });
    }
    for (const [pos, price] of [[CFG.REROLL_POS, CFG.REROLL_PRICE], [CFG.DICE_REROLL_POS, CFG.DICE_REROLL_PRICE]]) {
      const can = this.gold >= price;
      this.drawButton(Text.t('reroll', { price: '$' + price }), pos, { ghost: can ? 0 : 50, hover: can ? 10 : 0 });
    }
  }
}

// ---------------------------------------------------------------------------------------
//  Boot: fixed 60 Hz logic step, rendering every animation frame
// ---------------------------------------------------------------------------------------
(async function main() {
  await Assets.load();
  const game = new Game(document.getElementById('game'));
  window.game = game;                                   // handy for debugging in the console
  let last = performance.now(), acc = 0;
  (function frame(now) {
    acc = Math.min(acc + (now - last) / 1000, 0.25); last = now;
    while (acc >= CFG.STEP) { game.update(CFG.STEP); acc -= CFG.STEP; }
    game.draw();
    requestAnimationFrame(frame);
  })(last);
})();
