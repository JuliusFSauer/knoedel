'use strict';

/** All tunable numbers live here. Coordinates use Scratch conventions: origin in the
 *  stage centre, +y is up, stage is 1920x1080. */
const CFG = {
  STAGE_W: 1920,
  STAGE_H: 1080,
  STEP: 1 / 60,                 // fixed logic step (the original ran at 60 fps)

  // --- run rules ---
  ROUNDS: 10,
  MOVES_PER_ROUND: 13,          // one per scorecard row
  ROLLS_PER_MOVE: 3,
  START_GOLD: 20,
  GOLD_PER_ROUND: 20,
  DICE_COUNT: 5,
  TARGET_SCORE: 4500,           // "Score to Count Down"
  UPPER_BONUS_AT: 63,
  UPPER_BONUS: 35,

  // --- shop ---
  // price = usual price, weight = relative chance of appearing in the shop
  BRUSHES: {
    M: { name: 'Mult (red)',     price: 11, weight: 1 },
    A: { name: 'Add (blue)',     price: 8,  weight: 1 },
    G: { name: 'Gold',           price: 9,  weight: 1 },
    E: { name: 'Echo (purple)',  price: 8,  weight: 1 },
    L: { name: 'Lucky (colourful)', price: 7, weight: 1 },
  },
  PRICE_VARIATION: 1,           // each brush is usual price -1, +0 or +1 with equal chance
  // Paint buckets: one for every brush kind above, same effect but on ALL six sides of a die (a lucky bucket picks a
  // random effect for every side). Same price variation as brushes.
  BUCKET_PRICE_FACTOR: 4,       // usual price = this x the usual price of the brush of the same kind
  BUCKET_WEIGHT_FACTOR: 0.25,   // chance of appearing = this x the weight of the brush of the same kind
  BUCKET_SPRITES: { M: 'bucket_m', A: 'bucket_a', G: 'bucket_g', E: 'bucket_e', L: 'bucket_l' },
  BUCKET_ART_DY: 22,            // buckets are taller than brushes: their art (and hit box) sits this much higher than the item's resting spot...
  BUCKET_PRICE_TEXT: { dx: -65, dy: -140 },   // ...which leaves room for the price tag below it (PRICE_TEXT is for brushes)
  BURST_BUCKET: 44,             // chalk bits when a bucket paints a die (a brush: BURST_EFFECT)
  LUCKY_TYPES: ['A', 'M', 'G', 'E'],   // what a lucky brush can turn a face into (never plain)
  PRICE_TEXT: { dx: -65, dy: -112, size: 285.6 },   // price tag position relative to the brush's resting spot, % text size
  // An extra die as a shop item (never more than one per shop, never once the hand holds CFG.HAND_SLOTS dice). Its icon is
  // the standard die showing `face`, drawn `scale` x as big as a die in the hand. Dropping it on `drop` buys it and the real
  // die takes over from the icon at the same spot and size. Price = firstPrice for the first extra die, +priceStep for every
  // following one (no random variation). weight is relative to a brush's weight of 1 (so 1/8 as likely as a brush).
  DIE_ITEM: {
    firstPrice: 40, priceStep: 10, weight: 1 / 8, scale: 1.3, face: 5,
    priceText: { dx: 0, dy: -122 },                    // price tag relative to the item's resting spot (PRICE_TEXT is for brushes)
    drop: { x: 300, y: -170, hw: 420, hh: 175 },       // buy hit box (centre + half size) around the dice area on the right
  },
  REROLL_PRICE: 5,              // re-roll the brushes
  SHOP_ITEMS: [{ x: -700, y: 240 }, { x: -340, y: 240 }, { x: -700, y: -240 }, { x: -340, y: -240 }],
  REROLL_POS: { x: -480, y: 0 },
  DICE_REROLL_PRICE: 5,         // re-roll the dice faces
  // bottom row of the shop: dice Re-Roll on the left, Next Round on the right. The button art is 415 px wide but only
  // 388 px of it is visible, so the visible gap between the two is (490.7 - 388) = 102.7 px (this was 158 px before, now 35% less)
  DICE_REROLL_POS: { x: 54.65, y: -420 },
  NEXT_ROUND_POS: { x: 545.35, y: -420 },
  // dice in the shop: up to 5 in one row, more are split into two rows (top row gets the extra die). The rows are 158 px apart.
  // The visible gap between the bottom row of dice (outline) and the buttons is 40.5 px (was 27 px, now 50% more).
  // zoneH: drop-zone hit height, must stay below the distance between the rows
  SHOP_DICE: { centerX: 300, topY: -90.5, bottomY: -248.5, zoneH: 150 },

  // --- dice / slots ---
  SLOT_COUNT: 14,               // 0-8 = hand row (bottom), 9-13 = scoring row (top)
  HAND_SLOTS: 9,
  SLOT_SPACING: 150,
  HAND_Y: -262,                 // hand row (bottom)
  SCORE_Y: -71,                 // scoring row (top)
  LINE_SHIFT_Y: -36,            // the dashed divider between the rows, moved relative to where its image has it
  ZONE_HIT: { w: 135, h: 190 }, // drop-zone hit area; must be shorter than the distance between the two rows
  DIE_SIZE: 80,                 // % scale
  DIE_HOVER_SIZE: 95,
  DIE_SLOT_LERP: 0.0867,        // fraction of the remaining distance covered per frame when snapping to a slot (original 1/15, now 30% faster)
  DIE_HALF_EXTENT: 82,          // half-width of the die art at 100% scale (stage px)
  DRAG_PRIME_DISTANCE: 70,      // a die counts as "dragged" once it is this far from home
  DRAGGED_DIE_ON_TOP: true,     // original drew dice in index order even while dragging

  // --- timing ---
  EVAL_SPEED: 1.3,              // scoring sequence speed (1 = original)
  EVAL_STEP_SECONDS: 0.6,       // delay between scoring steps
  SCORE_DONE_SECONDS: 1,        // pause after a move is scored
  FINAL_COUNT_DELAY: 1,         // pause before the grand total starts counting down
  COUNT_MAX_SECONDS: 8,         // counting speeds up past 1 point/frame so it never exceeds this

  // --- scoring juice ---
  POPUP_LIFE: 0.75,             // seconds a +N / xN popup lives
  POPUP_RISE: 210,              // px it climbs out of the die
  POPUP_RISE_TIME: 0.38,        // seconds to reach the top (ease-out: fast start, soft landing)
  POPUP_FADE_TIME: 0.22,        // fade-out at the end of its life
  DIE_PULSE_TIME: 0.32,         // shake + squash when a die is counted
  DIE_PULSE_DIP: 0.76,          // scale it is pushed "into the distance" to
  DIE_PULSE_SHAKE: 9,           // px of shake at the start

  // --- misc feel ---
  CLICK_MAX_MOVE: 14,           // px: a press that moves less than this is a click (quick-move), not a drag
  FAIL_TEXT_TIME: 1.0,          // seconds the "Not a Full House!" text stays up
  FAIL_TEXT_POS: { x: 300, y: 109 },       // just above the scoring row
  FAIL_SOUND_VOLUME: 0.6,
  FAIL_SOUND_PITCH: -150,       // Scratch pitch units (120 = one octave down at -120)
  FAIL_SOUND_MAX_SECONDS: 1.4,  // a pitched-down sound gets long, so it's faded out after this long
  BURST_NUMBER: 14,             // chalk bits when a die's number is counted
  BURST_EFFECT: 26,             // ...and when its A/G/M effect fires
  BURST_BEHIND_SHARE: 0.4,      // share of those that spawn behind the die instead of in front

  // --- echo faces: regular snap, then the "mult" sound pitched down 3x getting quieter, then the snap again ---
  ECHO_PITCH: -50,              // Scratch pitch units
  ECHO_VOLUMES: [1, 0.62, 0.38],
  ECHO_SPACING: 0.12,           // seconds between the three echo hits

  // --- scorecard gray-out (rows the played dice can't fill) ---
  GRAYOUT_ALPHA: 0.72,          // how much of its opacity a grayed-out row name loses
  GRAYOUT_FADE: 0.22,           // fade speed per frame (0-1)

  // --- scorecard text (stage px / % text size; the card texture itself is text-free) ---
  CARD_TEXT: {
    nameX: -842, descX: -704.5,           // column centres
    nameMaxW: 100, descMaxW: 126,         // text shrinks to fit these widths
    nameSingle: 116, nameMulti: 92, desc: 95,   // sizes: one-line names, multi-line names, descriptions
    scale: 0.945,                         // overall size of all score card text (names, descriptions, numbers), applied after shrink-to-fit
    smallScale: 0.62,                     // <s>..</s> text, relative to its line
    lineHeight: 1.12,
    rowOffset: 0.7,                       // text sits this far above the row centre
    totalY: 90.5, bonusY: 30.8, grandY: -449,
  },

  // --- debug ---
  DEBUG: true,                  // Ctrl+Ä: the next scored move ends the round (turn off before publishing)

  // --- UI positions ---
  ROLL_BUTTON: { x: 300, y: -420 },
  SCORE_BUTTON: { x: 300, y: 76 },
  BUTTON_HALF: { w: 194, h: 70 },
  BUTTON_TEXT: {
    size: 230, maxWidth: 336, dy: -1,       // label size (% text size), max width before it shrinks to fit
    shortScale: 1.05, longScale: 0.9,       // on top of that, applied after the fit: short labels (Roll, Score, Cancel) / long ones (Next Round, Re-Roll - $5)
    longFrom: 8,                            // labels with at least this many characters count as long
  },
  ROLL_PIPS: { dy: 4 },                                    // the dashes under "Roll" = rolls left (roll_pips_N.png); dy: how far "Roll" itself is raised to make room
  SCORE_TEXT: { x: 300, y: 300 },
  GRAND_TOTAL_TEXT: { x: 300, y: 260 },
  COUNTDOWN_TEXT: { x: 300, y: 460 },
  ROUND_TEXT: { x: 0, y: 380 },
  GOLD_TEXT: { x: 500, y: 380 },
  SHOP_SIGN: { x: 300, y: 165 },
  CARD_VALUE_X: -530,
  CARD_VALUE_DY: 7,             // numbers on the card are raised this many stage px so they sit in the middle of their row
  SELECT_BAR_X: -523,

  // --- text ---
  FONT_BASE_PX: 24,             // px at 100% text-sprite size
  COLORS: { ink: '#42261f', outline: '#42261f', card: '#522f26', gold: '#925222', button: '#5d2d21', cardText: '#85482b', cardAccent: '#a32e30' },

  // --- audio ---
  THEME_VOLUME: 0.5,
  SHOP_THEME_VOLUME: 0.36,
};
