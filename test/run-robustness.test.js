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
const { playRun, realTests } = require('./play-run');
const { REFERENCE } = require('./reference-arch');

const REPORT = 'run-report.json';
// Short enough for tests: A1 (5 wait_ssm) gets 5 × 100 ms, at least 300 ms.
const RUN_TIMING = { perWaitSsmMs: 100, floorMs: 300, settleMs: 100 };

// fake: more options of the fake lite; startTimeoutMs: how long lite may
// take to get ready.
async function withApp({ playCodes, runTiming = RUN_TIMING, fake = {}, startTimeoutMs } = {}, fn) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'shakerland-run-robust-'));
  const bank = path.join(root, 'PictureBank');
  fs.mkdirSync(bank, { recursive: true });
  const lite = await startFakeLite({ dir: path.join(root, 'lite'), playCodes, ...fake });
  const app = createApp({
    picturesDir: bank, cacheRoot: root,
    localTools: true, lite: { attachedUrl: lite.url, startTimeoutMs }, runTiming,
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
  body: JSON.stringify({ target: 'attached', name: 'amspirit/dev', tests: ['A1'], crtcs: [0], reference: REFERENCE, ...body }),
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

test('a Test with budgetSeconds gets that time instead of a shorter computed budget', async () => {
  // 600 ms before the first screenshot: past the 300 ms A1 would get.
  const slow = (codes) => (codes.includes('0001') ? [{ sleepMs: 600 }, ...codes] : codes);
  const testData = realTests.map((t) => (t.id === 'A1' ? { ...t, budgetSeconds: 5 } : t));
  const timing = { perWaitSsmMs: 20, floorMs: 300 };
  const without = await playRun({ tests: ['A1'], crtcs: [0], timing, playCodes: slow });
  assert.equal(without.events.find((e) => e.type === 'test-ended').timedOut, true);
  const { events } = await playRun({ tests: ['A1'], crtcs: [0], testData, timing, playCodes: slow });
  const a1 = events.find((e) => e.type === 'test-ended');
  assert.equal(a1.timedOut, false);
  assert.deepEqual(a1.missing, []);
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

test('an SSM pair that wrote no screenshot (reserved code, snapshot only) is ignored', async () => {
  const playCodes = (codes) => [{ noScreenshot: '0000' }, ...codes, { noScreenshot: 'FFFF' }];
  await withApp({ playCodes }, async (base, { bank }) => {
    const { ended } = await followRun(base);
    assert.equal((await postRun(base, {})).status, 202);
    const events = await ended;
    assert.equal(events.at(-1).status, 'done');
    assert.equal(events.filter((e) => e.type === 'screenshot').length, 5);
    assert.deepEqual(statuses(readReport(bank)), [
      'A1_CRTC0_A.png missing-reference', 'A1_CRTC0_B.png missing-reference', 'A1_CRTC0_C.png missing-reference',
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

test('a Run without a name is refused with 409 while one runs, before lite is asked its version', async () => {
  await withApp({ playCodes: stallAt('0001') }, async (base, { lite }) => {
    const first = await followRun(base);
    assert.equal((await postRun(base, {})).status, 202);
    lite.setBuild({ version: 'not/usable' }); // asked first, it would answer 502
    const refused = await postRun(base, { name: '' });
    assert.equal(refused.status, 409);
    await fetch(base + '/api/run', { method: 'DELETE' });
    await first.ended;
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
    picturesDir: bank, cacheRoot: root,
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

test('an attached lite that never gets ready ends the Run failed, and the next Run is accepted', async () => {
  await withApp({ fake: { bootMs: 1e9 }, startTimeoutMs: 300 }, async (base) => {
    const { ended } = await followRun(base);
    assert.equal((await postRun(base, {})).status, 202);
    const last = (await ended).at(-1);
    assert.equal(last.status, 'failed');
    assert.match(last.message, /not ready after 300 ms/);
    const again = await postRun(base, { name: 'amspirit/other' });
    assert.equal(again.status, 202);
  });
});

test('a Run waiting for lite to get ready can be cancelled', async () => {
  await withApp({ fake: { bootMs: 1e9 }, startTimeoutMs: 60000 }, async (base) => {
    const { ended } = await followRun(base, (e) => {
      if (e.type === 'run-started') setTimeout(() => cancelRun(base), 200);
    });
    assert.equal((await postRun(base, {})).status, 202);
    assert.equal((await ended).at(-1).status, 'cancelled');
  });
});

test('a lite that never applies a command ends the Run failed', async () => {
  await withApp({ fake: { appliesCommands: false }, startTimeoutMs: 300 }, async (base) => {
    const { ended } = await followRun(base);
    assert.equal((await postRun(base, {})).status, 202);
    const last = (await ended).at(-1);
    assert.equal(last.status, 'failed');
    assert.match(last.message, /did not apply/);
  });
});

test('a Menu snapshot head past its time budget ends the Run failed', async () => {
  const stallHead = (codes, csl) => (/RUN"SHAKE27/.test(csl) ? ['stall'] : codes);
  await withApp({ playCodes: stallHead }, async (base, { lite }) => {
    const { ended } = await followRun(base);
    assert.equal((await postRun(base, {})).status, 202);
    const last = (await ended).at(-1);
    assert.equal(last.status, 'failed');
    assert.match(last.message, /Menu snapshot of module A, CRTC 0.*300 ms/);
    assert.equal(lite.stops, 1, 'the stalled head is stopped');
  });
});

test('a Run whose report can no longer be written ends failed, and the next Run is accepted', async () => {
  let runDir = null;
  const removeRunFolder = (codes, csl) => {
    if (runDir && !/RUN"SHAKE27/.test(csl)) fs.rmSync(runDir, { recursive: true, force: true });
    return codes;
  };
  await withApp({ playCodes: removeRunFolder }, async (base, { bank }) => {
    runDir = path.join(bank, 'amspirit', 'dev');
    const { ended } = await followRun(base);
    assert.equal((await postRun(base, {})).status, 202);
    const last = (await ended).at(-1);
    assert.equal(last.status, 'failed');
    assert.match(last.message, /cannot copy lite's screenshot.*; the report cannot be written/);
    runDir = null;
    const again = await followRun(base, () => {}, 'amspirit/other');
    assert.equal((await postRun(base, { name: 'amspirit/other' })).status, 202);
    assert.equal((await again.ended).at(-1).status, 'done');
  });
});

test('a lite that closes its event stream mid-Run ends the Run failed', async () => {
  let lite = null;
  const drop = (codes, csl) => {
    if (!/RUN"SHAKE27/.test(csl)) lite.dropEvents();
    return codes;
  };
  await withApp({ playCodes: drop, runTiming: { ...RUN_TIMING, settleMs: 60000 } }, async (base, ctx) => {
    lite = ctx.lite;
    const { ended } = await followRun(base);
    const startedAt = Date.now();
    assert.equal((await postRun(base, {})).status, 202);
    const last = (await ended).at(-1);
    assert.equal(last.status, 'failed');
    assert.match(last.message, /closed its event stream/);
    assert.ok(Date.now() - startedAt < 10000, 'not after the settle wait');
  });
});

test('a code unknown to the Test data is stored under a name built from the code, never lite\'s', async () => {
  const unknownAfter = (code) => (codes) => codes.flatMap((c) => (c === code ? [c, 'ABCD'] : [c]));
  const fileName = (code, crtc) => (code === 'ABCD' ? 'run-report.json' : `AMSPIRIT_${crtc}_${code}.png`);
  await withApp({ playCodes: unknownAfter('0002'), fake: { fileName } }, async (base, { bank, root }) => {
    const { ended } = await followRun(base);
    assert.equal((await postRun(base, {})).status, 202);
    const events = await ended;
    assert.equal(events.at(-1).status, 'done');
    const unknown = events.find((e) => e.type === 'screenshot' && e.code === 'ABCD');
    assert.equal(unknown.file, 'AMSPIRIT_0_ABCD.png');
    const runDir = path.join(bank, 'amspirit', 'dev');
    assert.deepEqual(fs.readFileSync(path.join(runDir, 'AMSPIRIT_0_ABCD.png')), fs.readFileSync(path.join(root, 'lite', 'run-report.json')));
    assert.equal(readReport(bank).status, 'done', 'the report is not overwritten');
  });
});

test('a screenshot lite reports with an invalid SHAKER code ends the Run failed', async () => {
  await withApp({ playCodes: (codes) => (codes.length ? [codes[0], 'XYZW'] : codes) }, async (base) => {
    const { ended } = await followRun(base);
    assert.equal((await postRun(base, {})).status, 202);
    const last = (await ended).at(-1);
    assert.equal(last.status, 'failed');
    assert.match(last.message, /invalid SHAKER code: XYZW/);
  });
});

test('a code of another Test of the module is stored under that Test\'s name and reported unexpected-code', async () => {
  // 0006 is A2's first code (Subtest A); A1 is playing.
  const a2CodeIn = (codes) => (codes.includes('0001') ? [...codes, '0006'] : codes);
  await withApp({ playCodes: a2CodeIn }, async (base, { bank, root }) => {
    const { ended } = await followRun(base);
    assert.equal((await postRun(base, {})).status, 202);
    const events = await ended;
    assert.equal(events.at(-1).status, 'done');
    const unexpected = events.filter((e) => e.type === 'screenshot' && e.comparison.status === 'unexpected-code');
    assert.deepEqual(unexpected.map((e) => [e.test, e.subtest, e.crtc, e.code, e.file]), [['A2', 'A', 0, '0006', 'A2_CRTC0_A.png']]);
    const runDir = path.join(bank, 'amspirit', 'dev');
    assert.deepEqual(fs.readFileSync(path.join(runDir, 'A2_CRTC0_A.png')), fs.readFileSync(path.join(root, 'lite', 'AMSPIRIT_0_0006.png')));
    assert.deepEqual(readReport(bank).screenshots.filter((s) => s.status === 'unexpected-code'),
      [{ test: 'A2', subtest: 'A', crtc: 0, code: '0006', file: 'A2_CRTC0_A.png', status: 'unexpected-code' }]);
  });
});
