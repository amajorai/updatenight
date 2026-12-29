import { describe, expect, it, mock } from "bun:test";
import type { PinnedTarget } from "./bulk/guarded-fetch.ts";
import {
	isWebhookUrlAllowed,
	postWebhook,
	type SendWebhook,
} from "./webhook-post.ts";

// IP literals only: the real guard runs and no DNS lookup is made.
const PUBLIC_URL = "https://93.184.215.14/hook";
const REFUSED = [
	"https://127.0.0.1/hook",
	"https://10.0.0.5/hook",
	"https://192.168.1.10/hook",
	"https://169.254.169.254/latest/meta-data",
	"https://[::1]/hook",
	"https://[fe80::1]/hook",
	"https://[::ffff:127.0.0.1]/hook",
	"https://localhost/hook",
	"http://93.184.215.14/hook",
	"https://93.184.215.14:8443/hook",
	"https://user:pass@93.184.215.14/hook",
	"not an address",
];

const never = () => new Promise<never>(() => undefined);

function post(url: string) {
	return { body: '{"id":"1"}', headers: { "x-test": "1" }, url };
}

describe("posting a webhook", () => {
	it("sends once to the checked address and answers with the status", async () => {
		const send = mock<SendWebhook>(async () => 204);
		expect(await postWebhook(post(PUBLIC_URL), { send })).toBe(204);
		expect(send).toHaveBeenCalledTimes(1);
		const [target, sent] = send.mock.calls[0] ?? [];
		expect(target?.address).toEqual({ address: "93.184.215.14", family: 4 });
		expect(sent).toEqual(post(PUBLIC_URL));
	});

	it("does not follow a redirect", async () => {
		const send = mock<SendWebhook>(async () => 302);
		expect(await postWebhook(post(PUBLIC_URL), { send })).toBe(302);
		expect(send).toHaveBeenCalledTimes(1);
	});

	it("never sends to a private, loopback, link-local or metadata address", async () => {
		const send = mock<SendWebhook>(async () => 200);
		for (const url of REFUSED) {
			await expect(postWebhook(post(url), { send })).rejects.toThrow();
			expect(await isWebhookUrlAllowed(url)).toBe(false);
		}
		expect(send).not.toHaveBeenCalled();
		expect(await isWebhookUrlAllowed(PUBLIC_URL)).toBe(true);
	});

	it("gives up when the DNS lookup or the other side takes too long", async () => {
		const resolve = (url: string): Promise<PinnedTarget> =>
			Promise.resolve({
				address: { address: "93.184.215.14", family: 4 },
				url: new URL(url),
			});
		await expect(
			postWebhook(post(PUBLIC_URL), { resolve: never, timeoutMs: 5 })
		).rejects.toThrow();
		await expect(
			postWebhook(post(PUBLIC_URL), { resolve, send: never, timeoutMs: 5 })
		).rejects.toThrow();
		expect(
			await isWebhookUrlAllowed(PUBLIC_URL, { resolve: never, timeoutMs: 5 })
		).toBe(false);
	});
});
