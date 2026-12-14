// /run compares each screenshot to the Reference's screenshot from the local
// PictureBank as it arrives, and keeps the Run's report in the Run's folder.
// lite is the fake of fake-lite.js; the Reference Arch versions come from
// data/archs.json (amspirit 0.953 is an emulator, PNG).

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const { PNG } = require('pngjs');

const { createApp } = require(path.join(__dirname, '..', 'server.js'));
const { startFakeLite } = require('./fake-lite');

const REFERENCE = 'amspirit/0.953';
const REPORT = 'run-report.json';

async function withApp(fn) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'shakerland-run-ref-'));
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
      if (done) break;
      buf += decoder.decode(value, { stream: true });
      let at;
      while ((at = buf.indexOf('\n\n')) !== -1) {
        const block = buf.slice(0, at);
        buf = buf.slice(at + 2);
        const data = block.split('\n').filter((l) => l.startsWith('data: ')).map((l) => l.slice(6)).join('\n');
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
    return events;
  })();
  return { ended };
}

// A PNG of `width` × `height` pixels, all of one colour.
function png(width, height, [r, g, b]) {
  const img = new PNG({ width, height });
  for (let i = 0; i < width * height; i++) img.data.set([r, g, b, 255], i * 4);
  return PNG.sync.write(img);
}

// The colour of the fake lite's 1×1 screenshot for a SHAKER code.
const liteColour = (code) => { const n = parseInt(code, 16); return [n & 0xff, (n >> 8) & 0xff, 0]; };

function putReference(bank, file, bytes) {
  const dir = path.join(bank, ...REFERENCE.split('/'));
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, file), bytes);
}

test('a Run is refused with 400 on an unknown or absent Reference', async () => {
  await withApp(async (base) => {
    for (const reference of ['amspirit/9.99', 'nope', '', undefined, ['amspirit/0.953'], 'cpc']) {
      const res = await postRun(base, { reference });
      assert.equal(res.status, 400, JSON.stringify(reference));
      assert.match((await res.json()).error, /Reference/, JSON.stringify(reference));
    }
  });
});

// A1 on CRTC 0 gives screenshots A–E (codes 0001–0005). The Reference holds:
// A identical, B another colour, C another size, D nothing, E identical.
function referenceForA1(bank) {
  putReference(bank, 'A1_CRTC0_A.png', png(1, 1, liteColour('0001')));
  putReference(bank, 'A1_CRTC0_B.png', png(1, 1, [255, 255, 255]));
  putReference(bank, 'A1_CRTC0_C.png', png(2, 2, liteColour('0003')));
  putReference(bank, 'A1_CRTC0_E.png', png(1, 1, liteColour('0005')));
}

test('each screenshot is compared to the local Reference as it arrives', async () => {
  await withApp(async (base, { bank }) => {
    referenceForA1(bank);
    const { ended } = await followRun(base);
    assert.equal((await postRun(base, {})).status, 202);
    const events = await ended;
    assert.equal(events.at(-1).status, 'done');
    const shots = events.filter((e) => e.type === 'screenshot')
      .map((e) => [e.file, e.comparison.status, e.comparison.diffPixels, e.comparison.diffPercent]);
    assert.deepEqual(shots, [
      ['A1_CRTC0_A.png', 'match', 0, 0],
      ['A1_CRTC0_B.png', 'diff', 1, 100],
      ['A1_CRTC0_C.png', 'size-mismatch', undefined, undefined],
      ['A1_CRTC0_D.png', 'missing-reference', undefined, undefined],
      ['A1_CRTC0_E.png', 'match', 0, 0],
    ]);
    assert.equal(events[0].reference, REFERENCE);
  });
});

test('the Run report is valid after each screenshot and complete at the end', async () => {
  await withApp(async (base, { bank }) => {
    referenceForA1(bank);
    const reportFile = path.join(bank, 'amspirit', 'dev', REPORT);
    const seen = [];
    const { ended } = await followRun(base, (e) => {
      if (e.type !== 'screenshot') return;
      const report = JSON.parse(fs.readFileSync(reportFile, 'utf8'));
      seen.push([e.file, report.screenshots.find((s) => s.file === e.file).status]);
    });
    assert.equal((await postRun(base, {})).status, 202);
    await ended;
    assert.deepEqual(seen, [
      ['A1_CRTC0_A.png', 'match'],
      ['A1_CRTC0_B.png', 'diff'],
      ['A1_CRTC0_C.png', 'size-mismatch'],
      ['A1_CRTC0_D.png', 'missing-reference'],
      ['A1_CRTC0_E.png', 'match'],
    ]);

    const report = JSON.parse(fs.readFileSync(reportFile, 'utf8'));
    assert.equal(report.run, 'amspirit/dev');
    assert.deepEqual(report.lite, { identity: 'lite 1.15.4 core 2491682', frontend: 'lite', version: '1.15.4', core: 2491682 });
    assert.equal(report.reference, REFERENCE);
    assert.equal(report.status, 'done');
    assert.ok(Date.parse(report.startedAt) <= Date.parse(report.endedAt));
    assert.deepEqual(report.screenshots, [
      { test: 'A1', subtest: 'A', crtc: 0, file: 'A1_CRTC0_A.png', status: 'match', diffPixels: 0, totalPixels: 1, diffPercent: 0, reference: { source: 'local', name: 'A1_CRTC0_A.png' } },
      { test: 'A1', subtest: 'B', crtc: 0, file: 'A1_CRTC0_B.png', status: 'diff', diffPixels: 1, totalPixels: 1, diffPercent: 100, reference: { source: 'local', name: 'A1_CRTC0_B.png' } },
      { test: 'A1', subtest: 'C', crtc: 0, file: 'A1_CRTC0_C.png', status: 'size-mismatch', reference: { source: 'local', name: 'A1_CRTC0_C.png' } },
      { test: 'A1', subtest: 'D', crtc: 0, file: 'A1_CRTC0_D.png', status: 'missing-reference' },
      { test: 'A1', subtest: 'E', crtc: 0, file: 'A1_CRTC0_E.png', status: 'match', diffPixels: 0, totalPixels: 1, diffPercent: 0, reference: { source: 'local', name: 'A1_CRTC0_E.png' } },
    ]);
  });
});

