'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const load = () => {
  const src = fs.readFileSync(path.join(__dirname, '../reader/worker.js'), 'utf8');
  return import('data:text/javascript;base64,' + Buffer.from(src).toString('base64'));
};
const JPG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);
const GOOD = '{"recipe":true,"title":"Palačinke","serves":4,"items":[{"name":"moka","amount":250,"unit":"g"},{"name":"sol","amount":null,"unit":null}]}';
const env = (answer, ok = true) => ({ calls: 0, SLOW: { limit: async () => ({ success: ok }) }, AI: { async run(m, x) { env.last = [m, x]; if (answer instanceof Error) throw answer; return answer; } } });
const ask = (body, headers = {}, method = 'POST') => new Request('https://reader.example/', { method, headers, body: method === 'POST' ? body : undefined });

test('a photo becomes a list of ingredients', async () => {
  const { default: w, MODEL } = await load();
  const r = await w.fetch(ask(JPG, { origin: 'https://kindeals.vercel.app' }), env({ response: GOOD }));
  assert.equal(r.status, 200);
  const d = await r.json();
  assert.deepEqual(d.items, [{ name: 'moka', amount: 250, unit: 'g' }, { name: 'sol', amount: null, unit: null }]);
  assert.equal(env.last[0], MODEL);
  assert.match(env.last[1].messages[0].content[1].image_url.url, /^data:image\/jpeg;base64,\/9j/);
  assert.equal(r.headers.get('cache-control'), 'no-store');
});

test('only the app, only photos, not too big, not too many', async () => {
  const { default: w } = await load();
  const run = async (q, e = env({ response: GOOD })) => (await w.fetch(q, e)).status;
  assert.equal(await run(ask(JPG, { origin: 'https://other.example' })), 403);
  assert.equal(await run(ask(null, {}, 'GET')), 405);
  assert.equal(await run(ask(new Uint8Array([1, 2, 3]))), 415);
  assert.equal(await run(ask(new Uint8Array(1500001))), 413);
  assert.equal(await run(ask(JPG), env({ response: GOOD }, false)), 429);
  assert.equal(await run(ask(JPG), env(new Error('daily free allocation used'))), 503);
  assert.equal(await run(ask(JPG), env({ response: 'I cannot read this' })), 502);
});

test('what the model says is never trusted', async () => {
  const { tidy } = await load();
  const d = tidy({ recipe: true, title: '<img src=x>', serves: -3, extra: 1, items: [{ name: '<b>moka</b>', amount: 1e9, unit: 'g' }, { name: '', amount: 1, unit: 'g' }, null] });
  assert.ok(!/[<>]/.test(JSON.stringify(d)));
  assert.equal(d.serves, null);
  assert.equal(d.items.length, 1);
  assert.equal(d.items[0].amount, null);
  assert.ok(!('extra' in d));
  assert.equal(tidy('no json'), null);
  assert.equal(tidy({ recipe: false, items: [] }).recipe, false);
});
