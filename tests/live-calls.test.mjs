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
