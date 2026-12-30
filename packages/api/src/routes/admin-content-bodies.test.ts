import { beforeEach, describe, expect, it, mock } from "bun:test";
import { appWithViewer } from "../../test-fixtures/test-app.ts";

// What the admin news and brand routes hand to the database: the validated
// form fields under $set, never the request body as it came.

const ID = "0123456789abcdef01234567";
const OBJECT_ID_RE = /^[a-f0-9]{24}$/;

type Row = Record<string, unknown>;
const calls: { model: string; method: string; args: unknown[] }[] = [];
const note = (model: string, method: string, args: unknown[]) => {
	calls.push({ model, method, args });
};
const notifyNewsPublished = mock((_ids: readonly string[]) =>
	Promise.resolve()
);
const stored = (fields: Row): Row => ({
	_id: { toString: () => ID },
	status: "draft",
	...fields,
});

const News = {
	// No story has the source page yet.
	findOne: mock(() => ({
		select: () => ({ lean: () => Promise.resolve(null) }),
	})),
	create: mock((fields: Row) => {
		note("News", "create", [fields]);
		return stored(fields);
	}),
	findByIdAndUpdate: mock((id: string, update: Row, options: Row) => {
		note("News", "findByIdAndUpdate", [id, update, options]);
		return stored((update.$set as Row | undefined) ?? {});
	}),
};
const Brand = {
	base: { isValidObjectId: (id: string) => OBJECT_ID_RE.test(id) },
	findByIdAndUpdate: mock((id: string, update: Row, options: Row) => {
		note("Brand", "findByIdAndUpdate", [id, update, options]);
		return stored((update.$set as Row | undefined) ?? {});
	}),
};
const AuditLog = { create: mock((entry: Row) => entry) };

mock.module("@updatenight/db", () => ({ AuditLog, Brand, News }));
mock.module("../lib/story-outlet-link.ts", () => ({
	linkCreatedStory: mock(() => Promise.resolve()),
	relinkEditedStory: mock(() => Promise.resolve()),
	storyBeforeEdit: mock(() => Promise.resolve(undefined)),
}));
mock.module("../lib/indexnow-publish.ts", () => ({
	notifyNewsPublished,
}));
mock.module("../lib/outlet-brands.ts", () => ({
	unlinkStoriesOf: mock(() => Promise.resolve()),
}));

const { adminNews } = await import("./admin-news.ts");
const { adminBrands } = await import("./admin-brands.ts");

const viewer = () => ({
	id: "admin-test-user",
	email: "admin@example.test",
	role: "admin",
});
const news = appWithViewer("/admin", adminNews, viewer);
const brands = appWithViewer("/admin", adminBrands, viewer);

const send = (
	app: typeof news,
	method: "PATCH" | "POST",
	path: string,
	body: unknown
) =>
	app.request(path, {
		method,
		headers: { "Content-Type": "application/json" },
		body: typeof body === "string" ? body : JSON.stringify(body),
	});

const story = {
	title: "A new model",
	summary: "What it does.",
	sourceUrl: "https://example.com/post",
	sourceName: "Example",
	postedAt: "2026-12-06",
	topics: "ai, agents",
	status: "draft",
};

beforeEach(() => {
	calls.length = 0;
	notifyNewsPublished.mockClear();
});

describe("POST /admin/news", () => {
	it("stores the form fields and the time, and nothing else from the body", async () => {
		const response = await send(news, "POST", "/admin/news", {
			...story,
			_id: "ffffffffffffffffffffffff",
			aiProcessed: true,
			image: "https://evil.example/x.png",
			ingestedAt: "1999-01-01",
			$where: "sleep(1000)",
		});

		expect(response.status).toBe(201);
		expect(calls).toHaveLength(1);
		const [fields] = calls[0]?.args as [Row];
		expect(Object.keys(fields).sort()).toEqual([
			"ingestedAt",
			"postedAt",
			"source",
			"sourceKey",
			"sourceName",
			"sourceUrl",
			"status",
			"summary",
			"title",
			"topics",
		]);
		expect(fields.source).toEqual({ kind: "manual" });
		expect(fields.topics).toEqual(["ai", "ai-agents"]);
		expect(fields.postedAt).toEqual(new Date("2026-12-06"));
		expect((fields.ingestedAt as Date).getFullYear()).toBeGreaterThan(2000);
	});

	it.each([
		["a title that is an operator", { ...story, title: { $ne: "" } }],
		["no summary", { ...story, summary: undefined }],
		["a date that is none", { ...story, postedAt: "soon" }],
		["a body that is a list", [story]],
		["a body that is no JSON", "{title:"],
	])("answers 400 to %s and writes nothing", async (_name, body) => {
		const response = await send(news, "POST", "/admin/news", body);

		expect(response.status).toBe(400);
		expect(calls).toHaveLength(0);
	});
});

describe("the search engine ping of a story", () => {
	it("names a story that is created published, and no draft", async () => {
		await send(news, "POST", "/admin/news", story);
		expect(notifyNewsPublished).not.toHaveBeenCalled();

		await send(news, "POST", "/admin/news", { ...story, status: "published" });
		expect(notifyNewsPublished.mock.calls).toEqual([[[ID]]]);
	});

	it("names a story that is published later", async () => {
		await send(news, "PATCH", `/admin/news/${ID}`, { status: "published" });
		expect(notifyNewsPublished.mock.calls).toEqual([[[ID]]]);
	});
});

describe("PATCH /admin/news/:id", () => {
	it("sets only the validated fields, under $set", async () => {
		const response = await send(news, "PATCH", `/admin/news/${ID}`, {
			status: "published",
			topics: "one, two",
			$set: { aiProcessed: true },
			$unset: { summary: 1 },
			aiModel: "x",
		});

		expect(response.status).toBe(200);
		expect(calls).toHaveLength(1);
		expect(calls[0]?.args).toEqual([
			ID,
			{ $set: { status: "published", topics: ["one", "two"] } },
			{ new: true },
		]);
	});

	it("answers 400 to a wrong type and writes nothing", async () => {
		const response = await send(news, "PATCH", `/admin/news/${ID}`, {
			status: { $ne: "draft" },
		});

		expect(response.status).toBe(400);
		expect(calls).toHaveLength(0);
	});
});

describe("PATCH /admin/brands/:id", () => {
	it("sets only the validated fields, under $set", async () => {
		const response = await send(brands, "PATCH", `/admin/brands/${ID}`, {
			name: " Acme ",
			slug: "acme",
			website: "",
			description: "Tools.",
			verified: true,
			orgId: "someone-else",
			outletKey: "techcrunch.com",
			$set: { createdFrom: "news" },
		});

		expect(response.status).toBe(200);
		expect(calls).toHaveLength(1);
		expect(calls[0]?.args).toEqual([
			ID,
			{
				$set: {
					name: "Acme",
					slug: "acme",
					website: "",
					description: "Tools.",
					verified: true,
				},
			},
			{ new: true },
		]);
	});

	it("answers 400 to a wrong type and writes nothing", async () => {
		const response = await send(brands, "PATCH", `/admin/brands/${ID}`, {
			verified: "yes",
		});

		expect(response.status).toBe(400);
		expect(calls).toHaveLength(0);
	});

	it("answers 404 to an id that is none, as before", async () => {
		const response = await send(brands, "PATCH", "/admin/brands/nope", {
			verified: true,
		});

		expect(response.status).toBe(404);
		expect(calls).toHaveLength(0);
	});
});
