import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
const get=path=>readFile(new URL(path,import.meta.url),"utf8");
test("every current built-in word and the center have distinct picture data",async()=>{
  const generator=await get("../app/page.tsx");
  const terms=generator.match(/const DEFAULT_ITEMS = `([\s\S]*?)`;/)[1].split("\n").map(x=>x.trim().toLowerCase()).filter(Boolean);
  const files=await Promise.all(Array.from({length:9},(_,i)=>get(`../lib/square-art/art-${i+1}.json`)));
  const pictures=Object.assign({},...files.map(x=>JSON.parse(x)));
  assert.equal(terms.length,153);
  const cells=[...terms,"joe's grows"];
  assert.equal(Object.keys(pictures).length,cells.length);
  for(const label of cells) {
    assert.ok(Object.hasOwn(pictures,label),label);
    const png=Buffer.from(pictures[label],"base64");
    assert.equal(png.subarray(1,4).toString(),"PNG",label);
    assert.ok(png.length<2000,label);
  }
  assert.equal(new Set(cells.map(label=>pictures[label])).size,cells.length);
});
