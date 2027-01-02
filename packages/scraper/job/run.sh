#!/bin/bash
# The Update Night ingestion job on the server. Pulls the image GitHub Actions
# built, backs up MongoDB, reads the sources, runs the AI stages and asks for
# the search vectors. Steps run one at a time, each in a container with a hard
# memory limit, and only while the server has that much memory free and 1 GB
# more. Set-up, checks and undo: docs/ops/ingestion-job.md
#
# usage: run.sh [full|ingest|check|status|bulk <command> ...]
#   full    everything (what the timer runs)
#   ingest  only read the sources, no backup and no AI
#   check   show whether a run could start now, change nothing
#   status  count the rows of each stage
#   bulk    one command of the bulk command line, started by hand
# exit: 0 done, 1 a step failed, 2 the rest waits for the next run (AI limit or
#       time), 75 skipped (not enough memory, or another run is active)
set -uo pipefail
umask 077

CONFIG=${INGEST_CONFIG:-/etc/updatenight-ingest/config}
SETTINGS=${INGEST_SETTINGS:-/etc/updatenight-ingest/settings}
STATE=${INGEST_STATE:-/var/lib/updatenight-ingest}
MEMINFO=${INGEST_MEMINFO:-/proc/meminfo}
SCRATCH=${INGEST_SCRATCH:-/run}
SPARE_MB=1024
BACKUP_MB=512
SKIPPED=75

MODE=${1:-full}
case "$MODE" in
	full | ingest | check | status) ;;
	bulk) [ $# -gt 1 ] || { echo "usage: run.sh bulk <command> ..." >&2; exit 64; } ;;
	*) echo "usage: run.sh [full|ingest|check|status|bulk <command> ...]" >&2; exit 64 ;;
esac

log() { echo "$(date -u +%FT%TZ) $*"; }
LAST=""
fail() { LAST="$*"; log "FAIL: $*"; }
ENV_FILE=""
finish() {
	local rc=$?
	[ -z "$ENV_FILE" ] || rm -f "$ENV_FILE"
	# One line that a health check can read: when, how, why.
	[ "$MODE" != full ] || echo "$(date -u +%FT%TZ) rc=$rc $LAST" >"$STATE/last-run"
	[ "$MODE" = status ] || log "end rc=$rc"
}

mkdir -p "$STATE/backups" || exit 1
exec 9>"$STATE/lock"
flock -n 9 || { log "another run is active, skipped"; exit "$SKIPPED"; }
trap finish EXIT
trap 'exit 143' TERM INT

# SERVER_SERVICE, MONGO_SERVICE, NETWORK, MEMORY_MB, and optionally IMAGE.
[ -r "$CONFIG" ] || { fail "no config file $CONFIG"; exit 1; }
# shellcheck disable=SC1090
. "$CONFIG"
IMAGE=${IMAGE:-ghcr.io/updatenighthq/updatenight-ingest:live}
for name in SERVER_SERVICE MONGO_SERVICE NETWORK MEMORY_MB; do
	[ -n "${!name:-}" ] || { fail "$name is not set in $CONFIG"; exit 1; }
done
[[ "$MEMORY_MB" =~ ^[1-9][0-9]*$ ]] || { fail "MEMORY_MB must be a whole number"; exit 1; }

# The limit of a step must fit in the free memory with SPARE_MB left over.
room() { # MB
	local free
	free=$(awk '/^MemAvailable:/ { print int($2 / 1024) }' "$MEMINFO")
	[ -n "$free" ] || { fail "the free memory is unknown"; return 1; }
	[ "$free" -ge $(($1 + SPARE_MB)) ] && return 0
	fail "skipped: $free MB free, $(($1 + SPARE_MB)) MB needed"
	return 1
}

container() { # service name
	docker ps -q --filter "label=com.docker.swarm.service.name=$1" | head -1
}

server=$(container "$SERVER_SERVICE")
mongo=$(container "$MONGO_SERVICE")
[ -n "$server" ] || { fail "the server container is not running"; exit 1; }
[ -n "$mongo" ] || { fail "the MongoDB container is not running"; exit 1; }
room "$MEMORY_MB" || exit "$SKIPPED"
if [ "$MODE" = check ]; then
	log "a run could start now, with at most $MEMORY_MB MB"
	exit 0
fi

# The last good image stays in use when the registry cannot be reached or the
# disk is almost full.
old=$(docker image inspect -f '{{.Id}}' "$IMAGE" 2>/dev/null)
disk=$(df --output=avail -BG / | tail -1 | tr -dc 0-9)
if [ "${disk:-0}" -lt 5 ] || ! timeout 900 docker pull -q "$IMAGE" >/dev/null; then
	[ -n "$old" ] || { fail "could not pull $IMAGE"; exit 1; }
	log "WARN: could not pull $IMAGE, using the last one"
fi
new=$(docker image inspect -f '{{.Id}}' "$IMAGE")
[ -z "$old" ] || [ "$old" = "$new" ] || docker image rm "$old" >/dev/null 2>&1
log "start $MODE, commit $(docker image inspect \
	-f '{{index .Config.Labels "org.opencontainers.image.revision"}}' "$IMAGE")"

