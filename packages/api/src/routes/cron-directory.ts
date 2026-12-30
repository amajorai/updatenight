import { type Context, Hono } from "hono";

/**
 * The directory backfills somebody starts by hand in production, where the
 * server has no command line. Mounted in cron.ts, behind its credential
 * check. Every route that writes takes `?dryRun=1`, which counts what it
 * would do and writes nothing, and answers counts only. Take a backup of the
 * database before a real run.
 */
const cronDirectory = new Hono();

const LIMIT_RE = /^[1-9]\d{0,5}$/;

/** `?dryRun=` and `?limit=`, or what is wrong with them. */
function runOptions(
	c: Context
): { dryRun: boolean; limit?: number } | { error: string } {
	// Anything but 0 or 1 is refused: a mistyped dry run must not write.
	const dryRun = c.req.query("dryRun") ?? "0";
	if (dryRun !== "0" && dryRun !== "1") {
		return { error: "dryRun must be 0 or 1" };
	}
	const limit = c.req.query("limit");
	if (limit !== undefined && !LIMIT_RE.test(limit)) {
		return { error: "limit must be a whole number from 1 to 999999" };
	}
	return {
		dryRun: dryRun === "1",
		limit: limit === undefined ? undefined : Number(limit),
	};
}

function failed(c: Context, err: unknown) {
	return c.json(
		{ error: err instanceof Error ? err.message : String(err) },
		500
	);
}

// What the directory lacks, as counts: empty libraries, components without a
// picture, generic covers, tools without a publisher and links that wait for
// the AI stages. Writes nothing; read it before and after a backfill.
cronDirectory.post("/directory-gaps", async (c) => {
	try {
		const { runDirectoryGaps } = await import("@updatenight/scraper");
		return c.json({ ok: true, ...(await runDirectoryGaps()) });
	} catch (err) {
		return failed(c, err);
	}
});

// Looks for the components of published libraries that show none, without
// AI, the ones looked at longest ago first. `?limit=N` takes N libraries (10
// by default, 50 at most). One library can take a minute: when the
// connection ends first the run goes on, and /directory-gaps shows the
// result. Call it again until `notFound` and `draftsOnly` are all that is left.
cronDirectory.post("/component-libraries", async (c) => {
	const options = runOptions(c);
	if ("error" in options) {
		return c.json(options, 400);
	}
	const { FillLibrariesBusyError, runFillLibraries } = await import(
		"@updatenight/scraper"
	);
	try {
		const result = await runFillLibraries(options);
		return c.json({ ok: true, dryRun: options.dryRun, ...result });
	} catch (err) {
		if (err instanceof FillLibrariesBusyError) {
			return c.json({ error: err.message }, 409);
		}
		return failed(c, err);
	}
});

// Links every tool without a publisher to its maker's profile, making the
// profile when none has that address. `?limit=N` takes only the N oldest, for
// a trial. Two runs at once make each publisher once: the unique index on
// its address refuses the second.
cronDirectory.post("/makers", async (c) => {
	const options = runOptions(c);
	if ("error" in options) {
		return c.json(options, 400);
	}
	try {
		const { runMakerBackfill } = await import("@updatenight/scraper");
		const {
			created,
			errors,
			linked,
			matched,
			reasons,
			skipped,
			tools,
			unlinked,
			unmarked,
		} = await runMakerBackfill(options);
		return c.json({
			ok: true,
			dryRun: options.dryRun,
			tools,
			linked,
			created,
			matched,
			skipped,
			unlinked,
			reasons,
			unmarked,
			errors,
		});
	} catch (err) {
		return failed(c, err);
	}
});

// Two picture backfills and their undo. /cover-cards gives entries that show
// GitHub's generic repository card a real picture. /component-previews
// photographs the demo of components without a picture, which needs a
// browser: a server without one answers 503 and only counts, and the ingestion
// job takes the photos (docs/ops/bulk-repairs.md). `?limit=N` takes N entries
// (10 by default, 50 at most). When the connection ends first the run goes on.
// `/undo` puts the old pictures back, the newest change first (500 by
// default), and leaves what somebody edited since.
const PICTURE_JOBS = [
	{ job: "cover", path: "/cover-cards", undo: false },
	{ job: "cover", path: "/cover-cards/undo", undo: true },
	{ job: "preview", path: "/component-previews", undo: false },
	{ job: "preview", path: "/component-previews/undo", undo: true },
] as const;

for (const { job, path, undo } of PICTURE_JOBS) {
	cronDirectory.post(path, async (c) => {
		const options = runOptions(c);
		if ("error" in options) {
			return c.json(options, 400);
		}
		const { NoBrowserError, PictureJobBusyError, runPictureJob } = await import(
			"@updatenight/scraper"
		);
		try {
			const result = await runPictureJob(job, { ...options, undo });
			return c.json({ ok: true, dryRun: options.dryRun, ...result });
		} catch (err) {
			if (err instanceof PictureJobBusyError) {
				return c.json({ error: err.message }, 409);
			}
			if (err instanceof NoBrowserError) {
				return c.json({ error: err.message }, 503);
			}
			return failed(c, err);
		}
	});
}

// Stores the links of a whole Telegram channel: the body is the result.json
// of a Telegram Desktop export (8 MB at most, exported without media), since
// the relay reaches back 90 days only. `?channel=` is vault or news. The
// links then wait for the AI stages; the counts are kept on a scrape job.
cronDirectory.post("/telegram-backlog", async (c) => {
	const options = runOptions(c);
	if ("error" in options) {
		return c.json(options, 400);
	}
	if (options.limit !== undefined) {
		return c.json({ error: "limit is not used here" }, 400);
	}
	try {
		const {
			runTelegramBacklog,
			TELEGRAM_BACKLOG_CHANNELS,
			telegramExportSchema,
		} = await import("@updatenight/scraper");
		const channel = TELEGRAM_BACKLOG_CHANNELS.find(
			(name) => name === c.req.query("channel")
		);
		if (!channel) {
			return c.json({ error: "channel must be news or vault" }, 400);
		}
		const body = telegramExportSchema.safeParse(
			await c.req.json().catch(() => null)
		);
		if (!body.success) {
			return c.json(
				{ error: "The body must be the result.json of a Telegram export" },
				400
			);
		}
		const { dryRun } = options;
		const result = await runTelegramBacklog(body.data, { channel, dryRun });
		return c.json({ ok: true, dryRun, channel, ...result });
	} catch (err) {
		return failed(c, err);
	}
});

export { cronDirectory };
