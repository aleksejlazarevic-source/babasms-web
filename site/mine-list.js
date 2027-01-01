/* Moj seznam. Loaded after the store tiles are drawn, so it does not share the
   stylesheet download. The bar at the bottom of every screen is drawn here
   (Trgovine, Kuhinja, Moj seznam). Opening the list shows the ticked lines. Sizes are guesses, 12 Nov 2026, until seen on a phone. */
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
      root.KinDealsTrip.mount(tripHost(), {cssFailed: tripCssState === 'failed'});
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

  /* The shopping of a planned week (week-list.js), on the page only when there is one. */
  function weekList() { return host && host.today ? root.KinDealsWeekList || null : null; }

  function hasLines() {
    var mine = host.$('mine');
    return !!mine && !!mine.querySelector('.pick, .wl-it');
  }

  /* Navigacija goes to the shops of the whole list: her single deals and the week. */
  function tripHost() {
    var out = {};
    Object.keys(host).forEach(function (k) { out[k] = host[k]; });
    out.tick = function () {
      var book = host.tick();
      var all = {};
      Object.keys(book).forEach(function (k) { all[k] = book[k]; });
      all.list = function () {
        var list = book.list();
        (weekList() ? weekList().shops(host) : []).forEach(function (group) {
          var same = list.filter(function (g) { return g.storeId === group.storeId; })[0];
          if (!same) return list.push(group);
          group.lines.forEach(function (row) {
            if (!same.lines.some(function (r) { return r.line === row.line; })) same.lines.push(row);
          });
        });
        return list;
      };
      return all;
    };
    return out;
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

  var GO = {
    shops: ['Trgovine', 'M3 9l1.500-5h15L21 9M4 9v10a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1V9M9 20v-6h6v6'],
    cook: ['Kuhinja', 'M4 11h16M6 11v6a4 4 0 0 0 4 4h4a4 4 0 0 0 4-4v-6M9 7V5M15 7V5'],
    mine: ['Moj seznam', 'M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01']
  };

  function sign(d) {
    var ns = 'http://www.w3.org/2000/svg';
    var svg = document.createElementNS(ns, 'svg');
    var path = document.createElementNS(ns, 'path');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('aria-hidden', 'true');
    path.setAttribute('d', d);
    svg.appendChild(path);
    return svg;
  }

  function makePlaces() {
    var bar = host.el('nav');
    bar.id = 'places';
    bar.setAttribute('aria-label', 'Kam greš');
    Object.keys(GO).forEach(function (id) {
      var b = host.el('button');
      var top = host.el('span', 'place-top');
      b.type = 'button';
      b.id = id + '-open';
      top.appendChild(sign(GO[id][1]));
      b.appendChild(top);
      b.appendChild(host.el('span', '', GO[id][0]));
      bar.appendChild(b);
    });
    document.body.appendChild(bar);
    host.$('shops-open').addEventListener('click', function () { host.goShops(); });
    host.$('cook-open').addEventListener('click', function () {
      host.goShops();
      if (host.openKitchen) host.openKitchen();
      else root.KinDealsCook.open();
    });
    host.$('mine-open').addEventListener('click', function () {
      if (on) return window.scrollTo(0, 0);
      host.goShops();
      openMine();
    });
    return bar;
  }

  /* The bar at the bottom: where she is, and one press to the other places. Always there, so nothing moves when she
     puts the first deal on her list. Kuhinja stands in it only while today's dishes are good (deals.js).
     The count and the sum are the whole list. A deal with no sum of its own (a price for a kilo) makes it "nad". */
  function drawPlaces() {
    var bar = host.$('places');
    var cook = host.kitchenScreen ? host.kitchenScreen() : (root.KinDealsCook ? root.KinDealsCook.screen() : '');
    var week = weekList();
    var here = on ? 'mine' : (cook ? 'cook' : 'shops');
    var count = 0;
    var cents = 0;
    var unsummed = 0;
    var mine, top, text;
    if (!host.listOn) return;
    if (!bar) {
      bar = makePlaces();
      /* The room for the sum is measured in the bar's own letters: once more when they are here. */
      if (document.fonts && document.fonts.load) document.fonts.load('600 18px "Inter UI"').then(places, function () {});
    }
    host.tick().list().forEach(function (group) {
      var tot;
      if (!openStoreOf(group) && !(host.cur() && host.cur().id === group.storeId)) return;
      tot = host.tick().total(group.storeId);
      count += tot.count;
      cents += tot.cents;
      unsummed += tot.unsummed;
    });
    if (week) {
      week = week.sum(host);
      count += week.count;
      cents += week.cents;
      unsummed += week.unsummed;
    }
    Object.keys(GO).forEach(function (id) {
      if (id === here) host.$(id + '-open').setAttribute('aria-current', 'page');
      else host.$(id + '-open').removeAttribute('aria-current');
    });
    host.$('cook-open').hidden = !host.kitchen();
    mine = host.$('mine-open');
    top = mine.firstChild;
    top.textContent = '';
    if (!count) {
      top.appendChild(sign(GO.mine[1]));
      mine.removeAttribute('aria-label');
    } else {
      text = unsummed < count ? (unsummed ? 'nad ' : '') + root.KinDealsPrice.euroCents(cents) : '';
      top.appendChild(host.el('span', 'count', String(count)));
      if (text) top.appendChild(host.el('span', 'place-sum', text));
      mine.setAttribute('aria-label', 'Moj seznam: ' + count + (text ? ' · Skupaj ' + text : '') + (unsummed ? ' · ' + unsummed + ' brez seštevka' : ''));
    }
    bar.hidden = cook === 'people'; /* one question, one answer: that screen has Nazaj */
    document.body.classList.toggle('has-places', !bar.hidden);
    /* Three places and a long sum do not fit on the smallest phones: the count stays, the sum stands on the list. */
    if (!bar.hidden && text && mine.getBoundingClientRect().right - host.$('shops-open').getBoundingClientRect().left > bar.clientWidth - 4) top.removeChild(top.lastChild);
  }

  /* Whatever goes wrong in the bar, the deals above it stay. */
  function places() {
    try { drawPlaces(); } catch (err) {}
  }

  /* The stores screen, or a store: the list is put away. */
  function paint() {
    if (!host) return;
    on = false;
    places();
  }

  function openMine() {
    if (host.leaveSearch) host.leaveSearch();
    on = true;
    host.setCur(null);
    host.$('list').hidden = true;
    host.$('text').hidden = true;
    host.$('text').textContent = '';
    host.$('back').hidden = false;
    host.$('store').textContent = '';
    host.$('store').appendChild(listMark());
    host.$('store').appendChild(host.el('span', '', 'Moj seznam'));
    host.$('store').hidden = false;
    paintLines(true);
    places();
    window.scrollTo(0, 0);
    if (hasLines()) loadTrip();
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
    if (mine && !mine.querySelector('.pick') && mine.querySelector('.mine-more')) mine.removeChild(mine.querySelector('.mine-more'));
    if (!hasLines()) host.showList();
    else {
      places();
      refreshTrip();
    }
  }

  /* opening: she has just pressed Moj seznam. An empty list says so. */
  function paintLines(opening) {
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
    var week;
    var empty = opening === true || !!(host.$('mine') && host.$('mine').querySelector('.mine-empty'));
    clearLines();
    if (!host.listOn || host.cur()) return;
    groups = host.tick().list();
    mine = host.el('div');
    mine.id = 'mine';
    kept = 0;
    week = weekList() ? weekList().draw(host, function () { places(); refreshTrip(); }) : null;
    if (week) {
      mine.appendChild(week);
      kept = 1;
      if (groups.some(openStoreOf)) mine.appendChild(host.el('h2', 'mine-more', 'Izbrani popusti'));
    }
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
    if (!kept && !empty) {
      if (on && host.showList) host.showList();
      return;
    }
    if (!kept) mine.appendChild(host.el('p', 'mine-empty', 'Seznam je prazen. Izdelek dodaš s plusom.'));
    host.$('list').parentNode.insertBefore(mine, host.$('trip-fallback') || host.$('list'));
    if (kept && host.afterMine) host.afterMine();
    refreshTrip();
    if (on) places();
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
        places();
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
    places: places,
    leave: function () {
      on = false;
      if (weekList()) weekList().forget();
      tripLoadGen += 1;
      clearTripTimer();
      clearTripFallback();
      try {
        if (root.KinDealsTrip && typeof root.KinDealsTrip.unmount === 'function') {
          root.KinDealsTrip.unmount();
        }
      } catch (err) {}
    },
    drop: drop,
    row: pickRow,
    repaint: paintLines,
    week: function () {
      if (on) {
        paintLines(true);
        if (hasLines()) loadTrip();
      }
      places();
    },
    isOn: function () { return on; }
  };
  root.KinDealsMine = api;
})(typeof window !== 'undefined' ? window : globalThis);
