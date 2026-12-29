import { beforeEach, describe, expect, it } from "bun:test";
import {
	type NewsletterTokenKeys,
	signManageToken,
	signOutreachToken,
} from "@updatenight/db/newsletter-tokens";
import {
	FIXED_NOW,
	newTarget,
} from "@updatenight/scraper/outreach/memory-fixtures";
import { createMemoryOutreachStore } from "@updatenight/scraper/outreach/memory-store";
import { createOutreachOptOutRoutes } from "./outreach-opt-out.ts";

const KEYS: NewsletterTokenKeys = {
	current: "outreach-link-test-secret-0123456789abcdef",
};
const PROSPECT = "founder@example-labs.dev";
const UNKNOWN = "b0000000000000000000000f";
const PAGE = "https://app.example.test/outreach/unsubscribe";

let memory = createMemoryOutreachStore({ now: () => FIXED_NOW });
let targetId = "";
let token = "";

function routes(keys: NewsletterTokenKeys | null = KEYS) {
	return createOutreachOptOutRoutes({
		keys: () => keys,
		now: () => FIXED_NOW,
		siteUrl: () => "https://app.example.test",
		store: () => Promise.resolve(memory.store),
	});
}

function post(value: unknown): RequestInit {
	return {
		body: JSON.stringify({ token: value }),
		headers: { "Content-Type": "application/json" },
		method: "POST",
	};
}

const statusNow = () =>
	memory.targets.find((target) => target.id === targetId)?.status;

beforeEach(async () => {
	memory = createMemoryOutreachStore({ now: () => FIXED_NOW });
	const target = await memory.store.insertTarget(newTarget(PROSPECT));
	await memory.store.updateTarget(target.id, { status: "contacted" });
	targetId = target.id;
	token = signOutreachToken(KEYS, { targetId });
});

describe("the opt-out address in an outreach mail", () => {
	it("only leads to the page when it is opened", async () => {
		const res = await routes().request(`/u/${token}`);

		expect(res.status).toBe(302);
		expect(res.headers.get("location")).toBe(
			`${PAGE}?token=${encodeURIComponent(token)}`
		);
		expect(res.headers.get("referrer-policy")).toBe("no-referrer");
		expect(memory.suppressions).toEqual([]);
		expect(statusNow()).toBe("contacted");
	});

	it("does not pass on a token that is not real", async () => {
		const res = await routes().request("/u/made-up");
		expect(res.headers.get("location")).toBe(PAGE);
	});

	it("suppresses the address on the one-click post, also twice", async () => {
		for (let time = 0; time < 2; time++) {
			const res = await routes().request(`/u/${token}`, {
				body: "List-Unsubscribe=One-Click",
				headers: { "Content-Type": "application/x-www-form-urlencoded" },
				method: "POST",
			});
			expect(res.status).toBe(200);
		}
		expect(memory.suppressions[0]).toMatchObject({
			kind: "address",
			reason: "opt-out",
		});
		expect(memory.sharedOptOuts.has(PROSPECT)).toBe(true);
		expect(statusNow()).toBe("stopped");
	});

	it("refuses other tokens and a target that does not exist", async () => {
		const others = [
			signManageToken(KEYS, { subscriberId: targetId }),
			signOutreachToken(KEYS, { targetId: UNKNOWN }),
			"made-up",
		];
		for (const other of others) {
			const res = await routes().request(`/u/${other}`, { method: "POST" });
			expect(res.status).toBe(400);
		}
		expect(memory.suppressions).toEqual([]);
	});
});

describe("the opt-out page's calls", () => {
	it("say where the link stands without a change", async () => {
		const path = `/unsubscribe?token=${encodeURIComponent(token)}`;
		const res = await routes().request(path);

		expect(await res.json()).toEqual({ unsubscribed: false });
		expect(res.headers.get("cache-control")).toContain("no-store");
		expect(memory.suppressions).toEqual([]);

		await routes().request("/unsubscribe", post(token));
		expect(await (await routes().request(path)).json()).toEqual({
			unsubscribed: true,
		});
	});

	it("stop the mails on a post", async () => {
		const res = await routes().request("/unsubscribe", post(token));
		expect(await res.json()).toEqual({ unsubscribed: true });
		expect(statusNow()).toBe("stopped");
	});

	it("refuse a broken token, and say when links cannot be read", async () => {
		for (const init of [post("made-up"), post(null), { method: "POST" }]) {
			const res = await routes().request("/unsubscribe", init);
			expect(res.status).toBe(400);
			expect(await res.json()).toMatchObject({ reason: "invalid" });
		}
		const res = await routes(null).request("/unsubscribe", post(token));
		expect(res.status).toBe(503);
	});
});
