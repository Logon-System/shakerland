// Checks the published data as the pages consume it: the Test data
// (data/tests.json), the Compendium section table
// (data/compendium-sections.json), and the SHAKER module CSLs as /run cuts
// them into Test slices (public/Shaker_CSL).

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { cutTestSlices, renderTestSlice } = require('../lib/test-slices');
const { afterErrors } = require('../lib/test-order');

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

test('unpublished, when present, is true', () => {
  for (const t of tests) {
    if ('unpublished' in t) assert.equal(t.unpublished, true, t.id);
  }
});

test('the module E Tests are Unpublished Tests', () => {
  const moduleE = tests.filter((t) => t.module === 'E');
  assert.deepEqual(moduleE.map((t) => t.id), ['E1', 'E2', 'E3', 'E4', 'E5', 'E6', 'E7', 'E8', 'E9', 'E0', 'EU', 'EV', 'EJ']);
  for (const t of moduleE) assert.equal(t.unpublished, true, t.id);
});

test('budgetSeconds, when present, is longer than the default time budget', () => {
  for (const t of tests) {
    if (!('budgetSeconds' in t)) continue;
    const byDefault = Math.max(60, 15 * withCode(t.subtests).length); // the Run engine's, at most one wait_ssm per code
    assert.ok(Number.isInteger(t.budgetSeconds) && t.budgetSeconds > byDefault, `${t.id}: ${t.budgetSeconds}`);
  }
});

test('the Tests that outlast the default time budget have their own', () => {
  assert.deepEqual(tests.filter((t) => t.budgetSeconds).map((t) => t.id), ['BO', 'BP', 'C9']);
});

test('every after entry names another Test of the same module, with no cycle', () => {
  assert.deepEqual(afterErrors(tests), []);
});

// B2's first screen (B, 0191) expects the menu in Even mode, which B9 leaves
// (`Y`, "Repasser en Even", in SHAKER-B-2.CSL); the Menu snapshot is in Odd mode.
test('B2 runs after B9', () => {
  assert.deepEqual(tests.find((t) => t.id === 'B2').after, ['B9']);
});

// ---- SHAKER module CSLs and Test slices ----

const CSL_DIR = path.join(__dirname, '..', 'public', 'Shaker_CSL');
const CSL_MODULES = ['A', 'B', 'C', 'D', 'E'];
const CRTC_TYPES = [0, 1, 2, 3, 4];

function moduleCsl(module, crtc) {
  return fs.readFileSync(path.join(CSL_DIR, `MODULE_${module}`, `SHAKER-${module}-${crtc}.CSL`), 'utf8');
}

// The Subtests that carry a SHAKER code (a Subtest may have none).
const withCode = (subtests) => subtests.filter((s) => s.hex !== undefined);

function testOfCode(module) {
  const map = new Map();
  for (const t of tests.filter((x) => x.module === module)) {
    for (const s of withCode(t.subtests)) map.set(s.hex.toUpperCase(), t.id);
  }
  return map;
}

// Mismatches between a module CSL and the Test data, per Test: codes the
// Test data declares for the CRTC type that the slice does not wait for,
// codes the slice waits for that the Test data does not declare for the
// CRTC type, codes absent from the Test data, and a Test with Subtests on the
// CRTC type (with a code or not) but no slice.
function cslMismatches(module, crtc) {
  const codes = testOfCode(module);
  const { slices } = cutTestSlices(moduleCsl(module, crtc), codes);
  const bySlice = new Map(slices.map((s) => [s.test, s]));
  const found = {};
  for (const t of tests.filter((x) => x.module === module)) {
    const onCrtc = t.subtests.filter((s) => s.crtcs.includes(crtc));
    const declared = new Set(withCode(onCrtc).map((s) => s.hex.toUpperCase()));
    const slice = bySlice.get(t.id);
    const waited = slice ? slice.codes : [];
    const m = {};
    if (onCrtc.length > 0 && !slice) m.noSlice = true;
    const notWaited = [...declared].filter((h) => !waited.includes(h)).sort();
    const undeclared = waited.filter((h) => codes.has(h) && !declared.has(h)).sort();
    const unknown = waited.filter((h) => !codes.has(h)).sort();
    if (notWaited.length && slice) m.notWaited = notWaited;
    if (undeclared.length) m.undeclared = undeclared;
    if (unknown.length) m.unknown = unknown;
    if (Object.keys(m).length) found[`${module}-${crtc} ${t.id}`] = m;
  }
  return found;
}

test('no SHAKER code belongs to two Tests; a Subtest may have none', () => {
  const owner = new Map();
  for (const t of tests) {
    for (const s of withCode(t.subtests)) {
      const hex = s.hex.toUpperCase();
      assert.ok(!owner.has(hex) || owner.get(hex) === t.id, `${hex}: ${owner.get(hex)} and ${t.id}`);
      owner.set(hex, t.id);
    }
  }
});

