import assert from 'node:assert/strict';
import test from 'node:test';
import { civ5PageRoute } from '../../tools/data/civ5/adapter.ts';

test('V keeps ordinary articles in their section and moves chapter introductions out of Home', () => {
  assert.deepEqual(civ5PageRoute({ section: 'units', id: 'UNIT_ARCHER' }), { section: 'units', path: 'units/unit-archer' });
  assert.deepEqual(civ5PageRoute({ section: 'home', id: 'units' }), { section: 'units', path: 'units/intro' });
  assert.deepEqual(civ5PageRoute({ section: 'home', id: 'home' }), { section: 'home', path: 'home/home' });
});
