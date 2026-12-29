import { describe, expect, it, mock } from "bun:test";
import type { MyProDiscord } from "@updatenight/types/pro-discord";
import { Hono } from "hono";
import {
	CONFIG,
	DISCORD_ADA,
	DISCORD_BOB,
	DISCORD_DOWN,
	GUILD,
	PRO,
	proDiscordWorld,
	ROLE,
} from "../../test-fixtures/pro-discord.ts";
import { DiscordError } from "../lib/pro-discord/discord.ts";
import {
	END_HOLD_MS,
	RECHECK_MS,
	retryDelayMs,
	runDueSeats,
} from "../lib/pro-discord/job.ts";
import { PublicWriteLimitError } from "../lib/public-writes.ts";
import type { AppEnv } from "../types.ts";
import { createProDiscordRoutes } from "./pro-discord.ts";

const CARD = "https://updatenight.example/account#pro-discord";

function setup({ on = true } = {}) {
	const world = proDiscordWorld();
	world.plans.set("ada", PRO);
	world.plans.set("bob", PRO);
	const admit = mock((_userId: string) => Promise.resolve());
	let states = 0;
	const app = new Hono<AppEnv>();
	app.use("*", async (c, next) => {
		const user = c.req.header("x-test-user");
		c.set(
			"user",
			user ? ({ email: "", id: user } as AppEnv["Variables"]["user"]) : null
		);
		c.set("session", null);
		await next();
	});
	app.route(
		"/pro-discord",
		createProDiscordRoutes({
			admit,
			config: () => (on ? CONFIG : null),
			job: () => world.job,
			newState: () => String(++states).padStart(43, "x"),
		})
	);
	const as = (user: string | null): Record<string, string> =>
		user ? { "x-test-user": user } : {};
	const join = (user: string | null, headers: Record<string, string> = {}) =>
		app.request("/pro-discord/join", {
			headers: { ...as(user), ...headers },
			method: "POST",
		});
	const callback = (user: string | null, query: Record<string, string>) =>
		app.request(`/pro-discord/callback?${new URLSearchParams(query)}`, {
			headers: as(user),
		});
	const me = (user: string | null) =>
		app.request("/pro-discord/me", { headers: as(user) });
	const mine = async (user: string) =>
		(await (await me(user)).json()) as MyProDiscord;
	/** Presses Join and gives back the state Discord would return. */
	const startJoin = async (user: string) => {
		const { url } = (await (await join(user)).json()) as { url: string };
		return new URL(url).searchParams.get("state") ?? "";
	};
	/** The whole way: Join, sign in at Discord, back on the site. */
	const signIn = async (user: string) =>
		callback(user, { code: "code", state: await startJoin(user) });
	return { ...world, admit, callback, join, me, mine, signIn, startJoin };
}

describe("who may use the group", () => {
	it("is a 404 everywhere while the group is off", async () => {
		const t = setup({ on: false });
		const answers = await Promise.all([
			t.me("ada"),
			t.join("ada"),
			t.callback("ada", { code: "code", state: "x".repeat(43) }),
		]);
		expect(answers.map((res) => res.status)).toEqual([404, 404, 404]);
	});

	it("needs an account", async () => {
		const t = setup();
		expect((await t.me(null)).status).toBe(401);
		expect((await t.join(null)).status).toBe(401);
		const back = await t.callback(null, { code: "code", state: "s" });
		expect(back.headers.get("location")).toBe(
			"https://updatenight.example/login?redirect=%2Faccount"
		);
		expect(t.seats.size).toBe(0);
	});

	it("needs Pro", async () => {
		const t = setup();
		t.plans.delete("ada");
		const res = await t.join("ada");
		expect(res.status).toBe(403);
		expect(await res.json()).toMatchObject({ reason: "pro_only" });
		expect(await t.mine("ada")).toMatchObject({ pro: false, state: "none" });
	});

	it("refuses a join that another site sends", async () => {
		const t = setup();
		const res = await t.join("ada", {
			cookie: "a=b",
			origin: "https://evil.example",
		});
		expect(res.status).toBe(403);
		expect(t.admit).not.toHaveBeenCalled();
	});

	it("limits how often a member may start", async () => {
		const t = setup();
		t.admit.mockImplementation(() =>
			Promise.reject(new PublicWriteLimitError())
		);
		expect((await t.join("ada")).status).toBe(429);
		expect(t.seats.size).toBe(0);
	});
});