# The server's own settings plus the few only this job needs. Never printed.
ENV_FILE=$(mktemp "$SCRATCH/updatenight-ingest.XXXXXX") || exit 1
docker inspect -f '{{range .Config.Env}}{{println .}}{{end}}' "$server" |
	grep -Ev '^(PATH|HOME|HOSTNAME|NODE_ENV|BUN_[A-Z_]*)=|^$' >"$ENV_FILE"
if [ -r "$SETTINGS" ]; then
	grep -Ev '^[[:space:]]*(#|$)' "$SETTINGS" >>"$ENV_FILE"
fi

# With no swap and the highest kill score, this job is what the kernel ends
# first when memory runs out, never the site.
RUN=(docker run --rm --init --network "$NETWORK" --env-file "$ENV_FILE"
	--log-driver none --oom-score-adj 1000 --cpus 2)

# Runs bun with the given arguments in one capped container, stopped after
# LIMIT seconds. Its last line is the most memory it used, for MEMORY_MB.
LIMIT=1800
bulk() { # docker options... -- bun arguments...
	local options=() name="updatenight-ingest-$$-$RANDOM" rc
	while [ "$1" != -- ]; do options+=("$1"); shift; done
	shift
	timeout --kill-after=60 "$LIMIT" "${RUN[@]}" --name "$name" \
		--memory "${MEMORY_MB}m" --memory-swap "${MEMORY_MB}m" "${options[@]}" \
		--entrypoint sh "$IMAGE" -c '"$@"; rc=$?
			peak=$(cat /sys/fs/cgroup/memory.peak 2>/dev/null || echo 0)
			echo "peak memory: $((peak / 1048576)) MB" >&2; exit "$rc"' sh bun "$@"
	rc=$?
	docker rm -f "$name" >/dev/null 2>&1
	return "$rc"
}
CLI=packages/scraper/src/bulk/cli.ts
JOB=packages/scraper/src/job

if [ "$MODE" = status ]; then
	bulk -- "$CLI" status
	exit $?
fi
if [ "$MODE" = bulk ]; then
	LIMIT=7200
	bulk -- "$CLI" "${@:2}"
	exit $?
fi

result=0
step() { # name, then as bulk
	local name=$1 rc
	shift
	room "$MEMORY_MB" || exit "$SKIPPED"
	log "== $name"
	bulk "$@" 2>&1 | grep -v '^covers: '
	rc=${PIPESTATUS[0]}
	case "$rc" in
		0) ;;
		2 | 124) log "$name: the rest waits for the next run"; [ "$result" -ne 0 ] || result=2 ;;
		*) result=1; fail "$name (exit $rc)" ;;
	esac
}

# Reads the database from a container of its own, in the image MongoDB runs in
# now. The address goes in through a file, so it is in no process list.
backup() {
	local out image
	out="$STATE/backups/$(date -u +%Y%m%dT%H%M%SZ).archive.gz"
	image=$(docker inspect -f '{{.Image}}' "$mongo")
	timeout --kill-after=60 1800 "${RUN[@]}" \
		--memory "${BACKUP_MB}m" --memory-swap "${BACKUP_MB}m" --entrypoint bash "$image" -c '
			umask 077
			printf "uri: \"%s\"\n" "$DATABASE_URL" >/tmp/dump.yaml
			exec mongodump --config=/tmp/dump.yaml --quiet --archive --gzip' >"$out.part" &&
		gzip -t "$out.part" 2>/dev/null && [ -s "$out.part" ] && mv "$out.part" "$out" ||
		{ rm -f "$out.part"; return 1; }
	log "backup $(du -h "$out" | cut -f1)"
	find "$STATE/backups" -name '*.archive.gz' | sort -r | tail -n +9 | xargs -r rm -f
}

if [ "$MODE" = full ]; then
	log "== backup"
	backup || { fail "backup"; exit 1; }
fi

# Stars are read without the server's own GitHub token: with it GitHub also
# lists stars of private repositories, which must never reach the AI.
step "ingest github" -e GITHUB_TOKEN= -- "$CLI" ingest --source github
step "ingest telegram" -- "$CLI" ingest --source telegram
[ "$MODE" = full ] || exit "$result"

# The AI stages keep clear of the server's own automatic scrape.
room "$MEMORY_MB" || exit "$SKIPPED"
LIMIT=6000
if seconds=$(bulk -- "$JOB/scrape-window.ts" | tail -1) && [[ "$seconds" =~ ^[1-9][0-9]*$ ]]; then
	LIMIT=$seconds
	step "triage, extract and news, at most $seconds s" -- "$CLI" all
else
	result=1
	fail "no time beside the server's automatic scrape, AI stages left out"
fi

LIMIT=7200
step "search vectors" -e "INGEST_SERVER_URL=${SERVER_URL:-http://$SERVER_SERVICE:3000}" \
	-- "$JOB/embed.ts"
exit "$result"
