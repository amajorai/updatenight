# Self library contract, Part B: the browser extension

Part A (web) is in `self-library-contract.md`.


The browser extension (`apps/extension`) saves any web page, link, image or
selection into the person's private library. It saves from the popup's Save
view, from four right-click menu items and from the Alt+Shift+S shortcut.

All routes below are on `API_BASE` (`https://api.updatenight.com` in
`apps/extension/lib/api.ts`). They need the bearer token from the device
sign-in (`lib/storage.ts` `getToken`), sent as `Authorization: Bearer <token>`.
They are on the API in `packages/api/src/routes/me-library.ts` (tests in
`me-library.test.ts`). Every query filters on the signed-in user, and an item
id that is someone else's answers 404. The web library lists the same items
on `/library` under "Saved pages" through `GET /api/me/library/items`
(`?q=&type=&folderId=&before=&limit=`, answers `{ items, nextBefore }`;
`folderId` is the id of a folder, or `none` for the pages in no folder).
The extension does not pretend a call worked:
- a 404 shows the error state with Retry;
- 401 and 403 show "Sign in again";
- 402 and 429 show "Saved is full" with the server's `error` text;
- any other non-2xx, a network failure or a body without an item shows "Could
  not save";
- an address over 2,048 characters, the most the API keeps, is not sent: the
  extension says it is too long and offers no Retry;
- with `navigator.onLine === false` no request is sent and the offline state
  shows.

Client: `apps/extension/lib/self-library.ts`. Every error body may be
`{ "error": "<plain words>" }`.

### Types

```ts
type SaveType = "tool" | "repo" | "mcp" | "skill" | "component" | "article" | "news" | "video";

type SaveSource =
  | "popup"
  | "context-page"
  | "context-link"
  | "context-image"
  | "context-selection"
  | "shortcut";

interface LibraryItem {
  _id: string;
  url: string;                 // what was saved (the link's address for a link save)
  canonicalUrl: string | null; // <link rel="canonical"> or og:url of the page
  title: string;
  description: string;
  cover: string | null;        // og:image, or the image for an image save
  favicon: string | null;
  siteName: string | null;     // og:site_name
  type: SaveType;
  tags: string[];
  note: string;
  folderId: string | null;
  folder: { _id: string; name: string } | null;
  entryId: string | null;      // the directory entry the save links to
  entry: { _id: string; kind: string; slug: string; name: string; logo: string | null } | null;
  selection: string | null;    // the selected text, for a selection save
  imageUrl: string | null;     // the image, for an image save
  private: true;               // a library item is never public
  source: SaveSource;
  createdAt: string;           // ISO 8601
  updatedAt: string;
}

interface LibraryFolder { _id: string; name: string; itemCount?: number }
```

### Endpoints

#### 1. `GET /api/me/library/lookup?url=<encoded url>`

Is this address already in the person's library? The extension sends the
page address without its `#hash`. The API should match it against `url` and
`canonicalUrl`, ignoring a trailing slash and `www.`.

Response 200: `{ "item": LibraryItem }` or `{ "item": null }`.

Called when the popup opens. When it fails (404 today), the popup treats the
page as not saved and shows the save form; the lookup is the only call that
fails quietly.

#### 2. `POST /api/me/library/items`

Request body:

```json
{
  "url": "https://github.com/astral-sh/uv",
  "canonicalUrl": null,
  "title": "astral-sh/uv",
  "description": "An extremely fast Python package and project manager, written in Rust.",
  "cover": "https://opengraph.githubassets.com/.../astral-sh/uv",
  "favicon": "https://github.githubassets.com/favicons/favicon.png",
  "siteName": "GitHub",
  "type": "repo",
  "tags": ["python", "packaging"],
  "note": "Try it for the CLI rewrite.",
  "folderId": "6b0...",
  "entryId": null,
  "selection": null,
  "imageUrl": null,
  "source": "popup"
}
```

Required: `url` (http or https), `title`, `type`, `tags` (may be empty),
`note` (may be empty), `folderId` (may be null), `source`. Optional:
`canonicalUrl`, `description`, `cover`, `favicon`, `siteName`, `entryId`,
`selection`, `imageUrl`.

What each save sends:
- page (popup, "Save page to Update Night", Alt+Shift+S): the page as read.
- link ("Save link to Update Night"): `url` is the link, `title` the link's
  words, `note` is "Found on <page url>", `cover` null.
- image ("Save image to Update Night"): the page's `url`, `imageUrl` and
  `cover` the image (null for a `data:` image), `description` the image's alt
  text when it has one.
- selection ("Save selection to Update Night"): the page's `url`, `selection`
  the selected text (at most 5000 characters) and `note` the same text.

The popup sends what the person edited (title, description, type, tags, note,
folder). The right-click and shortcut saves send the detected values and the
last folder used in the popup.

Response:
- 201 `{ "item": LibraryItem, "created": true }`: a new save.
- 200 `{ "item": LibraryItem, "created": false, "added": boolean,
  "notAdded": ("tags" | "note" | "selection" | "image")[] }`: the address was
  already saved. The API does not make a second item. It adds what is new to
  the one that is there: new tags, the note and the selection under the old
  text, and the picture (also as the cover) when the item has none. Title,
  description, type and folder stay, and the "Found on" note of a link save is
  left out. `added` says that something was written. `notAdded` names what had
  no room (30 tags, 10,000 characters of note or selection, one picture).
  The extension shows "Already in Saved", or "Added to your earlier save" when
  `added` is true. When `notAdded` is not empty, the popup says so and keeps
  the typed words in the form.

A 2xx answer without `item._id` counts as an error, never as a save.

#### 3. `DELETE /api/me/library/items/:id`

