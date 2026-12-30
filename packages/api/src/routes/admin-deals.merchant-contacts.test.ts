import { beforeEach, describe, expect, it } from "bun:test";
import { setRows } from "../../test-fixtures/set-rows.ts";
import {
	CAMPAIGN_ID,
	CONTACT_ID,
	call,
	contacts,
	contactUpdates,
	lastContactFilter,
	type Row,
	resetAdminDeals,
} from "./admin-deals.fixtures.ts";

beforeEach(resetAdminDeals);

describe("admin merchant contacts", () => {
	it("lists contacts with filters and literal search, campaign ids as strings", async () => {
		const response = await call(
			"/merchant-contacts?optedOut=false&bounced=true&q=a.b",
			{ role: "admin" }
		);
		expect(response.status).toBe(200);
		expect(lastContactFilter).toMatchObject({
			optedOut: false,
			bounced: true,
		});
		const or = lastContactFilter?.$or as { email: { $regex: string } }[];
		expect(or[2]?.email.$regex).toBe("a\\.b");
		const body = (await response.json()) as {
			contacts: Row[];
			total: number;
		};
		expect(body.total).toBe(1);
		expect(body.contacts[0]?.invitedCampaignIds).toEqual([CAMPAIGN_ID]);
	});

	it("filters complained, where false also matches a contact without the field", async () => {
		await call("/merchant-contacts?complained=true", { role: "admin" });
		expect(lastContactFilter).toEqual({ complained: true });
		await call("/merchant-contacts?complained=false", { role: "admin" });
		expect(lastContactFilter).toEqual({ complained: { $ne: true } });
		expect(
			(await call("/merchant-contacts?complained=yes", { role: "admin" }))
				.status
		).toBe(400);
	});

	it("always returns the opted-out, bounced and complained flags", async () => {
		setRows(contacts, [
			{
				_id: CONTACT_ID,
				merchantUrl: "https://old.example/",
				email: "hi@old.example",
				emailSource: "https://old.example/",
				complained: true,
			},
		]);
		const response = await call("/merchant-contacts", { role: "admin" });
		const { contacts: out } = (await response.json()) as { contacts: Row[] };
		expect(out[0]).toMatchObject({
			optedOut: false,
			bounced: false,
			complained: true,
			invitedCampaignIds: [],
		});
	});

	it("opts a contact out and stamps the time once", async () => {
		const patch = () =>
			call(`/merchant-contacts/${CONTACT_ID}`, {
				method: "PATCH",
				role: "admin",
				body: { optedOut: true },
			});
		const first = await patch();
		expect(first.status).toBe(200);
		const { contact } = (await first.json()) as { contact: Row };
		expect(contact.optedOut).toBe(true);
		const stamped = contacts[0]?.optedOutAt;
		expect(stamped).toBeInstanceOf(Date);
		await patch();
		expect(contacts[0]?.optedOutAt).toBe(stamped);
	});

	it("accepts nothing but { optedOut: true }: no opt back in, no other field", async () => {
		const patch = (body: unknown) =>
			call(`/merchant-contacts/${CONTACT_ID}`, {
				method: "PATCH",
				role: "admin",
				body,
			});
		expect((await patch({ optedOut: false })).status).toBe(400);
		expect((await patch({ optedOut: true, email: "x@y.example" })).status).toBe(
			400
		);
		expect((await patch({ bounced: true })).status).toBe(400);
		expect((await patch({})).status).toBe(400);
		expect(contactUpdates).toHaveLength(0);
		expect(contacts[0]?.optedOut).toBe(false);
	});

	it("answers 404 for a contact that does not exist", async () => {
		const response = await call("/merchant-contacts/e00000000000000000000009", {
			method: "PATCH",
			role: "admin",
			body: { optedOut: true },
		});
		expect(response.status).toBe(404);
	});
});
