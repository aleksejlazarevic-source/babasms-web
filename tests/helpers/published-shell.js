'use strict';

/* babasms/sitepublish.py SHELL_FILES, the one list publish hashes.
   This repo's tests run without that file, so the same names and order live here.
   sw.js is not included. preview.html is not part of the list.
   photos.js and compare.js may arrive one at a time. Until W5.2 locks
   SHELL_FILES at 17 files, candidateShellLists keeps the exact 15-file hash
   when fewer than both are present, and accepts either the 15-file hash
   (before they join SHELL_FILES) or the 17-file hash (once they do) when
   both are already in site/. */
const fs = require('node:fs');
const path = require('node:path');

const SHELL_FILES = [
  'index.html', 'deals.html', 'offline.html', 'deals.js',
  'price.js', 'picks.js', 'place.js', 'look.css', 'motion.css',
  'install.js', 'setup-lang.js', 'sw-register.js', 'manifest.webmanifest',
  'discount-days.js', 'mine-list.js',
];

const OPTIONAL_SHELL_FILES = ['photos.js', 'compare.js'];

function candidateShellLists(siteDir) {
  const present = OPTIONAL_SHELL_FILES.filter((name) =>
    fs.existsSync(path.join(siteDir, name))
  );
  // Transitional allowance until W5.2 locks SHELL_FILES to 17 files:
  // both optional files may exist before publish adds them to the hash list.
  if (present.length === OPTIONAL_SHELL_FILES.length) {
    return [SHELL_FILES.slice(), SHELL_FILES.concat(OPTIONAL_SHELL_FILES)];
  }
  return [SHELL_FILES.slice()];
}

module.exports = { SHELL_FILES, OPTIONAL_SHELL_FILES, candidateShellLists };
