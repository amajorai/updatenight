# Update Night browser extension

Chrome and Firefox extension (WXT, React, Manifest V3).

- Popup: save the page to your private library, suggest it for the directory, search, news, and your library.
- "On Update Night" card on pages whose site is listed. Turn it off on the options page.
- Options page: account, page card and link marks, shortcuts, privacy.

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
bun run test:browser   # loads the build in Chromium against a local stand-in API
```

`test:browser` saves screenshots when `SHOTS_DIR` is set, and store images when `STORE_DIR` is set too.

Privacy note shown in the stores: `apps/web/content/docs/extension/privacy.mdx`.
