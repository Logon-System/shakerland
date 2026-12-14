// Menu-state dependencies: a Test may declare, in the Test data, the Tests of
// its module that must run before it (`after`). The data check refuses a bad
// `after`; a Run plays the listed Test slices first, from the same Menu
// snapshot, and keeps their screenshots.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const { afterErrors } = require('../lib/test-order');
const { createRunEngine } = require('../lib/run-engine');
const { startFakeLite } = require('./fake-lite');

const realTests = require(path.join(__dirname, '..', 'data', 'tests.json'));

const t = (id, module, after) => ({ module, id, name: id, subtests: [], ...(after ? { after } : {}) });

test('the data check accepts Tests whose after names earlier-run Tests of their module', () => {
  assert.deepEqual(afterErrors([t('B1', 'B'), t('B2', 'B', ['B1']), t('B9', 'B', ['B2', 'B1'])]), []);
});

test('the data check refuses an after entry naming an unknown Test', () => {
  const errors = afterErrors([t('B1', 'B'), t('B9', 'B', ['B8'])]);
  assert.equal(errors.length, 1);
  assert.match(errors[0], /B9.*unknown Test B8/);
});

test('the data check refuses an after entry naming a Test of another module', () => {
  const errors = afterErrors([t('A1', 'A'), t('B9', 'B', ['A1'])]);
  assert.equal(errors.length, 1);
  assert.match(errors[0], /B9.*A1.*module A/);
});

test('the data check refuses after entries that form a cycle', () => {
  for (const data of [
    [t('B1', 'B', ['B1'])],
    [t('B1', 'B', ['B9']), t('B9', 'B', ['B1'])],
    [t('B1', 'B', ['B2']), t('B2', 'B', ['B9']), t('B9', 'B', ['B1']), t('B4', 'B', ['B1'])],
  ]) {
    const errors = afterErrors(data);
    assert.ok(errors.some((e) => /cycle/.test(e)), JSON.stringify(errors));
  }
});

test('the data check refuses an after that is not a list of Test ids', () => {
  assert.equal(afterErrors([t('B1', 'B'), t('B9', 'B', 'B1')]).length, 1);
  assert.equal(afterErrors([t('B1', 'B'), t('B9', 'B', [1])]).length, 1);
});

// ---- A Run with dependencies, against the fake lite ----

const CSL_DIR = path.join(__dirname, '..', 'public', 'Shaker_CSL');

// Plays one Run on a fresh engine and fake lite; returns the events and the
// Run folder's files. timing: the engine's perWaitSsmMs, floorMs, settleMs;
// playCodes: the fake lite's.
async function playRun(testData, { tests, crtcs }, { timing = {}, playCodes } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'shakerland-after-'));
  const bank = path.join(root, 'PictureBank');
  fs.mkdirSync(bank);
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
    return { events, files: fs.readdirSync(path.join(bank, 'amspirit', 'dev')).filter((f) => f.endsWith('.png')).sort(), lite };
  } finally {
    await lite.close();
    fs.rmSync(root, { recursive: true, force: true });
  }
}

const withAfter = (deps) => realTests.map((x) => (deps[x.id] ? { ...x, after: deps[x.id] } : x));

const summary = (events) => events
  .filter((e) => ['test-started', 'screenshot', 'test-ended', 'run-ended'].includes(e.type))
  .map((e) => (e.type === 'screenshot' ? `screenshot ${e.test} ${e.file}` : `${e.type} ${e.test || e.status}`));

test('a Run of a Test with after plays the listed Test slices first and stores their screenshots too', async () => {
  const { events, files } = await playRun(withAfter({ A2: ['A1'] }), { tests: ['A2'], crtcs: [0] });
  assert.deepEqual(summary(events), [
    'test-started A2',
    'screenshot A1 A1_CRTC0_A.png', 'screenshot A1 A1_CRTC0_B.png', 'screenshot A1 A1_CRTC0_C.png',
    'screenshot A1 A1_CRTC0_D.png', 'screenshot A1 A1_CRTC0_E.png',
    'screenshot A2 A2_CRTC0_A.png', 'screenshot A2 A2_CRTC0_B1.png', 'screenshot A2 A2_CRTC0_B2.png',
    'screenshot A2 A2_CRTC0_C.png', 'screenshot A2 A2_CRTC0_D.png',
    'test-ended A2',
    'run-ended done',
  ]);
  assert.deepEqual(files, [
    'A1_CRTC0_A.png', 'A1_CRTC0_B.png', 'A1_CRTC0_C.png', 'A1_CRTC0_D.png', 'A1_CRTC0_E.png',
    'A2_CRTC0_A.png', 'A2_CRTC0_B1.png', 'A2_CRTC0_B2.png', 'A2_CRTC0_C.png', 'A2_CRTC0_D.png',
  ]);
});

test('dependencies of dependencies run first, each once, from a single Menu snapshot restore', async () => {
  const { events, lite } = await playRun(withAfter({ A3: ['A2', 'A1'], A2: ['A1'] }), { tests: ['A3'], crtcs: [2] });
  const order = [...new Set(events.filter((e) => e.type === 'screenshot').map((e) => e.test))];
  assert.deepEqual(order, ['A1', 'A2', 'A3']);
  const shots = events.filter((e) => e.type === 'screenshot');
  assert.equal(new Set(shots.map((e) => e.file)).size, shots.length, 'no screenshot twice');
  assert.equal(lite.media.filter((m) => m.name.endsWith('.sna')).length, 1, 'one Menu snapshot restore for the Test');
  assert.equal(events.at(-1).status, 'done');
});

test('a Test slice\'s time budget is the sum of its parts\': a slow dependency does not stop it', async () => {
  // A1 and A2 wait for 5 codes each: 500 ms each, 1000 ms for the slice.
  const slowA1 = (codes) => (codes.includes('0001') ? [{ sleepMs: 700 }, ...codes] : codes);
  const { events } = await playRun(withAfter({ A2: ['A1'] }), { tests: ['A2'], crtcs: [0] },
    { timing: { perWaitSsmMs: 100, floorMs: 300, settleMs: 100 }, playCodes: slowA1 });
  const ended = events.find((e) => e.type === 'test-ended');
  assert.equal(ended.timedOut, false);
  assert.equal(ended.screenshots, 10);
  assert.equal(events.at(-1).status, 'done');
});
