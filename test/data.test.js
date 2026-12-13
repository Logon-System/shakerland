// Checks the published data as the pages consume it: the Test data
// (data/tests.json) and the Compendium section table
// (data/compendium-sections.json).

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');

const tests = require(path.join(__dirname, '..', 'data', 'tests.json'));
const sections = require(path.join(__dirname, '..', 'data', 'compendium-sections.json'));

const MAX_SUMMARY = 250;

test('every Compendium section has a non-empty title and a positive integer page', () => {
  assert.ok(sections.length > 0);
  for (const s of sections) {
    assert.match(s.section, /^\d+(\.\d+)*$/, JSON.stringify(s));
    assert.equal(typeof s.title, 'string', s.section);
    assert.ok(s.title.trim().length > 0, `${s.section}: empty title`);
    assert.ok(Number.isInteger(s.page) && s.page > 0, `${s.section}: page ${s.page}`);
  }
});

test('Compendium section numbers are unique', () => {
  const seen = new Set();
  for (const s of sections) {
    assert.ok(!seen.has(s.section), `duplicate section ${s.section}`);
    seen.add(s.section);
  }
});

test('the section table includes fourth-level sections absent from the table of contents', () => {
  const bySection = new Map(sections.map((s) => [s.section, s]));
  // Worked example read from the 1.11 PDF body (file page 140).
  assert.deepEqual(bySection.get('14.5.4.1'), { section: '14.5.4.1', title: 'R3.JIT ON CRTC 0', page: 140 });
});

test('the section table includes fifth-level body sections', () => {
  const bySection = new Map(sections.map((s) => [s.section, s]));
  // Worked example read from the 1.11 PDF body (file page 60).
  assert.deepEqual(bySection.get('9.3.4.3.2'), { section: '9.3.4.3.2', title: 'MODE 0 TO MODE 0.1.2.3', page: 60 });
});

test('every Compendium reference exists in the section table', () => {
  const known = new Set(sections.map((s) => s.section));
  for (const t of tests) {
    if (t.accc === undefined) continue;
    assert.ok(Array.isArray(t.accc), `${t.id}: accc must be a list`);
    for (const n of t.accc) assert.ok(known.has(n), `${t.id}: unknown section ${n}`);
  }
});

test(`every Test has a non-empty summary of at most ${MAX_SUMMARY} characters`, () => {
  for (const t of tests) {
    assert.equal(typeof t.summary, 'string', t.id);
    assert.ok(t.summary.trim().length > 0, `${t.id}: empty summary`);
    assert.ok(t.summary.length <= MAX_SUMMARY, `${t.id}: summary is ${t.summary.length} chars`);
  }
});

test('no Test has a desc field', () => {
  for (const t of tests) assert.ok(!('desc' in t), `${t.id} has desc`);
});
