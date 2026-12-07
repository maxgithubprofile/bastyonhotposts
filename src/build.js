// Точка входа: fetch → normalize → images → render → dist/.
// Сборка идёт во временную папку и заменяет dist/ только целиком и только при успехе.
// Флаг --fixtures берёт ответы из test/fixtures/ вместо прокси (для локальной проверки).
import { cp, mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { ROOT, loadConfig } from './config.js';
import { fetchHotPosts } from './fetch.js';
import { normalizePosts } from './normalize.js';
import { processImages, pruneCache } from './images.js';
import { renderPage, langPath, publicPost } from './render.js';

async function loadFixture(lang) {
  const file = path.join(ROOT, 'test', 'fixtures', `hotposts.${lang}.json`);
  const json = JSON.parse(await readFile(file, 'utf8'));
  return { posts: json.data, proxy: 'fixtures', node: json.node, ms: 0 };
}

/** Заменить `target` папкой `tmp`: старую версию убрать только после успешного переименования. */
async function swapDir(tmp, target) {
  const old = `${target}.old-${process.pid}`;
  let hadOld = false;
  try {
    await rename(target, old);
    hadOld = true;
  } catch (e) {
    if (e.code !== 'ENOENT') throw e;
  }
  try {
    await rename(tmp, target);
  } catch (e) {
    if (hadOld) await rename(old, target).catch(() => {});
    throw e;
  }
  if (hadOld) await rm(old, { recursive: true, force: true });
}

export async function build({ config = loadConfig(), fixtures = false, log = console.log, fetchImpl } = {}) {
  const started = Date.now();
  const outDir = path.resolve(ROOT, config.outDir);
  const tmp = `${outDir}.tmp-${process.pid}`;
  const cacheDir = path.resolve(ROOT, config.cacheDir);
  const cfg = { ...config, cacheDir };
  const minPosts = config.minPosts ?? 5;

  // 1–2. Данные по всем языкам. Любая ошибка здесь — сборка падает, dist/ не трогаем.
  const results = await Promise.all(
    config.languages.map(async (lang) => {
      const res = fixtures ? await loadFixture(lang) : await fetchHotPosts(lang, config, { log });
      const posts = normalizePosts(res.posts, { textLimit: config.textLimit });
      if (posts.length < minPosts) {
        throw new Error(`[${lang}] постов после нормализации ${posts.length}, нужно не меньше ${minPosts}`);
      }
      return { lang, ...res, posts, raw: res.posts.length };
    }),
  );

  await rm(tmp, { recursive: true, force: true });
  await mkdir(tmp, { recursive: true });
  try {
    await cp(path.join(ROOT, 'public'), tmp, { recursive: true });

    const now = Date.now();
    const meta = { builtAt: new Date(now).toISOString(), languages: {} };

    for (const r of results) {
      // 3. Картинки: все языки пишут в общую dist/img, одинаковые URL качаются один раз (кеш).
      const posts = await processImages(r.posts, cfg, { outDir: tmp, log, fetchImpl });

      // 4. HTML.
      const rel = langPath(r.lang, config.languages);
      const dir = path.join(tmp, rel);
      await mkdir(dir, { recursive: true });
      await writeFile(path.join(dir, 'index.html'), renderPage(r.lang, posts, config, { now }));

      // 5. JSON.
      await writeFile(
        path.join(tmp, `posts.${r.lang}.json`),
        JSON.stringify({ lang: r.lang, builtAt: meta.builtAt, posts: posts.map(publicPost) }),
      );
      meta.languages[r.lang] = { proxy: r.proxy, node: r.node ?? null, ms: r.ms, received: r.raw, shown: posts.length };
      log(`[${r.lang}] страница ${rel}: постов ${posts.length} из ${r.raw}`);
    }

    meta.buildMs = Date.now() - started;
    await writeFile(path.join(tmp, 'meta.json'), JSON.stringify(meta, null, 2));
    await swapDir(tmp, outDir);
  } catch (e) {
    await rm(tmp, { recursive: true, force: true });
    throw e;
  }

  const pruned = await pruneCache(cacheDir).catch(() => 0);
  if (pruned) log(`кеш: удалено старых файлов ${pruned}`);
  log(`готово за ${Date.now() - started} мс → ${outDir}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  build({ fixtures: process.argv.includes('--fixtures') }).catch((e) => {
    console.error('Сборка не удалась:', e.message);
    process.exitCode = 1;
  });
}
