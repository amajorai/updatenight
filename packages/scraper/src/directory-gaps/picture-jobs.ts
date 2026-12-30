/**
 * The two picture backfills against the configured database and storage: for
 * the cron routes, which take few entries a call, and for the bulk command
 * line, which runs where a browser is installed. Both write only when
 * somebody starts them, and both can be taken back.
 */
import { R2_MISSING_MESSAGE } from "../bulk/covers.ts";
import { loadPipelineDeps, type PipelineDeps } from "../bulk/deps.ts";
import { capturePreviews } from "./capture-previews.ts";
import { type DemoBrowser, launchDemoBrowser } from "./demo-browser.ts";
import {
	type PictureJob,
	type PictureModels,
	undoPictures,
} from "./picture-changes.ts";
import { replaceCards } from "./replace-cards.ts";

/** The most entries one call of a cron route takes. */
export const MAX_PICTURE_JOB = 50;

export interface PictureJobOptions {
	dryRun?: boolean;
	limit?: number;
	/** Takes back what the job wrote. */
	undo?: boolean;
}

export type PictureJobResult = Record<string, boolean | number>;

export class PictureJobBusyError extends Error {
	constructor() {
		super("A picture backfill is running already");
		this.name = "PictureJobBusyError";
	}
}

export class NoBrowserError extends Error {
	constructor(cause: unknown) {
		super(
			"No browser is installed here. Run capture-previews from the ingestion job, see docs/ops/bulk-repairs.md",
			{ cause }
		);
		this.name = "NoBrowserError";
	}
}

function storage(deps: PipelineDeps) {
	if (!deps.covers) {
		throw new Error(R2_MISSING_MESSAGE);
	}
	return deps.covers;
}

async function openBrowser(): Promise<DemoBrowser> {
	try {
		return await launchDemoBrowser();
	} catch (error) {
		throw new NoBrowserError(error);
	}
}

async function runJob(
	job: PictureJob,
	options: PictureJobOptions
): Promise<PictureJobResult> {
	const deps = await loadPipelineDeps();
	const { EntryPictureChange } = await import("@updatenight/db");
	await deps.connect();
	const models: PictureModels = {
		Entry: deps.models.Entry,
		EntryPictureChange,
	};
	if (options.undo) {
		return { ...(await undoPictures(models, job, options)) };
	}
	const run = { ...options, log: deps.log };
	if (job === "cover") {
		return { ...(await replaceCards(models, () => storage(deps), run)) };
	}
	const services = async () => {
		const { now, upload } = storage(deps);
		return { browser: await openBrowser(), now, upload };
	};
	return { ...(await capturePreviews(models, services, run)) };
}

let running = false;

/**
 * For the cron routes. Throws PictureJobBusyError while a run of this server
 * is not done; a dry run may always count.
 */
export async function runPictureJob(
	job: PictureJob,
	options: PictureJobOptions,
	start = runJob
): Promise<PictureJobResult> {
	const limited =
		options.undo || options.limit === undefined
			? options
			: { ...options, limit: Math.min(options.limit, MAX_PICTURE_JOB) };
	if (options.dryRun) {
		return start(job, limited);
	}
	if (running) {
		throw new PictureJobBusyError();
	}
	running = true;
	try {
		return await start(job, limited);
	} finally {
		running = false;
	}
}

const COMMANDS = {
	"capture-previews": "preview",
	"replace-cards": "cover",
} as const satisfies Record<string, PictureJob>;

export type PictureCommand = keyof typeof COMMANDS;

export interface PictureCommandOptions {
	limit?: number;
	undo?: boolean;
	write?: boolean;
}

/** `replace-cards` and `capture-previews`: they only count without `write`. */
export async function runPictureCommand(
	command: PictureCommand,
	{ write, ...options }: PictureCommandOptions,
	start = runJob
): Promise<number> {
	const result = await start(COMMANDS[command], {
		...options,
		dryRun: !write,
	});
	console.log(
		`${command}${write ? "" : " (dry run)"}: ${JSON.stringify(result)}`
	);
	if (result.stopped) {
		return 2;
	}
	return Number(result.errors ?? 0) > 0 ? 1 : 0;
}
