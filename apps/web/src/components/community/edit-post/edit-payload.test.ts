import { describe, expect, test } from "bun:test";
import type { PendingPhoto } from "../post-photos/photo-rules";
import { buildEditPayload, photosChanged, photosOfPost } from "./edit-payload";

const attachment = (id: string, alt = "") => ({
	alt,
	height: 30,
	id,
	url: `https://files.example.test/${id}.png`,
	width: 40,
});

const post = {
	attachments: [attachment("one", "My desk"), attachment("two")],
	body: "Shipped #setup",
	tags: ["tools", "setup"],
};

/** The strip as the editor fills it from the post. */
const strip = (): PendingPhoto[] =>
	photosOfPost(post).map((photo) => ({
		...photo,
		key: photo.id,
		preview: photo.url,
		status: "ready",
	}));

const words = (text: string) => ({ markdown: text, text });

describe("an edit of a post", () => {
	test("leaves the photos out while they are as they were", () => {
		const payload = buildEditPayload(words("New #setup"), strip(), post);
		expect(payload).toEqual({ body: "New #setup", tags: ["tools", "setup"] });
	});

	test("follows the hashtags of the new words and keeps the other tags", () => {
		const payload = buildEditPayload(words("New #launch"), strip(), post);
		expect(payload.tags).toEqual(["tools", "launch"]);
	});

	test("lets go of a styled hashtag that was taken out of the words", () => {
		const styled = { ...post, body: "New **#setup** and _#beta_" };
		const tagged = { ...styled, tags: ["setup", "beta", "apart"] };
		const payload = buildEditPayload(words("New #beta"), strip(), tagged);
		expect(payload.tags).toEqual(["apart", "beta"]);
	});

	test("sends all photos in order once one moved, left or got a description", () => {
		const [one, two] = strip() as [PendingPhoto, PendingPhoto];
		const sent = (photos: PendingPhoto[]) =>
			buildEditPayload(words("x"), photos, post).attachments;

		expect(sent([two, one])).toEqual([
			{ id: "two" },
			{ alt: "My desk", id: "one" },
		]);
		expect(sent([two])).toEqual([{ id: "two" }]);
		expect(sent([])).toEqual([]);
		expect(sent([one, { ...two, alt: "The lamp " }])).toEqual([
			{ alt: "My desk", id: "one" },
			{ alt: "The lamp", id: "two" },
		]);
	});

	test("a post without photos has nothing to change", () => {
		const plain = { body: "Hi", tags: [] };
		expect(photosOfPost(plain)).toEqual([]);
		expect(photosChanged([], plain)).toBe(false);
	});
});
