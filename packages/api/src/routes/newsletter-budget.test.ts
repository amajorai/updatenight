import { afterAll, beforeEach, describe, expect, it } from "bun:test";
import {
	signConfirmToken,
	signManageToken,
} from "@updatenight/db/newsletter-tokens";
import {
	answers,
	budgetUse,
	called,
	KEYS,
	post,
	READER,
	request,
	resetRoutes,
	restoreEnv,
	signIn,
	USER,
} from "./newsletter.fixtures.ts";

beforeEach(resetRoutes);
afterAll(restoreEnv);

const DAY = 86_400_000;
const LINK_BUDGET = "newsletter-link:";
const SUBSCRIBE_BUDGET = "newsletter-subscribe:";
const SHARED_LINK_BUDGET = "newsletter-link:global:";
/** One more than a visitor may send in an hour. */
const OVER_THE_HOUR = 61;
const CADENCES = { weekly: true, daily: false };

const confirmToken = (now = new Date()) =>
	signConfirmToken(KEYS, { now, subscriberId: READER });
const manageToken = () => signManageToken(KEYS, { subscriberId: READER });
/** A token nobody signed: the right shape, a made-up signature. */
const forged = (index: number) =>
	`${confirmToken().slice(0, -8)}${String(index).padStart(8, "A")}`;
const visitor = (index: number) => ({
	"CF-Connecting-IP": `198.51.100.${index}`,
	"X-Forwarded-For": `198.51.100.${index}`,
});

describe("the budget of requests with a link", () => {
	it("is not charged for tokens this server did not sign, whoever sends them", async () => {
		for (let index = 0; index < OVER_THE_HOUR; index++) {
			const confirm = await post(
				"/newsletter/confirm",
				{ token: forged(index) },
				visitor(index)
			);
			expect(confirm.status).toBe(400);
			expect(await confirm.json()).toMatchObject({ reason: "invalid" });
			const settings = await post(
				"/newsletter/preferences",
				{ token: `n1.m.${index}`, ...CADENCES },
				visitor(index)
			);
			expect(settings.status).toBe(400);
			expect(await settings.json()).toMatchObject({ reason: "invalid" });
		}
		expect(budgetUse(LINK_BUDGET)).toBe(0);
		expect(called("confirmReader")).toHaveLength(0);
		expect(called("updateReaderPreferences")).toHaveLength(0);
	});

	it("leaves a visitor's own good link working after their bad ones", async () => {
		answers.confirmReader = { ok: true, value: { email: "a***@example.com" } };
		for (let index = 0; index < OVER_THE_HOUR; index++) {
			await post("/newsletter/confirm", { token: forged(index) }, visitor(1));
		}
		const good = await post(
			"/newsletter/confirm",
			{ token: confirmToken() },
			visitor(1)
		);
		expect(good.status).toBe(200);
		expect(budgetUse(SHARED_LINK_BUDGET)).toBe(1);
	});

	it("answers a link for something else and an old one without the budget", async () => {
		const wrongPurpose = await post("/newsletter/confirm", {
			token: manageToken(),
		});
		expect(wrongPurpose.status).toBe(400);
		expect(await wrongPurpose.json()).toMatchObject({ reason: "invalid" });
		const old = await post("/newsletter/confirm", {
			token: confirmToken(new Date(Date.now() - 31 * DAY)),
		});
		expect(old.status).toBe(400);
		expect(await old.json()).toMatchObject({ reason: "expired" });
		const wrongWay = await post("/newsletter/preferences", {
			token: confirmToken(),
			...CADENCES,
		});
		expect(wrongWay.status).toBe(400);
		expect(budgetUse(LINK_BUDGET)).toBe(0);
		expect(called("confirmReader")).toHaveLength(0);
		expect(called("updateReaderPreferences")).toHaveLength(0);
	});

	it("still counts requests with a real link, per visitor", async () => {
		answers.confirmReader = { ok: true, value: { email: "a***@example.com" } };
		answers.updateReaderPreferences = { ok: true, value: {} };
		const statuses: number[] = [];
		for (let index = 0; index < OVER_THE_HOUR; index++) {
			const response =
				index % 2 === 0
					? await post(
							"/newsletter/confirm",
							{ token: confirmToken() },
							visitor(2)
						)
					: await post(
							"/newsletter/preferences",
							{ token: manageToken(), ...CADENCES },
							visitor(2)
						);
			statuses.push(response.status);
		}
		expect(statuses.filter((status) => status === 200)).toHaveLength(60);
		expect(statuses.at(-1)).toBe(429);
		// The refused request gave its place in the shared budget back.
		expect(budgetUse(SHARED_LINK_BUDGET)).toBe(60);
	});

	it("says unavailable, not invalid, when no signing secret is set", async () => {
		const secret = process.env.NEWSLETTER_TOKEN_SECRET;
		const token = confirmToken();
		delete process.env.NEWSLETTER_TOKEN_SECRET;
		try {
			const response = await post("/newsletter/confirm", { token });
			expect(response.status).toBe(503);
			expect(await response.json()).toMatchObject({ reason: "unavailable" });
			expect(budgetUse(LINK_BUDGET)).toBe(0);
		} finally {
			process.env.NEWSLETTER_TOKEN_SECRET = secret;
		}
	});
});

