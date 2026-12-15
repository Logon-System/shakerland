// The CPC model of a Menu snapshot: lite (1.17+) refuses a CRTC type the
// current model cannot carry, so the head a Run plays selects the model before
// the CRTC type: a 6128+ for CRTC 3, a 6128 for the others.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const { createRunEngine } = require('../lib/run-engine');
const { startFakeLite } = require('./fake-lite');

const realTests = require(path.join(__dirname, '..', 'data', 'tests.json'));
const CSL_DIR = path.join(__dirname, '..', 'public', 'Shaker_CSL');

async function playRun({ tests, crtcs }) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'shakerland-cpc-model-'));
  const bank = path.join(root, 'PictureBank');
  fs.mkdirSync(bank);
  const dskPath = path.join(root, 'shaker27.dsk');
  fs.writeFileSync(dskPath, 'fake disk');
  const lite = await startFakeLite({ dir: path.join(root, 'lite') });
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
    return { events, lite };
  } finally {
    await lite.close();
    fs.rmSync(root, { recursive: true, force: true });
  }
}

test('a Run on CRTC 3 then CRTC 4 takes each Menu snapshot on a model that carries the CRTC type', async () => {
  const { events } = await playRun({ tests: ['B1'], crtcs: [3, 4] });
  assert.deepEqual(events.at(-1), { type: 'run-ended', run: 'amspirit/dev', status: 'done' });
  const crtcsShot = new Set(events.filter((e) => e.type === 'screenshot').map((e) => e.crtc));
  assert.deepEqual([...crtcsShot], [3, 4]);
});
