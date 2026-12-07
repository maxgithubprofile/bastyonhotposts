// Generates the static og-image (1200x630) for each language into public/.
// Run once by hand: `node scripts/make-og.js`. The PNG files are committed, the build only copies them.
// Text uses system fonts through librsvg, so check the result visually after regenerating.
import sharp from 'sharp';
import { readFile } from 'node:fs/promises';

const titles = {
	ru: ['Лучшее в Bastyon', 'за сутки'],
	en: ['Best of Bastyon', 'today']
};

const sub = {
	ru: 'Популярные публикации социальной сети на блокчейне',
	en: 'Popular posts from the social network on a blockchain'
};

const logo = await readFile(new URL('../public/logo.svg', import.meta.url), 'utf8');
const paths = [...logo.matchAll(/<path d="([^"]+)"/g)].map(m => m[1]);

function svg(lang) {
	const [l1, l2] = titles[lang];
	const mark = paths.map(d => `<path d="${d}"/>`).join('');

	return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
	<defs>
		<linearGradient id="g" x1="0" y1="24" x2="24" y2="0" gradientUnits="userSpaceOnUse">
			<stop offset="0" stop-color="#00a4ff"/><stop offset="1" stop-color="#7fd3ff"/>
		</linearGradient>
		<radialGradient id="glow" cx="0.5" cy="0.5" r="0.5">
			<stop offset="0" stop-color="#00a4ff" stop-opacity="0.35"/><stop offset="1" stop-color="#00a4ff" stop-opacity="0"/>
		</radialGradient>
	</defs>
	<rect width="1200" height="630" fill="#0d1745"/>
	<circle cx="1000" cy="315" r="280" fill="url(#glow)"/>
	<g transform="translate(868 183) scale(11)" fill="url(#g)">${mark}</g>
	<g font-family="Segoe UI, Arial, Helvetica, sans-serif" fill="#ffffff">
		<text x="80" y="250" font-size="72" font-weight="700">${l1}</text>
		<text x="80" y="340" font-size="72" font-weight="700">${l2}</text>
		<text x="80" y="430" font-size="26" fill="#c3cbe6">${sub[lang]}</text>
	</g>
</svg>`;
}

for (const lang of Object.keys(titles)) {
	const out = new URL(`../public/og-${lang}.png`, import.meta.url);

	await sharp(Buffer.from(svg(lang))).png({ compressionLevel: 9, palette: true }).toFile(out.pathname.replace(/^\/([A-Za-z]:)/, '$1'));
	console.log('written', `public/og-${lang}.png`);
}