describe("joining", () => {
	it("adds the member's Discord account and shows the way in", async () => {
		const t = setup();
		const back = await t.signIn("ada");
		expect(back.status).toBe(302);
		expect(back.headers.get("location")).toBe(CARD);
		expect(back.headers.get("cache-control")).toBe("no-store");
		expect(t.discord.members.get(DISCORD_ADA)?.roles).toEqual([ROLE]);
		expect(await t.mine("ada")).toEqual({
			endsAt: null,
			name: "Ada",
			pro: true,
			reason: null,
			state: "joined",
			url: `https://discord.com/channels/${GUILD}`,
		});
		expect((await t.join("ada")).status).toBe(409);
	});

	it("never answers with the account id or the token", async () => {
		const t = setup();
		t.discord.state.failure = DISCORD_DOWN;
		await t.signIn("ada");
		// The token is still saved for the next try, and only sealed.
		const seat = t.seats.get("ada");
		expect(seat?.sealedToken).toBeDefined();
		expect(seat?.sealedToken).not.toContain("member-access-token");
		const text = await (await t.me("ada")).text();
		expect(text).not.toContain(DISCORD_ADA);
		expect(text).not.toContain("oken");
	});

	it("is finished by the job when Discord is down", async () => {
		const t = setup();
		t.discord.state.failure = DISCORD_DOWN;
		await t.signIn("ada");
		expect(await t.mine("ada")).toMatchObject({
			reason: "discord_busy",
			state: "joining",
		});
		t.discord.state.failure = null;
		t.later(retryDelayMs(1));
		await runDueSeats(t.job);
		expect(await t.mine("ada")).toMatchObject({
			reason: null,
			state: "joined",
		});
	});

	it("says what went wrong at Discord's sign-in", async () => {
		const t = setup();
		const state = await t.startJoin("ada");
		await t.callback("ada", { error: "access_denied", state });
		expect(await t.mine("ada")).toMatchObject({
			reason: "cancelled",
			state: "failed",
		});
		t.discord.state.signIn = new DiscordError(400);
		await t.signIn("ada");
		expect((await t.mine("ada")).reason).toBe("sign_in_again");
		t.discord.state.signIn = DISCORD_DOWN;
		await t.signIn("ada");
		expect((await t.mine("ada")).reason).toBe("discord_busy");
		expect(t.discord.calls).toEqual([]);
	});

	it("takes a sign-in once, in time, and only from who started it", async () => {
		const t = setup();
		const state = await t.startJoin("ada");
		await t.callback("bob", { code: "code", state });
		expect(t.discord.calls).toEqual([]);

		t.later(11 * 60 * 1000);
		await t.callback("ada", { code: "code", state });
		expect(t.discord.calls).toEqual([]);
		expect((await t.mine("ada")).reason).toBe("sign_in_again");

		const fresh = await t.startJoin("ada");
		await t.callback("ada", { code: "code", state: fresh });
		await t.callback("ada", { code: "code", state: fresh });
		expect(t.discord.calls).toEqual([`add ${DISCORD_ADA}`]);
		expect((await t.mine("ada")).state).toBe("joined");
	});

	it("adds nobody whose Pro ended during the sign-in", async () => {
		const t = setup();
		const state = await t.startJoin("ada");
		t.plans.delete("ada");
		await t.callback("ada", { code: "code", state });
		expect(t.discord.calls).toEqual([]);
	});
});

describe("one place each", () => {
	it("refuses a Discord account that serves another member", async () => {
		const t = setup();
		await t.signIn("ada");
		await t.signIn("bob");
		expect(await t.mine("bob")).toMatchObject({
			name: null,
			reason: "discord_taken",
			state: "failed",
		});
		expect((await t.mine("ada")).state).toBe("joined");
		expect(t.discord.calls).toEqual([`add ${DISCORD_ADA}`]);
	});

	it("takes the place back from the first account of a member", async () => {
		const t = setup();
		// The first try added the account, but its answer never arrived.
		const add = t.job.group.add;
		t.job.group.add = async (input) => {
			await add(input);
			throw new Error("The operation timed out");
		};
		await t.signIn("ada");
		expect(t.discord.members.has(DISCORD_ADA)).toBe(true);
		t.job.group.add = add;
		t.discord.state.signIn = {
			accessToken: "other-token",
			expiresAt: new Date("2100-01-01T00:00:00Z"),
			id: DISCORD_BOB,
			name: "Ada two",
		};
		await t.signIn("ada");
		expect([...t.discord.members.keys()]).toEqual([DISCORD_BOB]);
		expect(await t.mine("ada")).toMatchObject({
			name: "Ada two",
			state: "joined",
		});
	});

	it("frees the account after Pro ended, and lets the member back later", async () => {
		const t = setup();
		await t.signIn("ada");
		t.plans.delete("ada");
		t.later(RECHECK_MS);
		await runDueSeats(t.job);
		const endsAt = new Date(t.clock.now.getTime() + END_HOLD_MS);
		expect(await t.mine("ada")).toMatchObject({
			endsAt: endsAt.toISOString(),
			state: "joined",
		});
		t.later(END_HOLD_MS);
		await runDueSeats(t.job);
		expect(await t.mine("ada")).toMatchObject({ name: null, state: "ended" });
		expect(t.discord.members.size).toBe(0);
		t.plans.set("ada", PRO);
		await t.signIn("ada");
		expect((await t.mine("ada")).state).toBe("joined");
	});
});

describe("opening the card", () => {
	it("has an old place looked at again, so a member who left can rejoin", async () => {
		const t = setup();
		await t.signIn("ada");
		t.discord.members.delete(DISCORD_ADA);
		t.later(10 * 60 * 1000);
		expect((await t.mine("ada")).state).toBe("joined");
		await runDueSeats(t.job);
		expect((await t.mine("ada")).state).toBe("left");
		await t.signIn("ada");
		expect(t.discord.members.has(DISCORD_ADA)).toBe(true);
	});
});
