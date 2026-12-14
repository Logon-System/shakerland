// /run looks a Reference screenshot up in the local PictureBank first, then
// on the public Shakerland site (a fake here, on a free port: the real site
// is never fetched). A real-CPC Reference gets no pixel diff: `by-eye`.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { PNG } = require('pngjs');

const { createApp } = require(path.join(__dirname, '..', 'server.js'));
const { startFakeLite } = require('./fake-lite');

// A fake public site serving `files` ({ '/images/…': bytes }) and recording
// the paths asked for. Like the real one, it answers any other path with its
// welcome page, 200 text/html.
async function startFakePublicSite(files) {
  const requests = [];
  const server = http.createServer((req, res) => {
    requests.push(req.url);
    const body = files[req.url];
    if (!body) { res.writeHead(200, { 'Content-Type': 'text/html; charset=UTF-8' }); res.end('<!DOCTYPE html><title>Shakerland</title>'); return; }
    res.writeHead(200, { 'Content-Type': req.url.endsWith('.webp') ? 'image/webp' : 'image/png' });
    res.end(body);
  });
  server.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  return {
    url: `http://127.0.0.1:${server.address().port}`,
    requests,
    close: () => new Promise((resolve) => { server.closeAllConnections(); server.close(resolve); }),
  };
}

async function withApp(publicFiles, fn) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'shakerland-run-public-'));
  const bank = path.join(root, 'PictureBank');
  fs.mkdirSync(bank, { recursive: true });
  const lite = await startFakeLite({ dir: path.join(root, 'lite') });
  const site = await startFakePublicSite(publicFiles);
  const app = createApp({
    picturesDir: bank, runsDir: bank, compareCacheDir: path.join(root, 'cache'),
    localTools: true, lite: { attachedUrl: lite.url }, publicSiteUrl: site.url,
  });
  const server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    await fn(base, { root, bank, site });
  } finally {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
    await lite.close();
    await site.close();
    fs.rmSync(root, { recursive: true, force: true });
  }
}

// Plays A1 on CRTC 0 (codes 0001–0005, screenshots A–E) against `reference`
// and resolves to the Run's events.
async function runA1(base, reference) {
  const events = await fetch(base + '/api/run/events');
  const posted = await fetch(base + '/api/run', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ target: 'attached', name: 'amspirit/dev', tests: ['A1'], crtcs: [0], reference }),
  });
  assert.equal(posted.status, 202);
  const reader = events.body.getReader();
  const decoder = new TextDecoder();
  const out = [];
  let buf = '';
  for (;;) {
    const { value, done } = await reader.read();
    if (done) return out;
    buf += decoder.decode(value, { stream: true });
    let at;
    while ((at = buf.indexOf('\n\n')) !== -1) {
      const line = buf.slice(0, at).split('\n').find((l) => l.startsWith('data: '));
      buf = buf.slice(at + 2);
      if (!line) continue;
      const e = JSON.parse(line.slice(6));
      out.push(e);
      if (e.type === 'run-ended') { reader.cancel().catch(() => {}); return out; }
    }
  }
}

function png(width, height, [r, g, b]) {
  const img = new PNG({ width, height });
  for (let i = 0; i < width * height; i++) img.data.set([r, g, b, 255], i * 4);
  return PNG.sync.write(img);
}

// The colour of the fake lite's 1×1 screenshot for a SHAKER code.
const liteColour = (code) => { const n = parseInt(code, 16); return [n & 0xff, (n >> 8) & 0xff, 0]; };

const shotsOf = (events) => events.filter((e) => e.type === 'screenshot')
  .map((e) => [e.file, e.comparison.status, e.comparison.reference && e.comparison.reference.source]);

