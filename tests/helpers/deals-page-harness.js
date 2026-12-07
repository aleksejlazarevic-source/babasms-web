'use strict';

const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');

const SITE = path.join(__dirname, '../../site');
const DEALS = path.join(SITE, 'deals.js');
/* deals.html loads these, in this order, before deals.js. */
const BEFORE_DEALS = ['price.js', 'picks.js', 'place.js'];

function classNames(node) {
  return String(node.className || '').split(/\s+/).filter(Boolean);
}

function matchCompound(node, part) {
  let rest = part;
  const tag = /^[A-Za-z][A-Za-z0-9-]*/.exec(rest);
  if (tag) {
    if (String(node.tagName || '').toUpperCase() !== tag[0].toUpperCase()) return false;
    rest = rest.slice(tag[0].length);
  }
  while (rest.length) {
    if (rest[0] === '.') {
      const found = /^\.([A-Za-z0-9_-]+)/.exec(rest);
      if (!found || !classNames(node).includes(found[1])) return false;
      rest = rest.slice(found[0].length);
    } else if (rest[0] === '#') {
      const found = /^#([A-Za-z0-9_-]+)/.exec(rest);
      if (!found || node.id !== found[1]) return false;
      rest = rest.slice(found[0].length);
    } else if (rest[0] === '[') {
      const found = /^\[([A-Za-z0-9_-]+)\]/.exec(rest);
      if (!found || typeof node.getAttribute !== 'function' || node.getAttribute(found[1]) == null) {
        return false;
      }
      rest = rest.slice(found[0].length);
    } else {
      return false;
    }
  }
  return true;
}

function matchesSelector(node, parts) {
  let index = parts.length - 1;
  let cur = node;
  if (!matchCompound(cur, parts[index])) return false;
  index -= 1;
  cur = cur.parentNode;
  while (cur && index >= 0) {
    if (matchCompound(cur, parts[index])) index -= 1;
    cur = cur.parentNode;
  }
  return index < 0;
}

function queryAll(roots, sel) {
  const parts = sel.trim().split(/\s+/).filter(Boolean);
  const out = [];
  function visit(node) {
    for (const child of node.children || []) {
      if (matchesSelector(child, parts)) out.push(child);
      visit(child);
    }
  }
  for (const root of roots) visit(root);
  return out;
}

function walkFind(node, id) {
  if (!node) return null;
  if (node.id === id) return node;
  for (const child of node.children || []) {
    const hit = walkFind(child, id);
    if (hit) return hit;
  }
  return null;
}

function makeNode(tag) {
  const node = {
    tagName: String(tag).toUpperCase(),
    className: '',
    hidden: false,
    type: '',
    disabled: false,
    parentNode: null,
    style: {},
    children: [],
    childNodes: [],
    _text: '',
    _attrs: Object.create(null),
    setAttribute(name, value) {
      this._attrs[name] = String(value);
    },
    getAttribute(name) {
      return Object.prototype.hasOwnProperty.call(this._attrs, name) ? this._attrs[name] : null;
    },
    appendChild(ch) {
      if (ch.parentNode && ch.parentNode !== this && typeof ch.parentNode.removeChild === 'function') {
        ch.parentNode.removeChild(ch);
      }
      ch.parentNode = this;
      this.children.push(ch);
      this.childNodes.push(ch);
      return ch;
    },
    insertBefore(ch, ref) {
      if (ch.parentNode && ch.parentNode !== this && typeof ch.parentNode.removeChild === 'function') {
        ch.parentNode.removeChild(ch);
      }
      ch.parentNode = this;
      const at = this.children.indexOf(ref);
      if (at < 0) {
        this.children.push(ch);
        this.childNodes.push(ch);
      } else {
        this.children.splice(at, 0, ch);
        this.childNodes.splice(at, 0, ch);
      }
      return ch;
    },
    removeChild(ch) {
      const at = this.children.indexOf(ch);
      if (at >= 0) this.children.splice(at, 1);
      const textAt = this.childNodes.indexOf(ch);
      if (textAt >= 0) this.childNodes.splice(textAt, 1);
      if (ch) ch.parentNode = null;
      return ch;
    },
    querySelector(sel) {
      return queryAll([this], sel)[0] || null;
    },
    querySelectorAll(sel) {
      return queryAll([this], sel);
    },
    addEventListener(type, fn) {
      this._listeners = this._listeners || {};
      this._listeners[type] = fn;
    },
  };
  node.classList = {
    add(name) {
      const parts = classNames(node);
      if (!parts.includes(name)) parts.push(name);
      node.className = parts.join(' ');
    },
    remove(name) {
      node.className = classNames(node).filter((part) => part !== name).join(' ');
    },
    contains(name) {
      return classNames(node).includes(name);
    },
  };
  /* Setting textContent clears children, as in a browser. showList relies on that. */
  Object.defineProperty(node, 'textContent', {
    get() {
      return this._text;
    },
    set(value) {
      this._text = value == null ? '' : String(value);
      for (const child of this.children) child.parentNode = null;
      this.children.length = 0;
      this.childNodes.length = 0;
    },
  });
  return node;
}

