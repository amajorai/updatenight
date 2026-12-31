import { zValidator } from "@hono/zod-validator";
import { Hono } from "hono";
import { z } from "zod";
import { linksInText } from "../lib/links-in-text.ts";
import { queuePastedLinks } from "../lib/pasted-links.ts";
import { requireRoleMiddleware } from "../middleware/guards.ts";

const ingest = new Hono();

ingest.use("*", requireRoleMiddleware("admin"));

/**
 * Starts one import job for the links, the same as the paste box of the admin
 * page. A link that was imported before is not imported again.
 */
async function startImport(urls: string[]) {
	const { ScrapeJob } = await import("@updatenight/db");
	const job = await ScrapeJob.create({
		status: "queued",
		sourceKind: "manual",
		inputSize: urls.length,
		extractedCount: 0,
		errors: [],
		aliveAt: new Date(),
	});
	const jobId = job._id.toString();
	const counts = await queuePastedLinks(urls, jobId);

	import("@updatenight/scraper")
		.then(({ runJob }) => runJob(jobId))
		.catch((error: unknown) => {
			// What goes wrong with a link is on the job. This is the job itself.
			console.error(`[ingest] job ${jobId} did not run:`, error);
		});

	return {
		jobId,
		...counts,
		skipped: counts.doneCount + counts.waitingCount,
	};
}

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
		const urls = linksInText(c.req.valid("json").text);
		return c.json({ urlCount: urls.length, ...(await startImport(urls)) });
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
		const { url } = c.req.valid("json");
		return c.json({ url, ...(await startImport([url])) });
	}
);

export { ingest };
