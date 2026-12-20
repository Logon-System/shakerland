// The grid of the results page (Results layout: Row, 2 columns, 1 column),
// as a plan of full-width separators and lines of cells. A cell is a
// screenshot { sub, arch } (indices into the Subtests and the checked Arch
// versions), or null when the line has an empty slot.

const test = require('node:test');
const assert = require('node:assert/strict');
const { planGrid } = require('../public/js/results-layout');

// Subtests of one group: the first opens it (separator), the others follow.
const sub = (label, startsGroup = false) => ({ label, startsGroup });
const cell = (s, a) => ({ sub: s, arch: a });

test('Row: one line per Subtest, one cell per checked Arch version, a separator at each group start', () => {
  const subs = [sub('R9E7/A', true), sub('R9E7/A'), sub('R9E7/B', true)];
  assert.deepEqual(planGrid({ layout: 'row', archCount: 2, subs }), [
    { separator: 'R9E7/A' },
    { cells: [cell(0, 0), cell(0, 1)] },
    { cells: [cell(1, 0), cell(1, 1)] },
    { separator: 'R9E7/B' },
    { cells: [cell(2, 0), cell(2, 1)] },
  ]);
});

test('1 column: one cell per line, Subtests in order and Arch versions in checked order within a Subtest', () => {
  const subs = [sub('A', true), sub('A'), sub('B', true)];
  assert.deepEqual(planGrid({ layout: 'col1', archCount: 2, subs }), [
    { separator: 'A' },
    { cells: [cell(0, 0)] }, { cells: [cell(0, 1)] },
    { cells: [cell(1, 0)] }, { cells: [cell(1, 1)] },
    { separator: 'B' },
    { cells: [cell(2, 0)] }, { cells: [cell(2, 1)] },
  ]);
});

test('2 columns, several Arch versions: each Subtest starts a new line and its last line gets an empty cell', () => {
  const subs = [sub('A', true), sub('A')];
  assert.deepEqual(planGrid({ layout: 'col2', archCount: 3, subs }), [
    { separator: 'A' },
    { cells: [cell(0, 0), cell(0, 1)] },
    { cells: [cell(0, 2), null] },
    { cells: [cell(1, 0), cell(1, 1)] },
    { cells: [cell(1, 2), null] },
  ]);
});

test('2 columns, an even number of Arch versions: no empty cell', () => {
  const subs = [sub('A', true)];
  assert.deepEqual(planGrid({ layout: 'col2', archCount: 4, subs }), [
    { separator: 'A' },
    { cells: [cell(0, 0), cell(0, 1)] },
    { cells: [cell(0, 2), cell(0, 3)] },
  ]);
});

test('2 columns, a single Arch version: Subtests side by side, a group boundary ends the line', () => {
  const subs = [sub('A', true), sub('A'), sub('A'), sub('B', true), sub('B')];
  assert.deepEqual(planGrid({ layout: 'col2', archCount: 1, subs }), [
    { separator: 'A' },
    { cells: [cell(0, 0), cell(1, 0)] },
    { cells: [cell(2, 0), null] },
    { separator: 'B' },
    { cells: [cell(3, 0), cell(4, 0)] },
  ]);
});

test('Row with a single Arch version stays one cell per line', () => {
  const subs = [sub('A', true), sub('A')];
  assert.deepEqual(planGrid({ layout: 'row', archCount: 1, subs }), [
    { separator: 'A' },
    { cells: [cell(0, 0)] },
    { cells: [cell(1, 0)] },
  ]);
});

test('no Subtest or no Arch version gives no cell, in every layout', () => {
  for (const layout of ['row', 'col2', 'col1']) {
    assert.deepEqual(planGrid({ layout, archCount: 2, subs: [] }), []);
    const none = planGrid({ layout, archCount: 0, subs: [sub('A', true)] });
    assert.ok(none.every(item => item.separator !== undefined || item.cells.length === 0));
  }
});
