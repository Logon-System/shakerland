// Subtest groups of the results page: their name, the order of the Subtests,
// and the reading position found again among other Subtests.

const test = require('node:test');
const assert = require('node:assert/strict');
const { subtestGroup, sortSubtests, planGrid, findPosition } = require('../public/js/results-layout');

const sub = (subTest, subfolder) => (subfolder ? { subfolder, subTest } : { subTest });
const names = (subs) => subs.map((s) => (s.subfolder ? `${s.subfolder}/${s.subTest}` : s.subTest));

test('a group is named after its Subtests without their final number, with the Subfolder first', () => {
  assert.equal(subtestGroup(sub('A')), 'A');
  assert.equal(subtestGroup(sub('A1')), 'A');
  assert.equal(subtestGroup(sub('G34')), 'G');
  assert.equal(subtestGroup(sub('K1', 'R9E57-P-EVEN')), 'R9E57-P-EVEN/K');
});

test('a Subtest without a final number is a group of its own', () => {
  for (const name of ['SETTINGS', 'ZA', 'TYPE-1A']) assert.equal(subtestGroup(sub(name)), name);
});

test('Subtests are sorted by Subfolder, then by name with numbers compared as numbers', () => {
  const subs = [sub('A10'), sub('B1'), sub('A2'), sub('A1'), sub('A11')];
  assert.deepEqual(names(sortSubtests(subs)), ['A1', 'A2', 'A10', 'A11', 'B1']);
  assert.deepEqual(names(subs), ['A10', 'B1', 'A2', 'A1', 'A11'], 'the input keeps its order');
  assert.deepEqual(
    names(sortSubtests([sub('B1', 'R9E6'), sub('A1', 'R9E7'), sub('A1', 'R9E6')])),
    ['R9E6/A1', 'R9E6/B1', 'R9E7/A1']);
});

test('a position is found again on the same Subtest, Subfolder included', () => {
  const subs = [sub('A1', 'R9E6'), sub('A1', 'R9E7'), sub('A2', 'R9E7')];
  assert.deepEqual(findPosition({ group: 'R9E7/A', sub: sub('A1', 'R9E7') }, subs), { group: 'R9E7/A', sub: 1 });
});

test('without the same Subtest, a position falls back to its group, then to the top (null)', () => {
  const subs = [sub('A1'), sub('B1')];
  assert.deepEqual(findPosition({ group: 'B', sub: sub('B7') }, subs), { group: 'B' });
  assert.equal(findPosition({ group: 'C', sub: sub('C1') }, subs), null);
  assert.equal(findPosition({ group: 'B', sub: sub('B1') }, []), null);
});

test("a link's group is found by its name; an unknown one, or none, gives the top", () => {
  const subs = [sub('A1'), sub('K1', 'R9E7')];
  assert.deepEqual(findPosition({ group: 'R9E7/K' }, subs), { group: 'R9E7/K' });
  assert.equal(findPosition({ group: 'K' }, subs), null);
  assert.equal(findPosition(null, subs), null);
});

// --- On the Test data ---

const tests = require('../data/tests.json');
const groupsOf = (t, crtc) => planGrid({
  layout: 'row', archCount: 1,
  subs: sortSubtests(t.subtests.filter((s) => s.crtcs.includes(crtc))),
}).filter((item) => item.separator !== undefined).map((item) => item.separator);

test('Test data: on every CRTC type, each group of a Test appears once', () => {
  for (const t of tests) {
    for (const crtc of [0, 1, 2, 3, 4]) {
      const groups = groupsOf(t, crtc);
      assert.equal(new Set(groups).size, groups.length, `${t.id} CRTC ${crtc}: ${groups}`);
    }
  }
});

test('Test data: D3 has at least groups A to D, DU on CRTC 3 at least groups A to G', () => {
  const assertGroups = (id, crtc, expected) => {
    const groups = groupsOf(tests.find((t) => t.id === id), crtc);
    for (const g of expected) assert.ok(groups.includes(g), `${id} CRTC ${crtc}: no group ${g} in ${groups}`);
  };
  for (const crtc of [0, 1, 2, 3, 4]) assertGroups('D3', crtc, ['A', 'B', 'C', 'D']);
  assertGroups('DU', 3, ['A', 'B', 'C', 'D', 'E', 'F', 'G']);
});
