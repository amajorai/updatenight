import { beforeEach, describe, expect, it, mock } from "bun:test";
import { fakeQuery } from "@updatenight/db/testing/fake-query";
import {
	fakeStorage,
	STORAGE_PUBLIC_URL as PUBLIC_URL,
	uploadFile,
} from "../../test-fixtures/fake-storage.ts";
import { signedInGuards } from "../../test-fixtures/test-app.ts";
import type { AppEnv } from "../types.ts";

// Avatar upload and removal. Storage, the database and the settings are
// stubbed, so no request leaves the process.

// The key of a new avatar file of the user with the extension `extension`.
const newAvatarKey = (extension: string) =>
	new RegExp(`^avatars/avatar-user/[0-9a-f-]{36}\\.${extension}$`);
const NEW_AVATAR_KEY = newAvatarKey("jpg");
const storage = fakeStorage("avatars-bucket");
mock.module("@aws-sdk/client-s3", () => storage.s3Module);
mock.module("@updatenight/env/server", () => ({ env: storage.env }));

let currentUser: AppEnv["Variables"]["user"] = null;
let storedImage: string | null = null;
let updates: Record<string, unknown>[] = [];
let failUpdate = false;

const User = {
	findById: (_id: string) =>
		fakeQuery(() => ({ _id: "avatar-user", image: storedImage })),
	findByIdAndUpdate: (_id: string, update: Record<string, unknown>) => {
		if (failUpdate) {
			throw new Error("database away");
		}
		updates.push(update);
		return fakeQuery({ _id: "avatar-user", ...update });
	},
};

mock.module("@updatenight/db", () => ({ User }));
mock.module("../middleware/guards.ts", () => signedInGuards(() => currentUser));

const { profile } = await import("./profile.ts");

beforeEach(() => {
	storage.reset();
	currentUser = { id: "avatar-user", email: "avatar@example.test" };
	storedImage = null;
	updates = [];
	failUpdate = false;
});

function upload(file: File | string | null) {
	const form = new FormData();
	if (file !== null) {
		form.set("avatar", file);
	}
	return profile.request("/avatar", { method: "POST", body: form });
}

const image = (type: string, size?: number) => uploadFile("avatar", type, size);

describe("avatar upload", () => {
	it("requires a signed-in account", async () => {
		currentUser = null;
		const response = await upload(image("image/png"));

		expect(response.status).toBe(401);
		expect(storage.calls).toEqual([]);
	});

	it("answers 503 when storage is not configured, before reading the form", async () => {
		storage.env.R2_BUCKET = undefined;
		const response = await upload(image("image/png"));

		expect(response.status).toBe(503);
		expect(storage.calls).toEqual([]);
		expect(updates).toEqual([]);
	});

	it("needs a file in the avatar field", async () => {
		const missing = await upload(null);
		const text = await upload("not a file");

		expect(missing.status).toBe(400);
		expect(text.status).toBe(400);
		expect(storage.calls).toEqual([]);
	});

	it("takes only JPEG, PNG, WebP and GIF", async () => {
		for (const type of ["image/svg+xml", "text/html", "application/pdf"]) {
			const response = await upload(image(type));
			expect(response.status).toBe(400);
		}
		expect(storage.calls).toEqual([]);
	});

	it("refuses a file over 5 MB and takes one of exactly 5 MB", async () => {
		const tooLarge = await upload(image("image/png", 5 * 1024 * 1024 + 1));
		expect(tooLarge.status).toBe(400);
		expect(storage.calls).toEqual([]);

		const atLimit = await upload(image("image/png", 5 * 1024 * 1024));
		expect(atLimit.status).toBe(200);
	});

	it("stores the file under the folder of the user and saves its public URL", async () => {
		const response = await upload(image("image/jpeg"));
		const body = (await response.json()) as { image: string };

		expect(response.status).toBe(200);
		expect(storage.calls).toHaveLength(1);
		const [put] = storage.calls;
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
		storage.expectReplaced(newAvatarKey("png"), "avatars/avatar-user/old.png");
	});

	it("leaves an avatar from a sign-in provider alone", async () => {
		storedImage = "https://avatars.githubusercontent.com/u/1";
		await upload(image("image/png"));

		expect(storage.commands()).toEqual(["put"]);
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
			storage.calls = [];
			const response = await upload(image("image/png"));
			expect(response.status).toBe(200);
			expect(storage.commands()).toEqual(["put"]);
		}
	});

	it("still saves the new avatar when the old one cannot be removed", async () => {
		storedImage = `${PUBLIC_URL}/avatars/avatar-user/old.png`;
		storage.failDelete = new Error("delete refused");
		const response = await upload(image("image/webp"));

		expect(response.status).toBe(200);
		expect(updates).toHaveLength(1);
	});

	it("keeps the old avatar when the new one is not saved", async () => {
		storedImage = `${PUBLIC_URL}/avatars/avatar-user/old.png`;
		failUpdate = true;
		const response = await upload(image("image/png"));

		expect(response.status).toBe(500);
		expect(storage.commands()).toEqual(["put"]);
	});

	it("answers 502 without the storage error text and changes nothing when the upload fails", async () => {
		storage.failPut = new Error(
			"AccessDenied for account 1234 on bucket avatars"
		);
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
		storage.expectDeletedOnly("avatars/avatar-user/current.png");
		expect(updates).toEqual([{ image: null }]);
	});

	it("keeps the stored avatar when the removal is not saved", async () => {
		storedImage = `${PUBLIC_URL}/avatars/avatar-user/current.png`;
		failUpdate = true;
		const response = await profile.request("/avatar", { method: "DELETE" });

		expect(response.status).toBe(500);
		expect(storage.calls).toEqual([]);
	});

	it("clears a provider avatar without touching storage", async () => {
		storedImage = "https://lh3.googleusercontent.com/a/photo";
		const response = await profile.request("/avatar", { method: "DELETE" });

		expect(response.status).toBe(200);
		expect(storage.calls).toEqual([]);
		expect(updates).toEqual([{ image: null }]);
	});

	it("clears the image without touching storage when storage is not configured", async () => {
		storedImage = `${PUBLIC_URL}/avatars/avatar-user/current.png`;
		storage.env.R2_SECRET_ACCESS_KEY = undefined;
		const response = await profile.request("/avatar", { method: "DELETE" });

		expect(response.status).toBe(200);
		expect(storage.calls).toEqual([]);
		expect(updates).toEqual([{ image: null }]);
	});

	it("never deletes a stored file outside the folder of the user", async () => {
		storedImage = `${PUBLIC_URL}/avatars/other-user/photo.png`;
		const response = await profile.request("/avatar", { method: "DELETE" });

		expect(response.status).toBe(200);
		expect(storage.calls).toEqual([]);
		expect(updates).toEqual([{ image: null }]);
	});

	it("still clears the image when storage refuses the delete", async () => {
		storedImage = `${PUBLIC_URL}/avatars/avatar-user/current.png`;
		storage.failDelete = new Error("delete refused");
		const response = await profile.request("/avatar", { method: "DELETE" });

		expect(response.status).toBe(200);
		expect(updates).toEqual([{ image: null }]);
	});
});
