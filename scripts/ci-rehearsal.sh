#!/usr/bin/env bash
# Run in an ephemeral ubuntu:24.04 container: /src read-only, /out writable.
set -euo pipefail
exec > >(tee "${CI_LOG:-/out/ci.log}") 2>&1
set -x
export PATH="$HOME/.bun/bin:$HOME/.acdev/bin:$PATH"
if [ "${1:-}" != '--build-only' ]; then
export DEBIAN_FRONTEND=noninteractive
apt-get update
apt-get install -y --no-install-recommends ca-certificates curl unzip xz-utils zstd git \
  libfontconfig1 libgstreamer-plugins-base1.0-0 libgstreamer1.0-0 libglib2.0-0t64 libpipewire-0.3-0t64
# Same pinned Bun binary, from Oven's official npm distribution.
mkdir -p /tmp/bun-npm "$HOME/.bun/bin"
curl -fsSL --retry 3 https://registry.npmjs.org/@oven/bun-linux-x64/-/bun-linux-x64-1.4.5.tgz -o /tmp/bun-npm.tgz
tar -xzf /tmp/bun-npm.tgz -C /tmp/bun-npm
install -m 755 /tmp/bun-npm/package/bin/bun "$HOME/.bun/bin/bun"
export PATH="$HOME/.bun/bin:$HOME/.acdev/bin:$PATH"
test "$(bun --version)" = '1.4.5'
export ACDEV_VERSION=1.2.3
export ACDEV_DIST=https://dl.0x00.community/agentcomputer/acdev
curl -fsSL "$ACDEV_DIST/install.sh" | sh -s -- --version "$ACDEV_VERSION" --no-modify-path
acdev --version
mkdir -p /work
if [ -n "${CI_SOURCE_ARCHIVE:-}" ]; then
tar -C /work -xf "$CI_SOURCE_ARCHIVE"
else
tar -C /src --exclude='./.git' --exclude='./node_modules' --exclude='./local' --exclude='./.acde' --exclude='./.acde.next' --exclude='./tests/desktop/.acde' -cf - . | tar -C /work -xf -
fi
fi
test "$(bun --version)" = '1.4.5'
acdev --version
cd /work
# These are the template CI steps, in the same order and with its pinned CLI.
bun install --frozen-lockfile
cp bun.lock /out/bun.lock
bun scripts/verify-patches.mjs
acdev check --platform linux
acdev build
bun scripts/verify-package.mjs
bun scripts/test-desktop-features.mjs
cp .acde/package.json /out/package.json
bun -e '
const fs=require("fs"),assert=require("assert/strict");
const base=".acde/backend/tiddlywiki";
const dirs=["core","core-server","plugins","themes","boot","editions/server","languages/zh-Hans"];
const counts=Object.fromEntries(dirs.map(dir=>{assert(fs.statSync(`${base}/${dir}`).isDirectory());return[dir,fs.readdirSync(`${base}/${dir}`,{recursive:true}).length]}));
assert(fs.existsSync(`${base}/package.json`));assert(fs.existsSync(`${base}/tiddlywiki.js`));
const manifest=JSON.parse(fs.readFileSync(".acde/package.json","utf8"));
const actions=manifest.acde.apps.find(app=>app.id==="tiddlywiki").actions;
assert.equal(actions.length,5);
fs.writeFileSync("/out/packaging.json",JSON.stringify({counts,actions:actions.map(a=>a.name)},null,2));
'
tar -czf /out/acde-linux.tar.gz -C .acde .
# The Unix socket smoke must bypass any proxy used to download the toolchain.
export NO_PROXY="${NO_PROXY:+$NO_PROXY,}localhost,127.0.0.1,::1"
export no_proxy="$NO_PROXY"
mkdir -p /tmp/tiddlywiki-sockets /tmp/tiddlywiki-data
ACDE_APP_DATA=/tmp/tiddlywiki-data ACDE_APP_SOCKETS=/tmp/tiddlywiki-sockets PORT=8080 \
  bun --preload ./.acde/backend/acde-listen.js .acde/backend/server.js > /out/linux-backend.log 2>&1 &
