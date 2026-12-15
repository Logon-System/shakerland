// Subtests with a subfolder (Test B1): a Run stores and reports each screenshot
// under its Shakerland name, which includes the subfolder
// (<Test>_CRTC<X>_<subfolder>_<Subtest>), as the Dataset names it.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const { PNG } = require('pngjs');
const { createRunEngine } = require('../lib/run-engine');
const { startFakeLite } = require('./fake-lite');

const realTests = require(path.join(__dirname, '..', 'data', 'tests.json'));
const CSL_DIR = path.join(__dirname, '..', 'public', 'Shaker_CSL');

// Plays one Run on a fresh engine and fake lite; returns its screenshot
// events, the Run folder's PNG files and its report. references: names of
// the screenshots the Reference (amspirit/0.953) has, in the local PictureBank.
async function playRun({ tests, crtcs }, { playCodes, references = [] } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'shakerland-subfolder-'));
  const bank = path.join(root, 'PictureBank');
  fs.mkdirSync(bank);
  const referenceDir = path.join(bank, 'amspirit', '0.953');
  fs.mkdirSync(referenceDir, { recursive: true });
  for (const name of references) fs.writeFileSync(path.join(referenceDir, name), PNG.sync.write(new PNG({ width: 1, height: 1 })));
  const dskPath = path.join(root, 'shaker27.dsk');
  fs.writeFileSync(dskPath, 'fake disk');
  const lite = await startFakeLite({ dir: path.join(root, 'lite'), playCodes });
  try {
    const engine = createRunEngine({ picturesDir: bank, testData: realTests, archs: [{ id: 'amspirit', version: '0.953', isEmulator: true }], cslDir: CSL_DIR, dskPath, menuSnapshotDir: path.join(root, 'menu-snapshots'), settleMs: 200 });
    const events = [];
    const ended = new Promise((resolve) => {
      engine.subscribe((e) => {
        events.push(e);
        if (e.type === 'run-ended') resolve();
      });
    });
    engine.start({ name: 'amspirit/dev', reference: 'amspirit/0.953', tests, crtcs, target: { id: 'attached', kind: 'attached', url: lite.url } });
    await ended;
    const runDir = path.join(bank, 'amspirit', 'dev');
    return {
      events,
      shots: events.filter((e) => e.type === 'screenshot'),
      files: fs.readdirSync(runDir).filter((f) => f.endsWith('.png')).sort(),
      report: JSON.parse(fs.readFileSync(path.join(runDir, 'run-report.json'), 'utf8')),
    };
  } finally {
    await lite.close();
    fs.rmSync(root, { recursive: true, force: true });
  }
}

// The CSL waits for one code in two of B1; SHAKER shows every screen of the
// Test: the fake lite plays them all, in Test data order.
const b1OnCrtc0 = realTests.find((t) => t.id === 'B1').subtests.filter((s) => s.crtcs.includes(0)).map((s) => s.hex);
const playsAllOfB1 = (codes) => (codes.includes('00FA') ? b1OnCrtc0 : codes);

test('a Run of B1 on CRTC 0 stores each screenshot under its name with its subfolder, none overwritten', async () => {
  const { events, shots, files, report } = await playRun({ tests: ['B1'], crtcs: [0] }, { playCodes: playsAllOfB1 });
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
  const { shots } = await playRun({ tests: ['B1'], crtcs: [0] }, { playCodes: playsAllOfB1, references: ['B1_CRTC0_R9E57-P-EVEN_K1.png'] });
  const k1 = shots.find((e) => e.code === '03EF');
  assert.notEqual(k1.comparison.status, 'missing-reference');
  assert.equal(k1.comparison.reference.name, 'B1_CRTC0_R9E57-P-EVEN_K1.png');
  assert.equal(shots.find((e) => e.code === '03EB').comparison.status, 'missing-reference', 'R9E6-P-EVEN K1 has no Reference screenshot');
});
