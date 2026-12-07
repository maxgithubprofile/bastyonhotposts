import { esc, linkify, relTime, absTime, iso } from './html.js';
import { fmt } from './i18n.js';

const STAR =
  '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.5l2.9 6.1 6.6.8-4.9 4.6 1.3 6.6L12 17.3l-5.9 3.3 1.3-6.6L2.5 9.4l6.6-.8z"/></svg>';
const BUBBLE =
  '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 3h16a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H9l-5 4v-4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z"/></svg>';

function img(im, base, { cls = '', alt = '', lazy = true } = {}) {
  if (!im?.src) return '';
  return (
    `<img src="${esc(base + im.src)}" width="${im.w | 0}" height="${im.h | 0}" alt="${esc(alt)}"` +
    (cls ? ` class="${cls}"` : '') +
    (lazy ? ' loading="lazy"' : '') +
    ' decoding="async">'
  );
}

function rating(stats, t, lang) {
  if (!stats.scoreCnt) return '';
  const avg = (stats.scoreSum / stats.scoreCnt).toLocaleString(lang, {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  });
  const label = fmt(t.rating, { avg, cnt: stats.scoreCnt });
  return (
    `<span class="stat rating" title="${esc(label)}">${STAR}<span aria-hidden="true"><b>${esc(avg)}</b> (${stats.scoreCnt})</span>` +
    `<span class="visually-hidden">${esc(label)}</span></span>`
  );
}

/**
 * Карточка поста. Вся карточка ведёт на пост: ссылка `.stretch` (в заголовке или скрытая)
 * растягивается на всю карточку, ссылки в тексте лежат поверх неё.
 */
export function postCard(p, ctx) {
  const { t, base, postUrl, now, lang, eager } = ctx;
  const href = esc(postUrl + encodeURIComponent(p.txid));
  const name = p.author.name || p.author.address;
  const lazy = !eager;

  const head =
    `<div class="post-head">` +
    img(p.author.avatarImg, base, { cls: 'avatar', lazy }) +
    `<div class="who"><span class="author">${esc(name)}</span>` +
    (p.time
      ? `<time class="ago" data-rel datetime="${iso(p.time * 1000)}" title="${esc(absTime(p.time * 1000, t.locale))}">${esc(relTime(p.time, now, lang))}</time>`
      : '') +
    `</div></div>`;

  const title = p.title
    ? `<h3 class="post-title"><a class="stretch" href="${href}">${esc(p.title)}</a></h3>`
    : `<a class="stretch" href="${href}"><span class="visually-hidden">${esc(fmt(t.openPost, { name }))}</span></a>`;

  const text = p.text
    ? `<p class="post-text">${linkify(p.text)}${p.truncated ? ` <a class="more" href="${href}">${esc(t.readMore)}</a>` : ''}</p>`
    : '';

  const media = p.media?.length
    ? `<div class="media media-${p.media.length}">${p.media.map((m) => img(m, base, { lazy })).join('')}</div>`
    : '';

  const video = p.video
    ? `<div class="video">${img(p.video.thumb, base, { alt: t.video, lazy })}<span class="play" aria-hidden="true"></span></div>`
    : '';

  const audio = p.audio ? `<span class="audio-badge">♪ ${esc(t.audio)}</span>` : '';

  const stats =
    rating(p.stats, t, lang) +
    (p.stats.comments
      ? `<span class="stat comments" title="${esc(fmt(t.comments, { n: p.stats.comments }))}">${BUBBLE}<span aria-hidden="true">${p.stats.comments}</span><span class="visually-hidden">${esc(fmt(t.comments, { n: p.stats.comments }))}</span></span>`
      : '');

  const tags = p.tags.length
    ? `<ul class="tags" aria-label="${esc(t.tags)}">${p.tags.map((x) => `<li>#${esc(x)}</li>`).join('')}</ul>`
    : '';

  const foot = stats || tags ? `<div class="post-foot">${stats}${tags}</div>` : '';

  return `<article class="post" lang="${esc(p.lang || lang)}">${head}${title}${text}${media}${video}${audio}${foot}</article>`;
}
