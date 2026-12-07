import { esc, absTime, iso } from './html.js';
import { fmt } from './i18n.js';
import { postCard } from './post.js';

const RELEASES = 'https://github.com/pocketnetteam/pocketnet.gui/releases';
const DOWNLOAD = RELEASES + '/latest/download/';

const MARK_PATHS = [
  'M 5,15.909 4.966,15.847 v 0 A 8,8 0 0 1 8.084,5.015 L 6.061,1.985 C 5.144,2.5 4.527,3 3.763,3.766 a 11.664,11.664 0 0 0 -1.931,13.89 v 0 a 1.836,1.836 0 0 1 -0.3,2.193 L 0,21.384 2.562,23.952 4.141,22.363 A 5.477,5.477 0 0 0 4.965,21.269 5.473,5.473 0 0 0 5,15.909 Z',
  'M 20.232,3.772 A 11.6,11.6 0 0 0 6.373,1.836 v 0 A 1.816,1.816 0 0 1 5.473,2.071 1.82,1.82 0 0 1 4.182,1.535 L 2.654,0 0.091,2.568 1.677,4.151 A 5.422,5.422 0 0 0 5.476,5.7 5.412,5.412 0 0 0 8.176,4.982 v 0 A 7.961,7.961 0 0 1 18.985,8.1 L 22.068,6.16 A 10.462,10.462 0 0 0 20.232,3.772 Z',
  'm 20.237,20.253 a 11.664,11.664 0 0 0 1.931,-13.89 v 0 a 1.836,1.836 0 0 1 0.3,-2.193 L 24,2.635 21.438,0.067 19.858,1.656 a 5.471,5.471 0 0 0 -0.827,6.516 v 0 A 8,8 0 0 1 15.916,19 l 2.086,3 c 0.917,-0.51 1.471,-0.981 2.235,-1.747 z',
  'm 22.333,19.849 a 5.439,5.439 0 0 0 -6.5,-0.829 v 0 A 7.914,7.914 0 0 1 11.996,20.007 8,8 0 0 1 5,15.91 v 0 a 5.473,5.473 0 0 1 -0.037,5.359 11.6,11.6 0 0 0 12.671,0.9 v 0 a 1.825,1.825 0 0 1 2.188,0.3 L 21.356,24 23.918,21.432 Z',
];

const GRADIENT = (id) =>
  `<defs><linearGradient id="${id}" x1="0" y1="24" x2="24" y2="0" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#00a4ff"/><stop offset="1" stop-color="#7fd3ff"/></linearGradient></defs>`;

const DEFS = `<svg width="0" height="0" class="defs" aria-hidden="true" focusable="false"><defs><g id="mark">${MARK_PATHS.map((d) => `<path d="${d}"/>`).join('')}</g></defs></svg>`;

const HERO_MARK =
  `<div class="hero-mark" aria-hidden="true"><svg viewBox="-3 -3 30 30" fill="url(#mark-gradient) #33b6ff" stroke="url(#mark-gradient) #33b6ff" stroke-width="0.06">` +
  GRADIENT('mark-gradient') +
  MARK_PATHS.map((d, i) => `<path class="q q${i + 1}" d="${d}"/>`).join('') +
  `</svg></div>`;

function primaryButton(t) {
  return `<a class="primary" data-download href="#platforms"><span class="primary-label">${esc(t.choose)}</span><span class="primary-size"></span></a>`;
}

function cta(t, title, text) {
  return `<li class="cta"><div class="cta-text"><h2>${esc(title)}</h2><p>${esc(text)}</p></div>${primaryButton(t)}</li>`;
}

function file(name, label) {
  return `<a class="file" data-file="${name}" href="${DOWNLOAD}${name}" rel="noopener">${esc(label)}</a>`;
}

function ext(href, label) {
  return `<a class="file" href="${href}" rel="noopener">${esc(label)}</a>`;
}

function platforms(t) {
  const row = (os, title, note, files) =>
    `<li class="row" data-os="${os}"><div class="os"><h3>${esc(title)}</h3><p class="here" hidden>${esc(t.yourSystem)}</p></div>` +
    `<p class="note">${esc(note)}</p><div class="files">${files.join('')}</div></li>`;
  return (
    `<section class="platforms" id="platforms" aria-labelledby="platforms-title"><h2 id="platforms-title">${esc(t.allPlatforms)}</h2><ul class="rows">` +
    row('windows', 'Windows', t.windowsNote, [file('BastyonSetup.exe', t.installer), file('BastyonSetup-win7.exe', t.win7)]) +
    row('macos', 'macOS', t.macosNote, [file('BastyonSetup.dmg', t.dmg)]) +
    row('linux', 'Linux', t.linuxNote, [
      file('Bastyon.AppImage', 'AppImage'),
      file('BastyonSetup.deb', '.deb'),
      file('BastyonSetup.rpm', '.rpm'),
    ]) +
    row('android', 'Android', t.androidNote, [
      ext('https://play.google.com/store/apps/details?id=pocketnet.app', 'Google Play'),
      file('Bastyon.apk', 'APK'),
      file('BastyonGF.apk', t.apkGf),
    ]) +
    row('ios', 'iPhone, iPad', t.iosNote, [
      ext('https://apps.apple.com/app/id1537944200', 'App Store'),
      ext('https://bastyon.com', t.web),
    ]) +
    `</ul></section>`
  );
}

