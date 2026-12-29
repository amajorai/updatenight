import { describe, expect, it } from "bun:test";
import { postIdOf, profileHandleOf, viaOf } from "./post-via";

const ID = "0123456789abcdef01234567";
const NOW = 1_800_000_000_000;
const stored = (more: object = {}) =>
	JSON.stringify({ at: NOW - 60_000, handle: "Ada", postId: ID, ...more });

describe("the post that led to a profile", () => {
	it("counts for its own author, for ten minutes", () => {
		expect(viaOf(stored(), "ada", NOW)).toBe(ID);
		expect(viaOf(stored(), "grace", NOW)).toBeNull();
		expect(viaOf(stored({ at: NOW - 601_000 }), "ada", NOW)).toBeNull();
		expect(viaOf(stored({ at: NOW + 1 }), "ada", NOW)).toBeNull();
	});

	it("ignores what it did not store itself", () => {
		for (const value of [null, "", "{", "null", "7", stored({ postId: "x" })]) {
			expect(viaOf(value, "ada", NOW)).toBeNull();
		}
	});

	it("knows a profile and a post by their address", () => {
		expect(profileHandleOf("/people/ada-l")).toBe("ada-l");
		expect(profileHandleOf("/people/ada/followers")).toBeNull();
		expect(profileHandleOf("/people")).toBeNull();
		expect(postIdOf(`/posts/${ID}`)).toBe(ID);
		expect(postIdOf(`/posts/${ID}/stats`)).toBeNull();
	});
});
