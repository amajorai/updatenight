import { describe, expect, test } from "bun:test";
import {
	type AddressBar,
	currentToken,
	linkToken,
	takeTokenOut,
} from "./link-token";

interface Replaced {
	data: unknown;
	url: string | URL | null | undefined;
}

/** A stand-in for the window: an address, and what replaceState was given. */
function addressBar(
	pathname: string,
	search: string
): {
	bar: AddressBar;
	replaced: Replaced[];
} {
	const replaced: Replaced[] = [];
	const location = { pathname, search };
	const bar: AddressBar = {
		location,
		history: {
			replaceState(data, _unused, url) {
				replaced.push({ data, url });
				// The browser shows the new address from here on.
				location.pathname = String(url);
				location.search = "";
			},
		},
	};
	return { bar, replaced };
}

describe("linkToken", () => {
	test("reads the token of an email link", () => {
		expect(linkToken("?token=n1.abc.def")).toBe("n1.abc.def");
		expect(linkToken("token=n1.abc.def&utm_source=mail")).toBe("n1.abc.def");
	});

	test("an address without a token gives nothing", () => {
		expect(linkToken("")).toBe("");
		expect(linkToken("?kind=weekly")).toBe("");
		expect(linkToken("?token=")).toBe("");
	});
});

describe("currentToken", () => {
	test("the page keeps its token when the address lost it", () => {
		expect(currentToken("", "n1.abc.def")).toBe("n1.abc.def");
	});

	test("a newer link in the address wins over the held token", () => {
		expect(currentToken("n1.new.link", "n1.abc.def")).toBe("n1.new.link");
	});

	test("no token anywhere stays empty", () => {
		expect(currentToken("", "")).toBe("");
	});
});

describe("takeTokenOut", () => {
	test("leaves the path alone and drops the whole query", () => {
		const { bar, replaced } = addressBar(
			"/newsletter/confirm",
			"?token=n1.abc.def"
		);
		expect(takeTokenOut(bar)).toBe(true);
		expect(replaced).toEqual([{ data: null, url: "/newsletter/confirm" }]);
	});

	test("the new address holds no part of the token", () => {
		const { bar, replaced } = addressBar(
			"/newsletter/unsubscribe",
			"?utm_source=mail&token=n1.secret.part"
		);
		takeTokenOut(bar);
		const address = String(replaced[0]?.url);
		expect(address).toBe("/newsletter/unsubscribe");
		expect(address).not.toContain("secret");
		expect(address).not.toContain("?");
	});

	test("a second call changes nothing, so the page can call it on every show", () => {
		const { bar, replaced } = addressBar(
			"/newsletter/preferences",
			"?token=n1.abc.def"
		);
		expect(takeTokenOut(bar)).toBe(true);
		expect(takeTokenOut(bar)).toBe(false);
		expect(replaced).toHaveLength(1);
	});

	test("an address without a token is left as it is", () => {
		const { bar, replaced } = addressBar("/newsletter", "?kind=daily");
		expect(takeTokenOut(bar)).toBe(false);
		expect(replaced).toEqual([]);
	});
});
