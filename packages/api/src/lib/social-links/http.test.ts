import { describe, expect, it, mock } from "bun:test";
import {
	type PinnedTarget,
	resolvePinnedTarget,
	type SendPinned,
} from "@updatenight/scraper/guarded-fetch";
import { createSocialFetch, NoAnswerError, textField } from "./http.ts";
import { finishMastodonLink, mastodonOrigin } from "./mastodon.ts";

const resolve = async (url: string): Promise<PinnedTarget> => ({
	address: { address: "93.184.216.34", family: 4 },
	url: new URL(url),
});

const answering = (status: number, text: string): SendPinned =>
	mock(async (target: PinnedTarget) => ({
		body: new TextEncoder().encode(text),
		headers: {},
		status,
		url: target.url.href,
	}));

async function failureOf(work: Promise<unknown>): Promise<unknown> {
	try {
		await work;
	} catch (error) {
		return error;
	}
	return null;
}

describe("requests to other networks", () => {
	it("never reaches a private address", async () => {
		const send = answering(200, "{}");
		const fetcher = createSocialFetch({ resolve: resolvePinnedTarget, send });
		for (const address of [
			"https://127.0.0.1/api/v1/apps",
			"https://10.0.0.8/api/v1/apps",
			"https://169.254.169.254/latest/meta-data",
			"https://[::1]/api/v1/apps",
			"http://93.184.216.34/api/v1/apps",
		]) {
			const failure = await failureOf(fetcher(address));
			expect(failure).toBeInstanceOf(NoAnswerError);
			expect((failure as NoAnswerError).sent).toBe(false);
		}
		expect(send).not.toHaveBeenCalled();
	});

	it("answers the status and the JSON, or null for anything else", async () => {
		const good = createSocialFetch({
			resolve,
			send: answering(200, '{"a":1}'),
		});
		expect(await good("https://a.test/")).toEqual({
			json: { a: 1 },
			status: 200,
		});
		const page = createSocialFetch({ resolve, send: answering(302, "<html>") });
		expect(await page("https://a.test/")).toEqual({ json: null, status: 302 });
	});

	it("tells a request that never left from one without an answer", async () => {
		const failing = (code: string | undefined) =>
			createSocialFetch({
				resolve,
				send: () => Promise.reject(Object.assign(new Error("no"), { code })),
			});
		const refused = await failureOf(failing("ECONNREFUSED")("https://a.test/"));
		expect((refused as NoAnswerError).sent).toBe(false);
		for (const code of ["ECONNRESET", undefined]) {
			const lost = await failureOf(failing(code)("https://a.test/"));
			expect((lost as NoAnswerError).sent).toBe(true);
		}
	});
});

describe("what a server says", () => {
	it("leaves out a field that is empty, huge or not text", () => {
		expect(textField({ name: "ada" }, "name")).toBe("ada");
		for (const name of ["", "a".repeat(10_000), 4, null, undefined]) {
			expect(textField({ name }, "name")).toBeNull();
		}
		expect(textField(null, "name")).toBeNull();
	});

	it("does not take a name that is no name, and ends the token", async () => {
		const asked: string[] = [];
		const link = finishMastodonLink(
			async (url) => {
				await Promise.resolve();
				const { pathname } = new URL(url);
				asked.push(pathname);
				return pathname === "/oauth/token"
					? { json: { access_token: "token" }, status: 200 }
					: { json: { id: "42", username: "ada <b>" }, status: 200 };
			},
			"https://mastodon.test",
			{
				app: { clientId: "id", clientSecret: "secret" },
				code: "code",
				redirectUri: "https://updatenight.test/back",
				verifier: "verifier",
			}
		);
		expect(await failureOf(link)).toMatchObject({ status: 422 });
		expect(asked.at(-1)).toBe("/oauth/revoke");
	});
});

describe("mastodonOrigin", () => {
	it("reads a server's name in the ways people type it", () => {
		for (const typed of [
			"mastodon.test",
			" https://Mastodon.test/ ",
			"@ada@mastodon.test",
			"https://mastodon.test/@ada",
			"https://mastodon.test/@ada@other.test",
			"https://mastodon.test/home?tab=all#top",
			"mastodon.test/@ada",
		]) {
			expect(mastodonOrigin(typed)).toBe("https://mastodon.test");
		}
	});

	it("refuses anything that is not a public host name", () => {
		for (const typed of [
			"localhost",
			"127.0.0.1",
			"[::1]",
			"mastodon.test:8443",
			"mastodon.test/path",
			"mastodon.test?x=1",
			"https://mastodon.test:8443/@ada",
			"https://127.0.0.1/@ada@mastodon.test",
			"https://",
			"ada",
			"",
		]) {
			expect(mastodonOrigin(typed)).toBeNull();
		}
	});
});
