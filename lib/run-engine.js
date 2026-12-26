// Run engine: owns one Run at a time. A Run plays selected Tests on selected
// CRTC types through a lite, one Test slice at a time from the module's Menu
// snapshot, and stores each screenshot lite reports under its Shakerland name
// in the Run's folder (PictureBank/amspirit/<version>/, flat). A Test with
// menu-state dependencies (`after` in the Test data) plays their Test slices
// first, from the same Menu snapshot restore; their screenshots are stored
// too, and reported with their own Test.
//
// Progress events, published in order. Each carries `run`, the name of its
// Run: a late subscriber first gets the events of the current (or last) Run,
// so a client following one Run keeps the events of that name.
//   { type: 'run-started', run, reference, tests, crtcs, total }
//         total: how many Test × CRTC type the Run plays
//   { type: 'skipped', test, crtc, reason }   a Test × CRTC type not played:
//         the Test does not declare the CRTC type, or it (or a Test it runs
//         after) has no Test slice in the module CSL of that CRTC type
//   { type: 'step', step: 'menu-snapshot', module, crtc }   Menu snapshot not in the cache: taken now
//   { type: 'test-started', test, crtc, index }   index: 1 to total
//   { type: 'screenshot', test, subtest, crtc, code, file, comparison }
//         file: name in the Run folder; test: the started Test or one it runs
//         after; subtest: the Subtest's name in screenshot names (its
//         Subfolder, if any, then its letter: R9E57-P-EVEN_K1); comparison:
//         to the Reference, as in the report
//         (lib/reference.js compareToReference). A screenshot the Test
//         playing does not expect: comparison { status: 'unexpected-code' }
//         for a code of another Test of the module (test, subtest and file of
//         that Test), { status: 'unknown-code' } for a code the module's
//         Tests do not know (test: the one playing, subtest null, file
//         AMSPIRIT_<crtc>_<code>.png)
//   { type: 'test-ended', test, crtc, screenshots, timedOut, missing }
//         screenshots: received, dependencies' included; timedOut: the Test
//         was stopped past its time budget; missing: the files it expected
//         and did not get (and no earlier Test of the Run got)
//   { type: 'run-ended', run, status: 'done' | 'failed' | 'cancelled', message? }

const fs = require('fs');
const path = require('path');
const { cutTestSlices, renderTestSlice } = require('./test-slices');
const { openLite } = require('./open-lite');
const { errorMessage } = require('./error-message');
const { runNameError } = require('./run-paths');
const { createMenuSnapshotCache, diskHash } = require('./menu-snapshots');
const { dependenciesOf } = require('./test-order');
const { findReference, createReferenceLookup, compareToReference } = require('./reference');
const { createRunReport } = require('./run-report');

const CRTC_TYPES = [0, 1, 2, 3, 4];
const DISK_INSERT = /^\s*disk_insert\b/i;
const WAIT_SSM = /^\s*wait_ssm\b/gim;

// A request /run cannot run: the HTTP layer answers `status` (400 for an
// invalid request, 409 while another Run runs) with its message.
class RunRequestError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

// A Subtest's name in screenshot names: its subfolder, when it has one, then
// its Subtest letter (B1's R9E57-P-EVEN_K1), as the Dataset names it.
const subtestName = (s) => (s.subfolder ? `${s.subfolder}_${s.subTest}` : s.subTest);
// Why a Run cannot start while `run` runs.
const runningMessage = (run) => `Run ${run} is running: wait for its end or cancel it`;

const screenshotName = (test, crtc, subtest) => `${test}_CRTC${crtc}_${subtest}.png`;
const SHAKER_CODE = /^[0-9A-F]{4}$/;
// The name a screenshot with a code unknown to the module's Tests is stored
// under, built from the code (never from lite's file name).
const unknownCodeName = (crtc, code) => `AMSPIRIT_${crtc}_${code}.png`;

