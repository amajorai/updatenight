# The ingestion job

Four times a day the job backs up MongoDB, reads GitHub stars and Telegram, runs
the AI stages and asks the server for the search vectors. GitHub Actions builds
its image (`packages/scraper/job/Dockerfile`) as
`ghcr.io/updatenighthq/updatenight-ingest:live`. The server pulls it at each start and
builds nothing. If a build fails, the job keeps the last good image and the site
is not touched.

The `:live` under `ghcr.io/amajorai/` stopped moving when the repository moved on
2 January 2027. A server whose installed `run.sh` still names it keeps running that
last image until the new `run.sh` is installed.

`packages/scraper/job/run.sh` protects the server's memory:

- One step at a time, each in a container with a hard limit (`MEMORY_MB`), no
  swap, and the first to be ended when memory runs out.
- Before each step the limit plus 1 GB must be free. If not, the run stops with
  exit code 75 and the timer tries again next time.
- Each step prints the most memory it used.

## 1. Measure the old job

On the old server, during a normal run. Take the highest number, add a quarter,
and use that as `MEMORY_MB`. The old limit was 3072. With 1 GB on top it often
did not fit in what the new server has free, so do the Docker restart in
[maintenance-window.md](maintenance-window.md) first.

```sh
while sleep 5; do
  for id in $(docker ps -q --no-trunc --filter name=<job container name>); do
    echo "$(date -u +%T) $(($(cat /sys/fs/cgroup/system.slice/docker-$id.scope/memory.peak) / 1048576)) MB"
  done
done
```

If the peak is too high, `COVERS_CHROMIUM_PATH=/nonexistent` in the settings file
turns the screenshot browser off. New tools then wait for a cover.

## 2. Install, still off

First check that a pull works without a login. A new package on GitHub starts
private: a maintainer sets `updatenight-ingest` to public once.

**Needs yes** from here: it writes files on the server.

```sh
image=ghcr.io/updatenighthq/updatenight-ingest:live
docker pull "$image"
install -d -m 700 /opt/updatenight-ingest /etc/updatenight-ingest
file() { docker run --rm --network none --entrypoint cat "$image" "packages/scraper/job/$1"; }
file run.sh > /opt/updatenight-ingest/run.sh
file updatenight-ingest.service > /etc/systemd/system/updatenight-ingest.service
file updatenight-ingest.timer > /etc/systemd/system/updatenight-ingest.timer
file config.example > /etc/updatenight-ingest/config
touch /etc/updatenight-ingest/settings
chmod 700 /opt/updatenight-ingest/run.sh
chmod 600 /etc/updatenight-ingest/*
systemctl daemon-reload
```

Fill in `config`. In `settings`, one `NAME=value` per line without quotes:
`GITHUB_USERNAME`, `GITHUB_PUBLIC_TOKEN`, `TG_RELAY_URL`, `TG_RELAY_TOKEN`,
`AI_MODEL`. All other settings come from the running server container at each
start. Then `/opt/updatenight-ingest/run.sh check` says whether a run would start.

## 3. Bring over the missed items

No rows are copied from the old database. The sources are read again: all stars
and the last 90 days of Telegram. An item that is already there is not added
twice, because kind and address are unique together.

**Needs yes:** it writes to the live database and uses the AI plan.

```sh
/opt/updatenight-ingest/run.sh status          # write the counts down
systemctl start --no-block updatenight-ingest  # backup, then everything
journalctl -fu updatenight-ingest
```

If it ends with code 2, the AI limit or the time was reached. Start it again
later: finished items are not done twice.

## 4. Check

- [ ] `run.sh ingest` a second time adds 0 rows.
- [ ] A tool that was missing is found by the search on the site.
- [ ] `SELECT count(*), max(updated_at) FROM entry_chunks;` in Postgres shows new rows.
- [ ] Every `peak memory` line in the journal is clearly under `MEMORY_MB`.
- [ ] `free -m` during the run never shows less than 1 GB available.

## One command by hand

`run.sh bulk <command> ...` runs one bulk command, such as the picture backfills
in [bulk-repairs.md](bulk-repairs.md), with the same memory limits and never
beside a normal run. It needs the newest `run.sh`: copy it out of the image again
as in step 2. **Needs yes** with `--write`.

## 5. Switch over

**Needs yes.** Stop the old job first, so the two never run together, then start
the timer (03:10, 09:10, 15:10 and 21:10 UTC).

```sh
# old server
systemctl disable --now <old job timer>
# new server
systemctl enable --now updatenight-ingest.timer
systemctl list-timers updatenight-ingest.timer
```

- [ ] The old server's own automatic scrape is off too (`AUTO_SCRAPE_ENABLED`).
      **Needs yes**, it restarts that service.
- [ ] The health check reads `/var/lib/updatenight-ingest/last-run` on the new
      server: `rc=0` or `rc=2`, not older than 7 hours.
- [ ] One run started by the timer ends well. Only then remove the old job.

## Undo

```sh
systemctl disable --now updatenight-ingest.timer
systemctl stop updatenight-ingest.service
```

Then start the old timer again. To hold the job at an older version, set `IMAGE`
in `config` to `ghcr.io/updatenighthq/updatenight-ingest:<commit>`. The newest 8
backups are in `/var/lib/updatenight-ingest/backups`.
