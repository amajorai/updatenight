import { describe, expect, it } from "bun:test";
import { webHandoffLocation } from "./web-handoff";

const WEB = "https://app.updatenight.com";
const CALLBACK =
	"https://api.updatenight.com/api/auth/callback/github?code=abc&state=xyz";

describe("webHandoffLocation", () => {
	it("sends a GitHub callback without a state cookie to the web host", () => {
		expect(
			webHandoffLocation(
				{ cookie: "other=1", method: "GET", url: CALLBACK },
				WEB
			)
		).toBe(
			"https://app.updatenight.com/api/auth/callback/github?code=abc&state=xyz&via=web"
		);
	});

	it("answers a callback that carries its state cookie here", () => {
		for (const cookie of [
			"better-auth.state=s",
			"a=1; __Secure-better-auth.state=s",
			"__Secure-better-auth.oauth_state=s",
		]) {
			expect(
				webHandoffLocation({ cookie, method: "GET", url: CALLBACK }, WEB)
			).toBeNull();
		}
	});

	it("never hands off a request the web host already forwarded", () => {
		expect(
			webHandoffLocation(
				{ cookie: "", method: "GET", url: `${CALLBACK}&via=web` },
				WEB
			)
		).toBeNull();
	});

	it("sends an email verification link to the web host", () => {
		expect(
			webHandoffLocation(
				{
					cookie: null,
					method: "GET",
					url: "https://api.updatenight.com/api/auth/verify-email?token=t&callbackURL=%2F",
				},
				WEB
			)
		).toBe(
			"https://app.updatenight.com/api/auth/verify-email?token=t&callbackURL=%2F&via=web"
		);
	});

	it("leaves other routes, methods and same-host setups alone", () => {
		const cases = [
			{ method: "POST", url: CALLBACK },
			{
				method: "GET",
				url: "https://api.updatenight.com/api/auth/get-session",
			},
			{ method: "GET", url: "https://api.updatenight.com/api/entries" },
			{
				method: "GET",
				url: "https://app.updatenight.com/api/auth/callback/github?code=a",
			},
		];
		for (const request of cases) {
			expect(webHandoffLocation({ cookie: "", ...request }, WEB)).toBeNull();
		}
	});

	it("answers here when the web origin is not a URL", () => {
		expect(
			webHandoffLocation({ cookie: "", method: "GET", url: CALLBACK }, "")
		).toBeNull();
	});
});
