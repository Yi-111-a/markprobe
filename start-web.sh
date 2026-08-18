#!/usr/bin/env sh
set -eu
ROOT=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
cd "$ROOT"
if [ -f "dist/apps/portable/server.js" ]; then
  exec node "dist/apps/portable/server.js"
fi
exec node --no-warnings --experimental-strip-types "apps/portable/server.ts"
