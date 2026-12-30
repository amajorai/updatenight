import { afterAll, beforeEach, expect, it, setSystemTime } from "bun:test";
import { savedEnv, setEnv } from "@updatenight/config/testing/saved-env";
import {
	signVisitorAddress,
	VISITOR_ADDRESS_HEADER,
	VISITOR_ADDRESS_SECRET_ENV,
} from "@updatenight/config/visitor-address";
import { forgetWebServers } from "../lib/caller-address.ts";
import {
	countsStartingWith,
	KEYWORD_SEARCH_PER_MINUTE,
	resetSearchFixtures,
	restoreSearchFixtures,
	search,
	withoutProvider,
} from "./search.fixtures.ts";

const WEB_SERVER = "192.0.2.10";
const BUDGETS = "keyword-search:identity:";

const env = savedEnv(VISITOR_ADDRESS_SECRET_ENV);
beforeEach(() => {
	resetSearchFixtures();
	withoutProvider();
	forgetWebServers();
	setEnv(VISITOR_ADDRESS_SECRET_ENV, "test-only-visitor-address-secret-000000");
	// One minute for every request of a test: each minute has its own budget.
	setSystemTime(new Date("2026-12-30T10:00:05Z"));
});
afterAll(() => {
	restoreSearchFixtures();
	env.restore();
});

function post(headers: Record<string, string>) {
	return search.request("/", {
		body: JSON.stringify({ q: "pixel art" }),
		headers: { "Content-Type": "application/json", ...headers },
		method: "POST",
	});
}

const behindWebServer = (visitor: string) =>
	post({
		"CF-Connecting-IP": WEB_SERVER,
		[VISITOR_ADDRESS_HEADER]:
			signVisitorAddress(new Headers({ "CF-Connecting-IP": visitor })) ?? "",
	});

it("gives two visitors behind the web server a budget each", async () => {
	for (const visitor of ["203.0.113.7", "198.51.100.4", "203.0.113.7"]) {
		expect((await behindWebServer(visitor)).status).toBe(200);
	}
	expect(countsStartingWith(BUDGETS)).toHaveLength(2);
});

it("stops a direct caller at the limit, and only that caller", async () => {
	await behindWebServer("203.0.113.7");
	const direct = (index: number) =>
		post({
			"CF-Connecting-IP": "198.51.100.4",
			"X-Forwarded-For": `192.0.2.${index}, 198.51.100.4`,
		});
	for (let index = 0; index < KEYWORD_SEARCH_PER_MINUTE; index++) {
		expect((await direct(index)).status).toBe(200);
	}
	expect((await direct(KEYWORD_SEARCH_PER_MINUTE)).status).toBe(429);
	expect((await behindWebServer("203.0.113.7")).status).toBe(200);
	expect(countsStartingWith(BUDGETS)).toHaveLength(2);
});
