# План реализации

Задание: [TASK.md](TASK.md). Этот файл ведёт скилл `/next-steps`. Отмечайте статусы только здесь.

Статусы: `[ ]` не начат · `[~]` начат, не закончен · `[x]` готов · `[!]` ждёт действия пользователя

Размер шага: S — мало контекста, M — средне, L — много (читать исходники, большие выводы).

## Шаги

- [x] **1. Каркас проекта** (S). `git init`, `.gitignore` (node_modules, dist, .cache), `package.json` (Node 20+, скрипты `build`, `test`, `check`), `config.json` (прокси, языки ru/en, таймауты, минимум постов, лимит текста), пустые папки по структуре из TASK.md §7, README-заготовка. Готово, когда `npm install` проходит. TASK: §7.
- [x] **2. Изучить клиент Bastyon** (L). В `C:\inetpub\wwwroot\pocketnet` найти: формат ссылки на пост, deep-link в приложение, декодирование `m`/`c` (encodeURIComponent, JSON у `article`), как берётся аватарка. Читать через Grep точечно, не целые файлы. Итог записать в `docs/client-notes.md` (кратко, с путями к коду). TASK: §3, §5.
- [x] **3. Запрос к прокси** (S). `src/fetch.js`: параллельный перебор прокси, первый успешный ответ, таймаут 10 с, до 2 повторов, проверка `result:"success"` и непустого `data`, логирование ответившего прокси. Сохранить реальные ответы ru и en в `test/fixtures/` (обрезать до 5 постов, чтобы фикстуры были маленькими). Скрипт ручной проверки. TASK: §3, §4.
- [x] **4. Нормализация постов** (M). `src/normalize.js`: из сырого поста только нужные поля (TASK §3), декодирование текста по `docs/client-notes.md`, обрезка до ~400 символов, разбор `peertube://host/uuid`, отбрасывание технически пустых. Без модерации. Тесты на фикстурах (`node --test`). TASK: §3, §4.
- [x] **5. Картинки** (M). `src/images.js`: скачивание `i[]`, аватарок, превью видео (`/api/v1/videos/<uuid>` → `thumbnailPath`), sharp → WebP (лента 640 px, аватарка 96 px), кеш в `.cache/` по хешу URL, заглушка при ошибке, ограничение параллельности. TASK: §4.
- [x] **6. Статика и стили** (M). В `public/`: перенести `style.css`, лого, логику ОС и ссылок скачивания из `C:\inetpub\wwwroot\pocketnet\pages\download\`, шрифты Onest и Unbounded локально (woff2), стили карточки поста, og-image. TASK: §5.
- [ ] **7. Рендер и сборка** (M). `templates/` и `src/render.js`: страница, карточка, CTA после 5-й карточки и в конце, блок «Все платформы». `src/build.js`: fetch → normalize → images → render → `dist/` (`/`, `/en/`, `posts.ru.json`, `posts.en.json`, `meta.json`). Атомарная запись: собрать во временную папку, потом заменить. Ошибка, если постов меньше минимума. TASK: §4, §5.
- [ ] **8. Доводка страницы** (M). Работа без JS, относительное время, адаптивность от 360 px, SEO: title, description, OG, Twitter, hreflang, canonical. Просмотр в браузере (preview), исправление вёрстки. TASK: §5.
- [ ] **9. Проверки** (S). `npm run check`: grep `dist/` на внешние хосты картинок и шрифтов (`pocketnet.app`, `imgur.com`, `fonts.googleapis.com`, `bastyon.com:8092`). Пройтись по критериям приёмки 1–6 и 8 из TASK §8, записать результат в журнал. TASK: §8.
- [ ] **10. GitHub Actions и Pages** (S). `.github/workflows/build.yml`: `schedule */15`, `workflow_dispatch`, кеш `.cache/`, `actions/deploy-pages`, keepalive от отключения cron. Затем `[!]` пользователь создаёт репозиторий, пушит и включает Pages (Source: GitHub Actions). TASK: §6A.
- [ ] **10b. Зеркало на GitLab Pages** (S). Шаг в `build.yml`: раз в N часов (по умолчанию 3) и только если `dist/` изменился, пушить `dist/` в `public/` репозитория GitLab (ветка без истории, `--force`); без секрета `GITLAB_TOKEN` шаг пропускается. Шаблон `deploy/gitlab/.gitlab-ci.yml` с задачей `pages` на `alpine`, без сборки. Затем `[!]` пользователь создаёт проект на GitLab и токен с `write_repository`, добавляет `GITLAB_TOKEN` и `GITLAB_REPO` в GitHub. TASK: §6C.
- [ ] **11. Свой сервер (зеркало)** (S). `deploy/`: `nginx.conf`, `web.config` (IIS) с кешированием, скрипт для cron и для Планировщика заданий Windows с атомарной заменой папки. TASK: §6B.
- [ ] **12. README** (S). Запуск, конфиг, деплой A, B и C, как добавить прокси, что делать, если сборка падает. TASK: §6, §7.

## Журнал

Пишет скилл, по одной короткой записи на сессию: дата, какие шаги сделаны, что важно знать следующей сессии.

- 2026-12-07: план и скилл созданы, шаги не начаты. С машины разработчика отвечает только прокси `3.`, у `1.` и `2.` таймаут.
- 2026-12-07: шаг 1 готов (git init, sharp 0.34 ставится, Node 24 локально). package.json `"type":"module"` (ESM). `npm run check` ждёт `scripts/check.js` (шаг 9). `site.baseUrl` в config.json — заглушка, заменить при деплое. Шаг 2 (L) не начат: делать первым в новой сессии.
- 2026-12-07: шаг 2 готов, сводка в `docs/client-notes.md`. Ссылка `https://bastyon.com/post?s=<txid>` (на мобильных это уже universal link), deep-link `bastyon://post?s=<txid>`. Тип поста определять по `s.v=='a'` (статья; при `s.version>=2` `m` — JSON Editor.js) и по `u` (`peertube://…/audio` — аудио). Архивные peertube-хосты заменять на `peertube.archive.pocketnet.app`. Шаг 3 не начат.
- 2026-12-07: шаг 3 готов (`src/fetch.js`, `src/config.js` с env `PROXIES`, `scripts/fetch-sample.js [--save]`, тесты на локальном сервере). Фикстуры сняты curl: 30 постов, типы video/share/audio, статей сегодня нет. `npm test` теперь `node --test` (с `test/` Node 24 падал).
- Важно: на машине разработчика Node не проходит TLS-рукопожатие с хостами pocketnet (прокси и peertube), TCP есть, curl (Schannel) работает, npmjs из Node работает. Похоже на фильтр по отпечатку TLS. Локальные сетевые проверки делать curl'ом; в GitHub Actions должно работать, проверить на шаге 10.
- 2026-12-07: шаг 4 начат, файлов нет: запись блокировал сбой проверки инструментов. В фикстурах `c`, `u`, `m` у части постов отсутствуют (не пустые строки), `%`-кодирования нет, статей нет; `userprofile.badges` — массив строк.
- 2026-12-07: шаги 4 и 5 готовы (`src/normalize.js`, `src/images.js`, 16 тестов). Пост после normalize: `{txid,type,time,title,text,truncated,images[],video|audio{host,uuid},link,tags,stats,author{name,avatar,...}}`; после `processImages` добавлены `media[]`, `video.thumb`, `author.avatarImg` вида `{src:'img/<sha1>.webp',w,h,placeholder?}`, пути от корня сайта (для `/en/` нужен префикс `../`).
- Картинки фильтруются как в клиенте (только imgur/bastyon/pocketnet или путь PeerTube), не больше `images.maxPerPost`=4. `pruneCache()` в build вызвать в конце. Реальное скачивание локально не проверено (TLS Node), проверено на локальном сервере; проверить в Actions.
- 2026-12-07: шаг 6 готов: `public/` = `style.css`, `app.js`, `logo.svg`, `og-ru.png`/`og-en.png` (генерирует `scripts/make-og.js`, PNG в git), `fonts/*.woff2` (Onest и Unbounded, вариативные, latin+cyrillic; лицензия OFL, упомянуть в README). Вёрстка в браузере не проверялась: это шаг 8.
- Разметка для render (классы в style.css): `.lang a[aria-current]`; `.post` с `a.stretch` (растягивается на карточку), `.post-head .avatar .who .author .ago`, `.post-title`, `.post-text .more`, `.media.media-N`, `.video>.play`, `.audio-badge`, `.post-foot .stat.rating/.comments svg`, `.tags li`; `.cta>.cta-text+a.primary`; `.feed>.feed-list`. app.js: кнопки `.primary[data-download]` (без JS `href="#platforms"`), `#also`, `#release`, `time[data-rel][datetime]` (+`data-updated` для «Обновлено …»); у `a.file[data-file]` полный href на `releases/latest/download/` ставит render, JS его больше не задаёт. Deep-link не делаем: https-ссылка уже universal link.
