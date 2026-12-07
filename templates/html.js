// Помощники для шаблонов: экранирование, ссылки в тексте, время.

const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

/** Экранирует текст для HTML (и для значений атрибутов в кавычках). */
export function esc(v) {
  return String(v ?? '').replace(/[&<>"']/g, (c) => ESC[c]);
}

const URL_RE = /\bhttps?:\/\/[^\s<>"']+/gi;
const TRAIL_RE = /[.,!?:;)\]}»"'…]+$/;

/**
 * Экранирует пользовательский текст и превращает http(s)-ссылки в
 * `<a rel="nofollow ugc noopener">`. Сырой HTML из поста в страницу не попадает.
 */
export function linkify(text) {
  const s = String(text ?? '');
  let out = '';
  let last = 0;
  for (const m of s.matchAll(URL_RE)) {
    let url = m[0];
    const trail = url.match(TRAIL_RE);
    // Закрывающую скобку оставляем, если в ссылке есть открывающая (вики-ссылки).
    if (trail) {
      let cut = trail[0];
      if (cut.startsWith(')') && url.includes('(')) cut = cut.slice(1);
      url = url.slice(0, url.length - cut.length);
    }
    if (!url) continue;
    out += esc(s.slice(last, m.index));
    const shown = url.replace(/^https?:\/\//i, '');
    const label = shown.length > 48 ? shown.slice(0, 45) + '…' : shown;
    out += `<a href="${esc(url)}" rel="nofollow ugc noopener" target="_blank">${esc(label)}</a>`;
    last = m.index + url.length;
  }
  return out + esc(s.slice(last));
}

const UNITS = [
  ['year', 31536000],
  ['month', 2592000],
  ['week', 604800],
  ['day', 86400],
  ['hour', 3600],
  ['minute', 60],
];

/** «3 ч назад» относительно момента сборки (`now`, мс). Без JS это и остаётся на странице. */
export function relTime(sec, now, lang) {
  const diff = sec - now / 1000;
  const abs = Math.abs(diff);
  if (abs < 60) return lang === 'ru' ? 'только что' : 'just now';
  const rtf = new Intl.RelativeTimeFormat(lang, { numeric: 'auto', style: abs < 86400 ? 'short' : 'long' });
  for (const [unit, size] of UNITS) {
    if (abs >= size) return rtf.format(Math.round(diff / size), unit);
  }
  return '';
}

/** Абсолютная дата для title и «Обновлено …», в UTC: сборка идёт на сервере. */
export function absTime(ms, locale) {
  return (
    new Date(ms).toLocaleString(locale, {
      day: 'numeric',
      month: 'long',
      hour: '2-digit',
      minute: '2-digit',
      timeZone: 'UTC',
    }) + ' UTC'
  );
}

export const iso = (ms) => new Date(ms).toISOString();
