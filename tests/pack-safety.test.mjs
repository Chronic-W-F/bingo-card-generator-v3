import test from 'node:test';
import assert from 'node:assert/strict';
import {canCreateDifferentGame,parseCardQuantity,recordSavedGames} from '../lib/packSafety.ts';

test('quantities allow 100 distinct cards in a pack and reject accidental coercion',()=>{
  for (const n of [1,25,100,500]) assert.equal(parseCardQuantity(String(n)),n);
  for (const n of ['',0,501,2.5,'5e2','100 cards',undefined]) assert.equal(parseCardQuantity(n),null);
});
test('a prior pack requires its own explicit typed confirmation',()=>{
  assert.equal(canCreateDifferentGame('', '', ''),true);
  assert.equal(canCreateDifferentGame('pack_old','pack_old',''),false);
  assert.equal(canCreateDifferentGame('pack_old','pack_old','YES'),false);
  assert.equal(canCreateDifferentGame('pack_changed','pack_old','NEW'),false);
  assert.equal(canCreateDifferentGame('pack_old','pack_old',' new '),true);
});
test('creating a new game leaves prior game links in history without duplicating entries',()=>{
  const first={id:'pack_old',title:'Friday',count:100,createdAt:1};
  const second={id:'pack_new',title:'Saturday',count:10,createdAt:2};
  assert.deepEqual(recordSavedGames('broken',first),[first]);
  assert.deepEqual(recordSavedGames(JSON.stringify([first]),first,second),[second,first]);
});
