# Hosting the Zobel web client

The Docker image serves Zobel on port 8080 using Caddy. It runs on Linux AMD64 and ARM64.
Use an existing Matrix homeserver to sign in. The container serves static files and keeps
no chat database. Each browser stores its own session.

## Docker Compose

Download [compose.yaml](../packaging/docker/compose.yaml) and run the following in its folder.

```sh
docker compose up -d
```

Open [localhost on port 8080](http://localhost:8080). The default port binding only accepts
local connections. For remote access, put an HTTPS reverse proxy in front of the container
and serve the client at the root of its own domain. Preserve the response headers from Caddy.

The default image is `ghcr.io/lukreaner/zobel:latest`. Set `ZOBEL_VERSION=0.39.2` in a
`.env` file next to the Compose file to pin a release. Set `ZOBEL_PORT` to change the host port.
To update, change the pinned version if needed and run `docker compose pull && docker compose up -d`.

## Install from a GitHub release

If the registry is unavailable or requires a login, the same tested images are available
on the [release page](https://github.com/lukreaner/zobel/releases).
Download the archive for your CPU and the checksum file from the same release.
For example, on an AMD64 Linux host with Docker and Compose installed, run the following
from the folder containing `compose.yaml`. For ARM64 set `arch=arm64`.

```sh
set -e
arch=amd64
base=https://github.com/lukreaner/zobel/releases/download/zobel-v0.39.2
file="zobel-docker-$arch.tar.gz"
curl -fLO "$base/$file"
curl -fLO "$base/zobel-docker-sha256.txt"
grep -F "  $file" zobel-docker-sha256.txt | sha256sum --check
docker load -i "$file"
docker compose up -d --pull never
```

The archive contains both the versioned tag and `latest`. Loading it updates the local
`latest` tag. To update offline, repeat the download and load steps for the new version.

## Configuration

To change the default homeserver or branding, first copy [config.json](../static/config.json)
to the Compose directory. Edit the file using the [configuration reference](settings.md),
uncomment the volume mount in the Compose file and run `docker compose up -d`.
The browser downloads this file, so keep credentials out of it.

## Building locally

From the repository root, Docker BuildKit can compile the client from source.

```sh
docker buildx build --load -f packaging/docker/Dockerfile -t zobel:local .
docker run --rm -p 127.0.0.1:8080:8080 zobel:local
```

The [release workflow](../.github/workflows/zobel-release.yml) uses the already built web
client. It runs both architectures on native runners, checks the served version, manifest,
application routes and security headers, then uploads both archives and publishes the
multi-platform image. Dry runs skip publication. To retry while the web artifact is available
for seven days, run **Actions → Docker** on `main` with the numeric run ID of the latest
published **Release** workflow. The Docker job checks the release commit and version before
using the artifact.
