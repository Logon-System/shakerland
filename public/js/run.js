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

const checked = (name) => [...document.querySelectorAll(`input[name="${name}"]:checked`)].map(b => b.value);

function describe(e) {
  switch (e.type) {
    case 'run-started': return `Run ${e.run} started: ${e.tests.join(', ')} on CRTC ${e.crtcs.join(', ')}`;
    case 'skipped': return `${e.test} skipped on CRTC ${e.crtc}: not declared by the Test`;
    case 'step': return `Menu snapshot of module ${e.module}, CRTC ${e.crtc}`;
    case 'test-started': return `${e.test} on CRTC ${e.crtc}…`;
    case 'screenshot': return `stored ${e.file}`;
    case 'test-ended': return `${e.test} on CRTC ${e.crtc} ended: ${e.screenshots} screenshot(s)`;
    case 'run-ended': return e.status === 'done' ? `Run ${e.run} done` : `Run ${e.run} ${e.status}: ${e.message || ''}`;
    default: return JSON.stringify(e);
  }
}

function listenProgress() {
  const list = document.getElementById('progress');
  const source = new EventSource('/api/run/events');
  source.onmessage = (msg) => {
    const e = JSON.parse(msg.data);
    if (e.type === 'run-started') list.innerHTML = '';
    const cls = e.type === 'run-ended' ? e.status : e.type;
    list.insertAdjacentHTML('beforeend', `<li class="${escapeHtml(cls)}">${escapeHtml(describe(e))}</li>`);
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
    }),
  });
  if (!res.ok) error.textContent = (await res.json().catch(() => ({}))).error || `HTTP ${res.status}`;
}

async function init() {
  renderCrtcs();
  const [targets, tests] = await Promise.all([
    fetch('/api/run/targets').then(r => r.json()),
    fetch('/api/tests').then(r => r.json()),
  ]);
  renderTargets(targets);
  renderTests(tests);
  document.getElementById('start-btn').addEventListener('click', startRun);
  listenProgress();
}

init();
