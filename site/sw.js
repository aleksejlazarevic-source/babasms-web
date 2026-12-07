/* Network first, so a saved copy does not hide a correction (Aleksej, 9 Nov 2026).
   GitHub Pages also caches a file for 600 seconds (seen 9 Nov 2026). The fresh
   query asks for a new copy. Publish writes kindeals- plus the shell hash into
   the placeholder below on the copy that goes to the site (tests/test_page_shell.py).
   A changed shell file changes that name, so
   the installed icon drops the old shell.
   Install saves offline.html and the look it uses. A navigation with no network and no saved copy gets that page. */
var CACHE = 'kindeals-46f7815967db';
var OFFLINE = 'offline.html';

self.addEventListener('install', function (event) {
  event.waitUntil(caches.open(CACHE).then(function (cache) {
    return cache.addAll([
      OFFLINE,
      'look.css',
      'fonts/lexend-latin-wght-normal.woff2',
      'fonts/lexend-latin-ext-wght-normal.woff2'
    ]);
  }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener('activate', function (event) {
  event.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (key) { return key !== CACHE; }).map(function (key) {
      return caches.delete(key);
    }));
  }).then(function () { return self.clients.claim(); }));
});

function stable(url) {
  var u = new URL(url);
  u.searchParams.delete('fresh');
  return u.toString();
}

self.addEventListener('fetch', function (event) {
  if (event.request.method !== 'GET') return;
  /* An immutable product photo stays a native load. R2 caches it.
     A brief, including one on another origin, stays network first. */
  if (/\/photos\/[0-9a-f]{16,64}\.webp$/.test(new URL(event.request.url).pathname)) return;
  if (/\/fonts\/[^/]+\.woff2$/.test(new URL(event.request.url).pathname)) {
    event.respondWith(savedFirst(event.request));
    return;
  }
  event.respondWith(networkFirst(event.request));
});

/* A font file never carries a correction, so the saved copy is used first (74 KB not fetched on every open). */
function savedFirst(req) {
  return caches.open(CACHE).then(function (cache) {
    return cache.match(req.url).then(function (hit) {
      if (hit) return hit;
      return fetch(req).then(function (res) {
        if (res && res.ok) cache.put(req.url, res.clone());
        return res;
      });
    });
  });
}

function briefPath(url) {
  return /\/brief-[a-z0-9]+\.txt$/.test(new URL(url).pathname);
}

/* state.json is fetched every open. It is never stored or served from this cache,
   so a phone that is offline cannot show a revoked store from a saved "show".
   compare.json is the same: a saved copy would keep a price after the store closed. */
function stateFile(url) {
  return /\/state\.json$/.test(new URL(url).pathname);
}

function compareFile(url) {
  return /\/compare\.json$/.test(new URL(url).pathname);
}

function uncachedFile(url) {
  return stateFile(url) || compareFile(url);
}

function dealsPath(url) {
  return /\/deals\.html$/.test(new URL(url).pathname);
}

function withoutQuery(url) {
  var u = new URL(url);
  u.search = '';
  u.hash = '';
  return u.toString();
}

function stateFresh(key) {
  var sep = key.indexOf('?') >= 0 ? '&' : '?';
  return fetch(key + sep + 'fresh=' + Date.now(), {cache: 'no-store'}).then(function (res) {
    return res;
  }, function () {
    return new Response('', {status: 503});
  });
}

function networkFirst(req) {
  var key = stable(req.url);
  if (uncachedFile(key)) return stateFresh(key);
  var sep = key.indexOf('?') >= 0 ? '&' : '?';
  return fetch(key + sep + 'fresh=' + Date.now(), {cache: 'no-store'}).then(function (res) {
    if (res && res.ok) return keep(key, res);
    /* A 5xx is the server failing, not "no such batch". Show the saved brief. */
    if (res && res.status >= 500 && briefPath(key)) {
      return caches.open(CACHE).then(function (cache) { return cache.match(key); }).then(function (hit) {
        return hit || res;
      });
    }
    return res; /* a 404 is the answer; do not show an older batch instead */
  }).catch(function () {
    return caches.open(CACHE).then(function (cache) {
      return cache.match(key).then(function (hit) {
        if (hit) return hit;
        return missed(cache, req, key);
      });
    });
  });
}

/* A deals page opened with a query is the same page. Offline, use the saved copy with no query. */
function missed(cache, req, key) {
  var navigation = req.mode === 'navigate' || req.destination === 'document';
  if (navigation && dealsPath(key)) {
    var bare = withoutQuery(key);
    if (bare !== key) {
      return cache.match(bare).then(function (page) {
        if (page) return page;
        return offlinePage();
      });
    }
  }
  /* A saved deals page already returned above. Only a navigation with nothing saved
     gets the calm page. A stylesheet or a deal file keeps the empty 503. */
  if (navigation) return offlinePage();
  return new Response('', {status: 503});
}

/* An empty 200 is not a leaflet. Only a body that contains BABASMS1 replaces the saved brief. */
function keep(key, res) {
  if (uncachedFile(key)) return res;
  if (!briefPath(key)) {
    return caches.open(CACHE).then(function (cache) {
      return cache.put(key, res.clone());
    }).then(function () { return res; });
  }
  return res.clone().text().then(function (body) {
    if (body.indexOf('BABASMS1') < 0) return res;
    return caches.open(CACHE).then(function (cache) {
      return cache.put(key, res.clone());
    }).then(function () { return res; });
  }, function () { return res; });
}

function offlinePage() {
  return caches.open(CACHE).then(function (cache) {
    return cache.match(OFFLINE).then(function (page) {
      return page || new Response('', {status: 503});
    });
  });
}
