import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { fetchHotPosts } from '../src/fetch.js';

let server;
let base;
const hits = {};

before(async () => {
  server = http.createServer((req, res) => {
    const name = req.url.split('/')[1];
    hits[name] = (hits[name] ?? 0) + 1;
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', () => {
      const send = (obj) => res.end(JSON.stringify(obj));
      if (name === 'slow') return setTimeout(() => send({ result: 'success', data: [{ txid: 'slow' }] }), 2000);
      if (name === 'empty') return send({ result: 'success', data: [] });
      if (name === 'fail') return send({ result: 'error' });
      if (name === 'flaky' && hits.flaky < 2) { res.statusCode = 502; return res.end(); }
      const { parameters } = JSON.parse(body);
      send({ result: 'success', node: 'n1', data: [{ txid: name, lang: parameters[3] }] });
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => { server.closeAllConnections(); server.close(); });

const cfg = (names, timeoutMs = 500, retries = 2) => ({
  proxies: names.map((n) => `${base}/${n}`),
  fetch: { timeoutMs, retries },
});
const quiet = () => {};

test('побеждает первый успешный, медленный и сломанные не мешают', async () => {
  const res = await fetchHotPosts('en', cfg(['slow', 'fail', 'empty', 'good'], 3000), { log: quiet });
  assert.equal(res.posts[0].txid, 'good');
  assert.equal(res.posts[0].lang, 'en');
  assert.equal(res.proxy, `${base}/good`);
  assert.equal(res.node, 'n1');
});

test('повтор после ошибки HTTP', async () => {
  const res = await fetchHotPosts('ru', cfg(['flaky']), { log: quiet });
  assert.equal(res.posts[0].txid, 'flaky');
});

test('все недоступны: ошибка с причинами', async () => {
  await assert.rejects(
    fetchHotPosts('ru', cfg(['slow', 'empty', 'fail'], 200, 1), { log: quiet }),
    /все прокси недоступны.*timeout.*empty data.*result=error/,
  );
});
