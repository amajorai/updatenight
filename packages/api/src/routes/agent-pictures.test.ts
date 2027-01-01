import { afterAll, beforeEach, describe, expect, it, mock } from "bun:test";
import { savedEnv, setEnv } from "@updatenight/config/testing/saved-env";
import { memoryModel } from "../../test-fixtures/memory-model.ts";
import {
	jpegBytes,
	pngBytes,
	SECRET,
} from "../../test-fixtures/picture-bytes.ts";
import { fakeBudgetDatabase } from "../../test-fixtures/public-write-budgets.ts";
import { appWithViewer } from "../../test-fixtures/test-app.ts";
import type { AppEnv } from "../types.ts";

// Pictures in the AI chat, through the /agent routes: who may load one, that
// they never go to the public bucket, the limits, and what happens to them
// when the chat is deleted.

const SETTINGS = {
	CHAT_IMAGES_BUCKET: "private-bucket",
	CHAT_IMAGES_ENABLED: "true",
	OPENCODE_API_KEY: "test-key",
	R2_ACCESS_KEY_ID: "access",
	R2_ACCOUNT_ID: "account",
	R2_BUCKET: "public-bucket",
	R2_SECRET_ACCESS_KEY: "secret",
};
const env = savedEnv(...Object.keys(SETTINGS));
afterAll(env.restore);

interface Input {
	Body?: Uint8Array;
	Bucket: string;
	Key: string;
}
class Command {
	readonly input: Input;
	constructor(input: Input) {
		this.input = input;
	}
}
class PutObjectCommand extends Command {}
class GetObjectCommand extends Command {}
class DeleteObjectCommand extends Command {}

const bucket = { failing: false, files: new Map<string, Uint8Array>() };
mock.module("@aws-sdk/client-s3", () => ({
	CopyObjectCommand: class {},
	DeleteObjectCommand,
	GetObjectCommand,
	PutObjectCommand,
	S3Client: class {
		send(command: Command) {
			const { Body, Bucket, Key } = command.input;
			const name = `${Bucket}/${Key}`;
			if (bucket.failing) {
				return Promise.reject(new Error("storage down"));
			}
			if (command instanceof PutObjectCommand && Body) {
				bucket.files.set(name, Body);
			}
			if (command instanceof DeleteObjectCommand) {
				bucket.files.delete(name);
			}
			const bytes = bucket.files.get(name);
			return Promise.resolve({
				Body: { transformToByteArray: () => Promise.resolve(bytes) },
			});
		}
	},
}));

const budgets = fakeBudgetDatabase();
const pictures = memoryModel([], { sentAt: null });
const conversations = memoryModel([]);
mock.module("@updatenight/db", () => ({
	connectMongo: budgets.connectMongo,
	View: budgets.View,
}));
mock.module("@updatenight/db/models/chat-picture.model", () => ({
	ChatPicture: pictures,
}));
mock.module("@updatenight/db/models/agent-conversation.model", () => ({
	AgentConversation: conversations,
}));

const { agent } = await import("./agent.ts");
const store = await import("../lib/agent/agent-pictures.ts");

type Viewer = AppEnv["Variables"]["user"];
const ADA = { id: "user-1", role: "user" } as unknown as Viewer;
const ADMIN = { id: "user-2", role: "admin" } as unknown as Viewer;
const session = { viewer: ADA as Viewer };
const app = appWithViewer("/agent", agent, () => session.viewer);

const CHAT = "chat-0001";
const ORIGIN = { Origin: "http://localhost" };

function upload(bytes: Uint8Array<ArrayBuffer> = jpegBytes(), chat = CHAT) {
	const form = new FormData();
	form.set("file", new File([bytes], "picture.jpg", { type: "image/jpeg" }));
	return app.request(`/agent/pictures?chat=${chat}`, {
		body: form,
		headers: ORIGIN,
		method: "POST",
	});
}

async function uploaded(bytes?: Uint8Array<ArrayBuffer>) {
	const response = await upload(bytes);
	expect(response.status).toBe(201);
	return (await response.json()) as {
		height: number;
		id: string;
		width: number;
	};
}

