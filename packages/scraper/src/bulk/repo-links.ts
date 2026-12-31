/**
 * `bun run bulk repo-links`: puts right the repository links that an AI
 * answer left broken (issue #684): a link with a note behind it, a link that
 * names only the owner, or a page of the repository. The rule is the one new
 * entries go through. A link that names no repository is taken off. Without
 * --write it only reports.
 */
import { errorMessage } from "../error-text.ts";
import { repoLinkFromAnswer } from "./canonical-url.ts";
import type { Model } from "./deps.ts";

export const DEFAULT_REPO_LINK_LIMIT = 50;
const LOGGED_LENGTH = 200;

export interface RepoLinksResult {
	/** Every entry with a broken link. */
	broken: number;
	/** Not written, such as when another entry has this repository. */
	errors: number;
	removed: number;
	repaired: number;
}

interface LinkRow {
	_id: unknown;
	kind?: string;
	repoUrl?: string;
	slug?: string;
}

/** What was read from GitHub belongs to the old link and is read again. */
function linkUpdate(link: string | undefined) {
	return link
		? {
				$set: { repoUrl: link },
				$unset: { "github.checkedAt": "", "github.starsCheckedAt": "" },
			}
		: { $unset: { github: "", repoUrl: "" } };
}

export async function runRepoLinks(
	Entry: Model,
	options: { limit?: number; write?: boolean },
	log: (line: string) => void
): Promise<RepoLinksResult> {
	const label = options.write ? "repo-links" : "repo-links (dry run)";
	const rows: LinkRow[] = await Entry.find({
		repoUrl: { $exists: true },
		status: { $ne: "archived" },
	})
		.select({ kind: 1, repoUrl: 1, slug: 1 })
		.lean();
	const broken = rows.filter(
		(row) =>
			row.repoUrl && repoLinkFromAnswer(row.repoUrl) !== row.repoUrl.trim()
	);
	const result: RepoLinksResult = {
		broken: broken.length,
		errors: 0,
		removed: 0,
		repaired: 0,
	};
	for (const row of broken.slice(0, options.limit ?? DEFAULT_REPO_LINK_LIMIT)) {
		const link = repoLinkFromAnswer(row.repoUrl);
		log(
			`${label}: ${row.kind}/${row.slug} ${JSON.stringify(row.repoUrl?.slice(0, LOGGED_LENGTH))} -> ${link ?? "none"}`
		);
		if (!options.write) {
			continue;
		}
		try {
			const written = await Entry.updateOne(
				{ _id: row._id, repoUrl: row.repoUrl },
				linkUpdate(link)
			);
			result[link ? "repaired" : "removed"] += written.matchedCount;
		} catch (error) {
			result.errors++;
			log(`${label}: ${row.kind}/${row.slug} failed: ${errorMessage(error)}`);
		}
	}
	log(
		`${label}: ${result.broken} broken links, ${result.repaired} repaired, ${result.removed} taken off, ${result.errors} errors`
	);
	return result;
}
