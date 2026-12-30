# Store listing

The texts for the Chrome Web Store and Firefox Add-ons forms. Copy them as they are. When a feature or a permission changes, change this file and `apps/web/content/docs/extension/privacy.mdx` in the same pull request: the stores compare both with what the extension does.

## Both stores

| Field | Text |
| --- | --- |
| Name | Update Night |
| Short description | Save pages privately to Update Night, see when a site is listed, and get news, tools and your saves on new tabs. |
| Language | English |
| Category | Chrome: Developer Tools. Firefox: Web Development |
| Website | `https://updatenight.com` |
| Privacy policy | `https://updatenight.com/docs/extension/privacy` |

### Full description

```text
Update Night is a directory of tools, libraries, agent skills and news for people who build software. This extension brings it to the page you are on and to your new tabs.

Save pages
Save a page, link, image or piece of text with one click, from the right-click menu, or with Alt+Shift+S. Add tags, a note and a folder.

See what is listed
When the site you are on is in the Update Night directory, a small card says so and links to its page. Close it, or turn it off in the settings.

Search
Search the directory and your saves from the popup, or type "un" and a space in the address bar.

New tab page
This extension replaces your browser's new tab page. A new tab shows a search, recent news and new tools, and your newest saves. In Chrome, turn it off in the extension's settings. In Firefox, pick Firefox Home for new tabs in Firefox's settings. The rest of the extension keeps working.

Suggest a site
Found a tool that is missing? Send it for review from the popup.

Private by default
Your saves are visible only to you and to agents you connect with your own key. No ads, no analytics, no tracking. The part of an address after ? or # is never sent when the extension checks whether a site is listed.

The popup and saving need a free Update Night account. The card, the search from the address bar, and the news, new tools and search on a new tab work without one.
```

## Chrome Web Store

**Single purpose:** Save web pages for the user on Update Night and show what Update Night has for them: about the page the user is on, and on a new tab.

**New tab page:** The extension replaces it (`chrome_url_overrides.newtab`). This needs no permission. The user can turn it off on the options page; the tab then goes on to Chrome's own new tab page.

| Permission | Reason to give |
| --- | --- |
| `storage` | Keeps the sign-in, the settings and the last news and tools of the new tab page on the user's computer, and unfinished text in the popup until the browser closes. |
| `contextMenus` | Adds the Save and Search items to the right-click menu. |
| `activeTab` | Reads the page the user is on when they open the popup or press the shortcut, so it can be saved. |
| `scripting` | Reads the title and preview of that page when the content script does not answer. |
| Host access to `api.updatenight.com` | Sends the user's saves, searches and suggestions to Update Night, and loads the news, new tools and saves that the extension shows. |
| Content script on web pages | Draws the "On Update Night" card and the save confirmation, and reads the page details for a save. |

**Remote code:** No. All code is in the package.

**Data use:** Tick these, and nothing else:

- Personally identifiable information: the name and email of the signed-in account.
- Authentication information: the sign-in token.
- Web history: the address of open pages, without the part after `?` or `#`, to check whether the site is listed. It is sent without the sign-in and is not stored. When the user opens the popup, the full address of that page is sent with the sign-in, to see whether it is in their saves.
- Website content: the title, description and text the user chooses to save.

All three statements (no sale of data, no unrelated use, no use for credit checks) are true.

## Firefox Add-ons

- The add-on id and the data it sends are already in the manifest (`wxt.config.ts`).
- The add-on replaces the new tab page (`chrome_url_overrides.newtab`). It has no switch for it, because Firefox does not let an add-on open Firefox's own new tab page. Its options page says how to change it in Firefox's settings.
- The build is bundled, so Mozilla asks for the source: upload the source zip that `bun run zip:firefox` makes.
- Build steps for the reviewer: `bun install`, then `bun run zip:firefox` in `apps/extension`.

## Pictures

`STORE_DIR=<folder> bun run test:browser` saves the store images. Look at each one before the upload.

## Order of work

1. Make sure the version in `package.json` is higher than the one in the stores.
2. Run `bun run zip` and `bun run zip:firefox`.
3. Load both builds in a clean browser profile: sign in, save a page, search, close the card, open a new tab, turn the new tab page off and on, sign out.
4. Fill in the forms with the texts above and send them for review.
