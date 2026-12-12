import type { CatalogEntryKind } from "@updatenight/types/entry";
import type { KnownStackPerson, StackSource } from "@updatenight/types/stack";
import { AISTACK_STACKS, STACKSHARE_STACKS } from "./known-stacks-shared.ts";
import { VIDEO_STACKS } from "./known-stacks-video.ts";
import { VIDEO_SOURCES } from "./known-stacks-video-sources.ts";

/**
 * Known stacks: what well-known builders said in public that they build
 * with, put together by Update Night. Every tool here comes from one of the
 * stack's sources (the person's own repo, docs, post, talk, interview or video);
 * nothing is guessed. They are kept in code, so a change goes through review
 * like any other, and they are read as shared stacks under ids of their own.
 */

/** One tool of a known stack. */
export interface KnownStackTool {
	/** The catalog entry, when the catalog lists the tool. */
	entry?: { kind: CatalogEntryKind; slug: string };
	name: string;
	/** The tool's own site, for when the catalog does not list it. */
	url: string;
}

export interface KnownStackDefinition {
	/** The day the stack was last checked against its sources (YYYY-MM-DD). */
	checkedAt: string;
	description: string;
	/** The id in the link: "known" and 7 more letters or digits. */
	id: string;
	person: KnownStackPerson;
	sources: StackSource[];
	title: string;
	tools: KnownStackTool[];
}

