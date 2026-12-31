'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const { SITE, localAssetRefs, siteFileExists } = require('./helpers/site-paths');
const { assertInstallPageLocalRefs, assertStartPageLocalRefs } = require('./helpers/site-shell-assert');

/* Until 31 Dec 2026 the guide with all its languages was index.html. Since then it is guide.html, and index.html is the
   new start page. This repo gets both in one page sync, so the tests hold before it and after it. */
const GUIDE = fs.existsSync(path.join(SITE, 'guide.html')) ? 'guide.html' : 'index.html';

function assertPage(name, assertRefs) {
  const refs = localAssetRefs(fs.readFileSync(path.join(SITE, name), 'utf8'));
  assertRefs(refs);
  const missing = refs.filter((ref) => !siteFileExists(ref));
  assert.deepEqual(missing, [], `broken local refs in site/${name}: ${missing.join(', ')}`);
}

test(`site/${GUIDE}: every local src/href points to an existing file under site/`, () => {
  assertPage(GUIDE, assertInstallPageLocalRefs);
});

test('site/index.html: the start page has its own files, and all of them exist', { skip: GUIDE === 'index.html' }, () => {
  assertPage('index.html', assertStartPageLocalRefs);
});

test('validator fails when index has no local asset refs (temp)', () => {
  assert.throws(
    () => assertInstallPageLocalRefs([]),
    (err) => err && /at least 5 local src\/href/.test(String(err.message))
  );
  assert.throws(
    () => assertStartPageLocalRefs(['start.css', 'start.js', 'manifest.webmanifest', 'a.png', 'b.png', 'c.png']),
    (err) => err && /kindeals-180\.png/.test(String(err.message))
  );
  assert.throws(
    () =>
      assertInstallPageLocalRefs([
        'manifest.webmanifest',
        'setup-lang.js',
        'install.js',
        'sw-register.js',
        'devices.min.css',
      ]),
    (err) => err && /look\.css/.test(String(err.message))
  );
});
