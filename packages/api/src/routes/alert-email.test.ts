import { describe, expect, it, mock } from "bun:test";
import {
	type NewsletterTokenKeys,
	signAlertToken,
	signManageToken,
} from "@updatenight/db/newsletter-tokens";
import type { EmailAlertType } from "@updatenight/types/alerts";
import {
	type AlertEmailLinkDeps,
	createAlertEmailLinkRoutes,
} from "./alert-email.ts";

const KEYS: NewsletterTokenKeys = {
	current: "alert-link-test-secret-0123456789abcdef",
};
const MEMBER = "a00000000000000000000001";
const PAGE = "https://app.updatenight.com/alerts/unsubscribe";
const FOLLOW = signAlertToken(KEYS, { kind: "follow", userId: MEMBER });
const REPLY = signAlertToken(KEYS, { kind: "reply", userId: MEMBER });

function setup(overrides: Partial<AlertEmailLinkDeps> = {}) {
	const off = new Set<EmailAlertType>();
	const saveEmailChoice = mock<AlertEmailLinkDeps["saveEmailChoice"]>(
		(_userId, patch) => {
			for (const kind of ["follow", "reply"] as const) {
				if (patch[kind] === false) {
					off.add(kind);
				}
			}
			return Promise.resolve();
		}
	);
	const app = createAlertEmailLinkRoutes({
		keys: () => KEYS,
		now: () => new Date("2026-12-30T10:00:00.000Z"),
		readEmailOff: async () => [...off],
		saveEmailChoice,
		siteUrl: () => "https://app.updatenight.com",
		...overrides,
	});
	return { app, off, saveEmailChoice };
}

function post(token: unknown): RequestInit {
	return {
		body: JSON.stringify({ token }),
		headers: { "Content-Type": "application/json" },
		method: "POST",
	};
}

describe("the unsubscribe address in an alert mail", () => {
	it("only leads to the page when it is opened", async () => {
		const { app, saveEmailChoice } = setup();
		const res = await app.request(`/u/${FOLLOW}`);
		expect(res.status).toBe(302);
		expect(res.headers.get("location")).toBe(
			`${PAGE}?token=${encodeURIComponent(FOLLOW)}`
		);
		expect(res.headers.get("referrer-policy")).toBe("no-referrer");
		expect(saveEmailChoice).not.toHaveBeenCalled();
	});

	it("does not pass on a token that is not real", async () => {
		const { app } = setup();
		const res = await app.request("/u/made-up");
		expect(res.headers.get("location")).toBe(PAGE);
	});

	it("turns off its own kind on the one-click post, also twice", async () => {
		const { app, off, saveEmailChoice } = setup();
		for (let time = 0; time < 2; time++) {
			const res = await app.request(`/u/${FOLLOW}`, {
				body: "List-Unsubscribe=One-Click",
				headers: { "Content-Type": "application/x-www-form-urlencoded" },
				method: "POST",
			});
			expect(res.status).toBe(200);
		}
		expect([...off]).toEqual(["follow"]);
		expect(saveEmailChoice).toHaveBeenCalledWith(MEMBER, { follow: false });
	});

	it("refuses the token of a newsletter mail", async () => {
		const { app, saveEmailChoice } = setup();
		const manage = signManageToken(KEYS, { subscriberId: MEMBER });
		const res = await app.request(`/u/${manage}`, { method: "POST" });
		expect(res.status).toBe(400);
		expect(saveEmailChoice).not.toHaveBeenCalled();
	});
});

describe("the unsubscribe page's calls", () => {
	it("say what the link is about without a change", async () => {
		const { app, saveEmailChoice } = setup();
		const res = await app.request(
			`/unsubscribe?token=${encodeURIComponent(REPLY)}`
		);
		expect(res.status).toBe(200);
		expect(await res.json()).toEqual({ type: "reply", unsubscribed: false });
		expect(res.headers.get("cache-control")).toContain("no-store");
		expect(saveEmailChoice).not.toHaveBeenCalled();
	});

	it("turn the mails off on a post", async () => {
		const { app, off } = setup();
		const res = await app.request("/unsubscribe", post(REPLY));
		expect(await res.json()).toEqual({ type: "reply", unsubscribed: true });
		expect([...off]).toEqual(["reply"]);
	});

	it("refuse a broken token, and say when links cannot be read", async () => {
		const { app, saveEmailChoice } = setup();
		for (const init of [post("made-up"), post(null), { method: "POST" }]) {
			const res = await app.request("/unsubscribe", init);
			expect(res.status).toBe(400);
			expect(await res.json()).toMatchObject({ reason: "invalid" });
		}
		expect(saveEmailChoice).not.toHaveBeenCalled();
		const without = setup({ keys: () => null });
		const res = await without.app.request("/unsubscribe", post(REPLY));
		expect(res.status).toBe(503);
	});
});
