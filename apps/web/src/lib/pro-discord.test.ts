import { afterEach, describe, expect, it } from "bun:test";
import type { MyProDiscord } from "@updatenight/types/pro-discord";
import {
	loadMyProDiscord,
	proDiscordText,
	readMyProDiscord,
	showsProDiscord,
	startProDiscordJoin,
} from "./pro-discord";

const JOINED: MyProDiscord = {
	endsAt: null,
	name: "Ada",
	pro: true,
	reason: null,
	state: "joined",
	url: "https://discord.com/channels/222222222222222222",
};
const NONE: MyProDiscord = { ...JOINED, name: null, state: "none", url: null };

describe("readMyProDiscord", () => {
	it("reads a place", () => {
		expect(readMyProDiscord(JOINED)).toEqual(JOINED);
		expect(readMyProDiscord(NONE)).toEqual(NONE);
	});

	it("refuses an answer in another shape and a link that is not Discord's", () => {
		expect(readMyProDiscord(null)).toBeNull();
		expect(readMyProDiscord({ ...JOINED, state: "elsewhere" })).toBeNull();
		expect(readMyProDiscord({ ...JOINED, pro: "yes" })).toBeNull();
		expect(
			readMyProDiscord({ ...JOINED, url: "https://evil.example/x" })?.url
		).toBeNull();
		expect(readMyProDiscord({ ...JOINED, reason: "new" })?.reason).toBeNull();
	});
});

describe("proDiscordText", () => {
	it("offers Join, says who joined, and offers Retry after a failure", () => {
		expect(proDiscordText(NONE).action).toBe("Join");
		expect(proDiscordText(JOINED)).toEqual({
			action: null,
			failed: false,
			message: "Ada is in the server.",
		});
		const taken = proDiscordText({
			...NONE,
			reason: "discord_taken",
			state: "failed",
		});
		expect(taken.action).toBe("Retry");
		expect(taken.failed).toBe(true);
		expect(taken.message).toContain("another member");
	});

	it("waits quietly while joining, and says so when Discord does not answer", () => {
		const joining = { ...NONE, name: "Ada", state: "joining" as const };
		expect(proDiscordText(joining)).toMatchObject({
			action: null,
			failed: false,
		});
		expect(
			proDiscordText({ ...joining, reason: "discord_busy" })
		).toMatchObject({ action: "Retry", failed: true });
	});

	it("names the day the place ends once Pro has ended", () => {
		expect(
			proDiscordText({ ...JOINED, endsAt: "2027-01-05T10:00:00.000Z" }).message
		).toBe("Pro has ended. Ada stays in the server until January 5, 2027.");
	});
});

describe("showsProDiscord", () => {
	it("is for Pro members and for a place that still runs", () => {
		expect(showsProDiscord(NONE)).toBe(true);
		expect(showsProDiscord({ ...NONE, pro: false })).toBe(false);
		expect(showsProDiscord({ ...NONE, pro: false, state: "ended" })).toBe(
			false
		);
		expect(showsProDiscord({ ...JOINED, pro: false })).toBe(true);
	});
});

describe("the calls", () => {
	const realFetch = globalThis.fetch;
	afterEach(() => {
		globalThis.fetch = realFetch;
	});
	function answer(status: number, body: unknown = {}) {
		globalThis.fetch = (() =>
			Promise.resolve(
				new Response(JSON.stringify(body), { status })
			)) as unknown as typeof fetch;
	}

	it("tells the group switched off apart from a failed read", async () => {
		answer(404);
		expect(await loadMyProDiscord()).toBe("off");
		answer(500);
		expect(await loadMyProDiscord()).toBeNull();
		answer(200, JOINED);
		expect(await loadMyProDiscord()).toEqual(JOINED);
	});

	it("goes to Discord's sign-in page only", async () => {
		const url = "https://discord.com/oauth2/authorize?client_id=1";
		answer(200, { url });
		expect(await startProDiscordJoin()).toEqual({ url });
		answer(200, { url: "https://evil.example/oauth2/authorize?" });
		expect(await startProDiscordJoin()).toHaveProperty("error");
	});

	it("says why a join was refused", async () => {
		answer(429);
		expect(await startProDiscordJoin()).toEqual({
			error: "Too many tries. Please wait an hour and try again.",
		});
		answer(403);
		expect(await startProDiscordJoin()).toEqual({
			error: "The Discord group is part of Pro.",
		});
	});
});
