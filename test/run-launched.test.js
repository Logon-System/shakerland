// /run with a lite launched by Shakerland (headless or windowed binary). The
// binary is the fake lite packaged as an executable (fake-lite-bin.js): real
// lite is checked by hand only.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const { createApp } = require(path.join(__dirname, '..', 'server.js'));
const { startFakeLite } = require('./fake-lite');
const { REFERENCE } = require('./reference-arch');
const { binaryIdentity, launchedIdentity } = require('../lib/open-lite');

const FAKE_BIN = path.join(__dirname, 'fake-lite-bin.js');

// `env`: the fake lite's test knobs (see fake-lite-bin.js), set for the test.
async function withApp({ lite, env = {} }, fn) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'shakerland-launch-'));
  const bank = path.join(root, 'PictureBank');
  fs.mkdirSync(bank, { recursive: true });
  const log = path.join(root, 'fake-lite.log');
  const knobs = { FAKE_LITE_LOG: log, ...env };
  const saved = Object.fromEntries(Object.keys(knobs).map((k) => [k, process.env[k]]));
  Object.assign(process.env, knobs);
  const attached = await startFakeLite({ dir: path.join(root, 'attached') });
  const liteOpt = typeof lite === 'function' ? lite({ attached }) : lite;
  const app = createApp({ picturesDir: bank, cacheRoot: root, localTools: true, lite: liteOpt });
  const server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  // The fake lites launched so far: { pid, argv, cwd }.
  const launched = () => (fs.existsSync(log) ? fs.readFileSync(log, 'utf8').trim().split('\n').map((l) => JSON.parse(l)) : []);
  try {
    await fn(base, { root, bank, attached, launched });
  } finally {
    for (const { pid } of launched()) if (alive(pid)) process.kill(pid, 'SIGKILL');
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
    await attached.close();
    for (const [k, v] of Object.entries(saved)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
    fs.rmSync(root, { recursive: true, force: true });
  }
}

function alive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

test('GET /api/run/targets lists every configured lite', async () => {
  await withApp({ lite: ({ attached }) => ({ headlessBin: FAKE_BIN, windowedBin: '/opt/lite/amspirit-lite', attachedUrl: attached.url }) }, async (base, { attached }) => {
    const targets = await (await fetch(base + '/api/run/targets')).json();
    assert.deepEqual(targets.map((t) => [t.id, t.kind, t.bin || t.url]), [
      ['headless', 'launched', FAKE_BIN],
      ['windowed', 'launched', '/opt/lite/amspirit-lite'],
      ['attached', 'attached', attached.url],
    ]);
  });
});

test('a launched lite alone makes /run available', async () => {
  await withApp({ lite: { windowedBin: FAKE_BIN } }, async (base) => {
    assert.equal((await fetch(base + '/run')).status, 200);
    const targets = await (await fetch(base + '/api/run/targets')).json();
    assert.deepEqual(targets.map((t) => t.id), ['windowed']);
  });
});

const postRun = (base, body) => fetch(base + '/api/run', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ target: 'headless', name: 'amspirit/dev', tests: ['A1'], crtcs: [0], reference: REFERENCE, ...body }),
});

// Opens /api/run/events; resolves to the events of the Run named `run`, from
// its start to its end (the events of a previous Run, replayed first, are
// dropped).
async function followRun(base, run = 'amspirit/dev') {
  const res = await fetch(base + '/api/run/events');
  assert.equal(res.status, 200);
  const reader = res.body.getReader();
  return (async () => {
    const events = [];
    const decoder = new TextDecoder();
    let buf = '';
    let started = false;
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
        if (e.type === 'run-started' && e.run === run) started = true;
        if (!started) continue;
        events.push(e);
        if (e.type === 'run-ended') {
          reader.cancel().catch(() => {});
          return events;
        }
      }
    }
  })();
}

