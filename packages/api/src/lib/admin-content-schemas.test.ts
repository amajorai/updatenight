import { describe, expect, it } from "bun:test";
import {
	adminBrandPatchSchema,
	adminNewsCreateSchema,
	adminNewsPatchSchema,
} from "./admin-content-schemas.ts";

const story = {
	title: "  A new model  ",
	summary: "What it does.",
	sourceUrl: "https://example.com/post",
	sourceName: "Example",
	postedAt: "2026-12-06",
	topics: "ai, models, ,  agents ",
	status: "published",
};

describe("adminNewsCreateSchema", () => {
	it("takes the web form as it is sent", () => {
		const parsed = adminNewsCreateSchema.parse(story);

		expect(parsed).toEqual({
			title: "A new model",
			summary: "What it does.",
			sourceUrl: "https://example.com/post",
			sourceName: "Example",
			postedAt: new Date("2026-12-06"),
			topics: ["ai", "ai-models", "ai-agents"],
			status: "published",
		});
	});

	it("leaves the topics and the status to the model when they are missing", () => {
		const { title, summary, sourceUrl, sourceName, postedAt } = story;
		const parsed = adminNewsCreateSchema.parse({
			title,
			summary,
			sourceUrl,
			sourceName,
			postedAt,
		});

		expect("topics" in parsed).toBe(false);
		expect("status" in parsed).toBe(false);
	});

	it("takes the topics as a list and an outlet id", () => {
		const parsed = adminNewsCreateSchema.parse({
			...story,
			topics: [" ai ", "", "agents"],
			brandId: "0123456789abcdef01234567",
		});

		expect(parsed.topics).toEqual(["ai", "ai-agents"]);
		expect(parsed.brandId).toBe("0123456789abcdef01234567");
	});

	it("drops every field the form does not have", () => {
		const parsed = adminNewsCreateSchema.parse({
			...story,
			_id: "0123456789abcdef01234567",
			$where: "sleep(1000)",
			aiProcessed: true,
			image: "https://evil.example/x.png",
			ingestedAt: "1999-01-01",
			sourceKey: "taken",
			constructor: { prototype: { polluted: true } },
		});

		expect(Object.keys(parsed).sort()).toEqual([
			"postedAt",
			"sourceName",
			"sourceUrl",
			"status",
			"summary",
			"title",
			"topics",
		]);
	});

	it.each([
		["a missing title", { title: undefined }],
		["a blank title", { title: "   " }],
		["a title that is an object", { title: { $ne: "" } }],
		["a summary that is a list", { summary: ["a"] }],
		["a source address that is a number", { sourceUrl: 5 }],
		["a date that is none", { postedAt: "soon" }],
		["a date that is a number", { postedAt: 0 }],
		["a date that is null", { postedAt: null }],
		["a status outside the two", { status: "live" }],
		["topics that are an object", { topics: { $each: ["a"] } }],
		["a topic that is an object", { topics: [{ $gt: "" }] }],
		["an outlet id that is an operator", { brandId: { $ne: null } }],
		["an outlet id that is no id", { brandId: "brand-x" }],
	])("refuses %s", (_name, change) => {
		expect(
			adminNewsCreateSchema.safeParse({ ...story, ...change }).success
		).toBe(false);
	});

	it("refuses a body that is no object", () => {
		for (const body of [null, [], "text", 5]) {
			expect(adminNewsCreateSchema.safeParse(body).success).toBe(false);
		}
	});
});

describe("adminNewsPatchSchema", () => {
	it("takes one field alone, as the publish button and the grid send it", () => {
		expect(adminNewsPatchSchema.parse({ status: "draft" })).toEqual({
			status: "draft",
		});
		expect(adminNewsPatchSchema.parse({ sourceName: " The Verge " })).toEqual({
			sourceName: "The Verge",
		});
	});

	it("takes nothing at all", () => {
		expect(adminNewsPatchSchema.parse({})).toEqual({});
	});

	it("drops update operators and unknown fields", () => {
		const parsed = adminNewsPatchSchema.parse({
			title: "Edited",
			$set: { aiProcessed: true },
			$unset: { summary: 1 },
			$rename: { title: "x" },
			aiModel: "x",
			"source.kind": "agent",
		});

		expect(parsed).toEqual({ title: "Edited" });
	});

	it("refuses a wrong type on any field it knows", () => {
		expect(adminNewsPatchSchema.safeParse({ title: "" }).success).toBe(false);
		expect(adminNewsPatchSchema.safeParse({ status: 1 }).success).toBe(false);
		expect(
			adminNewsPatchSchema.safeParse({ topics: { $push: "x" } }).success
		).toBe(false);
	});
});

describe("adminBrandPatchSchema", () => {
	it("takes the web form as it is sent, blanks included", () => {
		const parsed = adminBrandPatchSchema.parse({
			name: " Acme ",
			slug: "acme",
			website: "",
			description: "",
			verified: true,
		});

		expect(parsed).toEqual({
			name: "Acme",
			slug: "acme",
			website: "",
			description: "",
			verified: true,
		});
	});

	it("drops update operators and the fields the form does not have", () => {
		const parsed = adminBrandPatchSchema.parse({
			verified: false,
			$set: { orgId: "someone-else" },
			orgId: "someone-else",
			outletKey: "techcrunch.com",
			createdFrom: "news",
			logo: "https://evil.example/x.png",
			_id: "0123456789abcdef01234567",
		});

		expect(parsed).toEqual({ verified: false });
	});

	it.each([
		["a blank name", { name: " " }],
		["a name that is an object", { name: { $ne: "" } }],
		["a slug with a slash", { slug: "a/b" }],
		["a slug with a space", { slug: "a b" }],
		["a slug that starts with a dot", { slug: ".well-known" }],
		["a slug with a query", { slug: "acme?x=1" }],
		["a website that is a list", { website: ["https://a.example"] }],
		["a description that is a number", { description: 5 }],
		["verified as text", { verified: "true" }],
	])("refuses %s", (_name, change) => {
		expect(adminBrandPatchSchema.safeParse(change).success).toBe(false);
	});
});
