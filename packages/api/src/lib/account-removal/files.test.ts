import {
	afterAll,
	beforeEach,
	describe,
	expect,
	it,
	mock,
	spyOn,
} from "bun:test";
import { savedEnv, setEnv } from "@updatenight/config/testing/saved-env";
import { memoryDatabase } from "@updatenight/db/testing/memory-database";
import {
	fakeStorage,
	STORAGE_PUBLIC_URL,
} from "../../../test-fixtures/fake-storage.ts";
import { memoryModel } from "../../../test-fixtures/memory-model.ts";

// The stored files of an account that is being deleted: its own only, and a
// row is never forgotten while its file is still there.

const CHAT_SETTINGS = {
	CHAT_IMAGES_BUCKET: "private-bucket",
	R2_ACCESS_KEY_ID: "access",
	R2_ACCOUNT_ID: "account",
	R2_BUCKET: "bucket",
	R2_SECRET_ACCESS_KEY: "secret",
};
const saved = savedEnv(...Object.keys(CHAT_SETTINGS));
const quiet = spyOn(console, "error").mockImplementation(() => undefined);
afterAll(() => {
	saved.restore();
	quiet.mockRestore();
});

const storage = fakeStorage();
const teams = memoryDatabase();
const users = memoryModel([]);
const uploads = memoryModel([]);
const pictures = memoryModel([]);

mock.module("@aws-sdk/client-s3", () => ({
	...storage.s3Module,
	GetObjectCommand: class {},
}));
mock.module("@updatenight/env/server", () => ({ env: storage.env }));
mock.module("@updatenight/db", () => ({
	client: { db: () => teams.db },
	connectMongo: () => Promise.resolve(),
	PostUpload: uploads,
	User: users,
}));
mock.module("@updatenight/db/models/chat-picture.model", () => ({
	ChatPicture: pictures,
}));

const { removeFiles } = await import("./files.ts");

const deleted = () =>
	storage.calls.map(({ input }) => `${input.Bucket}/${input.Key}`).sort();
const image = (key: string) => `${STORAGE_PUBLIC_URL}/${key}`;

beforeEach(() => {
	storage.reset();
	for (const [name, value] of Object.entries(CHAT_SETTINGS)) {
		setEnv(name, value);
	}
	for (const model of [users, uploads, pictures]) {
		model.rows.length = 0;
	}
	users.rows.push(
		{ _id: "ada", image: image("avatars/ada/1.png") },
		{ _id: "bob", image: image("avatars/bob/1.png") }
	);
	uploads.rows.push(
		{ _id: "u1", key: "posts/ada-1.png", userId: "ada" },
		{
			_id: "u2",
			hiddenKey: "hidden/ada-2.png",
			key: "posts/ada-2.png",
			userId: "ada",
		},
		{ _id: "u3", key: "posts/bob-1.png", userId: "bob" }
	);
	pictures.rows.push(
		{ _id: "c1", chatId: "chat-1", key: "chat/ada.png", userId: "ada" },
		{ _id: "c2", chatId: "chat-1", key: "chat/bob.png", userId: "bob" }
	);
	teams.rows.member = [
		{ _id: "m1", organizationId: "solo", userId: "ada" },
		{ _id: "m2", organizationId: "shared", userId: "ada" },
		{ _id: "m3", organizationId: "shared", userId: "bob" },
	];
	teams.rows.organization = [
		{ _id: "solo", logo: image("org-logos/solo/1.png") },
		{ _id: "shared", logo: image("org-logos/shared/1.png") },
	];
});

describe("removing the files of an account", () => {
	it("deletes the person's files and the rows of them, and no others", async () => {
		await removeFiles("ada");
		expect(deleted()).toEqual([
			"bucket/avatars/ada/1.png",
			"bucket/hidden/ada-2.png",
			"bucket/org-logos/solo/1.png",
			"bucket/posts/ada-1.png",
			"bucket/posts/ada-2.png",
			"private-bucket/chat/ada.png",
		]);
		expect(uploads.rows.map(({ _id }) => _id)).toEqual(["u3"]);
		expect(pictures.rows.map(({ _id }) => _id)).toEqual(["c2"]);
	});

	it("leaves a picture alone that is not in the person's own folder", async () => {
		Object.assign(users.rows[0] ?? {}, { image: image("avatars/bob/1.png") });
		await removeFiles("ada");
		expect(deleted()).not.toContain("bucket/avatars/bob/1.png");
	});

	it("stops when the storage fails and keeps the rows for the next try", async () => {
		Object.assign(users.rows[0] ?? {}, { image: null });
		teams.rows.member = [];
		storage.failDelete = new Error("storage down");
		await expect(removeFiles("ada")).rejects.toThrow("storage down");
		expect(uploads.rows).toHaveLength(3);
		storage.failDelete = null;
		await removeFiles("ada");
		expect(uploads.rows.map(({ _id }) => _id)).toEqual(["u3"]);
	});

	it("stops when files are left and the storage is not set up", async () => {
		storage.env.R2_BUCKET = undefined;
		storage.env.R2_PUBLIC_URL = undefined;
		await expect(removeFiles("ada")).rejects.toThrow("not set up");
		expect(uploads.rows).toHaveLength(3);
	});

	it("stops when pictures of the assistant are left", async () => {
		setEnv("CHAT_IMAGES_BUCKET", undefined);
		await expect(removeFiles("ada")).rejects.toThrow("assistant");
		expect(pictures.rows).toHaveLength(2);
	});

	it("needs no storage when the person stored nothing", async () => {
		storage.env.R2_BUCKET = undefined;
		await removeFiles("cleo");
		expect(storage.calls).toEqual([]);
	});

	it("deletes nothing without a user id", async () => {
		for (const id of ["", " ", undefined]) {
			await expect(removeFiles(id as string)).rejects.toThrow();
		}
		expect(storage.calls).toEqual([]);
		expect(uploads.rows).toHaveLength(3);
		expect(pictures.rows).toHaveLength(2);
	});
});
