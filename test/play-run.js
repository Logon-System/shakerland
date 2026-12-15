// Plays one Run on a fresh Run engine and fake lite (attached), in a scratch
// PictureBank, with the real module CSLs; for the tests of the Run engine.
//
// Options: tests, crtcs (the Run's), testData (default: data/tests.json),
// references (names of the screenshots the Reference, amspirit/0.953, has in
// the local PictureBank: 1×1 black PNGs), timing (the engine's perWaitSsmMs,
// floorMs, settleMs), playCodes (the fake lite's).
// Returns { events, shots (the screenshot events), files (the Run folder's
// PNG files, sorted), report (its run-report.json), lite (the fake lite, closed:
// what it was sent) }.

const fs = require('fs');
const os = require('os');
const path = require('path');
const { PNG } = require('pngjs');

const { createRunEngine } = require('../lib/run-engine');
const { startFakeLite } = require('./fake-lite');

const realTests = require(path.join(__dirname, '..', 'data', 'tests.json'));
const CSL_DIR = path.join(__dirname, '..', 'public', 'Shaker_CSL');

async function playRun({ tests, crtcs, testData = realTests, references = [], timing = {}, playCodes }) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'shakerland-run-'));
  const bank = path.join(root, 'PictureBank');
  const referenceDir = path.join(bank, 'amspirit', '0.953');
  fs.mkdirSync(referenceDir, { recursive: true });
  for (const name of references) fs.writeFileSync(path.join(referenceDir, name), PNG.sync.write(new PNG({ width: 1, height: 1 })));
  const dskPath = path.join(root, 'shaker27.dsk');
  fs.writeFileSync(dskPath, 'fake disk');
  const lite = await startFakeLite({ dir: path.join(root, 'lite'), playCodes });
  try {
    const engine = createRunEngine({ picturesDir: bank, testData, archs: [{ id: 'amspirit', version: '0.953', isEmulator: true }], cslDir: CSL_DIR, dskPath, menuSnapshotDir: path.join(root, 'menu-snapshots'), settleMs: 200, ...timing });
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
    const reportFile = path.join(runDir, 'run-report.json');
    return {
      events,
      shots: events.filter((e) => e.type === 'screenshot'),
      files: fs.existsSync(runDir) ? fs.readdirSync(runDir).filter((f) => f.endsWith('.png')).sort() : [],
      report: fs.existsSync(reportFile) ? JSON.parse(fs.readFileSync(reportFile, 'utf8')) : null,
      lite,
    };
  } finally {
    await lite.close();
    fs.rmSync(root, { recursive: true, force: true });
  }
}

module.exports = { playRun, realTests };
