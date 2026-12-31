import { beforeEach, describe, expect, it, mock } from "bun:test";
import type {
	ConversationDetail,
	ConversationList,
	SentMessage,
	UnreadMessages,
} from "@updatenight/types";
import {
	ADA,
	BOB,
	CLEO,
	clientIdOf,
	messageWorld,
	signedIn,
} from "../../test-fixtures/message-world.ts";
import {
	appWithViewer,
	jsonInit,
	signedInGuards,
	type Viewer,
} from "../../test-fixtures/test-app.ts";

const world = messageWorld();
let viewer: Viewer = null;
let session: unknown = null;
let enabled = true;
let over: string[] = [];

mock.module("@updatenight/db", () => world.db);
mock.module("../middleware/guards.ts", () => signedInGuards(() => viewer));

const { createMessageRoutes } = await import("./messages.ts");

const app = appWithViewer(
	"/messages",
	createMessageRoutes({
		enabled: () => enabled,
		overLimit: async (kind) => over.includes(kind),
	}),
	() => viewer,
	() => session
);

const NOBODYS_ID = "66db0000000000000000ffff";
const NOT_FOUND = { error: "Not found" };
let sequence = 0;

const call = (
	as: string | null,
	method: string,
	path: string,
	body?: unknown
) => {
	viewer = as ? signedIn(as) : null;
	return app.request(`/messages${path}`, jsonInit(method, body));
};
const read = async <T>(as: string, path: string) =>
	(await (await call(as, "GET", path)).json()) as T;
const start = (as: string, handle: string, body: string, id?: number) => {
	sequence += 1;
	return call(as, "POST", "/conversations", {
		body,
		clientId: clientIdOf(id ?? sequence),
		handle,
	});
};
const write = (as: string, conversation: string, body: string, id?: number) => {
	sequence += 1;
	return call(as, "POST", `/conversations/${conversation}/messages`, {
		body,
		clientId: clientIdOf(id ?? sequence),
	});
};
const detail = (as: string, id: string) =>
	read<ConversationDetail>(as, `/conversations/${id}`);
const list = (as: string, box = "messages") =>
	read<ConversationList>(as, `/conversations?box=${box}`);

/** Ada writes to Bob, who does not follow her: a request. */
async function request(): Promise<SentMessage> {
	return (await (await start(ADA, "bob", "Hello Bob")).json()) as SentMessage;
}

/** Cleo writes to Bob, who follows her: a conversation at once. */
async function openConversation(): Promise<SentMessage> {
	return (await (await start(CLEO, "bob", "Hi Bob")).json()) as SentMessage;
}

beforeEach(() => {
	world.reset();
	enabled = true;
	session = null;
	over = [];
	sequence = 100;
});

describe("who gets an answer", () => {
	it("answers 404 on every route while the switch is off", async () => {
		const { conversationId: id } = await openConversation();
		enabled = false;
		for (const [method, path] of [
			["GET", "/unread"],
			["GET", "/settings"],
			["GET", "/with/bob"],
			["GET", "/conversations"],
			["GET", `/conversations/${id}`],
			["DELETE", `/conversations/${id}`],
		] as const) {
			expect((await call(CLEO, method, path)).status).toBe(404);
			expect((await call(null, method, path)).status).toBe(404);
		}
	});

	it("asks a visitor to sign in", async () => {
		for (const [method, path] of [
			["GET", "/unread"],
			["GET", "/conversations"],
			["GET", `/conversations/${NOBODYS_ID}`],
			["PUT", `/conversations/${NOBODYS_ID}/block`],
		] as const) {
			expect((await call(null, method, path)).status).toBe(401);
		}
	});

	it("answers nobody who is signed in as somebody else", async () => {
		const { conversationId: id } = await openConversation();
		session = { session: { impersonatedBy: "an-admin" }, user: { id: BOB } };
		for (const [method, path] of [
			["GET", "/unread"],
			["GET", "/settings"],
			["GET", "/conversations"],
			["GET", `/conversations/${id}`],
			["DELETE", `/conversations/${id}`],
		] as const) {
			expect((await call(BOB, method, path)).status).toBe(403);
		}
		expect((await write(BOB, id, "Not from Bob")).status).toBe(403);
		expect(world.db.DirectMessage.rows).toHaveLength(1);

		session = { session: { id: "own" }, user: { id: BOB } };
		expect((await call(BOB, "GET", `/conversations/${id}`)).status).toBe(200);
	});

	it("gives a third person the same answer as for no conversation", async () => {
		const { conversationId: id, message } = await openConversation();
		const text = { body: "Let me in", clientId: clientIdOf(1) };
		const routes: [string, string, unknown?][] = [
			["GET", ""],
			["DELETE", ""],
			["POST", "/messages", text],
			["POST", "/accept"],
			["POST", "/read", { messageId: message.id }],
			["PUT", "/block"],
			["DELETE", "/block"],
			["DELETE", `/messages/${message.id}`],
			["POST", `/messages/${message.id}/report`, { reason: "spam" }],
		];
		for (const [method, path, body] of routes) {
			for (const target of [id, NOBODYS_ID, "not-an-id"]) {
				const response = await call(
					ADA,
					method,
					`/conversations/${target}${path}`,
					body
				);
				expect(response.status).toBe(404);
				expect(await response.json()).toEqual(NOT_FOUND);
			}
		}
		expect(world.db.DirectMessage.rows).toHaveLength(1);
		expect(world.db.UserBlock.rows).toHaveLength(0);
		expect((await list(ADA)).items).toEqual([]);
	});

	it("does not reach a message through another conversation", async () => {
		const mine = await request();
		const other = await openConversation();
		const path = `/conversations/${mine.conversationId}/messages/${other.message.id}`;

		expect((await call(BOB, "DELETE", path)).status).toBe(404);
		expect(
			(await call(BOB, "POST", `${path}/report`, { reason: "spam" })).status
		).toBe(404);
	});

	it("never lets an answer be cached", async () => {
		const response = await call(ADA, "GET", "/unread");

		expect(response.headers.get("Cache-Control")).toBe("private, no-store");
	});
});