const load = (id: string, headers: Record<string, string> = {}) =>
	app.request(`/agent/pictures/${id}`, { headers });
const remove = (path: string) =>
	app.request(path, { headers: ORIGIN, method: "DELETE" });

beforeEach(() => {
	for (const [name, value] of Object.entries(SETTINGS)) {
		setEnv(name, value);
	}
	bucket.failing = false;
	bucket.files.clear();
	pictures.rows.length = 0;
	conversations.rows.length = 0;
	budgets.reset();
	session.viewer = ADA;
});

describe("who may load a chat picture", () => {
	it("gives the owner their picture, kept out of shared caches", async () => {
		const picture = await uploaded();
		expect(picture).toEqual({
			height: 30,
			id: expect.any(String),
			width: 40,
		});
		const response = await load(picture.id);
		expect(response.status).toBe(200);
		expect(response.headers.get("Content-Type")).toBe("image/jpeg");
		expect(response.headers.get("Cache-Control")).toBe("private, no-cache");
		expect(response.headers.get("X-Content-Type-Options")).toBe("nosniff");
		expect(await response.text()).not.toContain(SECRET);

		const etag = response.headers.get("ETag") ?? "";
		expect((await load(picture.id, { "If-None-Match": etag })).status).toBe(
			304
		);
	});

	it("answers 404 for anybody else, an admin too, even with the tag", async () => {
		const { id } = await uploaded();
		const etag = `"${id}"`;
		session.viewer = ADMIN;
		expect((await load(id)).status).toBe(404);
		expect((await load(id, { "If-None-Match": etag })).status).toBe(404);
		expect((await remove(`/agent/pictures/${id}`)).status).toBe(404);
		session.viewer = null;
		expect((await load(id)).status).toBe(401);
		expect((await load(id, { "If-None-Match": etag })).status).toBe(401);
		expect((await upload()).status).toBe(401);
	});

	it("stores in the private bucket only, and never says where", async () => {
		const response = await upload();
		const text = await response.text();
		expect(text).not.toContain("bucket");
		expect(text).not.toContain("chat/");
		const [name] = [...bucket.files.keys()];
		expect(bucket.files.size).toBe(1);
		expect(name).toStartWith("private-bucket/chat/user-1/");
	});

	it("refuses an upload from another site", async () => {
		const response = await app.request(`/agent/pictures?chat=${CHAT}`, {
			body: new FormData(),
			headers: { Cookie: "session=x", Origin: "https://attacker.example" },
			method: "POST",
		});
		expect(response.status).toBe(403);
	});
});

describe("the switch", () => {
	const enabled = async () =>
		((await (await app.request("/agent/pictures")).json()) as unknown) ?? null;

	it("is on only with the switch, a model and a private bucket of its own", async () => {
		expect(await enabled()).toEqual({ enabled: true });
		for (const [name, value] of [
			["CHAT_IMAGES_ENABLED", undefined],
			["CHAT_IMAGES_ENABLED", "1"],
			["CHAT_IMAGES_BUCKET", undefined],
			["CHAT_IMAGES_BUCKET", "public-bucket"],
			["R2_SECRET_ACCESS_KEY", undefined],
		] as const) {
			setEnv(name, value);
			expect(await enabled()).toEqual({ enabled: false });
			expect((await upload()).status).toBe(503);
			setEnv(name, SETTINGS[name]);
		}
		expect(bucket.files.size).toBe(0);
	});

	it("keeps the pictures of saved chats on show when it is turned off", async () => {
		const { id } = await uploaded();
		setEnv("CHAT_IMAGES_ENABLED", undefined);
		expect((await load(id)).status).toBe(200);
		expect((await store.picturesForModel("user-1", CHAT, [id])).size).toBe(0);
	});
});

