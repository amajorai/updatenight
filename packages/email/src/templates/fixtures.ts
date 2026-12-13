import { DEFAULT_SITE_URL } from "@updatenight/env/site";
import type { DigestItem } from "./digest.tsx";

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
