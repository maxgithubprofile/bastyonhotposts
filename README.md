# Bastyon: лучшее за сутки

Статическая страница с популярными постами Bastyon за сутки (RU и EN) и кнопками скачивания приложения. Сборщик по расписанию запрашивает `gethotposts` у прокси Bastyon, скачивает картинки к себе и рендерит готовый HTML в `dist/`. Браузер посетителя ходит только на наш хостинг: ни к прокси, ни к `imgur.com`, ни к Google Fonts.

Требования и решения: [TASK.md](TASK.md). Ход работы: [PLAN.md](PLAN.md). Заметки по клиенту Bastyon: [docs/client-notes.md](docs/client-notes.md).

## Запуск

Нужен Node.js 20 или новее.

```
npm install
npm run build              # собрать dist/ (сеть: прокси Bastyon, PeerTube, imgur)
npm run check              # проверить dist/: внешние хосты, файлы, число постов
npm test                   # тесты (node --test)
node src/build.js --fixtures   # сборка из test/fixtures/, без прокси
node scripts/fetch-sample.js   # ручная проверка прокси (--save обновит фикстуры)
```

Посмотреть результат: `python -m http.server 8099 --directory dist` и открыть `http://localhost:8099/`.

Что получается в `dist/`: `index.html` (RU), `en/index.html` (EN), `img/` (WebP, имя — sha1 адреса источника), `posts.ru.json`, `posts.en.json`, `meta.json` (время сборки, какой прокси ответил), статика из `public/`.

Сборка атомарная: всё собирается во временную папку и подменяет `dist/` только при успехе. Если ответили не все прокси, сборка идёт дальше; если не ответил ни один или постов меньше `minPosts`, она падает, а старый `dist/` остаётся.

## Настройки

Файл `config.json`:

| Ключ | Смысл |
|---|---|
| `proxies` | список прокси; опрашиваются параллельно, побеждает первый успешный ответ |
| `languages` | `ru`, `en` |
| `fetch.timeoutMs`, `fetch.retries` | таймаут на прокси (10 с) и число повторов (2) |
| `images.*` | ширина ленты (640), аватарка (96), параллельность, не больше 4 картинок на пост, таймаут |
| `minPosts` | меньше постов — ошибка сборки |
| `textLimit` | обрезка текста поста (~400 символов) |
| `site.baseUrl` | адрес сайта для canonical, OG и hreflang |
| `outDir`, `cacheDir` | `dist`, `.cache` (кеш картинок между сборками) |

Переменные окружения перекрывают конфиг: `PROXIES` (через запятую) и `SITE_URL`.

### Как добавить прокси

Дописать адрес в `proxies` в `config.json` (формат `https://host:8899`) или, не меняя код, задать переменную `PROXIES` со всем списком: в GitHub это переменная репозитория (Settings → Secrets and variables → Actions → Variables). Проверить, что прокси отвечает: `node scripts/fetch-sample.js`. В логе сборки и в `meta.json` видно, какой прокси ответил.

## Деплой

Сборка не зависит от хостинга: `npm run build` → `dist/`. Публикуется сразу в несколько мест.

### A. GitHub Actions и GitHub Pages (основной)

Workflow [.github/workflows/build.yml](.github/workflows/build.yml):

- запуск раз в 3 часа (`7 */3 * * *`), вручную (Run workflow) и на пуш в `main`/`master`;
- `npm ci` → `npm run build` → `npm run check -- --min 20` → `actions/deploy-pages`; кеш картинок `.cache/` через `actions/cache`;
- keepalive: каждый запуск по расписанию заново включает workflow через API, чтобы GitHub не отключил cron после 60 дней без коммитов.

Настройка: Settings → Pages → Source: **GitHub Actions**. Необязательные переменные репозитория: `SITE_URL` (свой домен, например `https://hot.example.com`; иначе берётся адрес Pages), `PROXIES`, `MIN_POSTS` (по умолчанию 20). Свой домен: указать его в Settings → Pages → Custom domain, добавить у DNS-провайдера `CNAME` на `<user>.github.io` и задать `SITE_URL`.

### B. Свой сервер

Файлы в [deploy/](deploy/). Скрипт собирает, проверяет и только потом атомарно подменяет сайт; при ошибке сайт не трогается. Две одновременные сборки не запускаются.

**Linux и nginx.** Склонировать репозиторий (например в `/opt/bastyonhotposts`), `npm ci`, затем:

```
SITE_ROOT=/var/www/bastyonhotposts deploy/update.sh
```

Сайт раздаётся из `$SITE_ROOT/current` — симлинка на `releases/<время>`; хранятся 3 последние сборки (`KEEP`). Конфиг nginx: [deploy/nginx.conf](deploy/nginx.conf) (`root …/current`). Расписание в `crontab -e`:

