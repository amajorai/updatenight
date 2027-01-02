import type { EntryDocument } from "@updatenight/db/models/entry.model";
import { buildComponentEntrySlug } from "@updatenight/types/component-library";
import { entryDedupeKeys } from "@updatenight/types/entry-dedupe";
import { normalizeTags } from "@updatenight/types/tags";
import { z } from "zod";
import { importPatch } from "./component-libraries/import-patch.ts";
import { inheritedLogo } from "./component-libraries/sync-rows.ts";
import {
	assertPublicHttpsUrl,
	type ComponentLibraryNetwork,
	fetchPublicHtml,
	type PublicHtmlPage,
} from "./component-libraries-fetch.ts";
import {
	type ComponentLibraryPageLink,
	type ComponentPageMetadata,
	chooseComponentPreview,
	extractPageMetadata,
	parseComponentLibraryIndex,
	retainPublicMedia,
} from "./component-libraries-parse.ts";
import { errorMessage } from "./error-text.ts";

export {
	assertPublicHttpsUrl,
	fetchPublicHtml,
	fetchPublicText,
	openPublicResponse,
	PublicFetchError,
	type PublicRequestOptions,
	type PublicResponse,
	type PublicTextPage,
	pinnedLookup,
} from "./component-libraries-fetch.ts";
export {
	type ComponentLibraryIndex,
	type ComponentLibraryPageLink,
	type ComponentPageMetadata,
	chooseComponentPreview,
	extractPageMetadata,
	MAX_COMPONENTS_PER_LIBRARY,
	parseComponentLibraryIndex,
	retainPublicMedia,
	titleFromSlug,
} from "./component-libraries-parse.ts";

const COMPONENT_BATCH_SIZE = 3;
// The database keeps a field that was left empty as null.
const COMPONENT_LIBRARY_CONFIG_SCHEMA = z.object({
	homepageUrl: z.string().url().nullish(),
	name: z.string().trim().min(1).max(120),
	repoUrl: z.string().url().nullish(),
});
type ComponentLibraryConfig = z.infer<typeof COMPONENT_LIBRARY_CONFIG_SCHEMA>;
type EntryModel = typeof import("@updatenight/db")["Entry"];

interface ComponentLibraryScrapeJob {
	completedAt?: Date;
	errors: string[];
	extractedCount: number;
	inputSize: number;
	save: () => Promise<unknown>;
	status: "queued" | "running" | "done" | "failed";
}

function slugify(value: string): string {
	return value
		.normalize("NFKD")
		.replace(/[\u0300-\u036f]/g, "")
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, "-")
		.replace(/^-|-$/g, "");
}

function getHomepageCandidates(homepageUrl: string): string[] {
	const withoutTrailingSlash = homepageUrl.endsWith("/")
		? homepageUrl.slice(0, -1)
		: homepageUrl;
	return [
		...new Set([homepageUrl, withoutTrailingSlash, `${withoutTrailingSlash}/`]),
	];
}

async function findUniqueLibrarySlug(
	Entry: EntryModel,
	baseSlug: string,
	homepageUrl: string
): Promise<string> {
	const hostSlug = slugify(new URL(homepageUrl).hostname).slice(0, 24);
	for (let suffix = 0; suffix < 100; suffix++) {
		const candidate =
			suffix === 0
				? baseSlug
				: `${baseSlug}-${hostSlug}${suffix > 1 ? `-${suffix}` : ""}`;
		const collision = await Entry.findOne({
			kind: "component-library",
			slug: candidate,
		});
		if (!collision) {
			return candidate;
		}
	}
	throw new Error("Could not create a unique component library slug");
}

async function upsertLibrary(
	Entry: EntryModel,
	jobId: string,
	config: ComponentLibraryConfig,
	componentsPage: PublicHtmlPage,
	homepageUrl: string,
	repoUrl: string | undefined,
	metadata: ComponentPageMetadata
): Promise<EntryDocument> {
	// The same library under its old address or another spelling of it.
	const keys = entryDedupeKeys({
		kind: "component-library",
		name: config.name,
		homepageUrl,
		repoUrl,
	});
	const existing = (await Entry.findOne({
		kind: "component-library",
		$or: [
			{ homepageUrl: { $in: getHomepageCandidates(homepageUrl) } },
			...(keys ? [{ dedupeKeys: { $in: keys } }] : []),
		],
	})) as unknown as EntryDocument | null;
	if (existing) {
		existing.name = config.name;
		existing.homepageUrl = homepageUrl;
		existing.docsUrl = componentsPage.url;
		existing.repoUrl = repoUrl ?? existing.repoUrl;
		Object.assign(
			existing,
			importPatch(existing, {
				description: metadata.description,
				ogImage: metadata.image,
				tagline: metadata.description,
			})
		);
		await existing.save();
		return existing;
	}

	const baseSlug = slugify(config.name);
	if (!baseSlug) {
		throw new Error("Library name must contain letters or numbers");
	}
	const librarySlug = await findUniqueLibrarySlug(Entry, baseSlug, homepageUrl);

	return (await Entry.create({
		kind: "component-library",
		slug: librarySlug,
		name: config.name,
		tagline: metadata.description ?? "",
		description: metadata.description ?? "",
		homepageUrl,
		docsUrl: componentsPage.url,
		...(repoUrl ? { repoUrl } : {}),
		categories: ["components"],
		tags: ["component-library"],
		pricing: "unknown",
		status: "draft",
		source: { kind: "component-library", ref: jobId },
		screenshots: metadata.image ? [metadata.image] : [],
		...(metadata.image ? { ogImage: metadata.image } : {}),
	})) as unknown as EntryDocument;
}

