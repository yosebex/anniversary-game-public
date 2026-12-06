import {VIEWER_CHARACTERS} from './viewer-characters.mjs?v=viewer-roster-12';

const proceduralDrivers = new Set(['elder', 'robot', 'slime']);

export const RACE_MODELS = [
  {id: 'cruiser', name: '크루저', label: 'Cruiser'},
  {id: 'sprint', name: '스프린트', label: 'Sprint'},
  {id: 'curve', name: '커브', label: 'Curve'},
  {id: 'tourer', name: '투어러', label: 'Tourer'}
];

export const RACE_CHARACTERS = [
  {id: 'yomang', name: '김요망'},
  {id: 'boss', name: '개나리'},
  {id: 'bot', name: '백색 봇'},
  {id: 'bot-enemy', name: '흑색 봇'},
  ...Object.entries(VIEWER_CHARACTERS).map(([id,name])=>proceduralDrivers.has(id)
    ? {id,name}
    : {id,name,sprite:'./race-sprite-'+id+'.png'})
];

export function allowedRaceCharacters(role) {
  if (role === 'host') return RACE_CHARACTERS.map(character => character.id);
  if (role === 'nari') return ['boss'];
  if (role === 'bot') return ['bot', 'bot-enemy'];
  return Object.keys(VIEWER_CHARACTERS);
}

