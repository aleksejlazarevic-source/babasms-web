/* Cross-store cheaper hints. The page does not load this file yet.
   ES5 so an iPhone 7 Plus can run it. A candidate is shown only when its
   store is open, its dates cover today, and a Hofer stock-out has not
   passed the day before the next drop. */
(function (root) {
  'use strict';

  if (typeof window !== 'undefined' && root === window && root.KinDealsCompare &&
      !(typeof module === 'object' && module && module.exports)) {
    return;
  }

  var DAY = /^\d{4}-\d{2}-\d{2}$/;
  var DAY_NAME = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
  /* Same pack when the implied quantity (cents / unit cents) is within 5%.
     (guess, 7 Dec 2026) */
  var PACK_SLACK = 0.05;
  /* A similar product whose unit price is more than twice as far away is another kind of
     thing (truffle paste and ketchup), so nobody is called cheaper on it. (guess, 27 Dec 2026) */
  var SIMILAR_MAX_RATIO = 2;
  var cached = null;
  var loadState = 'pending';

  function pad(n) {
    return (n < 10 ? '0' : '') + n;
  }

  function parseIso(iso) {
    var p;
    if (!DAY.test(iso)) return null;
    p = iso.split('-');
    return new Date(Date.UTC(+p[0], +p[1] - 1, +p[2]));
  }

  function isoOf(d) {
    return d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate());
  }

  function addDays(d, n) {
    return new Date(d.getTime() + n * 86400000);
  }

  /* Day before the next named drop after start. Monday is 0 in DAY_NAME.
     Sunday is 0 in getUTCDay. Twin of page/deals.js stockHideAfter. */
  function stockHideAfter(startIso, storeDays) {
    var start = parseIso(startIso);
    var drops = {};
    var found = false;
    var i, name, index, cursor;
    if (!start || !Array.isArray(storeDays) || !storeDays.length) return null;
    if (isNaN(start.getTime())) return null;
    for (i = 0; i < storeDays.length; i++) {
      name = String(storeDays[i] || '').toLowerCase();
      index = DAY_NAME.indexOf(name);
      if (index < 0) continue;
      drops[(index + 1) % 7] = true;
      found = true;
    }
    if (!found) return null;
    cursor = addDays(start, 1);
    for (i = 0; i < 8; i++) {
      if (drops[cursor.getUTCDay()]) return isoOf(addDays(cursor, -1));
      cursor = addDays(cursor, 1);
    }
    return null;
  }

  function euroCents(n) {
    var api = root.KinDealsPrice;
    var frac, whole, fracText;
    if (api && typeof api.euroCents === 'function') return api.euroCents(n);
    frac = n % 100;
    whole = (n - frac) / 100;
    fracText = String(frac);
    if (fracText.length < 2) fracText = '0' + fracText;
    return String(whole) + ',' + fracText + '\u00a0\u20ac';
  }

  function formatName(line) {
    var api = root.KinDealsPrice;
    if (api && typeof api.formatName === 'function') return api.formatName(line);
    return line;
  }

  function unitPriceText(cents, label) {
    var text = euroCents(cents);
    var tail = '\u00a0\u20ac';
    if (typeof label === 'string' && label.length && label.charAt(0) === '\u20ac') {
      if (text.slice(text.length - tail.length) === tail) {
        return text.slice(0, text.length - tail.length) + '\u00a0' + label;
      }
    }
    if (typeof label === 'string' && label.length) return text + '\u00a0' + label;
    return text;
  }

  function docNode() {
    if (root.document && root.document.createElement) return root.document;
    if (typeof document !== 'undefined' && document.createElement) return document;
    return null;
  }

  function el(doc, tag, cls, text) {
    var node = doc.createElement(tag);
    if (cls) node.className = cls;
    if (text != null) node.textContent = text;
    return node;
  }

  function textNode(doc, value) {
    return doc.createTextNode(value == null ? '' : String(value));
  }

  function onClick(node, fn) {
    node.addEventListener('click', function (ev) {
      if (ev) {
        if (ev.preventDefault) ev.preventDefault();
        if (ev.stopPropagation) ev.stopPropagation();
      }
      fn();
    });
  }

  function asList(raw) {
    if (!Array.isArray(raw)) return [];
    return raw.slice();
  }

  function normalizeOpts(opts) {
    var today = opts && opts.today;
    var storeById = opts && opts.storeById;
    var isOpen = opts && opts.isOpen;
    if (typeof today === 'function') today = today();
    if (typeof today !== 'string') today = '';
    return {
      today: today,
      storeById: typeof storeById === 'function' ? storeById : null,
      isOpen: typeof isOpen === 'function' ? isOpen : null
    };
  }

  function contextOf(host) {
    var bag = host && host.opts && typeof host.opts === 'object' ? host.opts : null;
    var today = '';
    var storeById = null;
    var isOpen = null;
    if (bag) {
      today = bag.today;
      storeById = bag.storeById || bag.byId;
      isOpen = bag.isOpen || bag.dealsOpen;
    }
    if (typeof today === 'function') today = today();
    if (typeof today !== 'string' || !today) {
      if (host && typeof host.today === 'function') today = host.today();
      else if (host && typeof host.today === 'string') today = host.today;
      else if (host && typeof host.askedDay === 'function') today = host.askedDay();
      else today = '';
    }
    if (typeof storeById !== 'function' && host) storeById = host.storeById || host.byId;
    if (typeof isOpen !== 'function' && host) isOpen = host.isOpen || host.dealsOpen;
    return normalizeOpts({today: today, storeById: storeById, isOpen: isOpen});
  }

  function storeOpen(isOpen, store) {
    try {
      return isOpen(store) === true;
    } catch (err) {
      return false;
    }
  }

  function isValidCandidate(c, sourceStoreId, opts) {
    var today = opts.today;
    var target, hide;
    if (!DAY.test(today)) return false;
    if (!c || typeof c.store !== 'string' || !c.store || c.store === sourceStoreId) return false;
    if (typeof c.line !== 'string' || c.line.length === 0) return false;
    if (!opts.storeById || !opts.isOpen) return false;
    target = opts.storeById(c.store);
    if (!target || !storeOpen(opts.isOpen, target)) return false;
    if (typeof target.stateEnd === 'string') {
      if (!DAY.test(target.stateEnd) || target.stateEnd < today) return false;
    }
    if (typeof c.valid_from !== 'string' || typeof c.valid_to !== 'string') return false;
    if (!DAY.test(c.valid_from) || !DAY.test(c.valid_to)) return false;
    if (c.valid_from > today || c.valid_to < today) return false;
    if (c.stock_out === true) {
      if (!Array.isArray(target.days) || !target.days.length) return false;
      hide = stockHideAfter(c.valid_from, target.days);
      if (!hide || today > hide) return false;
    }
    return true;
  }

  function differentPack(c, entry) {
    var left, right, diff, scale;
    if (typeof entry.price_cents !== 'number' || typeof entry.unit_cents !== 'number') return false;
    if (typeof c.cents !== 'number' || typeof c.unit_cents !== 'number') return false;
    if (entry.unit_cents <= 0 || c.unit_cents <= 0) return false;
    left = entry.price_cents * c.unit_cents;
    right = c.cents * entry.unit_cents;
    diff = left > right ? left - right : right - left;
    scale = left > right ? left : right;
    if (scale <= 0) return false;
    return diff / scale > PACK_SLACK;
  }

  function posNum(n) {
    return typeof n === 'number' && isFinite(n) && n > 0;
  }

  /* Shelf reference only. same, different, or unknown. */
  function packRelation(c, entry) {
    var left, right, diff, scale, gap;
    if (!entry || !c) return 'unknown';
    if (!posNum(entry.price_cents) || !posNum(entry.unit_cents)) return 'unknown';
    if (!posNum(c.cents) || !posNum(c.unit_cents)) return 'unknown';
    if (typeof entry.unit_label !== 'string' || !entry.unit_label) return 'unknown';
    if (entry.unit_label !== c.unit_label) return 'unknown';
    left = entry.price_cents * c.unit_cents;
    right = c.cents * entry.unit_cents;
    diff = left > right ? left - right : right - left;
    scale = left > right ? left : right;
    if (!(scale > 0)) return 'unknown';
    gap = diff / scale;
    if (!isFinite(gap)) return 'unknown';
    return gap <= PACK_SLACK ? 'same' : 'different';
  }

  function labelsClash(c, entry) {
    var a = entry && entry.unit_label;
    var b = c && c.unit_label;
    return typeof a === 'string' && typeof b === 'string' && a.length && b.length && a !== b;
  }

  /* Same pack: the pack price has to be lower. A different pack counts only
     when the unit price is lower. */
  function isCheaper(c, entry) {
    var byCents, byUnit;
    if (!entry || typeof c.cents !== 'number') return false;
    if (labelsClash(c, entry)) return false;
    byCents = typeof entry.price_cents === 'number' && c.cents < entry.price_cents;
    byUnit = typeof c.unit_cents === 'number' && typeof entry.unit_cents === 'number' &&
      c.unit_cents < entry.unit_cents;
    if (differentPack(c, entry)) return byUnit;
    return byCents;
  }

  function beats(a, b) {
    var ac = typeof a.cents === 'number' ? a.cents : 2147483647;
    var bc = typeof b.cents === 'number' ? b.cents : 2147483647;
    var au, bu;
    if (ac !== bc) return ac < bc;
    au = typeof a.unit_cents === 'number' ? a.unit_cents : 2147483647;
    bu = typeof b.unit_cents === 'number' ? b.unit_cents : 2147483647;
    if (au !== bu) return au < bu;
    if (!a.loyalty && b.loyalty) return true;
    return false;
  }

  function loyaltyText(c) {
    if (!c || typeof c.loyalty !== 'string' || c.loyalty.length === 0) return '';
    return c.loyalty;
  }

  function condText(c) {
    if (!c || typeof c.cond !== 'string' || c.cond.length === 0) return '';
    return c.cond;
  }

  function shownProduct(c) {
    if (c && typeof c.display === 'string' && c.display.length) return c.display;
    return formatName(c.line);
  }

  /* "Ceneje v Sparu", not "v Spar". */
  var IN_STORE = {
    Lidl: 'Lidlu', 'Tu\u0161': 'Tu\u0161u', Hofer: 'Hoferju', Spar: 'Sparu',
    'E.Leclerc': 'E.Leclercu', Mercator: 'Mercatorju'
  };

  function inStore(name) {
    return Object.prototype.hasOwnProperty.call(IN_STORE, name) ? IN_STORE[name] : name;
  }

  function storeLabel(c, storeById) {
    var store;
    if (c && typeof c.name === 'string' && c.name.length) return c.name;
    if (typeof storeById === 'function') {
      store = storeById(c.store);
      if (store && typeof store.name === 'string' && store.name.length) return store.name;
    }
    return c && c.store ? String(c.store) : '';
  }

  function summableOf(c) {
    if (c && typeof c.summable_cents === 'number') return c.summable_cents;
    return null;
  }

  function untilOfCand(c) {
    if (!c) return null;
    if (c.until) return c.until;
    if (c.valid_to) return c.valid_to;
    return null;
  }

  /* picks.js stores until on the whole store. expire() then drops every tick
     once today passes it, so a shorter deal must not move that date earlier. */
  function latestIso(a, b, c) {
    var best = null;
    var list = [a, b, c];
    var i, item;
    for (i = 0; i < list.length; i++) {
      item = list[i];
      if (typeof item !== 'string' || !DAY.test(item)) continue;
      if (best === null || item > best) best = item;
    }
    return best;
  }

  function safeUntil(host, cand) {
    var hostUntil = null;
    var stateEnd = null;
    var ctx, target;
    if (!cand) return null;
    if (host && typeof host.untilOf === 'function') hostUntil = host.untilOf(cand.store);
    ctx = contextOf(host);
    if (ctx.storeById) {
      target = ctx.storeById(cand.store);
      if (target && typeof target.stateEnd === 'string') stateEnd = target.stateEnd;
    }
    return latestIso(hostUntil, stateEnd, untilOfCand(cand));
  }

  function entryFor(doc, storeId, line) {
    var storeMap;
    if (!doc || !doc.by_store || typeof doc.by_store !== 'object') return null;
    storeMap = doc.by_store[storeId];
    if (!storeMap || typeof storeMap !== 'object') return null;
    return storeMap[line] || null;
  }

  function fillCand(c) {
    if (!c || typeof c !== 'object' || Array.isArray(c)) return null;
    if (!c.until && typeof c.valid_to === 'string') c.until = c.valid_to;
    if (typeof c.loyalty !== 'string') c.loyalty = '';
    if (typeof c.cond !== 'string') c.cond = '';
    if (c.stock_out !== true) c.stock_out = false;
    return c;
  }

  /* A pool index points at doc.pool. A candidate object still passes through. */
  function resolveOne(raw, pool) {
    if (typeof raw === 'number' && raw >>> 0 === raw) {
      if (!pool || raw >= pool.length) return null;
      raw = pool[raw];
    }
    return fillCand(raw);
  }

  function resolveList(raw, pool) {
    var list = asList(raw);
    var indexed = Array.isArray(pool) ? pool : null;
    var out = [];
    var i, c;
    for (i = 0; i < list.length; i++) {
      c = resolveOne(list[i], indexed);
      if (c) out.push(c);
    }
    return out;
  }

  function validOnes(list, sourceStoreId, opts) {
    var out = [];
    var i;
    for (i = 0; i < list.length; i++) {
      if (isValidCandidate(list[i], sourceStoreId, opts)) out.push(list[i]);
    }
    return out;
  }

  function pickExact(list, entry) {
    var best = null;
    var i, c;
    for (i = 0; i < list.length; i++) {
      c = list[i];
      if (!isCheaper(c, entry)) continue;
      if (!best || beats(c, best)) best = c;
    }
    return best;
  }

  function rankSimilar(c) {
    if (typeof c.unit_cents === 'number') return c.unit_cents;
    if (typeof c.cents === 'number') return c.cents;
    return 0;
  }

  function sortSimilar(list) {
    var rows = [];
    var out = [];
    var i;
    for (i = 0; i < list.length; i++) rows.push({c: list[i], i: i});
    rows.sort(function (a, b) {
      var ka = rankSimilar(a.c);
      var kb = rankSimilar(b.c);
      if (ka !== kb) return ka - kb;
      return a.i - b.i;
    });
    for (i = 0; i < rows.length; i++) out.push(rows[i].c);
    return out;
  }

  function matchDeal(doc, storeId, line, opts) {
    var entry = entryFor(doc, storeId, line);
    var exactList, similarList, best;
    var ctx = normalizeOpts(opts);
    var pool = doc && doc.pool;
    if (!entry) return {exact: null, similar: []};
    exactList = validOnes(resolveList(entry.exact, pool), storeId, ctx);
    similarList = sortSimilar(validOnes(resolveList(entry.similar, pool), storeId, ctx));
    best = pickExact(exactList, entry);
    return {exact: best, similar: similarList};
  }

  function acceptDoc(doc) {
    if (!doc || typeof doc !== 'object' || Array.isArray(doc)) return null;
    if (doc.v !== 1) return null;
    if (!doc.by_store || typeof doc.by_store !== 'object' || Array.isArray(doc.by_store)) return null;
    return doc;
  }

  function load(fetcher, publicBase) {
    var base = typeof publicBase === 'string' ? publicBase : '';
    var url = base + 'compare.json?fresh=' + Date.now();
    var fetchFn = typeof fetcher === 'function' ? fetcher : root.fetch;
    if (typeof fetchFn !== 'function') {
      cached = null;
      loadState = 'failed';
      return Promise.resolve(null);
    }
    if (!cached) loadState = 'pending';
    return Promise.resolve().then(function () {
      return fetchFn(url, {cache: 'no-store'});
    }).then(function (res) {
      if (!res || res.ok !== true || typeof res.json !== 'function') return null;
      return res.json();
    }).then(function (doc) {
      var accepted = acceptDoc(doc);
      if (!accepted) {
        cached = null;
        loadState = 'failed';
        return null;
      }
      cached = accepted;
      loadState = 'ready';
      return accepted;
    }).catch(function () {
      cached = null;
      loadState = 'failed';
      return null;
    });
  }

  function forDeal(storeId, line, opts) {
    return matchDeal(cached, storeId, line, opts);
  }

  function mineOn() {
    var mine = root.KinDealsMine;
    if (!mine || typeof mine.isOn !== 'function') return false;
    try {
      return mine.isOn() === true;
    } catch (err) {
      return false;
    }
  }

  function removePanels(srcStoreId, srcLine) {
    var doc = docNode();
    var nodes, found, i, node;
    if (!doc || typeof doc.querySelectorAll !== 'function') return;
    nodes = doc.querySelectorAll('.cmp-box');
    found = [];
    for (i = 0; i < nodes.length; i++) found.push(nodes[i]);
    for (i = 0; i < found.length; i++) {
      node = found[i];
      if (!node.getAttribute) continue;
      if (node.getAttribute('data-src-store') !== srcStoreId) continue;
      if (node.getAttribute('data-src-line') !== srcLine) continue;
      var bubble = node.parentNode;
      var wrap = bubble && bubble.classList && bubble.classList.contains('cmp-bubble') ? bubble.parentNode : null;
      if (wrap) {
        if (bubble.parentNode && bubble.parentNode.removeChild) bubble.parentNode.removeChild(bubble);
        var trig = wrap.querySelector && wrap.querySelector('.cmp-trigger');
        if (trig && trig.parentNode && trig.parentNode.removeChild) trig.parentNode.removeChild(trig);
        var foot = wrap.querySelector && wrap.querySelector('.deal-foot');
        if (foot && !foot.querySelector('.photo-btn') && !foot.querySelector('.cmp-trigger') && foot.parentNode) {
          foot.parentNode.removeChild(foot);
        }
      } else if (node.parentNode && node.parentNode.removeChild) {
        node.parentNode.removeChild(node);
      }
    }
  }

  function swap(host, srcStoreId, srcLine, cand) {
    var book, srcUntil;
    if (!host || typeof host.tick !== 'function' || !cand) return;
    book = host.tick();
    if (!book || typeof book.has !== 'function' || typeof book.toggle !== 'function') return;
    if (!book.has(cand.store, cand.line)) {
      book.toggle(cand.store, cand.line, summableOf(cand), safeUntil(host, cand));
    }
    if (book.has(srcStoreId, srcLine)) {
      srcUntil = null;
      if (typeof host.untilOf === 'function') srcUntil = host.untilOf(srcStoreId);
      else if (typeof host.batch === 'function') srcUntil = host.batch();
      book.toggle(srcStoreId, srcLine, null, srcUntil);
    }
    if (mineOn()) {
      if (typeof root.KinDealsMine.repaint === 'function') root.KinDealsMine.repaint();
      return;
    }
    if (typeof host.markLine === 'function') host.markLine(srcLine, false);
    if (typeof host.paintSum === 'function') host.paintSum();
    removePanels(srcStoreId, srcLine);
  }

  function bookHas(host, storeId, line) {
    var book;
    if (!host || typeof host.tick !== 'function') return false;
    book = host.tick();
    if (!book || typeof book.has !== 'function') return false;
    return book.has(storeId, line) === true;
  }

  function exactSentence(c, entry, label) {
    var diff, body, unitDiff, unitLabel;
    body = euroCents(c.cents);
    if (typeof entry.price_cents === 'number') {
      diff = entry.price_cents - c.cents;
      if (diff > 0) body = body + ' (\u2212' + euroCents(diff) + ')';
      else if (!labelsClash(c, entry) && differentPack(c, entry) && c.unit_cents < entry.unit_cents) {
        unitDiff = entry.unit_cents - c.unit_cents;
        unitLabel = c.unit_label || entry.unit_label;
        body = body + ' (' + unitPriceText(c.unit_cents, c.unit_label) + ', \u2212' +
          unitPriceText(unitDiff, unitLabel) + ')';
      }
    }
    return 'Ceneje v ' + inStore(label) + ': ' + body;
  }

  function paintExact(doc, box, c, entry, host, storeId, line, storeById) {
    var p = el(doc, 'p', 'cmp-exact');
    var who = loyaltyText(c);
    var cond = condText(c);
    var btn = el(doc, 'button', 'cmp-swap', 'Zamenjaj');
    p.appendChild(textNode(doc, exactSentence(c, entry, storeLabel(c, storeById))));
    if (who) {
      p.appendChild(textNode(doc, ' '));
      p.appendChild(el(doc, 'span', 'who', who));
    }
    if (cond) {
      p.appendChild(textNode(doc, ' '));
      p.appendChild(el(doc, 'span', 'when', cond));
    }
    box.appendChild(p);
    btn.type = 'button';
    onClick(btn, function () {
      swap(host, storeId, line, c);
    });
    box.appendChild(btn);
  }

  function paintSimilarRow(doc, c, host, storeId, line, storeById) {
    var row = el(doc, 'div', 'cmp-row');
    var who = loyaltyText(c);
    var cond = condText(c);
    var add = el(doc, 'button', 'cmp-add');
    var btn = el(doc, 'button', 'cmp-swap', 'Zamenjaj');
    row.appendChild(el(doc, 'span', 'cmp-store', storeLabel(c, storeById)));
    row.appendChild(textNode(doc, ' '));
    row.appendChild(el(doc, 'span', 'cmp-what', shownProduct(c)));
    if (typeof c.cents === 'number') {
      row.appendChild(textNode(doc, ' '));
      row.appendChild(el(doc, 'span', 'cmp-cost', euroCents(c.cents)));
    }
    if (typeof c.unit_cents === 'number') {
      row.appendChild(textNode(doc, ' '));
      row.appendChild(el(doc, 'span', 'cmp-unit', unitPriceText(c.unit_cents, c.unit_label)));
    }
    if (who) {
      row.appendChild(textNode(doc, ' '));
      row.appendChild(el(doc, 'span', 'who', who));
    }
    if (cond) {
      row.appendChild(textNode(doc, ' '));
      row.appendChild(el(doc, 'span', 'when', cond));
    }
    add.type = 'button';
    add.textContent = bookHas(host, c.store, c.line) ? 'Dodano' : 'Dodaj';
    onClick(add, function () {
      var book;
      if (bookHas(host, c.store, c.line)) {
        add.textContent = 'Dodano';
        return;
      }
      if (!host || typeof host.tick !== 'function') return;
      book = host.tick();
      if (!book || typeof book.toggle !== 'function') return;
      book.toggle(c.store, c.line, summableOf(c), safeUntil(host, c));
      add.textContent = 'Dodano';
      if (mineOn()) {
        if (typeof root.KinDealsMine.repaint === 'function') root.KinDealsMine.repaint();
        return;
      }
      if (typeof host.paintSum === 'function') host.paintSum();
    });
    btn.type = 'button';
    onClick(btn, function () {
      swap(host, storeId, line, c);
    });
    row.appendChild(textNode(doc, ' '));
    row.appendChild(add);
    row.appendChild(textNode(doc, ' '));
    row.appendChild(btn);
    return row;
  }

  /* The rows are open from the start: the tap on the pill was the only one needed. */
  function paintSimilar(doc, box, list, host, storeId, line, storeById) {
    var wrap = el(doc, 'div', 'cmp-list');
    var i;
    box.appendChild(el(doc, 'p', 'cmp-also', 'Podobni izdelki'));
    for (i = 0; i < list.length; i++) {
      wrap.appendChild(paintSimilarRow(doc, list[i], host, storeId, line, storeById));
    }
    box.appendChild(wrap);
  }

  function ageDays(today, iso) {
    var a = parseIso(today);
    var b = parseIso(iso);
    if (!a || !b) return null;
    return Math.round((a.getTime() - b.getTime()) / 86400000);
  }

  function activeShelf(entry, storeId, today) {
    var shelf, age, rel;
    if (!entry) return null;
    shelf = entry.shelf;
    if (!shelf || typeof shelf !== 'object' || Array.isArray(shelf)) return null;
    if (typeof shelf.name !== 'string' || !shelf.name) return null;
    if (typeof shelf.store !== 'string' || !shelf.store || shelf.store === storeId) return null;
    age = ageDays(today, shelf.checked_at);
    if (age === null || age > 14) return null;
    rel = packRelation(shelf, entry);
    if (rel === 'unknown') return null;
    return {shelf: shelf, rel: rel};
  }

  function shelfLine(shelf, entry, rel) {
    var diff, price, text, note;
    note = '';
    if (rel === 'same') {
      diff = entry.price_cents - shelf.cents;
      price = euroCents(shelf.cents);
      if (diff > 0) note = '(\u2212' + euroCents(diff) + ')';
      else if (diff < 0) note = '(prihranek ' + euroCents(-diff) + ')';
    } else {
      diff = entry.unit_cents - shelf.unit_cents;
      price = unitPriceText(shelf.unit_cents, shelf.unit_label);
      if (diff > 0) note = '(ceneje na enoto)';
    }
    if (diff < 0) text = 'Dobra cena \u00b7 redno v ' + inStore(shelf.name) + ': ' + price;
    else text = 'Redna cena v ' + inStore(shelf.name) + ': ' + price;
    if (note) return text + ' ' + note;
    return text;
  }

  function historyLine(h) {
    var low, typical, body;
    if (!h || typeof h !== 'object' || Array.isArray(h)) return '';
    low = h.is_low === true;
    typical = typeof h.typical_cents === 'number' && h.typical_cents > 0;
    if (!low && !typical) return '';
    if (low) body = 'Najni\u017eja cena (zadnjih 60 dni)';
    else body = 'Obi\u010dajno ' + euroCents(h.typical_cents);
    if (low && typical) body = body + ' \u00b7 obi\u010dajno ' + euroCents(h.typical_cents);
    return body;
  }

  /* "2 \u20ac" and "0,50 \u20ac": short enough for the pill. */
  function shortEuro(cents) {
    return cents % 100 === 0 ? String(cents / 100) + '\u00a0\u20ac' : euroCents(cents);
  }

  function sign(n) {
    return n > 0 ? 1 : (n < 0 ? -1 : 0);
  }

  /* Another store's price against this deal. side: -1 cheaper there, 1 cheaper here, 0 tied,
     null when it cannot be said. diff: cents on the same pack, or 0. far: too dear to compare.
     Only the same product may be compared without a unit price. */
  function standing(c, entry, sameItem) {
    var rel = packRelation(c, entry);
    var byPack = c.cents - entry.price_cents;
    var byUnit = c.unit_cents - entry.unit_cents;
    if (rel === 'unknown') {
      if (!sameItem || labelsClash(c, entry) || !posNum(c.cents) || !posNum(entry.price_cents)) {
        return {side: null, diff: 0, far: false};
      }
      if (differentPack(c, entry)) return {side: sign(byUnit), diff: 0, far: false};
      return {side: sign(byPack), diff: Math.abs(byPack), far: false};
    }
    if (!sameItem && (c.unit_cents > entry.unit_cents * SIMILAR_MAX_RATIO ||
        entry.unit_cents > c.unit_cents * SIMILAR_MAX_RATIO)) {
      return {side: null, diff: 0, far: byUnit > 0};
    }
    if (rel === 'different') return {side: sign(byUnit), diff: 0, far: false};
    /* A few grams more or less can turn the two prices against each other. */
    if (byPack * byUnit < 0) return {side: 0, diff: 0, far: false};
    return {side: sign(byPack), diff: Math.abs(byPack), far: false};
  }

  function elsewhere(name, diff) {
    return {
      label: 'Ceneje v ' + inStore(name) + (diff > 0 ? ' (\u2212' + shortEuro(diff) + ')' : ''),
      cls: 'is-elsewhere'
    };
  }

  /* The pill. "Ceneje tukaj" needs one dearer store and not one price that is lower, tied or
     impossible to compare. same: the same product elsewhere, also when it is not in the panel. */
  function verdictOf(entry, found, same, shelf, hist, storeById) {
    var best = null;
    var nearest = null;
    var here = true;
    var amount = true;
    var names = [];
    var count = found.similar.length;
    var i, st;

    function name(c) {
      return storeLabel(c, storeById);
    }

    function weigh(c, known, shown) {
      if (known.side === null && known.far) return;
      if (known.side !== 1) {
        here = false;
        return;
      }
      if (!posNum(c.unit_cents)) amount = false;
      if (!nearest || c.unit_cents < nearest.unit) {
        nearest = {unit: c.unit_cents, diff: shown ? known.diff : 0};
      }
    }

    if (found.exact) {
      st = standing(found.exact, entry, true);
      return elsewhere(name(found.exact), st.side === -1 ? st.diff : 0);
    }
    if (shelf) {
      st = standing(shelf, entry, true);
      if (st.side === -1) return elsewhere(shelf.name, st.diff);
      weigh(shelf, st, true);
      names.push(shelf.name);
      count += 1;
    }
    for (i = 0; i < same.length; i++) weigh(same[i], standing(same[i], entry, true), false);
    for (i = 0; i < found.similar.length; i++) {
      st = standing(found.similar[i], entry, false);
      if (st.side === -1 && (!best || found.similar[i].unit_cents < best.c.unit_cents)) {
        best = {c: found.similar[i], diff: st.diff};
      }
      weigh(found.similar[i], st, true);
      if (names.indexOf(name(found.similar[i])) < 0) names.push(name(found.similar[i]));
    }
    if (best) {
      st = elsewhere(name(best.c), best.diff);
      st.row = best.c;
      return st;
    }
    if (here && nearest) {
      return {
        label: 'Ceneje tukaj' + (amount && nearest.diff > 0 ? ' (' + shortEuro(nearest.diff) + ')' : ''),
        cls: 'is-best'
      };
    }
    if (/^Najni\u017eja cena/.test(hist)) return {label: 'Najni\u017eja cena', cls: 'is-best'};
    if (names.length === 1) return {label: 'Tudi v ' + inStore(names[0]), cls: ''};
    if (names.length) return {label: 'Tudi drugje (' + count + ')', cls: ''};
    return {label: 'Primerjava cen', cls: ''};
  }

  /* The store the pill names comes first in the list. */
  function rowFirst(list, row) {
    var out = [row];
    var i;
    if (!row) return list;
    for (i = 0; i < list.length; i++) {
      if (list[i] !== row) out.push(list[i]);
    }
    return out;
  }

  function renderPanel(storeId, line, host, doc) {
    var used = doc || cached;
    var entry, found, box, node, ctx, shelf, hist, same, verdict;
    if (!used) return null;
    ctx = contextOf(host);
    entry = entryFor(used, storeId, line);
    found = matchDeal(used, storeId, line, ctx);
    shelf = null;
    hist = '';
    if (!found.exact) {
      shelf = activeShelf(entry, storeId, ctx.today);
      hist = entry ? historyLine(entry.history) : '';
    }
    if (!found.exact && !found.similar.length && !shelf && !hist) return null;
    node = docNode();
    if (!node) return null;
    box = el(node, 'div', 'cmp-box');
    box.setAttribute('data-src-store', storeId);
    box.setAttribute('data-src-line', line);
    same = validOnes(resolveList(entry.exact, used.pool), storeId, ctx);
    verdict = verdictOf(entry, found, same, shelf ? shelf.shelf : null, hist, ctx.storeById);
    box.setAttribute('data-verdict', verdict.label);
    box.setAttribute('data-verdict-cls', verdict.cls);
    if (found.exact) {
      paintExact(node, box, found.exact, entry, host, storeId, line, ctx.storeById);
    }
    if (shelf) box.appendChild(el(node, 'p', 'cmp-shelf', shelfLine(shelf.shelf, entry, shelf.rel)));
    if (hist) box.appendChild(el(node, 'p', 'cmp-hist', hist));
    if (found.similar.length) {
      paintSimilar(node, box, rowFirst(found.similar, verdict.row), host, storeId, line, ctx.storeById);
    }
    return box;
  }

  function reset() {
    cached = null;
    loadState = 'pending';
  }

  var api = {
    load: load,
    forDeal: forDeal,
    renderPanel: renderPanel,
    swap: swap,
    stockHideAfter: stockHideAfter,
    doc: function () { return cached; },
    state: function () { return loadState; },
    packRelation: packRelation,
    activeShelf: activeShelf,
    isValidCandidate: isValidCandidate,
    reset: reset
  };
  root.KinDealsCompare = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
