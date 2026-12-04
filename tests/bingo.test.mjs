import test from 'node:test';
import assert from 'node:assert/strict';
import {createBingoPack,CENTER_LABEL} from '../lib/bingo.ts';
import {readProgress,validPackId} from '../lib/hostSession.ts';
import {printableArtwork,validBannerUpload} from '../lib/printArtwork.ts';
import {readdir,stat} from 'node:fs/promises';

const pool=Array.from({length:24},(_,i)=>`Square ${i+1}`);
test('500 distinct cards can be generated even with exactly 24 squares',()=>{
 const {cards,usedItems}=createBingoPack(pool,500);
 assert.equal(cards.length,500);
 assert.equal(new Set(cards.map(c=>JSON.stringify(c.grid))).size,500);
 assert.deepEqual(new Set(usedItems),new Set(pool));
 for(const {grid} of cards) {
   assert.equal(grid.length,5);
   assert.equal(grid[2][2],CENTER_LABEL);
   assert.equal(new Set(grid.flat()).size,25);
 }
});
test('caller restores a complete deck only for the matching game',()=>{
 const state={packId:'pack_syn_demo123',savedAt:100,pool,called:pool.slice(0,5),remaining:pool.slice(5),lastBatch:pool.slice(2,5)};
 assert.deepEqual(readProgress(JSON.stringify(state),state.packId),state);
 assert.equal(readProgress(JSON.stringify(state),'pack_syn_other123'),null);
 assert.equal(readProgress(JSON.stringify({...state,called:[pool[5],...state.called.slice(1)]}),state.packId),null);
 assert.equal(readProgress(JSON.stringify({...state,lastBatch:[pool[9]]}),state.packId),null);
 assert.equal(readProgress(JSON.stringify({...state,remaining:[]}),state.packId),null);
 assert.equal(validPackId('pack_unknown'),false);
});
test('phone icons have small payloads and print artwork stays available',async()=>{
 const assets=await readdir(new URL('../public/bingo-icons-small/',import.meta.url));
 assert.ok(assets.length>=15);
 for(const name of assets)assert.ok((await stat(new URL('../public/bingo-icons-small/'+name,import.meta.url))).size<30000,name);
 assert.match(await printableArtwork('/banners/seed-archives.png'),/^data:image\/png;base64,/);
 assert.equal(await printableArtwork('https://example.com/banner.png'),undefined);
 assert.equal(validBannerUpload('not a JPEG'),false);
});
