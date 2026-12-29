# Bulk repairs after a release

Two repairs of stored rows. Both only report without `--write`, stop at
`--limit` (50 when it is not given) and are safe to run again: a repaired row
is not found a second time. Run them after the release is live, from the root
of a checkout of the released commit, on a machine with the server settings in
`apps/server/.env`. They are not in the server container.

## Trending repos that gave up without a product name (#296)

Takes only rows with the stored error `extract: answer had no product name`
that gave up and made no entry or story.

```sh
bun run bulk requeue-no-name
bun run bulk requeue-no-name --write
# Read them again. This uses the Claude subscription accounts
bun run bulk extract --kind trending
```

Rows of another kind in the report need `extract` without `--kind`. Done when
the first command reports 0 rows. `bun run bulk failures` shows new failures.

## Stored pictures that are no pictures (#259)

Reads the first bytes of each cover, gallery and component preview picture. A
picture is dead when it answers 404 or 410, is no PNG, JPEG, GIF, WebP or
AVIF, or has a wrong certificate. A timeout, a 403 or a server error changes
nothing. A dead cover gets a new one by the cover rules, else the next good
picture, else none.

```sh
# Files in our own storage. A large limit shows all of them
bun run bulk pictures --limit 5000
bun run bulk pictures --slug holyclaude --write
bun run bulk pictures --limit 5000 --write
# Pictures on other sites too: read the report before the write
bun run bulk pictures --external --limit 5000
bun run bulk pictures --external --limit 5000 --write
# New covers for entries that are left without one
bun run bulk covers --only-github-cards
```

The writes need the storage keys, and Playwright's Chromium for screenshots.
Without Chromium a new cover is stored as pending and `covers` tries it again.
Done when the reports show `"dead":0` and the web log has no new
"isn't a valid image" lines for our own storage.
