/* Split one printed deal line into name and prices. Nothing on the page loads this file. */
(function (root) {
  'use strict';

  /* A later start, one day, an earlier end, and a stock-out end, at the line end.
     "od 13.11. do 13.11." and "samo 12.11." are stripped before PAIR.
     "do razprodaje zalog" is matched apart so only that phrase ignores case. */
  var STOCK_DATE = / (od \d{1,2}\.\d{1,2}\. do razprodaje zalog)$/i;
  var DATE = / ((?:od \d{1,2}\.\d{1,2}\. do \d{1,2}\.\d{1,2}\.|samo \d{1,2}\.\d{1,2}\.|od \d{1,2}\.\d{1,2}\.|do \d{1,2}\.\d{1,2}\.))$/;
  var COND = ', ob nakupu';
  /* The shops a deal counts in, when not all. babasms/conditions.py writes it before the days, after a condition. */
  var ONLY = /^(.*\d,\d{2}.*), samo v ([^\d,]+?)((?: (?:od|do|samo) \d.*)?\+?)$/;
  var VOUCHER = /^(.*) (\d+,\d{2}) po odštetem bonu \(cena, ki jo plačate (\d+,\d{2})\)$/;
  var PER_KILO_PAIR = /^(.*) (\d+,\d{2})\/kg \((\d+,\d{2})\/kg\)$/;
  var PAIR = /^(.*) (\d+,\d{2}) \((\d+,\d{2})\)$/;
  var PER_KILO = /^(.*) (\d+,\d{2})\/kg$/;
  var BARE = /^(.*) (\d+,\d{2})$/;

  function cents(str) {
    var parts = String(str).split(',');
    return parseInt(parts[0], 10) * 100 + parseInt(parts[1], 10);
  }

  function euroCents(n) {
    var frac = n % 100;
    var whole = (n - frac) / 100;
    var fracText = String(frac);
    if (fracText.length < 2) fracText = '0' + fracText;
    return String(whole) + ',' + fracText + '\u00a0€';
  }

  function euro(str) {
    return euroCents(cents(str));
  }

  /* The five tails the contract names, most specific first. Name is not trimmed yet. */
  function matchPrice(rest) {
    var m = rest.match(VOUCHER);
    if (m) {
      return {name: m[1], now: m[2], nowUnit: '', was: '', wasUnit: '', till: m[3], voucher: true};
    }
    m = rest.match(PER_KILO_PAIR);
    if (m) {
      return {name: m[1], now: m[2], nowUnit: '/kg', was: m[3], wasUnit: '/kg', till: '', voucher: false};
    }
    m = rest.match(PAIR);
    if (m) {
      return {name: m[1], now: m[2], nowUnit: '', was: m[3], wasUnit: '', till: '', voucher: false};
    }
    m = rest.match(PER_KILO);
    if (m) {
      return {name: m[1], now: m[2], nowUnit: '/kg', was: '', wasUnit: '', till: '', voucher: false};
    }
    m = rest.match(BARE);
    if (m) {
      return {name: m[1], now: m[2], nowUnit: '', was: '', wasUnit: '', till: '', voucher: false};
    }
    return null;
  }

  /* ", ob nakupu …" only when the text before it is a real price tail.
     A numeral inside the condition stays in the condition. */
  function peelCond(rest) {
    var from = rest.length;
    while (from > 0) {
      var at = rest.lastIndexOf(COND, from - 1);
      if (at < 0) break;
      var condText = rest.slice(at + 2);
      var left = rest.slice(0, at);
      if (matchPrice(left)) {
        return {rest: left, cond: condText};
      }
      from = at;
    }
    return {rest: rest, cond: ''};
  }

  function takePlus(rest) {
    if (rest.charAt(rest.length - 1) === '+') {
      return {rest: rest.slice(0, -1), who: 'plus'};
    }
    return {rest: rest, who: ''};
  }

  function takeDate(rest) {
    var date = rest.match(STOCK_DATE) || rest.match(DATE);
    if (!date) return {rest: rest, when: ''};
    return {rest: rest.slice(0, date.index), when: date[1]};
  }

  function finish(hit, who, when, cond) {
    var name;
    if (!hit) return null;
    name = hit.name;
    if (!name.replace(/^\s+|\s+$/g, '')) return null;
    if (hit.voucher && who === 'plus') return null;
    if (hit.was) {
      if (hit.nowUnit !== hit.wasUnit) return null;
      if (!(cents(hit.was) > cents(hit.now))) return null;
    }
    if (hit.till && cents(hit.till) < cents(hit.now)) return null;
    return {
      name: name,
      now: hit.now,
      nowUnit: hit.nowUnit,
      was: hit.was,
      wasUnit: hit.wasUnit,
      who: hit.voucher ? 'voucher' : who,
      till: hit.till,
      when: when,
      cond: cond
    };
  }

  /* + then the date then the price. No purchase-condition peel. */
  function parseCore(line) {
    var plus = takePlus(line);
    var dated = takeDate(plus.rest);
    return finish(matchPrice(dated.rest), plus.who, dated.when, '');
  }

  /* The usual order. A condition sits before the date, so the date is taken first. */
  function parseStandard(line) {
    var plus = takePlus(line);
    var dated = takeDate(plus.rest);
    var peeled = peelCond(dated.rest);
    return finish(matchPrice(peeled.rest), plus.who, dated.when, peeled.cond);
  }

  /* ", ob nakupu …" after the date or the plus. Each comma is tried from the right. */
  function parseCondAfter(line) {
    var from = line.length;
    var at, core;
    while (from > 0) {
      at = line.lastIndexOf(COND, from - 1);
      if (at < 0) break;
      core = parseCore(line.slice(0, at));
      if (core) {
        core.cond = line.slice(at + 2);
        core.condAfter = true;
        return core;
      }
      from = at;
    }
    return null;
  }

  function parse(line) {
    var only, parsed;
    if (typeof line !== 'string' || line.length === 0) return null;
    only = line.match(ONLY);
    if (only) line = only[1] + only[3];
    parsed = parseStandard(line) || parseCondAfter(line);
    if (parsed) parsed.only = only ? 'samo v ' + only[2] : '';
    return parsed;
  }

  function summable(parsed) {
    if (!parsed) return null;
    if (parsed.nowUnit === '/kg' || parsed.wasUnit === '/kg' || /\bcena za (1 )?kg\b/i.test(parsed.name)) return null;
    if (parsed.cond) return null;
    if (parsed.who === 'voucher') return cents(parsed.till);
    return cents(parsed.now);
  }

  /* Display only. parse().name stays the file text, so a tick still matches. */
  var KEEP_CASE = {
    EU: 1, IK: 1, BBQ: 1, XXL: 1, XL: 1, XS: 1, BIO: 1, PET: 1,
    DOP: 1, DOC: 1, IGP: 1, UHT: 1, LED: 1, USB: 1, PVC: 1, HO: 1,
    MU: 1, ABC: 1, PIK: 1, MM: 1, OK: 1, TV: 1, HD: 1, SPF: 1, PH: 1,
    ZOP: 1, ZGO: 1, DOCG: 1, PP: 1
  };
  var UNIT_CASE = {KG: 1, ML: 1, DL: 1, CL: 1, KOS: 1, KOM: 1};
  var RUN_LETTER = {V: 1, S: 1, Z: 1, K: 1, O: 1, U: 1};
  var ROMAN = {I: 1, II: 1, III: 1, IV: 1, V: 1};

  function isLetterChar(ch) {
    return ch.toLowerCase() !== ch.toUpperCase();
  }

  function isUpperChar(ch) {
    return isLetterChar(ch) && ch === ch.toUpperCase();
  }

  function isLowerChar(ch) {
    return isLetterChar(ch) && ch === ch.toLowerCase();
  }

  function letterKey(word) {
    var out = '';
    var i, ch;
    for (i = 0; i < word.length; i++) {
      ch = word.charAt(i);
      if (isLetterChar(ch)) out += ch.toUpperCase();
    }
    return out;
  }

  function upperCount(word) {
    var n = 0;
    var i;
    for (i = 0; i < word.length; i++) {
      if (isUpperChar(word.charAt(i))) n += 1;
    }
    return n;
  }

  function lowerCount(word) {
    var n = 0;
    var i;
    for (i = 0; i < word.length; i++) {
      if (isLowerChar(word.charAt(i))) n += 1;
    }
    return n;
  }

  function cleanBullets(text) {
    var out;
    if (text.indexOf('\u2022') < 0) return text;
    out = text.replace(/\b(ali|in)\s*\u2022\s*/gi, function (_m, word) {
      return word.toLowerCase() + ' ';
    });
    out = out.replace(/\s*\u2022\s*/g, ', ');
    out = out.replace(/,(?:\s*,)+/g, ', ');
    out = out.replace(/ {2,}/g, ' ');
    out = out.replace(/^[\s\u2022,]+/, '');
    out = out.replace(/[\s\u2022,]+$/, '');
    return out;
  }

  function capFirst(bit) {
    var lower = bit.toLowerCase();
    var i, ch, before;
    for (i = 0; i < lower.length; i++) {
      ch = lower.charAt(i);
      if (!isLetterChar(ch)) continue;
      before = lower.slice(0, i);
      if (/[0-9]/.test(before)) return lower;
      return lower.slice(0, i) + ch.toUpperCase() + lower.slice(i + 1);
    }
    return lower;
  }

  function sentenceCase(word) {
    var bits, i, out;
    if (word.indexOf('-') >= 0 && lowerCount(word) === 0 && upperCount(word) >= 2) {
      bits = word.split('-');
      out = [];
      for (i = 0; i < bits.length; i++) out.push(capFirst(bits[i]));
      return out.join('-');
    }
    return capFirst(word);
  }

  function isRomanAfter(word, prevText) {
    var key = letterKey(word);
    var prev = letterKey(prevText || '');
    if (prev !== 'RAZRED' && prev !== 'RAZREDA') return false;
    return !!ROMAN[key];
  }

  function isMeasure(word, prevText) {
    var key = letterKey(word);
    if (!UNIT_CASE[key]) return false;
    if (prevText && /^\d+(?:[.,]\d+)?$/.test(prevText)) return true;
    if (/^\d/.test(word)) return true;
    return false;
  }

  /* A shouted counter name glued onto the product. "MESNICA" under MESO, "RIBARNICA" under RIBE. */
  var COUNTER_PREFIX = {MESNICA: 1, RIBARNICA: 1};

  function stripCounter(text) {
    var lead = /^(\S+)\s+(\S[\s\S]*)$/.exec(text);
    var rest;
    if (!lead) return text;
    if (lowerCount(lead[1]) !== 0 || upperCount(lead[1]) < 2) return text;
    if (!COUNTER_PREFIX[letterKey(lead[1])]) return text;
    rest = lead[2].replace(/^\s+/, '');
    return rest || text;
  }

  /* "Izbrana kakovost" is a mark in the middle of the shelf name, not a second title. */
  function softenMark(text) {
    return text.replace(/(\S\s+)Izbrana kakovost\b/g, function (_all, lead) {
      return lead + 'izbrana kakovost';
    });
  }

  /* House style for the shelf label. Already-clean Lidl and Spar names stay put. */
  function formatName(name) {
    var text, parts, words, shout, single, touch, i, first, prevText, key, next, changed, out;
    if (typeof name !== 'string') return name;
    text = stripCounter(cleanBullets(name));
    parts = text.split(/(\s+)/);
    words = [];
    for (i = 0; i < parts.length; i++) {
      if (parts[i] && !/^\s+$/.test(parts[i])) words.push({text: parts[i], at: i});
    }
    shout = [];
    single = [];
    touch = [];
    first = -1;
    for (i = 0; i < words.length; i++) {
      if (first < 0) first = i;
      key = letterKey(words[i].text);
      shout[i] = lowerCount(words[i].text) === 0 && upperCount(words[i].text) >= 2;
      single[i] = lowerCount(words[i].text) === 0 && key.length === 1 && !!RUN_LETTER[key];
      touch[i] = false;
    }
    changed = true;
    while (changed) {
      changed = false;
      for (i = 0; i < words.length; i++) {
        if (!single[i] || touch[i]) continue;
        if ((i > 0 && (shout[i - 1] || touch[i - 1])) || (i + 1 < words.length && (shout[i + 1] || touch[i + 1]))) {
          touch[i] = true;
          changed = true;
        }
      }
    }
    changed = text !== name;
    for (i = 0; i < words.length; i++) {
      prevText = i > 0 ? words[i - 1].text : '';
      key = letterKey(words[i].text);
      next = words[i].text;
      if (isRomanAfter(words[i].text, prevText)) {
        next = words[i].text;
      } else if (shout[i] && KEEP_CASE[key]) {
        next = words[i].text;
      } else if (shout[i] && key === 'DR' && words[i].text.indexOf('.') >= 0) {
        next = words[i].text.replace(/dr\./i, 'Dr.');
      } else if (shout[i] && isMeasure(words[i].text, prevText)) {
        next = words[i].text.toLowerCase();
      } else if (shout[i] && i === first) {
        next = sentenceCase(words[i].text);
      } else if (shout[i]) {
        next = words[i].text.toLowerCase();
      } else if (touch[i] && !(key === 'S' && i === first)) {
        next = words[i].text.toLowerCase();
      }
      if (next !== words[i].text) {
        parts[words[i].at] = next;
        changed = true;
      }
    }
    out = changed ? parts.join('') : name;
    return softenMark(out);
  }

  var api = {
    parse: parse,
    cents: cents,
    euro: euro,
    euroCents: euroCents,
    summable: summable,
    formatName: formatName
  };
  root.KinDealsPrice = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
