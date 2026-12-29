import { afterEach, describe, expect, it } from "bun:test";
import {
	linkBluesky,
	loadMySocialLinks,
	readLinkOutcome,
	readMySocialLinks,
	startMastodonLink,
	unlinkSocialAccount,
} from "./social-links";

const ACCOUNT = {
	handle: "ada@mastodon.test",
	id: "1",
	needsRelink: false,
	platform: "mastodon",
	profileUrl: "https://mastodon.test/@ada",
	selected: true,
};
const COPY = {
	createdAt: "2026-12-28T10:00:00.000Z",
	handle: "ada@mastodon.test",
	id: "2",
	platform: "mastodon",
	postId: "3",
	reason: null,
	status: "sent",
	url: "https://mastodon.test/@ada/1",
};
const MINE = { accounts: [ACCOUNT], allowed: true, recent: [COPY] };

const realFetch = globalThis.fetch;
afterEach(() => {
	globalThis.fetch = realFetch;
});

function answer(status: number, body: unknown) {
	const asked: string[] = [];
	globalThis.fetch = ((url: string, init?: RequestInit) => {
		asked.push(
			`${init?.method ?? "GET"} ${new URL(url, "https://a.test").pathname}`
		);
		return Promise.resolve(new Response(JSON.stringify(body), { status }));
	}) as unknown as typeof fetch;
	return asked;
}

describe("readMySocialLinks", () => {
	it("reads the accounts and the copies", () => {
		expect(readMySocialLinks(MINE)).toEqual(MINE as never);
	});

	it("leaves out what it does not know, and an address that is not https", () => {
		const read = readMySocialLinks({
			accounts: [
				{ ...ACCOUNT, platform: "other" },
				{ ...ACCOUNT, profileUrl: "javascript:alert(1)" },
				null,
			],
			allowed: true,
			recent: [
				{ ...COPY, status: "other" },
				{ ...COPY, url: "http://mastodon.test/1" },
			],
		});
		expect(read?.accounts).toEqual([]);
		expect(read?.recent.map((copy) => copy.url)).toEqual([null]);
	});

	it("refuses an answer in another shape", () => {
		for (const value of [null, {}, { ...MINE, allowed: "yes" }]) {
			expect(readMySocialLinks(value)).toBeNull();
		}
	});
});

describe("readLinkOutcome", () => {
	it("knows the ends of a link and nothing else", () => {
		expect(readLinkOutcome("?social=linked")).toBe("linked");
		expect(readLinkOutcome("?social=other")).toBeNull();
		expect(readLinkOutcome("")).toBeNull();
	});
});

describe("the calls", () => {
	it("tell linked accounts switched off apart from a failed read", async () => {
		answer(404, { error: "Not found" });
		expect(await loadMySocialLinks()).toBe("off");
		answer(500, {});
		expect(await loadMySocialLinks()).toBeNull();
		answer(200, MINE);
		expect(await loadMySocialLinks()).toEqual(MINE as never);
	});

	it("answer the server's words for a problem", async () => {
		answer(403, { error: "Linked accounts come with Pro." });
		expect(await linkBluesky("ada.test", "password")).toEqual({
			error: "Linked accounts come with Pro.",
		});
	});

	it("go only to an https page of the member's server", async () => {
		answer(200, { url: "https://mastodon.test/oauth/authorize" });
		expect(await startMastodonLink("mastodon.test")).toEqual({
			value: "https://mastodon.test/oauth/authorize",
		});
		answer(200, { url: "javascript:alert(1)" });
		expect(await startMastodonLink("mastodon.test")).toHaveProperty("error");
	});

	it("unlink one account", async () => {
		const asked = answer(200, { links: MINE, revoked: true });
		expect(await unlinkSocialAccount("1")).toEqual({
			value: { links: MINE, revoked: true },
		} as never);
		expect(asked).toEqual(["DELETE /api/social-links/accounts/1"]);
	});
});
