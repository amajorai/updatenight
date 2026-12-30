#!/bin/bash
# Says whether last night's database backup and its encrypted off-site copy
# worked. It reads the two logs and changes nothing. See docs/ops/backups.md
#
# usage: backup-check.sh
#   exit code 0: both worked. 1: at least one PROBLEM line says what is wrong.
set -uo pipefail

BACKUP_LOG=${BACKUP_LOG:-/var/log/ryu-db-backup.log}
OFFSITE_LOG=${OFFSITE_LOG:-/var/log/ryu-db-offsite.log}
NOW=${BACKUP_NOW:-$(date +%s)}
# Both run every 24 hours, so an older run means that one night is missing.
MAX_HOURS=26

from=$(date -u -d "@$((NOW - MAX_HOURS * 3600))" +%Y-%m-%dT%H:%M:%S) || exit 1
bad=0
problem() { echo "PROBLEM $*"; bad=1; }

# check <name> <log> <text that a good run must have written>...
check() {
	local name=$1 log=$2 lines after good needed
	shift 2
	[ -r "$log" ] || { problem "$name: cannot read $log"; return; }
	lines=$(tail -n 2000 "$log" | awk -v from="$from" '/^20[0-9][0-9]-/ && $1 >= from')
	good=$(grep -E ' done: .*fail=0$' <<<"$lines" | tail -n 1)
	# A later good run makes an earlier failure harmless, not the other way round.
	after=$(awk '/ done: .*fail=0$/ { n = 0; next }
		/ (FAIL|skip:|cannot) / || / done: / { line[n++] = $0 }
		END { for (i = 0; i < n; i++) print line[i] }' <<<"$lines")
	if [ -n "$after" ]; then
		problem "$name: the last run failed or was skipped"
		head -n 10 <<<"$after" | cut -c 1-200 | sed 's/^/  /'
		return
	fi
	[ -n "$good" ] || { problem "$name: no run ended in the last $MAX_HOURS hours"; return; }
	for needed in "$@"; do
		grep -qF " ok $needed" <<<"$lines" || problem "$name: ${needed% } is missing"
	done
	echo "$name: $good"
}

# The backup script finds the Postgres databases with a query. If that query
# fails it saves none of them and still ends well, so look for them by name.
check "backup" "$BACKUP_LOG" "updatenight-mongo " "updatenight-pg/updatenight "
check "off-site copy" "$OFFSITE_LOG" \
	"updatenight-mongo.mongo.archive.gz.gpg" "updatenight-pg.updatenight.pgdump.gpg"

[ "$bad" -ne 0 ] || echo "OK"
exit "$bad"
