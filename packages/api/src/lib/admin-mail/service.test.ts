import { beforeEach, describe, expect, it } from "bun:test";
import { HandleTakenError } from "@updatenight/db/admin-mail";
import {
	type MemoryAdminMailStore,
	memoryAdminMailStore,
} from "@updatenight/db/admin-mail-memory-store";
import { parseOwnerEmails } from "./access.ts";
import {
	type CloudflareEmailClient,
	CloudflareError,
	ForeignRuleError,
	type RoutingRule,
} from "./cloudflare.ts";
import { listMail, type MailContext, removeMail, saveMail } from "./service.ts";

const OWNER = { id: "64f0c0ffee0ddba11c0ffee1", email: "boss@updatenight.com" };
const ADA = { id: "64f0c0ffee0ddba11c0ffee2", email: "ada@example.com" };
const BEN = { id: "64f0c0ffee0ddba11c0ffee3", email: "ben@example.com" };
const ADMINS = [
	{ ...OWNER, name: "Boss" },
	{ ...ADA, name: "Ada" },
	{ ...BEN, name: "Ben" },
];
const OWNERS = parseOwnerEmails(OWNER.email);

// A Cloudflare client that keeps rules and destinations in memory and
// records each call. Hand-made rules refuse updates and deletes, as the real
// client does.
function fakeClient() {
	const rules = new Map<string, RoutingRule>([
		[
			"hand-test",
			{ id: "hand-test", name: "Test inbox", address: "test@updatenight.com" },
		],
		["hand-all", { id: "hand-all", name: "Catch-all", address: null }],
	]);
	const verified = new Map<string, boolean>([["ada@gmail.com", true]]);
	const log: string[] = [];
	let nextId = 1;
	let failCreate = false;
	const own = (id: string) => {
		const rule = rules.get(id);
		if (rule && !rule.name.startsWith("un-admin-mail:")) {
			throw new ForeignRuleError();
		}
		return rule;
	};
	const client: CloudflareEmailClient = {
		addDestination(email) {
			log.push(`addDestination ${email}`);
			if (!verified.has(email)) {
				verified.set(email, false);
			}
			return Promise.resolve({ email, verified: verified.get(email) ?? false });
		},
		createRule(handle, address) {
			log.push(`createRule ${address}`);
			if (failCreate) {
				return Promise.reject(new CloudflareError("Cloudflare: no", 400));
			}
			const id = `own-${nextId++}`;
			rules.set(id, { id, name: `un-admin-mail:${handle}`, address });
			return Promise.resolve(id);
		},
		deleteRule(id) {
			log.push(`deleteRule ${id}`);
			if (own(id)) {
				rules.delete(id);
			}
			return Promise.resolve();
		},
		listDestinations() {
			return Promise.resolve(
				new Map(
					[...verified].map(([email, ok]) => [email, { email, verified: ok }])
				)
			);
		},
		listRules() {
			return Promise.resolve([...rules.values()]);
		},
		updateRule(id, handle, address) {
			log.push(`updateRule ${id} ${address}`);
			if (!own(id)) {
				return Promise.resolve(false);
			}
			rules.set(id, { id, name: `un-admin-mail:${handle}`, address });
			return Promise.resolve(true);
		},
	};
	return {
		client,
		log,
		rules,
		verified,
		failCreate: () => {
			failCreate = true;
		},
	};
}

let store: MemoryAdminMailStore;
let cf: ReturnType<typeof fakeClient>;

function as(user: { email: string; id: string }, role = "admin"): MailContext {
	return {
		actor: { ...user, role },
		client: cf.client,
		owners: OWNERS,
		store,
	};
}

beforeEach(() => {
	store = memoryAdminMailStore(ADMINS);
	cf = fakeClient();
});

