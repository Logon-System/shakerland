// Run engine: owns one Run at a time. A Run plays selected Tests on selected
// CRTC types through a lite, one Test slice at a time from the module's Menu
// snapshot, and stores each screenshot lite reports under its Shakerland name
// in the Run's folder (PictureBank/amspirit/<version>/, flat).
//
// Progress events (published in order, replayed to late subscribers):
//   { type: 'run-started', run, tests, crtcs }
//   { type: 'skipped', test, crtc }                 Test does not declare the CRTC type
//   { type: 'step', step: 'menu-snapshot', module, crtc }
//   { type: 'test-started', test, crtc }
//   { type: 'screenshot', test, subtest, crtc, code, file }   file: name in the Run folder
//   { type: 'test-ended', test, crtc, screenshots }
//   { type: 'run-ended', run, status: 'done' | 'failed', message? }

const fs = require('fs');
const path = require('path');
const { cutTestSlices, renderTestSlice } = require('./test-slices');
const { openLite } = require('./lite-session');
const { runNameError } = require('./run-paths');

const CRTC_TYPES = [0, 1, 2, 3, 4];
const DISK_INSERT = /^\s*disk_insert\b/i;

// A request /run cannot run: the HTTP layer answers 400 with its message.
class RunRequestError extends Error {
  constructor(message) {
    super(message);
    this.status = 400;
  }
}

const screenshotName = (test, crtc, subtest) => `${test}_CRTC${crtc}_${subtest}.png`;

// The work of a Run, checked up front: one group per module × CRTC type that
// has Tests to play, each with its head and the Test slices to play, plus
// the Test/CRTC combinations skipped because the Test does not declare them.
function planRun({ testData, cslDir, testIds, crtcs }) {
  if (!Array.isArray(testIds) || testIds.length === 0 || !testIds.every((t) => typeof t === 'string')) {
    throw new RunRequestError('pick at least one Test');
  }
  if (!Array.isArray(crtcs) || crtcs.length === 0 || !crtcs.every((c) => CRTC_TYPES.includes(c))) {
    throw new RunRequestError(`CRTC types are among ${CRTC_TYPES.join(', ')}`);
  }
  const byId = new Map(testData.map((t) => [t.id, t]));
  const unknown = testIds.filter((id) => !byId.has(id));
  if (unknown.length) throw new RunRequestError(`unknown Test: ${unknown.join(', ')}`);

  const picked = new Set(testIds);
  const selected = testData.filter((t) => picked.has(t.id)); // Test data order
  const modules = [...new Set(selected.map((t) => t.module))];
  const crtcOrder = CRTC_TYPES.filter((c) => crtcs.includes(c));

  const groups = [];
  const skipped = [];
  for (const module of modules) {
    const testOfCode = new Map();
    for (const t of testData.filter((x) => x.module === module)) {
      for (const s of t.subtests) testOfCode.set(s.hex.toUpperCase(), t.id);
    }
    for (const crtc of crtcOrder) {
      const tests = [];
      for (const t of selected.filter((x) => x.module === module)) {
        const subtests = t.subtests.filter((s) => s.crtcs.includes(crtc));
        if (subtests.length === 0) skipped.push({ test: t.id, crtc });
        else tests.push({ test: t, subtests });
      }
      if (tests.length === 0) continue;

      const cslName = `SHAKER-${module}-${crtc}.CSL`;
      const cut = cutTestSlices(fs.readFileSync(path.join(cslDir, `MODULE_${module}`, cslName), 'utf8'), testOfCode);
      const slices = tests.map(({ test, subtests }) => {
        const slice = cut.slices.find((s) => s.test === test.id);
        if (!slice) throw new RunRequestError(`Test ${test.id} has no Test slice in ${cslName}: it cannot run alone on CRTC ${crtc}`);
        return {
          test: test.id,
          csl: renderTestSlice(cut.head, slice),
          subtestOfCode: new Map(subtests.map((s) => [s.hex.toUpperCase(), s.subTest])),
        };
      });
      groups.push({ module, crtc, head: cut.head, slices });
    }
  }
  return { groups, skipped, tests: selected.map((t) => t.id), crtcs: crtcOrder };
}

