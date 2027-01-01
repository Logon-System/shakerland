// Menu snapshots of /run: taken once per module × CRTC type, kept in a local
// cache, and retaken when the lite identity, the SHAKER disk or the head
// played (from the module CSL) changes.
// lite is the fake of fake-lite.js.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const { createApp } = require(path.join(__dirname, '..', 'server.js'));
const { startFakeLite } = require('./fake-lite');
const { REFERENCE } = require('./reference-arch');

const SHAKER_CSL = path.join(__dirname, '..', 'public', 'Shaker_CSL');
const SHAKER_DSK = path.join(SHAKER_CSL, 'shaker27.dsk');

async function withApp(fn) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'shakerland-menu-'));
  const bank = path.join(root, 'PictureBank');
  fs.mkdirSync(bank, { recursive: true });
  const dskPath = path.join(root, 'shaker27.dsk');
  fs.copyFileSync(SHAKER_DSK, dskPath);
  const cslDir = path.join(root, 'Shaker_CSL');
  fs.cpSync(SHAKER_CSL, cslDir, { recursive: true, filter: (src) => !src.endsWith('.dsk') });
  const lite = await startFakeLite({ dir: path.join(root, 'lite') });
  const app = createApp({
    picturesDir: bank,
    cacheRoot: root,
    dskPath,
    cslDir,
    localTools: true,
    lite: { attachedUrl: lite.url },
  });
  const server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    await fn(base, { root, lite, dskPath, cslDir });
  } finally {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
    await lite.close();
    fs.rmSync(root, { recursive: true, force: true });
  }
}

// Starts a Run and resolves to its progress events, up to its end. The
// events are read after the start: they are replayed from the Run's start.
async function run(base, body) {
  const res = await fetch(base + '/api/run', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ target: 'attached', name: 'amspirit/dev', reference: REFERENCE, ...body }),
  });
  assert.equal(res.status, 202);
  const reader = (await fetch(base + '/api/run/events')).body.getReader();
  const received = [];
  const decoder = new TextDecoder();
  let buf = '';
  for (;;) {
    const { value, done } = await reader.read();
    if (done) throw new Error('events ended before the Run');
    buf += decoder.decode(value, { stream: true });
    let at;
    while ((at = buf.indexOf('\n\n')) !== -1) {
      const block = buf.slice(0, at);
      buf = buf.slice(at + 2);
      const data = block.split('\n').filter((l) => l.startsWith('data: ')).map((l) => l.slice(6)).join('\n');
      if (!data) continue;
      const e = JSON.parse(data);
      received.push(e);
      if (e.type === 'run-ended') {
        reader.cancel().catch(() => {});
        assert.equal(e.status, 'done', e.message);
        return received;
      }
    }
  }
}

const menuSteps = (events) => events.filter((e) => e.type === 'step' && e.step === 'menu-snapshot').map((e) => `${e.module} ${e.crtc}`);
// A head runs the module and waits for no SHAKER code (BO's Test slice also runs it).
const headsPlayed = (lite) => lite.scripts.filter((s) => /RUN"SHAKE27/.test(s) && !/^\s*wait_ssm\b/m.test(s)).length;
const snapshotsRestored = (lite) => lite.media.filter((m) => /\.sna$/i.test(m.name));

test('a second Run on the same module × CRTC type reuses the Menu snapshot', async () => {
  await withApp(async (base, { lite }) => {
    const first = await run(base, { tests: ['A1'], crtcs: [0] });
    assert.deepEqual(menuSteps(first), ['A 0']);
    assert.equal(headsPlayed(lite), 1);
    const taken = snapshotsRestored(lite)[0].bytes;

    const second = await run(base, { tests: ['A2'], crtcs: [0] });
    assert.deepEqual(menuSteps(second), []);
    assert.equal(headsPlayed(lite), 1, 'no head CSL played');
    const restored = snapshotsRestored(lite);
    assert.equal(restored.length, 2);
    assert.deepEqual(restored[1].bytes, taken);
    assert.equal(second.filter((e) => e.type === 'screenshot').length > 0, true);
  });
});

test('a new lite build makes the next Run take a new Menu snapshot', async () => {
  await withApp(async (base, { lite }) => {
    await run(base, { tests: ['A1'], crtcs: [0] });
    lite.setBuild({ core: 2491683 });
    assert.deepEqual(menuSteps(await run(base, { tests: ['A1'], crtcs: [0] })), ['A 0']);
    assert.equal(headsPlayed(lite), 2);
    lite.setBuild({ version: '1.15.5' });
    assert.deepEqual(menuSteps(await run(base, { tests: ['A1'], crtcs: [0] })), ['A 0']);
    lite.setBuild({ frontend: 'qt' });
    assert.deepEqual(menuSteps(await run(base, { tests: ['A1'], crtcs: [0] })), ['A 0']);
    assert.equal(headsPlayed(lite), 4);
  });
});

test('a changed SHAKER disk makes the next Run take a new Menu snapshot', async () => {
  await withApp(async (base, { lite, dskPath }) => {
    await run(base, { tests: ['A1'], crtcs: [0] });
    fs.appendFileSync(dskPath, Buffer.from([0]));
    assert.deepEqual(menuSteps(await run(base, { tests: ['A1'], crtcs: [0] })), ['A 0']);
    assert.equal(headsPlayed(lite), 2);
  });
});

test('a changed head of the module CSL makes the next Run take a new Menu snapshot', async () => {
  await withApp(async (base, { lite, cslDir }) => {
    await run(base, { tests: ['A1'], crtcs: [0] });
    const csl = path.join(cslDir, 'MODULE_A', 'SHAKER-A-0.CSL');
    fs.writeFileSync(csl, fs.readFileSync(csl, 'utf8').replace(/^reset\b/m, 'reset\nwait 1000'));
    assert.deepEqual(menuSteps(await run(base, { tests: ['A1'], crtcs: [0] })), ['A 0']);
    assert.equal(headsPlayed(lite), 2);
  });
});

test('Menu snapshots are kept per module × CRTC type', async () => {
  await withApp(async (base, { lite }) => {
    assert.deepEqual(menuSteps(await run(base, { tests: ['A1'], crtcs: [0] })), ['A 0']);
    assert.deepEqual(menuSteps(await run(base, { tests: ['A1', 'BO'], crtcs: [0, 1] })), ['A 1', 'B 1']);
    assert.deepEqual(menuSteps(await run(base, { tests: ['A1', 'BO'], crtcs: [0, 1] })), []);
    assert.equal(headsPlayed(lite), 3);
  });
});

test('the local caches of /run live in cache/, ignored by git', () => {
  const { execFileSync } = require('child_process');
  const repo = path.join(__dirname, '..');
  for (const file of ['cache/menu-snapshots/A_CRTC0_x.sna', 'cache/reference-cache/cpc/CPC/A1_CRTC0_A.webp']) {
    const out = execFileSync('git', ['check-ignore', file], { cwd: repo, encoding: 'utf8' });
    assert.equal(out.trim(), file);
  }
});
