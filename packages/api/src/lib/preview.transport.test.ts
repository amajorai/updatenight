import { expect, mock, test } from "bun:test";
import { EventEmitter } from "node:events";
import { PassThrough } from "node:stream";

let addresses = [{ address: "93.184.216.34", family: 4 }];
let dnsCalls = 0;
let requests = 0;
let pinnedAddress = "";
let status = 200;
let location: string | undefined;
let length: string | undefined;
let body = "<title>Ordinary preview</title>";
mock.module("node:dns/promises", () => ({
	lookup: () => {
		dnsCalls++;
		return Promise.resolve(addresses);
	},
}));
class FixtureResponse extends PassThrough {
	statusCode = status;
	headers = { "content-type": "text/html", location, "content-length": length };
}
const request = (
	_url: URL,
	options: {
		family: number;
		lookup: (
			host: string,
			options: unknown,
			callback: (error: Error | null, address: string, family: number) => void
		) => void;
	},
	callback: (response: FixtureResponse) => void
) => {
	requests++;
	expect(options.family).toBe(4);
	options.lookup("preview.example", {}, (_error, address) => {
		pinnedAddress = address;
	});
	const emitter = new EventEmitter() as EventEmitter & {
		end: () => void;
		destroy: () => void;
	};
	emitter.destroy = () => undefined;
	emitter.end = () => {
		queueMicrotask(() => {
			const response = new FixtureResponse();
			callback(response);
			if (!response.destroyed) {
				response.end(body);
			}
		});
	};
	return emitter;
};
mock.module("node:http", () => ({ request }));
mock.module("node:https", () => ({ request }));
const { fetchPreview } = await import("./preview");
const { isUnread } = await import("./unread-error.ts");
test("the connected address is pinned to validated DNS and private alternatives or redirect destinations never connect", async () => {
	requests = 0;
	dnsCalls = 0;
	expect(await fetchPreview("https://preview.example/page")).toBe(body);
	expect(pinnedAddress).toBe("93.184.216.34");
	expect(dnsCalls).toBe(1);
	expect(requests).toBe(1);
	addresses = [
		{ address: "93.184.216.34", family: 4 },
		{ address: "127.0.0.1", family: 4 },
	];
	await expect(fetchPreview("https://preview.example/page")).rejects.toThrow(
		"not public"
	);
	expect(requests).toBe(1);
	addresses = [{ address: "93.184.216.34", family: 4 }];
	status = 302;
	location = "http://127.0.0.1/admin";
	await expect(fetchPreview("https://preview.example/page")).rejects.toThrow(
		"not public"
	);
	expect(requests).toBe(2);
});
test("advertised and actual body limits reject oversized previews while ordinary HTML remains readable", async () => {
	status = 200;
	location = undefined;
	length = "262145";
	await expect(fetchPreview("https://preview.example/page")).rejects.toThrow(
		"too large"
	);
	length = undefined;
	body = "x".repeat(262_145);
	await expect(fetchPreview("https://preview.example/page")).rejects.toThrow(
		"too large"
	);
	body = "<title>Ordinary preview</title>";
	expect(await fetchPreview("https://preview.example/page")).toBe(body);
});
test("a server that is down is told apart from a page that is not there", async () => {
	const failure = async (code: number) => {
		status = code;
		return await fetchPreview("https://preview.example/page").catch(
			(error: unknown) => error
		);
	};
	const down = await failure(503);
	const missing = await failure(404);
	status = 200;
	expect((down as Error).message).toBe("Not an HTML preview");
	expect(isUnread(down)).toBe(true);
	expect((missing as Error).message).toBe("Not an HTML preview");
	expect(isUnread(missing)).toBe(false);
});
