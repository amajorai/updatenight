/**
 * `bun run bulk pictures`: finds catalog entries with a stored picture that
 * can never be shown and gives them a new one. Without --write it only
 * reports. By default it looks at the files of our own storage: before the
 * import checked the bytes, web pages, texts, empty files and SVGs were
 * stored under picture names. --external looks at pictures on other sites
 * too.
 *
 * A picture of our own storage that is the same file as one before it is
 * handled as dead: it only shows that picture again.
 *
 * A dead picture leaves the gallery. When it was the cover, the cover rules
 * run again (covers-resolve.ts); if they find nothing, the next good picture
 * is the cover, or the entry shows none. A dead preview picture of a component
 * goes too. A picture that may only be down for now is kept. An entry whose
 * pictures were edited while the run looked at them is left for the next run.
 */
import { sleep } from "../sleep.ts";
import { waitForBusyHosts } from "./busy-hosts.ts";
import {
	COVER_FIELDS,
	type CoverEntry,
	type CoverServices,
	R2_MISSING_MESSAGE,
	resolveCover,
	saveCover,
} from "./covers.ts";
import { short } from "./covers-resolve.ts";
import { isGithubCard } from "./covers-rules.ts";
import { loadPipelineDeps, type PipelineDeps } from "./deps.ts";
import {
	type CheckPicture,
	checkPicture,
	rememberChecks,
} from "./picture-check.ts";
import { chunk, runPool } from "./run-pool.ts";

export const DEFAULT_PICTURES_LIMIT = 50;
const CHECKS_AT_ONCE = 8;
const LAST_SLASH_RE = /\/$/;
const ENTRIES_AT_ONCE = 40;
const PICTURE_FIELDS = { ...COVER_FIELDS, componentPreview: 1 };

export interface PicturesOptions {
	/** Look at pictures on other sites too. */
	external?: boolean;
	/** The most entries with a dead picture to handle. */
	limit?: number;
	/** Only the entries with these slugs. */
	slugs?: string[];
	write?: boolean;
}

export interface PicturesServices {
	check: CheckPicture;
	/** Needed for --write only. */
	covers?: CoverServices;
	/** The public address of our own picture storage, without a last slash. */
	storageUrl: string;
}

export interface PicturesResult {
	/** Entries whose pictures were edited during the run: left as they are. */
	changed: number;
	/** Entries looked at. */
	checked: number;
	/** Dead cover with nothing to replace it. */
	cleared: number;
	/** Entries with a dead picture. */
	dead: number;
	errors: number;
	/** Dead picture taken out of the gallery, the cover was fine. */
	gallery: number;
	/** Dead preview picture of a component taken away, nothing else was dead. */
	preview: number;
	/** Dead cover with a new one. */
	replaced: number;
	/** Pictures that were kept because they may only be down for now. */
	unsure: number;
}

interface PictureEntry extends CoverEntry {
	/** Of a component: a picture, a video or a demo. */
	componentPreview?: { type?: string; url?: string };
}

type FoundEntry = PictureEntry & { dead: string[] };

function previewPicture(entry: PictureEntry): string | undefined {
	const preview = entry.componentPreview;
	return preview?.type === "image" ? preview.url : undefined;
}

function picturesOf(
	entry: PictureEntry,
	external: boolean,
	storageUrl: string
): string[] {
	const urls = new Set([
		entry.ogImage,
		...(entry.screenshots ?? []),
		previewPicture(entry),
	]);
	return [...urls].filter(
		(url): url is string =>
			Boolean(url?.startsWith("https://")) &&
			(Boolean(url?.startsWith(`${storageUrl}/`)) ||
				(external && !isGithubCard(url)))
	);
}

function placeOf(entry: PictureEntry, url: string): string {
	if (url === entry.ogImage) {
		return "cover";
	}
	return entry.screenshots?.includes(url) ? "gallery" : "preview";
}

/** The pictures of an entry in one text, to see whether they are the same. */
function pictureKey(entry: PictureEntry): string {
	return JSON.stringify([
		entry.ogImage ?? null,
		entry.screenshots ?? [],
		previewPicture(entry) ?? null,
	]);
}

/** Takes the dead pictures out of one entry; says what it did. */
async function repair(
	deps: PipelineDeps,
	covers: CoverServices,
	entry: FoundEntry
): Promise<"changed" | "cleared" | "gallery" | "preview" | "replaced"> {
	const { dead } = entry;
	// The rows were read at the start of the run, which can be hours ago. What
	// is written below comes from that copy, so it must still be what is stored.
	const stored: PictureEntry | null = await deps.models.Entry.findById(
		entry._id
	)
		.select(PICTURE_FIELDS)
		.lean();
	if (!stored || pictureKey(stored) !== pictureKey(entry)) {
		return "changed";
	}
	const preview = previewPicture(entry);
	if (preview && dead.includes(preview)) {
		await deps.models.Entry.updateOne(
			{ _id: entry._id, "componentPreview.url": preview },
			{ $unset: { componentPreview: "" } },
			{ timestamps: false }
		);
		const shown = [entry.ogImage ?? "", ...(entry.screenshots ?? [])];
		if (!shown.some((url) => dead.includes(url))) {
			return "preview";
		}
	}
	if (entry.ogImage && !dead.includes(entry.ogImage)) {
		await deps.models.Entry.updateOne(
			{
				_id: entry._id,
				ogImage: entry.ogImage,
				screenshots: entry.screenshots,
			},
			{
				$set: {
					screenshots: (entry.screenshots ?? []).filter(
						(url) => !dead.includes(url)
					),
				},
			},
			{ timestamps: false }
		);
		return "gallery";
	}
	const outcome = await resolveCover(entry, {
		...covers,
		isDeadPicture: (url) => Promise.resolve(dead.includes(url)),
	});
	await saveCover(deps, entry, outcome, covers.now());
	return outcome.cover ? "replaced" : "cleared";
}

