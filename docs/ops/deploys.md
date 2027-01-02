# Deploys

GitHub Actions builds the images, the production host only pulls them. A build
on the host used up its memory and took the site down on 23 December 2026, so
do not build there, also not with `bun run deploy`.

1. A push to `master` starts `.github/workflows/images.yml`. It checks and
   builds `ghcr.io/updatenighthq/updatenight-server`, `-web` and `-ingest`, tagged
   with the full commit. When server and web are good, their `:live` moves to
   that commit. The one of `-ingest` moves on its own ([ingestion job](ingestion-job.md)).
   While a build runs, only the newest waiting push is built after it, so not
   every commit has an image.
2. A maintainer switches the site (below). A push does not go live by itself.
3. `https://api.updatenight.com/version` and `https://updatenight.com/version.json`
   name the commit that runs.

## Switch the site to a commit

**Needs yes.** On the host, the server first, then the web app. The host must
have about 2.5 GB free, because the old and the new container run side by side.
`docker pull` must work before you go on: the images are public, so when it says
that the image is unknown, that commit was never built. Take a newer one.
Images built before the repository moved (2 January 2027) are still under
`ghcr.io/amajorai/`; use that owner in the commands below for an older commit.

```sh
# The server
free -m
docker service inspect -f '{{.Spec.TaskTemplate.ContainerSpec.Image}}' <server service>   # write it down
docker pull ghcr.io/updatenighthq/updatenight-server:<commit>
docker service update --detach=false --update-order start-first \
  --update-failure-action rollback \
  --image ghcr.io/updatenighthq/updatenight-server:<commit> <server service>
# Then the web app, the same commit
docker service inspect -f '{{.Spec.TaskTemplate.ContainerSpec.Image}}' <web service>   # write it down
docker pull ghcr.io/updatenighthq/updatenight-web:<commit>
docker service update --detach=false --update-order start-first \
  --update-failure-action rollback \
  --image ghcr.io/updatenighthq/updatenight-web:<commit> <web service>
```

The maintainers' release script on the host does this with the same checks.
Do not press Deploy or Reload for these two apps in the hosting panel. The panel
does not know this change, so it can build on the host or start an older image.

## Is the API there the whole time

Run this on another computer before you start, and stop it after the switch. It
prints only the seconds in which the API did not answer.

```sh
while sleep 1; do
  code=$(curl -s -o /dev/null -m 5 -w '%{http_code}' https://api.updatenight.com/ping)
  [ "$code" = 200 ] || echo "$(date -u +%T) $code"
done
```

Without a health check Swarm sends visitors to the new container as soon as its
process starts, which can be a moment too early. This adds one to the server.
**Needs yes:** it restarts the service once.

```sh
docker service update --detach=false --update-order start-first \
  --health-cmd "bun -e \"const r = await fetch('http://localhost:3000/ping'); process.exit(r.ok ? 0 : 1)\"" \
  --health-interval 30s --health-timeout 10s --health-retries 3 \
  --health-start-period 60s <server service>
```

## How the old server stops

Swarm sends the old server SIGTERM once the new one runs. The old one starts no
new job, answers requests for up to 3 more seconds, finishes the requests, mails,
alerts and posts in hand, and ends with exit code 0. What still waits is done by
the new server. The code is in `apps/server/src/stop-server.ts` and
`packages/config/src/server-stop.ts`.

The log of the old container names what was cut, if anything:

- Exit code 1 and `stopped in the middle of: ...`: a step took longer than the
  stop time.
- Exit code 137: Docker killed it, so its stop time is below `SERVER_STOP_MS`.

Docker waits 10 seconds and the server takes 8 at most, which fits nearly every
step. The slowest one, a social post that gets no answer, can take a minute. To
fit that too, set both together. **Needs yes:** it restarts the service once.

```sh
docker service update --detach=false --update-order start-first \
  --stop-grace-period 75s --env-add SERVER_STOP_MS=70000 <server service>
```

## Go back

**Needs yes.** The web app first, then the server, each to the image you wrote
down or to any commit that has one. The old container stays until the new one
runs, and settings stay as they are.

```sh
docker service update --detach=false --update-order start-first \
  --image ghcr.io/updatenighthq/updatenight-web:<commit> <web service>
docker service update --detach=false --update-order start-first \
  --image ghcr.io/updatenighthq/updatenight-server:<commit> <server service>
```

If the image you wrote down was built on the host, use it as it is. If it is gone
there, take a commit from the registry.

`docker service update --detach=false --rollback <service>` is the other way. It
undoes the last change of the service, whatever that was: after a change of a
setting or the health check it does not bring the old image back. Docker also
stops the old container first there, so the site is away for a moment. To avoid
that, give the service `--rollback-order start-first` once, together with a
release.

Then check both version addresses, sign in, and open a tool page. Going back
does not undo changes in the database.

## Still open (#291)

- [ ] Loop above during one release, no line printed. Date and result:
- [ ] Rollback tried on the current host, forward again after it. Date, time it took:
- [ ] Decide whether a push goes live by itself. Workflows hold no secrets here,
      so the host would have to look for a new `:live` with a timer and run the
      release script. **Needs yes.**
