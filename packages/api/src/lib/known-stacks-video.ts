import type { KnownStackDefinition } from "./known-stacks-data.ts";

/**
 * Known stacks taken from the builders' own videos: each one names its tools
 * on camera, in the video's description or in its chapters. The video is the
 * source a reader can check the stack against.
 */
export const VIDEO_STACKS: readonly KnownStackDefinition[] = [
	{
		id: "knownfireshp",
		title: "Fireship's stack",
		description:
			"The stack Jeff Delaney picked for the Fireship.io rebuild: SvelteKit and Firebase, with TypeScript, Tailwind, Cypress, Algolia, SendGrid and Stripe. The video is from 2022.",
		person: {
			name: "Jeff Delaney",
			role: "Creator of Fireship",
			url: "https://fireship.io",
		},
		sources: [
			{
				label: 'YouTube: "My Bleeding Edge Tech Stack for 2025" (2022)',
				url: "https://www.youtube.com/watch?v=rFP7rUYtOOg",
			},
		],
		tools: [
			{
				name: "SvelteKit",
				url: "https://svelte.dev/docs/kit",
				entry: {
					kind: "tool",
					slug: "sveltekit",
				},
			},
			{
				name: "Firebase",
				url: "https://firebase.google.com",
			},
			{
				name: "TypeScript",
				url: "https://www.typescriptlang.org",
			},
			{
				name: "Tailwind CSS",
				url: "https://tailwindcss.com",
			},
			{
				name: "Cypress",
				url: "https://www.cypress.io",
			},
			{
				name: "SendGrid",
				url: "https://sendgrid.com",
			},
			{
				name: "Algolia",
				url: "https://www.algolia.com",
			},
			{
				name: "Stripe",
				url: "https://stripe.com",
			},
		],
		checkedAt: "2026-12-11",
	},
	{
		id: "knowndavis7s",
		title: "Ben Davis' current stack",
		description:
			"Ben Davis builds full stack apps with Svelte and Runed, Convex for data, neverthrow for errors, Tailwind, WorkOS for sign-in and the AI SDK for AI features.",
		person: {
			name: "Ben Davis",
			role: "Developer and YouTuber",
			url: "https://davis7.sh",
		},
		sources: [
			{
				label: 'YouTube: "My Current Stack" (2025)',
				url: "https://www.youtube.com/watch?v=Tr6QEzjl_cY",
			},
		],
		tools: [
			{
				name: "Svelte",
				url: "https://svelte.dev",
				entry: {
					kind: "tool",
					slug: "svelte",
				},
			},
			{
				name: "Runed",
				url: "https://runed.dev",
			},
			{
				name: "Convex",
				url: "https://www.convex.dev",
				entry: {
					kind: "tool",
					slug: "convex",
				},
			},
			{
				name: "neverthrow",
				url: "https://github.com/supermacro/neverthrow",
			},
			{
				name: "Tailwind CSS",
				url: "https://tailwindcss.com",
			},
			{
				name: "WorkOS",
				url: "https://workos.com",
			},
			{
				name: "AI SDK",
				url: "https://ai-sdk.dev",
			},
		],
		checkedAt: "2026-12-11",
	},
	{
		id: "knownjoshtry",
		title: "Josh tried coding's SaaS stack",
		description:
			"The stack behind Josh's review collection SaaS: Next.js on Vercel, AWS and FFmpeg for media, QStash for jobs, Clerk, Lemon Squeezy, and Postgres on Neon.",
		person: {
			name: "Josh tried coding",
			role: "Developer and YouTuber",
			url: "https://www.youtube.com/@joshtriedcoding",
		},
		sources: [
			{
				label: 'YouTube: "My Favorite Tech Stack for 2024" (2024)',
				url: "https://www.youtube.com/watch?v=UbYg6NK03aQ",
			},
		],
		tools: [
			{
				name: "Next.js",
				url: "https://nextjs.org",
				entry: {
					kind: "tool",
					slug: "next-js",
				},
			},
			{
				name: "Vercel",
				url: "https://vercel.com",
			},
			{
				name: "AWS",
				url: "https://aws.amazon.com",
			},
			{
				name: "FFmpeg",
				url: "https://ffmpeg.org",
			},
			{
				name: "Upstash QStash",
				url: "https://upstash.com/docs/qstash",
			},
			{
				name: "Lemon Squeezy",
				url: "https://www.lemonsqueezy.com",
			},
			{
				name: "Clerk",
				url: "https://clerk.com",
			},
			{
				name: "Cypress",
				url: "https://www.cypress.io",
			},
			{
				name: "Neon",
				url: "https://neon.tech",
				entry: {
					kind: "tool",
					slug: "neon",
				},
			},
			{
				name: "shadcn/ui",
				url: "https://ui.shadcn.com",
				entry: {
					kind: "component-library",
					slug: "shadcn-ui",
				},
			},
		],
		checkedAt: "2026-12-11",
	},
	{
		id: "knowndreamsc",
		title: "Dreams of Code's 2025 stack",
		description:
			"Go on the back end, TypeScript and Next.js on the front end, Postgres on Neon, Better Auth, Polar for payments, Resend for mail and Dokploy for deploys.",
		person: {
			name: "Dreams of Code",
			role: "Developer and YouTuber",
			url: "https://dreamsofcode.io",
		},
		sources: [
			{
				label:
					'YouTube: "All of the changes I\'ve made to my tech stack in 2025" (2025)',
				url: "https://www.youtube.com/watch?v=kEyXx955EEo",
			},
		],
		tools: [
			{
				name: "Go",
				url: "https://go.dev",
			},
			{
				name: "TypeScript",
				url: "https://www.typescriptlang.org",
			},
			{
				name: "Next.js",
				url: "https://nextjs.org",
				entry: {
					kind: "tool",
					slug: "next-js",
				},
			},
			{
				name: "Claude Code",
				url: "https://www.anthropic.com/claude-code",
				entry: {
					kind: "tool",
					slug: "claude-code-kb8wfi",
				},
			},
			{
				name: "shadcn/ui",
				url: "https://ui.shadcn.com",
				entry: {
					kind: "component-library",
					slug: "shadcn-ui",
				},
			},
			{
				name: "Better Auth",
				url: "https://better-auth.com",
				entry: {
					kind: "tool",
					slug: "better-auth",
				},
			},
			{
				name: "PostgreSQL",
				url: "https://www.postgresql.org",
				entry: {
					kind: "tool",
					slug: "postgres",
				},
			},
			{
				name: "sqlc",
				url: "https://sqlc.dev",
			},
			{
				name: "Drizzle ORM",
				url: "https://orm.drizzle.team",
				entry: {
					kind: "tool",
					slug: "drizzle-orm",
				},
			},
			{
				name: "Neon",
				url: "https://neon.tech",
				entry: {
					kind: "tool",
					slug: "neon",
				},
			},
			{
				name: "Polar",
				url: "https://polar.sh",
				entry: {
					kind: "tool",
					slug: "polar",
				},
			},
			{
				name: "Resend",
				url: "https://resend.com",
			},
			{
				name: "React Email",
				url: "https://react.email",
			},
			{
				name: "Dokploy",
				url: "https://dokploy.com",
				entry: {
					kind: "tool",
					slug: "dokploy",
				},
			},
			{
				name: "Doppler",
				url: "https://www.doppler.com",
			},
		],
		checkedAt: "2026-12-11",
	},
	{
		id: "knownbenawad",
		title: "Ben Awad's AI stack",
		description:
			"Ben Awad codes through the Codex app with Claude Code as backup, dictates with Wispr, and has Cursor Bugbot review pull requests on GitHub.",
		person: {
			name: "Ben Awad",
			role: "Developer and YouTuber",
			url: "https://benawad.com",
		},
		sources: [
			{
				label: 'YouTube: "My AI Tech Stack" (2026)',
				url: "https://www.youtube.com/watch?v=Jxq0CQk2rb0",
			},
		],
		tools: [
			{
				name: "Codex",
				url: "https://openai.com/codex/",
			},
			{
				name: "Claude Code",
				url: "https://www.anthropic.com/claude-code",
				entry: {
					kind: "tool",
					slug: "claude-code-kb8wfi",
				},
			},
			{
				name: "Wispr Flow",
				url: "https://wisprflow.ai",
			},
			{
				name: "GitHub",
				url: "https://github.com",
			},
			{
				name: "Cursor Bugbot",
				url: "https://cursor.com/bugbot",
			},
			{
				name: "Discord",
				url: "https://discord.com",
			},
		],
		checkedAt: "2026-12-11",
	},
	{
		id: "knownscottto",
		title: "Scott Tolinski's AI coding setup",
		description:
			"Scott Tolinski runs the OpenCode app next to the Zed editor, with GPT-5.3 Codex for detailed work and Claude Opus 4.6 for exploring, and builds with Svelte.",
		person: {
			name: "Scott Tolinski",
			role: "Co-host of Syntax",
			url: "https://scotttolinski.com",
		},
		sources: [
			{
				label:
					'YouTube (Syntax): "Wes and Scott\'s 2026 Coding Setup and Tools" (2026)',
				url: "https://www.youtube.com/watch?v=8jbQZxMgIVs",
			},
		],
		tools: [
			{
				name: "OpenCode",
				url: "https://opencode.ai",
				entry: {
					kind: "tool",
					slug: "opencode-qjlq0q",
				},
			},
			{
				name: "Zed",
				url: "https://zed.dev",
				entry: {
					kind: "tool",
					slug: "zed",
				},
			},
			{
				name: "GPT-5.3 Codex",
				url: "https://openai.com/codex/",
			},
			{
				name: "Claude Opus 4.6",
				url: "https://www.anthropic.com/claude",
			},
			{
				name: "Svelte",
				url: "https://svelte.dev",
				entry: {
					kind: "tool",
					slug: "svelte",
				},
			},
		],
		checkedAt: "2026-12-11",
	},
	{
		id: "knowntypecrf",
		title: "typecraft's terminal workflow",
		description:
			"typecraft's everyday workflow pairs tmux with Neovim, tied together by vim-tmux-navigator, vim-test, vimux and tmuxifier.",
		person: {
			name: "typecraft",
			role: "Developer and YouTuber",
			url: "https://www.typecraft.dev",
		},
		sources: [
			{
				label: 'YouTube: "My Forever Dev Workflow" (2024)',
				url: "https://www.youtube.com/watch?v=_YaI2vDbk0o",
			},
		],
		tools: [
			{
				name: "tmux",
				url: "https://github.com/tmux/tmux",
			},
			{
				name: "Neovim",
				url: "https://neovim.io",
			},
			{
				name: "vim-tmux-navigator",
				url: "https://github.com/christoomey/vim-tmux-navigator",
			},
			{
				name: "vim-test",
				url: "https://github.com/vim-test/vim-test",
			},
			{
				name: "vimux",
				url: "https://github.com/preservim/vimux",
			},
			{
				name: "tmuxifier",
				url: "https://github.com/jimeh/tmuxifier",
			},
		],
		checkedAt: "2026-12-11",
	},
];
