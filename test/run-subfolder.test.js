// Subtests with a subfolder (Test B1): a Run stores and reports each screenshot
// under its Shakerland name, which includes the subfolder
// (<Test>_CRTC<X>_<subfolder>_<Subtest>), as the Dataset names it.

const test = require('node:test');
const assert = require('node:assert/strict');

const { playRun, realTests } = require('./play-run');

// The CSL waits for one code in two of B1; SHAKER shows every screen of the
// Test: the fake lite plays them all, in Test data order.
const b1OnCrtc0 = realTests.find((t) => t.id === 'B1').subtests.filter((s) => s.crtcs.includes(0)).map((s) => s.hex);
const playsAllOfB1 = (codes) => (codes.includes('00FA') ? b1OnCrtc0 : codes);

test('a Run of B1 on CRTC 0 stores each screenshot under its name with its subfolder, none overwritten', async () => {
  const { events, shots, files, report } = await playRun({ tests: ['B1'], crtcs: [0], playCodes: playsAllOfB1 });
  assert.equal(events.at(-1).status, 'done');

  // CRTC 0 runs 4 subfolders of 23 screens (SETTINGS, A1…J2, K1, K2).
  assert.equal(shots.length, 92);
  assert.equal(files.length, 92);
  assert.ok(files.includes('B1_CRTC0_R9E57-P-EVEN_K1.png'));
  assert.ok(files.includes('B1_CRTC0_R9E6-P-ODD_SETTINGS.png'));
  assert.ok(files.every((f) => /^B1_CRTC0_R9E(6|57)-P-(ODD|EVEN)_[A-Z0-9]+\.png$/.test(f)), files.join(' '));

  const k1 = shots.find((e) => e.code === '03EF');
  assert.equal(k1.file, 'B1_CRTC0_R9E57-P-EVEN_K1.png');
  assert.equal(k1.subtest, 'R9E57-P-EVEN_K1');

  assert.equal(report.screenshots.length, 92);
  assert.deepEqual(report.screenshots.map((e) => e.file).sort(), files);
  assert.ok(report.screenshots.every((e) => e.status !== 'missing'));
});

test('a B1 screenshot is compared to the Reference screenshot of the same name, subfolder included', async () => {
  const { shots } = await playRun({ tests: ['B1'], crtcs: [0], playCodes: playsAllOfB1, references: ['B1_CRTC0_R9E57-P-EVEN_K1.png'] });
  const k1 = shots.find((e) => e.code === '03EF');
  assert.notEqual(k1.comparison.status, 'missing-reference');
  assert.equal(k1.comparison.reference.name, 'B1_CRTC0_R9E57-P-EVEN_K1.png');
  assert.equal(shots.find((e) => e.code === '03EB').comparison.status, 'missing-reference', 'R9E6-P-EVEN K1 has no Reference screenshot');
});
