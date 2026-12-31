// The reading position in the screenshots of a Test: the Subtest at the top of
// the visible area, below the sticky band of its group. It is kept across
// display changes, and held while the screenshots load, until the user scrolls.
//
// scroller:      the scrolling element that holds the grid
// onGroupChange: called with the name of the group being read, or null above
//                the first band, when it changes
//
// A position is null (top of the Test) or { group, sub, arch, part, gap }:
// sub is absent for a band; arch is the key of the first screenshot of the
// line; part is the share of the line already scrolled past, gap the pixels
// left before a line not reached yet.

function createReadingPosition({ scroller, onGroupChange }) {
  const SETTLE_MS = 200; // browsers limit the rate of address updates
  const table = () => scroller.querySelector('table');

  let grid = null;       // { subs, archs, bands: [{ group, tr }], lines: [{ cells, tr }] }
  let position = null;
  let holding = true;    // the page realigns on the position; false once the user scrolls
  let lastTop = 0;       // scroll offset and height left by the last alignment
  let lastHeight = 0;
  let lastSize = '';     // size of the visible area at that time
  let group = null;
  let timer;

  const size = () => `${scroller.clientWidth}x${scroller.clientHeight}`;
  const lastBand = () => grid.bands[grid.bands.length - 1];
  const visible = () => grid && scroller.clientHeight > 0;
  // A row's place relative to the top of the visible area. Rows are measured,
  // not their cells: the cell of a band is sticky.
  const topOf = tr => tr.getBoundingClientRect().top - scroller.getBoundingClientRect().top;
  const bandHeight = () => grid.bands[0].tr.offsetHeight;

  function bandAtTop() {
    return grid.bands.filter(b => topOf(b.tr) <= 1).pop() || null;
  }

  function announce() {
    clearTimeout(timer);
    if (!visible()) return;
    const band = bandAtTop();
    const current = band && band.group;
    if (current === group) return;
    group = current;
    onGroupChange(group);
  }

  function read() {
    if (!bandAtTop()) return null;
    const line = grid.lines.find(l => topOf(l.tr) + l.tr.offsetHeight > bandHeight() + 1);
    if (!line) return { group: lastBand().group };
    const { sub, arch } = line.cells[0];
    const past = bandHeight() - topOf(line.tr);
    return {
      group: subtestGroup(grid.subs[sub]),
      sub: grid.subs[sub],
      arch: grid.archs[arch],
      part: Math.max(0, past) / line.tr.offsetHeight,
      gap: Math.max(0, -past),
    };
  }

  // Blank space for the last band to reach the top.
  function fitEnd() {
    const below = table().getBoundingClientRect().bottom - lastBand().tr.getBoundingClientRect().top;
    scroller.querySelector('.grid-end').style.height = Math.max(0, scroller.clientHeight - below) + 'px';
  }

  function align() {
    if (!visible()) return;
    fitEnd();
    const found = findPosition(position, grid.subs);
    if (!found) {
      position = null;
      scroller.scrollTop = 0;
    } else if (found.sub === undefined) {
      position = { group: found.group };
      scroller.scrollTop += topOf(grid.bands.find(b => b.group === found.group).tr);
    } else {
      const has = (l, arch) => l.cells.some(c => c && c.sub === found.sub && (arch === undefined || grid.archs[c.arch] === arch));
      const { tr } = grid.lines.find(l => has(l, position.arch)) || grid.lines.find(l => has(l));
      scroller.scrollTop += topOf(tr) - bandHeight() + position.part * tr.offsetHeight - position.gap;
    }
    lastTop = scroller.scrollTop;
    lastHeight = scroller.scrollHeight;
    lastSize = size();
  }

  // While holding, the page does its own anchoring; afterwards the browser does.
  function setHolding(value) {
    holding = value;
    scroller.style.overflowAnchor = value ? 'none' : '';
  }

  function hold() {
    setHolding(true);
    align();
  }

  const release = () => setHolding(false);
  scroller.addEventListener('wheel', release, { passive: true });
  scroller.addEventListener('touchmove', release, { passive: true });
  // On the scroller itself: its scroll bars.
  scroller.addEventListener('pointerdown', e => { if (e.target === scroller) release(); });
  window.addEventListener('keydown', e => {
    const scrolls = ['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End', ' '].includes(e.key);
    if (scrolls && !e.target.closest?.('input, select, button')) release();
  });

  scroller.addEventListener('scroll', () => {
    // Another size: the browser moved the content, not the user. The position
    // is restored by the observer below.
    if (!visible() || size() !== lastSize) return;
    if (holding) {
      // Scrolled by other means (find in page…): neither an alignment, nor the
      // browser following a change of height.
      if (Math.abs(scroller.scrollTop - lastTop) <= 1 || scroller.scrollHeight !== lastHeight) return;
      release();
    }
    position = read();
    clearTimeout(timer);
    timer = setTimeout(announce, SETTLE_MS);
  });

  // The visible area changes (window, rotation, Test list): a display change.
  new ResizeObserver(() => { hold(); announce(); }).observe(scroller);
  // The grid changes height: screenshots are loading.
  const gridObserver = new ResizeObserver(() => {
    if (!visible()) return;
    if (holding) align();
    else fitEnd();
  });

  return {
    // The grid was rendered again (null: no screenshot to show; the position waits).
    show(newGrid) {
      grid = newGrid;
      gridObserver.disconnect();
      if (!grid) return;
      gridObserver.observe(table());
      hold();
      announce();
    },
    // Go to a position now: { group } for a band, null for the top.
    goTo(newPosition) {
      position = newPosition;
      hold();
      announce();
    },
    // Set where the next show() lands: the group the address names, or null.
    startAt(newGroup) {
      clearTimeout(timer);
      position = newGroup ? { group: newGroup } : null;
      group = newGroup;
    },
  };
}
