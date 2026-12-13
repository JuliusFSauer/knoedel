'use strict';

/** Pure scoring rules (no DOM) so they can be unit-tested in Node.
 *
 *  A die face is a 2-char code: type + number, e.g. "S3".
 *    S = standard      -> adds its number
 *    A = add           -> adds its number, then +5
 *    G = gold          -> adds its number, then earns $5
 *    M = multiplier    -> adds its number, then multiplies the running score by 1 + 0.1 * number
 *    E = echo          -> adds its number, says "Again" (no points), then adds its number a second time
 *    J = joker         -> its number is only remembered (for when it is painted over); when scored it counts as the number that suits the category best, see resolve()
 */
const Scoring = (() => {
  const CATEGORIES = [
    null, // 1-based to match the scorecard
    { id: 1, name: 'Aces' }, { id: 2, name: 'Twos' }, { id: 3, name: 'Threes' },
    { id: 4, name: 'Fours' }, { id: 5, name: 'Fives' }, { id: 6, name: 'Sixes' },
    { id: 7, fail: 'Not Three of a Kind!', name: '3 of a kind', valid: c => c.some(n => n > 2) },
    { id: 8, fail: 'Not Four of a Kind!', name: '4 of a kind', valid: c => c.some(n => n > 3) },
    { id: 9, fail: 'Not a Full House!', name: 'Full House', mult: 1.2, valid: hasFullHouse },
    { id: 10, fail: 'Not a Small Straight!', name: 'Small Straight', mult: 1.4, valid: c => c[3] > 0 && c[4] > 0 &&
        ((c[1] > 0 && c[2] > 0) || (c[2] > 0 && c[5] > 0) || (c[5] > 0 && c[6] > 0)) },
    { id: 11, fail: 'Not a Large Straight!', name: 'Large Straight', mult: 1.6, valid: c => [2, 3, 4, 5].every(n => c[n] > 0) && (c[1] > 0 || c[6] > 0) },
    { id: 12, fail: 'Not a Knoedel!', name: 'Knoedel (5 of a kind)', mult: 2, valid: c => c.some(n => n > 4) },
    { id: 13, name: 'Chance', valid: () => true },
  ];
  const UPPER = 6;
  const ECHO_COUNTS_FOR_COMBOS = false;          // an echo die scores its points twice, but is still ONE die for 3-of-a-kind etc.
  const GOLD_PAYOUT = 5;                         // every gold face pays this, whatever its number

  // c is a 1-indexed count array (c[0] unused).
  function hasFullHouse(c) {
    let seen = 0;                                 // 0 = nothing, 3 = triple seen, 2 = pair seen
    for (let n = 1; n <= 6; n++) {
      if (c[n] > 2)      { if (seen === 2) return true; seen = 3; }
      else if (c[n] > 1) { if (seen === 3) return true; seen = 2; }
    }
    return false;
  }

  /** Jokers: every joker in `row` becomes a number that suits `category`. If several numbers (or combinations of numbers) work, the highest is taken (the highest total for several jokers);
   *  where nothing is required (Chance, a combo the other dice already fill) that is a 6; in the upper section a joker is the number of the row.
   *  Returns { ok, row, jokers } where row has every joker's number replaced (the type stays 'J') and jokers = [{ slot, to }]; ok is false if the dice can't fill the category. */
  function resolve(row, category) {
    const slots = [];
    row.forEach((code, slot) => { if (code && code[0] === 'J') slots.push(slot); });
    const counts = [0, 0, 0, 0, 0, 0, 0];
    row.forEach(code => { if (code && code[0] !== 'J') counts[Number(code[1])] += code[0] === 'E' && ECHO_COUNTS_FOR_COMBOS ? 2 : 1; });
    const done = pick => {
      const out = row.slice();
      slots.forEach((slot, i) => { out[slot] = 'J' + pick[i]; });
      return { ok: true, row: out, jokers: slots.map((slot, i) => ({ slot, to: pick[i] })) };
    };
    if (category <= UPPER) return done(slots.map(() => category));
    const valid = CATEGORIES[category].valid;
    if (!slots.length) return { ok: valid(counts), row, jokers: [] };
    let best = null, bestSum = -1;
    const pick = [];
    (function fill(i, max) {                                    // numbers in falling order (equal totals: the first one found = the highest numbers first)
      if (i === slots.length) {
        if (valid(counts) && pick.reduce((a, b) => a + b, 0) > bestSum) { best = pick.slice(); bestSum = best.reduce((a, b) => a + b, 0); }
        return;
      }
      for (let n = max; n >= 1; n--) { pick[i] = n; counts[n]++; fill(i + 1, n); counts[n]--; }
    })(0, 6);
    return best ? done(best) : { ok: false, row, jokers: [] };
  }

  /** Do the dice in `row` satisfy the combo of `category`? (Upper rows and Chance always do; jokers take the numbers that fit.) */
  function fits(row, category) {
    return resolve(row, category).ok;
  }

  /** Works out everything that happens when `category` is scored with the dice in the
   *  scoring row. `row` is an array of 5 face codes (or null for an empty slot).
   *  Returns the animated steps plus the final result. */
  function plan(row, category) {
    const cat = CATEGORIES[category];

    // Combo rows are judged on all dice first. If the dice don't qualify, nothing is counted at all.
    const res = resolve(row, category);
    if (!res.ok) return { steps: [], valid: false, failText: cat.fail, score: 0, value: 0, jokers: [] };
    row = res.row;                                       // from here on the jokers are the numbers they turned into

    const steps = [];
    let score = 0;
    row.forEach((code, slot) => {
      if (!code) return;
      const type = code[0], n = Number(code[1]);
      if (category <= UPPER && n !== category) return;   // upper section only counts matching numbers

      score += n;
      steps.push({ slot, popup: 'S' + n, sound: 'snap', score, gold: 0 });

      if (type === 'A') {
        score += 5;
        steps.push({ slot, popup: 'Add', sound: 'add', score, gold: 0 });
      } else if (type === 'G') {
        steps.push({ slot, popup: 'G' + GOLD_PAYOUT, sound: 'cash', score, gold: GOLD_PAYOUT });
      } else if (type === 'M') {
        score = score * (1 + n * 0.1);
        steps.push({ slot, popup: 'M' + n, sound: 'add', score, gold: 0 });
      } else if (type === 'E') {                         // number, "Again" (no points), number once more
        steps.push({ slot, popup: 'Again', sound: 'echo', score, gold: 0 });
        score += n;
        steps.push({ slot, popup: 'S' + n, sound: 'snap', score, gold: 0 });
      }
    });

    // the combo's multiplier works on the exact running score (nothing is rounded along the way); only the final result is rounded UP
    score *= cat.mult || 1;
    // tiny epsilon so float noise (13.000000000000002) doesn't ceil up a point
    return { steps, valid: true, score, value: Math.ceil(score - 1e-9), jokers: res.jokers };
  }

  /** Fills in the derived scorecard rows (14 = upper total, 15 = bonus, 16 = grand total). */
  function updateTotals(card, cfg) {
    let upper = 0;
    for (let i = 1; i <= UPPER; i++) upper += card[i] || 0;
    card[14] = upper;
    if (card.slice(1, UPPER + 1).every(v => v !== null)) card[15] = upper >= cfg.UPPER_BONUS_AT ? cfg.UPPER_BONUS : 0;
    let total = 0;
    for (let i = 1; i <= 15; i++) if (i !== 14) total += card[i] || 0;
    card[16] = total;
  }

  const api = { CATEGORIES, UPPER, GOLD_PAYOUT, fits, resolve, plan, updateTotals };
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})();
