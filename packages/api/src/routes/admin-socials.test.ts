import { beforeEach, describe, expect, it } from "bun:test";
import {
	type MemorySocialTregStore,
	memorySocialTregStore,
} from "@updatenight/db/social-treg-memory-store";
import { appWithViewer, type Viewer } from "../../test-fixtures/test-app.ts";
import {
	type FakeTreg,
	fakeTreg,
	GOOD_TREG_KEY,
} from "../../test-fixtures/treg-fake.ts";
import type { TregSettings } from "../lib/treg/auth.ts";

process.env.CORS_ORIGIN ??= "http://localhost:3001";
const WEB_ORIGIN = process.env.CORS_ORIGIN ?? "http://localhost:3001";

const { createAdminSocials, SOCIALS_OFF } = await import("./admin-socials.ts");

const ADMIN = "64f0c0ffee0ddba11c0ffee2";
const ACCOUNT_ID = /^[A-Za-z0-9_-]{1,80}$/;
const ON: TregSettings = { TREG_TOKEN_ENCRYPTION_KEY: "e".repeat(48) };

let settings: TregSettings = {};
let viewer: Viewer = null;
let store: MemorySocialTregStore = memorySocialTregStore();
let treg: FakeTreg = fakeTreg();

const app = appWithViewer(
	"/admin/socials",
	createAdminSocials({
		clientFor: () => treg.client,
		settings: () => Promise.resolve(settings),
		store: () => Promise.resolve(store),
	}),
	() => viewer
);

const call = (method: string, path: string, body?: unknown) =>
	app.request(`/admin/socials${path}`, {
		method,
		headers: { "content-type": "application/json", origin: WEB_ORIGIN },
		...(body === undefined ? {} : { body: JSON.stringify(body) }),
	});

const X_ACCOUNT = {
	platform: "x",
	label: "Update Night on X",
	handle: "@updatenight",
	resourceRef: "",
	tregConnectionId: null,
	enabled: true,
	defaultSuffix: "#buildinpublic",
	maxLength: 280,
};

async function signIn(): Promise<void> {
	const saved = await call("POST", "/auth/token", { token: GOOD_TREG_KEY });
	expect(saved.status).toBe(200);
}

async function addAccount(body: Record<string, unknown>): Promise<string> {
	const created = await call("POST", "/accounts", body);
	expect(created.status).toBe(201);
	return ((await created.json()) as { account: { id: string } }).account.id;
}

beforeEach(() => {
	settings = { ...ON };
	viewer = { id: ADMIN, email: "ops@example.com", role: "admin" };
	store = memorySocialTregStore();
	treg = fakeTreg();
});

describe("admin socials switch", () => {
	it("answers 404 to everybody until the encryption key is set", async () => {
		for (const off of [{}, { TREG_TOKEN_ENCRYPTION_KEY: "too-short" }]) {
			settings = off;
			for (const who of [viewer, null]) {
				viewer = who;
				for (const [method, path] of [
					["GET", ""],
					["POST", "/auth/token"],
					["POST", "/post"],
					["DELETE", "/accounts/abc"],
				] as const) {
					const answer = await call(method, path, {});
					expect(answer.status).toBe(404);
					expect(await answer.json()).toEqual(SOCIALS_OFF);
				}
			}
		}
	});

	it("needs an admin once on", async () => {
		viewer = null;
		expect((await call("GET", "")).status).toBe(401);
		viewer = { id: ADMIN, email: "a@example.com", role: "user" };
		expect((await call("GET", "")).status).toBe(403);
		expect((await call("POST", "/auth/token", { token: "x" })).status).toBe(
			403
		);
	});
});