/**
 * Полная страница одного языка.
 * ctx: { lang, t, base ('' или '../'), posts, now (мс), postUrl, siteUrl, langs: [{lang, path}], ctaAfter }
 */
export function page(ctx) {
  const { lang, t, base, posts, now, siteUrl, langs, ctaAfter = 5 } = ctx;
  const self = langs.find((l) => l.lang === lang);
  const canonical = siteUrl + self.path;

  const items = [];
  posts.forEach((p, i) => {
    items.push(`<li>${postCard(p, { ...ctx, eager: i < 2 })}</li>`);
    if (i + 1 === ctaAfter && posts.length > ctaAfter) items.push(cta(t, t.ctaTitle, t.ctaText));
  });
  items.push(cta(t, t.ctaEndTitle, t.ctaEndText));

  const langNav = langs
    .map((l) => {
      const href = base + (l.path === '/' ? '' : l.path.replace(/^\//, '')) || './';
      return `<a href="${esc(href)}" hreflang="${l.lang}" lang="${l.lang}"${l.lang === lang ? ' aria-current="page"' : ''}>${l.lang.toUpperCase()}</a>`;
    })
    .join('');

  const alternates = langs
    .map((l) => `<link rel="alternate" hreflang="${l.lang}" href="${esc(siteUrl + l.path)}">`)
    .concat(`<link rel="alternate" hreflang="x-default" href="${esc(siteUrl + '/')}">`)
    .join('\n');

  const ogImage = `${siteUrl}/og-${lang}.png`;

  return `<!DOCTYPE html>
<html lang="${t.htmlLang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(t.title)}</title>
<meta name="description" content="${esc(t.description)}">
<meta name="theme-color" content="#0d1745">
<link rel="canonical" href="${esc(canonical)}">
${alternates}
<meta property="og:type" content="website">
<meta property="og:title" content="${esc(t.title)}">
<meta property="og:description" content="${esc(t.description)}">
<meta property="og:url" content="${esc(canonical)}">
<meta property="og:image" content="${esc(ogImage)}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:locale" content="${t.locale.replace('-', '_')}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${esc(t.title)}">
<meta name="twitter:description" content="${esc(t.description)}">
<meta name="twitter:image" content="${esc(ogImage)}">
<link rel="icon" href="${base}logo.svg" type="image/svg+xml">
<link rel="preload" href="${base}fonts/unbounded-${lang === 'ru' ? 'cyrillic' : 'latin'}.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="${base}style.css">
</head>
<body>
${DEFS}
<header class="bar">
<a class="brand" href="https://bastyon.com" rel="noopener"><svg viewBox="0 0 24 24" width="28" height="28" aria-hidden="true">${GRADIENT('brand-gradient')}<use href="#mark" fill="url(#brand-gradient) #33b6ff"/></svg><span>Bastyon</span></a>
<nav class="lang" aria-label="${esc(t.language)}">${langNav}</nav>
</header>
<main>
<section class="hero">
<div class="hero-text">
<h1>${esc(t.h1)}</h1>
<p class="lead">${esc(t.lead)}</p>
<p class="updated"><time data-rel data-updated datetime="${iso(now)}" title="${esc(absTime(now, t.locale))}">${esc(fmt(t.updated, { t: absTime(now, t.locale) }))}</time></p>
<div class="get">${primaryButton(t).replace('<a class="primary"', '<a class="primary" id="primary"')}<p class="also" id="also" hidden></p></div>
<p class="release" id="release" hidden></p>
</div>
${HERO_MARK}
</section>
<section class="feed" aria-labelledby="feed-title">
<h2 id="feed-title" class="visually-hidden">${esc(t.feedTitle)}</h2>
<ul class="feed-list">
${items.join('\n')}
</ul>
</section>
${platforms(t)}
</main>
<footer class="foot">
<a href="${RELEASES}" rel="noopener">${esc(t.allReleases)}</a>
<a href="https://github.com/pocketnetteam/pocketnet.gui" rel="noopener">${esc(t.source)}</a>
<a href="https://bastyon.com" rel="noopener">bastyon.com</a>
</footer>
<script src="${base}app.js" defer></script>
</body>
</html>
`;
}
