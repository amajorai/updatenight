import { describe, expect, test } from "bun:test";
import { isBusyStatus, isUnread, UnreadError } from "./unread-error.ts";

const withCode = (code: string) => Object.assign(new Error(code), { code });

describe("isUnread", () => {
	test("a timeout, a server that is down and a DNS failure say nothing", () => {
		expect(isUnread(new UnreadError("timeout"))).toBe(true);
		for (const code of ["ECONNREFUSED", "ESERVFAIL", "ETIMEOUT"]) {
			expect(isUnread(withCode(code))).toBe(true);
		}
	});

	test("a name or a record that does not exist is an answer", () => {
		for (const code of ["ENOTFOUND", "ENODATA", "DNS_ENOTFOUND"]) {
			expect(isUnread(withCode(code))).toBe(false);
		}
		expect(isUnread(new Error("Not an HTML preview"))).toBe(false);
		expect(isUnread("text")).toBe(false);
	});
});

test("only a busy or broken server counts as a busy status", () => {
	expect([429, 500, 503].every(isBusyStatus)).toBe(true);
	expect([200, 401, 403, 404, 410].some(isBusyStatus)).toBe(false);
});