describe("saveMail", () => {
	it("creates the rule, adds the destination and stores the rule id", async () => {
		const result = await saveMail(as(ADA), ADA.id, {
			handle: "Ada",
			destination: "ada@gmail.com",
		});

		expect(result.ok).toBe(true);
		expect(result.ok && result.value).toMatchObject({
			address: "ada@updatenight.com",
			destination: "ada@gmail.com",
			verified: true,
		});
		expect(cf.log).toEqual([
			"addDestination ada@gmail.com",
			"createRule ada@updatenight.com",
		]);
		expect(store.records).toEqual([
			{
				userId: ADA.id,
				handle: "ada",
				destination: "ada@gmail.com",
				ruleId: "own-1",
			},
		]);
		expect(store.changes).toEqual([
			{
				action: "admin_mail.save",
				actorId: ADA.id,
				targetId: ADA.id,
				handle: "ada",
			},
		]);
	});

	it("updates the stored rule when the address changes", async () => {
		await saveMail(as(ADA), ADA.id, {
			handle: "ada",
			destination: "ada@gmail.com",
		});
		const result = await saveMail(as(ADA), ADA.id, {
			handle: "ada.l",
			destination: "new@gmail.com",
		});

		expect(result.ok && result.value.verified).toBe(false);
		expect(cf.log.slice(2)).toEqual([
			"addDestination new@gmail.com",
			"updateRule own-1 ada.l@updatenight.com",
		]);
		expect(store.records[0]?.ruleId).toBe("own-1");
		expect(cf.rules.get("own-1")?.address).toBe("ada.l@updatenight.com");
	});

	it("makes a new rule when its old one was removed in Cloudflare", async () => {
		await saveMail(as(ADA), ADA.id, {
			handle: "ada",
			destination: "ada@gmail.com",
		});
		cf.rules.delete("own-1");
		await saveMail(as(ADA), ADA.id, {
			handle: "ada",
			destination: "ada@gmail.com",
		});

		expect(store.records[0]?.ruleId).toBe("own-2");
	});

	it("keeps handles unique", async () => {
		await saveMail(as(ADA), ADA.id, {
			handle: "ops",
			destination: "ada@gmail.com",
		});
		const result = await saveMail(as(BEN), BEN.id, {
			handle: "OPS",
			destination: "ben@gmail.com",
		});

		expect(result).toEqual({
			ok: false,
			status: 409,
			error: "That handle is taken.",
		});
		expect(cf.log.filter((line) => line.startsWith("createRule"))).toHaveLength(
			1
		);
	});

	it("refuses an address a hand-made rule already uses", async () => {
		const result = await saveMail(as(ADA), ADA.id, {
			handle: "test",
			destination: "ada@gmail.com",
		});

		expect(result.ok).toBe(false);
		expect(!result.ok && result.status).toBe(409);
		expect(cf.log).toEqual([]);
	});

	it("refuses reserved and badly shaped handles before calling Cloudflare", async () => {
		for (const handle of ["admin", "postmaster", "no-reply", "a", "x..y"]) {
			const result = await saveMail(as(ADA), ADA.id, {
				handle,
				destination: "ada@gmail.com",
			});
			expect(!result.ok && result.status).toBe(400);
		}
		expect(cf.log).toEqual([]);
		expect(store.records).toEqual([]);
	});

	it("lets an admin change only their own address", async () => {
		const result = await saveMail(as(ADA), BEN.id, {
			handle: "ben",
			destination: "ben@gmail.com",
		});

		expect(!result.ok && result.status).toBe(403);
		expect(cf.log).toEqual([]);
	});

	it("lets an owner set another admin's address", async () => {
		const result = await saveMail(as(OWNER), BEN.id, {
			handle: "ben",
			destination: "ben@gmail.com",
		});

		expect(result.ok).toBe(true);
		expect(store.records[0]?.userId).toBe(BEN.id);
		expect(store.changes[0]).toMatchObject({
			actorId: OWNER.id,
			targetId: BEN.id,
		});
	});

	it("gives no address to an account that is not an admin", async () => {
		const result = await saveMail(as(OWNER), "64f0c0ffee0ddba11c0ffee9", {
			handle: "guest",
			destination: "guest@gmail.com",
		});

		expect(!result.ok && result.status).toBe(404);
	});

	it("stores nothing when Cloudflare refuses", async () => {
		cf.failCreate();
		const result = await saveMail(as(ADA), ADA.id, {
			handle: "ada",
			destination: "ada@gmail.com",
		});

		expect(result).toEqual({
			ok: false,
			status: 502,
			error: "Cloudflare: no",
		});
		expect(store.records).toEqual([]);
	});

	it("leaves a hand-made rule alone even when a stored id points at it", async () => {
		store.records.push({
			userId: ADA.id,
			handle: "ada",
			destination: "ada@gmail.com",
			ruleId: "hand-all",
		});
		const saved = await saveMail(as(ADA), ADA.id, {
			handle: "ada",
			destination: "ada@gmail.com",
		});
		const removed = await removeMail(as(ADA), ADA.id);

		expect(!saved.ok && saved.status).toBe(409);
		expect(!removed.ok && removed.status).toBe(409);
		expect(cf.rules.has("hand-all")).toBe(true);
		expect(store.records).toHaveLength(1);
	});

	it("keeps the stored address when Cloudflare refuses the update", async () => {
		await saveMail(as(ADA), ADA.id, {
			handle: "ada",
			destination: "ada@gmail.com",
		});
		cf.client.updateRule = () =>
			Promise.reject(new CloudflareError("Cloudflare: rate limited", 429));
		const result = await saveMail(as(ADA), ADA.id, {
			handle: "ada.l",
			destination: "ada@gmail.com",
		});

		expect(result).toEqual({
			ok: false,
			status: 502,
			error: "Cloudflare: rate limited",
		});
		expect(store.records[0]).toMatchObject({ handle: "ada", ruleId: "own-1" });
		expect(store.changes).toHaveLength(1);
	});

	it("puts an updated rule back when the handle is taken while saving", async () => {
		await saveMail(as(BEN), BEN.id, {
			handle: "ben",
			destination: "ben@gmail.com",
		});
		// Another admin saves the same handle between the check and the write.
		store.save = () => Promise.reject(new HandleTakenError());
		const result = await saveMail(as(BEN), BEN.id, {
			handle: "ops",
			destination: "ben@gmail.com",
		});

		expect(result).toEqual({
			ok: false,
			status: 409,
			error: "That handle is taken.",
		});
		expect(cf.rules.get("own-1")).toMatchObject({
			name: "un-admin-mail:ben",
			address: "ben@updatenight.com",
		});
		expect(store.records[0]?.handle).toBe("ben");
	});

	it("shows a new inbox as waiting until Cloudflare verifies it", async () => {
		const saved = await saveMail(as(ADA), ADA.id, {
			handle: "ada",
			destination: "fresh@gmail.com",
		});
		expect(saved.ok && saved.value.verified).toBe(false);
		expect((await listMail(as(ADA))).rows[0]?.verified).toBe(false);

		// The admin opens the link Cloudflare sent.
		cf.verified.set("fresh@gmail.com", true);

		expect((await listMail(as(ADA))).rows[0]?.verified).toBe(true);
	});
});

