import { DEFAULT_SITE_URL } from "@updatenight/env/site";
import type { DealInviteEmailProps } from "./deal-invite.tsx";
import type { DigestItem } from "./digest.tsx";
import type { FollowEmailProps } from "./follow.tsx";
import type { JobMatchEmailProps } from "./job-match.tsx";
import type {
	DailyDigestProps,
	DigestLinks,
	DigestStory,
	DigestTool,
	WeeklyDigestProps,
} from "./newsletter/types.ts";
import type { NewsletterConfirmEmailProps } from "./newsletter-confirm.tsx";
import type { ReplyEmailProps } from "./reply.tsx";
import type { TeamNoticeEmailProps } from "./team-notice.tsx";

// Sample inputs of every template, shared by the tests and the preview
// script. They look like real mail so a screenshot reads like the real thing.

export const SAMPLE_SITE = DEFAULT_SITE_URL;

export const SAMPLE_DIGEST_ITEMS: DigestItem[] = [
	{
		kind: "tool",
		slug: "bun",
		name: "Bun",
		tagline:
			"A fast JavaScript runtime, bundler, test runner and package manager.",
		homepageUrl: "https://bun.sh",
	},
	{
		kind: "mcp",
		slug: "github-server",
		name: "GitHub MCP",
		tagline: "Let your agent read issues and open pull requests.",
		homepageUrl: "https://github.com",
	},
	{
		kind: "component",
		slug: "button",
		componentLibrarySlug: "shadcn-ui",
		componentSlug: "button",
		name: "Button",
		tagline: "The shadcn/ui button, ready to copy into your app.",
		homepageUrl: "https://ui.shadcn.com",
	},
];

/** A GitHub repository's social card: a real https picture for samples. */
function repoCard(repo: string): string {
	return `https://opengraph.githubassets.com/1/${repo}`;
}

const SAMPLE_STORIES: DigestStory[] = [
	{
		title: "Bun 1.3 ships a built-in Postgres client and a faster test runner",
		summary:
			"The runtime now talks to Postgres and Redis without a package, and bun test runs most suites twice as fast.",
		whyItMatters:
			"One fewer dependency in most backends, and quicker CI for anyone already on Bun.",
		sourceName: "bun.sh",
		category: "Launch",
		url: "https://bun.sh/blog",
		image: repoCard("oven-sh/bun"),
	},
	{
		title: "Claude Code adds hooks that run your own checks before each edit",
		summary:
			"Teams can block a change, run a linter or ask for review before the agent writes a file.",
		sourceName: "Anthropic",
		category: "Update",
		url: "https://docs.anthropic.com/en/docs/claude-code/hooks",
		image: repoCard("anthropics/claude-code"),
	},
	{
		title: "shadcn/ui gets a registry for blocks you can share across apps",
		summary:
			"Publish a block once and pull it into any project with one command.",
		sourceName: "ui.shadcn.com",
		url: "https://ui.shadcn.com/docs/registry",
		image: repoCard("shadcn-ui/ui"),
	},
	{
		title: "Vercel cuts cold starts for Python functions to under 100 ms",
		summary: "Fluid compute now covers Python, with the same pricing.",
		sourceName: "Vercel",
		category: "Infra",
		url: "https://vercel.com/changelog",
	},
];

const SAMPLE_TOOLS: DigestTool[] = [
	{
		name: "Biome",
		kindLabel: "Tool",
		note: "18.2k stars",
		tagline: "Format and lint JavaScript and TypeScript in one fast pass.",
		url: "https://biomejs.dev",
		image: repoCard("biomejs/biome"),
	},
	{
		name: "GitHub MCP",
		kindLabel: "MCP server",
		note: "Free",
		tagline: "Let your agent read issues and open pull requests.",
		url: "https://github.com/github/github-mcp-server",
		image: repoCard("github/github-mcp-server"),
	},
	{
		name: "Drizzle ORM",
		kindLabel: "Tool",
		note: "27.1k stars",
		tagline: "A typed SQL layer that stays close to SQL.",
		url: "https://orm.drizzle.team",
		image: repoCard("drizzle-team/drizzle-orm"),
	},
	{
		name: "React Email",
		kindLabel: "Library",
		note: "15.4k stars",
		tagline: "Build and test emails with React components.",
		url: "https://react.email",
		image: repoCard("resend/react-email"),
	},
];

const SAMPLE_TRENDING: DigestTool[] = [
	{
		name: "openai/codex",
		kindLabel: "GitHub",
		note: "2,140 stars this week",
		tagline: "A coding agent that runs in your terminal.",
		url: "https://github.com/openai/codex",
	},
	{
		name: "Show HN: Plain-text budgets",
		kindLabel: "Show HN",
		note: "312 points on Show HN",
		tagline: "Track spending in a text file your editor already opens.",
		url: "https://news.ycombinator.com/show",
	},
];

const SAMPLE_LINKS: DigestLinks = {
	webUrl: `${SAMPLE_SITE}/newsletter/issues/2026-12-13`,
	preferencesUrl: `${SAMPLE_SITE}/newsletter/preferences?token=sample`,
	unsubscribeUrl: `${SAMPLE_SITE}/newsletter/unsubscribe?token=sample`,
	newsUrl: `${SAMPLE_SITE}/news`,
	directoryUrl: `${SAMPLE_SITE}/directory`,
};

