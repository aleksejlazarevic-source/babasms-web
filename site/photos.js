/* Full-screen product photo. photos.json is fetched when a store opens.
   The webp is requested only after she asks to see the picture.
   Syntax stays in what an iPhone 7 already runs. */
(function (root) {
  'use strict';

  var manifests = Object.create(null);
  var pending = Object.create(null);
  var generation = 0;
  var current = null;

  function view() {
    if (typeof window !== 'undefined') return window;
    if (root && root.window) return root.window;
    return null;
  }

  function plainObject(data) {
    return Object.prototype.toString.call(data) === '[object Object]';
  }

  function fresh(url) {
    var sep = url.indexOf('?') >= 0 ? '&' : '?';
    return url + sep + 'fresh=' + Date.now();
  }

  function manifestUrl(publicBase, storeId, fileDay) {
    var base = String(publicBase).replace(/\/+$/, '');
    return base + '/' + encodeURIComponent(String(storeId)) + '/'
      + encodeURIComponent(String(fileDay)) + '/photos.json';
  }

  function acceptable(url) {
    var i;
    var code;
    var head;
    if (typeof url !== 'string' || !url) return false;
    /* A browser reads "\" and U+0000–U+0020 as a different host. */
    for (i = 0; i < url.length; i++) {
      code = url.charCodeAt(i);
      if (code <= 32 || url.charAt(i) === '\\') return false;
    }
    head = url.slice(0, 8).toLowerCase();
    if (head === 'https://') return true;
    if (url.indexOf('//') === 0) return false;
    if (url.indexOf(':') >= 0) return false;
    return true;
  }

  function photoUrl(baseUrl, file) {
    var base;
    var path;
    var url;
    if (typeof baseUrl !== 'string' || typeof file !== 'string') return null;
    base = baseUrl.replace(/\/+$/, '');
    path = file.replace(/^\/+/, '');
    if (!base || !path) return null;
    if (!acceptable(base)) return null;
    url = base + '/' + path;
    if (!acceptable(url)) return null;
    return url;
  }

  function dim(value) {
    if (typeof value === 'number' && isFinite(value)) return value;
    return null;
  }

  function remember(key, data, gen, task) {
    if (gen !== generation) return;
    if (plainObject(data)) manifests[key] = data;
    if (pending[key] === task) delete pending[key];
  }

  function load(storeId, fileDay, fetcher, publicBase) {
    var key;
    var url;
    var task;
    var gen;
    if (storeId === undefined || storeId === null) return Promise.resolve(null);
    if (fileDay === undefined || fileDay === null) return Promise.resolve(null);
    if (!publicBase || typeof fetcher !== 'function') return Promise.resolve(null);
    key = String(storeId) + '|' + String(fileDay);
    if (Object.prototype.hasOwnProperty.call(manifests, key)) {
      return Promise.resolve(manifests[key]);
    }
    if (pending[key]) return pending[key];
    try {
      url = fresh(manifestUrl(publicBase, storeId, fileDay));
    } catch (err) {
      return Promise.resolve(null);
    }
    gen = generation;
    task = Promise.resolve().then(function () {
      return fetcher(url, {cache: 'no-store'});
    }).then(function (res) {
      if (!res || res.ok === false) throw new Error('bad response');
      if (typeof res.status === 'number' && (res.status < 200 || res.status >= 300)) {
        throw new Error('bad response');
      }
      if (typeof res.json !== 'function') throw new Error('bad response');
      return res.json();
    }).then(function (data) {
      if (!plainObject(data)) {
        remember(key, null, gen, task);
        return null;
      }
      remember(key, data, gen, task);
      return data;
    }, function () {
      remember(key, null, gen, task);
      return null;
    });
    pending[key] = task;
    return task;
  }

  function entry(storeId, fileDay, line) {
    var key;
    var manifest;
    var item;
    var url;
    if (typeof storeId !== 'string' || typeof fileDay !== 'string' || typeof line !== 'string') {
      return null;
    }
    key = storeId + '|' + fileDay;
    if (!Object.prototype.hasOwnProperty.call(manifests, key)) return null;
    manifest = manifests[key];
    if (!plainObject(manifest) || !plainObject(manifest.items)) return null;
    if (!acceptable(typeof manifest.base_url === 'string' ? manifest.base_url.replace(/\/+$/, '') : '')) {
      return null;
    }
    if (!Object.prototype.hasOwnProperty.call(manifest.items, line)) return null;
    item = manifest.items[line];
    if (!plainObject(item) || typeof item.f !== 'string' || !item.f) return null;
    url = photoUrl(manifest.base_url, item.f);
    if (!url) return null;
    return {url: url, w: dim(item.w), h: dim(item.h), ex: item.ex === true};
  }

  function has(storeId, fileDay, line) {
    return entry(storeId, fileDay, line) !== null;
  }

  function make(doc, tag, cls, text) {
    var node = doc.createElement(tag);
    if (cls) node.className = cls;
    if (text != null) node.textContent = text;
    return node;
  }

  function mount(doc, node) {
    var parent = doc.body || doc.documentElement;
    if (!parent || typeof parent.appendChild !== 'function') return false;
    parent.appendChild(node);
    return true;
  }

  function removeModal(doc) {
    var modal = null;
    if (!doc) return;
    if (typeof doc.getElementById === 'function') modal = doc.getElementById('photo-modal');
    if (!modal && typeof doc.querySelector === 'function') modal = doc.querySelector('#photo-modal');
    if (modal && modal.parentNode && typeof modal.parentNode.removeChild === 'function') {
      modal.parentNode.removeChild(modal);
    }
  }

  function hide(node) {
    node.hidden = true;
    if (node.style) node.style.display = 'none';
  }

  function show(node) {
    node.hidden = false;
    if (node.style) node.style.display = 'block';
  }

  function close(doc) {
    var state = current;
    var win;
    var target;
    current = null;
    target = (state && state.doc) || doc || null;
    if (state && state.doc && state.onKey && typeof state.doc.removeEventListener === 'function') {
      state.doc.removeEventListener('keydown', state.onKey);
    }
    removeModal(target);
    if (doc && doc !== target) removeModal(doc);
    if (state && state.trigger && typeof state.trigger.focus === 'function') {
      try {
        state.trigger.focus();
      } catch (err) {
        /* The control she came from may already be gone. */
      }
    }
    win = view();
    if (state && win && typeof state.scrollY === 'number' && typeof win.scrollTo === 'function') {
      win.scrollTo(0, state.scrollY);
    }
  }

  function open(spec, doc) {
    var documentRef;
    var win;
    var saved;
    var modal;
    var name;
    var price;
    var status;
    var img;
    var caption;
    var closeBtn;
    var onKey;
    if (!spec || !acceptable(spec.url)) return null;
    documentRef = doc;
    if (!documentRef && typeof document !== 'undefined') documentRef = document;
    if (!documentRef || typeof documentRef.createElement !== 'function') return null;
    close(documentRef);
    win = view();
    saved = (win && typeof win.scrollY === 'number') ? win.scrollY : null;

    modal = make(documentRef, 'div', 'photo-modal', null);
    modal.id = 'photo-modal';
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-modal', 'true');
    modal.setAttribute('aria-label', 'Slika izdelka');

    var sheet = make(documentRef, 'div', 'photo-sheet', null);
    name = make(documentRef, 'p', 'photo-name', spec.name || '');
    price = make(documentRef, 'p', 'photo-price', spec.price || '');
    status = make(documentRef, 'p', 'photo-status', 'Nalagam sliko …');
    img = make(documentRef, 'img', 'photo-img', null);
    img.alt = spec.name || '';
    hide(img);
    img.onload = function () {
      hide(status);
      show(img);
    };
    img.onerror = function () {
      hide(img);
      status.textContent = 'Slike ni mogoče naložiti.';
      show(status);
    };

    closeBtn = make(documentRef, 'button', 'retry photo-close', 'Zapri');
    closeBtn.type = 'button';
    closeBtn.setAttribute('type', 'button');

    sheet.appendChild(name);
    sheet.appendChild(price);
    if (spec.cond) sheet.appendChild(make(documentRef, 'p', 'cond', spec.cond));
    sheet.appendChild(status);
    sheet.appendChild(img);
    if (spec.example === true) {
      caption = make(documentRef, 'p', 'photo-caption', 'Primer pakiranja iz letaka');
      sheet.appendChild(caption);
    }
    sheet.appendChild(closeBtn);
    modal.appendChild(sheet);
    modal.addEventListener('click', function (ev) {
      if (ev && ev.target === modal) close(documentRef);
    });
    if (!mount(documentRef, modal)) return null;

    onKey = function (ev) {
      if (!ev) return;
      if (ev.key === 'Escape' || ev.keyCode === 27 || ev.which === 27) close(documentRef);
    };
    if (typeof documentRef.addEventListener === 'function') {
      documentRef.addEventListener('keydown', onKey);
    }
    closeBtn.addEventListener('click', function (ev) {
      if (ev && typeof ev.preventDefault === 'function') ev.preventDefault();
      close(documentRef);
    });
    modal.addEventListener('click', function (ev) {
      if (ev && ev.target === modal) close(documentRef);
    });

    current = {
      doc: documentRef,
      trigger: spec.trigger || null,
      onKey: onKey,
      scrollY: saved
    };
    if (typeof closeBtn.focus === 'function') {
      try {
        closeBtn.focus();
      } catch (err) {
        /* Focusing the close control is a courtesy. The picture still shows. */
      }
    }
    img.src = spec.url;
    return modal;
  }

  function openFor(storeId, fileDay, line, displayName, priceText, trigger, doc, condText) {
    var found = entry(storeId, fileDay, line);
    if (!found) return null;
    return open({
      url: found.url,
      name: displayName || '',
      price: priceText || '',
      cond: condText || '',
      example: found.ex === true,
      trigger: trigger
    }, doc);
  }

  function reset() {
    manifests = Object.create(null);
    pending = Object.create(null);
    generation += 1;
  }

  var api = {
    load: load,
    has: has,
    entry: entry,
    open: open,
    openFor: openFor,
    close: close,
    reset: reset
  };
  root.KinDealsPhotos = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
