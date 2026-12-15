// A fake amspirit lite web server, for the tests of /run. It answers the
// endpoints Shakerland drives (ping, media, script, events, snapshot, run,
// quit) and records what it was sent. A posted CSL "plays" at once: for each
// `wait_ssm` code it writes a tiny PNG under lite's name
// (AMSPIRIT_<crtc>_<hex>.png) into `dir` and emits the `ssm` event, then the
// script stops running.
//
// The CRTC type comes from the script's `crtc_select`, else from the last
// restored snapshot (a fake .sna names the CRTC type it was taken on).
// Like lite 1.17+, a script's `crtc_select` is refused when the CPC model
// cannot carry the CRTC type: CRTC 3 only on a Plus (`cpc_model` 4, 5 or 6),
// the others only on a classic CPC. The model is a 6128 (2) until a script's
// `cpc_model` changes it. A script stops at a refused `crtc_select` (what came
// before it is applied), plays no code and reports its error.
//
// `playCodes(codes, csl)` changes what a script really plays: it gets the
// script's codes (and its text) and returns those lite reports, in order; an
// entry 'stall' leaves the script running there until it is stopped (DELETE
// /api/script), an entry { sleepMs } makes it wait that long.

const http = require('http');
const fs = require('fs');
const path = require('path');
const { PNG } = require('pngjs');
const { SSM_EVENT, ssmPayload } = require('../lib/ssm-event');

const SNA_MAGIC = 'FAKE-SNA crtc=';

