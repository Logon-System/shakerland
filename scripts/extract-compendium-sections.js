#!/usr/bin/env node
/**
 * Builds the Compendium section table (data/compendium-sections.json) from the
 * English Compendium PDF the site serves: every section number with its title
 * and its page index in the PDF file (what a `#page=<n>` link needs).
 *
 * Levels 1 to 3 come from the table of contents. Deeper sections (fourth level
 * and below) are not in it: they are found in the document body, as a line
 * starting with the section number, on a page between their third-level
 * ancestor and the next section of the table of contents (which rules out
 * cross-references in the text).
 *
 * Requires pdftotext (poppler-utils). Rerun when a new Compendium version is
 * served, then run `npm test` to find references that no longer exist.
 *
 * Usage:
 *   node scripts/extract-compendium-sections.js [--pdf public/ACCC1.11-EN.pdf] [--out data/compendium-sections.json]
 */

const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const ROOT = path.join(__dirname, '..');

function arg(name, fallback) {
  const i = process.argv.indexOf(name);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
}

const PDF = path.resolve(arg('--pdf', path.join(ROOT, 'public', 'ACCC1.11-EN.pdf')));
const OUT = path.resolve(arg('--out', path.join(ROOT, 'data', 'compendium-sections.json')));

const TOC_LINE = /^\s*(\d+(?:\.\d+)*)\s+(.+?)\s*\.{3,}\s*(\d+)\s*$/;
const BODY_DEEP = /^\s*(\d+(?:\.\d+){3,})\s+(\S.*?)\s*$/;
const FOOTER = /Page (\d+) \/ (\d+)\s*$/m;

function pdfPages(pdf) {
  const text = execFileSync('pdftotext', ['-layout', pdf, '-'], { encoding: 'utf8', maxBuffer: 64 << 20 });
  const pages = text.split('\f');
  if (pages[pages.length - 1].trim() === '') pages.pop();
  // The printed page number must be the page index in the file: the table of
  // contents gives printed numbers, links need file indexes.
  pages.forEach((p, i) => {
    const m = p.match(FOOTER);
    if (m && Number(m[1]) !== i + 1) {
      throw new Error(`printed page ${m[1]} is file page ${i + 1}: TOC pages cannot be used as is`);
    }
  });
  return pages;
}

function tocEntries(pages) {
  const entries = [];
  for (const page of pages) {
    if (!/TABLE OF CONTENTS|\.{10,}/.test(page)) continue;
    for (const line of page.split('\n')) {
      const m = line.match(TOC_LINE);
      if (m) entries.push({ section: m[1], title: m[2].replace(/\s+/g, ' '), page: Number(m[3]) });
    }
    // The table of contents ends at the first page without any dotted line.
    if (entries.length && !/\.{10,}/.test(page)) break;
  }
  return entries;
}

function deepEntries(pages, toc) {
  const found = [];
  toc.forEach((parent, i) => {
    if (parent.section.split('.').length !== 3) return;
    const next = toc[i + 1];
    const last = next ? next.page : pages.length;
    const prefix = parent.section + '.';
    const seen = new Set();
    for (let p = parent.page; p <= last; p++) {
      for (const line of pages[p - 1].split('\n')) {
        const m = line.match(BODY_DEEP);
        if (!m || !m[1].startsWith(prefix) || seen.has(m[1])) continue;
        // Body headings start at the left margin; indented lines are text.
        if (/^\s{4,}/.test(line)) continue;
        seen.add(m[1]);
        found.push({ section: m[1], title: m[2].replace(/\s+/g, ' '), page: p });
      }
    }
  });
  return found;
}

function compareSections(a, b) {
  const x = a.section.split('.').map(Number);
  const y = b.section.split('.').map(Number);
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    if (x[i] === undefined) return -1;
    if (y[i] === undefined) return 1;
    if (x[i] !== y[i]) return x[i] - y[i];
  }
  return 0;
}

const pages = pdfPages(PDF);
const toc = tocEntries(pages);
const deep = deepEntries(pages, toc);
const table = [...toc, ...deep].sort(compareSections);

fs.writeFileSync(OUT, JSON.stringify(table, null, 2) + '\n');
console.log(`${toc.length} sections from the table of contents, ${deep.length} deeper sections from the body`);
console.log(`Written: ${path.relative(process.cwd(), OUT)}`);
