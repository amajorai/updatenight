import { describe, expect, it } from "bun:test";
import {
	linksFor,
	type SocialPostResult,
	shortestLimit,
	stillToPost,
	toSocialPost,
	toSocialsStatus,
} from "./socials-types.ts";

describe("admin socials status", () => {
	it("refuses an answer that is not the status", () => {
		expect(toSocialsStatus(null)).toBeNull();
		expect(toSocialsStatus({ error: "Forbidden" })).toBeNull();
		expect(toSocialsStatus({ connected: "yes", accounts: [] })).toBeNull();
	});

	it("fills what the API leaves out and drops broken rows", () => {
		const status = toSocialsStatus({
			connected: false,
			baseUrl: "http://treg.local",
			accounts: [
				{ id: "acc_1", platform: "linkedin", label: "UN" },
				{ id: "acc_2", platform: "myspace", label: "Old" },
				{ platform: "x" },
			],
			connections: [
				{ id: 3, provider: "x", name: "updatenight", status: "active" },
				{ id: "4", provider: "x" },
			],
		});
		expect(status).toMatchObject({
			baseUrl: "https://treg.to",
			tokenSource: "none",
			teams: [],
			posts: [],
		});
		expect(status?.accounts).toEqual([
			{
				id: "acc_1",
				platform: "linkedin",
				label: "UN",
				handle: "",
				resourceRef: "",
				tregConnectionId: null,
				enabled: true,
				defaultSuffix: "",
				maxLength: 3000,
			},
		]);
		expect(status?.links.map((link) => link.id)).toEqual([3]);
		expect(linksFor(status?.links ?? [], "x")).toHaveLength(1);
		expect(linksFor(status?.links ?? [], "linkedin")).toHaveLength(0);
	});

	it("links a result only to an https page", () => {
		const post = toSocialPost({
			id: "d1",
			text: "Hi",
			results: [
				{
					accountId: "a",
					platform: "x",
					status: "sent",
					externalUrl: "https://x.com/un/status/1",
				},
				{
					accountId: "b",
					platform: "x",
					status: "sent",
					externalUrl: "javascript:alert(1)",
				},
			],
		});
		expect(post?.results.map((result) => result.externalUrl)).toEqual([
			"https://x.com/un/status/1",
			null,
		]);
	});

	it("keeps only the accounts without the post chosen after a partly failed one", () => {
		const result = (
			accountId: string,
			status: SocialPostResult["status"]
		): SocialPostResult => ({
			accountId,
			error: null,
			externalUrl: null,
			label: accountId,
			platform: "x",
			status,
		});
		const results = [result("a", "sent"), result("b", "failed")];

		expect([...stillToPost(new Set(["a", "b"]), results)]).toEqual(["b"]);
		// One that was ticked meanwhile stays as well.
		expect([...stillToPost(new Set(["a", "c"]), results)]).toEqual(["c"]);
	});

	it("finds the shortest limit of the chosen, switched-on accounts", () => {
		const base = {
			platform: "x" as const,
			label: "",
			handle: "",
			resourceRef: "",
			tregConnectionId: null,
			defaultSuffix: "",
		};
		const accounts = [
			{ ...base, id: "a", enabled: true, maxLength: 3000 },
			{ ...base, id: "b", enabled: true, maxLength: 280 },
			{ ...base, id: "c", enabled: false, maxLength: 100 },
		];
		expect(shortestLimit(accounts, new Set(["a", "b", "c"]))).toBe(280);
		expect(shortestLimit(accounts, new Set(["a"]))).toBe(3000);
		expect(shortestLimit(accounts, new Set())).toBeNull();
	});
});
