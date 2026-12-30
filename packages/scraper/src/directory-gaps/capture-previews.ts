/**
 * Photographs the live demo of published components that show only their name:
 * those with no preview, or with the share card of their library as one. The
 * page is the component's own docs page; where one page holds several
 * components, no demo can be told to be this one, so none is taken. The
 * photos go under the path a library sync leaves alone, with the colour
 * around the demo (see ComponentPreview). Every change is recorded
 * (picture-changes.ts).
 */
import { createHash } from "node:crypto";
import { COMPONENT_SHARE_CARD_URL } from "@updatenight/types/component-library";
import type { CoverServices } from "../bulk/covers.ts";
import { short } from "../bulk/covers-resolve.ts";
import { asWebsite } from "../bulk/covers-rules.ts";
import { runPool } from "../bulk/run-pool.ts";
import { COMPONENT_CAPTURE_PATH } from "../component-libraries/sync.ts";
import type { DemoBrowser } from "./demo-browser.ts";
import {
	type PictureModels,
	type PictureValues,
	writePictures,
} from "./picture-changes.ts";

export const DEFAULT_CAPTURE_PREVIEWS = 10;
const PAGES_AT_ONCE = 2;

export const WITHOUT_DEMO = {
	docsUrl: { $regex: "^https://" },
	kind: "component",
	status: "published",
	$or: [
		{ componentPreview: null },
		{
			"componentPreview.type": "image",
			"componentPreview.url": {
				$options: "i",
				$regex: COMPONENT_SHARE_CARD_URL.source,
			},
		},
	],
};

export interface CapturePreviewsOptions {
	dryRun?: boolean;
	limit?: number;
	log?: (line: string) => void;
}

export interface CapturePreviewsResult {
	/** Components that show a photo now. */
	captured: number;
	/** Components edited during the run: left as they are. */
	changed: number;
	/** Published components with a docs page and no picture of their own. */
	components: number;
	/** Components that failed; the log says why. */
	errors: number;
	/** Components whose page did not open or shows no demo. */
	noDemo: number;
	/** Components without a docs page of their own. */
	noPage: number;
	/** Components the run took, or would take in a dry run. */
	taken: number;
}

export interface CaptureServices extends Pick<CoverServices, "now" | "upload"> {
	browser: DemoBrowser;
}

type ComponentRow = PictureValues & {
	_id: unknown;
	docsUrl: string;
	slug: string;
};

/** The docs page when it can be about this component only. */
function ownPage(docsUrl: string): string | undefined {
	const page = asWebsite(docsUrl);
	return page && new URL(docsUrl).hash === "" && new URL(page).pathname !== "/"
		? page
		: undefined;
}

interface CaptureOutcome {
	done: "captured" | "changed" | "noDemo" | "noPage";
	why?: string;
}

async function captureOne(
	models: PictureModels,
	row: ComponentRow,
	{ browser, now, upload }: CaptureServices,
	seen: Set<string>
): Promise<CaptureOutcome> {
	const page = ownPage(row.docsUrl);
	if (!page) {
		return { done: "noPage" };
	}
	const sharing: number = await models.Entry.countDocuments({
		docsUrl: row.docsUrl,
		kind: "component",
	});
	if (sharing > 1) {
		return { done: "noPage", why: `${sharing} components on one page` };
	}
	const shot = await browser.capture(page);
	if (!shot.ok) {
		return { done: "noDemo", why: shot.detail ?? shot.reason };
	}
	const hash = createHash("sha256").update(shot.webp).digest("hex").slice(0, 8);
	const id = String(row._id);
	// The same photo on two pages is a part of the site, not a component.
	if (seen.has(hash)) {
		return { done: "noDemo", why: "the same photo as another component" };
	}
	seen.add(hash);
	const url = await upload(
		shot.webp,
		`${COMPONENT_CAPTURE_PATH.slice(1)}${id}-${hash}.webp`,
		"image/webp"
	);
	const written = await writePictures(models, {
		after: {
			componentPreview: { background: shot.background, type: "image", url },
		},
		entry: row,
		job: "preview",
		looked: { previewCheckedAt: now() },
		unchanged: { docsUrl: row.docsUrl },
	});
	return { done: written ? "captured" : "changed" };
}

/** `services` is only asked for when the run writes. */
export async function capturePreviews(
	models: PictureModels,
	services: () => Promise<CaptureServices>,
	options: CapturePreviewsOptions = {}
): Promise<CapturePreviewsResult> {
	const { Entry } = models;
	const log = options.log ?? (() => undefined);
	const limit = options.limit ?? DEFAULT_CAPTURE_PREVIEWS;
	const components: number = await Entry.countDocuments(WITHOUT_DEMO);
	const result: CapturePreviewsResult = {
		captured: 0,
		changed: 0,
		components,
		errors: 0,
		noDemo: 0,
		noPage: 0,
		taken: Math.min(components, limit),
	};
	if (options.dryRun || components === 0) {
		return result;
	}
	const ready = await services();
	const seen = new Set<string>();
	const work = async (row: ComponentRow) => {
		let done: CaptureOutcome["done"] | "errors";
		try {
			const outcome = await captureOne(models, row, ready, seen);
			done = outcome.done;
			const why = outcome.why ? `: ${outcome.why}` : "";
			log(`capture-previews: ${row.slug} ${done}${why}`);
		} catch (error) {
			done = "errors";
			log(`capture-previews: failed ${row.slug}: ${short(error)}`);
		}
		result[done]++;
		if (done !== "captured" && done !== "changed") {
			// To the back of the queue, so the next run takes others.
			await Entry.updateOne(
				{ _id: row._id },
				{ $set: { previewCheckedAt: ready.now() } },
				{ timestamps: false }
			);
		}
	};
	try {
		const rows: ComponentRow[] = await Entry.find(WITHOUT_DEMO)
			.select("slug docsUrl componentPreview")
			.sort({ previewCheckedAt: 1, _id: 1 })
			.limit(limit)
			.lean();
		await runPool(rows, PAGES_AT_ONCE, work, () => false);
	} finally {
		await ready.browser.close();
	}
	return result;
}
