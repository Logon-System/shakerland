// Module E: a Run stores each screenshot under its Shakerland name, as cpcse
// 0.17.0 names them; E5, whose Subtests have no SHAKER code, has no Test
// slice in the module E CSLs and is skipped, without failing the Run.

const test = require('node:test');
const assert = require('node:assert/strict');

const { playRun } = require('./play-run');

const MODULE_E = ['E1', 'E2', 'E3', 'E4', 'E5', 'E6', 'E7'];

// cpcse 0.17.0's module E files, measured codes, all CRTC types.
const MODULE_E_FILES = [
  'E1_CRTC0_A.png', 'E1_CRTC0_B.png', 'E1_CRTC0_C.png', 'E1_CRTC0_D.png',
  'E1_CRTC1_A.png', 'E1_CRTC1_B.png', 'E1_CRTC1_C.png', 'E1_CRTC1_D.png',
  'E1_CRTC2_A.png', 'E1_CRTC2_B.png', 'E1_CRTC2_C.png', 'E1_CRTC2_D.png',
  'E1_CRTC3_A.png', 'E1_CRTC3_B.png', 'E1_CRTC3_C.png', 'E1_CRTC3_D.png',
  'E1_CRTC4_A.png', 'E1_CRTC4_B.png', 'E1_CRTC4_C.png', 'E1_CRTC4_D.png',
  'E2_CRTC1_A.png', 'E2_CRTC1_B.png', 'E2_CRTC1_C.png',
  'E3_CRTC0_A.png', 'E3_CRTC0_B.png', 'E3_CRTC0_C.png',
  'E4_CRTC3_A.png', 'E4_CRTC4_A.png',
  'E6_CRTC0_A.png', 'E6_CRTC0_B.png', 'E6_CRTC0_C.png', 'E6_CRTC0_D.png',
  'E7_CRTC2_A.png', 'E7_CRTC2_B.png',
];

test('a Run of module E stores each screenshot under its Shakerland name and skips E5 for lack of a Test slice', async () => {
  const { events, shots, files, report } = await playRun({ tests: MODULE_E, crtcs: [0, 1, 2, 3, 4] });
  assert.equal(events.at(-1).status, 'done', events.at(-1).message);

  assert.deepEqual(files, MODULE_E_FILES);
  assert.ok(shots.every((e) => e.comparison.status !== 'unexpected-code' && e.comparison.status !== 'unknown-code'));
  assert.equal(shots.find((e) => e.code === '0406' && e.crtc === 3).file, 'E4_CRTC3_A.png');
  assert.equal(shots.find((e) => e.code === '040C').file, 'E7_CRTC2_B.png');

  const e5 = events.filter((e) => e.type === 'skipped' && e.test === 'E5');
  assert.deepEqual(e5.map((e) => [e.crtc, e.reason]), [0, 1, 2, 3, 4].map((c) => [c, `no Test slice in SHAKER-E-${c}.CSL`]));

  assert.deepEqual(report.screenshots.map((e) => e.file).sort(), MODULE_E_FILES);
  assert.ok(report.screenshots.every((e) => e.status !== 'missing'));
});
