import {mkdir, readFile, writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import vm from 'node:vm';

const cache = process.argv[2];
if (!cache) throw Error('Pass a directory for the downloaded dictionary extracts.');
await mkdir(cache, {recursive: true});
const revision = '42c0d01889f34536e9cf94fe57f62bd2055b1bde';
const repository = 'spellcheck-ko/korean-dict-nikl';
const dist = fileURLToPath(new URL('../dist/', import.meta.url));
const ccBanner = '/* National Institute of Korean Language / CC BY-SA 2.0 KR. See DICTIONARY-LICENSE.txt. */\n';
const tag = (xml, name) => xml.match(new RegExp('<' + name + '>([\\s\\S]*?)</' + name + '>'))?.[1] ?? '';
function xmlText(text) {
  if (text.startsWith('<![CDATA[') && text.endsWith(']]>')) return text.slice(9, -3);
  return text.replace(/&(amp|lt|gt|quot|apos);/g, (_, name) => ({amp:'&', lt:'<', gt:'>', quot:'"', apos:"'"})[name]);
}
function wordRow(item) {
  const wordInfo = tag(item, 'wordInfo'), sense = tag(item, 'senseInfo');
  if (tag(wordInfo, 'word_unit') !== '어휘' || tag(sense, 'pos') !== '명사' || tag(sense, 'type') !== '일반어') return;
  const original = xmlText(tag(wordInfo, 'word'));
  const word = original.replace(/[0-9]+$/, '').replace(/-/g, '').normalize('NFC');
  if (!/^[가-힣]{2,100}$/.test(word)) return;
  return [word, '일반어', xmlText(tag(sense, 'definition')), tag(item, 'target_code'), original, 'opendict'];
}
async function fetchFrom(url) {
  const response = await fetch(url, {headers: {'User-Agent':'YomangArenaDictionary/1.0'}, signal:AbortSignal.timeout(180000)});
  if (!response.ok) throw Error(url + ' returned ' + response.status);
  return response;
}
async function region(name) {
  const path = join(cache, revision + '-' + name + '.json');
  try { return JSON.parse(await readFile(path, 'utf8')); }
  catch (error) { if (error.code !== 'ENOENT') throw error; }
  const url = 'https://raw.githubusercontent.com/' + repository + '/' + revision + '/opendict/' + name;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const response = await fetchFrom(url), rows = [];
      let pending = '';
      for await (const chunk of response.body.pipeThrough(new TextDecoderStream())) {
        pending += chunk;
        let consumed = 0;
        for (const item of pending.matchAll(/<item>([\s\S]*?)<\/item>/g)) {
          const row = wordRow(item[1]);
          if (row) rows.push(row);
          consumed = item.index + item[0].length;
        }
        if (consumed) pending = pending.slice(consumed);
      }
      if (!pending.includes('</channel>')) throw Error('Incomplete XML ' + name);
      await writeFile(path, JSON.stringify(rows));
      console.log(name, rows.length);
      return rows;
    } catch (error) {
      if (attempt === 2) throw error;
    }
  }
}

const listing = await fetchFrom('https://api.github.com/repos/' + repository + '/contents/opendict?ref=' + revision);
const sources = (await listing.json()).map(file => file.name).filter(name => name.endsWith('.xml')).sort();
if (sources.length < 10) throw Error('Unexpected 우리말샘 source file list.');
const batches = new Array(sources.length);
let nextFile = 0;
await Promise.all(Array.from({length:6}, async () => {
  while (nextFile < sources.length) {
    const i = nextFile++;
    batches[i] = await region(sources[i]);
  }
}));

const sandbox = vm.createContext({});
vm.runInContext(await readFile(join(dist, 'dictionary-data.js'), 'utf8'), sandbox);
const meta = sandbox.ArenaDictionary.meta;
const oldCount = meta.standardCount ?? meta.count;
const partSize = 25000;
const filename = i => 'dictionary-part-' + String(i).padStart(2, '0') + '.js';
for (let i = 1; i <= Math.ceil(oldCount / partSize); i++) {
  vm.runInContext(await readFile(join(dist, filename(i)), 'utf8'), sandbox);
}
const base = sandbox.ArenaDictionary.entries.slice(0, oldCount);
if (base.length !== oldCount || base.some(row => row[5] === 'opendict')) throw Error('Unexpected 표준국어대사전 base.');
const seen = new Set(base.map(row => row[0]));
const extras = [];
for (const row of batches.flat()) {
  if (seen.has(row[0])) continue;
  seen.add(row[0]);
  extras.push(row);
}
extras.sort((a,b) => a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0);
const entries = [...base, ...extras];
Object.assign(meta, {
  name:'표준국어대사전·우리말샘 명사', standardCount:oldCount, openCount:extras.length, count:entries.length,
  openSource:'https://opendict.korean.go.kr/', openRevision:revision, openSnapshotDate:'2026-06-02',
});
await writeFile(join(dist,'dictionary-data.js'), ccBanner + 'globalThis.ArenaDictionary=' + JSON.stringify({meta,entries:[]}) + ';\n');
for (let start = Math.floor(oldCount / partSize) * partSize; start < entries.length; start += partSize) {
  await writeFile(join(dist,filename(start / partSize + 1)),
    ccBanner + 'globalThis.ArenaDictionary.entries=globalThis.ArenaDictionary.entries.concat(' + JSON.stringify(entries.slice(start,start+partSize)) + ');\n');
}
await writeFile(join(dist,'dictionary-words.txt'), '# 국립국어원 표준국어대사전·우리말샘 명사 가공 목록\n# CC BY-SA 2.0 KR · DICTIONARY-LICENSE.txt\n' + entries.map(row => row[0]).join('\n') + '\n');
console.log(JSON.stringify({standard:oldCount,open:extras.length,total:entries.length}));
