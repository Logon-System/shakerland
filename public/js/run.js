// /run — local tool (SHAKERLAND_LOCAL_TOOLS=1 and a lite configured): pick
// Tests and CRTC types, name the Run, start it, follow its progress.

const CRTC_TYPES = [0, 1, 2, 3, 4];

function escapeHtml(s) {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// headless / windowed: a lite binary Shakerland launches for the Run;
// attached: a lite already running, left running.
function renderTargets(targets) {
  const select = document.getElementById('target-select');
  select.innerHTML = targets
    .map(t => `<option value="${escapeHtml(t.id)}">${escapeHtml(t.id)} (${escapeHtml(t.bin || t.url || '')})</option>`)
    .join('');
  const name = document.getElementById('run-name');
  const suggest = () => {
    const t = targets.find(x => x.id === select.value);
    if (t && t.defaultName && !name.value) name.value = t.defaultName;
  };
  select.addEventListener('change', suggest);
  suggest();
}

function renderCrtcs() {
  document.getElementById('crtcs').insertAdjacentHTML('beforeend', CRTC_TYPES
    .map(c => `<label><input type="checkbox" name="crtc" value="${c}"> ${c}</label>`)
    .join(''));
}

function renderTests(tests) {
  const modules = [...new Set(tests.map(t => t.module))];
  document.getElementById('tests').innerHTML = modules.map(m => `
    <fieldset>
      <legend><label><input type="checkbox" class="module" data-module="${escapeHtml(m)}"> Module ${escapeHtml(m)}</label></legend>
      ${tests.filter(t => t.module === m).map(t => `
        <label class="test"><input type="checkbox" name="test" value="${escapeHtml(t.id)}" data-module="${escapeHtml(m)}">
          ${escapeHtml(t.id)} — ${escapeHtml(t.name)}</label>`).join('')}
    </fieldset>`).join('');
  document.querySelectorAll('#tests input.module').forEach(box => {
    box.addEventListener('change', () => {
      document.querySelectorAll(`#tests input[name="test"][data-module="${box.dataset.module}"]`)
        .forEach(t => { t.checked = box.checked; });
    });
  });
}

// The Reference is picked among the Arch versions of the arch list.
function renderReferences(archs) {
  document.getElementById('reference-select').innerHTML = archs
    .map(a => `${a.id}/${a.version}`)
    .map(id => `<option value="${escapeHtml(id)}">${escapeHtml(id)}</option>`)
    .join('');
}

const checked = (name) => [...document.querySelectorAll(`input[name="${name}"]:checked`)].map(b => b.value);

// total: how many Test × CRTC type the Run plays (from its run-started).
function describe(e, total) {
  switch (e.type) {
    case 'run-started': return `Run ${e.run} started against ${e.reference}: ${e.tests.join(', ')} on CRTC ${e.crtcs.join(', ')}, ${e.total} Test(s) × CRTC type to play`;
    case 'skipped': return `${e.test} skipped on CRTC ${e.crtc}: ${e.reason}`;
    case 'step': return `Menu snapshot of module ${e.module}, CRTC ${e.crtc}`;
    case 'test-started': return `${e.index} / ${total}: ${e.test} on CRTC ${e.crtc}…`;
    case 'screenshot': return `${e.file}: ${comparisonText(e.comparison)}`;
    case 'test-ended': return `${e.test} on CRTC ${e.crtc} ${e.timedOut ? 'stopped past its time budget' : 'ended'}: ${e.screenshots} screenshot(s)`
      + (e.missing && e.missing.length ? `, missing: ${e.missing.join(', ')}` : '');
    case 'run-ended': return e.status === 'done' ? `Run ${e.run} done` : `Run ${e.run} ${e.status}: ${e.message || ''}`;
    default: return JSON.stringify(e);
  }
}

// The statuses of a screenshot, as the report holds them: their words, and
// their tone, the class that colours the screenshot.
const COMPARISON_STATUSES = {
  match: { tone: 'good', text: () => 'match' },
  diff: { tone: 'bad', text: (c) => `diff: ${c.diffPixels} px (${c.diffPercent.toFixed(2)}%)` },
  error: { tone: 'bad', text: (c) => `error: ${c.error}` },
  'size-mismatch': { tone: 'warn', text: () => 'size mismatch with the Reference' },
  'missing-reference': { tone: 'warn', text: () => 'no Reference screenshot' },
  missing: { tone: 'warn', text: () => 'missing: lite never sent it' },
  'unknown-code': { tone: 'warn', text: () => 'SHAKER code unknown to the Test data, kept under AMSPIRIT_<crtc>_<code>.png' },
  'unexpected-code': { tone: 'warn', text: () => 'SHAKER code of another Test, not expected by the Test playing: kept under its name' },
  'by-eye': { tone: 'by-eye', text: () => 'real CPC Reference: compare by eye' },
  pending: { tone: 'pending', text: () => 'not compared yet' },
};

const comparisonText = (c) => (COMPARISON_STATUSES[c.status] ? COMPARISON_STATUSES[c.status].text(c) : c.status);
const comparisonTone = (c) => (COMPARISON_STATUSES[c.status] ? COMPARISON_STATUSES[c.status].tone : '');

const pathUrl = (p) => p.split('/').map(encodeURIComponent).join('/');

// One screenshot as it arrives: its thumbnail, the Reference's side by side
// (from the local PictureBank or the public site), the result, and the diff
// image link when there is a pixel difference.
function renderShot(run, reference, e) {
  const c = e.comparison;
  const refUrl = `/api/run/reference-image?run=${encodeURIComponent(run)}&path=${encodeURIComponent(e.file)}`;
  const refImg = c.reference
    ? `<img src="${escapeHtml(refUrl)}" alt="Reference" title="Reference ${escapeHtml(reference)} (${escapeHtml(c.reference.source)})">`
    : '';
  const diffUrl = `/api/run/diff-image?run=${encodeURIComponent(run)}&path=${encodeURIComponent(e.file)}`;
  const diffLink = c.status === 'diff' ? ` <a href="${escapeHtml(diffUrl)}" target="_blank">diff image</a>` : '';
  // A missing or pending entry of a report has no file in the Run.
  const shotImg = ['missing', 'pending'].includes(c.status)
    ? ''
    : `<img src="/images/${pathUrl(run)}/${encodeURIComponent(e.file)}" alt="${escapeHtml(e.file)}" title="Run ${escapeHtml(run)}">`;
  return `
    <figure class="shot ${escapeHtml(comparisonTone(c))}">
      ${shotImg}
      ${refImg}
      <figcaption>${escapeHtml(e.file)}<br>${escapeHtml(comparisonText(c))}${diffLink}</figcaption>
    </figure>`;
}

function listenProgress() {
  const list = document.getElementById('progress');
  const shots = document.getElementById('shots');
  let run = null;
  let reference = null;
  let total = 0;
  const source = new EventSource('/api/run/events');
  source.onmessage = (msg) => {
    const e = JSON.parse(msg.data);
    if (e.type === 'run-started') {
      list.innerHTML = '';
      shots.innerHTML = '';
      ({ run, reference, total } = e);
    }
    if (e.type === 'screenshot') shots.insertAdjacentHTML('beforeend', renderShot(run, reference, e));
    const cls = e.type === 'run-ended' ? e.status : e.type === 'test-ended' && e.timedOut ? 'timed-out' : e.type;
    list.insertAdjacentHTML('beforeend', `<li class="${escapeHtml(cls)}">${escapeHtml(describe(e, total))}</li>`);
    if (e.type === 'run-ended') loadPastRuns();
  };
}

async function startRun() {
  const error = document.getElementById('run-error');
  error.textContent = '';
  const res = await fetch('/api/run', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      target: document.getElementById('target-select').value,
      name: document.getElementById('run-name').value.trim(),
      tests: checked('test'),
      crtcs: checked('crtc').map(Number),
      reference: document.getElementById('reference-select').value,
    }),
  });
  if (!res.ok) error.textContent = (await res.json().catch(() => ({}))).error || `HTTP ${res.status}`;
}

