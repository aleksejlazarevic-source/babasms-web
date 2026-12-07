'use strict';

const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');

const { SITE, localAssetRefs, siteFileExists } = require('./helpers/site-paths');
const { assertSwShellPaths } = require('./helpers/site-shell-assert');
const { SHELL_FILES } = require('./helpers/published-shell');

const SW_PATH = path.join(SITE, 'sw.js');
const INDEX_PATH = path.join(SITE, 'index.html');

function readSw() {
  return fs.readFileSync(SW_PATH, 'utf8');
}

function parseCacheName(source) {
  const m = source.match(/var\s+CACHE\s*=\s*['"]([^'"]+)['"]/);
  return m ? m[1] : null;
}

function parsePhotoCache(source) {
  const m = source.match(/var\s+PHOTO_CACHE\s*=\s*['"]([^'"]+)['"]/);
  return m ? m[1] : null;
}

/** Site paths inside cache.addAll([...]), including names like OFFLINE. */
function extractInstallPrecachePaths(source) {
  const constants = Object.create(null);
  const varRe = /var\s+([A-Z_][A-Z0-9_]*)\s*=\s*['"]([^'"]+)['"]/g;
  let v;
  while ((v = varRe.exec(source)) !== null) constants[v[1]] = v[2];
  const paths = [];
  const addAll = /(?:cache\.addAll|addAll)\s*\(\s*\[([\s\S]*?)\]\s*\)/g;
  let block;
  while ((block = addAll.exec(source)) !== null) {
    const inner = block[1];
    const tokenRe = /['"]([^'"]+)['"]|\b([A-Z_][A-Z0-9_]*)\b/g;
    let s;
    while ((s = tokenRe.exec(inner)) !== null) {
      if (s[1]) paths.push(s[1]);
      else if (s[2] && constants[s[2]]) paths.push(constants[s[2]]);
    }
  }
  return paths;
}

/** Paths the install page and PWA start_url pull in when sw has no addAll list. */
function shellPathsFromIndex() {
  const html = fs.readFileSync(INDEX_PATH, 'utf8');
  const fromHtml = localAssetRefs(html);
  return [...new Set(['index.html', 'sw.js', 'deals.html', 'deals.js', ...fromHtml])];
}

