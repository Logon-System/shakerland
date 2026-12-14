// /run when lite does not play a Test slice as expected: a slice past its
// time budget, a skipped code, an unknown code; and the maintainer cancelling
// a Run, or starting a second one while one runs. lite is the fake of
// fake-lite.js; its `playCodes` knob decides what each script really plays.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const { createApp } = require(path.join(__dirname, '..', 'server.js'));
const { startFakeLite } = require('./fake-lite');

const REPORT = 'run-report.json';
// Short enough for tests: A1 (5 wait_ssm) gets 5 × 100 ms, at least 300 ms.
const RUN_TIMING = { perWaitSsmMs: 100, floorMs: 300, settleMs: 100 };

async function withApp({ playCodes, runTiming = RUN_TIMING } = {}, fn) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'shakerland-run-robust-'));
  const bank = path.join(root, 'PictureBank');
  fs.mkdirSync(bank, { recursive: true });
  const lite = await startFakeLite({ dir: path.join(root, 'lite'), playCodes });
  const app = createApp({
    picturesDir: bank, runsDir: bank, compareCacheDir: path.join(root, 'cache'),
    localTools: true, lite: { attachedUrl: lite.url }, runTiming,
  });
  const server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    await fn(base, { root, bank, lite });
  } finally {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
    await lite.close();
    fs.rmSync(root, { recursive: true, force: true });
  }
}

const postRun = (base, body) => fetch(base + '/api/run', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ target: 'attached', name: 'amspirit/dev', tests: ['A1'], crtcs: [0], reference: 'amspirit/0.953', ...body }),
});

// Opens /api/run/events; onEvent(e) is called as each event of the Run named
// `run` arrives, and `ended` resolves to its events up to its end (those of
// another Run, e.g. the last one replayed, are dropped).
async function followRun(base, onEvent = () => {}, run = 'amspirit/dev') {
  const res = await fetch(base + '/api/run/events');
  assert.equal(res.status, 200);
  const reader = res.body.getReader();
  const ended = (async () => {
    const events = [];
    const decoder = new TextDecoder();
    let buf = '';
    for (;;) {
      const { value, done } = await reader.read();
      if (done) return events;
      buf += decoder.decode(value, { stream: true });
      let at;
      while ((at = buf.indexOf('\n\n')) !== -1) {
        const data = buf.slice(0, at).split('\n').filter((l) => l.startsWith('data: ')).map((l) => l.slice(6)).join('\n');
        buf = buf.slice(at + 2);
        if (!data) continue;
        const e = JSON.parse(data);
        if (e.run !== run) continue;
        events.push(e);
        onEvent(e);
        if (e.type === 'run-ended') {
          reader.cancel().catch(() => {});
          return events;
        }
      }
    }
  })();
  return { ended };
}

const readReport = (bank) => JSON.parse(fs.readFileSync(path.join(bank, 'amspirit', 'dev', REPORT), 'utf8'));
const statuses = (report) => report.screenshots.map((s) => `${s.file} ${s.status}`);

// A1 waits for codes 0001–0005, A2 for 0006 onwards.
const stallAt = (code) => (codes) => (codes.includes(code) ? [...codes.slice(0, codes.indexOf(code)), 'stall'] : codes);

test('a Test past its time budget is stopped, its screenshots missing, and the next Test runs', async () => {
  await withApp({ playCodes: stallAt('0003') }, async (base, { bank, lite }) => {
    const { ended } = await followRun(base);
    assert.equal((await postRun(base, { tests: ['A1', 'A2'] })).status, 202);
    const events = await ended;
    assert.equal(events.at(-1).status, 'done');

    const a1 = events.find((e) => e.type === 'test-ended' && e.test === 'A1');
    assert.equal(a1.timedOut, true);
    assert.deepEqual(a1.missing, ['A1_CRTC0_C.png', 'A1_CRTC0_D.png', 'A1_CRTC0_E.png']);
    assert.equal(lite.stops, 1, 'the stalled script is stopped');
    assert.ok(events.some((e) => e.type === 'test-ended' && e.test === 'A2' && !e.timedOut));

    const report = statuses(readReport(bank));
    assert.deepEqual(report.slice(0, 5), [
      'A1_CRTC0_A.png missing-reference', 'A1_CRTC0_B.png missing-reference',
      'A1_CRTC0_C.png missing', 'A1_CRTC0_D.png missing', 'A1_CRTC0_E.png missing',
    ]);
    assert.ok(report.slice(5).every((s) => s.endsWith('missing-reference')), report.join('\n'));
  });
});

