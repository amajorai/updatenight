/**
 * The rows of the reference import in the bulk queue: new links go in with
 * what their own page says, links that are no longer public go out, and what
 * turned out to be an article is closed.
 */
import type { SourceContent } from "../bulk/content.ts";
import type { PipelineDeps } from "../bulk/deps.ts";
import { upsertShares } from "../bulk/ingest.ts";
import { markSkipped } from "../bulk/job.ts";
import { runPool } from "../bulk/run-pool.ts";
import { cleanEmbed, type UrlShare } from "../bulk/shares.ts";
import {
	type LinkToImport,
	type ReferenceDeps,
	WAITING_REFERENCES,
} from "./plan.ts";
import { readPublicReferences } from "./sources.ts";

/** The channel name the AI stages see for these links. */
export const REFERENCE_CHANNEL = "public-posts";
const PAGES_AT_ONCE = 4;

export interface QueueCounts {
	dead: number;
	/** Links GitHub's rate limit put off; the next run reads them. */
	putOff: number;
	queued: number;
	unreadable: number;
}

/**
 * The stored link. It keeps where the link was, by id, and what the page
 * says about itself. The words of the post and who wrote it stay out: the
 * model does not need them, and they must go when the post goes.
 */
function shareOf(link: LinkToImport, content: SourceContent): UrlShare {
	const embed = cleanEmbed({
		description: content.meta.description,
		title: content.meta.title,
		url: link.url,
	});
	return {
		kind: "reference",
		sourceDate: link.at,
		url: link.url,
		payload: {
			channelName: REFERENCE_CHANNEL,
			embeds: embed ? [embed] : [],
			messageId: link.refs[0] ?? "",
			messageIds: link.refs,
			shares: link.refs.length,
			text: "",
		},
	};
}

/**
 * Reads the page of each link and stores the link. A dead or unreadable page
 * is stored as skipped, so it costs no AI and no later run opens it again.
 */
export async function queueLinks(
	pipeline: PipelineDeps,
	links: readonly LinkToImport[]
): Promise<QueueCounts> {
	const counts: QueueCounts = { dead: 0, putOff: 0, queued: 0, unreadable: 0 };
	const queueOne = async (link: LinkToImport) => {
		const content = await pipeline.fetchContent(link.url);
		if (content.retryLater) {
			counts.putOff++;
			return;
		}
		await upsertShares(pipeline, [shareOf(link, content)]);
		if (content.state === "ok") {
			counts.queued++;
			return;
		}
		const row = await pipeline.models.RawSource.findOne({
			kind: "reference",
			url: link.url,
		}).lean();
		const dead = content.state === "dead";
		await markSkipped(
			pipeline,
			row,
			dead ? "dead link" : "page unreadable and nothing was shared about it"
		);
		counts[dead ? "dead" : "unreadable"]++;
	};
	await runPool(links, PAGES_AT_ONCE, queueOne, () => false);
	return counts;
}

/**
 * Takes waiting links out of the queue when no public post or project holds
 * them any more: hidden, deleted, edited out, or the profile went private
 * since they were stored. Answers how many. The row goes, so the link counts
 * as new when somebody shares it in public again.
 */
export async function dropWithdrawn({
	pipeline,
	sources,
}: ReferenceDeps): Promise<number> {
	const { RawSource } = pipeline.models;
	const rows: Array<{
		_id: unknown;
		rawPayload?: { messageIds?: string[] };
		url: string;
	}> = await RawSource.find(WAITING_REFERENCES)
		.select({ rawPayload: 1, url: 1 })
		.lean();
	if (rows.length === 0) {
		return 0;
	}
	const { references } = await readPublicReferences(sources, {
		refs: rows.flatMap((row) => row.rawPayload?.messageIds ?? []),
	});
	const stillPublic = new Set(references.map((reference) => reference.url));
	const withdrawn = rows.filter((row) => !stillPublic.has(row.url));
	for (const row of withdrawn) {
		await RawSource.deleteOne({ _id: row._id, ...WAITING_REFERENCES });
	}
	return withdrawn.length;
}

/**
 * Closes the links that turned out to be articles. A post on the site is no
 * news source, so this import writes tools only and never a news story.
 */
export async function closeArticles(pipeline: PipelineDeps): Promise<number> {
	const rows: Array<{ _id: unknown }> = await pipeline.models.RawSource.find({
		...WAITING_REFERENCES,
		"triage.type": "news",
	})
		.select({ _id: 1 })
		.lean();
	for (const row of rows) {
		await markSkipped(pipeline, row, "an article, not a tool");
	}
	return rows.length;
}
