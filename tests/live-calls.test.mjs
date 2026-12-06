import test from 'node:test';
import assert from 'node:assert/strict';
import {firstBlackoutCards, cellHighlight, validCalls} from '../lib/liveCalls.ts';
import {CENTER_LABEL} from '../lib/bingo.ts';

const first = Array.from({length:24}, (_,i)=>`Call ${i+1}`);
const card = (id, labels) => ({id,size:5,gridFlat:[...labels.slice(0,12), CENTER_LABEL, ...labels.slice(12)]});
const a = card('first',first);
const b = card('tie',[...first].reverse());
const c = card('late',[...first.slice(0,23),'Later']);
test('first blackout wins, same call ties, later calls do not add winners', ()=>{
  assert.deepEqual(firstBlackoutCards([c,b,a],[],CENTER_LABEL),[]);
  assert.deepEqual(firstBlackoutCards([c,b,a],first.slice(0,23),CENTER_LABEL),[]);
  assert.deepEqual(firstBlackoutCards([c,b,a],[...first,'Later'],CENTER_LABEL),['tie','first']);
  assert.deepEqual(firstBlackoutCards([c,b,a],[...first.slice(0,23),'Later',first.at(-1)],CENTER_LABEL),['late']);
});
test('called squares override manual marks and calls must come from the pack', ()=>{
  assert.equal(cellHighlight(true,true,false),'called');
  assert.equal(cellHighlight(false,true,false),'marked');
  assert.equal(cellHighlight(false,false,true),'marked');
  assert.equal(cellHighlight(false,false,false),'none');
  assert.equal(validCalls(first,first),true);
  assert.equal(validCalls([first[0],first[0]],first),false);
  assert.equal(validCalls(['Wrong game'],first),false);
});

import {firstPattern,PATTERNS} from '../lib/liveCalls.ts';
test('all six patterns stop at their exact winning call',()=>{
 const cells=a.gridFlat;
 const labels=indices=>indices.map(i=>cells[i]).filter(x=>x!==CENTER_LABEL);
 const masks={
  across:[0,1,2,3,4], line:[0,5,10,15,20], x:[0,4,6,8,12,16,18,20,24],
  corners:[0,4,20,24], border:[0,1,2,3,4,5,9,10,14,15,19,20,21,22,23,24],
  blackout:Array.from({length:25},(_,i)=>i),
 };
 assert.deepEqual(Object.keys(masks).sort(),Object.keys(PATTERNS).sort());
 for(const [pattern,indices] of Object.entries(masks)){
  const subset=labels(indices);
  assert.deepEqual(firstPattern([a],subset.slice(0,-1),CENTER_LABEL,pattern).winnerIds,[],pattern);
  const result=firstPattern([a],[...subset,...first.filter(x=>!subset.includes(x))],CENTER_LABEL,pattern);
  assert.deepEqual(result,{winnerIds:['first'],callCount:subset.length},pattern);
 }
});

test('a winning card retires without removing another card held by the same player', async ()=>{
  const {eligibleCards}=await import('../lib/liveCalls.ts');
  const cards=[{id:'a1'},{id:'a2'},{id:'b1'},{id:'not-issued'}];
  const names={a1:'Alex',a2:'Alex',b1:'Blake'};
  assert.deepEqual(eligibleCards(cards,['a1'],names).map(card=>card.id),['a2','b1']);
  assert.deepEqual(eligibleCards(cards,['a1','a2'],names).map(card=>card.id),['b1']);
  assert.deepEqual(eligibleCards(cards,['a1','a2','b1'],names),[]);
  assert.deepEqual(eligibleCards(cards,['a1']).map(card=>card.id),['a2','b1','not-issued']);
});

test('winner history preserves order, ties and the name saved when each round ends', async ()=>{
  const {recordRoundWin}=await import('../lib/liveCalls.ts');
  const first=recordRoundWin([],['x'],{x:'Old nickname'});
  const second=recordRoundWin(first,['y','z'],{y:'New nickname'});
  assert.deepEqual(second,[{winners:[{cardId:'x',name:'Old nickname'}]},{winners:[{cardId:'y',name:'New nickname'},{cardId:'z'}]}]);
  assert.equal(first.length,1);
  assert.equal(recordRoundWin(second,[],{}),second);
});
