import { describe, expect, it } from "bun:test";
import {
	checkDestination,
	checkHandle,
	mailAddress,
	RESERVED_HANDLES,
} from "./handle.ts";

const REQUIRED_RESERVED = [
	"admin",
	"support",
	"noreply",
	"no-reply",
	"postmaster",
	"abuse",
	"hostmaster",
	"webmaster",
	"security",
	"root",
	"mail",
	"info",
	"hello",
	"team",
	"billing",
	"mailer-daemon",
	"dmarc",
	"sales",
	"marketing",
	"press",
	"contact",
	"outreach",
	"www",
];

describe("checkHandle", () => {
	it("lowercases and trims a good handle", () => {
		expect(checkHandle("  Jia.Wei ")).toEqual({ ok: true, value: "jia.wei" });
		expect(checkHandle("ops-2")).toEqual({ ok: true, value: "ops-2" });
		expect(checkHandle("a_b")).toEqual({ ok: true, value: "a_b" });
	});

	it("blocks every reserved name, in any case", () => {
		for (const name of REQUIRED_RESERVED) {
			expect(RESERVED_HANDLES.has(name)).toBe(true);
			const result = checkHandle(name.toUpperCase());
			expect(result.ok).toBe(false);
			expect(result.ok ? "" : result.error).toContain("reserved");
		}
	});

	it("refuses handles of the wrong shape", () => {
		for (const bad of [
			"",
			"a",
			"x".repeat(33),
			".lead",
			"trail.",
			"two..dots",
			"a-.b",
			"with space",
			"plus+tag",
			"at@sign",
			"ünï",
			"semi;colon",
		]) {
			expect(checkHandle(bad).ok).toBe(false);
		}
	});

	it("refuses a value that is not text", () => {
		expect(checkHandle(undefined).ok).toBe(false);
		expect(checkHandle(42).ok).toBe(false);
	});

	it("builds the address on the Update Night domain", () => {
		expect(mailAddress("jia")).toBe("jia@updatenight.com");
	});
});

describe("checkDestination", () => {
	it("accepts and lowercases an inbox", () => {
		expect(checkDestination(" Someone@Gmail.com ")).toEqual({
			ok: true,
			value: "someone@gmail.com",
		});
	});

	it("refuses something that is not an address", () => {
		for (const bad of ["", "nobody", "a@b", "a b@gmail.com", 7, null]) {
			expect(checkDestination(bad).ok).toBe(false);
		}
	});

	it("refuses an address on updatenight.com, which would loop", () => {
		expect(checkDestination("me@updatenight.com").ok).toBe(false);
		expect(checkDestination("me@app.updatenight.com").ok).toBe(false);
		expect(checkDestination("me@notupdatenight.com").ok).toBe(true);
	});
});
