# Bulk repairs after a release

Repairs of stored rows. All of them only report without `--write` and are safe
to run again. The first two stop at `--limit` (50 when it is not given), and a
repaired row is not found a second time. Run them after the release is live, from the root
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

An entry whose pictures were edited while the run looked at them is counted
as `"changed"` and left alone: run the command again for it. Keep the output
of a write: its lines name every dead picture with the entry and the place it
was in.

## Tags and topics in an old spelling (#249)

Brings stored tags of entries and topics of news into their main form
("agents" to "ai-agents"). Stops at `--limit` (5000 when it is not given).
Read the report first: it shows samples and the tags that look alike but are
not merged.

```sh
bun run bulk normalize-tags
bun run bulk normalize-tags --write | tee normalize-tags.log
```

A write logs one line per changed row with its id and the tags before and
after. Keep that output: two spellings that became one tag cannot be told
apart later, so the log is the only way to put a row back.

## App store pictures for stored tools (#121)

New tools get this on their own. For tools stored earlier it looks for an app
on the website of each tool, copies the pictures of its App Store or
Google Play page into the free places (four pictures in all), and adds the "Mobile Apps"
category. It never replaces a picture except a GitHub preview card, uses no
AI, and waits 3.5 seconds between tools: Apple allows about 20 questions a
minute. It has no limit of its own, so run it in parts.

```sh
bun run bulk store-pictures --limit 200
bun run bulk store-pictures --limit 200 --write
```

A tool without an app is looked at again each time, so give the next part
`--skip` with the number of tools passed that got no app.
