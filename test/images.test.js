import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { mkdtemp, rm, readdir, stat, utimes, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import { processImages, pruneCache, limiter, PLACEHOLDER, AVATAR_PLACEHOLDER } from '../src/images.js';

let server;
let base;
let hits;
let png;

before(async () => {
  png = await sharp({ create: { width: 1200, height: 800, channels: 3, background: '#3366cc' } }).png().toBuffer();
  hits = {};
  server = http.createServer((req, res) => {
    hits[req.url] = (hits[req.url] || 0) + 1;
    if (req.url === '/a.png' || req.url === '/b.png' || req.url === '/previews/v.jpg') {
      res.writeHead(200, { 'Content-Type': 'image/png' });
      res.end(png);
    } else if (req.url === '/api/v1/videos/uuid-1') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ previewPath: `${base}/previews/v.jpg`, thumbnailPath: '/t.jpg' }));
    } else if (req.url === '/broken.png') {
      res.writeHead(200);
      res.end('not an image');
    } else {
      res.writeHead(404);
      res.end();
    }
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}`;
});

after(() => server.close());

// Видео-API в images.js ходит по https://host; в тесте подменяем на локальный http.
const localFetch = (url, init) => fetch(url.replace(/^https:\/\/video\.test/, base), init);

function post(over) {
  return {
    txid: 'x'.repeat(64),
    images: [],
    video: null,
    author: { name: 'a', avatar: '' },
    ...over,
  };
}

test('скачивание, WebP, размеры, заглушки и кеш', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'bhp-img-'));
  try {
    const config = { cacheDir: path.join(dir, 'cache'), images: { feedWidth: 640, avatarSize: 96, concurrency: 2, timeoutMs: 3000 } };
    const outDir = path.join(dir, 'out');
    const logs = [];
    const posts = [
      post({ images: [`${base}/a.png`, `${base}/missing.png`, `${base}/broken.png`], author: { name: 'a', avatar: `${base}/b.png` } }),
      post({ txid: 'y'.repeat(64), images: [`${base}/a.png`], video: { host: 'video.test', uuid: 'uuid-1' } }),
    ];

    const r = await processImages(posts, config, { outDir, fetchImpl: localFetch, log: (m) => logs.push(m) });

    const [ok, missing, broken] = r[0].media;
    assert.match(ok.src, /^img\/[0-9a-f]{40}\.webp$/);
    assert.equal(ok.w, 640);
    assert.equal(ok.h, 427);
    assert.equal(missing.src, PLACEHOLDER);
    assert.equal(broken.src, PLACEHOLDER);
    assert.equal(r[0].author.avatarImg.w, 96);
    assert.equal(r[0].author.avatarImg.h, 96);
    assert.equal(r[1].author.avatarImg.src, AVATAR_PLACEHOLDER);
    assert.match(r[1].video.thumb.src, /^img\/.+\.webp$/);
    assert.equal(r[1].media[0].src, ok.src);
    assert.equal(hits['/a.png'], 1, 'одинаковый URL качается один раз');
    assert.equal(posts[0].media, undefined, 'исходные посты не мутируются');

    const meta = await sharp(await readFile(path.join(outDir, ok.src))).metadata();
    assert.equal(meta.format, 'webp');
    await stat(path.join(outDir, PLACEHOLDER));
    await stat(path.join(outDir, AVATAR_PLACEHOLDER));

    // Вторая сборка в новую папку: картинки и превью видео из кеша, без сети.
    const outDir2 = path.join(dir, 'out2');
    const before = { ...hits };
    const r2 = await processImages(posts, config, { outDir: outDir2, fetchImpl: localFetch, log: (m) => logs.push(m) });
    assert.equal(hits['/a.png'], before['/a.png']);
    assert.equal(hits['/b.png'], before['/b.png']);
    assert.equal(hits['/api/v1/videos/uuid-1'], before['/api/v1/videos/uuid-1']);
    assert.equal(r2[1].video.thumb.src, r[1].video.thumb.src);
    await stat(path.join(outDir2, r2[0].media[0].src));
    assert.ok(logs.some((m) => /из кеша 3/.test(m)), logs.join('\n'));

    // Устаревшие файлы кеша удаляются.
    const imgDir = path.join(config.cacheDir, 'img');
    const [first] = await readdir(imgDir);
    const old = new Date(Date.now() - 30 * 86400e3);
    await utimes(path.join(imgDir, first), old, old);
    assert.equal(await pruneCache(config.cacheDir, 14), 1);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('limiter не превышает параллельность', async () => {
  const limit = limiter(2);
  let active = 0;
  let peak = 0;
  await Promise.all(
    Array.from({ length: 6 }, () =>
      limit(async () => {
        active++;
        peak = Math.max(peak, active);
        await new Promise((r) => setTimeout(r, 10));
        active--;
      }),
    ),
  );
  assert.equal(peak, 2);
});
