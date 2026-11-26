import { describe, expect, it } from "bun:test";
import {
	loadDiscoveryPreferences,
	type PreferenceStorage,
	storeDiscoveryPreferences,
	VIEW_MODES,
} from "./discovery-settings.ts";

function memoryStorage(): PreferenceStorage & { values: Map<string, string> } {
	const values = new Map<string, string>();
	return {
		getItem: (key) => values.get(key) ?? null,
		setItem: (key, value) => values.set(key, value),
		values,
	};
}

describe("discovery display preferences", () => {
	it("persists and restores each view mode and centered layout", () => {
		const storage = memoryStorage();
		for (const viewMode of VIEW_MODES) {
			const expected = { viewMode, centered: viewMode === "masonry" };
			expect(storeDiscoveryPreferences("tools", expected, () => storage)).toBe(
				true
			);
			expect(
				loadDiscoveryPreferences(
					"tools",
					{ viewMode: "carousel", centered: false },
					() => storage
				)
			).toEqual(expected);
		}
	});

	it("keeps preferences separate for each browse surface", () => {
		const storage = memoryStorage();
		storeDiscoveryPreferences(
			"tools",
			{ viewMode: "grid", centered: true },
			() => storage
		);

		expect(
			loadDiscoveryPreferences(
				"library",
				{ viewMode: "list", centered: false },
				() => storage
			)
		).toEqual({ viewMode: "list", centered: false });
	});

	it("uses defaults for corrupt stored values", () => {
		const storage = memoryStorage();
		storage.values.set("toolsViewMode", "table");
		storage.values.set("toolsCentered", "sometimes");

		expect(
			loadDiscoveryPreferences(
				"tools",
				{ viewMode: "carousel", centered: true },
				() => storage
			)
		).toEqual({ viewMode: "carousel", centered: true });
	});

	it("falls back when browser storage is unavailable", () => {
		const defaults = { viewMode: "grid" as const, centered: false };
		const getStorage = () => {
			throw new Error("Storage is disabled");
		};

		expect(loadDiscoveryPreferences("tools", defaults, getStorage)).toEqual(
			defaults
		);
		expect(storeDiscoveryPreferences("tools", defaults, getStorage)).toBe(
			false
		);
	});
});
