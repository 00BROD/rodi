#!/bin/bash
# Starts HyperLevel if not running, then opens it in the browser.
export PATH="$HOME/.local/bin:/usr/local/bin:/opt/homebrew/bin:$PATH"
cd "$HOME/code/hyperlevel" || exit 1
export PGHL_DATA_DIR="$HOME/hyperlevel-data"
# AGPL-3.0 §13: every page links the exact source it runs (server/version.ts sourceHref). Push before you launch.
export SOURCE_URL="https://github.com/00BROD/rodi"
export GIT_COMMIT="$(git -C "$HOME/code/hyperlevel" rev-parse HEAD)"
# War Room lives in the private rodi-platform app; only this link is here (admin menu). Never copy its code in.
export WAR_ROOM_URL="https://app.rodiscales.com/"
mkdir -p "$PGHL_DATA_DIR"
if ! curl -s -o /dev/null http://127.0.0.1:4700; then
  nohup node --no-warnings dist-server/server/index.js >> "$PGHL_DATA_DIR/server.log" 2>&1 &
  for i in $(seq 1 30); do curl -s -o /dev/null http://127.0.0.1:4700 && break; sleep 1; done
fi
open http://127.0.0.1:4700
