/* KinDeals, Kuhinja: what she could cook today from the deals. The second place of the bar at the bottom.
   Which deal is which food is decided on the PC and comes in cook.json (tools/cook_build.mjs). Here only the shops are
   chosen, and a line is used only when the shop's own page shows it today. deals.js decides whether the place is there.
   The look and the words: the trial Aleksej tried on 31 Dec 2026. */
(function (root) {
  'use strict';

  var MORE_SHOP = 250;   /* cents (guess): one more shop has to be worth this much */
  var THIRD_SHOP = 1000; /* cents (guess): three shops only when two cannot do it */
  var GAP = 300;         /* cents (guess): what a thing that is not on offer counts for */
  var SOME_SHOPS = 100;  /* cents (guess): a deal of only some shops of a chain comes second */
  var LESS = 0.85;       /* (guess) a pack may be this much smaller than the recipe's amount */
  var MAX_PEOPLE = 8;    /* (guess, the trial of 31 Dec 2026) */
  var FIRST_PEOPLE = 4;  /* (Aleksej's trial of 31 Dec 2026) */
  var KEY = 'kindeals.people';
  var GREEN = '#0B5429'; /* on white 9.0 to 1, on the tint 7.7 to 1 (WCAG formula, 31 Dec 2026) */
  var STYLE = '.app.in-cook{--green:' + GREEN + ';--tint:#E6F1D5;--mist:#F3F5EF}' +
    '#cook{max-width:560px;margin:0 auto;padding:32px 0 8px;font-size:22px;line-height:1.32}' +
    '#cook h1{font-size:36px;line-height:1.1;font-weight:700;letter-spacing:-.03em}#cook h1:focus{outline:0}' +
    '#cook h2{margin:32px 0 8px;font-size:26px;line-height:1.2;font-weight:700;letter-spacing:-.02em}' +
    '#cook button{border:0;background:none;padding:0;text-align:left;touch-action:manipulation}' +
    '#cook button:active{transform:scale(.98)}' +
    '#cook img{display:block;object-fit:cover}' +
    '#cook .ck-s{font-size:18px;line-height:1.35;color:var(--quiet)}' +
    '#cook .ck-main{display:block;width:100%;min-height:64px;padding:8px 16px;border-radius:20px;background:var(--green);color:#fff;font-weight:600;line-height:1.2;text-align:center}' +
    '#cook .ck-main.ck-done{background:var(--tint);color:var(--green)}' +
    '#cook .ck-link{display:block;width:100%;min-height:56px;color:var(--green);font-weight:500;text-align:center;text-decoration:underline;text-underline-offset:6px}' +
    '#cook .ck-pill{min-height:48px;padding:8px 16px;border-radius:24px;background:var(--tint);color:var(--green);font-weight:600;line-height:1.1;white-space:nowrap}' +
    '#cook .ck-back{min-height:56px;border-radius:28px;background:var(--mist);color:var(--ink)}' +
    '#cook .ck-back::before{content:"";display:inline-block;width:10px;height:10px;margin:0 10px 0 4px;border-left:2.5px solid;border-bottom:2.5px solid;transform:rotate(45deg);vertical-align:2px}' +
    '.ck-say{display:flex;align-items:center;justify-content:space-between;gap:8px;margin:16px 0}' +
    '.ck-price{font-size:36px;line-height:1.1;font-weight:700;letter-spacing:-.03em;white-space:nowrap}.ck-price i{font-style:normal;font-size:22px;font-weight:400;letter-spacing:0}' +
    /* the first dish */
    '#cook .ck-hero{display:block;width:100%}.ck-hero>img{width:100%;height:236px;border-radius:28px;background:var(--mist)}' +
    '.ck-top{display:flex;flex-wrap:wrap;align-items:flex-end;justify-content:space-between;gap:0 16px;padding:16px 0 0}' +
    '.ck-top b{flex:1 1 180px;font-size:26px;line-height:1.15;font-weight:700;letter-spacing:-.025em}' +
    '.ck-hero .ck-price{line-height:1;text-align:right}.ck-hero .ck-price i{display:block;font-size:18px;line-height:1.35}' +
    '#cook .ck-at{display:flex;align-items:center;flex-wrap:wrap;gap:4px 8px;margin:8px 0 0}#cook .ck-hero .ck-at{margin-bottom:16px}' +
    '#cook .store-logo{width:28px;height:28px;padding:0;border:0;border-radius:7px}#cook .store-logo img{object-fit:contain}' +
    /* the other dishes */
    '#cook .ck-row{display:flex;align-items:center;gap:16px;width:100%;padding:8px 0}.ck-row>img{flex:none;width:128px;height:128px;border-radius:24px;background:var(--mist)}' +
    '.ck-row>span{flex:1;min-width:0}.ck-row b{display:block;line-height:1.2;font-weight:600;letter-spacing:-.015em}.ck-row .ck-e{display:block;font-size:26px;line-height:1.3;font-weight:700;letter-spacing:-.025em}' +
    '#cook .ck-row .ck-at{margin-top:4px}.ck-row .ck-more{display:block}' +
    /* one dish */
    '.ck-pic{position:relative;height:348px;margin:-32px calc(-1*var(--side)) 0;background:var(--mist)}.ck-pic>img{width:100%;height:100%}' +
    '#cook .ck-pic .ck-back{position:absolute;left:16px;top:16px;background:#fff;box-shadow:0 2px 12px rgba(20,24,27,.25)}' +
    '.ck-one{position:relative;margin:-32px calc(-1*var(--side)) 0;padding:32px var(--side) 0;border-radius:32px 32px 0 0;background:var(--paper)}' +
    '.ck-plain .ck-one{margin-top:0;padding-top:24px}.ck-one h1{margin-bottom:8px}' +
    '#cook .ck-buy{display:grid;grid-template-columns:40px 1fr auto;gap:0 12px;width:100%;padding:16px 0;border-bottom:1px solid var(--hair)}#cook .ck-buy:active{transform:none}' +
    '.ck-buy .tick{grid-row:1/3;width:40px;height:40px;margin-top:-4px;border-color:var(--tint);background-color:var(--tint);background-size:20px 20px}' +
    '.ck-buy[aria-pressed="true"] .tick{background-color:var(--green);border-color:var(--green);background-size:22px 22px;background-image:url("data:image/svg+xml,%3Csvg xmlns=\'http://www.w3.org/2000/svg\' viewBox=\'0 0 24 24\' fill=\'none\' stroke=\'%23FFFFFF\' stroke-width=\'3\' stroke-linecap=\'round\' stroke-linejoin=\'round\'%3E%3Cpath d=\'M5.5 12.5l4.2 4.2L18.5 7.8\'/%3E%3C/svg%3E")}' +
    '.ck-n{min-width:0;font-weight:500;line-height:1.28;overflow-wrap:break-word}.ck-buy .ck-e{font-size:26px;line-height:1.15;font-weight:700;letter-spacing:-.02em;text-align:right;white-space:nowrap}' +
    '.ck-buy .ck-e i{display:block;font-style:normal;font-size:18px;font-weight:400;letter-spacing:0}' +
    '#cook .ck-f{grid-column:2/4;margin-top:6px}.ck-f .store-logo{display:inline-block!important;width:24px!important;height:24px!important;margin-right:8px;vertical-align:-5px}.ck-f .who{margin:4px 8px 0 0;font-size:18px}' +
    '.ck-lack{padding:12px 0;border-bottom:1px solid var(--hair);font-weight:500}.ck-lack:last-of-type{border-bottom:0}' +
    '.ck-home{margin-top:24px;padding:16px;border-radius:20px;background:var(--mist)}.ck-home b{font-weight:600}' +
    '.ck-dock{position:sticky;bottom:calc(var(--places-h) + env(safe-area-inset-bottom));z-index:2;margin:16px calc(-1*var(--side)) 0;padding:24px var(--side) 12px;background:linear-gradient(rgba(255,255,255,0),#fff 20px)}' +
    '#cook ol{list-style:none;counter-reset:s}#cook li{counter-increment:s;position:relative;min-height:40px;margin-top:16px;padding:4px 0 0 56px}' +
    '#cook li::before{content:counter(s);position:absolute;left:0;top:0;width:40px;height:40px;border-radius:50%;background:var(--tint);color:var(--green);font-weight:700;line-height:40px;text-align:center}' +
    '.ck-note{margin-top:8px;padding:16px;border-radius:20px;background:#FFF1C9}.ck-for{margin-top:12px}.ck-by{margin-top:32px!important}' +
    /* how many people */
    '#cook.ck-set{padding-top:16px}.ck-set h1{margin:24px 0 16px}.ck-cnt{display:flex;align-items:center;justify-content:space-between;gap:8px}' +
    '.ck-cnt b{font-size:64px;line-height:1;font-weight:700;letter-spacing:-.05em}#cook .ck-cnt button{width:96px;min-height:64px;border-radius:20px;background:var(--tint);color:var(--green);font-weight:600;text-align:center}' +
    '#cook .ck-cnt button:disabled{background:var(--mist);color:var(--quiet);opacity:1}' +
    '.ck-folk{display:flex;justify-content:center;gap:4px;height:48px;margin:20px 0 32px;color:#E2E6DC}.ck-folk svg{width:32px;height:48px;fill:currentColor}.ck-folk .y{color:var(--green)}' +
    '@media (max-width:350px){.ck-row>img{width:104px;height:104px}.ck-folk svg{width:28px}}';

  var host = null;
  var doc = null;
  var fits = null;      /* need -> the lines that count today; null until the shops have answered */
  var failed = false;   /* no shop could be asked */
  var plans = [];
  var people = 0;
  var screen = '';      /* '' another place, 'home', 'dish', 'people' */
  var dish = '';
  var asked = 0;        /* the number on the people screen, not saved yet */
  var homeY = 0;
  var turn = 0;

  /* ---- choosing, without a page ---- */

  /* How much of it these people need. */
  function amount(want, n) { return (want.g || want.ml || want.pcs) * n; }

  /* What this deal costs her for this dish: whole packs. A weighed one is paid by weight, a whole chicken as a whole chicken. */
  function costOf(want, row, need) {
    var pack = row.pack;
    /* A jar of tomatoes is printed in ml, the recipe asks for g: for food in a jar that is nearly the same (guess). */
    var has = pack ? (want.pcs ? pack.pcs : (want.g ? pack.g || pack.ml : pack.ml || pack.g)) : 0;
    var weighed = !!(pack && pack.per && want.g);
    var grams, packs;
    if (weighed) {
      grams = want.piece ? Math.max(1, Math.ceil(need * LESS / want.piece)) * want.piece : Math.round(need);
      return {row: row, packs: 1, grams: grams, about: true, cents: Math.round(row.cents * grams / 1000)};
    }
    packs = has ? Math.max(1, Math.ceil(need * LESS / has)) : 1;
    return {row: row, packs: packs, about: false, cents: row.cents * packs};
  }

  function subsets(list) {
    var out = [[]];
    list.forEach(function (x) { out = out.concat(out.map(function (s) { return s.concat(x); })); });
    return out.filter(function (s) { return s.length && s.length <= 3; });
  }

  /* found: need -> rows {store, line, cents, pack, end, some}. The cheapest way to buy the dish for n people, in few shops.
     The one place that chooses deals: a plan for a week would ask here too. */
  function plan(dish, found, n) {
    var shops = [];
    var best = null;
    var many = n || FIRST_PEOPLE;
    if (many < (dish.min || 1)) return null;
    dish.needs.forEach(function (want) {
      (found[want.need] || []).forEach(function (row) { if (shops.indexOf(row.store) < 0) shops.push(row.store); });
    });
    subsets(shops).forEach(function (set) {
      var items = [];
      var missing = [];
      var used = [];
      var score = MORE_SHOP * (set.length - 1) + (set.length > 2 ? THIRD_SHOP : 0);
      var ok = dish.needs.every(function (want) {
        var pick = null;
        var need = amount(want, many);
        (found[want.need] || []).forEach(function (row) {
          var c;
          if (set.indexOf(row.store) < 0) return;
          c = costOf(want, row, need);
          c.score = c.cents + (row.some ? SOME_SHOPS : 0);
          if (!pick || c.score < pick.score) pick = c;
        });
        if (!pick) {
          missing.push(want.need);
          score += GAP;
          return !want.main;
        }
        pick.need = want.need;
        items.push(pick);
        score += pick.score;
        if (used.indexOf(pick.row.store) < 0) used.push(pick.row.store);
        return true;
      });
      if (!ok || used.length !== set.length || (best && best.score <= score)) return;
      best = {dish: dish, people: many, items: items, missing: missing, shops: used, score: score};
    });
    if (!best) return null;
    best.cents = best.items.reduce(function (t, i) { return t + i.cents; }, 0);
    best.about = best.items.some(function (i) { return i.about; });
    best.end = best.items.map(function (i) { return i.row.end || ''; }).filter(Boolean).sort()[0] || '';
    return best;
  }

  /* Everything on offer first, then the cheaper one (guess). */
  function planAll(dishes, found, n) {
    return dishes.map(function (d) { return plan(d, found, n); }).filter(Boolean).sort(function (a, b) {
      return a.missing.length - b.missing.length || a.cents - b.cents;
    });
  }

  /* cook.json against what the shops show today. A line no shop shows now is not used, whatever the file says. */
  function liveFits(doc, shops) {
    var live = Object.create(null);
    var out = {};
    shops.forEach(function (shop) {
      (shop.rows || []).forEach(function (r) {
        if (!r.start) live[shop.store.id + '\n' + r.line] = {end: r.end || shop.until || '', until: shop.until};
      });
    });
    Object.keys(doc.fits).forEach(function (need) {
      out[need] = doc.fits[need].map(function (f) {
        var now = live[f.store + '\n' + f.line];
        var parsed = now && root.KinDealsPrice.parse(f.line);
        if (!parsed || parsed.who === 'voucher' || parsed.cond) return null;
        return {store: f.store, line: f.line, pack: f.pack, cents: root.KinDealsPrice.cents(parsed.now), sum: root.KinDealsPrice.summable(parsed),
          end: now.end, until: now.until, some: !!parsed.only};
      }).filter(Boolean);
    });
    return out;
  }

  /* ---- small helpers ---- */

  function el(tag, cls, text) { return host.el(tag, cls, text); }
  function euro(cents) { return root.KinDealsPrice.euroCents(cents); }
  /* 1,5 kg and do 31. 12. stay on one line, and a lone z, s, v, k, o, u goes with the next word. */
  function glue(text) {
    return text.replace(/(\d) (kg|g|€|l|ml|minut|stopinj|oseb)/g, '$1\u00a0$2').replace(/(^|[\s(])([zsvkou]) /gi, '$1$2\u00a0').replace(/do (\d+\.) (?=\d)/g, 'do\u00a0$1\u00a0');
  }
  function list(words) { return words.length < 2 ? words.join('') : words.slice(0, -1).join(', ') + ' in ' + words[words.length - 1]; }
  function name(id) { return host.store(id).name; }
  function folk(n) { return n + '\u00a0' + (n === 1 ? 'osebo' : (n === 2 ? 'osebi' : (n < 5 ? 'osebe' : 'oseb'))); }
  function weight(g) { return g < 1000 ? g + ' g' : String(g / 1000).replace('.', ',') + ' kg'; }

  function button(cls, text, f) {
    var b = el('button', cls, text);
    b.type = 'button';
    b.addEventListener('click', f);
    return b;
  }

  function readPeople() {
    var n;
    try { n = parseInt(root.localStorage.getItem(KEY), 10); } catch (err) {}
    return n >= 1 && n <= MAX_PEOPLE ? n : FIRST_PEOPLE;
  }

  function savePeople(n) {
    people = n;
    try { root.localStorage.setItem(KEY, String(n)); } catch (err) {}
  }

  function photo(p, small, into) {
    var img;
    if (!p.dish.photo) return null;
    img = el('img');
    img.alt = '';
    if (small) img.loading = 'lazy';
    img.src = 'cook/' + p.dish.id + (small ? '-s' : '') + '.webp';
    img.onerror = function () { if (img.parentNode) img.parentNode.removeChild(img); };
    into.appendChild(img);
    return img;
  }

  function price(p, cls) {
    var out = el('span', cls);
    if (p.about) {
      out.appendChild(el('i', '', 'približno '));
      out.appendChild(document.createTextNode(euro(p.cents)));
    } else out.textContent = euro(p.cents);
    return out;
  }

  /* "Mercator in Spar, do 31. 12." A deal of only some shops says so here too: she must see it before she goes there. */
  function where(p) {
    var at = el('span', 'ck-at ck-s');
    var only = [];
    p.items.forEach(function (i) {
      var mark = root.KinDealsPrice.parse(i.row.line).only;
      if (mark && only.indexOf(mark) < 0) only.push(mark);
    });
    p.shops.forEach(function (id) {
      var logo = host.logo(id);
      if (logo) at.appendChild(logo);
    });
    at.appendChild(el('span', '', glue([list(p.shops.map(name))].concat(p.end ? 'do ' + host.day(p.end) : [], only).join(', '))));
    return at;
  }

  function lack(p) { return p.missing.map(function (n) { return root.KinDealsDishes.buy[n] || root.KinDealsDishes.words[n]; }); }

  /* ---- the list ---- */

  function has(i) { return host.tick().has(i.row.store, i.row.line); }
  function toggle(i) { host.tick().toggle(i.row.store, i.row.line, i.row.sum, i.row.until); }
  function onList(p) { return p.items.every(has); }

  /* ---- the screens ---- */

  function openDish(p) {
    homeY = window.pageYOffset;
    dish = p.dish.id;
    screen = 'dish';
    paint();
  }

  function paintHome(box) {
    var say = el('div', 'ck-say');
    var first = plans[0];
    var hero, top;
    box.appendChild(el('h1', '', 'Kaj skuhati?'));
    say.appendChild(el('p', '', 'Kuhaš za ' + folk(people) + '.'));
    say.appendChild(button('ck-pill', 'Spremeni', function () {
      asked = people;
      screen = 'people';
      paint();
    }));
    box.appendChild(say);
    if (failed) {
      box.appendChild(el('p', '', 'Popustov ni mogoče naložiti.'));
      box.appendChild(el('p', 'ck-for'));
      box.lastChild.appendChild(button('ck-main', 'Poskusi znova', function () {
        fits = null;
        failed = false;
        paint();
        refresh();
      }));
      return;
    }
    if (!fits) return box.appendChild(el('p', '', 'Nalagam popuste …'));
    if (!first) return box.appendChild(el('p', '', 'Danes iz popustov ne moremo sestaviti nobene jedi. Poglej spet jutri.'));
    hero = button('ck-hero', '', function () { openDish(first); });
    photo(first, false, hero);
    top = el('span', 'ck-top');
    top.appendChild(el('b', '', glue(first.dish.name)));
    top.appendChild(price(first, 'ck-price'));
    hero.appendChild(top);
    hero.appendChild(where(first));
    if (first.missing.length) hero.appendChild(more(first));
    box.appendChild(hero);
    box.appendChild(button('ck-main', 'Kaj kupiš in kako pripraviš', function () { openDish(first); }));
    if (plans.length < 2) return;
    box.appendChild(el('h2', '', 'Danes lahko skuhaš še'));
    plans.slice(1).forEach(function (p) {
      var row = button('ck-row', '', function () { openDish(p); });
      var words = el('span');
      photo(p, true, row);
      words.appendChild(el('b', '', glue(p.dish.name)));
      words.appendChild(el('span', 'ck-e', (p.about ? 'približno ' : '') + euro(p.cents)));
      words.appendChild(where(p));
      if (p.missing.length) words.appendChild(more(p));
      row.appendChild(words);
      box.appendChild(row);
    });
  }

  function more(p) { return el('span', 'ck-s ck-more', 'kupi še: ' + list(lack(p))); }

  /* One deal, with the + of a shop's page. */
  function buy(i) {
    var parsed = root.KinDealsPrice.parse(i.row.line);
    var row = button('ck-buy', '', function () {
      toggle(i);
      paint(true);
      again(i.row.line);
    });
    var cost = el('span', 'ck-e');
    var small = el('span', 'ck-f ck-s');
    var logo = host.logo(i.row.store);
    var words = name(i.row.store) + (i.row.end ? ', do ' + host.day(i.row.end) : '');
    row.setAttribute('aria-pressed', has(i) ? 'true' : 'false');
    row.setAttribute('data-line', i.row.line);
    row.appendChild(el('span', 'tick'));
    row.appendChild(el('span', 'ck-n', glue((i.packs > 1 ? i.packs + '\u00a0× ' : '') + host.name(parsed.name))));
    if (i.about) cost.appendChild(el('i', '', 'približno '));
    cost.appendChild(document.createTextNode(euro(i.cents)));
    row.appendChild(cost);
    if (i.about) words += ' · ' + weight(i.grams) + ', ' + euro(i.row.cents) + ' za kg';
    if (i.packs > 1) words += ' · ' + euro(i.row.cents) + ' za kos';
    if (!i.row.pack) words += ' · velikost v letaku ni navedena';
    if (logo) small.appendChild(logo);
    small.appendChild(document.createTextNode(glue(words)));
    if (parsed.only || parsed.who === 'plus' || host.store(i.row.store).card === true) small.appendChild(el('br'));
    if (parsed.only) small.appendChild(el('span', 'who only', parsed.only));
    if (parsed.who === 'plus') small.appendChild(el('span', 'who', 'z Lidl Plus'));
    if (host.store(i.row.store).card === true) small.appendChild(el('span', 'who', 's kartico'));
    row.appendChild(small);
    return row;
  }

  /* The rows were drawn again: a keyboard or a screen reader stays on the one she pressed. */
  function again(line) {
    var rows = host.$('cook').querySelectorAll('.ck-buy');
    var i;
    for (i = 0; i < rows.length; i++) if (rows[i].getAttribute('data-line') === line) rows[i].focus({preventScroll: true});
  }

  /* "mleto meso 500 g": how much of it goes into the pot, for these people. The pack she buys is often larger. */
  function measured(p, want, between) {
    var much = Math.ceil(amount(want, p.people) / 10) * 10; /* (guess) nobody weighs single grams */
    return root.KinDealsDishes.words[want.need] + between + (want.pcs ? Math.ceil(amount(want, p.people)) : (want.g ? weight(much) : (want.ml && much < 1000 ? much + ' ml' : much / 1000 + ' l').replace('.', ',')));
  }

  function paintDish(box, p) {
    var pic = el('div', 'ck-pic');
    var one = el('div', 'ck-one');
    var back = button('ck-pill ck-back', 'Nazaj', goHome);
    var line = el('p');
    var dock = el('div', 'ck-dock');
    var steps = el('ol');
    var home = el('p', 'ck-home');
    if (photo(p, false, pic)) {
      pic.lastChild.onerror = function () { this.style.visibility = 'hidden'; }; /* Nazaj stays where it is */
      pic.appendChild(back);
      box.appendChild(pic);
    } else {
      box.className = 'ck-plain';
      box.appendChild(back);
    }
    one.appendChild(el('h1', '', glue(p.dish.name)));
    line.appendChild(price(p, 'ck-price'));
    one.appendChild(line);
    one.appendChild(el('p', '', 'Za ' + folk(p.people) + '. Cena je za cele pakete.'));
    one.appendChild(el('h2', '', 'Danes v popustu'));
    p.items.forEach(function (i) { one.appendChild(buy(i)); });
    if (p.items.some(function (i) { return i.packs > 1; })) {
      one.appendChild(el('p', 'ck-s ck-for', 'Na Moj seznam gre vsak izdelek enkrat. Koliko jih kupiš, piše tukaj.'));
    }
    if (p.missing.length) {
      one.appendChild(el('h2', '', 'Kupi še'));
      one.appendChild(el('p', 'ck-s', 'Danes ni v popustu, zato cena ni všteta. Na Moj seznam gredo samo popusti.'));
      p.dish.needs.forEach(function (want) {
        var line = measured(p, want, ', ');
        if (p.missing.indexOf(want.need) >= 0) one.appendChild(el('p', 'ck-lack', glue(line.charAt(0).toUpperCase() + line.slice(1))));
      });
    }
    home.appendChild(el('b', '', 'Doma imej:'));
    home.appendChild(document.createTextNode(' ' + p.dish.home + '.'));
    one.appendChild(home);
    if (onList(p)) {
      dock.appendChild(button('ck-main ck-done', 'Na seznamu', host.openMine));
      dock.appendChild(button('ck-link', 'Odpri Moj seznam', host.openMine));
    } else {
      /* What is not on offer has no price and no shop, so the list cannot hold it: then it is not "vse". */
      dock.appendChild(button('ck-main', p.missing.length ? 'Daj popuste na Moj seznam' : 'Daj vse na Moj seznam', function () {
        p.items.forEach(function (i) { if (!has(i)) toggle(i); });
        paint(true);
      }));
    }
    one.appendChild(dock);
    one.appendChild(el('h2', '', 'Kako pripraviš'));
    if (!p.dish.checked) one.appendChild(el('p', 'ck-note', 'Tega recepta še nihče ni preizkusil.'));
    one.appendChild(el('p', 'ck-for', glue('Količine za ' + folk(p.people) + ': ' + p.dish.needs.map(function (want) { return measured(p, want, ' '); }).join(', ') + '.')));
    p.dish.steps.forEach(function (s) { steps.appendChild(el('li', '', glue(s))); });
    one.appendChild(steps);
    if (p.dish.photo) one.appendChild(el('p', 'ck-s ck-by', 'Fotografija: ' + p.dish.photo));
    box.appendChild(one);
  }

  function person(on) {
    var ns = 'http://www.w3.org/2000/svg';
    var svg = document.createElementNS(ns, 'svg');
    var head = document.createElementNS(ns, 'circle');
    var body = document.createElementNS(ns, 'path');
    svg.setAttribute('viewBox', '0 0 32 48');
    if (on) svg.setAttribute('class', 'y');
    head.setAttribute('cx', '16');
    head.setAttribute('cy', '11');
    head.setAttribute('r', '8');
    body.setAttribute('d', 'M4 46V34a12 11 0 0 1 24 0v12z');
    svg.appendChild(head);
    svg.appendChild(body);
    return svg;
  }

  function paintPeople(box) {
    var row = el('div', 'ck-cnt');
    var folks = el('div', 'ck-folk');
    var less = button('', 'Manj', function () { step(-1); });
    var plus = button('', 'Več', function () { step(1); });
    var many = el('b', '', String(asked));
    var i;
    function step(by) {
      asked = Math.min(MAX_PEOPLE, Math.max(1, asked + by));
      show();
    }
    function show() {
      many.textContent = String(asked);
      less.disabled = asked <= 1;
      plus.disabled = asked >= MAX_PEOPLE;
      folks.textContent = '';
      for (i = 0; i < MAX_PEOPLE; i++) folks.appendChild(person(i < asked));
    }
    box.className = 'ck-set';
    box.appendChild(button('ck-pill ck-back', 'Nazaj', goHome));
    box.appendChild(el('h1', '', 'Za koliko oseb kuhaš?'));
    many.setAttribute('aria-live', 'polite');
    folks.setAttribute('aria-hidden', 'true');
    row.appendChild(less);
    row.appendChild(many);
    row.appendChild(plus);
    box.appendChild(row);
    box.appendChild(folks);
    box.appendChild(button('ck-main', 'Shrani', function () {
      savePeople(asked);
      choose();
      homeY = 0;
      goHome();
    }));
    show();
  }

  function goHome() {
    screen = 'home';
    paint();
    window.scrollTo(0, homeY);
  }

  function choose() { plans = fits ? planAll(root.KinDealsDishes.dishes, fits, people) : []; }

  function planOf(id) { return plans.filter(function (p) { return p.dish.id === id; })[0]; }

  function paint(stay) {
    var old = host.$('cook');
    var box = el('div');
    var y = window.pageYOffset;
    var h;
    if (screen === 'dish' && !planOf(dish)) screen = 'home';
    box.id = 'cook';
    if (screen === 'dish') paintDish(box, planOf(dish));
    else if (screen === 'people') paintPeople(box);
    else paintHome(box);
    if (old) old.parentNode.replaceChild(box, old);
    else host.$('list').parentNode.insertBefore(box, host.$('list'));
    host.show();
    window.scrollTo(0, stay ? y : 0);
    if (stay) return;
    h = box.querySelector('h1');
    h.setAttribute('tabindex', '-1');
    h.focus({preventScroll: true});
  }

  /* The shops are asked again, and the screen changes only when what they show has changed. */
  function refresh() {
    var mine = ++turn;
    Promise.all(host.deals()).then(function (shops) {
      var was = JSON.stringify([fits, failed]);
      if (mine !== turn) return;
      fits = liveFits(doc, shops);
      choose();
      failed = !plans.length && shops.some(function (s) { return s.why === 'failed'; });
      if (screen && screen !== 'people' && JSON.stringify([fits, failed]) !== was) paint(true);
    }).then(null, function () {
      if (mine !== turn) return;
      failed = true;
      if (screen && screen !== 'people') paint(true);
    });
  }

  /* today's file, already found good by deals.js */
  function use(h, file) {
    var style;
    host = h;
    doc = file;
    if (!document.getElementById('cook-style')) {
      style = el('style');
      style.id = 'cook-style';
      style.textContent = STYLE;
      document.head.appendChild(style);
    }
    if (!people) people = readPeople();
    refresh();
  }

  function open() {
    screen = 'home';
    homeY = 0;
    document.body.classList.add('in-cook');
    paint();
    refresh();
  }

  function leave() {
    var box = host && host.$('cook');
    screen = '';
    if (host) document.body.classList.remove('in-cook');
    if (box) box.parentNode.removeChild(box);
  }

  root.KinDealsCook = {use: use, open: open, leave: leave, screen: function () { return screen; }, plan: plan, planAll: planAll, liveFits: liveFits};
  if (typeof module !== 'undefined' && module.exports) module.exports = root.KinDealsCook;
})(typeof window !== 'undefined' ? window : globalThis);
