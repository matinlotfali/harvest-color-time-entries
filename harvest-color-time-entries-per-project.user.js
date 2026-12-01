// ==UserScript==
// @name         Harvest: color time entries per project
// @namespace    matin.harvest.colors
// @version      4.0
// @description  Gives every project its own pastel colour in the Harvest timesheet Calendar, Day and Week views. A new project is given the least-used colour the first time it appears and keeps it, so no two projects share a colour until the palette runs out, and colours are stable across views and weeks.
// @license      MIT
// @match        https://*.harvestapp.com/time*
// @downloadURL  https://raw.githubusercontent.com/matinlotfali/harvest-color-time-entries/main/harvest-color-time-entries-per-project.user.js
// @updateURL    https://raw.githubusercontent.com/matinlotfali/harvest-color-time-entries/main/harvest-color-time-entries-per-project.user.js
// @run-at       document-idle
// @grant        GM_getValue
// @grant        GM_setValue
// ==/UserScript==

(function () {
  'use strict';

  // ColorBrewer Pastel1 + Pastel2 (matplotlib's 'Pastel1' / 'Pastel2').
  // Ordered by greedy max-min CIELAB separation, so the first entries are the
  // most distinct from each other. Swatches too close to white (the grid
  // background) or to Harvest's blue for synced calendar events were dropped.
  // Each row: [background, border, text].
  const PALETTE = [
    ['#fff2ae', '#ffdf36', '#816c00'], // Pastel2[5] pale yellow
    ['#b3cde3', '#5897cc', '#1d405d'], // Pastel1[1] blue
    ['#fbb4ae', '#ff4333', '#7f0a00'], // Pastel1[0] salmon
    ['#b3e2cd', '#5aca98', '#1d5c40'], // Pastel2[0] mint
    ['#fddaec', '#ff54ac', '#8d0049'], // Pastel1[7] pink
    ['#e5d8bd', '#cba962', '#5e4a1f'], // Pastel1[6] tan
    ['#e6f5c9', '#b8eb56', '#54780e'], // Pastel2[4] lime
    ['#fdcdac', '#ff8633', '#803400'], // Pastel2[1] peach
    ['#fed9a6', '#ffa82f', '#7e4900'], // Pastel1[4] apricot
    ['#decbe4', '#ae77bf', '#4d2958']  // Pastel1[3] lavender
    // Spares, in decreasing distinctness. Uncomment if you outgrow ten
    // projects, or swap them in for any pair that reads too alike:
    // ['#ffffcc', '#ffff4b', '#8a8a00'], // Pastel1[5] lightest yellow
    // ['#ccebc5', '#78d364', '#2a651c'], // Pastel1[2] pale green
    // ['#f4cae4', '#e859b2', '#75104f']  // Pastel2[3] orchid
  ];

  const CLIENT_ALPHA = '0.72'; // Calendar view: the smaller client line, dimmed
  const BAR_WIDTH = '6px';     // Day/Week view: colour bar down the left edge

  const STORE_KEY = 'projectColors'; // { projectName: paletteIndex }

  // FNV-1a, 32-bit. Only picks the preferred slot for a new project, which
  // keeps the colour v3 gave it whenever that slot is still free.
  function hash(str) {
    let h = 0x811c9dc5;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 0x01000193) >>> 0;
    }
    return h >>> 0;
  }

  // Day and Week views prefix the project code, e.g. "[OP01] Finance & Ops
  // Circle"; the Calendar view does not. Strip a leading bracket group so one
  // project maps to one colour in every view. Note this also strips a
  // leading bracket that is genuinely part of a project's name.
  function normalize(name) {
    return name.replace(/^\s*\[[^\]]*\]\s*/, '').trim();
  }

  let assigned = GM_getValue(STORE_KEY, {});

  // Least-used slot, so every project is unique until the palette runs out
  // and reuse is spread evenly after that. The hashed slot wins ties.
  function pickSlot(name) {
    const uses = PALETTE.map(function () { return 0; });
    Object.keys(assigned).forEach(function (k) {
      const i = assigned[k];
      if (i >= 0 && i < uses.length) uses[i]++;
    });
    const min = Math.min.apply(null, uses);
    const preferred = hash(name) % PALETTE.length;
    return uses[preferred] === min ? preferred : uses.indexOf(min);
  }

  function colorFor(name) {
    if (!Object.prototype.hasOwnProperty.call(assigned, name)) {
      // Another Harvest tab may have assigned colours since this one loaded.
      assigned = GM_getValue(STORE_KEY, {});
    }
    if (!Object.prototype.hasOwnProperty.call(assigned, name)) {
      assigned[name] = pickSlot(name);
      GM_setValue(STORE_KEY, assigned);
    }
    return PALETTE[assigned[name] % PALETTE.length];
  }

  // ---- Calendar view: div.time-calendar-event ------------------------------

  function paintCalendarEntry(entry) {
    // Leave synced Google/Outlook events in Harvest's blue.
    if (entry.classList.contains('time-external-event')) return;

    const el = entry.querySelector('.time-calendar-project');
    if (!el) return;
    const key = normalize(el.textContent);
    if (!key) return;

    const [bg, border, text] = colorFor(key);
    if (entry.dataset.hpcColor === bg) return;

    entry.style.setProperty('background-color', bg, 'important');
    entry.style.setProperty('border-color', border, 'important');
    entry.style.setProperty('color', text, 'important');
    entry.querySelectorAll('*').forEach(function (child) {
      child.style.setProperty('color', 'inherit', 'important');
    });
    const client = entry.querySelector('.time-calendar-client');
    if (client) client.style.setProperty('opacity', CLIENT_ALPHA, 'important');
    entry.dataset.hpcColor = bg;
  }

  // ---- Day and Week views: tr.day-view-entry / tr.week-view-entry ----------

  function paintRow(row) {
    const el = row.querySelector('.entry-project');
    if (!el) return;
    const key = normalize(el.textContent);
    if (!key) return;

    const [bg, border] = colorFor(key);
    if (row.dataset.hpcColor === bg) return;

    // Row text is already dark here, so only the surface changes.
    row.style.setProperty('background-color', bg, 'important');
    row.querySelectorAll('td').forEach(function (cell) {
      cell.style.setProperty('background-color', 'transparent', 'important');
    });
    const first = row.querySelector('td');
    if (first) {
      first.style.setProperty(
        'box-shadow', 'inset ' + BAR_WIDTH + ' 0 0 0 ' + border, 'important');
    }
    row.dataset.hpcColor = bg;
  }

  function paintAll() {
    document.querySelectorAll('.time-calendar-event').forEach(paintCalendarEntry);
    document.querySelectorAll('tr.day-view-entry, tr.week-view-entry').forEach(paintRow);
  }

  let queued = false;
  function schedule() {
    if (queued) return;
    queued = true;
    requestAnimationFrame(function () { queued = false; paintAll(); });
  }

  paintAll();

  // Harvest re-renders when you change day/week or edit an entry.
  new MutationObserver(schedule).observe(document.documentElement, {
    childList: true,
    subtree: true
  });
})();