// Test index: one table per module, modules sorted by name and Tests in the
// order of the Test data, with each Test's summary and Compendium references.

function groupByModule(tests) {
  const modules = new Map();
  for (const t of tests) {
    if (!modules.has(t.module)) modules.set(t.module, []);
    modules.get(t.module).push(t);
  }
  return [...modules.entries()].sort(([a], [b]) => a.localeCompare(b));
}

function testRowHtml(test, sectionsByNumber) {
  const refs = compendiumRefs(test, sectionsByNumber).map(compendiumLinkHtml).join('<br>');
  return `<tr>
    <td><a href="/tests?test=${encodeURIComponent(test.id)}"><strong>${escapeHtml(test.id)}</strong></a></td>
    <td>${escapeHtml(test.name)}</td>
    <td>${escapeHtml(test.summary)}</td>
    <td>${refs}</td>
  </tr>`;
}

async function init() {
  const [tests, sectionsByNumber] = await Promise.all([
    fetch('/api/tests').then(r => r.json()),
    loadCompendiumSections(),
  ]);
  document.getElementById('test-index').innerHTML = groupByModule(tests).map(([module, list]) => `
    <h2>Module ${escapeHtml(module)}</h2>
    <table class="pure-table pure-table-horizontal">
      <thead><tr><th>Test</th><th>Name</th><th>Summary</th><th>Reference</th></tr></thead>
      <tbody>${list.map(t => testRowHtml(t, sectionsByNumber)).join('')}</tbody>
    </table>`).join('');
}

init();