describe("admin socials sign-in", () => {
	it("shows a server that is not signed in", async () => {
		const answer = await call("GET", "");
		expect(answer.status).toBe(200);
		expect(await answer.json()).toMatchObject({
			connected: false,
			tokenSource: "none",
			baseUrl: "https://treg.to",
			accounts: [],
			connections: [],
			dispatches: [],
			orgs: [],
		});
	});

	it("stores a pasted key sealed and shows only its hint", async () => {
		await signIn();
		const saved = store.peek();
		expect(saved?.encryptedToken?.startsWith("v1:")).toBe(true);
		expect(JSON.stringify(saved)).not.toContain(GOOD_TREG_KEY);
		const status = await (await call("GET", "")).json();
		expect(status).toMatchObject({
			connected: true,
			tokenSource: "db",
			tokenHint: "••••0001",
			orgSlug: "un",
			orgName: "Update Night",
			accountEmail: "ops@example.com",
		});
		expect(JSON.stringify(status)).not.toContain(GOOD_TREG_KEY);
		expect(store.audits.map((a) => a.action)).toContain(
			"admin_socials.treg_connect"
		);
	});

	it("refuses a key Treg does not accept or a team it does not have", async () => {
		const bad = await call("POST", "/auth/token", { token: "wrong-key-123" });
		expect(bad.status).toBe(400);
		expect(await bad.json()).toEqual({
			error: "Treg did not accept that key.",
		});
		const team = await call("POST", "/auth/token", {
			token: GOOD_TREG_KEY,
			orgSlug: "other",
		});
		expect(team.status).toBe(400);
		expect(store.peek()).toBeNull();
	});

	it("signs in by approval on Treg's site", async () => {
		const started = await call("POST", "/auth/pairing/start", {});
		expect(await started.json()).toEqual({
			code: "ABCD-1234",
			loginId: "login-1",
			url: "https://treg.to/login?cli=login-1",
		});
		const pending = await call("POST", "/auth/pairing/complete", {
			loginId: "login-1",
		});
		expect(await pending.json()).toEqual({ status: "pending" });
		viewer = {
			id: "64f0c0ffee0ddba11c0ffee3",
			email: "b@x.com",
			role: "admin",
		};
		const other = await call("POST", "/auth/pairing/complete", {
			loginId: "login-1",
		});
		expect(await other.json()).toEqual({ status: "expired" });
		viewer = { id: ADMIN, email: "ops@example.com", role: "admin" };
		treg.pairing = "approved";
		const done = await call("POST", "/auth/pairing/complete", {
			loginId: "login-1",
		});
		expect(await done.json()).toEqual({ status: "approved" });
		expect(store.peek()?.encryptedToken).toBeTruthy();
		const again = await call("POST", "/auth/pairing/complete", {
			loginId: "login-1",
		});
		expect(await again.json()).toEqual({ status: "expired" });
	});

	it("signs in with a code by email", async () => {
		expect(
			(await call("POST", "/auth/email/start", { email: "nope" })).status
		).toBe(400);
		const sent = await call("POST", "/auth/email/start", {
			email: "ops@example.com",
		});
		expect(sent.status).toBe(200);
		const wrong = await call("POST", "/auth/email/verify", {
			email: "ops@example.com",
			code: "000000",
		});
		expect(await wrong.json()).toEqual({ error: "That code did not work." });
		const right = await call("POST", "/auth/email/verify", {
			email: "ops@example.com",
			code: "123456",
		});
		expect(right.status).toBe(200);
		expect(store.peek()?.accountEmail).toBe("ops@example.com");
	});

	it("changes the team and signs out", async () => {
		treg.orgs = [
			{ slug: "un", name: "Update Night" },
			{ slug: "lab", name: "Lab" },
		];
		await signIn();
		expect((await call("PATCH", "/org", { orgSlug: "nope" })).status).toBe(400);
		expect((await call("PATCH", "/org", { orgSlug: "lab" })).status).toBe(200);
		expect(store.peek()?.orgSlug).toBe("lab");
		expect((await call("DELETE", "/auth")).status).toBe(200);
		expect(store.peek()?.encryptedToken).toBeNull();
		expect((await (await call("GET", "")).json()).connected).toBe(false);
	});

	it("uses TREG_TOKEN when nothing is saved and says when a saved key does not open", async () => {
		settings = { ...ON, TREG_TOKEN: GOOD_TREG_KEY };
		const status = await (await call("GET", "")).json();
		expect(status).toMatchObject({ connected: true, tokenSource: "env" });
		settings = { ...ON };
		await signIn();
		settings = { TREG_TOKEN_ENCRYPTION_KEY: "f".repeat(48) };
		const broken = await (await call("GET", "")).json();
		expect(broken.connected).toBe(false);
		expect(broken.connectionsError).toContain("Sign in again");
	});

	it("opens Treg's page to link an account", async () => {
		expect((await call("POST", "/oauth/start", { platform: "x" })).status).toBe(
			400
		);
		await signIn();
		const link = await call("POST", "/oauth/start", { platform: "x" });
		expect(await link.json()).toEqual({
			consentUrl: "https://treg.to/oauth/consent?provider=x",
			state: "state-1",
		});
	});
});

