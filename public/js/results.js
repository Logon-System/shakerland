// State
const state = {
  tests:       [],
  archs:       [],
  sectionsByNumber: new Map(),
  curTestId:   'A1',
  group:       null,      // Subtest group being read, null at the top of the Test
  filter_crtc: 0,
  selArchs:    [],
  imgHeight:   'auto',
  search:      '',
  layout:      'row',     // Results layout: 'row' | 'col2' | 'col1'
  listHidden:  false,     // Test list hidden
};

// Narrow screen: small width, or portrait orientation.
const narrowQuery = window.matchMedia('(max-width: 768px), (orientation: portrait)');

// Display preferences kept in the browser (not in the URL). Only an explicit
// choice is stored; until then the default depends on the screen.
const PREF_LAYOUT = 'results.layout';
const PREF_LIST_HIDDEN = 'results.listHidden';

function readPref(key) {
  try { return localStorage.getItem(key); } catch { return null; }
}
function writePref(key, value) {
  try { localStorage.setItem(key, value); } catch { /* storage unavailable */ }
}

// keepCurrent: the screen mode changed; a stored Test list choice is then
// already in `state`, along with a hiding done by picking a Test (not stored),
// which must stay.
function applyPrefs({ keepCurrent = false } = {}) {
  const layout = readPref(PREF_LAYOUT);
  state.layout = ['row', 'col2', 'col1'].includes(layout)
    ? layout
    : (narrowQuery.matches ? 'col1' : 'row');
  const hidden = readPref(PREF_LIST_HIDDEN);
  if (hidden === null) state.listHidden = narrowQuery.matches;
  else if (!keepCurrent) state.listHidden = hidden === '1';
}

function renderListPanel() {
  const page = document.getElementById('results-page');
  page.classList.toggle('list-hidden', state.listHidden);
  const btn = document.getElementById('list-toggle');
  btn.setAttribute('aria-expanded', String(!state.listHidden));
  document.getElementById('layout-select').value = state.layout;
  setScrollableHeight();
}

// --- Helpers ------------------------------------------------------------------

function debounce(fn, ms) {
  let t;
  return (...args) => { clearTimeout(t); t = setTimeout(() => fn(...args), ms); };
}

// /images/cpc/CPC/A1_CRTC0_A  (sans extension, voir archImageFormat)
function getPath(testId, sub, col) {
  const archPath = col.arch.replace('_', '/');
  const parts = [testId, 'CRTC' + col.crtc];
  if (sub.subfolder) parts.push(sub.subfolder);
  parts.push(sub.subTest);
  return `/images/${archPath}/${parts.join('_')}`;
}

// Arch version depuis sa clé "id_version"
function findArch(key) {
  return state.archs.find(a => archKey(a) === key);
}

// Image format d'un arch depuis sa clé "id_version" ("png" par défaut)
function archImageFormat(key) {
  const arch = findArch(key);
  return (arch && arch.imageFormat) || 'png';
}

// "cpc" depuis "cpc_CPC"
function archname(key) {
  return key.split('_')[0].toUpperCase();
}

// Libellé complet d'un arch depuis sa clé "id_version"
function archLabel(key) {
  const arch = findArch(key);
  return arch ? `${arch.label} (${arch.version})` : archname(key);
}

// Texte du tooltip affiché au survol d'une image de résultat
function resultTooltip(test, sub, col) {
  const subLabel = sub.subfolder ? `${sub.subfolder} / ${sub.subTest}` : sub.subTest;
  return [
    `Module: ${test.module}`,
    `Test: ${test.id} - ${test.name}`,
    `Sous-test: ${subLabel}`,
    `Émulateur: ${archLabel(col.arch)}`,
    `CRTC: ${col.crtc}`,
    `Code: ${sub.hex || '?'}`,
  ].join('\n');
}

// --- Data ---------------------------------------------------------------------

async function loadData() {
  const [archs, tests, sectionsByNumber] = await Promise.all([
    fetch('/api/archs').then(r => r.json()),
    fetch('/api/tests').then(r => r.json()),
    loadCompendiumSections(),
  ]);
  state.archs = archs;
  state.tests = tests;
  state.sectionsByNumber = sectionsByNumber;
}

function initFromURL() {
  const p = new URLSearchParams(window.location.search);

  const crtc = p.get('crtc');
  if (crtc !== null) state.filter_crtc = parseInt(crtc);

  const test = p.get('test');
  if (test) state.curTestId = test;

  state.group = p.get('group') || null;

  const fromURL = state.archs.filter(a => p.has(archKey(a)));
  state.selArchs = fromURL.length > 0
    ? fromURL.map(archKey)
    : defaultArchKeys(state.archs);
}

// Address of the page at a Subtest group (null: the top of the Test)
function pageURL(group) {
  const p = new URLSearchParams();
  p.set('crtc', state.filter_crtc);
  p.set('test', state.curTestId);
  if (group) p.set('group', group);
  state.selArchs.forEach(a => p.set(a, '1'));
  return '/tests?' + p.toString();
}

function updateURL() {
  history.replaceState(null, '', pageURL(state.group));
}

