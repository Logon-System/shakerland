// /run drives an amspirit lite to run SHAKER Tests: a local tool, served only
// with local tools on and a lite configured. lite is the fake of fake-lite.js.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const { createApp } = require(path.join(__dirname, '..', 'server.js'));
const { startFakeLite } = require('./fake-lite');
const { REFERENCE } = require('./reference-arch');
const { autoRunName } = require('../lib/run-paths');

async function withApp(opts, fn) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'shakerland-run-'));
  const bank = path.join(root, 'PictureBank');
  fs.mkdirSync(bank, { recursive: true });
  const lite = await startFakeLite({ dir: path.join(root, 'lite') });
  const liteOpt = opts.lite === undefined ? { attachedUrl: lite.url } : opts.lite;
  const app = createApp({ picturesDir: bank, cacheRoot: root, ...opts, lite: liteOpt });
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

const RUN_ROUTES = ['/run', '/run.html', '/js/run.js', '/api/run/targets', '/api/run/events'];

test('without local tools, /run and its API answer 404', async () => {
  await withApp({ localTools: false }, async (base) => {
    for (const route of [...RUN_ROUTES, 'POST /api/run']) {
      const [method, url] = route.startsWith('POST ') ? ['POST', route.slice(5)] : ['GET', route];
      const res = await fetch(base + url, { method });
      assert.equal(res.status, 404, route);
    }
  });
});

test('with local tools but no lite configured, /run and its API answer 404', async () => {
  await withApp({ localTools: true, lite: null }, async (base) => {
    for (const route of RUN_ROUTES) {
      const res = await fetch(base + route);
      assert.equal(res.status, 404, route);
    }
    assert.equal((await fetch(base + '/api/run', { method: 'POST' })).status, 404);
  });
});

test('with local tools and an attached lite, /run is served and lists the lite', async () => {
  await withApp({ localTools: true }, async (base, { lite }) => {
    const page = await fetch(base + '/run');
    assert.equal(page.status, 200);
    assert.match(await page.text(), /\/js\/run\.js/);
    const targets = await (await fetch(base + '/api/run/targets')).json();
    assert.deepEqual(targets.map((t) => [t.id, t.url]), [['attached', lite.url]]);
  });
});

const postRun = (base, body) => fetch(base + '/api/run', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ target: 'attached', name: 'amspirit/dev', tests: ['A2'], crtcs: [0], reference: REFERENCE, ...body }),
});

test('a Run is refused with 400 on an invalid name, Test, CRTC type or target', async () => {
  await withApp({ localTools: true }, async (base, { root, bank }) => {
    fs.mkdirSync(path.join(root, 'outside'));
    fs.symlinkSync(path.join(root, 'outside'), path.join(bank, 'amspirit'));
    for (const body of [
      { name: 'amspirit/a/b' },
      { name: 'amspirit/a\\b' },
      { name: 'amspirit/..' },
      { name: 'amspirit/x..y' },
      { name: 'cpc/dev' },
      { name: 'amspirit/dev' },  // amspirit/ leads out of the PictureBank
      { tests: ['Z9'] },
      { tests: [] },
      { crtcs: [5] },
      { crtcs: ['0'] },
      { target: 'headless' },
    ]) {
      const res = await postRun(base, body);
      assert.equal(res.status, 400, JSON.stringify(body));
      assert.ok((await res.json()).error, JSON.stringify(body));
    }
    assert.deepEqual(fs.readdirSync(path.join(root, 'outside')), []);
  });
});

test('an automatic Run name is the lite version, then the local date and time to the minute', () => {
  assert.equal(autoRunName('1.19.0', new Date(2026, 0, 5, 7, 3, 59)), 'amspirit/1.19.0-2026-01-05_07h03');
  assert.equal(autoRunName('1.19.0', new Date(2026, 11, 15, 22, 50)), 'amspirit/1.19.0-2026-12-15_22h50');
});

