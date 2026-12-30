/* KinDeals: the search field. This file finds; search-view.js draws. No network, no storage: what she types stays
   on the phone. It works on the deals the page has already loaded, so it can only show what the shops' pages show.
   Two ways to be found, and either is enough: the deal's own printed words, and the kind of food it is
   (search-words.js). A deal whose kind nobody wrote down yet is still found by its own words and by its shelf. */
(function (root) {
  'use strict';

  var MARKS = {'č': 'c', 'ć': 'c', 'š': 's', 'ž': 'z', 'đ': 'd', 'é': 'e', 'è': 'e', 'ê': 'e', 'ë': 'e', 'á': 'a', 'à': 'a',
    'â': 'a', 'ä': 'a', 'í': 'i', 'î': 'i', 'ï': 'i', 'ó': 'o', 'ô': 'o', 'ö': 'o', 'ú': 'u', 'û': 'u', 'ü': 'u', 'ñ': 'n', 'ß': 'ss'};
  /* Words that say nothing about the food. */
  var EMPTY = ' poceni ceneje ugodno ugodna akcija akcije akciji akcijah akcijska akcijski znizano znizana znizani znizanje popust popusti popusta cena cene ceno danes jutri teden tedna ta te to tega kje je so ima imajo imate rabim iscem prosim kupiti kupim kupila rada bi za v na z s iz in ali kaj pa ter kateri katera od do pri po kg g gr dag kos kilo kilogram ena en eno dva dve hocem hocemo zelim najcenejsa najcenejse najcenejsi dober dobra dobro lepo kaksno kaksen kaksna se tudi vec manj velik velika veliko velike mali mala majhen kil kili kile nedeljo nedelo praznike svez sveza sveze svezi trgovina trgovini trgovine ';
  /* A short name in a leaflet that hides the one people know. */
  var ALSO_CALLED = [[/\bpp natur/g, 'pp perutnina ptuj natur'], [/\blindor\b/g, 'lindor lindt']];
  var SHELF = {'MESO': 'meso', 'RIBE': 'ribe', 'MLEČNI IZDELKI': 'mlecni', 'SLADKO': 'sladko', 'ZA SHRAMBO': 'shramba',
    'ZAMRZNJENO': 'zamrznjeno', 'PIJAČE': 'pijace', 'KRUH IN PECIVO': 'kruh', 'SADJE IN ZELENJAVA': 'zelenjava'};
  var SHOPS = {lidl: ['lidl', 'lidlu', 'lidla'], hofer: ['hofer', 'hoferju', 'hoferja', 'hofr'], spar: ['spar', 'sparu', 'spara', 'interspar', 'despar'],
    tus: ['tus', 'tusu', 'tusa'], leclerc: ['leclerc', 'leclercu', 'eleclerc', 'leklerk'], mercator: ['mercator', 'mercatorju', 'mercatorja', 'merkator', 'merkatorju']};
  var ENDINGS = ['ovega', 'ovemu', 'ovimi', 'ovih', 'ovim', 'ovem', 'ega', 'emu', 'imi', 'ami', 'ama', 'ovo', 'ova', 'ove', 'ovi',
    'em', 'om', 'am', 'im', 'ih', 'ah', 'eh', 'ov', 'ev', 'mi', 'a', 'e', 'i', 'o', 'u'];

  var BOTH = / (in|pa|ter|ali|and) /;
  var ADJECTIVE = ['n', 'in', 'sk', 'j', 'ast', 'ck'];

  function fold(text) {
    return String(text == null ? '' : text).toLowerCase().replace(/[^\x00-\x7f]/g, function (c) { return MARKS[c] || ' '; })
      .replace(/[^a-z0-9&]+/g, ' ').replace(/([a-z]{3})&(?=[a-z]{3})/g, '$1 ').trim(); /* nuss&nougat is two words, m&m one */
  }

  /* The part of a word that stays when it is bent: odojek, odojka, odojkovo -> odojk. */
  function stem(word) {
    var w = word;
    var i, end;
    if (w.length > 3 && !/\d/.test(w)) {
      for (i = 0; i < ENDINGS.length; i++) {
        end = ENDINGS[i];
        if (w.length - end.length >= 3 && w.slice(-end.length) === end) {
          w = w.slice(0, -end.length);
          break;
        }
      }
    }
    if (w.length > 4) w = w.replace(/([^aeiou])e([nlrkc])$/, '$1$2');
    return w.replace(/rj$/, 'r');
  }

  function stems(text) {
    return fold(text).split(' ').filter(Boolean).map(stem);
  }

  /* One print rule: every part is the beginning of a word, "=part" is the whole word. */
  function printTest(rule) {
    var parts = rule.trim().split(/\s+/).map(function (p) {
      return p.charAt(0) === '=' ? ' ' + fold(p.slice(1)) + ' ' : ' ' + fold(p);
    });
    return function (padded) {
      for (var i = 0; i < parts.length; i++) if (padded.indexOf(parts[i]) < 0) return false;
      return true;
    };
  }

  function rules(text) {
    return text.split('/').map(function (r) { return r.trim(); }).filter(Boolean).map(printTest);
  }

  function any(tests, padded) {
    for (var i = 0; i < tests.length; i++) if (tests[i](padded)) return true;
    return false;
  }

  function meaningful(list) {
    var kept = list.filter(function (w) { return EMPTY.indexOf(' ' + w + ' ') < 0; });
    return kept.length ? kept : list;
  }

  function phraseKey(text) {
    return meaningful(fold(text).split(' ').filter(Boolean)).map(stem).join(' ');
  }

  function readBook(lines) {
    var kinds = {};
    var order = [];
    var phrases = {};
    var firsts = {};
    var brands = {};
    lines.forEach(function (line) {
      var part = line.split('|');
      var head = part[0].split('<');
      var id = head[0].trim();
      var words = part[2].split(',').map(function (w) { return w.trim(); }).filter(Boolean);
      var own = words.filter(function (w) { return w.charAt(0) !== '*'; });
      kinds[id] = {id: id, name: own[0] || id, said: {}, group: part[1].trim(), print: rules(part[3]), not: rules(part[4]),
        up: head[1].split(',').map(function (p) { return p.trim(); }).filter(Boolean)};
      order.push(id);
      words.forEach(function (w) {
        var into = w.charAt(0) === '*' ? brands : phrases;
        var key = phraseKey(w);
        if (!into[key]) into[key] = [];
        if (into[key].indexOf(id) < 0) into[key].push(id);
        if (into === phrases && key.indexOf(' ') < 0) kinds[id].said[key] = true;
      });
      if (own.length) {
        if (!firsts[phraseKey(own[0])]) firsts[phraseKey(own[0])] = [];
        firsts[phraseKey(own[0])].push(id);
      }
    });
    function above(id, into) {
      kinds[id].up.forEach(function (p) {
        if (!into[p]) {
          into[p] = true;
          above(p, into);
        }
      });
      return into;
    }
    order.forEach(function (id) { kinds[id].above = above(id, {}); });
    /* "kumarice" is written at pickles and at their parent: the closer kind wins. */
    Object.keys(phrases).forEach(function (key) {
      var list = firsts[key] || phrases[key];
      phrases[key] = list.filter(function (id) {
        return !list.some(function (other) { return other !== id && kinds[other].above[id]; });
      });
    });
    return {kinds: kinds, order: order, phrases: phrases, firsts: firsts, brands: brands, keys: Object.keys(phrases)};
  }

  /* What a printed name is. A dish or a sweet hides the foods that are only its flavour. */
  function kindsOf(name, section, book) {
    var padded = ' ' + fold(name) + ' ';
    var hit = {h: [], r: [], a: []};
    var direct;
    var first = stem(fold(name).split(' ')[0]);
    var called = book.firsts[first] || []; /* "Čokolada riki kokice ali kosmiči": it calls itself chocolate */
    var lead;
    book.order.forEach(function (id) {
      var k = book.kinds[id];
      if (any(k.print, padded) && (called.indexOf(id) >= 0 || !any(k.not, padded))) hit[k.group].push(id);
    });
    lead = book.phrases[first] || [];
    direct = hit.h.length ? hit.h.concat(hit.r.filter(function (id) {
      return lead.indexOf(id) >= 0 || lead.some(function (l) { return book.kinds[id].above[l]; });
    })) : hit.r;
    direct = direct.concat(hit.a);
    if (!hit.h.length && !hit.r.length && SHELF[section]) direct = direct.concat(SHELF[section]);
    return {direct: direct, known: hit.h.length + hit.r.length > 0};
  }

  /* deals: [{store, line, name, section, and more}]. The caller's objects come back untouched in the answer. */
  function makeIndex(deals, bookLines) {
    var book = readBook(bookLines || root.KinDealsSearchWords || []);
    var vocab = {};
    var rows = deals.map(function (deal, at) {
      var found = kindsOf(deal.name, deal.section, book);
      var all = {};
      var words = ALSO_CALLED.reduce(function (t, a) { return t.replace(a[0], a[1]); }, fold(deal.name)).split(' ').filter(Boolean);
      found.direct.forEach(function (id) {
        all[id] = true;
        Object.keys(book.kinds[id].above).forEach(function (up) { all[up] = true; });
      });
      words.forEach(function (w) { vocab[stem(w)] = true; });
      return {deal: deal, at: at, direct: found.direct, all: all, known: found.known, stems: words.map(stem), words: words};
    });
    return {book: book, rows: rows, vocab: vocab, words: Object.keys(vocab)};
  }

  /* Letters wrong, missing, doubled or swapped. Stops counting above max. */
  function distance(a, b, max) {
    var la = a.length, lb = b.length, prev2 = [], prev = [], cur, i, j, best, cost;
    if (Math.abs(la - lb) > max) return max + 1;
    for (j = 0; j <= lb; j++) prev[j] = j;
    for (i = 1; i <= la; i++) {
      cur = [i];
      best = i;
      for (j = 1; j <= lb; j++) {
        cost = a.charAt(i - 1) === b.charAt(j - 1) ? 0 : 1;
        cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
        if (i > 1 && j > 1 && a.charAt(i - 1) === b.charAt(j - 2) && a.charAt(i - 2) === b.charAt(j - 1)) {
          cur[j] = Math.min(cur[j], prev2[j - 2] + 1);
        }
        if (cur[j] < best) best = cur[j];
      }
      if (best > max) return max + 1;
      prev2 = prev;
      prev = cur;
    }
    return prev[lb];
  }

  function slack(length) { /* (guess, checked with the exam of 29 Dec 2026) wrong letters allowed by word length */
    return length <= 2 ? 0 : length === 3 ? 1 : length <= 5 ? 1 : length <= 8 ? 2 : 3;
  }

  function starts(word, begin) { return word.lastIndexOf(begin, 0) === 0; }

  function unique(list) {
    return list.filter(function (x, i) { return list.indexOf(x) === i; });
  }

  /* One piece of what she typed: the kinds it names and the printed words it stands for. */
  function readWord(word, index) {
    var s = stem(word);
    var book = index.book;
    var kinds = book.phrases[s] || [];
    var out = {typed: word, kinds: kinds.slice(), prints: [], fixed: ''};
    var max, near, best, i, cut, left, right;
    out.sure = true;
    if (index.vocab[s]) out.prints.push(s);
    if (out.kinds.length) return out;
    if (!out.prints.length && book.brands[s]) {
      out.kinds = book.brands[s].slice();
      out.brand = true;
      return out;
    }
    if (out.prints.length) return out;
    /* jagodni, marelična, pomarančno: the food itself, with an ending. */
    for (i = 0; i < ADJECTIVE.length; i++) {
      cut = s.slice(0, -ADJECTIVE[i].length);
      if (cut.length >= 4 && s.slice(-ADJECTIVE[i].length) === ADJECTIVE[i] && (book.phrases[cut] || index.vocab[cut])) {
        out.kinds = (book.phrases[cut] || []).slice();
        if (index.vocab[cut]) out.prints.push(cut);
        return out;
      }
    }
    /* Still typing, or a short form. */
    if (s.length >= 3) {
      book.keys.forEach(function (key) { if (starts(key, s)) out.kinds = out.kinds.concat(book.phrases[key]); });
      index.words.forEach(function (w) { if (starts(w, s)) out.prints.push(w); });
      out.kinds = unique(out.kinds);
      out.prints = unique(out.prints);
      if (out.kinds.length || out.prints.length) return out;
    }
    /* Two words written as one. */
    for (i = 3; i <= word.length - 3; i++) {
      left = stem(word.slice(0, i));
      right = stem(word.slice(i));
      cut = left + ' ' + right;
      if (book.phrases[cut]) return {typed: word, kinds: book.phrases[cut].slice(), prints: [], sure: true, fixed: word.slice(0, i) + ' ' + word.slice(i)};
    }
    /* A slip of the finger: the closest words only. */
    out.sure = false;
    if (/^\d+$/.test(word)) return out;
    max = slack(word.length);
    best = max + 1;
    near = [];
    book.keys.concat(index.words).forEach(function (key, at) {
      var d = Math.min(distance(s, key, max), key.indexOf(' ') < 0 ? distance(word, key, max) : max + 1);
      if (d > max || d / Math.min(key.length, word.length) > 0.4) return; /* 0.4 (guess): "por" is not a slip for "pivo" */
      if (word.length === 3 && key.length < 3) return;
      if (key.charAt(0) !== s.charAt(0)) d += 0.5;
      if (d < best) {
        best = d;
        near = [];
      }
      if (d === best) near.push([key, at < book.keys.length]);
    });
    near.forEach(function (n) {
      if (n[1]) out.kinds = out.kinds.concat(book.phrases[n[0]]);
      else out.prints.push(n[0]);
    });
    out.kinds = unique(out.kinds);
    out.prints = unique(out.prints);
    if (near.length) out.fixed = near[0][0];
    return out;
  }

  /* Longest known phrase first: "kislo zelje" is one thing, "zelje lidl" is a food and a shop. */
  function readQuery(text, index) {
    var raw = fold(text).split(' ').filter(Boolean);
    var shop = '';
    var pieces = [];
    var words, size, i, key;
    raw = raw.filter(function (w) {
      var id;
      for (id in SHOPS) {
        if (SHOPS[id].indexOf(w) >= 0) {
          shop = id;
          return false;
        }
      }
      return true;
    });
    function known(w) { return !!(index.book.phrases[stem(w)] || index.vocab[stem(w)]); }
    /* "red bull": the food it is, but only while no shop prints the name itself. */
    function unprinted(key) {
      return !!index.book.brands[key] && !index.rows.some(function (r) {
        return key.split(' ').every(function (s) { return r.stems.indexOf(s) >= 0; });
      });
    }
    for (i = 0; i < raw.length - 1; i++) {
      if ((!known(raw[i]) || !known(raw[i + 1])) && known(raw[i] + raw[i + 1])) raw.splice(i, 2, raw[i] + raw[i + 1]);
    }
    if (raw.some(function (w) { return !/^\d+$/.test(w); })) raw = raw.filter(function (w) { return !/^\d+$/.test(w) || raw.length > 6; });
    words = raw.length ? meaningful(raw) : [];
    i = 0;
    while (i < words.length) {
      for (size = Math.min(4, words.length - i); size > 1; size--) {
        key = words.slice(i, i + size).map(stem).join(' ');
        if (index.book.phrases[key] || unprinted(key)) break;
      }
      if (size > 1 && !index.book.phrases[key]) {
        pieces.push({typed: words.slice(i, i + size).join(' '), kinds: index.book.brands[key].slice(), prints: [], sure: true, brand: true, fixed: ''});
        i += size;
      } else if (size > 1) {
        pieces.push({typed: words.slice(i, i + size).join(' '), kinds: index.book.phrases[key].slice(), prints: [], sure: true,
          /* "svinjsko meso" is only a longer word for svinjina. */
          loose: !index.book.firsts[key] && !(size === 2 && words[i + 1] === 'meso'), all: words.slice(i, i + size).map(stem), fixed: ''});
        i += size;
      } else {
        pieces.push(readWord(words[i], index));
        i += 1;
      }
    }
    return {shop: shop, pieces: pieces, words: words, both: BOTH.test(' ' + fold(text) + ' ')};
  }

  function hasKind(row, piece) {
    return piece.kinds.some(function (id) { return row.all[id]; });
  }

  function hasPrint(row, piece) {
    if (piece.all) return piece.all.every(function (s) { return row.stems.indexOf(s) >= 0; });
    return piece.prints.some(function (s) { return row.stems.indexOf(s) >= 0; });
  }

  function saysKind(row, piece, book) {
    return piece.kinds.some(function (id) {
      return row.stems.some(function (s) {
        return book.kinds[id].said[s] || (s.length > 4 && book.kinds[id].said[s.slice(0, -1)]); /* skutni: skuta */
      });
    });
  }

  function search(text, index) {
    var q = readQuery(text, index);
    var answer = find(q, q.pieces, text, index);
    var sure, first, words;
    function below(more) {
      answer.also = answer.also.concat(more.filter(function (d) {
        return answer.items.indexOf(d) < 0 && answer.also.indexOf(d) < 0;
      }));
    }
    /* A word that means nothing here must not empty the page. */
    if (!answer.items.length && q.pieces.length > 1) {
      sure = q.pieces.filter(function (p) { return p.sure && (p.kinds.length || p.prints.length); });
      if (sure.length && sure.length < q.pieces.length) {
        first = answer;
        answer = find(q, sure, text, index);
        below(first.also);
      }
    }
    /* "goveja juha" is written at beef for soup. Whoever means the soup finds it below. */
    if (q.pieces.length === 1 && q.pieces[0].loose) {
      words = q.pieces[0].typed.split(' ').map(function (w) { return readWord(w, index); });
      below(find(q, words, text, index).items);
    }
    /* "datlji" shows dried fruit and "pujsek" the odojek: when no answer prints her word, the page says so. */
    words = q.words.map(stem); /* without the shop and words like "poceni" */
    answer.unsaid = !!answer.name && !answer.fixed && !!answer.items.length && q.pieces.length === 1 && stems(answer.name).join(' ') !== words.join(' ') &&
      !answer.items.some(function (d) {
        var row = index.rows.filter(function (r) { return r.deal === d; })[0];
        return words.some(function (w) { return row.stems.concat(row.words).some(function (p) { return starts(p, w); }); });
      });
    return answer;
  }

  function find(q, pieces, text, index) {
    var names = index.book.kinds;
    var answer = {query: text, shop: q.shop, items: [], also: [], near: [], nearName: '', name: '', fixed: ''};
    var rows = index.rows;
    var single = pieces.length === 1;
    var first, tried, level, next, exact;
    if (!pieces.length) {
      if (q.shop) answer.items = rows.filter(function (r) { return r.deal.store === q.shop; }).map(function (r) { return r.deal; });
      return answer;
    }
    first = pieces.filter(function (p) { return p.kinds.length; })[0] || pieces[0];
    /* "koline" is krvavice and pečenice. More than three names (guess) say nothing. */
    if (first.kinds.length && first.kinds.length < 4) answer.name = unique(first.kinds.map(function (id) { return names[id].name; })).join(', ');
    pieces.forEach(function (p) { if (p.fixed) answer.fixed = p.kinds.length ? names[p.kinds[0]].name : p.fixed; });
    function rank(row) {
      var score = 0;
      pieces.forEach(function (p) {
        if (hasPrint(row, p)) score += 2;
        if (p.kinds.some(function (id) { return row.direct.indexOf(id) >= 0; })) score += 2;
        if (p.kinds.length && names[p.kinds[0]] && row.stems.indexOf(stem(fold(names[p.kinds[0]].name).split(' ')[0])) >= 0) score += 1;
      });
      return score;
    }
    function sorted(list) {
      return list.map(function (r) { return [rank(r), r]; })
        .sort(function (a, b) { return b[0] - a[0] || a[1].at - b[1].at; }).map(function (x) { return x[1].deal; });
    }
    var real = [];
    var nameOnly = [];
    var half = [];
    var named = pieces.some(function (p) { return p.kinds.length; });
    rows.forEach(function (row) {
      var byKind = 0;
      var by = pieces.filter(function (p) {
        var k = hasKind(row, p);
        if (k) byKind += 1;
        return k || hasPrint(row, p) || saysKind(row, p, index.book);
      }).length;
      if (by < pieces.length) {
        /* "kruh in pecivo" asks for both. Otherwise a deal that fits only half goes below, never away. */
        if (q.both && by) real.push(row);
        else if (by && (byKind || !named)) half.push(row);
        return;
      }
      if (single && first.kinds.length && !byKind) nameOnly.push(row);
      else real.push(row);
    });
    /* "sončnično olje" is written at a wider kind: when a shop prints exactly that, only that is the answer. */
    if (single && first.loose) {
      exact = real.filter(function (row) { return hasPrint(row, first); });
      if (exact.length) {
        nameOnly = real.filter(function (row) { return exact.indexOf(row) < 0; }).concat(nameOnly);
        real = exact;
      }
    }
    /* "šunka spar": that shop first, the same thing from the others below. */
    if (q.shop) {
      nameOnly = real.filter(function (row) { return row.deal.store !== q.shop; }).concat(nameOnly);
      real = real.filter(function (row) { return row.deal.store === q.shop; });
    }
    answer.items = sorted(real);
    answer.also = sorted(nameOnly).concat(sorted(half));
    if (answer.items.length) return answer;
    /* Nothing. The nearest real thing: up from the kind she named, one step at a time. */
    tried = {};
    level = first.kinds.slice();
    while (level.length && !answer.near.length) {
      next = [];
      level.forEach(function (id) {
        var got;
        if (tried[id]) return;
        tried[id] = true;
        got = index.rows.filter(function (r) { return r.all[id]; });
        if (got.length && !answer.near.length) {
          answer.near = got.map(function (r) { return r.deal; });
          answer.nearName = names[id].name;
        }
        next = next.concat(names[id].up);
      });
      level = next;
    }
    return answer;
  }

  var api = {fold: fold, stem: stem, stems: stems, makeIndex: makeIndex, search: search, kindsOf: kindsOf, readBook: readBook, distance: distance};
  root.KinDealsSearch = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
