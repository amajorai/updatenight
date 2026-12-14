# Update Night CLI

The Bun based `un` CLI browses the Update Night catalog with an OpenTUI terminal interface and scriptable commands.

## Run from the repository

Install the repository dependencies, then start the CLI:

~~~sh
bun install
cd apps/cli
bun run dev
~~~

To build a local executable:

~~~sh
bun run build
~~~

To run the compiled CLI against a local fixture API and verify file installation end to end:

~~~sh
bun run verify:install
~~~

## Commands

~~~text
un                                  # Open the interactive catalog
un search <query> [options]         # Search catalog entries
un entry <kind> <slug> [--json]     # Show one entry
un item-files <kind> <slug>        # Inspect installable source files
un add <kind> <slug> [options]     # Install catalog files
un news [options]                  # List recent AI developer news
un usage [options]                 # Token use from local Claude Code, Codex and Gemini CLI logs
un progress [options]              # Draft a progress post from your commits; posts only on yes
un progress review                 # Post or discard drafts saved with --save
un login                           # Sign in through device authorization
un logout                          # Clear saved credentials
un catalog <action>                # Author and submit catalog entries
un --help                          # Show command help
~~~

Search supports filters, page or offset pagination, and JSON output:

~~~sh
un search "vector database" --kind tool --limit 10 --page 2
un search button --kind component-library --offset 20 --json
un search github --type mcp --pricing free --json
un entry component-library shadcn-ui --json
un item-files component shadcn-ui-button --json
un add component shadcn-ui-button --dry-run
un news --days 3 --limit 10 --json
~~~

Kinds are `tool`, `skill`, `mcp`, `component-library`, and `component`. Use either `--kind` or the compatible `--type` alias. Search limits can be from 1 to 200. `--page` and `--offset` cannot be combined.

## TUI keys

- Tab / Shift+Tab switch between Search, News, and Browse.
- Arrow keys move through Search results. Arrow keys or j/k move through News and Browse.
- Enter opens an entry or news detail view.
- Press `i` in an entry detail to install its file bundle into the current directory.
- In Browse, Left/Right or h/l changes kind; [ and ] changes category.
- Esc closes details or clears the search query. Press o in a detail view to open its HTTPS link.
- Ctrl+C quits. q quits from News and Browse.

## GitHub catalog workflow

The canonical public catalog source is `catalog-store/manifest.json` in the Update Night repository. Create an entry with `un catalog init`, validate it with `un catalog validate`, and submit it for review with `un catalog publish --draft`. The publish command uses Git and GitHub CLI; add-ons such as installable files are authored in the manifest. See the [catalog authoring guide](../../apps/web/content/docs/cli/catalog.mdx).

The Search tab uses text search when signed out and semantic search when signed in. Headless `un search` always uses text search so it can be used in scripts.

## Configuration and authentication

Set `UPDATENIGHT_API_URL` to use another API host. The default is `https://api.updatenight.com`. Local HTTP URLs are allowed for localhost; other hosts must use HTTPS.

Run `un login` to authorize in a browser. The token is saved in:

- Linux and macOS: `~/.config/updatenight/config.json`
- Windows: `%APPDATA%/updatenight/config.json`

The CLI keeps the config file and its directory private to your user account: owner-only permissions on Unix, and access for your account alone on Windows. It replaces the file in one step when it saves, and it refuses to read or write through a symbolic link. Run `un logout` to clear the saved token.

See the [CLI documentation](https://app.updatenight.com/docs/cli) for installation, command, and configuration details.
