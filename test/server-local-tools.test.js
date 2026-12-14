// The pixel-diff compare routes are local tools: the public site must not
// serve them, and locally they only read inside the runs directory.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { PNG } = require('pngjs');

const { createApp } = require(path.join(__dirname, '..', 'server.js'));

function writePng(file, rgb) {
  const png = new PNG({ width: 2, height: 2 });
  for (let i = 0; i < png.data.length; i += 4) {
    png.data[i] = rgb[0]; png.data[i + 1] = rgb[1]; png.data[i + 2] = rgb[2]; png.data[i + 3] = 255;
  }
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, PNG.sync.write(png));
}

// PictureBank with two Runs sharing one screenshot, plus an image outside it.
function makeBank() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'shakerland-'));
  const bank = path.join(root, 'PictureBank');
  writePng(path.join(bank, 'amspirit', 'a', 'A1_CRTC0_A.png'), [0, 0, 0]);
  writePng(path.join(bank, 'amspirit', 'b', 'A1_CRTC0_A.png'), [255, 255, 255]);
  writePng(path.join(root, 'outside', 'secret.png'), [128, 0, 0]);
  return { root, bank, cache: path.join(root, 'cache') };
}

async function withServer(opts, fn) {
  const { root, bank, cache } = makeBank();
  const app = createApp({ picturesDir: bank, runsDir: bank, compareCacheDir: cache, ...opts });
  const server = app.listen(0);
  await new Promise(resolve => server.once('listening', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    await fn(base, { root, bank });
  } finally {
    await new Promise(resolve => server.close(resolve));
    fs.rmSync(root, { recursive: true, force: true });
  }
}

const COMPARE_ROUTES = [
  '/api/runs',
  '/api/compare?runA=amspirit/a&runB=amspirit/b',
  '/api/compare/diff-image?runA=amspirit/a&runB=amspirit/b&path=A1_CRTC0_A.png',
  '/runs/amspirit/a/A1_CRTC0_A.png',
];

test('public site serves no compare route', async () => {
  await withServer({ localTools: false }, async (base) => {
    for (const route of COMPARE_ROUTES) {
      const res = await fetch(base + route);
      assert.equal(res.status, 404, route);
    }
  });
});

test('the compare routes are off unless asked for', async () => {
  await withServer({}, async (base) => {
    assert.equal((await fetch(base + '/api/runs')).status, 404);
  });
});

test('public site does not serve the compare page', async () => {
  await withServer({ localTools: false }, async (base) => {
    for (const route of ['/compare', '/compare.html']) {
      const html = await (await fetch(base + route)).text();
      assert.ok(!html.includes('/js/compare.js'), `compare.html served at ${route}`);
    }
  });
});

test('locally, two listed runs are compared', async () => {
  await withServer({ localTools: true }, async (base) => {
    const res = await fetch(base + '/api/compare?runA=amspirit/a&runB=amspirit/b');
    assert.equal(res.status, 200);
    const report = await res.json();
    assert.equal(report.runA, 'amspirit/a');
    assert.equal(report.runB, 'amspirit/b');
    assert.equal(report.results.length, 1);
    const diff = await fetch(base + '/api/compare/diff-image?runA=amspirit/a&runB=amspirit/b&path=A1_CRTC0_A.png');
    assert.equal(diff.status, 200);
  });
});

test('locally, a run that is not listed is refused', async () => {
  await withServer({ localTools: true }, async (base) => {
    for (const route of [
      '/api/compare?runA=amspirit/a&runB=../outside',
      '/api/compare?runA=amspirit&runB=amspirit/b',
      '/api/compare/diff-image?runA=../outside&runB=amspirit/b&path=secret.png',
    ]) {
      const res = await fetch(base + route);
      assert.equal(res.status, 400, route);
    }
  });
});

test('locally, an image path leaving its run is refused', async () => {
  await withServer({ localTools: true }, async (base) => {
    for (const route of [
      '/api/compare/diff-image?runA=amspirit/a&runB=amspirit/b&path=../../../outside/secret.png',
      '/api/compare/diff-image?runA=amspirit/a&runB=amspirit/b&path=A1_CRTC0_A.png&pathB=../../../outside/secret.png',
    ]) {
      const res = await fetch(base + route);
      assert.equal(res.status, 400, route);
    }
  });
});

test('locally, a repeated query parameter is refused', async () => {
  await withServer({ localTools: true }, async (base) => {
    for (const route of [
      '/api/compare?runA=amspirit/a&runA=amspirit/b&runB=amspirit/b',
      '/api/compare/diff-image?runA=amspirit/a&runB=amspirit/b&path=A1_CRTC0_A.png&path=A1_CRTC0_A.png',
      '/api/compare/diff-image?runA=amspirit/a&runB=amspirit/b&path=A1_CRTC0_A.png&pathB=x&pathB=y',
    ]) {
      const res = await fetch(base + route);
      assert.equal(res.status, 400, route);
    }
  });
});

test('locally, a symlink leading out of its run is refused', async () => {
  await withServer({ localTools: true }, async (base, { root, bank }) => {
    fs.symlinkSync(path.join(root, 'outside', 'secret.png'), path.join(bank, 'amspirit', 'a', 'link.png'));
    const res = await fetch(base + '/api/compare/diff-image?runA=amspirit/a&runB=amspirit/b&path=link.png&pathB=A1_CRTC0_A.png');
    assert.equal(res.status, 400);
  });
});