```
7 */3 * * * SITE_ROOT=/var/www/bastyonhotposts /opt/bastyonhotposts/deploy/update.sh >> /var/log/bastyonhotposts.log 2>&1
```

**Windows и IIS.** Создать сайт IIS с физическим путём, например `C:\inetpub\bastyonhotposts`, затем из PowerShell от администратора:

```powershell
powershell -ExecutionPolicy Bypass -File deploy\update.ps1 -SiteRoot C:\inetpub\bastyonhotposts
powershell -ExecutionPolicy Bypass -File deploy\register-task.ps1 -SiteRoot C:\inetpub\bastyonhotposts
```

Первая команда публикует сайт (и кладёт [deploy/iis/web.config](deploy/iis/web.config)), вторая создаёт задание Планировщика `BastyonHotPosts` (раз в 3 часа, от SYSTEM, лог `update.log` в корне репозитория). Папка подменяется переименованием; если IIS её держит, файлы досинхронизируются `robocopy /MIR`. Ключ `-SkipBuild` публикует уже готовый `dist/`.

Кеширование в обоих конфигах: HTML и JSON 5 минут, `meta.json` без кеша, `img/` год с `immutable` (имя файла — хеш), шрифты и картинки неделю, CSS и JS час.

Обновление кода: `git pull` в папке репозитория; следующая сборка подхватит изменения.

### C. Зеркало на GitLab Pages

GitLab ничего не собирает: job `mirror-gitlab` в workflow GitHub берёт готовую сборку и пушит её одним коммитом без истории (`--force`) в папку `public/` ветки `pages` проекта GitLab вместе с минимальным [deploy/gitlab/.gitlab-ci.yml](deploy/gitlab/.gitlab-ci.yml) (задача `pages` на `alpine`). Если сайт не изменился, пуша нет. Так тратится минимум минут CI GitLab.

Настройка:

1. Создать пустой проект на gitlab.com.
2. В проекте: Settings → Access tokens → Project Access Token, роль Maintainer, право `write_repository`.
3. В GitHub: секрет `GITLAB_TOKEN` (токен) и переменная `GITLAB_REPO` (`group/project`). Необязательные: `GITLAB_HOST` (по умолчанию `gitlab.com`), `GITLAB_BRANCH` (по умолчанию `pages`).
4. Запустить workflow вручную, проверить job `mirror-gitlab` и pipeline в GitLab. Адрес сайта: Deploy → Pages в проекте GitLab.

Без `GITLAB_TOKEN` job пропускается без ошибки.

### Почему статика, а не SSR

Прокси и так кеширует ответ примерно на 460 секунд, поэтому живой сервер ничего не даёт. Бесплатные SSR-хостинги либо засыпают (Render и аналоги), либо сами частично заблокированы в ряде стран (Vercel, Cloudflare `*.pages.dev`). Прокси Bastyon (`*.pocketnet.app:8899`), `bastyon.com` и `imgur.com` тоже доступны не везде. Поэтому страница собирается заранее, все картинки и шрифты лежат на нашем хостинге, а копии раздаются с двух независимых платформ (`*.github.io` и `*.gitlab.io`) и, при необходимости, со своего сервера. Если одну платформу заблокируют, работает другая.

## Если сборка падает

- **«Все прокси недоступны» / таймауты.** Проверить прокси `node scripts/fetch-sample.js` или `curl -m 10 https://3.pocketnet.app:8899/`. Добавить рабочий прокси в `PROXIES`. На хостинге остаётся прошлая версия.
- **Постов меньше минимума.** Нода отдала мало постов; временно уменьшить `MIN_POSTS` (переменная репозитория) или подождать.
- **`npm run check` нашёл внешний хост.** В HTML попала ссылка на картинку не с нашего хостинга: смотреть `src/images.js` и шаблоны в `templates/`.
- **Много заглушек вместо картинок.** Источник картинок недоступен с раннера; сборка при этом не падает. Кеш `.cache/` подхватит картинки, когда источник вернётся.
- **На своём Windows-сервере Node не подключается к прокси** (ошибка TLS при работающем `curl`). Встречалось на машине разработчика: похоже на фильтрацию по отпечатку TLS. Собирать в GitHub Actions или на другом сервере.
- **Cron в GitHub не запускается.** GitHub откладывает расписание под нагрузкой; после 60 дней без активности отключает его — тогда включить workflow в Actions вручную, дальше keepalive справится.

## Лицензии

Шрифты Onest и Unbounded — SIL Open Font License 1.1, лежат локально в `public/fonts/`.