test('a Run started without a name is named after the lite version and the time it started', async () => {
  await withApp({ localTools: true }, async (base, { bank }) => {
    for (const name of [undefined, '']) {
      const before = new Date();
      const res = await postRun(base, { name });
      assert.equal(res.status, 202);
      const { run } = await res.json();
      assert.ok([autoRunName('1.15.4', before), autoRunName('1.15.4', new Date())].includes(run), run);
      const events = await (await followRun(base, run)).ended;
      assert.equal(events[0].type, 'run-started');
      assert.equal(events.at(-1).status, 'done');
      assert.ok(fs.existsSync(path.join(bank, run, 'run-report.json')));
    }
  });
});

test('a Run without a name is refused (502) when the attached lite does not answer', async () => {
  await withApp({ localTools: true, lite: { attachedUrl: 'http://127.0.0.1:9' } }, async (base, { bank }) => {
    const res = await postRun(base, { name: '' });
    assert.equal(res.status, 502);
    assert.match((await res.json()).error, /cannot be named/);
    assert.deepEqual(fs.readdirSync(bank), []);
  });
});

test('a Run without a name is refused (502) when lite gives a version unfit for a Run name', async () => {
  await withApp({ localTools: true }, async (base, { bank, lite }) => {
    for (const version of ['', 'a/b', '..', 'lite 1.19']) {
      lite.setBuild({ version });
      const res = await postRun(base, { name: '' });
      assert.equal(res.status, 502, JSON.stringify(version));
      assert.match((await res.json()).error, /unusable version/, JSON.stringify(version));
    }
    assert.deepEqual(fs.readdirSync(bank), []);
  });
});

test('a Run name made of spaces is no name: the Run is named automatically', async () => {
  await withApp({ localTools: true }, async (base) => {
    const res = await postRun(base, { name: '   ' });
    assert.equal(res.status, 202);
    const { run } = await res.json();
    assert.match(run, /^amspirit\/1\.15\.4-/);
    await (await followRun(base, run)).ended;
  });
});

test('a Test with no Test slice for a picked CRTC type is skipped with its reason, the others run', async () => {
  await withApp({ localTools: true }, async (base) => {
    const { ended } = await followRun(base);
    assert.equal((await postRun(base, { tests: ['A2', 'D1'], crtcs: [0] })).status, 202);
    const events = await ended;
    assert.deepEqual(events.filter((e) => e.type === 'skipped').map((e) => [e.test, e.crtc, e.reason]),
      [['D1', 0, 'no Test slice in SHAKER-D-0.CSL']]);
    assert.deepEqual(events.filter((e) => e.type === 'test-started').map((e) => e.test), ['A2']);
    assert.equal(events.at(-1).status, 'done');
  });
});

test('a Run with nothing to play is refused with 400, with the reasons', async () => {
  await withApp({ localTools: true }, async (base) => {
    const res = await postRun(base, { tests: ['D1'], crtcs: [0, 1] });
    assert.equal(res.status, 400);
    assert.match((await res.json()).error, /nothing to run: D1 on CRTC 0: no Test slice in SHAKER-D-0\.CSL; D1 on CRTC 1: no Test slice in SHAKER-D-1\.CSL/);
  });
});

