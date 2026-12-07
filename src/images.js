// Картинки постов, аватарки и превью видео: скачать, сжать в WebP, отдать со своего хостинга.
// Кеш между сборками в `<cacheDir>/img` и `<cacheDir>/video` по хешу URL.
// Ошибка скачивания не роняет сборку: вместо картинки ставится заглушка.

import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile, copyFile, stat, utimes, readdir, unlink } from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';

export const PLACEHOLDER = 'img/placeholder.webp';
export const AVATAR_PLACEHOLDER = 'img/avatar.webp';

const MAX_BYTES = 20 * 1024 * 1024;
const USER_AGENT = 'bastyonhotposts (+static build)';

const sha1 = (s) => createHash('sha1').update(s).digest('hex');

export function limiter(n) {
  let active = 0;
  const queue = [];
  const next = () => {
    if (active >= n || !queue.length) return;
    active++;
    const { fn, resolve, reject } = queue.shift();
    fn().then(resolve, reject).finally(() => {
      active--;
      next();
    });
  };
  return (fn) =>
    new Promise((resolve, reject) => {
      queue.push({ fn, resolve, reject });
      next();
    });
}

async function download(url, { fetchImpl, timeoutMs }) {
  const res = await fetchImpl(url, {
    signal: AbortSignal.timeout(timeoutMs),
    headers: { 'User-Agent': USER_AGENT },
    redirect: 'follow',
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const len = Number(res.headers.get('content-length') || 0);
  if (len > MAX_BYTES) throw new Error(`too large: ${len}`);
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length > MAX_BYTES) throw new Error(`too large: ${buf.length}`);
  if (!buf.length) throw new Error('empty body');
  return buf;
}

async function toWebp(buf, variant, { feedWidth, avatarSize }) {
  let img = sharp(buf, { animated: false, failOn: 'none' }).rotate();
  if (variant === 'avatar') {
    img = img.resize(avatarSize, avatarSize, { fit: 'cover' });
  } else {
    img = img.resize({ width: feedWidth, withoutEnlargement: true });
  }
  const { data, info } = await img.webp({ quality: variant === 'avatar' ? 80 : 76 }).toBuffer({ resolveWithObject: true });
  return { data, width: info.width, height: info.height };
}

async function touch(file) {
  const now = new Date();
  await utimes(file, now, now).catch(() => {});
}

export function createImageProcessor(config, { outDir, fetchImpl = fetch, log = console.log } = {}) {
  const cfg = config.images || {};
  const opts = {
    feedWidth: cfg.feedWidth ?? 640,
    avatarSize: cfg.avatarSize ?? 96,
    timeoutMs: cfg.timeoutMs ?? 15000,
    fetchImpl,
  };
  const cacheImg = path.join(config.cacheDir, 'img');
  const cacheVideo = path.join(config.cacheDir, 'video');
  const outImg = path.join(outDir, 'img');
  const limit = limiter(cfg.concurrency ?? 6);
  const memo = new Map();
  const stats = { cached: 0, downloaded: 0, failed: 0 };
  let dirsReady;

  const ready = () =>
    (dirsReady ??= Promise.all([
      mkdir(cacheImg, { recursive: true }),
      mkdir(cacheVideo, { recursive: true }),
      mkdir(outImg, { recursive: true }),
    ]));

  async function processOne(url, variant) {
    await ready();
    const name = `${sha1(`${variant}|${url}`)}.webp`;
    const cached = path.join(cacheImg, name);
    const metaFile = `${cached}.json`;
    let meta;
    try {
      meta = JSON.parse(await readFile(metaFile, 'utf8'));
      await stat(cached);
      await Promise.all([touch(cached), touch(metaFile)]);
      stats.cached++;
    } catch {
      const buf = await limit(() => download(url, opts));
      const out = await toWebp(buf, variant, opts);
      await writeFile(cached, out.data);
      meta = { w: out.width, h: out.height, url };
      await writeFile(metaFile, JSON.stringify(meta));
      stats.downloaded++;
    }
    await copyFile(cached, path.join(outImg, name));
    return { src: `img/${name}`, w: meta.w, h: meta.h };
  }

  /** URL → { src, w, h } или заглушка. Повторные URL в одной сборке обрабатываются один раз. */
  function image(url, variant = 'feed') {
    const fallback =
      variant === 'avatar'
        ? { src: AVATAR_PLACEHOLDER, w: opts.avatarSize, h: opts.avatarSize, placeholder: true }
        : { src: PLACEHOLDER, w: opts.feedWidth, h: Math.round((opts.feedWidth * 9) / 16), placeholder: true };
    if (!url) return Promise.resolve(fallback);
    const key = `${variant}|${url}`;
    if (!memo.has(key)) {
      memo.set(
        key,
        processOne(url, variant).catch((err) => {
          stats.failed++;
          log(`  картинка не получена (${variant}): ${url}: ${err.message}`);
          return fallback;
        }),
      );
    }
    return memo.get(key);
  }

  /** peertube host+uuid → URL превью (кешируется навсегда: превью видео не меняется). */
  async function videoThumbUrl({ host, uuid }) {
    await ready();
    const file = path.join(cacheVideo, `${sha1(`${host}/${uuid}`)}.json`);
    try {
      const { url } = JSON.parse(await readFile(file, 'utf8'));
      await touch(file);
      return url;
    } catch {
      /* нет в кеше */
    }
    const buf = await limit(() => download(`https://${host}/api/v1/videos/${encodeURIComponent(uuid)}`, opts));
    const json = JSON.parse(buf.toString('utf8'));
    const p = json.previewPath || json.thumbnailPath;
    if (!p) throw new Error('no previewPath/thumbnailPath');
    const url = /^https?:\/\//.test(p) ? p : `https://${host}${p.startsWith('/') ? '' : '/'}${p}`;
    await writeFile(file, JSON.stringify({ url }));
    return url;
  }

  async function videoThumb(video) {
    let url = '';
    try {
      url = await videoThumbUrl(video);
    } catch (err) {
      stats.failed++;
      log(`  превью видео не получено: ${video.host}/${video.uuid}: ${err.message}`);
    }
    return image(url, 'feed');
  }

  async function writePlaceholders() {
    await ready();
    // Прозрачная: под ней виден --media-bg из style.css (свой для светлой и тёмной темы).
    const grey = { r: 0, g: 0, b: 0, alpha: 0 };
    const feedH = Math.round((opts.feedWidth * 9) / 16);
    await sharp({ create: { width: opts.feedWidth, height: feedH, channels: 4, background: grey } })
      .webp({ quality: 60 })
      .toFile(path.join(outDir, PLACEHOLDER));
    await sharp({ create: { width: opts.avatarSize, height: opts.avatarSize, channels: 4, background: grey } })
      .webp({ quality: 60 })
      .toFile(path.join(outDir, AVATAR_PLACEHOLDER));
  }

  return { image, videoThumb, writePlaceholders, stats };
}

/**
 * Добавляет к нормализованным постам локальные картинки:
 * `media[]` (картинки поста), `video.thumb`, `audio` без превью, `author.avatarImg`.
 * Посты не мутируются, возвращаются копии.
 */
export async function processImages(posts, config, { outDir, fetchImpl, log = console.log } = {}) {
  const proc = createImageProcessor(config, { outDir, fetchImpl, log });
  await proc.writePlaceholders();
  const maxPerPost = config.images?.maxPerPost ?? 4;
  const result = await Promise.all(
    posts.map(async (p) => {
      const [media, avatarImg, thumb] = await Promise.all([
        Promise.all(p.images.slice(0, maxPerPost).map((u) => proc.image(u, 'feed'))),
        proc.image(p.author.avatar, 'avatar'),
        p.video ? proc.videoThumb(p.video) : null,
      ]);
      return {
        ...p,
        media,
        video: p.video ? { ...p.video, thumb } : null,
        author: { ...p.author, avatarImg },
      };
    }),
  );
  log(`картинки: из кеша ${proc.stats.cached}, скачано ${proc.stats.downloaded}, ошибок ${proc.stats.failed}`);
  return result;
}

/** Удалить из кеша файлы, которые не использовались дольше `days` дней. */
export async function pruneCache(cacheDir, days = 14) {
  const border = Date.now() - days * 86400e3;
  let removed = 0;
  for (const sub of ['img', 'video']) {
    const dir = path.join(cacheDir, sub);
    const names = await readdir(dir).catch(() => []);
    for (const n of names) {
      const f = path.join(dir, n);
      const st = await stat(f).catch(() => null);
      if (st && st.mtimeMs < border) {
        await unlink(f).catch(() => {});
        removed++;
      }
    }
  }
  return removed;
}
