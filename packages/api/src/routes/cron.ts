import { Hono } from "hono";
import { connectedDb } from "../lib/connected-db.ts";
import { createWatchRunner } from "../lib/github-watch-run.ts";
import { cronDirectory } from "./cron-directory.ts";
import { referenceImportCron } from "./cron-reference-import.ts";

const cron = new Hono();

// Internal cron routes — secured by a shared secret header
cron.use("*", async (c, next) => {
	const secret = c.req.header("x-cron-secret");
	const expected = process.env.CRON_SECRET;
	if (!(expected && secret)) {
		return c.json({ error: "Unauthorized" }, 401);
	}
	const { timingSafeEqual } = await import("node:crypto");
	const actualBytes = Buffer.from(secret);
	const expectedBytes = Buffer.from(expected);
	if (
		actualBytes.length !== expectedBytes.length ||
		!timingSafeEqual(actualBytes, expectedBytes)
	) {
		return c.json({ error: "Unauthorized" }, 401);
	}
	await next();
});

// The import of starred repositories, as the admin page starts it: store the
// new stars, then sort and write them in the background.
cron.post("/github-stars", async (c) => {
	try {
		const { claimAndRun, ingestGithubStars } = await import(
			"@updatenight/scraper"
		);
		const result = await ingestGithubStars();
		const jobId = await claimAndRun("github");
		return c.json({
			jobId,
			total: result.messages,
			newUrls: result.inserted,
		});
	} catch (err) {
		return c.json(
			{ error: err instanceof Error ? err.message : String(err) },
			500
		);
	}
});

// One automatic scrape run (news feeds, YouTube-checked trending tools,
// AI stages). The server scheduler starts the same run on its own when
// AUTO_SCRAPE_ENABLED is set; this route is for an outside cron instead.
cron.post("/auto-scrape", async (c) => {
	const { AutoRunBusyError, startAutoScrape } = await import(
		"@updatenight/scraper"
	);
	try {
		const { jobId } = await startAutoScrape("schedule");
		return c.json({ jobId });
	} catch (err) {
		if (err instanceof AutoRunBusyError) {
			return c.json({ error: err.message, jobId: err.jobId }, 409);
		}
		return c.json(
			{ error: err instanceof Error ? err.message : String(err) },
			500
		);
	}
});

// Tools linked in public posts and projects (POST /reference-import).
cron.route("/", referenceImportCron);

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

// Ends sponsorships whose paid time is over and clears the sponsor fields
// of their entries. Public lists already go by the end date, so a late run
// shows nothing that is not paid for.
cron.post("/sponsorships-expire", async (c) => {
	await connectedDb();
	const { expireSponsorships } = await import(
		"@updatenight/payments/sponsored-entries"
	);
	return c.json({ ok: true, expired: await expireSponsorships() });
});

// The daily deals calendar: opens campaigns at inviteAt, closes them at
// endsAt and expires deals past their end or their campaign's end. Sends no
// email. `?dryRun=1` counts what it would change and writes nothing.
cron.post("/deals-calendar", async (c) => {
	await connectedDb();
	const { describeDealsCalendar, runDealsCalendar } = await import(
		"@updatenight/db/deals-calendar-job"
	);
	const result = await runDealsCalendar({
		dryRun: c.req.query("dryRun") === "1",
	});
	for (const line of describeDealsCalendar(result)) {
		console.log(line);
	}
	return c.json({ ok: true, ...result });
});

// Puts the next yearly sales (Black Friday, 12.12) in as campaigns when they
// are missing. Started by hand; it never changes a campaign that is there.
// `?dryRun=1` lists what it would insert and writes nothing.
cron.post("/deals-seasons", async (c) => {
	await connectedDb();
	const { describeCampaignSeed, seedDealCampaigns } = await import(
		"@updatenight/db/deals-seed"
	);
	const result = await seedDealCampaigns(
		new Date(),
		c.req.query("dryRun") === "1"
	);
	console.log(describeCampaignSeed(result));
	return c.json({ ok: true, ...result });
});

// Grants the referral rewards whose 14 day wait is over. While
// REFERRAL_REWARDS_ENABLED is not "true" this only counts them: nothing is
// granted and no subscription changes.
cron.post("/referrals-settle", async (c) => {
	await connectedDb();
	const { settleDueReferrals } = await import("@updatenight/payments");
	return c.json({ ok: true, ...(await settleDueReferrals()) });
});

const watchGithub = createWatchRunner({
	log: (line) => console.log(line),
	run: async (options) => {
		const { runGithubWatchJob } = await import("@updatenight/scraper");
		return await runGithubWatchJob(options);
	},
});

