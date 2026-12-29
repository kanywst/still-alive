import assert from 'node:assert/strict';
import { test } from 'node:test';
import { problems } from '../scripts/check.mjs';

const repos = [
  { owner: 'Octo', name: 'a' },
  { owner: 'acme', name: '.github' },
];
const card = (id) => `<li id="${id}" class="plot living" data-state="alive">`;

test('a page with every repository passes', () => {
  assert.deepEqual(problems(card('octo/a') + card('acme/.github'), repos), []);
});

test('missing, unknown and repeated repositories are reported', () => {
  assert.deepEqual(problems(card('octo/a'), repos), ['acme/.github is missing from the page']);
  assert.deepEqual(problems(card('octo/a') + card('acme/.github') + card('octo/b'), repos), [
    'octo/b is on the page but not in the data',
  ]);
  assert.deepEqual(problems(card('octo/a') + card('octo/a') + card('acme/.github'), repos), [
    'a repository is on the page twice',
  ]);
});