// The work of a Run, checked up front: one group per module × CRTC type that
// has Tests to play, each with its head, the Test slices to play and the
// SHAKER codes the module's Tests know (codes: code → { test, subtest }),
// plus the Test × CRTC types skipped, with their reason. Throws
// RunRequestError when the request is invalid or nothing can be played.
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
  const onCrtc = (t, crtc) => t.subtests.filter((s) => s.crtcs.includes(crtc));
  // A Subtest without a SHAKER code (E5, E8…) is never expected from lite.
  const withCode = (subtests) => subtests.filter((s) => s.hex !== undefined);

  const groups = [];
  const skipped = [];
  for (const module of modules) {
    const codes = new Map();
    for (const t of testData.filter((x) => x.module === module)) {
      for (const s of withCode(t.subtests)) codes.set(s.hex.toUpperCase(), { test: t.id, subtest: subtestName(s) });
    }
    const testOfCode = new Map([...codes].map(([code, { test }]) => [code, test]));
    for (const crtc of crtcOrder) {
      const cslName = `SHAKER-${module}-${crtc}.CSL`;
      const cut = cutTestSlices(fs.readFileSync(path.join(cslDir, `MODULE_${module}`, cslName), 'utf8'), testOfCode);
      const sliceOf = (t) => cut.slices.find((s) => s.test === t.id);
      const part = (t) => ({
        test: t.id,
        csl: renderTestSlice(cut.head, sliceOf(t)),
        ownBudgetMs: (t.budgetSeconds || 0) * 1000,
        subtestOfCode: new Map(withCode(onCrtc(t, crtc)).map((s) => [s.hex.toUpperCase(), subtestName(s)])),
      });

      const slices = [];
      for (const t of selected.filter((x) => x.module === module)) {
        if (onCrtc(t, crtc).length === 0) {
          skipped.push({ test: t.id, crtc, reason: 'not declared by the Test' });
          continue;
        }
        // Each Test plays after the Tests it depends on (`after`), from one
        // Menu snapshot restore; a dependency with no screen on this CRTC
        // type has no Test slice to play.
        let deps;
        try {
          deps = dependenciesOf(testData, t.id).map((id) => byId.get(id)).filter((d) => onCrtc(d, crtc).length > 0);
        } catch (e) {
          throw new RunRequestError(e.message);
        }
        const lacking = [...deps, t].find((x) => !sliceOf(x));
        if (lacking) {
          const noSlice = `no Test slice in ${cslName}`;
          skipped.push({ test: t.id, crtc, reason: lacking === t ? noSlice : `${noSlice} for ${lacking.id}, which it runs after` });
          continue;
        }
        slices.push({ test: t.id, parts: [...deps, t].map(part) });
      }
      if (slices.length) groups.push({ module, crtc, head: cut.head, slices, codes });
    }
  }
  if (groups.length === 0) {
    throw new RunRequestError(`nothing to run: ${skipped.map((s) => `${s.test} on CRTC ${s.crtc}: ${s.reason}`).join('; ')}`);
  }
  const total = groups.reduce((n, g) => n + g.slices.length, 0);
  return { groups, skipped, total, tests: selected.map((t) => t.id), crtcs: crtcOrder };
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

// The Shakerland names of the screenshots a Test slice expects on `crtc`.
function sliceFiles(slice, crtc) {
  return slice.parts.flatMap((part) => [...part.subtestOfCode.values()].map((subtest) => screenshotName(part.test, crtc, subtest)));
}

// The CPC model a CRTC type runs on: lite refuses a CRTC type the current
// model cannot carry, and the module CSLs only select the CRTC type. CRTC 3
// is the Plus ASIC: a 6128+ (cpc_model 4); the others, a 6128 (cpc_model 2).
// Test slices select no model: restoring the Menu snapshot puts back the one
// it was taken on.
const cpcModelOf = (crtc) => (crtc === 3 ? 4 : 2);
const CRTC_SELECT = /^\s*crtc_select\b/i;

// The head played through the API: the disk is inserted with POST /api/media
// beforehand, since a script sent through the API cannot read local files;
// the CPC model is selected before the CRTC type.
function menuCsl(head, crtc) {
  return [
    ...head.filter((l) => !DISK_INSERT.test(l)).flatMap((l) => (CRTC_SELECT.test(l) ? [`cpc_model ${cpcModelOf(crtc)}`, l] : [l])),
    '',
  ].join('\n');
}

// Waits for the first of `promises`, at most `ms`; the timer does not
// outlive the wait.
async function atMost(ms, ...promises) {
  let timer;
  await Promise.race([...promises, new Promise((resolve) => { timer = setTimeout(resolve, ms); })]);
  clearTimeout(timer);
}

const aborted = (signal) => new Promise((resolve) => {
  if (signal.aborted) resolve();
  else signal.addEventListener('abort', resolve, { once: true });
});

