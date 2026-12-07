import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  normalizePost,
  normalizePosts,
  parsePeertube,
  fixImageUrl,
  truncate,
  cleanTag,
} from '../src/normalize.js';

const load = (lang) =>
  JSON.parse(readFileSync(new URL(`./fixtures/hotposts.${lang}.json`, import.meta.url), 'utf8')).data;

for (const lang of ['ru', 'en']) {
  test(`фикстура ${lang}: все посты нормализуются, порядок сохранён`, () => {
    const raw = load(lang);
    const posts = normalizePosts(raw, { textLimit: 400 });
    assert.equal(posts.length, raw.length);
    assert.deepEqual(posts.map((p) => p.txid), raw.map((r) => r.txid));
    for (const p of posts) {
      assert.match(p.txid, /^[0-9a-f]{64}$/);
      assert.ok(['share', 'video', 'audio', 'article'].includes(p.type), p.type);
      assert.ok(p.time > 0);
      assert.ok(Array.from(p.text).length <= 401);
      assert.ok(p.author.name);
      assert.ok(!('userprofile' in p) && !('lastComment' in p));
      for (const u of p.images) assert.match(u, /^https?:\/\//);
    }
  });
}

test('видео из фикстуры распознано', () => {
  const posts = normalizePosts(load('ru'));
  const v = posts.find((p) => p.type === 'video');
  assert.ok(v?.video?.uuid && v.video.host);
});

test('декодирование encodeURIComponent и вырезание HTML', () => {
  const p = normalizePost({
    txid: 'a'.repeat(64),
    c: encodeURIComponent('<b>Заголовок</b>&nbsp;1'),
    m: encodeURIComponent('Привет <script>alert(1)</script><i>мир</i>\n\n\n\nконец'),
    userprofile: { name: 'x' },
  });
  assert.equal(p.title, 'Заголовок 1');
  assert.equal(p.text, 'Привет мир\n\nконец');
});

test('битый % не ломает декодирование', () => {
  const p = normalizePost({ txid: 'b'.repeat(64), m: '100% правда' });
  assert.equal(p.text, '100% правда');
});

test('технически пустые посты отбрасываются', () => {
  assert.equal(normalizePost({ txid: 'c'.repeat(64) }), null);
  assert.equal(normalizePost({ m: 'текст без txid' }), null);
  assert.equal(normalizePost({ txid: 'd'.repeat(64), m: '   ', i: [] }), null);
  assert.ok(normalizePost({ txid: 'e'.repeat(64), i: ['https://i.imgur.com/x.jpg'] }));
});

test('статья v2 (Editor.js)', () => {
  const m = JSON.stringify({
    blocks: [
      { type: 'header', data: { text: encodeURIComponent('Шапка'), level: 2 } },
      { type: 'paragraph', data: { text: encodeURIComponent('Абзац <b>жирный</b>') } },
      { type: 'image', data: { file: { url: 'https://i.imgur.com/a.png' } } },
      { type: 'list', data: { items: ['раз', { content: 'два', items: ['три'] }] } },
    ],
  });
  const p = normalizePost({ txid: 'f'.repeat(64), s: { v: 'a', version: 2 }, m });
  assert.equal(p.type, 'article');
  assert.equal(p.text, 'Шапка\n\nАбзац жирный\n\nраз\nдва\nтри');
  assert.deepEqual(p.images, ['https://i.imgur.com/a.png']);
});

test('peertube: видео, аудио, архивный хост', () => {
  assert.deepEqual(parsePeertube('peertube://peertube372.pocketnet.app/abc'), {
    host: 'peertube372.pocketnet.app', uuid: 'abc', audio: false,
  });
  assert.equal(parsePeertube('peertube://h.app/abc/audio').audio, true);
  assert.equal(parsePeertube('peertube://peertube14.pocketnet.app/x').host, 'peertube.archive.pocketnet.app');
  assert.equal(parsePeertube('https://youtube.com/x'), null);
  const a = normalizePost({ txid: '1'.repeat(64), u: 'peertube://h.app/abc/audio' });
  assert.equal(a.type, 'audio');
  assert.equal(a.video, null);
});

test('картинки: замена хостов и фильтр', () => {
  assert.equal(fixImageUrl('https://bastyon.com:8092/i/x.jpg'), 'https://pocketnet.app:8092/i/x.jpg');
  const p = normalizePost({
    txid: '2'.repeat(64),
    m: 'x',
    i: ['https://i.imgur.com/a.jpg', 'https://evil.example/a.jpg', 'javascript:alert(1)', 'https://i.imgur.com/a.jpg'],
  });
  assert.deepEqual(p.images, ['https://i.imgur.com/a.jpg']);
});

test('обрезка текста по слову', () => {
  const long = 'слово '.repeat(200);
  const r = truncate(long, 400);
  assert.ok(r.truncated);
  assert.ok(r.text.endsWith('слово…'));
  assert.ok(Array.from(r.text).length <= 401);
  assert.deepEqual(truncate('коротко', 400), { text: 'коротко', truncated: false });
});

test('теги чистятся как в клиенте', () => {
  assert.equal(cleanTag('Новости Мира!'), 'новости_мира');
  assert.equal(cleanTag(encodeURIComponent('#Политика')), 'политика');
});
