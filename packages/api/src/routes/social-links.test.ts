import { describe, expect, it, mock } from "bun:test";
import {
	POST_ID,
	SITE,
	type SocialLinksSetup,
	saveBluesky,
	saveMastodon,
	socialLinksSetup,
} from "../../test-fixtures/social-links-setup.ts";
import {
	APP_PASSWORD,
	MASTODON,
} from "../../test-fixtures/social-networks-fake.ts";
import {
	appWithViewer,
	jsonInit,
	type Viewer,
} from "../../test-fixtures/test-app.ts";
import { PublicWriteLimitError } from "../lib/write-budgets.ts";
import { createSocialLinks } from "./social-links.ts";

const ADA = { email: "ada@example.test", id: "ada" } as Viewer;
const GRACE = { email: "grace@example.test", id: "grace" } as Viewer;
const BLUESKY = { appPassword: APP_PASSWORD, identifier: "ada.test" };
const NOBODY = "f".repeat(24);
const EVERY_ROUTE = [
	["GET", "/me"],
	["POST", "/bluesky"],
	["POST", "/mastodon/start"],
	["DELETE", `/accounts/${NOBODY}`],
	["POST", `/copies/${NOBODY}/retry`],
	["POST", `/copies/${NOBODY}/sent`],
] as const;

function routeSetup(setup: SocialLinksSetup = socialLinksSetup()) {
	const session = { viewer: ADA };
	const kick = mock(() => undefined);
	const admit = mock(async (_userId: string) => {
		// Within the budget.
	});
	const app = appWithViewer(
		"/api/social-links",
		createSocialLinks({ ...setup.deps, admit, kick }),
		() => session.viewer
	);
	const ask = async (method: string, path: string, body?: unknown) =>
		await app.request(`/api/social-links${path}`, jsonInit(method, body));
	return {
		...setup,
		admit,
		ask,
		/** Where the callback sends the member, as its `?social=`. */
		async comeBack(query: Record<string, string>) {
			const search = new URLSearchParams(query);
			const answer = await ask("GET", `/mastodon/callback?${search}`);
			expect(answer.status).toBe(302);
			const to = new URL(answer.headers.get("location") ?? "");
			expect(`${to.origin}${to.pathname}`).toBe(`${SITE}/account`);
			return to.searchParams.get("social");
		},
		kick,
		session,
		/** Starts a Mastodon link; answers what the server would send back. */
		async start() {
			const answer = await ask("POST", "/mastodon/start", {
				server: "mastodon.test",
			});
			expect(answer.status).toBe(200);
			const { url } = (await answer.json()) as { url: string };
			return setup.networks.allow(url);
		},
	};
}

const errorOf = async (answer: Response) =>
	((await answer.json()) as { error: string }).error;

async function saveJob(setup: SocialLinksSetup, userId = "ada") {
	await setup.memory.store.addJob(
		{
			accountKey: "bluesky:did:plc:ada",
			handle: "ada.test",
			platform: "bluesky",
			postId: POST_ID,
			userId,
		},
		setup.deps.now()
	);
	const [job] = await setup.memory.store.listJobs(userId, 1);
	const row = setup.memory.jobs.at(-1);
	if (!(job && row)) {
		throw new Error("The job was not saved");
	}
	return { id: job.id, row };
}

describe("who may use linked accounts", () => {
	it("answers 404 everywhere while they are off", async () => {
		const { ask, networks, state } = routeSetup();
		state.config = null;
		for (const [method, path] of EVERY_ROUTE) {
			expect((await ask(method, path)).status).toBe(404);
		}
		expect((await ask("GET", "/mastodon/callback")).status).toBe(404);
		expect(networks.calls).toHaveLength(0);
	});

	it("refuses a visitor who is signed out", async () => {
		const setup = routeSetup();
		setup.session.viewer = null as unknown as Viewer;
		for (const [method, path] of EVERY_ROUTE) {
			expect((await setup.ask(method, path)).status).toBe(401);
		}
		expect(await setup.comeBack({ code: "code", state: "state" })).toBe(
			"expired"
		);
		expect(setup.networks.calls).toHaveLength(0);
	});

	it("refuses a member without Pro before any network is asked", async () => {
		const setup = routeSetup();
		const { row, id } = await saveJob(setup);
		row.status = "failed";
		setup.state.pro = false;
		const answers = [
			await setup.ask("POST", "/bluesky", BLUESKY),
			await setup.ask("POST", "/mastodon/start", { server: "mastodon.test" }),
			await setup.ask("POST", `/copies/${id}/retry`),
		];
		for (const answer of answers) {
			expect(answer.status).toBe(403);
			expect(await errorOf(answer)).toBe("Linked accounts come with Pro.");
		}
		expect(setup.networks.calls).toHaveLength(0);
		expect(setup.kick).not.toHaveBeenCalled();
		expect(row.status).toBe("failed");
		const mine = await setup.ask("GET", "/me");
		expect(await mine.json()).toMatchObject({ accounts: [], allowed: false });
	});

	it("lets a member without Pro unlink what is still there", async () => {
		const setup = routeSetup();
		const { id } = await saveBluesky(setup);
		setup.state.pro = false;
		expect((await setup.ask("DELETE", `/accounts/${id}`)).status).toBe(200);
		expect(setup.memory.accounts).toHaveLength(0);
	});

	it("answers 429 when the budget is used up", async () => {
		const { admit, ask, networks } = routeSetup();
		admit.mockImplementation(() =>
			Promise.reject(new PublicWriteLimitError("Too many requests"))
		);
		expect((await ask("POST", "/bluesky", BLUESKY)).status).toBe(429);
		expect(admit).toHaveBeenCalledWith("ada");
		expect(networks.calls).toHaveLength(0);
	});
});

