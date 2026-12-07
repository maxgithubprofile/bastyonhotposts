// Ручная проверка прокси: node scripts/fetch-sample.js [--save]
// С --save кладёт первые 5 постов ru и en в test/fixtures/.
import { writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { loadConfig, ROOT } from '../src/config.js';
import { fetchHotPosts } from '../src/fetch.js';

const save = process.argv.includes('--save');
const config = loadConfig();
const dir = path.join(ROOT, 'test', 'fixtures');
let failed = false;

for (const lang of config.languages) {
  try {
    const res = await fetchHotPosts(lang, config);
    const types = {};
    for (const p of res.posts) types[p.type] = (types[p.type] ?? 0) + 1;
    console.log(`[${lang}] node=${res.node} типы: ${JSON.stringify(types)}`);
    if (save) {
      mkdirSync(dir, { recursive: true });
      const file = path.join(dir, `hotposts.${lang}.json`);
      writeFileSync(file, JSON.stringify({ result: 'success', data: res.posts.slice(0, 5) }, null, 1));
      console.log(`  сохранено: ${path.relative(ROOT, file)}`);
    }
  } catch (err) {
    failed = true;
    console.error(err.message);
  }
}
process.exitCode = failed ? 1 : 0;
