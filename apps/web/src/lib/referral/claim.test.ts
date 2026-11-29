import { describe, expect, it } from "bun:test";
import { claimReferral } from "./claim.ts";

function setup(cookie: string | undefined, answer: number | Error = 200) {
	const sent: string[] = [];
	let removed = 0;
	return {
		sent,
		removed: () => removed,
		deps: {
			read: () => cookie,
			remove: () => {
				removed += 1;
			},
			post: (ref: string) => {
				sent.push(ref);
				return answer instanceof Error
					? Promise.reject(answer)
					: Promise.resolve(answer);
			},
		},
	};
}

describe("claimReferral", () => {
	it("does nothing without a cookie", async () => {
		const run = setup(undefined);
		expect(await claimReferral(run.deps)).toBe("none");
		expect(run.sent).toEqual([]);
		expect(run.removed()).toBe(0);
	});

	it("sends the cookie text as it is and deletes the cookie once the API took it", async () => {
		for (const cookie of ["abcdefgh", "abcdefgh.share", "badge-harbor-mcp"]) {
			const run = setup(cookie, 200);
			expect(await claimReferral(run.deps)).toBe("claimed");
			expect(run.sent).toEqual([cookie]);
			expect(run.removed()).toBe(1);
		}
	});

	it("never sends a cookie that is not ours, and deletes it", async () => {
		for (const forged of [
			"64f0c0ffee0ddba11c0ffee1",
			"ABCDEFGH",
			"abcdefgh; admin=1",
			'{"referrerUserId":"64f0c0ffee0ddba11c0ffee1"}',
			"",
			"a".repeat(500),
		]) {
			const run = setup(forged);
			expect(await claimReferral(run.deps)).toBe("invalid");
			expect(run.sent).toEqual([]);
			expect(run.removed()).toBe(1);
		}
	});

	it("keeps the cookie when the visitor is not signed in", async () => {
		const run = setup("abcdefgh", 401);
		expect(await claimReferral(run.deps)).toBe("kept");
		expect(run.removed()).toBe(0);
	});

	it("keeps the cookie when the API limits or fails, for a later visit", async () => {
		for (const answer of [429, 500, 502, new Error("no route")]) {
			const run = setup("abcdefgh", answer);
			expect(await claimReferral(run.deps)).toBe("kept");
			expect(run.sent).toEqual(["abcdefgh"]);
			expect(run.removed()).toBe(0);
		}
	});

	it("deletes a cookie the API refuses by shape, so it is not sent again", async () => {
		const run = setup("abcdefgh", 400);
		expect(await claimReferral(run.deps)).toBe("claimed");
		expect(run.removed()).toBe(1);
	});
});