test('a screenshot lite skips is missing, the others are compared', async () => {
  await withApp({ playCodes: (codes) => codes.filter((c) => c !== '0002') }, async (base, { bank }) => {
    const { ended } = await followRun(base);
    assert.equal((await postRun(base, {})).status, 202);
    const events = await ended;
    assert.equal(events.at(-1).status, 'done');
    const a1 = events.find((e) => e.type === 'test-ended');
    assert.equal(a1.timedOut, false);
    assert.deepEqual(a1.missing, ['A1_CRTC0_B.png']);
    assert.deepEqual(statuses(readReport(bank)), [
      'A1_CRTC0_A.png missing-reference', 'A1_CRTC0_B.png missing', 'A1_CRTC0_C.png missing-reference',
      'A1_CRTC0_D.png missing-reference', 'A1_CRTC0_E.png missing-reference',
    ]);
  });
});

test('a screenshot with a code unknown to the Test data is kept under lite\'s name and reported unknown-code', async () => {
  const unknownAfter = (code) => (codes) => codes.flatMap((c) => (c === code ? [c, 'ABCD'] : [c]));
  await withApp({ playCodes: unknownAfter('0002') }, async (base, { bank, root }) => {
    const { ended } = await followRun(base);
    assert.equal((await postRun(base, {})).status, 202);
    const events = await ended;
    assert.equal(events.at(-1).status, 'done');

    const unknown = events.filter((e) => e.type === 'screenshot' && e.comparison.status === 'unknown-code');
    assert.deepEqual(unknown.map((e) => [e.test, e.subtest, e.crtc, e.code, e.file]), [['A1', null, 0, 'ABCD', 'AMSPIRIT_0_ABCD.png']]);
    const runDir = path.join(bank, 'amspirit', 'dev');
    assert.deepEqual(fs.readFileSync(path.join(runDir, 'AMSPIRIT_0_ABCD.png')), fs.readFileSync(path.join(root, 'lite', 'AMSPIRIT_0_ABCD.png')));

    const report = readReport(bank);
    assert.deepEqual(report.screenshots.filter((s) => s.status === 'unknown-code'),
      [{ test: 'A1', subtest: null, crtc: 0, code: 'ABCD', file: 'AMSPIRIT_0_ABCD.png', status: 'unknown-code' }]);
    assert.equal(report.screenshots.filter((s) => s.status === 'missing-reference').length, 5);
  });
});

test('a second Run is refused with 409 while one runs, and accepted once it has ended', async () => {
  await withApp({ playCodes: stallAt('0001') }, async (base) => {
    const first = await followRun(base);
    assert.equal((await postRun(base, {})).status, 202);
    const refused = await postRun(base, { name: 'amspirit/other' });
    assert.equal(refused.status, 409);
    assert.match((await refused.json()).error, /amspirit\/dev is running/);
    const events = await first.ended;
    assert.ok(events.every((e) => e.run === 'amspirit/dev'));

    // The last Run's events, replayed first, name their Run: dropped here.
    const second = await followRun(base, () => {}, 'amspirit/other');
    assert.equal((await postRun(base, { name: 'amspirit/other' })).status, 202);
    const again = await second.ended;
    assert.equal(again[0].type, 'run-started');
    assert.ok(again.every((e) => e.run === 'amspirit/other'));
    assert.equal(again.at(-1).type, 'run-ended');
    assert.ok(again.some((e) => e.type === 'test-ended'), 'not the previous Run\'s end');
  });
});