describe("who a request of a visitor is counted for", () => {
	const SUBSCRIBES_PER_HOUR = 10;
	const subscribe = (index: number, headers: Record<string, string>) =>
		post("/newsletter/subscribe", { email: `r${index}@example.com` }, headers);
	/** The id of a made-up account, a new one for each index. */
	const account = (index: number) => `c${String(index).padStart(23, "0")}`;
	const putMe = (cadences: typeof CADENCES, address: string) =>
		request("/newsletter/me", {
			method: "PUT",
			headers: {
				"Content-Type": "application/json",
				"CF-Connecting-IP": address,
			},
			body: JSON.stringify(cadences),
		});

	it("is the address Cloudflare names, not the one the caller wrote", async () => {
		answers.subscribeReader = { ok: true, value: { ok: true } };
		const statuses: number[] = [];
		for (let index = 0; index <= SUBSCRIBES_PER_HOUR; index++) {
			const response = await subscribe(index, {
				"CF-Connecting-IP": "203.0.113.3",
				// A caller can write anything here, and a new value each time.
				"X-Forwarded-For": `198.51.100.${index}, 203.0.113.3`,
			});
			statuses.push(response.status);
		}
		expect(statuses.filter((status) => status === 200)).toHaveLength(
			SUBSCRIBES_PER_HOUR
		);
		expect(statuses.at(-1)).toBe(429);
		// Another visitor is not held up by that one.
		const other = await subscribe(99, {
			"CF-Connecting-IP": "203.0.113.4",
			"X-Forwarded-For": "198.51.100.0, 203.0.113.4",
		});
		expect(other.status).toBe(200);
	});

	it("is the last forwarded address when Cloudflare names none", async () => {
		answers.subscribeReader = { ok: true, value: { ok: true } };
		const statuses: number[] = [];
		for (let index = 0; index <= SUBSCRIBES_PER_HOUR; index++) {
			const response = await subscribe(index, {
				"X-Forwarded-For": `198.51.100.${index}, 203.0.113.5`,
			});
			statuses.push(response.status);
		}
		expect(statuses.filter((status) => status === 200)).toHaveLength(
			SUBSCRIBES_PER_HOUR
		);
		expect(statuses.at(-1)).toBe(429);
	});

	it("is the address for a subscribe also when the caller is signed in", async () => {
		answers.subscribeReader = { ok: true, value: { ok: true } };
		const statuses: number[] = [];
		for (let index = 0; index <= SUBSCRIBES_PER_HOUR; index++) {
			// An account costs nothing to make: a new one for each request.
			signIn({ id: account(index), email: `a${index}@example.com` });
			const response = await subscribe(index, {
				"CF-Connecting-IP": "203.0.113.6",
			});
			statuses.push(response.status);
		}
		expect(statuses.filter((status) => status === 200)).toHaveLength(
			SUBSCRIBES_PER_HOUR
		);
		expect(statuses.at(-1)).toBe(429);
		expect(called("subscribeReader")).toHaveLength(SUBSCRIBES_PER_HOUR);
	});

	it("is one for every address of an IPv6 /64, which one caller owns whole", async () => {
		answers.subscribeReader = { ok: true, value: { ok: true } };
		const statuses: number[] = [];
		for (let index = 0; index <= SUBSCRIBES_PER_HOUR; index++) {
			const response = await subscribe(index, {
				"CF-Connecting-IP": `2001:db8:12:34:${index}::${index + 1}`,
			});
			statuses.push(response.status);
		}
		expect(statuses.filter((status) => status === 200)).toHaveLength(
			SUBSCRIBES_PER_HOUR
		);
		expect(statuses.at(-1)).toBe(429);
		// The next /64 is another visitor.
		const other = await subscribe(99, {
			"CF-Connecting-IP": "2001:db8:12:35::1",
		});
		expect(other.status).toBe(200);
	});

	it("counts a member who turns the weekly digest on as a subscribe of the address", async () => {
		answers.updateMemberNewsletter = {
			ok: true,
			value: { confirmationSent: true, preferences: null },
		};
		const statuses: number[] = [];
		for (let index = 0; index <= SUBSCRIBES_PER_HOUR; index++) {
			// Sign-up needs no verified address, and this request can send a
			// confirmation email: a new account must not be a new budget.
			signIn({ id: account(index), email: `a${index}@example.com` });
			const response = await putMe(CADENCES, "203.0.113.7");
			statuses.push(response.status);
		}
		expect(statuses.filter((status) => status === 200)).toHaveLength(
			SUBSCRIBES_PER_HOUR
		);
		expect(statuses.at(-1)).toBe(429);
		expect(called("updateMemberNewsletter")).toHaveLength(SUBSCRIBES_PER_HOUR);
		// The form shares that budget: the address has used it up there too.
		signIn(null);
		const form = await subscribe(0, { "CF-Connecting-IP": "203.0.113.7" });
		expect(form.status).toBe(429);
		// The refused requests were not charged to the budget of the links.
		expect(budgetUse(SHARED_LINK_BUDGET)).toBe(SUBSCRIBES_PER_HOUR);
	});

	it("does not count a member's other changes as subscribes", async () => {
		answers.updateMemberNewsletter = {
			ok: true,
			value: { confirmationSent: false, preferences: null },
		};
		signIn({ id: USER, email: "m@example.com" });
		for (const cadences of [
			{ weekly: false, daily: false },
			{ weekly: false, daily: true },
		]) {
			for (let index = 0; index <= SUBSCRIBES_PER_HOUR; index++) {
				const response = await putMe(cadences, "203.0.113.8");
				expect(response.status).toBe(200);
			}
		}
		expect(budgetUse(SUBSCRIBE_BUDGET)).toBe(0);
	});

	it("is the account for a member, whatever address the request has", async () => {
		signIn({ id: USER, email: "m@example.com" });
		answers.updateMemberNewsletter = {
			ok: true,
			value: { confirmationSent: false, preferences: null },
		};
		const statuses: number[] = [];
		for (let index = 0; index < OVER_THE_HOUR; index++) {
			const response = await request("/newsletter/me", {
				method: "PUT",
				headers: {
					"Content-Type": "application/json",
					"CF-Connecting-IP": `203.0.113.${index}`,
				},
				body: JSON.stringify(CADENCES),
			});
			statuses.push(response.status);
		}
		expect(statuses.filter((status) => status === 200)).toHaveLength(60);
		expect(statuses.at(-1)).toBe(429);
	});
});

