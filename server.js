const express = require('express');
const path    = require('path');
const fs      = require('fs');

const { liteTargets, runRoutes } = require('./lib/run-routes');
const { createRunEngine } = require('./lib/run-engine');
const { createReferenceLookup } = require('./lib/reference');

const LOCAL_HOSTS = ['localhost', '127.0.0.1', '[::1]'];
// Where /run fetches a Reference screenshot missing from the PictureBank,
// unless SHAKERLAND_PUBLIC_URL says otherwise.
const PUBLIC_SITE_URL = 'https://shaker.logonsystem.eu';
// The SHAKER disk /run inserts, unless SHAKER_DSK names another one (a
// work-in-progress disk kept out of git, for instance).
const DEFAULT_DSK = path.join(__dirname, 'public', 'Shaker_CSL', 'shaker27.dsk');

// localTools: /run, which runs SHAKER Tests on demand through an amspirit
// lite, is a local tool only. The public site leaves it off (default). Set
// SHAKERLAND_LOCAL_TOOLS=1 to turn it on.
// lite: the amspirit lite targets /run may drive ({ headlessBin, windowedBin,
// attachedUrl }, any subset, plus startTimeoutMs: how long lite may take to
// get ready, and to apply a command, and romPath: the ROM folder given to a
// launched lite); /run is served only with local tools on and at least one
// target.
// cacheRoot: where /run keeps its local caches (default: cache/): Menu
// snapshots (menu-snapshots/) and the Reference screenshots fetched from the
// public site (reference-cache/). dskPath: the SHAKER disk /run inserts;
// cslDir: the folder of its module CSLs (MODULE_<module>/SHAKER-<module>-<crtc>.CSL).
// publicSiteUrl: the public Shakerland site, where /run fetches a Reference
// screenshot missing from the PictureBank (none: local only). runTiming: the
// time budget of a script ({ perWaitSsmMs, floorMs }) and how long to wait for
// late screenshots ({ settleMs }), any subset (see lib/run-engine.js for the
// defaults).
function createApp({
  picturesDir, localTools = false, lite = null,
  cacheRoot = path.join(__dirname, 'cache'),
  publicSiteUrl = null,
  dskPath = DEFAULT_DSK,
  cslDir = path.join(__dirname, 'public', 'Shaker_CSL'),
  runTiming = {},
}) {
  const app = express();

  const targets = localTools ? liteTargets(lite) : [];
  for (const t of targets) {
    // Shakerland reads the screenshot files lite writes: lite runs here.
    if (t.url && !LOCAL_HOSTS.includes(new URL(t.url).hostname)) {
      throw new Error(`the attached lite must run on this machine: ${t.url}`);
    }
  }
  const runTool = targets.length > 0;

  if (!runTool) app.get(['/run', '/run.html', '/js/run.js'], (req, res) => res.status(404).end());

  // Fichiers statiques de l'app (CSS, JS, images UI)
  app.use(express.static(path.join(__dirname, 'public')));

  // Banque d'images émulateurs
  app.use('/images', express.static(picturesDir));

  // API JSON
  app.get('/api/archs', (req, res) => {
    res.sendFile(path.join(__dirname, 'data', 'archs.json'));
  });

  // The public site lists no Unpublished Test (`unpublished: true`); the
  // local copy lists them all. Their screenshots stay served under /images.
  app.get('/api/tests', (req, res) => {
    const testsFile = path.join(__dirname, 'data', 'tests.json');
    if (localTools) return res.sendFile(testsFile);
    const tests = JSON.parse(fs.readFileSync(testsFile, 'utf8'));
    res.json(tests.filter((t) => t.unpublished !== true));
  });

  app.get('/api/compendium-sections', (req, res) => {
    res.sendFile(path.join(__dirname, 'data', 'compendium-sections.json'));
  });

  // --- /run: SHAKER Tests on demand through a lite (local tool) ----------------

  if (runTool) {
    const archs = JSON.parse(fs.readFileSync(path.join(__dirname, 'data', 'archs.json'), 'utf8'));
    const referenceLookup = createReferenceLookup({ picturesDir, publicSiteUrl, cacheDir: path.join(cacheRoot, 'reference-cache') });
    const engine = createRunEngine({
      picturesDir,
      testData: JSON.parse(fs.readFileSync(path.join(__dirname, 'data', 'tests.json'), 'utf8')),
      archs,
      referenceLookup,
      cslDir,
      dskPath,
      menuSnapshotDir: path.join(cacheRoot, 'menu-snapshots'),
      liteOptions: {
        ...(lite.startTimeoutMs ? { startTimeoutMs: lite.startTimeoutMs } : {}),
        ...(lite.romPath ? { romPath: lite.romPath } : {}),
      },
      ...runTiming,
    });
    app.use(runRoutes({ targets, engine, picturesDir, archs, referenceLookup }));
  }

  // Routes
  const page = (f) => (req, res) => res.sendFile(path.join(__dirname, 'public', f));
  app.get(['/', '/welcome'],        page('welcome.html'));
  app.get(['/tests', '/results'],   page('results.html'));
  app.get('/ssmcsl',                page('ssmcsl.html'));
  app.get('/summary',               page('summary.html'));
  if (runTool) app.get('/run', page('run.html'));             // not in the nav
  // An unknown API route is a 404, not the welcome page.
  app.use('/api', (req, res) => res.status(404).json({ error: 'not found' }));
  app.get('*', (req, res) => res.sendFile(path.join(__dirname, 'public', 'welcome.html')));

  return app;
}

// The options of createApp, read from the server's environment. A relative
// SHAKER_DSK is read from the repository root. With local tools on, a SHAKER
// disk that does not exist stops the server at startup, before any Run.
function appOptionsFromEnv(env) {
  const localTools = env.SHAKERLAND_LOCAL_TOOLS === '1';
  const dskPath = env.SHAKER_DSK ? path.resolve(__dirname, env.SHAKER_DSK) : DEFAULT_DSK;
  if (localTools && !fs.existsSync(dskPath)) throw new Error(`SHAKER disk not found: ${dskPath}`);
  return {
    // Images, kept out of the repository.
    picturesDir: env.PICTURES_DIR || path.join(__dirname, '../PictureBank'),
    localTools,
    publicSiteUrl: env.SHAKERLAND_PUBLIC_URL || PUBLIC_SITE_URL,
    dskPath,
    lite: {
      headlessBin: env.SHAKERLAND_LITE_HEADLESS || null,
      windowedBin: env.SHAKERLAND_LITE_WINDOWED || null,
      attachedUrl: env.SHAKERLAND_LITE_URL || null,
      romPath: env.SHAKERLAND_LITE_ROMS || null,
    },
  };
}

if (require.main === module) {
  const PORT = process.env.PORT || 3000;
  const options = appOptionsFromEnv(process.env);
  const app = createApp(options);
  app.listen(PORT, () => {
    console.log(`Shakerland running on http://localhost:${PORT}`);
    console.log(`Images served from: ${options.picturesDir}`);
    if (options.localTools) console.log(`SHAKER disk for /run: ${options.dskPath}`);
  });
}

module.exports = { createApp, appOptionsFromEnv };
