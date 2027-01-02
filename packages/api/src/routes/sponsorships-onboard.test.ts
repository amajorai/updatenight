import { afterEach, beforeEach, describe, expect, it, mock } from "bun:test";

// The onboarding form a sponsor fills in after checkout, and the mail
// that tells the team about it (sponsorships.test.ts covers the checkout).
process.env.ADS_ENABLED = "true";
const ENTRY_ID = "a".repeat(24);
const OTHER_ENTRY_ID = "b".repeat(24);
let onboardedSponsorship: Record<string, unknown> | null = null;
let publishedEntry: Record<string, unknown> | null = null;

const findSponsorship = mock(() => onboardedSponsorship);
const updateSponsorship = mock(
	(filter: Record<string, unknown>, update: Record<string, unknown>) => ({
		filter,
		update,
	})
);
const findEntry = mock((_filter: Record<string, unknown>) => ({
	select: () => ({ lean: async () => publishedEntry }),
}));
const syncSponsoredEntry = mock(async (_entryId: unknown) => undefined);
// The site's mailer: the team notice of a sponsor that sent the form.
const sendTeamNotice = mock(
	async (_notice: { replyTo?: string; subject: string; text: string }) =>
		undefined
);

mock.module("@updatenight/db", () => ({
	Entry: { findOne: findEntry },
	Sponsorship: {
		findOne: findSponsorship,
		findOneAndUpdate: updateSponsorship,
	},
}));
mock.module("@updatenight/payments/sponsored-entries", () => ({
	syncSponsoredEntry,
}));
mock.module("@updatenight/email", () => ({
	sendTeamNotice,
	TEAM_INBOX: "hello@updatenight.com",
}));

const { sponsorships } = await import("./sponsorships.ts");

beforeEach(() => {
	onboardedSponsorship = null;
	publishedEntry = null;
	sendTeamNotice.mockImplementation(async () => undefined);
});

afterEach(() => {
	mock.clearAllMocks();
});

function post(path: string, body: unknown): Response | Promise<Response> {
	return sponsorships.request(path, {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify(body),
	});
}

