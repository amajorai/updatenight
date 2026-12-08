import { describe, expect, it } from "bun:test";
import {
	importResult,
	insertOutcome,
	isValidAddress,
	mailboxKey,
	normalizeAddress,
	planSubscriberImport,
} from "./import-rows.ts";

const NOW = new Date("2026-12-05T02:00:00.000Z");

describe("addresses", () => {
	it("trims and lower-cases", () => {
		expect(normalizeAddress("  Ann@Example.COM ")).toBe("ann@example.com");
	});

	it("takes ordinary addresses", () => {
		for (const address of [
			"ann@example.com",
			"ann.lee+news@mail.example.co.uk",
			"o'brien@example.ie",
			"x_y-z@sub-domain.example.io",
		]) {
			expect(isValidAddress(address)).toBe(true);
		}
	});

	it("refuses anything that is not one plain address", () => {
		for (const address of [
			"",
			"ann",
			"@example.com",
			"ann@",
			"ann@example",
			"ann@@example.com",
			"ann lee@example.com",
			"ann@example.com\r\nbcc: x@y.com",
			"<ann@example.com>",
			"ann@-example.com",
			"ann@example.c",
			"ann..lee@example.com",
			".ann@example.com",
			"ann@[127.0.0.1]",
			`${"a".repeat(65)}@example.com`,
			`ann@${"a".repeat(250)}.com`,
		]) {
			expect(isValidAddress(address)).toBe(false);
		}
	});
});

describe("the mailbox of an address", () => {
	it("is the address itself for a plain one", () => {
		expect(mailboxKey("ann@example.com")).toBe("ann@example.com");
		expect(mailboxKey("ann.lee@example.com")).toBe("ann.lee@example.com");
		expect(mailboxKey("o'brien@example.ie")).toBe("o'brien@example.ie");
	});

	it("drops what follows the first plus sign", () => {
		expect(mailboxKey("ann+news@example.com")).toBe("ann@example.com");
		expect(mailboxKey("ann+1+2@example.com")).toBe("ann@example.com");
		expect(mailboxKey("ann.lee+x@mail.example.co.uk")).toBe(
			"ann.lee@mail.example.co.uk"
		);
		// The same name at another domain is another mailbox.
		expect(mailboxKey("ann+news@example.org")).toBe("ann@example.org");
	});

	it("keeps a name that starts with a plus sign whole", () => {
		expect(mailboxKey("+ann@example.com")).toBe("+ann@example.com");
		expect(mailboxKey("+@example.com")).toBe("+@example.com");
	});

	it("folds the dots and both names of Gmail into one", () => {
		for (const spelling of [
			"annlee@gmail.com",
			"ann.lee@gmail.com",
			"a.n.n.l.e.e@gmail.com",
			"annlee@googlemail.com",
			"ann.lee+shop@googlemail.com",
			"an.nlee+a.b+c@gmail.com",
			"ann.lee+@gmail.com",
		]) {
			expect(mailboxKey(spelling)).toBe("annlee@gmail.com");
		}
		// Dots only fold at Gmail: elsewhere they are part of the name.
		expect(mailboxKey("ann.lee@outlook.com")).not.toBe(
			mailboxKey("annlee@outlook.com")
		);
		// A domain that only ends like Gmail is not Gmail.
		expect(mailboxKey("ann.lee@notgmail.com")).toBe("ann.lee@notgmail.com");
		expect(mailboxKey("ann.lee@gmail.com.example.org")).toBe(
			"ann.lee@gmail.com.example.org"
		);
	});

	it("folds the three domains of iCloud into one, and keeps its dots", () => {
		for (const spelling of [
			"annlee@icloud.com",
			"annlee@me.com",
			"annlee@mac.com",
			"annlee+shop@me.com",
		]) {
			expect(mailboxKey(spelling)).toBe("annlee@icloud.com");
		}
		// Apple does not say that dots do not count.
		expect(mailboxKey("ann.lee@me.com")).toBe("ann.lee@icloud.com");
		expect(mailboxKey("ann.lee@icloud.com")).not.toBe(
			mailboxKey("annlee@icloud.com")
		);
	});

	it("folds the domains of Proton and its dots, underscores and hyphens", () => {
		for (const spelling of [
			"annlee@proton.me",
			"annlee@protonmail.com",
			"annlee@pm.me",
			"annlee@protonmail.ch",
			"ann.lee@proton.me",
			"ann_lee@protonmail.com",
			"ann-lee@pm.me",
			"a.n_n-lee+shop@protonmail.com",
		]) {
			expect(mailboxKey(spelling)).toBe("annlee@proton.me");
		}
		// A name of nothing but those signs is kept as typed: no key
		// without a name.
		expect(mailboxKey("_-_@proton.me")).toBe("_-_@proton.me");
	});

	it("reads the Fastmail address with the name in the domain", () => {
		expect(mailboxKey("shop@annlee.fastmail.com")).toBe("annlee@fastmail.com");
		expect(mailboxKey("anything+x@annlee.fastmail.com")).toBe(
			"annlee@fastmail.com"
		);
		expect(mailboxKey("annlee+shop@fastmail.com")).toBe("annlee@fastmail.com");
		expect(mailboxKey("news@annlee.fastmail.fm")).toBe("annlee@fastmail.fm");
		// Fastmail does not say that one name at both domains is one mailbox.
		expect(mailboxKey("annlee@fastmail.fm")).not.toBe(
			mailboxKey("annlee@fastmail.com")
		);
		// Only one level is an address of Fastmail, and dots count there.
		expect(mailboxKey("x@shop.annlee.fastmail.com")).toBe(
			"x@shop.annlee.fastmail.com"
		);
		expect(mailboxKey("ann.lee@fastmail.com")).toBe("ann.lee@fastmail.com");
		// A domain that only ends like Fastmail is not Fastmail.
		expect(mailboxKey("x@annlee.notfastmail.com")).toBe(
			"x@annlee.notfastmail.com"
		);
	});

	it("gives Outlook only the plus rule: dots and its domains count", () => {
		expect(mailboxKey("annlee+shop@outlook.com")).toBe("annlee@outlook.com");
		expect(mailboxKey("annlee+shop@hotmail.com")).toBe("annlee@hotmail.com");
		expect(mailboxKey("annlee+shop@live.com")).toBe("annlee@live.com");
		const keys = new Set(
			[
				"annlee@outlook.com",
				"ann.lee@outlook.com",
				"annlee@hotmail.com",
				"annlee@live.com",
			].map(mailboxKey)
		);
		expect(keys.size).toBe(4);
	});

	it("keeps two people at a domain it does not know two mailboxes", () => {
		const people = [
			"ann.lee@example.com",
			"annlee@example.com",
			"ann_lee@example.com",
			"ann-lee@example.com",
			"annlee@example.org",
			"annlee@mail.example.com",
			"shop@annlee.example.com",
			"news@annlee.example.com",
			// The same names as the folded services, at a company domain.
			"ann.lee@icloud.com.example.net",
			"annlee@me.com.au",
			"ann.lee@proton.me.example.net",
		];
		expect(new Set(people.map(mailboxKey)).size).toBe(people.length);
		for (const person of people) {
			expect(mailboxKey(person)).toBe(person);
		}
	});

	it("is its own key: a key is never cut a second time", () => {
		for (const address of [
			"x_y-z@sub-domain.example.io",
			"a+b@gmail.com",
			"a.b.c+d.e@googlemail.com",
			"+ann@example.com",
			"ann.lee+x@mac.com",
			"a.n_n-lee+shop@pm.me",
			"_-_@proton.me",
			"shop+x@annlee.fastmail.com",
			"x@shop.annlee.fastmail.fm",
		]) {
			expect(mailboxKey(mailboxKey(address))).toBe(mailboxKey(address));
		}
	});
});

