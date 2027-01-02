/**
 * The banner of an issue: chosen from its content (banner-choice.ts), drawn
 * here by our own template (@updatenight/carousel/banner), kept in the picture
 * bucket of the site and written on the issue. It is made once:
 *
 * - by the tick, right after the draft was made, without anybody doing
 *   anything (makeWaitingBanners). A send never waits for it: an issue that
 *   goes out without one is an email without a picture on top, and it gets
 *   its banner for the site at the next tick;
 * - again by an admin, only while the issue is a draft (makeBannerAgain);
 * - for the issues sent before banners existed, by
 *   `bun run bulk newsletter banners` (backfillBanners).
 */
import { createHash } from "node:crypto";
import type { BannerInput } from "@updatenight/carousel/banner/types";
import { BANNER_SIZE } from "@updatenight/carousel/banner/types";
import type { IssueBanner } from "@updatenight/types/newsletter";
import { bunImage } from "../bulk/news-image-prepare.ts";
import { errorText } from "../error-text.ts";
import { bannerChoice, hasBanner } from "./banner-choice.ts";
import { loadBannerPictures } from "./banner-pictures.ts";
import {
	type BannerRow,
	type BannerStore,
	mongoBannerStore,
	type StoredBanner,
} from "./banner-store.ts";
import { issueBanner } from "./banner-view.ts";
import { HOUR_MS } from "./schedule.ts";

/** The longest one banner may take, pictures and storage and all. */
const MAKE_LIMIT_MS = 45_000;
/** The tick looks this far back; older issues are for the command. */
const LOOK_BACK_MS = 72 * HOUR_MS;
const PER_TICK = 5;
/** An issue that fails this often is left alone until the next release. */
const MAX_TRIES = 5;
/** High: a night sky is dark and smooth, where a JPEG shows steps first. */
const QUALITY = 94;
const HASH_LENGTH = 12;

export interface BannerDeps {
	draw: (input: BannerInput) => Promise<Uint8Array>;
	log: (line: string) => void;
	now: () => Date;
	pictures: typeof loadBannerPictures;
	store: BannerStore;
	/** The public address of the stored picture, or null without a bucket. */
	upload: (
		bytes: Uint8Array,
		key: string,
		contentType: string
	) => Promise<string | null>;
	waitMs: number;
}

export type BannerResult =
	| { banner: IssueBanner; status: "made" }
	| { reason: string; status: "failed" }
	/** The issue has one, may not get one, or changed while it was drawn. */
	| { status: "kept" | "missing" };

/** The drawing as a JPEG: mail apps show it, and it is small. */
async function drawBanner(input: BannerInput): Promise<Uint8Array> {
	// The drawing code holds fonts and a native module, so a server that never
	// makes a banner never loads it.
	const { renderBanner } = await import("@updatenight/carousel/banner");
	const Image = bunImage();
	return await new Image(await renderBanner(input))
		.jpeg({ quality: QUALITY })
		.bytes();
}

async function uploadBanner(
	bytes: Uint8Array,
	key: string,
	contentType: string
): Promise<string | null> {
	const { uploadToR2 } = await import("@updatenight/ai");
	return await uploadToR2(bytes, key, contentType);
}

export const defaultBannerDeps: BannerDeps = {
	draw: drawBanner,
	log: (line) => console.info(`[newsletter] ${line}`),
	now: () => new Date(),
	pictures: loadBannerPictures,
	store: mongoBannerStore,
	upload: uploadBanner,
	waitMs: MAKE_LIMIT_MS,
};

async function makeBanner(
	row: BannerRow,
	take: number,
	deps: BannerDeps
): Promise<BannerResult> {
	const { content, id, kind, periodKey, slug } = row;
	if (!hasBanner(kind)) {
		return { status: "kept" };
	}
	const known = await deps.store.logos(
		content.tools.map((tool) => tool.entryId)
	);
	const choice = bannerChoice({ content, kind, periodKey }, known);
	const { pictures, tiles } = await deps.pictures(choice);
	const bytes = await deps.draw({
		date: choice.date,
		headline: choice.headline,
		label: choice.label,
		pictures,
		seed: slug,
		take,
		tiles,
		turn: choice.turn,
	});
	// The bytes name the file, so no other picture ever gets this address.
	const print = createHash("sha256").update(bytes).digest("hex");
	const url = await deps.upload(
		bytes,
		`newsletter/${slug}-${print.slice(0, HASH_LENGTH)}.jpg`,
		"image/jpeg"
	);
	if (!url) {
		throw new Error("no picture bucket is set");
	}
	const banner: StoredBanner = {
		...BANNER_SIZE,
		alt: choice.alt,
		madeAt: deps.now(),
		take,
		url,
	};
	if (!(await deps.store.save(row, banner))) {
		deps.log(`newsletter banner ${slug}: not saved, ${id} changed meanwhile`);
		return { status: "kept" };
	}
	deps.log(`newsletter banner ${slug}: made, drawing ${take + 1}`);
	return { banner: issueBanner(banner), status: "made" };
}

