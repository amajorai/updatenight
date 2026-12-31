#!/bin/bash
# Shows the end of one container's log without loading the whole log into the
# Docker daemon. "docker service logs" over many hours once made the daemon hold
# 6 GB of the server's memory. Always read logs with this. See
# docs/ops/container-logs.md
#
# usage: container-logs.sh <container or swarm service> [minutes] [lines]
#   minutes  how far back, 1 to 60 (default 10)
#   lines    at most this many, 1 to 5000 (default 200)
set -uo pipefail

MIN_FREE_MB=1500
MAX_BYTES=5000000
MEMINFO=${LOGS_MEMINFO:-/proc/meminfo}
LOCK=${LOGS_LOCK:-/tmp/container-logs.lock}

die() { echo "container-logs: $*" >&2; exit "${2:-1}"; }
usage() { sed -n '7,9s/^# \{0,1\}//p' "$0" >&2; exit 64; }

target=${1:-}
minutes=${2:-10}
lines=${3:-200}
# Docker reads a --tail it does not understand as "all", so check it here.
[[ "$target" =~ ^[A-Za-z0-9][A-Za-z0-9_.-]*$ ]] || usage
[[ "$minutes" =~ ^[1-9][0-9]?$ ]] && [ "$minutes" -le 60 ] || usage
[[ "$lines" =~ ^[1-9][0-9]{0,3}$ ]] && [ "$lines" -le 5000 ] || usage

exec 9>"$LOCK" || die "cannot open $LOCK"
flock -n 9 || die "another log read is running, wait for it"

free=$(awk '/^MemAvailable:/ { print int($2 / 1024) }' "$MEMINFO")
[ "${free:-0}" -ge "$MIN_FREE_MB" ] ||
	die "only ${free:-0} MB free, $MIN_FREE_MB MB needed"

id=$(docker ps -q --filter "label=com.docker.swarm.service.name=$target" | head -1)
[ -n "$id" ] || id=$(docker inspect --type container -f '{{.Id}}' "$target" 2>/dev/null)
[ -n "$id" ] || die "no container or service called $target"

timeout --kill-after=5 30 \
	docker logs --timestamps --since "${minutes}m" --tail "$lines" "$id" 2>&1 |
	head -c "$MAX_BYTES"
rc=${PIPESTATUS[0]}
[ "$rc" -ne 124 ] || die "stopped after 30 seconds, ask for fewer lines"
exit "$rc"
