# Self library contract

The self library is what a person tells Update Night they love (the picks of
the onboarding) and what they say about single cards ("Not interested",
"More like this"). This file is the contract between the web app and the API.

## Part A: onboarding, For you seeded from the picks, card actions

Every route below is on the API server and called by name. When a call fails
(network error, any non-2xx), the web app falls back as described under each
route, so the flow keeps working.

### Where it is kept

- Browser: `localStorage["un_self_library_v1"]`, a `SelfLibraryState`
  (`apps/web/src/lib/self-library.ts`). Visitors only ever use this copy.
- Account: the routes below, only when signed in (`authClient.getSession()`
  has a user). A failed call keeps the browser copy and never shows an error.

```ts
type PickKind = "tool" | "mcp" | "skill" | "component-library" | "outlet";
type OnboardingStepId = "tools" | "build" | "news";

interface OnboardingCandidate {
  categories: string[];
  href: string;        // entry page, or publisher page for an outlet
  id: string;          // entry _id, or brand _id for an outlet
  kind: PickKind;
  logo: string;        // required: tiles without a real logo are not offered
  name: string;
  slug: string;
  tagline?: string;
}

interface SelfLibraryPick extends OnboardingCandidate {
  pickedAt: string;    // ISO date
}

interface CardFeedbackTarget {
  categories?: string[];   // entries: For you leans towards or away from them
  id: string;
  kind?: string;           // entries: catalog kind
  name: string;            // what the confirmation says
  outletSlug?: string;     // news: the publisher
  type: "entry" | "news" | "post";
}

type CardFeedbackAction = "not-interested" | "more-like-this";
type CardFeedbackSurface = "feed" | "for-you" | "directory";

interface SelfLibraryState {
  completedAt: string | null;
  dropped: string[];       // candidateKey of tiles removed with the cross
  feedback: Record<string, {   // key: `${type}:${id}`
    action: CardFeedbackAction;
    at: string;
    serverId?: string;     // the id POST /api/me/feedback returned
    target: CardFeedbackTarget;
  }>;
  picks: SelfLibraryPick[];
  skipped: OnboardingStepId[];
}
```

`candidateKey` is `outlet:<id>` for an outlet and `entry:<id>` for anything
else.

### Endpoints

All paths are on the API host (`NEXT_PUBLIC_SERVER_URL`), with the session
cookie (`credentials: "include"`). JSON in and out.

#### 1. Onboarding candidates (no route of their own)

The `/onboarding` page builds its steps on the server from the catalog lists
(`apps/web/src/lib/onboarding-candidates.ts`):

- `GET /api/entries?kind=<kind>&limit=60&sort=stars&withTotal=false` for each
  kind of the step. Entries with a maker logo come first, then GitHub owner
  avatars. Entries without any logo are not offered.
- `GET /api/brands?kind=outlets`, sorted by `newsCount`. Outlets without a
  logo are not offered.
- The kinds take turns, there is one tile per logo, and each step keeps at
  most 48. A removed tile is replaced from the rest of those 48; when they
  run out the grid gets one tile shorter.
- A step with no candidates is left out. With none at all the page shows an
  error state with a retry.

Step kinds: `tools` = `tool` + `mcp`; `build` = `skill` + `component-library`;
`news` = `outlet`.

A tile is built from a list item like this, and the API builds a pick (route
2) the same way:
- `href`: `/tools/<slug>`, `/mcp/<slug>`, `/skills/<slug>`,
  `/libraries/<slug>` (URL-encoded) for an entry; `/publishers/<slug>`
  (URL-encoded) for an outlet.
- `logo` of an entry: its maker's logo, else its own `https://` logo, else
  `https://github.com/<owner>.png?size=96` for the owner of its GitHub
  repository. Of an outlet: its logo.
- `tagline`: the entry's tagline, or the outlet's description.
- `categories`: the entry's categories; `[]` for an outlet.

#### 2. `GET /api/me/picks`

Auth: signed in (401 otherwise).

Response 200:

```json
{
  "picks": [
    {
      "id": "6b091ce761e4a21e2900acf1",
      "kind": "tool",
      "name": "Shotgun",
      "slug": "shotgun",
      "href": "/tools/shotgun",
      "logo": "https://github.com/glebkudr.png?size=96",
      "categories": ["Developer Tools"],
      "tagline": "...",
      "pickedAt": "2026-12-09T05:09:18.450Z"
    }
  ],
  "completedAt": "2026-12-09T05:09:19.705Z"
}
```