/** Never throws: a banner that fails is a reason, and the issue goes on. */
async function tryMake(
	issueId: string,
	pick: (row: BannerRow) => number | null,
	deps: BannerDeps
): Promise<BannerResult> {
	let timer: ReturnType<typeof setTimeout> | undefined;
	try {
		return await Promise.race([
			(async (): Promise<BannerResult> => {
				const row = await deps.store.find(issueId);
				if (!row) {
					return { status: "missing" };
				}
				const take = pick(row);
				return take === null
					? { status: "kept" }
					: await makeBanner(row, take, deps);
			})(),
			new Promise<never>((_, reject) => {
				timer = setTimeout(
					() => reject(new Error("it took too long")),
					deps.waitMs
				);
			}),
		]);
	} catch (error) {
		const reason = errorText(error, 200);
		deps.log(`newsletter banner of issue ${issueId} failed: ${reason}`);
		return { reason, status: "failed" };
	} finally {
		clearTimeout(timer);
	}
}

/** The first banner of a draft or a sent issue; one that is there stays. */
export function makeFirstBanner(
	issueId: string,
	overrides: Partial<BannerDeps> = {}
): Promise<BannerResult> {
	return tryMake(
		issueId,
		(row) =>
			!row.banner && (row.status === "draft" || row.status === "sent")
				? 0
				: null,
		{ ...defaultBannerDeps, ...overrides }
	);
}

/** Another drawing of a draft. An issue that goes out keeps what it has. */
export function makeBannerAgain(
	issueId: string,
	overrides: Partial<BannerDeps> = {}
): Promise<BannerResult> {
	return tryMake(
		issueId,
		(row) => {
			if (row.status !== "draft") {
				return null;
			}
			return row.banner ? row.banner.take + 1 : 0;
		},
		{ ...defaultBannerDeps, ...overrides }
	);
}

/** How often the banner of an issue failed in this process. */
const failures = new Map<string, number>();
let running: Promise<void> | null = null;

async function makeWaiting(deps: BannerDeps): Promise<void> {
	try {
		const ids = await deps.store.waiting({
			dueFrom: new Date(deps.now().getTime() - LOOK_BACK_MS),
			limit: PER_TICK,
			statuses: ["draft", "sent"],
		});
		for (const id of ids) {
			const failed = failures.get(id) ?? 0;
			if (failed >= MAX_TRIES) {
				continue;
			}
			// biome-ignore lint/performance/noAwaitInLoops: one at a time, so the server never draws many pictures at once
			const made = await makeFirstBanner(id, deps);
			if (made.status === "failed") {
				failures.set(id, failed + 1);
			} else {
				failures.delete(id);
			}
		}
	} catch (error) {
		deps.log(`newsletter banners: ${errorText(error, 200)}`);
	}
}

/**
 * Makes the banners of the issues around now that have none, in the
 * background: nothing waits for it, it never throws, and a second call while
 * it works changes nothing.
 */
export function makeWaitingBanners(overrides: Partial<BannerDeps> = {}): void {
	running ??= makeWaiting({ ...defaultBannerDeps, ...overrides }).finally(
		() => {
			running = null;
		}
	);
}

/** Waits for makeWaitingBanners; for the command line and tests. */
export async function settleBanners(): Promise<void> {
	await running;
}

export interface BannerBackfill {
	failed: number;
	made: number;
}

/**
 * A banner for every issue that was sent without one. A second run finds only
 * those that failed, and nothing that is there is ever drawn again.
 */
export async function backfillBanners(
	overrides: Partial<BannerDeps> = {}
): Promise<BannerBackfill> {
	const deps = { ...defaultBannerDeps, ...overrides };
	const done: BannerBackfill = { failed: 0, made: 0 };
	for (const id of await deps.store.waiting({ statuses: ["sent"] })) {
		// biome-ignore lint/performance/noAwaitInLoops: one at a time, so other sites and the server are not loaded
		const { status } = await makeFirstBanner(id, deps);
		if (status === "made" || status === "failed") {
			done[status]++;
		}
	}
	return done;
}
