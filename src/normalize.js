// Нормализация сырых постов gethotposts в компактный вид для рендера.
// Логика декодирования повторяет клиент Bastyon, см. docs/client-notes.md.
// Модерации нет: порядок сохраняется, отбрасываются только технически негодные записи.

const ARCHIVE_HOST = 'peertube.archive.pocketnet.app';

const ARCHIVED_PEERTUBE = new Set([
  ...[1, 2, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13].map((n) => `pocketnetpeertube${n}.nohost.me`),
  'bastyonmma.pocketnet.app',
  'bastyonmma.nohost.me',
  '01rus.nohost.me',
  '02rus.pocketnet.app',
  ...[
    '14', '15', '18', '17mirror', '18mirror', '19mirror',
    '20', '21', '22', '23', '24', '25', '26', '27', '25mirror', '26mirror',
    '29', '30', '31', '32', '34', '35', '5new', '4new',
  ].map((s) => `peertube${s}.pocketnet.app`),
]);

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', '#39': "'" };

export function tryDecode(s) {
  if (typeof s !== 'string') return '';
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}

export function decodeEntities(s) {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+\d*);/gi, (m, e) => {
    const k = e.toLowerCase();
    if (k in ENTITIES) return ENTITIES[k];
    if (k.startsWith('#x')) return safeCodePoint(parseInt(k.slice(2), 16), m);
    if (k.startsWith('#')) return safeCodePoint(parseInt(k.slice(1), 10), m);
    return m;
  });
}

function safeCodePoint(n, fallback) {
  try {
    return String.fromCodePoint(n);
  } catch {
    return fallback;
  }
}