backend_pid=$!
trap 'kill "$backend_pid" 2>/dev/null || true' EXIT
for attempt in $(seq 1 100); do
  if curl -fsS --unix-socket /tmp/tiddlywiki-sockets/8080.sock http://localhost/status > /out/linux-status.json 2>/dev/null; then break; fi
  sleep 0.1
done
grep -q '5.4.1' /out/linux-status.json
test -f /tmp/tiddlywiki-data/tiddlywiki.info
test -d /tmp/tiddlywiki-data/tiddlers
curl -fsS --unix-socket /tmp/tiddlywiki-sockets/8080.sock \
  'http://localhost/recipes/default/tiddlers/%24%3A%2Flanguages%2Fzh-Hans' > /out/linux-language-pack.json
bun -e 'const t=await Bun.file("/out/linux-language-pack.json").json(); if(t.title!=="$:/languages/zh-Hans") throw new Error("Chinese language pack missing")'
curl -fsS --unix-socket /tmp/tiddlywiki-sockets/8080.sock \
  'http://localhost/recipes/default/tiddlers/%24%3A%2Flanguage' > /out/linux-language-cold.json
bun -e 'const t=await Bun.file("/out/linux-language-cold.json").json(); if(t.text!=="$:/languages/en-GB") throw new Error("Cold-start language must be English")'
curl -fsS --unix-socket /tmp/tiddlywiki-sockets/8080.sock -X PUT \
  -H 'X-Requested-With: TiddlyWiki' -H 'Content-Type: application/json' \
  -d '{"title":"Linux CI smoke","text":"Persistent on Linux","tags":["CI"]}' \
  http://localhost/recipes/default/tiddlers/Linux%20CI%20smoke
curl -fsS --unix-socket /tmp/tiddlywiki-sockets/8080.sock http://localhost/api/dopame/flush
test -f '/tmp/tiddlywiki-data/tiddlers/Linux CI smoke.tid'
curl -fsS --unix-socket /tmp/tiddlywiki-sockets/8080.sock -X DELETE \
  -H 'X-Requested-With: TiddlyWiki' http://localhost/bags/default/tiddlers/Linux%20CI%20smoke
curl -fsS --unix-socket /tmp/tiddlywiki-sockets/8080.sock http://localhost/api/dopame/flush
test ! -f '/tmp/tiddlywiki-data/tiddlers/Linux CI smoke.tid'
bun scripts/linux-features-smoke.mjs
curl -fsS --unix-socket /tmp/tiddlywiki-sockets/8080.sock -X PUT \
  -H 'X-Requested-With: TiddlyWiki' -H 'Content-Type: application/json' \
  -d '{"title":"$:/language","text":"$:/languages/zh-Hans"}' \
  'http://localhost/recipes/default/tiddlers/%24%3A%2Flanguage'
curl -fsS --unix-socket /tmp/tiddlywiki-sockets/8080.sock http://localhost/api/dopame/flush
grep -rlF '$:/languages/zh-Hans' /tmp/tiddlywiki-data/tiddlers/ > /out/linux-language-disk.txt
kill "$backend_pid"
wait "$backend_pid" || true
rm -f /tmp/tiddlywiki-sockets/8080.sock
ACDE_APP_DATA=/tmp/tiddlywiki-data ACDE_APP_SOCKETS=/tmp/tiddlywiki-sockets PORT=8080 \
  bun --preload ./.acde/backend/acde-listen.js .acde/backend/server.js > /out/linux-backend-restart.log 2>&1 &
backend_pid=$!
for attempt in $(seq 1 100); do
  if curl -fsS --unix-socket /tmp/tiddlywiki-sockets/8080.sock \
    'http://localhost/recipes/default/tiddlers/%24%3A%2Flanguage' > /out/linux-language-restart.json 2>/dev/null; then break; fi
  sleep 0.1
done
bun -e 'const t=await Bun.file("/out/linux-language-restart.json").json(); if(t.text!=="$:/languages/zh-Hans") throw new Error("Language did not survive restart")'
bun scripts/linux-features-smoke.mjs --verify-restart
if grep -Eiq 'Unhandled(Rejection|PromiseRejection)|uncaught|(^|[[:space:]])at .+:[0-9]+:[0-9]+' /out/linux-backend*.log; then
  echo 'Unhandled backend exception found'; exit 1
fi
printf '\nCI_REHEARSAL_PASS\n'