test('a Run that fails keeps its report, with the failure', async () => {
  await withApp(async (base, { bank, lite }) => {
    await lite.close();
    const { ended } = await followRun(base);
    assert.equal((await postRun(base, {})).status, 202);
    await ended;
    const report = JSON.parse(fs.readFileSync(path.join(bank, 'amspirit', 'dev', REPORT), 'utf8'));
    assert.equal(report.status, 'failed');
    assert.match(report.message, /does not answer/);
    assert.equal(report.screenshots.length, 5);
  });
});

test('the Run report is never an Extra file of the Run\'s Dataset', async () => {
  await withApp(async (base, { bank }) => {
    const { ended } = await followRun(base);
    assert.equal((await postRun(base, {})).status, 202);
    await ended;
    const runDir = path.join(bank, 'amspirit', 'dev');
    assert.ok(fs.existsSync(path.join(runDir, REPORT)));
    let out;
    try {
      out = execFileSync('node', [path.join(__dirname, '..', 'scripts', 'find-image-mismatches.js'), '--dir', runDir], { encoding: 'utf8' });
    } catch (e) {
      out = e.stdout; // missing files make it exit non-zero: the Run is partial
    }
    assert.match(out, /missing/);
    assert.doesNotMatch(out, /run-report/);
    assert.match(out, /0 unrecognized/);
  });
});

test('the diff image of one screenshot against the Run\'s Reference opens from its Run', async () => {
  await withApp(async (base, { bank }) => {
    referenceForA1(bank);
    const { ended } = await followRun(base);
    assert.equal((await postRun(base, {})).status, 202);
    await ended;
    const diff = (run, p) => fetch(`${base}/api/run/diff-image?run=${encodeURIComponent(run)}&path=${encodeURIComponent(p)}`);

    const res = await diff('amspirit/dev', 'A1_CRTC0_B.png');
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('content-type'), 'image/png');
    const img = PNG.sync.read(Buffer.from(await res.arrayBuffer()));
    assert.deepEqual([img.width, img.height], [1, 1]);

    assert.equal((await diff('amspirit/dev', 'A1_CRTC0_C.png')).status, 422, 'sizes differ');
    assert.equal((await diff('amspirit/dev', 'A1_CRTC0_D.png')).status, 404, 'no Reference screenshot');
    assert.equal((await diff('amspirit/dev', 'A1_CRTC1_A.png')).status, 404, 'not in the Run');
  });
});

test('the diff image keeps the confinement rules: single values, listed Runs, paths inside their Run', async () => {
  await withApp(async (base, { bank, root }) => {
    referenceForA1(bank);
    const { ended } = await followRun(base);
    assert.equal((await postRun(base, {})).status, 202);
    await ended;
    fs.writeFileSync(path.join(root, 'secret.png'), png(1, 1, [1, 2, 3]));
    fs.symlinkSync(path.join(root, 'secret.png'), path.join(bank, 'amspirit', 'dev', 'link.png'));
    // A Run without a report has no Reference.
    putReference(bank, 'A1_CRTC0_A.png', png(1, 1, liteColour('0001')));

    for (const query of [
      'path=A1_CRTC0_A.png',
      'run=amspirit/dev',
      'run=amspirit/dev&run=amspirit/dev&path=A1_CRTC0_A.png',
      'run=amspirit/dev&path=A1_CRTC0_A.png&path=A1_CRTC0_B.png',
      'run=amspirit/nope&path=A1_CRTC0_A.png',
      'run=amspirit/0.953&path=A1_CRTC0_A.png',
      'run=..&path=PictureBank/amspirit/dev/A1_CRTC0_A.png',
      'run=amspirit/dev&path=../../../secret.png',
      'run=amspirit/dev&path=link.png',
      'run=amspirit/dev&path=/etc/passwd',
    ]) {
      const res = await fetch(`${base}/api/run/diff-image?${query}`);
      assert.equal(res.status, 400, query);
      assert.ok((await res.json()).error, query);
    }
  });
});
