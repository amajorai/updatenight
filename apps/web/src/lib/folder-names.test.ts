import { describe, expect, it } from "bun:test";
import { folderFirst, folderNamed, withFolderId } from "./folder-names";

const WORK = { _id: "a1", name: "Work" };
const LATER = { _id: "b2", name: "Later" };

describe("folderNamed", () => {
	it("finds the folder an earlier try made, spaces around the name aside", () => {
		expect(folderNamed([LATER, WORK], " Work ")).toEqual(WORK);
	});

	it("tells names apart by their letters", () => {
		expect(folderNamed([WORK], "work")).toBeNull();
		expect(folderNamed([WORK], "Works")).toBeNull();
	});

	it("finds nothing in an answer that is no list", () => {
		expect(folderNamed(null, "Work")).toBeNull();
		expect(folderNamed({ error: "Not now" }, "Work")).toBeNull();
	});
});

describe("folderFirst", () => {
	it("puts a new folder first", () => {
		expect(folderFirst(WORK, [LATER])).toEqual([WORK, LATER]);
		expect(folderFirst(WORK, null)).toEqual([WORK]);
	});

	it("lists a folder that was there already once", () => {
		expect(folderFirst(WORK, [LATER, WORK])).toEqual([WORK, LATER]);
	});
});

describe("withFolderId", () => {
	it("adds the folder once", () => {
		expect(withFolderId(["b2"], "a1")).toEqual(["b2", "a1"]);
		expect(withFolderId(["b2", "a1"], "a1")).toEqual(["b2", "a1"]);
	});
});