/** The click listener start() put on a control, such as Nazaj. */
function press(node) {
  const fn = node && node._listeners && node._listeners.click;
  if (typeof fn !== 'function') throw new Error('no click listener');
  fn();
}

/** Run site/deals.js with a minimal DOM so start() runs (same path as the live page). */
async function runDealsStart(options) {
  const pathname = options.pathname || '/';
  const elements = new Map();
  for (const id of ['back', 'text', 'list', 'store']) {
    const el = makeNode('div');
    el.id = id;
    elements.set(id, el);
  }

  const head = makeNode('head');
  const body = makeNode('body');
  const roots = () => [head, body, ...elements.values()];
  const document = {
    head,
    body,
    getElementById(id) {
      if (elements.has(id)) return elements.get(id);
      return walkFind(head, id) || walkFind(body, id);
    },
    createElement(tag) {
      return makeNode(tag);
    },
    createTextNode(text) {
      return { nodeType: 3, textContent: text };
    },
    querySelector(sel) {
      return queryAll(roots(), sel)[0] || null;
    },
    querySelectorAll(sel) {
      return queryAll(roots(), sel);
    },
    addEventListener() {},
    visibilityState: 'visible',
  };

  const location = { pathname };
  const window = {
    scrollTo() {},
    addEventListener() {},
    location,
  };

  const context = {
    window,
    location,
    document,
    fetch: options.fetch,
    Intl,
    Date,
    Promise,
    console,
    setTimeout,
    clearTimeout,
    Error,
    JSON,
    RegExp,
    Array,
    Object,
    String,
    Number,
    Math,
    URL,
    URLSearchParams,
  };
  context.globalThis = context;

  vm.createContext(context);
  for (const name of BEFORE_DEALS) {
    vm.runInContext(fs.readFileSync(path.join(SITE, name), 'utf8'), context, { filename: name });
  }
  vm.runInContext(fs.readFileSync(DEALS, 'utf8'), context, { filename: 'deals.js' });

  for (let i = 0; i < 30; i += 1) {
    await new Promise((resolve) => setImmediate(resolve));
  }

  const api = context.window.KinDealsPage;
  if (!api) throw new Error('KinDealsPage missing after load');

  return {
    api,
    list: elements.get('list'),
    back: elements.get('back'),
    store: elements.get('store'),
    text: elements.get('text'),
  };
}

function storesOnScreen(listEl, known) {
  const out = [];
  for (const li of listEl.children) {
    const row = li.children[0];
    if (!row) continue;
    const label = row.textContent.trim();
    const hit = (known || []).find((s) => label === s.name || label.startsWith(s.name + ' '));
    if (hit) out.push(hit);
  }
  return out;
}

function byOrder(list) {
  return (list || [])
    .filter((s) => s && s.id && s.name)
    .slice()
    .sort((a, b) => (a.order || 0) - (b.order || 0));
}

module.exports = { runDealsStart, storesOnScreen, byOrder, press };