describe("two people writing to each other", () => {
	it("starts at once with somebody who follows the sender, and goes both ways", async () => {
		const { conversationId: id } = await openConversation();
		expect((await write(CLEO, id, "Are you there?")).status).toBe(201);
		expect((await write(BOB, id, "Yes")).status).toBe(201);

		const seen = await detail(BOB, id);
		expect(seen.messages.map(({ body, mine }) => [body, mine])).toEqual([
			["Hi Bob", false],
			["Are you there?", false],
			["Yes", true],
		]);
		expect(seen.person).toEqual({ handle: "cleo", image: null, name: "Cleo" });
		expect(seen.send).toBe("yes");
		expect(seen.request).toBe(false);
	});

	it("never shows an address or a user id, or the other's client ids", async () => {
		const { conversationId: id } = await openConversation();
		const text = JSON.stringify([
			await detail(BOB, id),
			await list(BOB),
			await read(BOB, "/settings"),
		]);

		expect(text).not.toContain("@example.test");
		expect(text).not.toContain(CLEO);
		expect(text).not.toContain("clientId");
	});

	it("counts what is unread until it is read", async () => {
		const { conversationId: id } = await openConversation();
		await write(CLEO, id, "Second");
		expect(await read<UnreadMessages>(BOB, "/unread")).toEqual({
			messages: 1,
			requests: 0,
		});
		expect((await list(BOB)).items[0]).toMatchObject({
			last: { mine: false, text: "Second" },
			unread: 2,
		});

		const last = (await detail(BOB, id)).messages.at(-1)?.id;
		await call(BOB, "POST", `/conversations/${id}/read`, { messageId: last });
		expect(await read<UnreadMessages>(BOB, "/unread")).toEqual({
			messages: 0,
			requests: 0,
		});
		// Nothing about it reaches the sender.
		expect(JSON.stringify(await detail(CLEO, id))).not.toContain("read");
	});

	it("stores a retry once and answers with the same message", async () => {
		const { conversationId: id } = await openConversation();
		const first = await write(CLEO, id, "Once", 7);
		const again = await write(CLEO, id, "Once", 7);

		expect([first.status, again.status]).toEqual([201, 200]);
		expect(await again.json()).toEqual(await first.json());
		expect(world.db.DirectMessage.rows).toHaveLength(2);
	});

	it("refuses an empty and a too long message without repeating it", async () => {
		const { conversationId: id } = await openConversation();
		for (const body of [" \n ", "secret".repeat(400)]) {
			const response = await write(CLEO, id, body);
			expect(response.status).toBe(400);
			expect(await response.text()).not.toContain("secret");
		}
		expect((await write(CLEO, id, "x".repeat(2000))).status).toBe(201);
	});

	it("pages back through older messages", async () => {
		const { conversationId: id } = await openConversation();
		for (let i = 0; i < 34; i++) {
			await write(CLEO, id, `Message ${i}`);
		}
		const newest = await detail(BOB, id);
		expect(newest.messages).toHaveLength(30);
		expect(newest.hasOlder).toBe(true);

		const older = await read<ConversationDetail>(
			BOB,
			`/conversations/${id}?before=${newest.messages[0]?.id}`
		);
		expect(older.messages).toHaveLength(5);
		expect(older.messages[0]?.body).toBe("Hi Bob");
		expect(older.hasOlder).toBe(false);
	});
});

