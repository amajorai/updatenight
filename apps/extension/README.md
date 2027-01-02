# Update Night browser extension

Chrome and Firefox extension (WXT, React, Manifest V3).

- Popup: save the page to Saved, which is private, suggest it for the directory, search, news, and your saves.
- "On Update Night" card on pages whose site is listed. Turn it off on the options page.
- New tab page: search tools and news, the newest news and tools, and your newest saves.
- Options page: account, page card and link marks, new tabs, shortcuts, privacy.

## New tab page

`entrypoints/newtab` replaces the browser's new tab page in both builds. Neither browser lets an extension turn that off again, so each has its own way out:

- Chrome: the switch on the options page. When it is off, our page sends its tab on to `chrome://new-tab-page/`. This needs no permission.
- Firefox: no switch, because an add-on may not open Firefox's own new tab page. People change it in Firefox's settings, and the options page says where.

Its keyboard shortcuts are all in `lib/newtab-keys.ts`, with the same keys as the website. The listener, the list behind `?` and the tests read them there.

The page shows the feed it kept from last time (`un_newtab_feed` in the extension's storage), then loads a newer one when that feed is more than 5 minutes old. A tab left open asks again when you come back to it after 30 minutes. The feed is asked for without the sign-in. Saves are never stored.

## Hosts

The build talks to production unless you set the hosts:

```bash
WXT_WEB_URL=http://localhost:3001 WXT_API_URL=http://localhost:3000 bun run build
```

Both must be https, except for localhost. The API host is the only host permission in the manifest.

## Commands

```bash
bun run dev            # Chrome with the extension loaded
bun run build          # .output/chrome-mv3
bun run zip            # .output/extension-<version>-chrome.zip, for the store
bun run zip:firefox    # Firefox build and source zip
bun run check-types
bun test lib           # unit tests
bun run test:browser   # loads the builds in Chromium and Firefox against a local stand-in API
```

`test:browser` saves screenshots when `SHOTS_DIR` is set, and store images when `STORE_DIR` is set too. Its Firefox part needs Firefox and geckodriver, and is left out where geckodriver is missing, except on GitHub.

Privacy note shown in the stores: `apps/web/content/docs/extension/privacy.mdx`.
