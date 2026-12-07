# Заметки по клиенту Bastyon

Сводка из исходников `C:\inetpub\wwwroot\pocketnet` (только чтение). Пути указаны относительно этой папки. Дальше пользоваться этим файлом, а не исходниками.

## Ссылка на пост

- Веб: `https://bastyon.com/post?s=<txid>`. Так собирают ссылку `components/boosts/index.js:98` (`'https://' + app.options.url + '/post?s=' + txid`) и внутренняя навигация (`components/post/index.js:175`, `js/satolist.js:3806`).
- Для стримов клиент открывает `index?video=1&v=<txid>` (`components/post/index.js:175`). Для обычного видео подходит `post?s=`.

## Deep-link в приложение

- Схемы: `bastyon://` и `pocketnet://`. Electron регистрирует обе (`main.js:121`, `main.js:994`), мобильное приложение принимает `bastyon://*` и universal links `https://bastyon.com/*` (`config.xml:317-331`, плагин `cordova-plugin-deeplinks`).
- При открытии клиент отрезает префикс (`bastyon://`, `https://bastyon.com/` и др.) и грузит остаток как маршрут (`js/satolist.js:27104`). Значит, deep-link на пост: **`bastyon://post?s=<txid>`**.
- На iOS и Android `https://bastyon.com/post?s=…` уже universal link: если приложение стоит, ссылка откроется в нём. Поэтому в карточке достаточно обычной https-ссылки. Явный `bastyon://` можно пробовать на Android и десктопе как дополнительную кнопку «Открыть в приложении».

## Декодирование полей поста

Логика в `js/lib/client/sdk.js:2462` (`share.cleanData`). `trydecode(s)` — это `decodeURIComponent` в try/catch: при ошибке возвращается строка как есть (`js/functionsfirst.js:1577`).

| Поле | Что делает клиент |
|---|---|
| `u` | `trydecode`, затем вырезать HTML |
| `c` | `trydecode`, вырезать HTML, `&nbsp;` → пробел |
| `m`, обычный пост | `trydecode`, вырезать все теги (`whiteList: []`), обрезать пустые строки по краям, 3+ переводов строк → `\n\n` |
| `m`, статья v1 (`s.v == 'a'`, `s.version` < 2) | `trydecode`, дальше это HTML (p, b, a, img, h1–h5 …). Для нас: вырезать теги, оставить текст |
| `m`, статья v2 (`s.v == 'a'`, `s.version >= 2`) | JSON Editor.js: `{blocks:[{type, data}]}`. Если `m` строка, сделать `JSON.parse`. Тексты внутри блоков закодированы `encodeURIComponent` и раскодируются `trydecode` (`js/functionsfirst.js:354`, `encdec`) |
| `t` | у каждого тега `trydecode`, вырезать HTML, нижний регистр, убрать пунктуацию, до 25 символов, пробелы → `_` (`clearTagString`, `js/functionsfirst.js:1166`) |
| `i` | вырезать HTML; оставить только картинки с хостов `imgur.com`, `bastyon.com`, `pocketnet.app` или с путём PeerTube `images/<32hex>/<32hex>-original.jpg`; `data:` разрешён (`checkIfAllowedImage`, `js/functionsfirst.js:1098`) |

Тип поста определяется по `s.v` и `u`, а не только по `type`:
- статья: `s.v == 'a'`;
- видео: `u` вида `peertube://<host>/<uuid>`, последняя часть не `audio`;
- аудио: `u` вида `peertube://<host>/<uuid>/audio` (`js/kit.js:3560-3580`).

Пустой пост с точки зрения клиента: нет `m`, `c`, тегов, картинок и `u` (`js/kit.js:3552`).

### Статья v2 (Editor.js) для превью

Текст для превью клиент собирает в `edjs.text` (`js/functionsfirst.js:345`, `:550`): по всем блокам берёт `data.text`, перед `paragraph` ставит `\n\n`. Блоки и их текстовые поля:
- `header`: `data.text`, `data.level`;
- `paragraph`: `data.text`;
- `list`: `data.items[]` (элемент строка или `{content, items}`);
- `quote`: `data.text`, `data.caption`;
- `image`: `data.file.url`, `data.caption`;
- `carousel`: массив `{url, caption}`;
- `embed` и прочие: можно пропустить.

Внутри `data.text` после декодирования бывает inline-HTML (`<b>`, `<i>`, `<a>`, `&nbsp;`): для превью вырезать теги и раскодировать сущности. Картинку для статьи без `i[]` можно взять из первого блока `image`.

## Аватарка и картинки

- Аватарка автора: `userprofile.i` (у пользователя поле `i`, `js/kit.js:3142`). Полный URL картинки, без доп. обработки.
- Перед загрузкой любой картинки клиент вызывает `replaceArchiveInImage` (`js/functions.js:10837`):
  - хосты из списка архивных PeerTube-серверов заменяются на `peertube.archive.pocketnet.app`;
  - `bastyon.com:8092` → `pocketnet.app:8092`;
  - `test.pocketnet` → `pocketnet`; `https://http://` → `http://`.
- Список архивных серверов (`config/common.json`, `archivedPeertubeServers`; прокси отдаёт его же в `proxy16/proxy.js:2044`):
  `pocketnetpeertube1/2/4/5/6/7/8/9/10/11/12/13.nohost.me`, `bastyonmma.pocketnet.app`, `bastyonmma.nohost.me`, `01rus.nohost.me`, `02rus.pocketnet.app`, `peertube14`, `15`, `18`, `17mirror`, `18mirror`, `19mirror`, `20`–`27`, `25mirror`, `26mirror`, `29`–`32`, `34`, `35`, `5new`, `4new` `.pocketnet.app`.
  Эту же замену применять к хосту из `peertube://` перед запросом превью видео (`/api/v1/videos/<uuid>`).
