/* The icon: the approved lines, no name (Aleksej, 9 Nov 2026).
   The look is the shelf price tag (Aleksej approved Fable's page, 10 Nov 2026).
   A private preview parameter opens one kmalu store the way it would look live. The page reads it and never writes it into a link.
   The date reader is babasms/dates.py read_span. readSpan here is the same function.
   The page hides a line that has ended. A line that starts later, inside the leaflet window, is drawn under a start-day heading. The pipeline has its own cut.
   The send day follows store.days. */
(function (root) {
  'use strict';

  var PRICE = /\d,\d{2}/;
  var PUBLIC = 'https://aleksejlazarevic-source.github.io/babasms-web/t/';
  /* The words on the screen that are not deal lines. Aleksej approved these with the look, 10 Nov 2026. */
  var MISSING = 'Novih popustov še\u00a0ni.'; /* the last two words stay on one line */
  var OFFLINE = 'Popustov ni mogoče naložiti.';
  var OFFLINE_HOW = 'Preveri internetno povezavo.';
  var LATER = 'Poglej malo pozneje.';
  var RETRY = 'Poskusi znova';
  var RETRYING = 'Preverjam …';
  var CHECKED = 'Preverjeno ob ';
  var STORES = 'Trgovine';
  var SHUT = 'še ni na voljo';
  /* "od ponedeljka", "od četrtka": Sunday is 0, as in getUTCDay. */
  var WEEKDAY_FROM = ['nedelje', 'ponedeljka', 'torka', 'srede', 'četrtka', 'petka', 'sobote'];
  /* Nominative, for the closed-day line. Sunday is 0, as in getUTCDay. Not WEEKDAY_FROM. */
  var WEEKDAY = ['nedelja', 'ponedeljek', 'torek', 'sreda', 'četrtek', 'petek', 'sobota'];
  /* Used only when the file probe cannot run (no network). A published store is one whose file answered. */
  var READABLE = {lidl: true};
  /* Shown when stores.json cannot be read. Same ids, live, days and auto as t2/stores.json.
     A hidden auto store says kmalu. */
  var KNOWN = [
    {id: 'lidl', name: 'Lidl', days: ['mon', 'thu'], live: false, order: 1, auto: true},
    {id: 'tus', name: 'Tuš', days: ['wed', 'fri'], live: false, soon: true, order: 2, auto: true},
    {id: 'hofer', name: 'Hofer', days: ['mon', 'thu'], live: false, soon: true, order: 3, auto: true},
    {id: 'spar', name: 'Spar', days: ['wed'], live: false, soon: true, order: 4, auto: true},
    {id: 'leclerc', name: 'E.Leclerc', days: ['wed'], live: false, soon: true, order: 5, auto: true},
    {id: 'mercator', name: 'Mercator', days: ['thu'], live: false, soon: true, order: 6, auto: true}
  ];
  /* Coming back to the icon asks the network again after this long. One minute is a guess, 9 Nov 2026. */
  var STALE_MS = 60000;
  var DAY = /^\d{4}-\d{2}-\d{2}$/;
  /* How many earlier send days the page looks back when a day's file is missing (T3.4b).
     Guess, 10 Nov 2026: two weeks of Monday and Thursday files. */
  var LOOK_BACK = 4;
  /* Aleksej, 12 Nov 2026: hide a brief once it is more than 7 days past the
     leaflet's own printed end. The seventh day is still shown. */
  var BRIEF_KEEP_DAYS = 7;
  /* Same slack as babasms/dates.py. A day further than this from the anchor is the other year. */
  var SLACK_DAYS = 200;

  function pad(n) { return (n < 10 ? '0' : '') + n; }

  function parseIso(iso) {
    var p = iso.split('-');
    return new Date(Date.UTC(+p[0], +p[1] - 1, +p[2]));
  }

  function isoOf(d) {
    return d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate());
  }

  function addDays(d, n) {
    return new Date(d.getTime() + n * 86400000); /* one day in ms */
  }

  function shortDate(d) {
    return d.getUTCDate() + '.' + (d.getUTCMonth() + 1) + '.';
  }

  function ljubljanaToday(now) {
    var fmt = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Europe/Ljubljana', year: 'numeric', month: '2-digit', day: '2-digit'
    });
    return parseIso(fmt.format(now || new Date()));
  }

  var DAY_NAME = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];

  function validSendDay(today, store) {
    var names = store && store.days && store.days.length ? store.days : null;
    if (!names) {
      var py0 = (today.getUTCDay() + 6) % 7; /* Monday is 0, as in Python */
      var thursday = addDays(today, -((py0 - 3 + 7) % 7));
      var monday = addDays(thursday, 4); /* Monday is 4 days after Thursday */
      return monday.getTime() <= today.getTime() ? monday : thursday;
    }
    for (var back = 0; back < 7; back++) {
      var day = addDays(today, -back);
      if (names.indexOf(DAY_NAME[(day.getUTCDay() + 6) % 7]) >= 0) return day;
    }
    return today;
  }

  /* Printed day.month. The twin of babasms/dates.py read_span.
     tests/fixtures/date-spans.json is the list both must pass.
     'samo D.M.' is that one day. The end of a range is read from the range's start. */
  function placed(day, month, anchor) {
    var year = anchor.getUTCFullYear();
    function at(y) {
      var found = new Date(Date.UTC(y, month - 1, day));
      if (found.getUTCFullYear() !== y || found.getUTCMonth() !== month - 1 || found.getUTCDate() !== day) {
        throw new Error('bad date');
      }
      return found;
    }
    var found = at(year);
    var slack = SLACK_DAYS * 86400000;
    if (found.getTime() < anchor.getTime() - slack) found = at(year + 1);
    else if (found.getTime() > anchor.getTime() + slack) found = at(year - 1);
    return found;
  }

  function readSpan(text, anchor, windowStart, windowEnd) {
    var samo = /(?:^|\s)samo (\d{1,2})\.(\d{1,2})\./.exec(text);
    var rangeSl, rangeEn, range, od, done, start, end;
    if (samo) {
      start = placed(+samo[1], +samo[2], anchor);
      return {from: start, to: start, token: 'samo'};
    }
    rangeSl = /(?:^|\s)od (\d{1,2})\.(\d{1,2})\. do (\d{1,2})\.(\d{1,2})\./.exec(text);
    rangeEn = rangeSl ? null : /(?:^|\s)from (\d{1,2})\.(\d{1,2})\. to (\d{1,2})\.(\d{1,2})\./.exec(text);
    range = rangeSl || rangeEn;
    if (range) {
      start = placed(+range[1], +range[2], anchor);
      end = placed(+range[3], +range[4], start);
      return {from: start, to: end, token: 'range'};
    }
    od = /(?:^|\s)od (\d{1,2})\.(\d{1,2})\./.exec(text);
    if (od) {
      start = placed(+od[1], +od[2], anchor);
      end = windowStart && windowEnd ? windowEnd : null;
      return {from: start, to: end, token: 'od'};
    }
    done = /(?:^|\s)do (\d{1,2})\.(\d{1,2})\./.exec(text);
    if (done) {
      end = placed(+done[1], +done[2], anchor);
      start = windowStart && windowEnd ? windowStart : null;
      return {from: start, to: end, token: 'do'};
    }
    if (windowStart && windowEnd) return {from: windowStart, to: windowEnd, token: ''};
    return null;
  }

  /* "N) VELJA 13.–14. 11. 2026" and "VELJA 11.–17. 11. 2026".
     A "samo za pregled" mark on the same line does not change the dates.
     A missing year is placed from the anchor, the same way readSpan places a day. */
  function blockSpan(line, anchor) {
    var same, two, month, year, start, end;
    if (PRICE.test(line)) return null;
    if (!/velja(?![a-z])/i.test(line)) return null;
    try {
      /* Two full dates first. "4. 11.–14. 11." contains "11.–14. 11.", which is not the window. */
      two = /(\d{1,2})\.\s*(\d{1,2})\.(?:\s*(\d{4}))?\s*[–—-]\s*(\d{1,2})\.\s*(\d{1,2})\.(?:\s*(\d{4}))?/.exec(line);
      same = two ? null : /(\d{1,2})\.\s*[–—-]\s*(\d{1,2})\.\s*(\d{1,2})\.(?:\s*(\d{4}))?/.exec(line);
      if (same && +same[2] >= +same[1]) {
        month = +same[3];
        if (same[4]) {
          year = +same[4];
          start = new Date(Date.UTC(year, month - 1, +same[1]));
          end = new Date(Date.UTC(year, month - 1, +same[2]));
          if (start.getUTCFullYear() !== year || start.getUTCMonth() !== month - 1 || start.getUTCDate() !== +same[1]) return null;
          if (end.getUTCFullYear() !== year || end.getUTCMonth() !== month - 1 || end.getUTCDate() !== +same[2]) return null;
        } else {
          start = placed(+same[1], month, anchor);
          end = placed(+same[2], month, start);
        }
        if (end < start) return null;
        return {from: start, to: end};
      }
      if (!two) return null;
      if (two[3]) {
        year = +two[3];
        start = new Date(Date.UTC(year, +two[2] - 1, +two[1]));
        if (start.getUTCFullYear() !== year || start.getUTCMonth() !== +two[2] - 1 || start.getUTCDate() !== +two[1]) return null;
      } else start = placed(+two[1], +two[2], anchor);
      if (two[6]) {
        year = +two[6];
        end = new Date(Date.UTC(year, +two[5] - 1, +two[4]));
        if (end.getUTCFullYear() !== year || end.getUTCMonth() !== +two[5] - 1 || end.getUTCDate() !== +two[4]) return null;
      } else end = placed(+two[4], +two[5], start);
      if (end < start) {
        if (two[3] || two[6]) return null;
        end = new Date(Date.UTC(end.getUTCFullYear() + 1, end.getUTCMonth(), end.getUTCDate()));
      }
      return {from: start, to: end};
    } catch (err) {
      return null;
    }
  }

  /* Day before the next named drop after start. Monday is 0 in DAY_NAME, Sunday is 0 in getUTCDay.
     A Hofer line that says "do razprodaje zalog" uses this as its internal end. */
  function stockHideAfter(start, storeDays) {
    var drops = {};
    var found = false;
    var i, name, index, cursor;
    if (!start || !storeDays || !storeDays.length) return null;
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
      if (drops[cursor.getUTCDay()]) return addDays(cursor, -1);
      cursor = addDays(cursor, 1);
    }
    return null;
  }

  /* The day before the start is "OD JUTRI". Any earlier morning names the weekday. */
  function laterHeading(start, today) {
    if (start.getTime() === addDays(today, 1).getTime()) return 'OD JUTRI';
    return 'OD ' + WEEKDAY_FROM[start.getUTCDay()].toUpperCase() + ' ' + shortDate(start);
  }

  /* True once today is more than BRIEF_KEEP_DAYS past the printed end.
     A file with no header is not hidden here. */
  function pastBriefCap(text, todayIso) {
    var today = parseIso(todayIso);
    var lines, body, header;
    if (!text) return false;
    lines = String(text).replace(/\n$/, '').split('\n');
    if (!lines.length || lines[0].trim() !== 'BABASMS1') return false;
    body = lines.slice(1);
    while (body.length && body[0] === '') body.shift();
    if (!body.length) return false;
    header = readSpan(body[0], today, null, null);
    if (!header || header.token !== 'range' || !header.to) return false;
    return today.getTime() > addDays(header.to, BRIEF_KEEP_DAYS).getTime();
  }

  function liveStores(list) {
    return (list || []).filter(function (s) { return s && s.live === true; })
      .slice().sort(function (a, b) { return (a.order || 0) - (b.order || 0); });
  }

  /* carried: the asked day's own file is missing and this is an earlier batch (T3.4b).
     A line is shown on the viewer's today when that day is inside its own dates.
     No token means the leaflet's first morning through its last day.
     "od D.M." starts that morning. "do D.M." ends that day.
     "od D.M. do D.M." ends on the do date. "samo D.M." is that one day.
     "od D.M. do razprodaje zalog" ends the day before the next drop in storeDays.
     No token uses the block heading's dates when the heading has them, otherwise the window.
     A line that starts later, and whose start is inside the window, is not mixed into today's sections.
     Once that last day is past, a carried file keeps only a line with its own later end. */
  function showText(approved, dayIso, carried, storeDays) {
    var today = parseIso(dayIso);
    var lines = approved.replace(/\n$/, '').split('\n');
    if (!lines.length || lines[0].trim() !== 'BABASMS1') throw new Error('no marker');
    var body = lines.slice(1);
    while (body.length && body[0] === '') body.shift();
    if (!body.length) throw new Error('no greeting');
    var greeting = body[0];
    var header = readSpan(greeting, today, null, null);
    if (!header || header.token !== 'range') throw new Error('no window');
    var windowStart = header.from;
    var windowEnd = header.to;
    var sl = !/(?:^|\s)from \d{1,2}\.\d{1,2}\. to /.test(greeting);
    var carry = !!carried && today > windowEnd;
    if (today < windowStart || (today > windowEnd && !carry)) {
      return {kind: 'outside', lines: [
        'Ti popusti veljajo od ' + shortDate(windowStart) + ' do ' + shortDate(windowEnd)
      ]};
    }
    var lastEnd = windowStart;
    var blockFrom = null;
    var blockTo = null;
    var currentSection = '';
    var laterLines = [];
    var endedLines = [];
    var ends = {}; /* the last day of each line, by its start day when that is still ahead: the search prints it */
    var laterByStart = {};
    var laterOrder = [];

    function lineSpan(line) {
      var span = readSpan(line, windowStart, windowStart, windowEnd);
      if (span.token) return span;
      if (blockFrom && blockTo) return {from: blockFrom, to: blockTo, token: 'block'};
      return span;
    }

    function addLater(line, start) {
      var key = isoOf(start);
      var block = laterByStart[key];
      var sections, last;
      if (!block) {
        block = {heading: laterHeading(start, today), start: key, sections: []};
        laterByStart[key] = block;
        laterOrder.push(block);
      }
      sections = block.sections;
      last = sections.length ? sections[sections.length - 1] : null;
      if (!last || last.name !== currentSection) {
        last = {name: currentSection, lines: []};
        sections.push(last);
      }
      last.lines.push(line);
      laterLines.push(line);
    }

    function keepEnd(key, day) {
      var iso = isoOf(day);
      if (!ends[key] || ends[key] < iso) ends[key] = iso;
    }

    /* Past the leaflet, a carried line with no end day ended with the leaflet.
       samo, a printed range, do, and a dated block each name their own last day. */
    function take(line) {
      var span = lineSpan(line);
      var own = span.token === 'samo' || span.token === 'range' || span.token === 'do' || span.token === 'block';
      var validFrom, validTo, cap;
      if (carry && !own) return;
      validFrom = span.from;
      validTo = span.to;
      if (span.token === 'od' && validFrom && validTo && storeDays && storeDays.length && /do razprodaje zalog/i.test(line)) {
        cap = stockHideAfter(validFrom, storeDays);
        if (cap && cap.getTime() < validTo.getTime()) validTo = cap;
      }
      if (validTo >= today && validFrom <= today) {
        if (validTo > lastEnd) lastEnd = validTo;
        keepEnd(line, validTo);
        section.push(line);
        return;
      }
      if (validFrom > today && validTo >= today && validFrom >= windowStart && validFrom <= windowEnd) {
        addLater(line, validFrom);
        keepEnd(isoOf(validFrom) + line, validTo);
        return;
      }
      if (validTo < today) endedLines.push(line);
    }

    function setBlock(line) {
      var span = blockSpan(line, windowStart);
      if (!span) {
        /* An unreadable VELJA must not keep the previous block's dates. */
        if (isValidity(line)) {
          blockFrom = null;
          blockTo = null;
        }
        return false;
      }
      blockFrom = span.from;
      blockTo = span.to;
      return true;
    }

    function sortedLater() {
      laterOrder.sort(function (a, b) {
        if (a.start < b.start) return -1;
        if (a.start > b.start) return 1;
        return 0;
      });
      return laterOrder;
    }

    var kept = false;
    var out = [greeting];
    var section = [];
    var footer = '';

    function flush() {
      var any = section.some(function (line) { return PRICE.test(line); });
      if (any) {
        kept = true;
        if (out.length && out[out.length - 1] !== '') out.push('');
        out = out.concat(section);
      }
      section = [];
    }

    var hideBatch = false;
    for (var i = 1; i < body.length; i++) {
      var line = body[i];
      if (line === '') continue;
      /* A block heading that still says "samo za pregled" is read by its dates.
         A loose internal line, or a marked heading with no dates, stays hidden. */
      if (isInternal(line)) {
        if (setBlock(line)) {
          hideBatch = false;
          continue;
        }
        if (isValidity(line) || /^\s*\d+\)/.test(line)) hideBatch = true;
        continue;
      }
      if (hideBatch) {
        if (isValidity(line) || /^\s*\d+\)/.test(line)) hideBatch = false;
        continue;
      }
      if (PRICE.test(line)) {
        take(line);
        continue;
      }
      if (isValidity(line)) {
        setBlock(line);
        continue;
      }
      /* "Babi, …" is the preamble. The greeting already names the store. */
      if (line.indexOf('Babi,') === 0) continue;
      if (isHeading(line)) {
        flush();
        currentSection = line;
        section.push(line);
        continue;
      }
      flush();
      footer = line;
    }
    flush();
    if (!kept && carry) {
      return {kind: 'none', lines: [MISSING], later: [], laterLines: laterLines, ended: endedLines};
    }
    /* The header stays the leaflet's own printed dates. (Aleksej, 12 Nov 2026.) */
    out[0] = out[0].replace('{IME}, ', '').replace('Babi, ', '');
    if (!kept && laterOrder.length) kept = true;
    if (!kept) {
      var prev = stockHideAfter(windowEnd, storeDays);
      var days = (sl ? 'nedeljo,ponedeljek,torek,sredo,četrtek,petek,soboto'
        : 'Sunday,Monday,Tuesday,Wednesday,Thursday,Friday,Saturday').split(',');
      var m = (sl ? /to so\s+([^\s]+)\s+popusti/i : /(?:here|these) are\s+([^']+)'s\b/i).exec(out[0]);
      var who = m && m[1] ? m[1] + (sl ? 'h ' : ' ') : '';
      var tail = prev ? (sl ? ' Naslednji pridejo v ' : ' The next ones come on ') + days[addDays(prev, 1).getUTCDay()] + '.' : '';
      var sentence = (sl ? 'Danes ni več veljavnih ' + who + 'popustov.' : 'No ' + who + 'deals are still on today.') + tail;
      return {kind: 'empty', lines: [sentence], later: [], laterLines: laterLines, ended: endedLines};
    }
    if (footer) out = out.concat(['', footer]);
    /* until is the last day this draw already worked out: the leaflet end, or the
       carried batch's last kept day. lines stay today's deals. later is the start-day blocks. */
    return {
      kind: 'deals', lines: out, until: isoOf(carry ? lastEnd : windowEnd),
      later: sortedLater(), laterLines: laterLines, ended: endedLines, ends: ends
    };
  }

  function fresh(url) {
    return url + (url.indexOf('?') >= 0 ? '&' : '?') + 'fresh=' + Date.now();
  }

  function previousSendDay(dayIso, store) {
    return isoOf(validSendDay(addDays(parseIso(dayIso), -1), store));
  }

  function fileUrl(store, fileDay) {
    if (store && store.id) return PUBLIC + store.id + '/' + fileDay + '/brief-sl.txt';
    return PUBLIC + fileDay + '/brief-sl.txt';
  }

  /* The asked day's file, or when it is missing the newest earlier batch, cut to the lines
     still valid on the asked day (T3.4b, 10 Nov 2026). CLAUDE.md: a missed morning does
     not leave the page empty. fetcher is window.fetch on the page and a fake in the test.
     A 404 is a missing file and may look back. A 503 is the worker's never-saved answer
     and may look back; the offline message is only when every looked-up day came back 503.
     Any other status, a rejected fetch, or a rejected body throws before the legacy URL
     and before an earlier leaflet. A server error must not be drawn as an older batch. */
  function loadBatch(dayIso, fetcher, store) {
    var missing = {kind: 'missing', lines: [MISSING]};
    /* A 404 is "this day was not published". A 503 is the same question offline:
       the service worker has no saved copy of that file, so it cannot be a 404.
       Friday asks for Friday's file, which was never a send day, then has to
       walk back to Thursday's saved brief. Giving up on the 503 hides that brief.
       down stays set so a phone with nothing saved still says it is offline,
       not that the week is missing. */
    function get(url) {
      return fetcher(fresh(url), {cache: 'no-store'}).then(function (res) {
        if (res.status === 404) return {text: null, down: false};
        if (res.status === 503) return {text: null, down: true};
        if (!res.ok) throw new Error('fetch');
        return res.text().then(function (body) {
          return {text: body, down: false};
        });
      }, function () {
        return {text: null, down: true};
      });
    }
    function getDay(fileDay) {
      return get(fileUrl(store, fileDay)).then(function (got) {
        if (got.text != null || !store || store.id !== 'lidl') return got;
        return get(PUBLIC + fileDay + '/brief-sl.txt').then(function (alt) {
          if (alt.text != null) return alt;
          return {text: null, down: got.down || alt.down};
        });
      });
    }
    return getDay(dayIso).then(function (got) {
      var shownNow;
      if (got.text != null && !pastBriefCap(got.text, dayIso)) {
        shownNow = showText(got.text, dayIso, false, store && store.days);
        if (shownNow && shownNow.kind === 'deals') shownNow.fileDay = dayIso;
        return shownNow;
      }
      var fileDay = dayIso;
      var tries = 0;
      var down = got.down;
      function earlier() {
        if (tries >= LOOK_BACK) {
          if (down) return {kind: 'offline', lines: [OFFLINE]};
          return missing;
        }
        tries += 1;
        fileDay = previousSendDay(fileDay, store);
        return getDay(fileDay).then(function (old) {
          down = down || old.down;
          if (old.text == null || pastBriefCap(old.text, dayIso)) return earlier();
          var shown = showText(old.text, dayIso, true, store && store.days);
          if (shown && shown.kind === 'deals') shown.fileDay = fileDay;
          return shown.kind === 'deals' ? shown : missing;
        });
      }
      return earlier();
    });
  }

  function pageSearch() {
    if (typeof location === 'undefined' || !location || location.search == null) return '';
    return location.search;
  }

  /* The preview parameter names one hidden store. A live id, or one that is not
     in the list, is ignored so the page stays as it is. */
  function askedPreview() {
    var q = new URLSearchParams(pageSearch()).get('preview');
    return q == null ? '' : q;
  }

  function previewTarget(list) {
    var id = askedPreview();
    if (!id) return null;
    var found = (list || []).filter(function (s) {
      return s && s.id === id && s.soon === true && s.live !== true;
    });
    return found.length === 1 ? found[0] : null;
  }

  function queryDay() {
    var q = new URLSearchParams(pageSearch()).get('day');
    return (q && DAY.test(q)) ? q : '';
  }

  function askedDay() {
    /* The morning in Ljubljana, not the send day. A line that starts Friday is
       hidden on Thursday and shown on Friday. Sunday drops a line that ended
       Saturday. The file is still the send day's: loadBatch looks back.
       A future ?day= would open Monday's list before Monday. Only today or a
       past morning is accepted. Anything later is the same as no query. */
    var today = isoOf(ljubljanaToday(new Date()));
    var q = queryDay();
    if (q && q <= today) return q;
    return today;
  }

  function byOrder(list) {
    return (list || []).filter(function (s) { return s && s.id && s.name; })
      .slice().sort(function (a, b) { return (a.order || 0) - (b.order || 0); });
  }

  /* An auto store is open only when this load's state.json said show.
     The page keeps no copy of that file. Offline, or a cached show, is not show. */
  function shownAuto(store) {
    return !!(store && store.auto === true && store.stateShow === true && store.probeError !== true);
  }

  /* She can open a store when he has set it live, or when a fresh state.json
     says an auto store shows, or when this page's private preview names that
     kmalu store, and this page can read its file. */
  function canOpen(store, files) {
    if (!store) return false;
    if (liveStores([store]).length !== 1 && !shownAuto(store) && !previewTarget([store])) return false;
    if (files) return files[store.id] === true;
    if (store && Object.prototype.hasOwnProperty.call(store, 'readable')) return store.readable === true;
    return READABLE[store.id] === true;
  }

  /* What to draw for one answer from the network. The deal lines are showText's, unchanged. */
  function viewOf(got, dayIso) {
    if (got.kind === 'deals') return {type: 'deals', lines: got.lines, until: got.until, later: got.later || []};
    if (got.kind === 'missing') {
      var d = parseIso(dayIso);
      return {type: 'message', title: MISSING, body:
        'Popusti od ' + WEEKDAY_FROM[d.getUTCDay()] + ', ' + shortDate(d) + ', še niso na strani. ' + LATER};
    }
    if (got.kind === 'offline') return {type: 'message', title: OFFLINE, body: OFFLINE_HOW};
    if (got.kind === 'outside') return {type: 'message', title: MISSING, body: got.lines.join(' ')};
    if (got.kind === 'none') return {type: 'message', title: MISSING, body: LATER};
    /* 'empty': "Danes ni več veljavnih … Naslednji pridejo v …" The first sentence is the heading. */
    var text = got.lines.join(' ');
    var cut = text.indexOf('. ');
    if (cut < 0) return {type: 'message', title: text, body: ''};
    return {type: 'message', title: text.slice(0, cut + 1), body: text.slice(cut + 2)};
  }

  /* "velja" as its own word. "veljajo" is a sentence, not a second date. */
  var INTERNAL = /samo za pregled|not valid|preview/i;
  var RANGE_ONLY = /^\s*\d{1,2}\.(\s*\d{1,2}\.)?(\s*\d{4})?\s*[–—-]\s*\d{1,2}\.\s*\d{1,2}\.(\s*\d{4})?\s*$/;

  function isInternal(line) {
    return INTERNAL.test(line);
  }

  function isValidity(line) {
    if (PRICE.test(line)) return false;
    return /velja(?![a-z])/i.test(line) || RANGE_ONLY.test(line);
  }

  function isHeading(line) {
    var t = line.trim();
    if (PRICE.test(t) || isInternal(t) || isValidity(t)) return false;
    if (t.toLowerCase() === t.toUpperCase()) return false;
    if (t.charAt(0) === '+' || /[.!?]$/.test(t)) return false;
    if (t.toUpperCase() === t) return true;
    return t.split(/\s+/).length <= 5; /* five words: guess, 11 Nov 2026, so Hofer's title lines count */
  }

  /* One of: first line, section name, deal line, store note. Blank lines are spacing, drawn by the CSS. */
  function kindOf(line, index) {
    if (index === 0) return 'greeting';
    if (PRICE.test(line)) return 'deal';
    if (line === 'OD JUTRI' || /^OD [A-ZČŠŽ]+ \d{1,2}\.\d{1,2}\.$/.test(line)) return 'later';
    return isHeading(line) ? 'section' : 'note';
  }

  function clock(now) {
    return now.getHours() + ':' + pad(now.getMinutes());
  }

  function $(id) { return document.getElementById(id); }

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }

  var stores = [];
  var current = null; /* the store on the screen, or null on the list */
  var shown = '';     /* what is drawn now, so the same lines are not drawn twice */
  var lastLoad = 0;
  /* The screen stays awake while a leaflet is open. Nazaj, or the page going
     into the background, lets the phone lock. A phone without wakeLock, or a
     request it refuses, changes nothing on the screen. (Aleksej, 12 Nov 2026.) */
  var screenLock = null;
  var screenGen = 0;
  var screenAsked = false;
  /* On for every open of deals.html. Aleksej, 14 Nov 2026. */
  var LIST_ON = true;
  var picks = null;
  var batchUntil = null;
  /* page/closed-days.json once it has arrived. Null until then, and after a failed read. */
  var closedDoc = null;
  var closedState = 'pending';
  /* The deals view on the screen. A message view leaves this empty, so a late file
     does not touch #text while she is reading "missing" or "offline". */
  var dealsView = null;
  var placeBook = null;
  var placeOn = false;   /* false while a resume must not overwrite her place */
  var placeTimer = 0;
  var resumeHold = false;
  var resumeName = '';
  var drawnDay = '';
  var kitchen = null; /* today's cook.json, once it and cook.js are here */
  var cookFiles = {dishes: {}, code: {}};
  var weekFiles = {dishes: {}, plan: {}, code: {}, look: null, list: {}}; /* the planned week, with the first press on Kuhinja */
  var weekTurn = 0;
  var weekWait = false;
  var PLACE_MS = 250; /* guess: how often a scroll may write her place */
  /* Folder date of the brief that actually loaded, per store. Photos live beside that file. */
  var fileDays = {};
  var wakeReady = false;
  var probeGen = 0;
  var early = root.KinDealsEarly || {}; /* asked by deals.html while this file was on its way */
  var answers = {};
  var compareTask = null;
  var compareState = 'pending';
  var compareDoc = null; /* the compare.json last told to Navigacija */
  var WEEK_TIMEOUT_MS = 15000; /* guess: then Kuhinja shows its dishes without a plan */
  var COMPARE_TIMEOUT_MS = 8000; /* guess: stall guard for compare.js / compare.json */

  function notifyTrip() {
    try {
      if (root.KinDealsTrip && typeof root.KinDealsTrip.refresh === 'function') {
        root.KinDealsTrip.refresh();
      }
    } catch (err) {}
  }

  function bookShelf() {
    return root.localStorage;
  }

  function tickBook() {
    if (!picks) picks = root.KinDealsPicks.open(bookShelf());
    return picks;
  }

  function placeApi() {
    if (!placeBook) placeBook = root.KinDealsPlace.open(bookShelf());
    return placeBook;
  }

  function storeById(id) {
    var i;
    for (i = 0; i < stores.length; i++) {
      if (stores[i].id === id) return stores[i];
    }
    return null;
  }

  /* A live store whose file answered, or one the network could not check.
     A 404 is not openable. probeError is set only after a failed fetch. */
  function fileReady(store) {
    if (store && store.auto === true) {
      if (!shownAuto(store)) return false;
      return canOpen(store);
    }
    if (store && store.probeError === true && liveStores([store]).length === 1) return true;
    return canOpen(store);
  }

  /* True when this fetched state.json may open an auto store. reachable false
     is offline: a saved "show" is ignored. A missing end, or one before today, hides it. */
  function applyState(store, doc, todayIso, reachable) {
    if (store) store.stateShow = false;
    if (store) store.stateEnd = (doc && typeof doc.end === 'string') ? doc.end : null;
    if (!store || store.auto !== true || !reachable || !doc || typeof doc !== 'object') return false;
    if (doc.show !== true || typeof doc.end !== 'string' || !DAY.test(doc.end)) return false;
    if (doc.end < todayIso) return false;
    store.stateShow = true;
    return true;
  }

  function stateUrl(store) {
    return PUBLIC + store.id + '/state.json';
  }

  function dealsOpen(store) {
    return fileReady(store) && (!store.soon || shownAuto(store));
  }

  function untilOf(storeId) {
    var raw;
    var data;
    try {
      raw = bookShelf().getItem('kindeals.picks');
    } catch (e) {
      return null;
    }
    if (!raw) return null;
    try {
      data = JSON.parse(raw);
    } catch (e2) {
      return null;
    }
    if (!data || !data.stores || !data.stores[storeId]) return null;
    return data.stores[storeId].until;
  }

  /* Two food headings can share a name. The date lives on the black strip, so the
     saved place keeps it in data-place and the yellow strip stays one line. */
  function placeLabel(node) {
    var marked;
    if (!node) return '';
    if (node.getAttribute) {
      marked = node.getAttribute('data-place');
      if (marked) return marked;
    }
    return node.textContent || '';
  }

  function sectionName() {
    var nodes = document.querySelectorAll('#text h2.section');
    var headings = [];
    var i;
    var bar = $('bar');
    var bottom = bar ? bar.getBoundingClientRect().bottom : 0;
    for (i = 0; i < nodes.length; i++) {
      headings.push({text: placeLabel(nodes[i]), top: nodes[i].getBoundingClientRect().top});
    }
    return root.KinDealsPlace.sectionAt(headings, bottom);
  }

  function savePlace() {
    if (!LIST_ON || !placeOn || resumeHold || !current) return;
    if (root.KinDealsSearchView && root.KinDealsSearchView.isOn()) return; /* the shop's deals are put away */
    placeApi().save(current.id, sectionName(), askedDay());
  }

  function onPlaceScroll() {
    if (!LIST_ON || !placeOn || resumeHold || !current) return;
    if (placeTimer) return;
    placeTimer = setTimeout(function () {
      placeTimer = 0;
      savePlace();
    }, PLACE_MS);
  }

  /* Put that section's heading flush with the underside of the bar.
     Returns false when the heading is not on the page. */
  function scrollSectionUnderBar(name) {
    var nodes = document.querySelectorAll('#text h2.section');
    var i;
    var node = null;
    var bar;
    var delta;
    for (i = 0; i < nodes.length; i++) {
      if (placeLabel(nodes[i]) === name) {
        node = nodes[i];
        break;
      }
    }
    if (!node) return false;
    if (root.history && 'scrollRestoration' in root.history) {
      try { root.history.scrollRestoration = 'manual'; } catch (e) {}
    }
    bar = $('bar').getBoundingClientRect().bottom;
    delta = node.getBoundingClientRect().top - bar;
    window.removeEventListener('scroll', onPlaceScroll);
    window.scrollTo(0, window.scrollY + delta);
    setTimeout(listenForPlace, PLACE_MS);
    return true;
  }

  function listenForPlace() {
    if (window.removeEventListener) window.removeEventListener('scroll', onPlaceScroll);
    if (LIST_ON) window.addEventListener('scroll', onPlaceScroll);
  }

  function settleResume(view) {
    var name;
    var found;
    if (!resumeHold) return;
    if (view.type !== 'deals') {
      /* The load failed. Her place stays as it was. Poskusi znova still
         scrolls to this section, and saving starts only after that scroll. */
      placeOn = false;
      return;
    }
    name = resumeName;
    resumeName = '';
    found = !name || scrollSectionUnderBar(name);
    if (!found) {
      resumeHold = false;
      placeOn = false;
      return;
    }
    resumeHold = false;
    placeOn = true;
  }

  function euroUnit(numeral, unit) {
    var text = root.KinDealsPrice.euro(numeral);
    if (unit === '/kg') text += '/kg';
    return text;
  }

  function markLine(line, on) {
    var rows = document.querySelectorAll('#text .pick');
    var i;
    for (i = 0; i < rows.length; i++) {
      if (rows[i].getAttribute('data-line') === line) {
        rows[i].setAttribute('aria-pressed', on ? 'true' : 'false');
      }
    }
  }

  /* The count and the sum stand in the bar at the bottom, on every screen (mine-list.js). */
  function paintSum() {
    if (root.KinDealsMine && root.KinDealsMine.ready) root.KinDealsMine.places();
  }

  function shownDeals(lines) {
    var out = [];
    var i;
    for (i = 0; i < lines.length; i++) {
      if (lines[i] === '') continue;
      if (i > 0 && isInternal(lines[i])) continue;
      if (kindOf(lines[i], i) === 'deal') out.push(lines[i]);
    }
    return out;
  }

  function pickRow(line, store, keep, hideWhen) {
    return root.KinDealsMine.row(line, store, keep, hideWhen);
  }

  var WHEN_TAIL = / ((?:od \d{1,2}\.\d{1,2}\. do razprodaje zalog|od \d{1,2}\.\d{1,2}\. do \d{1,2}\.\d{1,2}\.|samo \d{1,2}\.\d{1,2}\.|od \d{1,2}\.\d{1,2}\.|do \d{1,2}\.\d{1,2}\.))(?:\+)?$/;
  var WHEN_STOCK = / (od \d{1,2}\.\d{1,2}\. do razprodaje zalog)(?:\+)?$/i;

  function dealWhen(line) {
    var parsed;
    var hit;
    var text;
    if (root.KinDealsPrice && root.KinDealsPrice.parse) {
      parsed = root.KinDealsPrice.parse(line);
      return (parsed && parsed.when) ? parsed.when : '';
    }
    text = String(line || '');
    hit = text.match(WHEN_STOCK) || text.match(WHEN_TAIL);
    return hit ? hit[1] : '';
  }

  /* True when the line's own dates are the same window the greeting already shows.
     A stock-out end stays on the row: it is not the greeting repeated. */
  function matchesHeaderWindow(line, windowStart, windowEnd) {
    var parsed;
    var span;
    if (!windowStart || !windowEnd) return false;
    if (!root.KinDealsPrice || !root.KinDealsPrice.parse) return false;
    parsed = root.KinDealsPrice.parse(line);
    if (!parsed || !parsed.when) return false;
    if (/do razprodaje zalog/i.test(parsed.when)) return false;
    span = readSpan('x ' + parsed.when, windowStart, windowStart, windowEnd);
    if (!span || !span.from || !span.to) return false;
    return span.from.getTime() === windowStart.getTime() && span.to.getTime() === windowEnd.getTime();
  }

  /* Group today's dated deals into outer date sections with food categories inside,
     sorted by earliest end date first so soon-ending deals appear at the top.
     Returns null when any deal has no date, or when the only date is the greeting
     window again (that store stays on the plain yellow headers). */
  function groupByWhen(body, dayIso) {
    var preamble = [];
    var buckets = {};
    var order = [];
    var dealCount = 0;
    var undatedCount = 0;
    var currentSection = '';
    var seenDealOrSection = false;
    var anchor = dayIso && DAY.test(dayIso) ? parseIso(dayIso) : ljubljanaToday(new Date());
    var header = body.length ? readSpan(body[0], anchor, null, null) : null;
    var windowStart = (header && header.token === 'range') ? header.from : anchor;
    var windowEnd = (header && header.token === 'range') ? header.to : anchor;
    var i, line, kind, key, bucket, sec;

    for (i = 0; i < body.length; i++) {
      line = body[i];
      if (line === '') continue;
      if (i > 0 && isInternal(line)) continue;
      kind = kindOf(line, i);
      if (kind === 'section') {
        seenDealOrSection = true;
        currentSection = line;
        continue;
      }
      if (kind === 'deal') {
        seenDealOrSection = true;
        dealCount += 1;
        key = dealWhen(line);
        if (!key) {
          undatedCount += 1;
          continue;
        }
        bucket = buckets[key];
        if (!bucket) {
          var span = readSpan('x ' + key, windowStart, windowStart, windowEnd);
          bucket = {
            key: key,
            heading: key.toUpperCase(),
            fromMs: (span && span.from) ? span.from.getTime() : 0,
            toMs: (span && span.to) ? span.to.getTime() : 0,
            order: order.length,
            sections: [],
            bySec: {}
          };
          buckets[key] = bucket;
          order.push(bucket);
        }
        sec = bucket.bySec[currentSection];
        if (!sec) {
          sec = {name: currentSection, lines: []};
          bucket.bySec[currentSection] = sec;
          bucket.sections.push(sec);
        }
        sec.lines.push(line);
        continue;
      }
      if (!seenDealOrSection) {
        if (kind !== 'greeting') preamble.push({kind: kind, line: line});
      }
    }

    if (!dealCount || undatedCount > 0) return null;

    order.sort(function (a, b) {
      if (a.toMs !== b.toMs) return a.toMs - b.toMs;
      if (a.fromMs !== b.fromMs) return a.fromMs - b.fromMs;
      return a.order - b.order;
    });

    /* One bucket that repeats the greeting is Lidl's plain list (Spar's
       od 2.12. do 8.12. inside the same greeting). A different span still
       gets a date band. "do razprodaje zalog" is never that greeting. */
    if (order.length === 1 && header && header.token === 'range'
        && !/do razprodaje zalog/i.test(order[0].key)
        && order[0].fromMs === windowStart.getTime()
        && order[0].toMs === windowEnd.getTime()) {
      return null;
    }

    return {preamble: preamble, buckets: order};
  }

  /* "200 g" stays on one line. A normal space lets the unit drop by itself. */
  function glueMeasure(text) {
    if (typeof text !== 'string') return text;
    return text.replace(/(\d)\s+(kg|g|ml|dl|cl|l|kos|kom)\b/gi, '$1\u00a0$2').replace(/(\d) %/g, '$1\u00a0%');
  }

  function displayName(text) {
    var name = text;
    if (root.KinDealsPrice && root.KinDealsPrice.formatName) name = root.KinDealsPrice.formatName(text);
    return glueMeasure(name);
  }

  /* English "from D.M. to D.M." keeps from/to. A Slovenian range stays od/do. */
  function rangeIsEnglish(text) {
    if (/(?:^|\s)od \d{1,2}\.\d{1,2}\. do \d{1,2}\.\d{1,2}\./.test(text)) return false;
    return /(?:^|\s)from \d{1,2}\.\d{1,2}\. to \d{1,2}\.\d{1,2}\./.test(text);
  }

  function bandText(from, to, greeting) {
    if (rangeIsEnglish(greeting)) {
      return ('from ' + shortDate(from) + ' to ' + shortDate(to)).toUpperCase();
    }
    return ('od ' + shortDate(from) + ' do ' + shortDate(to)).toUpperCase();
  }

  /* The file shouts MESO. The screen says Meso, which is easier to read. The file's
     own word stays in data-place, so her saved place still finds it. */
  function sectionHead(name, place) {
    var api = root.KinDealsPrice;
    var head = el('h2', 'section', api && api.formatName ? api.formatName(name) : name);
    head.setAttribute('data-place', place || name);
    return head;
  }

  function hasClass(node, name) {
    return (' ' + (node && node.className ? node.className : '') + ' ').indexOf(' ' + name + ' ') !== -1;
  }

  /* "od 7.12." repeats the OD JUTRI heading. A different end stays on the row. */
  function laterStartRest(whenText, startIso) {
    var hit = /^od (\d{1,2})\.(\d{1,2})\.(?: (.*))?$/.exec(whenText || '');
    var start;
    if (!hit || !startIso) return null;
    start = parseIso(startIso);
    if (isNaN(start.getTime())) return null;
    if (start.getUTCDate() !== +hit[1] || start.getUTCMonth() + 1 !== +hit[2]) return null;
    return hit[3] || '';
  }

  function laterWhen(parsed, startIso) {
    var whenText = '';
    var rest;
    if (parsed.when) {
      rest = laterStartRest(parsed.when, startIso);
      if (rest !== null) whenText = rest;
      else if (!/^od \d{1,2}\.\d{1,2}\.$/.test(parsed.when)) whenText = parsed.when;
    }
    return whenText;
  }

  /* Upcoming rows use the shelf price, and they are not buttons, so a tap cannot tick. */
  function laterDeal(line, startIso) {
    var parsed;
    var row;
    var cost;
    var meta;
    var was;
    var whenText;
    var nowNum;
    var nowUnit;
    row = el('p', 'deal');
    row.className = 'deal later-deal';
    parsed = (root.KinDealsPrice && root.KinDealsPrice.parse) ? root.KinDealsPrice.parse(line) : null;
    if (!parsed) {
      row.appendChild(el('span', 'what', displayName(line)));
      return wrapLine(row, line);
    }
    row.appendChild(el('span', 'what', displayName(parsed.name)));
    meta = el('span', 'meta');
    cost = el('span', 'cost');
    nowNum = parsed.who === 'voucher' ? parsed.till : parsed.now;
    nowUnit = parsed.who === 'voucher' ? '' : parsed.nowUnit;
    cost.appendChild(el('span', 'now', euroUnit(nowNum, nowUnit)));
    if (parsed.was && parsed.who !== 'voucher') {
      was = el('s', 'was');
      was.appendChild(el('span', null, 'prej '));
      was.appendChild(document.createTextNode(euroUnit(parsed.was, parsed.wasUnit)));
      cost.appendChild(was);
    }
    if (parsed.only) meta.appendChild(el('span', 'who only', parsed.only));
    if (parsed.who === 'plus') meta.appendChild(el('span', 'who', 'z Lidl Plus'));
    if (parsed.who === 'voucher') {
      meta.appendChild(el('span', 'who', 'z bonom ' + root.KinDealsPrice.euro(parsed.now)));
    }
    if (current && current.card === true) meta.appendChild(el('span', 'who', 's kartico'));
    whenText = laterWhen(parsed, startIso);
    if (whenText) meta.appendChild(el('span', 'when', whenText));
    if (parsed.only || parsed.who || whenText || (current && current.card === true)) row.appendChild(meta);
    row.appendChild(cost);
    if (parsed.cond) row.appendChild(el('span', 'cond', parsed.cond));
    return wrapLine(row, line);
  }

  /* The price row stays a .deal. .deal-head pairs the row with the right-aligned inline photo button. */
  function wrapLine(row, line) {
    var wrap;
    var head;
    try {
      wrap = el('div', 'deal-wrap');
      wrap.setAttribute('data-line', line);
      if (current && current.id) wrap.setAttribute('data-store', current.id);
      head = el('div', 'deal-head');
      head.appendChild(row);
      wrap.appendChild(head);
      return wrap;
    } catch (err) {
      return row;
    }
  }

  /* Later rows are plain text. A tick would put a price that has not started into the sum. */
  function drawLater(host, blocks) {
    var b, s, n, group, sec;
    if (!blocks || !blocks.length) return;
    for (b = 0; b < blocks.length; b++) {
      host.appendChild(el('h2', 'opening-band', blocks[b].heading));
      for (s = 0; s < blocks[b].sections.length; s++) {
        sec = blocks[b].sections[s];
        group = el('section', s === 0 ? 'group date-first' : 'group');
        if (sec.name) group.appendChild(sectionHead(sec.name));
        for (n = 0; n < sec.lines.length; n++) group.appendChild(laterDeal(sec.lines[n], blocks[b].start));
        host.appendChild(group);
      }
    }
  }

  /* A range strip with no deal under it is an empty black bar above OD JUTRI. */
  function dealsInBody(body) {
    var i;
    for (i = 1; i < body.length; i++) {
      if (!body[i]) continue;
      if (kindOf(body[i], i) === 'deal') return true;
    }
    return false;
  }

  function drawDeals(lines, blocks) {
    var host = $('text');
    var group = null;
    var body = lines || [];
    var note = '';
    var last;
    var grouped;
    var i, b, s, n, item, bucket, sec, heading, row;
    var dayAsked, dayAnchor, winHeader, winStart, winEnd;
    host.textContent = '';
    if (body.length) {
      last = body.length - 1;
      if (body[last] !== '' && kindOf(body[last], last) === 'note') {
        note = body[last];
        body = body.slice(0, last);
      }
    }
    grouped = groupByWhen(body, askedDay());
    if (grouped) {
      for (i = 0; i < grouped.preamble.length; i++) {
        item = grouped.preamble[i];
        host.appendChild(el(
          item.kind === 'later' ? 'h2' : 'p',
          item.kind === 'note' ? 'intro-note' : (item.kind === 'later' ? 'opening-band' : item.kind),
          item.line
        ));
      }
      for (b = 0; b < grouped.buckets.length; b++) {
        bucket = grouped.buckets[b];
        if (bucket.heading) {
          host.appendChild(el('h2', b === 0 ? 'date-band date-band-top' : 'date-band', bucket.heading));
        }
        for (s = 0; s < bucket.sections.length; s++) {
          sec = bucket.sections[s];
          group = el('section', (bucket.heading && s === 0) ? 'group date-first' : 'group');
          heading = null;
          if (sec.name) {
            heading = sectionHead(sec.name, bucket.heading ? sec.name + ' ' + bucket.heading : '');
            group.appendChild(heading);
          }
          for (n = 0; n < sec.lines.length; n++) {
            row = LIST_ON ? pickRow(sec.lines[n], null, false, !!bucket.heading) : el('p', 'deal', sec.lines[n]);
            group.appendChild(row);
          }
          host.appendChild(group);
        }
      }
    } else {
      dayAsked = askedDay();
      dayAnchor = dayAsked && DAY.test(dayAsked) ? parseIso(dayAsked) : ljubljanaToday(new Date());
      winHeader = body.length ? readSpan(body[0], dayAnchor, null, null) : null;
      winStart = (winHeader && winHeader.token === 'range') ? winHeader.from : dayAnchor;
      winEnd = (winHeader && winHeader.token === 'range') ? winHeader.to : dayAnchor;
      body.forEach(function (line, idx) {
        if (line === '') return;
        if (idx > 0 && isInternal(line)) return;
        var kind = kindOf(line, idx);
        var hideWhen = kind === 'deal' && matchesHeaderWindow(line, winStart, winEnd);
        var quiet;
        if (kind === 'greeting' && winHeader && winHeader.token === 'range') {
          if (!dealsInBody(body)) return;
          host.appendChild(el('h2', 'opening-band date-band-top', bandText(winStart, winEnd, line)));
          quiet = el('p', 'greeting', line);
          quiet.setAttribute('data-band', '1');
          quiet.setAttribute('aria-hidden', 'true');
          host.appendChild(quiet);
          return;
        }
        var node;
        if (kind === 'deal' && LIST_ON) node = pickRow(line, null, false, hideWhen);
        else if (kind === 'section') node = sectionHead(line);
        else if (kind === 'later') node = el('h2', 'opening-band', line);
        else node = el('p', kind === 'note' ? 'intro-note' : kind, line);
        if (kind === 'section' || kind === 'later') {
          group = el('section', 'group');
          host.appendChild(group);
        }
        if (group && (kind === 'section' || kind === 'deal')) group.appendChild(node);
        else host.appendChild(node);
      });
    }
    drawLater(host, blocks);
    if (note) host.appendChild(el('p', 'note', note));
  }

  function drawMessage(view) {
    var host = $('text');
    var box = el('div', 'msg');
    var again = el('button', 'retry', RETRY);
    host.textContent = '';
    box.appendChild(el('p', 'msg-title', view.title));
    if (view.body) box.appendChild(el('p', 'msg-body', view.body));
    host.appendChild(box);
    again.type = 'button';
    again.addEventListener('click', function () {
      again.disabled = true;
      again.textContent = RETRYING;
      load(true);
    });
    host.appendChild(again);
    host.appendChild(el('p', 'checked', CHECKED + clock(new Date())));
  }

  function dotTime(value) {
    var m;
    if (typeof value !== 'string') return '';
    m = /^(\d{1,2}):(\d{2})$/.exec(value);
    if (!m) return '';
    return m[1] + '.' + m[2];
  }

  function capFirst(word) {
    if (!word) return '';
    return word.charAt(0).toUpperCase() + word.slice(1);
  }

  /* One day. A store row wins. The law adds a holiday only, and never a plain Sunday. */
  function dayClause(date, row, lawOn, isHoliday) {
    var when = WEEKDAY[date.getUTCDay()] + ', ' + shortDate(date);
    var hm;
    if (row) {
      if (row.closed === true) return when + ': zaprto';
      hm = dotTime(row.open_until);
      if (hm) return when + ': odprto do ' + hm;
      return '';
    }
    if (lawOn && isHoliday) return when + ': zaprto';
    return '';
  }

  /* The sentence for this store from the asked day through the batch's last day, or ''. */
  function closedLine(doc, storeId, fromIso, untilIso) {
    var from, until, lawOn, holiday, notice, parts, day, iso, list, one, i, clause;
    try {
      if (!doc || typeof doc !== 'object' || !storeId || !fromIso || !untilIso) return '';
      if (!DAY.test(fromIso) || !DAY.test(untilIso)) return '';
      from = parseIso(fromIso);
      until = parseIso(untilIso);
      if (isNaN(from.getTime()) || isNaN(until.getTime()) || until.getTime() < from.getTime()) return '';
      lawOn = !!(doc.law && doc.law.closed_sundays_and_holidays === true);
      holiday = {};
      list = doc.holidays && doc.holidays.days;
      if (list && typeof list.length === 'number') {
        for (i = 0; i < list.length; i++) {
          one = list[i];
          if (one && one.date) holiday[one.date] = true;
        }
      }
      notice = {};
      list = doc.stores;
      if (list && typeof list.length === 'number') {
        for (i = 0; i < list.length; i++) {
          one = list[i];
          if (one && one.store === storeId && one.date) notice[one.date] = one;
        }
      }
      parts = [];
      for (day = from; day.getTime() <= until.getTime(); day = addDays(day, 1)) {
        iso = isoOf(day);
        clause = dayClause(day, notice[iso], lawOn, !!holiday[iso]);
        if (clause) parts.push(clause);
      }
      if (!parts.length) return '';
      parts[0] = capFirst(parts[0]);
      return parts.join('; ') + '.';
    } catch (err) {
      return '';
    }
  }

  function closedLineText(view) {
    if (!view || view.type !== 'deals' || !current) return '';
    return closedLine(closedDoc, current.id, askedDay(), view.until || '');
  }

  /* "Petek, 25.12.: zaprto; sobota, 26.12.: zaprto." is one sentence to a reader or a
     test, and one row a day to the eye: the day at the left, zaprto at the right. */
  function closedNotice(text) {
    var node = el('div', 'closed-day');
    var rows = el('div', 'closed-rows');
    var days = String(text).replace(/\.$/, '').split('; ');
    var i, cut, row;
    for (i = 0; i < days.length; i++) {
      cut = days[i].indexOf(': ');
      row = el('p', 'closed-row');
      row.appendChild(el('span', 'closed-date', cut < 0 ? days[i] : days[i].slice(0, cut)));
      if (cut >= 0) {
        row.appendChild(el('span', 'sr', ': '));
        row.appendChild(el('span', 'closed-what', days[i].slice(cut + 2)));
      }
      row.appendChild(el('span', 'sr', i < days.length - 1 ? '; ' : '.'));
      rows.appendChild(row);
    }
    node.appendChild(rows);
    return node;
  }

  /* Always in the same place: under the dates, before the first section. (It used to jump
     above the dates in a store whose lines carry their own.) Not a deal line, so it is not
     in view.lines. */
  function placeClosedLine(text) {
    var host, i, greet, band, node;
    if (!text) return;
    host = $('text');
    if (!host || !host.children) return;
    greet = null;
    band = null;
    for (i = 0; i < host.children.length; i++) {
      if (hasClass(host.children[i], 'greeting')) {
        greet = host.children[i];
        break;
      }
      if (i === 0 && hasClass(host.children[i], 'date-band-top')) band = host.children[i];
    }
    greet = greet || band;
    node = closedNotice(text);
    if (greet && greet.parentNode) {
      if (greet.nextSibling) greet.parentNode.insertBefore(node, greet.nextSibling);
      else greet.parentNode.appendChild(node);
      return;
    }
    if (host.firstChild) host.insertBefore(node, host.firstChild);
    else host.appendChild(node);
  }

  function draw(view) {
    /* The tick rows live in mine-list.js, fetched after this file, so they are
       not on the wire while the stylesheet is still arriving. */
    if (LIST_ON && !(root.KinDealsMine && root.KinDealsMine.row)) {
      var store = current;
      ensureMine(function () { if (current === store) draw(view); });
      return;
    }
    var line = closedLineText(view);
    var key = JSON.stringify(view) + '\n' + line;
    if (view.type === 'deals' && key === shown) {
      /* Same lines stay put. A late manifest can still add a photo or a comparison. */
      if (current) armPhotos(current);
      armCompare(function () { refreshComparisons(); });
      return;
    }
    shown = key;
    if (view.type === 'deals') {
      dealsView = view;
      batchUntil = view.until == null ? null : view.until;
      /* A failed load never reaches here, so a miss drops nothing. */
      if (LIST_ON) tickBook().sync(current.id, shownDeals(view.lines), batchUntil);
      drawDeals(view.lines, view.later);
      placeClosedLine(line);
      if (LIST_ON) paintSum();
      paintStoreSearch();
      if (current) armPhotos(current);
      armCompare(function () { refreshComparisons(); });
    } else {
      dealsView = null;
      leaveSearch();
      drawMessage(view);
      if (LIST_ON) paintSum();
    }
    if (LIST_ON) settleResume(view);
  }

  /* Every ask is kept: the newest one is what the next tap draws first. */
  function ask(store) {
    var day = askedDay();
    var got = loadBatch(day, fetch.bind(root), store).then(null, function () { return {kind: 'offline'}; });
    var was = answers[store.id];
    var kept = {day: day, at: Date.now(), got: got, view: was && was.day === day ? was.view : null};
    answers[store.id] = kept;
    got.then(function (view) { if (view.kind !== 'offline') kept.view = view; }); /* no signal is no news */
    return got;
  }

  function load(asked) {
    var store = current;
    if (!store) return;
    var day = askedDay();
    if (!asked && !shown) {
      $('text').textContent = '';
      $('text').appendChild(el('p', 'loading', 'Nalagam popuste …'));
    }
    lastLoad = Date.now();
    /* The lines asked for the list fill the wait. The network is still asked, and its answer wins. */
    var last = !shown && answers[store.id];
    var filled = false;
    if (last && last.day === day && lastLoad - last.at <= STALE_MS) {
      last.got.then(function (got) {
        if (!last || shown || current !== store || got.kind !== 'deals') return;
        filled = true;
        land(got);
      });
    }
    function land(got) {
      if (current !== store) return; /* she went back while it loaded */
      if (filled && got.kind === 'offline') return; /* no signal takes no lines away */
      if (typeof got.fileDay === 'string') fileDays[store.id] = got.fileDay;
      draw(viewOf(got, day));
    }
    ask(store).then(function (got) {
      last = null;
      land(got);
    }).catch(function () { land({kind: 'offline'}); });
  }

  /* The stores' own logo files, not drawings. Where each came from is in logos/SOURCES.txt. */
  var STORE_LOGOS = {
    mercator: 'logos/mercator.svg',
    hofer: 'logos/hofer.png',
    lidl: 'logos/lidl.svg',
    spar: 'logos/spar.png',
    tus: 'logos/tus.png',
    leclerc: 'logos/leclerc.svg'
  };

  function makeStoreLogo(storeId) {
    var src = STORE_LOGOS[storeId];
    if (!src) return null;
    var span = el('span', 'store-logo');
    if (span.setAttribute) span.setAttribute('aria-hidden', 'true');
    var img = el('img', 'store-logo-img');
    img.alt = '';
    img.src = src;
    span.appendChild(img);
    return span;
  }

  function prepend(p, c) {
    if (!p || !c) return;
    if (p.insertBefore) p.insertBefore(c, p.firstChild || null);
    else p.appendChild(c);
  }

  /* The phone's own status bar takes the colour of the screen under it. */
  function tintPhoneBar() {
    var meta, colour;
    try {
      meta = document.querySelector('meta[name="theme-color"]');
      colour = root.getComputedStyle(document.body).getPropertyValue('--accent-bg').trim();
      if (meta && /^#[0-9a-f]{6}$/i.test(colour)) meta.setAttribute('content', colour);
    } catch (err) {}
  }

  function openStore(store) {
    current = store;
    shown = '';
    dealsView = null;
    if (document.body && typeof document.body.setAttribute === 'function' && store && store.id) {
      document.body.setAttribute('data-store', store.id);
    }
    tintPhoneBar();
    clearMine();
    leaveSearch();
    if (root.KinDealsMine) root.KinDealsMine.leave();
    $('list').hidden = true;
    var heading = $('store');
    heading.textContent = store.name;
    prepend(heading, makeStoreLogo(store.id));
    heading.hidden = false;
    $('back').hidden = false;
    $('text').textContent = '';
    $('text').hidden = false;
    window.scrollTo(0, 0);
    /* A resume open must not write a place. Saving starts after the restore. */
    if (LIST_ON && placeOn && !resumeHold) placeApi().save(store.id, '', askedDay());
    if (LIST_ON) ensureMine(paintSum);
    load(false);
    holdScreen();
    armCompare(null);
  }

  /* Open is button.shop. Closed is div.shop.shut plus a small.
     A live store with no file says there are no deals this week.
     A preview of one kmalu store uses the live tile, and only on that page. */
  function tileOf(store) {
    var preview = !!previewTarget([store]);
    if (dealsOpen(store) || (preview && canOpen(store))) {
      return {tag: 'button', className: 'shop', note: ''};
    }
    /* A hidden auto store says kmalu. Never "še ni na voljo". */
    if (store && store.auto === true && !preview) {
      return {tag: 'div', className: 'shop shut', note: 'kmalu'};
    }
    return {
      tag: 'div',
      className: 'shop shut',
      note: (store.soon && !preview) ? 'kmalu' : ((store.live || preview) ? 'Ta teden ni akcij' : SHUT)
    };
  }

  function clearMine() {
    var mine = $('mine');
    if (mine && mine.parentNode) mine.parentNode.removeChild(mine);
  }

  /* photos.js and compare.js stay off the first paint. A 404 or a thrown DOM
     call leaves the deals on the screen. */
  function ensureExtra(bucket, src, ready, done, onFail, timeoutMs) {
    var s, timer, settled;
    function clearT() {
      if (timer) {
        clearTimeout(timer);
        timer = 0;
      }
    }
    function drain(key) {
      var q = bucket.wait || [];
      var i;
      bucket.wait = null;
      for (i = 0; i < q.length; i++) {
        if (q[i][key]) {
          try { q[i][key](); } catch (err) {}
        }
      }
    }
    try {
      if (ready()) {
        if (done) done();
        return;
      }
      if (done || onFail) {
        if (!bucket.wait) bucket.wait = [];
        bucket.wait.push({ok: done, fail: onFail});
      }
      if (bucket.begun) return;
      bucket.begun = true;
      if (!document || typeof document.createElement !== 'function' || !document.head
          || typeof document.head.appendChild !== 'function') {
        bucket.begun = false;
        drain('fail');
        return;
      }
      settled = false;
      bucket.attempt = (bucket.attempt || 0) + 1;
      s = document.createElement('script');
      s.src = bucket.attempt > 1 ? src + '?r=' + bucket.attempt : src;
      s.onload = function () {
        if (settled) return;
        settled = true;
        clearT();
        if (ready()) drain('ok');
        else {
          bucket.begun = false;
          drain('fail');
        }
      };
      s.onerror = function () {
        if (settled) return;
        settled = true;
        clearT();
        bucket.begun = false;
        drain('fail');
      };
      if (timeoutMs > 0) {
        timer = setTimeout(function () {
          if (settled) return;
          settled = true;
          timer = 0;
          if (ready()) {
            drain('ok');
            return;
          }
          bucket.begun = false;
          if (s.parentNode) s.parentNode.removeChild(s);
          drain('fail');
        }, timeoutMs);
      }
      document.head.appendChild(s);
    } catch (err) {
      clearT();
      bucket.begun = false;
      drain('fail');
    }
  }

  function ensurePhotos(done) {
    ensureExtra(ensurePhotos, 'photos.js', function () {
      var api = root.KinDealsPhotos;
      return !!(api && typeof api.load === 'function' && typeof api.openFor === 'function');
    }, done);
  }

  function ensureCompare(done, onFail) {
    ensureExtra(ensureCompare, 'compare.js', function () {
      var api = root.KinDealsCompare;
      return !!(api && typeof api.load === 'function' && typeof api.renderPanel === 'function');
    }, done, onFail, COMPARE_TIMEOUT_MS);
  }

  function armPhotos(store) {
    var day;
    if (!store || !store.id) return;
    day = fileDays[store.id];
    if (!day) return;
    ensurePhotos(function () {
      var api = root.KinDealsPhotos;
      var task;
      if (!api || typeof api.load !== 'function') return;
      try {
        task = api.load(store.id, day, fetch.bind(root), PUBLIC);
      } catch (err) {
        return;
      }
      if (!task || typeof task.then !== 'function') return;
      task.then(function () {
        if (fileDays[store.id] !== day) return;
        stampPhotos(store, day);
      }, function () {});
    });
  }

  function stampPhotos(store, day) {
    var api = root.KinDealsPhotos;
    var nodes;
    var i;
    var wrap;
    var line;
    if (!api || typeof api.has !== 'function') return;
    if (!document || typeof document.querySelectorAll !== 'function') return;
    try {
      nodes = document.querySelectorAll('.deal-wrap');
    } catch (err) {
      return;
    }
    for (i = 0; i < nodes.length; i++) {
      wrap = nodes[i];
      if (!wrap.getAttribute || wrap.getAttribute('data-store') !== store.id) continue;
      line = wrap.getAttribute('data-line');
      if (!line || api.has(store.id, day, line) !== true) continue;
      try { addPhotoButton(wrap, store, day, line); } catch (err2) {}
    }
  }

  function ensureFoot(wrap) {
    var foot;
    if (!wrap || typeof wrap.querySelector !== 'function') return null;
    foot = wrap.querySelector('.deal-foot');
    if (foot) return foot;
    foot = el('div', 'deal-foot');
    wrap.appendChild(foot);
    return foot;
  }

  function addPhotoButton(wrap, store, day, line) {
    var api = root.KinDealsPhotos;
    var head;
    var btn;
    var deal;
    var name = '';
    var price = '';
    var cond = '';
    if (!wrap || typeof wrap.querySelector !== 'function') return;
    if (wrap.querySelector('.photo-btn')) return;
    if (!api || api.has(store.id, day, line) !== true) return;
    head = wrap.querySelector('.deal-head') || wrap;
    btn = el('button', 'photo-btn', 'Pokaži sliko');
    btn.type = 'button';
    deal = head.querySelector('.what');
    if (deal) name = deal.textContent || '';
    deal = head.querySelector('.now');
    if (deal) price = deal.textContent || '';
    deal = head.querySelector('.cond');
    if (deal) cond = deal.textContent || '';
    btn.addEventListener('click', function (ev) {
      if (ev) {
        if (ev.preventDefault) ev.preventDefault();
        if (ev.stopPropagation) ev.stopPropagation();
      }
      try { api.openFor(store.id, day, line, name, price, btn, document, cond); } catch (err) {}
    });
    wrap.classList.add('has-photo');
    head.appendChild(btn);
  }

  var outsideBubbleBound = false;

  function closeComparePopover() {
    var existing = document.getElementById('cmp-bubble');
    if (existing && existing.parentNode) existing.parentNode.removeChild(existing);
    var openBtns = document.querySelectorAll('.cmp-trigger[aria-expanded="true"]');
    for (var i = 0; i < openBtns.length; i++) openBtns[i].setAttribute('aria-expanded', 'false');
  }

  function bindOutsideBubbleClose() {
    if (outsideBubbleBound || typeof document === 'undefined') return;
    outsideBubbleBound = true;
    document.addEventListener('click', function (ev) {
      var bubble = document.getElementById('cmp-bubble');
      if (!bubble) return;
      var t = ev && ev.target;
      if (t && (bubble.contains(t) || (t.closest && t.closest('.cmp-trigger')))) return;
      closeComparePopover();
    }, true);
    document.addEventListener('keydown', function (ev) {
      if (ev && (ev.key === 'Escape' || ev.keyCode === 27)) closeComparePopover();
    });
  }

  /* compare.js knows the prices, so it writes the words on the panel. */
  function verdictForCompare(box) {
    if (!box) return null;
    return {
      label: box.getAttribute('data-verdict') || 'Primerjava cen',
      cls: box.getAttribute('data-verdict-cls') || ''
    };
  }

  function openComparePopover(wrap, store, line, box, triggerBtn) {
    var alreadyOpen = triggerBtn && triggerBtn.getAttribute('aria-expanded') === 'true';
    closeComparePopover();
    if (alreadyOpen || !box) return;
    bindOutsideBubbleClose();

    var bubble = el('div', 'cmp-bubble');
    bubble.id = 'cmp-bubble';
    bubble.setAttribute('role', 'region');
    bubble.setAttribute('aria-label', 'Primerjava cen');
    bubble.appendChild(box);

    wrap.appendChild(bubble);
    if (triggerBtn) triggerBtn.setAttribute('aria-expanded', 'true');

    fitBubble(bubble, wrap);
  }

  function fitBubble(bubble, wrap) {
    if (!bubble.parentNode || bubble.classList.contains('above')) return;
    /* Too low on the screen: move the page up by what is missing, so the bubble does not
       cover the name and price it is about. At the very end of the page it opens upward. */
    try {
      var winH = window.innerHeight || 760;
      var botBar = $('trip-bar') || $('places');
      var botTop = (botBar && !botBar.hidden && botBar.offsetHeight > 0)
        ? Math.min(winH, botBar.getBoundingClientRect().top) : winH;
      var floor = botTop - 16;
      var missing = bubble.offsetHeight + wrap.getBoundingClientRect().bottom - 8 - floor;
      var page = document.documentElement;
      var still = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (missing > 0) {
        if (page.scrollHeight - winH - window.scrollY >= missing) {
          window.scrollBy({top: missing, behavior: still ? 'auto' : 'smooth'});
        } else {
          bubble.classList.add('above');
        }
      }
    } catch (e) {}
  }

  function clearPanel(wrap) {
    var old;
    var trig;
    if (!wrap || typeof wrap.querySelector !== 'function') return;
    old = wrap.querySelector('#cmp-bubble');
    if (old && old.parentNode && old.parentNode.removeChild) old.parentNode.removeChild(old);
    old = wrap.querySelector('.cmp-box');
    if (old && old.parentNode && old.parentNode.removeChild) old.parentNode.removeChild(old);
    trig = wrap.querySelector('.cmp-trigger');
    if (trig && trig.parentNode && trig.parentNode.removeChild) trig.parentNode.removeChild(trig);
    var foot = wrap.querySelector('.deal-foot');
    if (foot && !foot.querySelector('.photo-btn') && !foot.querySelector('.cmp-trigger') && foot.parentNode) {
      foot.parentNode.removeChild(foot);
    }
  }

  /* Every ticked row asks. One answer redraws Navigacija once, not once a row. */
  function settleCompare(next, doc) {
    if (compareState === next && compareDoc == doc) return;
    compareState = next;
    compareDoc = doc;
    notifyTrip();
  }

  function armCompare(done) {
    ensureCompare(function () {
      var api = root.KinDealsCompare;
      var task, rawTask, settled, timer;
      if (!api || typeof api.load !== 'function') {
        settleCompare('failed');
        if (done) done();
        return;
      }
      if (!compareTask) {
        if (compareState !== 'ready') compareState = 'pending';
        try {
          rawTask = api.load(fetch.bind(root), PUBLIC);
        } catch (err) {
          rawTask = null;
        }
        /* A throw, or a value that is not a promise, must not stick.
           The next tick, open, or wake tries the file again. */
        if (rawTask && typeof rawTask.then === 'function') {
          settled = false;
          compareTask = new Promise(function (resolve) {
            timer = setTimeout(function () {
              if (settled) return;
              settled = true;
              resolve(null);
            }, COMPARE_TIMEOUT_MS);
            rawTask.then(function (got) {
              if (settled) {
                if (got != null) settleCompare('ready', got);
                return;
              }
              settled = true;
              clearTimeout(timer);
              resolve(got);
            }, function () {
              if (settled) return;
              settled = true;
              clearTimeout(timer);
              resolve(null);
            });
          });
        } else {
          compareTask = null;
        }
      }
      task = compareTask;
      if (!task) {
        settleCompare('failed');
        if (done) done();
        return;
      }
      task.then(function (got) {
        /* null is "no file yet". Drop it so the next ask can load a new one. */
        if (compareTask === task && got == null) compareTask = null;
        settleCompare(got != null ? 'ready' : 'failed', got);
        if (done) done();
      }, function () {
        if (compareTask === task) compareTask = null;
        settleCompare('failed');
        if (done) done();
      });
    }, function () {
      settleCompare('failed');
      if (done) done();
    });
  }

  function syncCompare(wrap, store, line) {
    clearPanel(wrap);
    if (!wrap || !store || typeof line !== 'string') return;
    function isTicked() {
      try { return tickBook().has(store.id, line) === true; } catch (e) { return false; }
    }
    if (!isTicked()) return;

    function buildFreshBox() {
      var api = root.KinDealsCompare;
      if (api && typeof api.renderPanel === 'function') {
        try { return api.renderPanel(store.id, line, mineHost()); } catch (e) { return null; }
      }
      return null;
    }

    armCompare(function () {
      var box, v, foot, trig;
      if (!wrap.parentNode || !isTicked()) return;
      clearPanel(wrap);
      box = buildFreshBox();
      v = verdictForCompare(box);
      if (!v) return;
      foot = ensureFoot(wrap);
      if (!foot) return;
      trig = el('button', v.cls ? 'cmp-trigger ' + v.cls : 'cmp-trigger', v.label);
      trig.type = 'button';
      trig.setAttribute('aria-expanded', 'false');
      trig.addEventListener('click', function (ev) {
        if (ev && ev.preventDefault) ev.preventDefault();
        if (ev && ev.stopPropagation) ev.stopPropagation();
        armCompare(function () {
          if (!wrap.parentNode || !trig.parentNode || !isTicked()) return;
          var fresh = buildFreshBox();
          var fv = verdictForCompare(fresh);
          if (!fv) { clearPanel(wrap); return; }
          trig.textContent = fv.label;
          trig.className = fv.cls ? 'cmp-trigger ' + fv.cls : 'cmp-trigger';
          openComparePopover(wrap, store, line, fresh, trig);
        });
      });
      foot.appendChild(trig);
    });
  }

  function refreshComparisons() {
    var nodes;
    var i;
    var wrap;
    var storeId;
    var line;
    var store;
    if (!document || typeof document.querySelectorAll !== 'function') return;
    try {
      nodes = document.querySelectorAll('.deal-wrap');
    } catch (err) {
      return;
    }
    for (i = 0; i < nodes.length; i++) {
      wrap = nodes[i];
      if (!wrap.getAttribute) continue;
      storeId = wrap.getAttribute('data-store');
      line = wrap.getAttribute('data-line');
      if (!storeId || !line) continue;
      store = storeById(storeId);
      if (!store) store = {id: storeId, name: storeId};
      syncCompare(wrap, store, line);
    }
  }

  function afterMine() {
    var groups;
    var i;
    var store;
    try {
      groups = tickBook().list();
    } catch (err) {
      groups = [];
    }
    for (i = 0; i < groups.length; i++) {
      store = storeById(groups[i].storeId);
      if (!store) store = {id: groups[i].storeId, name: groups[i].storeId};
      armPhotos(store);
    }
    refreshComparisons();
  }

  /* True when the line prints its own last day and that day is over. */
  function lineEnded(line, todayIso) {
    var parsed, span;
    try {
      parsed = root.KinDealsPrice.parse(line);
      span = parsed && parsed.when ? readSpan('x ' + parsed.when, parseIso(todayIso), null, null) : null;
      return !!(span && span.to && parseIso(todayIso) > span.to);
    } catch (err) {
      return false;
    }
  }

  /* Before the day opens: what has ended leaves her list, the leaflet or the one line. */
  function dropEnded(todayIso) {
    tickBook().expire(todayIso, function (line) { return lineEnded(line, todayIso); });
  }

  function reprobeStates(keep) {
    var gen = ++probeGen;
    var jobs = [];
    var i;
    if (!stores || !stores.length) return Promise.resolve();
    for (i = 0; i < stores.length; i++) {
      try { jobs.push(probeStore(stores[i], gen, keep)); } catch (err) {}
    }
    return Promise.all(jobs).then(function () {
      var mineOn;
      if (gen !== probeGen) return;
      /* A revoked store must not stay open, and its tile must stop being a button.
         Moj seznam stays up; its rows are drawn again so a closed store drops out. */
      mineOn = !!(root.KinDealsMine && root.KinDealsMine.isOn && root.KinDealsMine.isOn());
      armKitchen();
      paintSum();
      checkWeek();
      if (weekStale()) return openKitchen();
      if (current && !dealsOpen(current)) {
        showList();
      } else if (mineOn) {
        paintTiles();
        if (root.KinDealsMine.repaint) root.KinDealsMine.repaint();
      } else {
        paintTiles();
        if (root.KinDealsSearchView) root.KinDealsSearchView.refresh();
      }
      refreshComparisons();
    }, function () {});
  }

  /* The shop has been taken off the page. No signal is not that. */
  function taken(store) {
    return !!store && !dealsOpen(store) && !store.probeError && !store.unasked;
  }

  /* A deal of the planned week that its shop no longer shows, or shows with another price. A deal of a leaflet that
     is not on the page yet cannot be looked up. */
  function dropped(item) {
    var last = answers[item.s];
    var view = last && last.day === askedDay() && last.view;
    var later = item.from > askedDay();
    if (!view) return false;
    if (view.kind !== 'deals') return view.kind === 'missing' || !later; /* the shop shows nothing today */
    if (later && !(view.until >= item.from)) return false;
    return view.lines.indexOf(item.line) < 0 && !(view.later || []).some(function (block) {
      return block.sections.some(function (sec) { return sec.lines.indexOf(item.line) >= 0; });
    });
  }

  /* The week on the screen is made of a deal that its shop has taken away since. After the shopping it shows no prices. */
  function weekStale() {
    var now = root.KinDealsWeek && root.KinDealsWeek.screen() ? root.KinDealsWeek.now() : null;
    return !!(now && now.W && now.C.start.shop >= askedDay() && now.W.items.some(function (x) {
      return !x.o.reg && (taken(storeById(x.o.s)) || dropped(x.o));
    }));
  }

  /* The week, on Moj seznam or on the screen, against what the shops show now. Drawn again only when a price has gone. */
  function checkWeek() {
    var list = root.KinDealsWeekList;
    var saved = wakeReady && list && savedWeek() && root.KinDealsMine && root.KinDealsMine.ready;
    var was = saved ? list.lost(mineHost()) : '';
    if (!saved && !(root.KinDealsWeek && root.KinDealsWeek.screen())) return;
    Promise.all(searchDeals()).then(function () {
      if (saved && list.lost(mineHost()) !== was) root.KinDealsMine.week();
      if (weekStale()) openKitchen();
    });
  }

  /* Both the shops and week-list.js are here: her week stands in the bar, with the prices that still count. */
  function weekReady() {
    if (!wakeReady || !root.KinDealsWeekList || !(root.KinDealsMine && root.KinDealsMine.ready)) return;
    root.KinDealsMine.week();
    checkWeek();
  }

  function mineHost() {
    return {
      el: el, $: $, tick: tickBook, byId: storeById, listOn: LIST_ON, logo: makeStoreLogo,
      cur: function () { return current; },
      setCur: function (v) { current = v; },
      euroUnit: euroUnit, untilOf: untilOf,
      markLine: markLine, paintSum: paintSum,
      batch: function () { return batchUntil; },
      showList: showList, leaveSearch: leaveSearch,
      goShops: goShops, kitchen: function () { return goodKitchen(kitchen) || savedWeek(); }, openKitchen: openKitchen, kitchenScreen: kitchenScreen,
      askedDay: askedDay, today: askedDay, dealsOpen: dealsOpen,
      storeById: storeById, isOpen: dealsOpen,
      syncCompare: syncCompare, afterMine: afterMine, taken: taken, dropped: dropped,
      closedDoc: function () { return closedDoc; },
      closedState: function () { return closedState; },
      armCompare: armCompare,
      compareState: function () { return compareState; },
      readSpan: readSpan, isoOf: isoOf,
      loadFuelPrices: function () {
        return fetch(fresh(PUBLIC + 'fuel.json'), {cache: 'no-store'}).then(function (res) {
          if (!res || !res.ok || typeof res.json !== 'function') return null;
          return res.json();
        });
      },
      loadTripData: function () {
        return fetch(fresh('trip-data.json'), {cache: 'no-store'}).then(function (res) {
          if (!res || !res.ok || typeof res.json !== 'function') return null;
          return res.json();
        });
      }
    };
  }

  /* mine-list.js is not a script tag: it must not share the stylesheet's download. */
  function ensureMine(done) {
    var mine = root.KinDealsMine;
    var s;
    if (mine && mine.row && mine.ready) {
      if (done) done();
      return;
    }
    if (done) {
      if (!ensureMine.wait) ensureMine.wait = [];
      ensureMine.wait.push(done);
    }
    if (ensureMine.begun) return;
    ensureMine.begun = true;
    s = document.createElement('script');
    s.src = 'mine-list.js';
    s.onload = function () {
      var q = ensureMine.wait || [];
      var i;
      root.KinDealsMine.use(mineHost());
      ensureMine.wait = null;
      for (i = 0; i < q.length; i++) q[i]();
      if (savedWeek()) weekScript(weekFiles.list, 'week-list.js', 'KinDealsWeekList').then(weekReady, function () {});
    };
    s.onerror = function () {
      var q = ensureMine.wait || [];
      ensureMine.wait = null;
      ensureMine.begun = false;
      q.forEach(function (f) { if (f.failed) f.failed(); });
    };
    document.head.appendChild(s);
  }

  /* Trgovine in the bar, and Nazaj. Leaving a store clears the saved place; the ticked list keeps it. */
  function goShops() {
    if (LIST_ON && !(root.KinDealsMine && root.KinDealsMine.isOn())) {
      placeOn = true;
      resumeHold = false;
      resumeName = '';
      placeApi().clear();
    }
    showList();
  }

  /* The store tiles are drawn here. mine-list.js is only the tick button and the
     tick rows, and it is not on the wire while the stylesheet is still arriving.
     A page that never opens the list does not fetch that file. */
  function paintTiles() {
    var list = $('list');
    if (!list) return;
    list.textContent = '';
    stores.forEach(function (store) {
      var item = el('li');
      var spec = tileOf(store);
      var row = el(spec.tag, spec.className, store.name);
      row.setAttribute('data-store-id', store.id);
      prepend(row, makeStoreLogo(store.id));
      if (spec.tag === 'button') {
        row.type = 'button';
        row.addEventListener('click', function () { openStore(store); });
      } else { /* not a button: it must not open */
        row.appendChild(el('small', '', spec.note));
      }
      item.appendChild(row);
      list.appendChild(item);
    });
    /* Pensioner offers valid today. One more tile; the script owns the dates.
       The file loads here, so a page that opens one store does not fetch it.
       A throw here must not reject start(): the store list is already drawn,
       including when stores.json fell back to KNOWN. */
    try {
      if (root.KinDealsDiscountDays && root.KinDealsDiscountDays.attachTile) {
        root.KinDealsDiscountDays.attachTile(list);
      } else if (typeof document.querySelector === 'function' && document.head
          && !document.querySelector('script[data-discount-days]')) {
        var days = document.createElement('script');
        days.src = 'discount-days.js';
        days.setAttribute('data-discount-days', '1');
        days.onload = function () {
          if (root.KinDealsDiscountDays && root.KinDealsDiscountDays.attachTile) {
            root.KinDealsDiscountDays.attachTile(list);
          }
        };
        document.head.appendChild(days);
      }
    } catch (err) {}
  }

  function showList() {
    var list = $('list');
    current = null;
    dealsView = null;
    resumeHold = false;
    $('text').textContent = ''; /* first: 245 rows need no new style or place on their way out */
    if (document.body && typeof document.body.removeAttribute === 'function') {
      document.body.removeAttribute('data-store');
    }
    tintPhoneBar();
    clearMine();
    leaveSearch();
    if (root.KinDealsMine) root.KinDealsMine.leave();
    dropScreen();
    shown = '';
    paintTiles();
    list.hidden = false;
    $('store').textContent = STORES;
    $('store').hidden = false;
    $('back').hidden = true;
    $('text').hidden = true;
    if (LIST_ON) paintMineWhenReady();
    paintSearch();
    window.scrollTo(0, 0);
  }

  function leaveSearch() {
    if (root.KinDealsSearchView) root.KinDealsSearchView.leave();
    if (root.KinDealsCook) root.KinDealsCook.leave();
    leaveWeek();
  }

  function leaveWeek() {
    var box;
    weekTurn += 1;
    weekWait = false;
    if (root.KinDealsWeek) root.KinDealsWeek.leave();
    box = $('week'); /* the waiting line */
    if (box && box.parentNode) box.parentNode.removeChild(box);
  }

  /* The publisher's own list of days: today and tomorrow (tools/cook_build.mjs). An older file is no file. */
  function goodKitchen(doc) {
    return !!(doc && doc.v === 1 && doc.fits && Array.isArray(doc.days) && doc.days.indexOf(askedDay()) >= 0);
  }

  /* Kuhinja in the bar: only with a good cook.json, and only when its two scripts have come. Anything else: the page
     without it. No signal takes nothing away that was good today. */
  function armKitchen() {
    var turn = armKitchen.turn = (armKitchen.turn || 0) + 1;
    function off() {
      if (turn !== armKitchen.turn) return;
      kitchen = null;
      if (root.KinDealsCook && root.KinDealsCook.screen()) showList();
      else paintSum();
    }
    if (!LIST_ON) return;
    fetch(fresh(PUBLIC + 'cook.json'), {cache: 'no-store'}).then(function (res) {
      if (res && res.status === 503) throw new Error('no signal'); /* sw.js could not ask */
      return res && res.ok ? res.json().then(null, function () { return null; }) : null;
    }).then(function (doc) {
      if (turn !== armKitchen.turn) return;
      if (!goodKitchen(doc)) return off();
      ensureExtra(cookFiles.dishes, 'cook-dishes.js', function () { return !!root.KinDealsDishes; }, function () {
        ensureExtra(cookFiles.code, 'cook.js', function () { return !!root.KinDealsCook; }, function () {
          if (turn !== armKitchen.turn) return;
          root.KinDealsCook.use(cookHost(), doc);
          kitchen = doc;
          paintSum();
        }, off);
      }, off);
    }, function () {
      if (!goodKitchen(kitchen)) off();
    });
  }

  /* Good for its own days, like cook.json (tools/week_plan.mjs). */
  function goodWeek(doc) {
    return !!(doc && doc.v === 1 && doc.offers && Array.isArray(doc.days) && doc.days.indexOf(askedDay()) >= 0 && Array.isArray(doc.starts) && doc.starts.length);
  }

  /* A week on Moj seznam that is not over. Its days and recipes stay open to her without a signal, too. */
  function savedWeek() {
    var week = null;
    try { week = JSON.parse(root.localStorage.getItem('kindeals.week.list')); } catch (err) {}
    return !!(week && week.v === 1 && week.until >= askedDay());
  }

  /* No longer than WEEK_TIMEOUT_MS for any part of it. */
  function inTime(work) {
    return new Promise(function (ok, no) {
      setTimeout(no, WEEK_TIMEOUT_MS);
      work.then(ok, no);
    });
  }

  /* The stylesheet once; a screen without it would be bare words. */
  function weekLook() {
    if (!weekFiles.look) {
      weekFiles.look = new Promise(function (ok, no) {
        var link = document.createElement('link');
        link.rel = 'stylesheet';
        link.href = 'week.css';
        var timer = setTimeout(function () { link.onerror(); }, WEEK_TIMEOUT_MS);
        link.onload = function () { clearTimeout(timer); ok(); };
        link.onerror = function () {
          clearTimeout(timer);
          link.onload = link.onerror = null;
          weekFiles.look = null;
          if (link.parentNode) link.parentNode.removeChild(link);
          no();
        };
        document.head.appendChild(link);
      });
    }
    return weekFiles.look;
  }

  function weekScript(bucket, src, name) {
    return new Promise(function (ok, no) {
      ensureExtra(bucket, src, function () { return !!root[name]; }, ok, no, WEEK_TIMEOUT_MS);
    });
  }

  /* Kuhinja: the planned week, when today's file is good and this phone can run it. Anything else: the dishes of cook.js. */
  function openKitchen() {
    var mine, wait;
    leaveWeek();
    mine = weekTurn;
    weekWait = true;
    wait = el('p', 'loading', 'Pripravljam teden \u2026');
    wait.id = 'week';
    $('list').parentNode.insertBefore(wait, $('list'));
    cookHost().show();
    window.scrollTo(0, 0);
    Promise.all([
      inTime(fetch(fresh(PUBLIC + 'week.json'), {cache: 'no-store'}).then(function (res) { return res && res.ok ? res.json() : null; })).then(null, function () { return null; }),
      weekLook(),
      weekScript(weekFiles.list, 'week-list.js', 'KinDealsWeekList'),
      weekScript(weekFiles.dishes, 'week-dishes.js', 'KinDealsWeekDishes').then(function () { return weekScript(weekFiles.plan, 'week-plan.js', 'WeekPlan'); })
        .then(function () { return weekScript(weekFiles.code, 'week.js', 'KinDealsWeek'); })
    ]).then(function (got) {
      if (mine !== weekTurn) return null;
      if (!goodWeek(got[0]) && !savedWeek()) throw new Error('no week today');
      weekWait = false;
      return root.KinDealsWeek.open(cookHost(), goodWeek(got[0]) ? got[0] : null);
    }).then(null, function () {
      if (mine !== weekTurn) return;
      leaveWeek();
      if (root.KinDealsCook && goodKitchen(kitchen)) root.KinDealsCook.open();
      else showList();
    });
  }

  function kitchenScreen() {
    if (weekWait || (root.KinDealsWeek && root.KinDealsWeek.screen())) return 'week';
    return root.KinDealsCook ? root.KinDealsCook.screen() : '';
  }

  function cookHost() {
    return {
      today: askedDay, dropped: dropped, changed: function () { paintSum(); },
      el: el, $: $, logo: makeStoreLogo, tick: tickBook, store: storeById, name: displayName, deals: searchDeals,
      day: function (iso) { return iso ? shortDate(parseIso(iso)).replace('.', '. ') : ''; },
      show: function () {
        ['store', 'back', 'list', 'text'].forEach(function (id) { $(id).hidden = true; });
        if (root.KinDealsSearchView) root.KinDealsSearchView.leave();
        paintSum();
      },
      openMine: function () { $('mine-open').click(); }
    };
  }

  /* One field above the shops. search-view.js comes after the shops are drawn; without it the page is as before. */
  function paintSearch() {
    if (!LIST_ON || !openCount().length) return;
    ensureExtra(paintSearch, 'search-view.js', function () { return !!root.KinDealsSearchView; }, function () {
      if (current || $('list').hidden) return;
      root.KinDealsSearchView.attach({
        el: el, logo: makeStoreLogo, ready: ensureMine,
        head: function (title) {
          if (root.KinDealsMine) root.KinDealsMine.leave();
          $('store').textContent = title;
          $('back').hidden = false;
        },
        place: function (box, out) {
          $('list').parentNode.insertBefore(box, $('list'));
          $('list').parentNode.insertBefore(out, $('list').nextSibling);
        },
        stores: function () { return stores; },
        order: function (id) { return stores.indexOf(storeById(id)); },
        day: function (iso) { return iso ? shortDate(parseIso(iso)) : ''; },
        deals: function () { return searchDeals(); }
      });
    });
  }

  var IN_STORE = {lidl: 'Lidlu', tus: 'Tušu', hofer: 'Hoferju', spar: 'Sparu', leclerc: 'E.Leclercu', mercator: 'Mercatorju'};

  /* The same field above one shop's deals. It looks only there. */
  function paintStoreSearch() {
    var store = current;
    if (!LIST_ON || !store) return;
    ensureExtra(paintStoreSearch, 'search-view.js', function () { return !!root.KinDealsSearchView; }, function () {
      if (current !== store || !dealsView) return;
      root.KinDealsSearchView.attach({
        one: store, where: IN_STORE[store.id] || store.name,
        el: el, logo: makeStoreLogo, ready: ensureMine, showList: showList,
        done: function (line, pressed) {
          markLine(line, pressed);
          paintSum();
        },
        place: function (box, out) {
          var text = $('text');
          text.parentNode.insertBefore(box, text);
          text.parentNode.insertBefore(out, text.nextSibling);
        },
        stores: function () { return [store]; },
        order: function () { return 0; },
        day: function (iso) { return iso ? shortDate(parseIso(iso)) : ''; },
        deals: function () { return searchDeals([store]); }
      });
    });
  }

  /* One promise per shop: the lines its own page draws today. A shop that shows none says why. */
  function searchDeals(only) {
    var day = askedDay();
    return (only || stores).map(function (store) {
      var last = answers[store.id];
      if (!dealsOpen(store)) return Promise.resolve({store: store, why: store.probeError || store.unasked ? 'failed' : (store.soon ? 'soon' : 'none')});
      return (last && last.day === day && Date.now() - last.at <= STALE_MS ? last.got : ask(store)).then(function (got) {
        var rows = [];
        var section = '';
        if (got.kind !== 'deals') return {store: store, why: got.kind === 'offline' || got.kind === 'missing' ? 'failed' : 'none', missing: got.kind === 'missing'};
        got.lines.forEach(function (line, i) {
          var kind = line === '' || (i > 0 && isInternal(line)) ? '' : kindOf(line, i);
          if (kind === 'section') section = line;
          if (kind === 'deal') rows.push({line: line, section: section, end: got.ends[line]});
        });
        (got.later || []).forEach(function (block) {
          block.sections.forEach(function (sec) {
            sec.lines.forEach(function (line) { rows.push({line: line, section: sec.name, start: block.start, end: got.ends[block.start + line]}); });
          });
        });
        return {store: store, why: rows.length ? '' : 'none', rows: rows, until: got.until};
      }).then(null, function () { return {store: store, why: 'failed'}; });
    });
  }

  /* The button waits for mine-list.js. The tiles above are already on the screen. */
  function paintMineWhenReady() {
    if (root.KinDealsMine && root.KinDealsMine.ready && root.KinDealsMine.paint) {
      root.KinDealsMine.paint();
      return;
    }
    ensureMine(function () {
      if (!current && root.KinDealsMine && root.KinDealsMine.paint) root.KinDealsMine.paint();
    });
  }

  function openCount() {
    var open = [];
    var i;
    for (i = 0; i < stores.length; i++) {
      if (dealsOpen(stores[i])) open.push(stores[i]);
    }
    return open;
  }

  /* allowResume is false after the day has rolled: a fresh open, not yesterday's store.
     A future ?day= still shows today's deals, and it starts on the stores screen. */
  function chooseStart(allowResume) {
    var saved = null;
    var savedStore = null;
    var open;
    var named;
    drawnDay = askedDay();
    placeOn = true;
    resumeHold = false;
    resumeName = '';
    named = queryDay();
    if (LIST_ON && allowResume && !(named && named > drawnDay)) {
      saved = placeApi().read(drawnDay);
      if (saved) savedStore = storeById(saved.storeId);
      if (saved && savedStore && dealsOpen(savedStore)) {
        resumeName = saved.section || '';
        resumeHold = true;
        placeOn = false;
        openStore(savedStore);
        return;
      }
      if (saved && savedStore && !fileReady(savedStore)) {
        /* The saved store is still listed, but its file is gone. The list, no error.
           Leave the place: this screen is not Nazaj. */
        showList();
        return;
      }
    }
    open = openCount();
    if (open.length === 1) openStore(open[0]);
    else showList();
  }

  /* The icon stays open in the background. When she comes back to it, ask again.
     A later Ljubljana day drops expired ticks and starts as a fresh open. */
  function wake() {
    var today;
    var first = !wake.seen;
    var rolled;
    var pending;
    wake.seen = true;
    /* A later compare.json must not wait on the copy from the last open. */
    compareTask = null;
    rolled = false;
    if (LIST_ON && drawnDay) {
      today = askedDay();
      if (today > drawnDay) {
        dropEnded(today);
        rolled = true;
      }
    }
    if (rolled) {
      /* New Ljubljana morning: read every state.json, then choose a store.
         Yesterday's show must not open a store this morning's file has hidden. */
      pending = reprobeStates();
      if (pending && typeof pending.then === 'function') {
        pending.then(function () { chooseStart(false); }, function () { chooseStart(false); });
      } else {
        chooseStart(false);
      }
      return;
    }
    if (document.visibilityState === 'visible' && current && Date.now() - lastLoad > STALE_MS) load(false);
    /* The first wake is the open itself. A later one re-reads state.json so a
       store that was revoked while the icon sat in the background drops out. */
    if (!first && document.visibilityState === 'visible' && wakeReady) reprobeStates(true);
  }

  function releaseSentinel(held) {
    if (!held || typeof held.release !== 'function') return;
    try {
      var done = held.release();
      if (done && typeof done.then === 'function') done.then(function () {}, function () {});
    } catch (err) {}
  }

  function holdScreen() {
    if (!current || document.visibilityState === 'hidden') return;
    if (screenLock || screenAsked) return;
    if (typeof navigator === 'undefined' || !navigator.wakeLock) return;
    var ask;
    try {
      ask = navigator.wakeLock.request('screen');
    } catch (err) {
      return;
    }
    if (!ask || typeof ask.then !== 'function') return;
    var gen = ++screenGen;
    screenAsked = true;
    ask.then(function (lock) {
      if (gen !== screenGen) {
        releaseSentinel(lock);
        return;
      }
      screenAsked = false;
      if (!current || document.visibilityState === 'hidden') {
        releaseSentinel(lock);
        return;
      }
      screenLock = lock;
    }, function () {
      if (gen === screenGen) screenAsked = false;
    });
  }

  function dropScreen() {
    screenGen += 1;
    screenAsked = false;
    var held = screenLock;
    screenLock = null;
    releaseSentinel(held);
  }

  function onVisibility() {
    if (document.visibilityState === 'hidden') dropScreen();
    else if (current) holdScreen();
  }

  function settleClosed(next, doc) {
    if (doc) closedDoc = doc;
    closedState = next;
    notifyTrip();
  }

  /* Same folder as the HTML. Not the storesUrl folder test: that would ask for ../closed-days.json. */
  function loadClosedDays() {
    var pending;
    try {
      pending = fetch(fresh('closed-days.json'), {cache: 'no-store'});
    } catch (err) {
      settleClosed('failed', null);
      return;
    }
    if (!pending || typeof pending.then !== 'function') {
      settleClosed('failed', null);
      return;
    }
    pending.then(function (res) {
      if (!res || !res.ok || typeof res.json !== 'function') return null;
      return res.json();
    }).then(function (doc) {
      if (!doc || typeof doc !== 'object') {
        settleClosed('failed', null);
        return;
      }
      settleClosed('ready', doc);
      /* A message view has no dealsView, so this does not touch #text. */
      if (!dealsView || !current) return;
      draw(dealsView);
    }).catch(function () {
      settleClosed('failed', null);
    });
  }

  function start() {
    if (LIST_ON) {
      dropEnded(askedDay());
      ensureMine(null);
    }
    $('back').addEventListener('click', goShops);
    document.addEventListener('visibilitychange', wake);
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pageshow', wake);
    window.addEventListener('online', wake);
    loadClosedDays();
    listenForPlace();
    /* page/deals.html in this repo sits one folder below t2/. On babasms-web the
       same file is the site root, beside t2/. (Aleksej, 10 Nov 2026.) */
    var storesUrl = /\/page\/[^/]*$/.test(location.pathname) ? '../t2/stores.json' : 't2/stores.json';
    (early.list || fetch(fresh(storesUrl), {cache: 'no-store'})).then(function (res) {
      if (!res.ok) throw new Error('stores');
      return res.json();
    }).then(function (list) {
      if (!byOrder(list).length) throw new Error('stores');
      return list;
    }).catch(function () {
      return KNOWN;
    }).then(function (list) {
      stores = byOrder(list);
      /* Second argument is a reprobe generation. Map's index must not be passed as one. */
      return Promise.all(stores.map(function (store) { return probeStore(store); }));
    }).then(function () {
      var hidden = previewTarget(stores);
      wakeReady = true;
      if (hidden && canOpen(hidden)) openStore(hidden); /* a private kmalu preview wins */
      else chooseStart(true);
      armKitchen();
      weekReady();
    });
  }

  function probeBrief(store) {
    var day = isoOf(validSendDay(ljubljanaToday(new Date()), store));
    var urls = [fileUrl(store, day)];
    if (store.id === 'lidl') urls.push(PUBLIC + day + '/brief-sl.txt');
    return urls.reduce(function (chain, url) {
      return chain.then(function (found) {
        if (found) return true;
        return fetch(fresh(url), {cache: 'no-store'}).then(function (res) {
          if (res.status === 200) return true;
          if (res.status === 404) return false;
          throw new Error('fetch');
        });
      });
    }, Promise.resolve(false)).then(function (found) {
      store.readable = found;
      store.probeError = false;
    }, function () {
      store.readable = READABLE[store.id] === true;
      store.probeError = true;
    });
  }

  function probeStore(store, gen, keep) {
    /* A number gen marks one reprobeStates pass. A slower state.json from an
       earlier wake must not apply after a later one. The first open passes no gen. */
    function current() {
      return typeof gen !== 'number' || gen === probeGen;
    }
    /* An auto store asks the network for state.json on every open. A saved
       copy is not a show. A store hidden in t2/stores.json (live is not true,
       and not auto) has no public brief. Asking for one 404s on every load.
       A private preview of that store still asks. */
    if (store.auto === true) {
      var today = isoOf(ljubljanaToday(new Date()));
      /* No signal while the page is open is not "this shop is off". A shop the network
         confirmed today stays as it was. sw.js answers 503 when it could not ask. */
      var confirmed = keep === true && store.stateShow === true && store.stateEnd >= today;
      /* This open's own answer, used once: a later wake asks again. */
      var asked = early[store.id];
      early[store.id] = null;
      return (asked || fetch(fresh(stateUrl(store)), {cache: 'no-store'})).then(function (res) {
        if (!current()) return false;
        if (confirmed && res && res.status === 503) return false;
        if (!res || !res.ok || typeof res.json !== 'function') {
          applyState(store, null, today, true);
          if (previewTarget([store])) return probeBrief(store);
          store.readable = false;
          store.probeError = false;
          store.unasked = !res || res.status !== 404; /* no answer is not "no deals": the search says so */
          return false;
        }
        store.unasked = false;
        return res.json().then(function (doc) {
          if (!current()) return false;
          applyState(store, doc, today, true);
          if (!store.stateShow && !previewTarget([store])) {
            store.readable = false;
            store.probeError = false;
            return false;
          }
          if (!store.stateShow) return probeBrief(store);
          /* One download for the tile and the tap. With no deals in it, the send day's file decides. */
          return ask(store).then(function (got) {
            if (!current()) return false;
            if (got.kind !== 'deals') return probeBrief(store);
            store.readable = true;
            store.probeError = false;
          });
        }, function () {
          /* A 200 that is not JSON must not reject the store list. */
          if (!current()) return false;
          applyState(store, null, today, false);
          if (previewTarget([store])) return probeBrief(store);
          store.readable = false;
          store.probeError = true;
          return false;
        });
      }, function () {
        if (!current() || confirmed) return false;
        applyState(store, null, today, false);
        if (previewTarget([store])) return probeBrief(store);
        store.readable = false;
        store.probeError = true;
        return false;
      });
    }
    if (liveStores([store]).length !== 1 && !previewTarget([store])) {
      store.readable = false;
      store.probeError = false;
      return Promise.resolve(false);
    }
    return probeBrief(store);
  }

  var api = {
    showText: showText, loadBatch: loadBatch, validSendDay: validSendDay, ljubljanaToday: ljubljanaToday,
    readSpan: readSpan, pastBriefCap: pastBriefCap,
    isoOf: isoOf, liveStores: liveStores, canOpen: canOpen, viewOf: viewOf, kindOf: kindOf,
    applyState: applyState, dealsOpen: dealsOpen, probeStore: probeStore, lineEnded: lineEnded,
    isInternal: isInternal,
    KNOWN: KNOWN, LOOK_BACK: LOOK_BACK, previousSendDay: previousSendDay, fileUrl: fileUrl,
    tileOf: tileOf, closedLine: closedLine, groupByWhen: groupByWhen,
    matchesHeaderWindow: matchesHeaderWindow, renderDeals: drawDeals, storeLogo: makeStoreLogo,
    MISSING: MISSING, OFFLINE: OFFLINE, PUBLIC: PUBLIC
  };
  root.KinDealsPage = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (typeof document !== 'undefined' && document.getElementById('text')) start();
})(typeof window !== 'undefined' ? window : globalThis);
