import { beforeEach, describe, expect, it, mock } from "bun:test";
import type { Context, Next } from "hono";
import type { AppEnv } from "../types.ts";

// Avatar upload and removal. Storage, the database and the settings are
// stubbed, so no request leaves the process.
const PUBLIC_URL = "https://cdn.example.test";
const NEW_AVATAR_KEY = /^avatars\/avatar-user\/[0-9a-f-]{36}\.jpg$/;
const storageEnv: Record<string, string | undefined> = {};

function configureStorage() {
	Object.assign(storageEnv, {
		R2_ACCOUNT_ID: "account",
		R2_ACCESS_KEY_ID: "access-key",
		R2_SECRET_ACCESS_KEY: "secret-key",
		R2_BUCKET: "avatars-bucket",
		R2_PUBLIC_URL: PUBLIC_URL,
	});
}

interface StorageCall {
	command: string;
	input: Record<string, unknown>;
}
let storageCalls: StorageCall[] = [];
let failPut: Error | null = null;
let failDelete: Error | null = null;

class PutObjectCommand {
	readonly input: Record<string, unknown>;
	constructor(input: Record<string, unknown>) {
		this.input = input;
	}
}
class DeleteObjectCommand {
	readonly input: Record<string, unknown>;
	constructor(input: Record<string, unknown>) {
		this.input = input;
	}
}
class S3Client {
	send(command: PutObjectCommand | DeleteObjectCommand) {
		const name =
			command instanceof PutObjectCommand ? "put" : ("delete" as const);
		storageCalls.push({ command: name, input: command.input });
		const failure = name === "put" ? failPut : failDelete;
		return failure ? Promise.reject(failure) : Promise.resolve({});
	}
}

let currentUser: AppEnv["Variables"]["user"] = null;
let storedImage: string | null = null;
let updates: Record<string, unknown>[] = [];

const User = {
	findById: (_id: string) => ({
		lean: () => Promise.resolve({ _id: "avatar-user", image: storedImage }),
	}),
	findByIdAndUpdate: (_id: string, update: Record<string, unknown>) => {
		updates.push(update);
		return {
			select: () => ({
				lean: () => Promise.resolve({ _id: "avatar-user", ...update }),
			}),
		};
	},
};

mock.module("@aws-sdk/client-s3", () => ({
	DeleteObjectCommand,
	PutObjectCommand,
	S3Client,
}));
mock.module("@updatenight/env/server", () => ({ env: storageEnv }));
mock.module("@updatenight/db", () => ({ User }));
mock.module("../middleware/guards.ts", () => ({
	requireUserMiddleware: () => async (context: Context<AppEnv>, next: Next) => {
		if (!currentUser) {
			return context.json({ error: "Unauthorized" }, 401);
		}
		context.set("user", currentUser);
		await next();
	},
}));

const { profile } = await import("./profile.ts");

beforeEach(() => {
	for (const key of Object.keys(storageEnv)) {
		delete storageEnv[key];
	}
	configureStorage();
	currentUser = { id: "avatar-user", email: "avatar@example.test" };
	storedImage = null;
	storageCalls = [];
	updates = [];
	failPut = null;
	failDelete = null;
});

function upload(file: File | string | null) {
	const form = new FormData();
	if (file !== null) {
		form.set("avatar", file);
	}
	return profile.request("/avatar", { method: "POST", body: form });
}

// Bun reads the type of an uploaded part from its file name, so the name
// carries the extension of the type.
const EXTENSIONS: Record<string, string> = {
	"application/pdf": "pdf",
	"image/gif": "gif",
	"image/jpeg": "jpg",
	"image/png": "png",
	"image/svg+xml": "svg",
	"image/webp": "webp",
	"text/html": "html",
};

function image(type: string, size = 16) {
	return new File([new Uint8Array(size)], `avatar.${EXTENSIONS[type]}`, {
		type,
	});
}

