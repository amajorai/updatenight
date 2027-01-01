/**
 * Gives the published entries whose cover is GitHub's generic repository card
 * a real picture: one of the pictures already stored from their website and
 * README, a README picture, the picture their website shares, or a screenshot
 * of the website where a browser is installed. With nothing better the card
 * stays and the entry goes to the back of the queue, so a run that stopped
 * goes on with the others. Every change is recorded (picture-changes.ts).
 */
import type { NewsMedia } from "@updatenight/types/news";
import { COVER_FIELDS, githubRepoUrl } from "../bulk/covers.ts";
import {
	type CoverEntry,
	type CoverRun,
	type CoverServices,
	ogRule,
	pageOgImage,
	publicWebsite,
	readmeRule,
	screenshotRule,
	short,
} from "../bulk/covers-resolve.ts";
import {
	assembleCover,
	type CoverCandidate,
	chooseWebsite,
	isGithubCard,
	MAX_README_ASPECT,
	MIN_OG_WIDTH,
} from "../bulk/covers-rules.ts";
import { runPool } from "../bulk/run-pool.ts";
import { type PictureModels, writePictures } from "./picture-changes.ts";

export const DEFAULT_REPLACE_CARDS = 10;
const ENTRIES_AT_ONCE = 2;
const MIN_STORED_HEIGHT = 200;
const MIN_STORED_ASPECT = 1.2;

/** Our own copy of a card, as the covers stage names it: always a PNG. */
const CARD_COPY = "/covers/[a-z-]+/[^/?]+-card\\.png(\\?.*)?$";
const CARD_COPY_RE = new RegExp(CARD_COPY, "i");

export const CARD_COVERS = {
	kind: { $ne: "component" },
	status: "published",
	$or: [
		{ ogImage: { $regex: "^https://opengraph\\.githubassets\\.com/" } },
		{ ogImage: { $options: "i", $regex: CARD_COPY } },
	],
};

export interface ReplaceCardsOptions {
	dryRun?: boolean;
	limit?: number;
	log?: (line: string) => void;
}

export interface ReplaceCardsResult {
	/** Entries with a card as their cover when the run began. */
	cards: number;
	/** Entries edited during the run: left as they are. */
	changed: number;
	/** Entries that failed; the log says why. */
	errors: number;
	/** Entries nothing better was found for: the card stays. */
	kept: number;
	/** As kept, but a machine with a browser can still try a screenshot. */
	needsBrowser: number;
	/** Entries with a real picture now. */
	replaced: number;
	/** GitHub allows no more questions for now: run it again in an hour. */
	stopped: boolean;
	/** Entries the run took, or would take in a dry run. */
	taken: number;
}

type CardEntry = CoverEntry & { _id: unknown; media?: NewsMedia[] };

class GithubLimitError extends Error {}

function isCard(url: string): boolean {
	return isGithubCard(url) || CARD_COPY_RE.test(url);
}

/** A picture of the website or README that is stored already. */
function storedPicture(entry: CardEntry): CoverCandidate | undefined {
	const picture = entry.media?.find(({ height = 0, kind, url, width = 0 }) => {
		const aspect = width / height;
		return (
			kind === "image" &&
			url.startsWith("https://") &&
			width >= MIN_OG_WIDTH &&
			height >= MIN_STORED_HEIGHT &&
			aspect >= MIN_STORED_ASPECT &&
			aspect <= MAX_README_ASPECT
		);
	});
	return picture && { source: "og", url: picture.url };
}

