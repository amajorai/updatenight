import { afterEach, describe, expect, spyOn, test } from "bun:test";
import { confirmEmail, linkEmail, sameEmail } from "./confirm-email";

const EMAIL = "ada@example.com";

/** A token as the server makes it: three parts, the second holds the address. */
function tokenFor(body: unknown): string {
	const part = Buffer.from(JSON.stringify(body)).toString("base64url");
	return `head.${part}.signature`;
}

describe("the address a link is about", () => {
	test("is read from the token", () => {
		for (const email of [EMAIL, "ünï+çødé??>>@example.com"]) {
			expect(linkEmail(tokenFor({ email }))).toBe(email);
		}
	});

	test("is unknown for anything that is no token", () => {
		for (const token of [
			"",
			"nothing",
			"a.b.c",
			tokenFor({}),
			tokenFor(null),
		]) {
			expect(linkEmail(token)).toBeNull();
		}
	});

	test("is the same in small and capital letters", () => {
		expect(sameEmail("Ada@Example.com", EMAIL)).toBe(true);
		expect(sameEmail("bo@example.com", EMAIL)).toBe(false);
		expect(sameEmail(null, null)).toBe(false);
	});
});

describe("confirming", () => {
	let spy: ReturnType<typeof spyOn> | undefined;
	afterEach(() => spy?.mockRestore());

	/** Answers get-session with these addresses in turn, and the link once. */
	function server(sessions: (string | null)[], answer: () => Response) {
		const asked: string[] = [];
		spy = spyOn(globalThis, "fetch").mockImplementation(((
			input: RequestInfo | URL
		) => {
			const url = new URL(String(input), "https://site.test");
			asked.push(url.pathname);
			if (url.pathname.endsWith("/get-session")) {
				const email = sessions.shift();
				return Promise.resolve(
					Response.json(email ? { user: { email } } : null)
				);
			}
			expect(url.searchParams.get("token")).toBe("the-token");
			expect(url.searchParams.get("via")).toBe("web");
			return Promise.resolve(answer());
		}) as typeof fetch);
		return asked;
	}
	const yes = () => Response.json({ status: true });
	const confirm = () => confirmEmail("the-token", EMAIL);

	test("keeps the password of a member who is signed in", async () => {
		server([EMAIL], yes);
		expect(await confirm()).toBe("kept");
	});

	test("signs in somebody who was not, or was in another account", async () => {
		server([null, EMAIL], yes);
		expect(await confirm()).toBe("cleared");
		spy?.mockRestore();
		server(["bo@example.com", EMAIL], yes);
		expect(await confirm()).toBe("cleared");
	});

	test("says so when the address was confirmed before", async () => {
		server([null, null], yes);
		expect(await confirm()).toBe("before");
	});

	test("tells an old link, a broken link and trouble apart", async () => {
		for (const [code, status, outcome] of [
			["TOKEN_EXPIRED", 401, "expired"],
			["INVALID_TOKEN", 401, "broken"],
			["USER_NOT_FOUND", 401, "broken"],
			["", 429, "failed"],
			["INTERNAL_SERVER_ERROR", 500, "failed"],
		] as const) {
			server([null], () => Response.json({ code }, { status }));
			expect(await confirm()).toBe(outcome);
			spy?.mockRestore();
		}
	});

	test("does not throw without a connection", async () => {
		spy = spyOn(globalThis, "fetch").mockRejectedValue(
			new TypeError("offline")
		);
		expect(await confirm()).toBe("failed");
	});
});
