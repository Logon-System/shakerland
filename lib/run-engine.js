// Run engine: owns one Run at a time. A Run plays selected Tests on selected
// CRTC types through a lite, one Test slice at a time from the module's Menu
// snapshot, and stores each screenshot lite reports under its Shakerland name
// in the Run's folder (PictureBank/amspirit/<version>/, flat). A Test with
// menu-state dependencies (`after` in the Test data) plays their Test slices
// first, from the same Menu snapshot restore; their screenshots are stored
// too, and reported with their own Test.
//
// Progress events (published in order, replayed to late subscribers):
//   { type: 'run-started', run, reference, tests, crtcs }
//   { type: 'skipped', test, crtc }                 Test does not declare the CRTC type
//   { type: 'step', step: 'menu-snapshot', module, crtc }   Menu snapshot not in the cache: taken now
//   { type: 'test-started', test, crtc }
//   { type: 'screenshot', test, subtest, crtc, code, file, comparison }
//         file: name in the Run folder; test: the started Test or one it runs
//         after; comparison: to the Reference, as in the report
//         (lib/reference.js compareToReference)
//   { type: 'test-ended', test, crtc, screenshots }  screenshots: dependencies' included
//   { type: 'run-ended', run, status: 'done' | 'failed', message? }

const fs = require('fs');
const path = require('path');
const { cutTestSlices, renderTestSlice } = require('./test-slices');
const { openLite } = require('./lite-session');
const { runNameError } = require('./run-paths');
const { createMenuSnapshotCache, liteIdentity, diskHash } = require('./menu-snapshots');
const { dependenciesOf } = require('./test-order');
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
      const part = (t, subtests) => {
        const slice = cut.slices.find((s) => s.test === t.id);
        if (!slice) throw new RunRequestError(`Test ${t.id} has no Test slice in ${cslName}: it cannot run alone on CRTC ${crtc}`);
        return {
          test: t.id,
          csl: renderTestSlice(cut.head, slice),
          subtestOfCode: new Map(subtests.map((s) => [s.hex.toUpperCase(), s.subTest])),
        };
      };
      // Each Test plays after the Tests it depends on (`after`), from one
      // Menu snapshot restore; a dependency with no screen on this CRTC
      // type has no Test slice to play.
      const slices = tests.map(({ test, subtests }) => {
        let deps;
        try {
          deps = dependenciesOf(testData, test.id).map((id) => byId.get(id));
        } catch (e) {
          throw new RunRequestError(e.message);
        }
        const parts = deps
          .map((d) => [d, d.subtests.filter((s) => s.crtcs.includes(crtc))])
          .filter(([, subs]) => subs.length > 0)
          .map(([d, subs]) => part(d, subs));
        return { test: test.id, parts: [...parts, part(test, subtests)] };
      });
      groups.push({ module, crtc, head: cut.head, slices });
    }
  }
  return { groups, skipped, tests: selected.map((t) => t.id), crtcs: crtcOrder };
}

// The screenshots a Run expects, in Run order, once each (a Test both picked
// and a dependency of another plays twice; its screenshots are the same files).
function expectedScreenshots(plan) {
  const byFile = new Map();
  for (const { crtc, slices } of plan.groups) {
    for (const slice of slices) {
      for (const part of slice.parts) {
        for (const subtest of part.subtestOfCode.values()) {
          const file = screenshotName(part.test, crtc, subtest);
          if (!byFile.has(file)) byFile.set(file, { test: part.test, subtest, crtc, file });
        }
      }
    }
  }
  return [...byFile.values()];
}

// The head played through the API: the disk is inserted with POST /api/media
// beforehand, since a script sent through the API cannot read local files.
function menuCsl(head) {
  return [...head.filter((l) => !DISK_INSERT.test(l)), ''].join('\n');
}

