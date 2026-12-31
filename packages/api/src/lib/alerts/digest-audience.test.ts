import { describe, expect, it } from "bun:test";
import { digestAudience, unalertedDigests } from "./digest-audience.ts";

const NOW = new Date("2026-12-31T08:00:00.000Z");
const MEMBERS = Array.from({ length: 45 }, (_, index) => `m${index}`);

describe("digest alerts", () => {
	it("take the kinds with a public page only, never For You", () => {
		expect(unalertedDigests(NOW)).toEqual({
			alertsSentAt: { $exists: false },
			kind: { $in: ["weekly", "daily"] },
			sentAt: { $gte: new Date("2026-12-30T08:00:00.000Z") },
			status: "sent",
		});
	});

	it("go to every member for a weekly issue, without a plan check", async () => {
		const audience = await digestAudience("weekly", MEMBERS, NOW, () =>
			Promise.reject(new Error("no plan check"))
		);
		expect(audience).toEqual(MEMBERS);
	});

	it("go to the members whose plan opens a daily issue", async () => {
		const paid = new Set(["m1", "m20", "m44"]);
		const audience = await digestAudience("daily", MEMBERS, NOW, (userId) =>
			Promise.resolve(paid.has(userId))
		);
		expect(audience).toEqual(["m1", "m20", "m44"]);
	});
});
