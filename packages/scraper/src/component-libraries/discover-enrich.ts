import {
	type ComponentPageMetadata,
	chooseComponentPreview,
	extractPageMetadata,
	retainPublicMedia,
} from "../component-libraries.ts";
import type {
	DiscoveredComponent,
	DiscoveryNetwork,
	DiscoverySource,
	EnrichedComponent,
	LibraryInput,
} from "./discover-types.ts";
import { isUnread } from "./fetch-failure.ts";
import { componentTitle, genericValues, stripDashes } from "./rules.ts";
import { siteHost } from "./sitemap.ts";

const PAGE_CONCURRENCY = 3;

interface PageRead {
	metadata?: ComponentPageMetadata;
	/** Set when the page failed: true when it may well be there. */
	unread?: boolean;
	url?: string;
}

async function readComponentPage(
	url: string,
	network: DiscoveryNetwork
): Promise<PageRead> {
	try {
		const page = await network.fetchHtml(url);
		const metadata = await retainPublicMedia(
			extractPageMetadata(page.html, page.url),
			network.assertPublicHttpsUrl
		);
		// A dead picture is not stored: the site would ask for it on every view.
		if (metadata.image && (await network.isDeadPicture?.(metadata.image))) {
			metadata.image = undefined;
		}
		return { metadata, url: page.url };
	} catch (error) {
		return { unread: isUnread(error) };
	}
}

/** A component whose page gave nothing. A guessed link is dropped with it. */
function withoutPage(
	component: DiscoveredComponent,
	{ unread }: PageRead,
	linkVerified: boolean
): EnrichedComponent {
	return {
		...component,
		...(linkVerified ? {} : { docsUrl: undefined }),
		...(unread === undefined ? {} : { pageUnread: unread }),
	};
}

async function mapLimit<T, R>(
	items: readonly T[],
	limit: number,
	work: (item: T) => Promise<R>
): Promise<R[]> {
	const results: R[] = new Array(items.length);
	let next = 0;
	const lane = async () => {
		while (next < items.length) {
			const index = next++;
			results[index] = await work(items[index] as T);
		}
	};
	await Promise.all(
		Array.from({ length: Math.max(1, Math.min(limit, items.length)) }, lane)
	);
	return results;
}

/**
 * Reads the docs page of every component that has one, three at a time,
 * for its preview media, a description and a cleaner title. Page values
 * many components share (the site default description or image) are not
 * used. A docs page that does not answer is dropped from the component.
 */
export async function enrichComponents(
	library: LibraryInput,
	components: readonly DiscoveredComponent[],
	network: DiscoveryNetwork,
	source: DiscoverySource | "ai"
): Promise<EnrichedComponent[]> {
	// Registry titles are the makers' own names; sitemap, HTML and tree names
	// come from slugs or link text and give way to a page title.
	const keepNames = source === "registry";
	// Sitemap, HTML and AI pages are real links; registry pages are guessed.
	const linksVerified = source !== "registry";
	const reads = await mapLimit(components, PAGE_CONCURRENCY, (component) =>
		component.docsUrl
			? readComponentPage(component.docsUrl, network)
			: Promise.resolve({} as PageRead)
	);
	const genericDescriptions = genericValues(
		reads.map((read) => read.metadata?.description),
		[library.description]
	);
	const genericImages = genericValues(
		reads.map((read) => read.metadata?.image)
	);
	const host = URL.canParse(library.homepageUrl)
		? siteHost(new URL(library.homepageUrl).hostname)
		: undefined;
	const useShadcnDemos = host === "ui.shadcn.com";
	const titles = reads.map((read) =>
		componentTitle(read.metadata?.title, [library.name, host])
	);
	const genericTitles = genericValues(titles);

	return components.map((component, index) => {
		const read = reads[index] ?? {};
		const metadata = read.metadata;
		if (!metadata) {
			return withoutPage(component, read, linksVerified);
		}
		const description =
			metadata.description && !genericDescriptions.has(metadata.description)
				? stripDashes(metadata.description).slice(0, 1500)
				: undefined;
		const image =
			metadata.image && !genericImages.has(metadata.image)
				? metadata.image
				: undefined;
		const pageTitle = titles[index];
		const title =
			pageTitle && !genericTitles.has(pageTitle) ? pageTitle : undefined;
		const preview = chooseComponentPreview(
			component.slug,
			{ ...metadata, image, video: metadata.video },
			useShadcnDemos
		);
		return {
			...component,
			description: component.description ?? description,
			docsUrl: read.url ?? component.docsUrl,
			image,
			name: keepNames ? component.name : (title ?? component.name),
			preview,
		};
	});
}
