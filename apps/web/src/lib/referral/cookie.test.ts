import { describe, expect, it } from "bun:test";
import {
	parseReferralPath,
	parseReferralQuery,
	REFERRAL_COOKIE_MAX_AGE_SECONDS,
} from "@updatenight/types/referral";
import {
	nextReferralCookie,
	referralCookieOptions,
	referralCookieToSet,
} from "./cookie.ts";

const FIRST = "abcdefgh";
const SECOND = "mnpqrstu";

describe("first touch on the un_ref cookie", () => {
	it("writes an invite code when the browser holds nothing", () => {
		expect(nextReferralCookie(undefined, parseReferralPath(FIRST))).toBe(FIRST);
	});

	it("marks a code that came through ?ref= as a share", () => {
		expect(nextReferralCookie(undefined, parseReferralQuery(FIRST))).toBe(
			`${FIRST}.share`
		);
	});

	it("never replaces a code the browser already holds", () => {
		expect(nextReferralCookie(FIRST, parseReferralPath(SECOND))).toBeNull();
		expect(
			nextReferralCookie(`${FIRST}.share`, parseReferralPath(SECOND))
		).toBeNull();
		expect(
			nextReferralCookie(FIRST, parseReferralQuery("badge-harbor-mcp"))
		).toBeNull();
	});

	it("lets a code take the place of a badge, but not a second badge", () => {
		expect(
			nextReferralCookie("badge-harbor-mcp", parseReferralPath(FIRST))
		).toBe(FIRST);
		expect(
			nextReferralCookie("badge-harbor-mcp", parseReferralQuery("badge-other"))
		).toBeNull();
	});

	it("treats a cookie that is not ours as no cookie", () => {
		for (const forged of [
			"ABCDEFGH",
			"abcdefgh; Path=/",
			"abcdefg",
			"abcdefgh.share.share",
			"<script>",
			"",
		]) {
			expect(nextReferralCookie(forged, parseReferralPath(SECOND))).toBe(
				SECOND
			);
		}
	});

	it("writes nothing for a ref that is not valid", () => {
		for (const bad of [
			"abcdefg",
			"abcdefgh1",
			"abcdefg0",
			"abcdefgh/../x",
			"badge-",
			"badge-Bad_Slug",
			"https://evil.example",
			"",
		]) {
			expect(nextReferralCookie(undefined, parseReferralQuery(bad))).toBeNull();
			expect(nextReferralCookie(undefined, parseReferralPath(bad))).toBeNull();
		}
	});
});

describe("the cookie is written only for a code that exists", () => {
	function lookups(known: string[]) {
		const asked: string[] = [];
		return {
			asked,
			codeExists: (code: string) => {
				asked.push(code);
				return Promise.resolve(known.includes(code));
			},
		};
	}

	it("writes a code the API knows", async () => {
		const api = lookups([FIRST]);
		expect(
			await referralCookieToSet({
				existing: undefined,
				incoming: parseReferralPath(FIRST),
				codeExists: api.codeExists,
			})
		).toBe(FIRST);
		expect(api.asked).toEqual([FIRST]);
	});

	it("looks a code up in its stored form", async () => {
		const api = lookups([FIRST]);
		expect(
			await referralCookieToSet({
				existing: undefined,
				incoming: parseReferralPath(FIRST.toUpperCase()),
				codeExists: api.codeExists,
			})
		).toBe(FIRST);
		expect(api.asked).toEqual([FIRST]);
	});

	it("writes nothing for a well-formed code nobody owns", async () => {
		const api = lookups([FIRST]);
		expect(
			await referralCookieToSet({
				existing: undefined,
				incoming: parseReferralQuery(SECOND),
				codeExists: api.codeExists,
			})
		).toBeNull();
		expect(api.asked).toEqual([SECOND]);
	});

	it("asks nothing when the browser already holds a code", async () => {
		const api = lookups([FIRST, SECOND]);
		expect(
			await referralCookieToSet({
				existing: FIRST,
				incoming: parseReferralPath(SECOND),
				codeExists: api.codeExists,
			})
		).toBeNull();
		expect(api.asked).toEqual([]);
	});

	it("asks nothing for a malformed ref", async () => {
		const api = lookups([FIRST]);
		expect(
			await referralCookieToSet({
				existing: undefined,
				incoming: parseReferralQuery("abcdefgh OR 1=1"),
				codeExists: api.codeExists,
			})
		).toBeNull();
		expect(api.asked).toEqual([]);
	});

	it("writes a badge without a lookup", async () => {
		const api = lookups([]);
		expect(
			await referralCookieToSet({
				existing: undefined,
				incoming: parseReferralQuery("badge-harbor-mcp"),
				codeExists: api.codeExists,
			})
		).toBe("badge-harbor-mcp");
		expect(api.asked).toEqual([]);
	});

	it("writes nothing when the lookup fails", async () => {
		expect(
			await referralCookieToSet({
				existing: undefined,
				incoming: parseReferralPath(FIRST),
				codeExists: () => Promise.reject(new Error("API is down")),
			})
		).toBeNull();
	});
});

describe("cookie attributes", () => {
	it("is HttpOnly, SameSite=Lax, host-only, 60 days and Secure in production", () => {
		expect(referralCookieOptions(true)).toEqual({
			httpOnly: true,
			maxAge: 60 * 24 * 60 * 60,
			path: "/",
			sameSite: "lax",
			secure: true,
		});
		expect(REFERRAL_COOKIE_MAX_AGE_SECONDS).toBe(5_184_000);
		expect("domain" in referralCookieOptions(true)).toBe(false);
	});

	it("drops Secure only outside production", () => {
		expect(referralCookieOptions(false).secure).toBe(false);
		expect(referralCookieOptions(false).httpOnly).toBe(true);
	});
});
