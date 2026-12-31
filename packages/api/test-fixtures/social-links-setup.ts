import type { SocialLinksConfig } from "../src/lib/social-links/config.ts";
import { sealLink } from "../src/lib/social-links/config.ts";
import type { SocialLinksDeps } from "../src/lib/social-links/deps.ts";
import { socialLinksMemory } from "./social-links-memory.ts";
import {
	ADA_DID,
	APP_PASSWORD,
	fakeNetworks,
	MASTODON,
} from "./social-networks-fake.ts";

export const SITE = "https://updatenight.test";
export const POST_ID = "a".repeat(24);

export const CONFIG: SocialLinksConfig = {
	encryptionKey: "k".repeat(32),
	redirectUri: `${SITE}/api/social-links/mastodon/callback`,
	siteUrl: SITE,
};

/** Linked accounts over memory and fake networks, with a clock to turn. */
export function socialLinksSetup() {
	const clock = { now: new Date("2026-12-28T10:00:00Z") };
	const now = () => new Date(clock.now);
	const state = {
		config: CONFIG as SocialLinksConfig | null,
		memberExists: true,
		posts: new Map([[POST_ID, "**Hello** from the test"]]),
		pro: true,
		/** Until when the post waits for the automatic check. */
		waitsUntil: null as Date | null,
	};
	const memory = socialLinksMemory(now);
	const networks = fakeNetworks();
	const deps: SocialLinksDeps = {
		config: () => state.config,
		fetcher: networks.fetcher,
		isPro: async () => state.pro,
		memberExists: async () => state.memberExists,
		now,
		readPost: (postId) => {
			const body = state.posts.get(postId);
			const { waitsUntil } = state;
			return Promise.resolve(body === undefined ? null : { body, waitsUntil });
		},
		store: async () => memory.store,
	};
	return {
		deps,
		later(ms: number) {
			clock.now = new Date(clock.now.getTime() + ms);
		},
		memory,
		networks,
		state,
	};
}

export type SocialLinksSetup = ReturnType<typeof socialLinksSetup>;

export function saveBluesky(setup: SocialLinksSetup, userId = "ada") {
	return setup.memory.store.saveAccount({
		accountKey: `bluesky:${ADA_DID}`,
		handle: "ada.test",
		origin: "https://bsky.social",
		platform: "bluesky",
		profileUrl: `https://bsky.app/profile/${ADA_DID}`,
		sealedSecret: sealLink({ appPassword: APP_PASSWORD }, CONFIG),
		userId,
	});
}

export function saveMastodon(setup: SocialLinksSetup, userId = "ada") {
	setup.networks.tokens.add("mastodon-token");
	return setup.memory.store.saveAccount({
		accountKey: `mastodon:${MASTODON}:42`,
		handle: "ada@mastodon.test",
		origin: MASTODON,
		platform: "mastodon",
		profileUrl: `${MASTODON}/@ada`,
		sealedSecret: sealLink(
			{
				accessToken: "mastodon-token",
				clientId: "client-id",
				clientSecret: "client-secret",
			},
			CONFIG
		),
		userId,
	});
}
