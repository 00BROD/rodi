#!/bin/bash
# Starts HyperLevel if not running, then opens it in the browser.
export PATH="$HOME/.local/bin:/usr/local/bin:/opt/homebrew/bin:$PATH"
cd "$HOME/code/hyperlevel" || exit 1
export PGHL_DATA_DIR="$HOME/hyperlevel-data"
mkdir -p "$PGHL_DATA_DIR"
if ! curl -s -o /dev/null http://127.0.0.1:4700; then
  nohup node --no-warnings dist-server/server/index.js >> "$PGHL_DATA_DIR/server.log" 2>&1 &
  for i in $(seq 1 30); do curl -s -o /dev/null http://127.0.0.1:4700 && break; sleep 1; done
fi
open http://127.0.0.1:4700
