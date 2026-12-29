import { fetchPreview } from "@updatenight/api/preview";
import type {
	ImportedField,
	ImportedProject,
	ProfileImportResult,
} from "@updatenight/types/profile-import";
import { pagePreview } from "../page-preview.ts";
import {
	FIELD_LIMITS,
	fieldsFrom,
	PROJECT_LIMITS,
	plainText,
} from "./suggestions.ts";

/**
 * Suggestions from links a member pastes. Every page is read through the
 * guarded fetch of link previews (public addresses only, HTML only, 256 KB,
 * 8 seconds), and only its title and description are used.
 */

const WWW = /^www\./;

/** Sites where a link is a person's page and not something they made. */
const PROFILE_HOSTS = new Set([
	"behance.net",
	"bsky.app",
	"dev.to",
	"dribbble.com",
	"instagram.com",
	"linkedin.com",
	"mastodon.social",
	"medium.com",
	"threads.net",
	"twitter.com",
	"x.com",
	"youtube.com",
]);
/** Code sites: one path part is a person, two are a repository. */
const CODE_HOSTS = new Set(["codeberg.org", "github.com", "gitlab.com"]);

interface LinkPlace {
	host: string;
	/** A link to a person's page on a known site. */
	isProfile: boolean;
	isRepository: boolean;
	/** The front page of a site, so it can be the member's own website. */
	isRoot: boolean;
}

export function linkPlace(address: string): LinkPlace {
	const url = new URL(address);
	const host = url.hostname.toLowerCase().replace(WWW, "");
	const parts = url.pathname.split("/").filter(Boolean);
	const isCode = CODE_HOSTS.has(host);
	return {
		host,
		isProfile: isCode ? parts.length === 1 : PROFILE_HOSTS.has(host),
		isRepository: isCode && parts.length >= 2,
		isRoot: parts.length === 0,
	};
}

interface LinkResult {
	failed: boolean;
	fields: ImportedField[];
	project: ImportedProject | null;
}

async function readLink(address: string): Promise<LinkResult> {
	const { host, isProfile, isRepository, isRoot } = linkPlace(address);
	const website = isProfile || isRoot ? address : null;
	let page: ReturnType<typeof pagePreview>;
	try {
		page = pagePreview(address, await fetchPreview(address));
	} catch {
		// Some sites refuse every reader. The link can still be the website.
		return {
			failed: true,
			fields: fieldsFrom(host, { websiteUrl: website }),
			project: null,
		};
	}
	if (isProfile) {
		return {
			failed: false,
			fields: fieldsFrom(host, {
				bio: plainText(page.ogDescription, FIELD_LIMITS.bio),
				websiteUrl: website,
			}),
			project: null,
		};
	}
	return {
		failed: false,
		fields: fieldsFrom(host, { websiteUrl: website }),
		project: {
			category: isRepository ? "Open source" : "Website",
			description: plainText(page.ogDescription, PROJECT_LIMITS.description),
			...(isRepository ? { sourceUrl: address } : { demoUrl: address }),
			source: host,
			tagline: plainText(page.ogDescription, PROJECT_LIMITS.tagline),
			tags: [],
			title: plainText(page.ogTitle ?? host, PROJECT_LIMITS.title),
			type: isRepository ? "open-source" : "website",
		},
	};
}

/** Reads every link at once. One that fails does not stop the others. */
export async function importLinks(
	addresses: readonly string[]
): Promise<ProfileImportResult> {
	const unique = [...new Set(addresses)];
	const results = await Promise.all(unique.map(readLink));
	return {
		failed: unique.filter((_, index) => results[index]?.failed),
		fields: results.flatMap((result) => result.fields),
		projects: results.flatMap((result) =>
			result.project ? [result.project] : []
		),
	};
}
