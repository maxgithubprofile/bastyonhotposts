// Optional enhancements. The page works without this script: all text and links are in the HTML.
// Ported from pocketnet/pages/download/download.js: OS detection, main download button, file sizes from the GitHub API.
// Plus relative time ("3 h ago") for <time data-rel datetime="...">.
(function () {
	'use strict';

	var REPO = 'pocketnetteam/pocketnet.gui';
	var API_LATEST = 'https://api.github.com/repos/' + REPO + '/releases/latest';
	var CACHE_KEY = 'bastyon-download-release';
	var CACHE_TTL = 10 * 60 * 1000;

	var texts = {
		en: {
			choose: 'Choose your platform',
			downloadFor: 'Download for {os}',
			openStore: 'Get it on {store}',
			also: 'Other options: ',
			version: 'Version {v}, released {d}',
			updated: 'Updated {t}',
			now: 'just now'
		},
		ru: {
			choose: 'Выберите платформу',
			downloadFor: 'Скачать для {os}',
			openStore: 'Установить из {store}',
			also: 'Другие варианты: ',
			version: 'Версия {v} от {d}',
			updated: 'Обновлено {t}',
			now: 'только что'
		}
	};

	var osNames = { windows: 'Windows', macos: 'macOS', linux: 'Linux', android: 'Android', ios: 'iOS' };

	var lang = /^ru/i.test(document.documentElement.lang) ? 'ru' : 'en';
	var currentOs = detectOs();
	var release = null;

	function t(key, vars) {
		var s = texts[lang][key] || texts.en[key] || key;

		if (!vars) return s;

		return s.replace(/\{(\w+)\}/g, function (m, k) {
			return vars[k] !== undefined ? vars[k] : m;
		});
	}

	function each(selector, fn, root) {
		var nodes = (root || document).querySelectorAll(selector);

		for (var i = 0; i < nodes.length; i++) fn(nodes[i], i);
	}

	function detectOs() {
		var ua = navigator.userAgent || '';
		var platform = (navigator.userAgentData && navigator.userAgentData.platform) || navigator.platform || '';

		if (/android/i.test(ua)) return 'android';
		if (/iphone|ipad|ipod/i.test(ua)) return 'ios';
		if (/mac/i.test(platform) && navigator.maxTouchPoints > 1) return 'ios';
		if (/win/i.test(platform) || /windows/i.test(ua)) return 'windows';
		if (/mac/i.test(platform) || /mac os/i.test(ua)) return 'macos';
		if (/linux|x11/i.test(platform) || /linux/i.test(ua)) return 'linux';

		return null;
	}

	/* Relative time */

	var units = [
		['year', 31536000], ['month', 2592000], ['week', 604800],
		['day', 86400], ['hour', 3600], ['minute', 60]
	];

	function relative(date) {
		var diff = (date.getTime() - Date.now()) / 1000;
		var abs = Math.abs(diff);

		if (abs < 60) return t('now');
		if (!window.Intl || !Intl.RelativeTimeFormat) return null;

		var rtf = new Intl.RelativeTimeFormat(lang, { numeric: 'auto', style: abs < 86400 ? 'short' : 'long' });

		for (var i = 0; i < units.length; i++) {
			if (abs >= units[i][1]) return rtf.format(Math.round(diff / units[i][1]), units[i][0]);
		}

		return null;
	}

	function renderTimes() {
		each('time[data-rel]', function (el) {
			var d = new Date(el.getAttribute('datetime'));

			if (isNaN(d.getTime())) return;

			var text = relative(d);

			if (!text) return;

			if (!el.title) el.title = el.textContent;
			el.textContent = el.hasAttribute('data-updated') ? t('updated', { t: text }) : text;
		});
	}

	/* Download links */

	function formatSize(bytes) {
		return bytes ? Math.round(bytes / 1048576) + ' MB' : '';
	}

	function formatDate(iso) {
		var d = new Date(iso);

		if (!iso || isNaN(d.getTime())) return '';

		try {
			return d.toLocaleDateString(lang === 'ru' ? 'ru-RU' : 'en-US', { year: 'numeric', month: 'long', day: 'numeric' });
		} catch (e) {
			return iso.slice(0, 10);
		}
	}

	function findAsset(name) {
		if (!name || !release || !release.assets) return null;

		for (var i = 0; i < release.assets.length; i++) {
			if (release.assets[i].name === name) return release.assets[i];
		}

		return null;
	}

	function linkLabel(a) {
		var label = a.querySelector('.label');

		return (label || a).textContent;
	}

	// Wrap link text in .label so sizes can be added next to it without losing the text.
	function setupFileLinks() {
		each('a.file', function (a) {
			if (a.querySelector('.label')) return;

			var label = document.createElement('span');

			label.className = 'label';
			label.textContent = a.textContent;
			a.textContent = '';
			a.appendChild(label);
		});
	}

	function renderSizes() {
		each('a[data-file]', function (a) {
			var asset = findAsset(a.getAttribute('data-file'));
			var size = a.querySelector('.size');

			if (!asset) return;

			if (!size) {
				size = document.createElement('span');
				size.className = 'size';
				a.appendChild(size);
			}

			size.textContent = formatSize(asset.size);
		});
	}

	function renderRelease() {
		var el = document.getElementById('release');
		var date = release && formatDate(release.published_at);

		if (!el) return;

		if (!release || !release.tag_name || !date) {
			el.hidden = true;
			return;
		}

		el.textContent = t('version', { v: release.tag_name, d: date });
		el.hidden = false;
	}

	function currentRow() {
		return currentOs && document.querySelector('.row[data-os="' + currentOs + '"]');
	}

	function markCurrentRow() {
		var row = currentRow();

		if (!row) return;

		row.classList.add('current');

		var here = row.querySelector('.here');

		if (here) here.hidden = false;

		row.parentNode.insertBefore(row, row.parentNode.firstChild);
	}

	function renderAlso(also, links) {
		if (!also) return;

		also.textContent = '';

		if (links.length < 2) {
			also.hidden = true;
			return;
		}

		also.appendChild(document.createTextNode(t('also')));

		for (var i = 1; i < links.length; i++) {
			var a = document.createElement('a');

			a.href = links[i].href;
			a.rel = 'noopener';
			a.textContent = linkLabel(links[i]);

			if (i > 1) also.appendChild(document.createTextNode(', '));
			also.appendChild(a);
		}

		also.hidden = false;
	}

	// Every .primary[data-download] button (hero and CTA blocks) gets the link for the detected OS.
	// Without JS (or with an unknown OS) it keeps href="#platforms".
	function renderPrimary() {
		var row = currentRow();
		var links = row ? row.querySelectorAll('a.file') : [];
		var first = links[0];

		each('.primary[data-download]', function (btn) {
			var label = btn.querySelector('.primary-label') || btn;
			var size = btn.querySelector('.primary-size');

			if (size) size.textContent = '';

			if (!first) return;

			var file = first.getAttribute('data-file');
			var asset = findAsset(file);

			label.textContent = file
				? t('downloadFor', { os: osNames[currentOs] })
				: t('openStore', { store: linkLabel(first) });

			if (size) size.textContent = asset ? formatSize(asset.size) : '';
			btn.href = first.href;
			btn.rel = 'noopener';
		});

		renderAlso(document.getElementById('also'), first ? links : []);
	}

	function render() {
		renderSizes();
		renderPrimary();
		renderRelease();
	}

	function readCache() {
		try {
			var raw = sessionStorage.getItem(CACHE_KEY);
			var cached = raw && JSON.parse(raw);

			if (cached && cached.time && Date.now() - cached.time < CACHE_TTL) return cached.data;
		} catch (e) {}

		return null;
	}

	function writeCache(data) {
		try {
			sessionStorage.setItem(CACHE_KEY, JSON.stringify({ time: Date.now(), data: data }));
		} catch (e) {}
	}

	function pickReleaseFields(d) {
		var assets = [];
		var list = (d && d.assets) || [];

		for (var i = 0; i < list.length; i++) {
			assets.push({ name: list[i].name, size: list[i].size, digest: list[i].digest });
		}

		return { tag_name: d.tag_name, published_at: d.published_at, assets: assets };
	}

	// Release metadata is optional: download links work without the API,
	// so any failure (rate limit, network block) only leaves version and sizes hidden.
	function loadRelease() {
		var cached = readCache();

		if (cached) {
			release = cached;
			render();
			return;
		}

		if (!window.fetch) return;

		fetch(API_LATEST, { headers: { Accept: 'application/vnd.github+json' } })
			.then(function (r) {
				if (!r.ok) throw new Error('status ' + r.status);
				return r.json();
			})
			.then(function (d) {
				release = pickReleaseFields(d);
				writeCache(release);
				render();
			})
			.catch(function () {});
	}

	setupFileLinks();
	markCurrentRow();
	render();
	renderTimes();
	setInterval(renderTimes, 60 * 1000);
	loadRelease();
})();