/** The first real picture by the cover rules, stored under a name of its own. */
async function findPicture(
	entry: CardEntry,
	services: CoverServices
): Promise<{ candidate?: CoverCandidate; needsBrowser: boolean }> {
	const stored = storedPicture(entry);
	if (stored) {
		return { candidate: stored, needsBrowser: false };
	}
	const version = services.now().getTime().toString(36);
	const run: CoverRun = {
		candidates: [],
		copied: new Set(),
		failures: [],
		files: new Set(),
		// A new name each time: the undo must find the old files as they were.
		store: (bytes, suffix, contentType) => {
			const type = contentType.split("/")[1]?.split(";")[0] ?? "jpeg";
			const extension = type === "jpeg" ? "jpg" : type;
			return services.upload(
				bytes,
				`covers/${entry.kind}/${entry.slug}${suffix || "-shot"}-${version}.${extension}`,
				contentType
			);
		},
	};
	const repoUrl =
		githubRepoUrl(entry.repoUrl) ?? githubRepoUrl(entry.homepageUrl);
	const repo = repoUrl ? await services.fetchContent(repoUrl) : undefined;
	if (repo?.retryLater) {
		throw new GithubLimitError(repo.error ?? "GitHub allows no more questions");
	}
	if (repo?.github && repo.readme) {
		await readmeRule(run, services, repo.github.fullName, repo.readme);
	}
	const website = chooseWebsite({
		docsUrl: entry.docsUrl,
		homepageUrl: await publicWebsite(services, entry.homepageUrl),
		repoHomepage: await publicWebsite(services, repo?.github?.homepage),
	});
	if (website && run.candidates.length === 0) {
		const shared = await pageOgImage(run, services, website);
		if (shared) {
			await ogRule(run, services, shared);
		}
	}
	let needsBrowser = false;
	if (website && run.candidates.length === 0) {
		needsBrowser = (await screenshotRule(run, services, website))
			.browserMissing;
	}
	return { candidate: run.candidates[0], needsBrowser };
}

async function replaceOne(
	models: PictureModels,
	entry: CardEntry,
	services: CoverServices
): Promise<"changed" | "kept" | "needsBrowser" | "replaced"> {
	const { candidate, needsBrowser } = await findPicture(entry, services);
	const cover =
		candidate &&
		assembleCover(
			[candidate],
			(entry.screenshots ?? []).filter((url) => !isCard(url))
		);
	if (!cover) {
		return needsBrowser ? "needsBrowser" : "kept";
	}
	const written = await writePictures(models, {
		after: cover,
		entry,
		job: "cover",
		looked: { coverCheckedAt: services.now() },
		unchanged: {
			docsUrl: entry.docsUrl ?? null,
			homepageUrl: entry.homepageUrl ?? null,
			repoUrl: entry.repoUrl ?? null,
		},
	});
	return written ? "replaced" : "changed";
}

/** `services` is only asked for when the run writes. */
export async function replaceCards(
	models: PictureModels,
	services: () => CoverServices,
	options: ReplaceCardsOptions = {}
): Promise<ReplaceCardsResult> {
	const { Entry } = models;
	const log = options.log ?? (() => undefined);
	const limit = options.limit ?? DEFAULT_REPLACE_CARDS;
	const cards: number = await Entry.countDocuments(CARD_COVERS);
	const result: ReplaceCardsResult = {
		cards,
		changed: 0,
		errors: 0,
		kept: 0,
		needsBrowser: 0,
		replaced: 0,
		stopped: false,
		taken: Math.min(cards, limit),
	};
	if (options.dryRun || cards === 0) {
		return result;
	}
	const covers = services();
	const looked = (entry: CardEntry) =>
		Entry.updateOne(
			{ _id: entry._id },
			{ $set: { coverCheckedAt: covers.now() } },
			{ timestamps: false }
		);
	const work = async (entry: CardEntry) => {
		const name = `${entry.kind}/${entry.slug}`;
		try {
			const done = await replaceOne(models, entry, covers);
			result[done]++;
			log(`replace-cards: ${name} ${done}`);
			if (done === "kept" || done === "needsBrowser") {
				await looked(entry);
			}
		} catch (error) {
			if (error instanceof GithubLimitError) {
				throw error;
			}
			result.errors++;
			log(`replace-cards: failed ${name}: ${short(error)}`);
			// Without the date a failing entry would be the first of every run.
			await looked(entry);
		}
	};
	const rows: CardEntry[] = await Entry.find(CARD_COVERS)
		.select({ ...COVER_FIELDS, media: 1 })
		.sort({ coverCheckedAt: 1, _id: 1 })
		.limit(limit)
		.lean();
	try {
		await runPool(
			rows,
			ENTRIES_AT_ONCE,
			work,
			(error) => error instanceof GithubLimitError
		);
	} catch (error) {
		if (!(error instanceof GithubLimitError)) {
			throw error;
		}
		result.stopped = true;
		log(`replace-cards: stopped: ${error.message}`);
	} finally {
		await covers.close();
	}
	return result;
}
