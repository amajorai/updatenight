import { zValidator } from "@hono/zod-validator";
import { Hono } from "hono";
import { z } from "zod";
import { requireRoleMiddleware } from "../middleware/guards.ts";

const ingest = new Hono();

const URL_IN_TEXT = /https?:\/\/[^\s<>"{}|\\^`[\]]+/g;
const TRAILING_PUNCTUATION = /[.,;:!?]+$/;

ingest.use("*", requireRoleMiddleware("admin"));

ingest.post(
	"/bulk",
	zValidator(
		"json",
		z.object({
			text: z.string().min(1),
			kindOverride: z.enum(["tool", "skill", "mcp"]).optional(),
			sectionOverride: z.enum(["news", "catalog"]).optional(),
		})
	),
	async (c) => {
		const { RawSource, ScrapeJob } = await import("@updatenight/db");
		const body = c.req.valid("json");

		// A link at the end of a sentence or in a list carries the punctuation
		// after it, which is not part of the address.
		const urls = [
			...new Set(
				(body.text.match(URL_IN_TEXT) ?? []).map((url) =>
					url.replace(TRAILING_PUNCTUATION, "")
				)
			),
		];

		const job = await ScrapeJob.create({
			status: "queued",
			sourceKind: "text-paste",
			inputSize: urls.length,
			extractedCount: 0,
			errors: [],
		});

		let added = 0;
		for (const url of urls) {
			const result = await RawSource.findOneAndUpdate(
				{ kind: "text-paste", url },
				{
					$setOnInsert: {
						kind: "text-paste",
						ref: job._id.toString(),
						url,
						processed: false,
					},
				},
				{ upsert: true, includeResultMetadata: true }
			);
			if (result?.lastErrorObject?.updatedExisting === false) {
				added++;
			}
		}

		const jobId = job._id.toString();
		import("@updatenight/scraper")
			.then(({ runJob }) => runJob(jobId))
			.catch((_err) => {
				// background job — errors tracked in ScrapeJob.errors
			});

		return c.json({
			jobId: job._id,
			urlCount: urls.length,
			newCount: added,
			skipped: urls.length - added,
		});
	}
);

ingest.post(
	"/url",
	zValidator(
		"json",
		z.object({
			url: z.string().url(),
			kindOverride: z.enum(["tool", "skill", "mcp"]).optional(),
		})
	),
	async (c) => {
		const { RawSource, ScrapeJob } = await import("@updatenight/db");
		const body = c.req.valid("json");

		const job = await ScrapeJob.create({
			status: "queued",
			sourceKind: "url",
			inputSize: 1,
			extractedCount: 0,
			errors: [],
		});

		await RawSource.create({
			kind: "url",
			ref: job._id.toString(),
			url: body.url,
			processed: false,
		});

		return c.json({ jobId: job._id, url: body.url });
	}
);

export { ingest };
