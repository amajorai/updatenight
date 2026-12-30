/**
 * The directory backfills against the configured database, for the API cron
 * routes: the production server has no command line.
 */
import { loadPipelineDeps } from "../bulk/deps.ts";
import { defaultDiscoveryNetwork } from "../component-libraries/discover.ts";
import { countDirectoryGaps, type DirectoryGaps } from "./count-gaps.ts";
import {
	type FillLibrariesResult,
	fillEmptyLibraries,
} from "./fill-libraries.ts";
import {
	ingestTelegramBacklog,
	type TelegramBacklog,
	type TelegramBacklogOptions,
	type TelegramBacklogResult,
} from "./telegram-backlog.ts";

export {
	NoBrowserError,
	PictureJobBusyError,
	runPictureJob,
} from "./picture-jobs.ts";
export {
	TELEGRAM_BACKLOG_CHANNELS,
	telegramExportSchema,
} from "./telegram-backlog.ts";

export async function runDirectoryGaps(): Promise<DirectoryGaps> {
	const db = await import("@updatenight/db");
	await db.connectMongo();
	return countDirectoryGaps({
		Entry: db.Entry,
		News: db.News,
		RawSource: db.RawSource,
		ScrapeJob: db.ScrapeJob,
	});
}

export class FillLibrariesBusyError extends Error {
	constructor() {
		super("Empty libraries are being filled already");
		this.name = "FillLibrariesBusyError";
	}
}

let filling = false;

/** Throws FillLibrariesBusyError while a run of this server is not done. */
export async function runFillLibraries(options: {
	dryRun?: boolean;
	limit?: number;
}): Promise<FillLibrariesResult> {
	const { connectMongo, Entry } = await import("@updatenight/db");
	await connectMongo();
	const network = defaultDiscoveryNetwork(
		process.env.GITHUB_PUBLIC_TOKEN || undefined
	);
	if (options.dryRun) {
		return fillEmptyLibraries(Entry, network, options);
	}
	if (filling) {
		throw new FillLibrariesBusyError();
	}
	filling = true;
	try {
		return await fillEmptyLibraries(Entry, network, {
			...options,
			log: (line) => console.log(line),
		});
	} finally {
		filling = false;
	}
}

export async function runTelegramBacklog(
	backlog: TelegramBacklog,
	options: TelegramBacklogOptions
): Promise<TelegramBacklogResult> {
	const deps = await loadPipelineDeps();
	await deps.connect();
	return ingestTelegramBacklog(deps, backlog, options);
}
