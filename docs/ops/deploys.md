# Deploys

GitHub Actions builds the images, the production host only pulls them. A build
on the host used up its memory and took the site down on 23 December 2026, so
do not build there, also not with `bun run deploy`.

1. A push to `master` starts `.github/workflows/images.yml`. It checks and
   builds `ghcr.io/amajorai/updatenight-server` and `-web`, tagged with the full
   commit. When both are good, `:live` moves to that commit.
2. A maintainer switches the site (below). A push does not go live by itself.
3. `https://api.updatenight.com/version` and `https://updatenight.com/version.json`
   name the commit that runs.

## Switch the site to a commit

**Needs yes.** On the host, the server first, then the web app. The host must
have about 2.5 GB free, because the old and the new container run side by side.

```sh
free -m
docker service inspect -f '{{.Spec.TaskTemplate.ContainerSpec.Image}}' <service>   # write it down
docker pull ghcr.io/amajorai/updatenight-server:<commit>
docker service update --detach=false --update-order start-first \
  --update-failure-action rollback \
  --image ghcr.io/amajorai/updatenight-server:<commit> <service>
```

The maintainers' release script on the host does this with the same checks.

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

## Go back

```sh
# To what ran before the last change of the service
docker service update --detach=false --rollback <service>
# Or to any commit that has an image
docker service update --detach=false --update-order start-first \
  --image ghcr.io/amajorai/updatenight-server:<commit> <service>
```

Then check both version addresses, sign in, and open a tool page. Going back
does not undo changes in the database.

## Still open (#291)

- [ ] Loop above during one release, no line printed. Date and result:
- [ ] Rollback tried on the current host, forward again after it. Date, time it took:
- [ ] Decide whether a push goes live by itself. Workflows hold no secrets here,
      so the host would have to look for a new `:live` with a timer and run the
      release script. **Needs yes.**