// The sources of each stack are the public pages a reader can check it
// against. known-stacks.ts reads the tools against the catalog.
const WRITTEN_STACKS: readonly KnownStackDefinition[] = [
	{
		id: "knownkarpthy",
		title: "Andrej Karpathy's AI coding setup",
		description:
			'The tools Karpathy named in his "vibe coding" post and his later post on layers of LLM-assisted coding: Cursor tab complete and Composer, Claude Sonnet, SuperWhisper for voice, Claude Code and Codex for larger chunks, and GPT-5 Pro for the hardest problems.',
		person: {
			name: "Andrej Karpathy",
			role: 'AI researcher, coined "vibe coding"',
			url: "https://karpathy.ai",
		},
		sources: [
			{
				label: 'X post: "vibe coding" (Feb 2, 2025)',
				url: "https://x.com/karpathy/status/1886192184808149383",
			},
			{
				label: "X post: layers of LLM-assisted coding (Aug 24, 2025)",
				url: "https://x.com/karpathy/status/1959703967694545296",
			},
		],
		tools: [
			{
				name: "Cursor",
				url: "https://cursor.com",
				entry: { kind: "tool", slug: "cursor" },
			},
			{ name: "Claude Sonnet", url: "https://www.anthropic.com/claude/sonnet" },
			{ name: "SuperWhisper", url: "https://superwhisper.com" },
			{
				name: "Claude Code",
				url: "https://www.anthropic.com/claude-code",
				entry: { kind: "tool", slug: "claude-code-kb8wfi" },
			},
			{ name: "Codex", url: "https://openai.com/codex/" },
			{ name: "GPT-5 Pro", url: "https://openai.com" },
		],
		checkedAt: "2026-12-11",
	},
	{
		id: "knowndataset",
		title: "Simon Willison's SQLite, Datasette and LLM toolkit",
		description:
			"Simon builds open source data tools around SQLite (Datasette, sqlite-utils) and the LLM command-line tool, runs his Django blog on Heroku with PostgreSQL, and codes with Claude, ChatGPT and Claude Code, shipping small tools via GitHub Pages.",
		person: {
			name: "Simon Willison",
			role: "Creator of Datasette and LLM, Django co-creator",
			url: "https://simonwillison.net",
		},
		sources: [
			{
				label: "simonwillison.net: About",
				url: "https://simonwillison.net/about/",
			},
			{
				label: "Here's how I use LLMs to help me write code (Mar 2025)",
				url: "https://simonwillison.net/2025/Mar/11/using-llms-for-code/",
			},
			{
				label: "sqlite-utils repo",
				url: "https://github.com/simonw/sqlite-utils",
			},
		],
		tools: [
			{ name: "Datasette", url: "https://datasette.io" },
			{
				name: "SQLite",
				url: "https://sqlite.org",
				entry: { kind: "tool", slug: "sqlite" },
			},
			{ name: "LLM", url: "https://llm.datasette.io" },
			{ name: "Django", url: "https://www.djangoproject.com" },
			{ name: "Heroku", url: "https://www.heroku.com" },
			{
				name: "PostgreSQL",
				url: "https://www.postgresql.org",
				entry: { kind: "tool", slug: "postgres" },
			},
			{ name: "Claude", url: "https://claude.ai" },
			{ name: "ChatGPT", url: "https://chatgpt.com" },
			{
				name: "Claude Code",
				url: "https://www.anthropic.com/claude-code",
				entry: { kind: "tool", slug: "claude-code-kb8wfi" },
			},
			{ name: "GitHub Pages", url: "https://pages.github.com" },
		],
		checkedAt: "2026-12-11",
	},
	{
		id: "knownlevelsi",
		title: "Pieter Levels' PHP, jQuery and SQLite stack",
		description:
			"The deliberately simple setup Pieter described on the Lex Fridman Podcast: PHP, jQuery and SQLite on his own Nginx server, edited in VS Code, deployed by a GitHub push webhook, watched by UptimeRobot, with Replicate and GPT-4o for AI features.",
		person: {
			name: "Pieter Levels",
			role: "Indie maker (Nomad List, Photo AI)",
			url: "https://levels.io",
		},
		sources: [
			{
				label: "Lex Fridman Podcast #440 episode page",
				url: "https://lexfridman.com/pieter-levels/",
			},
			{
				label: "Transcript: PHP, jQuery, SQLite at 00:40:43",
				url: "https://lexfridman.com/pieter-levels-transcript/",
			},
			{
				label:
					"Transcript: Replicate 00:59:41, GPT-4o 02:10:01, UptimeRobot 02:16:49",
				url: "https://lexfridman.com/pieter-levels-transcript/",
			},
			{
				label:
					"Transcript: GitHub deploy 02:36:45, VS Code 02:42:57, Nginx 02:55:08",
				url: "https://lexfridman.com/pieter-levels-transcript/",
			},
		],
		tools: [
			{ name: "PHP", url: "https://www.php.net" },
			{ name: "jQuery", url: "https://jquery.com" },
			{
				name: "SQLite",
				url: "https://sqlite.org",
				entry: { kind: "tool", slug: "sqlite" },
			},
			{
				name: "Nginx",
				url: "https://nginx.org",
				entry: { kind: "tool", slug: "nginx" },
			},
			{
				name: "Visual Studio Code",
				url: "https://code.visualstudio.com",
				entry: { kind: "tool", slug: "visual-studio-code" },
			},
			{ name: "GitHub", url: "https://github.com" },
			{ name: "UptimeRobot", url: "https://uptimerobot.com" },
			{ name: "Replicate", url: "https://replicate.com" },
			{ name: "GPT-4o", url: "https://openai.com" },
		],
		checkedAt: "2026-12-11",
	},
	{
		id: "knownt3stack",
		title: "Theo's T3 stack",
		description:
			"The typesafe full-stack web setup Theo created and recommends: Next.js and TypeScript at the core, Tailwind for styling, and tRPC, an ORM (Prisma or Drizzle) and NextAuth.js for the backend. Scaffolded with create-t3-app.",
		person: {
			name: "Theo Browne",
			role: "Creator of the T3 stack",
			url: "https://t3.gg",
		},
		sources: [
			{
				label: "create.t3.gg: Introduction",
				url: "https://create.t3.gg/en/introduction",
			},
			{
				label: "create.t3.gg: Drizzle",
				url: "https://create.t3.gg/en/usage/drizzle",
			},
			{
				label: "init.tips (Theo's starter recommendations)",
				url: "https://init.tips",
			},
		],
		tools: [
			{
				name: "Next.js",
				url: "https://nextjs.org",
				entry: { kind: "tool", slug: "next-js" },
			},
			{ name: "TypeScript", url: "https://www.typescriptlang.org" },
			{ name: "Tailwind CSS", url: "https://tailwindcss.com" },
			{
				name: "tRPC",
				url: "https://trpc.io",
				entry: { kind: "tool", slug: "trpc" },
			},
			{
				name: "Prisma",
				url: "https://www.prisma.io",
				entry: { kind: "tool", slug: "prisma-orm" },
			},
			{
				name: "Drizzle ORM",
				url: "https://orm.drizzle.team",
				entry: { kind: "tool", slug: "drizzle-orm" },
			},
			{ name: "NextAuth.js", url: "https://next-auth.js.org" },
		],
		checkedAt: "2026-12-11",
	},
	{
		id: "knownepicstk",
		title: "Kent C. Dodds' Epic Stack",
		description:
			"Kent's opinionated full-stack starter: React Router on Fly.io, a distributed SQLite database via LiteFS and Prisma, Tailwind styling, Playwright and Vitest for testing, Resend for email, Sentry for errors and GitHub Actions for CI and deploys.",
		person: {
			name: "Kent C. Dodds",
			role: "Creator of the Epic Stack",
			url: "https://kentcdodds.com",
		},
		sources: [
			{
				label: "Epic Stack repo",
				url: "https://github.com/epicweb-dev/epic-stack",
			},
			{
				label: "Epic Stack features doc",
				url: "https://github.com/epicweb-dev/epic-stack/blob/main/docs/features.md",
			},
			{
				label: "Epic Stack decision: React Router devtools",
				url: "https://github.com/epicweb-dev/epic-stack/blob/main/docs/decisions/044-rr-devtools.md",
			},
		],
		tools: [
			{ name: "React Router", url: "https://reactrouter.com" },
			{ name: "TypeScript", url: "https://www.typescriptlang.org" },
			{ name: "Fly.io", url: "https://fly.io" },
			{
				name: "SQLite",
				url: "https://sqlite.org",
				entry: { kind: "tool", slug: "sqlite" },
			},
			{ name: "LiteFS", url: "https://fly.io/docs/litefs/" },
			{
				name: "Prisma",
				url: "https://www.prisma.io",
				entry: { kind: "tool", slug: "prisma-orm" },
			},
			{ name: "Tailwind CSS", url: "https://tailwindcss.com" },
			{ name: "Playwright", url: "https://playwright.dev" },
			{
				name: "Vitest",
				url: "https://vitest.dev",
				entry: { kind: "tool", slug: "vitest" },
			},
			{ name: "Resend", url: "https://resend.com" },
			{ name: "Sentry", url: "https://sentry.io" },
			{ name: "GitHub Actions", url: "https://github.com/features/actions" },
		],
		checkedAt: "2026-12-11",
	},
	{
		id: "knownshipfst",
		title: "Marc Lou's ShipFast stack",
		description:
			"The Next.js boilerplate Marc Lou built to launch his own products fast: Tailwind and daisyUI for UI, MongoDB or Supabase for data, NextAuth for login, Stripe or Lemon Squeezy for payments and Mailgun or Resend for email.",
		person: {
			name: "Marc Lou",
			role: "Indie maker, creator of ShipFast",
			url: "https://marclou.com",
		},
		sources: [
			{ label: "ShipFast homepage", url: "https://shipfa.st/" },
			{ label: "ShipFast docs", url: "https://shipfa.st/docs" },
			{
				label: "ShipFast docs: Components",
				url: "https://shipfa.st/docs/components",
			},
		],
		tools: [
			{
				name: "Next.js",
				url: "https://nextjs.org",
				entry: { kind: "tool", slug: "next-js" },
			},
			{ name: "Tailwind CSS", url: "https://tailwindcss.com" },
			{ name: "daisyUI", url: "https://daisyui.com" },
			{
				name: "MongoDB",
				url: "https://www.mongodb.com",
				entry: { kind: "tool", slug: "mongo" },
			},
			{ name: "Supabase", url: "https://supabase.com" },
			{ name: "NextAuth.js", url: "https://next-auth.js.org" },
			{ name: "Stripe", url: "https://stripe.com" },
			{ name: "Lemon Squeezy", url: "https://www.lemonsqueezy.com" },
			{ name: "Mailgun", url: "https://www.mailgun.com" },
			{ name: "Resend", url: "https://resend.com" },
		],
		checkedAt: "2026-12-11",
	},
	{
		id: "knownrails37",
		title: "DHH and 37signals' vanilla Rails stack",
		description:
			"How 37signals builds Basecamp and HEY: plain Ruby on Rails with Hotwire (Turbo and Stimulus) on the front end, Solid Queue, Solid Cache and Solid Cable instead of Redis, Propshaft and import maps instead of a JS bundler, Minitest, and Kamal deploys to their own servers.",
		person: {
			name: "David Heinemeier Hansson",
			role: "Creator of Ruby on Rails, CTO of 37signals",
			url: "https://dhh.dk",
		},
		sources: [
			{
				label: "DHH: Five big open source gifts from us",
				url: "https://world.hey.com/dhh/five-big-open-source-gifts-from-us-c1b42c1b",
			},
			{
				label: "DHH: Our switch to Kamal is complete",
				url: "https://world.hey.com/dhh/our-switch-to-kamal-is-complete-8e0de22e",
			},
			{
				label: "37signals Dev: A vanilla Rails stack is plenty",
				url: "https://dev.37signals.com/a-vanilla-rails-stack-is-plenty/",
			},
			{
				label: "37signals Dev: Vanilla Rails is plenty",
				url: "https://dev.37signals.com/vanilla-rails-is-plenty/",
			},
			{
				label: "37signals Dev: Solid Queue 1.0 released",
				url: "https://dev.37signals.com/solid-queue-v1-0/",
			},
		],
		tools: [
			{ name: "Ruby on Rails", url: "https://rubyonrails.org" },
			{ name: "Hotwire", url: "https://hotwired.dev" },
			{ name: "Turbo", url: "https://turbo.hotwired.dev" },
			{ name: "Stimulus", url: "https://stimulus.hotwired.dev" },
			{ name: "Kamal", url: "https://kamal-deploy.org" },
			{ name: "Solid Queue", url: "https://github.com/rails/solid_queue" },
			{ name: "Solid Cache", url: "https://github.com/rails/solid_cache" },
			{ name: "Solid Cable", url: "https://github.com/rails/solid_cable" },
			{ name: "Propshaft", url: "https://github.com/rails/propshaft" },
			{
				name: "Importmap for Rails",
				url: "https://github.com/rails/importmap-rails",
			},
			{ name: "Minitest", url: "https://github.com/minitest/minitest" },
		],
		checkedAt: "2026-12-11",
	},
	{
		id: "knownwesbosu",
		title: "Wes Bos' /uses setup",
		description:
			"From Wes Bos' own /uses page: VS Code with his Cobalt2 theme and Operator Mono, Warp terminal, Microsoft Edge, ESLint and Prettier, Quokka.js for inline results, Raycast, Figma, and a mix of Codex, Claude and OpenCode for AI coding.",
		person: {
			name: "Wes Bos",
			role: "Web dev educator, Syntax podcast co-host",
			url: "https://wesbos.com",
		},
		sources: [{ label: "wesbos.com/uses", url: "https://www.wesbos.com/uses" }],
		tools: [
			{
				name: "Visual Studio Code",
				url: "https://code.visualstudio.com",
				entry: { kind: "tool", slug: "visual-studio-code" },
			},
			{ name: "Cobalt2", url: "https://github.com/wesbos/cobalt2-vscode" },
			{
				name: "Operator Mono",
				url: "https://www.typography.com/fonts/operator/styles/operatormono",
			},
			{
				name: "Warp",
				url: "https://www.warp.dev",
				entry: { kind: "tool", slug: "warp" },
			},
			{ name: "Microsoft Edge", url: "https://www.microsoft.com/edge" },
			{ name: "ESLint", url: "https://eslint.org" },
			{ name: "Prettier", url: "https://prettier.io" },
			{ name: "Quokka.js", url: "https://quokkajs.com" },
			{ name: "Raycast", url: "https://www.raycast.com" },
			{ name: "Figma", url: "https://www.figma.com" },
			{ name: "Codex", url: "https://openai.com/codex/" },
			{ name: "Claude", url: "https://claude.ai" },
			{
				name: "OpenCode",
				url: "https://opencode.ai",
				entry: { kind: "tool", slug: "opencode-qjlq0q" },
			},
		],
		checkedAt: "2026-12-11",
	},
	{
		id: "knownprimeag",
		title: "ThePrimeagen's Neovim setup",
		description:
			"Plugins pinned in ThePrimeagen's public Neovim config repo: lazy.nvim for plugin management, Telescope, Treesitter, Mason for language servers, Fugitive for git, Undotree, Trouble, Rose Pine theme and Copilot, plus ripgrep as a required tool.",
		person: {
			name: "ThePrimeagen",
			role: "Streamer and YouTuber, Neovim advocate",
			url: "https://github.com/ThePrimeagen",
		},
		sources: [
			{
				label: "ThePrimeagen/init.lua repo",
				url: "https://github.com/ThePrimeagen/init.lua",
			},
			{
				label: "init.lua lazy-lock.json (pinned plugins)",
				url: "https://github.com/ThePrimeagen/init.lua/blob/master/lazy-lock.json",
			},
		],
		tools: [
			{ name: "Neovim", url: "https://neovim.io" },
			{ name: "lazy.nvim", url: "https://github.com/folke/lazy.nvim" },
			{
				name: "Telescope",
				url: "https://github.com/nvim-telescope/telescope.nvim",
			},
			{
				name: "nvim-treesitter",
				url: "https://github.com/nvim-treesitter/nvim-treesitter",
			},
			{ name: "Mason", url: "https://github.com/mason-org/mason.nvim" },
			{ name: "vim-fugitive", url: "https://github.com/tpope/vim-fugitive" },
			{ name: "undotree", url: "https://github.com/mbbill/undotree" },
			{ name: "Trouble", url: "https://github.com/folke/trouble.nvim" },
			{ name: "Rose Pine", url: "https://github.com/rose-pine/neovim" },
			{
				name: "GitHub Copilot",
				url: "https://github.com/features/copilot",
				entry: { kind: "tool", slug: "github-copilot-akujgl" },
			},
			{
				name: "ripgrep",
				url: "https://github.com/BurntSushi/ripgrep",
				entry: { kind: "tool", slug: "ripgrep" },
			},
		],
		checkedAt: "2026-12-11",
	},
];

/**
 * Every known stack: the written ones, each with the videos that back it,
 * then the ones taken from videos (known-stacks-video.ts), then the ones from
 * aistack.to and StackShare (known-stacks-shared.ts).
 */
export const KNOWN_STACKS: readonly KnownStackDefinition[] = [
	...WRITTEN_STACKS.map((stack) => ({
		...stack,
		sources: [...stack.sources, ...(VIDEO_SOURCES[stack.id] ?? [])],
	})),
	...VIDEO_STACKS,
	...AISTACK_STACKS,
	...STACKSHARE_STACKS,
];
