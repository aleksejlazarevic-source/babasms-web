/* Moj seznam. Loaded after the store tiles are drawn, so it does not share the
   stylesheet download. The stores screen has one button. Opening it shows the
   ticked lines. Sizes are guesses, 12 Nov 2026, until seen on a phone. */
(function (root) {
  'use strict';

  var host = null;
  var on = false;
  var tripLoadGen = 0;
  var tripTimer = 0;
  var tripCssState = 'idle';
  var tripCssEl = null;
  var tripCssAttempt = 0;
  var tripScriptLoading = false;
  var tripScriptEl = null;
  var tripJsAttempt = 0;
  var TRIP_TIMEOUT_MS = 8000; /* guess: stall guard for trip.js / trip.css */

  function clearTripTimer() {
    if (tripTimer) {
      clearTimeout(tripTimer);
      tripTimer = 0;
    }
  }

  function clearTripFallback() {
    var fb = host && host.$('trip-fallback');
    if (fb && fb.parentNode) fb.parentNode.removeChild(fb);
  }

  function showTripFallback() {
    var list, box, msg, btn;
    if (!on || !host) return;
    clearTripFallback();
    list = host.$('list');
    if (!list || !list.parentNode) return;
    box = host.el('div');
    box.id = 'trip-fallback';
    box.setAttribute('style', 'margin:12px 0;padding:12px 14px;border:1px solid #CBD5E1;border-radius:14px;background:#FFFFFF;font-size:17px;line-height:1.4;color:#465063;');
    msg = host.el('p', '', 'Podatkov o trgovinah trenutno ni mogoče naložiti.');
    msg.setAttribute('style', 'margin:0 0 10px;');
    btn = host.el('button', '', 'Poskusi znova');
    btn.type = 'button';
    btn.setAttribute('style', 'min-height:44px;padding:8px 16px;border:1.5px solid #18181B;border-radius:12px;background:#FFFFFF;color:#111827;font-weight:600;font-size:17px;');
    btn.addEventListener('click', loadTrip);
    box.appendChild(msg);
    box.appendChild(btn);
    list.parentNode.insertBefore(box, list);
  }

  function refreshTrip() {
    try {
      if (on && root.KinDealsTrip && typeof root.KinDealsTrip.refresh === 'function') {
        root.KinDealsTrip.refresh();
      }
    } catch (err) {}
  }

  function maybeMountTrip(gen) {
    if (!on || gen !== tripLoadGen) return;
    if (!(root.KinDealsTrip && typeof root.KinDealsTrip.mount === 'function')) return;
    if (tripCssState === 'loading') return;
    clearTripTimer();
    clearTripFallback();
    if (typeof root.KinDealsTrip.isMounted === 'function' && root.KinDealsTrip.isMounted()) return;
    try {
      root.KinDealsTrip.mount(host, {cssFailed: tripCssState === 'failed'});
    } catch (err) {
      showTripFallback();
    }
  }

  function loadTrip() {
    var gen, link, s, old;
    if (!on || !host || typeof document === 'undefined' || !document.head) return;
    tripLoadGen += 1;
    gen = tripLoadGen;
    clearTripTimer();
    clearTripFallback();
    if (tripCssState !== 'loaded' && tripCssState !== 'loading') {
      old = document.head.querySelector('link[data-trip-css]');
      if (old && old.parentNode) old.parentNode.removeChild(old);
      tripCssAttempt += 1;
      tripCssState = 'loading';
      link = document.createElement('link');
      link.rel = 'stylesheet';
      link.href = tripCssAttempt > 1 ? 'trip.css?r=' + tripCssAttempt : 'trip.css';
      link.setAttribute('data-trip-css', '1');
      tripCssEl = link;
      link.onload = function () {
        if (link !== tripCssEl) return;
        tripCssState = 'loaded';
        if (!on) return;
        if (root.KinDealsTrip && typeof root.KinDealsTrip.isMounted === 'function' && root.KinDealsTrip.isMounted()) {
          if (typeof root.KinDealsTrip.onCssLoaded === 'function') {
            try { root.KinDealsTrip.onCssLoaded(); } catch (err) {}
          }
          return;
        }
        maybeMountTrip(tripLoadGen);
      };
      link.onerror = function () {
        if (link !== tripCssEl) return;
        tripCssState = 'failed';
        if (on) maybeMountTrip(tripLoadGen);
      };
      document.head.appendChild(link);
    }
    if (root.KinDealsTrip && typeof root.KinDealsTrip.mount === 'function') {
      if (tripCssState !== 'loading') {
        maybeMountTrip(gen);
        return;
      }
    } else if (!tripScriptLoading) {
      old = document.head.querySelector('script[data-trip-js]');
      if (old && old.parentNode) old.parentNode.removeChild(old);
      tripJsAttempt += 1;
      tripScriptLoading = true;
      s = document.createElement('script');
      s.src = tripJsAttempt > 1 ? 'trip.js?r=' + tripJsAttempt : 'trip.js';
      s.setAttribute('data-trip-js', '1');
      tripScriptEl = s;
      s.onload = function () {
        var isCurrent = (s === tripScriptEl);
        var ready = !!(root.KinDealsTrip && typeof root.KinDealsTrip.mount === 'function');
        if (isCurrent || ready) tripScriptLoading = false;
        if (!on) return;
        if (ready) {
          maybeMountTrip(tripLoadGen);
        } else if (isCurrent) {
          clearTripTimer();
          showTripFallback();
        }
      };
      s.onerror = function () {
        if (s !== tripScriptEl) return;
        tripScriptLoading = false;
        tripScriptEl = null;
        if (s.parentNode) s.parentNode.removeChild(s);
        if (!on) return;
        clearTripTimer();
        showTripFallback();
      };
      document.head.appendChild(s);
    }
    tripTimer = setTimeout(function () {
      tripTimer = 0;
      if (!on || gen !== tripLoadGen) return;
      if (tripCssState === 'loading') tripCssState = 'failed';
      if (root.KinDealsTrip && typeof root.KinDealsTrip.mount === 'function') {
        maybeMountTrip(gen);
        return;
      }
      tripScriptLoading = false;
      tripScriptEl = null;
      showTripFallback();
    }, TRIP_TIMEOUT_MS);
  }

  function clearButton() {
    var btn = host.$('mine-open');
    if (btn && btn.parentNode) btn.parentNode.removeChild(btn);
  }

  function clearLines() {
    var mine = host.$('mine');
    if (mine && mine.parentNode) mine.parentNode.removeChild(mine);
  }

  /* The store object when its deals may show. Null when this morning's file hid it.
     A missing dealsOpen (an old host) keeps the row, as before. */
  function openStoreOf(group) {
    var store = host.byId(group.storeId);
    if (!store) store = {id: group.storeId, name: group.storeId};
    if (host.dealsOpen && !host.dealsOpen(store)) return null;
    return store;
  }

  /* The green list mark. Only the picture: the word is always beside it. */
  function listMark() {
    var mark = host.el('span', 'plate plate-list');
    mark.setAttribute('aria-hidden', 'true');
    return mark;
  }

  function fillSum(node, cents) {
    node.textContent = 'Skupaj ';
    node.appendChild(host.el('b', '', root.KinDealsPrice.euroCents(cents)));
    return node;
  }

  /* On the stores screen, one button. It opens every ticked line that is still on. */
  function paint() {
    var btn;
    var groups;
    var i;
    var tot;
    var count = 0;
    var cents = 0;
    var unsummed = 0;
    var brand;
    var words;
    if (!host) return;
    on = false;
    clearButton();
    if (!host.listOn || host.cur()) return;
    groups = host.tick().list();
    for (i = 0; i < groups.length; i++) {
      if (!openStoreOf(groups[i])) continue;
      tot = host.tick().total(groups[i].storeId);
      count += tot.count;
      cents += tot.cents;
      unsummed += tot.unsummed;
    }
    if (!count) return;
    btn = host.el('button', 'shop');
    btn.type = 'button';
    btn.id = 'mine-open';
    brand = host.el('span', 'shop-brand');
    brand.appendChild(listMark());
    words = host.el('span', 'mine-words');
    words.appendChild(host.el('span', '', 'Moj seznam'));
    /* The total only when every line is in it. Half a total would be a wrong one. */
    if (!unsummed) words.appendChild(host.el('span', 'mine-now', 'Skupaj ' + root.KinDealsPrice.euroCents(cents)));
    brand.appendChild(words);
    btn.appendChild(brand);
    btn.appendChild(host.el('span', 'count', String(count)));
    btn.addEventListener('click', openMine);
    host.$('list').parentNode.insertBefore(btn, host.$('list'));
  }

  function openMine() {
    if (host.leaveSearch) host.leaveSearch();
    on = true;
    host.setCur(null);
    clearButton();
    if (host.listOn) host.clearSum();
    host.$('list').hidden = true;
    host.$('text').hidden = true;
    host.$('text').textContent = '';
    host.$('back').hidden = false;
    host.$('store').textContent = '';
    host.$('store').appendChild(listMark());
    host.$('store').appendChild(host.el('span', '', 'Moj seznam'));
    host.$('store').hidden = false;
    paintLines();
    if (on) {
      window.scrollTo(0, 0);
      loadTrip();
    }
  }

  function isWrap(node) {
    var name = node && node.className ? String(node.className) : '';
    return (' ' + name + ' ').indexOf(' deal-wrap ') !== -1;
  }

  /* Untick takes the row off this screen now, and the total with it.
     A wrapped row leaves with its photo button and comparison, not as an orphan. */
  function drop(row, store) {
    var node = row;
    var block;
    var mine;
    var tot;
    var sum;
    var rest;
    if (row && isWrap(row.parentNode)) node = row.parentNode;
    else if (row && row.parentNode && isWrap(row.parentNode.parentNode)) node = row.parentNode.parentNode;
    block = node ? node.parentNode : null;
    if (block) block.removeChild(node);
    if (block && !block.querySelector('.pick')) {
      if (block.parentNode) block.parentNode.removeChild(block);
    } else if (block && store) {
      tot = host.tick().total(store.id);
      sum = block.querySelector('.mine-sum');
      if (sum && tot.unsummed < tot.count) fillSum(sum, tot.cents);
      else if (sum) block.removeChild(sum);
      rest = block.querySelector('.mine-rest');
      if (tot.unsummed > 0) {
        if (rest) rest.textContent = tot.unsummed + ' brez seštevka';
        else block.appendChild(host.el('p', 'mine-rest', tot.unsummed + ' brez seštevka'));
      } else if (rest && rest.parentNode) rest.parentNode.removeChild(rest);
    }
    mine = host.$('mine');
    if (!mine || !mine.querySelector('.pick')) host.showList();
    else refreshTrip();
  }

  function paintLines() {
    var groups;
    var mine;
    var i;
    var j;
    var group;
    var store;
    var block;
    var name;
    var logo;
    var tot;
    var kept;
    clearLines();
    if (!host.listOn || host.cur()) return;
    groups = host.tick().list();
    if (!groups.length) return;
    mine = host.el('div');
    mine.id = 'mine';
    kept = 0;
    for (i = 0; i < groups.length; i++) {
      group = groups[i];
      store = openStoreOf(group);
      /* A revoked store is not drawn, and its price is not in the sum. */
      if (!store) continue;
      block = host.el('section', 'mine-store');
      block.setAttribute('data-store-id', store.id);
      name = host.el('h2', 'mine-name');
      logo = host.logo ? host.logo(store.id) : null;
      if (logo) name.appendChild(logo);
      name.appendChild(host.el('span', '', store.name));
      block.appendChild(name);
      for (j = 0; j < group.lines.length; j++) {
        block.appendChild(pickRow(group.lines[j].line, store, true));
      }
      tot = host.tick().total(group.storeId);
      if (tot.unsummed < tot.count) block.appendChild(fillSum(host.el('p', 'mine-sum'), tot.cents));
      if (tot.unsummed > 0) {
        block.appendChild(host.el('p', 'mine-rest', tot.unsummed + ' brez seštevka'));
      }
      mine.appendChild(block);
      kept = kept + 1;
    }
    /* Nothing left on the list: back to the stores. No empty sum, no empty rows. */
    if (!kept) {
      if (on && host.showList) host.showList();
      return;
    }
    host.$('list').parentNode.insertBefore(mine, host.$('trip-fallback') || host.$('list'));
    if (host.afterMine) host.afterMine();
    refreshTrip();
  }

  function glueMeasure(text) {
    if (typeof text !== 'string') return text;
    return text.replace(/(\d)\s+(kg|g|ml|dl|cl|l|kos|kom)\b/gi, '$1\u00a0$2').replace(/(\d) %/g, '$1\u00a0%');
  }

  function shownName(text) {
    var name = text;
    if (root.KinDealsPrice && root.KinDealsPrice.formatName) name = root.KinDealsPrice.formatName(text);
    return glueMeasure(name);
  }

  /* found: a row in the search. It names its own last day and shop, and it stays when it is unticked.
     One that starts later has no +, as on the shop's own page. */
  function pickRow(line, store, keep, hideWhen, found) {
    var parsed = root.KinDealsPrice.parse(line);
    var cents = parsed ? root.KinDealsPrice.summable(parsed) : null;
    var later = !!(found && found.later);
    var row = document.createElement(later ? 'p' : 'button');
    var cost;
    var meta;
    var was;
    var whenText;
    var nowNum;
    var nowUnit;
    if (!store) store = host.cur();
    if (!later) row.type = 'button';
    row.className = later ? 'deal later-deal' : 'deal pick';
    row.setAttribute('data-line', line);
    if (!later) {
      row.setAttribute('aria-pressed', host.tick().has(store.id, line) ? 'true' : 'false');
      row.appendChild(host.el('span', 'tick'));
    }
    if (!parsed) {
      row.appendChild(host.el('span', 'what', shownName(line)));
      if (found && found.when) row.appendChild(host.el('span', 'when', found.when));
      if (store && store.card === true) row.appendChild(host.el('span', 'who', 's kartico'));
    } else {
      row.appendChild(host.el('span', 'what', shownName(parsed.name)));
      meta = host.el('span', 'meta');
      cost = host.el('span', 'cost');
      nowNum = parsed.who === 'voucher' ? parsed.till : parsed.now;
      nowUnit = parsed.who === 'voucher' ? '' : parsed.nowUnit;
      cost.appendChild(host.el('span', 'now', host.euroUnit(nowNum, nowUnit)));
      if (parsed.was && parsed.who !== 'voucher') {
        was = host.el('s', 'was');
        was.appendChild(host.el('span', null, 'prej '));
        was.appendChild(document.createTextNode(host.euroUnit(parsed.was, parsed.wasUnit)));
        cost.appendChild(was);
      }
      if (parsed.only) meta.appendChild(host.el('span', 'who only', parsed.only));
      if (parsed.who === 'plus') meta.appendChild(host.el('span', 'who', 'z Lidl Plus'));
      if (parsed.who === 'voucher') {
        meta.appendChild(host.el('span', 'who', 'z bonom ' + root.KinDealsPrice.euro(parsed.now)));
      }
      if (store && store.card === true) meta.appendChild(host.el('span', 'who', 's kartico'));
      whenText = found ? found.when : (hideWhen ? '' : (parsed.when || ''));
      if (parsed.cond) whenText = whenText ? whenText + ', ' + parsed.cond : parsed.cond;
      if (whenText) meta.appendChild(host.el('span', 'when', whenText));
      if (parsed.only || parsed.who || whenText || (store && store.card === true)) row.appendChild(meta);
      row.appendChild(cost);
    }
    /* The leaflet end, read while the store still has it. A retick after the
       last line was removed must not store until null. */
    var keptUntil = keep ? host.untilOf(store.id) : null;
    var wrap = host.el('div', 'deal-wrap');
    wrap.setAttribute('data-line', line);
    if (store && store.id) wrap.setAttribute('data-store', store.id);
    var head = host.el('div', 'deal-head');
    head.appendChild(row);
    wrap.appendChild(head);
    if (later) return wrap;
    row.addEventListener('click', function () {
      var until = keep ? keptUntil : (found ? found.until : host.batch());
      var pressed = host.tick().toggle(store.id, line, cents, until);
      if (found) {
        row.setAttribute('aria-pressed', pressed ? 'true' : 'false');
        if (found.done) found.done(line, pressed);
        return;
      }
      if (keep) {
        if (!pressed) drop(row, store);
        else if (host.syncCompare) host.syncCompare(wrap, store, line);
        return;
      }
      host.markLine(line, pressed);
      host.paintSum();
      if (host.syncCompare) host.syncCompare(wrap, store, line);
    });
    try {
      if (!found && host.syncCompare && host.tick().has(store.id, line)) host.syncCompare(wrap, store, line);
    } catch (err) {}
    return wrap;
  }

  var api = {
    ready: false,
    use: function (h) { host = h; api.ready = true; },
    paint: paint,
    leave: function () {
      on = false;
      tripLoadGen += 1;
      clearTripTimer();
      clearTripFallback();
      if (host) clearButton();
      try {
        if (root.KinDealsTrip && typeof root.KinDealsTrip.unmount === 'function') {
          root.KinDealsTrip.unmount();
        }
      } catch (err) {}
    },
    drop: drop,
    row: pickRow,
    repaint: paintLines,
    isOn: function () { return on; }
  };
  root.KinDealsMine = api;
})(typeof window !== 'undefined' ? window : globalThis);
