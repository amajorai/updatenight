import { Hono } from "hono";

const cron = new Hono();

// Internal cron routes — secured by a shared secret header
cron.use("*", async (c, next) => {
	const secret = c.req.header("x-cron-secret");
	if (
		secret !== process.env.CRON_SECRET &&
		process.env.NODE_ENV !== "development"
	) {
		return c.json({ error: "Unauthorized" }, 401);
	}
	await next();
});

cron.post("/github-stars", async (c) => {
	try {
		const { discoverGitHubStars } = await import("@updatenight/scraper");
		const { connectMongo, RawSource, ScrapeJob } = await import(
			"@updatenight/db"
		);
		await connectMongo();
		const candidates = await discoverGitHubStars();
		const job = await ScrapeJob.create({
			status: "queued",
			sourceKind: "github",
			inputSize: candidates.length,
			extractedCount: 0,
			errors: [],
		});
		let created = 0;
		for (const c2 of candidates) {
			const result = await RawSource.findOneAndUpdate(
				{ kind: "github", url: c2.url },
				{
					$setOnInsert: {
						kind: "github",
						ref: job._id.toString(),
						url: c2.url,
						rawText: c2.rawText,
						processed: false,
					},
				},
				{ upsert: true, includeResultMetadata: true }
			);
			if (result?.lastErrorObject?.updatedExisting === false) {
				created++;
			}
		}
		job.inputSize = created;
		await job.save();
		return c.json({
			jobId: job._id,
			newSources: created,
			total: candidates.length,
		});
	} catch (err) {
		return c.json(
			{ error: err instanceof Error ? err.message : String(err) },
			500
		);
	}
});

cron.post("/telegram", async (c) => {
	try {
		const { ingestTelegramPosts } = await import("@updatenight/scraper");
		const count = await ingestTelegramPosts(7);
		return c.json({ ingested: count });
	} catch (err) {
		return c.json(
			{ error: err instanceof Error ? err.message : String(err) },
			500
		);
	}
});

cron.post("/discord", async (c) => {
	try {
		const { ingestAllDiscordChannels } = await import("@updatenight/scraper");
		await ingestAllDiscordChannels();
		return c.json({ ok: true });
	} catch (err) {
		return c.json(
			{ error: err instanceof Error ? err.message : String(err) },
			500
		);
	}
});

export { cron };
