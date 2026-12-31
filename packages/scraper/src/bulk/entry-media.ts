/**
 * The pictures and videos of a tool, skill or MCP server, read from the two
 * places its maker shows them: the website and the README of its GitHub
 * repository. Pictures are kept as our own copies under
 * `entries/<id>-<n>.<ext>`; videos play from the source. The cover rules
 * (covers.ts) go on choosing the one picture of the cards.
 */
import { createHash } from "node:crypto";
import type { NewsMedia } from "@updatenight/types/news";
import type { SourceContent } from "./content.ts";
import { githubRepoUrl, short } from "./covers-resolve.ts";
import {
	chooseWebsite,
	isGithubCard,
	pickReadmeImages,
	readmeRawBase,
} from "./covers-rules.ts";
import type { Model, PipelineDeps } from "./deps.ts";
import {
	downloadPicture,
	looksLikePortrait,
	type NewsImageDeps,
} from "./news-image.ts";
import { looksLikeJunkImage, looksLikeSiteCard } from "./news-image-rules.ts";
import {
	NEWS_MEDIA_MAX,
	PAGE_CANDIDATES_MAX,
	pageImageCandidates,
	pictureKey,
} from "./news-image-sources.ts";
import { storeVideos } from "./news-media.ts";
import {
	distinctVideos,
	pageVideos,
	readmeVideos,
	type SourceVideo,
} from "./page-media.ts";
import { storePicture } from "./store-picture.ts";

export interface EntryMediaRow {
	_id: unknown;
	docsUrl?: string;
	homepageUrl?: string;
	kind?: string;
	media?: NewsMedia[];
	mediaCheckedAt?: Date;
	repoUrl?: string;
}

export const ENTRY_MEDIA_FIELDS =
	"kind homepageUrl repoUrl docsUrl media mediaCheckedAt";

export interface EntryMediaDeps
	extends Pick<
		NewsImageDeps,
		"fetchBytes" | "fetchHtml" | "upload" | "videoShape"
	> {
	/** The repository info and README of a GitHub address. */
	fetchContent: (url: string) => Promise<SourceContent>;
}

interface Picture {
	/** In the text of a page, where a near square one is mostly a portrait. */
	inText: boolean;
	url: string;
}

interface Found {
	pictures: Picture[];
	videos: SourceVideo[];
}

const NOTHING: Found = { pictures: [], videos: [] };

function readmeMedia(repo: SourceContent | undefined): Found {
	const [owner, name] = repo?.github?.fullName.split("/") ?? [];
	if (!(owner && name && repo?.readme)) {
		return NOTHING;
	}
	const base = readmeRawBase(owner, name);
	return {
		pictures: pickReadmeImages(repo.readme, base, PAGE_CANDIDATES_MAX).map(
			(url) => ({ inText: false, url })
		),
		videos: readmeVideos(repo.readme, base),
	};
}

async function websiteMedia(
	site: string | undefined,
	deps: EntryMediaDeps
): Promise<Found> {
	if (!site) {
		return NOTHING;
	}
	let page: { html: string; url: string };
	try {
		page = await deps.fetchHtml(site);
	} catch {
		// A site that is down or blocks readers leaves the README.
		return NOTHING;
	}
	return {
		pictures: pageImageCandidates(page.html, page.url)
			.filter(({ url }) => !(isGithubCard(url) || looksLikeSiteCard(url, site)))
			.map(({ source, url }) => ({ inText: source === "article", url })),
		videos: pageVideos(page.html, page.url, { wholePage: true }),
	};
}

async function storePictures(
	pictures: Picture[],
	name: string,
	deps: EntryMediaDeps
): Promise<NewsMedia[]> {
	const stored: NewsMedia[] = [];
	const seenAddresses = new Set<string>();
	const seenBytes = new Set<string>();
	for (const { inText, url } of pictures) {
		if (stored.length >= NEWS_MEDIA_MAX) {
			break;
		}
		const address = pictureKey(url);
		if (seenAddresses.has(address) || looksLikeJunkImage(url)) {
			continue;
		}
		seenAddresses.add(address);
		const ready = await downloadPicture(deps, url);
		if (typeof ready === "string" || (inText && looksLikePortrait(ready))) {
			continue;
		}
		const hash = createHash("sha256").update(ready.bytes).digest("hex");
		if (seenBytes.has(hash)) {
			continue;
		}
		seenBytes.add(hash);
		const { height, width } = ready.size;
		stored.push({
			kind: "image",
			url: await storePicture(deps, `${name}-${stored.length + 1}`, ready),
			height,
			width,
		});
	}
	return stored;
}

/**
 * The pictures and videos of one entry, videos first, with copies stored. A
 * page or picture that cannot be read is left out; only a storage failure and
 * a GitHub limit throw, so the entry is read again later.
 */
export async function findEntryMedia(
	entry: EntryMediaRow,
	deps: EntryMediaDeps
): Promise<NewsMedia[]> {
	const repoUrl =
		githubRepoUrl(entry.repoUrl) ?? githubRepoUrl(entry.homepageUrl);
	const repo = repoUrl ? await deps.fetchContent(repoUrl) : undefined;
	if (repo?.retryLater) {
		throw new Error(`GitHub cannot be read now: ${repo.error ?? "limit"}`);
	}
	const site = chooseWebsite({
		docsUrl: entry.docsUrl,
		homepageUrl: entry.homepageUrl,
		repoHomepage: repo?.github?.homepage,
	});
	const website = await websiteMedia(site?.url, deps);
	const readme = readmeMedia(repo);
	const name = `entries/${String(entry._id)}`;
	const videos = await storeVideos(
		distinctVideos([...website.videos, ...readme.videos]),
		name,
		deps
	);
	const pictures = await storePictures(
		[...website.pictures, ...readme.pictures],
		name,
		deps
	);
	return [...videos.map((video) => video.piece), ...pictures];
}

/**
 * Records a look on the entry. A look that found nothing, or less than the
 * entry already shows, keeps the list as it is. `updatedAt` stays, since the
 * entry itself did not change.
 */
export async function saveEntryMedia(
	Entry: Model,
	entry: EntryMediaRow,
	media: NewsMedia[],
	now: Date
): Promise<boolean> {
	const better = media.length > 0 && media.length >= (entry.media?.length ?? 0);
	await Entry.updateOne(
		{ _id: entry._id },
		{ $set: { mediaCheckedAt: now, ...(better ? { media } : {}) } },
		{ timestamps: false }
	);
	return better;
}

/**
 * The media of an entry the extract stage just wrote. A failure is logged
 * and never blocks the entry; `bulk media-backfill` reads it later. A
 * component shows its own preview, so it has no list.
 */
export async function attachEntryMedia(
	deps: PipelineDeps,
	entryId: string
): Promise<void> {
	const images = deps.newsImages;
	if (!images) {
		return;
	}
	try {
		const entry: EntryMediaRow | null = await deps.models.Entry.findById(
			entryId
		)
			.select(ENTRY_MEDIA_FIELDS)
			.lean();
		if (!entry || entry.kind === "component" || entry.mediaCheckedAt) {
			return;
		}
		const media = await findEntryMedia(entry, {
			fetchBytes: images.fetchBytes,
			fetchContent: deps.fetchContent,
			fetchHtml: images.fetchHtml,
			upload: images.upload,
			videoShape: images.videoShape,
		});
		await saveEntryMedia(deps.models.Entry, entry, media, deps.now());
	} catch (error) {
		deps.log(`extract: no media for ${entryId}: ${short(error)}`);
	}
}