describe("linking Bluesky", () => {
	it("links the account and answers no secret", async () => {
		const { ask, memory } = routeSetup();
		const answer = await ask("POST", "/bluesky", BLUESKY);
		expect(answer.status).toBe(201);
		expect(answer.headers.get("cache-control")).toBe("private, no-store");
		const text = await answer.text();
		expect(JSON.parse(text)).toMatchObject({
			accounts: [{ handle: "ada.test", needsRelink: false, selected: true }],
			allowed: true,
			recent: [],
		});
		const sealed = String(memory.accounts[0]?.sealedSecret);
		for (const secret of [APP_PASSWORD, sealed, "access-secret", "sealed"]) {
			expect(text).not.toContain(secret);
		}
		expect(JSON.stringify(memory.accounts)).not.toContain(APP_PASSWORD);
	});

	it("links the same account twice as one", async () => {
		const { ask, memory } = routeSetup();
		await ask("POST", "/bluesky", BLUESKY);
		expect((await ask("POST", "/bluesky", BLUESKY)).status).toBe(201);
		expect(memory.accounts).toHaveLength(1);
	});

	it("never sends on a password that is no app password", async () => {
		const { ask, networks } = routeSetup();
		const answer = await ask("POST", "/bluesky", {
			...BLUESKY,
			appPassword: "my main password",
		});
		expect(answer.status).toBe(400);
		expect(networks.calls).toHaveLength(0);
	});

	it("says when Bluesky refuses or cannot be reached", async () => {
		const { ask, memory, networks } = routeSetup();
		const wrong = await ask("POST", "/bluesky", {
			...BLUESKY,
			appPassword: "aaaa-bbbb-cccc-dddd",
		});
		expect(wrong.status).toBe(422);
		networks.fail("createSession", "unreached");
		expect((await ask("POST", "/bluesky", BLUESKY)).status).toBe(502);
		expect(memory.accounts).toHaveLength(0);
	});

	it("refuses a body in another shape", async () => {
		const { ask } = routeSetup();
		for (const body of [undefined, {}, { ...BLUESKY, identifier: " " }]) {
			expect((await ask("POST", "/bluesky", body)).status).toBe(400);
		}
	});

	it("stops at five accounts", async () => {
		const setup = routeSetup();
		await fillAccounts(setup);
		const answer = await setup.ask("POST", "/bluesky", BLUESKY);
		expect(answer.status).toBe(409);
		expect(setup.memory.accounts).toHaveLength(5);
	});

	it("keeps no sixth account when two links end at once", async () => {
		const setup = routeSetup();
		await fillAccounts(setup);
		const other = setup.memory.accounts.pop();
		const { saveAccount } = setup.memory.store;
		setup.memory.store.saveAccount = async (account) => {
			if (other) {
				setup.memory.accounts.push(other);
			}
			return await saveAccount(account);
		};
		const answer = await setup.ask("POST", "/bluesky", BLUESKY);
		expect(answer.status).toBe(409);
		expect(setup.memory.accounts).toHaveLength(5);
	});

	it("keeps no sign-in of a member who is gone", async () => {
		const setup = routeSetup();
		setup.state.memberExists = false;
		const answer = await setup.ask("POST", "/bluesky", BLUESKY);
		expect(answer.status).toBe(403);
		expect(setup.memory.accounts).toHaveLength(0);
	});
});

async function fillAccounts(setup: SocialLinksSetup) {
	for (const name of ["one", "two", "three", "four", "five"]) {
		await setup.memory.store.saveAccount({
			accountKey: `bluesky:did:plc:${name}`,
			handle: `${name}.test`,
			origin: "https://bsky.social",
			platform: "bluesky",
			profileUrl: `https://bsky.app/profile/${name}`,
			sealedSecret: "sealed",
			userId: "ada",
		});
	}
}

