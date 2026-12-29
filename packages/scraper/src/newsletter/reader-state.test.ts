import { describe, expect, it } from "bun:test";
import { verifyNewsletterToken } from "@updatenight/db/newsletter-tokens";
import { CONFIRM_SUBJECT, confirmationMessage } from "./confirm-email.ts";
import type { ReaderRow } from "./reader-state.ts";
import "./readers.fixtures.ts";

// Loaded after the fixtures, which give the database package its settings.
const { cadenceUpdate, maskAddress, preferencesOf } = await import(
	"./reader-state.ts"
);

const NOW = new Date("2026-12-05T12:00:00.000Z");
const KEYS = { current: "reader-state-test-secret-0123456789abcdefg" };
const READER = "a00000000000000000000001";

function row(status: ReaderRow["status"]): ReaderRow {
	return {
		_id: READER,
		email: "jane@example.com",
		status,
		weekly: true,
		daily: false,
	};
}

describe("masked addresses", () => {
	it("keeps the first letter and the domain", () => {
		expect(maskAddress("jane@example.com")).toBe("j***@example.com");
		expect(maskAddress("broken")).toBe("***");
	});
});

describe("For You", () => {
	const options = {
		dailyAvailable: false,
		forYouOffered: true,
		mayActivate: true,
		now: NOW,
	};
	const weekly = { weekly: true, daily: false };

	it("is off until the reader turns it on, and named only when offered", () => {
		expect(preferencesOf(row("active"), false)).not.toHaveProperty("forYou");
		expect(preferencesOf(row("active"), false, true).forYou).toBe(false);
		expect(cadenceUpdate(row("active"), weekly, options).set).toEqual(weekly);
		expect(
			cadenceUpdate(row("active"), { ...weekly, forYou: true }, options).set
		).toEqual({ ...weekly, forYou: true });
	});

	it("cannot be turned on while it is not offered", () => {
		expect(
			cadenceUpdate(
				row("active"),
				{ ...weekly, forYou: true },
				{ ...options, forYouOffered: false }
			).set
		).toEqual(weekly);
	});

	it("keeps a reader on the list alone, and goes with a full unsubscribe", () => {
		const reader = { ...row("active"), forYou: true };
		const off = { weekly: false, daily: false };
		expect(
			cadenceUpdate(reader, { ...off, forYou: true }, options).set
		).toEqual(off);
		// A request that does not name For You means all of it.
		expect(cadenceUpdate(reader, off, options).set).toEqual({
			...off,
			forYou: false,
			status: "unsubscribed",
			unsubscribedAt: NOW,
		});
	});
});

describe("cadence changes", () => {
	const options = { dailyAvailable: false, mayActivate: true, now: NOW };

	it("keeps the daily digest off without a plan", () => {
		expect(
			cadenceUpdate(row("active"), { weekly: true, daily: true }, options).set
		).toEqual({ weekly: true, daily: false });
		expect(
			cadenceUpdate(
				row("active"),
				{ weekly: true, daily: true },
				{ ...options, dailyAvailable: true }
			).set
		).toEqual({ weekly: true, daily: true });
	});

	it("treats both off as an unsubscribe", () => {
		expect(
			cadenceUpdate(row("active"), { weekly: false, daily: false }, options).set
		).toEqual({
			weekly: false,
			daily: false,
			status: "unsubscribed",
			unsubscribedAt: NOW,
		});
	});

	it("brings a reader back only with proof of the address", () => {
		const back = cadenceUpdate(
			row("unsubscribed"),
			{ weekly: true, daily: false },
			options
		);
		expect(back.set).toMatchObject({ status: "active", confirmedAt: NOW });
		expect(back.unset).toEqual({
			unsubscribedAt: "",
			unsubscribedIssueId: "",
			confirmRefusedAt: "",
		});
		// Without that proof a reader who left stays out: nothing is written,
		// so no confirmation email goes to an address that unsubscribed.
		const asked = cadenceUpdate(
			row("unsubscribed"),
			{ weekly: true, daily: false },
			{ ...options, mayActivate: false }
		);
		expect(asked).toEqual({ mailbox: null, set: null, unset: null });
		// A reader who never left and never confirmed stays pending.
		const waiting = cadenceUpdate(
			row("pending"),
			{ weekly: true, daily: false },
			{ ...options, mayActivate: false }
		);
		expect(waiting).toEqual({
			mailbox: null,
			set: { weekly: true, daily: false },
			unset: null,
		});
	});

	it("keeps the no of a reader who never confirmed", () => {
		expect(
			cadenceUpdate(row("pending"), { weekly: false, daily: false }, options)
				.set
		).toEqual({
			weekly: false,
			daily: false,
			status: "unsubscribed",
			unsubscribedAt: NOW,
			confirmRefusedAt: NOW,
		});
		const refused = { ...row("unsubscribed"), confirmRefusedAt: NOW };
		const on = { weekly: true, daily: false };
		// Somebody who did not prove the address changes nothing.
		expect(
			cadenceUpdate(refused, on, { ...options, mayActivate: false })
		).toEqual({ mailbox: null, set: null, unset: null });
		// The owner of the address takes the no back.
		const back = cadenceUpdate(refused, on, options);
		expect(back.set).toMatchObject({ status: "active" });
		expect(back.unset).toMatchObject({ confirmRefusedAt: "" });
	});

	it("says what a change means for the mailbox of the address", () => {
		const on = { weekly: true, daily: false };
		const off = { weekly: false, daily: false };
		const stranger = { ...options, mayActivate: false };
		// A reader who never confirmed and leaves closes the mailbox.
		expect(cadenceUpdate(row("pending"), off, options).mailbox).toBe("refuse");
		expect(cadenceUpdate(row("pending"), off, stranger).mailbox).toBe("refuse");
		// A confirmed reader who leaves may be asked again.
		expect(cadenceUpdate(row("active"), off, options).mailbox).toBeNull();
		// Only the owner of the address opens it again.
		for (const status of ["pending", "unsubscribed"] as const) {
			expect(cadenceUpdate(row(status), on, options).mailbox).toBe("reopen");
			expect(cadenceUpdate(row(status), on, stranger).mailbox).toBeNull();
		}
		// A change that activates nobody leaves the mailbox as it is.
		expect(cadenceUpdate(row("active"), on, options).mailbox).toBeNull();
		expect(cadenceUpdate(row("unsubscribed"), off, options).mailbox).toBeNull();
		expect(cadenceUpdate(row("bounced"), on, options).mailbox).toBeNull();
	});

	it("never changes a bounced or complained reader", () => {
		for (const status of ["bounced", "complained"] as const) {
			expect(
				cadenceUpdate(row(status), { weekly: true, daily: false }, options)
			).toEqual({ mailbox: null, set: null, unset: null });
		}
	});
});

