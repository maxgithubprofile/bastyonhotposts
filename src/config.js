import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/**
 * Читает config.json. Переменная окружения PROXIES (через запятую)
 * заменяет список прокси из файла, SITE_URL заменяет site.baseUrl.
 */
export function loadConfig() {
  const config = JSON.parse(readFileSync(path.join(ROOT, 'config.json'), 'utf8'));
  if (process.env.PROXIES) {
    config.proxies = process.env.PROXIES.split(',').map((s) => s.trim()).filter(Boolean);
  }
  if (process.env.SITE_URL) {
    config.site.baseUrl = process.env.SITE_URL.trim();
  }
  return config;
}
