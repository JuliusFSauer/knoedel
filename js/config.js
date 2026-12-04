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
  LUCKY_TYPES: ['A', 'M', 'G', 'E'],   // what a lucky brush can turn a face into (never plain)
  PRICE_TEXT: { dx: -65, dy: -112, size: 238 },   // price tag position relative to the brush's resting spot, % text size
  REROLL_PRICE: 5,              // re-roll the brushes
  SHOP_ITEMS: [{ x: -700, y: 240 }, { x: -340, y: 240 }, { x: -700, y: -240 }, { x: -340, y: -240 }],
  REROLL_POS: { x: -480, y: 0 },
  DICE_REROLL_PRICE: 5,         // re-roll the dice faces
  DICE_REROLL_POS: { x: 300, y: -80 },

  // --- dice / slots ---
  SLOT_COUNT: 14,               // 0-8 = hand row (bottom), 9-13 = scoring row (top)
  HAND_SLOTS: 9,
  SLOT_SPACING: 150,
  HAND_Y: -250,
  SCORE_Y: -10,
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
  FAIL_TEXT_POS: { x: 300, y: 170 },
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
  GRAYOUT_ALPHA: 0.72,          // how strongly the lettering is washed out
  GRAYOUT_FADE: 0.22,           // fade speed per frame (0-1)
  CARD_WASH: { imgX: 34, imgW: 214, rowH: 120 },   // geometry of assets/img/card_wash.png (see tools/make_card_wash.py)

  // --- UI positions ---
  ROLL_BUTTON: { x: 300, y: -420 },
  SCORE_BUTTON: { x: 300, y: 150 },
  BUTTON_HALF: { w: 194, h: 67 },
  SCORE_TEXT: { x: 300, y: 300 },
  GRAND_TOTAL_TEXT: { x: 300, y: 260 },
  COUNTDOWN_TEXT: { x: 300, y: 460 },
  ROUND_TEXT: { x: 0, y: 380 },
  GOLD_TEXT: { x: 500, y: 380 },
  SHOP_SIGN: { x: 300, y: 165 },
  CARD_VALUE_X: -530,
  SELECT_BAR_X: -523,

  // --- text ---
  FONT: '"Permanent Marker", "Marker Felt", "Comic Sans MS", cursive',
  FONT_BASE_PX: 24,             // px at 100% text-sprite size
  COLORS: { ink: '#42261f', outline: '#42261f', card: '#522f26', gold: '#925222' },

  // --- audio ---
  THEME_VOLUME: 0.5,
  SHOP_THEME_VOLUME: 0.36,
};