describe("removeMail", () => {
	it("keeps the address when Cloudflare refuses the delete", async () => {
		await saveMail(as(ADA), ADA.id, {
			handle: "ada",
			destination: "ada@gmail.com",
		});
		cf.client.deleteRule = () =>
			Promise.reject(new CloudflareError("Cloudflare answered 500.", 500));
		const result = await removeMail(as(ADA), ADA.id);

		expect(result).toEqual({
			ok: false,
			status: 502,
			error: "Cloudflare answered 500.",
		});
		expect(store.records).toHaveLength(1);
		expect(store.changes.map((change) => change.action)).toEqual([
			"admin_mail.save",
		]);
	});

	it("deletes the rule and the record, but not the destination", async () => {
		await saveMail(as(ADA), ADA.id, {
			handle: "ada",
			destination: "ada@gmail.com",
		});
		const result = await removeMail(as(ADA), ADA.id);

		expect(result.ok).toBe(true);
		expect(cf.rules.has("own-1")).toBe(false);
		expect(cf.verified.has("ada@gmail.com")).toBe(true);
		expect(store.records).toEqual([]);
		expect(store.changes.at(-1)?.action).toBe("admin_mail.remove");
	});

	it("lets an admin remove only their own address; an owner any", async () => {
		await saveMail(as(BEN), BEN.id, {
			handle: "ben",
			destination: "ben@gmail.com",
		});

		expect(await removeMail(as(ADA), BEN.id)).toMatchObject({ status: 403 });
		expect(store.records).toHaveLength(1);
		expect(await removeMail(as(OWNER), BEN.id)).toEqual({
			ok: true,
			value: null,
		});
	});
});

describe("listMail", () => {
	beforeEach(async () => {
		await saveMail(as(ADA), ADA.id, {
			handle: "ada",
			destination: "ada@gmail.com",
		});
		await saveMail(as(BEN), BEN.id, {
			handle: "ben",
			destination: "ben@gmail.com",
		});
	});

	it("shows an admin their own row only", async () => {
		const list = await listMail(as(ADA));

		expect(list.isOwner).toBe(false);
		expect(list.rows).toHaveLength(1);
		expect(list.rows[0]).toMatchObject({
			userId: ADA.id,
			address: "ada@updatenight.com",
			verified: true,
			canEdit: true,
		});
	});

	it("shows an owner every admin, themselves first", async () => {
		const list = await listMail(as(OWNER));

		expect(list.isOwner).toBe(true);
		expect(list.rows.map((row) => row.name)).toEqual(["Boss", "Ada", "Ben"]);
		expect(list.rows.every((row) => row.canEdit)).toBe(true);
		expect(list.rows[0]?.handle).toBeNull();
		expect(list.rows[2]?.verified).toBe(false);
	});

	it("shows an owner the address of a former admin, to remove it", async () => {
		const former = "64f0c0ffee0ddba11c0ffee9";
		store.records.push({
			userId: former,
			handle: "cleo",
			destination: "cleo@example.com",
			ruleId: "own-9",
		});
		cf.verified.set("cleo@example.com", true);
		const list = await listMail(as(OWNER));

		expect(list.rows).toHaveLength(4);
		expect(list.rows.find((row) => row.userId === former)).toEqual({
			userId: former,
			name: "Former admin",
			email: "cleo@example.com",
			handle: "cleo",
			address: "cleo@updatenight.com",
			destination: "cleo@example.com",
			verified: true,
			canEdit: true,
		});
		expect((await listMail(as(ADA))).rows).toHaveLength(1);

		expect(await removeMail(as(OWNER), former)).toEqual({
			ok: true,
			value: null,
		});
		expect((await listMail(as(OWNER))).rows).toHaveLength(3);
	});

	it("still lists the addresses when Cloudflare does not answer", async () => {
		cf.client.listDestinations = () =>
			Promise.reject(new CloudflareError("Cloudflare did not answer.", 0));
		const list = await listMail(as(ADA));

		expect(list.cloudflareOk).toBe(false);
		expect(list.rows[0]?.verified).toBeNull();
	});
});
