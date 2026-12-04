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

function slotPos(slot, diceCount) {
  if (slot < CFG.HAND_SLOTS) return { x: (diceCount - 5) * -80 + CFG.SLOT_SPACING * slot, y: CFG.HAND_Y };
  return { x: CFG.SLOT_SPACING * (slot - CFG.HAND_SLOTS), y: CFG.SCORE_Y };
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
    this.type = null;                                   // 'A' | 'M' | 'G' | 'E' | 'L' | null (sold / empty)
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
      const p = slotPos(i, this.diceCount);
      d.x = d.oldX = p.x; d.y = p.y; d.rot = 0;
    });
  }

  /** Rolls every die that is still in the hand row and throws it in from the left. */
  rollDice() {
    for (const d of this.dice) {
      if (d.inScoringRow) continue;
      d.face = rand(1, 6);
      const p = slotPos(d.slot, this.diceCount);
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
    const types = Object.keys(CFG.BRUSHES);
    const total = types.reduce((sum, t) => sum + CFG.BRUSHES[t].weight, 0);
    for (const it of this.items) {
      let roll = Math.random() * total;
      it.type = types.find(t => (roll -= CFG.BRUSHES[t].weight) < 0);
      it.price = CFG.BRUSHES[it.type].price + rand(-CFG.PRICE_VARIATION, CFG.PRICE_VARIATION);
    }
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

  /** Which drop zone (slot index) is under the pointer? */
  zoneAt(m) {
    let hit = -1;
    for (let s = 0; s < CFG.SLOT_COUNT; s++) {
      if (s < CFG.HAND_SLOTS ? s >= this.diceCount : (this.phase === 'finalScore' || this.phase === 'shop')) continue;
      const p = slotPos(s, this.diceCount);
      if (inRect(m, p.x, p.y, 168.58 * 0.8 / 2, 305.65 * 0.8 / 2)) hit = s;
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
        if (it.type && this.gold >= it.price && inRect(m, it.x, it.y, 118 * it.size / 100, 118 * it.size / 100)) {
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
    const rb = CFG.ROLL_BUTTON;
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
      const zone = this.zoneAt(m);
      const die = zone >= 0 ? this.slots[zone] : null;
      if (die && die.face > 0 && it.type && this.phase === 'shop' && this.gold >= it.price) {
        const type = it.type === 'L' ? pickFrom(CFG.LUCKY_TYPES) : it.type;     // lucky = random enhanced face
        die.faces[die.face - 1] = type + die.faces[die.face - 1][1];             // repaint the showing face
        this.gold -= it.price;
        Assets.play('buy');
        die.pulse = 0;                                                           // same reaction as when scored
        Chalk.burst(die.x, die.y, type, CFG.BURST_EFFECT, 1.25);
        it.type = null;
      }
    }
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
    const home = slotPos(d.slot, this.diceCount);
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
    const hover = it.type && inRect(this.mouse, it.x, it.y, 118 * it.size / 100, 118 * it.size / 100);
    it.size = lerp(it.size, hover ? 120 : 100, 0.2);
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
    if (!this.started) { this.drawStartScreen(); return; }

    this.dice.forEach(d => {
      if (!this.dieVisible(d)) return;
      const fx = this.dieFx(d);
      Gfx.sprite('dice_shadow', d.x + 15 + fx.dx, d.y - 20 + fx.dy, { size: d.size * fx.scale, dir: 90 + d.rot + fx.rot, ghost: 50 });
    });
    if (this.gridVisible) Gfx.sprite('background_line', 0, 0);
    this.popups.forEach(p => this.drawPopup(p));
    this.drawZones();
    if (this.gridVisible) { Gfx.sprite('score_card', 0, 0); this.drawGrayOut(); }
    Chalk.draw(true);                                   // chalk that spawned behind the dice
    this.drawDice();
    Chalk.draw(false);

    // buttons
    if (this.rollButtonVisible) {
      const rb = CFG.ROLL_BUTTON;
      const hover = inRect(m, rb.x, rb.y, CFG.BUTTON_HALF.w, CFG.BUTTON_HALF.h);
      Gfx.sprite(shop ? 'button_next_round' : `button_roll${this.rolls}`, rb.x, rb.y,
        { ghost: shop || this.canRoll ? 0 : 50, brightness: hover ? 5 : 0 });
    }
    if (this.scoreButtonVisible) {
      const sb = CFG.SCORE_BUTTON;
      const hover = inRect(m, sb.x, sb.y, CFG.BUTTON_HALF.w, CFG.BUTTON_HALF.h);
      Gfx.sprite(this.phase === 'roll' ? 'button_score' : 'button_cancel', sb.x, sb.y,
        { ghost: this.scoringRowEmpty ? 50 : 0, brightness: hover ? 5 : 0 });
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
      for (let i = 1; i <= 16; i++) if (this.card[i] !== null) Gfx.text(this.card[i], CFG.CARD_VALUE_X, cardValueY(i), 150, CFG.COLORS.card);
    }

    if (this.notice) this.drawNotice(this.notice);
    if (shop) this.drawShop();
    if (this.phase === 'end') Gfx.sprite(this.countDown < 1 ? 'congratulations' : 'youlose', 0, 0);
    if (this.phase === 'end' && this.endTimer > 1.5) Gfx.text('click to play again', 0, -480, 120, '#fff');
  }

  drawStartScreen() {
    Gfx.overlay(0.35);
    Gfx.text('KNOEDEL', 0, 120, 700, CFG.COLORS.ink);
    Gfx.text('click to start', 0, -80, 300, CFG.COLORS.card);
  }

  /** Washes the lettering of a row's name cell with its own background colour (see tools/make_card_wash.py). */
  drawGrayOut() {
    const W = CFG.CARD_WASH, cx = 1826, cy = 988;       // score_card's rotation centre, image px
    for (let i = 1; i <= 13; i++) {
      if (this.gray[i] < 0.01) continue;
      const top = i <= 6 ? 28 + W.rowH * (i - 1) : 988 + W.rowH * (i - 7);
      Gfx.slice('card_wash', 0, (i - 1) * W.rowH, W.imgW, W.rowH,
        (W.imgX - cx) / 2, (cy - top) / 2, W.imgW / 2, W.rowH / 2, this.gray[i] * CFG.GRAYOUT_ALPHA);
    }
  }

  drawZones() {
    for (let s = 0; s < CFG.SLOT_COUNT; s++) {
      if (s < CFG.HAND_SLOTS ? s >= this.diceCount : (this.phase === 'finalScore' || this.phase === 'shop')) continue;
      const p = slotPos(s, this.diceCount);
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

  drawShop() {
    const sign = CFG.SHOP_SIGN;
    Gfx.sprite('shop_sign', sign.x, sign.y,
      { dir: 90 + Math.sin(this.time * 160 * Math.PI / 180) * 5, size: 100 + Math.sin(this.time * 100 * Math.PI / 180) * 5 });
    const tag = CFG.PRICE_TEXT;
    for (const it of this.items) {
      if (!it.type) continue;
      const affordable = this.gold >= it.price;
      Gfx.sprite('brush_' + it.type.toLowerCase(), it.x, it.y, { size: it.size, ghost: affordable ? 0 : 50 });
      Gfx.text('$' + it.price, it.home.x + tag.dx, it.home.y + tag.dy, tag.size, CFG.COLORS.outline, { alpha: affordable ? 1 : 0.5 });   // stays put while the brush is dragged
    }
    for (const [pos, price] of [[CFG.REROLL_POS, CFG.REROLL_PRICE], [CFG.DICE_REROLL_POS, CFG.DICE_REROLL_PRICE]]) {
      const can = this.gold >= price;
      const hover = inRect(this.mouse, pos.x, pos.y, CFG.BUTTON_HALF.w, CFG.BUTTON_HALF.h);
      Gfx.sprite('button_reroll', pos.x, pos.y, { ghost: can ? 0 : 50, brightness: can && hover ? 10 : 0 });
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
