<p align="center">
  <a href="https://app.updatenight.com">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset=".github/banner-dark.png" />
      <img src=".github/banner.png" alt="Update Night. The social network for builders." width="100%" />
    </picture>
  </a>
</p>

<p align="center"><img src=".github/logo.png" width="96" alt="" /></p>
<h1 align="center">Update Night</h1>

<p align="center">
  The social network for builders. Share what you're building, get discovered, find cool projects and stay up to date on AI.
</p>

<p align="center">
  <a href="https://app.updatenight.com"><img src="https://shieldcn.dev/badge/Open-app.updatenight.com-FFDF70.svg" alt="Open Update Night" /></a>&nbsp;
  <a href="https://docs.updatenight.com"><img src="https://shieldcn.dev/badge/Docs-docs.updatenight.com-181409.svg?logo=readthedocs&logoColor=white" alt="Docs" /></a>&nbsp;
  <a href="https://updatenight.com"><img src="https://shieldcn.dev/badge/Newsletter-Weekly-FFDF70.svg?logo=substack&logoColor=181409" alt="Newsletter" /></a>&nbsp;
  <a href="https://t.me/updatenight"><img src="https://shieldcn.dev/badge/Telegram-@updatenight-181409.svg?logo=telegram&logoColor=white" alt="Telegram" /></a>&nbsp;
  <a href="https://app.updatenight.com/brand"><img src="https://shieldcn.dev/badge/Brand-kit-FFDF70.svg" alt="Brand kit" /></a>
</p>

## What is Update Night?

Update Night is the social network for builders: people who make software, and make it with AI.

Post what you're building and keep a profile of your projects, so the right people can find you and your work. Follow other builders, browse their projects and join challenges. The feed puts their updates next to the day's AI news, so you stay up to date in the same place.

Behind the feed sits a directory of tools, agent skills, MCP servers and component libraries, with new ones added every day and described in plain words.

Once a week, the best of it goes out as one short email.

## Why

Good work gets lost. A project on GitHub or a thread on a big social site is gone from view in a day, and the people who would hire you or build with you never see it.

AI also moves faster than anyone can follow alone. Update Night is one place to show your work, get discovered for it, find projects worth your time and keep up with what shipped.

## What's inside

| Part | What it does |
| --- | --- |
| **Directory** | Thousands of tools, agent skills, MCP servers and components, sorted by kind and category, with search and a library to save them in |
| **News** | Stories from AI publishers, each summed up in a few lines with a link to the source |
| **Community** | Posts, projects, people and challenges from the builders on Update Night |
| **AI chat** | Ask what to use for a job and get answers from the catalog |
| **CLI** | `un` in your terminal: browse the catalog and install skills and components |
| **MCP server** | The catalog as tools for Claude, Cursor and any other MCP client |
| **Extension** | Find tools, skills and MCP servers from your browser |
| **Mobile** | The app for iOS and Android, built with Expo |

## Quick Start

You need [Bun](https://bun.sh) and a MongoDB database.

```bash
bun install
cp apps/server/.env.example apps/server/.env
cp apps/web/.env.example apps/web/.env.local
```

Put your MongoDB connection string in `DATABASE_URL` in `apps/server/.env`, then:

```bash
bun run dev
```

The web app opens at [localhost:3001](http://localhost:3001) and the API runs at [localhost:3000](http://localhost:3000).

Sign-in, payments, email, AI and the nightly collectors each need their own keys. [SETUP.md](./SETUP.md) walks through every one, and [DEPLOYMENT.md](./DEPLOYMENT.md) covers going live.

## Project structure

```
updatenight/
├── apps/
│   ├── web/          The site at app.updatenight.com (Next.js)
│   ├── server/       The API (Hono on Bun)
│   ├── native/       The mobile app (Expo)
│   ├── cli/          The un command line tool
│   ├── mcp/          The MCP server (Rust)
│   ├── extension/    The browser extension (WXT)
│   └── fumadocs/     The docs at docs.updatenight.com
└── packages/
    ├── db/           Models and queries (Mongoose)
    ├── scraper/      The nightly collectors for tools and news
    ├── ai/           Descriptions, search and chat
    ├── auth/         Sign-in (Better Auth)
    ├── ui/           Shared components and styles
    └── ...           api, billing, email, env, payments and more
```

## Scripts

| Command | What it does |
| --- | --- |
| `bun run dev` | Starts the web app, the API and the rest in development |
| `bun run dev:web` | Starts only the web app |
| `bun run dev:server` | Starts only the API |
| `bun run build` | Builds every app |
| `bun run check-types` | Checks types across the repo |
| `bun run test` | Runs the tests of every workspace |
| `bun run check` | Lints and checks formatting |
| `bun run fix` | Fixes what the linter can fix |

## Contributing

1. Make a branch off `master`.
2. Run `bun run check`, `bun run check-types` and `bun run test` before you push.
3. Open a pull request with a short note on what changed and why.

Every push to `master` deploys, so keep changes small and check them first.

## Brand

The logo, colours and type live in the [brand kit](https://app.updatenight.com/brand). The name is set in Instrument Serif and everything else in Geist.

<p align="center">
  <a href="https://app.updatenight.com"><img src=".github/logo.png" width="40" alt="Update Night" /></a>
</p>
