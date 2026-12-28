#!/usr/bin/env bash
# Usage: bash scripts/prepare.sh desktop|mobile
# Copies the website (the "site" folder) into <target>/www and adds the native-only files.
set -euo pipefail
TARGET="$1"; VERSION="${GITHUB_REF_NAME#v}"
[ -n "${WEB_BUILD_CMD:-}" ] && bash -c "$WEB_BUILD_CMD"
rm -rf "$TARGET/www"; mkdir -p "$TARGET/www"
if [ "${WEB_DIR:-.}" = "." ]; then
  [ -n "${WEB_ITEMS:-}" ] || { echo "WEB_ITEMS must list the site files when WEB_DIR is '.'"; exit 1; }
  for i in $WEB_ITEMS; do cp -r "$i" "$TARGET/www/"; done
else
  cp -r "$WEB_DIR"/. "$TARGET/www/"
fi
[ -f "$TARGET/www/index.html" ] || { echo "No index.html in $TARGET/www. Check WEB_DIR / WEB_ITEMS."; exit 1; }
# Android serves the app from a built-in server that may not open a folder's index page (e.g. "exemplar/").
# So in the Android build only, folder links are pointed at the page file itself.
if [ "$TARGET" = "mobile" ]; then
  W="$TARGET/www"
  sed -i -E "s#path: '(exemplar|planner|quiet|map)/'#path: '\1/index.html'#g" "$W/js/hub.js"
  for f in "$W"/js/switcher.js "$W"/*/js/switcher.js; do
    sed -i -E "s#h: '(exemplar|planner|quiet|map|admin)/'#h: '\1/index.html'#g; s#h: ''#h: 'index.html'#g" "$f"
  done
  sed -i -E "s#'\.\./(planner|quiet|exemplar)/'#'../\1/index.html'#g" "$W/map/js/map.js"
  grep -q "exemplar/index.html" "$W/js/hub.js" || { echo "Android link rewrite failed in hub.js"; exit 1; }
fi
printf 'window.APP_CONFIG={version:"%s",repo:"%s"};\n' "$VERSION" "$GITHUB_REPOSITORY" > "$TARGET/www/app-config.js"
if [ "${PLAY_BUILD:-}" = "1" ]; then
  # Google Play build: no "download an update from GitHub" banner (Play updates the app itself), plus edge-to-edge spacing.
  sed -i 's|</head>|<script src="/app-config.js"></script></head>|' "$TARGET/www/index.html"
  for f in "$TARGET"/www/*.html "$TARGET"/www/*/index.html; do
    [ -f "$f" ] && sed -i "s|</head>|<style>$(tr -d '\n' < native/play-insets.css)</style></head>|" "$f"
  done
  grep -q "native-update.js" "$TARGET/www/index.html" && { echo "Update banner must not be in the Play build"; exit 1; }
else
cp native/native-update.js "$TARGET/www/native-update.js"
sed -i 's|</head>|<script src="/app-config.js"></script><script src="/native-update.js"></script></head>|' "$TARGET/www/index.html"
grep -q "native-update.js" "$TARGET/www/index.html" || { echo "Could not inject scripts: index.html has no </head> tag"; exit 1; }
fi
echo "Prepared $TARGET/www for version $VERSION"
