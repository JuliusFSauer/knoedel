'use strict';

/** All tunable numbers live here. Coordinates use Scratch conventions: origin in the
 *  stage centre, +y is up, stage is 1920x1080. */
const CFG = {
  STAGE_W: 1920,
  STAGE_H: 1080,
  STEP: 1 / 120,                // fixed logic step: 120 updates per second at 100% speed (50% = 60/s, 250% = 300/s). The original ran at 60 fps; the per-frame easing constants below are still given per 1/60 s and converted in game.js (perStep)

  // --- run rules ---
  MOVES_PER_ROUND: 13,          // one per scorecard row
  ROLLS_PER_MOVE: 3,
  START_GOLD: 20,
  GOLD_PER_SHOP: 5,             // paid every time a shop opens (halfway and end of round)
  // Extra money at the end-of-round shop for the highest line reached (one entry per line, 0 = none). They do NOT add up:
  // only the highest reached line pays, so the end-of-round shop pays 5 (just the first line / heart), 10 (second line) or 15 (third line) in total.
  LINE_BONUSES: [0, 5, 10],
  MID_SHOP_AFTER_MOVES: 6,      // a first shop opens after this many moves of a round (the second one comes when the round is complete)
  DICE_COUNT: 5,
  // The three white lines on the score bar (score values, left to right; ROUND_LINES sets them per round). The first one is the
  // target: a round's Grand Total must reach it by the end of the round, otherwise the heart takes damage (a second miss ends the run).
  LINE_VALUES: [180, 270, 360],   // fallback; the real values come from ROUND_LINES
  // Score lines per round: [target (heart), +$5, +$10]. From the round after the last row on, every value doubles each round.
  ROUND_LINES: [
    [180, 220, 260],      // round 1
    [195, 240, 285],
    [220, 275, 330],
    [260, 330, 400],
    [320, 410, 500],
    [410, 530, 650],
    [540, 710, 880],
    [725, 1000, 1275],
    [980, 1400, 1820],
    [1400, 2000, 2600],
    [2000, 3000, 4000],   // round 11
  ],

  BAR_OVERSHOOT: 1.1,           // the bar always ends at this x the value of the last line (360 -> 396)
  UPPER_BONUS_AT: 63,           // the upper section's bonus in round 1: +UPPER_BONUS for a total of at least UPPER_BONUS_AT. Later rounds scale both with the round's first line (rounded as usual), see Game.bonusRules
  UPPER_BONUS: 35,

  // --- shop ---
  // price = usual price, weight = relative chance of appearing in the shop
  BRUSHES: {
    M: { name: 'Mult (red)',     price: 11, weight: 1 },
    A: { name: 'Add (blue)',     price: 7,  weight: 1 },
    G: { name: 'Gold',           price: 9,  weight: 1 },
    E: { name: 'Echo (purple)',  price: 8,  weight: 1 },
    J: { name: 'Joker (striped)', price: 10, weight: 1 },
    L: { name: 'Lucky (colourful)', price: 7, weight: 1 },
  },
  PRICE_VARIATION: 1,           // each brush is usual price -1, +0 or +1 with equal chance
  // Paint buckets: one for every brush kind above, same effect but on ALL six sides of a die (a lucky bucket picks a
  // random effect for every side). Same price variation as brushes.
  BUCKET_PRICE_FACTOR: 4.5,     // usual price = this x the usual price of the brush of the same kind (rounded to whole dollars, .5 up)
  BUCKET_WEIGHT_FACTOR: 0.25,   // chance of appearing = this x the weight of the brush of the same kind
  BUCKET_SPRITES: { M: 'bucket_m', A: 'bucket_a', G: 'bucket_g', E: 'bucket_e', J: 'bucket_j', L: 'bucket_l' },
  BUCKET_ART_DY: 22,            // buckets are taller than brushes: their art (and hit box) sits this much higher than the item's resting spot...
  BUCKET_PRICE_TEXT: { dx: -65, dy: -140 },   // ...which leaves room for the price tag below it (PRICE_TEXT is for brushes)
  BURST_BUCKET: 44,             // chalk bits when a bucket paints a die (a brush: BURST_EFFECT)
  LUCKY_TYPES: ['A', 'M', 'G', 'E', 'J'],   // what a lucky brush can turn a face into (never plain)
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
  // The potion: dropped on a broken heart it heals it (the price is paid then); on a full heart it does nothing. Never offered again in a run once it has been used.
  // Same art size / price tag spot as the buckets (BUCKET_ART_DY, BUCKET_PRICE_TEXT). Price = `price` +/- PRICE_VARIATION. weight is relative to a brush's weight of 1; at most one per shop.
  POTION: { price: 40, weight: 1.5 / 8 },   // 1.5 x the extra die's weight (1/8)
  TILT_MAX: 30,                 // dice, heart and shop items tilt with their horizontal speed, never more than this many degrees either way
  // The ladybug sticker: dropped on a die it adds 1 pip to the showing side (6 becomes 1). Price = `price` +/- PRICE_VARIATION; weight like a brush's (one kind of paint = 1).
  STICKER: { price: 7, weight: 1 },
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
  // Hover info box (two same-size 1x layers: 'hover_info' panel + 'hover_info_bar' coloured bar), fixed to what is hovered:
  //  - a die: centred on it, above it (hand row) or below it (scoring row), `gap` stage px away from the die's current edge (was 21, now 40% less)
  //  - the heart: its top right corner sits at `heart` (the top right of the Balance field, nudged a little further out so the box covers it)
  //  The box pops in and out by scaling from 0 to full size with the same easing as a die growing on hover (DIE_HOVER_SIZE, 0.2 per 1/60 s),
  //  growing from the heart's top right corner / a hand-row die's bottom centre / a scoring-row die's top centre. Nothing shows for a moving die until it is within `nearHome` px of its slot. Hiding is twice as fast as showing (`hideLerp` 0.36 = two 0.2 steps per step).
  //  The growth origin sits `dieInset` px inside the die (past the box's edge) so the box seems to come out of it; for the heart it is the heart's
  //  pointed tip (`heartTip`, offset from the heart's centre at 100%). The box fades with its size: fully transparent at 15% size or less, fully opaque from 48% size, linear in between.
  //  Score card rows (hover anywhere on a row of the card): rows from Aces to Bonus open downwards, all rows below Bonus upwards, right under / over the row's name (see `card`). It grows out of the name.
  //  Upper rows, Total, Bonus and Grand Total show their description as body text, Chance a short text, the combos a pattern of five dice:
  //  `pattern.span` = share of the box width from the first die's left edge to the last die's right edge, `y` = middle of the area under the tag (sprite px), `faceCentre` = middle of a
  //  face sprite's picture in its own px, dice outside the pattern are `idleGhost` % transparent.
  HOVER_INFO: { delay: 0.2,
    // score card rows: `left`/`right` = where the pointer counts as on the card, `halfRow` = half the height of a row's hit area. The box opens right under (rows down to Bonus) or right over (the rows below)
    // the row's name: its edge just covers (`cover` px) the ink of the neighbouring row's name; its left edge sits half the distance (Aces' name ink to the box's top) inside the card's outline (`edge`, stage x).
    // `ink` = the panel's outline in sprite px (left, top, bottom).
    card: { left: -910, right: -630, halfRow: 30, edge: -912, cover: 2, ink: { left: 3, top: 2, bottom: 208 } },
    pattern: { span: 0.6, y: 153, centreX: 208.5, faceCentre: { x: 331, y: 171 }, idleGhost: 60 }, gap: 12.6, nearHome: 15, hideLerp: 0.36, dieInset: 40, heartTip: { dx: -0.5, dy: -50.5 }, heart: { x: 955, y: 393 },
    // colour of the red tag per tag text (key = the Text key of the tag); a missing entry keeps the sprite's own red
    // colour of the <c>..</c> parts of the body text per face type (the tag's colour; Mult's red is the sprite's own)
    accentColors: { A: '#7070a3', M: '#c0483e', G: '#d58d27', E: '#743583', J: '#cb6556', P: '#c0483e' },   // P: the potion's "heart" (the red of the tag sprite)
    // two-segment panel ('hover_info_tall_buy', shop paint): the second line is this many sprite px below the first (149 = 204 - 55, measured), with its tag and text arranged the same way under it
    segment2: 149,
    // the last segment of a shop item's box ('hover_info_buy' / 'hover_info_tall_buy'): no tag, just the buying instructions, centred between the last line and the panel's inside bottom edge.
    // Measured from the sprite's bottom edge in sprite px: the last line's middle is `line` up, the panel's inside edge `inside` up.
    buy: { line: 84, inside: 11.5, up: 2, lines: 2 },   // up: the text block sits this much higher than centred; lines: it is centred as if it had at least this many lines (so a one-line text starts where a two-line one does)
    luckySeconds: 8,            // the lucky tag's colours go once around the colour wheel in this many (real) seconds
    itemPad: 18,                // shop paint / potion: their pictures reach this much past the hit box, so the box keeps this much more distance
    tagColors: { tagS: '#7d4c32', tagA: '#7070a3', tagG: '#d58d27', tagE: '#743583', tagJ: '#cb6556' },
    // heading above the line: HUD caption font (Bevan) and colour. Measured on the 'hover_info' sprite in its own px (from its top left): the inside of the panel starts at `top`, the line's top edge is at `line`.
    // The text is scaled until the empty space between its ink and the panel's inside edge above equals `gap`, the empty space between its ink and the line below (≈ the 5 px gap of "Balance" over its brown field), and it is
    // centred between the two. Its left ink edge sits on `boxLeft`, the left ink edge of the red bar (x in 'hover_info_bar'). `scale` then shrinks that size (0.85 = 15% smaller; the text stays centred, so both gaps grow equally) and `dx` moves it right (stage px) from the red bar's edge. If it is wider than maxWidth it shrinks to fit (gaps then grow).
    // the red tag's text: HUD caption font and size, the cream of the "Highest Roll" value; centred on the tag by its ink (equal space above/below and left/right).
    // `tag` = the tag's ink box in the 'hover_info_bar' sprite's own px (left, right, top, bottom), `pad` = space kept free left and right when the text has to shrink.
    tag: { left: 24, right: 195, top: 66, bottom: 105, pad: 12, size: 104, color: '#efd2b5', dy: 0 },
    // the body text below the tag: tag font and size, the usual dark brown, left-aligned on the heading's left ink edge, at most `lines` lines (words that do not fit are cut off).
    // Measured in 'hover_info' px: `lineBottom` = bottom edge of the panel's line, `right` / `rightDie` = right limit of the text (heart panel / die panel: its line's right end) (as far inside the panel's right edge as the heading is from its left edge).
    // The first line's capitals start as far under the tag as the tag is under the line (`lineBottom` to the tag's top); `pitch` = line distance in cap heights.
    // the unfolded die: `w` x `h` = the size of one side's picture, `line` = its outline thickness (neighbours overlap by this much)
    // `top` = where the lowest side's picture starts in the sprite, `inTop` / `inBottom` = inside edges of the panel's outline: the whole picture is moved up until the space above it equals the space below it
    faces: { w: 47, h: 45, line: 5, top: 149, inTop: 11, inBottom: 201 },
    body: { lines: 3, size: 104, xScale: 0.82, color: '#5b2c20', lineBottom: 58, right: 389, rightDie: 252, pitch: 1.45 },   // xScale: letters squeezed to this share of their width (height unchanged), so more words fit
    title: { top: 11, line: 51.3, gap: 5, scale: 0.85, boxLeft: 24, dx: 3, color: '#5b2c20', maxWidth: 380 } },
  // Losing: the screen stays as it is, a dark overlay fades in and the music slows to `musicRate` (pitch drops with it), both over `seconds`;
  // a click after that starts a new run (music back to normal at once).
  GAME_OVER: { seconds: 0.6, musicRate: 0.65 },   // the texts are styled like the start screen's (see drawStartScreen)
  HEART_WIGGLE: { time: 0.4, swings: 2, angle: 12 },   // when the pointer arrives on the heart: it swings back and forth `swings` times over `time` real seconds, `angle` degrees at first, dying down
  HEART_HOVER_SIZE: 120,        // the HUD heart's size (%) while hovered / dragged
  DIE_SLOT_LERP: 0.0867,        // fraction of the remaining distance covered per 1/60 s when snapping to a slot (original 1/15, now 30% faster)
  DIE_HALF_EXTENT: 82,          // half-width of the die art at 100% scale (stage px)
  DRAG_PRIME_DISTANCE: 70,      // a die counts as "dragged" once it is this far from home
  DRAGGED_DIE_ON_TOP: true,     // original drew dice in index order even while dragging

  // --- timing ---
  // A joker die turning into the number it scores as (when scoring starts): its picture shrinks (ease-in) in `shrink` seconds, shows the number, and grows back (ease-out) in `grow` seconds. Game time.
  JOKER: { shrink: 0.18, grow: 0.27 },
  EVAL_SPEED: 1.3,              // scoring sequence speed (1 = original)
  EVAL_STEP_SECONDS: 0.6,       // delay between scoring steps
  SCORE_DONE_SECONDS: 1,        // pause after a move is scored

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
  FAIL_TEXT_POS: { x: 300, y: 76.7 },      // halfway between the top of the scoring-row dice (y -4.6) and the bottom of the big HUD field (y 158)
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
  GRAYOUT_FADE: 0.22,           // fade speed per 1/60 s (0-1)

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
  GAME_SPEEDS: [0.5, 1, 2.5],   // the three speed buttons at the bottom right (slow / regular / fast); Ctrl+Down / Ctrl+Up (debug) step through them too
  // dx / dy: the pictures are moved this far (stage px, y up) from where they sit in their full-screen images, the click boxes with them
  SPEED_BUTTONS: { dx: 4, dy: -4, fade: 0.4, idleAlpha: 0.5, pad: 12,   // seconds a button takes to fade to its new opacity (linear), opacity of the unselected ones, extra click room around a picture
    // the full-screen 1x sprites (they already sit in place): their visible boxes in image px (left, right, top, bottom), for clicking
    boxes: [[1619, 1696, 1023, 1063], [1706, 1780, 1014, 1064], [1786, 1902, 1015, 1066]] },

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
  // Top-right HUD, rebuilt from the layout sketch. All images are 1x; positions are image CENTRES on the stage (stage px, y up).
  // The bar and the panel are centred over the dice (x = 300); the two number columns sit symmetrically beside the panel,
  // left and right numbers share their rows, and the big heart is centred above the right number column.
  HUD: {
    bar:    { x: 300, y: 450 },           // 892x118 layers sharing one origin: brown back, blue fill, brown outline (+ markers)
    barSeconds: 1.8,                      // the blue bar eases out to a new score over this long
    fillEdges: { from: 9, to: 884 },      // where the blue bar starts/ends inside its image, in image px
    lineHeart: true,                      // the small red heart under the first line (the survival line, which has no bonus text)
    marker: { dx: 0, dy: 0 },             // white tick + small heart, relative to the bar's centre: exactly the middle = the target score
    panel:  { x: 299.5, y: 274 },         // the large empty field (897x236)
    numbers: { left: -256, right: 856, top: 332, bottom: 218 },   // the four small number fields (centres of the columns / rows)
    heart:  { x: 856, y: 458.5 },
    tickOpenOffset: { dx: -21, dy: -1 },   // 'hud_bar_tick_open' (a line not reached yet): its line is 21 px right and 1 px higher in its image than the white one's, this puts them on the same spot
  },
  // The target score above the white tick: its ink ends 7 px above the tick's top, the same gap as between the tick and the small heart
  TARGET_TEXT: { x: 300, y: 518, size: 114.4, color: '#fbf1e1',
    below: { y: 415.5, size: 154.44, color: '#5b2c20' } },   // the bonus under a line ("+$5"): mirrored below the line (digits sit as far under it as the numbers above sit over it), colour of the balance amount
  // Grand Total copy above the left number fields (same font as the buttons, always the scorecard's current Grand Total)
  TOTAL_TEXT: { x: -256, y: 473.5, size: 208, maxWidth: 240, color: '#fbf1e1' },   // x = centre of the two small fields below; y puts the digits' ink centre on the bar's visible centre (outline spans rows 3-74 of 118 = stage y 470.5; digits need +3 as the font's cap box sits low)
  // The four number fields hold a caption (in the beige strip) and a value (in the dark rectangle), both left-aligned.
  // Offsets are relative to the centre of the field (HUD.numbers). The value starts one "gap" (about 10 px, the same as above and below
  // the digits) inside the dark rectangle; the caption starts halfway between the rectangle's left edge and the value.
  HUD_FIELDS: {
    value:   { dx: -67,   dy: -10, size: 208, maxWidth: 134 },
    caption: { dx: -72.5, dy: 29,  size: 104, maxWidth: 140, color: '#5b2c20' },
    fields: [
      { at: ['right', 'top'],    label: 'hudBalance',     value: 'balance',  color: '#f5c188' },
      { at: ['right', 'bottom'], label: 'hudRound',       value: 'round',    color: '#7070a3' },
      { at: ['left',  'top'],    label: 'hudNextShop',    value: 'nextShop', color: '#cb6556' },
      { at: ['left',  'bottom'], label: 'hudHighestRoll', value: 'bestRoll', color: '#efd2b5' },
    ],
  },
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
