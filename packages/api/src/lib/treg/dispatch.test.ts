import { describe, expect, it } from "bun:test";
import type { TregAccountTarget } from "@updatenight/db/social-treg";
import { memorySocialTregStore } from "@updatenight/db/social-treg-memory-store";
import { fakeTreg, GOOD_TREG_KEY } from "../../../test-fixtures/treg-fake.ts";
import type { TregServiceDeps } from "./auth.ts";
import { sendPost } from "./dispatch.ts";

const ACTOR = "64f0c0ffee0ddba11c0ffee2";

function account(
	overrides: Partial<TregAccountTarget> & Pick<TregAccountTarget, "platform">
): TregAccountTarget {
	return {
		id: `acc-${overrides.platform}`,
		label: overrides.platform,
		handle: "",
		resourceRef: "",
		tregConnectionId: null,
		enabled: true,
		defaultSuffix: "",
		maxLength: 2000,
		updatedAt: new Date(0),
		...overrides,
	};
}

function setup(accounts: TregAccountTarget[]) {
	const treg = fakeTreg();
	const store = memorySocialTregStore({ accounts });
	const deps: TregServiceDeps = {
		clientFor: () => treg.client,
		settings: () =>
			Promise.resolve({
				TREG_TOKEN: GOOD_TREG_KEY,
				TREG_TOKEN_ENCRYPTION_KEY: "e".repeat(40),
			}),
		store: () => Promise.resolve(store),
	};
	const post = (accountIds: string[], mediaUrl = "") =>
		sendPost(deps, ACTOR, { text: "Hello", accountIds, linkUrl: "", mediaUrl });
	return { treg, store, post };
}

describe("sendPost", () => {
	it("publishes an Instagram post in two steps", async () => {
		const { treg, post } = setup([
			account({ platform: "instagram", resourceRef: "1784" }),
		]);
		treg.reply["instagram.instagram.media.container.create"] = () => ({
			data: { id: "container-1" },
		});
		treg.reply["instagram.instagram.post.publish"] = () => ({
			data: { id: "media-1" },
		});
		const dispatch = await post(["acc-instagram"], "https://u.com/p.jpg");
		expect(dispatch.results[0]).toMatchObject({
			status: "sent",
			externalId: "media-1",
			costUsd: 0.03,
		});
		expect(treg.calls[1]?.query).toEqual({
			ig_user_id: "1784",
			creation_id: "container-1",
		});
	});

	it("looks up the Postiz channel type before posting", async () => {
		const { treg, post } = setup([
			account({ platform: "postiz", resourceRef: "chan-1" }),
		]);
		treg.reply["postiz.postiz.channels.list"] = () => ({
			data: [{ id: "chan-1", identifier: "bluesky" }],
		});
		treg.reply["postiz.postiz.post.create"] = () => ({
			data: [{ postId: "p-1" }],
		});
		const dispatch = await post(["acc-postiz"]);
		expect(dispatch.results[0]?.status).toBe("sent");
		expect(treg.calls[0]?.method).toBe("GET");
		const posts = treg.calls[1]?.body?.posts as { settings: unknown }[];
		expect(posts[0]?.settings).toEqual({ __type: "bluesky" });
	});

	it("fails an account whose Treg link is gone, and sends the rest", async () => {
		const { treg, post, store } = setup([
			account({ platform: "x", tregConnectionId: 5 }),
			account({ platform: "facebook", resourceRef: "123" }),
		]);
		treg.reply["facebook.facebook.page.post.create"] = () => ({
			data: { id: "123_9" },
		});
		const dispatch = await post(["acc-x", "acc-facebook"]);
		expect(
			dispatch.results.map((r) => [r.platform, r.status, r.error])
		).toEqual([
			["x", "failed", "The Treg link of this account is gone. Link it again."],
			["facebook", "sent", null],
		]);
		expect(dispatch.results[1]?.externalUrl).toBe(
			"https://www.facebook.com/123_9"
		);
		expect(treg.calls.some((c) => c.endpointId === "x.x.post.create")).toBe(
			false
		);
		expect((await store.listDispatches()).length).toBe(1);
	});

	it("records a network's refusal as the account's error", async () => {
		const { treg, post } = setup([account({ platform: "x" })]);
		treg.reply["x.x.post.create"] = () => ({
			status: 403,
			data: { detail: "You are not permitted to perform this action." },
		});
		const dispatch = await post(["acc-x"]);
		expect(dispatch.results[0]).toMatchObject({
			status: "failed",
			error: "You are not permitted to perform this action.",
		});
	});
});
