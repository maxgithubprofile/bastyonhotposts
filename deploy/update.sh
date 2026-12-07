#!/bin/sh
# Сборка и атомарная публикация на своём сервере с nginx (вариант B).
#
#   SITE_ROOT=/var/www/bastyonhotposts deploy/update.sh
#
# Сайт раздаётся из $SITE_ROOT/current — симлинка на releases/<время>.
# Симлинк переключается одним rename(), поэтому посетитель видит либо старую,
# либо новую сборку целиком. Если build или check упали, current не трогается.
#
# cron (раз в 3 часа, как в GitHub Actions; чаще 15 минут смысла нет):
#   7 */3 * * * SITE_ROOT=/var/www/bastyonhotposts /opt/bastyonhotposts/deploy/update.sh >> /var/log/bastyonhotposts.log 2>&1
#
# Переменные: SITE_ROOT (обязательна), SITE_URL, PROXIES (как в build),
# SKIP_BUILD=1 (опубликовать готовый dist), MIN_POSTS (по умолчанию 20), KEEP (сколько старых сборок хранить, по умолчанию 3).
set -eu

: "${SITE_ROOT:?задайте SITE_ROOT, например /var/www/bastyonhotposts}"
MIN_POSTS="${MIN_POSTS:-20}"
KEEP="${KEEP:-3}"
REPO="$(cd "$(dirname "$0")/.." && pwd)"

mkdir -p "$SITE_ROOT/releases"

# Не запускать две сборки одновременно.
exec 9>"$SITE_ROOT/.update.lock"
if ! flock -n 9; then
  echo "$(date -Is) сборка уже идёт, выходим"
  exit 0
fi

cd "$REPO"
echo "$(date -Is) сборка"
if [ -z "${SKIP_BUILD:-}" ]; then
  [ -d node_modules ] || npm ci --omit=dev --no-audit --no-fund
  npm run build
fi
npm run check -- --min "$MIN_POSTS"

STAMP="$(date -u +%Y%m%d-%H%M%S)"
DEST="$SITE_ROOT/releases/$STAMP"
cp -a dist "$DEST.tmp"
mv "$DEST.tmp" "$DEST"

# Атомарное переключение: новый симлинк рядом, потом rename поверх старого.
ln -sfn "releases/$STAMP" "$SITE_ROOT/current.new"
mv -T "$SITE_ROOT/current.new" "$SITE_ROOT/current"
echo "$(date -Is) опубликовано: $DEST"

# Удалить старые сборки, кроме $KEEP последних (current среди них).
ls -1d "$SITE_ROOT"/releases/*/ 2>/dev/null | sort | head -n "-$KEEP" | while read -r d; do
  rm -rf "$d"
done
