// /run reopens past Runs: the Runs of the PictureBank that hold a report are
// listed, and one report opens by its Run name, whatever way the Run ended.
// One Run is produced against the fake lite of fake-lite.js; the others are
// reports written in a temporary PictureBank.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const { createApp } = require(path.join(__dirname, '..', 'server.js'));
const { createRunReport } = require('../lib/run-report');
const { startFakeLite } = require('./fake-lite');

const REFERENCE = 'amspirit/0.953';

async function withApp(fn) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'shakerland-run-reports-'));
  const bank = path.join(root, 'PictureBank');
  fs.mkdirSync(bank, { recursive: true });
  const lite = await startFakeLite({ dir: path.join(root, 'lite') });
  const app = createApp({
    picturesDir: bank, runsDir: bank, compareCacheDir: path.join(root, 'cache'),
    localTools: true, lite: { attachedUrl: lite.url },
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

// A Run folder holding one screenshot and, when `end` is given, a report that
// ended that way: [status, message?].
function pastRun(bank, name, end) {
  const runDir = path.join(bank, name);
  fs.mkdirSync(runDir, { recursive: true });
  fs.writeFileSync(path.join(runDir, 'A1_CRTC0_A.png'), 'not read');
  if (!end) return;
  const report = createRunReport({
    runDir, run: name, reference: REFERENCE,
    expected: [{ test: 'A1', subtest: 'A', crtc: 0, file: 'A1_CRTC0_A.png' }],
  });
  report.end(...end);
}

// Runs the fake lite through A1 on CRTC 0 as `name`, up to the Run's end.
async function runA1(base, name) {
  const events = await fetch(base + '/api/run/events');
  const reader = events.body.getReader();
  const res = await fetch(base + '/api/run', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ target: 'attached', name, tests: ['A1'], crtcs: [0], reference: REFERENCE }),
  });
  assert.equal(res.status, 202);
  const decoder = new TextDecoder();
  let buf = '';
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += decoder.decode(value, { stream: true });
    const events = buf.slice(0, buf.lastIndexOf('\n\n')).split('\n').filter((l) => l.startsWith('data: ')).map((l) => JSON.parse(l.slice(6)));
    if (events.some((e) => e.type === 'run-ended' && e.run === name)) break;
  }
  await reader.cancel();
}

test('GET /api/run/reports lists the Runs of the PictureBank that hold a report', async () => {
  await withApp(async (base, { bank }) => {
    await runA1(base, 'amspirit/dev');
    pastRun(bank, 'amspirit/cancelled', ['cancelled']);
    pastRun(bank, 'amspirit/failed', ['failed', 'lite died']);
    pastRun(bank, 'amspirit/no-report');
    pastRun(bank, 'other/no-report');

    const res = await fetch(base + '/api/run/reports');
    assert.equal(res.status, 200);
    const reports = await res.json();
    assert.deepEqual(reports.map((r) => [r.run, r.status, r.reference]), [
      ['amspirit/cancelled', 'cancelled', REFERENCE],
      ['amspirit/dev', 'done', REFERENCE],
      ['amspirit/failed', 'failed', REFERENCE],
    ]);
    for (const r of reports) {
      assert.ok(r.startedAt, r.run);
      assert.ok(r.endedAt, r.run);
    }
  });
});

const report = (base, run) => fetch(`${base}/api/run/report?run=${encodeURIComponent(run)}`);

test('GET /api/run/report returns one report, its entries compared to the Reference', async () => {
  await withApp(async (base) => {
    await runA1(base, 'amspirit/dev');

    const res = await report(base, 'amspirit/dev');
    assert.equal(res.status, 200);
    const r = await res.json();
    assert.equal(r.run, 'amspirit/dev');
    assert.equal(r.status, 'done');
    assert.equal(r.reference, REFERENCE);
    assert.deepEqual(r.lite, { identity: 'lite 1.15.4 core 2491682', frontend: 'lite', version: '1.15.4', core: 2491682 });
    assert.deepEqual(r.screenshots.map((s) => s.file),
      ['A1_CRTC0_A.png', 'A1_CRTC0_B.png', 'A1_CRTC0_C.png', 'A1_CRTC0_D.png', 'A1_CRTC0_E.png']);
    // The temporary PictureBank holds no Reference screenshot.
    for (const s of r.screenshots) assert.equal(s.status, 'missing-reference', s.file);
  });
});

test('a report from a cancelled or failed Run opens like any other', async () => {
  await withApp(async (base, { bank }) => {
    pastRun(bank, 'amspirit/cancelled', ['cancelled']);
    pastRun(bank, 'amspirit/failed', ['failed', 'lite died']);

    const cancelled = await report(base, 'amspirit/cancelled');
    assert.equal(cancelled.status, 200);
    const c = await cancelled.json();
    assert.equal(c.status, 'cancelled');
    assert.deepEqual(c.screenshots.map((s) => [s.file, s.status]), [['A1_CRTC0_A.png', 'missing']]);

    const failed = await report(base, 'amspirit/failed');
    assert.equal(failed.status, 200);
    const f = await failed.json();
    assert.equal(f.status, 'failed');
    assert.equal(f.message, 'lite died');
  });
});

test('an unlisted or escaping Run name is refused', async () => {
  await withApp(async (base, { root, bank }) => {
    pastRun(bank, 'amspirit/dev', ['done']);
    pastRun(bank, 'amspirit/no-report');
    // A report outside the PictureBank, reachable through a symlinked Run.
    pastRun(root, 'outside', ['done']);
    fs.symlinkSync(path.join(root, 'outside'), path.join(bank, 'amspirit', 'link'));

    for (const query of [
      '',
      'run=amspirit/dev&run=amspirit/dev',
      'run=amspirit/nope',
      'run=amspirit/link',
      'run=..',
      'run=amspirit/../amspirit/dev',
      'run=/etc',
    ]) {
      const res = await fetch(`${base}/api/run/report?${query}`);
      assert.equal(res.status, 400, query);
      assert.ok((await res.json()).error, query);
    }
    const res = await report(base, 'amspirit/no-report');
    assert.equal(res.status, 404, 'a listed Run without a report');
    assert.ok((await res.json()).error);
  });
});
