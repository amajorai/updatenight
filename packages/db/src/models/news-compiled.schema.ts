import mongoose from "mongoose";

const { Schema } = mongoose;

/**
 * The article Update Night compiled from several sources of one story, kept
 * on the story itself so the feed shows the story once. Every sentence holds
 * the places in `sources` it comes from; every source is one of the story's
 * own (its sourceUrl or an extraSources entry).
 */
export const newsCompiledSchema = new Schema(
	{
		paragraphs: {
			type: [
				{
					_id: false,
					sentences: [
						{
							_id: false,
							text: { type: String, required: true },
							sources: { type: [Number], required: true },
						},
					],
				},
			],
		},
		sources: {
			type: [
				{
					_id: false,
					name: { type: String, required: true },
					url: { type: String, required: true },
				},
			],
		},
		compiledAt: { type: Date, required: true },
	},
	{ _id: false }
);

/**
 * What the compiler remembers of a story, for the daily limit and so it does
 * not ask twice for nothing. Never sent to a reader (the field is left out
 * of every query that does not name it).
 */
export const newsCompileStateSchema = new Schema(
	{
		// When the AI was last asked, and how often in all.
		askedAt: { type: Date },
		asks: { type: Number },
		model: { type: String },
		// Why the last look gave no article, and how many sources it had.
		skip: { type: String },
		sources: { type: Number },
	},
	{ _id: false }
);