`picks` are full `SelfLibraryPick` objects, so For you can draw them without
a second read, in the order they were saved. The account keeps only each
pick's `id`, `kind` and `pickedAt`; the rest is read from the published entry
or the news outlet on every answer (see route 1 for the rules), so a pick
whose entry was unpublished or deleted since, or that has no logo any more,
is left out. `completedAt` is null until the onboarding was finished or
skipped to the end. An account that never saved answers
`{ "picks": [], "completedAt": null }`.

Called when For you mounts, signed in. A 2xx with an array replaces the
browser's picks and `completedAt`, so a second device shows the same For you.
Fallback: the browser copy.

#### 3. `PUT /api/me/picks`

Auth: signed in (401 otherwise).

Request:

```json
{
  "picks": [{ "id": "6b091ce761e4a21e2900acf1", "kind": "tool" }],
  "dropped": ["entry:6b091ce761e4a21e2900acf9"],
  "skipped": ["news"],
  "completed": true
}
```

The request replaces the whole set. The API sets `pickedAt` for new picks and
keeps it for old ones. When `completed` is true and the account has no
`completedAt`, the API sets it; it never changes or clears it after.

Each pick is looked up: an `outlet` among the news outlets, any other kind
among the published entries of the kinds `tool`, `mcp`, `skill` and
`component-library` (the entry's own kind is kept). An id that is not found
there, or has no logo, is dropped; so is a second copy of the same pick.

Checked:
- `picks`: required, at most 200, each `{ id, kind }` with `kind` one of
  `tool`, `mcp`, `skill`, `component-library`, `outlet`;
- `dropped`: optional, at most 500 `entry:<id>` or `outlet:<id>`;
- `skipped`: optional, at most 3 of `tools`, `build`, `news`;
- `completed`: optional boolean.

Anything else answers 400 and stores nothing. `dropped` and `skipped` are
checked but not kept: no client reads them back from the account, the
browser copy keeps them.

Response 200: the same shape as `GET /api/me/picks`.

Called:
- on Continue at every step;
- at the end of the onboarding (the last Continue, or Skip on the last step).

Fallback: the browser copy. Nothing is shown to the person.

#### 4. `POST /api/feed/for-you` (what the web app calls) and `GET /api/feed/for-you`

For you learns by itself, per person. Every page is ranked from what the
person did, each signal weighted and fading with a 21-day half-life (picks
and "Not interested" do not fade):

| Signal | Weight | From |
| --- | --- | --- |
| Pick (onboarding) | 6 | browser body, lasting |
| More like this | 5 | browser body and the account |
| Save | 4 | account (`Save`) |
| Like a post | 3 | account (`CommunityPost.likedBy`) |
| Reply to a post | 3 | account (a `CommunityPost` with `replyToId`) |
| Share | 3 | browser signals and the account |
| Read (4 s mostly on screen) | 2 | browser signals and the account |
| Open (a link in the card) | 1.5 | browser signals and the account |
| Entry page view | 1 | account (`View`, 90 days) |
| Not interested | -8 | browser body and the account, lasting |

Each signal adds weight to the features of its card (maker, category, kind,
tag, topic, author); a candidate scores its taste match plus popularity and
freshness. Rows are spread out (no maker or source twice in 4 rows, no run of
3 of one kind of card) and every 5th row explores outside the taste. The
reason line names the signal that weighed most. Polls do not exist yet; a
vote would be one more row of this table.

POST body (a visitor may call it too; signed in, the account's signals are
added):

```json
{
  "limit": 12,
  "exclude": ["entry:6b09...", "news:6b0a..."],
  "picks": [{ "id": "6b09...", "kind": "tool", "name": "Cursor", "categories": ["Code Editors"] }],
  "feedback": [{ "action": "more-like-this", "type": "entry", "id": "6b09..." }],
  "signals": [{ "action": "dwell", "type": "news", "id": "6b0a...", "at": "2026-12-11T09:00:00.000Z" }]
}
```

`exclude` holds the rows already shown (for "More for you" and the re-rank
under a card). The answer adds `learned`, the count of signals it used.

GET: query `page` (1-based), `limit`; signed in only (401 otherwise), from the
account's signals alone.

Response 200:

```json
{
  "items": [
    { "kind": "entry", "reason": "Because you love Shotgun", "entry": { "...": "an item of GET /api/entries" } },
    { "kind": "news", "reason": "From The Verge, one of your sources", "story": { "...": "an item of GET /api/news" } },
    { "kind": "post", "reason": "Because you follow Ada", "post": { "...": "an item of the community feed" } }
  ],
  "learned": 23,
  "limit": 12,
  "more": true
}
```

GET adds `"page": 1`.

- `entry` has the shape of an item of `GET /api/entries`: `_id`, `kind`,
  `slug`, `name`, `tagline`, `pricing`, `categories`, `ogImage`, embedded
  `brand`, `repoUrl` and `github`.
- `reason` is required for `entry` and `news`, and optional for `post`. It is
  one short line in plain words. The feed does not print it on the row: it
  is the first line of the row's "..." menu, for the person who asks why.
- The API leaves out anything the account marked not interested, and its
  picks themselves.

Fallback (an error or empty `items`): the browser builds up to 12 rows.
- Entries: for the top 3 categories of the picks, with "More like this"
  counted twice, `GET /api/entries?category=<c>&limit=12&sort=stars&withTotal=false`.
  The categories take turns.
- News: the stories of picked outlets from `GET /api/news?limit=50`, plus
  `GET /api/news?q=<name>&limit=3` for the first 2 non-outlet picks.
- Two entries, then a story. Hidden cards and the picks themselves are
  skipped.
- Reasons it writes:
  - "Because you love X"
  - "More like X, as you asked"
  - "More in {category}"
  - "From X, one of your sources"
  - "About X, which you love"

#### 5. `POST /api/me/feedback`

Auth: signed in (401 otherwise).

Request:

```json
{
  "action": "not-interested",
  "surface": "for-you",
  "target": { "type": "entry", "id": "6b091cf361e4a21e2900ad0a" }
}
```

`action` is `not-interested` or `more-like-this`. `surface` is `feed`,
`for-you` or `directory`. `target.type` is `entry`, `news` or `post`.

Response 201:

```json
{ "id": "fb_01HF...", "action": "not-interested", "createdAt": "2026-12-09T05:12:00.000Z" }
```

A second signal for the same target replaces the first: one signal per target
per account.

Called on either card action, signed in. The web app keeps `id` as
`serverId` for the undo.

Fallback: kept in the browser only. The card leaves, or the note shows, at
once in any case.

#### 5b. `POST /api/me/signals`

Auth: signed in (401 otherwise). Body: `{ "signals": [...] }`, 1 to 50 items
of the `signals` shape above (`open`, `dwell` or `share`). Response 202
`{ "stored": n }`. At most 120 per person per minute are kept; the rest are
dropped quietly. Kept 180 days.

The web app keeps the last 300 in `un_for_you_signals_v1` (one open or read
of a card per half hour) and, signed in, sends them in batches every 2.5 s.

#### 6. `DELETE /api/me/feedback/:id`

Auth: signed in, owner only (404 for anyone else's id).

Response: 204, no body.

Called on Undo, from the snackbar after "Not interested" or the inline note
after "More like this", when the signal has a `serverId`. The browser copy is
removed either way.

### Components

All props are exact. `?` marks an optional prop.

#### `OnboardingFlow`
`apps/web/src/components/onboarding/onboarding-flow.tsx`

```ts
{ importer: OnboardingImporter | null; pools: OnboardingPool[] }
```

- Up to three steps, each a grid of 12 tiles. The picks are saved after them.
- A signed-in member then gets `ImportStep`, to fill their profile. It is not
  one of `ONBOARDING_STEPS`, so it is never sent with the picks.
- A removed tile is replaced in its own place from the waiting pool, and focus
  stays in that place.
- A tile whose logo fails to load is swapped the same way, without being
  recorded as dropped.
- Each step has short progress marks and one question. Only the first step has
  a line under it.
- `StepActions` (`step-actions.tsx`) stays at the foot with Skip and Continue.
  On the last step Continue reads "Show my feed", or what `label` says. The count ("N selected") is
  read out to screen readers and not shown.
- The end goes to `/?sort=for-you` (For you). The old `/?sort=trending`
  now opens the Trending tab, or For you while Trending is hidden.

#### `PickTile`
`apps/web/src/components/onboarding/pick-tile.tsx`

```ts
{
  candidate: OnboardingCandidate;
  fresh: boolean;          // came in for a removed tile: rises in
  onBroken: () => void;    // its logo did not load
  onRemove: () => void;
  onToggle: () => void;
  picked: boolean;
  slot: number;            // place in the grid, data-slot
}
```

- The tile is a `<button aria-pressed>`. Picked, it is solid (`bg-foreground`)
  with a check.
- The cross is a separate button: "Hide {name} and show another". It shows on
  hover, keyboard focus, or always on touch.

#### `PickLogo`
`apps/web/src/components/onboarding/pick-tile.tsx`

```ts
{ candidate: Pick<OnboardingCandidate, "logo">; className?: string; onBroken?: () => void }
```

The logo on a white chip. GitHub avatars fill the chip; maker logos keep a
margin.

#### `ForYouFeed`
`apps/web/src/components/community/for-you-feed.tsx`

```ts
{ authenticated: boolean; onStories?: (ids: Set<string>) => void }
```

- Rendered at the top of the For you tab.
- With picks: a "Shaped by your N picks" strip ("Learning from M things you
  did" once there are signals) with "Edit picks", then the ranked rows.
- Without picks: one invite row, "Pick what you love", linking to
  `/onboarding`, then the ranked rows when it has anything to learn from
  (signed in, or a signal in this browser).
- "More like this" or "Not interested" on a row keeps the rows above it and
  ranks the ones under it again. "More for you" adds 12 more (up to 96).
- `onStories` passes the ids of the news it shows, so the feed below does not
  repeat them.

#### `FeedEntryCard`
`apps/web/src/components/community/feed-entry-card.tsx`

```ts
{ entry: DiscoveryEntry; reason?: string; surface?: CardFeedbackSurface /* default "for-you" */ }
```

A catalog entry as a feed row: its logo, the name, a kind pill, the tagline
and its picture, plus the card actions menu, which says the reason.

#### `FeedNewsCard` and `FeedPostCard` (changed)

New props: `reason?: string` and `surface?: CardFeedbackSurface` (default
`"feed"`). Both take the card actions menu, which says the reason.

#### `CatalogEntryCard` and `ComponentListCard` (changed)

New prop: `feedback?: CardFeedbackSurface`.
- When set, the card's "..." menu also has "Not interested" and "More like
  this".
- The directory passes `"directory"`.
- Library and profile cards do not pass it, on purpose.

#### `useCardFeedback`
`apps/web/src/components/card-feedback/card-feedback.tsx`

```ts
useCardFeedback(target: CardFeedbackTarget, surface: CardFeedbackSurface): CardFeedback

interface CardFeedback {
  gone: boolean;          // not interested and done leaving: render nothing
  leaving: boolean;       // folding away
  more: boolean;          // "more like this" is on
  moreLikeThis: () => void;
  notInterested: () => void;
  noting: boolean;        // the inline note shows right now
  returned: boolean;      // came back with Undo
  target: CardFeedbackTarget;
  triggerKey: string;     // data-feedback-trigger of the menu button
  undoMore: () => void;
}
```

- "Not interested" folds the card away and shows a Sonner snackbar with Undo
  (7 s). Focus goes to Undo, then back to the card's menu button.
- "More like this" keeps the card and shows an inline note with Undo.

#### Card action pieces
`apps/web/src/components/card-feedback/card-feedback.tsx`

- `CardFeedbackMenu`: `{ className?: string; feedback: CardFeedback; label: string }`.
  The "..." button and its menu, for cards that have no menu of their own.
- `CardFeedbackItems`: `{ feedback: CardFeedback; separated?: boolean }`. The
  two items, for a card's existing menu.
- `MoreLikeThisNote`: `{ className?: string; feedback: CardFeedback }`. The
  inline confirmation.
- `UnlessHidden`: `{ children: ReactNode; target: Pick<CardFeedbackTarget, "id" | "type"> }`.
  Renders nothing once that target is not interested.
- `feedbackMotion(feedback: CardFeedback): string`. The leave and return
  classes.
- `CARD_MENU_TRIGGER: string`. The classes of the "..." button.

#### `EntryCardFrame`
`apps/web/src/components/card-feedback/entry-card-frame.tsx`

```ts
{ card: ReactNode; className?: string; facts: ReactNode | null; feedback?: CardFeedback }
```

A catalog card with its facts line under it. The "More like this" note takes
the place of the facts line while it shows.

### Keyboard and touch

- Every tile, cross, menu and Undo can be reached with Tab and has a visible
  focus ring.
- Menus open with Enter or Space, move with the arrow keys and close with
  Esc, returning focus to the "..." button.
- After a swap, focus stays in the same grid place. A new step focuses its
  heading.
- On touch screens the tile cross always shows.

### Routing

- `/onboarding`: no index, no footer.
- Sign-up without an explicit redirect goes to `/onboarding`.
- The onboarding ends on `/?sort=for-you`, the For you tab.

## Part B

The browser extension save contract is in `self-library-contract-extension.md`.
