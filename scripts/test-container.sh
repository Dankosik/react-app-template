#!/bin/sh
set -eu

name="app-$1"
image="app:$1"
cleanup() {
  # A failed run may not have created a container. Still remove its image tag.
  docker rm -fv "$name" || echo "Could not remove $name" >&2
  docker image rm "$image"
}
trap cleanup EXIT
trap 'exit 1' INT TERM

docker build -f deploy/Dockerfile -t "$image" .
docker run -d --name "$name" -p 127.0.0.1::8080 "$image"
docker port "$name" 8080/tcp
docker logs -f "$name" 2>&1
