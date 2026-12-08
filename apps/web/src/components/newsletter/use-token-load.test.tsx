import { describe, expect, mock, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import type { NewsletterResult } from "@/src/lib/newsletter";

// The address the page is opened with. The hooks read it through
// next/navigation, which only works inside a running Next app.
let search = "";
mock.module("next/navigation", () => ({
	useSearchParams: () => new URLSearchParams(search),
}));

const { firstLoad, linkIsBroken, loadAnswer, useEmailToken, useTokenLoad } =
	await import("./use-token-load");

describe("linkIsBroken", () => {
	test("a bad, expired or unknown link is broken", () => {
		expect(linkIsBroken("invalid")).toBe(true);
		expect(linkIsBroken("expired")).toBe(true);
		expect(linkIsBroken("not-found")).toBe(true);
	});

	test("a passing failure leaves the link good", () => {
		expect(linkIsBroken("rate-limited")).toBe(false);
		expect(linkIsBroken("unavailable")).toBe(false);
		expect(linkIsBroken("error")).toBe(false);
	});
});

describe("firstLoad", () => {
	test("a page with a token starts by loading", () => {
		expect(firstLoad("n1.abc.def")).toEqual({ state: "loading" });
	});

	test("a page without a token is not a broken link", () => {
		expect(firstLoad("")).toEqual({ state: "no-link" });
	});
});

describe("loadAnswer", () => {
	test("an answer is ready with its data", () => {
		expect(
			loadAnswer({ ok: true, data: { email: "r***@example.com" } })
		).toEqual({ state: "ready", data: { email: "r***@example.com" } });
	});

	test("a refusal keeps its reason", () => {
		expect(loadAnswer({ ok: false, reason: "expired" })).toEqual({
			state: "failed",
			reason: "expired",
		});
	});
});

describe("the hooks on the first render of a page", () => {
	const calls: string[] = [];
	function load(token: string): Promise<NewsletterResult<string>> {
		calls.push(token);
		return Promise.resolve({ ok: true, data: "read" });
	}

	function Probe() {
		const token = useEmailToken();
		const [loaded] = useTokenLoad(token, load);
		return <p data-state={loaded.state} data-token={token} />;
	}

	test("the token of the address is the page's token, and the page loads", () => {
		search = "token=n1.abc.def";
		expect(renderToStaticMarkup(<Probe />)).toBe(
			'<p data-state="loading" data-token="n1.abc.def"></p>'
		);
	});

	test("an address without a token gives the no-link state, not a failure", () => {
		search = "";
		expect(renderToStaticMarkup(<Probe />)).toBe(
			'<p data-state="no-link" data-token=""></p>'
		);
	});

	test("the server render asks the API nothing, so a mail scanner's fetch reads no reader", () => {
		search = "token=n1.abc.def";
		calls.length = 0;
		renderToStaticMarkup(<Probe />);
		expect(calls).toEqual([]);
	});
});