const cancelRun = (base) => fetch(base + '/api/run', { method: 'DELETE' });

test('DELETE /api/run cancels the Run: its report ends cancelled and keeps what was compared', async () => {
  await withApp({ playCodes: stallAt('0003'), runTiming: { ...RUN_TIMING, floorMs: 60000 } }, async (base, { bank, lite }) => {
    let cancelled = null;
    const { ended } = await followRun(base, (e) => {
      if (e.type === 'screenshot' && e.subtest === 'B') cancelled = cancelRun(base);
    });
    const startedAt = Date.now();
    assert.equal((await postRun(base, { tests: ['A1', 'A2'] })).status, 202);
    const events = await ended;
    assert.ok(Date.now() - startedAt < 10000, 'cancelled long before the budget');
    const res = await cancelled;
    assert.equal(res.status, 202);
    assert.deepEqual(await res.json(), { run: 'amspirit/dev' });

    assert.deepEqual(events.at(-1), { type: 'run-ended', run: 'amspirit/dev', status: 'cancelled' });
    assert.ok(!events.some((e) => e.type === 'test-started' && e.test === 'A2'), 'no Test after the cancel');
    assert.equal(lite.stops, 1, 'the running script is stopped');

    const report = readReport(bank);
    assert.equal(report.status, 'cancelled');
    assert.ok(report.endedAt);
    assert.deepEqual(statuses(report).slice(0, 5), [
      'A1_CRTC0_A.png missing-reference', 'A1_CRTC0_B.png missing-reference',
      'A1_CRTC0_C.png missing', 'A1_CRTC0_D.png missing', 'A1_CRTC0_E.png missing',
    ]);
    assert.ok(statuses(report).slice(5).every((s) => s.endsWith(' missing')), 'no entry left pending');
  });
});

test('DELETE /api/run answers 409 when no Run runs', async () => {
  await withApp({}, async (base) => {
    const res = await cancelRun(base);
    assert.equal(res.status, 409);
    assert.match((await res.json()).error, /no Run is running/);
  });
});

const FAKE_BIN = path.join(__dirname, 'fake-lite-bin.js');

function alive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

test('a cancelled Run quits the lite it launched', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'shakerland-run-cancel-'));
  const bank = path.join(root, 'PictureBank');
  fs.mkdirSync(bank, { recursive: true });
  const log = path.join(root, 'fake-lite.log');
  const knobs = { FAKE_LITE_LOG: log, FAKE_LITE_STALL_AT: '0003' };
  const saved = Object.fromEntries(Object.keys(knobs).map((k) => [k, process.env[k]]));
  Object.assign(process.env, knobs);
  const app = createApp({
    picturesDir: bank, runsDir: bank, compareCacheDir: path.join(root, 'cache'),
    localTools: true, lite: { headlessBin: FAKE_BIN }, runTiming: { ...RUN_TIMING, floorMs: 60000 },
  });
  const server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  const launched = () => (fs.existsSync(log) ? fs.readFileSync(log, 'utf8').trim().split('\n').map((l) => JSON.parse(l)) : []);
  try {
    const { ended } = await followRun(base, (e) => {
      if (e.type === 'screenshot' && e.subtest === 'B') cancelRun(base);
    });
    assert.equal((await postRun(base, { target: 'headless' })).status, 202);
    assert.equal((await ended).at(-1).status, 'cancelled');
    const [lite, ...others] = launched();
    assert.deepEqual(others, []);
    assert.equal(alive(lite.pid), false, 'no lite process remains');
    assert.equal(fs.existsSync(lite.cwd), false, 'the Run working folder is removed');
  } finally {
    for (const { pid } of launched()) if (alive(pid)) process.kill(pid, 'SIGKILL');
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
    for (const [k, v] of Object.entries(saved)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
    fs.rmSync(root, { recursive: true, force: true });
  }
});
