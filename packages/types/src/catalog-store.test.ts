import { describe, expect, it } from "bun:test";
import {
	CATALOG_STORE_LIMITS,
	parseCatalogStoreManifest,
} from "./catalog-store.ts";

function entry(
	overrides: Record<string, unknown> = {}
): Record<string, unknown> {
	return {
		categories: ["agents"],
		description: "A catalog entry.",
		homepageUrl: "https://example.com",
		kind: "tool",
		name: "Example Tool",
		pricing: "open-source",
		screenshots: [],
		slug: "example-tool",
		tagline: "A test entry.",
		tags: ["example"],
		...overrides,
	};
}

function manifest(entries: Record<string, unknown>[]): Record<string, unknown> {
	return { entries, schemaVersion: 1 };
}

describe("catalog store manifest validation", () => {
	it("parses entries and bounded install file bundles", () => {
		const parsed = parseCatalogStoreManifest(
			manifest([
				entry({
					installFiles: {
						files: [
							{ content: "export const ready = true;\n", path: "src/index.ts" },
						],
						integrationPlan: "Add the export to the package entry point.",
					},
				}),
			])
		);

		expect(parsed.entries[0]?.installFiles).toEqual({
			files: [
				{ content: "export const ready = true;\n", path: "src/index.ts" },
			],
			integrationPlan: "Add the export to the package entry point.",
		});
	});

	it("requires each component to point to a component library in the manifest", () => {
		const library = entry({
			kind: "component-library",
			name: "Example UI",
			slug: "example-ui",
		});
		const component = entry({
			componentLibrarySlug: "example-ui",
			componentPreview: { demoId: "button", type: "demo" },
			componentSlug: "button",
			kind: "component",
			name: "Button",
			slug: "example-ui-button",
		});

		const parsed = parseCatalogStoreManifest(manifest([library, component]));
		expect(parsed.entries[1]?.componentLibrarySlug).toBe("example-ui");
	});

	it("keeps the fill colour of an image preview and refuses a bad one", () => {
		const library = entry({
			kind: "component-library",
			name: "Example UI",
			slug: "example-ui",
		});
		const component = (componentPreview: Record<string, unknown>) =>
			entry({
				componentLibrarySlug: "example-ui",
				componentPreview,
				componentSlug: "card",
				kind: "component",
				name: "Card",
				slug: "example-ui-card",
			});
		const image = {
			background: "#f9efd8",
			type: "image",
			url: "https://example.com/card.webp",
		};

		const parsed = parseCatalogStoreManifest(
			manifest([library, component(image)])
		);
		expect(parsed.entries[1]?.componentPreview).toEqual({
			background: "#f9efd8",
			type: "image",
			url: "https://example.com/card.webp",
		});
		expect(() =>
			parseCatalogStoreManifest(
				manifest([library, component({ ...image, background: "red" })])
			)
		).toThrow("must be a #rrggbb colour");
		expect(() =>
			parseCatalogStoreManifest(
				manifest([library, component({ ...image, type: "video" })])
			)
		).toThrow("must be a #rrggbb colour");
		expect(() =>
			parseCatalogStoreManifest(
				manifest([
					library,
					component({ background: "#ffffff", demoId: "button", type: "demo" }),
				])
			)
		).toThrow("invalid demo preview");
	});

	it("rejects duplicate kind and slug identities", () => {
		expect(() =>
			parseCatalogStoreManifest(
				manifest([entry(), entry({ name: "Duplicate" })])
			)
		).toThrow("duplicates tool/example-tool");
	});

	it("rejects components with a missing parent library", () => {
		expect(() =>
			parseCatalogStoreManifest(
				manifest([
					entry({
						componentLibrarySlug: "missing-ui",
						componentSlug: "button",
						kind: "component",
						slug: "missing-ui-button",
					}),
				])
			)
		).toThrow("component library that is not in the manifest");
	});

	it("rejects traversal, absolute, git metadata, and case-colliding paths", () => {
		for (const unsafePath of [
			"../outside.ts",
			"/etc/passwd",
			"C:/temp/file.ts",
			".git/config",
		]) {
			expect(() =>
				parseCatalogStoreManifest(
					manifest([
						entry({
							installFiles: { files: [{ content: "x", path: unsafePath }] },
						}),
					])
				)
			).toThrow("safe relative path");
		}

		expect(() =>
			parseCatalogStoreManifest(
				manifest([
					entry({
						installFiles: {
							files: [
								{ content: "one", path: "src/Install.ts" },
								{ content: "two", path: "src/install.ts" },
							],
						},
					}),
				])
			)
		).toThrow("duplicates another file path");
	});

	it("enforces per-file and total install bundle size limits", () => {
		expect(() =>
			parseCatalogStoreManifest(
				manifest([
					entry({
						installFiles: {
							files: [
								{
									content: "x".repeat(CATALOG_STORE_LIMITS.fileBytes + 1),
									path: "large.txt",
								},
							],
						},
					}),
				])
			)
		).toThrow("content exceeds");

		expect(() =>
			parseCatalogStoreManifest(
				manifest([
					entry({
						installFiles: {
							files: [
								{
									content: "x".repeat(CATALOG_STORE_LIMITS.fileBytes),
									path: "one.txt",
								},
								{
									content: "x".repeat(CATALOG_STORE_LIMITS.fileBytes),
									path: "two.txt",
								},
								{
									content: "x".repeat(CATALOG_STORE_LIMITS.fileBytes),
									path: "three.txt",
								},
								{
									content: "x".repeat(CATALOG_STORE_LIMITS.fileBytes),
									path: "four.txt",
								},
								{
									content: "x".repeat(CATALOG_STORE_LIMITS.fileBytes),
									path: "five.txt",
								},
							],
						},
					}),
				])
			)
		).toThrow("files exceeds");
	});
});
