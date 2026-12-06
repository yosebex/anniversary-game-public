const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const path=require('node:path'),vm=require('node:vm');
const {test}=require('node:test');

test('accepted words keep their syllable melody and play drums on the same beats',()=>{
 const tones=[],drums=[],buffers=[],output={};
 const context={
  currentTime:1,sampleRate:44100,
  createBuffer(channels,length,rate){
   assert.equal(channels,1);assert.equal(rate,this.sampleRate);
   const samples=new Float32Array(length);
   const buffer={getChannelData:()=>samples};
   buffers.push(buffer);return buffer;
  },
  createBufferSource(){
   const drum={connect(target){assert.equal(target,output);},start(time){this.at=time;}};
   drums.push(drum);return drum;
  },
  createGain:()=>({gain:{setValueAtTime(){},linearRampToValueAtTime(){},exponentialRampToValueAtTime(){}},connect(){}}),
  createOscillator(){
   const tone={frequency:{},connect:node=>node,start(time){this.at=time;},stop(time){this.end=time;}};
   tones.push(tone);return tone;
  }
 };
 const arena={document:{hidden:false},ArenaAudio:{effectsBus:()=>({context,output})}};
 arena.window=arena;
 vm.runInNewContext(readFileSync(path.join(__dirname,'../dist/word-audio.js'),'utf8'),arena);
 const words=readFileSync(path.join(__dirname,'../dist/dictionary-words.txt'),'utf8').split(/\r?\n/).filter(w=>w&&!w.startsWith('#'));
 const longest=words.reduce((a,b)=>a.length>=b.length?a:b);
 arena.WordAudio.playAnswer(longest);
 const melody=tones.filter(t=>t.type==='triangle');
 assert.equal(melody.length,longest.length);
 const pitches=melody.map(t=>t.frequency.value);
 for(let i=0;i<melody.length;i++){
  assert.ok(melody[i].end>melody[i].at);
  if(i)assert.ok(melody[i].at>melody[i-1].at);
 }
 const final=melody.at(-1);
 assert.deepEqual(drums.map(d=>d.at),melody.map(t=>t.at));
 const [kick,hat,snare]=drums.map(d=>d.buffer);
 assert.equal(new Set([kick,hat,snare]).size,3);
 const beat=[kick,hat,snare,hat];
 drums.forEach((d,i)=>assert.equal(d.buffer,beat[i%4]));
 for(const buffer of buffers){
  const data=buffer.getChannelData(0);
  assert.ok(data.some(x=>Math.abs(x)>.06));
  assert.ok(data.every(x=>Math.abs(x)<.5));
  assert.equal(Math.abs(data[0]),0);assert.equal(Math.abs(data.at(-1)),0);
 }
 assert.deepEqual(tones.filter(t=>t.type==='sine').map(t=>[t.at,t.frequency.value]),[
  [final.at,final.frequency.value/2],[final.at,final.frequency.value*2]
 ]);
 tones.length=0;drums.length=0;
 arena.WordAudio.playAnswer('사과'.normalize('NFD'));
 assert.deepEqual(tones.map(t=>t.frequency.value),[...pitches.slice(0,2),pitches[1]/2]);
 assert.deepEqual(drums.map(d=>[d.at,d.buffer]),[[tones[0].at,kick],[tones[1].at,snare]]);
 assert.equal(buffers.length,3);
 assert.equal(tones[2].at,tones[1].at);
 assert.ok(tones[1].end-tones[1].at<final.end-final.at);
 tones.length=0;drums.length=0;
 arena.WordAudio.playTurn(false);
 assert.deepEqual(tones.map(t=>t.frequency.value),[392]);
 tones.length=0;
 arena.WordAudio.playTurn(true);
 assert.deepEqual(tones.map(t=>t.frequency.value),[392,523.25]);
 assert.ok(tones[0].at<tones[1].at);
 tones.length=0;
 arena.document.hidden=true;
 arena.WordAudio.playAnswer('사과');
 arena.WordAudio.playTurn(true);
 arena.document.hidden=false;
 arena.ArenaAudio.effectsBus=()=>null;
 arena.WordAudio.playAnswer('사과');
 assert.equal(tones.length,0);
 assert.equal(drums.length,0);
});