// Opens /api/run/events; `ended` resolves to the events of the Run named
// `run`, up to its end (those of another Run, e.g. the last one replayed, are
// dropped).
async function followRun(base, run = 'amspirit/dev') {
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

const ARCHS = path.join(__dirname, '..', 'data', 'archs.json');

test('a Run stores each screenshot under its Shakerland name, flat, and reports its progress in order', async () => {
  await withApp({ localTools: true }, async (base, { bank, lite }) => {
    const archsBefore = fs.readFileSync(ARCHS);
    const { ended } = await followRun(base);
    const res = await postRun(base, { name: 'amspirit/dev', tests: ['A1', 'ACOPY', 'BO'], crtcs: [0, 1] });
    assert.equal(res.status, 202);
    const events = await ended;

    const summary = events.map((e) => {
      switch (e.type) {
        case 'run-started': return `run-started ${e.run} total ${e.total}`;
        case 'skipped': return `skipped ${e.test} ${e.crtc}: ${e.reason}`;
        case 'step': return `step ${e.step} ${e.module} ${e.crtc}`;
        case 'test-started': return `test-started ${e.test} ${e.crtc} ${e.index}`;
        case 'screenshot': return `screenshot ${e.file}`;
        case 'test-ended': return `test-ended ${e.test} ${e.crtc}`;
        case 'run-ended': return `run-ended ${e.status}${e.message ? ' ' + e.message : ''}`;
        default: return JSON.stringify(e);
      }
    });
    assert.deepEqual(summary, [
      'run-started amspirit/dev total 3',
      'skipped ACOPY 0: not declared by the Test',
      'skipped ACOPY 1: not declared by the Test',
      'skipped BO 0: not declared by the Test',
      'step menu-snapshot A 0',
      'test-started A1 0 1',
      'screenshot A1_CRTC0_A.png', 'screenshot A1_CRTC0_B.png', 'screenshot A1_CRTC0_C.png',
      'screenshot A1_CRTC0_D.png', 'screenshot A1_CRTC0_E.png',
      'test-ended A1 0',
      'step menu-snapshot A 1',
      'test-started A1 1 2',
      'screenshot A1_CRTC1_A.png', 'screenshot A1_CRTC1_B.png', 'screenshot A1_CRTC1_C.png',
      'screenshot A1_CRTC1_D.png', 'screenshot A1_CRTC1_E.png',
      'test-ended A1 1',
      'step menu-snapshot B 1',
      'test-started BO 1 3',
      'screenshot BO_CRTC1_TYPE-1B.png', 'screenshot BO_CRTC1_TYPE-1A.png',
      'test-ended BO 1',
      'run-ended done',
    ]);

    const runDir = path.join(bank, 'amspirit', 'dev');
    assert.deepEqual(fs.readdirSync(runDir).sort(), [
      'A1_CRTC0_A.png', 'A1_CRTC0_B.png', 'A1_CRTC0_C.png', 'A1_CRTC0_D.png', 'A1_CRTC0_E.png',
      'A1_CRTC1_A.png', 'A1_CRTC1_B.png', 'A1_CRTC1_C.png', 'A1_CRTC1_D.png', 'A1_CRTC1_E.png',
      'BO_CRTC1_TYPE-1A.png', 'BO_CRTC1_TYPE-1B.png', 'run-report.json',
    ]);
    assert.deepEqual(fs.readFileSync(ARCHS), archsBefore);
    assert.equal(lite.quits, 0, 'an attached lite is left running');
  });
});

test('an attached lite must run on this machine', () => {
  assert.throws(
    () => createApp({ picturesDir: os.tmpdir(), cacheRoot: os.tmpdir(), localTools: true, lite: { attachedUrl: 'http://192.0.2.1:6128' } }),
    /must run on this machine/,
  );
});

test('rerunning a Test under the same Run name overwrites its screenshots', async () => {
  await withApp({ localTools: true }, async (base, { bank, root }) => {
    const shot = path.join(bank, 'amspirit', 'dev', 'A1_CRTC0_A.png');
    fs.mkdirSync(path.dirname(shot), { recursive: true });
    fs.writeFileSync(shot, 'stale');
    const { ended } = await followRun(base);
    assert.equal((await postRun(base, { tests: ['A1'], crtcs: [0] })).status, 202);
    assert.equal((await ended).at(-1).status, 'done');
    assert.deepEqual(fs.readFileSync(shot), fs.readFileSync(path.join(root, 'lite', 'AMSPIRIT_0_0001.png')));
  });
});

test('a lite that does not answer ends the Run as failed', async () => {
  await withApp({ localTools: true }, async (base, { lite }) => {
    await lite.close();
    const { ended } = await followRun(base);
    assert.equal((await postRun(base, {})).status, 202);
    const last = (await ended).at(-1);
    assert.equal(last.type, 'run-ended');
    assert.equal(last.status, 'failed');
    assert.match(last.message, /does not answer/);
  });
});
