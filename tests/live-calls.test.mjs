import test from 'node:test';
import assert from 'node:assert/strict';
import {validCalls,cellHighlight,sameCalls,hostKeyName} from '../lib/liveCalls.ts';
test('a round accepts only distinct entries from that pack',()=>{
 const allowed=['Bluewrecker','Creamy Punch'];
 assert.equal(validCalls([],allowed),true);
 assert.equal(validCalls(['Bluewrecker'],allowed),true);
 assert.equal(validCalls(['Bluewrecker','Bluewrecker'],allowed),false);
 assert.equal(validCalls(['Other game square'],allowed),false);
});
test('live highlights are reversible and independent of manual marks',()=>{
 assert.equal(cellHighlight(true,false,false),'called');
 assert.equal(cellHighlight(false,false,false),'none');
 assert.equal(cellHighlight(true,true,false),'called');
 assert.equal(cellHighlight(false,true,false),'marked');
 assert.equal(cellHighlight(false,false,true),'marked');
});
test('caller restores only an exact order and keeps host keys per pack',()=>{
 assert.equal(sameCalls(['a','b'],['a','b']),true);
 assert.equal(sameCalls(['a','b'],['b','a']),false);
 assert.notEqual(hostKeyName('one'),hostKeyName('two'));
});
