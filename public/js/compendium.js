// Compendium references, shared by the results page and the Test index.
// A Test's `accc` lists Compendium 1.11 section numbers; titles and pages come
// from the Compendium section table (/api/compendium-sections).
// Also provides escapeHtml to the pages that load it.

const COMPENDIUM_PDF = '/ACCC1.11-EN.pdf';

function escapeHtml(s) {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

async function loadCompendiumSections() {
  const sections = await fetch('/api/compendium-sections').then(r => r.json());
  return new Map(sections.map(s => [s.section, s]));
}

// { label: "§14.5 UPDATING R3 DURING HSYNC", href: "/ACCC1.11-EN.pdf#page=135" },
// or null when the section is not in the table.
function compendiumRef(number, sectionsByNumber) {
  const s = sectionsByNumber.get(number);
  if (!s) return null;
  return { label: `§${s.section} ${s.title}`, href: `${COMPENDIUM_PDF}#page=${s.page}` };
}

// The Test's references, in order, skipping unknown sections.
function compendiumRefs(test, sectionsByNumber) {
  return (test.accc || []).map(n => compendiumRef(n, sectionsByNumber)).filter(Boolean);
}

// Every Compendium link opens in this one named tab, so successive clicks
// reuse it instead of opening a new tab or window each time.
const COMPENDIUM_TARGET = 'compendium';

// A reference as a link opening the Compendium PDF at the section's page.
function compendiumLinkHtml(ref) {
  return `<a target="${COMPENDIUM_TARGET}" href="${escapeHtml(ref.href)}">${escapeHtml(ref.label)}</a>`;
}