// Options: picturesDir, testData (data/tests.json), archs (data/archs.json,
// where the Reference is picked), cslDir, dskPath, menuSnapshotDir (the Menu
// snapshot cache), settleMs (how long to wait, once a slice has stopped, for
// screenshots lite reported but not yet delivered), referenceLookup (where
// Reference screenshots are found; the local PictureBank by default),
// liteOptions (for a launched lite: startTimeoutMs, quitTimeoutMs).
function createRunEngine({
  picturesDir, testData, archs, cslDir, dskPath, menuSnapshotDir, settleMs = 2000,
  referenceLookup = createReferenceLookup({ picturesDir }), liteOptions = {},
}) {
  const menuSnapshots = createMenuSnapshotCache(menuSnapshotDir);
  let history = [];
  const subscribers = new Set();

  const publish = (event) => {
    history.push(event);
    for (const fn of subscribers) fn(event);
  };

  async function play(plan, name, runDir, target, reference, report) {
    let session = null;
    let closeEvents = () => {};
    let ended = { status: 'done' };
    try {
      session = await openLite(target, liteOptions);
      const lite = session.client;
      const { ping } = session;
      report.setLite(ping);
      const dsk = fs.readFileSync(dskPath);
      const build = { liteIdentity: liteIdentity({ ...target, identity: session.identity }, ping), diskHash: diskHash(dsk) };
      const dskName = path.basename(dskPath);

      let onShot = () => {};
      closeEvents = await lite.onScreenshots((shot) => onShot(shot));

      for (const { module, crtc, head, slices } of plan.groups) {
        const key = { module, crtc, ...build };
        let menuSnapshot = menuSnapshots.read(key);
        if (!menuSnapshot) {
          publish({ type: 'step', step: 'menu-snapshot', module, crtc });
          await lite.insertDisk(dsk, dskName);
          await lite.playScript(menuCsl(head));
          await lite.pause();
          menuSnapshot = await lite.takeSnapshot();
          menuSnapshots.write(key, menuSnapshot);
        }

        for (const slice of slices) {
          publish({ type: 'test-started', test: slice.test, crtc });
          await lite.insertDisk(dsk, dskName);
          await lite.restoreSnapshot(menuSnapshot);
          await lite.resume();
          let screenshots = 0;
          for (const part of slice.parts) {
            const received = new Set();
            let shotError = null;
            let allIn = () => {};
            // One screenshot at a time, in the order lite reports them: each
            // is stored, compared, written to the report, then published.
            const store = async (shot) => {
              const subtest = part.subtestOfCode.get(shot.code);
              if (!subtest || shotError) return;
              const file = screenshotName(part.test, crtc, subtest);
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
              publish({ type: 'screenshot', test: part.test, subtest, crtc, code: shot.code, file, comparison });
              if (received.size === part.subtestOfCode.size) allIn();
            };
            let storing = Promise.resolve();
            onShot = (shot) => { storing = storing.then(() => store(shot)); };
            const allReceived = new Promise((resolve) => { allIn = resolve; });

            await lite.playScript(part.csl);
            if (received.size < part.subtestOfCode.size) {
              await Promise.race([allReceived, new Promise((resolve) => setTimeout(resolve, settleMs))]);
            }
            onShot = () => {};
            await storing;
            if (shotError) throw shotError;
            screenshots += received.size;
          }
          publish({ type: 'test-ended', test: slice.test, crtc, screenshots });
        }
      }
    } catch (e) {
      ended = { status: 'failed', message: session ? await session.explain(e) : e.message };
    }
    closeEvents();
    // A launched lite is quit before the Run is said to end.
    if (session) await session.close().catch(() => {});
    report.end(ended.status, ended.message);
    publish({ type: 'run-ended', run: name, ...ended });
  }

  return {
    // Checks the request and starts the Run; throws RunRequestError if it
    // cannot run. `target`: one of the configured lite targets.
    start({ name, tests, crtcs, target, reference: referenceId }) {
      const nameError = runNameError(picturesDir, name);
      if (nameError) throw new RunRequestError(nameError);
      const reference = findReference(archs, referenceId);
      if (!reference) throw new RunRequestError('pick the Reference among the Arch versions of the arch list');
      const plan = planRun({ testData, cslDir, testIds: tests, crtcs });
      const runDir = path.join(picturesDir, name);
      fs.mkdirSync(runDir, { recursive: true });

      const report = createRunReport({ runDir, run: name, reference: reference.id, expected: expectedScreenshots(plan) });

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
