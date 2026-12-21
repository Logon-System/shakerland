// The lite a Run drives, from its target: a launched lite (a binary started
// for the Run, quit after it) or an attached lite (already running, never
// quit). openLite gives the Run a ready lite client and the lite identity,
// and explains a failure with lite's last output when lite died; liteVersion
// asks a target its version without opening it for a Run (the automatic Run
// name).

const { execFile, spawn } = require('child_process');
const crypto = require('crypto');
const fs = require('fs');
const net = require('net');
const os = require('os');
const path = require('path');
const { createLiteClient } = require('./lite-client');

const OUTPUT_LINES = 40;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Waits for `promise`, at most `ms`; the timer does not outlive the wait.
async function atMost(ms, promise) {
  let timer;
  await Promise.race([promise, new Promise((resolve) => { timer = setTimeout(resolve, ms); })]);
  clearTimeout(timer);
}

// The ROM language a launched lite runs with: the module CSLs assume an
// English ROM.
const ROM_LANGUAGE = 'EN';

// The hash of a lite binary, read at launch (a rebuilt binary is another lite).
function binaryIdentity(bin) {
  let bytes;
  try {
    bytes = fs.readFileSync(bin);
  } catch (e) {
    throw new Error(`lite ${bin} cannot be read: ${e.message}`);
  }
  return `binary sha256:${crypto.createHash('sha256').update(bytes).digest('hex')}`;
}

// The identity of an attached lite: the build /api/ping reports.
const pingIdentity = (ping) => `${ping.frontend} ${ping.version} core ${ping.core}`;

function freePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.once('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const { port } = srv.address();
      srv.close(() => resolve(port));
    });
  });
}

// Keeps the last lines a process writes on stdout and stderr.
function tailOf(child) {
  const lines = [];
  let partial = '';
  const take = (chunk) => {
    const parts = (partial + chunk.toString('utf8')).split(/\r?\n/);
    partial = parts.pop();
    lines.push(...parts);
    lines.splice(0, Math.max(0, lines.length - OUTPUT_LINES));
  };
  child.stdout.on('data', take);
  child.stderr.on('data', take);
  return () => [...lines, ...(partial ? [partial] : [])].slice(-OUTPUT_LINES).join('\n');
}

// The identity of a launched lite: its binary and the ROM language it runs
// with (Menu snapshots taken with another ROM are not reused).
function launchedIdentity(bin) {
  return `${binaryIdentity(bin)} rom ${ROM_LANGUAGE}`;
}

// Starts lite in SSM mode, on a free port, in a working folder created for
// the Run, and waits until it is ready. Options: see openLite. The port is
// free when picked, not reserved: another program may take it before lite.
async function launchLite(bin, { startTimeoutMs, quitTimeoutMs, romPath, signal }) {
  const identity = launchedIdentity(bin);
  const port = await freePort();
  const workDir = fs.mkdtempSync(path.join(os.tmpdir(), 'shakerland-lite-'));
  const args = ['--ssm', '--web-port', String(port), '-C', path.join(workDir, 'cfg'), '-l', ROM_LANGUAGE];
  if (romPath) args.push('-R', romPath);
  const child = spawn(bin, args, {
    cwd: workDir,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const lastOutput = tailOf(child);
  let exit = null; // how lite ended, once it has
  const exited = new Promise((resolve) => {
    child.once('error', (e) => { exit = `cannot be started: ${e.message}`; resolve(); });
    child.once('exit', (code, signal) => { exit = signal ? `killed by ${signal}` : `exited with status ${code}`; resolve(); });
  });
  const withOutput = (message) => {
    const out = lastOutput();
    return out ? `${message}; its last output:\n${out}` : message;
  };
  const died = () => withOutput(`lite ${bin} ${exit}`);

  async function close() {
    if (!exit) {
      await fetch(`http://127.0.0.1:${port}/api/quit`, { method: 'POST', signal: AbortSignal.timeout(quitTimeoutMs) }).catch(() => {});
      await atMost(quitTimeoutMs, exited);
      if (!exit) {
        child.kill('SIGKILL');
        await exited;
      }
    }
    fs.rmSync(workDir, { recursive: true, force: true });
  }

  const client = createLiteClient(`http://127.0.0.1:${port}`, { requestTimeoutMs: 2000, applyTimeoutMs: startTimeoutMs });
  const ready = (async () => {
    const deadline = Date.now() + startTimeoutMs;
    for (;;) {
      if (exit) throw new Error('lite died while starting');
      if (signal && signal.aborted) throw new Error('cancelled');
      try {
        const p = await client.ping();
        if (p.emu && p.emu.frames > 0) return p;
      } catch {
        // not listening yet
      }
      if (Date.now() > deadline) throw new Error(`lite ${bin} not ready after ${startTimeoutMs} ms`);
      await sleep(100);
    }
  })();
  let ping;
  try {
    ping = await ready;
  } catch (e) {
    const message = exit ? died() : withOutput(e.message);
    await close();
    throw new Error(message);
  }

  return {
    client,
    ping,
    identity,
    close,
    // The message a failed Run ends with: if lite died (or dies within a
    // moment, the error being often seen first), how, with its last output.
    async explain(error) {
      await atMost(500, exited);
      return exit ? died() : error.message;
    },
  };
}

// The lite of a Run on `target` (one of the configured lite targets), once
// ready: { client, ping (the first ready one), identity (launchedIdentity for
// a launched lite; the build an attached lite reports), close(), explain(error)
// }. Options: startTimeoutMs (how long lite may take to get
// ready, and to apply a command), quitTimeoutMs (how long a launched lite may
// take to quit), romPath (the ROM folder given to a launched lite, `-R`),
// signal (aborts the wait for lite).
async function openLite(target, { startTimeoutMs = 30000, quitTimeoutMs = 5000, romPath = null, signal } = {}) {
  if (target.kind === 'launched') return launchLite(target.bin, { startTimeoutMs, quitTimeoutMs, romPath, signal });
  const client = createLiteClient(target.url, { applyTimeoutMs: startTimeoutMs });
  const ping = await client.waitReady({ timeoutMs: startTimeoutMs, signal });
  return {
    client,
    ping,
    identity: pingIdentity(ping),
    close: async () => {},
    explain: async (error) => error.message,
  };
}

// The version of the lite on `target`, without starting a Run: an attached
// lite's /api/ping, a launched lite's `--version` (the last line it prints on
// stdout; lite prints its log on stderr). Throws when lite does not answer.
async function liteVersion(target, { timeoutMs = 10000 } = {}) {
  if (target.kind === 'attached') {
    return (await createLiteClient(target.url, { requestTimeoutMs: timeoutMs }).ping()).version;
  }
  const stdout = await new Promise((resolve, reject) => {
    execFile(target.bin, ['--version'], { timeout: timeoutMs }, (error, out) => {
      if (error) reject(new Error(`lite ${target.bin} --version failed: ${error.message}`));
      else resolve(out);
    });
  });
  const version = stdout.trim().split('\n').pop().trim();
  if (!version) throw new Error(`lite ${target.bin} --version printed no version`);
  return version;
}

module.exports = { openLite, binaryIdentity, launchedIdentity, liteVersion };
