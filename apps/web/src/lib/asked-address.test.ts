import { describe, expect, test } from "bun:test";
import { NextRequest } from "next/server";
import { proxy } from "../../proxy";
import { ASKED_ADDRESS_HEADER } from "./asked-address";
import { accountReturnPath, adminReturnPath } from "./auth-return-path";

const ORIGIN = "https://app.updatenight.test";
/** How Next.js hands a changed request header from the proxy to the page. */
const PASSED_ON = `x-middleware-request-${ASKED_ADDRESS_HEADER}`;

async function passedOn(address: string, sent?: string) {
	const response = await proxy(
		new NextRequest(`${ORIGIN}${address}`, {
			headers: new Headers(sent ? [[ASKED_ADDRESS_HEADER, sent]] : []),
		})
	);
	return response.headers.get(PASSED_ON);
}

describe("the address of a private page", () => {
	test("reaches the layout with its filters", async () => {
		for (const address of [
			"/admin",
			"/admin/domain-rating",
			"/admin/deals?status=draft&country=SG",
			"/admin/search?q=a%26b%20c",
		]) {
			const passed = await passedOn(address);
			expect(passed).toBe(address);
			expect(adminReturnPath(passed)).toBe(address);
		}
	});

	test("reaches the account pages too", async () => {
		for (const address of [
			"/account",
			"/account/referrals",
			"/account/two-step?next=%2Fadmin%2Fdeals",
		]) {
			const passed = await passedOn(address);
			expect(passed).toBe(address);
			expect(accountReturnPath(passed)).toBe(address);
		}
	});

	test("is never the one a browser sent along", async () => {
		expect(await passedOn("/admin/deals", "//evil.example")).toBe(
			"/admin/deals"
		);
	});

	test("keeps the other headers of the request", async () => {
		const response = await proxy(
			new NextRequest(`${ORIGIN}/admin/deals`, {
				headers: { cookie: "a=1" },
			})
		);
		expect(response.headers.get("x-middleware-request-cookie")).toBe("a=1");
	});

	test("is not passed on for any other page", async () => {
		for (const address of [
			"/",
			"/administrators",
			"/accounting",
			"/tools?x=/admin/",
		]) {
			expect(await passedOn(address)).toBeNull();
		}
	});
});