describe("deleting", () => {
	it("removes a message and a conversation for one person only", async () => {
		const { conversationId: id, message } = await openConversation();
		await call(BOB, "DELETE", `/conversations/${id}/messages/${message.id}`);
		expect((await detail(BOB, id)).messages).toEqual([]);
		expect((await detail(CLEO, id)).messages).toHaveLength(1);

		await write(CLEO, id, "Another");
		await call(BOB, "DELETE", `/conversations/${id}`);
		expect((await list(BOB)).items).toEqual([]);
		expect((await list(CLEO)).items).toHaveLength(1);
		expect((await detail(CLEO, id)).messages).toHaveLength(2);
	});

	it("is read once the last unread message is deleted", async () => {
		const { conversationId: id, message } = await openConversation();
		const second = await write(CLEO, id, "Second");
		const later = ((await second.json()) as SentMessage).message;
		const unread = async () =>
			(await read<UnreadMessages>(BOB, "/unread")).messages;
		const drop = (messageId: string) =>
			call(BOB, "DELETE", `/conversations/${id}/messages/${messageId}`);

		await drop(later.id);
		expect(await unread()).toBe(1);
		await drop(message.id);
		expect(await unread()).toBe(0);

		// A read message that stays does not bring the mark back.
		await write(CLEO, id, "Third");
		const third = (await detail(BOB, id)).messages.at(-1)?.id;
		await call(BOB, "POST", `/conversations/${id}/read`, { messageId: third });
		await write(CLEO, id, "Fourth");
		expect(await unread()).toBe(1);
		await drop((await detail(BOB, id)).messages.at(-1)?.id ?? "");
		expect(await unread()).toBe(0);
	});

	it("deletes the text for good once both people deleted it", async () => {
		const { conversationId: id } = await openConversation();
		await call(BOB, "DELETE", `/conversations/${id}`);
		expect(world.db.DirectMessage.rows).toHaveLength(1);
		await call(CLEO, "DELETE", `/conversations/${id}`);
		expect(world.db.DirectMessage.rows).toHaveLength(0);
	});
});

describe("deleting a message and then the conversation", () => {
	it("keeps no text that both people deleted", async () => {
		const { conversationId: id, message } = await openConversation();
		await write(CLEO, id, "Only Bob deletes this");
		await call(CLEO, "DELETE", `/conversations/${id}/messages/${message.id}`);
		await call(BOB, "DELETE", `/conversations/${id}`);

		expect(world.db.DirectMessage.rows.map(({ body }) => body)).toEqual([
			"Only Bob deletes this",
		]);
		expect((await detail(CLEO, id)).messages).toHaveLength(1);
	});
});

describe("reporting a message", () => {
	it("stores that message with a little context and nothing more", async () => {
		const { conversationId: id } = await openConversation();
		for (const body of ["One", "Two", "Three"]) {
			await write(BOB, id, body);
		}
		const bad = (await (await write(CLEO, id, "Rude")).json()) as SentMessage;
		await write(CLEO, id, "Later");
		const response = await call(
			BOB,
			"POST",
			`/conversations/${id}/messages/${bad.message.id}/report`,
			{ note: "Please look", reason: "harassment" }
		);

		expect(response.status).toBe(201);
		expect(world.db.Report.rows).toHaveLength(1);
		expect(world.db.Report.rows[0]).toMatchObject({
			message: {
				authorHandle: "cleo",
				authorName: "Cleo",
				body: "Rude",
				context: [
					{ body: "One", byAuthor: false },
					{ body: "Two", byAuthor: false },
					{ body: "Three", byAuthor: false },
				],
			},
			reporterId: BOB,
			status: "open",
			targetId: bad.message.id,
			targetType: "message",
		});
		const stored = JSON.stringify(world.db.Report.rows);
		expect(stored).not.toContain("Later");
		expect(stored).not.toContain("Hi Bob");
		expect(stored).not.toContain(id);
	});

	it("does not take a report of the reporter's own message", async () => {
		const { conversationId: id, message } = await openConversation();
		const response = await call(
			CLEO,
			"POST",
			`/conversations/${id}/messages/${message.id}/report`,
			{ reason: "spam" }
		);

		expect(response.status).toBe(404);
		expect(world.db.Report.rows).toHaveLength(0);
	});
});