for (const module of CSL_MODULES) {
  for (const crtc of CRTC_TYPES) {
    const name = `SHAKER-${module}-${crtc}.CSL`;

    test(`${name}: the head selects CRTC ${crtc}, resets, inserts the disk, sets the key delay, runs SHAKE27${module}, and holds no Test`, () => {
      const { head } = cutTestSlices(moduleCsl(module, crtc), testOfCode(module));
      const has = (re) => head.some((l) => re.test(l));
      // CRTC 1 may be named by its subtype (`1A`).
      assert.ok(has(new RegExp(`^\\s*crtc_select\\s+${crtc}[AB]?\\b`)), 'crtc_select');
      assert.ok(has(/^\s*reset\b/), 'reset');
      assert.ok(has(/^\s*disk_insert\s+'shaker27\.dsk'/i), 'disk_insert');
      assert.ok(has(/^\s*key_delay\b/), 'key_delay');
      assert.ok(has(new RegExp(`^\\s*key_output\\s+'RUN"SHAKE27${module}"`)), 'RUN');
      assert.ok(!has(/^\s*wait_ssm\b/), 'the head waits for a SHAKER code');
    });

    test(`${name}: every waited SHAKER code is in exactly one Test slice`, () => {
      const text = moduleCsl(module, crtc);
      const { slices } = cutTestSlices(text, testOfCode(module));
      const all = slices.flatMap((s) => s.codes);
      const waited = text.split(/\r?\n/).filter((l) => /^\s*wait_ssm\b/.test(l)).length;
      assert.equal(all.length, waited, 'codes left outside the Test slices');
      assert.equal(new Set(all).size, all.length, 'a code is waited for twice');
    });

    test(`${name}: every Test slice renders as a standalone CSL`, () => {
      const { head, slices } = cutTestSlices(moduleCsl(module, crtc), testOfCode(module));
      for (const s of slices) {
        const lines = renderTestSlice(head, s).split('\n');
        assert.match(lines[0], /^csl_version\b/, s.test);
        assert.match(lines[1], /^key_delay\b/, s.test);
        assert.ok(!lines.some((l) => /^\s*c[sl][sl]_load\b/i.test(l)), `${s.test}: csl_load`);
        // The module is already loaded, unless the slice selects a CRTC.
        const runs = lines.findIndex((l) => /RUN"SHAKE27/.test(l));
        const selects = lines.findIndex((l) => /^\s*crtc_select\b/.test(l));
        assert.ok(runs === -1 || (selects !== -1 && selects < runs), `${s.test}: RUN`);
      }
    });
  }
}

// Known disagreements between the CSL corpus and the Test data, each one
// listed code by code. The check below fails when one disappears as well as
// when a new one appears, so this list always matches the corpus.
const B1_ODD_FIELDS_CRTC_0_2 = [
  '00FB', '00FD', '0101', '0103', '0105', '0107', '0109', '010B', '010D', '010F',
  '0112', '0114', '0116', '0118', '011A', '011C', '011E', '0120', '0122', '0124',
  '0127', '0129', '012B', '012D', '012F', '0131', '0133', '0135', '0137', '0139',
  '013C', '013E', '017F', '0181', '0183', '0185', '0187', '0189', '018B', '018D',
  '03E9', '03EB', '03ED', '03EF',
];
const B1_ODD_FIELDS_CRTC_1_3_4 = [
  '00D1', '00D3', '00D5', '00D7', '00D9', '00DB', '00DD', '00DF', '00E1', '00E3',
  '00E6', '00E8', '00EA', '00EC', '00EE', '00F0', '00F2', '00F4', '00F6', '00F8',
  '03E5', '03E7',
];
const CSL_MISMATCHES = [
  { csls: ['B-0', 'B-2'], test: 'B1', notWaited: B1_ODD_FIELDS_CRTC_0_2,
    reason: 'SHAKER shows B1 screens in pairs; the CSL waits only for the second of each pair (…2, K2), lite still saves the first' },
  { csls: ['B-1', 'B-3', 'B-4'], test: 'B1', notWaited: B1_ODD_FIELDS_CRTC_1_3_4,
    reason: 'same as above, for the B1 variant SHAKER runs on CRTC 1, 3 and 4' },
  { csls: ['A-3', 'A-4'], test: 'A2', notWaited: ['03A7'], undeclared: ['0007', '0008'],
    reason: 'the CSL waits for B1/B2 (declared on CRTC 0 only) where the Test data declares B on CRTC 3 and 4' },
  { csls: ['A-2'], test: 'A3', undeclared: ['000E', '0018', '001A', '0031', '0032', '0033', '0034', '0035', '0036'],
    reason: 'the CSL waits for Subtests the Test data does not declare on CRTC 2' },
  { csls: ['A-3', 'A-4'], test: 'AR', undeclared: ['00B4'], reason: 'A2 is declared on CRTC 0–2 only' },
  { csls: ['A-1'], test: 'AP', unknown: ['039C', '039D', '039E', '039F', '03A4'],
    reason: 'codes waited after AP ("spec crt 1") that the Test data does not list' },
  { csls: ['B-0'], test: 'BCOPY', undeclared: ['01D7'], reason: 'C2 is declared on CRTC 1 only' },
  { csls: ['C-0', 'C-1', 'C-3', 'C-4'], test: 'C7', undeclared: ['02BF'], reason: 'A is declared on CRTC 2 only' },
  { csls: ['C-0', 'C-1', 'C-2'], test: 'CE', undeclared: ['02CA'], reason: 'B is declared on CRTC 3 and 4 only' },
  { csls: ['C-0', 'C-1', 'C-3', 'C-4'], test: 'CO', undeclared: ['02D9'], reason: 'E is declared on no CRTC type' },
  { csls: ['E-0', 'E-1', 'E-2', 'E-3', 'E-4'], test: 'E5', noSlice: true,
    reason: 'E5 emits no SHAKER code: the module E CSLs do not run it' },
  { csls: ['E-0', 'E-1', 'E-2', 'E-3', 'E-4'], test: 'E8', noSlice: true,
    reason: 'E8 emits no SHAKER code: the module E CSLs do not run it' },
  { csls: ['E-0', 'E-2'], test: 'E9', noSlice: true,
    reason: 'E9 emits no SHAKER code: the module E CSLs do not run it' },
  { csls: ['E-0', 'E-2'], test: 'E0', noSlice: true,
    reason: 'E0 emits no SHAKER code: the module E CSLs do not run it' },
  { csls: ['E-1', 'E-3', 'E-4'], test: 'EU', noSlice: true,
    reason: 'EU emits no SHAKER code: the module E CSLs do not run it' },
  { csls: ['E-0', 'E-3', 'E-4'], test: 'EV', noSlice: true,
    reason: 'EV emits no SHAKER code: the module E CSLs do not run it' },
  { csls: ['E-0', 'E-2'], test: 'EJ', noSlice: true,
    reason: 'EJ emits no SHAKER code: the module E CSLs do not run it' },
];

// Module D waits by time (`wait N ; <code>`), never with `wait_ssm`: the
// cutter finds no code, hence no Test slice.
const MODULES_WITHOUT_SHAKER_CODES = ['D'];

test('each module CSL has one Test slice per Test it declares, waiting for exactly its codes', () => {
  const expected = {};
  for (const { csls, test: id, reason, ...m } of CSL_MISMATCHES) {
    for (const csl of csls) expected[`${csl} ${id}`] = m;
  }
  const found = {};
  for (const module of CSL_MODULES.filter((m) => !MODULES_WITHOUT_SHAKER_CODES.includes(m))) {
    for (const crtc of CRTC_TYPES) Object.assign(found, cslMismatches(module, crtc));
  }
  assert.deepEqual(found, expected);
});

// `crtc_select` rebuilds the machine, and restoring the Menu snapshot does not
// put back the CRTC 1 revision (1A/1B).
test('a Test slice that selects a CRTC runs its module again, and ends on the CRTC of the head', () => {
  const selecting = [];
  for (const module of CSL_MODULES) {
    for (const crtc of CRTC_TYPES) {
      const { head, slices } = cutTestSlices(moduleCsl(module, crtc), testOfCode(module));
      const selects = (lines) => lines.map((l) => /^\s*crtc_select\s+(\w+)/.exec(l)?.[1]).filter(Boolean);
      for (const { test: id, lines } of slices) {
        if (selects(lines).length === 0) continue;
        selecting.push(`${module}-${crtc} ${id}`);
        let loaded = true;
        for (const l of lines) {
          if (/^\s*crtc_select\b/.test(l)) loaded = false;
          if (l.includes(`RUN"SHAKE27${module}"`)) loaded = true;
          if (/^\s*wait_ssm\b/.test(l)) assert.ok(loaded, `${module}-${crtc} ${id}: ${l} without the module`);
        }
        assert.equal(selects(lines).at(-1), selects(head).at(-1), `${module}-${crtc} ${id}`);
      }
    }
  }
  assert.deepEqual(selecting, ['B-1 BO']);
});

// A screen without a SHAKER code is captured by the CSL itself, under its
// Shakerland name.
test('the screenshots a module CSL names are Subtests without a SHAKER code, on its CRTC type', () => {
  const named = [];
  for (const module of CSL_MODULES) {
    for (const crtc of CRTC_TYPES) {
      for (const [, name] of moduleCsl(module, crtc).matchAll(/^\s*screenshot_name\s+'([^']+)'/gm)) {
        named.push(name);
        const declared = tests.some((t) => t.module === module && t.subtests.some((s) =>
          s.hex === undefined && s.crtcs.includes(crtc) && name === `${t.id}_CRTC${crtc}_${s.subTest}`));
        assert.ok(declared, `SHAKER-${module}-${crtc}.CSL: ${name}`);
      }
    }
  }
  assert.deepEqual(named, ['E7_CRTC2_C', 'E7_CRTC2_D', 'E7_CRTC2_E']);
});

test('module CSLs without SHAKER codes give no Test slice', () => {
  for (const module of MODULES_WITHOUT_SHAKER_CODES) {
    for (const crtc of CRTC_TYPES) {
      const { slices } = cutTestSlices(moduleCsl(module, crtc), testOfCode(module));
      assert.deepEqual(slices, [], `SHAKER-${module}-${crtc}.CSL`);
    }
  }
});
