import { beforeEach, describe, expect, it, mock } from "bun:test";
import type {
	ConversationDetail,
	ConversationList,
	MessageContact,
	MessageSettings,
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
let over: string[] = [];

mock.module("@updatenight/db", () => world.db);
mock.module("../middleware/guards.ts", () => signedInGuards(() => viewer));

const { createMessageRoutes } = await import("./messages.ts");

const app = appWithViewer(
	"/messages",
	createMessageRoutes({
		enabled: () => true,
		overLimit: async (kind) => over.includes(kind),
	}),
	() => viewer
);

let sequence = 0;

const call = (as: string, method: string, path: string, body?: unknown) => {
	viewer = signedIn(as);
	return app.request(`/messages${path}`, jsonInit(method, body));
};
const read = async <T>(as: string, path: string) =>
	(await (await call(as, "GET", path)).json()) as T;
const start = (as: string, handle: string, body = "Hello", id?: number) => {
	sequence += 1;
	return call(as, "POST", "/conversations", {
		body,
		clientId: clientIdOf(id ?? sequence),
		handle,
	});
};
const write = (as: string, conversation: string, body = "More") => {
	sequence += 1;
	return call(as, "POST", `/conversations/${conversation}/messages`, {
		body,
		clientId: clientIdOf(sequence),
	});
};
const detail = (as: string, id: string) =>
	read<ConversationDetail>(as, `/conversations/${id}`);
const list = async (as: string, box = "messages") =>
	(await read<ConversationList>(as, `/conversations?box=${box}`)).items;
const contact = (as: string, handle: string) =>
	read<MessageContact>(as, `/with/${handle}`);
const allow = (as: string, value: string) =>
	call(as, "PUT", "/settings", { allow: value });

/** Ada writes to Bob, who does not follow her. */
async function request(): Promise<string> {
	const response = await start(ADA, "bob");
	expect(response.status).toBe(201);
	return ((await response.json()) as SentMessage).conversationId;
}

beforeEach(() => {
	world.reset();
	over = [];
	sequence = 100;
});

describe("a first message from somebody the receiver does not follow", () => {
	it("waits in requests and lets the sender send only that one", async () => {
		const id = await request();

		expect(await list(BOB)).toEqual([]);
		expect(await list(BOB, "requests")).toHaveLength(1);
		expect(await read<UnreadMessages>(BOB, "/unread")).toEqual({
			messages: 0,
			requests: 1,
		});
		expect((await detail(BOB, id)).request).toBe(true);
		expect((await list(ADA))[0]).toMatchObject({ waiting: true });
		expect((await detail(ADA, id)).send).toBe("waiting");
		expect((await write(ADA, id)).status).toBe(409);
		expect((await start(ADA, "bob")).status).toBe(409);
		expect(world.db.DirectMessage.rows).toHaveLength(1);
	});

	it("answers a retry with the message, and another text with a refusal", async () => {
		const first = await start(ADA, "bob", "Hello", 5);
		const again = await start(ADA, "bob", "Hello", 5);
		expect([first.status, again.status]).toEqual([201, 200]);
		const sent = (await first.json()) as SentMessage;
		expect(await again.json()).toEqual(sent);

		expect((await start(ADA, "bob", "Hello again", 6)).status).toBe(409);
		// The web app reads here that the first one did arrive.
		expect((await contact(ADA, "bob")).conversationId).toBe(
			sent.conversationId
		);
		expect((await detail(ADA, sent.conversationId)).messages).toEqual([
			sent.message,
		]);
	});

	it("holds one message even when many are sent at once", async () => {
		const answers = await Promise.all(
			Array.from({ length: 8 }, () => start(ADA, "bob"))
		);

		expect(answers.filter((answer) => answer.status === 201)).toHaveLength(1);
		expect(world.db.DirectMessage.rows).toHaveLength(1);
		expect(world.db.DirectConversation.rows).toHaveLength(1);
	});

	it("does not open again when the sender deletes their message", async () => {
		const id = await request();
		const [message] = (await detail(ADA, id)).messages;
		await call(ADA, "DELETE", `/conversations/${id}/messages/${message?.id}`);

		expect((await write(ADA, id)).status).toBe(409);
	});

	it("opens when the receiver accepts, not when the sender asks", async () => {
		const id = await request();
		expect(
			(await call(ADA, "POST", `/conversations/${id}/accept`)).status
		).toBe(404);
		expect((await write(ADA, id)).status).toBe(409);

		await call(BOB, "POST", `/conversations/${id}/accept`);
		expect(await list(BOB)).toHaveLength(1);
		expect((await write(ADA, id)).status).toBe(201);
	});

	it("opens when the receiver writes back", async () => {
		const id = await request();
		expect((await write(BOB, id)).status).toBe(201);
		expect((await write(ADA, id)).status).toBe(201);
	});

	it("tells the sender nothing when it is read, deleted or blocked", async () => {
		const id = await request();
		const before = await detail(ADA, id);
		const [message] = before.messages;
		await call(BOB, "POST", `/conversations/${id}/read`, {
			messageId: message?.id,
		});
		expect(await detail(ADA, id)).toEqual(before);
		await call(BOB, "DELETE", `/conversations/${id}`);
		expect(await detail(ADA, id)).toEqual(before);
		expect((await write(ADA, id)).status).toBe(409);
		await call(BOB, "PUT", `/conversations/${id}/block`);
		expect(await detail(ADA, id)).toEqual(before);
		expect((await write(ADA, id)).status).toBe(409);
		expect(await list(BOB, "requests")).toEqual([]);
	});
});

describe("who can message me", () => {
	it("everyone is the default, and the choice is kept", async () => {
		expect((await read<MessageSettings>(BOB, "/settings")).allow).toBe(
			"everyone"
		);
		await allow(BOB, "following");
		expect((await read<MessageSettings>(BOB, "/settings")).allow).toBe(
			"following"
		);
		expect((await allow(BOB, "friends")).status).toBe(400);
	});

	it("following takes only people the receiver follows", async () => {
		await allow(BOB, "following");

		expect((await start(ADA, "bob")).status).toBe(403);
		expect((await start(CLEO, "bob")).status).toBe(201);
	});

	it("nobody takes no new conversation, and old ones go on", async () => {
		const { conversationId: id } = (await (
			await start(CLEO, "bob")
		).json()) as SentMessage;
		await allow(BOB, "nobody");

		expect((await start(ADA, "bob")).status).toBe(403);
		expect((await contact(ADA, "bob")).send).toBe("closed");
		expect((await write(CLEO, id)).status).toBe(201);
	});
});

describe("blocking", () => {
	it("stops both directions with the answer everybody else gets", async () => {
		const { conversationId: id } = (await (
			await start(CLEO, "bob")
		).json()) as SentMessage;
		await call(BOB, "PUT", `/conversations/${id}/block`);

		const blocked = await write(CLEO, id);
		expect(blocked.status).toBe(403);
		expect((await write(BOB, id)).status).toBe(403);
		expect(await list(BOB)).toEqual([]);
		// The blocked person sees no block, only that they can't write.
		expect(await detail(CLEO, id)).toMatchObject({
			blocked: false,
			send: "closed",
		});

		await allow(ADA, "nobody");
		const nobody = await start(BOB, "ada");
		expect(await blocked.json()).toEqual(await nobody.json());
	});

	it("stays hidden when a message was on its way during the block", async () => {
		const { conversationId: id } = (await (
			await start(CLEO, "bob")
		).json()) as SentMessage;
		const { create } = world.db.DirectMessage;
		world.db.DirectMessage.create = async (doc) => {
			await call(BOB, "PUT", `/conversations/${id}/block`);
			return await create(doc);
		};
		try {
			expect((await write(CLEO, id)).status).toBe(201);
		} finally {
			world.db.DirectMessage.create = create;
		}

		expect(await list(BOB)).toEqual([]);
		expect((await read<UnreadMessages>(BOB, "/unread")).messages).toBe(0);
	});

	it("lists who the person blocked, and lets only them lift it", async () => {
		const { conversationId: id } = (await (
			await start(CLEO, "bob")
		).json()) as SentMessage;
		await call(BOB, "PUT", `/conversations/${id}/block`);
		await call(BOB, "PUT", `/conversations/${id}/block`);
		const { blocked } = await read<MessageSettings>(BOB, "/settings");
		expect(blocked.map((person) => person.name)).toEqual(["Cleo"]);
		expect((await read<MessageSettings>(CLEO, "/settings")).blocked).toEqual(
			[]
		);

		const path = `/blocks/${blocked[0]?.id}`;
		expect((await call(CLEO, "DELETE", path)).status).toBe(404);
		expect((await call(BOB, "DELETE", path)).status).toBe(200);
		expect(await list(BOB)).toHaveLength(1);
		expect((await write(CLEO, id)).status).toBe(201);
	});
});

describe("a first message that was not stored at the first try", () => {
	/** Ada's message to Bob runs into the limit; the conversation is there. */
	const lose = async (id: number) => {
		over = ["message"];
		expect((await start(ADA, "bob", "Hello", id)).status).toBe(429);
		over = [];
	};
	/** Two minutes pass for the message the request waits for. */
	const wait = () => {
		for (const row of world.db.DirectConversation.rows) {
			row.requestedAt = new Date(Date.now() - 120_000);
		}
	};

	it("asks again what the receiver allows", async () => {
		await lose(5);
		await allow(BOB, "nobody");

		expect((await contact(ADA, "bob")).send).toBe("closed");
		expect((await start(ADA, "bob", "Hello", 5)).status).toBe(403);
		const id = String(world.db.DirectConversation.rows[0]?._id);
		expect((await write(ADA, id)).status).toBe(403);
		expect(world.db.DirectMessage.rows).toHaveLength(0);
	});

	it("opens at once when the receiver follows the sender by then", async () => {
		await lose(5);
		world.db.Follow.rows.push({
			followerId: BOB,
			targetId: ADA,
			targetKind: "person",
		});

		expect((await start(ADA, "bob", "Hello", 5)).status).toBe(201);
		expect(await list(BOB)).toHaveLength(1);
		expect(await list(BOB, "requests")).toEqual([]);
	});

	it("lets one other message take its place, not several", async () => {
		await lose(5);
		wait();
		await lose(6);

		expect((await start(ADA, "bob", "Hello", 7)).status).toBe(409);
		expect((await start(ADA, "bob", "Hello", 6)).status).toBe(201);
		expect(world.db.DirectMessage.rows).toHaveLength(1);
	});
});

describe("accounts that may not write", () => {
	it("refuses an unverified sender", async () => {
		world.userRow(CLEO).emailVerified = false;

		const response = await start(CLEO, "bob");
		expect(response.status).toBe(403);
		expect(await response.json()).toMatchObject({ verify: true });
		expect((await contact(CLEO, "bob")).send).toBe("unverified");
	});

	it("refuses a banned sender, and a message to a banned person", async () => {
		const { conversationId: id } = (await (
			await start(CLEO, "bob")
		).json()) as SentMessage;
		world.userRow(CLEO).banned = true;

		expect((await write(CLEO, id)).status).toBe(403);
		expect((await write(BOB, id)).status).toBe(403);
		expect((await start(ADA, "cleo")).status).toBe(403);
	});

	it("knows no person without a public profile, and not oneself", async () => {
		expect((await start(ADA, "nobody-here")).status).toBe(404);
		expect((await start(ADA, "ada")).status).toBe(404);
	});
});

describe("limits", () => {
	it("stops new conversations and messages over the limit", async () => {
		const { conversationId: id } = (await (
			await start(CLEO, "bob")
		).json()) as SentMessage;
		over = ["conversation"];
		expect((await start(ADA, "bob")).status).toBe(429);
		expect((await write(CLEO, id)).status).toBe(201);
		over = ["message"];
		expect((await write(CLEO, id)).status).toBe(429);
		over = ["change"];
		expect((await allow(BOB, "nobody")).status).toBe(429);
		expect((await call(BOB, "PUT", `/conversations/${id}/block`)).status).toBe(
			429
		);
	});

	it("sends a message that ran into a limit when it is tried again", async () => {
		over = ["message"];
		expect((await start(ADA, "bob", "Hello", 5)).status).toBe(429);
		expect(await list(BOB, "requests")).toEqual([]);
		over = [];
		expect((await start(ADA, "bob", "Hello", 5)).status).toBe(201);
		expect(await list(BOB, "requests")).toHaveLength(1);
	});
});