// Where the user is in the screenshots; created by init().
let reading;

function onGroupChange(group) {
  state.group = group;
  updateURL();
}

// --- Render -------------------------------------------------------------------

function renderTestList() {
  const q = state.search.toLowerCase();
  let filtered = state.tests
    .filter(t => !q
      || t.id.toLowerCase().includes(q)
      || t.name.toLowerCase().includes(q)
      || (t.subtests || []).some(s => s.hex && s.hex.toLowerCase().includes(q)))
    .sort((a, b) => a.id.localeCompare(b.id));

  // Grouper par module
  const modules = {};
  filtered.forEach(t => {
    const module = t.id.charAt(0);
    if (!modules[module]) modules[module] = [];
    modules[module].push(t);
  });

  // Générer les lignes avec séparateurs
  const rows = [];
  Object.keys(modules).sort().forEach(module => {
    // Ajouter le séparateur du module
    rows.push(`<tr class="module-header">
      <td><strong>Module ${module}</strong></td>
    </tr>`);

    // Ajouter les tests du module
    modules[module].forEach(t => {
      const isDarkerModule = /^[BD]/.test(t.id);
      const classes = [
        t.id === state.curTestId ? 'selected' : '',
        isDarkerModule ? 'module-darker' : ''
      ].filter(Boolean).join(' ');
      rows.push(`<tr data-id="${t.id}" class="${classes}">
        <td><span class="ok"><strong>${escapeHtml(t.id)}</strong></span> ${escapeHtml(t.name)}</td>
      </tr>`);
    });
  });

  document.getElementById('tests-list').innerHTML = rows.join('');

  const sel = document.querySelector('#tests-list tr.selected');
  if (sel) sel.scrollIntoView({ block: 'nearest' });
}

function renderFilters() {
  document.getElementById('crtc-select').innerHTML =
    [0, 1, 2, 3, 4].map(c =>
      `<option value="${c}" ${c === state.filter_crtc ? 'selected' : ''}>CRTC ${c}</option>`
    ).join('');

  document.getElementById('arch-checkboxes').innerHTML =
    state.archs.map(a => {
      const key = archKey(a);
      return `<label for="${key}" style="margin-left:0.8em">
        <input type="checkbox" id="${key}" name="selArch"
          ${state.selArchs.includes(key) ? 'checked' : ''}> ${escapeHtml(a.label)}
      </label>`;
    }).join('');
}

function renderTestView() {
  const container = document.getElementById('test-view');
  const test = state.tests.find(t => t.id === state.curTestId);
  if (!test) { container.innerHTML = ''; reading.show(null); return; }

  const subList = sortSubtests((test.subtests || []).filter(s => s.crtcs.includes(state.filter_crtc)));

  const cols = state.selArchs.map(arch => ({ arch, crtc: state.filter_crtc }));

  let html = `<h1>${escapeHtml(test.id)}: ${escapeHtml(test.name)}</h1>`;
  html += testInfoHtml(test);

  if (subList.length === 0) {
    html += `<p style="margin-top:1em">No results for CRTC ${state.filter_crtc}</p>`;
    container.innerHTML = html;
    // No group here: the top of the Test.
    reading.show(null);
    reading.startAt(null, null);
    if (state.group) onGroupChange(null);
    return;
  }

  if (cols.length === 0) {
    html += `<p style="margin-top:1em">Select at least one architecture.</p>`;
    container.innerHTML = html;
    reading.show(null);
    return;
  }

  const isAuto = state.imgHeight === 'auto';

  const plan = planGrid({
    layout: state.layout,
    archCount: cols.length,
    subs: subList,
  });
  const tableCols = state.layout === 'row' ? cols.length : (state.layout === 'col2' ? 2 : 1);
  const containerStyle = isAuto
    ? ''
    : ` style="width:${Math.round(state.imgHeight * 1.6)}px;height:${state.imgHeight}px"`;

  const cellHtml = c => {
    if (!c) return '<td></td>';
    const sub = subList[c.sub];
    const col = cols[c.arch];
    const path = getPath(test.id, sub, col) + '.' + archImageFormat(col.arch);
    const caption = `<figcaption class="centered uppercase">${escapeHtml(archLabel(col.arch))} CRTC ${col.crtc}</figcaption>`;
    const tooltip = escapeHtml(resultTooltip(test, sub, col));
    return `<td class="centered"><figure>
        <a target="_blank" href="${path}" title="${tooltip}">
          <div class="result-image-container${isAuto ? ' auto' : ''}"${containerStyle}>
            <img class="result-image${isAuto ? ' auto' : ''}"
                 loading="lazy"
                 src="${path}"
                 alt="${escapeHtml(test.id)}_CRTC${col.crtc}_${escapeHtml(sub.subTest)}"
                 onerror="this.src='/img/notfound.webp';this.onerror=null;this.closest('a').removeAttribute('href');this.closest('a').classList.add('missing')">
          </div>
        </a>${caption}
      </figure></td>`;
  };

  html += `<div class="results-grid"><table class="pure-table-horizontal layout-${state.layout}"><tbody>`;
  for (const item of plan) {
    if (item.separator !== undefined) {
      html += `<tr class="group-band"><td colspan="${tableCols}">
        <a href="${escapeHtml(pageURL(item.separator))}" data-group="${escapeHtml(item.separator)}"
           title="Link to this group"><span>${escapeHtml(test.id)} · <strong>${escapeHtml(item.separator)}</strong></span></a>
      </td></tr>`;
    } else {
      html += `<tr>${item.cells.map(cellHtml).join('')}</tr>`;
    }
  }
  html += '</tbody></table><div class="grid-end"></div></div>';
  container.innerHTML = html;

  const rows = container.querySelector('table').rows;
  const grid = { subs: subList, archs: state.selArchs.slice(), bands: [], lines: [] };
  plan.forEach((item, i) => {
    if (item.separator !== undefined) grid.bands.push({ group: item.separator, tr: rows[i] });
    else grid.lines.push({ cells: item.cells, tr: rows[i] });
  });
  reading.show(grid);
}

