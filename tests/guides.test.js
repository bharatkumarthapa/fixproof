import test from 'node:test';
import assert from 'node:assert/strict';
import { findGuides } from '../src/search.js';
import { recipes, categories } from '../src/guides.js';

for (const [query, category, expected] of [
  ['IP', null, ['web', 'server']],
  [' C: ', null, ['disk']],
  ['pc', null, ['disk']],
  ['ip', 5, ['server']],
  ['', 1, ['disk']],
  ['wifi', null, ['web']],
  ['Wi-Fi', null, ['web']],
  ['zzz', null, []],
  ['disk', null, ['disk']],
  ['', null, recipes.map(r => r.id)]
]) {
  test('Search ' + JSON.stringify(query) + ' in category ' + category, () => {
    assert.deepEqual(findGuides(query, category).map(r => r.id), expected);
  });
}

test('Each guide has a unique ID, a category and a complete sample workflow', () => {
  assert.ok(recipes.length);
  assert.equal(new Set(recipes.map(r => r.id)).size, recipes.length);
  for (const guide of recipes) {
    assert.ok(categories[guide.cat]);
    for (const key of ['id', 'title', 'desc', 'time', 'why', 'fix', 'verify']) {
      assert.ok(guide[key].trim(), key);
    }
    assert.ok(guide.checks.length);
    for (const [label, result, passed] of guide.checks) {
      assert.ok(label.trim() && result.trim());
      assert.equal(typeof passed, 'boolean');
    }
  }
});
