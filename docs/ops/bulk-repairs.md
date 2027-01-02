# Bulk repairs after a release

Repairs of stored rows, safe to run again. All of them only report without
`--write`; `normalize-categories` only reports with `--dry-run`. Those with
`--limit` take 50 rows when it is not given, unless their part says another
number, and a repaired row is not found a second time. Run them after the
release is live, from the root of a checkout of the released commit, on a
machine with the server settings in
`apps/server/.env`. They are not in the server container. A report of a repair
of stored entries also makes no collection or index of its own.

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

## Repository links that an AI answer left broken (#684)

A link with a note behind it, only an owner, or a page such as the releases.
The link is repaired, or taken off when it names no repository. Read the report
first. Star counts of repaired entries come with the next star jobs.

```sh
bun run bulk repo-links
bun run bulk repo-links --write
```

## Double entries (#687)

Merges only the entries you name: the one that stays, then its repeats. A
repeat is archived and its address leads to the entry that stays, which takes
over its views and news, and the repository, docs link and texts that it does
not have itself. A name is left alone when the group has other entries than the
ones named, two repositories, or a repeat that somebody saved. Every other
double entry, story and key stays as it is. A component library goes with its
components, see the next part.

```sh
bun run bulk double-entries --merge papra=papra-64l1ux+papra-kpb4xa,treg=treg-mlsm3g
bun run bulk double-entries --merge papra=papra-64l1ux+papra-kpb4xa,treg=treg-mlsm3g --write
```

Keep the output: the `was` lines hold every value as it was before. Do not use
`POST /api/cron/dedupe-cleanup?apply=1` for this: it chooses by itself what
stays and also archives junk and double stories.

### A component library with its components (#706)

```sh
bun run bulk double-entries --merge paceui=paceui-n7p9dj
bun run bulk double-entries --merge paceui=paceui-n7p9dj --write
```

The report writes nothing. It lists the components that both libraries have,
those only a repeat has and those only the kept one has. For each library and
component it counts what points to it: saves, likes, comments, views, feed
signals, reports, change requests, saved pages, picks, shared stacks, news,
deals, sponsorships, source rows, install files, tool requests, outreach,
picture changes, newsletters and shares. There are no reviews or votes apart
from these: a review is a comment and a vote is a like.

`--write` does this, the components first and the library last:

- A component that only a repeat has moves to the kept library.
- One that both have is archived in the repeat. The kept one takes over its
  views and the texts and pictures it does not have. A draft that is public in
  the repeat becomes public.
- What points to an archived one moves to the kept one, once for each person.
  A second save gives its tags, folders and note to the first one. The second
  row itself stays with the archived entry.
- The repeat is archived. Nothing is deleted.

Picture changes, newsletters, shares and the audit log stay with the archived
entry. Its count of unique visitors is not added, because people who saw both
would count twice.

The group is left alone when it has two repositories, when a sponsorship runs
on something that would be archived, or when a component is archived in the
kept library and public in the repeat. The report names them: restore the
first or archive the second, then run it again.

The old addresses of the library and its component pages lead to the kept
ones. For component pages that is new, so the site has to run the release with
it before you write.

After a stop, run the same command again: it goes on where it was. A second
run after a whole one says that nothing is left to do. To undo, set the values
of the `was` lines back, the last line first, and remove `duplicateOf` from
the entries that were archived.

## Categories in an old spelling (#687)

Brings the categories of every entry into the fixed list and keeps the old
words as tags. Single components are left alone: they have no categories of
their own, and each sync writes the same word to all of them. The report shows each entry with its old and new values. With
`--no-ai` a write does exactly what the report shows; without it the AI is
asked about the words that have no clear category. An entry marked `no
category left` needs one by hand.

```sh
bun run bulk normalize-categories --no-ai --dry-run
bun run bulk normalize-categories --no-ai
```

## Entries without a date, with our own `?ref=`, or without a text (#687)

Each step changes live data and needs approval first. Keep the output of a
write: its lines show the values before and after.

```sh
# A published entry without a publishing date gets the date it was created
bun run bulk entry-dates
bun run bulk entry-dates --write
# Takes ref=updatenight out of the stored links. The site adds it by itself
bun run bulk entry-links
bun run bulk entry-links --write
# Published entries without a tagline or description. The first only lists them
bun run bulk entry-texts --limit 200
bun run bulk entry-texts --limit 10 --preview
bun run bulk entry-texts --limit 200 --write
```

`entry-texts --preview` and `--write` read the repository or website and use
the Claude subscription accounts. Only an empty tagline, description, category
list or tag list is filled, and only when the answer would be good enough to
publish a new entry. The rest is listed with the reason and stays as it is. A
write asks again, so its texts can differ from those of the preview. Exit code
2 means that every account is at its limit: run it again later.