The Undo of a save. Response 204 (or 200). Any other answer keeps the save
and says "Undo did not go through ... It is still in Saved."

#### 4. `GET /api/me/folders`

Response 200: `{ "folders": LibraryFolder[], "unfiledCount": number }`, the
folders in the order to show. `unfiledCount` is how many saved pages are in
no folder, the pages of a deleted folder among them.

Folders are the `Collection` documents
(`packages/api/src/models/collection.model.ts`). While this route answers 404,
the extension reads the same documents from the route the web library uses
today, `GET /api/library/collections` (a bare array). If both fail, the folder
picker says "Your folders could not load. The save goes in no folder." and
the save goes with `folderId: null`.

#### 5. `POST /api/entries/lookup` (exists, one addition)

Used as it is to find the directory entry whose homepage is the page. The
extension sends up to 30 forms of the address (with and without a trailing
slash, query and `www.`). Asked: add an optional `logo` (the maker's logo
URL) to each item. Without it the extension shows the page's favicon, then the
entry's first letter.

### Detection

`apps/extension/lib/page-meta.ts`.

Read from the page (by the content script, or `browser.scripting` with
`activeTab` when the content script is not there): `og:title`,
`og:description` (then `description`), `og:image` (then `twitter:image`),
`<link rel="canonical">` (then `og:url`), the largest icon (apple-touch-icon
first, then `/favicon.ico`), `og:site_name`, `og:type`,
`article:published_time`, keywords, and the selection. Only http and https
pages can be saved; the browser's web stores cannot.

A site can change pages without a page load and leave the head of the first
page in place. When the declared address is still the one that was loaded, the
canonical address, title, description, picture and keywords are left out and
the tab's title is used.

Type, first rule that matches:
1. video: YouTube, youtu.be, Vimeo, Loom, Twitch, Wistia, or `og:type` video.
2. mcp: MCP directories (smithery.ai, mcp.so, pulsemcp and the like).
3. skill: skill directories.
4. component: component sites (ui.shadcn.com, 21st.dev, magicui and the like).
5. `github.com/<owner>/<repo>`: mcp when the name or description says MCP,
   skill when it says skill, otherwise repo.
6. `npmjs.com/package/...`: mcp when it says MCP, otherwise tool.
7. mcp when the title or description clearly says "MCP server".
8. news: a news site (`NEWS_HOSTS`).
9. article: a blog host, `og:type` article, a published time, or a `/blog/`
   or `/posts/` path.
10. otherwise tool.

A matched directory entry's kind wins over the rules. The person can change
the type before saving.

### Popup Save view

`apps/extension/entrypoints/popup/views/SaveView.tsx`, styles in
`style-save.css`. It opens first when signed in; Search, News, Chat and
Saved stay as tabs. States:
- signed out: one "Sign in" button (device sign-in);
- loading: cover and line placeholders while the page is read;
- ready: cover (or the favicon on a tile), editable title and description,
  type chip, tags, note, folder picker, "Private" mark, Save;
- matched: ready with "In the directory: <name>" and "Your save links to its
  directory page.";
- saving: fields locked, the button says "Saving" (`aria-busy`);
- saved: "Added to Saved", the facts, Undo and Open in Saved
  (`https://app.updatenight.com/library`);
- undone: back to the form with "Removed from Saved. Nothing was
  kept.";
- already: "Already in Saved" ("Added to your earlier save" when something new
  joined it), when it was saved, its folder and Open
  in Saved;
- error and offline: the words above with Retry; the edits are kept;
- unsupported: "Nothing to save on this page" for non-web pages.

The page's own colour (sampled from its cover, else its favicon) tints the
cover tile. There is no other accent colour.

### Right-click menus, shortcut and toast

`apps/extension/entrypoints/background.ts`, `lib/save-toast.ts`,
`lib/save-messages.ts`.

Menus: "Save page to Update Night", "Save link to Update Night", "Save image
to Update Night", "Save selection to Update Night". Manifest command
`save-page`, suggested key Alt+Shift+S, saves the current page.

Each save shows a toast in the page (content script, shadow root, top right,
site tokens, Geist from the extension). Phases: saving, saved (Undo, Open in
Saved), already (Open in Saved), error (Retry), offline (Retry), signed
out (Sign in), removed, undo failed. `role="status"`, or `role="alert"` for
errors. Saved and already close after 8 s, removed after 3 s; hover or focus
holds them; Esc closes. When a page will not take the toast, the action badge
says it instead ("…", "OK", "!", "Off") with the words in its tooltip, and
clears after a few seconds.

Messages (`lib/save-messages.ts`):
- background to page: `READ_PAGE_META`, `READ_CONTEXT_TARGET` (link words and
  image alt at the last right-click), `UN_SAVE_TOAST`;
- page to background: `UN_TOAST_UNDO {requestId, itemId}`,
  `UN_TOAST_RETRY {requestId}`, `UN_TOAST_OPEN_LIBRARY`, `UN_TOAST_SIGN_IN`;
- `SAVE_FROM_EXTENSION {kind, tabId, info, source?}` runs the same save from
  an extension page (accepted only from the extension's own pages). Used to
  test the menus, which a test browser cannot click.

Permissions added: `scripting`. `fonts/*` is web accessible for the toast.

### Keyboard

- Popup: Tab goes header, tabs, title, description, type, tags, note,
  folder, Save. Enter in the title saves; Ctrl or Cmd + Enter saves from any
  field. In tags, Enter or comma adds, Backspace on an empty field removes
  the last, Esc clears the typed text. Esc anywhere else closes the popup.
- After a save, focus goes to Open in Saved; after an error, to Retry;
  after Undo, back to Save.
- Toast: every button is reachable with Tab, Esc closes it.