describe("avatar upload", () => {
	it("requires a signed-in account", async () => {
		currentUser = null;
		const response = await upload(image("image/png"));

		expect(response.status).toBe(401);
		expect(storageCalls).toEqual([]);
	});

	it("answers 503 when storage is not configured, before reading the form", async () => {
		storageEnv.R2_BUCKET = undefined;
		const response = await upload(image("image/png"));

		expect(response.status).toBe(503);
		expect(storageCalls).toEqual([]);
		expect(updates).toEqual([]);
	});

	it("needs a file in the avatar field", async () => {
		const missing = await upload(null);
		const text = await upload("not a file");

		expect(missing.status).toBe(400);
		expect(text.status).toBe(400);
		expect(storageCalls).toEqual([]);
	});

	it("takes only JPEG, PNG, WebP and GIF", async () => {
		for (const type of ["image/svg+xml", "text/html", "application/pdf"]) {
			const response = await upload(image(type));
			expect(response.status).toBe(400);
		}
		expect(storageCalls).toEqual([]);
	});

	it("refuses a file over 5 MB and takes one of exactly 5 MB", async () => {
		const tooLarge = await upload(image("image/png", 5 * 1024 * 1024 + 1));
		expect(tooLarge.status).toBe(400);
		expect(storageCalls).toEqual([]);

		const atLimit = await upload(image("image/png", 5 * 1024 * 1024));
		expect(atLimit.status).toBe(200);
	});

	it("stores the file under the folder of the user and saves its public URL", async () => {
		const response = await upload(image("image/jpeg"));
		const body = (await response.json()) as { image: string };

		expect(response.status).toBe(200);
		expect(storageCalls).toHaveLength(1);
		const [put] = storageCalls;
		expect(put?.command).toBe("put");
		expect(put?.input.Bucket).toBe("avatars-bucket");
		expect(put?.input.ContentType).toBe("image/jpeg");
		expect(String(put?.input.Key)).toMatch(NEW_AVATAR_KEY);
		expect(body.image).toBe(`${PUBLIC_URL}/${put?.input.Key}`);
		expect(updates).toEqual([{ image: body.image }]);
	});

	it("removes the earlier avatar of the user from storage", async () => {
		storedImage = `${PUBLIC_URL}/avatars/avatar-user/old.png`;
		const response = await upload(image("image/png"));

		expect(response.status).toBe(200);
		expect(storageCalls.map((call) => call.command)).toEqual(["put", "delete"]);
		expect(storageCalls[1]?.input).toEqual({
			Bucket: "avatars-bucket",
			Key: "avatars/avatar-user/old.png",
		});
	});

	it("leaves an avatar from a sign-in provider alone", async () => {
		storedImage = "https://avatars.githubusercontent.com/u/1";
		await upload(image("image/png"));

		expect(storageCalls.map((call) => call.command)).toEqual(["put"]);
	});

	it("never deletes a stored file outside the folder of the user", async () => {
		// The image field can be set to any URL through the account API, so
		// it must not be able to point the delete at another user's file.
		for (const key of [
			"avatars/other-user/photo.png",
			"avatars/avatar-user-2/photo.png",
			"brands/logo.png",
		]) {
			storedImage = `${PUBLIC_URL}/${key}`;
			storageCalls = [];
			const response = await upload(image("image/png"));
			expect(response.status).toBe(200);
			expect(storageCalls.map((call) => call.command)).toEqual(["put"]);
		}
	});

	it("still saves the new avatar when the old one cannot be removed", async () => {
		storedImage = `${PUBLIC_URL}/avatars/avatar-user/old.png`;
		failDelete = new Error("delete refused");
		const response = await upload(image("image/webp"));

		expect(response.status).toBe(200);
		expect(updates).toHaveLength(1);
	});

	it("answers 502 without the storage error text and changes nothing when the upload fails", async () => {
		failPut = new Error("AccessDenied for account 1234 on bucket avatars");
		const response = await upload(image("image/png"));
		const text = await response.text();

		expect(response.status).toBe(502);
		expect(text).not.toContain("1234");
		expect(text).not.toContain("AccessDenied");
		expect(updates).toEqual([]);
	});
});

describe("avatar removal", () => {
	it("requires a signed-in account", async () => {
		currentUser = null;
		const response = await profile.request("/avatar", { method: "DELETE" });

		expect(response.status).toBe(401);
		expect(updates).toEqual([]);
	});

	it("deletes a stored avatar of the user and clears the image", async () => {
		storedImage = `${PUBLIC_URL}/avatars/avatar-user/current.png`;
		const response = await profile.request("/avatar", { method: "DELETE" });

		expect(response.status).toBe(200);
		expect(storageCalls).toEqual([
			{
				command: "delete",
				input: {
					Bucket: "avatars-bucket",
					Key: "avatars/avatar-user/current.png",
				},
			},
		]);
		expect(updates).toEqual([{ image: null }]);
	});

	it("clears a provider avatar without touching storage", async () => {
		storedImage = "https://lh3.googleusercontent.com/a/photo";
		const response = await profile.request("/avatar", { method: "DELETE" });

		expect(response.status).toBe(200);
		expect(storageCalls).toEqual([]);
		expect(updates).toEqual([{ image: null }]);
	});

	it("clears the image without touching storage when storage is not configured", async () => {
		storedImage = `${PUBLIC_URL}/avatars/avatar-user/current.png`;
		storageEnv.R2_SECRET_ACCESS_KEY = undefined;
		const response = await profile.request("/avatar", { method: "DELETE" });

		expect(response.status).toBe(200);
		expect(storageCalls).toEqual([]);
		expect(updates).toEqual([{ image: null }]);
	});

	it("never deletes a stored file outside the folder of the user", async () => {
		storedImage = `${PUBLIC_URL}/avatars/other-user/photo.png`;
		const response = await profile.request("/avatar", { method: "DELETE" });

		expect(response.status).toBe(200);
		expect(storageCalls).toEqual([]);
		expect(updates).toEqual([{ image: null }]);
	});

	it("still clears the image when storage refuses the delete", async () => {
		storedImage = `${PUBLIC_URL}/avatars/avatar-user/current.png`;
		failDelete = new Error("delete refused");
		const response = await profile.request("/avatar", { method: "DELETE" });

		expect(response.status).toBe(200);
		expect(updates).toEqual([{ image: null }]);
	});
});