/**
 * Why this picture can leave the gallery: an earlier one is the same file. A
 * picture seen for the first time is noted in `files`.
 */
function copyReason(
	files: Map<string, string>,
	entry: PictureEntry,
	url: string,
	etag: string
): string | undefined {
	const first = files.get(etag);
	if (!first) {
		files.set(etag, url);
		return;
	}
	const canLeave =
		placeOf(entry, url) === "gallery" && url !== previewPicture(entry);
	return canLeave ? `the same file as ${first}` : undefined;
}

export async function runPictures(
	deps: PipelineDeps,
	options: PicturesOptions,
	services: PicturesServices
): Promise<PicturesResult> {
	const { covers, storageUrl } = services;
	const limit = options.limit ?? DEFAULT_PICTURES_LIMIT;
	const check = rememberChecks(services.check);
	const label = options.write ? "pictures" : "pictures (dry run)";
	const result: PicturesResult = {
		changed: 0,
		checked: 0,
		cleared: 0,
		dead: 0,
		errors: 0,
		gallery: 0,
		preview: 0,
		replaced: 0,
		unsure: 0,
	};
	const unsure = new Set<string>();

	const lookAt = async (entry: PictureEntry): Promise<FoundEntry> => {
		const dead: string[] = [];
		// The cover comes first, so a second copy is never the cover.
		const files = new Map<string, string>();
		const urls = picturesOf(entry, options.external ?? false, storageUrl);
		for (const url of urls) {
			const { etag, reason, state } = await check(url);
			const isOurs = url.startsWith(`${storageUrl}/`);
			const copyOf = isOurs && etag && copyReason(files, entry, url, etag);
			if (state === "unsure" && !unsure.has(url)) {
				unsure.add(url);
				deps.log(
					`${label}: not sure, kept: ${entry.kind}/${entry.slug} ${url} (${reason})`
				);
			}
			if (state === "dead" || copyOf) {
				dead.push(url);
				const place = placeOf(entry, url);
				deps.log(
					`${label}: ${entry.kind}/${entry.slug} ${place} ${url} (${copyOf || reason})`
				);
			}
		}
		return { ...entry, dead };
	};

	const repairOne = async (entry: FoundEntry, writer: CoverServices) => {
		try {
			const done = await repair(deps, writer, entry);
			result[done]++;
			deps.log(`${label}: ${entry.kind}/${entry.slug} ${done}`);
		} catch (error) {
			// The dead cover is still stored: the next run finds the entry again.
			result.errors++;
			deps.log(`${label}: failed ${entry.kind}/${entry.slug}: ${short(error)}`);
		}
	};

	const rows: PictureEntry[] = await deps.models.Entry.find({
		status: { $ne: "archived" },
		...(options.slugs ? { slug: { $in: options.slugs } } : {}),
	})
		.select(PICTURE_FIELDS)
		.sort({ createdAt: 1, _id: 1 })
		.lean();
	for (const group of chunk(rows, ENTRIES_AT_ONCE)) {
		const found: FoundEntry[] = [];
		await runPool(
			group,
			CHECKS_AT_ONCE,
			async (entry, index) => {
				found[index] = await lookAt(entry);
			},
			() => false
		);
		result.checked += group.length;
		const broken = found
			.filter((entry) => entry.dead.length > 0)
			.slice(0, limit - result.dead);
		result.dead += broken.length;
		if (options.write && covers) {
			for (const entry of broken) {
				await repairOne(entry, covers);
			}
		}
		if (result.dead >= limit) {
			deps.log(`${label}: stopped at the limit of ${limit} entries`);
			break;
		}
	}
	result.unsure = unsure.size;
	deps.log(`${label}: ${JSON.stringify(result)}`);
	return result;
}

/** The command: real services, and the storage settings of this machine. */
export async function runPicturesCommand(
	options: PicturesOptions
): Promise<number> {
	const { env } = await import("@updatenight/env/server");
	const deps = await loadPipelineDeps();
	const storageUrl = env.R2_PUBLIC_URL?.replace(LAST_SLASH_RE, "");
	if (!storageUrl || (options.write && !deps.covers)) {
		throw new Error(R2_MISSING_MESSAGE);
	}
	await deps.connect();
	try {
		const result = await runPictures(deps, options, {
			check: waitForBusyHosts((url) => checkPicture(url), sleep),
			covers: deps.covers,
			storageUrl,
		});
		return result.errors > 0 ? 1 : 0;
	} finally {
		await deps.covers?.close();
	}
}
