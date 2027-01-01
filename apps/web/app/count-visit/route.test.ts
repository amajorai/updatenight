import { describe, expect, it } from "bun:test";
import { fakeFetch } from "@/src/testing/fake-fetch";
import { POST } from "./route";

const API = "https://api.test";
const api = fakeFetch({ serverUrl: API });
const VISIT = { handle: "ada", kind: "profile", source: "search" };

const posted = (body: string, type = "application/json") =>
	new Request("https://site.test/count-visit", {
		body,
		headers: {
			"cf-ipcountry": "SG",
			"content-type": type,
			"x-real-ip": "203.0.113.7",
		},
		method: "POST",
	});

describe("POST /count-visit", () => {
	it("passes the visit on for the visitor, and nothing else", async () => {
		api.answer(() => new Response(null, { status: 204 }));
		const response = await POST(
			posted(JSON.stringify({ ...VISIT, note: "secret" }))
		);
		expect(response.status).toBe(204);
		expect(api.calls.map((call) => call.url)).toEqual([
			`${API}/api/account-insights/visit`,
		]);
		const [call] = api.calls;
		expect(JSON.parse(String(call?.init?.body))).toEqual(VISIT);
		const headers = new Headers(call?.init?.headers);
		expect(headers.get("x-forwarded-for")).toBe("203.0.113.7");
		expect(headers.get("x-visitor-country")).toBe("SG");
	});

	it("sends nothing on for another input", async () => {
		api.answer(() => new Response(null, { status: 204 }));
		for (const request of [
			posted("not json"),
			posted("{}"),
			posted(JSON.stringify(VISIT), "text/plain"),
		]) {
			expect((await POST(request)).status).toBe(400);
		}
		expect(api.calls).toEqual([]);
	});
});