test('a Run on a launched lite stores its screenshots, then quits lite', async () => {
  await withApp({ lite: { headlessBin: FAKE_BIN }, env: { FAKE_LITE_BOOT_MS: '300' } }, async (base, { bank, launched }) => {
    const ended = followRun(base);
    assert.equal((await postRun(base, {})).status, 202);
    const events = await ended;
    assert.deepEqual(events.at(-1), { type: 'run-ended', run: 'amspirit/dev', status: 'done' });
    assert.deepEqual(fs.readdirSync(path.join(bank, 'amspirit', 'dev')).filter((f) => f.endsWith('.png')).sort(),
      ['A1_CRTC0_A.png', 'A1_CRTC0_B.png', 'A1_CRTC0_C.png', 'A1_CRTC0_D.png', 'A1_CRTC0_E.png']);

    const report = JSON.parse(fs.readFileSync(path.join(bank, 'amspirit', 'dev', 'run-report.json'), 'utf8'));
    assert.equal(report.lite.identity, launchedIdentity(FAKE_BIN));
    assert.equal(report.lite.version, '1.15.4');

    const [lite, ...others] = launched();
    assert.deepEqual(others, []);
    assert.ok(lite.argv.includes('--ssm'));
    assert.equal(lite.argv[lite.argv.indexOf('-C') + 1].startsWith(lite.cwd), true, 'its configuration stays in the Run working folder');
    assert.equal(alive(lite.pid), false, 'no lite process remains');
    assert.equal(fs.existsSync(lite.cwd), false, 'the Run working folder is removed');
  });
});

test('a Run without a name on a launched lite is named after its --version and the time it started', async () => {
  await withApp({ lite: { headlessBin: FAKE_BIN } }, async (base, { bank, launched }) => {
    const res = await postRun(base, { name: '' });
    assert.equal(res.status, 202);
    const { run } = await res.json();
    assert.match(run, /^amspirit\/1\.15\.4-\d{4}-\d{2}-\d{2}_\d{2}h\d{2}$/);
    const events = await followRun(base, run);
    assert.equal(events.at(-1).status, 'done');
    assert.ok(fs.existsSync(path.join(bank, run, 'run-report.json')));
    assert.equal(launched().length, 1, '--version starts no emulation');
  });
});

test('a Run without a name is refused (502) when lite cannot give its version', async () => {
  await withApp({ lite: { headlessBin: path.join(os.tmpdir(), 'no-such-lite') } }, async (base, { bank }) => {
    const res = await postRun(base, { name: '' });
    assert.equal(res.status, 502);
    assert.match((await res.json()).error, /cannot be named/);
    assert.equal(fs.existsSync(path.join(bank, 'amspirit')), false);
  });
});

test('a launched lite gets the ROM folder when one is configured, and none otherwise', async () => {
  for (const [romPath, expected] of [['/opt/lite/ROMs', ['-R', '/opt/lite/ROMs']], [null, []]]) {
    await withApp({ lite: { headlessBin: FAKE_BIN, romPath } }, async (base, { launched }) => {
      const ended = followRun(base);
      assert.equal((await postRun(base, {})).status, 202);
      assert.equal((await ended).at(-1).status, 'done');
      const { argv } = launched()[0];
      const at = argv.indexOf('-R');
      assert.deepEqual(at === -1 ? [] : argv.slice(at, at + 2), expected);
    });
  }
});

// The module CSLs assume an English ROM. The Menu snapshots are keyed by the
// lite identity, which names the ROM language.
test('a launched lite runs with the English ROM', async () => {
  await withApp({ lite: { headlessBin: FAKE_BIN } }, async (base, { launched }) => {
    const ended = followRun(base);
    assert.equal((await postRun(base, {})).status, 202);
    assert.equal((await ended).at(-1).status, 'done');
    const { argv } = launched()[0];
    const at = argv.indexOf('-l');
    assert.deepEqual(argv.slice(at, at + 2), ['-l', 'EN']);
  });
});

test('a launched lite that exits mid-Run ends the Run failed, with its last output', async () => {
  await withApp({ lite: { headlessBin: FAKE_BIN }, env: { FAKE_LITE_DIE_ON_SCRIPT: '2' } }, async (base, { launched }) => {
    const ended = followRun(base);
    assert.equal((await postRun(base, { tests: ['A1', 'A2'] })).status, 202);
    const last = (await ended).at(-1);
    assert.equal(last.status, 'failed');
    assert.match(last.message, /exited with status 3/);
    assert.match(last.message, /fake lite: segmentation fault in script 2/);
    const [lite] = launched();
    assert.equal(alive(lite.pid), false, 'no lite process remains');
    assert.equal(fs.existsSync(lite.cwd), false);
  });
});