describe("sponsor onboarding", () => {
	it("saves onboarding details only for a valid checkout token", async () => {
		onboardedSponsorship = { onboardToken: "onboard-1", slot: "starter" };
		const response = await post("/onboard", {
			token: "onboard-1",
			companyName: "Vector Co",
			websiteUrl: "https://vector.example.test",
			ctaText: "Try it",
			ctaUrl: "https://vector.example.test/start",
		});

		expect(response.status).toBe(200);
		expect(await response.json()).toEqual({ ok: true });
		expect(findSponsorship).toHaveBeenCalledWith({ onboardToken: "onboard-1" });
		expect(updateSponsorship).toHaveBeenCalledWith(
			{ onboardToken: "onboard-1" },
			{
				companyName: "Vector Co",
				websiteUrl: "https://vector.example.test",
				ctaText: "Try it",
				ctaUrl: "https://vector.example.test/start",
			}
		);
		expect(syncSponsoredEntry).not.toHaveBeenCalled();

		onboardedSponsorship = null;
		const unknown = await post("/onboard", { token: "guessed" });
		expect(unknown.status).toBe(404);
		expect((await post("/onboard", {})).status).toBe(400);
		// Only the saved form tells the team.
		expect(sendTeamNotice).toHaveBeenCalledTimes(1);
	});

	it("tells the team by mail, with what was bought and what the sponsor gave", async () => {
		onboardedSponsorship = {
			onboardToken: "onboard-1",
			slot: "starter",
			kind: "mcp",
			status: "active",
			buyerEmail: "buyer@vector.example.test",
		};
		const response = await post("/onboard", {
			token: "onboard-1",
			companyName: "Vector Co",
			websiteUrl: "https://vector.example.test",
			adCopy: "Search for agents",
		});

		expect(response.status).toBe(200);
		expect(sendTeamNotice).toHaveBeenCalledTimes(1);
		const [notice] = sendTeamNotice.mock.calls[0] ?? [];
		expect(notice?.subject).toBe(
			"New sponsor to review: Vector Co (Category sponsor)"
		);
		expect(notice?.replyTo).toBe("buyer@vector.example.test");
		for (const text of [
			"Placement: Category sponsor ($199 per month)",
			"Kind of entry: MCP servers",
			"Payment: received",
			"Company: Vector Co",
			"Website: https://vector.example.test",
			"Text: Search for agents",
			"Buyer email: buyer@vector.example.test",
			"/admin/sponsorships",
		]) {
			expect(notice?.text).toContain(text);
		}
	});

	it("says when the payment has not arrived yet", async () => {
		onboardedSponsorship = {
			onboardToken: "onboard-1",
			slot: "platinum",
			status: "pending",
		};
		await post("/onboard", { token: "onboard-1", companyName: "Vector Co" });

		const [notice] = sendTeamNotice.mock.calls[0] ?? [];
		expect(notice?.text).toContain(
			"Placement: Homepage sponsor ($499 per month)"
		);
		expect(notice?.text).toContain("Payment: not confirmed yet");
		expect(notice?.replyTo).toBeUndefined();
	});

	it("keeps the saved form when the mail fails", async () => {
		onboardedSponsorship = { onboardToken: "onboard-1", slot: "spotlight" };
		sendTeamNotice.mockImplementation(() =>
			Promise.reject(new Error("mailer down"))
		);
		const quiet = mock(() => undefined);
		const original = console.error;
		console.error = quiet;
		try {
			const response = await post("/onboard", {
				token: "onboard-1",
				companyName: "Vector Co",
			});
			expect(response.status).toBe(200);
			expect(await response.json()).toEqual({ ok: true });
		} finally {
			console.error = original;
		}
		expect(updateSponsorship).toHaveBeenCalledTimes(1);
		expect(quiet).toHaveBeenCalledTimes(1);
	});

	it("takes fields the form left empty as not sent", async () => {
		onboardedSponsorship = { onboardToken: "onboard-1", slot: "platinum" };
		const response = await post("/onboard", {
			token: "onboard-1",
			companyName: "Vector Co",
			websiteUrl: "https://vector.example.test",
			logoUrl: "",
			ctaText: "",
			ctaUrl: "  ",
			adCopy: "",
		});

		expect(response.status).toBe(200);
		expect(updateSponsorship).toHaveBeenCalledWith(
			{ onboardToken: "onboard-1" },
			{ companyName: "Vector Co", websiteUrl: "https://vector.example.test" }
		);
	});

	it("takes back a saved detail the form sends as null", async () => {
		onboardedSponsorship = {
			onboardToken: "onboard-1",
			slot: "platinum",
			companyName: "Vector Co",
			logoUrl: "https://vector.example.test/logo.png",
		};
		const response = await post("/onboard", {
			token: "onboard-1",
			companyName: "Vector Co",
			logoUrl: null,
		});

		expect(response.status).toBe(200);
		expect(updateSponsorship).toHaveBeenCalledWith(
			{ onboardToken: "onboard-1" },
			{ companyName: "Vector Co", $unset: { logoUrl: "" } }
		);
		expect(sendTeamNotice.mock.calls[0]?.[0]?.text).not.toContain("logo.png");
		// The company and its website are always there.
		expect(
			(await post("/onboard", { token: "onboard-1", companyName: null })).status
		).toBe(400);
	});

	it("never lets the form change the status, the slot, the kind or the dates", async () => {
		onboardedSponsorship = { onboardToken: "onboard-1", slot: "spotlight" };
		const response = await post("/onboard", {
			token: "onboard-1",
			companyName: "Vector Co",
			status: "active",
			slot: "platinum",
			kind: "tool",
			endsAt: "2099-01-01T00:00:00.000Z",
			startsAt: "2020-01-01T00:00:00.000Z",
			polarOrderId: "order-of-someone-else",
			onboardToken: "another-token",
			$set: { status: "active" },
		});

		expect(response.status).toBe(200);
		expect(updateSponsorship).toHaveBeenCalledWith(
			{ onboardToken: "onboard-1" },
			{ companyName: "Vector Co" }
		);
	});

	it("refuses links that are not web addresses and texts that are too long", async () => {
		onboardedSponsorship = { onboardToken: "onboard-1", slot: "spotlight" };
		for (const fields of [
			{ ctaUrl: "javascript:alert(1)" },
			{ websiteUrl: "data:text/html,<script>alert(1)</script>" },
			{ logoUrl: "file:///etc/passwd" },
			{ logoUrl: "not a url" },
			{ ctaText: "x".repeat(61) },
			{ adCopy: "x".repeat(501) },
			{ companyName: { $ne: null } },
			{ entryId: "not-an-id" },
			{ entryId: { $ne: null } },
		]) {
			const response = await post("/onboard", {
				token: "onboard-1",
				...fields,
			});

			expect(response.status).toBe(400);
		}
		expect(updateSponsorship).not.toHaveBeenCalled();
		expect(findSponsorship).not.toHaveBeenCalled();
	});

	it("links a published entry and brings its sponsor fields in line", async () => {
		onboardedSponsorship = {
			onboardToken: "onboard-1",
			slot: "starter",
			kind: "tool",
			status: "active",
			entryId: OTHER_ENTRY_ID,
		};
		publishedEntry = { kind: "tool" };

		const response = await post("/onboard", {
			token: "onboard-1",
			entryId: ENTRY_ID,
		});

		expect(response.status).toBe(200);
		expect(findEntry).toHaveBeenCalledWith({
			_id: ENTRY_ID,
			status: "published",
		});
		expect(updateSponsorship).toHaveBeenCalledWith(
			{ onboardToken: "onboard-1" },
			{ entryId: ENTRY_ID, kind: "tool" }
		);
		// The entry it replaced is cleared, the new one is marked.
		expect(syncSponsoredEntry.mock.calls).toEqual([
			[OTHER_ENTRY_ID],
			[ENTRY_ID],
		]);
	});

	it("refuses an entry that is not published or not of the kind that was paid for", async () => {
		onboardedSponsorship = {
			onboardToken: "onboard-1",
			slot: "starter",
			kind: "tool",
			status: "active",
		};
		publishedEntry = null;
		const draft = await post("/onboard", {
			token: "onboard-1",
			entryId: ENTRY_ID,
		});
		expect(draft.status).toBe(404);

		publishedEntry = { kind: "skill" };
		const wrongKind = await post("/onboard", {
			token: "onboard-1",
			entryId: ENTRY_ID,
		});
		expect(wrongKind.status).toBe(400);

		expect(updateSponsorship).not.toHaveBeenCalled();
		expect(syncSponsoredEntry).not.toHaveBeenCalled();
	});

	it("refuses changes to a sponsorship that has ended", async () => {
		for (const status of ["canceled", "expired"]) {
			onboardedSponsorship = {
				onboardToken: "onboard-1",
				slot: "spotlight",
				status,
			};
			const response = await post("/onboard", {
				token: "onboard-1",
				ctaUrl: "https://vector.example.test/new-target",
			});

			expect(response.status).toBe(409);
		}
		expect(updateSponsorship).not.toHaveBeenCalled();
	});
});
