'use strict';

/* babasms/sitepublish.py SHELL_FILES, the one list publish hashes.
   This repo's tests run without that file, so the same names and order live here.
   sw.js is not included. preview.html is not part of the list.
   photos.js and compare.js join that list only when both are already in site/.
   One without the other is a bad publish, so activeShellFiles throws. */
const fs = require('node:fs');
const path = require('node:path');

const SHELL_FILES = [
  'index.html', 'deals.html', 'offline.html', 'deals.js',
  'price.js', 'picks.js', 'place.js', 'look.css', 'motion.css',
  'install.js', 'setup-lang.js', 'sw-register.js', 'manifest.webmanifest',
  'discount-days.js', 'mine-list.js',
];

const OPTIONAL_SHELL_FILES = ['photos.js', 'compare.js'];

function activeShellFiles(siteDir) {
  const present = OPTIONAL_SHELL_FILES.filter((name) =>
    fs.existsSync(path.join(siteDir, name))
  );
  if (present.length === 1) {
    throw new Error(
      'photos.js and compare.js must both be in the published shell or both be absent; only '
      + present[0] + ' exists'
    );
  }
  if (present.length === OPTIONAL_SHELL_FILES.length) {
    return SHELL_FILES.concat(OPTIONAL_SHELL_FILES);
  }
  return SHELL_FILES.slice();
}

module.exports = { SHELL_FILES, OPTIONAL_SHELL_FILES, activeShellFiles };
