import { describe, expect, test } from "bun:test";
import type { PostVersionContent } from "@updatenight/types";
import { versionChanges } from "./version-changes";

const photo = (id: string, alt = "") => ({
	alt,
	height: 30,
	id,
	url: `https://files.example.test/${id}.png`,
	width: 40,
});

const version = (
	more: Partial<PostVersionContent> = {}
): PostVersionContent => ({
	attachments: [],
	body: "Hello",
	tags: [],
	type: "discussion",
	...more,
});

describe("what a version changed", () => {
	test("is nothing for the first one and after one that can not be read", () => {
		const first = version({ attachments: [photo("a")], tags: ["ship"] });
		for (const before of [null, undefined]) {
			expect(versionChanges(first, before)).toEqual({
				body: [{ kind: "same", text: "Hello" }],
				photos: [{ kind: "same", photo: photo("a") }],
				photosMoved: false,
				tags: [{ kind: "same", text: "ship" }],
			});
		}
	});

	test("shows the text as it was written, not as it is saved", () => {
		const { body } = versionChanges(
			version({ body: "5 \\* 3 for [@Ada \\_L](user://ada) now" }),
			version({ body: "5 \\* 3 for [@Ada \\_L](user://ada)" })
		);
		expect(body).toEqual([
			{ kind: "same", text: "5 * 3 for @Ada _L" },
			{ kind: "added", text: " now" },
		]);
	});

	test("shows photos that came and went, and a new description", () => {
		const { photos, photosMoved } = versionChanges(
			version({ attachments: [photo("b", "My desk"), photo("c")] }),
			version({ attachments: [photo("a"), photo("b")] })
		);
		expect(photos).toEqual([
			{
				alt: [{ kind: "added", text: "My desk" }],
				kind: "same",
				photo: photo("b", "My desk"),
			},
			{ kind: "added", photo: photo("c") },
			{ kind: "removed", photo: photo("a") },
		]);
		expect(photosMoved).toBe(false);
	});

	test("says when the same photos are in another order", () => {
		const now = version({ attachments: [photo("b"), photo("a")] });
		const old = version({ attachments: [photo("a"), photo("b")] });
		expect(versionChanges(now, old).photosMoved).toBe(true);
	});

	test("shows tags and the kind of post that changed", () => {
		const { tags, typeBefore } = versionChanges(
			version({ tags: ["web", "new"], type: "launch" }),
			version({ tags: ["old", "web"] })
		);
		expect(tags).toEqual([
			{ kind: "same", text: "web" },
			{ kind: "added", text: "new" },
			{ kind: "removed", text: "old" },
		]);
		expect(typeBefore).toBe("discussion");
	});
});
