import { beforeEach, describe, expect, it, mock } from "bun:test";
import { Hono } from "hono";
import type { AppEnv } from "../src/types.ts";

type TestDocument = Record<string, unknown>;
type TestRole = "admin" | "editor" | undefined;

interface StoredBrand extends TestDocument {
	_id: string;
	name: string;
	slug: string;
}

interface StorageCall {
	clientConfig: TestDocument;
	command: unknown;
}

const brands: StoredBrand[] = [];
const storageCalls: StorageCall[] = [];
const storageEnv = {
	R2_ACCOUNT_ID: "test-account",
	R2_ACCESS_KEY_ID: "test-access-key",
	R2_SECRET_ACCESS_KEY: "test-secret-key",
	R2_BUCKET: "test-bucket",
	R2_PUBLIC_URL: "https://cdn.example.test",
};
const logoUrlPattern =
	/^https:\/\/cdn\.example\.test\/brand-logos\/aaaaaaaaaaaaaaaaaaaaaaaa\/[\da-f-]+\.png$/i;

function isRecord(value: unknown): value is TestDocument {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

function findBrand(slug: string): StoredBrand | undefined {
	return brands.find((brand) => brand.slug === slug);
}

function applySet(document: TestDocument, operation: unknown): void {
	if (isRecord(operation) && isRecord(operation.$set)) {
		Object.assign(document, operation.$set);
	}
}

const connectMongo = mock(() => Promise.resolve());
const findOne = mock((filter: TestDocument) => {
	const brand = findBrand(String(filter.slug));
	return Promise.resolve(brand ?? null);
});
const createBrand = mock((input: TestDocument) => {
	const brand: StoredBrand = {
		...input,
		_id: "bbbbbbbbbbbbbbbbbbbbbbbb",
		name: String(input.name),
		slug: String(input.slug),
	};
	brands.push(brand);
	return Promise.resolve(brand);
});
const updateBySlug = mock((filter: TestDocument, operation: unknown) => {
	const brand = findBrand(String(filter.slug));
	if (brand) {
		applySet(brand, operation);
	}
	return Promise.resolve(brand ?? null);
});
const deleteById = mock((filter: TestDocument) => {
	const brand = brands.find((item) => item._id === filter._id);
	if (brand) {
		brands.splice(brands.indexOf(brand), 1);
	}
	return Promise.resolve({ deletedCount: brand ? 1 : 0 });
});
// The news stories of a deleted publisher lose their outlet.
const unlinkStories = mock((_filter: TestDocument, _update: TestDocument) =>
	Promise.resolve({ modifiedCount: 0 })
);
// Its entries lose their maker.
const unlinkEntries = mock((_filter: TestDocument, _update: TestDocument) =>
	Promise.resolve({ modifiedCount: 0 })
);
const updateById = mock((id: string, operation: unknown) => {
	const brand = brands.find((item) => item._id === id);
	if (brand) {
		applySet(brand, operation);
	}
	return Promise.resolve(brand ?? null);
});

class FakePutObjectCommand {
	readonly input: TestDocument;

	constructor(input: TestDocument) {
		this.input = input;
	}
}

class FakeDeleteObjectCommand {
	readonly input: TestDocument;

	constructor(input: TestDocument) {
		this.input = input;
	}
}

class FakeS3Client {
	private readonly clientConfig: TestDocument;

	constructor(clientConfig: TestDocument) {
		this.clientConfig = clientConfig;
	}

	send(command: unknown): Promise<void> {
		storageCalls.push({ clientConfig: this.clientConfig, command });
		return Promise.resolve();
	}
}

mock.module("@updatenight/db", () => ({
	connectMongo,
	Brand: {
		create: createBrand,
		deleteOne: deleteById,
		findOne,
		findOneAndUpdate: updateBySlug,
		findByIdAndUpdate: updateById,
	},
	Entry: { updateMany: unlinkEntries },
	News: { updateMany: unlinkStories },
}));
mock.module("@updatenight/env/server", () => ({ env: storageEnv }));
mock.module("@aws-sdk/client-s3", () => ({
	CopyObjectCommand: class {},
	DeleteObjectCommand: FakeDeleteObjectCommand,
	PutObjectCommand: FakePutObjectCommand,
	S3Client: FakeS3Client,
}));

const { brands: brandsRoute } = await import("../src/routes/brands.ts");

function resetState(): void {
	brands.splice(0, brands.length);
	brands.push(
		{
			_id: "aaaaaaaaaaaaaaaaaaaaaaaa",
			name: "Primary Publisher",
			slug: "primary-publisher",
			logo: "https://cdn.example.test/brand-logos/old-logo.png",
			verified: false,
		},
		{
			_id: "cccccccccccccccccccccccc",
			name: "Publisher to Delete",
			slug: "publisher-to-delete",
			verified: false,
		}
	);
	storageCalls.splice(0, storageCalls.length);
	mock.clearAllMocks();
}

function appForRole(role: TestRole) {
	const app = new Hono<AppEnv>();
	app.use("*", async (context, next) => {
		context.set(
			"user",
			role
				? { id: "brand-route-admin", email: "admin@example.test", role }
				: null
		);
		context.set("twoStepCheck", async () => null);
		await next();
	});
	app.route("/brands", brandsRoute);
	return app;
}

function callJson(
	role: TestRole,
	path: string,
	method: string,
	body: unknown
): Promise<Response> {
	const requestPath = path === "/" ? "/brands" : `/brands${path}`;
	return Promise.resolve(
		appForRole(role).request(requestPath, {
			method,
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify(body),
		})
	);
}

function callEmpty(
	role: TestRole,
	path: string,
	method: string
): Promise<Response> {
	return Promise.resolve(
		appForRole(role).request(`/brands${path}`, { method })
	);
}

function callForm(
	role: TestRole,
	path: string,
	formData: FormData
): Promise<Response> {
	return Promise.resolve(
		appForRole(role).request(`/brands${path}`, {
			method: "POST",
			body: formData,
		})
	);
}

beforeEach(resetState);

describe("admin publisher brand API workflows", () => {
	it("creates a publisher through the admin route and rejects editors", async () => {
		const forbidden = await callJson("editor", "/", "POST", {
			name: "Denied Publisher",
			slug: "denied-publisher",
		});
		expect(forbidden.status).toBe(403);
		expect(connectMongo).not.toHaveBeenCalled();
		expect(createBrand).not.toHaveBeenCalled();

		const created = await callJson("admin", "/", "POST", {
			name: "Created Publisher",
			slug: "created-publisher",
			website: "",
			logo: "",
			description: "Created through the authenticated admin API.",
			verified: true,
		});
		expect(created.status).toBe(201);
		const responseBrand: unknown = await created.json();
		expect(responseBrand).toMatchObject({
			_id: "bbbbbbbbbbbbbbbbbbbbbbbb",
			name: "Created Publisher",
			slug: "created-publisher",
			description: "Created through the authenticated admin API.",
			verified: true,
		});
		expect(brands).toContainEqual(
			expect.objectContaining({
				name: "Created Publisher",
				slug: "created-publisher",
				website: undefined,
				logo: undefined,
			})
		);
		expect(findOne).toHaveBeenCalledWith({ slug: "created-publisher" });
		expect(connectMongo).toHaveBeenCalledTimes(1);
	});

	it("updates and deletes only the requested publisher slugs", async () => {
		const deniedUpdate = await callJson(
			"editor",
			"/primary-publisher",
			"PATCH",
			{
				name: "Denied Rename",
			}
		);
		expect(deniedUpdate.status).toBe(403);
		expect(updateBySlug).not.toHaveBeenCalled();

		const updated = await callJson("admin", "/primary-publisher", "PATCH", {
			name: "Updated Publisher",
			website: "https://updated.example.test",
			logo: null,
			verified: true,
		});
		expect(updated.status).toBe(200);
		expect(await updated.json()).toMatchObject({
			_id: "aaaaaaaaaaaaaaaaaaaaaaaa",
			name: "Updated Publisher",
			website: "https://updated.example.test",
			logo: null,
			verified: true,
		});
		expect(findBrand("primary-publisher")).toMatchObject({
			name: "Updated Publisher",
			website: "https://updated.example.test",
			logo: null,
			verified: true,
		});

		const deniedDelete = await callEmpty(
			"editor",
			"/publisher-to-delete",
			"DELETE"
		);
		expect(deniedDelete.status).toBe(403);
		expect(deleteById).not.toHaveBeenCalled();
		expect(unlinkStories).not.toHaveBeenCalled();
		expect(unlinkEntries).not.toHaveBeenCalled();

		const deleted = await callEmpty("admin", "/publisher-to-delete", "DELETE");
		expect(deleted.status).toBe(200);
		expect(await deleted.json()).toEqual({ ok: true });
		const unlinked = [
			[
				{ brandId: { $in: ["cccccccccccccccccccccccc"] } },
				{ $unset: { brandId: 1 } },
			],
		];
		expect(unlinkStories.mock.calls).toEqual(unlinked);
		expect(unlinkEntries.mock.calls).toEqual(unlinked);
		expect(findBrand("publisher-to-delete")).toBeUndefined();
		expect(findBrand("primary-publisher")).toBeDefined();
	});

	it("uploads an image to R2, removes the old object, and saves the new logo URL", async () => {
		const deniedForm = new FormData();
		deniedForm.set(
			"logo",
			new File([new Uint8Array([1, 2, 3])], "logo.png", {
				type: "image/png",
			})
		);
		const denied = await callForm(
			"editor",
			"/primary-publisher/logo",
			deniedForm
		);
		expect(denied.status).toBe(403);
		expect(storageCalls).toHaveLength(0);
		expect(updateById).not.toHaveBeenCalled();

		const formData = new FormData();
		formData.set(
			"logo",
			new File([new Uint8Array([7, 8, 9])], "new-logo.png", {
				type: "image/png",
			})
		);
		const response = await callForm(
			"admin",
			"/primary-publisher/logo",
			formData
		);
		expect(response.status).toBe(200);
		const body: unknown = await response.json();
		if (!isRecord(body) || typeof body.logo !== "string") {
			throw new Error("Expected the logo upload response to contain a URL.");
		}
		const logoUrl = body.logo;
		expect(logoUrl).toMatch(logoUrlPattern);
		expect(findBrand("primary-publisher")?.logo).toBe(logoUrl);
		expect(storageCalls).toHaveLength(2);
		expect(storageCalls[0]?.clientConfig).toMatchObject({
			region: "auto",
			endpoint: "https://test-account.r2.cloudflarestorage.com",
		});
		expect(storageCalls[0]?.command).toBeInstanceOf(FakePutObjectCommand);
		expect(storageCalls[1]?.command).toBeInstanceOf(FakeDeleteObjectCommand);
		if (
			!(
				storageCalls[0]?.command instanceof FakePutObjectCommand &&
				storageCalls[1]?.command instanceof FakeDeleteObjectCommand
			)
		) {
			throw new Error(
				"Expected R2 to receive a new object and old-object deletion."
			);
		}
		expect(storageCalls[0].command.input).toMatchObject({
			Bucket: "test-bucket",
			ContentType: "image/png",
		});
		expect(storageCalls[1].command.input).toEqual({
			Bucket: "test-bucket",
			Key: "brand-logos/old-logo.png",
		});
		expect(updateById).toHaveBeenCalledWith("aaaaaaaaaaaaaaaaaaaaaaaa", {
			$set: { logo: logoUrl },
		});
	});
});
