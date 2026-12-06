import test from 'node:test';
import assert from 'node:assert/strict';
import {DEFAULT_TIE_NOTICE,TIE_NOTICE_LIMIT,tieNoticeText} from '../lib/tieNotice.ts';
test('tie rule defaults apply to existing packs, custom text stays compact',()=>{
  assert.equal(tieNoticeText(undefined),DEFAULT_TIE_NOTICE);
  assert.equal(tieNoticeText(' \n '),DEFAULT_TIE_NOTICE);
  assert.equal(tieNoticeText(' Host   announces\n both. '),'Host announces both.');
  assert.equal(tieNoticeText('X'.repeat(300)).length,TIE_NOTICE_LIMIT);
});