// Head commits of entries with a GitHub repository, read from the public git
// endpoint (no GitHub API quota). A component library with new commits gets
// its components discovered again, without AI. Off unless
// GITHUB_WATCH_ENABLED is "true". `?limit=` caps the entries per call. A run
// that takes long answers 202 and writes its counts to the server log.
cron.post("/github-watch", async (c) => {
	if (process.env.GITHUB_WATCH_ENABLED !== "true") {
		return c.json({ ok: false, skipped: "GITHUB_WATCH_ENABLED is off" });
	}
	const rawLimit = Number(c.req.query("limit") ?? "");
	try {
		const { MAX_GITHUB_WATCH_LIMIT } = await import("@updatenight/scraper");
		const limit =
			Number.isInteger(rawLimit) && rawLimit > 0
				? Math.min(rawLimit, MAX_GITHUB_WATCH_LIMIT)
				: undefined;
		const answer = await watchGithub({ limit });
		if (answer.state === "busy") {
			return c.json({ error: "A GitHub watch run is still going" }, 409);
		}
		if (answer.state === "running") {
			return c.json({ ok: true, running: true }, 202);
		}
		return c.json({ ok: true, ...answer.counts });
	} catch (err) {
		return c.json(
			{ error: err instanceof Error ? err.message : String(err) },
			500
		);
	}
});

// Star counts of entries with a GitHub repository, read from the GitHub API
// with the public-only token, oldest read first; each is read again after a
// day. `?limit=` caps the entries per call (1,000 at most). A run that meets
// GitHub's rate limit stops early and says so with `limited: true`. The API
// server runs this by itself once an hour (lib/github-stars-refresh.ts); the
// route is for a run by hand. Not /github-stars: that one imports the
// repositories the owner starred.
cron.post("/github-star-counts", async (c) => {
	const rawLimit = Number(c.req.query("limit") ?? "");
	try {
		const { MAX_GITHUB_STARS_LIMIT, runGithubStarsJob } = await import(
			"@updatenight/scraper"
		);
		const limit =
			Number.isInteger(rawLimit) && rawLimit > 0
				? Math.min(rawLimit, MAX_GITHUB_STARS_LIMIT)
				: undefined;
		return c.json({ ok: true, ...(await runGithubStarsJob({ limit })) });
	} catch (err) {
		return c.json(
			{ error: err instanceof Error ? err.message : String(err) },
			500
		);
	}
});

const SWEEP_LIMIT_RE = /^[1-9]\d{0,5}$/;

// Links every news story without an outlet to the publisher profile of its
// outlet, making the profile when no publisher has that address. This is how
// the backfill runs in production, where the server has no command line.
// `?dryRun=1` counts what it would do and writes nothing. `?limit=N` takes
// only the N oldest stories without an outlet, for a trial. The answer comes
// when the sweep is done. Two sweeps at once make each outlet once: the
// unique index on its address refuses the second, which then uses the first.
cron.post("/news-outlets", async (c) => {
	// Anything but 0 or 1 is refused: a mistyped dry run must not write.
	const rawDryRun = c.req.query("dryRun") ?? "0";
	if (rawDryRun !== "0" && rawDryRun !== "1") {
		return c.json({ error: "dryRun must be 0 or 1" }, 400);
	}
	const dryRun = rawDryRun === "1";
	const rawLimit = c.req.query("limit");
	if (rawLimit !== undefined && !SWEEP_LIMIT_RE.test(rawLimit)) {
		return c.json(
			{ error: "limit must be a whole number from 1 to 999999" },
			400
		);
	}
	const limit = rawLimit === undefined ? undefined : Number(rawLimit);
	try {
		const { runOutletBackfill } = await import("@updatenight/scraper");
		// The counts only: whatever else the sweep may answer one day stays in.
		const { stories, linked, created, matched, unlinked, errors } =
			await runOutletBackfill({ dryRun, limit });
		return c.json({
			ok: true,
			dryRun,
			stories,
			linked,
			created,
			matched,
			unlinked,
			errors,
		});
	} catch (err) {
		return c.json(
			{ error: err instanceof Error ? err.message : String(err) },
			500
		);
	}
});

// The other directory backfills: what is missing, empty component libraries,
// publishers of tools and the Telegram backlog.
cron.route("/", cronDirectory);

// Archives repeat entries and stories into the one they repeat, archives
// clear junk and stores the dedupe keys (see packages/db dedupe-cleanup.ts).
// A dry run unless `?apply=1`: it answers counts and public samples only.
// Nothing is ever deleted.
cron.post("/dedupe-cleanup", async (c) => {
	const rawApply = c.req.query("apply") ?? "0";
	if (rawApply !== "0" && rawApply !== "1") {
		return c.json({ error: "apply must be 0 or 1" }, 400);
	}
	try {
		await connectedDb();
		const { runDedupeCleanup } = await import("@updatenight/db/dedupe-cleanup");
		const report = await runDedupeCleanup({ apply: rawApply === "1" });
		return c.json({ ok: true, ...report });
	} catch (err) {
		return c.json(
			{ error: err instanceof Error ? err.message : String(err) },
			500
		);
	}
});

