/* The trip engine behind Navigacija in Moj seznam: which branches, in what order, how far,
   what the fuel costs and whether the savings cover it. No DOM here and no request.
   Plan kindeals-multi-store-nav-fuel-2026-12-24, D9 to D14 (Aleksej approved, 25 Dec 2026).
   ES5 so an old iPhone can run it. When in doubt it never says "Splača se". */
(function (root) {
  'use strict';

  if (typeof window !== 'undefined' && root === window && root.KinDealsTrip &&
      !(typeof module === 'object' && module && module.exports)) {
    return;
  }

  /* Road km for each straight-line km. (tested, 25 Dec 2026, OSRM public server on OpenStreetMap,
     there and back: 172 routes from ten town centres to every Lidl and Hofer 1 to 25 km away.
     Median ratio 1.298, median error at 1.30 is 6.5%.) One route from each of the same ten towns
     misses by 17% (median) and no factor brings those ten under 10%: a river or a one-way street
     decides a trip of a km or two. The routes are in tests/trip.test.js. */
  var ROAD_FACTOR = 1.30;
  var EARTH_KM = 6371.0088;
  var RAD = Math.PI / 180;
  var SEED_BRANCHES = 6;          /* nearest to home, per store (guess) */
  var NEAR_ANCHOR = 2;            /* nearest to another store's anchor (guess) */
  var MAX_TRANSITIONS = 1500000;  /* exact routing up to here (guess) */
  var EDGE_KM = 3;                /* GPS jitter at the border (guess) */
  var GPS_FRESH_MS = 1800000;     /* 30 min (guess) */

  var KEY = 'kindeals.trip';
  var DEFAULT_L100 = 7.0;         /* a usual car in Slovenia (guess) */
  var DEFAULT_EUR_L = 1.50;       /* only while t/fuel.json is missing or too old (guess) */
  var FUEL_NAMES = {'95': 'Bencin 95', dizel: 'Dizel'};
  var FUEL_KEEP_DAYS = 14;        /* an older t/fuel.json is not used (guess) */
  var L100_MIN = 1, L100_MAX = 25;      /* (guess) */
  var EUR_MIN = 0.5, EUR_MAX = 4;       /* (guess) */
  var ASK_AGAIN_MS = 3 * 86400000;      /* three days (Aleksej decided, 25 Dec 2026) */
  var MUTE_AFTER = 2;                   /* "Ne sprašuj več" from the second reminder on */
  var L100_HINT = 'Vpiši številko med 1,0 in 25,0 l/100 km';
  var EUR_HINT = 'Vpiši ceno med 0,50 in 4,00 €/l';

  var DAY = /^\d{4}-\d{2}-\d{2}$/;
  var DAY_NAME = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
  var PER_KG = /\bcena za kg\b|\/kg\b/i;
  var STOCK_OUT = /do razprodaje zalog/i;
  /* "v Sparu", not "v Spar". */
  var IN_STORE = {
    lidl: 'Lidlu', tus: 'Tušu', hofer: 'Hoferju', spar: 'Sparu', leclerc: 'E.Leclercu', mercator: 'Mercatorju'
  };

  function has(obj, key) {
    return Object.prototype.hasOwnProperty.call(obj, key);
  }

  function isNum(n) {
    return typeof n === 'number' && isFinite(n);
  }

  function isObj(v) {
    return !!v && typeof v === 'object' && !Array.isArray(v);
  }

  function isPoint(p) {
    return !!p && isNum(p.lat) && isNum(p.lon) && Math.abs(p.lat) <= 90 && Math.abs(p.lon) <= 180;
  }

  /* ---------- Distance and the border ---------- */

  function haversineKm(a, b) {
    var sinLat = Math.sin((b.lat - a.lat) * RAD / 2);
    var sinLon = Math.sin((b.lon - a.lon) * RAD / 2);
    var h = sinLat * sinLat + Math.cos(a.lat * RAD) * Math.cos(b.lat * RAD) * sinLon * sinLon;
    return 2 * EARTH_KM * Math.asin(Math.min(1, Math.sqrt(h)));
  }

  function roadKm(a, b) {
    return haversineKm(a, b) * ROAD_FACTOR;
  }

  /* Ray casting. poly is a list of [lat, lon] pairs, closed or not. */
  function inPolygon(p, poly) {
    var inside = false;
    var i, j, a, b;
    for (i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      a = poly[i];
      b = poly[j];
      if ((a[0] > p.lat) !== (b[0] > p.lat) &&
          p.lon < (b[1] - a[1]) * (p.lat - a[0]) / (b[0] - a[0]) + a[1]) inside = !inside;
    }
    return inside;
  }

  /* Straight-line km to the nearest edge, on a flat map around p. Good to a few metres this close. */
  function edgeKm(p, poly) {
    var perLat = EARTH_KM * RAD;
    var perLon = perLat * Math.cos(p.lat * RAD);
    var best = Infinity;
    var i, j, ax, ay, dx, dy, len, t, x, y;
    for (i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      ax = (poly[j][1] - p.lon) * perLon;
      ay = (poly[j][0] - p.lat) * perLat;
      dx = (poly[i][1] - p.lon) * perLon - ax;
      dy = (poly[i][0] - p.lat) * perLat - ay;
      len = dx * dx + dy * dy;
      t = len > 0 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len)) : 0;
      x = ax + t * dx;
      y = ay + t * dy;
      best = Math.min(best, Math.sqrt(x * x + y * y));
    }
    return best;
  }

  function inSlovenia(p, poly) {
    if (!isPoint(p) || !Array.isArray(poly) || poly.length < 3) return false;
    return inPolygon(p, poly) || edgeKm(p, poly) <= EDGE_KM;
  }

  /* trip-data.json, or null when it is not version 1. A broken branch is left out. */
  function acceptData(doc) {
    var stores = {};
    var poly = [];
    var id, i, list, pair;
    if (!isObj(doc) || doc.v !== 1 || !isObj(doc.stores) || !Array.isArray(doc.si_poly)) return null;
    for (i = 0; i < doc.si_poly.length; i++) {
      pair = doc.si_poly[i];
      if (!Array.isArray(pair) || !isPoint({lat: pair[0], lon: pair[1]})) return null;
      poly.push([pair[0], pair[1]]);
    }
    if (poly.length < 3) return null;
    for (id in doc.stores) {
      if (!has(doc.stores, id)) continue;
      list = Array.isArray(doc.stores[id]) ? doc.stores[id] : [];
      stores[id] = [];
      for (i = 0; i < list.length; i++) {
        if (isPoint(list[i])) {
          stores[id].push({
            lat: list[i].lat, lon: list[i].lon,
            n: typeof list[i].n === 'string' ? list[i].n : '', t: list[i].t === 'c' ? 'c' : 's'
          });
        }
      }
    }
    return {v: 1, generated: typeof doc.generated === 'string' ? doc.generated : '', stores: stores, si_poly: poly};
  }

  /* ---------- The shortest round trip ---------- */

  /* Shortest closed tour from start through one branch of every store (Held-Karp).
     lists[s] holds the branches of store s. best[mask] is the round trip for that set of stores. */
  function closedTour(start, lists) {
    var n = lists.length;
    var full = (1 << n) - 1;
    var flat = [];
    var own = [];
    var home = [];
    var best = [0];
    var dist, dp, from, size, mask, s, i, j, at, km, to, end, tour;
    for (s = 0; s < n; s++) {
      for (i = 0; i < lists[s].length; i++) {
        flat.push(lists[s][i]);
        own.push(s);
        home.push(roadKm(start, lists[s][i]));
      }
    }
    size = flat.length;
    dist = new Float64Array(size * size);
    for (i = 0; i < size; i++) {
      for (j = i + 1; j < size; j++) {
        if (own[i] !== own[j]) dist[i * size + j] = dist[j * size + i] = roadKm(flat[i], flat[j]);
      }
    }
    dp = new Float64Array((full + 1) * size);
    from = new Int32Array((full + 1) * size);
    for (i = 0; i < dp.length; i++) {
      dp[i] = Infinity;
      from[i] = -1;
    }
    for (i = 0; i < size; i++) dp[(1 << own[i]) * size + i] = home[i];
    end = -1;
    for (mask = 1; mask <= full; mask++) {
      best[mask] = Infinity;
      for (i = 0; i < size; i++) {
        if (!(mask & (1 << own[i]))) continue;
        at = dp[mask * size + i];
        if (at === Infinity) continue;
        if (at + home[i] < best[mask]) {
          best[mask] = at + home[i];
          if (mask === full) end = i;
        }
        for (j = 0; j < size; j++) {
          if (mask & (1 << own[j])) continue;
          km = at + dist[i * size + j];
          to = (mask | (1 << own[j])) * size + j;
          if (km < dp[to]) {
            dp[to] = km;
            from[to] = i;
          }
        }
      }
    }
    tour = [];
    mask = full;
    while (end >= 0) {
      tour.unshift({s: own[end], branch: flat[end]});
      i = from[mask * size + end];
      mask = mask ^ (1 << own[end]);
      end = i;
    }
    return {best: best, tour: tour};
  }

  function transitions(lists) {
    var n = lists.length;
    var pairs = 0;
    var i, j;
    if (n < 2) return 0;
    for (i = 0; i < n; i++) {
      for (j = 0; j < n; j++) if (i !== j) pairs += lists[i].length * lists[j].length;
    }
    return pairs * Math.pow(2, n - 2);
  }

  /* The branches of list, nearest to point first. */
  function nearest(point, list, count) {
    var rows = [];
    var out = [];
    var i;
    for (i = 0; i < list.length; i++) rows.push({b: list[i], km: roadKm(point, list[i]), i: i});
    rows.sort(function (a, b) { return a.km - b.km || a.i - b.i; });
    for (i = 0; i < rows.length && i < count; i++) out.push(rows[i].b);
    return out;
  }

  function addNew(out, more) {
    var i;
    for (i = 0; i < more.length; i++) if (out.indexOf(more[i]) < 0) out.push(more[i]);
  }

  /* No branch with 2 * d(home, branch) above a known round trip can be in a shorter one, so the
     answer is exact. Only a much denser data set falls back to the near-anchor cut. */
  function candidates(start, all, limit) {
    var seeds = [];
    var exact = [];
    var small = [];
    var s, t, i, seed, upper, anchors;
    for (s = 0; s < all.length; s++) seeds.push(nearest(start, all[s], SEED_BRANCHES));
    seed = closedTour(start, seeds);
    upper = seed.best[seed.best.length - 1];
    for (s = 0; s < all.length; s++) {
      exact.push(seeds[s].slice());
      addNew(exact[s], all[s].filter(function (b) { return 2 * roadKm(start, b) <= upper + 1e-6; }));
    }
    if (transitions(exact) <= limit) return {lists: exact, exact: true};
    for (s = 0; s < all.length; s++) small.push(seeds[s].slice());
    for (i = 0; i < seed.tour.length; i++) {
      t = seed.tour[i].s;
      /* A store with a handful of branches is scarce: each of them is an anchor. */
      anchors = all[t].length <= SEED_BRANCHES ? all[t] : [seed.tour[i].branch];
      for (s = 0; s < all.length; s++) {
        if (s !== t) addNearest(small[s], anchors, all[s]);
      }
    }
    return {lists: small, exact: false};
  }

  function addNearest(out, anchors, list) {
    var i;
    for (i = 0; i < anchors.length; i++) addNew(out, nearest(anchors[i], list, NEAR_ANCHOR));
  }

  /* data is trip-data.json, storeIds the stores on her list. Null when nothing can be routed.
     missing names a store with no branch in the data, so it is never dropped in silence. */
  function planRoute(data, start, storeIds, opts) {
    var ids = [];
    var all = [];
    var missing = [];
    var stops = [];
    var i, id, picked, done, km, full, detour;
    if (!isObj(data) || !isObj(data.stores) || !isPoint(start) || !Array.isArray(storeIds)) return null;
    for (i = 0; i < storeIds.length; i++) {
      id = storeIds[i];
      if (ids.indexOf(id) >= 0 || missing.indexOf(id) >= 0) continue;
      if (has(data.stores, id) && data.stores[id].length) {
        ids.push(id);
        all.push(data.stores[id]);
      } else missing.push(id);
    }
    if (!ids.length) return null;
    picked = candidates(start, all, opts && isNum(opts.maxTransitions) ? opts.maxTransitions : MAX_TRANSITIONS);
    done = closedTour(start, picked.lists);
    full = done.best.length - 1;
    km = done.best[full];
    for (i = 0; i < done.tour.length; i++) {
      detour = km - done.best[full ^ (1 << done.tour[i].s)];
      stops.push({store: ids[done.tour[i].s], branch: done.tour[i].branch, detourKm: Math.max(0, detour)});
    }
    return {km: km, stops: stops, missing: missing, exact: picked.exact, transitions: transitions(picked.lists)};
  }

  /* ---------- Maps links. Never a start point: Maps begins at the phone. ---------- */

  /* iOS 26 and 27 still say OS 18_6, and an installed icon may leave out Version/.
     Null for an iPad that says Macintosh, for Android and for a desktop. */
  function iosVersion(ua) {
    var m = /OS (\d+)_(\d+)/.exec(String(ua || ''));
    return m ? {major: +m[1], minor: +m[2]} : null;
  }

  function appleMultiStop(ua) {
    var v = iosVersion(ua);
    return !!v && (v.major > 18 || (v.major === 18 && v.minor >= 4));
  }

  function isApplePhone(ua, touchPoints) {
    var text = String(ua || '');
    return /iPhone|iPad|iPod/.test(text) || (/Macintosh/.test(text) && touchPoints > 1);
  }

  function coord(p) {
    return encodeURIComponent(p.lat + ',' + p.lon);
  }

  function stopUrl(p, walk, apple) {
    if (apple) return 'https://maps.apple.com/?daddr=' + coord(p) + '&dirflg=' + (walk ? 'w' : 'd');
    return 'https://www.google.com/maps/dir/?api=1&destination=' + coord(p) +
      '&travelmode=' + (walk ? 'walking' : 'driving');
  }

  function appleUrl(points) {
    var url = 'https://maps.apple.com/directions?destination=' + coord(points[points.length - 1]);
    var i;
    for (i = 0; i < points.length - 1; i++) url += '&waypoint=' + coord(points[i]);
    return url + '&mode=driving';
  }

  function googleUrl(points, walk) {
    var url = 'https://www.google.com/maps/dir/?api=1&travelmode=' + (walk ? 'walking' : 'driving') +
      '&destination=' + coord(points[points.length - 1]);
    var way = [];
    var i;
    for (i = 0; i < points.length - 1; i++) way.push(points[i].lat + ',' + points[i].lon);
    return way.length ? url + '&waypoints=' + encodeURIComponent(way.join('|')) : url;
  }

  /* Google on a phone keeps 3 points between, so 4 stops a link. The rest get a second link. */
  function googleLinks(points, walk) {
    var out = [];
    var i, part, last;
    if (points.length <= 4) return [{label: 'Google Maps', url: googleUrl(points, walk)}];
    for (i = 0; i < points.length; i += 4) {
      part = points.slice(i, i + 4);
      last = i + part.length;
      out.push({
        label: (out.length + 1) + '. del poti (' + (i + 1) + (last > i + 1 ? '–' + last : '') + ')',
        url: googleUrl(part, walk)
      });
    }
    return out;
  }

  /* points are the stops in order. apple is null when one Apple link cannot carry the whole trip:
     an old or unknown iOS, or several stops on foot (guess: not tried on iOS 26 or 27). */
  function mapsLinks(points, opts) {
    var walk = !!(opts && opts.walk);
    var phone = isApplePhone(opts && opts.ua, (opts && opts.touchPoints) || 0);
    var apple = null;
    var each = [];
    var i;
    if (!points || !points.length) return {apple: null, google: [], stops: []};
    if (phone && !walk && appleMultiStop(opts.ua)) apple = appleUrl(points);
    else if (phone && points.length === 1) apple = stopUrl(points[0], walk, true);
    for (i = 0; i < points.length; i++) each.push(stopUrl(points[i], walk, phone));
    return {apple: apple, google: googleLinks(points, walk), stops: each};
  }

  /* ---------- Fuel, and what this phone remembers ---------- */

  function fuelCents(km, fuel) {
    if (fuel.walk === true) return 0;
    return Math.round(km * (fuel.l100 / 100) * fuel.eurPerL * 100);
  }

  /* "6,5" or "6.5". Null for anything else, and for a number outside the range. */
  function readNumber(text, min, max) {
    var clean = String(text === null || text === undefined ? '' : text).replace(/^\s+|\s+$/g, '');
    var n;
    if (!/^\d{1,3}(?:[.,]\d{1,3})?$/.test(clean)) return null;
    n = parseFloat(clean.replace(',', '.'));
    return n >= min && n <= max ? n : null;
  }

  function within(n, min, max) {
    return isNum(n) && n >= min && n <= max;
  }

  /* t/fuel.json, or null when it is broken or too old. A price outside the range is left out. */
  function acceptFuel(doc, now) {
    var prices = {};
    var found = false;
    var type, age;
    if (!isObj(doc) || doc.v !== 1 || !isObj(doc.prices)) return null;
    if (typeof doc.date !== 'string' || !DAY.test(doc.date)) return null;
    age = (now - Date.parse(doc.date + 'T00:00:00Z')) / 86400000;
    if (!(age < FUEL_KEEP_DAYS + 1)) return null;
    for (type in FUEL_NAMES) {
      if (has(FUEL_NAMES, type) && within(doc.prices[type], EUR_MIN, EUR_MAX)) {
        prices[type] = doc.prices[type];
        found = true;
      }
    }
    return found ? {date: doc.date, prices: prices, old: age >= 2} : null;
  }

  /* What this phone saved plus today's prices: the euros a litre costs, and where they are from.
     from: 'own' she typed it, 'live' goriva.si, 'guess' neither. */
  function fuelNow(saved, live) {
    var out = {l100: saved.l100, walk: saved.walk, fuelType: saved.fuelType, eurPerL: DEFAULT_EUR_L, from: 'guess'};
    if (saved.customEurPerL !== null) {
      out.eurPerL = saved.customEurPerL;
      out.from = 'own';
    } else if (live && has(live.prices, saved.fuelType)) {
      out.eurPerL = live.prices[saved.fuelType];
      out.from = 'live';
    }
    return out;
  }

  function freshState() {
    return {
      v: 1, loc: null, fuel: {l100: DEFAULT_L100, fuelType: '95', customEurPerL: null, walk: false},
      fuelPromptState: 'unset', fuelPromptedAt: null, fuelSkipCount: 0
    };
  }

  /* Saved text to a state that can be trusted. Broken text starts over. */
  function parseState(text, now) {
    var state = freshState();
    var raw, fuel, ask, count;
    if (typeof text !== 'string' || !text) return state;
    try {
      raw = JSON.parse(text);
    } catch (err) {
      return state;
    }
    if (!isObj(raw) || raw.v !== 1) return state;
    if (isPoint(raw.loc) && isNum(raw.loc.ts)) {
      state.loc = {mode: 'gps', lat: raw.loc.lat, lon: raw.loc.lon, ts: raw.loc.ts};
    }
    fuel = isObj(raw.fuel) ? raw.fuel : {};
    if (within(fuel.l100, L100_MIN, L100_MAX)) state.fuel.l100 = fuel.l100;
    if (has(FUEL_NAMES, fuel.fuelType)) state.fuel.fuelType = fuel.fuelType;
    if (within(fuel.customEurPerL, EUR_MIN, EUR_MAX)) state.fuel.customEurPerL = fuel.customEurPerL;
    /* Before 27 Dec 2026 eurPerL was always saved. Only a number other than the old 1,50 was typed. */
    else if (within(fuel.eurPerL, EUR_MIN, EUR_MAX) && fuel.eurPerL !== 1.5) state.fuel.customEurPerL = fuel.eurPerL;
    state.fuel.walk = fuel.walk === true;
    ask = raw.fuelPromptState;
    if (ask !== 'unset' && ask !== 'saved' && ask !== 'muted') ask = 'skipped';
    /* "saved" with no usable number behind it was never answered. */
    if (ask === 'saved' && !state.fuel.walk && !within(fuel.l100, L100_MIN, L100_MAX)) ask = 'skipped';
    state.fuelPromptState = ask;
    count = raw.fuelSkipCount;
    state.fuelSkipCount = isNum(count) && count >= 0 ? Math.floor(count) : 0;
    if (ask === 'skipped') {
      if (state.fuelSkipCount < 1) state.fuelSkipCount = 1;
      state.fuelPromptedAt = isNum(raw.fuelPromptedAt) && raw.fuelPromptedAt <= now ? raw.fuelPromptedAt : now;
    }
    return state;
  }

  /* Set while the phone refuses to store, so a repaint does not ask about fuel again. */
  var memory = null;

  function forget() {
    memory = null;
  }

  /* 'none', 'fresh' or 'stale'. A time ahead of the clock is not trusted. */
  function gpsState(loc, now) {
    var age;
    if (!isPoint(loc) || !isNum(loc.ts)) return 'none';
    age = now - loc.ts;
    return age >= 0 && age <= GPS_FRESH_MS ? 'fresh' : 'stale';
  }

  /* clock returns ms. The fuel question: prompt() when the sheet shows a route, dismiss() on
     Preskoči, Ne, a Maps link or closing, save() on Shrani, mute() on Ne sprašuj več. */
  function open(storage, clock) {
    var asking = null;
    var state, text;

    function now() {
      return typeof clock === 'function' ? clock() : Date.now();
    }

    function persist() {
      var out = JSON.stringify(state);
      try {
        storage.setItem(KEY, out);
        memory = null;
      } catch (err) {
        memory = out;
      }
    }

    text = memory;
    if (text === null) {
      try {
        text = storage.getItem(KEY);
      } catch (err) {
        text = null;
      }
    }
    state = parseState(text, now());
    /* A repaired time is kept, or the three days would start again at every opening. */
    if (typeof text === 'string' && text && text !== JSON.stringify(state)) persist();

    function prompt() {
      var t = now();
      if (asking) return asking;
      if (state.fuelPromptState === 'unset') {
        asking = {kind: 'first', showMute: false};
        return asking;
      }
      if (state.fuelPromptState !== 'skipped') return null;
      if (!isNum(state.fuelPromptedAt) || state.fuelPromptedAt > t) {
        state.fuelPromptedAt = t;
        persist();
        return null;
      }
      if (t - state.fuelPromptedAt < ASK_AGAIN_MS) return null;
      /* Stamped when shown, so ignoring it also buys three quiet days. */
      asking = {kind: 'reminder', showMute: state.fuelSkipCount >= MUTE_AFTER};
      state.fuelSkipCount += 1;
      state.fuelPromptedAt = t;
      persist();
      return asking;
    }

    function dismiss() {
      if (asking && asking.kind === 'first') {
        state.fuelPromptState = 'skipped';
        state.fuelSkipCount = 1;
        state.fuelPromptedAt = now();
        persist();
      } else if (asking && asking.kind === 'reminder') {
        state.fuelPromptedAt = now();
        persist();
      }
      asking = null;
    }

    function mute() {
      state.fuelPromptState = 'muted';
      asking = null;
      persist();
    }

    /* '95' or 'dizel' drives on today's price for it. Back from walking to the same fuel
       keeps a price she typed. 'walk' is also the answer to the fuel question; a fuel is not. */
    function pick(type) {
      var fuel = state.fuel;
      if (type === 'walk') return save({walk: true}).ok;
      if (!has(FUEL_NAMES, type)) return false;
      if (!fuel.walk || fuel.fuelType !== type) fuel.customEurPerL = null;
      fuel.walk = false;
      fuel.fuelType = type;
      persist();
      return true;
    }

    /* input is {l100, eurPerL, walk} as typed. No eurPerL keeps the price in use, and an
       empty one goes back to today's price. */
    function save(input) {
      var l100, eur;
      if (input && input.walk === true) {
        state.fuel.walk = true;
      } else {
        l100 = readNumber(input && input.l100, L100_MIN, L100_MAX);
        if (l100 === null) return {ok: false, field: 'l100', hint: L100_HINT};
        eur = state.fuel.customEurPerL;
        if (input.eurPerL !== null && input.eurPerL !== undefined) {
          eur = null;
          if (/\S/.test(String(input.eurPerL))) {
            eur = readNumber(input.eurPerL, EUR_MIN, EUR_MAX);
            if (eur === null) return {ok: false, field: 'eurPerL', hint: EUR_HINT};
          }
        }
        state.fuel = {l100: l100, fuelType: state.fuel.fuelType, customEurPerL: eur, walk: false};
      }
      state.fuelPromptState = 'saved';
      asking = null;
      persist();
      return {ok: true};
    }

    function setLocation(p) {
      if (!isPoint(p)) return false;
      state.loc = {mode: 'gps', lat: p.lat, lon: p.lon, ts: now()};
      persist();
      return true;
    }

    return {
      state: function () { return JSON.parse(JSON.stringify(state)); },
      gps: function () { return gpsState(state.loc, now()); },
      setLocation: setLocation,
      prompt: prompt,
      dismiss: dismiss,
      mute: mute,
      pick: pick,
      save: save
    };
  }

  /* ---------- Closed days ---------- */

  function dateOf(iso) {
    var p = String(iso).split('-');
    return new Date(Date.UTC(+p[0], +p[1] - 1, +p[2]));
  }

  /* The store's own row, then a holiday, then a plain Sunday. A Sunday is closed with no file at all. */
  function closedToday(doc, storeId, todayIso) {
    var row = null;
    var rows = isObj(doc) && Array.isArray(doc.stores) ? doc.stores : [];
    var days = isObj(doc) && isObj(doc.holidays) && Array.isArray(doc.holidays.days) ? doc.holidays.days : [];
    var i;
    for (i = 0; i < rows.length; i++) {
      if (rows[i] && rows[i].store === storeId && rows[i].date === todayIso) row = rows[i];
    }
    if (row && row.closed === true) return true;
    if (row && (row.closed === false || row.open_until)) return false;
    if (isObj(doc) && isObj(doc.law) && doc.law.closed_sundays_and_holidays === true) {
      for (i = 0; i < days.length; i++) if (days[i] && days[i].date === todayIso) return true;
    }
    return dateOf(todayIso).getUTCDay() === 0;
  }

  /* ---------- Savings that hold today ---------- */

  function shortDate(d) {
    return d.getUTCDate() + '.' + (d.getUTCMonth() + 1) + '.';
  }

  function pad(n) {
    return (n < 10 ? '0' : '') + n;
  }

  function isoOf(d) {
    return d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate());
  }

  function addDays(d, n) {
    return new Date(d.getTime() + n * 86400000);
  }

  /* Day before the next named drop after start. Monday is 0 in DAY_NAME, Sunday is 0 in getUTCDay.
     Twin of page/compare.js stockHideAfter, for when compare.js is not loaded. */
  function stockHideAfter(startIso, storeDays) {
    var drops = {};
    var found = false;
    var start, i, name, index, cursor;
    if (!DAY.test(startIso) || !Array.isArray(storeDays) || !storeDays.length) return null;
    start = dateOf(startIso);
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

  /* The last day of a stock-out line. compare.js may still be loading, or may have failed. */
  function hideAfter(start, days, use) {
    var startIso = typeof use.page.isoOf === 'function' ? use.page.isoOf(start) : isoOf(start);
    if (use.compare && typeof use.compare.stockHideAfter === 'function') {
      return use.compare.stockHideAfter(startIso, days);
    }
    return stockHideAfter(startIso, days);
  }

  /* Is a line's own printed date good today? days are the store's leaflet days, for a stock-out.
     hint is "od 18.12." or "do 19.12." when it is not. An impossible date is never good. */
  function dateCheck(when, todayIso, days, use) {
    var today, span, hide;
    if (!when) return {ok: true, hint: ''};
    try {
      today = dateOf(todayIso);
      span = use.page.readSpan('x ' + when, today, null, null);
      if (!span || (!span.from && !span.to)) return {ok: false, hint: ''};
      if (span.from && today < span.from) return {ok: false, hint: 'od ' + shortDate(span.from)};
      if (span.to && today > span.to) return {ok: false, hint: 'do ' + shortDate(span.to)};
      if (STOCK_OUT.test(when)) {
        hide = span.from ? hideAfter(span.from, days, use) : null;
        if (!hide || todayIso > hide) return {ok: false, hint: hide ? 'do ' + shortDate(dateOf(hide)) : ''};
      }
      return {ok: true, hint: ''};
    } catch (err) {
      return {ok: false, hint: ''};
    }
  }

  /* One gate for her line and for the line it is compared with.
     state: 'ok', 'date' (not today) or 'unknown' (no price that can be added up). */
  function lineCheck(line, days, todayIso, use) {
    var parsed = use.price.parse(line);
    var date, cents;
    if (!parsed) return {state: 'unknown', parsed: null, cents: null, hint: ''};
    date = dateCheck(parsed.when, todayIso, days, use);
    if (!date.ok) return {state: 'date', parsed: parsed, cents: null, hint: date.hint};
    cents = use.price.summable(parsed);
    /* A deal for some shops only: the map does not know which branch is an INTERSPAR. */
    if (cents === null || parsed.only || parsed.who === 'voucher' || PER_KG.test(line)) {
      return {state: 'unknown', parsed: parsed, cents: null, hint: ''};
    }
    return {state: 'ok', parsed: parsed, cents: cents, hint: ''};
  }

  function helpers(ctx) {
    return {
      price: ctx.price || root.KinDealsPrice,
      page: ctx.page || root.KinDealsPage,
      compare: ctx.compare || root.KinDealsCompare
    };
  }

  /* 'ready' only when compare.js can really be asked. */
  function compareStateOf(ctx, use) {
    var c = use.compare;
    if (ctx.compareState !== 'ready') return ctx.compareState === 'pending' ? 'pending' : 'failed';
    if (!c || typeof c.doc !== 'function' || typeof c.forDeal !== 'function' ||
        typeof c.activeShelf !== 'function' || typeof c.packRelation !== 'function' ||
        typeof c.isValidCandidate !== 'function' || !isObj(c.doc()) || !isObj(c.doc().by_store)) return 'failed';
    return 'ready';
  }

  function lineKey(storeId, line) {
    return storeId + '\n' + line;
  }

  /* compare.json lists the cheaper line under the dearer one. This turns it around:
     for a line on her list, the dearer lines elsewhere that name it. */
  function dearerIndex(doc, wanted) {
    var index = {};
    var pool = Array.isArray(doc.pool) ? doc.pool : [];
    var storeId, line, entry, list, i, cand, key;
    for (storeId in doc.by_store) {
      if (!has(doc.by_store, storeId) || !isObj(doc.by_store[storeId])) continue;
      for (line in doc.by_store[storeId]) {
        if (!has(doc.by_store[storeId], line)) continue;
        entry = doc.by_store[storeId][line];
        list = entry && Array.isArray(entry.exact) ? entry.exact : [];
        for (i = 0; i < list.length; i++) {
          cand = typeof list[i] === 'number' ? pool[list[i]] : list[i];
          if (!cand) continue;
          key = lineKey(cand.store, cand.line);
          if (!has(wanted, key)) continue;
          if (!has(index, key)) index[key] = [];
          index[key].push({store: storeId, line: line, entry: entry, cand: cand});
        }
      }
    }
    return index;
  }

  /* The dearer line to compare with: a store on her list first, then the lowest price. */
  function dearerElsewhere(rows, cents, onList, ctx, opts, use) {
    var best = null;
    var i, row, store, check, gain, listed;
    for (i = 0; i < rows.length; i++) {
      row = rows[i];
      store = ctx.storeById(row.store);
      if (!store || ctx.isOpen(store) !== true) continue;
      if (typeof store.stateEnd === 'string' && (!DAY.test(store.stateEnd) || store.stateEnd < ctx.today)) continue;
      if (!use.compare.isValidCandidate(row.cand, row.store, opts)) continue;
      if (use.compare.packRelation(row.cand, row.entry) !== 'same') continue;
      check = lineCheck(row.line, store.days, ctx.today, use);
      if (check.state !== 'ok') continue;
      gain = check.cents - cents;
      if (!(gain > 0)) continue;
      listed = has(onList, row.store);
      if (!best || (listed && !best.listed) || (listed === best.listed && gain < best.cents)) {
        best = {tier: 1, kind: 'flyer', ref: row.store, refName: store.name || row.store, cents: gain, listed: listed};
      }
    }
    return best;
  }

  function emptyStore() {
    return {tier1Cents: 0, tier2OnlyCents: 0, cents: 0, unknownCount: 0, notTodayCount: 0, cheaperElsewhereCount: 0};
  }

  /* What one good line saves: null, 'cheaper' when it costs less elsewhere, or a row. */
  function lineSaving(storeId, line, check, dearer, onList, ctx, opts, use) {
    var entry, found, shelf, hit, was;
    if (dearer) {
      found = use.compare.forDeal(storeId, line, opts);
      if (found && found.exact) return 'cheaper';
      entry = use.compare.doc().by_store[storeId];
      entry = entry && has(entry, line) ? entry[line] : null;
      shelf = entry ? use.compare.activeShelf(entry, storeId, ctx.today) : null;
      if (shelf && (shelf.rel !== 'same' || !isNum(entry.price_cents))) shelf = null;
      if (shelf && shelf.shelf.cents < entry.price_cents) return 'cheaper';
      hit = has(dearer, lineKey(storeId, line)) ?
        dearerElsewhere(dearer[lineKey(storeId, line)], check.cents, onList, ctx, opts, use) : null;
      if (hit) return hit;
      if (shelf && shelf.shelf.cents > entry.price_cents) {
        return {
          tier: 1, kind: 'shelf', ref: shelf.shelf.store, refName: shelf.shelf.name,
          cents: shelf.shelf.cents - entry.price_cents
        };
      }
    }
    was = check.parsed.was ? use.price.cents(check.parsed.was) - use.price.cents(check.parsed.now) : 0;
    return was > 0 ? {tier: 2, kind: 'leaflet', ref: storeId, refName: '', cents: was} : null;
  }

  /* groups is picks.list(): [{storeId, lines: [{line}]}], open stores only. One piece of each.
     ctx: today, compareState, storeById, isOpen, and price/page/compare when not on the page.
     Each line counts once: a comparison (tier 1), or else the leaflet's own old price (tier 2). */
  function savings(groups, ctx) {
    var use = helpers(ctx);
    var state = compareStateOf(ctx, use);
    var opts = {today: ctx.today, storeById: ctx.storeById, isOpen: ctx.isOpen};
    var out = emptyStore();
    var onList = {};
    var wanted = {};
    var dearer = null;
    var i, j, id, store, mine, line, check, got, counter;
    out.compareState = state;
    out.perStore = {};
    out.lines = [];
    out.notToday = [];
    for (i = 0; i < groups.length; i++) {
      onList[groups[i].storeId] = true;
      for (j = 0; j < groups[i].lines.length; j++) {
        wanted[lineKey(groups[i].storeId, groups[i].lines[j].line)] = true;
      }
    }
    if (state === 'ready') dearer = dearerIndex(use.compare.doc(), wanted);
    for (i = 0; i < groups.length; i++) {
      id = groups[i].storeId;
      store = ctx.storeById(id);
      mine = out.perStore[id] = emptyStore();
      for (j = 0; j < groups[i].lines.length; j++) {
        line = groups[i].lines[j].line;
        counter = '';
        got = null;
        check = null;
        try {
          check = lineCheck(line, store && store.days, ctx.today, use);
          if (check.state === 'ok') got = lineSaving(id, line, check, dearer, onList, ctx, opts, use);
        } catch (err) {
          got = null;
        }
        if (check && check.state === 'date') {
          counter = 'notTodayCount';
          out.notToday.push({store: id, line: line, hint: check.hint});
        } else if (got === 'cheaper') counter = 'cheaperElsewhereCount';
        else if (!got) counter = 'unknownCount';
        if (counter) {
          mine[counter] += 1;
          out[counter] += 1;
          continue;
        }
        counter = got.tier === 1 ? 'tier1Cents' : 'tier2OnlyCents';
        mine[counter] += got.cents;
        out[counter] += got.cents;
        mine.cents += got.cents;
        out.lines.push({store: id, line: line, tier: got.tier, kind: got.kind, ref: got.ref, refName: got.refName, cents: got.cents});
      }
    }
    delete out.cents;
    out.disjointTotalCents = out.tier1Cents + out.tier2OnlyCents;
    return out;
  }

  /* ---------- Ali se splača? ---------- */

  function euro(cents) {
    var whole = Math.floor(cents / 100);
    var frac = cents % 100;
    return whole + ',' + (frac < 10 ? '0' : '') + frac + '\u00a0€';
  }

  function kmText(km) {
    return '~' + km.toFixed(1).replace('.', ',') + ' km';
  }

  /* 1 trgovina, 2 trgovini, 3 trgovine, 5 trgovin. */
  function plural(n, forms) {
    var tail = n % 100;
    if (tail === 1) return forms[0];
    if (tail === 2) return forms[1];
    if (tail === 3 || tail === 4) return forms[2];
    return forms[3];
  }

  function notTodayText(list) {
    var n = list.length;
    var text;
    if (!n) return '';
    text = n + ' ' + plural(n, ['izdelek danes ne velja', 'izdelka danes ne veljata',
      'izdelki danes ne veljajo', 'izdelkov danes ne velja']);
    return n === 1 && list[0].hint ? text + ' (' + list[0].hint + ')' : text;
  }

  /* What the comparison stands on: "glede na redno ceno v Sparu", "primerjava z letakom (Tuš)". */
  function basisText(lines) {
    var out = [];
    var i, text;
    for (i = 0; i < lines.length; i++) {
      if (lines[i].kind === 'shelf') {
        text = 'glede na redno ceno v ' + (has(IN_STORE, lines[i].ref) ? IN_STORE[lines[i].ref] : lines[i].refName);
      } else if (lines[i].kind === 'flyer') text = 'primerjava z letakom (' + lines[i].refName + ')';
      else continue;
      if (out.indexOf(text) < 0) out.push(text);
    }
    return out.join(', ');
  }

  /* The money only, before anything can take the green away. */
  function moneyVerdict(sums, fuel, km) {
    var all = sums.disjointTotalCents;
    if (sums.tier1Cents > fuel) {
      return {
        kind: 'worth', tone: 'green', title: 'Splača se',
        detail: 'Prihranek ' + euro(sums.tier1Cents) + ' (' + basisText(sums.lines) +
          ') presega celotno gorivo (~' + euro(fuel) + ').'
      };
    }
    if (all > fuel) {
      return {
        kind: 'leaflet', tone: 'leaflet', title: 'Splača se (po letaku)',
        detail: 'Prihranek ' + euro(all) + ' presega celotno gorivo (~' + euro(fuel) + '). Od tega ' +
          euro(sums.tier2OnlyCents) + ' po starih cenah iz letaka in ' + euro(sums.tier1Cents) + ' po primerjavi.'
      };
    }
    if (all > 0) {
      return {
        kind: 'not-worth', tone: 'amber', title: 'Ne splača se samo za ta nakup',
        detail: 'Celotna vožnja (~' + euro(fuel) + ' za ' + kmText(km) + ') stane več kot znani prihranek (' +
          euro(all) + ').'
      };
    }
    return {
      kind: 'unknown', tone: 'muted', title: 'Prihranka ni mogoče oceniti',
      detail: 'Pot ' + kmText(km) + ', gorivo ~' + euro(fuel) + '.'
    };
  }

  /* The bar and the sheet read the same verdict, so they cannot disagree. Short enough for 320 px. */
  function barLabel(v) {
    var n = v.closed.length;
    if (n && n === v.storeCount) return 'Danes zaprto';
    if (n) {
      return n + ' ' + plural(n, ['trgovina zaprta', 'trgovini zaprti', 'trgovine zaprte', 'trgovin zaprtih']);
    }
    if (v.km === null) return 'Navigacija';
    if (v.kind === 'worth' && v.green === true) return kmText(v.km) + ' · Splača se';
    if (v.kind === 'leaflet') return kmText(v.km) + ' · po letaku';
    return kmText(v.km);
  }

  /* input: groups, route (planRoute, or null with no location), savings (savings()), fuel,
     gps ('none', 'fresh', 'stale'), closedDoc, closedState, today, storeById.
     Always the whole trip against the whole saving. kind says which sentence it is:
     closed, no-location, walk, pending, no-compare, check-hours, stale, worth, leaflet, not-worth, unknown. */
  function verdict(input) {
    var sums = input.savings;
    var route = input.route && input.gps !== 'none' ? input.route : null;
    var fuel = input.fuel;
    var out = {
      kind: 'no-location', tone: 'none', green: false, title: 'Navigacija', detail: '', notes: [],
      km: route ? route.km : null, fuelCents: route ? fuelCents(route.km, fuel) : null,
      storeCount: input.groups.length, closed: [], closedNames: [], stops: [], savings: sums
    };
    var hoursKnown = input.closedState === 'ready';
    var i, id, store, money, stop, mine, cost;

    for (i = 0; i < input.groups.length; i++) {
      id = input.groups[i].storeId;
      if (!closedToday(hoursKnown ? input.closedDoc : null, id, input.today)) continue;
      store = input.storeById(id);
      out.closed.push(id);
      out.closedNames.push(store && store.name ? store.name : id);
    }

    if (route) {
      if (fuel.walk === true) {
        money = {kind: 'walk', tone: 'neutral', title: 'Peš / brez stroška goriva · ' + kmText(route.km), detail: ''};
      } else {
        money = moneyVerdict(sums, out.fuelCents, route.km);
        if (sums.compareState === 'pending') {
          money = {kind: 'pending', tone: 'none', title: 'Preverjam primerjavo cen …', detail: ''};
        } else if (sums.compareState !== 'ready') {
          money = {
            kind: 'no-compare', tone: 'neutral', title: 'Primerjava cen trenutno ni na voljo.',
            detail: sums.tier2OnlyCents > 0 ? 'Popust po letaku: ' + euro(sums.tier2OnlyCents) + '.' : ''
          };
        } else if (money.kind === 'worth' || money.kind === 'leaflet') {
          if (!hoursKnown) {
            money = {kind: 'check-hours', tone: 'neutral', title: 'Preveri odpiralni čas (prazniki niso naloženi)', detail: money.detail};
          } else if (input.gps !== 'fresh') {
            money = {kind: 'stale', tone: 'neutral', title: 'Osveži lokacijo', detail: money.detail};
          }
        }
      }
      out.kind = money.kind;
      out.tone = money.tone;
      out.title = money.title;
      out.detail = money.detail;
    }

    if (out.closed.length) {
      out.kind = 'closed';
      out.tone = 'closed';
      out.title = 'Danes zaprto';
      if (out.closed.length < out.storeCount) out.title += ': ' + out.closedNames.join(', ');
      else out.notes.push('Trgovine so danes zaprte — pot načrtuj za naslednji delovni dan');
    } else if (!hoursKnown && out.kind !== 'check-hours') {
      out.notes.push('Preveri odpiralni čas (prazniki niso naloženi)');
    }
    out.green = out.kind === 'worth';
    if (sums.notToday.length) out.notes.push(notTodayText(sums.notToday));

    for (i = 0; route && i < route.stops.length; i++) {
      stop = route.stops[i];
      mine = sums.perStore[stop.store] || emptyStore();
      cost = fuelCents(stop.detourKm, fuel);
      out.stops.push({
        store: stop.store, branch: stop.branch, detourKm: stop.detourKm, detourCents: cost,
        savingCents: mine.cents, closed: out.closed.indexOf(stop.store) >= 0,
        /* Not said of a store with no known saving but an unknown one, or before the prices are compared. */
        costsMore: route.stops.length > 1 && sums.compareState === 'ready' && cost > mine.cents &&
          (mine.cents > 0 || mine.unknownCount === 0)
      });
    }
    out.bar = barLabel(out);
    return out;
  }

  /* ---------- Sticky bottom bar & Pot in gorivo sheet UI (W2.1) ---------- */

  var DATA_TIMEOUT_MS = 8000; /* stall guard for trip-data.json (guess) */
  var GPS_TIMEOUT_MS = 10000; /* geolocation request timeout (guess) */
  var GPS_MAX_AGE_MS = 300000; /* 5 min cached GPS fix (guess) */

  var uiHost = null;
  var mountGen = 0;
  var mounted = false;
  var sheetOpen = false;
  var savedScrollY = 0;
  var scrollLocked = false;
  var dataDoc = null;
  var dataState = 'idle';
  var dataTimer = 0;
  var dataReqSeq = 0;
  var fuelLive = null;
  var gpsBusy = false;
  var gpsError = '';
  var cssFailed = false;
  var bodyPadApplied = false;
  var storeObj = null;
  var settingsOpen = false;
  var settingsDirty = false;
  var settingsSavedNote = false;
  var promptShown = false;
  var renderedPromptKey = '';
  var escHandler = null;
  var vvHandler = null;

  var hostEl = null;
  var barEl = null;
  var barMetaEl = null;
  var barChevEl = null;
  var sheetEl = null;
  var bodyEl = null;
  var statusEl = null;
  var promptEl = null;
  var resultsEl = null;
  var settingsEl = null;
  var settingsToggleEl = null;
  var settingsSummaryEl = null;
  var settingsBodyEl = null;
  var promptPicker = null;
  var setPicker = null;
  var setCarEl = null;
  var setEurNoteEl = null;
  var setL100Input = null;
  var setEurInput = null;
  var setErrEl = null;
  var setOkEl = null;

  function domDoc() {
    return typeof document !== 'undefined' ? document : null;
  }

  function makeEl(tag, cls, text) {
    var d = domDoc();
    var node = d.createElement(tag);
    if (cls) node.className = cls;
    if (text != null) node.textContent = text;
    return node;
  }

  function navSvg() {
    var ns = 'http://www.w3.org/2000/svg';
    var d = domDoc();
    var svg = d.createElementNS(ns, 'svg');
    var path = d.createElementNS(ns, 'path');
    svg.setAttribute('width', '20');
    svg.setAttribute('height', '20');
    svg.setAttribute('style', 'width:20px;height:20px;flex-shrink:0');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '2.1');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    path.setAttribute('d', 'M3 11.2L20.5 3.5L12.8 21L10.6 13.4L3 11.2Z');
    svg.appendChild(path);
    return svg;
  }

  function isMineActive() {
    return !!(mounted && root.KinDealsMine && typeof root.KinDealsMine.isOn === 'function' &&
      root.KinDealsMine.isOn() === true);
  }

  function clearDataTimer() {
    if (dataTimer) {
      clearTimeout(dataTimer);
      dataTimer = 0;
    }
  }

  function commaNum(n, digits) {
    return Number(n).toFixed(digits).replace('.', ',');
  }

  function formatDetourKm(km) {
    return '+' + km.toFixed(1).replace('.', ',') + ' km';
  }

  function cheaperText(n) {
    if (!n) return '';
    return n + ' ' + plural(n, [
      'izdelek je drugje cenejši',
      'izdelka sta drugje cenejša',
      'izdelki so drugje cenejši',
      'izdelkov je drugje cenejših'
    ]) + ' — glej »Ceneje v …« na seznamu.';
  }

  function fuelSummary(fuel) {
    if (fuel.walk === true) return 'Peš (0 €)';
    return commaNum(fuel.l100, 1) + ' l/100 km · ' + litreText(fuel.eurPerL);
  }

  function litreText(eur) {
    return commaNum(eur, 2) + '\u00a0€/l';
  }

  function dayText(iso) {
    var p = iso.split('-');
    return (+p[2]) + '.\u00a0' + (+p[1]) + '.';
  }

  /* "Bencin 95 · 1,53 €/l (goriva.si)". An older price says its day. */
  function fuelSource(fuel) {
    var from = '(ocena)';
    if (fuel.walk === true) return 'Peš · 0 €';
    if (fuel.from === 'own') from = '(tvoja cena)';
    else if (fuel.from === 'live') from = '(goriva.si' + (fuelLive.old ? ', ' + dayText(fuelLive.date) : '') + ')';
    return FUEL_NAMES[fuel.fuelType] + ' · ' + litreText(fuel.eurPerL) + ' ' + from;
  }

  /* Bencin 95, Dizel, Peš: one tap, and the route is counted again at once. */
  function buildPicker(onPick) {
    var node = makeEl('div');
    var row = makeEl('div', 'trip-fuel-types');
    var note = makeEl('p', 'trip-fuel-note');
    var types = ['95', 'dizel', 'walk'];
    var buttons = [];
    function add(type) {
      var btn = makeEl('button', 'trip-fuel-type');
      var price = makeEl('span', 'trip-fuel-price');
      btn.type = 'button';
      btn.setAttribute('data-fuel', type);
      btn.appendChild(makeEl('span', '', type === 'walk' ? 'Peš' : FUEL_NAMES[type]));
      btn.appendChild(price);
      btn.addEventListener('click', function () {
        storeObj.pick(type);
        onPick();
        render();
      });
      row.appendChild(btn);
      buttons.push({type: type, btn: btn, price: price});
    }
    row.setAttribute('role', 'group');
    row.setAttribute('aria-label', 'Gorivo');
    types.forEach(add);
    node.appendChild(row);
    node.appendChild(note);
    return {
      el: node,
      sync: function (fuel) {
        buttons.forEach(function (b) {
          var on = b.type === (fuel.walk ? 'walk' : fuel.fuelType);
          b.btn.className = on ? 'trip-fuel-type is-active' : 'trip-fuel-type';
          b.btn.setAttribute('aria-pressed', on ? 'true' : 'false');
          b.price.textContent = b.type === 'walk' ? '0\u00a0€' :
            litreText(fuelNow({customEurPerL: null, fuelType: b.type}, fuelLive).eurPerL);
        });
        note.textContent = fuelSource(fuel);
      }
    };
  }

  function activeGroups() {
    var raw, out, i, store;
    if (!uiHost || typeof uiHost.tick !== 'function') return [];
    raw = uiHost.tick().list();
    out = [];
    for (i = 0; i < raw.length; i++) {
      store = uiHost.byId ? uiHost.byId(raw[i].storeId) : null;
      if (!store) store = {id: raw[i].storeId, name: raw[i].storeId};
      if (uiHost.dealsOpen && !uiHost.dealsOpen(store)) continue;
      if (raw[i].lines && raw[i].lines.length) out.push(raw[i]);
    }
    return out;
  }

  function storeNameOf(id) {
    var s = uiHost && uiHost.byId ? uiHost.byId(id) : null;
    return s && s.name ? s.name : id;
  }

  function lockScroll() {
    var d = domDoc();
    if (scrollLocked || !d || !d.body) return;
    savedScrollY = (typeof window !== 'undefined' && (window.scrollY || window.pageYOffset)) || 0;
    scrollLocked = true;
    d.body.style.position = 'fixed';
    d.body.style.top = (-savedScrollY) + 'px';
    d.body.style.left = '0';
    d.body.style.right = '0';
    d.body.style.width = '100%';
  }

  function unlockScroll() {
    var d = domDoc();
    if (!scrollLocked || !d || !d.body) return;
    scrollLocked = false;
    d.body.style.position = '';
    d.body.style.top = '';
    d.body.style.left = '';
    d.body.style.right = '';
    d.body.style.width = '';
    if (typeof window !== 'undefined' && typeof window.scrollTo === 'function') {
      window.scrollTo(0, savedScrollY);
    }
  }

  function syncViewportPad() {
    var vv, kb;
    if (!sheetOpen || !bodyEl || typeof window === 'undefined' || !window.visualViewport) return;
    vv = window.visualViewport;
    kb = Math.max(0, (window.innerHeight || 0) - vv.height - (vv.offsetTop || 0));
    bodyEl.style.paddingBottom = kb > 0 ? (28 + Math.round(kb)) + 'px' : '';
  }

  function detachSheetListeners() {
    var d = domDoc();
    if (escHandler && d && d.removeEventListener) {
      d.removeEventListener('keydown', escHandler);
    }
    escHandler = null;
    if (vvHandler && typeof window !== 'undefined' && window.visualViewport &&
        window.visualViewport.removeEventListener) {
      window.visualViewport.removeEventListener('resize', vvHandler);
      window.visualViewport.removeEventListener('scroll', vvHandler);
    }
    vvHandler = null;
    if (bodyEl) bodyEl.style.paddingBottom = '';
  }

  function attachSheetListeners() {
    var d = domDoc();
    detachSheetListeners();
    if (d && d.addEventListener) {
      escHandler = function (ev) {
        if (ev && (ev.key === 'Escape' || ev.keyCode === 27)) closeSheet();
      };
      d.addEventListener('keydown', escHandler);
    }
    if (typeof window !== 'undefined' && window.visualViewport && window.visualViewport.addEventListener) {
      vvHandler = function () { syncViewportPad(); };
      window.visualViewport.addEventListener('resize', vvHandler);
      window.visualViewport.addEventListener('scroll', vvHandler);
      syncViewportPad();
    }
  }

  function openSheet() {
    try {
      if (!mounted || sheetOpen || !sheetEl || !barEl) return;
      sheetOpen = true;
      barEl.hidden = true;
      if (cssFailed) barEl.style.display = 'none';
      barEl.setAttribute('aria-expanded', 'true');
      sheetEl.hidden = false;
      lockScroll();
      attachSheetListeners();
      if (dataState === 'idle' || dataState === 'failed') loadData();
      render();
      maybeAutoGps();
    } catch (err) {}
  }

  function closeSheet() {
    try {
      if (!sheetOpen) return;
      sheetOpen = false;
      settingsOpen = false;
      settingsSavedNote = false;
      if (promptShown && storeObj) {
        promptShown = false;
        storeObj.dismiss();
        renderedPromptKey = '';
        if (promptEl) promptEl.textContent = '';
      }
      detachSheetListeners();
      if (sheetEl) sheetEl.hidden = true;
      if (barEl) {
        barEl.hidden = false;
        if (cssFailed) barEl.style.display = 'flex';
        barEl.setAttribute('aria-expanded', 'false');
      }
      unlockScroll();
      if (mounted) render();
    } catch (err) {}
  }

  function onMapsTap() {
    try {
      if (promptShown && storeObj) {
        promptShown = false;
        storeObj.dismiss();
        renderedPromptKey = '';
        if (promptEl) promptEl.textContent = '';
      }
    } catch (err) {}
  }

  function loadData() {
    try {
      var gen = mountGen;
      var seq = ++dataReqSeq;
      var req;
      clearDataTimer();
      if (dataDoc) {
        dataState = 'ready';
        render();
        return;
      }
      if (!uiHost || typeof uiHost.loadTripData !== 'function') {
        dataState = 'failed';
        render();
        return;
      }
      dataState = 'loading';
      render();
      dataTimer = setTimeout(function () {
        try {
          dataTimer = 0;
          if (seq !== dataReqSeq || gen !== mountGen || !isMineActive()) return;
          if (!dataDoc && dataState === 'loading') {
            dataState = 'failed';
            render();
          }
        } catch (err) {}
      }, DATA_TIMEOUT_MS);
      try {
        req = uiHost.loadTripData();
      } catch (err) {
        req = null;
      }
      if (!req || typeof req.then !== 'function') {
        clearDataTimer();
        if (!dataDoc) dataState = 'failed';
        render();
        return;
      }
      req.then(function (raw) {
        var accepted;
        try {
          if (seq !== dataReqSeq || gen !== mountGen || !isMineActive()) return;
          clearDataTimer();
          accepted = acceptData(raw);
          if (accepted) {
            dataDoc = accepted;
            dataState = 'ready';
          } else if (!dataDoc) {
            dataState = 'failed';
          }
          render();
        } catch (err) {}
      }, function () {
        try {
          if (seq !== dataReqSeq || gen !== mountGen || !isMineActive()) return;
          clearDataTimer();
          if (!dataDoc) dataState = 'failed';
          render();
        } catch (err) {}
      });
    } catch (err) {}
  }

  /* Today's fuel prices. The route never waits for them: a late file only counts it again. */
  function loadFuel() {
    var gen = mountGen;
    try {
      if (!uiHost || typeof uiHost.loadFuelPrices !== 'function') return;
      uiHost.loadFuelPrices().then(function (raw) {
        var accepted = acceptFuel(raw, Date.now());
        if (!accepted) return;
        fuelLive = accepted;
        if (gen === mountGen) refresh();
      }).then(null, function () {});
    } catch (err) {}
  }

  function requestGps(silent) {
    try {
      var gen = mountGen;
      var geo = typeof navigator !== 'undefined' ? navigator.geolocation : null;
      if (!geo || typeof geo.getCurrentPosition !== 'function') {
        if (!silent) {
          gpsBusy = false;
          gpsError = 'unavailable';
          render();
        }
        return;
      }
      if (!silent) {
        gpsBusy = true;
        gpsError = '';
        render();
      }
      geo.getCurrentPosition(function (pos) {
        try {
          if (gen !== mountGen || !isMineActive()) return;
          gpsBusy = false;
          gpsError = '';
          if (pos && pos.coords && storeObj) {
            storeObj.setLocation({lat: pos.coords.latitude, lon: pos.coords.longitude});
          }
          render();
        } catch (err) {}
      }, function (err) {
        try {
          if (gen !== mountGen || !isMineActive()) return;
          gpsBusy = false;
          if (!silent) {
            if (err && err.code === 1) gpsError = 'denied';
            else if (err && err.code === 3) gpsError = 'timeout';
            else gpsError = 'unavailable';
            render();
          }
        } catch (err2) {}
      }, {timeout: GPS_TIMEOUT_MS, maximumAge: GPS_MAX_AGE_MS, enableHighAccuracy: false});
    } catch (err) {
      try {
        if (!silent) {
          gpsBusy = false;
          gpsError = 'unavailable';
          render();
        }
      } catch (err2) {}
    }
  }

  /* The phone already allows the location: no tap is needed. A missing place shows that it is
     looked for, an old one is refreshed quietly. Without navigator.permissions the button stays. */
  function maybeAutoGps() {
    try {
      var gen = mountGen;
      var perms = typeof navigator !== 'undefined' ? navigator.permissions : null;
      if (!storeObj || storeObj.gps() === 'fresh') return;
      if (!perms || typeof perms.query !== 'function') return;
      perms.query({name: 'geolocation'}).then(function (status) {
        if (gen !== mountGen || !isMineActive() || gpsBusy) return;
        if (status && status.state === 'granted') requestGps(storeObj.gps() !== 'none');
      }).then(null, function () {});
    } catch (err) {}
  }

  function computeState() {
    var st = storeObj ? storeObj.state() : freshState();
    var gps = storeObj ? storeObj.gps() : 'none';
    var groups = activeGroups();
    var today = uiHost && uiHost.askedDay ? uiHost.askedDay() : '';
    var cState = uiHost && uiHost.compareState ? uiHost.compareState() : 'failed';
    var cDoc = uiHost && uiHost.closedDoc ? uiHost.closedDoc() : null;
    var cDocState = uiHost && uiHost.closedState ? uiHost.closedState() : 'failed';
    var storeIds = [];
    var fuel = fuelNow(st.fuel, fuelLive);
    var i, inSi, route, sums, v;
    for (i = 0; i < groups.length; i++) storeIds.push(groups[i].storeId);
    inSi = !!(dataDoc && st.loc && inSlovenia(st.loc, dataDoc.si_poly));
    route = (dataDoc && st.loc && inSi && storeIds.length) ? planRoute(dataDoc, st.loc, storeIds) : null;
    sums = savings(groups, {
      today: today,
      compareState: cState,
      storeById: uiHost.storeById || uiHost.byId,
      isOpen: uiHost.isOpen || uiHost.dealsOpen,
      page: {
        readSpan: uiHost.readSpan || (root.KinDealsPage && root.KinDealsPage.readSpan),
        isoOf: uiHost.isoOf || (root.KinDealsPage && root.KinDealsPage.isoOf)
      }
    });
    v = verdict({
      groups: groups,
      route: route,
      savings: sums,
      fuel: fuel,
      gps: inSi ? gps : 'none',
      closedDoc: cDoc,
      closedState: cDocState,
      today: today,
      storeById: uiHost.storeById || uiHost.byId
    });
    return {st: st, fuel: fuel, gps: gps, groups: groups, inSi: inSi, route: route, sums: sums, verdict: v};
  }

  function renderBar(v) {
    var label;
    if (!barEl || !barMetaEl || !barChevEl) return;
    label = v.bar;
    if (label === 'Navigacija') {
      barMetaEl.hidden = true;
      barMetaEl.textContent = '';
      barMetaEl.className = 'trip-bar-meta';
      barChevEl.hidden = false;
    } else {
      barMetaEl.hidden = false;
      barMetaEl.textContent = label;
      if (v.kind === 'worth' && v.green === true) barMetaEl.className = 'trip-bar-meta is-green';
      else if (v.kind === 'closed') barMetaEl.className = 'trip-bar-meta is-closed';
      else barMetaEl.className = 'trip-bar-meta';
      barChevEl.hidden = false;
    }
  }

  function renderStatus(snap) {
    var card, btn, tip, row;
    if (!statusEl) return;
    statusEl.textContent = '';
    if (dataState === 'failed') {
      card = makeEl('div', 'trip-card trip-card-soft');
      card.appendChild(makeEl('p', 'trip-card-title', 'Podatkov o trgovinah ni mogoče naložiti'));
      card.appendChild(makeEl('p', 'trip-card-text', 'Preveri internetno povezavo in poskusi znova.'));
      btn = makeEl('button', 'trip-btn-primary trip-mt-12', 'Poskusi znova');
      btn.type = 'button';
      btn.addEventListener('click', loadData);
      card.appendChild(btn);
      statusEl.appendChild(card);
      return;
    }
    if (dataState === 'loading') {
      card = makeEl('div', 'trip-card trip-card-soft');
      card.appendChild(makeEl('p', 'trip-card-text', 'Nalagam podatke o trgovinah …'));
      statusEl.appendChild(card);
      return;
    }
    if (snap.gps === 'none') {
      card = makeEl('div', 'trip-card');
      card.appendChild(makeEl('p', 'trip-card-title', 'Najbližje trgovine in strošek goriva'));
      card.appendChild(makeEl('p', 'trip-card-text', 'Izračunaj najkrajšo pot med izbranimi trgovinami in preveri, ali prihranek pokrije gorivo.'));
      btn = makeEl('button', 'trip-btn-primary trip-mt-12', gpsBusy ? 'Iščem lokacijo …' : 'Uporabi mojo lokacijo');
      btn.type = 'button';
      btn.id = 'trip-gps-btn';
      btn.disabled = gpsBusy;
      btn.addEventListener('click', function () { requestGps(false); });
      card.appendChild(btn);
      if (gpsError) {
        tip = gpsError === 'denied'
          ? 'Dostop do lokacije je zavrnjen. V nastavitvah brskalnika dovoli lokacijo za KinDeals.'
          : (gpsError === 'timeout'
            ? 'Lokacije ni bilo mogoče pridobiti pravočasno. Preveri GPS in poskusi znova.'
            : 'Lokacija trenutno ni na voljo. Preveri nastavitve lokacije na telefonu.');
        card.appendChild(makeEl('p', 'trip-err', tip));
        btn.textContent = gpsBusy ? 'Iščem lokacijo …' : 'Poskusi znova';
      }
      card.appendChild(makeEl('p', 'trip-privacy', 'Lokacija ostane samo na tem telefonu.'));
      statusEl.appendChild(card);
      return;
    }
    if (snap.st.loc && dataDoc && !snap.inSi) {
      card = makeEl('div', 'trip-card trip-card-soft');
      card.appendChild(makeEl('p', 'trip-card-title', 'Lokacija je zunaj Slovenije'));
      card.appendChild(makeEl('p', 'trip-card-text', 'Lokacija je zunaj Slovenije — navigacija deluje za slovenske trgovine.'));
      btn = makeEl('button', 'trip-btn-secondary trip-mt-12', gpsBusy ? 'Iščem lokacijo …' : 'Osveži lokacijo');
      btn.type = 'button';
      btn.disabled = gpsBusy;
      btn.addEventListener('click', function () { requestGps(false); });
      card.appendChild(btn);
      statusEl.appendChild(card);
      return;
    }
    if (snap.gps === 'stale') {
      row = makeEl('div', 'trip-stale-row');
      row.appendChild(makeEl('span', '', 'Lokacija je starejša od 30 min.'));
      btn = makeEl('button', 'trip-btn-secondary trip-btn-small', gpsBusy ? 'Iščem …' : 'Osveži lokacijo');
      btn.type = 'button';
      btn.disabled = gpsBusy;
      btn.addEventListener('click', function () { requestGps(false); });
      row.appendChild(btn);
      statusEl.appendChild(row);
    }
    if (gpsError) {
      card = makeEl('div', 'trip-card trip-card-soft');
      tip = gpsError === 'denied'
        ? 'Dostop do lokacije je zavrnjen. V nastavitvah brskalnika dovoli lokacijo za KinDeals.'
        : (gpsError === 'timeout'
          ? 'Lokacije ni bilo mogoče pridobiti pravočasno. Preveri GPS in poskusi znova.'
          : 'Lokacija trenutno ni na voljo. Preveri nastavitve lokacije na telefonu.');
      card.appendChild(makeEl('p', 'trip-err', tip));
      btn = makeEl('button', 'trip-btn-secondary trip-btn-small trip-mt-12', 'Poskusi znova');
      btn.type = 'button';
      btn.addEventListener('click', function () { requestGps(false); });
      card.appendChild(btn);
      statusEl.appendChild(card);
    }
  }

  /* Prompt DOM is rebuilt only when its mode key changes so active inputs never lose focus. */
  function renderPrompt(snap) {
    var ask = null;
    var key = '';
    var card, field, l100In, errEl, row, saveBtn, skipBtn, yesBtn, noBtn, muteBtn;
    if (!promptEl) return;
    if (sheetOpen && snap.route && snap.inSi && dataState === 'ready' && storeObj) {
      ask = storeObj.prompt();
    }
    if (ask) key = ask.kind + (ask.showMute ? ':1' : ':0');
    if (key === renderedPromptKey) {
      if (promptPicker) promptPicker.sync(snap.fuel);
      return;
    }
    renderedPromptKey = key;
    promptEl.textContent = '';
    promptPicker = null;
    if (!ask) {
      promptShown = false;
      return;
    }
    if (ask.kind === 'first') {
      promptShown = true;
      card = makeEl('div', 'trip-card');
      card.id = 'trip-fuel-prompt';
      card.appendChild(makeEl('p', 'trip-card-title', 'S čim greš v trgovino?'));
      promptPicker = buildPicker(function () { settingsDirty = false; });
      card.appendChild(promptPicker.el);

      field = makeEl('label', 'trip-field trip-mt-12');
      field.appendChild(makeEl('span', 'trip-label', 'Poraba avta (l/100 km)'));
      l100In = makeEl('input', 'trip-input');
      l100In.type = 'text';
      l100In.id = 'trip-l100';
      l100In.setAttribute('inputmode', 'decimal');
      l100In.setAttribute('autocomplete', 'off');
      l100In.value = commaNum(snap.fuel.l100, 1);
      field.appendChild(l100In);
      card.appendChild(field);

      errEl = makeEl('p', 'trip-err');
      errEl.id = 'trip-fuel-err';
      errEl.hidden = true;
      card.appendChild(errEl);

      row = makeEl('div', 'trip-btn-row');
      saveBtn = makeEl('button', 'trip-btn-primary', 'Shrani');
      saveBtn.type = 'button';
      saveBtn.addEventListener('click', function () {
        var res = storeObj.save({l100: l100In.value});
        if (!res.ok) {
          errEl.textContent = res.hint;
          errEl.hidden = false;
          return;
        }
        promptShown = false;
        settingsDirty = false;
        render();
      });
      skipBtn = makeEl('button', 'trip-btn-secondary', 'Preskoči');
      skipBtn.type = 'button';
      skipBtn.addEventListener('click', function () {
        promptShown = false;
        storeObj.dismiss();
        render();
      });
      row.appendChild(saveBtn);
      row.appendChild(skipBtn);
      card.appendChild(row);

      promptPicker.sync(snap.fuel);
      promptEl.appendChild(card);
      return;
    }

    if (ask.kind === 'reminder') {
      promptShown = true;
      card = makeEl('div', 'trip-card trip-card-soft');
      card.id = 'trip-fuel-reminder';
      card.appendChild(makeEl('p', 'trip-card-text', 'Poraba goriva (l/100 km) še ni vpisana. Jo želiš vpisati zdaj?'));
      row = makeEl('div', 'trip-btn-row');
      yesBtn = makeEl('button', 'trip-btn-primary', 'Da');
      yesBtn.type = 'button';
      yesBtn.addEventListener('click', function () {
        promptShown = false;
        storeObj.dismiss();
        settingsOpen = true;
        render();
        if (setL100Input && typeof setL100Input.focus === 'function') {
          try { setL100Input.focus(); } catch (e) {}
        }
      });
      noBtn = makeEl('button', 'trip-btn-secondary', 'Ne');
      noBtn.type = 'button';
      noBtn.addEventListener('click', function () {
        promptShown = false;
        storeObj.dismiss();
        render();
      });
      row.appendChild(yesBtn);
      row.appendChild(noBtn);
      card.appendChild(row);
      if (ask.showMute) {
        muteBtn = makeEl('button', 'trip-btn-ghost', 'Ne sprašuj več');
        muteBtn.type = 'button';
        muteBtn.addEventListener('click', function () {
          promptShown = false;
          storeObj.mute();
          render();
        });
        card.appendChild(muteBtn);
      }
      promptEl.appendChild(card);
    }
  }

  function makeMapsAnchor(url, cls, label, withIcon) {
    var a = makeEl('a', cls);
    var ico;
    a.href = url;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    if (withIcon) {
      ico = makeEl('span', 'trip-go-ico');
      ico.setAttribute('aria-hidden', 'true');
      ico.appendChild(navSvg());
      a.appendChild(ico);
    }
    a.appendChild(makeEl('span', '', label));
    a.addEventListener('click', onMapsTap);
    return a;
  }

  function renderResults(snap) {
    var v = snap.verdict;
    var route = snap.route;
    var box, stats, s1, s2, s3, notesEl, i, points, links, actions, list, li, top, logo, info, stop, sub, subText;
    if (!resultsEl) return;
    resultsEl.textContent = '';
    if (dataState !== 'ready' || snap.gps === 'none' || !snap.inSi) {
      if (v.closed.length) {
        box = makeEl('div', 'trip-verdict is-closed');
        box.appendChild(makeEl('p', 'trip-verdict-title', v.title));
        if (v.notes.length) {
          notesEl = makeEl('ul', 'trip-notes');
          for (i = 0; i < v.notes.length; i++) notesEl.appendChild(makeEl('li', '', v.notes[i]));
          box.appendChild(notesEl);
        }
        resultsEl.appendChild(box);
      }
      return;
    }
    if (!route) {
      box = makeEl('div', 'trip-card trip-card-soft');
      box.appendChild(makeEl('p', 'trip-card-text', 'Za izbrane trgovine ni podatkov o poslovalnicah.'));
      resultsEl.appendChild(box);
      return;
    }

    box = makeEl('div', 'trip-verdict is-' + v.tone);
    box.id = 'trip-verdict';
    box.appendChild(makeEl('p', 'trip-verdict-title', v.title));

    stats = makeEl('div', 'trip-stats');
    s1 = makeEl('div', 'trip-stat');
    s1.appendChild(makeEl('span', 'trip-stat-k', 'Pot (tja in nazaj)'));
    s1.appendChild(makeEl('span', 'trip-stat-v', kmText(v.km)));
    stats.appendChild(s1);

    s2 = makeEl('div', 'trip-stat');
    s2.appendChild(makeEl('span', 'trip-stat-k', 'Gorivo'));
    s2.appendChild(makeEl('span', 'trip-stat-v', snap.fuel.walk ? '0,00\u00a0€' : '~' + euro(v.fuelCents)));
    stats.appendChild(s2);

    if (!snap.fuel.walk && v.savings.compareState === 'ready') {
      s3 = makeEl('div', 'trip-stat');
      s3.appendChild(makeEl('span', 'trip-stat-k', 'Znani prihranek'));
      s3.appendChild(makeEl('span', 'trip-stat-v', v.savings.disjointTotalCents > 0 ? euro(v.savings.disjointTotalCents) : '—'));
      stats.appendChild(s3);
    }
    box.appendChild(stats);

    if (v.detail) box.appendChild(makeEl('p', 'trip-verdict-detail', v.detail));

    notesEl = makeEl('ul', 'trip-notes');
    for (i = 0; i < v.notes.length; i++) notesEl.appendChild(makeEl('li', '', v.notes[i]));
    if (v.savings.cheaperElsewhereCount > 0) {
      notesEl.appendChild(makeEl('li', '', cheaperText(v.savings.cheaperElsewhereCount)));
    }
    if (route.missing && route.missing.length) {
      notesEl.appendChild(makeEl('li', '', 'Brez podatkov o poslovalnici: ' + route.missing.map(storeNameOf).join(', ') + '.'));
    }
    if (notesEl.childNodes.length) box.appendChild(notesEl);

    box.appendChild(makeEl('p', 'trip-footnote', 'Ocena po cesti · ocena za 1 kos vsakega izdelka'));
    resultsEl.appendChild(box);

    points = [];
    for (i = 0; i < v.stops.length; i++) points.push(v.stops[i].branch);
    links = mapsLinks(points, {
      walk: snap.fuel.walk === true,
      ua: typeof navigator !== 'undefined' ? navigator.userAgent : '',
      touchPoints: typeof navigator !== 'undefined' ? (navigator.maxTouchPoints || 0) : 0
    });

    actions = makeEl('div', 'trip-actions');
    if (links.apple) {
      actions.appendChild(makeMapsAnchor(links.apple, 'trip-go-primary', 'Odpri pot', true));
      for (i = 0; i < links.google.length; i++) {
        actions.appendChild(makeMapsAnchor(
          links.google[i].url,
          'trip-go-secondary',
          links.google.length > 1 ? 'Google Maps · ' + links.google[i].label : 'Odpri v Google Maps',
          false
        ));
      }
    } else if (links.google.length === 1) {
      actions.appendChild(makeMapsAnchor(links.google[0].url, 'trip-go-primary', 'Odpri pot', true));
    } else {
      for (i = 0; i < links.google.length; i++) {
        actions.appendChild(makeMapsAnchor(
          links.google[i].url,
          i === 0 ? 'trip-go-primary' : 'trip-go-secondary',
          'Odpri pot · ' + links.google[i].label,
          i === 0
        ));
      }
    }
    resultsEl.appendChild(actions);

    resultsEl.appendChild(makeEl('h3', 'trip-sec-head', v.stops.length > 1 ? 'Vrstni red trgovin' : 'Najbližja trgovina'));
    list = makeEl('ol', 'trip-stops');
    for (i = 0; i < v.stops.length; i++) {
      stop = v.stops[i];
      li = makeEl('li', 'trip-stop');
      top = makeEl('div', 'trip-stop-top');
      top.appendChild(makeEl('span', 'trip-stop-num', String(i + 1)));
      logo = uiHost && uiHost.logo ? uiHost.logo(stop.store) : null;
      if (logo) top.appendChild(logo);
      info = makeEl('div', 'trip-stop-info');
      info.appendChild(makeEl('span', 'trip-stop-name', storeNameOf(stop.store)));
      if (stop.branch && stop.branch.n) info.appendChild(makeEl('span', 'trip-stop-branch', stop.branch.n));
      if (stop.closed) info.appendChild(makeEl('span', 'trip-stop-badge-closed', 'Danes zaprto'));
      top.appendChild(info);
      if (links.stops[i]) {
        top.appendChild(makeMapsAnchor(links.stops[i], 'trip-stop-link', 'Pot', false));
      }
      li.appendChild(top);

      if (v.stops.length > 1 || (stop.savingCents > 0 && v.savings.compareState === 'ready')) {
        sub = makeEl('div', 'trip-stop-sub');
        subText = '';
        if (v.stops.length > 1) {
          subText = 'dodaten ovinek: ' + formatDetourKm(stop.detourKm) + ' (' +
            (snap.fuel.walk ? '0,00\u00a0€' : '~' + euro(stop.detourCents)) + ')';
        }
        if (stop.savingCents > 0 && v.savings.compareState === 'ready') {
          subText = subText ? (subText + ' · prihranek ' + euro(stop.savingCents)) : ('Prihranek ' + euro(stop.savingCents));
        }
        if (subText) sub.appendChild(makeEl('span', '', subText));
        if (stop.costsMore && !snap.fuel.walk) {
          sub.appendChild(makeEl('p', 'trip-stop-warn', 'Ta ovinek stane več kot prihranek v tej trgovini'));
        }
        if (sub.childNodes.length) li.appendChild(sub);
      }
      list.appendChild(li);
    }
    resultsEl.appendChild(list);
  }

  function buildSettings() {
    var card, fields, f1, f2, saveBtn;
    if (!settingsEl || settingsToggleEl) return;
    card = makeEl('div', 'trip-settings-card');
    settingsToggleEl = makeEl('button', 'trip-settings-toggle');
    settingsToggleEl.type = 'button';
    settingsToggleEl.id = 'trip-settings-toggle';
    settingsToggleEl.setAttribute('aria-expanded', 'false');
    settingsToggleEl.appendChild(makeEl('span', '', 'Nastavitve goriva'));
    settingsSummaryEl = makeEl('span', 'trip-settings-summary');
    settingsToggleEl.appendChild(settingsSummaryEl);
    settingsToggleEl.appendChild(makeEl('span', 'trip-settings-chev'));
    settingsToggleEl.addEventListener('click', function () {
      settingsOpen = !settingsOpen;
      settingsSavedNote = false;
      render();
    });
    card.appendChild(settingsToggleEl);

    settingsBodyEl = makeEl('div', 'trip-settings-body');
    settingsBodyEl.id = 'trip-settings-body';
    settingsBodyEl.hidden = true;

    setPicker = buildPicker(function () {
      var own = storeObj.state().fuel.customEurPerL;
      settingsSavedNote = false;
      setErrEl.hidden = true;
      /* A price typed for the other fuel goes. The litres she is typing stay. */
      setEurInput.value = own === null ? '' : commaNum(own, 2);
    });
    settingsBodyEl.appendChild(setPicker.el);
    setCarEl = makeEl('div');

    fields = makeEl('div', 'trip-fields');
    f1 = makeEl('label', 'trip-field');
    f1.appendChild(makeEl('span', 'trip-label', 'Poraba (l/100 km)'));
    setL100Input = makeEl('input', 'trip-input');
    setL100Input.type = 'text';
    setL100Input.id = 'trip-set-l100';
    setL100Input.setAttribute('inputmode', 'decimal');
    setL100Input.setAttribute('autocomplete', 'off');
    setL100Input.addEventListener('input', function () {
      settingsDirty = true;
      settingsSavedNote = false;
      if (setErrEl) setErrEl.hidden = true;
      if (setOkEl) setOkEl.hidden = true;
    });
    f1.appendChild(setL100Input);
    fields.appendChild(f1);

    f2 = makeEl('label', 'trip-field');
    f2.appendChild(makeEl('span', 'trip-label', 'Cena goriva (€/l)'));
    setEurInput = makeEl('input', 'trip-input');
    setEurInput.type = 'text';
    setEurInput.id = 'trip-set-eur';
    setEurInput.setAttribute('inputmode', 'decimal');
    setEurInput.setAttribute('autocomplete', 'off');
    setEurInput.addEventListener('input', function () {
      settingsDirty = true;
      settingsSavedNote = false;
      if (setErrEl) setErrEl.hidden = true;
      if (setOkEl) setOkEl.hidden = true;
    });
    f2.appendChild(setEurInput);
    fields.appendChild(f2);
    setCarEl.appendChild(fields);
    setEurNoteEl = makeEl('p', 'trip-fuel-note');
    setCarEl.appendChild(setEurNoteEl);

    setErrEl = makeEl('p', 'trip-err');
    setErrEl.hidden = true;
    setCarEl.appendChild(setErrEl);

    setOkEl = makeEl('p', 'trip-ok', 'Shranjeno.');
    setOkEl.hidden = true;
    setCarEl.appendChild(setOkEl);

    saveBtn = makeEl('button', 'trip-btn-primary trip-mt-12', 'Shrani nastavitve');
    saveBtn.type = 'button';
    saveBtn.addEventListener('click', function () {
      var res = storeObj.save({l100: setL100Input.value, eurPerL: setEurInput.value});
      if (!res.ok) {
        setErrEl.textContent = res.hint;
        setErrEl.hidden = false;
        setOkEl.hidden = true;
        return;
      }
      setErrEl.hidden = true;
      settingsDirty = false;
      settingsSavedNote = true;
      render();
    });
    setCarEl.appendChild(saveBtn);
    settingsBodyEl.appendChild(setCarEl);

    card.appendChild(settingsBodyEl);
    settingsEl.appendChild(card);
  }

  function syncSettings(fuel) {
    var d = domDoc();
    var active = d ? d.activeElement : null;
    var auto = fuelNow({customEurPerL: null, fuelType: fuel.fuelType}, fuelLive);
    if (!settingsToggleEl) return;
    settingsSummaryEl.textContent = fuelSummary(fuel);
    settingsToggleEl.setAttribute('aria-expanded', settingsOpen ? 'true' : 'false');
    settingsBodyEl.hidden = !settingsOpen;
    setPicker.sync(fuel);
    setCarEl.hidden = fuel.walk === true;
    setEurInput.placeholder = commaNum(auto.eurPerL, 2);
    setEurNoteEl.textContent = auto.from === 'live'
      ? 'Ceno goriva pusti prazno za današnjo ceno (goriva.si).'
      : 'Ceno goriva pusti prazno za oceno ' + litreText(auto.eurPerL) + '.';
    if (!settingsDirty && active !== setL100Input && active !== setEurInput) {
      setL100Input.value = commaNum(fuel.l100, 1);
      setEurInput.value = fuel.from === 'own' ? commaNum(fuel.eurPerL, 2) : '';
    }
    setOkEl.hidden = !settingsSavedNote;
  }

  function render() {
    var snap;
    if (!mounted || !isMineActive()) return;
    snap = computeState();
    renderBar(snap.verdict);
    if (sheetOpen) {
      renderStatus(snap);
      renderPrompt(snap);
      renderResults(snap);
      buildSettings();
      syncSettings(snap.fuel);
    }
  }

  function buildHostDom() {
    var d = domDoc();
    var left, ico, right, backdrop, panel, head, headLeft, headIco, title, closeBtn;
    hostEl = makeEl('div');
    hostEl.id = 'trip-host';

    barEl = makeEl('button', 'trip-bar');
    barEl.type = 'button';
    barEl.id = 'trip-bar';
    barEl.setAttribute('aria-haspopup', 'dialog');
    barEl.setAttribute('aria-expanded', 'false');
    if (cssFailed) {
      barEl.setAttribute('style', 'position:fixed;left:0;right:0;bottom:0;z-index:20;display:flex;align-items:center;justify-content:space-between;width:100%;min-height:60px;padding:14px 20px;border:0;background:#18181B;color:#FFFFFF;font-size:20px;font-weight:700;');
    }
    left = makeEl('span', 'trip-bar-left');
    if (cssFailed) left.setAttribute('style', 'display:inline-flex;align-items:center;gap:10px;');
    ico = makeEl('span', 'trip-bar-ico');
    if (cssFailed) ico.setAttribute('style', 'display:inline-flex;align-items:center;');
    ico.setAttribute('aria-hidden', 'true');
    ico.appendChild(navSvg());
    left.appendChild(ico);
    left.appendChild(makeEl('span', 'trip-bar-title', 'Navigacija'));
    barEl.appendChild(left);

    right = makeEl('span', 'trip-bar-right');
    barMetaEl = makeEl('span', 'trip-bar-meta');
    barMetaEl.id = 'trip-bar-meta';
    barMetaEl.hidden = true;
    barChevEl = makeEl('span', 'trip-bar-chev');
    barChevEl.setAttribute('aria-hidden', 'true');
    right.appendChild(barMetaEl);
    right.appendChild(barChevEl);
    barEl.appendChild(right);
    barEl.addEventListener('click', openSheet);
    hostEl.appendChild(barEl);

    sheetEl = makeEl('div', 'trip-sheet');
    sheetEl.id = 'trip-sheet';
    sheetEl.setAttribute('role', 'dialog');
    sheetEl.setAttribute('aria-modal', 'true');
    sheetEl.setAttribute('aria-labelledby', 'trip-sheet-title');
    sheetEl.hidden = true;
    if (cssFailed) {
      sheetEl.setAttribute('style', 'position:fixed;top:0;right:0;bottom:0;left:0;z-index:30;background:#FFFFFF;overflow:auto;padding:16px;');
    }

    backdrop = makeEl('div', 'trip-backdrop');
    backdrop.addEventListener('click', closeSheet);
    sheetEl.appendChild(backdrop);

    panel = makeEl('div', 'trip-panel');
    head = makeEl('div', 'trip-head');
    headLeft = makeEl('div', 'trip-head-left');
    headIco = makeEl('span', 'trip-head-ico');
    headIco.setAttribute('aria-hidden', 'true');
    headIco.appendChild(navSvg());
    headLeft.appendChild(headIco);
    title = makeEl('h2', 'trip-head-title', 'Pot in gorivo');
    title.id = 'trip-sheet-title';
    headLeft.appendChild(title);
    head.appendChild(headLeft);

    closeBtn = makeEl('button', 'trip-close', 'Zapri');
    closeBtn.type = 'button';
    closeBtn.id = 'trip-close';
    closeBtn.addEventListener('click', closeSheet);
    head.appendChild(closeBtn);
    panel.appendChild(head);

    bodyEl = makeEl('div', 'trip-body');
    bodyEl.id = 'trip-body';
    statusEl = makeEl('div');
    statusEl.id = 'trip-status';
    promptEl = makeEl('div');
    promptEl.id = 'trip-prompt';
    resultsEl = makeEl('div');
    resultsEl.id = 'trip-results';
    settingsEl = makeEl('div');
    settingsEl.id = 'trip-settings';
    bodyEl.appendChild(statusEl);
    bodyEl.appendChild(promptEl);
    bodyEl.appendChild(resultsEl);
    bodyEl.appendChild(settingsEl);
    panel.appendChild(bodyEl);

    sheetEl.appendChild(panel);
    hostEl.appendChild(sheetEl);
    d.body.appendChild(hostEl);
  }

  function unmount() {
    try {
      var d = domDoc();
      mountGen += 1;
      dataReqSeq += 1;
      mounted = false;
      sheetOpen = false;
      promptShown = false;
      renderedPromptKey = '';
      settingsOpen = false;
      settingsDirty = false;
      settingsSavedNote = false;
      gpsBusy = false;
      gpsError = '';
      if (dataState === 'loading') dataState = 'idle';
      clearDataTimer();
      detachSheetListeners();
      unlockScroll();
      if (d && d.body) {
        d.body.classList.remove('has-trip');
        if (bodyPadApplied) d.body.style.paddingBottom = '';
      }
      bodyPadApplied = false;
      cssFailed = false;
      if (hostEl && hostEl.parentNode) hostEl.parentNode.removeChild(hostEl);
      hostEl = barEl = barMetaEl = barChevEl = sheetEl = bodyEl = null;
      statusEl = promptEl = resultsEl = settingsEl = null;
      settingsToggleEl = settingsSummaryEl = settingsBodyEl = null;
      promptPicker = setPicker = setCarEl = setEurNoteEl = null;
      setL100Input = setEurInput = setErrEl = setOkEl = null;
    } catch (err) {}
  }

  function mount(host, opts) {
    try {
      var d = domDoc();
      if (!host || !d || !d.body) return;
      if (!(root.KinDealsMine && typeof root.KinDealsMine.isOn === 'function' && root.KinDealsMine.isOn() === true)) {
        return;
      }
      unmount();
      uiHost = host;
      cssFailed = !!(opts && opts.cssFailed);
      mounted = true;
      storeObj = open(root.localStorage, function () { return Date.now(); });
      buildHostDom();
      d.body.classList.add('has-trip');
      if (cssFailed) {
        d.body.style.paddingBottom = '144px';
        bodyPadApplied = true;
      }
      if (dataState === 'idle' || dataState === 'failed') loadData();
      loadFuel();
      if (uiHost.armCompare && uiHost.compareState && uiHost.compareState() === 'pending') {
        uiHost.armCompare(function () { refresh(); });
      }
      render();
    } catch (err) {
      unmount();
      throw err;
    }
  }

  function onCssLoaded() {
    try {
      var d = domDoc();
      var left, ico;
      if (!mounted) return;
      cssFailed = false;
      if (d && d.body && bodyPadApplied) {
        d.body.style.paddingBottom = '';
      }
      bodyPadApplied = false;
      if (barEl) {
        barEl.removeAttribute('style');
        left = barEl.querySelector('.trip-bar-left');
        if (left) left.removeAttribute('style');
        ico = barEl.querySelector('.trip-bar-ico');
        if (ico) ico.removeAttribute('style');
      }
      if (sheetEl) sheetEl.removeAttribute('style');
    } catch (err) {}
  }

  function refresh() {
    try {
      if (!mounted || !isMineActive()) return;
      render();
    } catch (err) {}
  }

  var api = {
    KEY: KEY, ROAD_FACTOR: ROAD_FACTOR, GPS_FRESH_MS: GPS_FRESH_MS,
    haversineKm: haversineKm, roadKm: roadKm, inSlovenia: inSlovenia,
    acceptData: acceptData, planRoute: planRoute,
    iosVersion: iosVersion, appleMultiStop: appleMultiStop, mapsLinks: mapsLinks,
    acceptFuel: acceptFuel, fuelNow: fuelNow, fuelCents: fuelCents,
    readNumber: readNumber, gpsState: gpsState, open: open, forget: forget,
    closedToday: closedToday, dateCheck: dateCheck, savings: savings, verdict: verdict, barLabel: barLabel,
    mount: mount, refresh: refresh, unmount: unmount,
    isMounted: function () { return mounted; },
    onCssLoaded: onCssLoaded
  };
  root.KinDealsTrip = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
