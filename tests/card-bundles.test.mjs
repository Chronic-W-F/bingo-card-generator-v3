import test from 'node:test';
import assert from 'node:assert/strict';
import {bundleCards} from '../lib/cardBundles.ts';
test('500-card stock supports large disjoint bundles and rejects issuing past capacity',()=>{
  const stock=Array.from({length:500},(_,i)=>String(i));
  const first=bundleCards(stock,[],100);
  const second=bundleCards(stock,first,50);
  const third=bundleCards(stock,[...first,...second],350);
  assert.equal(new Set([...first,...second,...third]).size,500);
  assert.equal(bundleCards(stock,[...first,...second],351),null);
  assert.equal(bundleCards(stock,stock,1),null);
});