// Вырезать теги и раскодировать сущности. Блочные теги дают перевод строки.
export function stripHtml(s) {
  if (!s) return '';
  const text = s
    .replace(/<(script|style)\b[\s\S]*?<\/\1\s*>/gi, '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|h[1-6]|li|blockquote)\s*>/gi, '\n')
    .replace(/<[^>]*>/g, '');
  return decodeEntities(text);
}

// Пустые строки по краям убрать, 3+ переводов строк свести к двум.
export function tidyText(s) {
  return s
    .replace(/\r\n?/g, '\n')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function truncate(text, limit) {
  const chars = Array.from(text);
  if (!limit || chars.length <= limit) return { text, truncated: false };
  let cut = chars.slice(0, limit).join('');
  const space = cut.search(/\s\S*$/);
  if (space > limit * 0.6) cut = cut.slice(0, space);
  return { text: cut.replace(/[\s.,;:!?…-]+$/u, '') + '…', truncated: true };
}

export function fixHost(host) {
  if (!host) return host;
  const h = host.toLowerCase();
  if (ARCHIVED_PEERTUBE.has(h)) return ARCHIVE_HOST;
  return h.replace(/^test\.pocketnet/, 'pocketnet');
}

// Аналог replaceArchiveInImage из клиента.
export function fixImageUrl(url) {
  if (typeof url !== 'string') return '';
  let u = url.trim().replace(/^https:\/\/http:\/\//, 'http://');
  u = u.replace('bastyon.com:8092', 'pocketnet.app:8092');
  try {
    const parsed = new URL(u);
    parsed.hostname = fixHost(parsed.hostname);
    return parsed.toString();
  } catch {
    return '';
  }
}

// Аналог checkIfAllowedImage: только известные хосты или путь превью PeerTube.
export function isAllowedImage(url) {
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
  const h = parsed.hostname;
  if (/(^|\.)(imgur\.com|bastyon\.com|pocketnet\.app)$/.test(h)) return true;
  return /images\/[0-9a-f]{32}\/[0-9a-f]{32}-original\.jpg$/i.test(parsed.pathname);
}

// peertube://host/uuid[/audio] → { host, uuid, audio }
export function parsePeertube(u) {
  const m = /^peertube:\/\/([^/\s]+)\/([^/\s?#]+)(\/audio)?\/?$/i.exec(u || '');
  if (!m) return null;
  return { host: fixHost(m[1]), uuid: m[2], audio: Boolean(m[3]) };
}

export function cleanTag(tag) {
  return stripHtml(tryDecode(String(tag ?? '')))
    .toLowerCase()
    .replace(/[\p{P}\p{S}]/gu, '')
    .trim()
    .slice(0, 25)
    .replace(/\s+/g, '_');
}

function editorJsText(m) {
  let doc = m;
  if (typeof doc === 'string') {
    try {
      doc = JSON.parse(doc);
    } catch {
      return { text: stripHtml(tryDecode(m)), image: '' };
    }
  }
  const parts = [];
  let image = '';
  const dec = (s) => stripHtml(tryDecode(typeof s === 'string' ? s : ''));
  const listItems = (items) =>
    (items || []).flatMap((it) =>
      typeof it === 'string' ? [dec(it)] : [dec(it?.content), ...listItems(it?.items)],
    );
  for (const block of doc?.blocks || []) {
    const d = block?.data || {};
    switch (block?.type) {
      case 'header':
      case 'paragraph':
        parts.push(dec(d.text));
        break;
      case 'quote':
        parts.push([dec(d.text), dec(d.caption)].filter(Boolean).join('\n'));
        break;
      case 'list':
        parts.push(listItems(d.items).filter(Boolean).join('\n'));
        break;
      case 'image':
        if (!image) image = tryDecode(d.file?.url || '');
        break;
      case 'carousel':
        if (!image && Array.isArray(d)) image = tryDecode(d[0]?.url || '');
        if (!image && Array.isArray(d.items)) image = tryDecode(d.items[0]?.url || '');
        break;
      default:
        break;
    }
  }
  return { text: parts.filter((p) => p && p.trim()).join('\n\n'), image };
}

function num(v) {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

export function normalizePost(raw, { textLimit = 400 } = {}) {
  if (!raw || typeof raw !== 'object') return null;
  const txid = raw.txid || raw.hash;
  if (!txid || typeof txid !== 'string') return null;

  const settings = raw.s && typeof raw.s === 'object' ? raw.s : {};
  const isArticle = settings.v === 'a' || raw.type === 'article';

  const title = tidyText(stripHtml(tryDecode(raw.c)));

  let text = '';
  let articleImage = '';
  if (isArticle && num(settings.version) >= 2) {
    ({ text, image: articleImage } = editorJsText(raw.m));
  } else if (typeof raw.m === 'string') {
    text = stripHtml(tryDecode(raw.m));
  }
  text = tidyText(text);

  const rawU = stripHtml(tryDecode(raw.u)).trim();
  const peertube = parsePeertube(rawU);
  const link = !peertube && /^https?:\/\//i.test(rawU) ? rawU : '';

  const rawImages = Array.isArray(raw.i) ? [...raw.i] : [];
  if (articleImage) rawImages.push(articleImage);
  const images = [
    ...new Set(
      rawImages
        .map((x) => fixImageUrl(stripHtml(String(x ?? ''))))
        .filter((x) => x && isAllowedImage(x)),
    ),
  ];

  if (!title && !text && !images.length && !peertube && !link) return null;

  let type = raw.type || 'share';
  if (isArticle) type = 'article';
  else if (peertube) type = peertube.audio ? 'audio' : 'video';

  const cut = truncate(text, textLimit);
  const tags = [...new Set((Array.isArray(raw.t) ? raw.t : []).map(cleanTag).filter(Boolean))];

  const up = raw.userprofile || {};
  const avatar = fixImageUrl(stripHtml(tryDecode(up.i)));

  return {
    txid,
    type,
    time: num(raw.time),
    lang: raw.l || '',
    title,
    text: cut.text,
    truncated: cut.truncated,
    images,
    video: peertube && !peertube.audio ? { host: peertube.host, uuid: peertube.uuid } : null,
    audio: peertube && peertube.audio ? { host: peertube.host, uuid: peertube.uuid } : null,
    link,
    tags,
    stats: {
      scoreCnt: num(raw.scoreCnt),
      scoreSum: num(raw.scoreSum),
      comments: num(raw.comments),
      reposted: num(raw.reposted),
    },
    author: {
      name: stripHtml(tryDecode(up.name)).trim() || up.address || raw.address || '',
      address: up.address || raw.address || '',
      avatar: avatar && /^https?:/.test(avatar) ? avatar : '',
      reputation: num(up.reputation),
      badges: Array.isArray(up.badges) ? up.badges.filter((b) => typeof b === 'string') : [],
    },
  };
}

export function normalizePosts(rawList, opts) {
  const out = [];
  const seen = new Set();
  for (const raw of Array.isArray(rawList) ? rawList : []) {
    const p = normalizePost(raw, opts);
    if (!p || seen.has(p.txid)) continue;
    seen.add(p.txid);
    out.push(p);
  }
  return out;
}
