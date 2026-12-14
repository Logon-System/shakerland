// HTTP interface of /run (local tool): the page's API over the Run engine.
// Mounted only with local tools on and at least one lite configured.

const express = require('express');
const { createLiteClient } = require('./lite-client');

// The lite targets the configuration names, in the order the page lists them.
// `lite`: { headlessBin, windowedBin, attachedUrl }, any subset. A launched
// target is a lite binary Shakerland starts for each Run and quits after it;
// an attached target is a lite already running, never quit.
function liteTargets(lite) {
  const targets = [];
  if (lite && lite.headlessBin) targets.push({ id: 'headless', kind: 'launched', bin: lite.headlessBin });
  if (lite && lite.windowedBin) targets.push({ id: 'windowed', kind: 'launched', bin: lite.windowedBin });
  if (lite && lite.attachedUrl) targets.push({ id: 'attached', kind: 'attached', url: lite.attachedUrl });
  return targets;
}

// The Run name a lite build suggests: amspirit/lite-<version>-core<core>.
function defaultRunName(ping) {
  return `amspirit/lite-${ping.version}-core${ping.core}`;
}

function runRoutes({ targets, engine }) {
  const router = express.Router();

  router.get('/api/run/targets', async (req, res) => {
    const listed = await Promise.all(targets.map(async (t) => {
      if (t.kind !== 'attached') return { ...t, defaultName: null };
      try {
        const ping = await createLiteClient(t.url, { requestTimeoutMs: 1000 }).ping();
        return { ...t, defaultName: defaultRunName(ping) };
      } catch (e) {
        return { ...t, defaultName: null, error: e.message };
      }
    }));
    res.json(listed);
  });

  router.post('/api/run', express.json(), (req, res) => {
    const target = targets.find((t) => t.id === (req.body && req.body.target));
    if (!target) return res.status(400).json({ error: 'unknown lite target' });
    let started;
    try {
      started = engine.start({ ...req.body, target });
    } catch (e) {
      if (e.status === 400) return res.status(400).json({ error: e.message });
      throw e;
    }
    res.status(202).json(started);
  });

  // Progress of the current (or last) Run, as server-sent events. A client
  // that connects mid-Run first gets the events it missed.
  router.get('/api/run/events', (req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive' });
    res.write(': connected\n\n');
    const send = (event) => res.write(`data: ${JSON.stringify(event)}\n\n`);
    const unsubscribe = engine.subscribe(send);
    req.on('close', unsubscribe);
  });

  return router;
}

module.exports = { liteTargets, runRoutes, defaultRunName };
