// Client of amspirit lite's web API: the only way Shakerland talks to lite.
// Each call is one HTTP request; waiting and sequencing belong to the caller,
// except for `waitReady`, `waitApplied` and `playScript`, which poll.

const { SSM_EVENT, readSsmPayload } = require('./ssm-event');

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Options: pollMs (how often waits poll), requestTimeoutMs (per request),
// applyTimeoutMs (how long lite may take to apply a command).
function createLiteClient(baseUrl, { pollMs = 100, requestTimeoutMs = 5000, applyTimeoutMs = 30000 } = {}) {
  const base = baseUrl.replace(/\/+$/, '');

  async function call(method, route, { body, headers, raw = false } = {}) {
    let res;
    try {
      res = await fetch(base + route, { method, body, headers, signal: AbortSignal.timeout(requestTimeoutMs) });
    } catch (e) {
      throw new Error(`lite at ${base} does not answer ${method} ${route}: ${e.cause?.message || e.message}`);
    }
    if (!res.ok) {
      const text = await res.text().catch(() => '');
      throw new Error(`lite answered ${res.status} to ${method} ${route}: ${text}`);
    }
    return raw ? Buffer.from(await res.arrayBuffer()) : res.json();
  }

  const runAction = (action) => call('POST', '/api/run', { body: JSON.stringify({ action }), headers: { 'Content-Type': 'application/json' } });

  const client = {
    url: base,

    // { ok, emu: { frames, applied_cmd_seq, ... }, frontend, version, core }
    ping: () => call('GET', '/api/ping'),

    // Waits until the emulation runs (emu.frames > 0), at most `timeoutMs`;
    // throws past it, or as soon as `signal` aborts.
    async waitReady({ timeoutMs, signal } = {}) {
      const deadline = Date.now() + timeoutMs;
      for (;;) {
        if (signal && signal.aborted) throw new Error('cancelled');
        const p = await client.ping();
        if (p.emu && p.emu.frames > 0) return p;
        if (Date.now() > deadline) throw new Error(`lite at ${base} not ready after ${timeoutMs} ms`);
        await sleep(pollMs);
      }
    },

    // Waits until lite has applied the command numbered `cmdSeq`; throws past
    // applyTimeoutMs. Returns early when `signal` aborts.
    async waitApplied(cmdSeq, { signal } = {}) {
      const deadline = Date.now() + applyTimeoutMs;
      for (;;) {
        if (signal && signal.aborted) return;
        const p = await client.ping();
        if (!p.emu || p.emu.applied_cmd_seq === undefined || p.emu.applied_cmd_seq >= cmdSeq) return;
        if (Date.now() > deadline) throw new Error(`lite at ${base} did not apply command ${cmdSeq} within ${applyTimeoutMs} ms`);
        await sleep(pollMs);
      }
    },

    async insertDisk(bytes, name, drive = 'A') {
      const q = new URLSearchParams({ name, drive });
      return (await call('POST', `/api/media?${q}`, { body: bytes })).cmd_seq;
    },

    // Restores a snapshot; the machine switches to the snapshot's CRTC type.
    async restoreSnapshot(bytes, name = 'menu.sna') {
      const q = new URLSearchParams({ name, crtc: 'sna' });
      return (await call('POST', `/api/media?${q}`, { body: bytes })).cmd_seq;
    },

    takeSnapshot: () => call('GET', '/api/snapshot', { raw: true }),

    async postScript(text) {
      return (await call('POST', '/api/script', { body: text, headers: { 'Content-Type': 'text/plain' } })).cmd_seq;
    },

    scriptState: () => call('GET', '/api/script'),

    stopScript: () => call('DELETE', '/api/script'),

    // Posts a CSL and waits until it has stopped running. Throws on a script
    // error. When `signal` aborts first, stops the script and resolves to
    // { running: false, stopped: true }.
    async playScript(text, { signal } = {}) {
      await client.waitApplied(await client.postScript(text), { signal });
      for (;;) {
        const s = await client.scriptState();
        if (!s.running) {
          if (s.error) throw new Error(`lite script error: ${s.error}`);
          return s;
        }
        if (signal && signal.aborted) {
          await client.stopScript();
          return { running: false, stopped: true };
        }
        await sleep(pollMs);
      }
    },

    pause: () => runAction('pause'),
    resume: () => runAction('resume'),

    // Subscribes to lite's `ssm` events; `onScreenshot({ code, crtc, file })`.
    // `onClosed(error)` is called if lite closes the stream or it breaks
    // before the subscription is closed. Resolves once connected, to a
    // function that closes the subscription.
    async onScreenshots(onScreenshot, onClosed = () => {}) {
      const ctrl = new AbortController();
      let res;
      try {
        res = await fetch(`${base}/api/events?topics=${SSM_EVENT}`, { signal: ctrl.signal });
      } catch (e) {
        throw new Error(`lite at ${base} does not answer GET /api/events: ${e.cause?.message || e.message}`);
      }
      if (!res.ok) throw new Error(`lite answered ${res.status} to GET /api/events`);
      (async () => {
        const decoder = new TextDecoder();
        let buf = '';
        try {
          for await (const chunk of res.body) {
            buf += decoder.decode(chunk, { stream: true });
            let at;
            while ((at = buf.search(/\r?\n\r?\n/)) !== -1) {
              const block = buf.slice(0, at);
              buf = buf.slice(at).replace(/^\r?\n\r?\n/, '');
              let event = 'message';
              const data = [];
              for (const line of block.split(/\r?\n/)) {
                if (line.startsWith('event:')) event = line.slice(6).trim();
                else if (line.startsWith('data:')) data.push(line.slice(5).replace(/^ /, ''));
              }
              if (event !== SSM_EVENT || !data.length) continue;
              const shot = readSsmPayload(data.join('\n'));
              if (shot) onScreenshot(shot); // a pair that wrote no screenshot is no screenshot
            }
          }
        } catch (e) {
          if (!ctrl.signal.aborted) onClosed(new Error(`lite's event stream broke: ${e.cause?.message || e.message}`));
          return;
        }
        if (!ctrl.signal.aborted) onClosed(new Error(`lite at ${base} closed its event stream: no screenshot can be received`));
      })().catch(() => {});
      return () => ctrl.abort();
    },
  };
  return client;
}

module.exports = { createLiteClient };