const SENDER = "Update Night, A Major Pte. Ltd., Singapore";

export const SAMPLE_WEEKLY: WeeklyDigestProps = {
	headline: "Runtimes got faster, agents got guard rails.",
	preview: "Bun 1.3, hooks in Claude Code and four tools worth a try.",
	issue: 14,
	rangeLabel: "7 Dec to 13 Dec",
	storiesRead: 212,
	lead: SAMPLE_STORIES[0] as DigestStory,
	stories: SAMPLE_STORIES.slice(1),
	tools: SAMPLE_TOOLS,
	trending: SAMPLE_TRENDING,
	sponsor: {
		name: "Neon",
		line: "Serverless Postgres with branches for every pull request.",
		url: "https://neon.tech",
	},
	upgrade: { url: `${SAMPLE_SITE}/pricing` },
	links: SAMPLE_LINKS,
	postalAddress: SENDER,
	siteUrl: SAMPLE_SITE,
};

export const SAMPLE_DAILY: DailyDigestProps = {
	headline: "Bun talks to Postgres now, and agents ask before they edit.",
	preview: "Four stories and two new tools, in two minutes.",
	dateLabel: "Sunday, 13 December",
	stories: SAMPLE_STORIES,
	tools: SAMPLE_TOOLS.slice(0, 2),
	trending: SAMPLE_TRENDING,
	links: SAMPLE_LINKS,
	postalAddress: SENDER,
	siteUrl: SAMPLE_SITE,
};

export const SAMPLE_CONFIRM: NewsletterConfirmEmailProps = {
	confirmUrl: "https://api.updatenight.com/newsletter/confirm?token=sample",
	days: 7,
	siteUrl: SAMPLE_SITE,
	unsubscribeUrl: `${SAMPLE_SITE}/newsletter/unsubscribe?token=sample`,
};

export const SAMPLE_DEAL_INVITE: DealInviteEmailProps = {
	greeting: "Hi Acme team,",
	intro:
		"Update Night is running a 12.12 deals page for Singapore and Malaysia, from 1 Dec 2026 to 12 Dec 2026. Listing a deal is free. Add your discount here, it takes two minutes:",
	featured:
		"Featured spots at the top of the page are also available from $29.",
	formUrl: `${SAMPLE_SITE}/deals/owner?token=sample`,
	unsubscribeUrl: `${SAMPLE_SITE}/deals/unsubscribe?token=sample`,
	why: "You get this because this address is listed publicly as the business contact of acme.io.",
	senderLine: SENDER,
	siteUrl: SAMPLE_SITE,
};

export const SAMPLE_FOLLOW: FollowEmailProps = {
	followerName: "Grace Lin",
	followerHandle: "grace",
	ownHandle: "ada",
	followerHeadline: "Building a tiny CRM for bakeries. Ships on Fridays.",
	siteUrl: SAMPLE_SITE,
};

export const SAMPLE_JOB_MATCH: JobMatchEmailProps = {
	companyName: "Vector",
	reasons: ["Your skills include TypeScript and React", "Fully remote"],
	siteUrl: SAMPLE_SITE,
	slug: "product-engineer-a1b2c3",
	title: "Product engineer",
};

export const SAMPLE_REPLY: ReplyEmailProps = {
	replierName: "Grace Lin",
	postId: "6757c0ffee0000000000abcd",
	postTitle: "Week 3 of building in public",
	replyText:
		"Love the new onboarding. The empty state finally tells me what to do first. Did you try putting the import button above the fold?",
	siteUrl: SAMPLE_SITE,
};

export const SAMPLE_TEAM_NOTICE: TeamNoticeEmailProps = {
	subject: "New sponsor to review: Vector",
	text: "Vector paid for a sponsor spot and waits for your review.\n\nPlan: Weekly digest\nReply goes to: buyer@vector.example.test\n\nReview it on the admin page before the next issue goes out.",
	siteUrl: SAMPLE_SITE,
};

export const SAMPLES = {
	welcome: { name: "Ada", siteUrl: SAMPLE_SITE },
	magicLink: {
		email: "ada@example.com",
		siteUrl: SAMPLE_SITE,
		url: `${SAMPLE_SITE}/api/auth/magic-link/verify?token=sample-token-0123456789`,
	},
	verifyAccount: {
		email: "ada@example.com",
		siteUrl: SAMPLE_SITE,
		url: `${SAMPLE_SITE}/api/auth/verify-email?token=sample-token-0123456789`,
	},
	passwordLink: {
		email: "ada@example.com",
		siteUrl: SAMPLE_SITE,
		url: `${SAMPLE_SITE}/reset-password?token=sample-token-0123456789`,
	},
	foundingThankYou: { name: "Ada", siteUrl: SAMPLE_SITE },
	digest: { items: SAMPLE_DIGEST_ITEMS, name: "Ada", siteUrl: SAMPLE_SITE },
	organizationInvitation: {
		inviterName: "Grace",
		organizationName: "Night Shift Labs",
		role: "member",
		siteUrl: SAMPLE_SITE,
		url: `${SAMPLE_SITE}/accept-invitation/sample-invite-0123`,
	},
};