async function upsertComponentPage(
	Entry: EntryModel,
	jobId: string,
	library: EntryDocument,
	libraryName: string,
	repoUrl: string | undefined,
	component: ComponentLibraryPageLink,
	useShadcnDemos: boolean,
	network: ComponentLibraryNetwork
): Promise<void> {
	const page = await network.fetchPublicHtml(component.url);
	const metadata = await retainPublicMedia(
		extractPageMetadata(page.html, page.url),
		network.assertPublicHttpsUrl
	);
	const preview = chooseComponentPreview(
		component.slug,
		metadata,
		useShadcnDemos
	);
	const existing = (await Entry.findOne({
		kind: "component",
		parentLibraryId: library._id,
		componentSlug: component.slug,
	})) as unknown as EntryDocument | null;
	const values = {
		name: component.name || metadata.title || component.slug,
		tagline: metadata.description ?? "",
		description: metadata.description ?? "",
		homepageUrl: page.url,
		docsUrl: page.url,
		...(repoUrl ? { repoUrl } : {}),
		categories: ["components"],
		tags: normalizeTags([libraryName, "component"]),
		parentLibraryId: library._id,
		componentLibrarySlug: library.slug,
		componentSlug: component.slug,
		...(preview ? { componentPreview: preview } : {}),
		...(metadata.image
			? { ogImage: metadata.image, screenshots: [metadata.image] }
			: {}),
		...inheritedLogo(existing, library),
	};

	if (existing) {
		Object.assign(existing, importPatch(existing, values));
		await existing.save();
		return;
	}

	await Entry.create({
		...values,
		kind: "component",
		slug: buildComponentEntrySlug(library._id.toString(), component.slug),
		pricing: "unknown",
		status: "draft",
		source: { kind: "component-library", ref: jobId },
	});
}

async function importComponentBatch(
	Entry: EntryModel,
	jobId: string,
	job: ComponentLibraryScrapeJob,
	library: EntryDocument,
	libraryName: string,
	repoUrl: string | undefined,
	components: ComponentLibraryPageLink[],
	useShadcnDemos: boolean,
	network: ComponentLibraryNetwork
): Promise<void> {
	const results = await Promise.allSettled(
		components.map((component) =>
			upsertComponentPage(
				Entry,
				jobId,
				library,
				libraryName,
				repoUrl,
				component,
				useShadcnDemos,
				network
			)
		)
	);
	for (let index = 0; index < results.length; index++) {
		const result = results[index];
		const component = components[index];
		if (!(result && component)) {
			continue;
		}
		if (result.status === "fulfilled") {
			job.extractedCount++;
		} else {
			job.errors = [
				...job.errors,
				`${component.slug}: ${errorMessage(result.reason)}`,
			];
		}
	}
	await job.save();
}

export async function runComponentLibraryImport(
	jobId: string,
	rawSourceId: string,
	networkOverrides: Partial<ComponentLibraryNetwork> = {}
): Promise<void> {
	const network: ComponentLibraryNetwork = {
		assertPublicHttpsUrl,
		fetchPublicHtml,
		...networkOverrides,
	};
	const { Entry, RawSource, ScrapeJob } = await import("@updatenight/db");
	const [jobResult, source] = await Promise.all([
		ScrapeJob.findById(jobId),
		RawSource.findById(rawSourceId),
	]);
	const job = jobResult as unknown as ComponentLibraryScrapeJob | null;
	if (!(job && source)) {
		return;
	}

	job.status = "running";
	await job.save();
	try {
		const config = COMPONENT_LIBRARY_CONFIG_SCHEMA.parse(source.rawPayload);
		const componentsPage = await network.fetchPublicHtml(source.url ?? "");
		const homepageUrl = config.homepageUrl
			? (await network.assertPublicHttpsUrl(config.homepageUrl)).href
			: new URL(componentsPage.url).origin;
		const repoUrl = config.repoUrl
			? (await network.assertPublicHttpsUrl(config.repoUrl)).href
			: undefined;
		const index = parseComponentLibraryIndex(
			componentsPage.url,
			componentsPage.html
		);
		const libraryMetadata = await retainPublicMedia(
			index,
			network.assertPublicHttpsUrl
		);
		const useShadcnDemos =
			new URL(componentsPage.url).hostname === "ui.shadcn.com";
		if (index.components.length === 0) {
			throw new Error("No component links were found under the index URL");
		}
		const library = await upsertLibrary(
			Entry,
			jobId,
			config,
			componentsPage,
			homepageUrl,
			repoUrl,
			libraryMetadata
		);

		job.inputSize = index.components.length + 1;
		job.extractedCount = 1;
		await job.save();

		for (
			let batchStart = 0;
			batchStart < index.components.length;
			batchStart += COMPONENT_BATCH_SIZE
		) {
			await importComponentBatch(
				Entry,
				jobId,
				job,
				library,
				config.name,
				repoUrl,
				index.components.slice(batchStart, batchStart + COMPONENT_BATCH_SIZE),
				useShadcnDemos,
				network
			);
		}

		source.processed = true;
		await source.save();
		job.status = "done";
		job.completedAt = new Date();
		await job.save();
	} catch (error) {
		job.errors = [...job.errors, errorMessage(error)];
		job.status = "failed";
		job.completedAt = new Date();
		await job.save();
	}
}
