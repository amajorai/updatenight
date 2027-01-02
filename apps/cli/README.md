# Update Night CLI

`un` brings [Update Night](https://updatenight.com) to your terminal: browse AI tools, skills and MCP servers, total your AI coding token use, and post progress updates.

## Install

`un` is not on npm yet, so build it from the repository. You need Git and [Bun](https://bun.sh) 1.3 or newer:

~~~sh
git clone https://github.com/updatenighthq/updatenight
cd updatenight
bun install
cd apps/cli
bun run build
~~~

The program is now in `dist/un`. Put it in a folder on your `PATH`, check it works, then sign in:

~~~sh
un --help
un login
~~~

## Token usage

`un usage` reads the Claude Code, Codex and Gemini CLI logs on this computer and totals tokens and cost per day, tool, model and project, like ccusage. It sends nothing.

~~~sh
un usage                 # the last 30 days
un usage --days 7 --by model
un usage --json
~~~

To show your usage on your Update Night profile and the leaderboard, turn on usage sharing at https://updatenight.com/account#token-usage, then run:

~~~sh
un usage --sync
~~~

A sync sends only day totals (tokens, cost, tool, model and the project folder name) and a random id for this computer, so the totals of your computers add up. The id is not the computer's name. Prompts, code, file contents and paths never leave your computer. Turning sharing off deletes the synced days.

## Progress posts

`un progress` drafts a short progress post from your recent commits in this folder and your token use. You read the draft first; it posts only when you say yes.

~~~sh
un progress              # today
un progress --days 3 --save
un progress review       # post or discard saved drafts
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

The canonical public catalog source is `catalog-store/manifest.json` in the Update Night repository. Create an entry with `un catalog init`, validate it with `un catalog validate`, and submit it for review with `un catalog publish --draft`. The publish command uses Git and GitHub CLI; add-ons such as installable files are authored in the manifest. See the [catalog authoring guide](https://updatenight.com/docs/cli/catalog).

The Search tab uses text search when signed out and semantic search when signed in. Headless `un search` always uses text search so it can be used in scripts.

## Configuration and authentication

Set `UPDATENIGHT_API_URL` to use another API host. The default is `https://api.updatenight.com`. Local HTTP URLs are allowed for localhost; other hosts must use HTTPS.

Run `un login` to authorize in a browser. The token is saved in:

- Linux and macOS: `~/.config/updatenight/config.json`
- Windows: `%APPDATA%/updatenight/config.json`

The CLI keeps the config file and its directory private to your user account: owner-only permissions on Unix, and access for your account alone on Windows. It replaces the file in one step when it saves, and it refuses to read or write through a symbolic link. Run `un logout` to clear the saved token.

See the [CLI documentation](https://updatenight.com/docs/cli) for installation, command, and configuration details.

## Develop

In the Update Night repository:

~~~sh
bun install
cd apps/cli
bun run dev              # run from source
bun run build            # a standalone executable in dist/un
bun run verify:install   # the compiled CLI against a local fixture API
npm pack                 # the npm package (bundles dist/un.js and checks it first)
~~~
