(function(){
 'use strict';
 // Stage-specific CSS can target data-rhythm-skin. Canvas colors must be
 // available even while the lobby is preloading the game in a hidden frame.
 const skins=[{
  id:'anniversary',label:'4주년',
  notes:['#8db1ff','#70eed3','#d6a0ff','#ff8eb3'],
  alt:'#e3cfff08',line:'#dbc5f33d',hit:'#fbd0fd',noteRadius:6
 }];
 function resolve(id){
  return skins.find(skin=>skin.id===id)??skins[0];
 }
 function fillSelector(select){
  select.replaceChildren(...skins.map(skin=>new Option(skin.label,skin.id)));
  select.parentElement.hidden=skins.length===1;
 }
 window.ArenaRhythmSkins={resolve,fillSelector};
})();
