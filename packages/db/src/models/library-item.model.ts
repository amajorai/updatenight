import mongoose from "mongoose";
import {
	LIBRARY_ITEM_SOURCES,
	LIBRARY_ITEM_TYPES,
} from "../library-item-kinds.ts";

const { Schema } = mongoose;

// A page, link, image or selection a person saved from the browser
// extension into their private library. Only its owner can read it: every
// route filters on userId. See apps/web/docs/self-library-contract-extension.md.

const libraryItemSchema = new Schema(
	{
		userId: { type: String, required: true },
		url: { type: String, required: true, maxlength: 2048 },
		// The address without scheme, www., hash or trailing slash: what makes
		// two saves of one page the same save.
		urlKey: { type: String, required: true, maxlength: 2048 },
		canonicalUrl: { type: String, default: null, maxlength: 2048 },
		canonicalKey: { type: String, default: null, maxlength: 2048 },
		// Both keys together, for the unique index below. Saves from before
		// this field have none.
		pageKeys: { type: [String], default: undefined },
		title: { type: String, required: true, maxlength: 500 },
		description: { type: String, default: "", maxlength: 2000 },
		cover: { type: String, default: null, maxlength: 2048 },
		favicon: { type: String, default: null, maxlength: 2048 },
		siteName: { type: String, default: null, maxlength: 200 },
		type: { type: String, enum: LIBRARY_ITEM_TYPES, required: true },
		tags: { type: [String], default: [] },
		note: { type: String, default: "", maxlength: 10_000 },
		folderId: { type: String, default: null },
		entryId: { type: String, default: null },
		selection: { type: String, default: null, maxlength: 10_000 },
		imageUrl: { type: String, default: null, maxlength: 2048 },
		source: { type: String, enum: LIBRARY_ITEM_SOURCES, required: true },
	},
	{ timestamps: true, versionKey: false }
);

// One save per page and person.
libraryItemSchema.index({ userId: 1, urlKey: 1 }, { unique: true });
libraryItemSchema.index(
	{ userId: 1, canonicalKey: 1 },
	{ partialFilterExpression: { canonicalKey: { $type: "string" } } }
);
// Also when one save has the page's address and the other names it as the
// canonical one: no two saves of a person share a key.
libraryItemSchema.index(
	{ userId: 1, pageKeys: 1 },
	{ unique: true, partialFilterExpression: { pageKeys: { $exists: true } } }
);
// The library list, newest first.
libraryItemSchema.index({ userId: 1, _id: -1 });

const LibraryItem =
	mongoose.models.LibraryItem ??
	mongoose.model("LibraryItem", libraryItemSchema, "library_items");

export type LibraryItemRecord = mongoose.InferSchemaType<
	typeof libraryItemSchema
> & { _id: mongoose.Types.ObjectId };

export { LibraryItem };
