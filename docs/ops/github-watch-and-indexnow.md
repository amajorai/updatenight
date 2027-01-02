# GitHub watch and IndexNow

Both are off until they get their settings (#174). **Switching on needs yes:**
new settings restart the service, so give them together with a release, not in a
restart of their own.

- **GitHub watch** looks for new commits in the repositories of the catalog and
  reads the components of a changed library again. No AI.
- **IndexNow** tells search engines which pages are new or changed. What an
  admin publishes or changes is sent at once. What the import jobs publish is
  sent by the server itself, once an hour. Pages of single components are left
  out there, they are not for search.

## Settings

| Setting | Where | Without it |
| --- | --- | --- |
| `GITHUB_WATCH_ENABLED=true` | server | The call answers `skipped` and does nothing |
| `CRON_SECRET` | server | The call answers 401 |
| `GITHUB_PUBLIC_TOKEN` | server | 60 GitHub API requests an hour instead of 5,000, shared with the star counts. New commits are still found, but fewer libraries are read again |
| `INDEXNOW_ENABLED=true` | server and web | Nothing is sent, `/indexnow-key.txt` answers 404 |
| `INDEXNOW_KEY` | server and web, the same | The same. Also when it is not 8 to 128 letters, digits or dashes |
| `SITE_URL=https://updatenight.com` | server | Pages are sent under the wrong address |

The switches must be exactly `true`. The token is a fine-grained one that can
only read public repositories, never one with more rights. The IndexNow key is
new and random (`openssl rand -hex 16`). It is no secret: the site shows it.

## Switch on

**Needs yes.** On the host, as part of [Switch the site to a commit](deploys.md).

1. See which settings are there. This prints the names only:

   ```sh
   docker service inspect -f '{{range .Spec.TaskTemplate.ContainerSpec.Env}}{{println .}}{{end}}' \
     <server service> | cut -d= -f1 | grep -E 'GITHUB|INDEXNOW|CRON_SECRET|SITE_URL'
   ```

2. Read the token without showing it. Skip this if the server has it already.

   ```sh
   read -rs GITHUB_PUBLIC_TOKEN && export GITHUB_PUBLIC_TOKEN
   ```

3. Add these lines to the `docker service update` of the release. A name without
   a value takes it from the shell, so the token is not in the process list.

   ```sh
   # server
   --env-add GITHUB_WATCH_ENABLED=true --env-add GITHUB_PUBLIC_TOKEN \
   --env-add INDEXNOW_ENABLED=true --env-add INDEXNOW_KEY=<key> \
   --env-add SITE_URL=https://updatenight.com \
   # web
   --env-add INDEXNOW_ENABLED=true --env-add INDEXNOW_KEY=<key> \
   ```

   Then `unset GITHUB_PUBLIC_TOKEN`. Save the same settings in the hosting panel
   too, without a deploy there, or its next deploy removes them.

4. Publish nothing in the admin before the site shows the key:

   ```sh
   curl -fsS https://updatenight.com/indexnow-key.txt
   ```

5. Run the watch once by hand. `/etc/updatenight/cron-secret.header` holds the
   single line `x-cron-secret: <CRON_SECRET>` (mode 600). Make it if this host
   does not have it.

   ```sh
   free -m
   curl -sS -X POST -H @/etc/updatenight/cron-secret.header \
     'https://api.updatenight.com/api/cron/github-watch?limit=50'
   ```

6. When the check below is good, add this line to the crontab of root:

   ```
   20 * * * * curl -fsS -X POST -H @/etc/updatenight/cron-secret.header 'https://api.updatenight.com/api/cron/github-watch?limit=50' >> /var/log/updatenight-github-watch.log 2>&1
   ```

## Check

Read the log with `scripts/ops/container-logs.sh <server service> 10`.

**GitHub watch.** The call answers within 8 seconds:

| Answer | Meaning |
| --- | --- |
| 200 with counts | Done |
| 202 `running` | Still going. The counts come in the log as `github-watch: done` |
| 409 | The run before is still going, this call did nothing |
| 200 `skipped` | The switch is off |
| 401 | The secret is missing or wrong |
| 500 | It failed. The log has `github-watch: failed` and the reason |

`errors` should be near 0. The log has a line with the reason for each one, and
the watch tries it again later. A repository that is gone or private counts as
`unavailable`. The first visit to a repository only notes its newest commit, so
`changed` can stay 0 on the first day. Each repository is looked at once in 6
hours at most, 50 in a call unless `limit` says otherwise, never more than 200.
Look at `free -m` again after the first run that has `librariesResynced`.

**IndexNow.** Save one published tool in the admin. The log then has
`[indexnow] 1 URLs sent, answered 200`.

| Answer | Meaning |
| --- | --- |
| 200 | Taken |
| 202 | Taken, the key is checked later. Normal for a new key |
| 403 | The key file is missing or has another key |
| 422 | The pages are not of this site: check `SITE_URL` |
| 429 | Too many requests. Only the hourly look sends its pages again |

The server starts its hourly look 5 minutes after it starts. The first one only
notes the time, so older pages are not sent: the sitemap has them. Later ones
say `[indexnow] sweep: 12 new pages sent` when there was something new. When
the answer is not 200 or 202 the log says so, and the next hour sends the same
pages again, up to 7 days back.

A failed ping never stops or delays the publishing. It is given up after 10
seconds, and the page is still in the sitemap.

## Undo

Remove the crontab line. That stops the watch without a restart. To switch
either one off on the server as well (**needs yes**, it restarts the service):

```sh
docker service update --detach=false --update-order start-first \
  --env-add GITHUB_WATCH_ENABLED=false --env-add INDEXNOW_ENABLED=false <server service>
```

For IndexNow do the same on the web app, and change both in the hosting panel.
Going back to an older image keeps the settings, `--rollback` takes them back
too if they came with that release. What was read or sent stays, and does no harm.