function tinyPng(code) {
  const png = new PNG({ width: 1, height: 1 });
  const n = parseInt(code, 16);
  png.data[0] = n & 0xff; png.data[1] = (n >> 8) & 0xff; png.data[2] = 0; png.data[3] = 255;
  return PNG.sync.write(png);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

// Options: dir (where screenshots go), version, core, frontend, port
// (default: a free one), bootMs (how long ping reports no frame yet), onQuit
// (called after answering POST /api/quit), onScript (called with each posted
// CSL, after answering), playCodes (see above), fileName(code, crtc) (the
// name lite gives a screenshot; default AMSPIRIT_<crtc>_<code>.png),
// appliesCommands (false: ping never reports a command applied).
// Returns { url, media, scripts, quits, stops, paused, crtc, setBuild(),
// dropEvents(), close() }; setBuild({ version, core, frontend }) changes what
// /api/ping reports; dropEvents() closes the event streams lite serves.
async function startFakeLite({
  dir, version = '1.15.4', core = 2491682, frontend = 'lite', port = 0, bootMs = 0,
  onQuit = () => {}, onScript = () => {}, playCodes = (codes) => codes,
  fileName = (code, crtc) => `AMSPIRIT_${crtc}_${code}.png`, appliesCommands = true,
}) {
  fs.mkdirSync(dir, { recursive: true });
  const build = { version, core, frontend };
  const state = {
    media: [],    // { name, drive, crtc, bytes }
    scripts: [],  // posted CSL texts
    quits: 0,
    stops: 0,     // DELETE /api/script received while a script ran
    paused: false,
    crtc: 0,
    model: 2,
    running: false,
    error: '',
    cmdSeq: 0,
  };
  const clients = new Set(); // { res, topics }
  const startedAt = Date.now();

  const emit = (event, data) => {
    for (const c of clients) {
      if (c.topics && !c.topics.includes(event)) continue;
      c.res.write(`event: ${event}\ndata: ${data}\n\n`);
    }
  };

  const play = (text) => {
    state.error = '';
    for (const [, cmd, arg] of text.matchAll(/^\s*(cpc_model|crtc_select)\s+(\d)/gim)) {
      const n = Number(arg);
      if (cmd.toLowerCase() === 'cpc_model') {
        state.model = n;
        continue;
      }
      if ((n === 3) !== [4, 5, 6].includes(state.model)) {
        state.error = `crtc_select: CRTC ${n}: model ${state.model} cannot carry it`;
        return;
      }
      state.crtc = n;
    }
    const codes = playCodes([...text.matchAll(/^\s*wait_ssm\s+0x([0-9a-f]+)/gim)].map((m) => m[1].toUpperCase().padStart(4, '0')), text);
    state.running = true;
    (async () => {
      await new Promise(setImmediate);
      for (const code of codes) {
        if (!state.running) return; // stopped by DELETE /api/script
        if (code === 'stall') return;
        if (code.sleepMs) {
          await new Promise((resolve) => setTimeout(resolve, code.sleepMs));
          continue;
        }
        if (code.noScreenshot) { // a pair that writes no image: reserved code, snapshot only
          emit(SSM_EVENT, ssmPayload({ code: code.noScreenshot, crtc: state.crtc }));
          continue;
        }
        const file = path.join(dir, fileName(code, state.crtc));
        fs.writeFileSync(file, tinyPng(code));
        emit(SSM_EVENT, ssmPayload({ code, crtc: state.crtc, screenshot: file }));
      }
      state.running = false;
    })();
  };

  const json = (res, status, body) => {
    res.writeHead(status, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(body));
  };

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://fake');
    const route = `${req.method} ${url.pathname}`;
    const body = await readBody(req);
    switch (route) {
      case 'GET /api/ping':
        return json(res, 200, { ok: true, emu: { frames: Date.now() - startedAt < bootMs ? 0 : 100, applied_cmd_seq: appliesCommands ? state.cmdSeq : 0 }, ...build });
      case 'POST /api/media': {
        const name = url.searchParams.get('name') || '';
        state.media.push({ name, drive: url.searchParams.get('drive'), crtc: url.searchParams.get('crtc'), bytes: body });
        if (/\.sna$/i.test(name) && url.searchParams.get('crtc') !== 'keep') {
          const text = body.toString('latin1');
          if (text.startsWith(SNA_MAGIC)) state.crtc = Number(text.slice(SNA_MAGIC.length));
        }
        return json(res, 200, { cmd_seq: ++state.cmdSeq });
      }
      case 'POST /api/script':
        state.scripts.push(body.toString('utf8'));
        play(body.toString('utf8'));
        json(res, 200, { cmd_seq: ++state.cmdSeq });
        return onScript(body.toString('utf8'));
      case 'GET /api/script':
        return json(res, 200, { running: state.running, error: state.error });
      case 'DELETE /api/script':
        if (state.running) state.stops++;
        state.running = false;
        return json(res, 200, { cmd_seq: ++state.cmdSeq });
      case 'GET /api/snapshot':
        res.writeHead(200, { 'Content-Type': 'application/octet-stream' });
        return res.end(Buffer.from(`${SNA_MAGIC}${state.crtc}`, 'latin1'));
      case 'POST /api/run': {
        const { action } = JSON.parse(body.toString('utf8') || '{}');
        if (action === 'pause') state.paused = true;
        if (action === 'resume') state.paused = false;
        return json(res, 200, { cmd_seq: ++state.cmdSeq });
      }
      case 'POST /api/quit':
        state.quits++;
        json(res, 200, { ok: true });
        return res.on('finish', onQuit);
      case 'GET /api/events': {
        res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache' });
        res.write(': connected\n\n');
        const topics = url.searchParams.get('topics');
        const client = { res, topics: topics ? topics.split(',') : null };
        clients.add(client);
        req.on('close', () => clients.delete(client));
        return;
      }
      default:
        return json(res, 404, { error: 'not found' });
    }
  });

  server.listen(port, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));

  return {
    url: `http://127.0.0.1:${server.address().port}`,
    get media() { return state.media; },
    get scripts() { return state.scripts; },
    get quits() { return state.quits; },
    get stops() { return state.stops; },
    get paused() { return state.paused; },
    get crtc() { return state.crtc; },
    setBuild(changes) { Object.assign(build, changes); },
    dropEvents() {
      for (const c of clients) c.res.end();
      clients.clear();
    },
    close() {
      for (const c of clients) c.res.end();
      return new Promise((resolve) => server.close(resolve));
    },
  };
}

module.exports = { startFakeLite };
