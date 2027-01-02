# Switches that wait for a yes

Everything here is built and off. **Each row needs a yes of its own**, and new
settings restart the service, so give them together with a release, never in a
restart of their own. Steps are in [Switch the site to a commit](deploys.md).

A switch is on only when it is exactly `true`. Keys are made on the server with
`openssl rand -hex 32`, never copied into an issue, a commit or a chat. Save the
same settings in the hosting panel too, without a deploy there, or its next
deploy removes them.

## Answer these

| | What people get | Costs or risk | Settings on the server |
| --- | --- | --- | --- |
| #390 | A full refund ends the Lifetime plan it came from | None. Until then a refunded plan stays | No setting: add `order.refunded` to the events of the live Polar webhook |
| #290 | Notifications in the browser, for those who turn them on | None, no paid service | `WEB_PUSH_ENABLED=true`, `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` |
| #124 | Members send new stories and entries to their own address | Requests to addresses members choose. Private networks are refused | `EVENT_WEBHOOKS_ENABLED=true`, `EVENT_WEBHOOKS_SECRET_KEY` |
| #136 | Pro members also post to their own Bluesky or Mastodon | Posts to other networks, only when the member picks it for that post | `SOCIAL_LINKS_ENABLED=true`, `SOCIAL_LINKS_ENCRYPTION_KEY` |
| #170 | A profile filled from a resume | Reads files of strangers, so the server is prepared first, see below | `RESUME_IMPORT_ENABLED=true` |
| #248 | Tools linked in public posts come into the directory | AI use: at most 20 links every 4 hours | `REFERENCE_IMPORT_ENABLED=true` |
| #120 | Articles of our own about a story that several sources reported, marked as compiled by AI | AI use: at most 4 questions a day. They go out without a person reading them first | `AUTO_SCRAPE_COMPILE=true`, and `AUTO_SCRAPE_ENABLED=true` as now |

#174 (GitHub watch and IndexNow) has its yes. It goes on with the next release,
see [GitHub watch and IndexNow](github-watch-and-indexnow.md).

## Before and after

**Keys that must stay.** `EVENT_WEBHOOKS_SECRET_KEY`, `SOCIAL_LINKS_ENCRYPTION_KEY`
and the `VAPID` pair seal or sign what members set up. With a new key their
webhooks, linked accounts and browsers have to be set up again, so save them
where the other server keys are saved.

- **#390:** in Polar, open the live webhook and add the event. No restart. Proof
  is the first real refund of a Lifetime purchase. Make no test payment.
- **#290:** `bunx web-push generate-vapid-keys` on the server makes the pair.
  `VAPID_SUBJECT` is a `mailto:` or `https:` address. Proof: on `/account`,
  Alerts shows "This browser", and one alert arrives with the tab closed.
- **#124:** proof is a test event to an address of ours, with a signature that
  checks out. `/api/event-webhooks` no longer answers 404.
- **#136:** proof is one post from a test account on each network, then an
  unlink. Set `PRIVACY_UPDATED` in `legal-meta.ts` to the day of the release.
- **#170:** before the yes, the reader of the files needs a system user of its
  own and 1 GB of free memory on the server. Proof is a made-up resume on a test
  account. Nothing is saved before Save, and the file is not kept.
- **#248:** count first, which works while it is off and writes nothing:
  `POST {API_URL}/api/cron/reference-import?dryRun=1` with the header
  `x-cron-secret`. Read the number before the yes for the older posts.
- **#120:** proof is the first article on `/news` with its mark and its sources.

## Back

Set the switch to `false` with the next update of the service. Nothing is
deleted: linked accounts, webhooks and articles stay and come back with the
switch. For #390, take the event off the webhook.

## Not asked now

Decided on 2 January 2027, all stay off: domain rating (#252), outreach mail
(#152), admin mail addresses (#150), the apps and the extension in the stores
(#156, #160), partner perks (#158).
