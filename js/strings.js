'use strict';

/** All player-facing text that isn't baked into an image. Moving text out of the textures one piece at a
 *  time: for now the button labels live here; add further languages as extra tables and switch `Text.lang`.
 *  {name} placeholders are filled in by Text.t(key, { name: value }). */
const Text = (() => {
  const TABLES = {
    en: {
      roll: 'Roll',
      score: 'Score',
      cancel: 'Cancel',
      nextRound: 'Next Round',
      reroll: 'Re-Roll - {price}',

      // --- scorecard ---  (\n = line break, <r>..</r> = red, <s>..</s> = small)
      cat1: 'Aces', cat2: 'Twos', cat3: 'Threes', cat4: 'Fours', cat5: 'Fives', cat6: 'Sixes',
      cat7: '3 of a\nkind', cat8: '4 of a\nkind', cat9: 'Full\nHouse', cat10: 'Small\nStraight',
      cat11: 'Large\nStraight', cat12: 'Knoedel\n<s>(5 of a kind)</s>', cat13: 'Chance',
      descUpper: 'Count All <r>{n}</r>s',
      descAll: 'Score All\nDice',
      descAllBonus: 'Score All\nDice +{bonus}',
      cardTotal: 'Total',        cardTotalDesc: 'Sum of All\nFields Above',
      cardBonus: 'Bonus',        cardBonusDesc: '+{bonus} if Total is\n{at} or Above',
      cardGrand: 'Grand\nTotal', cardGrandDesc: 'Sum of All\nFields Above',
    },
  };
  let lang = 'en';

  function t(key, vars = {}) {
    const str = (TABLES[lang] && TABLES[lang][key]) ?? TABLES.en[key] ?? key;
    return str.replace(/\{(\w+)\}/g, (_, name) => (name in vars ? vars[name] : `{${name}}`));
  }

  return { t, setLang(l) { if (TABLES[l]) lang = l; }, TABLES };
})();