// The head played through the API: the disk is inserted with POST /api/media
// beforehand, since a script sent through the API cannot read local files.
function menuCsl(head) {
  return [...head.filter((l) => !DISK_INSERT.test(l)), ''].join('\n');
}

// Options: picturesDir, testData (data/tests.json), cslDir, dskPath,
// settleMs (how long to wait, once a slice has stopped, for screenshots
// lite reported but not yet delivered), liteOptions (for a launched lite:
// startTimeoutMs, quitTimeoutMs).
function createRunEngine({ picturesDir, testData, cslDir, dskPath, settleMs = 2000, liteOptions = {} }) {
  let history = [];
  const subscribers = new Set();

  const publish = (event) => {
    history.push(event);
    for (const fn of subscribers) fn(event);
  };

  async function play(plan, name, runDir, target) {
    let session = null;
    let closeEvents = () => {};
    let ended = { status: 'done' };
    try {
      session = await openLite(target, liteOptions);
      const lite = session.client;
      const dsk = fs.readFileSync(dskPath);
      const dskName = path.basename(dskPath);

      let onShot = () => {};
      closeEvents = await lite.onScreenshots((shot) => onShot(shot));

      for (const { module, crtc, head, slices } of plan.groups) {
        publish({ type: 'step', step: 'menu-snapshot', module, crtc });
        await lite.insertDisk(dsk, dskName);
        await lite.playScript(menuCsl(head));
        await lite.pause();
        const menuSnapshot = await lite.takeSnapshot();

        for (const slice of slices) {
          publish({ type: 'test-started', test: slice.test, crtc });
          const received = new Set();
          let shotError = null;
          let allIn = () => {};
          onShot = (shot) => {
            const subtest = slice.subtestOfCode.get(shot.code);
            if (!subtest) return;
            const file = screenshotName(slice.test, crtc, subtest);
            try {
              fs.copyFileSync(shot.file, path.join(runDir, file));
            } catch (e) {
              shotError = new Error(`cannot copy lite's screenshot ${shot.file}: ${e.message}`);
              return;
            }
            received.add(shot.code);
            publish({ type: 'screenshot', test: slice.test, subtest, crtc, code: shot.code, file });
            if (received.size === slice.subtestOfCode.size) allIn();
          };
          const allReceived = new Promise((resolve) => { allIn = resolve; });

          await lite.insertDisk(dsk, dskName);
          await lite.restoreSnapshot(menuSnapshot);
          await lite.resume();
          await lite.playScript(slice.csl);
          if (received.size < slice.subtestOfCode.size) {
            await Promise.race([allReceived, new Promise((resolve) => setTimeout(resolve, settleMs))]);
          }
          onShot = () => {};
          if (shotError) throw shotError;
          publish({ type: 'test-ended', test: slice.test, crtc, screenshots: received.size });
        }
      }
    } catch (e) {
      ended = { status: 'failed', message: session ? await session.explain(e) : e.message };
    }
    closeEvents();
    // A launched lite is quit before the Run is said to end.
    if (session) await session.close().catch(() => {});
    publish({ type: 'run-ended', run: name, ...ended });
  }

  return {
    // Checks the request and starts the Run; throws RunRequestError if it
    // cannot run. `target`: one of the configured lite targets.
    start({ name, tests, crtcs, target }) {
      const nameError = runNameError(picturesDir, name);
      if (nameError) throw new RunRequestError(nameError);
      const plan = planRun({ testData, cslDir, testIds: tests, crtcs });
      const runDir = path.join(picturesDir, name);
      fs.mkdirSync(runDir, { recursive: true });

      history = [];
      publish({ type: 'run-started', run: name, tests: plan.tests, crtcs: plan.crtcs });
      for (const s of plan.skipped) publish({ type: 'skipped', ...s });
      play(plan, name, runDir, target);
      return { run: name };
    },

    // fn(event) for each progress event, starting with those of the current
    // (or last) Run. Returns the function that unsubscribes.
    subscribe(fn) {
      for (const e of history) fn(e);
      subscribers.add(fn);
      return () => subscribers.delete(fn);
    },
  };
}

module.exports = { createRunEngine, planRun, RunRequestError };
