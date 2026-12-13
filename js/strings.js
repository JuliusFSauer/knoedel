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
      hoverDie: 'Game Die', hoverHeart: 'Heart',            // headings of the hover info boxes
      bodyS: 'Scores its pips', bodyA: '<c>+5</c> points when scored', bodyM: '<c>×(1 + 0.1 per dot)</c> when scored',   // body text of a die's hover info, by face type (<c>..</c> = in the colour of the face type's tag)
      bodyG: 'Earns <c>$5</c> when scored', bodyE: 'Face scores twice',
      bodyJ: 'Scores as the highest suitable number',
      bodyFull: 'Survives one missed score target', bodyBroken: 'One more missed score target ends the run',   // the heart's, by state
      gameOver: 'Game Over!', clickRestart: 'Click to restart',   // temporary, until there is a proper game over pop-up
      tagFull: 'Full', tagBroken: 'Broken',                 // the red tag of the hover info: the heart's state ...
      tagS: 'Standard', tagA: 'Add', tagM: 'Mult', tagG: 'Gold', tagE: 'Echo', tagJ: 'Joker',   // ... or the type of the face a die shows (first letter of its face code)
      tagItem: 'Item',                                       // shop items: the tag, ...
      itemDie: 'Extra Game Die', bodyItemDie: 'Adds an extra game die to your dice',   // ... the extra die's heading and text ...
      itemPotion: 'Health Potion', bodyItemPotion: 'Restores a broken <c>heart</c>. Will not appear again upon usage',   // ... the potion's
      itemSticker: 'Ladybug Sticker', bodySticker: 'Adds 1 pip to the face a die shows. 6 becomes a 1',
      brushM: 'Red Brush', brushA: 'Blue Brush', brushG: 'Golden Brush', brushE: 'Purple Brush', brushJ: 'Striped Brush', brushL: 'Lucky Brush',   // brushes and buckets by kind of paint
      bucketM: 'Red Bucket', bucketA: 'Blue Bucket', bucketG: 'Golden Bucket', bucketE: 'Purple Bucket', bucketJ: 'Striped Bucket', bucketL: 'Lucky Bucket',
      bodyBrush: 'Turns the face a die shows into {a} <c>{face}</c> face',   // {a} = a / an
      bodyBucket: 'Turns all faces of a die into <c>{face}</c> faces',
      paintM: 'Mult', paintA: 'Add', paintG: 'Gold', paintE: 'Echo', paintJ: 'Joker', paintL: 'random enhanced',   // {face} in the two texts above
      buyPaint: 'Drag onto a game die to buy and use', buyPotion: 'Drag onto broken heart to buy and use', buyDie: 'Drag onto your dice to buy',   // the last segment of a shop item's box
      tagL: 'Lucky', bodyL: 'Random enhanced face',            // the lucky paint's second segment
      tagCategory: 'Category', bodyChance: 'Any roll counts',   // hover info of a score card row: its tag and the text of the Chance row
      hudBalance: 'Balance', hudRound: 'Round', hudNextShop: 'Next Shop', hudHighestRoll: 'Highest Roll',

      // --- scorecard ---  (\n = line break, <r>..</r> = red, <s>..</s> = small)
      cat1: 'Aces', cat2: 'Twos', cat3: 'Threes', cat4: 'Fours', cat5: 'Fives', cat6: 'Sixes',
      cat7: '3 of a\nkind', cat8: '4 of a\nkind', cat9: 'Full\nHouse', cat10: 'Small\nStraight',
      cat11: 'Large\nStraight', cat12: 'Knoedel\n<s>(5 of a kind)</s>', cat13: 'Chance',
      descUpper: 'Count All <r>{n}</r>s',
      descAll: 'Score All\nDice',
      descAllBonus: 'Score All\nDice ×{mult}',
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
