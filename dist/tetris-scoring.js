(() => {
 const TETRIS_CREDIT_VERSION=2;
 function tetrisRating(lines,attack,version=TETRIS_CREDIT_VERSION){
  const activity=Math.max(0,Number(lines)+2*attack);
  if(!Number.isFinite(activity))return null;
  const score=version===2?125*(activity/(activity+60)):2*activity;
  return Math.min(100,Math.round(score));
 }
 globalThis.TetrisScoring={TETRIS_CREDIT_VERSION,tetrisRating};
})();
