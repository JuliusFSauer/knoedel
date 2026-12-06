# Knoedel

Yahtzee x Balatro. Rebuilt from the TurboWarp project in plain JavaScript + Canvas.

**Run:** double-click `index.html` (no server or build step needed), then click once to start.
**Tests:** `node tests/scoring.test.js`

| File | What lives there |
|---|---|
| `js/config.js`  | Every tunable number (prices, timings, positions, round count, target score) |
| `js/scoring.js` | Pure scoring rules, no DOM. Add/alter categories and face types here |
| `js/strings.js` | Player-facing text that's no longer baked into textures (button labels and the scorecard so far), ready for translations |
| `js/fonts.js`   | Bundled fonts (one for the score card, one for everything else), loading, size normalisation |
| `js/assets.js`  | Image loading, Web Audio sound effects, music |
| `js/sfx-data.js` | Sound effects embedded as data URIs (generated; lets Web Audio work from `file://`) |
| `js/particles.js` | Generated chalk/pencil particle sprites + burst system |
| `js/gfx.js`     | Scratch-style sprite + text drawing |
| `js/game.js`    | State machine (roll > select > score > scoreDone > finalScore > shop), input, rendering |

Face codes are `type + number`: `S3` standard, `A3` add (+5), `G3` gold ($5), `M3` multiplier (x1.3), `E3` echo (scores its number, says "Again", scores it a second time). The shop's colourful *lucky* brush turns a face into a random A/M/G/E.

Brush prices (base, then -1/+0/+1 at random) and shop odds live in `CFG.BRUSHES`.
**Paint buckets** are the big version of every brush kind: the same effect, but on all six sides of the die (a lucky bucket picks a random effect for each side). They cost 4x the brush of the same kind (same -1/+0/+1 variation) and appear a quarter as often (`CFG.BUCKET_PRICE_FACTOR`, `CFG.BUCKET_WEIGHT_FACTOR`), so about one shop item in five is a bucket. Each kind has its own bucket texture (`CFG.BUCKET_SPRITES`, `assets/img/bucket_*.png`: red = multiplier, blue = add, purple = echo, gold = gold, rainbow = lucky). **Extra dice** can also show up in the shop (`CFG.DIE_ITEM`): a standard die showing a 5, drawn 1.3x as big as a die in the hand. Drop it on the dice area at the right to buy it; the real die takes over at the icon's exact position and size. $40 for the first extra die, +$10 for each following one. At most one per shop, never once you hold 9 dice, and 1/8 as likely as a brush.
The shop has two re-roll buttons: the left one re-rolls the brushes, the one next to *Next Round* re-rolls the dice faces ($5 each, `CFG.REROLL_PRICE` / `CFG.DICE_REROLL_PRICE`).

Music volume (main/shop crossfade) goes through Web Audio gain nodes when the game is served over http(s), because phone browsers ignore `HTMLAudioElement.volume`. Opened from `file://` it falls back to `element.volume` (browsers mute media elements routed into Web Audio there).

## Controls
Drag dice between rows, or just **click a die** to send it to the first free slot of the other row.

## Differences from the Scratch version
- Click-to-start screen (browsers need a click before audio can play) and click-to-restart after the end screen.
- Dragged die is drawn on top (`CFG.DRAGGED_DIE_ON_TOP`).
- "Score to Count Down" never displays below 0; the final count-up speeds up for very large totals (`CFG.COUNT_MAX_SECONDS`).
- Float-noise fix when rounding scores up (e.g. 13.000000000000002 no longer becomes 14).
- Scoring runs 30% faster (`CFG.EVAL_SPEED`); popups, die squash/shake and chalk bursts are new.
- A combo row (3/4 of a kind, Full House, straights, Knoedel) that the dice don't fulfil counts nothing and shows a shaking "Not a ...!" text instead of counting and zeroing.
- Gold faces always pay $5.
- While choosing a row, combo rows the scoring-row dice can't fill get a faded name (still clickable).
- Music re-encoded to MP3 (30 MB WAV each -> 2 MB).

## Debug
`CFG.DEBUG` enables two keys (set it to `false` before publishing):
- **Ctrl+Ä** (the key right of Ö): the next move you score is the last of the round, so you reach the shop fast.
- **Ctrl+Ö**: adds one die to the player, up to 9 (`CFG.HAND_SLOTS`). It lasts until the run is restarted. The scoring row still holds 5 dice.

## Fonts
Two fonts, both in `assets/fonts` (loaded before the first frame, so they look the same on every device): **Caveat Brush**
for everything printed on the score card and **Bevan** for everything else. Both are under the SIL Open Font License
(free to redistribute), licence texts in `assets/fonts/licenses`.
