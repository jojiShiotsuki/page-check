// What counts as new or worse after a run with --before. No browser is needed here.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { folderName, onlyNew } = require('../lib/before');

const listed = (now, before) => onlyNew({ fail: now, look: [] }, { fail: before, look: [] }).fail;

// Each case: one detail before the change, one after it, and whether the second has to be listed.
for (const [before, after, isListed] of [
  ['404 /page-1', '404 /page-2', true],
  ['.gray "Words" (4.47:1, needs 4.5)', '.gray "Words" (1.11:1, needs 4.5)', true],
  ['.gray "Words" (3.2:1, needs 4.5)', '.gray "Words" (3.1:1, needs 4.5)', false],
  ['.gray "Words" (1.11:1, needs 4.5)', '.gray "Words" (4.47:1, needs 4.5)', false],
  ['div.wide  [phone by 6px]', 'div.wide  [phone by 400px]', true],
  ['div.wide  [phone by 6px]', 'div.wide  [phone by 6px, computer by 6px]', true],
  ['div.wide  [phone by 6px, computer by 6px]', 'div.wide  [phone by 6px]', false],
  ['a "Buy" (48x30)', 'a "Buy" (20x30)', true],
  ['li:nth-child(2) > a', 'li:nth-child(3) > a', false],
  ["Cannot read properties of undefined (reading 'a')", "Cannot read properties of undefined (reading 'b')", true],
]) {
  test(`before: ${before}   after: ${after}   ${isListed ? 'is listed' : 'is not listed'}`, () => {
    assert.equal(listed([['A fault', [after]]], [['A fault', [before]]]).length, isListed ? 1 : 0);
  });
}

test('a second fault with the name of an old one is listed', () => {
  const one = [['Links with no words', ['a.icon']]];
  assert.deepEqual(listed([['Links with no words', ['a.icon', 'a.icon']]], one), one);
  assert.deepEqual(listed(one, one), []);
});

test('a fault without details is listed when its title got worse', () => {
  const bars = share => [[`Bars that stay put take much of a phone screen (${share}%)`, []]];
  assert.match(listed(bars(60), bars(15))[0][0], /^Worse than before: Bars/);
  assert.deepEqual(listed(bars(15), bars(60)), []);
});

test('two pages never share a folder', () => {
  const folders = ['a/b', 'a?b', '\u4f1a\u793e', '\u5199\u771f'].map(page => folderName('https://example.com/' + page));
  assert.equal(new Set(folders).size, 4);
  assert.equal(folderName('https://example.com'), folderName('https://EXAMPLE.com/'));
});