test('a launched lite that fails to start ends the Run failed, with its last output', async () => {
  await withApp({ lite: { headlessBin: FAKE_BIN }, env: { FAKE_LITE_NO_START: '1' } }, async (base, { launched }) => {
    const ended = followRun(base);
    assert.equal((await postRun(base, {})).status, 202);
    const last = (await ended).at(-1);
    assert.equal(last.status, 'failed');
    assert.match(last.message, /exited with status 2/);
    assert.match(last.message, /fake lite: cannot open the display/);
    assert.equal(fs.existsSync(launched()[0].cwd), false);
  });
});

test('a launched lite whose binary is missing ends the Run failed', async () => {
  await withApp({ lite: { headlessBin: '/nonexistent/amspirit-lite' } }, async (base) => {
    const ended = followRun(base);
    assert.equal((await postRun(base, {})).status, 202);
    const last = (await ended).at(-1);
    assert.equal(last.status, 'failed');
    assert.match(last.message, /\/nonexistent\/amspirit-lite/);
  });
});

test('a launched lite that never gets ready is quit and ends the Run failed', async () => {
  await withApp({ lite: { headlessBin: FAKE_BIN, startTimeoutMs: 1000 }, env: { FAKE_LITE_BOOT_MS: '60000' } }, async (base, { launched }) => {
    const ended = followRun(base);
    assert.equal((await postRun(base, {})).status, 202);
    const last = (await ended).at(-1);
    assert.equal(last.status, 'failed');
    assert.match(last.message, /not ready after/);
    assert.match(last.message, /fake lite: web server on port/);
    assert.equal(alive(launched()[0].pid), false, 'no lite process remains');
  });
});

test('an attached lite is still answering after the Run', async () => {
  await withApp({ lite: ({ attached }) => ({ headlessBin: FAKE_BIN, attachedUrl: attached.url }) }, async (base, { attached, launched }) => {
    const ended = followRun(base);
    assert.equal((await postRun(base, { target: 'attached' })).status, 202);
    assert.equal((await ended).at(-1).status, 'done');
    assert.equal(attached.quits, 0);
    assert.equal((await fetch(attached.url + '/api/ping')).status, 200);
    assert.deepEqual(launched(), [], 'no lite launched for an attached target');
  });
});

test('a launched lite is known by the hash of its binary', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'shakerland-bin-'));
  try {
    fs.writeFileSync(path.join(dir, 'a'), 'build 1');
    fs.writeFileSync(path.join(dir, 'b'), 'build 1');
    fs.writeFileSync(path.join(dir, 'c'), 'build 2');
    assert.equal(binaryIdentity(path.join(dir, 'a')), 'binary sha256:4ba0d1825bdde359ce65cb7a1775c82fde403b82583fa9f66d6aa9a6417729d7');
    assert.equal(binaryIdentity(path.join(dir, 'b')), binaryIdentity(path.join(dir, 'a')));
    assert.notEqual(binaryIdentity(path.join(dir, 'a')), binaryIdentity(path.join(dir, 'c')));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('Menu snapshots are kept per launched binary, even for one lite version', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'shakerland-bin-'));
  const otherBuild = path.join(dir, 'amspirit-lite');
  fs.writeFileSync(otherBuild, `#!/bin/sh\n# another build, same version\nexec node ${JSON.stringify(FAKE_BIN)} "$@"\n`, { mode: 0o755 });
  try {
    await withApp({ lite: { headlessBin: FAKE_BIN, windowedBin: otherBuild } }, async (base) => {
      let runs = 0;
      const snapshotSteps = async (target) => {
        const name = `amspirit/dev${++runs}`;
        const ended = followRun(base, name);
        assert.equal((await postRun(base, { target, name })).status, 202);
        const events = await ended;
        assert.equal(events.at(-1).status, 'done');
        return events.filter((e) => e.type === 'step').length;
      };
      assert.equal(await snapshotSteps('headless'), 1);
      assert.equal(await snapshotSteps('headless'), 0, 'same binary: cached Menu snapshot');
      assert.equal(await snapshotSteps('windowed'), 1, 'another binary: a new Menu snapshot');
    });
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('the identity of a launched lite names its binary and its ROM language', () => {
  assert.equal(launchedIdentity(FAKE_BIN), `${binaryIdentity(FAKE_BIN)} rom EN`);
});
