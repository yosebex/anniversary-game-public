const {test}=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync,readdirSync}=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');

test('the word list matches the playable dictionary and each searchable definition part',()=>{
 const dist=path.resolve(__dirname,'../dist');
 const read=file=>readFileSync(path.join(dist,file),'utf8');
 const words=read('dictionary-words.txt').split(/\r?\n/).filter(word=>word&&!word.startsWith('#'));
 const ctx=vm.createContext({});
 vm.runInContext(read('dictionary-data.js'),ctx);
 assert.equal(words.length,ctx.ArenaDictionary.meta.count);
 const parts=readdirSync(dist).filter(name=>/^dictionary-part-\d+\.js$/.test(name)).sort();
 for(const [index,file] of parts.entries()){
  const from=index*25000,end=Math.min(from+25000,words.length);
  vm.runInContext(read(file),ctx);
  assert.equal(ctx.ArenaDictionary.entries.length,end);
  for(let i=from;i<end;i++)assert.equal(ctx.ArenaDictionary.entries[i][0],words[i]);
 }
 assert.equal(ctx.ArenaDictionary.entries.length,words.length);
 assert.equal(new Set(words).size,words.length);
 const {standardCount,openCount}=ctx.ArenaDictionary.meta;
 assert.equal(standardCount+openCount,words.length);
 assert.ok(openCount>100000);
 const byWord=new Map(ctx.ArenaDictionary.entries.map(row=>[row[0],row]));
 for(const word of ['마라탕','셀카','키오스크','혼밥']){
  assert.equal(byWord.get(word)[5],'opendict');
  assert.match(byWord.get(word)[3],/^\d+$/);
 }
 const lobby=vm.createContext({});
 vm.runInContext(read('dictionary-data.js'),lobby);
 for(const context of [lobby,ctx])vm.runInContext(read('dictionary-basic.js'),context);
 const basic=lobby.ArenaDictionary.basicEntries;
 assert.equal(lobby.ArenaDictionary.entries.length,0);
 assert.equal(basic.length,44);
 assert.equal(lobby.ArenaDictionary.meta.count,words.length+basic.length);
 for(const [word,,definition,id,,source] of basic){
  assert.equal(byWord.has(word),false);
  assert.ok(definition);
  assert.match(id,/^\d+$/);
  assert.equal(source,'krdict');
 }
 const expanded=[...words,...Array.from(basic,row=>row[0])];
 assert.equal(new Set(expanded).size,expanded.length);
 assert.deepEqual(Array.from(ctx.ArenaDictionary.entries,row=>row[0]),expanded);
 vm.runInContext(read('ai-lexicon.js'),ctx);
 vm.runInContext(read('core.js'),ctx);
 for(const word of ['대출증','되감기','콘서트장'])assert.equal(ctx.ArenaCore.legal(word,word[0],new Set(),expanded),'');
 const letters=ctx.ArenaCore.roundFirstLetters(words,7,()=>.5);
 assert.equal(new Set(letters).size,7);
 for(const letter of letters){
  const {accepted,familiar,basic}=ctx.ArenaCore.startingOptions(letter,words);
  assert.ok(accepted>=20&&familiar>=10&&basic>=3);
 }
});
