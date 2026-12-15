<p align="center">
  <a href="https://updatenight.com">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset=".github/banner-dark.png" />
      <img src=".github/banner.png" alt="Update Night. The social network for builders." width="100%" />
    </picture>
  </a>
</p>

<p align="center"><img src=".github/logo.png" width="96" alt="" /></p>
<h1 align="center">Update Night</h1>

<p align="center">
  The social network for builders.<br />
  Show what you're building. See what others ship.
</p>

<p align="center">
  <a href="https://updatenight.com"><img src="https://shieldcn.dev/badge/Open-updatenight.com-FFDF70.svg" alt="Open Update Night" /></a>&nbsp;
  <a href="https://updatenight.com/docs"><img src="https://shieldcn.dev/badge/Docs-updatenight.com%2Fdocs-181409.svg?logo=readthedocs&logoColor=white" alt="Docs" /></a>&nbsp;
  <a href="https://updatenight.substack.com"><img src="https://shieldcn.dev/badge/Newsletter-Weekly-FFDF70.svg?logo=substack&logoColor=181409" alt="Newsletter" /></a>&nbsp;
  <a href="https://t.me/updatenight"><img src="https://shieldcn.dev/badge/Telegram-@updatenight-181409.svg?logo=telegram&logoColor=white" alt="Telegram" /></a>&nbsp;
  <a href="https://updatenight.com/brand"><img src="https://shieldcn.dev/badge/Brand-kit-FFDF70.svg" alt="Brand kit" /></a>
</p>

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

## Quick start

You need [Bun](https://bun.sh) and a MongoDB database.

```bash
bun install
cp apps/server/.env.example apps/server/.env
cp apps/web/.env.example apps/web/.env.local
```

Put your MongoDB connection string in `DATABASE_URL` in `apps/server/.env`, then run `bun run dev`. The web app opens at [localhost:3001](http://localhost:3001) and the API at [localhost:3000](http://localhost:3000).

Sign-in, payments, email, AI and the nightly collectors each need their own keys: see [SETUP.md](./SETUP.md). To run your own copy, see the [self-hosting guide](https://updatenight.com/docs/self-hosting).

## Contributing

Make a branch off `master`, run `bun run check`, `bun run check-types` and `bun run test`, then open a pull request with a short note on what changed and why.

## Security

Report a vulnerability to security@amajor.ai. See [SECURITY.md](./SECURITY.md).

## Licence

MIT. See [LICENSE](./LICENSE). Third-party files keep their own licence notices.
