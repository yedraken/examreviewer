import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canHint, elapsed, interval, nextDate, safeUrl } from '../study.js';

test('training counts only running time and cold retries never unlock hints', () => {
  for (const minutes of [30,45]) {
    const session = {minutes,ms:0,start:100};
    const end = 100 + minutes * 60000;
    assert.equal(canHint(session,end-1),false);
    assert.equal(canHint(session,end),true);
    assert.equal(canHint({...session,cold:true},end+1),false);
    assert.equal(elapsed({...session,ms:100,start:null},end),100);
  }
});
test('first good attempt returns in a week, then intervals grow with success', () => {
  assert.equal(interval([], 'Good'),7);
  assert.equal(interval([{days:7}], 'Good'),14);
  assert.equal(interval([{days:56}], 'Good'),90);
  assert.equal(interval([{days:14}], 'Hard'),3);
  assert.equal(interval([{days:14}], 'Again'),1);
  assert.equal(nextDate(7,new Date(2026,11,29,23)), '2027-01-05');
});
test('source links are restricted to web pages', () => {
  assert.equal(safeUrl('https://example.org'), 'https://example.org/');
  for(const value of ['not a url','file:///test','javascript:void(0)']) assert.equal(safeUrl(value),'');
});