describe("what can be uploaded", () => {
	it("takes real pictures for a real chat only", async () => {
		const page = new TextEncoder().encode("<script>alert(1)</script>");
		expect((await upload(page as Uint8Array<ArrayBuffer>)).status).toBe(400);
		expect((await upload(jpegBytes(), "x")).status).toBe(400);
		expect(pictures.rows).toHaveLength(0);
	});

	it("stops after the day's pictures, and leaves nothing of the refused one", async () => {
		const createdAt = new Date();
		for (let index = 0; index < store.MAX_PICTURES_PER_DAY; index++) {
			pictures.rows.push({ _id: `old-${index}`, createdAt, userId: "user-1" });
		}
		expect((await upload()).status).toBe(429);
		expect(pictures.rows).toHaveLength(store.MAX_PICTURES_PER_DAY);
		expect(bucket.files.size).toBe(0);
	});

	it("keeps no record of a picture the storage refused", async () => {
		bucket.failing = true;
		expect((await upload()).status).toBe(503);
		expect(pictures.rows).toHaveLength(0);
	});
});

describe("a picture and its chat", () => {
	it("can be sent in the chat it was added to, by its owner", async () => {
		const { id } = await uploaded();
		expect(await store.picturesInChat("user-1", CHAT, [id])).toBe(true);
		expect(await store.picturesInChat("user-1", "chat-0002", [id])).toBe(false);
		expect(await store.picturesInChat("user-2", CHAT, [id])).toBe(false);
		expect(
			await store.picturesInChat("user-1", CHAT, [id, "0".repeat(24)])
		).toBe(false);
		expect((await store.picturesForModel("user-2", CHAT, [id])).size).toBe(0);
		const files = await store.picturesForModel("user-1", CHAT, [id]);
		expect(files.get(id)?.mediaType).toBe("image/jpeg");
	});

	it("gives the model the newest pictures only, within the size limit", async () => {
		const ids: string[] = [];
		for (let index = 0; index < 6; index++) {
			ids.unshift((await uploaded(pngBytes())).id);
		}
		const files = await store.picturesForModel("user-1", CHAT, ids);
		expect([...files.keys()].sort()).toEqual(
			ids.slice(0, store.MAX_MODEL_PICTURES).sort()
		);
		for (const row of pictures.rows) {
			row.bytes = store.MAX_MODEL_PICTURE_BYTES - 1;
		}
		const large = await store.picturesForModel("user-1", CHAT, ids);
		expect([...large.keys()]).toEqual([ids[0] as string]);
	});

	it("can be taken off before it is sent, not after", async () => {
		const first = await uploaded();
		expect((await remove(`/agent/pictures/${first.id}`)).status).toBe(200);
		expect(bucket.files.size).toBe(0);

		const second = await uploaded();
		await store.keepPictures("user-1", CHAT, [second.id]);
		expect((await remove(`/agent/pictures/${second.id}`)).status).toBe(404);
		expect((await load(second.id)).status).toBe(200);
	});

	it("clears only the owner's own forgotten uploads", async () => {
		const [forgotten, sent, other] = [
			await uploaded(),
			await uploaded(),
			await uploaded(),
		];
		await store.keepPictures("user-1", CHAT, [sent.id]);
		for (const row of pictures.rows) {
			row.createdAt = new Date(Date.now() - 25 * 60 * 60 * 1000);
			if (row._id === other.id) {
				row.userId = "user-3";
			}
		}
		await uploaded();
		const left = pictures.rows.map((row) => row._id);
		expect(left).not.toContain(forgotten.id);
		expect(left).toContain(sent.id);
		expect(left).toContain(other.id);
	});

	it("goes with its chat, now or at a later upload when the storage fails", async () => {
		conversations.rows.push({ _id: "c", chatId: CHAT, userId: "user-1" });
		const { id } = await uploaded();
		await store.keepPictures("user-1", CHAT, [id]);
		bucket.failing = true;
		expect((await remove(`/agent/conversations/${CHAT}`)).status).toBe(200);
		expect(pictures.rows[0]?.sentAt).toBeNull();
		bucket.failing = false;
		conversations.rows.push({ _id: "d", chatId: CHAT, userId: "user-1" });
		expect((await remove(`/agent/conversations/${CHAT}`)).status).toBe(200);
		expect(pictures.rows).toHaveLength(0);
		expect(bucket.files.size).toBe(0);
	});
});
