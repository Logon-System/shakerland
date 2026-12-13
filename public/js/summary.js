// Test index: one table per module, in the order of the Test data, with each
// Test's summary and Compendium references.

function escapeHtml(s) {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function groupByModule(tests) {
  const modules = new Map();
  for (const t of tests) {
    if (!modules.has(t.module)) modules.set(t.module, []);
    modules.get(t.module).push(t);
  }
  return [...modules.entries()].sort(([a], [b]) => a.localeCompare(b));
}

function testRowHtml(test, sections) {
  const refs = compendiumRefs(test, sections).map(r =>
    `<a target="_blank" href="${escapeHtml(r.href)}">${escapeHtml(r.label)}</a>`).join('<br>');
  return `<tr>
    <td><a href="/tests?test=${encodeURIComponent(test.id)}"><strong>${escapeHtml(test.id)}</strong></a></td>
    <td>${escapeHtml(test.name)}</td>
    <td>${escapeHtml(test.summary || '')}</td>
    <td>${refs}</td>
  </tr>`;
}

async function init() {
  const [tests, sections] = await Promise.all([
    fetch('/api/tests').then(r => r.json()),
    loadCompendiumSections(),
  ]);
  document.getElementById('test-index').innerHTML = groupByModule(tests).map(([module, list]) => `
    <h2>Module ${escapeHtml(module)}</h2>
    <table class="pure-table pure-table-horizontal">
      <thead><tr><th>Test</th><th>Name</th><th>Summary</th><th>Reference</th></tr></thead>
      <tbody>${list.map(t => testRowHtml(t, sections)).join('')}</tbody>
    </table>`).join('');
}

init();
