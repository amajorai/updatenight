import { describe, expect, test } from "bun:test";
import {
	COMPOSER_SIZE_KEY,
	loadComposerSize,
	storeComposerSize,
} from "./composer-size";

function memory(start: Record<string, string> = {}) {
	const values = new Map(Object.entries(start));
	return {
		getItem: (key: string) => values.get(key) ?? null,
		setItem: (key: string, value: string) => {
			values.set(key, value);
		},
	};
}

describe("the size of the composer", () => {
	test("is the dock until someone chose the dialog", () => {
		expect(loadComposerSize(() => memory())).toBe("dock");
		expect(
			loadComposerSize(() => memory({ [COMPOSER_SIZE_KEY]: "huge" }))
		).toBe("dock");
	});

	test("is remembered in both directions", () => {
		const store = memory();
		storeComposerSize("expanded", () => store);
		expect(loadComposerSize(() => store)).toBe("expanded");
		storeComposerSize("dock", () => store);
		expect(loadComposerSize(() => store)).toBe("dock");
	});

	test("does without storage", () => {
		const refused = () => {
			throw new Error("storage is off");
		};
		expect(() => storeComposerSize("expanded", refused)).not.toThrow();
		expect(loadComposerSize(refused)).toBe("dock");
	});
});