describe("planSubscriberImport", () => {
	it("adds valid new addresses as active weekly readers confirmed now", () => {
		const joined = new Date("2024-03-01T00:00:00.000Z");
		const plan = planSubscriberImport(
			[{ email: " Ann@Example.com", disabled: false, createdAt: joined }],
			"substack",
			NOW
		);
		expect(plan.docs).toEqual([
			{
				email: "ann@example.com",
				status: "active",
				weekly: true,
				daily: false,
				source: "substack",
				confirmedAt: NOW,
				importedCreatedAt: joined,
			},
		]);
	});

	it("skips readers that left the old list, even with a broken address", () => {
		const plan = planSubscriberImport(
			[
				{ email: "gone@example.com", disabled: true },
				{ email: "broken", disabled: true },
			],
			"substack",
			NOW
		);
		expect(plan.docs).toHaveLength(0);
		expect(plan.skipped).toBe(2);
		expect(plan.invalid).toBe(0);
	});

	it("counts invalid rows and repeats within the file", () => {
		const plan = planSubscriberImport(
			[
				{ email: "a@example.com", disabled: false },
				{ email: "A@EXAMPLE.COM", disabled: false },
				{ email: "", disabled: false },
				{ email: "nope", disabled: false },
			],
			"admin",
			NOW
		);
		expect(plan).toMatchObject({ total: 4, duplicates: 1, invalid: 2 });
		expect(plan.docs.map((doc) => doc.email)).toEqual(["a@example.com"]);
	});

	it("keeps the form a waitlist row came from", () => {
		const plan = planSubscriberImport(
			[{ email: "w@example.com", disabled: false, sourceDetail: "home-hero" }],
			"waitlist",
			NOW
		);
		expect(plan.docs[0]).toMatchObject({
			source: "waitlist",
			sourceDetail: "home-hero",
		});
	});
});

describe("insertOutcome", () => {
	it("counts everything as written when the write did not fail", () => {
		expect(insertOutcome(null, 5)).toEqual({ existing: 0, inserted: 5 });
	});

	it("counts duplicate key errors as known readers", () => {
		const error = Object.assign(new Error("bulk"), {
			writeErrors: [{ code: 11_000 }, { code: 11_000 }],
		});
		expect(insertOutcome(error, 5)).toEqual({ existing: 2, inserted: 3 });
	});

	it("reads a single write error that is not in a list", () => {
		const error = Object.assign(new Error("bulk"), {
			writeErrors: { code: 11_000 },
		});
		expect(insertOutcome(error, 1)).toEqual({ existing: 1, inserted: 0 });
	});

	it("throws any other failure again", () => {
		const mixed = Object.assign(new Error("bulk"), {
			writeErrors: [{ code: 11_000 }, { code: 121 }],
		});
		expect(() => insertOutcome(mixed, 2)).toThrow("bulk");
		const network = new Error("connection closed");
		expect(() => insertOutcome(network, 2)).toThrow("connection closed");
	});
});

describe("importResult", () => {
	it("adds repeats in the file to the known readers", () => {
		const plan = planSubscriberImport(
			[
				{ email: "a@example.com", disabled: false },
				{ email: "a@example.com", disabled: false },
				{ email: "b@example.com", disabled: false },
				{ email: "x", disabled: false },
				{ email: "c@example.com", disabled: true },
			],
			"substack",
			NOW
		);
		expect(importResult(plan, { inserted: 1, existing: 1 })).toEqual({
			total: 5,
			imported: 1,
			existing: 2,
			invalid: 1,
			skipped: 1,
		});
	});
});
