// Run engine: owns one Run at a time. A Run plays selected Tests on selected
// CRTC types through a lite, one Test slice at a time from the module's Menu
// snapshot, and stores each screenshot lite reports under its Shakerland name
// in the Run's folder (PictureBank/amspirit/<version>/, flat).
//
// Progress events (published in order, replayed to late subscribers):
//   { type: 'run-started', run, reference, tests, crtcs }
//   { type: 'skipped', test, crtc }                 Test does not declare the CRTC type
//   { type: 'step', step: 'menu-snapshot', module, crtc }
//   { type: 'test-started', test, crtc }
//   { type: 'screenshot', test, subtest, crtc, code, file, comparison }
//         file: name in the Run folder; comparison: to the Reference, as in
//         the report (lib/reference.js compareToReference)
//   { type: 'test-ended', test, crtc, screenshots }
//   { type: 'run-ended', run, status: 'done' | 'failed', message? }

const fs = require('fs');
const path = require('path');
const { cutTestSlices, renderTestSlice } = require('./test-slices');
const { createLiteClient } = require('./lite-client');
const { runNameError } = require('./run-paths');
const { findReference, createReferenceLookup, compareToReference } = require('./reference');
const { createRunReport } = require('./run-report');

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

// Options: picturesDir, testData (data/tests.json), archs (data/archs.json,
// where the Reference is picked), cslDir, dskPath, settleMs (how long to
// wait, once a slice has stopped, for screenshots lite reported but not yet
// delivered), referenceLookup (where Reference screenshots are found; the
// local PictureBank by default).
function createRunEngine({
  picturesDir, testData, archs, cslDir, dskPath, settleMs = 2000,
  referenceLookup = createReferenceLookup({ picturesDir }),
}) {
  let history = [];
  const subscribers = new Set();

  const publish = (event) => {
    history.push(event);
    for (const fn of subscribers) fn(event);
  };

  async function play(plan, name, runDir, target, reference, report) {
    const lite = createLiteClient(target.url);
    let closeEvents = () => {};
    try {
      report.setLite(await lite.waitReady());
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
          // One screenshot at a time, in the order lite reports them: each
          // is stored, compared, written to the report, then published.
          const store = async (shot) => {
            const subtest = slice.subtestOfCode.get(shot.code);
            if (!subtest || shotError) return;
            const file = screenshotName(slice.test, crtc, subtest);
            const stored = path.join(runDir, file);
            try {
              fs.copyFileSync(shot.file, stored);
            } catch (e) {
              shotError = new Error(`cannot copy lite's screenshot ${shot.file}: ${e.message}`);
              return;
            }
            received.add(shot.code);
            const comparison = await compareToReference(referenceLookup, reference, stored, file);
            report.record(file, comparison);
            publish({ type: 'screenshot', test: slice.test, subtest, crtc, code: shot.code, file, comparison });
            if (received.size === slice.subtestOfCode.size) allIn();
          };
          let stored = Promise.resolve();
          onShot = (shot) => { stored = stored.then(() => store(shot)); };
          const allReceived = new Promise((resolve) => { allIn = resolve; });

          await lite.insertDisk(dsk, dskName);
          await lite.restoreSnapshot(menuSnapshot);
          await lite.resume();
          await lite.playScript(slice.csl);
          if (received.size < slice.subtestOfCode.size) {
            await Promise.race([allReceived, new Promise((resolve) => setTimeout(resolve, settleMs))]);
          }
          onShot = () => {};
          await stored;
          if (shotError) throw shotError;
          publish({ type: 'test-ended', test: slice.test, crtc, screenshots: received.size });
        }
      }
      report.end('done');
      publish({ type: 'run-ended', run: name, status: 'done' });
    } catch (e) {
      report.end('failed', e.message);
      publish({ type: 'run-ended', run: name, status: 'failed', message: e.message });
    } finally {
      closeEvents();
    }
  }

  return {
    // Checks the request and starts the Run; throws RunRequestError if it
    // cannot run. `target`: one of the configured lite targets.
    start({ name, tests, crtcs, target, reference: referenceId }) {
      const nameError = runNameError(picturesDir, name);
      if (nameError) throw new RunRequestError(nameError);
      const reference = findReference(archs, referenceId);
      if (!reference) throw new RunRequestError('pick the Reference among the Arch versions of the arch list');
      if (!target || target.kind !== 'attached') throw new RunRequestError('only an attached lite can run Tests');
      const plan = planRun({ testData, cslDir, testIds: tests, crtcs });
      const runDir = path.join(picturesDir, name);
      fs.mkdirSync(runDir, { recursive: true });

      const expected = plan.groups.flatMap(({ crtc, slices }) => slices.flatMap((slice) =>
        [...slice.subtestOfCode.values()].map((subtest) =>
          ({ test: slice.test, subtest, crtc, file: screenshotName(slice.test, crtc, subtest) }))));
      const report = createRunReport({ runDir, run: name, reference: reference.id, expected });

      history = [];
      publish({ type: 'run-started', run: name, reference: reference.id, tests: plan.tests, crtcs: plan.crtcs });
      for (const s of plan.skipped) publish({ type: 'skipped', ...s });
      play(plan, name, runDir, target, reference, report);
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