function normalizeSitePath(p) {
  return p.replace(/^\//, '').split('?')[0];
}

function shellCacheName() {
  const hash = crypto.createHash('sha256');
  for (const name of SHELL_FILES) {
    hash.update(name);
    hash.update(fs.readFileSync(path.join(SITE, name)));
  }
  return 'kindeals-' + hash.digest('hex').slice(0, 12);
}

/** Run site/sw.js fetch handling without the install precache. */
function loadSwFetch() {
  const calls = [];
  const puts = [];
  let fetchImpl = () => Promise.reject(new Error('offline'));
  const listeners = {};
  const boxes = new Map();
  const self = {
    addEventListener(type, fn) {
      listeners[type] = listeners[type] || [];
      listeners[type].push(fn);
    },
    skipWaiting() {},
    clients: { claim: async () => {} },
  };
  const caches = {
    keys: async () => [...boxes.keys()],
    delete: async (name) => {
      boxes.delete(name);
      return true;
    },
    open: async (name) => {
      if (!boxes.has(name)) boxes.set(name, new Map());
      const box = boxes.get(name);
      return {
        match(req) {
          const hit = box.get(String(req));
          if (!hit) return Promise.resolve(undefined);
          return Promise.resolve(new Response(hit.body, { status: hit.status }));
        },
        put(url, res) {
          const key = String(url);
          puts.push(key);
          return res.clone().text().then((body) => {
            box.set(key, { body, status: res.status });
          });
        },
        addAll() {
          return Promise.resolve();
        },
      };
    },
  };
  const context = {
    self,
    caches,
    fetch(url, opts) {
      calls.push({ url: String(url), cache: opts && opts.cache });
      return fetchImpl(url, opts);
    },
    URL,
    Response,
    Promise,
    Date,
    console,
  };
  vm.createContext(context);
  vm.runInContext(readSw(), context, { filename: 'site/sw.js' });

  return {
    calls,
    puts,
    setFetch(fn) {
      fetchImpl = fn;
    },
    async dispatch(request) {
      let pending = null;
      let responded = false;
      const event = {
        request,
        respondWith(p) {
          responded = true;
          pending = Promise.resolve(p);
        },
      };
      for (const fn of listeners.fetch || []) fn(event);
      const response = responded ? await pending : null;
      return { responded, response };
    },
  };
}

test('site/sw.js: CACHE name is present', () => {
  const name = parseCacheName(readSw());
  assert.ok(name && name.length > 0, 'sw.js must define var CACHE');
  assert.match(name, /^kindeals-/, 'CACHE name should use the kindeals- prefix');
});

test('site/sw.js: CACHE is the published shell hash, not the placeholder', () => {
  const source = readSw();
  assert.equal(SHELL_FILES.length, 17);
  assert.deepEqual(SHELL_FILES.slice(-2), ['photos.js', 'compare.js']);
  assert.equal(source.includes('kindeals-SHELL'), false);
  const name = parseCacheName(source);
  assert.equal(name, shellCacheName());
  assert.match(name, /^kindeals-[0-9a-f]{12}$/);
});

test('site/sw.js: precached / shell paths exist under site/', () => {
  const source = readSw();
  let paths = extractInstallPrecachePaths(source).map(normalizeSitePath);
  if (paths.length === 0) paths = shellPathsFromIndex().map(normalizeSitePath);
  assertSwShellPaths(paths);
  const missing = paths.filter((p) => !siteFileExists(p));
  assert.deepEqual(
    missing,
    [],
    `missing site file(s) for sw shell/precache: ${missing.join(', ')}`
  );
});

test('validator fails when sw shell path list is empty (temp)', () => {
  assert.throws(
    () => assertSwShellPaths([]),
    (err) => err && /at least \d+ paths/.test(String(err.message))
  );
  assert.throws(
    () => assertSwShellPaths(['index.html', 'sw.js', 'look.css', 'setup-lang.js', 'install.js']),
    (err) => err && /offline\.html/.test(String(err.message))
  );
});

test('site/sw.js: product photo URLs skip respondWith', async () => {
  const sw = loadSwFetch();
  sw.setFetch(() => Promise.resolve(new Response('nope', { status: 200 })));
  const skip = [
    `https://r2.example/photos/${'a'.repeat(16)}.webp`,
    `https://r2.example/photos/${'a'.repeat(64)}.webp`,
    `https://kindeals.example/photos/${'b'.repeat(32)}.webp?fresh=1`,
  ];
  for (const url of skip) {
    const hit = await sw.dispatch({ method: 'GET', url });
    assert.equal(hit.responded, false, url);
  }
  assert.equal(sw.calls.length, 0);
  assert.equal(sw.puts.length, 0);

  const take = [
    `https://r2.example/photos/${'a'.repeat(15)}.webp`,
    `https://r2.example/photos/${'a'.repeat(65)}.webp`,
    `https://r2.example/photos/${'a'.repeat(16)}.jpg`,
  ];
  for (const url of take) {
    const hit = await sw.dispatch({ method: 'GET', url });
    assert.equal(hit.responded, true, url);
  }
  assert.equal(sw.calls.length, take.length);
});

test('site/sw.js: t/compare.json stays network-only like state.json', async () => {
  const sw = loadSwFetch();
  const urls = [
    'https://kindeals.example/t/compare.json',
    'https://kindeals.example/t/lidl/state.json',
  ];
  for (const url of urls) {
    const body = 'fresh-' + url;
    const before = sw.calls.length;
    sw.setFetch(() => Promise.resolve(new Response(body, { status: 200 })));
    const hit = await sw.dispatch({ method: 'GET', url });
    assert.equal(hit.responded, true, url);
    assert.equal(hit.response.status, 200);
    assert.equal(await hit.response.text(), body);
    assert.equal(sw.calls.length, before + 1);
    const asked = sw.calls[sw.calls.length - 1];
    assert.match(asked.url, /[?&]fresh=\d+/);
    assert.equal(asked.cache, 'no-store');
    assert.equal(sw.puts.some((key) => key.includes(new URL(url).pathname)), false);

    sw.setFetch(() => Promise.reject(new Error('offline')));
    const miss = await sw.dispatch({ method: 'GET', url });
    assert.equal(miss.responded, true, url);
    assert.equal(miss.response.status, 503);
    assert.equal(await miss.response.text(), '');
    assert.equal(sw.puts.some((key) => key.includes(new URL(url).pathname)), false);
  }
});

test('site/sw.js: cross-origin brief and same-origin files are still intercepted', async () => {
  const sw = loadSwFetch();
  const briefUrl = 'https://files.example/t/lidl/2026-12-07/brief-sl.txt';
  const brief = 'BABASMS1\nKruh 1,99 (2,49)\n';
  sw.setFetch(() => Promise.resolve(new Response(brief, { status: 200 })));
  const briefHit = await sw.dispatch({ method: 'GET', url: briefUrl });
  assert.equal(briefHit.responded, true);
  assert.equal(await briefHit.response.text(), brief);
  assert.match(sw.calls[sw.calls.length - 1].url, /brief-sl\.txt/);
  assert.ok(sw.puts.some((key) => key.includes('brief-sl.txt')));

  const fileUrl = 'https://kindeals.example/look.css';
  const css = 'body{margin:0}';
  sw.setFetch(() => Promise.resolve(new Response(css, { status: 200 })));
  const fileHit = await sw.dispatch({ method: 'GET', url: fileUrl });
  assert.equal(fileHit.responded, true);
  assert.equal(await fileHit.response.text(), css);
  assert.ok(sw.puts.some((key) => key.includes('look.css')));
});

test('site/sw.js: activate handler deletes caches other than CACHE', () => {
  const source = readSw();
  assert.match(source, /addEventListener\s*\(\s*['"]activate['"]/);
  assert.match(source, /caches\.keys\s*\(/);
  assert.match(source, /caches\.delete\s*\(/);
  assert.match(source, /key\s*!==\s*CACHE|CACHE\s*!==\s*key/);
  const photoCache = parsePhotoCache(source);
  if (photoCache !== null) {
    assert.equal(photoCache, 'kindeals-photos');
    assert.match(source, /key\s*!==\s*PHOTO_CACHE|PHOTO_CACHE\s*!==\s*key/);
  }
});

test('site/sw.js: activate removes stale cache names (runtime)', async () => {
  const source = readSw();
  const cacheName = parseCacheName(source);
  assert.ok(cacheName);
  const photoCache = parsePhotoCache(source);
  if (photoCache !== null) assert.equal(photoCache, 'kindeals-photos');

  const deleted = [];
  const keys = ['kindeals-old123', cacheName, 'kindeals-photos'];
  const caches = {
    keys: async () => keys.slice(),
    delete: async (k) => {
      deleted.push(k);
      return true;
    },
    open: async () => ({ match: async () => null, put: async () => {} }),
  };

  let activateListener;
  const self = {
    addEventListener(type, fn) {
      if (type === 'activate') activateListener = fn;
    },
    skipWaiting() {},
    clients: { claim: async () => {} },
  };

  const ctx = vm.createContext({ self, caches, URL, Response, Promise, Date, console });
  vm.runInContext(source, ctx, { filename: 'site/sw.js' });
  assert.equal(typeof activateListener, 'function');

  const event = {
    waitUntil(p) {
      this._p = p;
      return p;
    },
  };
  activateListener(event);
  await event._p;

  const expectedDeleted = ['kindeals-old123'];
  if (photoCache === null) expectedDeleted.push('kindeals-photos');
  assert.deepEqual(deleted.sort(), expectedDeleted.sort());
});
