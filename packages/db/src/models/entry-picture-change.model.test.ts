import { describe, expect, it } from "bun:test";
import mongoose from "mongoose";
import { EntryPictureChange } from "./entry-picture-change.model";

describe("entry picture changes", () => {
	it("are found by job and state, newest first", () => {
		expect(
			EntryPictureChange.schema.indexes().map(([keys]) => keys)
		).toContainEqual({ job: 1, state: 1, _id: -1 });
	});

	it("keep the values before a first picture, which are none", () => {
		const change = new EntryPictureChange({
			after: { componentPreview: { type: "image", url: "https://a.dev/1" } },
			before: {},
			entryId: new mongoose.Types.ObjectId(),
			job: "preview",
		});

		expect(change.validateSync()).toBeUndefined();
		expect(change.toObject()).toMatchObject({ before: {}, state: "written" });
	});
});
