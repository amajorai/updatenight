import { describe, expect, test } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { isOfflinePage } from "./page-policy";

const PUBLIC_DIR = join(import.meta.dirname, "../../../public");
const HEX_COLOR = /^#[0-9a-f]{6}$/;

interface ManifestIcon {
	purpose?: string;
	sizes: string;
	src: string;
	type: string;
}

interface Manifest {
	background_color: string;
	categories: string[];
	description: string;
	display: string;
	icons: ManifestIcon[];
	id: string;
	lang: string;
	name: string;
	scope: string;
	shortcuts: { name: string; url: string; icons: ManifestIcon[] }[];
	start_url: string;
	theme_color: string;
}

const manifest = JSON.parse(
	readFileSync(join(PUBLIC_DIR, "site.webmanifest"), "utf8")
) as Manifest;

describe("site.webmanifest", () => {
	test("has what an installable app needs", () => {
		expect(manifest.id).toBe("/");
		expect(manifest.start_url).toBe("/");
		expect(manifest.scope).toBe("/");
		expect(manifest.display).toBe("standalone");
		expect(manifest.lang).toBe("en");
		expect(manifest.name).toBe("Update Night");
		expect(manifest.description.length).toBeGreaterThan(20);
		expect(manifest.categories.length).toBeGreaterThan(0);
		expect(manifest.theme_color).toMatch(HEX_COLOR);
		expect(manifest.background_color).toMatch(HEX_COLOR);
	});

	test("icons come in both purposes and in both sizes, and the files exist", () => {
		for (const purpose of ["any", "maskable"]) {
			for (const sizes of ["192x192", "512x512"]) {
				expect(
					manifest.icons.some(
						(icon) => icon.purpose === purpose && icon.sizes === sizes
					)
				).toBe(true);
			}
		}
		const icons = [
			...manifest.icons,
			...manifest.shortcuts.flatMap((shortcut) => shortcut.icons),
		];
		for (const icon of icons) {
			expect(existsSync(join(PUBLIC_DIR, icon.src))).toBe(true);
		}
	});

	test("shortcuts for Tools, News, Saved and Search open pages that work offline", () => {
		expect(manifest.shortcuts.map((shortcut) => shortcut.name)).toEqual([
			"Tools",
			"News",
			"Saved",
			"Search",
		]);
		for (const shortcut of manifest.shortcuts) {
			expect(isOfflinePage(shortcut.url)).toBe(true);
		}
		expect(isOfflinePage(manifest.start_url)).toBe(true);
	});

	test("no em dash in the copy", () => {
		expect(JSON.stringify(manifest)).not.toContain("—");
	});
});
