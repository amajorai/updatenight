import { describe, expect, it } from "bun:test";
import {
	CONFIG,
	DISCORD_ADA,
	GUILD,
	ROLE,
} from "../../../test-fixtures/pro-discord.ts";
import {
	authorizeUrl,
	createDiscordGroup,
	DiscordError,
	finalReason,
} from "./discord.ts";

interface Sent {
	body: unknown;
	headers: Headers;
	method: string;
	url: string;
}

/** Discord with fixed answers, one per call, in order. */
function answering(...answers: { body?: unknown; status: number }[]) {
	const sent: Sent[] = [];
	const fetchImpl = ((url: string, init: RequestInit = {}) => {
		sent.push({
			body: init.body,
			headers: new Headers(init.headers),
			method: init.method ?? "GET",
			url,
		});
		const { body, status } = answers[sent.length - 1] ?? { status: 500 };
		return Promise.resolve(
			new Response(body === undefined ? null : JSON.stringify(body), { status })
		);
	}) as unknown as typeof fetch;
	return { group: createDiscordGroup(CONFIG, fetchImpl), sent };
}

const MEMBER = {
	joined_at: "2027-01-01T00:00:00.123000+00:00",
	roles: [ROLE],
};
const MEMBER_URL = `https://discord.com/api/v10/guilds/${GUILD}/members/${DISCORD_ADA}`;
const ADD = {
	accessToken: "member-token",
	guildId: GUILD,
	roleId: ROLE,
	userId: DISCORD_ADA,
};

describe("the sign-in page", () => {
	it("asks for the name and the right to add the account, nothing more", () => {
		const url = new URL(authorizeUrl(CONFIG, "state-1"));
		expect(url.origin + url.pathname).toBe(
			"https://discord.com/oauth2/authorize"
		);
		expect(Object.fromEntries(url.searchParams)).toEqual({
			client_id: CONFIG.clientId,
			prompt: "consent",
			redirect_uri: "https://updatenight.example/api/pro-discord/callback",
			response_type: "code",
			scope: "identify guilds.join",
			state: "state-1",
		});
	});
});

describe("signing in", () => {
	const TOKEN = {
		access_token: "member-token",
		expires_in: 604_800,
		scope: "guilds.join identify",
	};

	it("reads who signed in", async () => {
		const { group, sent } = answering(
			{ body: TOKEN, status: 200 },
			{
				body: { global_name: null, id: DISCORD_ADA, username: "ada" },
				status: 200,
			}
		);
		expect(await group.signIn("code-1")).toMatchObject({
			accessToken: "member-token",
			id: DISCORD_ADA,
			name: "ada",
		});
		expect(String(sent[0]?.body)).toContain("code=code-1");
		expect(sent[1]?.headers.get("authorization")).toBe("Bearer member-token");
	});

	it("refuses a sign-in without the right to add the account", async () => {
		const { group } = answering({
			body: { ...TOKEN, scope: "identify" },
			status: 200,
		});
		await expect(group.signIn("code-1")).rejects.toBeInstanceOf(DiscordError);
	});
});

describe("the server's members", () => {
	it("adds an account with the role", async () => {
		const { group, sent } = answering({ body: MEMBER, status: 201 });
		expect(await group.add(ADD)).toEqual({
			joinedAt: new Date("2027-01-01T00:00:00.123Z"),
			roles: [ROLE],
		});
		expect(sent[0]).toMatchObject({ method: "PUT", url: MEMBER_URL });
		expect(JSON.parse(String(sent[0]?.body))).toEqual({
			access_token: "member-token",
			roles: [ROLE],
		});
		expect(sent[0]?.headers.get("authorization")).toBe("Bot bot-token");
	});

	it("tells an account that is in already", async () => {
		const { group } = answering({ status: 204 });
		expect(await group.add(ADD)).toBeNull();
	});

	it("tells an account that is not there from a failure", async () => {
		const gone = answering({ body: { code: 10_007 }, status: 404 });
		expect(await gone.group.member(GUILD, DISCORD_ADA)).toBeNull();
		// An unknown server must not read as "the member left".
		const lost = answering({ body: { code: 10_004 }, status: 404 });
		await expect(lost.group.member(GUILD, DISCORD_ADA)).rejects.toBeInstanceOf(
			DiscordError
		);
	});

	it("counts a removal of somebody who left as done", async () => {
		const { group, sent } = answering(
			{ status: 204 },
			{ body: { code: 10_007 }, status: 404 },
			{ body: { code: 50_013 }, status: 403 }
		);
		await group.kick(GUILD, DISCORD_ADA);
		await group.removeRole(GUILD, DISCORD_ADA, ROLE);
		expect(sent.map((call) => `${call.method} ${call.url}`)).toEqual([
			`DELETE ${MEMBER_URL}`,
			`DELETE ${MEMBER_URL}/roles/${ROLE}`,
		]);
		await expect(group.kick(GUILD, DISCORD_ADA)).rejects.toThrow("403");
	});
});

describe("finalReason", () => {
	it("is there only for what the member has to fix", () => {
		expect(finalReason(new DiscordError(403, 40_007))).toBe("banned");
		expect(finalReason(new DiscordError(403, 50_013))).toBeNull();
		expect(finalReason(new DiscordError(503))).toBeNull();
		expect(finalReason(new Error("timed out"))).toBeNull();
	});
});