// Options: picturesDir, testData (data/tests.json), archs (data/archs.json,
// where the Reference is picked), cslDir, dskPath, menuSnapshotDir (the Menu
// snapshot cache), settleMs (how long to wait, once a part of a Test slice
// has stopped, for screenshots lite reported but not yet delivered),
// referenceLookup (where Reference screenshots are found; the local
// PictureBank by default), liteOptions (lib/open-lite.js: startTimeoutMs,
// quitTimeoutMs), perWaitSsmMs and floorMs (the time budget of a script:
// perWaitSsmMs per `wait_ssm`, at least floorMs, and at least the Test's
// `budgetSeconds` when the Test data gives one; a Test slice gets the sum of
// its parts' budgets, the Menu snapshot head its own; past it, the script is
// stopped).
function createRunEngine({
  picturesDir, testData, archs, cslDir, dskPath, menuSnapshotDir, settleMs = 2000,
  referenceLookup = createReferenceLookup({ picturesDir }), liteOptions = {},
  perWaitSsmMs = 15000, floorMs = 60000,
}) {
  const budgetOf = (csl) => Math.max(floorMs, perWaitSsmMs * (csl.match(WAIT_SSM) || []).length);
  const budgetOfPart = (part) => Math.max(budgetOf(part.csl), part.ownBudgetMs);
  const menuSnapshots = createMenuSnapshotCache(menuSnapshotDir);
  let history = [];
  let historyRun = null; // the Run the history belongs to
  let running = null; // the name of the Run running
  let cancelRun = null; // aborts it
  const subscribers = new Set();

  const publish = (fields) => {
    const event = { ...fields, run: historyRun };
    history.push(event);
    for (const fn of subscribers) fn(event);
  };

  // Plays one Run. `run`: { plan, runDir, target, reference, report, cancel },
  // cancel being the signal DELETE /api/run aborts: the script lite plays is
  // stopped and the Run ends at the next step. Never throws: whatever
  // happens, the Run ends with one `run-ended`.
  async function play({ plan, runDir, target, reference, report, cancel }) {
    let lite = null;
    let closeEvents = () => {};
    let ended = { status: 'done' };
    // Aborted, with the reason, if lite's event stream closes mid-Run.
    const streamLost = new AbortController();
    const stop = AbortSignal.any([cancel, streamLost.signal]);
    const stopped = aborted(stop);
    const checkStop = () => {
      if (cancel.aborted) throw new Error('cancelled');
      if (streamLost.signal.aborted) throw streamLost.signal.reason;
    };
    let onShot = () => {};

    try {
      lite = await openLite(target, { ...liteOptions, signal: cancel });
      const { client, ping } = lite;
      report.setLite(lite.identity, ping);
      const dsk = fs.readFileSync(dskPath);
      const dskName = path.basename(dskPath);
      const build = { liteIdentity: lite.identity, diskHash: diskHash(dsk) };
      closeEvents = await client.onScreenshots((shot) => onShot(shot), (e) => streamLost.abort(e));

      // The Menu snapshot of module × CRTC type, from the cache or taken now.
      const menuSnapshotOf = async ({ module, crtc, head }) => {
        const csl = menuCsl(head, crtc);
        const key = { module, crtc, ...build, head: csl };
        const cached = menuSnapshots.read(key);
        if (cached) return cached;
        publish({ type: 'step', step: 'menu-snapshot', module, crtc });
        await client.insertDisk(dsk, dskName);
        const budgetMs = budgetOf(csl);
        const played = await client.playScript(csl, { signal: AbortSignal.any([stop, AbortSignal.timeout(budgetMs)]) });
        checkStop();
        if (played.stopped) throw new Error(`the Menu snapshot of module ${module}, CRTC ${crtc} was not taken within its time budget (${budgetMs} ms)`);
        await client.pause();
        const snapshot = await client.takeSnapshot();
        menuSnapshots.write(key, snapshot);
        return snapshot;
      };

      // Plays one Test slice from the Menu snapshot and stores what lite
      // reports, one screenshot at a time, in the order lite reports them:
      // each is stored, compared, written to the report, then published.
      const playSlice = async ({ crtc, codes }, slice, menuSnapshot, index) => {
        publish({ type: 'test-started', test: slice.test, crtc, index });
        await client.insertDisk(dsk, dskName);
        await client.restoreSnapshot(menuSnapshot);
        await client.resume();

        const expected = new Map(); // code → { test, subtest } the slice expects
        for (const part of slice.parts) {
          for (const [code, subtest] of part.subtestOfCode) expected.set(code, { test: part.test, subtest });
        }
        const received = new Set();
        let partPlaying = slice.parts[0];
        let partIn = () => {};
        let shotError = null;

        const copyShot = (shot, file) => {
          const stored = path.join(runDir, file);
          try {
            fs.copyFileSync(shot.file, stored);
          } catch (e) {
            throw new Error(`cannot copy lite's screenshot ${shot.file}: ${e.message}`);
          }
          return stored;
        };
        const store = async (shot) => {
          if (!SHAKER_CODE.test(shot.code)) throw new Error(`lite reported a screenshot with an invalid SHAKER code: ${shot.code}`);
          const hit = expected.get(shot.code);
          if (hit) {
            const file = screenshotName(hit.test, crtc, hit.subtest);
            const stored = copyShot(shot, file);
            received.add(shot.code);
            const comparison = await compareToReference(referenceLookup, reference, stored, file);
            report.record(file, comparison);
            publish({ type: 'screenshot', ...hit, crtc, code: shot.code, file, comparison });
            partIn();
            return;
          }
          // Not expected by the Test playing: kept and reported, never dropped.
          const owner = codes.get(shot.code);
          const status = owner ? 'unexpected-code' : 'unknown-code';
          const entry = owner
            ? { ...owner, crtc, code: shot.code, file: screenshotName(owner.test, crtc, owner.subtest) }
            : { test: partPlaying.test, subtest: null, crtc, code: shot.code, file: unknownCodeName(crtc, shot.code) };
          copyShot(shot, entry.file);
          report.add({ ...entry, status });
          publish({ type: 'screenshot', ...entry, comparison: { status } });
        };
        let storing = Promise.resolve();
        onShot = (shot) => {
          storing = storing.then(() => (shotError ? null : store(shot))).catch((e) => { shotError = e; });
        };

        const budget = AbortSignal.timeout(slice.parts.reduce((ms, part) => ms + budgetOfPart(part), 0));
        const signal = AbortSignal.any([stop, budget]);
        let timedOut = false;
        try {
          for (const part of slice.parts) {
            partPlaying = part;
            const codesOfPart = [...part.subtestOfCode.keys()];
            const allIn = () => codesOfPart.every((c) => received.has(c));
            const partReceived = new Promise((resolve) => { partIn = () => { if (allIn()) resolve(); }; });
            const played = await client.playScript(part.csl, { signal });
            if (!allIn() && !stop.aborted) await atMost(settleMs, partReceived, stopped);
            await storing;
            if (shotError) throw shotError;
            checkStop();
            // Past its budget, the Test stops: the parts left are not played.
            if (played.stopped) {
              timedOut = true;
              break;
            }
          }
        } finally {
          onShot = () => {};
        }
        const missing = report.markMissing(sliceFiles(slice, crtc));
        publish({ type: 'test-ended', test: slice.test, crtc, screenshots: received.size, timedOut, missing });
      };

      let index = 0;
      for (const group of plan.groups) {
        checkStop();
        const menuSnapshot = await menuSnapshotOf(group);
        for (const slice of group.slices) {
          checkStop();
          await playSlice(group, slice, menuSnapshot, ++index);
        }
      }
    } catch (e) {
      if (cancel.aborted) ended = { status: 'cancelled' };
      else ended = { status: 'failed', message: lite ? await lite.explain(e) : errorMessage(e) };
    }

    // The end of the Run: whatever fails here, the Run still ends.
    try {
      closeEvents();
    } catch {
      // nothing left to close
    }
    // A launched lite is quit before the Run is said to end.
    if (lite) await lite.close().catch(() => {});
    try {
      report.end(ended.status, ended.message);
    } catch (e) {
      const unwritten = `the report cannot be written: ${errorMessage(e)}`;
      ended = { status: 'failed', message: ended.message ? `${ended.message}; ${unwritten}` : unwritten };
    }
    running = null;
    cancelRun = null;
    publish({ type: 'run-ended', ...ended });
  }

  return {
    // Checks the request and starts the Run; throws RunRequestError if it
    // cannot run. `target`: one of the configured lite targets.
    start({ name, tests, crtcs, target, reference: referenceId }) {
      if (running) throw new RunRequestError(runningMessage(running), 409);
      const nameError = runNameError(picturesDir, name);
      if (nameError) throw new RunRequestError(nameError);
      const reference = findReference(archs, referenceId);
      if (!reference) throw new RunRequestError('pick the Reference among the Arch versions of the arch list');
      const plan = planRun({ testData, cslDir, testIds: tests, crtcs });
      const runDir = path.join(picturesDir, name);
      fs.mkdirSync(runDir, { recursive: true });

      const report = createRunReport({ runDir, run: name, reference: reference.id, expected: expectedScreenshots(plan) });

      running = name;
      history = [];
      historyRun = name;
      const cancel = new AbortController();
      cancelRun = () => cancel.abort();
      publish({ type: 'run-started', reference: reference.id, tests: plan.tests, crtcs: plan.crtcs, total: plan.total });
      for (const s of plan.skipped) publish({ type: 'skipped', ...s });
      play({ plan, runDir, target, reference, report, cancel: cancel.signal }).catch((e) => {
        // play never throws; if it does anyway, the engine takes new Runs.
        running = null;
        cancelRun = null;
        console.error(`Run ${name}: ${errorMessage(e)}`);
      });
      return { run: name };
    },

    // The name of the Run running, or null.
    runningRun() {
      return running;
    },

    // Cancels the Run running; throws RunRequestError (409) if none runs.
    // The Run ends `cancelled` through its usual end (lite quit if launched).
    cancel() {
      if (!running) throw new RunRequestError('no Run is running', 409);
      cancelRun();
      return { run: running };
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

module.exports = { createRunEngine, planRun, RunRequestError, runningMessage };