describe("confirmation email", () => {
	const settings = {
		apiUrl: "https://api.updatenight.com",
		siteUrl: "https://app.updatenight.com",
		from: "Update Night <hello@updatenight.com>",
		replyTo: "hello@updatenight.com",
	};

	it("has one confirm link, an unsubscribe header and the sender line", async () => {
		const message = await confirmationMessage({
			keys: KEYS,
			now: NOW,
			settings,
			subscriberId: READER,
			to: "jane@example.com",
		});
		expect(message.subject).toBe(CONFIRM_SUBJECT);
		expect(message.headers["List-Unsubscribe-Post"]).toBe(
			"List-Unsubscribe=One-Click"
		);
		const header = message.headers["List-Unsubscribe"] ?? "";
		const manage = header.slice(header.lastIndexOf("/") + 1, -1);
		expect(verifyNewsletterToken(KEYS, manage, "manage", NOW).ok).toBe(true);
		const confirmLinks =
			message.html.match(/newsletter\/confirm\?token=/g) ?? [];
		expect(confirmLinks).toHaveLength(1);
		expect(message.text).toContain("A Major Pte. Ltd.");
		expect(message.html).toContain("A Major Pte. Ltd.");
		expect(message.html).toContain("max-width:600px");
		expect(message.text).not.toContain("jane@example.com");
		expect(message.idempotencyKey).toBe(
			`newsletter-confirm-${READER}-${NOW.getTime()}`
		);
	});

	it("has its own words for a reader who already gets the digest", async () => {
		const message = await confirmationMessage({
			connect: true,
			keys: KEYS,
			now: NOW,
			settings,
			subscriberId: READER,
			to: "jane@example.com",
		});
		expect(message.subject).not.toBe(CONFIRM_SUBJECT);
		const confirmLinks =
			message.html.match(/newsletter\/confirm\?token=/g) ?? [];
		expect(confirmLinks).toHaveLength(1);
		for (const words of [message.html, message.text]) {
			expect(words).toContain("An account with this address asked");
			expect(words).toContain("Your subscription stays as it is.");
			// Nothing in it ends the subscription the reader has.
			expect(words).not.toContain("Never send");
			expect(words).not.toContain("newsletter/unsubscribe");
		}
		// The provider takes no newsletter email without this header.
		expect(message.headers["List-Unsubscribe-Post"]).toBe(
			"List-Unsubscribe=One-Click"
		);
	});

	it("refuses to build without a signing secret", async () => {
		await expect(
			confirmationMessage({
				keys: null,
				now: NOW,
				settings,
				subscriberId: READER,
				to: "jane@example.com",
			})
		).rejects.toThrow();
	});
});