// Reads the verified domains that are due again (the server does this by
// itself every half hour); a domain whose proof is gone twice in a row loses
// its Verified badge. `?limit=` caps the domains per call.
cron.post("/domain-recheck", async (c) => {
	const rawLimit = Number(c.req.query("limit") ?? "");
	const limit =
		Number.isInteger(rawLimit) && rawLimit > 0 ? Math.min(rawLimit, 500) : 50;
	await connectedDb();
	const { liveDomainReaders, recheckDueDomains } = await import(
		"../lib/domain-verify-store.ts"
	);
	return c.json({
		ok: true,
		...(await recheckDueDomains(liveDomainReaders(), limit)),
	});
});

// Adds the closed issues and merged pull requests of members who switched
// that on to their todo lists, and hides imported items of repositories that
// are no longer public (the server does this by itself every ten minutes).
// `?limit=` caps the members per call.
cron.post("/todo-github", async (c) => {
	const rawLimit = Number(c.req.query("limit") ?? "");
	const limit =
		Number.isInteger(rawLimit) && rawLimit > 0 ? Math.min(rawLimit, 200) : 50;
	const { todoGithubOn } = await import("../lib/todo-github.ts");
	if (!todoGithubOn(process.env)) {
		return c.json({ ok: true, enabled: false });
	}
	await connectedDb();
	const { liveTodoSyncDeps, syncDueTodos } = await import(
		"../lib/todo-github-sync.ts"
	);
	return c.json({
		ok: true,
		enabled: true,
		...(await syncDueTodos(liveTodoSyncDeps(process.env), limit)),
	});
});

cron.post("/embed-backfill", async (c) => {
	try {
		const { connectMongo, Entry, embeddedEntryIds } = await import(
			"@updatenight/db"
		);
		const { embedEntry } = await import("@updatenight/ai");
		await connectMongo();

		// Find published entries that have no chunks of the current embedding
		// model yet. After a change of EMBEDDING_MODEL that is every entry.
		const embeddedIds = await embeddedEntryIds();

		const entries = await Entry.find({ status: "published" })
			.select("_id kind name tagline description installSnippet body")
			.lean();

		const missing = entries.filter(
			(e) => !embeddedIds.has((e._id as { toString(): string }).toString())
		);

		let embedded = 0;
		let failed = 0;
		let lastError: string | null = null;
		for (const entry of missing) {
			try {
				await embedEntry({
					_id: (entry._id as { toString(): string }).toString(),
					kind: entry.kind as string,
					name: entry.name as string,
					tagline: entry.tagline as string | undefined,
					description: entry.description as string | undefined,
					installSnippet: entry.installSnippet as string | undefined,
					body: entry.body as Parameters<typeof embedEntry>[0]["body"],
				});
				embedded++;
			} catch (embedErr) {
				failed++;
				const msg =
					embedErr instanceof Error ? embedErr.message : String(embedErr);
				lastError = msg;
				console.error(
					`[cron] embed-backfill ${(entry._id as { toString(): string }).toString()} failed:`,
					msg
				);
			}
		}

		return c.json({ total: missing.length, embedded, failed, lastError });
	} catch (err) {
		return c.json(
			{ error: err instanceof Error ? err.message : String(err) },
			500
		);
	}
});

// The places in the private Discord group of Pro that are due: the server
// does the same every minute on its own. ?dryRun=1 only counts.
cron.post("/pro-discord", async (c) => {
	const dryRun = c.req.query("dryRun") ?? "0";
	if (!["0", "1"].includes(dryRun)) {
		return c.json({ error: "dryRun is 0 or 1." }, 400);
	}
	const { proDiscordConfig } = await import("../lib/pro-discord/config.ts");
	const config = proDiscordConfig();
	if (!config) {
		return c.json({ error: "The Discord group is switched off." }, 404);
	}
	const [{ liveJobDeps }, { runDueSeats }] = await Promise.all([
		import("../lib/pro-discord/server.ts"),
		import("../lib/pro-discord/job.ts"),
		connectedDb(),
	]);
	const deps = liveJobDeps(config);
	const before = await deps.store.counts(deps.now());
	if (dryRun === "1") {
		return c.json({ dryRun: true, ...before });
	}
	return c.json(await runDueSeats(deps));
});

// Photos that stayed public although no post shows them. Only counts them;
// ?apply=1 hides them, and the server goes on with what is left on its own.
cron.post("/post-photos", async (c) => {
	const apply = c.req.query("apply") ?? "0";
	if (!["0", "1"].includes(apply)) {
		return c.json({ error: "apply is 0 or 1." }, 400);
	}
	const { checkWaitingPhotos, findLeftPhotos } = await import(
		"../lib/hidden-photos.ts"
	);
	const found = await findLeftPhotos(apply === "1");
	return c.json({
		ok: true,
		...found,
		...(apply === "1" && { moved: await checkWaitingPhotos() }),
	});
});

// Today's score of our domain; the server does the same once a day on its
// own. ?again=1 asks once more on a day that has no score yet.
cron.post("/domain-rating", async (c) => {
	const { checkDomainRating } = await import("../lib/domain-rating/job.ts");
	const result = await checkDomainRating(process.env, {
		again: c.req.query("again") === "1",
	});
	return c.json({ ok: true, enabled: result !== null, ...result });
});

export { cron };
