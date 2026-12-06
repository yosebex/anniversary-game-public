const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');

function controls(){
 const tones=[];
 const parameter=()=>({setValueAtTime(){},exponentialRampToValueAtTime(){}});
 const context={
  currentTime:0,
  createGain:()=>({gain:parameter(),connect(){},disconnect(){}}),
  createOscillator:()=>({frequency:parameter(),connect(){},disconnect(){},start(){tones.push(this.type);},stop(){}})
 };
 const globals={window:{},BlockArena:{HEIGHT_DANGER:16},ArenaAudio:{effectsBus:()=>({context,output:{}})}};
 vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../dist/tetris-controls.js'),'utf8'),globals);
 return {control:globals.window.TetrisControls,tones,settings:globals.ArenaAudio};
}

test('board taps, cardinal swipes, slow drags and canceled touches stay distinct',()=>{
 const events={},moves=[];
 const canvas={style:{},addEventListener:(type,fn)=>events[type]=fn,setPointerCapture(){},getBoundingClientRect:()=>({width:200})};
 controls().control.bindBoard(canvas,m=>moves.push(m));
 let openedMenu=true;
 events.contextmenu({preventDefault(){openedMenu=false;}});
 assert.equal(openedMenu,false);
 function emit(type,x,y,ms){
  events[type]({pointerType:'touch',isPrimary:true,pointerId:1,clientX:x,clientY:y,timeStamp:ms});
 }
 function swipe(x,y,ms){
  emit('pointerdown',100,100,0);emit('pointermove',100+x,100+y,ms/2);emit('pointerup',100+x,100+y,ms);
  return moves.splice(0);
 }
 assert.deepEqual(swipe(1,2,120),['cw']);
 assert.deepEqual(swipe(62,1,300),['right','right','right']);
 assert.deepEqual(swipe(-44,3,320),['left','left']);
 assert.deepEqual(swipe(0,-40,200),['hold']);
 assert.deepEqual(swipe(1,48,320),['down','down']);
 assert.deepEqual(swipe(1,80,85),['drop']);
 emit('pointerdown',100,100,0);emit('pointercancel',100,100,10);emit('pointerup',100,100,20);
 assert.deepEqual(moves,[]);
});

test('combat feedback follows authoritative increments and danger crossings once',()=>{
 const {control,tones,settings}=controls();
 const observe=(sent,received,height,match='match')=>control.observeBoard(match,{sent,received},height,false);
 observe(2,3,8);assert.equal(tones.length,0);
 observe(4,3,10);assert.deepEqual(tones.splice(0),['triangle','triangle']);
 observe(4,4,16);assert.deepEqual(tones.splice(0),['sawtooth','sine','triangle','triangle']);
 observe(4,4,17);assert.deepEqual(tones.splice(0),[]);
 observe(4,4,13);observe(4,4,16);assert.deepEqual(tones.splice(0),['triangle','triangle']);
 observe(9,9,18,'other');assert.deepEqual(tones.splice(0),[]);
 control.play('drop');control.play('ccw');control.play('hold');
 assert.deepEqual(tones.splice(0),['sine','triangle','square','square','square','sine','sine']);
 settings.effectsBus=()=>null;control.play('drop');assert.deepEqual(tones,[]);
});

test('elimination cues follow the listener’s team and group simultaneous losses',()=>{
 const {control,tones}=controls();
 const expected=cue=>{control.play(cue);return tones.splice(0);};
 const ally=expected('ally-out'),enemy=expected('enemy-out');
 assert.ok(ally.length&&enemy.length);
 assert.notDeepEqual(ally,enemy);
 const players=[
  {id:'host',team:'blue',dead:false},{id:'boss',team:'blue',dead:false},
  {id:'viewer',team:'red',dead:false},{id:'bot',team:'red',dead:false}
 ];
 const observe=(team='blue',round=1)=>control.observeEliminations('game',round,team,players);
 observe();
 players[0].dead=players[1].dead=players[3].dead=true;
 observe();
 assert.deepEqual(tones.splice(0),[...ally,...enemy]);
 observe();
 assert.deepEqual(tones,[]);
 observe('red',2);
 players[2].dead=true;
 observe('red',2);
 assert.deepEqual(tones.splice(0),ally);
});

test('late joins, seat handoffs and repeated snapshots never replay an elimination',()=>{
 const {control,tones,settings}=controls();
 const player={id:'old',seat:'red-1',team:'red',dead:true};
 const observe=(match='first',round=1)=>control.observeEliminations(match,round,'blue',[player]);
 observe();
 player.id='new';
 observe();
 observe('second');
 player.dead=false;
 observe('second',2);
 assert.deepEqual(tones,[]);
 const bus=settings.effectsBus;
 settings.effectsBus=()=>null;
 player.dead=true;
 observe('second',2);
 settings.effectsBus=bus;
 observe('second',2);
 assert.deepEqual(tones,[]);
});
