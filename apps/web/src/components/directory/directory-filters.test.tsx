import { describe, expect, it } from "bun:test";
import { Children, isValidElement, type ReactNode } from "react";
import { DIRECTORY_TYPES } from "@/src/lib/directory";
import { DirectoryFilters } from "./directory-filters";

const [everything] = DIRECTORY_TYPES;

/** The key and the starting value of the search field for a search. */
function searchField(q?: string): { key: string | null; value: unknown } {
	const fields: { key: string | null; value: unknown }[] = [];
	const walk = (node: ReactNode) => {
		for (const child of Children.toArray(node)) {
			if (!isValidElement<Record<string, unknown>>(child)) {
				continue;
			}
			if (child.type === "input" && child.props.name === "q") {
				fields.push({ key: child.key, value: child.props.defaultValue });
			}
			walk(child.props.children as ReactNode);
		}
	};
	walk(DirectoryFilters({ categories: [], counts: {}, q, type: everything }));
	expect(fields).toHaveLength(1);
	return fields[0] as { key: string | null; value: unknown };
}

describe("the search field of the directory", () => {
	it("starts anew when the search changes or is cleared", () => {
		const react = searchField("react");
		const vue = searchField("vue");
		const cleared = searchField();
		expect(react.value).toBe("react");
		expect(cleared.value).toBeUndefined();
		// React builds a new field for a new key, so typed words do not stay.
		expect(new Set([react.key, vue.key, cleared.key]).size).toBe(3);
	});

	it("stays the same field while the search is the same", () => {
		expect(searchField("react").key).toBe(searchField("react").key);
	});
});
