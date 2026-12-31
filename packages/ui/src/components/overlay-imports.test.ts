import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

/**
 * On phones every menu, popover, dialog and sheet is the bottom drawer. That
 * holds only while screens use the shared parts (DropDrawer, PopoverDrawer,
 * Credenza), so nothing else may draw the desktop-only parts itself.
 */

const ROOT = fileURLToPath(new URL("../../../..", import.meta.url));

/** The desktop-only parts, and the shared parts that may use them. */
const DESKTOP_ONLY: Record<string, string[]> = {
	"@updatenight/ui/components/dialog": ["credenza.tsx", "command.tsx"],
	"@updatenight/ui/components/dropdown-menu": [
		"drop-drawer.tsx",
		"drop-drawer-items.tsx",
		"drop-drawer-shared.tsx",
		"menubar.tsx",
	],
	"@updatenight/ui/components/popover": [
		"popover-drawer.tsx",
		// The tray stands above the heart that is held, on phones too.
		"reaction-tray.tsx",
	],
	"@updatenight/ui/components/sheet": ["credenza.tsx", "sidebar.tsx"],
};

const SOURCE_FILE = /\.tsx?$/;

/** Build output and installed packages are not the app's own code. */
const SKIP = new Set([".next", ".output", ".turbo", "dist", "node_modules"]);

function sourceFiles(dir = "", files: string[] = []): string[] {
	for (const entry of readdirSync(join(ROOT, dir), { withFileTypes: true })) {
		const path = dir ? `${dir}/${entry.name}` : entry.name;
		if (entry.isDirectory()) {
			if (!(SKIP.has(entry.name) || entry.name.startsWith("."))) {
				sourceFiles(path, files);
			}
		} else if (SOURCE_FILE.test(entry.name)) {
			files.push(path);
		}
	}
	return files;
}

describe("overlays use the shared phone-aware parts", () => {
	const files = [...sourceFiles("apps"), ...sourceFiles("packages")];

	test("the scan finds the app's code", () => {
		expect(files.length).toBeGreaterThan(100);
	});

	for (const [module, allowed] of Object.entries(DESKTOP_ONLY)) {
		test(`only the shared parts import ${module}`, () => {
			const users = files.filter((file) => {
				const name = file.split("/").at(-1) ?? "";
				if (allowed.includes(name) || name === "overlay-imports.test.ts") {
					return false;
				}
				return readFileSync(join(ROOT, file), "utf8").includes(`"${module}"`);
			});
			expect(users).toEqual([]);
		});
	}
});
