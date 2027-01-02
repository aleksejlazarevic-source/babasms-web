/* week.js: Kuhinja as a planned week (Teden). deals.js loads it with the first press on Kuhinja, together with week-dishes.js,
   week-plan.js, week.css and today's t/week.json (tools/week_plan.mjs). An older phone or a missing file: cook.js as before.
   Asked for on 31 Dec 2026: "should be simpler and more intuitive".
   What she chose stays on the phone in kindeals.week. The shopping of a week on Moj seznam stands in kindeals.week.list (week-list.js). */
(function (root) {
  'use strict';
  const B = root.KinDealsWeekDishes, X = B.meals, F = B.foods;
  const KEY = 'kindeals.week', LIST = 'kindeals.week.list';
  const LATE = 18;  /* o'clock (guess): from then on she shops on the next open day */
  const MAXP = 6;   /* people (guess) */
  const MORE = 1.3; /* (guess) bigger portions, about 2,600 kcal a day instead of 2,000 */
  const FIRST = 6;  /* (guess) other dishes shown before "Pokaži več jedi" */
  const PUSH = 380; /* ms (guess), near the iOS push */
  const CLIPS = !!(root.CSS && root.CSS.supports && root.CSS.supports('overflow-x', 'clip')); /* without it (Safari 15) a sliding screen makes the page wider */
  const EVEN = 30;  /* cents (guess): a smaller difference is "enako" */
  const EASE = 'cubic-bezier(.32,.72,0,1)', nb = '\u00a0';
  const SHORT = ['Ned', 'Pon', 'Tor', 'Sre', 'Čet', 'Pet', 'Sob'], NAME = ['Nedelja', 'Ponedeljek', 'Torek', 'Sreda', 'Četrtek', 'Petek', 'Sobota'], ACC = ['nedeljo', 'ponedeljek', 'torek', 'sredo', 'četrtek', 'petek', 'soboto'];
  const LEVEL = ['Vseeno mi je', 'Srednje', 'Zdravo', 'Zelo zdravo'], HOW = ['Najceneje', 'Srednje zdravo', 'Zdravo', 'Zelo zdravo'];
  const WANT = {
    dan: ['Gledamo na ceno in na to, da ni vsak dan isto.', 'Za vsakega vsaj 300 g zelenjave in sadja na dan in ena riba na teden.', 'Za vsakega vsaj 400 g zelenjave in sadja na dan in dve ribi na teden.', 'Veliko zelenjave in sadja, tri ribe na teden, nič prekajenega mesa.'],
    kosila: ['Gledamo na ceno in na to, da ni vsak dan isto.', 'Za vsakega vsaj 150 g zelenjave pri kosilu in ena riba na teden.', 'Za vsakega vsaj 200 g zelenjave pri kosilu in dve ribi na teden.', 'Veliko zelenjave, tri ribe na teden, nič prekajenega mesa.']
  };
  const SLOTS = {dan: ['zajtrk', 'kosilo', 'vecerja', 'malica'], kosila: ['kosilo']};
  const WORD = {zajtrk: 'Zajtrk', kosilo: 'Kosilo', vecerja: 'Večerja', malica: 'Malica'}, AWORD = {zajtrk: 'zajtrk', kosilo: 'kosilo', vecerja: 'večerjo', malica: 'malico'};
  const icon = d => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
  const BACK = `<button type="button" class="pill backb" data-a="back">${icon('M15 5l-7 7 7 7')}Nazaj</button>`, SWAP = icon('M7 7h13M17 4l3 3-3 3M17 17H4M7 14l-3 3 3 3');
  const SHOPS = {lidl: ['Lidl', 'lidl.svg'], tus: ['Tuš', 'tus.png'], hofer: ['Hofer', 'hofer.png'], spar: ['Spar', 'spar.png'], leclerc: ['E.Leclerc', 'leclerc.svg'], mercator: ['Mercator', 'mercator.svg']};
  const still = root.matchMedia ? root.matchMedia('(prefers-reduced-motion:reduce)') : {matches: true};
  const plus = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);

  let host = null, box = null, file = null, live = null, screen = '', turn = 0;
  let C = null;             /* the week on the screen: {start, days, trips, offers, can, plans} */
  let S = null, W = null;   /* what she chose; the week with its shopping written out */
  let stack = [], undo = null, O = null, held = null, at = 0, pend = '';

  const $ = q => box.querySelector(q), $$ = q => [].slice.call(box.querySelectorAll(q));
  const today = () => host.today();

  /* ---- kept on the phone ---- */
  function read(key) { try { const x = JSON.parse(root.localStorage.getItem(key)); return x && x.v === 1 ? x : null; } catch (err) { return null; } }
  function write(key, x) { try { if (x) root.localStorage.setItem(key, JSON.stringify(x)); else root.localStorage.removeItem(key); } catch (err) {} }
  const listed = () => { const l = read(LIST); return !!(l && C && l.first === C.start.shop && l.until >= today()); };
  function keep() {
    const x = {v: 1, n: S.n, big: S.big, what: S.what, trips: S.trips, level: S.level, day: S.day, vv: S.v, ids: S.ids, changed: S.changed, start: {shop: C.start.shop, second: C.start.second}};
    if (listed()) x.offers = C.offers; /* a week on her list keeps its prices */
    write(KEY, x);
  }

  /* ---- one week: its days, its offers, the dishes that can be bought ---- */
  function context(start, offers) {
    const own = {}, can = {};
    Object.keys(F).forEach(f => { own[f] = (offers[f] || []).map(o => Object.assign({}, o)); });
    const has = f => own[f].some(o => (!o.from || o.from <= start.shop) && (!o.to || o.to >= start.shop));
    /* a dish counts only when every food of it has a price on the shopping day (the same rule as tools/week_plan.mjs) */
    Object.keys(X).forEach(k => { if (X[k].need.every(n => has(n[0]) || F[n[0]].late && has(F[n[0]].late[0]))) can[k] = X[k]; });
    return {start: start, offers: own, can: can, plans: {}, days: [1, 2, 3, 4, 5, 6, 7].map(n => plus(start.shop, n)), trips: {1: [start.shop], 2: [start.shop, start.second]}};
  }
  const plan = () => C.plans[S.trips] || (C.plans[S.trips] = root.WeekPlan.make({foods: F, offers: C.offers, meals: C.can, days: C.days, trips: C.trips[S.trips]}));
  /* A deal no shop shows now is not used, whatever the file says. One of the next leaflet is not on the shop's page yet;
     but a shop that is off the page has none at all. No signal: the file is the newest she has, as long as the deal runs. */
  function shows(o) {
    const L = live[o.s], t = today();
    if (o.reg) return true;
    if (o.to && o.to < t) return false;
    if (!L) return !(host.dropped && host.dropped(o)); /* what the shop's page said last today */
    return !!L.lines[o.line] || (o.from > t && L.open && !(L.until >= o.from));
  }
  function shown(offers) {
    const out = {};
    Object.keys(offers).forEach(f => { out[f] = offers[f].filter(shows); });
    return out;
  }
  function hour() { return +new Intl.DateTimeFormat('en-GB', {timeZone: 'Europe/Ljubljana', hour: '2-digit', hour12: false}).format(new Date()) % 24; }
  function newest() {
    const L = file.starts.filter(s => s.shop >= today());
    return L.filter(s => s.shop > today() || hour() < LATE)[0] || L[0] || null;
  }
  const opt = o => ({n: o.n * (o.big ? MORE : 1), what: o.what, level: o.level});
  /* the weeks computed ahead, one letter for a dish; 3 people use the weeks of 2, 5 and 6 those of 4 */
  const made = (o, v) => (C.start.weeks || {})[[o.what, o.n < 2 ? 1 : o.n < 4 ? 2 : 4, o.trips, o.level, v].join('-')];
  function ahead(o, v) {
    const q = SLOTS[o.what], by = {'=': '='}, t = made(o, v);
    if (!t) return null;
    file.codes.forEach(c => { by[c[0]] = c.slice(1); });
    return C.days.map((_, i) => { const w = {}; q.forEach((s, k) => { w[s] = by[t[i * q.length + k]]; }); return w; });
  }
  const good = (w, what) => Array.isArray(w) && w.length === 7 && w.every(d => d && SLOTS[what].every(s => d[s] === '=' ? s === 'vecerja' && C.can[d.kosilo] && C.can[d.kosilo].keeps : !!C.can[d[s]]));
  /* A dish whose deal is gone since the file was made gives way to the one that suits the week best. */
  function mend(w, o) {
    if (!w || good(w, o.what)) return w;
    const q = SLOTS[o.what], any = s => Object.keys(C.can).filter(k => C.can[k].slots.indexOf(s) >= 0);
    let out = w.map((d, i) => {
      const e = {};
      q.forEach(s => { const L = any(s); e[s] = d[s] === '=' ? '=' : C.can[d[s]] ? d[s] : L[i % L.length]; });
      if (e.vecerja === '=' && !(C.can[e.kosilo] && C.can[e.kosilo].keeps)) { const L = any('vecerja'); e.vecerja = L[i % L.length]; }
      return e;
    });
    if (!good(out, o.what)) return null;
    w.forEach((d, i) => q.forEach(s => {
      if (d[s] === '=' ? out[i][s] === '=' : C.can[d[s]]) return;
      const L = plan().others(out, i, s, opt(o)), now = plan().look(out, opt(o));
      if (L.length && L[0].score < now.score) out = L[0].week;
    }));
    return out;
  }
  /* For what stands in S: the week she is on, or else the first of the other ready ones that can be bought today. v: which one it is. */
  function ready() {
    const L = [S.v || 0, 0, 1, 2].filter((v, i, a) => a.indexOf(v) === i && made(S, v));
    for (const v of L) {
      const ids = mend(ahead(S, v), S), w = ids && plan().look(ids, opt(S));
      if (w && !w.miss.length) return {ids: ids, w: w, v: v};
    }
    return null;
  }
  /* the same for other choices, without changing hers */
  function readyFor(o) {
    const was = S;
    S = Object.assign({}, S, o);
    try { return ready(); } finally { S = was; }
  }
  function make(ids) { W = plan().look(ids, opt(S)); S.ids = ids; if (listed()) tell(); keep(); }
  const key = x => x.food + '|' + x.t + '|' + x.o.s;

  /* ---- words ---- */
  const esc = t => String(t).replace(/[&<>"]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[c]));
  const tie = t => esc(t).replace(/(^|[\s(])(\d+|[zsvkho]|iz|na|za|in|od|do|ne|ga|jo|je|se) (?=\S)/gi, '$1$2' + nb).replace(/(\d) (?=(g|kg|dl|ml|l|minut\w*|ur\w*|stopinj\w*)\b)/g, '$1' + nb);
  const round = c => Math.round(c / 100) + nb + '€', eur = c => (c / 100).toFixed(2).replace('.', ',') + nb + '€';
  const num = x => String(+x.toFixed(1)).replace('.', ','), thou = n => String(n).replace(/\B(?=(\d{3})+$)/g, '.');
  const many = (n, a, b, c, d) => n + nb + (n % 100 === 1 ? a : n % 100 === 2 ? b : n % 100 === 3 || n % 100 === 4 ? c : d);
  const folk = n => many(n, 'človek', 'človeka', 'ljudje', 'ljudi').replace(/^\d+/, thou);
  const people = k => 'za' + nb + many(k, 'osebo', 'osebi', 'osebe', 'oseb'), and = a => a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' in ' + a[a.length - 1];
  const dow = d => new Date(d + 'T00:00:00Z').getUTCDay(), wd = i => dow(C.days[i]), Cap = t => t[0].toUpperCase() + t.slice(1);
  const onDay = d => d === today() ? 'danes' : d === plus(today(), 1) ? 'jutri' : 'v' + nb + ACC[dow(d)];
  const amt = (f, a) => F[f].pcs ? many(Math.ceil(a - 1e-9), 'jajce', 'jajci', 'jajca', 'jajc') :
    f === 'mleko' || f === 'slsmetana' ? (a >= 1000 ? num(a / 1000) + nb + 'l' : a >= 100 ? num(a / 100) + nb + 'dl' : Math.round(a) + nb + 'ml') :
      a >= 1000 ? num(a / 1000) + nb + 'kg' : (a >= 100 ? Math.round(a / 10) * 10 : Math.round(a / 5) * 5 || Math.round(a)) + nb + 'g';
  const long = m => m < 60 ? many(m, 'minuta', 'minuti', 'minute', 'minut') : many(Math.floor(m / 60), 'ura', 'uri', 'ure', 'ur') + (m % 60 ? m % 60 === 30 ? ' in pol' : ' in ' + many(m % 60, 'minuta', 'minuti', 'minute', 'minut') : '');
  const plate = (id, c) => `<div class="dish ${X[id].kind} ${c || ''}"><img alt="" src="week/${id}.webp"></div>`;
  const price = () => 'približno ' + round(W.cost);
  /* Once a deal of the week is over, its sum is no price any more. */
  const over = () => W.items.some(x => !x.o.reg && x.o.to && x.o.to < today());

  /* ---- the shopping of the week, for Moj seznam ---- */
  function sizeOf(x) {
    const o = x.o;
    if (o.pc) return '';
    if (o.w || F[x.food].pcs) return ', ' + amt(x.food, o.w ? x.need : o.size);
    return ', ' + (o.size >= 1000 ? num(o.size / 1000) + nb + (x.food === 'mleko' ? 'l' : 'kg') : o.size + nb + (x.food === 'slsmetana' || x.food === 'mleko' ? 'ml' : 'g'));
  }
  function tell() {
    const was = read(LIST), items = W.items.map(x => {
      const cold = x.cold.map(u => u.i).filter((d, i, a) => a.indexOf(d) === i);
      return {k: key(x), s: x.o.s, t: x.t, n: (x.q > 1 && !x.o.w ? x.q + ' × ' : '') + x.o.n + sizeOf(x), c: x.cost, reg: x.o.reg ? 1 : 0, line: x.o.line, from: x.o.from || '', to: x.o.to || '', note: cold.length ? 'Zamrzni za ' + and(cold.map(i => ACC[wd(i)])) : ''};
    }).sort((a, b) => a.reg - b.reg);
    write(LIST, {v: 1, first: C.start.shop, until: C.days[6], people: S.n, trips: C.trips[S.trips], items: items,
      ticked: (was && was.first === C.start.shop ? was.ticked : []).filter(k => items.some(x => x.k === k))});
  }

  /* ---- the screens ---- */
  const cur = () => stack[stack.length - 1];
  const rest = i => S.ids[i].vecerja === '=', idOf = (i, s) => S.ids[i][s] === '=' ? S.ids[i].kosilo : S.ids[i][s];
  const running = () => listed() && C.start.shop < today(); /* she has done the shopping: the dishes stay as they are */
  function sides(id, i) {
    const swap = plan().needOf(id, i).some(x => x[2] === 'solata');
    return X[id].side.map(s => swap && s === 'zelena solata' ? 'zeljna solata' : s);
  }
  /* What goes into one meal, the dearest first. */
  function parts(i, slot) {
    const eaten = slot === 'vecerja' && rest(i) ? 'kosilo' : slot;
    return W.items.filter(x => x.uses.some(u => u.i === i && u.slot === eaten)).map(x => ({x: x, a: x.uses.filter(u => u.i === i && u.slot === eaten)[0].a, cold: x.cold.some(c => c.i === i)}))
      .sort((p, q) => q.a * q.x.o.c / q.x.o.size - p.a * p.x.o.c / p.x.o.size);
  }
  const ended = x => !x.o.reg && (running() || !!x.o.to && x.o.to < today());
  /* How much cheaper than before, when the shop says so itself. */
  function off(o, bare) {
    const p = o.reg ? null : root.KinDealsPrice.parse(o.line), c = root.KinDealsPrice.cents;
    if (o.reg) return '';
    const n = p && p.was && p.who !== 'voucher' && (p.wasUnit || '') === (p.nowUnit || '') ? Math.round((1 - c(p.now) / c(p.was)) * 100) : 0;
    return n > 0 && n < 100 ? `<span class="off">−${n}${nb}%</span>` : bare ? '' : '<span class="off">v popustu</span>';
  }
  const shop = o => `<img alt="" src="logos/${SHOPS[o.s][1]}">${SHOPS[o.s][0]}`, cost = o => eur(o.c) + (o.w ? '/kg' : '');
  const MAIN = ['govedina', 'govzrezki', 'mletogov', 'mleto', 'splece', 'sfile', 'prekvrat', 'prekrebra', 'piscanec', 'peruti', 'puran', 'losos', 'oslic', 'postrv', 'tuna'];
  function deal(i, slot) { /* the deal this meal is made of: its meat or fish first */
    const L = parts(i, slot).filter(p => !p.x.o.reg && !ended(p.x)), d = L.filter(p => MAIN.indexOf(p.x.food) >= 0)[0] || L[0];
    return d ? `<p class="wkdeal"><img alt="" src="logos/${SHOPS[d.x.o.s][1]}"><span>${SHOPS[d.x.o.s][0]} · ${tie(F[d.x.food].word)} ${cost(d.x.o)}</span>${off(d.x.o, true)}</p>` : '';
  }
  const MEALS = ['kosilo', 'zajtrk', 'vecerja', 'malica'];
  let meal1 = 'kosilo', tab = 'ing'; /* the meal in the card, the half of a recipe */
  const date = i => `${NAME[wd(i)]}, ${+C.days[i].slice(8)}.${nb}${+C.days[i].slice(5, 7)}.`;
  const V = {
    week() {
      return `<section class="wk"><div class="top"><h1 tabindex="-1">Teden ${people(S.n)}.</h1><p class="how">${HOW[S.level]}${running() || over() ? '' : ' · ' + price()}</p>${newest() ? '<button type="button" class="pill set" data-a="set">Spremeni</button>' : ''}</div><div class="days" role="group" aria-label="Dan">${C.days.map((d, i) => `<button type="button" data-a="day" data-v="${i}" aria-label="${date(i)}" aria-pressed="${i === S.day}">${SHORT[wd(i)]}<b>${+d.slice(8)}</b><i></i></button>`).join('')}</div><div class="stage">${day()}</div></section>`;
    },
    recipe({i, slot}) {
      const id = idOf(i, slot), d = X[id], both = S.what === 'dan' && rest(i) && (slot === 'kosilo' || slot === 'vecerja'), sd = sides(id, i), N = parts(i, slot);
      const digits = d.how.some(h => /\d+(,\d+)? ?(g|dag|kg|ml|dl|l|litr\w*|žlic\w*)\b/.test(h)), early = d.how.some(h => /čez noč/.test(h)), por = both ? 2 * S.n : S.n;
      const half = (k, t) => `<button type="button" data-a="half" data-v="${k}" aria-pressed="${tab === k}">${t}</button>`;
      const list = tab === 'ing' ? `<ul class="cards">${N.map(n => `<li class="ing"><b>${Cap(tie(F[n.x.food].word))}</b><b>${amt(n.x.food, n.a)}</b><span>${shop(n.x.o)}${ended(n.x) ? '' : ' · ' + cost(n.x.o)}</span>${ended(n.x) ? '' : off(n.x.o)}${n.cold ? '<small>Zamrzni. Dan prej odtajaj v hladilniku.</small>' : ''}</li>`).join('')}</ul>${d.home.length ? `<p class="home">Doma imej še: ${tie(d.home.join(', '))}.</p>` : ''}`
        : `${early ? '<p><b>Začni dan prej.</b></p>' : ''}${digits && (d.serves !== por || S.big) ? `<p class="soft">Količine v korakih so ${people(d.serves)}.</p>` : ''}<ol class="cards steps">${d.how.map((h, k) => `<li class="step"><i aria-hidden="true">${k + 1}</i><span>${tie(h)}</span></li>`).join('')}</ol>`;
      return `<section class="sheet"><div class="nav">${BACK}<span>${Cap(people(S.n))}${both ? ', kosilo in večerja' : ''}${d.min && d.min < 600 ? '<br>' + long(d.min) : ''}</span></div>
<div class="hero">${plate(id)}<h1 tabindex="-1">${tie(d.n)}</h1>${sd.length ? `<p class="soft">${tie(and(sd))}</p>` : ''}${d.rate ? `<p class="soft liked">Ocena <b>${num(d.rate[0])}</b> od ${d.rate[1]} (${folk(d.rate[2])})</p>` : ''}</div>
${d.how.length ? `<div class="tabs" role="group" aria-label="Recept">${half('ing', `Potrebuješ (${N.length})`)}${half('how', `Priprava (${d.how.length})`)}</div>` : ''}${list}
${running() ? '' : `<button type="button" class="sec far" data-a="other" data-v="${i}:${slot}">${SWAP}Zamenjaj jed</button>`}<p class="soft small by">${d.src ? `Po receptu s strani ${esc(d.src)}. ` : ''}Fotografija kaže podobno jed${d.photo ? ', avtor ' + esc(d.photo) : ''}.</p></section>`;
    },
    other({i, slot, all, found}) {
      const now = S.ids[i][slot], head = `<section class="sheet"><div class="nav">${BACK}</div><div><h1 tabindex="-1">Izberi ${AWORD[slot]} za ${ACC[wd(i)]}</h1><p class="how">Zdaj: ${now === '=' ? 'kar ostane od kosila' : tie(X[now].n)}</p></div>`;
      if (!found) return head + '<p class="wait">Iščem jedi iz popustov.</p></section>';
      const L = all ? found : found.slice(0, FIRST);
      return head + `<div class="cards">${L.map(l => {
        const eq = l.id === '=', id = eq ? S.ids[i].kosilo : l.id, x = Math.round((l.cost - W.cost) / 10) * 10;
        return `<button type="button" class="pickd" data-a="take" data-v="${l.id}">${plate(id)}<span><b>${eq ? 'Kar ostane od kosila' : tie(X[id].n)}</b><i>${eq ? 'Kuhaš samo enkrat. ' : ''}${Math.abs(x) < EVEN ? 'Teden stane enako' : `Teden stane ${eur(Math.abs(x))} ${x < 0 ? 'manj' : 'več'}`}</i></span>${icon('M9 5l7 7-7 7')}</button>`;
      }).join('')}</div>${found.length > L.length ? '<button type="button" class="sec" data-a="more">Pokaži več jedi</button>' : ''}${found.length ? '' : '<p class="home">Za ta dan ni druge jedi.</p>'}</section>`;
    }
  };
  function day() {
    const i = S.day, all = S.what === 'dan', slot = all ? meal1 : 'kosilo', r = slot === 'vecerja' && rest(i), id = idOf(i, slot), sd = sides(id, i), fixed = running(), v = `${i}:${slot}`;
    return `<div class="day">${all ? `<div class="tabs" role="group" aria-label="Obrok">${MEALS.map(s => `<button type="button" data-a="meal" data-v="${s}" aria-pressed="${s === slot}">${WORD[s]}</button>`).join('')}</div>` : ''}<button type="button" class="bigb" data-a="recipe" data-v="${v}" tabindex="-1" aria-hidden="true">${plate(id, 'big')}</button><div class="t"><b class="wkname">${r ? 'Kar ostane od kosila' : tie(X[id].n)}</b>${r ? `<p class="wkside">${tie(X[id].n)}</p>` : sd.length ? `<p class="wkside">${tie(and(sd))}</p>` : ''}${deal(i, slot)}</div><div class="acts${fixed ? ' one' : ''}"><button type="button" class="sec" data-a="recipe" data-v="${v}">Recept</button>${fixed ? '' : `<button type="button" class="sec" data-a="other" data-v="${v}">${SWAP}Zamenjaj</button>`}</div></div>`;
  }
  const PANEL = `<div class="panel" role="dialog" aria-modal="true" aria-label="Spremeni" hidden><div class="in"><button type="button" class="pill back" data-a="back">Prekliči</button><h1 tabindex="-1">Kakšen naj bo teden?</h1><p class="new" hidden></p>
<section class="box count"><h2>Število oseb</h2><div class="stepper"><button type="button" data-a="count" data-v="-1">Manj</button><b aria-live="polite"></b><button type="button" data-a="count" data-v="1">Več</button></div></section>
<section class="box"><h2 id="week-q">Kako zdravo?</h2><div class="slide"><div class="rail"><i style="left:0"></i><i style="left:33.333%"></i><i style="left:66.667%"></i><i style="left:100%"></i></div><input type="range" min="0" max="3" step="1" aria-labelledby="week-q"></div><div class="stops">${LEVEL.map((t, i) => `<button type="button" data-a="stop" data-v="${i}">${t}</button>`).join('')}</div><p class="says"></p></section>
<section class="box"><h2>Porcije</h2><div class="two" role="radiogroup" aria-label="Porcije" data-q="big"></div></section>
<section class="box"><h2>Katere obroke?</h2><div class="two" role="radiogroup" aria-label="Katere obroke?" data-q="what"></div></section>
<section class="box"><h2>Kolikokrat greš v trgovino?</h2><div class="two" role="radiogroup" aria-label="Kolikokrat greš v trgovino?" data-q="trips"></div></section>
<button type="button" class="sec" data-a="fresh">Predlagaj čisto drug teden</button></div>
<div class="foot"><p class="no" role="status" hidden>Za to izbiro danes ni dovolj popustov.</p><button type="button" class="main" data-a="done"><span>Pokaži teden</span><b aria-live="polite"></b></button></div></div>`;

  /* ---- moving about ---- */
  const top = () => root.pageYOffset, scroll = y => root.scrollTo(0, y);
  function draw(y, focus) {
    const t = cur(), on = listed();
    $('.view').innerHTML = V[t.s](t);
    $('.dock').hidden = t.s !== 'week' && $('.toast').hidden;
    $('.main').hidden = t.s !== 'week';
    $('.main').innerHTML = on ? `<span>Odpri Moj seznam</span>${icon('M9 5l7 7-7 7')}` : `<span>Ves teden na Moj seznam</span><b>${eur(W.cost)}</b>`;
    $('.main').classList.toggle('done', on);
    if (y !== undefined) scroll(y);
    if (focus) { const h = $('.view h1'); if (h) h.focus({preventScroll: true}); }
  }
  function slide(dir, f) {
    const v = $('.view');
    if (still.matches || !v.animate || !CLIPS) return f();
    const old = v.cloneNode(true), y = top(), o = {duration: PUSH, easing: EASE}, far = 'translateX(100%)', near = 'translateX(-28%)', on = 'none';
    old.setAttribute('aria-hidden', 'true');
    old.className = 'view ghost';
    f();
    old.style.cssText = `position:absolute;left:0;right:0;top:${top()}px;z-index:${dir > 0 ? 0 : 4};pointer-events:none;height:${root.innerHeight}px;overflow:hidden;display:block`;
    box.appendChild(old);
    old.scrollTop = y;
    v.style.position = 'relative';
    v.style.zIndex = dir > 0 ? 1 : 0;
    v.animate([{transform: dir > 0 ? far : near}, {transform: on}], o);
    old.animate([{transform: on}, {transform: dir > 0 ? near : far}], o).onfinish = () => { old.remove(); v.style.position = v.style.zIndex = ''; };
  }
  /* The phone's own Back goes one screen back, too. */
  let depth = 0, going = false, own = 0, roll = null; /* our steps in the phone's history; a step back is on its way; steps back nobody waits for */
  function push() { try { root.history.pushState({week: depth + 1}, ''); depth++; } catch (err) {} }
  function back(more) { /* more: so many screens were taken out of the middle */
    if (going) return; /* a second press while the first is on its way would leave the app */
    if (!depth) return away();
    const n = Math.min(depth, 1 + (more || 0));
    going = true; depth -= n; root.history.go(-n);
  }
  function popped() {
    if (own) { own--; if (!own && !screen) unroll(); return; }
    if (!going && depth) depth--;
    going = false;
    away();
  }
  function unroll() { if (roll !== null) { try { root.history.scrollRestoration = roll; } catch (err) {} roll = null; } }
  function away() {
    if (!screen || !box || !S) return;
    if (!$('.panel').hidden) shut();
    else if (stack.length > 1) slide(-1, () => { stack.pop(); draw(cur().y || 0, 1); });
  }
  function go(t) { cur().y = top(); hush(); slide(1, () => { stack.push(t); draw(0, 1); }); push(); }
  function hush() { undo = null; $('.toast').hidden = true; }
  function say(t, f) { undo = f || null; $('.toast').innerHTML = `<span>${t}</span>${f ? '<button type="button" data-a="undo">Vrni</button>' : ''}`; $('.toast').hidden = false; $('.dock').hidden = false; }

  /* ---- Spremeni ---- */
  const FIELDS = ['what', 'trips', 'level', 'n', 'big'];
  /* What lies under Spremeni cannot be reached by the keyboard or a screen reader. */
  function behind(yes) {
    [$('.view'), $('.dock'), host.$('places')].forEach(e => {
      if (e) ['inert', 'aria-hidden'].forEach(a => { if (yes) e.setAttribute(a, 'true'); else e.removeAttribute(a); });
    });
  }
  function ask() {
    held = null;
    if (running()) { /* that week is bought: a new choice is a new week */
      held = {C: C, S: Object.assign({}, S), W: W};
      const c = context(newest(), shown(file.offers));
      if (c.start.shop === C.start.shop) held = null;
      else { C = c; S.v = 0; S.changed = false; S.ids = null; }
    }
    O = {n: S.n, big: S.big, what: S.what, trips: S.trips, level: S.level, v: S.v};
    at = top(); hush();
    const p = $('.panel');
    $('.new').hidden = !held;
    if (held) $('.new').textContent = 'To bo nov teden. Nakup zanj je ' + onDay(C.start.shop) + '.';
    p.hidden = false; behind(true); document.body.style.overflow = 'hidden';
    fill(); p.scrollTop = 0; $('.panel h1').focus({preventScroll: true}); push();
  }
  /* her own swaps stay when only the number of people, the portions or the shopping days change */
  function weekFor(o) {
    if (S.ids && o.what === S.what && o.level === S.level && o.v === S.v && (S.changed || !C.start.weeks)) {
      const was = S;
      S = Object.assign({}, S, o);
      try {
        const w = plan().look(S.ids, opt(S));
        if (!w.miss.length) return {ids: S.ids, w: w};
      } finally { S = was; }
    }
    return readyFor(o);
  }
  function fill() {
    const R = (k, L) => { $(`[data-q=${k}]`).innerHTML = L.map(([v, t, s]) => `<button type="button" role="radio" aria-checked="${O[k] === v}" data-a="opt" data-k="${k}" data-v="${v}"><i></i>${t}${s ? `<small>${s}</small>` : ''}</button>`).join(''); };
    const w = weekFor(O), r = $('.panel input'), c = $$('.stepper button');
    $('.stepper b').textContent = O.n; c[0].disabled = O.n < 2; c[1].disabled = O.n >= MAXP;
    $('.says').innerHTML = tie(WANT[O.what][O.level]);
    $('.rail').style.setProperty('--v', O.level / 3);
    $$('.rail i').forEach((e, k) => { e.className = k > O.level ? 'no' : ''; });
    r.value = O.level; r.setAttribute('aria-valuetext', LEVEL[O.level]);
    $$('.stops button').forEach((b, k) => b.setAttribute('aria-pressed', k === O.level));
    R('what', [['dan', 'Vse, ves dan'], ['kosila', 'Samo kosila']]);
    R('trips', [[1, 'Enkrat na teden', 'Vse kupiš ' + onDay(C.trips[2][0])], [2, 'Dvakrat na teden', Cap(onDay(C.trips[2][0])) + ' in ' + onDay(C.trips[2][1])]]);
    R('big', [[false, 'Običajne'], [true, 'Večje', 'Za tretjino več']]);
    $('.foot b').textContent = w ? 'približno ' + round(w.w.cost) : '';
    $('.foot .no').hidden = !!w;
    $('.foot .main').disabled = !w;
  }
  function shut() {
    const p = $('.panel'), same = FIELDS.every(k => O[k] === S[k]) && !held;
    let r = null, how = pend;
    pend = '';
    if (how === 'fresh') {
      const now = readyFor(O), text = JSON.stringify; /* not always O.v: that one may be missing today */
      /* The week on the screen may have another number in today's file: what counts is that the dishes are others. */
      const seen = now && text(same && !S.changed ? S.ids : now.ids);
      r = now && [1, 2, 0].map(k => readyFor(Object.assign({}, O, {v: (now.v + k) % 3}))).filter(x => text(x.ids) !== seen && (x.v !== now.v || !S.changed))[0] || null;
      if (r) O.v = r.v; else how = 'none';
    }
    if (how === 'done' && !same) { r = weekFor(O); if (r && r.v !== undefined) O.v = r.v; }
    if (r) {
      const swaps = r.ids === S.ids && S.changed;
      if (held) write(LIST, null);
      Object.assign(S, O); S.changed = swaps;
      if (held || how === 'fresh') S.day = 0;
      held = null;
      make(r.ids);
    } else if (held) { C = held.C; S = held.S; W = held.W; held = null; }
    p.hidden = true; behind(false); document.body.style.overflow = '';
    draw(r ? 0 : at);
    if ($('.set')) $('.set').focus({preventScroll: true});
    if (how === 'none') say('Drugega tedna danes ni.');
    else if (r && how === 'fresh') say('To je drug teden.');
    host.changed();
  }

  /* ---- what the buttons do ---- */
  const meal = v => { const a = v.split(':'); return {i: +a[0], slot: a[1]}; };
  const A = {
    back() { back(); }, set: ask,
    day(v) {
      const n = +v, dir = n > S.day ? 1 : -1, st = $('.stage'), old = st.querySelector('.day:not(.old)'), t = document.createElement('div');
      if (n === S.day) return;
      S.day = n; keep(); hush();
      $$('.days button').forEach((b, i) => b.setAttribute('aria-pressed', i === n));
      $$('.stage .old').forEach(e => e.remove());
      t.innerHTML = day();
      const e = t.firstElementChild, o = {duration: PUSH, easing: EASE, fill: 'both'};
      if (still.matches || !e.animate || !CLIPS) { st.textContent = ''; st.appendChild(e); return; }
      old.classList.add('old'); old.setAttribute('aria-hidden', 'true'); st.appendChild(e);
      old.animate([{transform: 'none'}, {transform: `translateX(${-100 * dir}%)`}], o).onfinish = () => old.remove();
      e.animate([{transform: `translateX(${100 * dir}%)`}, {transform: 'none'}], {duration: PUSH, easing: EASE});
    },
    meal(v) { meal1 = v; hush(); $('.stage').innerHTML = day(); const b = $(`.tabs [data-v=${v}]`); if (b) b.focus({preventScroll: true}); },
    half(v) { const y = top(); tab = v; draw(y); const b = $(`.tabs [data-v=${v}]`); if (b) b.focus({preventScroll: true}); },
    recipe(v) { const x = meal(v); tab = 'ing'; go({s: 'recipe', i: x.i, slot: x.slot}); },
    other(v) {
      const x = meal(v), t = {s: 'other', i: x.i, slot: x.slot};
      go(t);
      setTimeout(() => { if (!screen) return; t.found = plan().others(S.ids, x.i, x.slot, opt(S)); if (cur() === t) draw(top(), 1); }, still.matches ? 0 : PUSH + 30);
    },
    more() { const n = $$('.pickd').length; cur().all = true; draw(top()); const b = $$('.pickd')[n]; if (b) b.focus({preventScroll: true}); },
    take(id) {
      const t = cur(), old = {ids: S.ids, changed: S.changed}, was = W.cost;
      S.changed = true; S.day = t.i; meal1 = t.slot;
      make(plan().change(S.ids, t.i, t.slot, id));
      const more = stack.length - 2, mine = turn;
      stack.splice(1, more);
      back(more); host.changed();
      setTimeout(() => { if (mine === turn && cur().s === 'week') say(Math.abs(W.cost - was) < EVEN ? 'Zamenjano. Cena ostane enaka.' : `Zamenjano. Teden stane ${price()}.`, () => { S.changed = old.changed; make(old.ids); draw(top(), 1); host.changed(); }); }, still.matches ? 30 : PUSH);
    },
    undo() { const f = undo; hush(); if (f) f(); },
    list() { if (!listed()) { tell(); keep(); } hush(); host.openMine(); },
    opt(v, b) { const k = b.dataset.k; O[k] = k === 'trips' ? +v : k === 'big' ? v === 'true' : v; fill(); const e = $(`[data-k="${k}"][data-v="${v}"]`); if (e) e.focus({preventScroll: true}); },
    stop(v) { O.level = +v; fill(); }, count(v) { O.n = Math.min(MAXP, Math.max(1, O.n + +v)); fill(); },
    done() { pend = 'done'; back(); }, fresh() { pend = 'fresh'; back(); }
  };

  /* ---- for deals.js ---- */
  function choose() {
    const k = read(KEY) || {}, l = read(LIST);
    S = {n: k.n >= 1 && k.n <= MAXP ? k.n : 2, big: k.big === true, what: SLOTS[k.what] ? k.what : 'dan', trips: k.trips === 2 ? 2 : 1, level: LEVEL[k.level] ? k.level : 1, day: 0, v: k.vv || 0, ids: null, changed: false};
    const mine = l && k.start && l.first === k.start.shop && l.until >= today() && k.offers;
    if (mine) { /* the week on her list: its own prices, and the other weeks of that day while it is still in the file */
      const same = file.starts.filter(s => s.shop === k.start.shop)[0];
      /* After the shopping the deals only say how much of what she has at home. Until then only those that still run count. */
      C = context({shop: k.start.shop, second: k.start.second, weeks: same && same.weeks}, k.start.shop < today() ? k.offers : shown(k.offers));
    } else {
      if (!newest()) throw new Error('no week today');
      C = context(newest(), shown(file.offers));
    }
    let ids = k.start && k.start.shop === C.start.shop ? (good(k.ids, S.what) ? k.ids : mine && Array.isArray(k.ids) ? mend(k.ids, S) : null) : null;
    S.changed = !!(ids && k.changed);
    const first = () => { const r = ready(); if (r) S.v = r.v; return r && r.ids; }; /* v is always the week on the screen */
    if (!ids) { S.v = 0; ids = first(); }
    if (!ids) { S.level = 1; S.what = 'dan'; S.trips = 1; S.n = 2; S.big = false; ids = first(); }
    if (!ids || plan().look(ids, opt(S)).miss.length) throw new Error('no week today');
    if (mine) S.day = Math.max(0, C.days.indexOf(today())); else if (S.changed || k.start && k.start.shop === C.start.shop) S.day = k.day >= 0 && k.day < 7 ? k.day : 0;
    make(ids);
  }
  function put() {
    box = document.createElement('div');
    box.id = 'week';
    box.innerHTML = '<div class="view"><section class="sheet"><p class="wait">Pripravljam teden iz popustov.</p></section></div><div class="dock" hidden><div class="toast" role="status" hidden></div><button type="button" class="main" data-a="list" hidden></button></div>' + PANEL;
    box.addEventListener('click', e => { const b = e.target.closest('[data-a]'); if (b && !b.disabled && box.contains(b) && S) A[b.dataset.a](b.dataset.v, b); });
    box.addEventListener('input', e => { if (e.target.type === 'range') { O.level = +e.target.value; fill(); } });
    const old = host.$('week');
    if (old) old.parentNode.removeChild(old);
    host.$('list').parentNode.insertBefore(box, host.$('list'));
    document.body.classList.add('in-week');
    host.show(); scroll(0);
  }
  /* Today's file, already found good by deals.js. Resolves when the week stands there, rejects when there is none: then cook.js. */
  function open(h, doc) {
    const mine = ++turn;
    host = h; file = doc || {offers: {}, codes: [], starts: []}; screen = 'week'; /* no file: only the week on her list */ stack = [{s: 'week'}];
    try { if (roll === null) roll = root.history.scrollRestoration; root.history.scrollRestoration = 'manual'; } catch (err) {} /* each screen keeps its own place */
    put();
    return Promise.all(host.deals()).then(shops => {
      if (mine !== turn) return;
      live = {};
      shops.forEach(shop => {
        if (shop.why === 'failed' && !shop.missing) return;
        const L = live[shop.store.id] = {lines: {}, open: !!shop.rows, until: shop.until || ''};
        (shop.rows || []).forEach(r => { L.lines[r.line] = 1; });
      });
      choose();
      draw(0, 1);
      host.changed();
    });
  }
  function leave() {
    turn++; screen = '';
    if (box) { behind(false); document.body.style.overflow = ''; if (box.parentNode) box.parentNode.removeChild(box); }
    if (held) { C = held.C; S = held.S; W = held.W; held = null; }
    document.body.classList.remove('in-week');
    if (going) { going = false; own++; }
    if (depth) { own++; root.history.go(-depth); depth = 0; } else if (!own) unroll(); /* her Back does not have to go through these screens */
  }
  root.addEventListener('popstate', popped);
  root.KinDealsWeek = {open: open, leave: leave, screen: () => screen, panel: () => !!(screen && box && !$('.panel').hidden), now: () => ({S: S, W: W, C: held ? held.C : C})};
})(window);
