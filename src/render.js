import { page } from '../templates/page.js';
import { texts } from '../templates/i18n.js';

/** Путь страницы языка от корня сайта: первый язык в корне, остальные в `/<lang>/`. */
export function langPath(lang, languages) {
  return lang === languages[0] ? '/' : `/${lang}/`;
}

/** Рендерит index.html одного языка. `posts` — после processImages. */
export function renderPage(lang, posts, config, { now = Date.now() } = {}) {
  const t = texts[lang] || texts.en;
  const languages = config.languages;
  const langs = languages.map((l) => ({ lang: l, path: langPath(l, languages) }));
  const self = langPath(lang, languages);
  return page({
    lang,
    t,
    base: self === '/' ? '' : '../',
    posts,
    now,
    postUrl: config.site.postUrl,
    siteUrl: config.site.baseUrl.replace(/\/+$/, ''),
    langs,
    ctaAfter: config.ctaAfter ?? 5,
  });
}

/** Публичная часть поста для posts.<lang>.json: без исходных URL картинок. */
export function publicPost(p) {
  const { images, author, ...rest } = p;
  const { avatar, ...a } = author;
  return { ...rest, author: a };
}
