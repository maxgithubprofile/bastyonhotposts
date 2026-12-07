import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { esc, linkify } from '../templates/html.js';
import { renderPage, publicPost } from '../src/render.js';
import { normalizePosts } from '../src/normalize.js';

const config = JSON.parse(readFileSync(new URL('../config.json', import.meta.url), 'utf8'));
const fixture = (lang) =>
  JSON.parse(readFileSync(new URL(`./fixtures/hotposts.${lang}.json`, import.meta.url), 'utf8')).data;

const withImages = (p) => ({
  ...p,
  media: p.images.map(() => ({ src: 'img/x.webp', w: 640, h: 360 })),
  video: p.video ? { ...p.video, thumb: { src: 'img/v.webp', w: 640, h: 360 } } : null,
  author: { ...p.author, avatarImg: { src: 'img/a.webp', w: 96, h: 96 } },
});

const NOW = Date.parse('2026-12-07T08:00:00Z');

function evil(i) {
  return {
    txid: 'tx' + i,
    type: 'share',
    time: NOW / 1000 - 3 * 3600,
    lang: 'ru',
    title: '<script>alert(1)</script>',
    text: 'см. https://example.com/a?b=1&c=2). <img src=x onerror=alert(1)>',
    truncated: true,
    images: ['https://i.imgur.com/x.jpg'],
    video: null,
    audio: null,
    link: '',
    tags: ['"><b>'],
    stats: { scoreCnt: 4, scoreSum: 18, comments: 3, reposted: 0 },
    author: { name: 'A<b>', address: 'P1', avatar: 'https://i.imgur.com/a.jpg', reputation: 0, badges: [] },
  };
}

test('esc и linkify экранируют и делают ссылки nofollow', () => {
  assert.equal(esc(`<a href="x">'&`), '&lt;a href=&quot;x&quot;&gt;&#39;&amp;');
  const html = linkify('see https://ex.com/p?a=1&b=2. and <b>bold</b>');
  assert.match(html, /<a href="https:\/\/ex\.com\/p\?a=1&amp;b=2" rel="nofollow ugc noopener"/);
  assert.match(html, /<\/a>\. and &lt;b&gt;bold&lt;\/b&gt;$/);
  assert.match(linkify('(https://en.wikipedia.org/wiki/A_(B))'), /href="https:\/\/en\.wikipedia\.org\/wiki\/A_\(B\)"/);
});

test('пользовательский HTML не попадает на страницу', () => {
  const posts = Array.from({ length: 7 }, (_, i) => withImages(evil(i)));
  const html = renderPage('ru', posts, config, { now: NOW });
  assert.doesNotMatch(html, /<script>alert|<img src=x|A<b>|#"><b>/);
  assert.match(html, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
  assert.match(html, /<b>4,5<\/b> \(4\)/);
  assert.match(html, /3 ч назад/);
  assert.match(html, /class="more"/);
});

test('CTA после 5-й карточки и в конце, блок платформ, ссылки языков', () => {
  const posts = Array.from({ length: 7 }, (_, i) => withImages(evil(i)));
  const html = renderPage('ru', posts, config, { now: NOW });
  const order = [...html.matchAll(/<li>(<article)|<li class="cta">/g)].map((m) => (m[1] ? 'p' : 'c')).join('');
  assert.equal(order, 'pppppcppc');
  assert.match(html, /id="platforms"/);
  assert.match(html, /href="https:\/\/github\.com\/pocketnetteam\/pocketnet\.gui\/releases\/latest\/download\/BastyonSetup\.exe"/);
  assert.match(html, /<a href="en\/" hreflang="en"/);
  assert.match(html, /hreflang="ru" lang="ru" aria-current="page"/);

  const en = renderPage('en', posts, config, { now: NOW });
  assert.match(en, /<html lang="en">/);
  assert.match(en, /src="\.\.\/img\/a\.webp"/);
  assert.match(en, /href="\.\.\/style\.css"/);
  assert.match(en, /<a href="\.\.\/" hreflang="ru"/);
});

test('фикстуры рендерятся без внешних картинок', () => {
  for (const lang of config.languages) {
    const posts = normalizePosts(fixture(lang), { textLimit: config.textLimit }).map(withImages);
    const html = renderPage(lang, posts, config, { now: NOW });
    assert.doesNotMatch(html, /<img[^>]+src="https?:/);
    assert.doesNotMatch(html, /imgur\.com|fonts\.googleapis\.com|bastyon\.com:8092/);
    const json = JSON.stringify(posts.map(publicPost));
    assert.doesNotMatch(json, /imgur\.com|bastyon\.com:8092|\/images\//);
  }
});