Done when all three report 0, but for the entries `entry-texts` gives a reason
for.

## Stored pictures that are no pictures (#259)

Reads the first bytes of each cover, gallery and component preview picture. A
picture is dead when it answers 404 or 410, is no PNG, JPEG, GIF, WebP or
AVIF, or has a wrong certificate. A timeout, a 403 or a server error changes
nothing. A dead cover gets a new one by the cover rules, else the next good
picture, else none. A gallery picture of our own storage that is the same file
as one before it leaves the gallery too (#315); the file itself stays.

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
Our storage answers 429 after about 600 quick requests. The run then waits and
asks again, so a full run takes some minutes longer. `"unsure"` counts the
pictures that gave no clear answer: each has a line with its address. While it
is not near 0 for our own storage, `"dead"` is only the least there are.

Done when the reports show `"dead":0` and the web log has no new
"isn't a valid image" lines for our own storage.

An entry whose pictures were edited while the run looked at them is counted
as `"changed"` and left alone: run the command again for it. Keep the output
of a write: its lines name every dead picture with the entry and the place it
was in.

## Covers that are GitHub's repository card (#171)

Gives them a real picture: one already stored from the website or README, a
large README picture, the picture the website shares, or a screenshot of the
website. With nothing better the card stays and the entry goes to the back of
the queue. Start with the counts, then a small part, and look at those pages.

```sh
bun run bulk replace-cards
bun run bulk replace-cards --limit 20 --write
bun run bulk replace-cards --limit 500 --write
```

Exit code 2 with `"stopped":true` means GitHub allows no more questions: run it
again in an hour. `needsBrowser` counts entries that only a screenshot can help,
on a machine without Chromium. Done when `replaced` stays 0 and `cards` no
longer falls.

## Components without a picture (#171)

Photographs the live demo on the component's own docs page and stores it with
the colour around it. A page that several components share, that does not open
or that shows no demo gives no picture, and the component keeps showing its name.
It needs Chromium.

```sh
bun run bulk capture-previews
bun run bulk capture-previews --limit 20 --write
bun run bulk capture-previews --limit 500 --write
```

Both commands take 10 entries when `--limit` is not given, may be stopped and
started again, and leave an entry that was edited during the run (`changed`).
On the server they run in the ingestion job's image:
`/opt/updatenight-ingest/run.sh bulk replace-cards --limit 500 --write`.

The same two jobs are cron routes with `?dryRun=1` and `?limit=N` (50 at most):
`POST /api/cron/cover-cards` and `POST /api/cron/component-previews`. The API
server has no Chromium, so there the first takes no screenshots and the second
only counts.

**Undo.** Each change is kept in the collection `entrypicturechanges` with the
pictures before and after. `--undo` counts what can be put back, `--undo
--write` puts it back, the newest first and 500 at a time, and skips a picture
somebody changed since. The routes are the same with `/undo` at the end. The
old and new files both stay in storage.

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
apart later, so the log is the only way to put a row back. Use the code of the
commit that is live, so the site and the stored tags agree on the main form.

The same run moves the people who follow an old spelling to the main form, all
of them and whatever the limit. Who followed both keeps one follow.

**Undo.** Reads the kept output, counts, and with `--write` puts the old tags
back. A row that was edited since is left alone. Follows stay on the main form.

```sh
bun run bulk normalize-tags --undo normalize-tags.log
bun run bulk normalize-tags --undo normalize-tags.log --write
```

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

Read the report and compare each app with the tool. An app that is not the tool
itself, such as the phone app beside a desktop app, goes into `NOT_THE_APP` in
`packages/scraper/src/bulk/app-store-pictures.ts` before the write. Then no
later refresh of the tool adds it either.

## Texts with a character code such as `&#x27;` in them (#679)

The component reader did not know hex codes, so 83 components of 18 libraries
were stored with `&#x27;` for an apostrophe (counted on 31 Dec 2026). This
turns each code in a tagline or description into its character and changes
nothing else. It reads no library and uses no AI. Keep the output: every line
has the old and the new text.

```sh
bun run bulk entry-codes --limit 500
bun run bulk entry-codes --limit 500 --write
# What is left: total should be 0
curl -s 'https://api.updatenight.com/api/entries?kind=component&limit=100&q=x27'
```

An entry that was edited since the run read it is left alone. A code that was
cut off at the end of a text is no code any more: correct it in the admin pages.

## Component names with a copy button in them (#697)

This reads the library again and has no report-only form: it writes at once. A
component that the library no longer has becomes a draft.

Read `egui` again: 29 of its components are named like
`Struct Button &nbsp; Copy item path` (#697). Left after it, should be 0:

```sh
bun run bulk components --library egui
curl -s 'https://api.updatenight.com/api/entries?kind=component&limit=100&q=Copy%20item%20path' \
  | grep -o 'Copy item path"' | wc -l
```
