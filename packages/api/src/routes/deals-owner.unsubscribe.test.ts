import {
	afterAll,
	afterEach,
	beforeEach,
	describe,
	expect,
	it,
} from "bun:test";
import { setRows } from "../../test-fixtures/set-rows.ts";
import {
	app,
	contactRow,
	contacts,
	expectNothingSecretLogged,
	formToken,
	OTHER_CONTACT,
	post,
	reads,
	resetDealsOwner,
	restoreDealsOwner,
	tampered,
	unsubscribeToken,
	writes,
} from "./deals-owner.fixtures.ts";
import { budgets, type Row } from "./deals-owner.memory.fixtures.ts";

beforeEach(resetDealsOwner);
afterEach(expectNothingSecretLogged);
afterAll(restoreDealsOwner);

describe("unsubscribe", () => {
	it("shows the confirm state on GET and changes nothing", async () => {
		const response = await app.request(
			`/deals/unsubscribe?token=${unsubscribeToken()}`
		);
		expect(response.status).toBe(200);
		expect(await response.json()).toEqual({
			optedOut: false,
			merchant: "Acme",
			email: "d***@acme.com",
		});
		expect(writes).toEqual([]);
		expect(contactRow().optedOut).toBe(false);
	});

	it("unsubscribes at once on the one-click POST of a mail program", async () => {
		const response = await app.request(
			`/deals/unsubscribe?token=${unsubscribeToken()}`,
			{
				method: "POST",
				headers: { "Content-Type": "application/x-www-form-urlencoded" },
				body: "List-Unsubscribe=One-Click",
			}
		);
		expect(response.status).toBe(200);
		expect(contactRow().optedOut).toBe(true);
		expect(contactRow().optedOutAt).toBeInstanceOf(Date);
	});

	it("unsubscribes from the confirm page with the token in the body", async () => {
		const json = await post("/deals/unsubscribe", {
			token: unsubscribeToken(),
		});
		expect(json.status).toBe(200);
		expect(contactRow().optedOut).toBe(true);
		const form = await app.request("/deals/unsubscribe", {
			method: "POST",
			headers: { "Content-Type": "application/x-www-form-urlencoded" },
			body: new URLSearchParams({
				token: unsubscribeToken(OTHER_CONTACT),
			}).toString(),
		});
		expect(form.status).toBe(200);
		expect(contactRow(OTHER_CONTACT).optedOut).toBe(true);
	});

	it("keeps the first unsubscribe time and never opts back in", async () => {
		const first = new Date("2026-06-01T00:00:00.000Z");
		contactRow().optedOut = true;
		contactRow().optedOutAt = first;
		const response = await post("/deals/unsubscribe", {
			token: unsubscribeToken(),
		});
		expect(response.status).toBe(200);
		expect(contactRow().optedOut).toBe(true);
		expect(contactRow().optedOutAt).toBe(first);
		for (const write of writes) {
			expect((write.update.$set as Row).optedOut).toBe(true);
		}
	});

	it("unsubscribes every shop with the same address", async () => {
		contactRow().email = "Deals@Acme.com";
		contactRow(OTHER_CONTACT).email = "deals@acme.com";
		await post("/deals/unsubscribe", { token: unsubscribeToken() });
		expect(contactRow().optedOut).toBe(true);
		expect(contactRow(OTHER_CONTACT).optedOut).toBe(true);
		expect(contactRow(OTHER_CONTACT).optedOutAt).toBeInstanceOf(Date);
	});

	it("leaves a shop with another address subscribed", async () => {
		await post("/deals/unsubscribe", { token: unsubscribeToken() });
		expect(contactRow(OTHER_CONTACT).optedOut).toBe(false);
	});

	it("refuses a form token, a changed token and no token", async () => {
		const valid = unsubscribeToken();
		for (const token of [formToken(), tampered(valid), "", "nonsense"]) {
			const viaQuery = await app.request(
				`/deals/unsubscribe?token=${encodeURIComponent(token)}`,
				{ method: "POST" }
			);
			expect(viaQuery.status).toBe(400);
			const viaBody = await post("/deals/unsubscribe", { token });
			expect(viaBody.status).toBe(400);
			const viaGet = await app.request(
				`/deals/unsubscribe?token=${encodeURIComponent(token)}`
			);
			expect(viaGet.status).toBe(400);
		}
		expect(writes).toEqual([]);
		expect(reads).toEqual([]);
		expect(contactRow().optedOut).toBe(false);
	});

	it("is not held back by any rate limit", async () => {
		for (let i = 0; i < 40; i++) {
			const response = await post("/deals/unsubscribe", {
				token: unsubscribeToken(),
			});
			expect(response.status).toBe(200);
		}
		expect(budgets.size).toBe(0);
	});

	it("answers a link whose contact is gone as unsubscribed", async () => {
		setRows(contacts, []);
		const token = unsubscribeToken();
		const view = await app.request(`/deals/unsubscribe?token=${token}`);
		expect(await view.json()).toEqual({
			optedOut: true,
			merchant: null,
			email: null,
		});
		expect((await post("/deals/unsubscribe", { token })).status).toBe(200);
	});

	it("cannot verify without the signing secret", async () => {
		const token = unsubscribeToken();
		process.env.DEALS_TOKEN_SECRET = "";
		expect((await post("/deals/unsubscribe", { token })).status).toBe(503);
		expect(writes).toEqual([]);
	});
});