function updateSizeLabel() {
  document.getElementById('size-value').textContent =
    state.imgHeight === 'auto' ? 'Auto' : state.imgHeight + 'px';
}

function setScrollableHeight() {
  document.querySelectorAll('.scrollable-panel').forEach(el => {
    const top = el.getBoundingClientRect().top + window.scrollY;
    el.style.height = (window.innerHeight - top - 10) + 'px';
  });
}

// --- Events -------------------------------------------------------------------

function bindEvents() {
  document.getElementById('search-input').addEventListener('input', debounce(e => {
    state.search = e.target.value.trim();
    renderTestList();
  }, 300));

  document.getElementById('tests-list').addEventListener('click', e => {
    const tr = e.target.closest('tr[data-id]');
    if (!tr) return;
    state.curTestId = tr.dataset.id;
    // On a narrow screen the list covers the results: picking a Test brings
    // them back. Not stored, so it does not hide the list on a wide screen.
    if (narrowQuery.matches) state.listHidden = true;
    state.group = null;
    reading.startAt(null, null);
    updateURL();
    renderTestList();
    renderListPanel();
    renderTestView();
  });

  // A plain click on a band stays in the page; with a modifier, it is a link.
  document.getElementById('test-view').addEventListener('click', e => {
    const band = e.target.closest('a[data-group]');
    if (!band || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    reading.goTo({ group: band.dataset.group });
  });

  document.getElementById('list-toggle').addEventListener('click', () => {
    state.listHidden = !state.listHidden;
    writePref(PREF_LIST_HIDDEN, state.listHidden ? '1' : '0');
    renderListPanel();
  });

  document.getElementById('layout-select').addEventListener('change', e => {
    state.layout = e.target.value;
    writePref(PREF_LAYOUT, state.layout);
    renderTestView();
  });

  narrowQuery.addEventListener('change', () => {
    applyPrefs({ keepCurrent: true });
    renderListPanel();
    renderTestView();
  });

  document.getElementById('crtc-select').addEventListener('change', e => {
    state.filter_crtc = parseInt(e.target.value);
    updateURL();
    renderTestView();
  });

  const sizeAutoToggle = document.getElementById('size-auto-toggle');
  const sizeRange      = document.getElementById('size-range');

  sizeAutoToggle.addEventListener('change', () => {
    sizeRange.disabled = sizeAutoToggle.checked;
    state.imgHeight = sizeAutoToggle.checked ? 'auto' : parseInt(sizeRange.value);
    updateSizeLabel();
    renderTestView();
  });

  sizeRange.addEventListener('input', () => {
    state.imgHeight = parseInt(sizeRange.value);
    updateSizeLabel();
    renderTestView();
  });

  document.getElementById('arch-checkboxes').addEventListener('change', e => {
    if (e.target.name !== 'selArch') return;
    const key = e.target.id;
    if (e.target.checked) {
      if (!state.selArchs.includes(key)) state.selArchs.push(key);
    } else {
      state.selArchs = state.selArchs.filter(a => a !== key);
    }
    updateURL();
    renderTestView();
  });

  window.addEventListener('resize', setScrollableHeight);
}

// Test summary under the title, followed in the same paragraph by its
// Compendium references in parentheses; nothing when both are missing.
function testInfoHtml(test) {
  const refs = compendiumRefs(test, state.sectionsByNumber);
  const parts = [];
  if (test.summary) parts.push(escapeHtml(test.summary));
  if (refs.length) parts.push(`(${refs.map(compendiumLinkHtml).join(', ')})`);
  return parts.length ? `<p class="test-summary">${parts.join(' ')}</p>` : '';
}

// --- Init ---------------------------------------------------------------------

async function init() {
  await loadData();
  initFromURL();
  applyPrefs();
  // A link to a group shows it, even where the Test list would cover it. Not stored.
  if (state.group && narrowQuery.matches) state.listHidden = true;
  reading = createReadingPosition({ scroller: document.getElementById('test-view'), onGroupChange });
  reading.startAt(state.group ? { group: state.group } : null, state.group);
  bindEvents();
  renderFilters();
  updateSizeLabel();
  renderTestList();
  renderListPanel();
  renderTestView();
  setScrollableHeight();
}

init();
