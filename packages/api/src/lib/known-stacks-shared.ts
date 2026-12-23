import type { KnownStackDefinition } from "./known-stacks-data.ts";
import { SHOPPING_AND_SOCIAL_STACKS } from "./known-stacks-stackshare-social.ts";
import { TRAVEL_AND_STREAMING_STACKS } from "./known-stacks-stackshare-travel.ts";

/**
 * Known stacks taken from the two stack sharing sites Update Night follows:
 * aistack.to, where builders list the AI tools they pay for and use, and
 * StackShare, where companies list their engineering stack. Every tool is one
 * the stack's page lists (or its writeup names); the company stacks keep a
 * selection of StackShare's longer lists. Read on 12 Dec 2026.
 */

/** Builders' own AI stacks from aistack.to. */
export const AISTACK_STACKS: readonly KnownStackDefinition[] = [
	{
		id: "knownorcdev8",
		title: "OrcDev's AI stack",
		description:
			"The tools OrcDev lists on aistack.to: Claude on the Max 20× plan, ChatGPT, Cursor, Vercel and Obsidian, plus Claude Code and OpenAI models wired into an OpenClaw workspace with agents for coding, email and content ideas.",
		person: {
			name: "OrcDev",
			role: "Creator of 8bitcn, an 8-bit take on shadcn/ui",
			url: "https://www.youtube.com/@orcdev",
		},
		sources: [
			{
				label: "aistack.to: OrcDev's stack",
				url: "https://aistack.to/stacks/orcdev-u9ckco",
			},
		],
		tools: [
			{
				name: "Claude",
				url: "https://claude.ai",
			},
			{
				name: "Claude Code",
				url: "https://www.anthropic.com/claude-code",
				entry: { kind: "tool", slug: "claude-code-kb8wfi" },
			},
			{
				name: "ChatGPT",
				url: "https://chatgpt.com",
			},
			{
				name: "Cursor",
				url: "https://cursor.com",
				entry: { kind: "tool", slug: "cursor" },
			},
			{
				name: "Vercel",
				url: "https://vercel.com",
			},
			{
				name: "Obsidian",
				url: "https://obsidian.md",
			},
			{
				name: "OpenClaw",
				url: "https://openclaw.ai",
				entry: { kind: "tool", slug: "openclaw" },
			},
		],
		checkedAt: "2026-12-12",
	},
	{
		id: "knownalperor",
		title: "Alper Ortac's coding stack",
		description:
			"The stack of the builder of aistack.to: Ghostex as the one entry point to Claude Code and Codex, Antigravity to try Google's models, Claude, ChatGPT and Google AI plans, and Notion, Perplexity, PostHog and OpenRouter.",
		person: {
			name: "Alper Ortac",
			role: "Builder of aistack.to",
			url: "https://x.com/alperortac",
		},
		sources: [
			{
				label: "aistack.to: Alper's coding stack",
				url: "https://aistack.to/stacks/alpers-coding-stack-unw0sl",
			},
		],
		tools: [
			{
				name: "Ghostex",
				url: "https://ghostex.dev",
				entry: { kind: "tool", slug: "ghostex" },
			},
			{
				name: "Claude Code",
				url: "https://www.anthropic.com/claude-code",
				entry: { kind: "tool", slug: "claude-code-kb8wfi" },
			},
			{
				name: "Codex",
				url: "https://openai.com/codex/",
			},
			{
				name: "Antigravity",
				url: "https://antigravity.google",
			},
			{
				name: "Claude",
				url: "https://claude.ai",
			},
			{
				name: "ChatGPT",
				url: "https://chatgpt.com",
			},
			{
				name: "Google AI",
				url: "https://ai.google.dev",
			},
			{
				name: "Notion",
				url: "https://www.notion.so",
				entry: { kind: "tool", slug: "notion" },
			},
			{
				name: "Perplexity",
				url: "https://www.perplexity.ai",
			},
			{
				name: "PostHog",
				url: "https://posthog.com",
				entry: { kind: "tool", slug: "posthog" },
			},
			{
				name: "OpenRouter",
				url: "https://openrouter.ai",
			},
		],
		checkedAt: "2026-12-12",
	},
	{
		id: "knownshadowa",
		title: "ShadowArcanist's lean AI stack",
		description:
			"A budget stack from aistack.to: Jean for coding with Codex and Claude models, Zed as the editor, Coolify for deploys, Handy for speech to text, Grok for news, ChatGPT for quick questions, Figma for thumbnails and docs visuals, and OpenCode.",
		person: {
			name: "ShadowArcanist",
			role: "Developer who makes YouTube tutorials and docs",
			url: "https://github.com/ShadowArcanist",
		},
		sources: [
			{
				label: "aistack.to: ShadowArcanist's stack",
				url: "https://aistack.to/stacks/shadowarcanist-7h15je",
			},
		],
		tools: [
			{
				name: "Jean",
				url: "https://jean.build",
				entry: { kind: "tool", slug: "jean" },
			},
			{
				name: "Codex",
				url: "https://openai.com/codex/",
			},
			{
				name: "Claude",
				url: "https://claude.ai",
			},
			{
				name: "Zed",
				url: "https://zed.dev",
				entry: { kind: "tool", slug: "zed" },
			},
			{
				name: "Coolify",
				url: "https://coolify.io",
				entry: { kind: "tool", slug: "coolify-cli" },
			},
			{
				name: "Handy",
				url: "https://handy.computer",
				entry: { kind: "tool", slug: "handy" },
			},
			{
				name: "Grok",
				url: "https://grok.com",
				entry: { kind: "tool", slug: "grok" },
			},
			{
				name: "ChatGPT",
				url: "https://chatgpt.com",
			},
			{
				name: "Figma",
				url: "https://www.figma.com",
			},
			{
				name: "OpenCode",
				url: "https://opencode.ai",
				entry: { kind: "tool", slug: "opencode-qjlq0q" },
			},
		],
		checkedAt: "2026-12-12",
	},
];

/** Well-known companies' engineering stacks from StackShare. */
export const STACKSHARE_STACKS: readonly KnownStackDefinition[] = [
	...TRAVEL_AND_STREAMING_STACKS,
	...SHOPPING_AND_SOCIAL_STACKS,
];
