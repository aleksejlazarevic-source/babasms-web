'use strict';

const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');

const { SITE, localAssetRefs, siteFileExists } = require('./helpers/site-paths');
const { assertSwShellPaths } = require('./helpers/site-shell-assert');
const {
  SHELL_FILES,
  OPTIONAL_SHELL_FILES,
  candidateShellLists,
} = require('./helpers/published-shell');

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

function shellCacheNameFor(files) {
  const hash = crypto.createHash('sha256');
  for (const name of files) {
    hash.update(name);
    hash.update(fs.readFileSync(path.join(SITE, name)));
  }
  return 'kindeals-' + hash.digest('hex').slice(0, 12);
}

test('site/sw.js: CACHE name is present', () => {
  const name = parseCacheName(readSw());
  assert.ok(name && name.length > 0, 'sw.js must define var CACHE');
  assert.match(name, /^kindeals-/, 'CACHE name should use the kindeals- prefix');
});

test('site/sw.js: CACHE is the published shell hash, not the placeholder', () => {
  const source = readSw();
  assert.equal(source.includes('kindeals-SHELL'), false);
  const name = parseCacheName(source);
  const expected = candidateShellLists(SITE).map(shellCacheNameFor);
  assert.ok(expected.includes(name), `CACHE ${name} not in ${expected.join(', ')}`);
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

test('candidateShellLists keeps the 15-file hash until both optional files exist', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'shell-'));
  try {
    assert.deepEqual(candidateShellLists(dir), [SHELL_FILES]);
    fs.writeFileSync(path.join(dir, 'photos.js'), '');
    assert.deepEqual(candidateShellLists(dir), [SHELL_FILES]);
    fs.rmSync(path.join(dir, 'photos.js'));
    fs.writeFileSync(path.join(dir, 'compare.js'), '');
    assert.deepEqual(candidateShellLists(dir), [SHELL_FILES]);
    fs.writeFileSync(path.join(dir, 'photos.js'), '');
    assert.deepEqual(candidateShellLists(dir), [
      SHELL_FILES,
      SHELL_FILES.concat(OPTIONAL_SHELL_FILES),
    ]);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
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
