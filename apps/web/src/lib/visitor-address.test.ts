import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { savedEnv, setEnv } from "@updatenight/config/testing/saved-env";
import {
	signedVisitorAddress,
	VISITOR_ADDRESS_HEADER,
	VISITOR_ADDRESS_SECRET_ENV,
} from "@updatenight/config/visitor-address";
import { NextRequest } from "next/server";
import { searchRequestHeaders } from "@/app/search/request-headers";
import { fakeFetch } from "@/src/testing/fake-fetch";
import { proxy } from "../../proxy";
import { resolveReferralCode } from "./referral/resolve";
import { postForVisitor } from "./visitor-post";

const API = "https://api.test";
const VISITOR = "203.0.113.7";
/** How Next.js hands a changed request header from the proxy on. */
const PASSED_ON = "x-middleware-request-";

const api = fakeFetch({ serverUrl: API });
const env = savedEnv(VISITOR_ADDRESS_SECRET_ENV);
beforeEach(() =>
	setEnv(VISITOR_ADDRESS_SECRET_ENV, "test-only-visitor-address-secret-000000")
);
afterEach(env.restore);

/** What a visitor's request looks like here, with a made-up address in it. */
const visitor = () =>
	new Headers({
		"cf-connecting-ip": VISITOR,
		cookie: "a=1",
		"x-forwarded-for": `192.0.2.1, ${VISITOR}`,
		[VISITOR_ADDRESS_HEADER]: "1.2.192.0.2.1",
	});
const addressIn = (headers: HeadersInit | undefined) =>
	signedVisitorAddress(new Headers(headers));

async function throughProxy(path: string) {
	const response = await proxy(
		new NextRequest(`https://site.test${path}`, { headers: visitor() })
	);
	return response.headers;
}

describe("the visitor's signed address", () => {
	test("goes with a count, a search and a referral lookup", async () => {
		api.answer(() => Response.json({ valid: true }));
		await postForVisitor(visitor(), "/api/entries/tool/x/view");
		await resolveReferralCode("abcdefgh", visitor());
		expect(api.calls).toHaveLength(2);
		for (const call of api.calls) {
			expect(addressIn(call.init?.headers)).toBe(VISITOR);
		}
		expect(addressIn(searchRequestHeaders(visitor(), API))).toBe(VISITOR);
	});

	test("goes with an API request of the browser, in place of its own", async () => {
		for (const path of ["/api/search", "/API/search", "/api/ai-chat"]) {
			const headers = await throughProxy(path);
			const passed = headers.get(`${PASSED_ON}${VISITOR_ADDRESS_HEADER}`) ?? "";
			expect(addressIn({ [VISITOR_ADDRESS_HEADER]: passed })).toBe(VISITOR);
			expect(headers.get(`${PASSED_ON}cookie`)).toBe("a=1");
		}
	});

	test("is not added to a page", async () => {
		for (const path of ["/", "/docs/api/search", "/search?q=/api/"]) {
			const headers = await throughProxy(path);
			expect(headers.get(`${PASSED_ON}${VISITOR_ADDRESS_HEADER}`)).toBeNull();
		}
	});

	test("goes nowhere while the secret is not set", async () => {
		setEnv(VISITOR_ADDRESS_SECRET_ENV, undefined);
		api.answer(() => Response.json({ valid: true }));
		await postForVisitor(visitor(), "/api/entries/tool/x/view");
		await resolveReferralCode("abcdefgh", visitor());
		for (const call of api.calls) {
			const headers = new Headers(call.init?.headers);
			expect(headers.has(VISITOR_ADDRESS_HEADER)).toBe(false);
			expect(headers.get("x-forwarded-for")).toBe(`192.0.2.1, ${VISITOR}`);
		}
		const search = new Headers(searchRequestHeaders(visitor(), API));
		expect(search.has(VISITOR_ADDRESS_HEADER)).toBe(false);
		const passed = await throughProxy("/api/search");
		expect(passed.get("x-middleware-override-headers")).toBeNull();
	});
});
