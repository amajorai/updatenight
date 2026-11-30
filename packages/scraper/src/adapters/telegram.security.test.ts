import { expect, mock, spyOn, test } from "bun:test";

const configuration = {
	TG_RELAY_URL: "https://relay.example",
	TG_RELAY_TOKEN: "fixture-relay-credential",
};
mock.module("@updatenight/env/server", () => ({ env: configuration }));
const { fetchTelegramPosts } = await import("./telegram");
test("relay authentication stays in the header while days/channel and JSON handling remain intact", async () => {
	let requested = "";
	let options: RequestInit | undefined;
	const posts = [
		{
			channel: "news",
			message_id: 1,
			posted_at: "2026-01-01T00:00:00.000Z",
			text: "https://example.com",
		},
	];
	const spy = spyOn(globalThis, "fetch").mockImplementation(
		Object.assign(
			(input: Parameters<typeof fetch>[0], init?: RequestInit) => {
				requested = String(input);
				options = init;
				return Promise.resolve(Response.json(posts));
			},
			{ preconnect: globalThis.fetch.preconnect }
		)
	);
	try {
		expect(await fetchTelegramPosts(3)).toEqual(posts);
		const url = new URL(requested);
		expect(url.searchParams.get("days")).toBe("3");
		expect(url.searchParams.get("channel")).toBe("all");
		expect(url.searchParams.get("limit")).toBe("5000");
		expect(requested).not.toContain(configuration.TG_RELAY_TOKEN);
		expect(url.searchParams.has("token")).toBe(false);
		expect(new Headers(options?.headers).get("authorization")).toBe(
			`Bearer ${configuration.TG_RELAY_TOKEN}`
		);
		expect(options?.redirect).toBe("error");
	} finally {
		spy.mockRestore();
	}
});
