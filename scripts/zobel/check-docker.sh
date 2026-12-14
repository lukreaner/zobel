#!/usr/bin/env bash
# Exercise the packaged web client using the shipped Compose service.
set -euo pipefail
image=${1:?expected image}
version=${2:?expected version}
arch=${3:?expected architecture}
[[ "$(docker image inspect --format '{{.Architecture}}' "$image")" == "$arch" ]]
[[ "$(docker image inspect --format '{{.Config.User}}' "$image")" == nobody ]]
export ZOBEL_PORT=0 ZOBEL_VERSION="$version"
compose=(docker compose -f packaging/docker/compose.yaml)
cleanup() {
  "${compose[@]}" logs
  "${compose[@]}" down
}
trap cleanup EXIT
"${compose[@]}" up -d --pull never
id=$("${compose[@]}" ps -q zobel)
url="http://$(docker port "$id" 8080/tcp)"
curl --retry 8 --retry-all-errors --retry-delay 1 --max-time 5 -fsS "$url/" -o /dev/null
curl -fsS "$url/_app/version.json" | jq -e --arg v "$version" '.version == $v'
curl -fsS "$url/manifest.webmanifest" | jq -e '.name == "Zobel"'
curl -fsS "$url/config.json" | jq -e 'type == "object"'
curl -fsSI "$url/rooms/example" | grep -i '^content-security-policy:'
[[ "$(curl -sS -o /dev/null -w '%{http_code}' "$url/_app/immutable/missing.js")" == 404 ]]
if docker logs "$id" 2>&1 | grep -F '"level":"error"'; then
  echo 'Caddy reported startup errors' >&2
  exit 1
fi
