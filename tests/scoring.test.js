const S=require('../js/scoring.js');
const eq=(a,b,m)=>{ if(a!==b) {console.log('FAIL',m,a,b); process.exitCode=1;} else console.log('ok',m)};
eq(S.plan(['S3','S3','S1','S3','S2'],3).value,9,'threes = 9');
eq(S.plan(['S3','S3','S3','S1','S2'],7).value,12,'3oak sum');
eq(S.plan(['S3','S3','S1','S1','S2'],7).value,0,'3oak invalid');
eq(S.plan(['S3','S3','S3','S1','S1'],9).value,14,'full house 11 x1.2 = 13.2 -> 14 (rounded up)');
eq(S.plan(['S1','S2','S3','S4','S6'],10).value,23,'small straight 16 x1.4 = 22.4 -> 23');
eq(S.plan(['S1','S2','S3','S4','S5'],11).value,24,'large 15 x1.6 = 24 exactly');
eq(S.plan(['S4','S4','S4','S4','S4'],12).value,40,'knoedel 20 x2 = 40 exactly (no needless round-up)');
eq(S.plan(['M3','S3','S3','S1','S1'],9).value,15,'full house with a mult die: exact 11.9 x1.2 = 14.28 -> 15 (rounded once, at the end)');
eq(S.plan(['S5','S5','S5','S2','S2'],9).value,23,'full house 19 x1.2 = 22.8 -> 23');
eq(S.plan(['G4','S2',null,null,null],2).steps.length,1,'upper skips non-matching');
const p=S.plan(['M2','S3','A1','G5',null],13); // 2*1.2=2.4 +3=5.4 +1+5=11.4 +5 (+gold 5)
eq(p.score,11.4+5,'chance mixed'); eq(p.steps.reduce((a,s)=>a+s.gold,0),5,'gold');
eq(S.plan(['M4','S6',null,null,null],13).steps.length,3,'steps');
const c=Array(17).fill(null); [20,20,20,0,0,3].forEach((v,i)=>c[i+1]=v); S.updateTotals(c,{UPPER_BONUS_AT:63,UPPER_BONUS:35});
eq(c[14],63,'upper total'); eq(c[15],35,'bonus'); eq(c[16],98,'grand');

const g=S.plan(['G2',null,null,null,null],13); eq(g.steps[1].gold,5,'any gold face pays 5'); eq(g.steps[1].popup,'G5','gold popup sprite is G5');
eq(S.plan(['G6','G1',null,null,null],13).steps.reduce((a,x)=>a+x.gold,0),10,'two gold faces = 10');

const bad=S.plan(['S3','S3','S1','S1','S2'],9);
eq(bad.valid,false,'invalid combo flagged'); eq(bad.steps.length,0,'invalid combo counts no dice'); eq(bad.failText,'Not a Full House!','fail text'); eq(bad.value,0,'invalid = 0');
eq(S.plan(['M2','S3','G5','S1','S6'],7).failText,'Not Three of a Kind!','3oak fail text (no steps for M/G dice)');
eq(S.plan([null,null,null,null,null],4).valid,true,'upper rows never "invalid"');

eq(S.fits(['S3','S3','S3','S1','S2'],7),true,'fits 3oak'); eq(S.fits(['S3','S3','S1','S1','S2'],7),false,'does not fit 3oak');
eq(S.fits(['S1',null,null,null,null],13),true,'chance always fits'); eq(S.fits(['S1','S2','S3','S4','S5'],11),true,'fits large straight');

const e=S.plan(['E3',null,null,null,null],13);
eq(e.steps.length,3,'echo = 3 steps'); eq(e.steps.map(x=>x.popup).join(),'S3,Again,S3','echo popups');
eq(e.steps.map(x=>x.score).join(),'3,3,6','echo scores: points on 1st and 3rd only'); eq(e.value,6,'echo counted twice');
eq(S.plan(['E2','S5',null,null,null],13).value,9,'echo + normal'); eq(S.plan(['E3','S1',null,null,null],3).value,6,'upper row: echo twice, others skipped');
eq(S.plan(['E3','S3','S1','S2','S4'],7).valid,false,'echo is one die for combos');
const em=S.plan(['E2','M3',null,null,null],13); eq(Math.round(em.score*100)/100,(2+2+3)*1.3,'echo then multiplier');

// --- jokers (J + remembered number; scored as the best number for the category) ---
const jk=(row,cat)=>S.plan(row,cat);
eq(jk(['S2','S2','J3','S5','S5'],9).jokers[0].to,5,'full house 2 2 J 5 5: the joker becomes the highest fitting number, 5');
eq(jk(['S2','S2','J3','S5','S5'],9).value,Math.ceil((2+2+5+5+5)*1.2-1e-9),'... and scores as a 5');
eq(jk(['S5','S5','S5','S1','J1'],7).jokers[0].to,6,'3 of a kind already there: the joker is a 6');
eq(jk(['S5','S5','J1','S1','S2'],7).jokers[0].to,5,'3 of a kind needs a 5');
eq(jk(['S1','S2','S3','S4','J2'],11).jokers[0].to,5,'large straight 1 2 3 4 J: only 5 works');
eq(jk(['S2','S3','S4','S5','J1'],11).jokers[0].to,6,'large straight 2 3 4 5 J: 1 or 6 -> highest, 6');
eq(jk(['S2','S3','S4','J1','S6'],10).jokers[0].to,5,'small straight 2 3 4 6 J: J=1 or 5 works -> highest, 5');
eq(jk(['J1',null,null,null,null],13).jokers[0].to,6,'chance: joker is a 6'); eq(jk(['J1',null,null,null,null],13).value,6,'chance: joker scores 6');
eq(jk(['J6','S3','S4',null,null],1).value,1,'upper: a joker counts as the row number (Aces)'); eq(jk(['J6','S3','S4',null,null],3).value,6,'threes: joker + the 3');
eq(jk(['J1','J2','S4','S4','S4'],12).jokers.map(j=>j.to).join(),'4,4','knoedel with two jokers = 4s'); eq(jk(['J1','J2','S4','S4','S4'],12).value,40,'... 20 x2');
eq(jk(['J1','J2','S3','S4','S5'],7).jokers.map(j=>j.to).join(),'5,5','3 of a kind with two jokers: highest total 5 5');
eq(jk(['J1','J2','S2','S3','S4'],11).jokers.map(j=>j.to).join(),'6,5','large straight with 2 jokers: 5 and 6');
eq(jk(['J1','S5','S3','S4','S2'],9).valid,false,'no full house possible even with a joker'); eq(jk(['J1','S5','S3','S4','S2'],9).jokers.length,0,'invalid: nothing converted');
eq(S.fits(['J1','S5','S5','S1','S2'],7),true,'fits 3oak with a joker'); eq(S.fits(['J1','S6','S3','S1','S2'],7),false,'3oak not fillable');
eq(jk(['J4','S1',null,null,null],13).steps[0].popup,'S6','joker popup is the number it became');
eq(S.plan(['J4','S2',null,null,null],2).value,2+2,'twos with a joker');