test('a Reference screenshot absent locally is fetched from the public site and compared', async () => {
  const publicFiles = {
    '/images/amspirit/0.953/A1_CRTC0_B.png': png(1, 1, liteColour('0002')),
    '/images/amspirit/0.953/A1_CRTC0_C.png': png(1, 1, [255, 255, 255]),
    '/images/amspirit/0.953/A1_CRTC0_E.png': png(1, 1, [255, 255, 255]),
  };
  await withApp(publicFiles, async (base, { root, bank, site }) => {
    const local = path.join(bank, 'amspirit', '0.953');
    fs.mkdirSync(local, { recursive: true });
    fs.writeFileSync(path.join(local, 'A1_CRTC0_A.png'), png(1, 1, liteColour('0001')));
    fs.writeFileSync(path.join(local, 'A1_CRTC0_E.png'), png(1, 1, liteColour('0005')));

    const events = await runA1(base, 'amspirit/0.953');
    assert.equal(events.at(-1).status, 'done');
    assert.deepEqual(shotsOf(events), [
      ['A1_CRTC0_A.png', 'match', 'local'],
      ['A1_CRTC0_B.png', 'match', 'public'],
      ['A1_CRTC0_C.png', 'diff', 'public'],
      ['A1_CRTC0_D.png', 'missing-reference', undefined],
      ['A1_CRTC0_E.png', 'match', 'local'],
    ]);
    // Local first: the public site is never asked for a local screenshot.
    assert.ok(!site.requests.some((u) => /A1_CRTC0_[AE]/.test(u)), site.requests.join(' '));

    // The welcome page the site answers for D is no screenshot: never cached.
    const cached = path.join(root, 'reference-cache', 'amspirit', '0.953');
    assert.deepEqual(fs.readdirSync(cached).sort(), ['A1_CRTC0_B.png', 'A1_CRTC0_C.png']);

    // The diff image uses the fetched Reference screenshot too.
    const res = await fetch(`${base}/api/run/diff-image?run=amspirit%2Fdev&path=A1_CRTC0_C.png`);
    assert.equal(res.status, 200);
  });
});

test('the page shows the Reference screenshot used, wherever it came from', async () => {
  const publicFiles = { '/images/amspirit/0.953/A1_CRTC0_B.png': png(1, 1, [9, 9, 9]) };
  await withApp(publicFiles, async (base, { bank }) => {
    const local = path.join(bank, 'amspirit', '0.953');
    fs.mkdirSync(local, { recursive: true });
    fs.writeFileSync(path.join(local, 'A1_CRTC0_A.png'), png(1, 1, [7, 7, 7]));
    await runA1(base, 'amspirit/0.953');
    const ref = (p) => fetch(`${base}/api/run/reference-image?run=amspirit%2Fdev&path=${p}`);

    for (const [p, colour] of [['A1_CRTC0_A.png', [7, 7, 7]], ['A1_CRTC0_B.png', [9, 9, 9]]]) {
      const res = await ref(p);
      assert.equal(res.status, 200, p);
      const img = PNG.sync.read(Buffer.from(await res.arrayBuffer()));
      assert.deepEqual([...img.data.subarray(0, 3)], colour, p);
    }
    assert.equal((await ref('A1_CRTC0_D.png')).status, 404, 'absent from both');
    assert.equal((await ref('..%2F..%2Fsecret.png')).status, 400, 'outside its Run');
    assert.equal((await fetch(`${base}/api/run/reference-image?run=amspirit%2Fnope&path=A1_CRTC0_A.png`)).status, 400);
  });
});

test('a real-CPC Reference gives by-eye entries and no diff image', async () => {
  const publicFiles = { '/images/cpc/CPC/A1_CRTC0_B.webp': Buffer.from('a WebP photo') };
  await withApp(publicFiles, async (base, { bank }) => {
    const local = path.join(bank, 'cpc', 'CPC');
    fs.mkdirSync(local, { recursive: true });
    fs.writeFileSync(path.join(local, 'A1_CRTC0_A.webp'), Buffer.from('another WebP photo'));

    const events = await runA1(base, 'cpc/CPC');
    assert.equal(events.at(-1).status, 'done');
    assert.deepEqual(shotsOf(events), [
      ['A1_CRTC0_A.png', 'by-eye', 'local'],
      ['A1_CRTC0_B.png', 'by-eye', 'public'],
      ['A1_CRTC0_C.png', 'missing-reference', undefined],
      ['A1_CRTC0_D.png', 'missing-reference', undefined],
      ['A1_CRTC0_E.png', 'missing-reference', undefined],
    ]);
    const report = JSON.parse(fs.readFileSync(path.join(bank, 'amspirit', 'dev', 'run-report.json'), 'utf8'));
    assert.deepEqual(report.screenshots[1], {
      test: 'A1', subtest: 'B', crtc: 0, file: 'A1_CRTC0_B.png', status: 'by-eye',
      reference: { source: 'public', name: 'A1_CRTC0_B.webp' },
    });

    const diff = await fetch(`${base}/api/run/diff-image?run=amspirit%2Fdev&path=A1_CRTC0_A.png`);
    assert.equal(diff.status, 422);
    assert.match((await diff.json()).error, /real CPC/);

    const ref = await fetch(`${base}/api/run/reference-image?run=amspirit%2Fdev&path=A1_CRTC0_B.png`);
    assert.equal(ref.status, 200);
    assert.equal(Buffer.from(await ref.arrayBuffer()).toString(), 'a WebP photo');
  });
});
