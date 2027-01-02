/* KinDeals: the search screen. One field above the shops. A tap puts the shops away and shows what is found.
   The same field stands on a shop's own page (host.one): there it looks in that shop only, and the shop's deals
   stay on the screen until she has typed something (Aleksej, 30 Dec 2026: "There's no search in each store.").
   Loaded after the shops are drawn, so nobody waits for it, and a failure leaves the shops as they were.
   What she types is never sent and never saved. Sizes are guesses, 29 Dec 2026, until seen on a phone. */
(function (root) {
  'use strict';

  var WAIT_MS = 2500; /* (guess) a shop slower than this is named, and the others are searched meanwhile */
  var JUMP = 8; /* (guess) from this many answers on, a button per shop takes her down to that shop */
  var FRESH_MS = 60000; /* like STALE_MS in deals.js: older deals are asked again when she opens the search */
  var BOOKS = ['search-words.js', 'search.js'];
  var KINDS = ['Meso', 'Ribe', 'Sir', 'Jajca', 'Kruh', 'Zelenjava', 'Sadje', 'Sladko', 'Pijače']; /* (guess) */
  var STYLE = '.find{position:relative;margin:0 0 20px}' +
    '.find input{-webkit-appearance:none;appearance:none;display:block;width:100%;height:64px;margin:0;padding:0 76px 0 56px;' +
      'border:1px solid rgba(15,18,24,.13);border-radius:18px;background:#fff;color:#111317;font:400 22px/1.2 "Inter UI",Lexend,system-ui,sans-serif;letter-spacing:-.01em}' +
    '.find input::placeholder{color:#4B5563;opacity:1;font-weight:400}' +
    '.find input::-webkit-search-cancel-button{display:none}' +
    '.find input:focus{outline:3px solid #1A4B9C;outline-offset:1px}' +
    '.find>svg{position:absolute;left:20px;top:20px;width:24px;height:24px;fill:none;stroke:#4B5563;stroke-width:2;stroke-linecap:round;pointer-events:none}' +
    '.find-clear{position:absolute;right:6px;top:4px;width:56px;height:56px;border:0;background:transparent;color:var(--ink);font-size:18px;font-weight:600}' +
    '.finding #list,.finding-one #text{display:none!important}' +
    '.find-one{margin:16px 0}.find-all{display:block;width:100%;min-height:64px;margin-top:20px;border:2px solid #18181B;border-radius:var(--r-card);background:var(--paper);color:var(--ink);font-size:21px;font-weight:600}' +
    '.finding .find{position:sticky;top:var(--bar-h);z-index:3;margin:0 calc(-1*var(--side));padding:12px var(--side);background:var(--paper)}' +
    '.finding .find>svg{left:calc(var(--side) + 20px);top:32px}.finding .find-clear{right:calc(var(--side) + 6px);top:16px}' +
    '.find-say{margin:12px 0 0;font-size:22px;line-height:1.35}.find-say b{font-weight:700}' +
    '.find-head{margin:28px 0 0;font-size:23px;line-height:1.25;font-weight:700}' +
    '.find-head:first-child{margin-top:12px}.find-kinds+.find-row{margin-top:14px}' +
    '.find-row{padding-top:14px;border-top:1px solid var(--hair)}.find-head+.find-row{border-top:0}' +
    '.find-row .deal-wrap{border-bottom:0}.find-row .pick,.find-row .later-deal{padding-top:8px}' +
    '.find-shop{display:flex;align-items:center;gap:10px;font-size:19px;font-weight:600}' +
    '.find-shop .store-logo{width:36px;height:36px;padding:0;border:0;border-radius:9px}' +
    '.find-kinds{display:flex;flex-wrap:wrap;gap:10px;margin:16px 0 0}' +
    '.find-kinds button{min-height:56px;padding:0 16px;border:1.5px solid #18181B;border-radius:16px;background:var(--paper);color:var(--ink);font-size:20px;font-weight:600}' +
    '.find-note{margin:28px 0 0;color:var(--quiet);font-size:19px;line-height:1.4}';

  var host = null;
  var box = null;
  var input = null;
  var out = null;
  var on = false;
  var books = 0;      /* 0 not asked, 1 on the way, 2 here, -1 failed */
  var index = null;
  var quiet = {soon: [], none: [], failed: [], wait: []}; /* shops with nothing to search, and why */
  var lines = '';
  var askedAt = 0;
  var turn = 0;
  var timer = 0;
  var next = '';      /* asked for in one shop, now wanted in all of them */

  function el(tag, cls, text) { return host.el(tag, cls, text); }

  function say(text, cls) {
    var p = el('p', cls || 'find-say', text);
    out.appendChild(p);
    return p;
  }

  /* The word book first, then the finder. Both stay in memory for the next search. */
  function loadBooks(done) {
    var at = 0;
    if (books === 2) return done();
    loadBooks.wait = (loadBooks.wait || []).concat(done);
    if (books === 1) return;
    books = 1;
    function end(state) {
      var wait = loadBooks.wait || [];
      books = state;
      loadBooks.wait = null;
      wait.forEach(function (f) { f(); });
    }
    function next() {
      var s;
      if (at === BOOKS.length) return end(root.KinDealsSearch && root.KinDealsSearchWords ? 2 : -1);
      s = document.createElement('script');
      s.src = BOOKS[at] + (loadBooks.tries ? '?r=' + loadBooks.tries : '');
      at += 1;
      s.onload = next;
      s.onerror = function () {
        loadBooks.tries = (loadBooks.tries || 0) + 1;
        end(-1);
      };
      document.head.appendChild(s);
    }
    next();
  }

  /* Every deal a shop's own page shows today, the ones that start later too. Nothing that has ended. */
  function readDeals() {
    var mine = ++turn;
    var here = [];
    var left = 0;
    var slow = 0;
    var timing = 0;
    askedAt = Date.now();
    function take() {
      var all = [];
      var why = {soon: [], none: [], failed: [], wait: []};
      var now;
      if (mine !== turn) return;
      host.stores().forEach(function (store, i) {
        var shop = here[i];
        if (!shop) {
          why.wait.push(store.name);
          return;
        }
        if (shop.why) {
          why[shop.why].push(shop.store.name);
          return;
        }
        shop.rows.forEach(function (row) {
          var parsed = root.KinDealsPrice.parse(row.line);
          all.push({store: shop.store.id, shop: shop.store, line: row.line, section: row.section, start: row.start || '',
            end: row.end, until: shop.until, name: parsed && parsed.name ? parsed.name : row.line});
        });
      });
      now = JSON.stringify([why, all.map(function (d) { return [d.store, d.start, d.end, d.line]; })]);
      if (index && now === lines) return;
      quiet = why;
      lines = now;
      index = root.KinDealsSearch.makeIndex(all, root.KinDealsSearchWords);
      paint();
    }
    host.deals().forEach(function (job, i) {
      left += 1;
      job.then(function (shop) {
        here[i] = shop;
        left -= 1;
        if (left && !slow) return;
        if (!left) clearTimeout(timing);
        take();
      });
    });
    timing = setTimeout(function () {
      slow = 1;
      take();
    }, WAIT_MS);
  }

  function days(deal) {
    var parsed = root.KinDealsPrice.parse(deal.line);
    var from = deal.start ? 'od ' + host.day(deal.start) + ' ' : '';
    if (parsed && /do razprodaje zalog/i.test(parsed.when || '')) return from + 'do razprodaje zalog';
    return from + (deal.end ? 'do ' + host.day(deal.end) : '');
  }

  function drawDeal(deal) {
    var row = el('div', 'find-row');
    var shop = el('p', 'find-shop');
    var logo = host.logo(deal.store);
    if (logo) shop.appendChild(logo);
    shop.appendChild(el('span', '', deal.shop.name));
    if (!host.one) row.appendChild(shop);
    row.setAttribute('data-store', deal.store);
    row.appendChild(root.KinDealsMine.row(deal.line, deal.shop, false, false,
      {until: deal.until, when: days(deal), later: !!deal.start, done: host.done}));
    return row;
  }

  /* All of them, always: a deal behind a button is a deal she did not find. */
  function drawDeals(list) {
    var part = document.createDocumentFragment();
    var firsts = [];
    var row = null;
    var last = '';
    var long = list.length >= JUMP;
    /* A long answer goes shop by shop, in the order of the shops. The best fit stays first inside each. */
    if (long) {
      list = list.map(function (deal, i) { return [host.order(deal.store), i, deal]; })
        .sort(function (a, b) { return a[0] - b[0] || a[1] - b[1]; }).map(function (x) { return x[2]; });
    }
    list.forEach(function (deal) {
      row = drawDeal(deal);
      if (deal.store !== last) firsts.push({shop: deal.shop, row: row, count: 0});
      firsts[firsts.length - 1].count += 1;
      last = deal.store;
      part.appendChild(row);
    });
    if (long && firsts.length > 1) out.appendChild(shopButtons(firsts));
    out.appendChild(part);
  }

  function shopButtons(firsts) {
    var row = el('div', 'find-kinds');
    firsts.forEach(function (f) {
      var b = el('button', '', f.shop.name + ' ' + f.count);
      b.type = 'button';
      b.setAttribute('aria-label', f.shop.name + ', število akcij: ' + f.count);
      b.addEventListener('click', function () {
        input.blur();
        window.scrollTo(0, window.pageYOffset + f.row.getBoundingClientRect().top - box.getBoundingClientRect().bottom);
      });
      row.appendChild(b);
    });
    return row;
  }

  function kindButtons() {
    var row = el('div', 'find-kinds');
    KINDS.forEach(function (word) {
      var b = el('button', '', word);
      b.type = 'button';
      b.addEventListener('click', function () {
        input.value = word;
        input.blur();
        paint();
      });
      row.appendChild(b);
    });
    out.appendChild(row);
  }

  function quoted(text) { return '»' + text + '«'; }

  function paint() {
    var typed = input.value.trim();
    if (host.one) return paintOne(typed);
    if (!on) return;
    out.textContent = '';
    box.querySelector('.find-clear').hidden = !typed;
    if (books === -1) {
      say('Iskanje zdaj ne deluje. Popuste najdeš v posamezni trgovini.');
      return;
    }
    if (typed.length < 2) {
      say('Napiši, kaj iščeš, ali tapni:');
      kindButtons();
      return;
    }
    if (!index) {
      say('Trenutek …');
      return;
    }
    answer(typed);
  }

  function answer(typed) {
    var found, name;
    /* A shop that did not load may have it. She must know before she reads that there is none. */
    if (quiet.wait.length) say('Še nalagam: ' + quiet.wait.join(', ') + ' …');
    if (quiet.failed.length) say('Zdaj se ne naloži: ' + quiet.failed.join(', ') + '. Poskusi malo kasneje.');
    found = root.KinDealsSearch.search(typed, index);
    if (typed.length < 3 && !found.items.length) { /* half a word is not a no */
      say('Napiši še kakšno črko.');
      return;
    }
    name = found.fixed || typed;
    if (found.fixed && found.items.length) say('Iščem: ' + quoted(found.fixed));
    if (found.unsaid) say('Besede ' + quoted(typed) + (host.one ? ' v ' + host.where + ' ni' : ' ni') + ' v nobeni akciji. Kažemo: ' + found.name + '.');
    if (found.items.length) {
      out.appendChild(el('h2', 'find-head', found.items.length === 1 ? 'Našli smo 1 akcijo' : 'Najdene akcije: ' + found.items.length));
      drawDeals(found.items);
    } else {
      name = quoted(name) + (host.one ? ' v ' + host.where : '');
      say(found.name && !quiet.failed.length && !quiet.wait.length ? 'Za ' + name + ' zdaj ni akcij.' : 'Ni zadetkov za ' + name + '.');
    }
    if (found.also.length) {
      out.appendChild(el('h2', 'find-head', 'Podobno'));
      drawDeals(found.also);
    }
    if (!found.items.length && !found.also.length && found.near.length) {
      out.appendChild(el('h2', 'find-head', 'Najbližje: ' + found.nearName));
      drawDeals(found.near);
    }
    if (host.one) {
      if (!found.items.length) allShops(typed);
      return;
    }
    if (!found.items.length && !found.also.length && !found.near.length) {
      say('Poskusi z drugo besedo ali tapni:');
      kindButtons();
    }
    if (quiet.none.length) say('Zdaj brez akcij: ' + quiet.none.join(', ') + '.', 'find-note');
    if (quiet.soon.length) say('V iskanju še ni: ' + quiet.soon.join(', ') + '.', 'find-note');
  }

  /* In one shop her deals stay until she types, and come back when the field is empty. */
  function paintOne(typed) {
    var was = on;
    on = typed.length > 0;
    box.querySelector('.find-clear').hidden = !typed;
    document.body.classList.toggle('finding-one', on);
    document.body.classList.toggle('finding', on);
    out.hidden = !on;
    out.textContent = '';
    if (was !== on) window.scrollTo(0, 0);
    if (!on) return;
    if (books === -1) say('Iskanje zdaj ne deluje. Vsi popusti so v seznamu trgovine.');
    else if (typed.length < 2) say('Napiši še kakšno črko.');
    else if (!index) say('Trenutek …');
    else answer(typed);
  }

  function allShops(typed) {
    var b = el('button', 'find-all', 'Poišči v vseh trgovinah');
    b.type = 'button';
    b.addEventListener('click', function () {
      next = typed;
      host.showList();
    });
    out.appendChild(b);
  }

  function open() {
    if (host.one) return ready();
    if (on) return;
    on = true;
    document.body.classList.add('finding');
    host.head('Iskanje');
    out.hidden = false;
    paint();
    window.scrollTo(0, 0);
    ready();
  }

  function ready() {
    var mine = box;
    loadBooks(function () {
      function rows() {
        if (mine === box && (on || host.one) && (!index || Date.now() - askedAt > FRESH_MS)) readDeals();
      }
      if (books !== 2) return paint();
      rows.failed = function () {
        books = -1;
        paint();
      };
      host.ready(rows);
    });
  }

  /* She came back to the open page: a new day, a corrected deal or a closed shop is read again. */
  function refresh() {
    if (on && index) readDeals();
  }

  function glass() {
    var ns = 'http://www.w3.org/2000/svg';
    var svg = document.createElementNS(ns, 'svg');
    var p = document.createElementNS(ns, 'path');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('aria-hidden', 'true');
    p.setAttribute('d', 'M10.5 4a6.500 6.500 0 1 0 0 13a6.500 6.500 0 1 0 0-13M15.500 15.500L21 21');
    svg.appendChild(p);
    return svg;
  }

  function attach(h) {
    var clear, style;
    host = h;
    if (!document.getElementById('find-style')) {
      style = document.createElement('style');
      style.id = 'find-style';
      style.textContent = STYLE;
      document.head.appendChild(style);
    }
    if (box && box.parentNode) return;
    box = el('div', h.one ? 'find find-one' : 'find');
    box.id = 'find';
    input = document.createElement('input');
    input.type = 'search';
    input.placeholder = h.one ? 'Poišči v ' + h.where : 'Poišči živilo';
    input.setAttribute('aria-label', input.placeholder);
    ['autocomplete', 'autocorrect', 'autocapitalize'].forEach(function (a) { input.setAttribute(a, 'off'); });
    input.setAttribute('spellcheck', 'false');
    input.setAttribute('enterkeyhint', 'search');
    clear = el('button', 'find-clear', 'Briši');
    clear.type = 'button';
    clear.hidden = true;
    clear.style.width = '64px';
    clear.addEventListener('click', function () {
      input.value = '';
      paint();
      input.focus();
    });
    input.addEventListener('focus', open);
    input.addEventListener('input', function () {
      open();
      clearTimeout(timer);
      timer = setTimeout(function () { /* 120 ms (guess): not on every letter of a fast typist */
        paint();
        if (window.pageYOffset > 0) window.scrollTo(0, 0);
      }, 120);
    });
    input.addEventListener('keydown', function (e) { if (e.key === 'Enter') input.blur(); });
    out = el('div');
    out.id = 'found';
    out.hidden = true;
    box.appendChild(glass());
    box.appendChild(input);
    box.appendChild(clear);
    host.place(box, out);
    if (!h.one && next) {
      input.value = next;
      next = '';
      open();
    }
  }

  /* Nazaj, or a shop: the field goes empty and the shops are back as they were. */
  function leave() {
    clearTimeout(timer);
    if (on) document.body.classList.remove('finding', 'finding-one');
    on = false;
    turn += 1;
    index = null;
    if (box && box.parentNode) box.parentNode.removeChild(box);
    if (out && out.parentNode) out.parentNode.removeChild(out);
    box = null;
  }

  root.KinDealsSearchView = {attach: attach, leave: leave, refresh: refresh, isOn: function () { return on; }};
})(window);