describe("admin socials accounts and posts", () => {
	it("adds, changes and removes accounts", async () => {
		const id = await addAccount(X_ACCOUNT);
		expect(id).toMatch(ACCOUNT_ID);
		const changed = await call("PATCH", `/accounts/${id}`, {
			...X_ACCOUNT,
			label: "X main",
		});
		expect(changed.status).toBe(200);
		expect(store.peek()?.accounts[0]?.label).toBe("X main");
		expect((await call("PATCH", "/accounts/missing", X_ACCOUNT)).status).toBe(
			404
		);
		expect(
			(await call("POST", "/accounts", { ...X_ACCOUNT, platform: "myspace" }))
				.status
		).toBe(400);
		const noAuthor = await call("POST", "/accounts", {
			...X_ACCOUNT,
			platform: "linkedin",
		});
		expect(noAuthor.status).toBe(400);
		expect((await call("DELETE", `/accounts/${id}`)).status).toBe(200);
		expect((await call("DELETE", `/accounts/${id}`)).status).toBe(404);
		expect(store.peek()?.accounts).toEqual([]);
	});

	it("posts to the chosen accounts and records each result", async () => {
		await signIn();
		treg.connections = [
			{
				id: 7,
				provider: "linkedin",
				name: "LinkedIn",
				status: "active",
				expiresAt: null,
				resourceName: "Update Night",
				resourceRef: "urn:li:person:abc",
			},
		];
		treg.reply["x.x.post.create"] = () => ({
			status: 201,
			data: { data: { id: "1800", text: "hi" } },
		});
		treg.reply["linkedin.linkedin.user.post.create"] = () => ({
			status: 403,
			data: { message: "Not enough permissions" },
		});
		const xId = await addAccount(X_ACCOUNT);
		const liId = await addAccount({
			...X_ACCOUNT,
			platform: "linkedin",
			label: "LinkedIn",
			tregConnectionId: 7,
			maxLength: 3000,
		});
		const offId = await addAccount({ ...X_ACCOUNT, enabled: false });
		const answer = await call("POST", "/post", {
			text: "We shipped (a thing)",
			accountIds: [xId, liId, offId],
			linkUrl: "https://updatenight.com/news/1",
			mediaUrl: "",
		});
		expect(answer.status).toBe(200);
		const { dispatch } = await answer.json();
		expect(dispatch.results).toHaveLength(2);
		expect(dispatch.results[0]).toMatchObject({
			accountId: xId,
			status: "sent",
			externalUrl: "https://x.com/updatenight/status/1800",
		});
		expect(dispatch.results[1]).toMatchObject({
			accountId: liId,
			status: "failed",
			error: "Not enough permissions",
		});
		const xCall = treg.calls.find((c) => c.endpointId === "x.x.post.create");
		expect(xCall?.body).toEqual({
			text: "We shipped (a thing)\n\n#buildinpublic\nhttps://updatenight.com/news/1",
		});
		const liCall = treg.calls.find((c) => c.endpointId.startsWith("linkedin"));
		expect(liCall?.body?.author).toBe("urn:li:person:abc");
		const status = await (await call("GET", "")).json();
		expect(status.dispatches[0].id).toBe(dispatch.id);
		expect(store.audits.map((a) => a.action)).toContain("admin_socials.post");
	});

	it("refuses a post it cannot send", async () => {
		const id = await addAccount(X_ACCOUNT);
		const signedOut = await call("POST", "/post", {
			text: "hi",
			accountIds: [id],
		});
		expect(signedOut.status).toBe(400);
		await signIn();
		const badLink = await call("POST", "/post", {
			text: "hi",
			accountIds: [id],
			linkUrl: "http://example.com",
		});
		expect(await badLink.json()).toEqual({
			error: "The link must be an https link.",
		});
		const none = await call("POST", "/post", {
			text: "hi",
			accountIds: ["missing"],
		});
		expect(none.status).toBe(400);
		expect(
			(await call("POST", "/post", { text: "", accountIds: [id] })).status
		).toBe(400);
		expect(treg.calls).toEqual([]);
	});
});
