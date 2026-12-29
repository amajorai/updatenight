import { describe, expect, it } from "bun:test";
import { CrossPostJob } from "./models/cross-post-job.model.ts";
import { LinkedSocialAccount } from "./models/linked-social-account.model.ts";
import { MastodonApp } from "./models/mastodon-app.model.ts";
import { SocialLinkState } from "./models/social-link-state.model.ts";

const keysOf = (model: { schema: { indexes(): unknown } }) =>
	(model.schema.indexes() as [unknown, Record<string, unknown>][]).map(
		([keys, options]) => ({
			expires: options.expireAfterSeconds,
			keys,
			unique: options.unique === true,
		})
	);

describe("linked account indexes", () => {
	it("keeps one job per post and account", () => {
		expect(keysOf(CrossPostJob)).toContainEqual({
			expires: undefined,
			keys: { accountKey: 1, postId: 1 },
			unique: true,
		});
	});

	it("has an index for the due jobs, the expired ones and a member's list", () => {
		const keys = keysOf(CrossPostJob).map((index) => index.keys);
		expect(keys).toContainEqual({ nextAttemptAt: 1, status: 1 });
		expect(keys).toContainEqual({ leaseUntil: 1, status: 1 });
		expect(keys).toContainEqual({ createdAt: -1, userId: 1 });
	});

	it("keeps one row per member and account, and one app per server", () => {
		expect(keysOf(LinkedSocialAccount)).toContainEqual({
			expires: undefined,
			keys: { accountKey: 1, userId: 1 },
			unique: true,
		});
		expect(keysOf(MastodonApp)).toContainEqual({
			expires: undefined,
			keys: { origin: 1, redirectUri: 1 },
			unique: true,
		});
	});

	it("deletes a link in progress once it is over", () => {
		expect(keysOf(SocialLinkState)).toContainEqual({
			expires: 0,
			keys: { expiresAt: 1 },
			unique: false,
		});
	});
});
