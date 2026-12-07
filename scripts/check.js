// Проверка собранного dist/ (TASK §8, критерии 1, 4, 6). Запуск: npm run check [-- --min N]
// Ошибка — код выхода 1. Ссылки <a href> на внешние сайты разрешены: проверяются только
// адреса, которые браузер загружает сам (src, srcset, url(), link href, fetch/import в JS).
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, loadConfig } from '../src/config.js';

const cfg = loadConfig();
const dist = path.resolve(ROOT, cfg.outDir || 'dist');
const argMin = process.argv.indexOf('--min');
const minPosts = argMin > 0 ? Number(process.argv[argMin + 1]) : cfg.minPosts;

const FORBIDDEN = [
  /(^|\.)pocketnet\.app$/i,
  /(^|\.)imgur\.com$/i,
  /^fonts\.googleapis\.com$/i,
  /^fonts\.gstatic\.com$/i,
  /^bastyon\.com:8092$/i,
];

const errors = [];
const fail = (msg) => errors.push(msg);

function walk(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    return e.isDirectory() ? walk(p) : [p];
  });
}

// Адреса, которые загружаются автоматически.
function loadedUrls(file, text) {
  const urls = [];
  const add = (u) => u && urls.push(u.trim());
  if (file.endsWith('.html')) {
    for (const m of text.matchAll(/\s(?:src|poster|data-src)="([^"]+)"/gi)) add(m[1]);
    for (const m of text.matchAll(/\ssrcset="([^"]+)"/gi)) m[1].split(',').forEach((s) => add(s.trim().split(/\s+/)[0]));
    for (const m of text.matchAll(/<link\b[^>]*>/gi)) {
      const tag = m[0];
      if (/rel="(?:canonical|alternate)"/i.test(tag)) continue; // не загружаются
      const h = tag.match(/\shref="([^"]+)"/i);
      if (h) add(h[1]);
    }
    for (const m of text.matchAll(/style="([^"]*)"/gi)) for (const u of m[1].matchAll(/url\(\s*['"]?([^'")]+)/g)) add(u[1]);
  }
  if (file.endsWith('.css') || file.endsWith('.html')) {
    for (const m of text.matchAll(/@import\s+(?:url\()?['"]?([^'")\s;]+)/g)) add(m[1]);
    if (file.endsWith('.css')) for (const m of text.matchAll(/url\(\s*['"]?([^'")]+)/g)) add(m[1]);
  }
  if (file.endsWith('.js')) {
    for (const m of text.matchAll(/https?:\/\/[^\s'"`)]+/g)) add(m[0]);
  }
  return urls;
}

function hostOf(u) {
  try {
    return new URL(u.startsWith('//') ? 'https:' + u : u).host;
  } catch {
    return null; // относительный путь
  }
}

if (!fs.existsSync(dist)) {
  console.error(`нет папки ${dist}: сначала npm run build`);
  process.exit(1);
}

const files = walk(dist);
const textFiles = files.filter((f) => /\.(html|css|js)$/.test(f));

// 1. Внешние хосты в загружаемых адресах; локальные файлы существуют.
for (const f of textFiles) {
  const text = fs.readFileSync(f, 'utf8');
  for (const u of loadedUrls(f, text)) {
    const host = hostOf(u);
    if (host) {
      if (FORBIDDEN.some((re) => re.test(host))) fail(`${path.relative(dist, f)}: внешний адрес ${u}`);
      continue;
    }
    if (u.startsWith('data:') || u.startsWith('#')) continue;
    const local = u.startsWith('/') ? null : path.resolve(path.dirname(f), u.split(/[?#]/)[0]);
    if (local && !fs.existsSync(local)) fail(`${path.relative(dist, f)}: нет файла ${u}`);
  }
}

// 2. Страницы, посты, картинки.
for (const lang of cfg.languages) {
  const page = path.join(dist, lang === 'ru' ? 'index.html' : `${lang}/index.html`);
  if (!fs.existsSync(page)) {
    fail(`нет страницы ${path.relative(dist, page)}`);
    continue;
  }
  const html = fs.readFileSync(page, 'utf8');
  const cards = (html.match(/<article class="post/g) || []).length;
  const jsonPath = path.join(dist, `posts.${lang}.json`);
  const posts = fs.existsSync(jsonPath) ? JSON.parse(fs.readFileSync(jsonPath, 'utf8')) : null;
  const n = Array.isArray(posts) ? posts.length : posts?.posts?.length;
  if (n == null) fail(`нет или не читается posts.${lang}.json`);
  if (cards < minPosts) fail(`[${lang}] карточек ${cards}, нужно не меньше ${minPosts}`);
  if (n != null && n !== cards) fail(`[${lang}] в HTML ${cards} карточек, в posts.${lang}.json ${n}`);
  const dl = html.match(/href="[^"]*releases\/latest\/download\/[^"]+"/g) || [];
  if (dl.length === 0) fail(`[${lang}] нет ссылок releases/latest/download/`);
  const placeholders = (html.match(/img\/(?:placeholder|avatar)\.webp/g) || []).length;
  console.log(`[${lang}] карточек ${cards}, ссылок на релизы ${dl.length}, заглушек картинок ${placeholders}`);
}

if (errors.length) {
  console.error(`\nОшибок: ${errors.length}`);
  for (const e of errors.slice(0, 50)) console.error('  ' + e);
  process.exit(1);
}
console.log(`ok: проверено файлов ${textFiles.length}, внешних загрузок с запрещённых хостов нет`);