describe("linking Mastodon", () => {
	it("links the account, and takes the state only once", async () => {
		const setup = routeSetup();
		const back = await setup.start();
		expect(await setup.comeBack(back)).toBe("linked");
		const text = await (await setup.ask("GET", "/me")).text();
		expect(JSON.parse(text)).toMatchObject({
			accounts: [{ handle: "ada@mastodon.test", platform: "mastodon" }],
		});
		expect(text).not.toContain("token");
		expect(JSON.stringify(setup.memory)).not.toContain("mastodon-token");
		expect(await setup.comeBack(back)).toBe("expired");
		expect(setup.memory.accounts).toHaveLength(1);
	});

	it("does not take a link that another member started", async () => {
		const setup = routeSetup();
		const back = await setup.start();
		setup.session.viewer = GRACE;
		expect(await setup.comeBack(back)).toBe("expired");
		expect(setup.memory.accounts).toHaveLength(0);
	});

	it("does not take a state it never gave, or one that is too old", async () => {
		const setup = routeSetup();
		expect(await setup.comeBack({ code: "code", state: "made up" })).toBe(
			"expired"
		);
		const back = await setup.start();
		setup.later(16 * 60 * 1000);
		expect(await setup.comeBack(back)).toBe("expired");
		expect(setup.networks.callsTo("/oauth/token")).toHaveLength(0);
	});

	it("says how a link ended that did not work", async () => {
		const setup = routeSetup();
		const denied = await setup.start();
		expect(
			await setup.comeBack({ error: "access_denied", state: denied.state })
		).toBe("denied");
		const wrong = await setup.start();
		expect(await setup.comeBack({ ...wrong, code: "other" })).toBe("failed");
		const late = await setup.start();
		setup.state.pro = false;
		expect(await setup.comeBack(late)).toBe("plan");
		expect(setup.memory.accounts).toHaveLength(0);
	});

	it("ends the new token when there is no room for the account", async () => {
		const setup = routeSetup();
		const back = await setup.start();
		await fillAccounts(setup);
		expect(await setup.comeBack(back)).toBe("limit");
		expect(setup.networks.tokens.size).toBe(0);
	});

	it("asks no address that is not a public server name", async () => {
		const { ask, networks } = routeSetup();
		for (const server of ["localhost", "127.0.0.1", "mastodon.test:22", ""]) {
			const answer = await ask("POST", "/mastodon/start", { server });
			expect(answer.status).toBe(400);
		}
		expect(networks.calls).toHaveLength(0);
	});

	it("says when the server is no Mastodon server, or away", async () => {
		const { ask, networks } = routeSetup();
		networks.fail("/api/v1/apps", 404, "unreached");
		const start = () =>
			ask("POST", "/mastodon/start", { server: "mastodon.test" });
		expect((await start()).status).toBe(422);
		expect((await start()).status).toBe(502);
	});
});

describe("unlinking", () => {
	it("deletes the sign-in, ends the token and stops what waits", async () => {
		const setup = routeSetup();
		const { id } = await saveMastodon(setup);
		const { row } = await saveJob(setup);
		row.accountKey = `mastodon:${MASTODON}:42`;
		const answer = await setup.ask("DELETE", `/accounts/${id}`);
		expect(await answer.json()).toMatchObject({
			links: { accounts: [], recent: [{ status: "failed" }] },
			revoked: true,
		});
		expect(setup.memory.accounts).toHaveLength(0);
		expect(setup.networks.tokens.size).toBe(0);
	});

	it("does not touch somebody else's account", async () => {
		const setup = routeSetup();
		const { id } = await saveMastodon(setup, "grace");
		for (const path of [id, NOBODY, "not-an-id"]) {
			expect((await setup.ask("DELETE", `/accounts/${path}`)).status).toBe(404);
		}
		expect(setup.memory.accounts).toHaveLength(1);
		expect(setup.networks.tokens.size).toBe(1);
	});
});

describe("copies", () => {
	it("queues a failed copy again and starts sending", async () => {
		const setup = routeSetup();
		const { id, row } = await saveJob(setup);
		row.status = "failed";
		const answer = await setup.ask("POST", `/copies/${id}/retry`);
		expect(await answer.json()).toMatchObject({
			recent: [{ status: "queued" }],
		});
		expect(setup.kick).toHaveBeenCalledTimes(1);
	});

	it("never queues a copy that went or is on its way", async () => {
		const setup = routeSetup();
		const { id, row } = await saveJob(setup);
		for (const status of ["queued", "sending", "sent"]) {
			row.status = status;
			const answer = await setup.ask("POST", `/copies/${id}/retry`);
			expect(answer.status).toBe(404);
			expect(row.status).toBe(status);
		}
		expect(setup.kick).not.toHaveBeenCalled();
	});

	it("marks only a copy with an unknown end as there", async () => {
		const setup = routeSetup();
		const { id, row } = await saveJob(setup);
		row.status = "failed";
		expect((await setup.ask("POST", `/copies/${id}/sent`)).status).toBe(404);
		row.status = "unknown";
		const answer = await setup.ask("POST", `/copies/${id}/sent`);
		expect(await answer.json()).toMatchObject({ recent: [{ status: "sent" }] });
	});

	it("does not touch somebody else's copy", async () => {
		const setup = routeSetup();
		const { id, row } = await saveJob(setup, "grace");
		row.status = "unknown";
		for (const end of ["retry", "sent"]) {
			expect((await setup.ask("POST", `/copies/${id}/${end}`)).status).toBe(
				404
			);
		}
		expect(row.status).toBe("unknown");
		expect(setup.kick).not.toHaveBeenCalled();
	});
});
