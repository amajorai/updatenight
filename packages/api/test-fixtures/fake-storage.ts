// An in-memory stand-in for the R2 bucket the upload routes write to: the
// classes of @aws-sdk/client-s3 they use, the storage settings of
// @updatenight/env/server and a log of every command sent.
//
// Usage, from the test file before the route is imported:
//   const storage = fakeStorage();
//   mock.module("@aws-sdk/client-s3", () => storage.s3Module);
//   mock.module("@updatenight/env/server", () => ({ env: storage.env }));
//   beforeEach(() => storage.reset());

import { expect } from "bun:test";

export const STORAGE_PUBLIC_URL = "https://cdn.example.test";

export interface StorageCall {
	command: "copy" | "delete" | "get" | "put";
	input: Record<string, unknown>;
}

class StorageCommand {
	readonly input: Record<string, unknown>;
	constructor(input: Record<string, unknown>) {
		this.input = input;
	}
}

export function fakeStorage(bucket = "bucket") {
	class PutObjectCommand extends StorageCommand {}
	class CopyObjectCommand extends StorageCommand {}
	class DeleteObjectCommand extends StorageCommand {}
	class GetObjectCommand extends StorageCommand {}
	const nameOf = (command: StorageCommand): StorageCall["command"] => {
		if (command instanceof PutObjectCommand) {
			return "put";
		}
		if (command instanceof CopyObjectCommand) {
			return "copy";
		}
		return command instanceof GetObjectCommand ? "get" : "delete";
	};
	// Keeps the names of the stored files as the command leaves them.
	const move = (name: StorageCall["command"], input: StorageCall["input"]) => {
		const key = String(input.Key);
		if (name === "copy") {
			const from = String(input.CopySource).slice(bucket.length + 1);
			if (!storage.files.has(from)) {
				throw Object.assign(new Error("no such key"), { name: "NoSuchKey" });
			}
		}
		if (name === "put" || name === "copy") {
			storage.files.add(key);
		}
		if (name === "delete") {
			storage.files.delete(key);
		}
		return {};
	};

	const storage = {
		env: {} as Record<string, string | undefined>,
		calls: [] as StorageCall[],
		// The names of the files in the bucket.
		files: new Set<string>(),
		failCopy: null as Error | null,
		failPut: null as Error | null,
		failDelete: null as Error | null,
		s3Module: {
			CopyObjectCommand,
			DeleteObjectCommand,
			GetObjectCommand,
			PutObjectCommand,
			S3Client: class S3Client {
				async send(command: StorageCommand) {
					const name = nameOf(command);
					storage.calls.push({ command: name, input: command.input });
					const failure = {
						copy: storage.failCopy,
						delete: storage.failDelete,
						get: storage.failDelete,
						put: storage.failPut,
					}[name];
					if (failure) {
						throw failure;
					}
					return await Promise.resolve(move(name, command.input));
				}
			},
		},
		// The commands sent so far, in order.
		commands: () => storage.calls.map((call) => call.command),
		// The input of a command on `key` in the bucket.
		object: (key: string) => ({ Bucket: bucket, Key: key }),
		// Expects an upload that stored a new file under a key matching
		// `newKey` and then removed the earlier file at `oldKey`. Returns the
		// key of the new file.
		expectReplaced(newKey: RegExp, oldKey: string) {
			expect(storage.commands()).toEqual(["put", "delete"]);
			expect(String(storage.calls[0]?.input.Key)).toMatch(newKey);
			expect(storage.calls[1]?.input).toEqual(storage.object(oldKey));
			return String(storage.calls[0]?.input.Key);
		},
		// Expects a removal that deleted the file at `key` and nothing else.
		expectDeletedOnly(key: string) {
			expect(storage.calls).toEqual([
				{ command: "delete", input: storage.object(key) },
			]);
		},
		// Configured storage, no calls and no failures.
		reset() {
			for (const key of Object.keys(storage.env)) {
				delete storage.env[key];
			}
			Object.assign(storage.env, {
				R2_ACCOUNT_ID: "account",
				R2_ACCESS_KEY_ID: "access-key",
				R2_SECRET_ACCESS_KEY: "secret-key",
				R2_BUCKET: bucket,
				R2_PUBLIC_URL: STORAGE_PUBLIC_URL,
			});
			storage.calls = [];
			storage.files.clear();
			storage.failCopy = null;
			storage.failPut = null;
			storage.failDelete = null;
		},
	};
	return storage;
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

// A file of `size` zero bytes named `<name>.<extension of type>`.
export function uploadFile(name: string, type: string, size = 16): File {
	const extension = EXTENSIONS[type] ?? type.split("/")[1];
	return new File([new Uint8Array(size)], `${name}.${extension}`, { type });
}

// A form with one file field, the shape of the logo upload routes.
export function fileForm(field: string, type = "image/png", size = 16) {
	const form = new FormData();
	form.set(field, uploadFile(field, type, size));
	return form;
}
