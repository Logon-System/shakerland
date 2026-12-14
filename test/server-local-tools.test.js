// /run is the only tool that runs and compares SHAKER Tests: the former
// /compare page and its routes are served by no site, local or public.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const { createApp } = require(path.join(__dirname, '..', 'server.js'));

async function withServer(opts, fn) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'shakerland-'));
  const bank = path.join(root, 'PictureBank');
  fs.mkdirSync(path.join(bank, 'amspirit', 'a'), { recursive: true });
  const app = createApp({ picturesDir: bank, dataDir: root, ...opts });
  const server = app.listen(0);
  await new Promise(resolve => server.once('listening', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    await fn(base);
  } finally {
    await new Promise(resolve => server.close(resolve));
    fs.rmSync(root, { recursive: true, force: true });
  }
}

const COMPARE_ROUTES = [
  '/api/runs',
  '/api/compare?runA=amspirit/a&runB=amspirit/b',
  '/api/compare/diff-image?runA=amspirit/a&runB=amspirit/b&path=A1_CRTC0_A.png',
];

for (const localTools of [false, true]) {
  test(`no compare route${localTools ? ', even with local tools' : ''}`, async () => {
    await withServer({ localTools }, async (base) => {
      for (const route of COMPARE_ROUTES) {
        const res = await fetch(base + route);
        assert.equal(res.status, 404, route);
      }
    });
  });

  test(`no compare page${localTools ? ', even with local tools' : ''}`, async () => {
    await withServer({ localTools }, async (base) => {
      for (const route of ['/compare', '/compare.html', '/js/compare.js', '/js/compare-runs.js']) {
        const body = await (await fetch(base + route)).text();
        assert.ok(!/compare(-runs)?\.js|runAOptions/.test(body), `compare page or script served at ${route}`);
      }
    });
  });
}
