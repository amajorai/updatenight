import type { ComponentPreview } from "@updatenight/types/entry";
import type {
	PublicRequestOptions,
	PublicTextPage,
} from "../component-libraries.ts";

export type DiscoverySource = "registry" | "sitemap" | "html" | "tree";

export interface DiscoveredComponent {
	block: boolean;
	description?: string;
	docsUrl?: string;
	installSnippet?: string;
	name: string;
	slug: string;
}

export interface EnrichedComponent extends DiscoveredComponent {
	image?: string;
	/** True when its page did not answer this time, false when it is gone. */
	pageUnread?: boolean;
	preview?: ComponentPreview;
}

export interface DiscoveryResult {
	components: DiscoveredComponent[];
	/** Why each source that was tried gave nothing, for the library note. */
	notes: string[];
	source: DiscoverySource | "none";
	/** The registry document that answered, for registry results. */
	sourceUrl?: string;
	/** Sources that did not answer, or not in full: they do not say what is gone. */
	unread: DiscoverySource[];
}

export interface LibraryInput {
	description?: string;
	docsUrl?: string;
	homepageUrl: string;
	name?: string;
	repoUrl?: string;
}

export interface DiscoveryNetwork {
	assertPublicHttpsUrl: (url: string) => Promise<URL>;
	fetchHtml: (url: string) => Promise<{ html: string; url: string }>;
	fetchText: (
		url: string,
		allowedContentTypes: readonly string[],
		options?: PublicRequestOptions
	) => Promise<PublicTextPage>;
	githubToken?: string;
	/** Whether a picture is gone for good or is no picture (picture-check.ts). */
	isDeadPicture?: (url: string) => Promise<boolean>;
}

/** State shared by every library of one run. */
export interface DiscoveryRunState {
	/** Set once the GitHub API answered 403 or 429: no more tree calls. */
	treeStopped?: string;
}