// One site is handed a /48 of IPv6, which holds 65,536 networks of the /64
// size. Counted only per /64, one such caller has 65,536 budgets and can use
// up the budget of the day for everybody.
describe("the wider budget of an IPv6 network", () => {
	const NETWORK_SUBSCRIBES_PER_HOUR = 30;
	const NETWORK_BUDGET = "newsletter-subscribe:network:";
	const SHARED_SUBSCRIBE_BUDGET = "newsletter-subscribe:global:";
	const subscribeFrom = (address: string) =>
		post(
			"/newsletter/subscribe",
			{ email: "r@example.com" },
			{ "CF-Connecting-IP": address }
		);

	it("holds for every /64 of one /48 together, and another /48 goes on", async () => {
		answers.subscribeReader = { ok: true, value: { ok: true } };
		const statuses: number[] = [];
		for (let index = 0; index <= NETWORK_SUBSCRIBES_PER_HOUR; index++) {
			// A new /64 for each request: the budget per /64 never fills.
			const response = await subscribeFrom(
				`2001:db8:12:${index.toString(16)}::1`
			);
			statuses.push(response.status);
		}
		expect(statuses.filter((status) => status === 200)).toHaveLength(
			NETWORK_SUBSCRIBES_PER_HOUR
		);
		expect(statuses.at(-1)).toBe(429);
		expect(called("subscribeReader")).toHaveLength(NETWORK_SUBSCRIBES_PER_HOUR);
		// The refused request gave its place in the shared budget back.
		expect(budgetUse(SHARED_SUBSCRIBE_BUDGET)).toBe(
			NETWORK_SUBSCRIBES_PER_HOUR
		);
		// The neighbour /48 has a budget of its own.
		expect((await subscribeFrom("2001:db8:13:1::1")).status).toBe(200);
		// A /64 of the full /48 that was never seen is refused as well.
		expect((await subscribeFrom("2001:db8:12:ffff::1")).status).toBe(429);
	});

	it("is not used up by requests the budget of one /64 refused", async () => {
		answers.subscribeReader = { ok: true, value: { ok: true } };
		const statuses: number[] = [];
		for (let index = 0; index < 15; index++) {
			statuses.push((await subscribeFrom("2001:db8:20:1::1")).status);
		}
		expect(statuses.filter((status) => status === 200)).toHaveLength(10);
		expect(budgetUse(NETWORK_BUDGET)).toBe(10);
		// Twenty more from other /64s of the /48 still fit, and no more.
		for (let index = 2; index < 22; index++) {
			expect(
				(await subscribeFrom(`2001:db8:20:${index.toString(16)}::1`)).status
			).toBe(200);
		}
		expect((await subscribeFrom("2001:db8:20:99::1")).status).toBe(429);
	});

	it("leaves IPv4 as it was: each address its own budget, no wider one", async () => {
		answers.subscribeReader = { ok: true, value: { ok: true } };
		for (let index = 0; index < 40; index++) {
			expect((await subscribeFrom(`203.0.113.${index}`)).status).toBe(200);
			expect((await subscribeFrom(`::ffff:198.51.100.${index}`)).status).toBe(
				200
			);
		}
		expect(budgetUse(NETWORK_BUDGET)).toBe(0);
	});

	it("counts a member who turns the weekly digest on in it too", async () => {
		answers.updateMemberNewsletter = {
			ok: true,
			value: { confirmationSent: true, preferences: null },
		};
		const statuses: number[] = [];
		for (let index = 0; index <= NETWORK_SUBSCRIBES_PER_HOUR; index++) {
			signIn({
				id: `c${String(index).padStart(23, "0")}`,
				email: `a${index}@example.com`,
			});
			const response = await request("/newsletter/me", {
				method: "PUT",
				headers: {
					"Content-Type": "application/json",
					"CF-Connecting-IP": `2001:db8:30:${index.toString(16)}::1`,
				},
				body: JSON.stringify(CADENCES),
			});
			statuses.push(response.status);
		}
		expect(statuses.filter((status) => status === 200)).toHaveLength(
			NETWORK_SUBSCRIBES_PER_HOUR
		);
		expect(statuses.at(-1)).toBe(429);
	});

	it("does not count requests with a link", async () => {
		answers.confirmReader = { ok: true, value: { email: "a***@example.com" } };
		for (let index = 0; index < 40; index++) {
			const response = await post(
				"/newsletter/confirm",
				{ token: confirmToken() },
				{ "CF-Connecting-IP": `2001:db8:40:${index.toString(16)}::1` }
			);
			expect(response.status).toBe(200);
		}
		expect(budgetUse(NETWORK_BUDGET)).toBe(0);
	});
});