async function cancelRun() {
  const error = document.getElementById('run-error');
  error.textContent = '';
  const res = await fetch('/api/run', { method: 'DELETE' });
  if (!res.ok) error.textContent = (await res.json().catch(() => ({}))).error || `HTTP ${res.status}`;
}

// Past Runs: the Runs of the PictureBank that hold a report.
async function loadPastRuns() {
  const reports = await fetch('/api/run/reports').then(r => r.json());
  document.getElementById('past-select').innerHTML = reports
    .map(r => `<option value="${escapeHtml(r.run)}">${escapeHtml(r.run)} (${escapeHtml(r.status)}, against ${escapeHtml(r.reference)}, ${escapeHtml(r.startedAt)})</option>`)
    .join('');
}

// One past Run reopened: its status, then each report entry as during the Run.
async function openPastRun() {
  const run = document.getElementById('past-select').value;
  const summary = document.getElementById('past-summary');
  const shots = document.getElementById('past-shots');
  shots.innerHTML = '';
  if (!run) return;
  const res = await fetch(`/api/run/report?run=${encodeURIComponent(run)}`);
  const report = await res.json();
  if (!res.ok) {
    summary.textContent = report.error || `HTTP ${res.status}`;
    return;
  }
  const lite = report.lite ? `, lite ${report.lite.frontend} ${report.lite.version} core ${report.lite.core} (${report.lite.identity})` : '';
  summary.textContent = `Run ${report.run} ${report.status}${report.message ? `: ${report.message}` : ''}`
    + ` against ${report.reference}${lite}, ${report.startedAt} → ${report.endedAt || '…'}`;
  shots.innerHTML = report.screenshots
    .map(s => renderShot(report.run, report.reference, { file: s.file, comparison: s }))
    .join('');
}

async function init() {
  renderCrtcs();
  const [targets, tests, archs] = await Promise.all([
    fetch('/api/run/targets').then(r => r.json()),
    fetch('/api/tests').then(r => r.json()),
    fetch('/api/archs').then(r => r.json()),
  ]);
  renderTargets(targets);
  renderReferences(archs);
  renderTests(tests);
  document.getElementById('start-btn').addEventListener('click', startRun);
  document.getElementById('cancel-btn').addEventListener('click', cancelRun);
  listenProgress();
  document.getElementById('past-open-btn').addEventListener('click', openPastRun);
  document.getElementById('past-refresh-btn').addEventListener('click', loadPastRuns);
  loadPastRuns();
}

init();
