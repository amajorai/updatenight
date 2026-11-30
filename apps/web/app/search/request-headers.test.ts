import { describe, expect, it } from "bun:test";
import { searchRequestHeaders } from "./request-headers";

const SERVER = "https://api.updatenight.example/base";

describe("headers of the search request of the search page", () => {
	it("passes the address of the visitor on, so visitors are counted apart", () => {
		const first = searchRequestHeaders(
			new Headers({ "x-forwarded-for": "203.0.113.7, 10.0.0.2" }),
			SERVER
		);
		const second = searchRequestHeaders(
			new Headers({ "x-forwarded-for": "198.51.100.20" }),
			SERVER
		);

		expect(first["x-forwarded-for"]).toBe("203.0.113.7, 10.0.0.2");
		expect(second["x-forwarded-for"]).toBe("198.51.100.20");
	});

	it("falls back to the real address header of the proxy", () => {
		expect(
			searchRequestHeaders(new Headers({ "x-real-ip": "203.0.113.9" }), SERVER)[
				"x-forwarded-for"
			]
		).toBe("203.0.113.9");
		expect(
			searchRequestHeaders(
				new Headers({ "x-forwarded-for": " ", "x-real-ip": "203.0.113.9" }),
				SERVER
			)["x-forwarded-for"]
		).toBe("203.0.113.9");
	});

	it("sends no address header when the visitor's request carries none", () => {
		const headers = searchRequestHeaders(new Headers(), SERVER);

		expect("x-forwarded-for" in headers).toBe(false);
		expect("cookie" in headers).toBe(false);
	});

	it("keeps the session cookie and the origin of the API", () => {
		const headers = searchRequestHeaders(
			new Headers({ cookie: "session=abc", "x-forwarded-for": "203.0.113.7" }),
			SERVER
		);

		expect(headers.cookie).toBe("session=abc");
		expect(headers.Origin).toBe("https://api.updatenight.example");
		expect(headers["Content-Type"]).toBe("application/json");
		expect(searchRequestHeaders(new Headers(), undefined).Origin).toBe(
			"http://localhost:3000"
		);
	});

	it("passes nothing else of the visitor's request on", () => {
		const headers = searchRequestHeaders(
			new Headers({
				authorization: "Bearer visitor-token",
				origin: "https://somewhere-else.example",
				"x-forwarded-host": "evil.test",
			}),
			SERVER
		);

		expect(Object.keys(headers).sort()).toEqual(["Content-Type", "Origin"]);
	});
});
