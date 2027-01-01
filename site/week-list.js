/* week-list.js: the shopping of a planned week on Moj seznam. week.js writes it (kindeals.week.list); here it is shown, ticked
   and counted. deals.js loads this file only when there is such a week. Prices are those of the day she chose the week. */
(function (root) {
  'use strict';

  var KEY = 'kindeals.week.list';
  var ACC = ['nedeljo', 'ponedeljek', 'torek', 'sredo', 'četrtek', 'petek', 'soboto'];
  var ORDER = ['lidl', 'tus', 'hofer', 'spar', 'leclerc', 'mercator'];
  var gone = null; /* the week she has just taken away, until the screen is drawn again */
  var STYLE = '#mine .wl h2,#mine .wl h3{font-weight:700;letter-spacing:-.02em}' +
    '#mine .wl>h2{font-size:26px;line-height:1.2;margin:24px 0 4px}#mine .wl>h3{font-size:22px;margin:24px 0 8px}' +
    '#mine .wl .mine-name b{margin-left:auto;font-weight:600;white-space:nowrap}' +
    '#mine .wl .mine-store{margin-top:12px}' +
    '#mine .wl-it{display:grid;grid-template-columns:48px 1fr auto;align-items:center;width:100%;min-height:64px;padding:10px 0;border:0;border-top:1px solid var(--hair);background:none;text-align:left}' +
    '#mine .wl-it i{display:grid;place-items:center;width:36px;height:36px;border-radius:50%;border:2px solid var(--quiet);color:#fff}' +
    '#mine .wl-it svg{width:22px;height:22px;fill:none;stroke:currentColor;stroke-width:3.4;stroke-linecap:round;stroke-linejoin:round}' +
    '#mine .wl-it[aria-pressed=true] i{background:#0B5429;border-color:#0B5429}' +
    '#mine .wl-it b{font-weight:500;line-height:1.25;overflow-wrap:anywhere}#mine .wl-it small{display:block;margin-top:2px;font-size:18px;font-weight:400;color:var(--quiet)}' +
    '#mine .wl-it em{padding-left:8px;font-style:normal;font-weight:600;white-space:nowrap}' +
    '#mine .wl-it[aria-pressed=true] b>span,#mine .wl-it[aria-pressed=true] em{color:var(--quiet);text-decoration:line-through;text-decoration-thickness:2px}' +
    '#mine .wl-off,#mine .wl-say button{display:block;width:100%;min-height:56px;margin:8px 0 24px;padding:8px 16px;border:2px solid var(--ink);border-radius:16px;background:none;font-weight:500}' +
    '#mine .wl-say{margin-top:24px}#mine .wl-say button{margin-top:12px}';

  function read(today) {
    var x = null;
    try { x = JSON.parse(root.localStorage.getItem(KEY)); } catch (err) {}
    if (!x || x.v !== 1 || !Array.isArray(x.items) || !Array.isArray(x.ticked) || !Array.isArray(x.trips) || !x.items.length) return null;
    return x.until >= today ? x : null; /* the week is over */
  }
  function write(x) {
    try {
      if (x) root.localStorage.setItem(KEY, JSON.stringify(x));
      else root.localStorage.removeItem(KEY);
    } catch (err) {}
  }
  function has(x, item) { return x.ticked.indexOf(item.k) >= 0; }
  /* A deal that is over has no price any more, bought or not; nor has one that its shop, or the whole shop, no longer shows. */
  function over(host, item) {
    var today = host.today();
    var store = host.byId(item.s);
    if (item.reg) return false;
    if (item.to && item.to < today) return true;
    return !!(store && host.taken && host.taken(store)) || !!(host.dropped && host.dropped(item));
  }

  /* What she still has to buy: for the bar. */
  function sum(host) {
    var x = read(host.today());
    var out = {count: 0, cents: 0, unsummed: 0};
    if (x) {
      x.items.forEach(function (item) {
        if (has(x, item)) return;
        out.count += 1;
        if (over(host, item)) out.unsummed += 1;
        else out.cents += item.c;
      });
    }
    return out;
  }
  /* Which of its deals have lost their price, bought or not: the list is drawn again when this changes. */
  function lost(host) {
    var x = read(host.today());
    return x ? x.items.filter(function (item) { return over(host, item); }).map(function (item) { return item.k; }).join() : '';
  }
  /* The same shape as picks.list(): for Navigacija. */
  function shops(host) {
    var x = read(host.today());
    var by = {};
    if (!x) return [];
    x.items.forEach(function (item) {
      if (!has(x, item)) (by[item.s] = by[item.s] || []).push({line: item.line, cents: null});
    });
    return ORDER.filter(function (id) { return by[id]; }).map(function (id) { return {storeId: id, lines: by[id]}; });
  }

  function many(n, a, b, c, d) { return n + '\u00a0' + (n % 100 === 1 ? a : (n % 100 === 2 ? b : (n % 100 === 3 || n % 100 === 4 ? c : d))); }
  function dayOf(iso, today) {
    if (iso === today) return 'danes';
    return 'v\u00a0' + ACC[new Date(iso + 'T00:00:00Z').getUTCDay()];
  }
  /* "nad" never says more than the prices that still count: rounded down. */
  function about(s) {
    if (!s.cents) return '';
    if (s.cents < 1000) return (s.unsummed ? ', nad ' : ', ') + root.KinDealsPrice.euroCents(s.cents);
    return (s.unsummed ? ', nad ' + Math.floor(s.cents / 100) : ', približno ' + Math.round(s.cents / 100)) + '\u00a0€';
  }
  function mark() {
    var ns = 'http://www.w3.org/2000/svg';
    var svg = document.createElementNS(ns, 'svg');
    var path = document.createElementNS(ns, 'path');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('aria-hidden', 'true');
    path.setAttribute('d', 'M5 12.500l4.500 4.500L19 7.500');
    svg.appendChild(path);
    return svg;
  }

  /* The part of Moj seznam, or null. changed: the bar and Navigacija have to look again. */
  function draw(host, changed) {
    var today = host.today();
    var x = read(today);
    var el = host.el;
    var euro = root.KinDealsPrice.euroCents;
    var part = el('div', 'wl');
    var style, off, left;
    if (!x) write(null);
    if (!x && !gone) return null;
    if (!document.getElementById('wl-style')) {
      style = el('style');
      style.id = 'wl-style';
      style.textContent = STYLE;
      document.head.appendChild(style);
    }
    /* k: the row she has just pressed keeps the focus */
    function again(k) {
      var next = draw(host, changed);
      var row;
      if (!part.parentNode) return;
      if (next) part.parentNode.replaceChild(next, part);
      else part.parentNode.removeChild(part);
      row = next && next.querySelector(k ? '[data-k="' + k + '"]' : '.wl-off, .wl-say button');
      if (!row && next) row = next.querySelector('button');
      if (row) row.focus({preventScroll: true});
      changed();
    }
    if (!x) {
      part.className = 'wl wl-say';
      part.appendChild(el('p', '', 'Teden ni več na seznamu.'));
      off = el('button', '', 'Vrni teden na seznam');
      off.type = 'button';
      off.addEventListener('click', function () { write(gone); gone = null; again(); });
      part.appendChild(off);
      return part;
    }
    gone = null;
    part.appendChild(el('h2', '', 'Teden za\u00a0' + many(x.people, 'osebo', 'osebi', 'osebe', 'oseb')));
    left = sum(host);
    part.appendChild(el('p', '', left.count ? 'Kupi še ' + many(left.count, 'stvar', 'stvari', 'stvari', 'stvari') + about(left) + '.' : 'Vse imaš.'));
    x.trips.forEach(function (trip, t) {
      var here = x.items.filter(function (item) { return item.t === t; });
      if (!here.length) return;
      if (x.trips.length > 1 || trip >= today) part.appendChild(el('h3', '', trip < today ? (t ? 'Drugi nakup' : 'Prvi nakup') : 'Nakup ' + dayOf(trip, today)));
      ORDER.forEach(function (id) {
        var items = here.filter(function (item) { return item.s === id; });
        var block, name, logo, total, some;
        if (!items.length) return;
        block = el('section', 'mine-store');
        block.setAttribute('data-week-store', id);
        name = el('h2', 'mine-name');
        logo = host.logo ? host.logo(id) : null;
        if (logo) name.appendChild(logo);
        name.appendChild(el('span', '', (host.byId(id) || {name: id}).name));
        some = items.some(function (item) { return over(host, item); });
        total = items.reduce(function (a, item) { return a + (over(host, item) ? 0 : item.c); }, 0);
        if (total) name.appendChild(el('b', '', (some ? 'nad ' : '') + euro(total)));
        block.appendChild(name);
        items.forEach(function (item) {
          var row = el('button', 'wl-it');
          var tick = el('i');
          var text = el('b');
          var ended = over(host, item);
          row.setAttribute('data-k', item.k);
          row.type = 'button';
          row.setAttribute('aria-pressed', has(x, item) ? 'true' : 'false');
          if (has(x, item)) tick.appendChild(mark());
          text.appendChild(el('span', '', item.n));
          text.appendChild(el('small', '', (ended ? (has(x, item) ? 'kupljeno' : 'popust je končan') : (item.reg ? 'redna cena' : 'v popustu')) + (item.note ? '. ' + item.note : '')));
          row.appendChild(tick);
          row.appendChild(text);
          if (!ended) row.appendChild(el('em', '', euro(item.c)));
          row.addEventListener('click', function () {
            var now = read(today);
            var at;
            if (!now) return again();
            at = now.ticked.indexOf(item.k);
            if (at < 0) now.ticked.push(item.k);
            else now.ticked.splice(at, 1);
            write(now);
            again(item.k);
          });
          block.appendChild(row);
        });
        part.appendChild(block);
      });
    });
    off = el('button', 'wl-off', 'Odstrani teden s seznama');
    off.type = 'button';
    off.addEventListener('click', function () { gone = read(today); write(null); again(); });
    part.appendChild(off);
    return part;
  }

  root.KinDealsWeekList = {KEY: KEY, read: read, sum: sum, lost: lost, shops: shops, draw: draw, forget: function () { gone = null; }};
  if (typeof module !== 'undefined' && module.exports) module.exports = root.KinDealsWeekList;
})(typeof window !== 'undefined' ? window : globalThis);
